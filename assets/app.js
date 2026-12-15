/* FUWG Templates: browsing, the designer page and the submit form. */
(() => {
  'use strict';

  const E = window.FUWGEngine;
  const D = window.FUWGDesigners;
  const CONFIG = window.FUWG_CONFIG || {};
  const API = String(CONFIG.submitUrl || '').replace(/\/+$/, '');

  const CATS = {
    army: { label: 'Army', one: 'army template', plural: 'army templates', hash: 'army', thing: 'division template', icon: '⚔' },
    ship: { label: 'Ships', one: 'ship design', plural: 'ship designs', hash: 'ships', thing: 'ship design', icon: '⚓' },
    plane: { label: 'Planes', one: 'plane design', plural: 'plane designs', hash: 'planes', thing: 'plane design', icon: '✈' },
  };
  const ARMY_ROLES = ['Line infantry', 'Assault infantry', 'Armor', 'Mechanized', 'Motorized', 'Mountain, marine or airborne',
    'Cavalry', 'Garrison or suppression', 'Army HQ', 'Other'];
  const FOLDER_LABEL = { land: 'Land', naval: 'Naval', air: 'Air' };
  const MAX_IMAGES = 3;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = D.esc;
  const els = {
    browse: $('#browse'), designer: $('#designer'), heroBar: $('#heroBar'),
    q: $('#q'), role: $('#role'), doctrine: $('#doctrine'), sort: $('#sort'),
    grid: $('#grid'), empty: $('#empty'), resultLine: $('#resultLine'), detail: $('#detail'),
  };

  let all = [];
  let votes = { enabled: false, tallies: {}, mine: {} };
  const voting = new Set();
  let current = 'army';
  let loadError = false;
  let gameError = false;

  // ------------------------------------------------------------------ helpers
  const safeImg = (u) => (/^data\/images\/[\w.-]+$/.test(u || '') || /^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : '');
  const linkify = (escaped) => escaped.replace(/\bhttps:\/\/[^\s<]+[^\s<.,;:!?)\]]/g, (u) => `<a href="${u}" target="_blank" rel="noopener nofollow">${u}</a>`);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  function ago(iso) {
    const t = Date.parse(iso);
    if (!t) return '';
    let v = (t - Date.now()) / 1000;
    for (const [n, unit] of [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.345, 'week'], [12, 'month'], [Infinity, 'year']]) {
      if (Math.abs(v) < n) return rtf.format(Math.round(v), unit);
      v /= n;
    }
    return '';
  }
  const fullDate = (iso) => (Date.parse(iso) ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  function toast(msg, ms = 2400) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), ms);
  }
  async function copy(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast('Copy failed, select the text instead');
    }
  }
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };
  const keys = () => store.get('fuwg-keys', {});
  const adminKey = () => store.get('fuwg-admin', '');
  const keyFor = (id) => keys()[id] || adminKey();
  const pageUrl = (hash) => `${location.origin}${location.pathname}${hash}`;

  // ------------------------------------------------------------------ template summaries
  function designOk(t) {
    try {
      if (!E.data || !t.design) return false;
      if (t.category === 'army') return true;
      return !!E.kit(t.category).bases[t.design.base];
    } catch { return false; }
  }

  function roleOf(t) {
    if (t.category !== 'army' && designOk(t)) return E.designRole(t.category, t.design);
    return t.role || '';
  }

  function doctrineOf(t) {
    if (!E.data || !t.doctrines) return null;
    const folder = E.doctrineFolder(t.category);
    const s = E.doctrineSummary(folder, t.doctrines);
    return s ? Object.assign({ folder }, s) : null;
  }

  function keyStats(t) {
    if (!designOk(t)) return [];
    if (t.category === 'army') {
      const a = E.normalizeArmy(t.design);
      const rows = E.statRows('division', E.armyStats(a));
      return ['width', 'soft_attack', 'hard_attack', 'defense', 'breakthrough', 'org', 'hp', 'armor']
        .map((k) => rows.find((r) => r.key === k)).filter(Boolean);
    }
    const rows = E.statRows(t.category, E.designStats(t.category, t.design, t.category === 'plane' ? E.planeMissions(t.design)[0] : null));
    const pick = t.category === 'ship'
      ? ['lg_attack', 'hg_attack', 'torpedo_attack', 'anti_air_attack', 'naval_speed', 'max_strength', 'armor_value', 'build_cost_ic']
      : ['air_attack', 'air_defence', 'air_agility', 'maximum_speed', 'air_ground_attack', 'naval_strike_attack', 'air_bombing', 'build_cost_ic'];
    return pick.map((k) => rows.find((r) => r.key === k)).filter((r) => r && (r.value || ['build_cost_ic'].includes(r.key)));
  }

  // ------------------------------------------------------------------ pending (just submitted, not deployed yet)
  const PENDING_MS = 30 * 60 * 1000;
  function mergePending(list) {
    const pending = store.get('fuwg-pending', {});
    const deleted = store.get('fuwg-deleted', {});
    const now = Date.now();
    let out = list.slice();
    for (const [id, p] of Object.entries(pending)) {
      const live = out.find((x) => x.id === id);
      if (now - p.at > PENDING_MS || (live && String(live.updated) >= String(p.entry.updated))) {
        delete pending[id];
        continue;
      }
      out = out.filter((x) => x.id !== id);
      out.push(Object.assign({}, p.entry, { _pending: true }));
    }
    for (const [id, at] of Object.entries(deleted)) {
      if (now - at > PENDING_MS || !out.some((x) => x.id === id)) {
        if (now - at > PENDING_MS) delete deleted[id];
      }
      out = out.filter((x) => x.id !== id);
    }
    store.set('fuwg-pending', pending);
    store.set('fuwg-deleted', deleted);
    return out;
  }

  // ------------------------------------------------------------------ browse
  const inCategory = () => all.filter((t) => t.category === current);

  function fillSelect(select, placeholder, options) {
    const keep = select.value;
    select.innerHTML = `<option value="">${esc(placeholder)}</option>` +
      options.map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join('');
    select.value = options.some(([v]) => v === keep) ? keep : '';
  }

  function refreshFilters() {
    const items = inCategory();
    const roles = [...new Set(items.map(roleOf).filter(Boolean))].sort();
    fillSelect(els.role, 'All roles', roles.map((r) => [r, r]));
    const docs = new Map();
    for (const t of items) {
      const d = doctrineOf(t);
      if (d) docs.set(d.grand, d.grand);
    }
    const docOptions = [...docs.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    fillSelect(els.doctrine, 'Any doctrine', docOptions);
    els.doctrine.disabled = !docOptions.length;
    els.role.disabled = !roles.length;
  }

  function searchText(t) {
    const parts = [t.name, t.author, t.nation, t.description, roleOf(t)];
    const d = doctrineOf(t);
    if (d) parts.push(d.grand, ...d.subs.map((s) => s.name));
    if (designOk(t)) {
      if (t.category === 'army') {
        const a = E.normalizeArmy(t.design);
        for (const uid of E.armyUnits(a)) parts.push(E.data.land.units[uid].name, E.data.land.units[uid].abbr);
        for (const tk of a.tanks) parts.push(tk.name);
      } else {
        const k = E.kit(t.category);
        parts.push(k.bases[t.design.base].name);
        for (const mid of Object.values(t.design.modules || {})) if (k.modules[mid]) parts.push(k.modules[mid].name);
      }
    }
    return parts.join(' ').toLowerCase();
  }

  function filtered() {
    const words = els.q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const role = els.role.value;
    const doc = els.doctrine.value;
    let items = inCategory().filter((t) => {
      if (role && roleOf(t) !== role) return false;
      if (doc && (doctrineOf(t) || {}).grand !== doc) return false;
      if (!words.length) return true;
      const hay = searchText(t);
      return words.every((w) => hay.includes(w));
    });
    if (els.sort.value === 'name') items = items.slice().sort((a, b) => a.name.localeCompare(b.name));
    else if (els.sort.value === 'top') {
      items = items.slice().sort((a, b) => score(b.id) - score(a.id) || tally(b.id)[0] - tally(a.id)[0] || String(b.created).localeCompare(String(a.created)));
    }
    else items = items.slice().sort((a, b) => String(b.created).localeCompare(String(a.created)));
    return items;
  }

  function thumbHtml(t) {
    const img = (t.images || []).map(safeImg).find(Boolean);
    let base = '';
    if (designOk(t)) {
      if (t.category === 'army') base = D.armyMini(t.design);
      else {
        const k = E.kit(t.category);
        const b = k.bases[t.design.base];
        const art = D.designArt(t.category, t.design);
        base = `<div class="spec">${art ? `<div class="spec-art">${art}</div>` : `<span class="spec-icon">${CATS[t.category].icon}</span>`}<div class="spec-text"><strong>${esc(roleOf(t))}</strong><span>${esc(b.name)}</span></div></div>`;
      }
    }
    // The design preview is the card picture; a screenshot is only used when the design can't be drawn.
    return base || (img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '');
  }

  function card(t) {
    const sub = [roleOf(t), t.nation].filter(Boolean).map(esc).join(' · ');
    const d = doctrineOf(t);
    const stats = keyStats(t).slice(0, 4);
    return `<article class="card cat-${esc(t.category)}">
      <a class="card-link" href="#t/${encodeURIComponent(t.id)}" aria-label="${esc(t.name)}"></a>
      <div class="thumb">${thumbHtml(t)}</div>
      <div class="card-body">
        <div class="card-head"><h3>${esc(t.name)}${t._pending ? ' <span class="tag">publishing…</span>' : ''}</h3>${voteHtml(t)}</div>
        ${sub ? `<div class="sub">${sub}</div>` : ''}
        ${stats.length ? `<dl class="kstats">${stats.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.text)}</dd></div>`).join('')}</dl>` : ''}
        ${d ? `<div class="pills"><span class="pill ${d.folder}" title="${FOLDER_LABEL[d.folder]} doctrine">${esc(d.grand)}</span></div>` : ''}
        <div class="byline">by ${esc(t.author)} · ${esc(ago(t.created))}</div>
      </div>
    </article>`;
  }

  // ------------------------------------------------------------------ votes
  const tally = (id) => votes.tallies[id] || [0, 0];
  const score = (id) => tally(id)[0] - tally(id)[1];
  const ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5 13.5 10h-11z"/></svg>';

  function voteHtml(t, big) {
    if (!votes.enabled) return '';
    const [up, down] = tally(t.id);
    const mine = votes.mine[t.id] || 0;
    return `<div class="vote${big ? ' big' : ''}" data-vote-id="${esc(t.id)}" data-cat="${esc(t.category)}">
      <button type="button" class="vb up" data-v="1" aria-pressed="${mine === 1}" aria-label="Upvote" title="Upvote">${ARROW}</button>
      <span class="vs" title="${up} up · ${down} down">${up - down}</span>
      <button type="button" class="vb down" data-v="-1" aria-pressed="${mine === -1}" aria-label="Downvote" title="Downvote">${ARROW}</button>
    </div>`;
  }

  function drawVotes(id) {
    const [up, down] = tally(id);
    const mine = votes.mine[id] || 0;
    for (const el of $$(`.vote[data-vote-id="${CSS.escape(id)}"]`)) {
      const s = $('.vs', el);
      s.textContent = String(up - down);
      s.title = `${up} up · ${down} down`;
      $('.vb.up', el).setAttribute('aria-pressed', String(mine === 1));
      $('.vb.down', el).setAttribute('aria-pressed', String(mine === -1));
    }
  }

  async function castVote(id, category, v) {
    if (!votes.enabled || !API || voting.has(id)) return;
    const before = { t: tally(id).slice(), mine: votes.mine[id] || 0 };
    const next = before.mine === v ? 0 : v;
    const t = before.t.slice();
    if (before.mine === 1) t[0]--; else if (before.mine === -1) t[1]--;
    if (next === 1) t[0]++; else if (next === -1) t[1]++;
    votes.tallies[id] = t;
    votes.mine[id] = next;
    drawVotes(id);
    voting.add(id);
    try {
      const fd = new FormData();
      fd.append('id', id);
      fd.append('category', category);
      fd.append('value', String(next));
      const res = await post('vote', fd);
      votes.tallies[id] = [res.up, res.down];
      votes.mine[id] = res.mine;
    } catch (err) {
      votes.tallies[id] = before.t;
      votes.mine[id] = before.mine;
      toast(`Vote not saved: ${err.message}`, 3500);
    } finally {
      voting.delete(id);
      drawVotes(id);
    }
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('.vote [data-v]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const box = b.closest('.vote');
    castVote(box.dataset.voteId, box.dataset.cat, Number(b.dataset.v));
  });

  function renderBrowse() {
    for (const a of $$('.tabs a')) a.setAttribute('aria-selected', String(a.dataset.cat === current));
    for (const c of Object.keys(CATS)) {
      const n = all.filter((t) => t.category === c).length;
      $(`[data-count="${c}"]`).textContent = n ? String(n) : '';
    }
    const meta = CATS[current];
    const total = inCategory().length;
    const items = filtered();
    els.grid.innerHTML = items.map(card).join('');
    const filtering = els.q.value || els.role.value || els.doctrine.value;
    const noun = total === 1 ? meta.one : meta.plural;
    els.resultLine.textContent = !total ? '' : filtering ? `${items.length} of ${total} ${noun}` : `${total} ${noun}`;
    $('#newBtn').href = `#new/${current}`;
    if (loadError) showEmpty('Couldn’t load templates', 'Refresh the page to try again.', false);
    else if (!total) showEmpty(`No ${meta.plural} yet`, `Be the first to add a ${meta.thing}.`, true);
    else if (!items.length) showEmpty('Nothing matches', 'Try a different search or clear the filters.', false);
    else els.empty.hidden = true;
  }

  function showEmpty(title, text, withButton) {
    els.empty.hidden = false;
    els.empty.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p>` +
      (withButton ? `<a class="btn primary" href="#new/${current}">+ Design a ${esc(CATS[current].thing)}</a>` : '');
  }

  // ------------------------------------------------------------------ detail
  function section(title, inner) {
    return `<div class="section"><h3><span>${esc(title)}</span></h3>${inner}</div>`;
  }

  function openDetail(t) {
    const meta = CATS[t.category];
    $('#dEyebrow').textContent = [meta.thing, roleOf(t)].filter(Boolean).join(' · ');
    $('#dTitle').textContent = t.name;
    $('#dByline').textContent = `by ${t.author} · ${fullDate(t.created)}${t._pending ? ' · publishing, shows for everyone in a few minutes' : ''}`;
    $('#dVote').innerHTML = voteHtml(t, true);
    const body = $('#dBody');
    const images = (t.images || []).map(safeImg).filter(Boolean);
    let html = section(t.category === 'army' ? 'Division' : 'Design', '<div id="dDesign"></div>');
    if (t.description) html += section('When and how to use it', `<div class="text-block">${linkify(esc(t.description))}</div>`);
    const d = doctrineOf(t);
    if (d) {
      html += section('Doctrine', `<div class="doctrines"><div class="doctrine ${d.folder}"><span>${FOLDER_LABEL[d.folder]} doctrine</span><strong>${esc(d.grand)}</strong></div>
        ${d.subs.map((s) => `<div class="doctrine ${d.folder}"><span>${esc(s.track)}</span><strong>${esc(s.name)}</strong></div>`).join('')}</div>`);
    }
    if (images.length) {
      html += section(images.length === 1 ? 'Screenshot' : 'Screenshots', `<div class="gallery${images.length === 1 ? ' single' : ''}">` +
        images.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Screenshot of ${esc(t.name)}" loading="lazy" referrerpolicy="no-referrer"></a>`).join('') + '</div>');
    }
    const facts = [['Nation(s)', t.nation], ['Made for', t.version], ['Submitted', fullDate(t.created)]];
    if (t.updated && fullDate(t.updated) !== fullDate(t.created)) facts.push(['Last updated', fullDate(t.updated)]);
    html += section('Details', `<div class="facts">${facts.filter(([, v]) => v).map(([k, v]) => `<div><span>${esc(k)}</span>${esc(v)}</div>`).join('')}</div>`);
    body.innerHTML = html;
    body.scrollTop = 0;
    const mount = $('#dDesign');
    if (!E.data) mount.innerHTML = '<p class="muted">Loading the designer…</p>';
    else if (!designOk(t)) mount.innerHTML = '<p class="muted">This design uses parts that are not in the current game data.</p>';
    else if (t.category === 'army') D.mountArmy(mount, t.design, { readOnly: true });
    else D.mountModules(mount, t.category, t.design, { readOnly: true });

    const canEdit = !!keyFor(t.id) && !!API;
    $('#dEdit').hidden = !canEdit;
    $('#dEdit').href = `#edit/${encodeURIComponent(t.id)}`;
    $('#dCopy').href = `#copy/${encodeURIComponent(t.id)}`;
    $('#copyLink').onclick = () => copy(pageUrl(`#t/${encodeURIComponent(t.id)}`), 'Link copied');
    if (!els.detail.open) els.detail.showModal();
  }

  // ------------------------------------------------------------------ designer page
  const form = {
    cat: 'army', mode: 'new', id: null, entry: null, ui: null, docUi: null, design: null, doctrines: null,
    images: [], // {file, url} for new images, {path} for kept ones
  };

  function draftKey(cat) { return 'fuwg-draft-' + cat; }

  function saveDraft() {
    if (form.mode !== 'new') return;
    store.set(draftKey(form.cat), {
      name: $('#fName').value, author: $('#fAuthor').value, role: $('#fRole').value, nation: $('#fNation').value,
      description: $('#fNotes').value, design: form.design, doctrines: form.doctrines,
    });
  }

  function openDesigner(mode, cat, source) {
    form.mode = mode;
    form.cat = cat;
    form.id = mode === 'edit' ? source.id : null;
    form.entry = mode === 'edit' ? source : null;
    const draft = mode === 'new' ? store.get(draftKey(cat), null) : null;
    const src = mode === 'new' ? (draft || {}) : source;
    form.design = src.design || null;
    form.doctrines = src.doctrines || null;
    form.images.forEach((im) => im.url && URL.revokeObjectURL(im.url));
    form.images = mode === 'edit' ? (source.images || []).filter(safeImg).map((path) => ({ path })) : [];

    const meta = CATS[cat];
    $('#dzTitle').textContent = mode === 'edit' ? `Edit ${meta.thing}` : mode === 'copy' ? `New ${meta.thing}, based on “${source.name}”` : `New ${meta.thing}`;
    for (const a of $$('#dzKinds a')) a.setAttribute('aria-selected', String(a.dataset.cat === cat));
    $('#dzKinds').hidden = mode !== 'new';
    $('#dzBack').href = '#' + meta.hash;
    $('#fName').placeholder = { army: 'For example: 20-width mountain line', ship: 'For example: 1936 screen destroyer', plane: 'For example: early CAS' }[cat];
    $('#fName').value = mode === 'copy' ? '' : src.name || '';
    $('#fAuthor').value = src.author || store.get('fuwg-author', '');
    $('#fNation').value = src.nation || '';
    $('#fNotes').value = src.description || '';
    const roleWrap = $('#fRoleWrap');
    roleWrap.hidden = cat !== 'army';
    $('#fRole').innerHTML = '<option value="">Pick one (optional)</option>' + ARMY_ROLES.map((r) => `<option>${esc(r)}</option>`).join('');
    $('#fRole').value = cat === 'army' ? src.role || '' : '';
    $('#dzDelete').hidden = mode !== 'edit';
    $('#dzSubmit').textContent = mode === 'edit' ? 'Save changes' : 'Publish template';
    $('#dzReset').hidden = mode !== 'new';
    $('#dzStatus').innerHTML = API ? '' : '<p class="notice">Publishing isn’t switched on yet. You can still design and try things out.</p>';
    drawImages();

    // Fresh elements each time, so old listeners don't pile up
    const mount = document.createElement('div');
    $('#dzDesign').replaceChildren(mount);
    const docMount = document.createElement('div');
    $('#fDoctrines').replaceChildren(docMount);
    const onChange = (x) => { form.design = x; checkReady(); saveDraft(); };
    if (cat === 'army') form.ui = D.mountArmy(mount, form.design, { onChange, notify: toast });
    else form.ui = D.mountModules(mount, cat, form.design, { onChange, notify: toast });
    form.design = form.ui.get();
    const folder = E.doctrineFolder(cat);
    $('#fDocLabel').textContent = `${FOLDER_LABEL[folder]} doctrine (optional)`;
    form.docUi = D.mountDoctrines(docMount, folder, form.doctrines, { onChange: (p) => { form.doctrines = p; saveDraft(); } });
    checkReady();
    showView('designer');
    window.scrollTo(0, 0);
  }

  function checkReady() {
    const missing = [];
    if (!$('#fName').value.trim()) missing.push('a name');
    if (!$('#fAuthor').value.trim()) missing.push('your name');
    let empty = false;
    if (form.cat === 'army' && form.design) empty = !E.armyUnits(E.normalizeArmy(form.design)).some((u) => !E.data.land.units[u].support);
    if (empty) missing.push('at least one battalion');
    const problems = form.ui ? form.ui.problems() : [];
    const line = $('#dzCheck');
    if (missing.length) line.textContent = `Add ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')} to publish.`;
    else if (problems.length) line.textContent = `Heads up: the design has ${problems.length} problem${problems.length === 1 ? '' : 's'} listed next to the stats. You can still publish it.`;
    else line.textContent = 'Ready to publish.';
    $('#dzSubmit').disabled = !!missing.length || !API;
    return !missing.length;
  }

  function drawImages() {
    const wrap = $('#fImages');
    wrap.innerHTML = form.images.map((im, i) => `<figure class="shot"><img src="${esc(im.url || im.path)}" alt="">
      <button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove image">✕</button></figure>`).join('');
    $('#fImageAdd').hidden = form.images.length >= MAX_IMAGES;
  }

  /** Shrink screenshots before upload: longest side 1600 px, WebP (JPEG where WebP is not supported). */
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = (await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.85)));
    if (blob && blob.type === 'image/webp') return blob;
    return new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  }

  function buildPayload() {
    const design = form.ui.get();
    return {
      id: form.id || undefined,
      category: form.cat,
      name: $('#fName').value.trim(),
      author: $('#fAuthor').value.trim(),
      role: form.cat === 'army' ? $('#fRole').value : E.designRole(form.cat, design),
      nation: $('#fNation').value.trim(),
      description: $('#fNotes').value.trim(),
      doctrines: form.docUi.get(),
      design,
      version: (E.data.source || {}).mod || '',
    };
  }

  async function post(path, fd) {
    const res = await fetch(`${API}/${path}`, { method: 'POST', body: fd });
    let data = {};
    try { data = await res.json(); } catch { /* not json */ }
    if (!res.ok || !data.ok) throw new Error(data.error || `The server said ${res.status}`);
    return data;
  }

  async function submit() {
    if (!checkReady()) return;
    const btn = $('#dzSubmit');
    btn.disabled = true;
    btn.textContent = form.mode === 'edit' ? 'Saving…' : 'Publishing…';
    $('#dzStatus').innerHTML = '';
    try {
      const payload = buildPayload();
      store.set('fuwg-author', payload.author);
      const fd = new FormData();
      fd.append('payload', JSON.stringify(payload));
      let n = 0;
      for (const im of form.images) {
        if (im.file) fd.append('image' + n++, await shrink(im.file), 'shot');
      }
      fd.append('keep', JSON.stringify(form.images.filter((im) => im.path).map((im) => im.path)));
      const ts = $('#fTurnstile [name="cf-turnstile-response"]');
      if (ts) fd.append('turnstile', ts.value);
      let res;
      if (form.mode === 'edit') {
        fd.append('key', keyFor(form.id));
        res = await post('update', fd);
      } else {
        res = await post('submit', fd);
        const k = keys();
        k[res.id] = res.key;
        store.set('fuwg-keys', k);
        localStorage.removeItem(draftKey(form.cat));
      }
      const pending = store.get('fuwg-pending', {});
      pending[res.id] = { at: Date.now(), entry: res.entry };
      store.set('fuwg-pending', pending);
      all = mergePending(all.filter((x) => x.id !== res.id));
      if (form.mode === 'edit') {
        toast('Saved. Everyone sees the change in a few minutes.', 4000);
        location.hash = `#t/${encodeURIComponent(res.id)}`;
      } else {
        showPublished(res);
      }
    } catch (err) {
      $('#dzStatus').innerHTML = `<p class="notice bad">Couldn’t ${form.mode === 'edit' ? 'save' : 'publish'}: ${esc(err.message)}</p>`;
    } finally {
      btn.textContent = form.mode === 'edit' ? 'Save changes' : 'Publish template';
      checkReady();
      if (window.turnstile) try { window.turnstile.reset(); } catch { /* not rendered */ }
    }
  }

  function showPublished(res) {
    const link = pageUrl(`#edit/${encodeURIComponent(res.id)}/${encodeURIComponent(res.key)}`);
    const dlg = $('#published');
    $('#pLink').value = link;
    $('#pView').href = `#t/${encodeURIComponent(res.id)}`;
    $('#pCopy').onclick = () => copy(link, 'Edit link copied');
    dlg.showModal();
  }

  async function remove() {
    const t = form.entry;
    if (!t) return;
    const btn = $('#dzDelete');
    if (btn.dataset.confirm !== '1') {
      btn.dataset.confirm = '1';
      btn.textContent = 'Click again to delete';
      setTimeout(() => { btn.dataset.confirm = ''; btn.textContent = 'Delete template'; }, 4000);
      return;
    }
    btn.disabled = true;
    try {
      const fd = new FormData();
      fd.append('id', t.id);
      fd.append('category', t.category);
      fd.append('key', keyFor(t.id));
      await post('delete', fd);
      const del = store.get('fuwg-deleted', {});
      del[t.id] = Date.now();
      store.set('fuwg-deleted', del);
      const pending = store.get('fuwg-pending', {});
      delete pending[t.id];
      store.set('fuwg-pending', pending);
      all = all.filter((x) => x.id !== t.id);
      toast('Deleted. It disappears for everyone in a few minutes.', 4000);
      location.hash = `#${CATS[t.category].hash}`;
    } catch (err) {
      $('#dzStatus').innerHTML = `<p class="notice bad">Couldn’t delete: ${esc(err.message)}</p>`;
    } finally {
      btn.disabled = false;
      btn.dataset.confirm = '';
      btn.textContent = 'Delete template';
    }
  }

  // ------------------------------------------------------------------ views and routing
  function showView(name) {
    els.browse.hidden = name !== 'browse';
    els.heroBar.hidden = name !== 'browse';
    els.designer.hidden = name !== 'designer';
  }

  function route() {
    const raw = location.hash.replace(/^#/, '');
    const parts = raw.split('/').map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
    const [head, a, b] = parts;
    if (head === 'admin' && a) {
      store.set('fuwg-admin', a);
      toast('Admin key saved on this browser');
      history.replaceState(null, '', '#army');
      return route();
    }
    if (els.detail.open && head !== 't') els.detail.close();
    if ((head === 'new' || head === 'copy' || head === 'edit') && gameError) {
      showView('browse');
      toast('The designer could not load. Refresh to try again.');
      return;
    }
    if ((head === 'new' || head === 'copy' || head === 'edit') && !E.data) {
      showView('designer');
      $('#dzDesign').innerHTML = '<p class="muted">Loading the designer…</p>';
      return;
    }
    if (head === 'new') {
      const cat = CATS[a] ? a : Object.keys(CATS).find((c) => CATS[c].hash === a) || current;
      return openDesigner('new', cat, null);
    }
    if (head === 'copy' || head === 'edit') {
      const t = all.find((x) => x.id === a);
      if (!t) {
        if (!all.length && !loadError) return; // still loading
        toast('That template was not found');
        history.replaceState(null, '', '#' + CATS[current].hash);
        return route();
      }
      if (head === 'edit') {
        if (b) {
          const k = keys();
          k[a] = b;
          store.set('fuwg-keys', k);
          history.replaceState(null, '', `#edit/${encodeURIComponent(a)}`);
        }
        if (!keyFor(a)) {
          toast('You can only edit templates you made on this browser, or with your edit link');
          location.hash = `#t/${encodeURIComponent(a)}`;
          return;
        }
      }
      return openDesigner(head, t.category, JSON.parse(JSON.stringify(t)));
    }
    showView('browse');
    if (head === 't') {
      const t = all.find((x) => x.id === a);
      if (t) {
        if (current !== t.category) { current = t.category; refreshFilters(); }
        renderBrowse();
        openDetail(t);
        return;
      }
    }
    const cat = Object.keys(CATS).find((c) => CATS[c].hash === head || c === head) || current;
    if (cat !== current || !els.grid.dataset.ready) {
      current = cat;
      els.grid.dataset.ready = '1';
    }
    refreshFilters();
    renderBrowse();
  }

  // ------------------------------------------------------------------ events
  for (const input of [els.q, els.role, els.doctrine, els.sort]) input.addEventListener('input', renderBrowse);
  window.addEventListener('hashchange', route);
  for (const root of [els.grid, els.detail, $('#fImages')]) {
    root.addEventListener('error', (e) => {
      if (e.target.tagName !== 'IMG') return;
      (e.target.closest('.gallery a') || e.target).remove();
    }, true);
  }
  els.detail.addEventListener('close', () => {
    if (location.hash.startsWith('#t/')) history.replaceState(null, '', `#${CATS[current].hash}`);
  });
  for (const d of [els.detail, $('#published')]) {
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-close]')) d.close();
    });
  }
  $('#pView').addEventListener('click', () => $('#published').close());

  for (const id of ['fName', 'fAuthor', 'fNation', 'fNotes', 'fRole']) {
    $('#' + id).addEventListener('input', () => { checkReady(); saveDraft(); });
  }
  $('#dzSubmit').addEventListener('click', submit);
  $('#dzDelete').addEventListener('click', remove);
  $('#dzReset').addEventListener('click', () => {
    localStorage.removeItem(draftKey(form.cat));
    openDesigner('new', form.cat, null);
    toast('Started a fresh design');
  });
  $('#fImageInput').addEventListener('change', (e) => {
    for (const file of [...e.target.files]) {
      if (form.images.length >= MAX_IMAGES) break;
      if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { toast('Use PNG, JPEG or WebP images'); continue; }
      if (file.size > 15 * 1024 * 1024) { toast('That image is too big'); continue; }
      form.images.push({ file, url: URL.createObjectURL(file) });
    }
    e.target.value = '';
    drawImages();
  });
  $('#fImages').addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    const [im] = form.images.splice(Number(b.dataset.rm), 1);
    if (im && im.url) URL.revokeObjectURL(im.url);
    drawImages();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !els.browse.hidden && !e.target.closest('input, textarea, select') && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      els.q.focus();
    }
  });

  // Optional bot check (Cloudflare Turnstile), only when a site key is configured.
  if (CONFIG.turnstileSiteKey && API) {
    window.fuwgTurnstile = () => window.turnstile.render('#fTurnstile', { sitekey: CONFIG.turnstileSiteKey, theme: 'dark' });
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=fuwgTurnstile';
    s.async = true;
    document.head.appendChild(s);
  }

  // ------------------------------------------------------------------ load
  const gameLoad = E.load().catch((err) => { console.error(err); gameError = true; });
  // The minute stamp skips GitHub's 10-minute CDN cache, so new templates show up quickly.
  const listLoad = fetch(`data/templates.json?m=${Math.floor(Date.now() / 60000)}`, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => { all = (data.templates || []).filter((t) => t && CATS[t.category] && t.name); })
    .catch((err) => { console.error('Could not load templates', err); loadError = true; });
  // Votes load on their own so a slow or missing vote service never holds up the page.
  if (API) {
    fetch(`${API}/votes`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (!d || !d.ok || !d.enabled) return;
        votes = { enabled: true, tallies: d.tallies || {}, mine: d.mine || {} };
        if (!els.browse.hidden) renderBrowse();
        const open = els.detail.open && all.find((x) => location.hash === `#t/${encodeURIComponent(x.id)}`);
        if (open) $('#dVote').innerHTML = voteHtml(open, true);
      })
      .catch(() => { /* voting stays hidden */ });
  }
  Promise.all([gameLoad, listLoad]).then(() => {
    all = mergePending(all);
    if (E.data && E.data.source) $('#gameVersion').textContent = `Designers use ${E.data.source.mod || 'FUWG'} game data.`;
    route();
  });
  route();
})();
