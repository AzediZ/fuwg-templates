// Shared helpers for turning GitHub issue-form submissions into site data.
// No dependencies: runs on the Node that ships with GitHub's runners.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const CATEGORIES = ['army', 'ship', 'plane'];

// Issue-form label -> entry field. Keep in sync with .github/ISSUE_TEMPLATE/*.yml
export const FIELD_LABELS = {
  'Template name': 'name',
  'Your Discord name': 'author',
  'Role': 'role',
  'Nation(s)': 'nation',
  'Game version / mod': 'version',
  'Composition': 'composition',
  'Key stats': 'stats',
  'When and how to use it': 'description',
  'Screenshots': 'screenshots',
  'Land doctrine': 'land',
  'Air doctrine': 'air',
  'Naval doctrine': 'naval',
  'Subdoctrines and doctrine notes': 'doctrineNotes',
};

const LIMITS = { name: 80, author: 60, role: 60, nation: 120, version: 60, land: 60, air: 60, naval: 60 };
const LONG_LIMIT = 4000;
const MAX_IMAGES = 8;

const EMPTY_VALUES = new Set(['', '_no response_', 'none', 'n/a', '-']);

/** Split an issue-form body ("### Label\n\nvalue") into { label: value }. */
export function splitSections(body) {
  const text = String(body || '').replace(/\r\n?/g, '\n');
  const heading = /^###[ \t]+(.+?)[ \t]*$/gm;
  const marks = [];
  let m;
  while ((m = heading.exec(text))) marks.push({ label: m[1], start: m.index, end: heading.lastIndex });
  const out = {};
  marks.forEach((mark, i) => {
    const next = i + 1 < marks.length ? marks[i + 1].start : text.length;
    out[mark.label] = text.slice(mark.end, next).trim();
  });
  return out;
}

// Markdown images, <img> tags (what GitHub inserts on drag-and-drop), bare upload links and bare image links.
const IMG_RE = new RegExp(
  [
    /!\[[^\]]*\]\((https:\/\/[^\s)]+)\)/.source,
    /<img\b[^>]*?\bsrc\s*=\s*["'](https:\/\/[^"']+)["'][^>]*>/.source,
    /(?<![("'=])\b(https:\/\/github\.com\/user-attachments\/assets\/[\w-]+)/.source,
    /(?<![("'=])\b(https:\/\/[^\s<>()"']+\.(?:png|jpe?g|gif|webp)(?:\?[^\s<>()"']*)?)/.source,
  ].join('|'),
  'gi',
);

/** Pull image URLs out of text (in order) and return the text with the image markup removed. */
export function extractImages(text) {
  const images = [];
  const rest = String(text || '').replace(IMG_RE, (_whole, a, b, c, d) => {
    images.push(a || b || c || d);
    return '';
  });
  return { images, text: rest.replace(/\n{3,}/g, '\n\n').trim() };
}

function clean(value, key) {
  let v = String(value ?? '').trim();
  if (EMPTY_VALUES.has(v.toLowerCase())) return '';
  if (/^other \(see notes\)$/i.test(v)) v = 'Other';
  const limit = LIMITS[key] ?? LONG_LIMIT;
  if (LIMITS[key]) v = v.replace(/\s+/g, ' ');
  return v.length > limit ? v.slice(0, limit - 1) + '…' : v;
}

/** Work out army/ship/plane from the issue's labels, falling back to the title prefix. */
export function categoryOf(issue) {
  const labels = (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name).toLowerCase());
  const fromLabel = CATEGORIES.find((c) => labels.includes(c));
  if (fromLabel) return fromLabel;
  const m = /^\s*\[(army|ship|plane)\]/i.exec(issue.title || '');
  return m ? m[1].toLowerCase() : null;
}

/** Turn an issue into a site entry. Returns { entry, missing } where missing lists required fields left empty. */
export function issueToEntry(issue, category) {
  const sections = splitSections(issue.body);
  const raw = {};
  for (const [label, value] of Object.entries(sections)) {
    const key = FIELD_LABELS[label];
    if (key) raw[key] = value;
  }

  const images = [];
  for (const key of ['screenshots', 'composition', 'stats', 'description', 'doctrineNotes']) {
    const { images: found, text } = extractImages(raw[key]);
    images.push(...found);
    raw[key] = text;
  }

  const f = {};
  for (const key of Object.values(FIELD_LABELS)) f[key] = clean(raw[key], key);

  const entry = {
    id: `${category}-${issue.number}`,
    category,
    name: f.name,
    author: f.author,
    github: issue.user?.login || '',
    role: f.role,
    nation: f.nation,
    version: f.version,
    composition: f.composition,
    stats: f.stats,
    description: f.description,
    images: [...new Set(images)].filter((u) => /^https:\/\//.test(u)).slice(0, MAX_IMAGES),
    doctrines: { land: f.land, air: f.air, naval: f.naval, notes: f.doctrineNotes },
    issue: issue.number,
    url: issue.html_url || '',
    created: issue.created_at || new Date().toISOString(),
    updated: new Date().toISOString(),
  };

  const missing = [];
  if (!entry.name) missing.push('Template name');
  if (!entry.author) missing.push('Your Discord name');
  if (!entry.composition) missing.push('Composition');
  return { entry, missing };
}

export function entryPath(root, entry) {
  return join(root, 'data', 'entries', entry.category, `${entry.issue}.json`);
}

/** Write an entry. Returns false when nothing but the timestamp would change. */
export function writeEntry(root, entry) {
  const path = entryPath(root, entry);
  mkdirSync(join(root, 'data', 'entries', entry.category), { recursive: true });
  if (existsSync(path)) {
    const old = JSON.parse(readFileSync(path, 'utf8'));
    const same = JSON.stringify({ ...old, updated: null }) === JSON.stringify({ ...entry, updated: null });
    if (same) return false;
  }
  writeFileSync(path, JSON.stringify(entry, null, 2) + '\n');
  return true;
}

/** Rebuild data/templates.json from every entry file. The deploy workflow runs this; the file is not committed. */
export function buildIndex(root) {
  const templates = [];
  for (const category of CATEGORIES) {
    const dir = join(root, 'data', 'entries', category);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      try {
        templates.push(JSON.parse(readFileSync(join(dir, file), 'utf8')));
      } catch (err) {
        console.warn(`Skipping ${category}/${file}: ${err.message}`);
      }
    }
  }
  templates.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  const index = { generated: new Date().toISOString(), count: templates.length, templates };
  writeFileSync(join(root, 'data', 'templates.json'), JSON.stringify(index, null, 2) + '\n');
  return index;
}
