/* FUWG Templates: the in-site designers (division, tank, ship, plane) and the doctrine picker.
 * Each mount* function draws into an element and returns { get, set }.
 * With { readOnly: true } the same views are used to show a saved template. */
(function () {
  'use strict';

  const E = window.FUWGEngine;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const D = {};

  // ------------------------------------------------------------------ unit symbols (NATO-style, drawn here)
  const P = {
    x: '<path d="M2 2L30 20M30 2L2 20"/>',
    oval: '<rect x="8" y="6.5" width="16" height="9" rx="4.5"/>',
    dot: '<circle cx="16" cy="11" r="2.6" class="fill"/>',
    at: '<path d="M2 20L16 2.5L30 20"/>',
    aa: '<path d="M4 20Q16 3 28 20"/>',
    diag: '<path d="M2 20L30 2"/>',
    wheel: '<path d="M16 2V20"/>',
    wave: '<path d="M6 17q2.5-3 5 0t5 0t5 0t5 0"/>',
    chute: '<path d="M10 7q6-6 12 0"/>',
    mountain: '<path d="M12 20l4-5 4 5" class="fill"/>',
    engineer: '<path d="M9 15V8h14v7M16 8v7"/>',
    signal: '<path d="M5 4l10 9 3-4 10 9"/>',
    cross: '<path d="M16 5v12M10 11h12"/>',
    supply: '<path d="M2 15h28"/>',
    wrench: '<path d="M10 11h12"/><circle cx="8" cy="11" r="2.4"/><circle cx="24" cy="11" r="2.4"/>',
    rocket: '<path d="M16 4v4M13.5 6.5L16 4l2.5 2.5"/>',
  };
  const txt = (t) => `<text x="16" y="14.5" text-anchor="middle" class="fill t">${esc(t)}</text>`;

  function symbolParts(id, u) {
    const t = new Set(u.types || []);
    const has = (s) => id.includes(s);
    if (u.support) {
      const kind = u.sameSupportType || id;
      if (/^hq_/.test(id)) return [txt('HQ')];
      if (/engineer/.test(kind)) return [P.engineer];
      if (/recon/.test(kind)) return [P.diag];
      if (/signal/.test(kind)) return [P.signal];
      if (/hospital|medic/.test(kind)) return [P.cross];
      if (/logistic/.test(kind)) return [P.supply];
      if (/maintenance/.test(kind)) return [P.wrench];
      if (/police/.test(kind)) return [txt('MP')];
      if (/flame/.test(kind) || t.has('flame')) return [txt('F')];
      if (t.has('anti_air')) return t.has('armor') ? [P.oval, P.aa] : [P.aa];
      if (t.has('anti_tank')) return t.has('armor') ? [P.oval, P.at] : [P.at];
      if (t.has('artillery') || /artillery|guns|fire_support|rocket/.test(kind)) return t.has('armor') ? [P.oval, P.dot] : [P.dot];
      return [txt(String(u.abbr || '').slice(0, 3))];
    }
    const parts = [];
    const mech = t.has('mechanized');
    const motor = t.has('motorized');
    const armor = t.has('armor');
    if (armor) parts.push(P.oval);
    if (t.has('artillery')) parts.push(P.dot);
    if (has('rocket')) parts.push(P.rocket);
    if (t.has('anti_tank')) parts.push(P.at);
    if (t.has('anti_air')) parts.push(P.aa);
    if (t.has('amphibious') || has('marine') || has('amphibious')) parts.push(P.wave);
    if (parts.length && !armor) {
      if (mech) parts.push(P.oval);
      else if (motor) parts.push(P.wheel);
      return parts;
    }
    if (armor) return parts;
    if (has('armored_car')) return [P.diag, P.oval];
    if (has('cavalry') || has('camel')) return [P.diag];
    const out = [P.x];
    if (mech) out.push(P.oval);
    else if (motor) out.push(P.wheel);
    if (has('paratrooper')) out.push(P.chute);
    if (has('mountain')) out.push(P.mountain);
    return out;
  }

  D.symbol = function (id) {
    const u = E.data.land.units[id];
    if (!u) return '';
    return `<svg class="sym" viewBox="0 0 32 22" aria-hidden="true"><rect x="1" y="1" width="30" height="20" rx="1"/>${symbolParts(id, u).join('')}</svg>`;
  };

  // ------------------------------------------------------------------ picker dialog
  let pickerEl = null;
  function picker() {
    if (pickerEl) return pickerEl;
    pickerEl = document.createElement('dialog');
    pickerEl.className = 'picker';
    pickerEl.innerHTML = `
      <div class="pk-head">
        <div><div class="eyebrow pk-sub"></div><h2 class="pk-title" tabindex="-1"></h2></div>
        <button class="icon-btn" type="button" data-close aria-label="Close">✕</button>
      </div>
      <div class="pk-search"><input type="search" placeholder="Search…" autocomplete="off" aria-label="Search"></div>
      <div class="pk-list" role="listbox"></div>`;
    document.body.appendChild(pickerEl);
    pickerEl.addEventListener('click', (e) => {
      if (e.target === pickerEl || e.target.closest('[data-close]')) pickerEl.close();
    });
    return pickerEl;
  }

  /** groups: [{label, items:[{id, html, search, problem, current}]}]; onPick(id or null) */
  D.openPicker = function ({ title, sub, groups, clearLabel, onPick }) {
    const el = picker();
    el.querySelector('.pk-title').textContent = title;
    el.querySelector('.pk-sub').textContent = sub || '';
    const list = el.querySelector('.pk-list');
    const input = el.querySelector('input');
    input.value = '';
    function draw() {
      const q = input.value.trim().toLowerCase();
      let html = '';
      if (clearLabel && !q) html += `<button type="button" class="pk-item pk-clear" data-id="">${esc(clearLabel)}</button>`;
      for (const g of groups) {
        const items = g.items.filter((it) => !q || (it.search || '').toLowerCase().includes(q));
        if (!items.length) continue;
        html += `<div class="pk-group">${esc(g.label)}</div>`;
        for (const it of items) {
          html += `<button type="button" class="pk-item${it.current ? ' current' : ''}" data-id="${esc(it.id)}"${it.problem ? ' aria-disabled="true"' : ''}>
            ${it.html}${it.problem ? `<span class="pk-why">${esc(it.problem)}</span>` : ''}</button>`;
        }
      }
      list.innerHTML = html || '<p class="muted pk-none">Nothing matches.</p>';
    }
    draw();
    input.oninput = draw;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        const first = list.querySelector('.pk-item:not([aria-disabled])');
        if (first) first.click();
      }
    };
    list.onclick = (e) => {
      const b = e.target.closest('.pk-item');
      if (!b || b.getAttribute('aria-disabled')) return;
      el.close();
      onPick(b.dataset.id || null);
    };
    el.showModal();
    const cur = list.querySelector('.current');
    if (cur) cur.scrollIntoView({ block: 'center' });
    if (window.matchMedia('(pointer: fine)').matches) input.focus();
  };

  // ------------------------------------------------------------------ shared bits
  function statsList(kind, stats, compare) {
    return `<dl class="stats">${E.statRows(kind, stats).map((r) => `<div><dt>${esc(r.label)}</dt><dd>${esc(r.text)}</dd></div>`).join('')}</dl>`;
  }

  function problemsList(problems) {
    if (!problems.length) return '<p class="ok-line">✓ Valid design</p>';
    return `<ul class="problems">${problems.map((p) => `<li>${esc(p.text)}</li>`).join('')}</ul>`;
  }

  function statLabel(kind, key) {
    const row = (E.STATS[kind] || []).find((r) => r[0] === key);
    return row ? row[1] : key.replace(/_/g, ' ');
  }

  function moduleDeltas(kind, m) {
    const parts = [];
    const n = (v) => (Math.round(v * 100) / 100).toLocaleString('en-GB');
    for (const [k, v] of Object.entries(m.add || {})) {
      if (!v || k === 'build_cost_ic') continue;
      parts.push(`${v > 0 ? '+' : ''}${n(v)} ${statLabel(kind, k)}`);
    }
    for (const [k, v] of Object.entries(m.multiply || {})) if (v) parts.push(`${v > 0 ? '+' : ''}${n(v * 100)}% ${statLabel(kind, k)}`);
    for (const [k, v] of Object.entries(m.average || {})) if (v) parts.push(`${statLabel(kind, k)} ${n(v)}`);
    for (const ms of m.missions || []) {
      for (const [k, v] of Object.entries(ms.add || {})) if (v && k !== 'weight') parts.push(`${v > 0 ? '+' : ''}${n(v)} ${statLabel(kind, k)} (${ms.limit.map((x) => E.MISSIONS[x] || x).slice(0, 1).join('')})`);
    }
    if (m.add && m.add.build_cost_ic) parts.push(`${n(m.add.build_cost_ic)} IC`);
    return parts.slice(0, 6).join(' · ');
  }

  // ------------------------------------------------------------------ silhouettes (simple original drawings)
  function silhouette(kind, base) {
    const a = (base && base.archetype) || '';
    if (kind === 'ship') {
      if (a.includes('submarine')) return `<svg class="sil" viewBox="0 0 600 90" aria-hidden="true"><path d="M20 55Q40 42 90 42H520Q570 44 585 55Q570 66 520 68H90Q40 68 20 55Z"/><path d="M250 42V28H310L320 42"/><path d="M285 28V16"/></svg>`;
      if (a.includes('carrier')) return `<svg class="sil" viewBox="0 0 600 90" aria-hidden="true"><path d="M10 40H590V46L565 78H55L10 46Z"/><path d="M400 40V18H440V40"/><path d="M420 18V8"/></svg>`;
      const big = a.includes('heavy');
      const mid = a.includes('cruiser');
      const turrets = big ? [130, 200, 400, 470] : mid ? [150, 210, 420] : [140, 440];
      return `<svg class="sil" viewBox="0 0 600 90" aria-hidden="true"><path d="M10 50H590L560 80H60Z"/>
        <path d="M250 50V30H350V50"/><path d="M280 30V12H320V30"/><path d="M300 12V2"/>
        ${turrets.map((x) => `<path d="M${x - 16} 50V40H${x + 16}V50M${x < 300 ? x - 16 : x + 16} 44H${x < 300 ? x - 42 : x + 42}"/>`).join('')}
        <path d="M370 50V36H390V50"/></svg>`;
    }
    if (kind === 'plane') {
      const eng = a.includes('large') ? 4 : a.includes('medium') ? 2 : 1;
      const span = a.includes('large') ? 270 : a.includes('medium') ? 220 : 170;
      const len = a.includes('large') ? 190 : a.includes('medium') ? 160 : 130;
      const cx = 300, top = 90 - len / 2;
      const wingY = top + len * 0.38;
      const engines = eng === 1 ? '' : Array.from({ length: eng }, (_, i) => {
        const off = (eng === 2 ? [-1, 1][i] * 0.45 : [-0.7, -0.38, 0.38, 0.7][i]) * span / 2;
        return `<rect x="${cx + off - 6}" y="${wingY - 14}" width="12" height="26" rx="5"/>`;
      }).join('');
      return `<svg class="sil" viewBox="0 0 600 180" aria-hidden="true">
        <path d="M${cx} ${top}Q${cx + 11} ${top + 8} ${cx + 11} ${top + 30}V${top + len - 10}L${cx} ${top + len}L${cx - 11} ${top + len - 10}V${top + 30}Q${cx - 11} ${top + 8} ${cx} ${top}Z"/>
        <path d="M${cx - 10} ${wingY}L${cx - span / 2} ${wingY + 16}V${wingY + 30}L${cx - 10} ${wingY + 26}M${cx + 10} ${wingY}L${cx + span / 2} ${wingY + 16}V${wingY + 30}L${cx + 10} ${wingY + 26}"/>
        <path d="M${cx - 8} ${top + len - 22}L${cx - 50} ${top + len - 12}V${top + len - 4}L${cx - 8} ${top + len - 8}M${cx + 8} ${top + len - 22}L${cx + 50} ${top + len - 12}V${top + len - 4}L${cx + 8} ${top + len - 8}"/>
        ${engines}${eng === 1 ? `<path d="M${cx - 16} ${top + 2}H${cx + 16}"/>` : ''}</svg>`;
    }
    const heavy = /heavy|super|modern|cruiser/.test(a);
    const w = heavy ? 300 : 250;
    const x0 = 300 - w / 2;
    const wheels = heavy ? 6 : 5;
    return `<svg class="sil" viewBox="0 0 600 120" aria-hidden="true">
      <path d="M${x0} 78H${x0 + w}L${x0 + w - 18} 104H${x0 + 18}Z"/>
      ${Array.from({ length: wheels }, (_, i) => `<circle cx="${x0 + 30 + i * ((w - 60) / (wheels - 1))}" cy="94" r="8"/>`).join('')}
      <path d="M${x0 + 10} 78L${x0 + 30} 58H${x0 + w - 20}L${x0 + w} 78"/>
      <path d="M${300 - 50} 58L${300 - 36} 36H${300 + 40}L${300 + 50} 58"/>
      <path d="M${300 + 46} 46H${300 + 150}"/></svg>`;
  }

  const SLOT_GROUPS = {
    tank: [
      ['Turret and armament', (id) => /turret|armament/.test(id) && !/special|secondary/.test(id)],
      ['Chassis', (id) => /suspension|armor|engine/.test(id)],
      ['Special modules', (id) => /special|secondary|radio/.test(id)],
    ],
    ship: [
      ['Fixed modules', (id) => id.startsWith('fixed_')],
      ['Front', (id) => id.startsWith('front_')],
      ['Mid', (id) => id.startsWith('mid_')],
      ['Rear', (id) => id.startsWith('rear_')],
    ],
    plane: [
      ['Weapons', (id) => /weapon/.test(id)],
      ['Engine', (id) => /engine/.test(id)],
      ['Special modules', (id) => /special/.test(id)],
    ],
  };

  function groupSlots(kind, slots) {
    const groups = SLOT_GROUPS[kind].map(([label, test]) => ({ label, test, slots: [] }));
    const other = { label: 'Other', slots: [] };
    for (const s of slots) (groups.find((g) => g.test(s.id)) || other).slots.push(s);
    return groups.concat(other).filter((g) => g.slots.length);
  }

  const BASE_WORD = { tank: 'Chassis', ship: 'Hull', plane: 'Airframe' };

  // ------------------------------------------------------------------ module designer (tank, ship, plane)
  D.mountModules = function (root, kind, design, opts = {}) {
    const k = E.kit(kind);
    let d = design && k.bases[design.base] ? clone(design) : E.newModuleDesign(kind, design && design.base);
    if (!d.modules) d.modules = {};
    let mission = null;
    const emit = () => opts.onChange && opts.onChange(clone(d));

    function cleanup(keepSlot) {
      const removed = [];
      for (let pass = 0; pass < 3; pass++) {
        for (const [sid, mid] of Object.entries(d.modules)) {
          if (sid === keepSlot) continue;
          if (!mid || E.moduleProblem(kind, d, sid, mid)) {
            if (mid && k.modules[mid]) removed.push(k.modules[mid].name);
            delete d.modules[sid];
          }
        }
      }
      return removed;
    }

    function baseOptions() {
      return E.baseGroups(kind).map((g) => `<optgroup label="${esc(g.name)}">${g.bases.map((b) =>
        `<option value="${esc(b.id)}"${b.id === d.base ? ' selected' : ''}>${esc(b.name)}${b.year ? ` (${b.year})` : ''}</option>`).join('')}</optgroup>`).join('');
    }

    function slotTile(s) {
      const mid = d.modules[s.id];
      const m = mid && k.modules[mid];
      const problem = m ? E.moduleProblem(kind, d, s.id, mid) : null;
      const cls = ['mslot', m ? '' : 'empty', !m && s.required ? 'req' : '', problem ? 'bad' : ''].filter(Boolean).join(' ');
      const label = m ? (m.short && m.short.length < m.name.length ? m.short : m.name) : (s.required ? 'Required' : 'Empty');
      const title = m ? `${m.name}${moduleDeltas(kind, m) ? ' · ' + moduleDeltas(kind, m) : ''}` : s.name;
      const inner = `<span class="ms-slot">${esc(s.name)}</span><span class="ms-mod">${esc(label)}</span>${m ? `<span class="ms-cat">${esc(k.categories[m.category] || '')}</span>` : ''}`;
      return opts.readOnly
        ? `<div class="${cls}" title="${esc(title)}">${inner}</div>`
        : `<button type="button" class="${cls}" data-slot="${esc(s.id)}" title="${esc(title)}">${inner}</button>`;
    }

    function render() {
      const base = k.bases[d.base];
      const stats = E.designStats(kind, d, kind === 'plane' ? mission : null);
      const missions = kind === 'plane' ? E.planeMissions(d) : [];
      if (kind === 'plane' && (!mission || !missions.includes(mission))) mission = missions[0] || null;
      const statsNow = kind === 'plane' ? E.designStats(kind, d, mission) : stats;
      const problems = E.validateDesign(kind, d);
      const groups = groupSlots(kind, base.slots);
      const head = opts.readOnly
        ? `<div class="md-base"><strong>${esc(E.designRole(kind, d))}</strong><span class="muted"> · ${esc(base.name)}${base.year ? ' (' + base.year + ')' : ''}</span></div>`
        : `<label class="field inline"><span>${BASE_WORD[kind]}</span><select data-act="base">${baseOptions()}</select></label>
           ${kind === 'tank' ? `<label class="field inline"><span>Role</span><select data-act="role">${E.tankRoles(d.base).map((r) =>
            `<option value="${esc(r.id)}"${r.id === (d.role || 'armor') ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>` : ''}
           <div class="md-role" title="What the game will call it">${esc(E.designRole(kind, d))}</div>`;
      let slotsHtml;
      if (kind === 'ship') {
        const fixed = groups.filter((g) => g.label === 'Fixed modules' || g.label === 'Other');
        const custom = groups.filter((g) => !fixed.includes(g));
        slotsHtml = `${fixed.map((g) => `<div class="mgroup"><div class="mg-cap">${esc(g.label)}</div><div class="mg-slots">${g.slots.map(slotTile).join('')}</div></div>`).join('')}
          <div class="sil-wrap">${silhouette(kind, base)}</div>
          <div class="ship-zones">${custom.map((g) => `<div class="mgroup"><div class="mg-cap">${esc(g.label)}</div><div class="mg-slots col">${g.slots.map(slotTile).join('')}</div></div>`).join('')}</div>`;
      } else {
        slotsHtml = `<div class="sil-wrap">${silhouette(kind, base)}</div>
          ${groups.map((g) => `<div class="mgroup"><div class="mg-cap">${esc(g.label)}</div><div class="mg-slots">${g.slots.map(slotTile).join('')}</div></div>`).join('')}`;
      }
      root.innerHTML = `<div class="md md-${kind}${opts.readOnly ? ' ro' : ''}">
        <div class="md-head">${head}</div>
        <div class="md-body">
          <div class="md-canvas">${slotsHtml}</div>
          <aside class="md-side">
            ${missions.length ? `<label class="field"><span>Stats for mission</span><select data-act="mission">${missions.map((x) =>
              `<option value="${esc(x)}"${x === mission ? ' selected' : ''}>${esc(E.MISSIONS[x] || x)}</option>`).join('')}</select></label>` : ''}
            ${statsList(kind, statsNow)}
            ${opts.readOnly ? '' : problemsList(problems)}
            <p class="muted small">Base values, before technologies and doctrines.</p>
          </aside>
        </div></div>`;
    }

    root.addEventListener('change', (e) => {
      const act = e.target.dataset.act;
      if (act === 'base') {
        d = E.changeBase(kind, d, e.target.value);
        render();
        emit();
      } else if (act === 'role') {
        d.role = e.target.value;
        cleanup();
        render();
        emit();
      } else if (act === 'mission') {
        mission = e.target.value;
        render();
      }
    });

    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-slot]');
      if (!b || opts.readOnly || !root.contains(b)) return;
      const sid = b.dataset.slot;
      const slot = k.bases[d.base].slots.find((s) => s.id === sid);
      const options = E.slotOptions(kind, d, sid);
      const byCat = new Map();
      for (const o of options) {
        const cat = k.categories[o.module.category] || o.module.category;
        if (!byCat.has(cat)) byCat.set(cat, []);
        byCat.get(cat).push({
          id: o.id,
          problem: o.problem,
          current: d.modules[sid] === o.id,
          search: `${o.module.name} ${o.module.short || ''} ${cat}`,
          html: `<span class="pk-name">${esc(o.module.name)}${o.module.short && o.module.short !== o.module.name ? ` <span class="muted">${esc(o.module.short)}</span>` : ''}</span>
                 <span class="pk-meta">${esc(moduleDeltas(kind, o.module))}</span>`,
        });
      }
      D.openPicker({
        title: slot.name,
        sub: E.designRole(kind, d),
        groups: [...byCat].map(([label, items]) => ({ label, items })),
        clearLabel: slot.required ? '' : 'Leave empty',
        onPick: (id) => {
          if (id) d.modules[sid] = id;
          else delete d.modules[sid];
          const removed = cleanup(sid);
          render();
          emit();
          if (removed.length && opts.notify) opts.notify('Removed ' + removed.join(', ') + ' (no longer fits)');
        },
      });
    });

    render();
    return {
      get: () => clone(d),
      set: (x) => { d = x && k.bases[x.base] ? clone(x) : E.newModuleDesign(kind); render(); },
      problems: () => E.validateDesign(kind, d),
    };
  };

  // ------------------------------------------------------------------ division designer
  D.mountArmy = function (root, army, opts = {}) {
    let a = E.normalizeArmy(army);
    let editing = null; // index of the tank design open in the editor
    let tankUi = null;
    const units = E.data.land.units;
    const emit = () => opts.onChange && opts.onChange(clone(a));

    root.innerHTML = `<div class="dd${opts.readOnly ? ' ro' : ''}"><div class="dd-top"></div><div class="dd-tank-editor" hidden></div></div>`;
    const top = root.querySelector('.dd-top');
    const editor = root.querySelector('.dd-tank-editor');

    function slotHtml(uid, where, c, r, extra) {
      const u = uid && units[uid];
      const data = `data-where="${where}" data-col="${c}" data-row="${r}"`;
      if (!u) {
        const locked = extra && extra.locked;
        const cls = `slot empty${locked ? ' locked' : ''}${where === 'regimental' ? ' reg' : ''}`;
        const inner = locked ? `<span class="lock" title="${esc(locked)}">${E.layout(a).needs}+</span>` : '<span class="plus">+</span>';
        if (opts.readOnly) return `<div class="${cls}"></div>`;
        return `<button type="button" class="${cls}" ${data} title="${esc(locked || (where === 'support' ? 'Add a support company' : where === 'regimental' ? 'Add regimental support' : 'Add a battalion'))}"${locked ? ' disabled' : ''}>${inner}</button>`;
      }
      const cls = `slot g-${u.group}${where === 'regimental' ? ' reg' : ''}`;
      const inner = `${D.symbol(uid)}<span class="ab">${esc(u.abbr)}</span>`;
      const title = `${u.name}${u.width ? ' · width ' + u.width : ''}`;
      return opts.readOnly
        ? `<div class="${cls}" title="${esc(title)}">${inner}</div>`
        : `<button type="button" class="${cls}" ${data} title="${esc(title)}">${inner}</button>`;
    }

    function equipmentHtml() {
      const needs = E.armyNeeds(a);
      const archs = Object.keys(needs);
      if (!archs.length) return '<p class="muted small">Equipment appears here once you add units.</p>';
      return `<div class="eq-rows">${archs.map((arch) => {
        const eq = E.data.land.equipment[arch] || { name: arch };
        const opts2 = E.equipmentOptions(a, arch);
        const chosen = E.chosenEquipment(a, arch);
        const tank = E.isTankArchetype(arch);
        let control;
        if (opts.readOnly) {
          const o = opts2.find((x) => x.id === chosen);
          control = `<span>${esc(o ? o.name : '–')}</span>`;
        } else if (!opts2.length) {
          control = `<button type="button" class="btn small" data-act="new-tank" data-arch="${esc(arch)}">Design one</button>`;
        } else {
          control = `<select data-act="equip" data-arch="${esc(arch)}">${opts2.map((o) =>
            `<option value="${esc(o.id)}"${o.id === chosen ? ' selected' : ''}>${esc(o.name)}${o.design ? ' (your design)' : o.year ? ` (${o.year})` : ''}</option>`).join('')}</select>
            ${tank ? `<button type="button" class="btn small ghost" data-act="new-tank" data-arch="${esc(arch)}" title="New design for this">+ Design</button>` : ''}`;
        }
        return `<div class="eq-row"><div class="eq-name">${esc(eq.name)}<span class="muted"> ×${Math.round(needs[arch])}</span></div><div class="eq-pick">${control}</div></div>`;
      }).join('')}</div>`;
    }

    function tanksHtml() {
      const list = a.tanks.map((t, i) => {
        const st = E.designStats('tank', t);
        const bad = E.validateDesign('tank', t).length;
        return `<li class="tk${editing === i ? ' open' : ''}">
          <div><strong>${esc(t.name || 'Tank design ' + (i + 1))}</strong>
          <span class="muted">${esc(E.designRole('tank', t))} · ${esc(E.kit('tank').bases[t.base].name)} · ${E.fmt(st.build_cost_ic, ' IC')}</span>
          ${bad ? '<span class="tag warn">needs work</span>' : ''}</div>
          ${opts.readOnly
            ? `<button type="button" class="btn small ghost" data-act="view-tank" data-i="${i}">${editing === i ? 'Hide' : 'Show'}</button>`
            : `<span class="tk-acts"><button type="button" class="btn small ghost" data-act="edit-tank" data-i="${i}">${editing === i ? 'Close' : 'Edit'}</button>
               <button type="button" class="btn small ghost" data-act="del-tank" data-i="${i}" aria-label="Delete design">Delete</button></span>`}
        </li>`;
      }).join('');
      if (opts.readOnly && !a.tanks.length) return '';
      return `<section class="dd-sec"><h3>Tank designs</h3>
        ${list ? `<ul class="tk-list">${list}</ul>` : '<p class="muted small">Tank battalions use a tank you design here, the same as the in-game tank designer.</p>'}
        ${opts.readOnly ? '' : '<button type="button" class="btn small" data-act="new-tank">+ New tank design</button>'}</section>`;
    }

    function renderTop() {
      const l = E.layout(a);
      const stats = E.armyStats(a);
      const cols = a.regiments.map((col, c) => {
        const group = E.columnGroup(a, c);
        const count = E.columnCount(a, c);
        const reg = l.regimental
          ? slotHtml(a.regimental[c], 'regimental', c, 0, { locked: !a.regimental[c] && count < l.needs ? `Needs ${l.needs} battalions in this regiment` : null })
          : '';
        const firstEmpty = col.findIndex((x) => !x);
        const cells = col.map((uid, r) => (uid || r === firstEmpty || opts.readOnly ? slotHtml(uid, 'battalion', c, r) : '<div class="slot blank"></div>')).join('');
        return `<div class="dd-col${group ? ' g-' + group : ''}" title="${esc(group ? E.data.land.groups[group] : 'Empty regiment')}">${reg}${cells}</div>`;
      }).join('');
      const support = a.support.map((uid, r) => slotHtml(uid, 'support', 0, r)).join('');
      top.innerHTML = `
        <div class="dd-layout">
          <div class="dd-main">
            ${opts.readOnly ? (a.hq ? '<div class="tag">Army HQ template</div>' : '') : `<label class="switch"><input type="checkbox" data-act="hq"${a.hq ? ' checked' : ''}> Army HQ template</label>`}
            <div class="dd-board">
              <div class="dd-supp"><div class="dd-cap">Support</div>${l.regimental ? '<div class="slot spacer"></div>' : ''}${support}</div>
              <div class="dd-regs"><div class="dd-cap">Battalions${l.regimental ? ' <span class="muted">· top row: regimental support</span>' : ''}</div><div class="dd-cols">${cols}</div></div>
            </div>
            <div class="dd-count muted small">${stats.battalions} battalion${stats.battalions === 1 ? '' : 's'} · ${stats.companies} support compan${stats.companies === 1 ? 'y' : 'ies'}</div>
          </div>
          <aside class="dd-side">
            <h3>Division stats</h3>
            ${statsList('division', stats)}
            ${opts.readOnly ? '' : problemsList(E.validateArmy(a))}
            <p class="muted small">Base values, before technologies and doctrines.</p>
          </aside>
        </div>
        <section class="dd-sec"><h3>Equipment</h3>${equipmentHtml()}</section>
        ${tanksHtml()}`;
    }

    function openEditor() {
      if (editing == null || !a.tanks[editing]) {
        editing = null;
        editor.hidden = true;
        editor.innerHTML = '';
        tankUi = null;
        return;
      }
      const i = editing;
      const t = a.tanks[i];
      editor.hidden = false;
      editor.innerHTML = `<div class="tank-ed">
        ${opts.readOnly ? `<h3>${esc(t.name || 'Tank design')}</h3>` : `<label class="field"><span>Tank design name</span><input type="text" data-act="tank-name" maxlength="60" value="${esc(t.name || '')}"></label>`}
        <div class="tank-mount"></div></div>`;
      tankUi = D.mountModules(editor.querySelector('.tank-mount'), 'tank', t, {
        readOnly: opts.readOnly,
        notify: opts.notify,
        onChange: (nd) => {
          a.tanks[i] = Object.assign({ name: a.tanks[i].name }, nd);
          renderTop();
          emit();
        },
      });
      editor.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function newTank(arch) {
      const k = E.kit('tank');
      let baseArch = arch;
      let role = 'armor';
      if (arch && !E.data.land.equipment[arch]?.designed) {
        for (const [ba, roles] of Object.entries(k.roles)) for (const [r, info] of Object.entries(roles)) if (info.id === arch) { baseArch = ba; role = r; }
      }
      const group = E.baseGroups('tank').find((g) => g.archetype === baseArch) || E.baseGroups('tank').find((g) => g.archetype === 'medium_tank_chassis');
      const dated = group.bases.filter((b) => (b.year || 0) <= 1939);
      const base = (dated.length ? dated[dated.length - 1] : group.bases[0]).id;
      const t = E.newModuleDesign('tank', base, role);
      t.name = `${E.designRole('tank', t)} design`;
      a.tanks.push(t);
      editing = a.tanks.length - 1;
      if (arch) a.equipment[arch] = 'tank:' + editing;
      renderTop();
      openEditor();
      emit();
    }

    function pickUnit(where, c, r) {
      const current = where === 'support' ? a.support[r] : where === 'regimental' ? a.regimental[c] : a.regiments[c][r];
      const options = E.unitOptions(a, where, c, r);
      const byGroup = new Map();
      for (const o of options) {
        const g = E.data.land.groups[o.unit.group] || o.unit.group;
        if (!byGroup.has(g)) byGroup.set(g, []);
        byGroup.get(g).push({
          id: o.id,
          problem: o.problem,
          current: current === o.id,
          search: `${o.unit.name} ${o.unit.abbr} ${g}`,
          html: `<span class="pk-sym g-${esc(o.unit.group)}">${D.symbol(o.id)}</span><span class="pk-name">${esc(o.unit.name)} <span class="muted">${esc(o.unit.abbr)}</span></span>
                 <span class="pk-meta">${o.unit.width ? 'Width ' + o.unit.width + ' · ' : ''}${Math.round(o.unit.manpower)} men${o.unit.dlc && o.unit.dlc.length ? ' · ' + esc(o.unit.dlc.join(', ')) : ''}</span>`,
        });
      }
      const titles = { support: 'Support company', regimental: 'Regimental support', battalion: 'Battalion' };
      D.openPicker({
        title: titles[where],
        sub: where === 'battalion' ? `Regiment ${c + 1}` : where === 'regimental' ? `Regiment ${c + 1}` : 'Division',
        groups: [...byGroup].map(([label, items]) => ({ label, items })),
        clearLabel: current ? 'Remove' : '',
        onPick: (id) => {
          if (where === 'support') a.support[r] = id;
          else if (where === 'regimental') a.regimental[c] = id;
          else a.regiments[c][r] = id;
          a = E.normalizeArmy(a);
          renderTop();
          emit();
        },
      });
    }

    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-where],[data-act]');
      if (!t || !root.contains(t) || editor.contains(t)) return;
      if (t.dataset.where && !opts.readOnly) return pickUnit(t.dataset.where, Number(t.dataset.col), Number(t.dataset.row));
      const act = t.dataset.act;
      if (act === 'new-tank') return newTank(t.dataset.arch);
      if (act === 'edit-tank' || act === 'view-tank') {
        const i = Number(t.dataset.i);
        editing = editing === i ? null : i;
        renderTop();
        openEditor();
      } else if (act === 'del-tank') {
        const i = Number(t.dataset.i);
        a.tanks.splice(i, 1);
        for (const [arch, v] of Object.entries(a.equipment)) {
          if (!String(v).startsWith('tank:')) continue;
          const n = Number(v.slice(5));
          if (n === i) delete a.equipment[arch];
          else if (n > i) a.equipment[arch] = 'tank:' + (n - 1);
        }
        if (editing === i) editing = null;
        else if (editing > i) editing--;
        renderTop();
        openEditor();
        emit();
      }
    });

    root.addEventListener('change', (e) => {
      const act = e.target.dataset.act;
      if (act === 'hq') {
        a.hq = e.target.checked;
        a = E.normalizeArmy(a);
        renderTop();
        emit();
      } else if (act === 'equip') {
        a.equipment[e.target.dataset.arch] = e.target.value;
        renderTop();
        emit();
      }
    });

    root.addEventListener('input', (e) => {
      if (e.target.dataset.act === 'tank-name' && editing != null) {
        a.tanks[editing].name = e.target.value;
        clearTimeout(root._nameTimer);
        root._nameTimer = setTimeout(() => { renderTop(); emit(); }, 250);
      }
    });

    renderTop();
    return {
      get: () => clone(a),
      set: (x) => { a = E.normalizeArmy(x); editing = null; renderTop(); openEditor(); },
      problems: () => E.validateArmy(a),
    };
  };

  // ------------------------------------------------------------------ doctrines
  D.mountDoctrines = function (root, folder, pick, opts = {}) {
    const doc = E.data.doctrines[folder];
    let p = clone(pick || {});
    if (!p.tracks) p.tracks = {};
    const emit = () => opts.onChange && opts.onChange(p.grand ? clone(p) : null);

    function render() {
      if (!doc) {
        root.innerHTML = '';
        return;
      }
      root.innerHTML = `<div class="docs">
        <label class="field"><span>Doctrine</span><select data-k="grand"><option value="">None</option>${doc.grand.map((g) =>
          `<option value="${esc(g.id)}"${g.id === p.grand ? ' selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
        ${p.grand ? doc.tracks.map((t) => `<label class="field"><span>${esc(t.name)}</span><select data-track="${esc(t.id)}"><option value="">Not picked</option>${t.subdoctrines.map((s) =>
          `<option value="${esc(s.id)}"${s.id === p.tracks[t.id] ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`).join('') : ''}
      </div>`;
    }
    root.addEventListener('change', (e) => {
      if (e.target.dataset.k === 'grand') {
        p.grand = e.target.value || undefined;
        if (!p.grand) p.tracks = {};
        render();
      } else if (e.target.dataset.track) {
        if (e.target.value) p.tracks[e.target.dataset.track] = e.target.value;
        else delete p.tracks[e.target.dataset.track];
      }
      emit();
    });
    render();
    return { get: () => (p.grand ? clone(p) : null) };
  };

  // ------------------------------------------------------------------ small previews for cards
  D.armyMini = function (army) {
    const a = E.normalizeArmy(army);
    const units = E.data.land.units;
    const cell = (uid) => (uid && units[uid] ? `<i class="g-${units[uid].group}" title="${esc(units[uid].name)}">${esc(units[uid].abbr)}</i>` : '<i class="e"></i>');
    const rows = a.regiments[0].length;
    let html = '<div class="mini"><div class="mini-supp">' + a.support.map(cell).join('') + '</div><div class="mini-cols">';
    for (const col of a.regiments) html += '<div class="mini-col">' + col.slice(0, rows).map(cell).join('') + '</div>';
    return html + '</div></div>';
  };

  D.esc = esc;
  window.FUWGDesigners = D;
})();
