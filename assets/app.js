(() => {
  'use strict';

  const REPO = (window.FUWG_CONFIG && window.FUWG_CONFIG.repo) || 'AzediZ/fuwg-templates';
  const CATS = {
    army: { label: 'Army', one: 'army template', plural: 'army templates', hash: 'army', thing: 'division template' },
    ship: { label: 'Ships', one: 'ship design', plural: 'ship designs', hash: 'ships', thing: 'ship design' },
    plane: { label: 'Planes', one: 'plane design', plural: 'plane designs', hash: 'planes', thing: 'plane design' },
  };
  const DOCTRINE_KINDS = [
    ['land', 'Land'],
    ['air', 'Air'],
    ['naval', 'Naval'],
  ];
  const formUrl = (cat) => `https://github.com/${REPO}/issues/new?template=${cat}.yml`;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const els = {
    q: $('#q'), role: $('#role'), doctrine: $('#doctrine'), sort: $('#sort'),
    grid: $('#grid'), empty: $('#empty'), resultLine: $('#resultLine'),
    detail: $('#detail'), submit: $('#submit'),
  };

  let all = [];
  let current = 'army';
  let loadError = false;

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : '');
  const linkify = (escaped) => escaped.replace(/\bhttps:\/\/[^\s<]+[^\s<.,;:!?)\]]/g, (u) => `<a href="${u}" target="_blank" rel="noopener nofollow">${u}</a>`);

  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  function ago(iso) {
    const t = Date.parse(iso);
    if (!t) return '';
    const s = (t - Date.now()) / 1000;
    const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.345, 'week'], [12, 'month'], [Infinity, 'year']];
    let v = s;
    for (const [n, unit] of steps) {
      if (Math.abs(v) < n) return rtf.format(Math.round(v), unit);
      v /= n;
    }
    return '';
  }
  const fullDate = (iso) => (Date.parse(iso) ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  function doctrineList(t) {
    const d = t.doctrines || {};
    return DOCTRINE_KINDS.filter(([k]) => d[k]).map(([k, label]) => ({ kind: k, label, value: d[k] }));
  }

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }

  async function copy(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(msg);
    } catch {
      toast('Copy failed, select the text instead');
    }
  }

  // ---------- filters ----------
  function inCategory() {
    return all.filter((t) => t.category === current);
  }

  function fillSelect(select, placeholder, options) {
    const keep = select.value;
    select.innerHTML = `<option value="">${esc(placeholder)}</option>` +
      options.map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join('');
    select.value = options.some(([v]) => v === keep) ? keep : '';
  }

  function refreshFilters() {
    const items = inCategory();
    const roles = [...new Set(items.map((t) => t.role).filter(Boolean))].sort();
    fillSelect(els.role, 'All roles', roles.map((r) => [r, r]));

    const docs = new Map();
    for (const t of items) for (const d of doctrineList(t)) docs.set(`${d.kind}:${d.value}`, `${d.label}: ${d.value}`);
    const docOptions = [...docs.entries()].sort((a, b) => a[1].localeCompare(b[1]));
    fillSelect(els.doctrine, 'Any doctrine', docOptions);
    els.doctrine.disabled = docOptions.length === 0;
    els.role.disabled = roles.length === 0;
  }

  function filtered() {
    const words = els.q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const role = els.role.value;
    const doc = els.doctrine.value;
    let items = inCategory().filter((t) => {
      if (role && t.role !== role) return false;
      if (doc) {
        const [kind, ...rest] = doc.split(':');
        if ((t.doctrines || {})[kind] !== rest.join(':')) return false;
      }
      if (!words.length) return true;
      const d = t.doctrines || {};
      const hay = [t.name, t.author, t.github, t.role, t.nation, t.version, t.composition, t.stats, t.description, d.land, d.air, d.naval, d.notes]
        .join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    if (els.sort.value === 'name') items = items.slice().sort((a, b) => a.name.localeCompare(b.name));
    else items = items.slice().sort((a, b) => String(b.created).localeCompare(String(a.created)));
    return items;
  }

  // ---------- rendering ----------
  function card(t) {
    const img = (t.images || []).map(safeUrl).find(Boolean);
    // The composition preview sits under the screenshot, so a broken image link still leaves something useful.
    const thumb = `<pre aria-hidden="true">${esc((t.composition || '').split('\n').slice(0, 8).join('\n'))}</pre>` +
      (img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '');
    const sub = [t.role, t.nation].filter(Boolean).map(esc).join(' · ');
    const pills = doctrineList(t).map((d) => `<span class="pill ${d.kind}" title="${d.label} doctrine">${esc(d.value)}</span>`).join('');
    return `<a class="card" href="#t/${encodeURIComponent(t.id)}">
      <div class="thumb">${thumb}</div>
      <div class="card-body">
        <h3>${esc(t.name)}</h3>
        ${sub ? `<div class="sub">${sub}</div>` : ''}
        ${pills ? `<div class="pills">${pills}</div>` : ''}
        <div class="byline">by ${esc(t.author || t.github)} · ${esc(ago(t.created))}</div>
      </div>
    </a>`;
  }

  function render() {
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

    if (loadError) {
      showEmpty('Couldn’t load templates', 'Refresh the page to try again.', false);
    } else if (!total) {
      showEmpty(`No ${meta.plural} yet`, `Be the first to add a ${meta.thing}.`, true);
    } else if (!items.length) {
      showEmpty('Nothing matches', 'Try a different search or clear the filters.', false);
    } else {
      els.empty.hidden = true;
    }
  }

  function showEmpty(title, text, withButton) {
    els.empty.hidden = false;
    els.empty.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p>` +
      (withButton ? `<a class="btn primary" href="${esc(formUrl(current))}" target="_blank" rel="noopener">+ Submit a ${esc(CATS[current].thing)}</a>` : '');
  }

  function section(title, inner, extra = '') {
    return `<div class="section"><h3><span>${esc(title)}</span>${extra}</h3>${inner}</div>`;
  }

  function openDetail(t) {
    const meta = CATS[t.category];
    $('#dEyebrow').textContent = [meta.thing, t.role].filter(Boolean).join(' · ');
    $('#dTitle').textContent = t.name;
    const by = t.github && t.github !== t.author ? `${t.author} (GitHub: ${t.github})` : t.author || t.github;
    $('#dByline').textContent = `by ${by} · ${fullDate(t.created)}`;

    const images = (t.images || []).map(safeUrl).filter(Boolean);
    let html = '';
    if (images.length) {
      html += `<div class="section"><div class="gallery${images.length === 1 ? ' single' : ''}">` +
        images.map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Screenshot of ${esc(t.name)}" loading="lazy" referrerpolicy="no-referrer"></a>`).join('') +
        `</div></div>`;
    }
    html += section('Composition', `<pre>${esc(t.composition)}</pre>`, `<button class="copy" type="button" data-copy="composition">Copy</button>`);
    if (t.stats) html += section('Key stats', `<pre>${esc(t.stats)}</pre>`);
    if (t.description) html += section('When and how to use it', `<div class="text-block">${linkify(esc(t.description))}</div>`);

    const docs = doctrineList(t);
    const notes = (t.doctrines || {}).notes;
    if (docs.length || notes) {
      html += section('Doctrines',
        (docs.length ? `<div class="doctrines">${docs.map((d) => `<div class="doctrine ${d.kind}"><span>${d.label}</span><strong>${esc(d.value)}</strong></div>`).join('')}</div>` : '') +
        (notes ? `<div class="text-block">${linkify(esc(notes))}</div>` : ''));
    }

    const facts = [['Nation(s)', t.nation], ['Game version / mod', t.version], ['Submitted', fullDate(t.created)]];
    if (t.updated && fullDate(t.updated) !== fullDate(t.created)) facts.push(['Last updated', fullDate(t.updated)]);
    html += section('Details', `<div class="facts">${facts.filter(([, v]) => v).map(([k, v]) => `<div><span>${esc(k)}</span>${esc(v)}</div>`).join('')}</div>`);

    $('#dBody').innerHTML = html;
    $('#dBody').scrollTop = 0;
    const issue = $('#dIssue');
    if (safeUrl(t.url)) { issue.href = t.url; issue.hidden = false; } else { issue.hidden = true; }
    const copyBtn = $('[data-copy="composition"]', els.detail);
    if (copyBtn) copyBtn.onclick = () => copy(t.composition, 'Composition copied');
    $('#copyLink').onclick = () => copy(location.href, 'Link copied');

    if (!els.detail.open) els.detail.showModal();
  }

  // ---------- routing ----------
  function route() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (h.startsWith('t/')) {
      const t = all.find((x) => x.id === h.slice(2));
      if (t) {
        if (current !== t.category) { current = t.category; refreshFilters(); render(); }
        openDetail(t);
        return;
      }
    }
    const cat = Object.keys(CATS).find((c) => CATS[c].hash === h || c === h) || current;
    if (els.detail.open) els.detail.close();
    if (cat !== current || !els.grid.dataset.ready) {
      current = cat;
      els.grid.dataset.ready = '1';
      refreshFilters();
    }
    render();
  }

  // ---------- events ----------
  for (const input of [els.q, els.role, els.doctrine, els.sort]) input.addEventListener('input', render);
  window.addEventListener('hashchange', route);
  // Drop images whose links have died (expired Discord links and so on).
  for (const root of [els.grid, els.detail]) {
    root.addEventListener('error', (e) => {
      if (e.target.tagName !== 'IMG') return;
      (e.target.closest('.gallery a') || e.target).remove();
    }, true);
  }

  els.detail.addEventListener('close', () => {
    if (location.hash.startsWith('#t/')) history.replaceState(null, '', `#${CATS[current].hash}`);
  });
  for (const d of [els.detail, els.submit]) {
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-close]')) d.close();
    });
  }

  for (const a of $$('[data-form]')) a.href = formUrl(a.dataset.form);
  $('#submitBtn').addEventListener('click', () => els.submit.showModal());
  $('#howLink').addEventListener('click', (e) => { e.preventDefault(); els.submit.showModal(); });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.target.closest('input, textarea, select') && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      els.q.focus();
    }
  });

  // ---------- load ----------
  // The minute stamp skips GitHub's 10-minute CDN cache, so new submissions show up quickly.
  fetch(`data/templates.json?m=${Math.floor(Date.now() / 60000)}`, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((data) => { all = (data.templates || []).filter((t) => t && CATS[t.category] && t.name); })
    .catch((err) => { console.error('Could not load templates', err); loadError = true; })
    .finally(route);
})();
