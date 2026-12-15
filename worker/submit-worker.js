/* FUWG Templates submit helper (Cloudflare Worker).
 *
 * The site sends new, changed and deleted templates here. This worker saves them into the
 * GitHub repository with a token that only it knows, so people don't need a GitHub account.
 * Each save is a normal commit, and the Pages workflow republishes the site after it.
 *
 * Settings (Cloudflare dashboard > the worker > Settings > Variables and secrets):
 *   GITHUB_TOKEN      secret   fine-grained token, this repository only, Contents: read and write
 *   ADMIN_KEY         secret   any long random text; lets you edit or delete any template
 *   REPO              text     AzediZ/fuwg-templates
 *   BRANCH            text     main
 *   ALLOWED_ORIGIN    text     https://azediz.github.io   (comma separated if more than one)
 *   TURNSTILE_SECRET  secret   optional, only if you turn on the Cloudflare Turnstile bot check
 *
 * Votes (optional): add a D1 database binding named DB (Settings > Bindings > D1 database).
 * The tables are created on first use. Each internet connection gets one vote per template;
 * connections are only stored as a keyed hash, never as an IP address.
 *
 * Routes: POST /submit, POST /update, POST /delete (multipart form data),
 *         GET /votes, POST /vote (form data: id, category, value 1, -1 or 0).
 */

const CATEGORIES = ['army', 'ship', 'plane'];
const TEXT_LIMITS = { name: 80, author: 40, role: 60, nation: 60, description: 4000, version: 40 };
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_DESIGN_CHARS = 60000;
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const RATE = { windowMs: 10 * 60 * 1000, max: 12 };
const ID_RE = /^[a-z0-9]{6,16}$/;
const VOTE_RATE = { windowMs: 10 * 60 * 1000, max: 60 };

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    };
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method === 'GET' && path === '/') {
      const missing = ['GITHUB_TOKEN', 'REPO', 'ALLOWED_ORIGIN'].filter((k) => !env[k]);
      return json({ ok: !missing.length, service: 'FUWG templates submit helper', missing, votes: !!env.DB }, 200, cors);
    }
    if (path === '/votes' || path === '/vote') return votesRoute(request, env, path, cors, allowed, origin);
    if (request.method !== 'POST' || !['/submit', '/update', '/delete'].includes(path)) {
      return json({ ok: false, error: 'Not found' }, 404, cors);
    }

    try {
      if (!env.GITHUB_TOKEN || !env.REPO) throw new HttpError(503, 'The submit helper is not set up yet');
      if (allowed.length && !allowed.includes(origin)) throw new HttpError(403, 'This only takes submissions from the templates site');
      if (Number(request.headers.get('Content-Length') || 0) > MAX_REQUEST_BYTES) throw new HttpError(413, 'That is too big. Try smaller screenshots.');
      rateLimit(request.headers.get('CF-Connecting-IP') || 'unknown', RATE, 'Too many saves in a short time. Wait a few minutes.');
      const form = await request.formData();
      if (env.TURNSTILE_SECRET) await checkTurnstile(env, form.get('turnstile'), request.headers.get('CF-Connecting-IP'));
      const result = path === '/submit' ? await submit(env, form) : path === '/update' ? await update(env, form) : await remove(env, form);
      return json(result, 200, cors);
    } catch (err) {
      if (err instanceof HttpError) return json({ ok: false, error: err.message }, err.status, cors);
      console.error(err && err.stack ? err.stack : String(err));
      return json({ ok: false, error: 'Saving failed on our side. Try again in a minute.' }, 502, cors);
    }
  },
};

// ------------------------------------------------------------------ actions
async function submit(env, form) {
  const p = readPayload(form);
  const id = randomId();
  const key = randomKey();
  const images = await readImages(form, id, 0);
  const now = new Date().toISOString();
  const entry = buildEntry(p, { id, created: now, updated: now, images: images.map((i) => i.path), editKeyHash: await sha256(key) });
  await commit(env, `Add ${p.category} template: ${p.name}`, [
    ...images,
    { path: entryPath(p.category, id), content: JSON.stringify(entry, null, 2) + '\n' },
  ]);
  return { ok: true, id, key, entry: publicEntry(entry) };
}

async function update(env, form) {
  const p = readPayload(form);
  const id = String(p.id || '');
  if (!ID_RE.test(id)) throw new HttpError(400, 'Unknown template');
  const old = await readEntry(env, p.category, id);
  if (!old) throw new HttpError(404, 'That template no longer exists');
  await checkKey(env, old, form.get('key'));
  let keep = [];
  try { keep = JSON.parse(String(form.get('keep') || '[]')); } catch { keep = []; }
  const oldImages = Array.isArray(old.images) ? old.images : [];
  keep = oldImages.filter((x) => Array.isArray(keep) && keep.includes(x));
  const images = await readImages(form, id, keep.length);
  const dropped = oldImages.filter((x) => !keep.includes(x) && x.startsWith('data/images/'));
  const entry = buildEntry(p, {
    id, created: old.created, updated: new Date().toISOString(),
    images: [...keep, ...images.map((i) => i.path)], editKeyHash: old.editKeyHash,
  });
  await commit(env, `Update ${p.category} template: ${p.name}`, [
    ...images,
    ...dropped.map((path) => ({ path, delete: true })),
    { path: entryPath(p.category, id), content: JSON.stringify(entry, null, 2) + '\n' },
  ]);
  return { ok: true, id, entry: publicEntry(entry) };
}

async function remove(env, form) {
  const id = String(form.get('id') || '');
  const category = String(form.get('category') || '');
  if (!ID_RE.test(id) || !CATEGORIES.includes(category)) throw new HttpError(400, 'Unknown template');
  const old = await readEntry(env, category, id);
  if (!old) throw new HttpError(404, 'That template no longer exists');
  await checkKey(env, old, form.get('key'));
  const images = (Array.isArray(old.images) ? old.images : []).filter((x) => typeof x === 'string' && x.startsWith('data/images/'));
  await commit(env, `Remove ${category} template: ${old.name}`, [
    { path: entryPath(category, id), delete: true },
    ...images.map((path) => ({ path, delete: true })),
  ]);
  if (env.DB) {
    try {
      await votesReady(env);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM votes WHERE template = ?').bind(id),
        env.DB.prepare('DELETE FROM tallies WHERE template = ?').bind(id),
      ]);
    } catch (err) {
      console.error('Could not clear votes', err);
    }
  }
  return { ok: true, id };
}

// ------------------------------------------------------------------ votes (Cloudflare D1)
async function votesRoute(request, env, path, cors, allowed, origin) {
  const headers = { ...cors, 'Cache-Control': 'no-store' };
  try {
    if (!env.DB) return json({ ok: true, enabled: false }, 200, headers);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const voter = await voterId(env, ip);
    await votesReady(env);
    if (request.method === 'GET' && path === '/votes') return json(await listVotes(env, voter), 200, headers);
    if (request.method !== 'POST' || path !== '/vote') throw new HttpError(404, 'Not found');
    if (allowed.length && !allowed.includes(origin)) throw new HttpError(403, 'Votes only come from the templates site');
    if (Number(request.headers.get('Content-Length') || 0) > 4096) throw new HttpError(413, 'Too big');
    rateLimit('vote:' + ip, VOTE_RATE, 'Too many votes in a short time. Wait a few minutes.');
    const form = await request.formData();
    return json(await castVote(env, voter, form), 200, headers);
  } catch (err) {
    if (err instanceof HttpError) return json({ ok: false, error: err.message }, err.status, headers);
    console.error(err && err.stack ? err.stack : String(err));
    return json({ ok: false, error: 'Voting failed on our side. Try again in a minute.' }, 502, headers);
  }
}

let votesSchemaDone = false;
async function votesReady(env) {
  if (votesSchemaDone) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS votes (template TEXT NOT NULL, voter TEXT NOT NULL, value INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (template, voter))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS votes_by_voter ON votes (voter)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS tallies (template TEXT PRIMARY KEY, up INTEGER NOT NULL DEFAULT 0, down INTEGER NOT NULL DEFAULT 0)'),
  ]);
  votesSchemaDone = true;
}

// A keyed hash of the connection, so the same person can't vote twice and no IP address is kept.
async function voterId(env, ip) {
  const secret = env.ADMIN_KEY || env.GITHUB_TOKEN || 'fuwg';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('vote|' + ip)));
  return [...sig.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function listVotes(env, voter) {
  const [tallies, mine] = await env.DB.batch([
    env.DB.prepare('SELECT template, up, down FROM tallies WHERE up > 0 OR down > 0'),
    env.DB.prepare('SELECT template, value FROM votes WHERE voter = ?').bind(voter),
  ]);
  const out = { ok: true, enabled: true, tallies: {}, mine: {} };
  for (const r of tallies.results || []) out.tallies[r.template] = [r.up, r.down];
  for (const r of mine.results || []) out.mine[r.template] = r.value;
  return out;
}

async function castVote(env, voter, form) {
  const id = String(form.get('id') || '');
  const category = String(form.get('category') || '');
  const value = Number(form.get('value'));
  if (!ID_RE.test(id) || !CATEGORIES.includes(category)) throw new HttpError(400, 'Unknown template');
  if (![1, -1, 0].includes(value)) throw new HttpError(400, 'A vote is up, down or nothing');
  // Only templates that exist can be voted on. Ones with votes already are known to exist.
  const known = await env.DB.prepare('SELECT 1 AS k FROM tallies WHERE template = ?').bind(id).first();
  if (!known && !(await readEntry(env, category, id))) throw new HttpError(404, 'That template no longer exists');
  const write = value
    ? env.DB.prepare('INSERT INTO votes (template, voter, value, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (template, voter) DO UPDATE SET value = excluded.value, at = excluded.at')
      .bind(id, voter, value, Date.now())
    : env.DB.prepare('DELETE FROM votes WHERE template = ?1 AND voter = ?2').bind(id, voter);
  const recount = env.DB.prepare(
    'INSERT INTO tallies (template, up, down) SELECT ?1, COALESCE(SUM(value = 1), 0), COALESCE(SUM(value = -1), 0) FROM votes WHERE template = ?1 ' +
    'ON CONFLICT (template) DO UPDATE SET up = excluded.up, down = excluded.down',
  ).bind(id);
  const read = env.DB.prepare('SELECT up, down FROM tallies WHERE template = ?').bind(id);
  const results = await env.DB.batch([write, recount, read]);
  const row = (results[2].results || [])[0] || { up: 0, down: 0 };
  return { ok: true, id, up: row.up, down: row.down, mine: value };
}

// ------------------------------------------------------------------ checking what people send
function cleanText(v, max) {
  return String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
}

function readPayload(form) {
  const raw = String(form.get('payload') || '');
  if (!raw || raw.length > MAX_DESIGN_CHARS + 20000) throw new HttpError(400, 'Missing or oversized template');
  let p;
  try { p = JSON.parse(raw); } catch { throw new HttpError(400, 'The template could not be read'); }
  if (!p || typeof p !== 'object') throw new HttpError(400, 'The template could not be read');
  if (!CATEGORIES.includes(p.category)) throw new HttpError(400, 'Unknown template type');
  const out = { id: p.id, category: p.category };
  for (const [k, max] of Object.entries(TEXT_LIMITS)) out[k] = cleanText(p[k], max);
  out.name = out.name.replace(/\s+/g, ' ');
  out.author = out.author.replace(/\s+/g, ' ');
  if (!out.name) throw new HttpError(400, 'Give the template a name');
  if (!out.author) throw new HttpError(400, 'Add your name');
  out.doctrines = cleanDoctrines(p.doctrines);
  if (!p.design || typeof p.design !== 'object' || Array.isArray(p.design)) throw new HttpError(400, 'The design is missing');
  out.design = cleanValue(p.design, 0);
  if (JSON.stringify(out.design).length > MAX_DESIGN_CHARS) throw new HttpError(400, 'The design is too big');
  return out;
}

const WORD = /^[\w.\-]{1,80}$/;
function cleanDoctrines(d) {
  if (!d || typeof d !== 'object' || !WORD.test(String(d.grand || ''))) return null;
  const tracks = {};
  for (const [k, v] of Object.entries(d.tracks || {}).slice(0, 12)) if (WORD.test(k) && WORD.test(String(v))) tracks[k] = String(v);
  return { grand: String(d.grand), tracks };
}

/** Plain data only: objects, arrays, short strings, numbers, booleans and null, not too deep. */
function cleanValue(v, depth) {
  if (depth > 8) throw new HttpError(400, 'The design is too deeply nested');
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') return cleanText(v, 120);
  if (Array.isArray(v)) {
    if (v.length > 60) throw new HttpError(400, 'The design has too many parts');
    return v.map((x) => cleanValue(x, depth + 1));
  }
  if (typeof v === 'object') {
    const out = {};
    const entries = Object.entries(v);
    if (entries.length > 120) throw new HttpError(400, 'The design has too many parts');
    for (const [k, x] of entries) {
      if (!/^[\w.\-:]{1,80}$/.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = cleanValue(x, depth + 1);
    }
    return out;
  }
  return null;
}

function buildEntry(p, extra) {
  const e = {
    id: extra.id,
    category: p.category,
    name: p.name,
    author: p.author,
    role: p.role || undefined,
    nation: p.nation || undefined,
    description: p.description || undefined,
    doctrines: p.doctrines || undefined,
    design: p.design,
    images: extra.images,
    version: p.version || undefined,
    created: extra.created,
    updated: extra.updated,
    editKeyHash: extra.editKeyHash,
  };
  return JSON.parse(JSON.stringify(e)); // drops the undefined fields
}

function publicEntry(e) {
  const copy = Object.assign({}, e);
  delete copy.editKeyHash;
  return copy;
}

async function readImages(form, id, already) {
  const out = [];
  for (let i = 0; i < MAX_IMAGES; i++) {
    const f = form.get('image' + i);
    if (!f || typeof f === 'string') continue;
    if (already + out.length >= MAX_IMAGES) throw new HttpError(400, `Up to ${MAX_IMAGES} screenshots`);
    if (f.size > MAX_IMAGE_BYTES) throw new HttpError(413, 'A screenshot is too big');
    const bytes = new Uint8Array(await f.arrayBuffer());
    const ext = imageType(bytes);
    if (!ext) throw new HttpError(400, 'Screenshots must be PNG, JPEG or WebP');
    out.push({ path: `data/images/${id}-${randomId(6)}.${ext}`, bytes });
  }
  return out;
}

function imageType(b) {
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  return null;
}

async function checkKey(env, entry, key) {
  key = String(key || '');
  if (!key) throw new HttpError(403, 'You can only change templates you made');
  const given = await sha256(key);
  const ok = (entry.editKeyHash && same(given, entry.editKeyHash)) || (env.ADMIN_KEY && same(given, await sha256(env.ADMIN_KEY)));
  if (!ok) throw new HttpError(403, 'That edit link is not valid for this template');
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function checkTurnstile(env, token, ip) {
  if (!token) throw new HttpError(403, 'Finish the bot check first');
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET);
  body.append('response', String(token));
  if (ip) body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const data = await res.json().catch(() => ({}));
  if (!data.success) throw new HttpError(403, 'The bot check failed. Try again.');
}

// Best effort: each Cloudflare location keeps its own count, so this only slows down floods.
const hits = new Map();
function rateLimit(ip, rate, message) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < rate.windowMs);
  if (list.length >= rate.max) throw new HttpError(429, message);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
}

// ------------------------------------------------------------------ GitHub
const entryPath = (category, id) => `data/entries/${category}/${id}.json`;

async function gh(env, method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${env.REPO}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'fuwg-templates-submit',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (method === 'GET' && res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`GitHub ${method} ${path} failed: ${res.status} ${data.message || ''}`);
    err.ghStatus = res.status;
    throw err;
  }
  return data;
}

async function readEntry(env, category, id) {
  const branch = env.BRANCH || 'main';
  const file = await gh(env, 'GET', `/contents/${entryPath(category, id)}?ref=${encodeURIComponent(branch)}`);
  if (!file || !file.content) return null;
  const bin = atob(file.content.replace(/\n/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** One commit with every change; retried if someone else saved at the same moment. */
async function commit(env, message, files) {
  const branch = env.BRANCH || 'main';
  const blobs = [];
  for (const f of files) {
    if (f.delete) {
      blobs.push({ path: f.path, mode: '100644', type: 'blob', sha: null });
      continue;
    }
    const blob = f.bytes
      ? await gh(env, 'POST', '/git/blobs', { content: base64(f.bytes), encoding: 'base64' })
      : await gh(env, 'POST', '/git/blobs', { content: f.content, encoding: 'utf-8' });
    blobs.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const ref = await gh(env, 'GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
    if (!ref) throw new Error(`Branch ${branch} not found`);
    const head = await gh(env, 'GET', `/git/commits/${ref.object.sha}`);
    const tree = await gh(env, 'POST', '/git/trees', { base_tree: head.tree.sha, tree: blobs });
    const c = await gh(env, 'POST', '/git/commits', { message, tree: tree.sha, parents: [ref.object.sha] });
    try {
      await gh(env, 'PATCH', `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: c.sha, force: false });
      return c.sha;
    } catch (err) {
      if (err.ghStatus !== 422 && err.ghStatus !== 409) throw err;
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1) + Math.random() * 250));
    }
  }
  throw new Error('Could not save after several tries');
}

// ------------------------------------------------------------------ small helpers
function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}

function randomId(len = 10) {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
