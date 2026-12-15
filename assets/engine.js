/* FUWG Templates: game rules and stats for the in-site designers.
 * Works in the browser (window.FUWGEngine) and in Node (module.exports) for tests.
 * All numbers are base values: no technologies, doctrines, spirits or experience. */
(function (root) {
  'use strict';

  const E = { data: null };

  E.load = function (url) {
    if (!E._loading) {
      E._loading = fetch(url || 'data/game.json', { cache: 'no-cache' })
        .then((r) => {
          if (!r.ok) throw new Error('Could not load game data (' + r.status + ')');
          return r.json();
        })
        .then((d) => E.setData(d));
    }
    return E._loading;
  };
  E.setData = (d) => {
    tidyNames(d);
    return (E.data = d);
  };

  // Shorter slot names for the ship designer: "Front 1 Custom" -> "Front 1", "Battery" -> "Main battery".
  function tidyNames(d) {
    const hulls = d && d.naval && d.naval.hulls;
    if (!hulls) return;
    for (const h of Object.values(hulls)) {
      for (const sl of h.slots || []) {
        const m = /^(front|mid|rear)_(\d+)_custom_slot$/.exec(sl.id);
        if (m) sl.name = m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2];
        else if (sl.id === 'fixed_ship_battery_slot') sl.name = 'Main battery';
      }
    }
  }

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULT_YEAR = 1939;

  // ------------------------------------------------------------------ names
  E.MISSIONS = {
    air_superiority: 'Air superiority', interception: 'Interception', cas: 'Close air support',
    attack_logistics: 'Logistics strike', port_strike: 'Port strike', naval_bomber: 'Naval strike',
    strategic_bomber: 'Strategic bombing', naval_patrol: 'Naval patrol', recon: 'Recon',
    naval_mines_planting: 'Naval mine laying', naval_mines_sweeping: 'Naval mine sweeping',
    naval_kamikaze: 'Naval kamikaze', training: 'Training',
  };
  const ROLE_MISSION = {
    fighter: 'air_superiority', heavy_fighter: 'air_superiority', interceptor: 'interception', cas: 'cas',
    naval_bomber: 'naval_bomber', maritime_patrol_plane: 'naval_bomber', tactical_bomber: 'strategic_bomber',
    strategic_bomber: 'strategic_bomber', scout_plane: 'recon', suicide: 'naval_kamikaze',
  };
  E.typeName = (t) => (E.data && E.data.typeNames && E.data.typeNames[t]) || String(t || '').replace(/_/g, ' ');

  // ------------------------------------------------------------------ module designs (tank, ship, plane)
  E.kit = function (kind) {
    const d = E.data;
    if (kind === 'tank') return { bases: d.land.tanks.chassis, modules: d.land.tanks.modules, categories: d.land.tanks.categories, roles: d.land.tanks.roles || {} };
    if (kind === 'ship') return { bases: d.naval.hulls, modules: d.naval.modules, categories: d.naval.categories, roles: {} };
    if (kind === 'plane') return { bases: d.air.airframes, modules: d.air.modules, categories: d.air.categories, roles: {} };
    throw new Error('Unknown designer ' + kind);
  };

  const PREFERRED_BASE = { tank: 'medium_tank_chassis_1', ship: 'ship_hull_light_2', plane: 'small_plane_airframe_1' };

  /** Bases grouped by archetype, oldest first, for pickers. */
  E.baseGroups = function (kind) {
    const k = E.kit(kind);
    const groups = new Map();
    for (const [id, b] of Object.entries(k.bases)) {
      if (!groups.has(b.archetype)) groups.set(b.archetype, { archetype: b.archetype, name: b.archetypeName, bases: [] });
      groups.get(b.archetype).bases.push(Object.assign({ id }, b));
    }
    for (const g of groups.values()) g.bases.sort((a, b) => (a.year || 0) - (b.year || 0) || a.id.localeCompare(b.id));
    return [...groups.values()];
  };

  E.newModuleDesign = function (kind, baseId, role) {
    const k = E.kit(kind);
    if (!k.bases[baseId]) baseId = k.bases[PREFERRED_BASE[kind]] ? PREFERRED_BASE[kind] : Object.keys(k.bases)[0];
    const d = { base: baseId, modules: {} };
    if (kind === 'tank') d.role = role && (role === 'armor' || (k.roles[k.bases[baseId].archetype] || {})[role]) ? role : 'armor';
    for (const s of k.bases[baseId].slots) if (s.default && k.modules[s.default]) d.modules[s.id] = s.default;
    return d;
  };

  /** Switch base and keep every module that still fits. */
  E.changeBase = function (kind, design, baseId) {
    const k = E.kit(kind);
    const next = E.newModuleDesign(kind, baseId, design.role);
    const base = k.bases[next.base];
    for (const s of base.slots) {
      const old = design.modules && design.modules[s.id];
      if (old && k.modules[old]) {
        const trial = Object.assign({}, next, { modules: Object.assign({}, next.modules, { [s.id]: old }) });
        if (!E.moduleProblem(kind, trial, s.id, old)) next.modules[s.id] = old;
      }
    }
    return next;
  };

  E.designTypes = function (kind, design) {
    const k = E.kit(kind);
    const b = k.bases[design.base];
    if (!b) return [];
    if (kind === 'tank') {
      const r = design.role || 'armor';
      return r === 'armor' ? ['armor'] : ['armor', r];
    }
    if (kind === 'plane') {
      let t = (b.type || [])[0];
      if (b.typeOverride) {
        const m = k.modules[design.modules[b.typeOverride]];
        const allowed = b.allowedTypes || [];
        const add = ((m && m.addTypes) || []).filter((x) => !allowed.length || allowed.includes(x));
        if (add.length) t = add[0];
      }
      return t ? [t] : [];
    }
    const types = new Set(b.type || []);
    for (const mid of Object.values(design.modules)) {
      const m = k.modules[mid];
      ((m && m.addTypes) || []).forEach((t) => types.add(t));
    }
    if (types.has('capital_ship')) types.delete('screen_ship');
    return [...types].filter((t) => ['screen_ship', 'capital_ship', 'carrier', 'submarine'].includes(t));
  };

  /** What the design is called in game: "Medium Tank Destroyer", "Heavy Fighter", "Light cruiser"... */
  E.designRole = function (kind, design) {
    const k = E.kit(kind);
    const b = k.bases[design.base];
    if (!b) return '';
    if (kind === 'tank') {
      const r = design.role || 'armor';
      if (r === 'armor') return b.archetypeName;
      const info = (k.roles[b.archetype] || {})[r];
      return info ? info.name : b.archetypeName;
    }
    const types = E.designTypes(kind, design);
    if (kind === 'plane') return types.length ? E.typeName(types[0]) : b.archetypeName;
    const a = b.archetype;
    if (a === 'ship_hull_cruiser') return types.includes('capital_ship') ? 'Heavy cruiser' : 'Light cruiser';
    if (a === 'ship_hull_light') return 'Destroyer';
    if (a === 'ship_hull_heavy') return 'Battleship';
    if (a === 'ship_hull_carrier') return 'Carrier';
    if (a === 'ship_hull_submarine') return 'Submarine';
    return b.archetypeName;
  };

  /** The equipment archetype a tank design produces (a medium chassis with role anti_tank is a medium_tank_destroyer_chassis). */
  E.tankArchetype = function (design) {
    const k = E.kit('tank');
    const b = k.bases[design.base];
    if (!b) return null;
    const r = design.role || 'armor';
    if (r === 'armor') return b.archetype;
    const info = (k.roles[b.archetype] || {})[r];
    return info ? info.id : b.archetype;
  };

  E.tankRoles = function (baseId) {
    const k = E.kit('tank');
    const b = k.bases[baseId];
    if (!b) return [];
    const out = [{ id: 'armor', name: b.archetypeName }];
    for (const [r, info] of Object.entries(k.roles[b.archetype] || {})) out.push({ id: r, name: info.name });
    return out;
  };

  E.slotCategories = function (kind, design, slot) {
    const k = E.kit(kind);
    const cats = new Set(slot.categories);
    for (const mid of Object.values(design.modules)) {
      const m = k.modules[mid];
      if (m && m.slotCategories && m.slotCategories[slot.id]) m.slotCategories[slot.id].forEach((c) => cats.add(c));
    }
    return cats;
  };

  /** null when the module can go in that slot, otherwise a short reason. */
  E.moduleProblem = function (kind, design, slotId, mid) {
    const k = E.kit(kind);
    const b = k.bases[design.base];
    const m = k.modules[mid];
    const slot = b && b.slots.find((s) => s.id === slotId);
    if (!m || !slot) return 'Unknown module';
    if (!E.slotCategories(kind, design, slot).has(m.category)) return 'Does not fit this slot';
    const others = Object.entries(design.modules).filter(([s, x]) => s !== slotId && x && k.modules[x]);
    for (const [, x] of others) {
      const o = k.modules[x];
      if ((o.forbidCategories || []).includes(m.category) || (m.forbidCategories || []).includes(o.category)) return 'Not allowed with ' + o.name;
    }
    for (const lim of b.limits || []) {
      const hits = lim.module ? lim.module === mid : lim.category === m.category;
      if (!hits) continue;
      const n = others.filter(([, x]) => (lim.module ? x === lim.module : k.modules[x].category === lim.category)).length;
      if (n + 1 > lim.max) return lim.max === 0 ? 'Not allowed on this design' : 'At most ' + lim.max + ' per design';
    }
    if (kind === 'tank') {
      const role = design.role || 'armor';
      const exact = role === 'armor' ? 'armor' : null;
      const roleName = E.designRole('tank', design);
      if ((m.forbidTypes || []).includes(role)) return 'Not allowed on a ' + roleName;
      if (exact && (m.forbidExact || []).includes(exact)) return 'Only for another role, not a plain tank';
      for (const [, x] of others) {
        const o = k.modules[x];
        if (exact && (o.forbidExactForCategory || {})[m.category] === exact) return 'Not allowed with ' + o.name + ' on a plain tank';
        if (exact && (m.forbidExactForCategory || {})[o.category] === exact) return 'Not allowed with ' + o.name + ' on a plain tank';
      }
    }
    return null;
  };

  /** Modules that could go in a slot, with the reason for the ones that can't. */
  E.slotOptions = function (kind, design, slotId) {
    const k = E.kit(kind);
    const b = k.bases[design.base];
    const slot = b.slots.find((s) => s.id === slotId);
    const cats = E.slotCategories(kind, design, slot);
    const out = [];
    for (const [id, m] of Object.entries(k.modules)) {
      if (!cats.has(m.category)) continue;
      out.push({ id, module: m, problem: E.moduleProblem(kind, design, slotId, id) });
    }
    const catOrder = [...cats];
    out.sort((a, b2) => catOrder.indexOf(a.module.category) - catOrder.indexOf(b2.module.category) ||
      (a.module.add.build_cost_ic || 0) - (b2.module.add.build_cost_ic || 0) || a.module.name.localeCompare(b2.module.name));
    return out;
  };

  function accumulate(acc, add, multiply, average) {
    for (const [s, v] of Object.entries(add || {})) acc.add[s] = (acc.add[s] || 0) + v;
    for (const [s, v] of Object.entries(multiply || {})) acc.mul[s] = (acc.mul[s] || 0) + v;
    for (const [s, v] of Object.entries(average || {})) {
      acc.avg[s] = (acc.avg[s] || 0) + v;
      acc.n[s] = (acc.n[s] || 0) + 1;
    }
  }

  E.planeMissions = function (design) {
    const k = E.kit('plane');
    const set = new Set();
    for (const mid of Object.values(design.modules)) {
      const m = k.modules[mid];
      if (m) (m.allowMissions || []).forEach((x) => set.add(x));
    }
    const role = E.designTypes('plane', design)[0];
    const list = [...set];
    const pref = ROLE_MISSION[role];
    if (pref && list.includes(pref)) list.splice(list.indexOf(pref), 1), list.unshift(pref);
    return list;
  };

  /** (base + sum of module add_stats x chassis multiplier + module averages) x (1 + sum of multiply_stats) */
  E.designStats = function (kind, design, mission) {
    const k = E.kit(kind);
    const b = k.bases[design.base];
    if (!b) return {};
    const out = Object.assign({}, b.stats);
    const acc = { add: {}, mul: {}, avg: {}, n: {} };
    for (const mid of Object.values(design.modules)) {
      const m = k.modules[mid];
      if (!m) continue;
      accumulate(acc, m.add, m.multiply, m.average);
      if (mission) for (const ms of m.missions || []) if (ms.limit.includes(mission)) accumulate(acc, ms.add, ms.multiply, ms.average);
    }
    const mult = b.moduleAddMultiplier || {};
    for (const [s, v] of Object.entries(acc.add)) out[s] = (out[s] || 0) + v * (1 + (mult[s] || 0));
    for (const [s, v] of Object.entries(acc.avg)) out[s] = (out[s] || 0) + v / acc.n[s];
    for (const [s, v] of Object.entries(acc.mul)) out[s] = (out[s] || 0) * (1 + v);
    if (kind === 'tank' && design.role && design.role !== 'armor') {
      const info = (k.roles[b.archetype] || {})[design.role];
      if (info && info.hardness != null) out.hardness = info.hardness;
    }
    return out;
  };

  /** Problems that stop the design being buildable in game. */
  E.validateDesign = function (kind, design) {
    const k = E.kit(kind);
    const b = k.bases[design.base];
    const problems = [];
    if (!b) return [{ text: 'Pick a ' + (kind === 'ship' ? 'hull' : kind === 'plane' ? 'airframe' : 'chassis') }];
    for (const s of b.slots) {
      const mid = design.modules[s.id];
      if (!mid) {
        if (s.required) problems.push({ slot: s.id, text: s.name + ' needs a module' });
        continue;
      }
      const p = E.moduleProblem(kind, design, s.id, mid);
      if (p) problems.push({ slot: s.id, text: s.name + ': ' + p });
    }
    if (kind === 'tank' && design.role && design.role !== 'armor') {
      const ok = Object.values(design.modules).some((mid) => ((k.modules[mid] || {}).allowTypes || []).includes(design.role));
      if (!ok) problems.push({ text: 'A ' + E.designRole('tank', design) + ' needs a weapon made for that role' });
    }
    if (kind === 'plane') {
      const st = E.designStats('plane', design);
      if ((st.thrust || 0) < (st.weight || 0)) problems.push({ text: 'Too heavy: weight ' + fmt(st.weight) + ' is more than thrust ' + fmt(st.thrust) });
    }
    return problems;
  };

  // ------------------------------------------------------------------ stat display
  E.STATS = {
    tank: [
      ['soft_attack', 'Soft attack'], ['hard_attack', 'Hard attack'], ['ap_attack', 'Piercing'], ['air_attack', 'Air attack'],
      ['defense', 'Defense'], ['breakthrough', 'Breakthrough'], ['armor_value', 'Armor'], ['hardness', 'Hardness', '%'],
      ['maximum_speed', 'Speed', ' km/h'], ['reliability', 'Reliability', '%'], ['entrenchment', 'Entrenchment'], ['recon', 'Recon'],
      ['fuel_consumption', 'Fuel usage'], ['build_cost_ic', 'Production cost', ' IC'],
    ],
    ship: [
      ['lg_attack', 'Light attack'], ['lg_armor_piercing', 'Light piercing'], ['hg_attack', 'Heavy attack'], ['hg_armor_piercing', 'Heavy piercing'],
      ['torpedo_attack', 'Torpedo attack'], ['sub_attack', 'Depth charges'], ['anti_air_attack', 'Anti-air'], ['armor_value', 'Armor'],
      ['max_strength', 'HP'], ['naval_speed', 'Speed', ' kn'], ['naval_range', 'Range', ' km'], ['surface_detection', 'Surface detection'],
      ['sub_detection', 'Sub detection'], ['surface_visibility', 'Surface visibility'], ['sub_visibility', 'Sub visibility'],
      ['carrier_size', 'Deck size'], ['mines_planting', 'Mine laying'], ['mines_sweeping', 'Mine sweeping'],
      ['reliability', 'Reliability', '%'], ['fuel_consumption', 'Fuel usage'], ['build_cost_ic', 'Production cost', ' IC'], ['manpower', 'Manpower'],
    ],
    plane: [
      ['air_attack', 'Air attack'], ['air_defence', 'Air defense'], ['air_agility', 'Agility'], ['maximum_speed', 'Speed', ' km/h'],
      ['air_range', 'Range', ' km'], ['air_ground_attack', 'Ground attack'], ['air_bombing', 'Strategic bombing'],
      ['naval_strike_attack', 'Naval attack'], ['naval_strike_targetting', 'Naval targeting'], ['surface_detection', 'Surface detection'],
      ['sub_detection', 'Sub detection'], ['mines_planting', 'Mine laying'], ['mines_sweeping', 'Mine sweeping'],
      ['reliability', 'Reliability', '%'], ['thrust', 'Thrust'], ['weight', 'Weight'], ['fuel_consumption', 'Fuel usage'],
      ['build_cost_ic', 'Production cost', ' IC'],
    ],
    division: [
      ['width', 'Combat width'], ['manpower', 'Manpower'], ['hp', 'HP'], ['org', 'Organization'],
      ['speed', 'Speed', ' km/h'], ['soft_attack', 'Soft attack'], ['hard_attack', 'Hard attack'], ['air_attack', 'Air attack'],
      ['defense', 'Defense'], ['breakthrough', 'Breakthrough'], ['armor', 'Armor'], ['piercing', 'Piercing'],
      ['hardness', 'Hardness', '%'], ['supply', 'Supply use'], ['training', 'Training time', ' days'], ['ic', 'Production cost', ' IC'],
    ],
  };
  const ALWAYS = new Set(['soft_attack', 'hard_attack', 'defense', 'breakthrough', 'armor_value', 'maximum_speed', 'build_cost_ic',
    'lg_attack', 'hg_attack', 'torpedo_attack', 'anti_air_attack', 'naval_speed', 'max_strength', 'air_attack', 'air_defence', 'air_agility',
    'width', 'manpower', 'hp', 'org', 'speed', 'armor', 'piercing', 'ic', 'thrust', 'weight']);

  function fmt(v, unit) {
    if (v == null || !isFinite(v)) return '–';
    if (unit === '%') return Math.round(v * 1000) / 10 + '%';
    const abs = Math.abs(v);
    const r = abs >= 100 ? Math.round(v) : abs >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
    return r.toLocaleString('en-GB') + (unit || '');
  }
  E.fmt = fmt;

  /** [{key, label, value, text}] for display, leaving out stats that are zero and not core. */
  E.statRows = function (kind, stats) {
    return E.STATS[kind]
      .filter(([key]) => ALWAYS.has(key) || (stats[key] && Math.abs(stats[key]) > 1e-9))
      .map(([key, label, unit]) => ({ key, label, value: stats[key] || 0, text: fmt(stats[key] || 0, unit) }));
  };

  // ------------------------------------------------------------------ divisions
  E.layout = function (army) {
    const l = E.data.land.layout;
    return army && army.hq
      ? { regiments: l.hq.regiments, rows: l.hq.rows, support: l.hq.support, regimental: 0, needs: l.regimentalNeeds }
      : { regiments: l.regiments, rows: l.rows, support: l.support, regimental: l.regimentalSupport, needs: l.regimentalNeeds };
  };

  E.newArmy = function () {
    const l = E.layout({});
    return {
      hq: false,
      regiments: Array.from({ length: l.regiments }, () => Array(l.rows).fill(null)),
      regimental: Array(l.regiments).fill(null),
      support: Array(l.support).fill(null),
      equipment: {},
      tanks: [],
    };
  };

  /** Make an army design fit the layout (sizes, compact columns, drop what is no longer allowed). */
  E.normalizeArmy = function (army) {
    const a = Object.assign(E.newArmy(), clone(army || {}));
    const l = E.layout(a);
    const units = E.data.land.units;
    const okHere = (uid) => units[uid] && (a.hq ? units[uid].armyHq : units[uid].nonArmyHq);
    const regs = [];
    for (let c = 0; c < l.regiments; c++) {
      const col = ((a.regiments || [])[c] || []).filter((uid) => okHere(uid) && !units[uid].support);
      const group = col.length ? units[col[0]].group : null;
      const kept = col.filter((uid) => units[uid].group === group).slice(0, l.rows);
      while (kept.length < l.rows) kept.push(null);
      regs.push(kept);
    }
    a.regiments = regs;
    a.regimental = Array.from({ length: l.regiments }, (_, c) => {
      const uid = (army && army.regimental || [])[c];
      if (!l.regimental || !uid || !okHere(uid)) return null;
      return E.regimentalProblem(a, c, uid) ? null : uid;
    });
    const sup = (a.support || []).filter((uid) => okHere(uid) && units[uid].support && units[uid].divisional).slice(0, l.support);
    while (sup.length < l.support) sup.push(null);
    a.support = sup;
    a.tanks = (a.tanks || []).filter((t) => t && E.kit('tank').bases[t.base]);
    return a;
  };

  E.columnGroup = function (army, c, exceptRow) {
    const units = E.data.land.units;
    const col = army.regiments[c] || [];
    for (let r = 0; r < col.length; r++) if (r !== exceptRow && col[r] && units[col[r]]) return units[col[r]].group;
    return null;
  };

  E.columnCount = (army, c) => (army.regiments[c] || []).filter(Boolean).length;

  E.regimentalProblem = function (army, c, uid) {
    const u = E.data.land.units[uid];
    const l = E.layout(army);
    if (!u) return 'Unknown company';
    if (!l.regimental) return 'No regimental support in this template';
    if (E.columnCount(army, c) < l.needs) return 'Needs ' + l.needs + ' battalions in this regiment';
    const g = E.columnGroup(army, c);
    if (u.allowedGroups && u.allowedGroups.length && !u.allowedGroups.includes(g)) return 'Not for ' + (E.data.land.groups[g] || g) + ' regiments';
    return null;
  };

  /** Units for a slot: {where: 'battalion'|'support'|'regimental', column, row}. Each with problem or null. */
  E.unitOptions = function (army, where, column, row) {
    const units = E.data.land.units;
    const out = [];
    const group = where === 'battalion' ? E.columnGroup(army, column, row) : null;
    const usedSupport = new Map();
    if (where === 'support') army.support.forEach((uid, i) => { if (uid && i !== row) usedSupport.set(uid, true); });
    for (const [id, u] of Object.entries(units)) {
      if (army.hq ? !u.armyHq : !u.nonArmyHq) continue;
      let problem = null;
      if (where === 'battalion') {
        if (u.support) continue;
        if (group && u.group !== group) problem = 'This regiment is ' + (E.data.land.groups[group] || group);
      } else if (where === 'support') {
        if (!u.support || !u.divisional) continue;
        if (usedSupport.has(id)) problem = 'Already in the template';
        else if (u.sameSupportType && army.support.some((x, i) => i !== row && x && units[x] && units[x].sameSupportType === u.sameSupportType)) problem = 'Already has this kind of company';
      } else {
        if (!u.support || u.divisional || !(u.allowedGroups || []).length) continue;
        problem = E.regimentalProblem(army, column, id);
      }
      out.push({ id, unit: u, problem });
    }
    const order = Object.keys(E.data.land.groups);
    out.sort((a, b) => order.indexOf(a.unit.group) - order.indexOf(b.unit.group) || a.unit.name.localeCompare(b.unit.name));
    return out;
  };

  E.isTankArchetype = (arch) => !!(E.data.land.equipment[arch] && E.data.land.equipment[arch].designed) ||
    Object.values(E.data.land.tanks.roles || {}).some((r) => Object.values(r).some((x) => x.id === arch));

  /** Equipment choices for an archetype: pre-built variants plus this army's tank designs that make it. */
  E.equipmentOptions = function (army, arch) {
    const eq = E.data.land.equipment[arch];
    const chassis = E.data.land.tanks.chassis;
    const out = [];
    (army.tanks || []).forEach((t, i) => {
      if (E.tankArchetype(t) === arch) out.push({ id: 'tank:' + i, name: t.name || ('Design ' + (i + 1)), design: true });
    });
    for (const v of (eq && eq.variants) || []) {
      if (chassis[v.id]) continue; // an empty chassis is not something you can field
      out.push({ id: v.id, name: v.name, year: v.year });
    }
    return out;
  };

  E.defaultEquipment = function (army, arch) {
    const opts = E.equipmentOptions(army, arch);
    const design = opts.find((o) => o.design);
    if (design) return design.id;
    const dated = opts.filter((o) => !o.design && (o.year || 0) <= DEFAULT_YEAR);
    return (dated.length ? dated[dated.length - 1] : opts[0] || {}).id || null;
  };

  E.chosenEquipment = function (army, arch) {
    const pick = (army.equipment || {})[arch];
    const opts = E.equipmentOptions(army, arch);
    return opts.some((o) => o.id === pick) ? pick : E.defaultEquipment(army, arch);
  };

  E.equipmentStats = function (army, arch) {
    const id = E.chosenEquipment(army, arch);
    if (!id) return null;
    if (id.startsWith('tank:')) {
      const t = army.tanks[Number(id.slice(5))];
      return t ? E.designStats('tank', t) : null;
    }
    const v = ((E.data.land.equipment[arch] || {}).variants || []).find((x) => x.id === id);
    return v ? v.stats : null;
  };

  /** Archetypes the army needs, with how many of each. */
  E.armyNeeds = function (army) {
    const units = E.data.land.units;
    const need = {};
    for (const uid of E.armyUnits(army)) for (const [a, n] of Object.entries(units[uid].need || {})) need[a] = (need[a] || 0) + n;
    return need;
  };

  E.armyUnits = function (army) {
    const out = [];
    for (const col of army.regiments || []) for (const uid of col || []) if (uid && E.data.land.units[uid]) out.push(uid);
    for (const uid of army.regimental || []) if (uid && E.data.land.units[uid]) out.push(uid);
    for (const uid of army.support || []) if (uid && E.data.land.units[uid]) out.push(uid);
    return out;
  };

  const SUM = ['soft_attack', 'hard_attack', 'defense', 'breakthrough', 'air_attack'];

  E.subunitStats = function (army, uid) {
    const u = E.data.land.units[uid];
    const s = { soft_attack: 0, hard_attack: 0, defense: 0, breakthrough: 0, air_attack: 0, ap_attack: 0, armor_value: 0, hardness: 0, maximum_speed: 0, ic: 0 };
    for (const [arch, count] of Object.entries(u.need || {})) {
      const st = E.equipmentStats(army, arch);
      if (!st) continue;
      for (const k of SUM) s[k] += st[k] || 0;
      s.ap_attack = Math.max(s.ap_attack, st.ap_attack || 0);
      s.armor_value = Math.max(s.armor_value, st.armor_value || 0);
      s.hardness = Math.max(s.hardness, st.hardness || 0);
      s.maximum_speed = Math.max(s.maximum_speed, st.maximum_speed || 0);
      s.ic += count * (st.build_cost_ic || 0);
    }
    for (const [k, v] of Object.entries(u.mods || {})) if (k in s && k !== 'ic') s[k] *= 1 + v;
    return s;
  };

  E.armyStats = function (army) {
    const units = E.data.land.units;
    const list = E.armyUnits(army);
    const t = { width: 0, manpower: 0, hp: 0, org: 0, speed: 0, soft_attack: 0, hard_attack: 0, air_attack: 0, defense: 0, breakthrough: 0,
      armor: 0, piercing: 0, hardness: 0, supply: 0, training: 0, ic: 0, battalions: 0, companies: 0 };
    if (!list.length) return t;
    const subs = list.map((uid) => ({ uid, u: units[uid], s: E.subunitStats(army, uid) }));
    // Support companies boost some battalions (for example artillery companies for line artillery)
    for (const sup of subs) {
      for (const bm of sup.u.battalionMult || []) {
        for (const x of subs) {
          if (x === sup || !(x.u.categories || []).includes(bm.category)) continue;
          for (const [k, v] of Object.entries(bm.stats || {})) if (k in x.s && k !== 'ic') x.s[k] *= 1 + v;
        }
      }
    }
    let armorMax = 0, armorSum = 0, apMax = 0, apSum = 0, hardSum = 0, orgSum = 0, speed = Infinity;
    for (const { u, s } of subs) {
      t.width += u.width || 0;
      t.manpower += u.manpower || 0;
      t.hp += u.hp || 0;
      orgSum += u.org || 0;
      t.supply += u.supply || 0;
      t.training = Math.max(t.training, u.training || 0);
      for (const k of SUM) t[k] += s[k];
      armorMax = Math.max(armorMax, s.armor_value);
      armorSum += s.armor_value;
      apMax = Math.max(apMax, s.ap_attack);
      apSum += s.ap_attack;
      hardSum += s.hardness;
      t.ic += s.ic;
      if (u.affectsSpeed !== false && s.maximum_speed > 0) speed = Math.min(speed, s.maximum_speed);
      if (u.support) t.companies++;
      else t.battalions++;
    }
    const n = subs.length;
    t.org = orgSum / n;
    t.armor = 0.3 * armorMax + 0.7 * (armorSum / n);
    t.piercing = 0.4 * apMax + 0.6 * (apSum / n);
    t.hardness = hardSum / n;
    t.speed = speed === Infinity ? 0 : speed;
    return t;
  };

  E.validateArmy = function (army) {
    const problems = [];
    const units = E.data.land.units;
    if (!E.armyUnits(army).some((uid) => !units[uid].support)) problems.push({ text: 'Add at least one battalion' });
    army.regimental.forEach((uid, c) => {
      if (uid) {
        const p = E.regimentalProblem(army, c, uid);
        if (p) problems.push({ text: units[uid].name + ': ' + p });
      }
    });
    for (const arch of Object.keys(E.armyNeeds(army))) {
      if (!E.chosenEquipment(army, arch)) {
        const name = (E.data.land.equipment[arch] || {}).name || arch;
        problems.push({ text: 'Design a tank for ' + name + ' (Tank designs below)', arch });
      }
    }
    (army.tanks || []).forEach((t, i) => {
      for (const p of E.validateDesign('tank', t)) problems.push({ text: (t.name || 'Tank design ' + (i + 1)) + ': ' + p.text, tank: i });
    });
    return problems;
  };

  // ------------------------------------------------------------------ doctrines
  E.doctrineFolder = (type) => ({ army: 'land', ship: 'naval', plane: 'air' }[type]);

  E.doctrineSummary = function (folder, pick) {
    const d = E.data && E.data.doctrines && E.data.doctrines[folder];
    if (!d || !pick || !pick.grand) return null;
    const g = d.grand.find((x) => x.id === pick.grand);
    const subs = [];
    for (const t of d.tracks) {
      const sid = (pick.tracks || {})[t.id];
      const s = sid && t.subdoctrines.find((x) => x.id === sid);
      if (s) subs.push({ track: t.name, name: s.name });
    }
    return g ? { grand: g.name, subs } : null;
  };

  if (typeof module === 'object' && module.exports) module.exports = E;
  else root.FUWGEngine = E;
})(typeof window !== 'undefined' ? window : globalThis);
