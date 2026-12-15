#!/usr/bin/env python3
"""Build the designer data for the FUWG Templates site from the game and mod files.

Usage:
  python tools/extract_game_data.py --game "G:/SteamLibrary/steamapps/common/Hearts of Iron IV" \
      --mod "G:/SteamLibrary/steamapps/workshop/content/394360/3000971521" --out data/game.json

Mod files replace game files with the same relative path, the same way the game loads them.
Only names and numbers are extracted: no art, icons or text descriptions.
"""
import argparse
import glob
import json
import os
import re
import sys
from datetime import datetime, timezone

# ---------------------------------------------------------------- script parser
TOKEN = re.compile(r'''
    (?P<ws>\s+) |
    (?P<comment>\#[^\n]*) |
    (?P<str>"(?:[^"\\]|\\.)*") |
    (?P<op><=|>=|!=|==|=|<|>|\?=) |
    (?P<lb>\{) | (?P<rb>\}) |
    (?P<atom>[^\s=<>{}"\#!?]+)
''', re.X)


def parse(text):
    toks = []
    for m in TOKEN.finditer(text):
        kind = m.lastgroup
        if kind in ('ws', 'comment'):
            continue
        toks.append((kind, m.group()[1:-1] if kind == 'str' else m.group()))
    pos = 0

    def block():
        nonlocal pos
        items = []
        while pos < len(toks):
            kind, val = toks[pos]
            pos += 1
            if kind == 'rb':
                return items
            if kind == 'lb':
                items.append(block())
                continue
            if pos < len(toks) and toks[pos][0] == 'op':
                op = toks[pos][1]
                pos += 1
                if pos >= len(toks):
                    break
                k2, v2 = toks[pos]
                pos += 1
                items.append((val, op, block() if k2 == 'lb' else v2))
            else:
                items.append(val)
        return items

    return block()


NUMBER = re.compile(r'-?(\d+\.?\d*|\.\d+)')


def num(v):
    # Only plain numbers: words such as "INF" or "nan" stay text.
    if isinstance(v, str) and NUMBER.fullmatch(v):
        return float(v)
    return v


def to_dict(items):
    """Key/value pairs become a dict (repeated keys become lists); a block of bare words becomes a list."""
    if not isinstance(items, list):
        return num(items)
    if items and all(not isinstance(i, tuple) for i in items):
        return [to_dict(i) if isinstance(i, list) else i for i in items]
    out, multi = {}, set()
    for it in items:
        if not isinstance(it, tuple):
            out.setdefault('_values', []).append(to_dict(it) if isinstance(it, list) else it)
            continue
        k, _op, v = it
        v = to_dict(v) if isinstance(v, list) else num(v)
        if k in out:
            if k not in multi:
                out[k] = [out[k]]
                multi.add(k)
            out[k].append(v)
        else:
            out[k] = v
    return out


def load_script(path):
    with open(path, encoding='utf-8-sig', errors='replace') as f:
        return to_dict(parse(f.read()))


# ---------------------------------------------------------------- file layering
class Layers:
    def __init__(self, game, mod):
        self.roots = [r for r in (game, mod) if r]

    def files(self, pattern):
        """Files matching pattern (relative, glob); a mod file replaces the game file with the same path."""
        found = {}
        for root in self.roots:
            for p in glob.glob(os.path.join(root, pattern), recursive=True):
                rel = os.path.relpath(p, root).replace('\\', '/').lower()
                found[rel] = p
        return [found[k] for k in sorted(found)]


LOC_LINE = re.compile(r'^\s*([\w.\-]+):\d*\s*"(.*)"\s*(?:#.*)?$')
COLOR_CODES = re.compile(r'§.|£\S+|\$\w+\$')


def load_loc(layers):
    loc = {}
    for root in layers.roots:  # mod after game, so the mod wins
        for p in sorted(glob.glob(os.path.join(root, 'localisation', 'english', '**', '*.yml'), recursive=True)):
            with open(p, encoding='utf-8-sig', errors='replace') as f:
                for line in f:
                    m = LOC_LINE.match(line)
                    if m:
                        loc[m.group(1)] = COLOR_CODES.sub('', m.group(2)).replace('\\n', ' ').strip()
    return loc


def humanize(key):
    return re.sub(r'\s+', ' ', key.replace('_', ' ')).strip().capitalize()


def resolve_loc(loc, key, depth=0):
    text = loc.get(key)
    if text is None:
        return None
    # $other_key$ references
    m = re.fullmatch(r'\$([\w.\-]+)\$', text)
    if m and depth < 3:
        return resolve_loc(loc, m.group(1), depth + 1) or text
    return text


def as_list(v):
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


def yes(v, default=False):
    if v is None:
        return default
    return str(v).lower() == 'yes'


def numbers(d, skip=()):
    return {k: v for k, v in d.items() if isinstance(v, float) and k not in skip}


def clean_num(v):
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if isinstance(v, float):
        return round(v, 4)
    return v


def tidy(o):
    if isinstance(o, dict):
        return {k: tidy(v) for k, v in o.items() if v not in (None, [], {}, '')}
    if isinstance(o, list):
        return [tidy(v) for v in o]
    return clean_num(o)


# ---------------------------------------------------------------- equipment
def load_equipment(layers):
    equip = {}
    for f in layers.files('common/units/equipment/*.txt') + layers.files('common/units/equipment/**/*.txt'):
        d = load_script(f)
        block = d.get('equipments')
        for blk in as_list(block):
            if isinstance(blk, dict):
                for k, v in blk.items():
                    if isinstance(v, dict):
                        v['_file'] = os.path.basename(f)
                        v['_id'] = k
                        equip[k] = v
    return equip


def load_modules(layers):
    mods = {}
    for f in layers.files('common/units/equipment/modules/*.txt'):
        d = load_script(f)
        for blk in as_list(d.get('equipment_modules')):
            if isinstance(blk, dict):
                for k, v in blk.items():
                    if isinstance(v, dict) and 'category' in v:
                        v['_file'] = os.path.basename(f)
                        mods[k] = v
    return mods


SKIP_STATS = {'year', 'priority', 'visual_level', 'interface_overview_category_index'}


def equipment_stats(equip, eid):
    """Archetype stats overlaid with the variant's own stats."""
    e = equip.get(eid, {})
    arch = equip.get(e.get('archetype'), {}) if e.get('archetype') else {}
    stats = numbers(arch, SKIP_STATS)
    stats.update(numbers(e, SKIP_STATS))
    return stats


def resolve_slots(equip, eid, seen=None):
    seen = seen or set()
    if eid in seen or eid not in equip:
        return {}
    seen.add(eid)
    e = equip[eid]
    parent = e.get('parent') if isinstance(e.get('parent'), str) else None
    parent_slots = resolve_slots(equip, parent, seen) if parent else {}
    if not parent_slots and e.get('archetype'):
        parent_slots = resolve_slots(equip, e['archetype'], seen)
    own = e.get('module_slots')
    if isinstance(own, list):  # defined more than once: later blocks win
        merged = {}
        for blk in own:
            if isinstance(blk, dict):
                merged.update(blk)
        own = merged or None
    if own is None or own == 'inherit':
        return parent_slots
    out = {}
    copies = []
    for slot, spec in own.items():
        if slot.startswith('_'):
            continue
        if isinstance(spec, list):  # slot written twice: the last one wins
            spec = spec[-1]
        if spec == 'inherit':
            if slot in parent_slots:
                out[slot] = parent_slots[slot]
        elif isinstance(spec, dict):
            out[slot] = spec
        elif isinstance(spec, str):
            # "mid_2_custom_slot = mid_1_custom_slot" copies another slot of this hull
            copies.append((slot, spec))
            out[slot] = None  # keep the slot's place in the order
    for slot, src in copies:
        out[slot] = out.get(src) or parent_slots.get(src)
    return {k: v for k, v in out.items() if v is not None}


def resolve_defaults(equip, eid, seen=None):
    seen = seen or set()
    if eid in seen or eid not in equip:
        return {}
    seen.add(eid)
    e = equip[eid]
    base = {}
    parent = e.get('parent') if isinstance(e.get('parent'), str) else None
    if parent:
        base = resolve_defaults(equip, parent, seen)
    elif e.get('archetype'):
        base = resolve_defaults(equip, e['archetype'], seen)
    own = e.get('default_modules')
    if isinstance(own, dict):
        base = {**base, **{k: v for k, v in own.items() if not k.startswith('_')}}
    return base


def module_entry(m, loc, mid):
    def stat_block(name):
        b = m.get(name)
        return {k: clean_num(v) for k, v in b.items() if isinstance(v, float)} if isinstance(b, dict) else {}
    entry = {
        'name': resolve_loc(loc, mid) or humanize(mid),
        'short': resolve_loc(loc, mid + '_short'),
        'category': m.get('category'),
        'add': stat_block('add_stats'),
        'multiply': stat_block('multiply_stats'),
        'average': stat_block('add_average_stats'),
    }
    if isinstance(m.get('xp_cost'), float):
        entry['xp'] = m['xp_cost']
    # Rules the designers enforce
    entry['addTypes'] = [t for t in as_list(m.get('add_equipment_type')) if isinstance(t, str)]
    entry['allowTypes'] = [t for t in as_list(m.get('allow_equipment_type')) if isinstance(t, str)]
    entry['forbidTypes'] = [t for t in as_list(m.get('forbid_equipment_type')) if isinstance(t, str)]
    entry['forbidExact'] = [t for t in as_list(m.get('forbid_equipment_type_exact_match')) if isinstance(t, str)]
    fe = m.get('forbid_equipment_type_exact_match_for_category')
    entry['forbidExactForCategory'] = {k: v for k, v in fe.items() if isinstance(v, str)} if isinstance(fe, dict) else {}
    amc = m.get('allowed_module_categories')
    entry['slotCategories'] = {k: as_list(v) for k, v in amc.items() if not k.startswith('_')} if isinstance(amc, dict) else {}
    entry['forbidCategories'] = [c for c in as_list(m.get('forbid_module_categories')) if isinstance(c, str)]
    # Plane stats that only count on some missions (torpedoes only on naval strike, and so on)
    entry['allowMissions'] = [t for t in as_list(m.get('allow_mission_type')) if isinstance(t, str)]
    missions = []
    for mts in as_list(m.get('mission_type_stats')):
        if isinstance(mts, dict):
            sub = {'limit': [t for t in as_list(mts.get('limit')) if isinstance(t, str)]}
            for key, name in (('add', 'add_stats'), ('multiply', 'multiply_stats'), ('average', 'add_average_stats')):
                b = mts.get(name)
                sub[key] = {k: clean_num(v) for k, v in b.items() if isinstance(v, float)} if isinstance(b, dict) else {}
            missions.append(sub)
    entry['missions'] = missions
    return entry


def count_limits(equip, eid):
    """module_count_limit blocks from the variant, its parents and its archetype ("count < N" allows N-1)."""
    limits, seen, cur = [], set(), eid
    while cur and cur not in seen and cur in equip:
        seen.add(cur)
        e = equip[cur]
        for lim in as_list(e.get('module_count_limit')):
            if isinstance(lim, dict) and isinstance(lim.get('count'), float):
                key = 'module' if 'module' in lim else 'category' if 'category' in lim else None
                if key and isinstance(lim[key], str) and not any(l.get(key) == lim[key] for l in limits):
                    limits.append({key: lim[key], 'max': int(lim['count']) - 1})
        parent = e.get('parent') if isinstance(e.get('parent'), str) else None
        cur = parent or (e.get('archetype') if cur != e.get('archetype') else None)
    return limits


def designable(equip, modules, loc, kind_of):
    """Every buildable variant that has module slots, grouped by what kind_of() says it is."""
    out = {}
    used_modules = set()
    for eid, e in equip.items():
        if yes(e.get('is_archetype')) or yes(e.get('is_buildable'), True) is False:
            continue
        arch = equip.get(e.get('archetype'), {})
        kind = kind_of(e, arch)
        if not kind:
            continue
        slots = resolve_slots(equip, eid)
        if not slots:
            continue
        defaults = resolve_defaults(equip, eid)
        slot_list = []
        for sid, spec in slots.items():
            cats = as_list(spec.get('allowed_module_categories'))
            slot_list.append({
                'id': sid,
                'name': resolve_loc(loc, f'EQ_MOD_SLOT_{sid}_TITLE') or humanize(sid),
                'required': yes(spec.get('required')),
                'categories': cats,
                'default': defaults.get(sid) if defaults.get(sid) not in (None, 'empty') else None,
            })
        stats = equipment_stats(equip, eid)
        mult = e.get('module_add_stats_multiplier') or arch.get('module_add_stats_multiplier')
        allowed_types = as_list(e.get('allowed_types') or arch.get('allowed_types'))
        out[eid] = {
            'moduleAddMultiplier': {k: v for k, v in mult.items() if isinstance(v, float)} if isinstance(mult, dict) else {},
            'kind': kind,
            'name': resolve_loc(loc, eid) or humanize(eid),
            'archetype': e.get('archetype'),
            'archetypeName': resolve_loc(loc, e.get('archetype', '')) or humanize(e.get('archetype', '')),
            'year': e.get('year') or arch.get('year'),
            'type': as_list(arch.get('type') or e.get('type')),
            'slots': slot_list,
            'stats': stats,
            'limits': count_limits(equip, eid),
            'allowedTypes': [t for t in allowed_types if isinstance(t, str)],
            'typeOverride': e.get('type_override') or arch.get('type_override'),
        }
    return out


def tank_roles(layers, loc):
    """Role copies of each tank chassis (tank destroyer, SPG, SPAA...), from duplicate_archetypes."""
    roles = {}
    for f in layers.files('common/units/equipment/*.txt'):
        d = load_script(f)
        for blk in as_list(d.get('duplicate_archetypes')):
            if not isinstance(blk, dict):
                continue
            for rid, r in blk.items():
                if not isinstance(r, dict) or not isinstance(r.get('archetype'), str):
                    continue
                types = [t for t in as_list(r.get('type')) if isinstance(t, str)]
                role = next((t for t in types if t != 'armor'), 'armor')
                hard = None
                fe = r.get('for_each')
                if isinstance(fe, dict) and isinstance(fe.get('hardness'), dict):
                    hard = fe['hardness'].get('set')
                roles.setdefault(r['archetype'], {})[role] = {
                    'id': rid, 'name': resolve_loc(loc, rid) or humanize(rid), 'hardness': hard}
    return roles


# ---------------------------------------------------------------- land units
LAND_GROUPS = ['infantry', 'mobile', 'armor', 'combat_support', 'mobile_combat_support', 'armor_combat_support', 'support']
UNIT_STAT_KEYS = ['soft_attack', 'hard_attack', 'defense', 'breakthrough', 'air_attack', 'ap_attack', 'armor_value',
                  'maximum_speed', 'recon', 'initiative', 'entrenchment', 'reliability_factor', 'suppression_factor',
                  'supply_consumption_factor', 'casualty_trickleback', 'experience_loss_factor', 'equipment_capture_factor']
TERRAIN = ['forest', 'jungle', 'marsh', 'river', 'mountain', 'hills', 'urban', 'plains', 'desert', 'fort', 'amphibious', 'snow']


def load_units(layers, loc):
    units = {}
    for f in layers.files('common/units/*.txt'):
        d = load_script(f)
        su = d.get('sub_units')
        for blk in as_list(su):
            if not isinstance(blk, dict):
                continue
            for uid, u in blk.items():
                if not isinstance(u, dict) or u.get('group') not in LAND_GROUPS or not u.get('abbreviation'):
                    continue
                mult = []
                for bm in as_list(u.get('battalion_mult')):
                    if isinstance(bm, dict):
                        mult.append({
                            'category': bm.get('category'),
                            'add': yes(bm.get('add')),
                            'stats': {k: v for k, v in bm.items() if isinstance(v, float)},
                        })
                units[uid] = {
                    'name': resolve_loc(loc, uid) or humanize(uid),
                    'abbr': u.get('abbreviation'),
                    'group': u.get('group'),
                    'support': u.get('group') == 'support',
                    'regimental': yes(u.get('regimental')),
                    'divisional': yes(u.get('divisional'), True),
                    'allowedGroups': as_list(u.get('allowed_battalion_groups')),
                    'armyHq': yes(u.get('allow_in_army_hq')),
                    'nonArmyHq': yes(u.get('allow_in_non_army_hq'), True),
                    'width': u.get('combat_width', 0.0),
                    'hp': u.get('max_strength', 0.0),
                    'org': u.get('max_organisation', 0.0),
                    'morale': u.get('default_morale'),
                    'manpower': u.get('manpower', 0.0),
                    'training': u.get('training_time'),
                    'supply': u.get('supply_consumption', 0.0),
                    'weight': u.get('weight'),
                    'suppression': u.get('suppression'),
                    'affectsSpeed': yes(u.get('affects_speed'), True),
                    'need': {k: v for k, v in (u.get('need') or {}).items() if isinstance(v, float)},
                    'mods': {k: u[k] for k in UNIT_STAT_KEYS if isinstance(u.get(k), float)},
                    'terrain': {t: u[t] for t in TERRAIN if isinstance(u.get(t), dict)},
                    'battalionMult': mult,
                    'categories': as_list(u.get('categories')),
                    'types': as_list(u.get('type')),
                    'dlc': as_list(u.get('required_dlc')),
                    'sameSupportType': u.get('same_support_type'),
                    'specialForces': yes(u.get('special_forces')),
                    'startsUnlocked': yes(u.get('active')),
                }
    return units


def land_equipment(equip, units, loc):
    """Variants of every equipment archetype a land unit needs, oldest first."""
    needed = {a for u in units.values() for a in u['need']}
    out = {}
    for arch in sorted(needed):
        variants = []
        for eid, e in equip.items():
            if e.get('archetype') == arch and not yes(e.get('is_archetype')) and yes(e.get('is_buildable'), True):
                variants.append({
                    'id': eid,
                    'name': resolve_loc(loc, eid) or humanize(eid),
                    'year': e.get('year'),
                    'stats': equipment_stats(equip, eid),
                })
        variants.sort(key=lambda v: (v['year'] or 0, v['id']))
        a = equip.get(arch, {})
        out[arch] = {
            'name': resolve_loc(loc, arch) or humanize(arch),
            'designed': bool(a.get('module_slots')),
            'variants': variants,
        }
    return out


# ---------------------------------------------------------------- doctrines
FOLDERS = {'land': 'land', 'naval': 'naval', 'sea': 'naval', 'air': 'air', 'special_forces': 'special_forces'}


def load_doctrines(layers, loc):
    tracks = {}
    for f in layers.files('common/doctrines/tracks/*.txt'):
        for tid, t in load_script(f).items():
            if isinstance(t, dict):
                tracks[tid] = resolve_loc(loc, t.get('name', '')) or humanize(tid)
    grand = {}
    for f in layers.files('common/doctrines/grand_doctrines/*.txt'):
        for gid, g in load_script(f).items():
            if isinstance(g, dict) and g.get('folder'):
                folder = FOLDERS.get(g['folder'], g['folder'])
                grand.setdefault(folder, []).append({
                    'id': gid,
                    'name': resolve_loc(loc, g.get('name', '')) or humanize(gid),
                    'tracks': as_list(g.get('tracks')),
                })
    subs = {}
    for f in layers.files('common/doctrines/subdoctrines/**/*.txt'):
        for sid, s in load_script(f).items():
            if isinstance(s, dict) and s.get('track'):
                name = s.get('name') if isinstance(s.get('name'), str) else ''
                for track in as_list(s['track']):
                    if isinstance(track, str):
                        subs.setdefault(track, []).append({
                            'id': sid,
                            'name': resolve_loc(loc, name) or humanize(sid),
                        })
    def unique(items):
        seen, out = set(), []
        for it in items:
            if it['name'] not in seen:
                seen.add(it['name'])
                out.append(it)
        return out

    out = {}
    for folder, docs in grand.items():
        track_ids = []
        for g in docs:
            for t in g['tracks']:
                if t not in track_ids:
                    track_ids.append(t)
        out[folder] = {
            'grand': unique(docs),
            'tracks': [{'id': t, 'name': tracks.get(t, humanize(t)), 'subdoctrines': unique(subs.get(t, []))} for t in track_ids],
        }
        names = [t['name'] for t in out[folder]['tracks']]
        for i, t in enumerate(out[folder]['tracks']):
            if names.count(t['name']) > 1:
                t['name'] = f"{t['name']} {names[:i + 1].count(t['name'])}"
        out[folder] = {
            **out[folder],
        }
    return out


# ---------------------------------------------------------------- main
NAVAL_TYPES = {'screen_ship', 'capital_ship', 'carrier', 'submarine'}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--game', required=True, help='Hearts of Iron IV install folder')
    ap.add_argument('--mod', required=True, help='FUWG mod folder (the one with descriptor.mod)')
    ap.add_argument('--out', default='data/game.json')
    args = ap.parse_args()

    layers = Layers(args.game, args.mod)
    loc = load_loc(layers)
    mod_version = None
    desc = os.path.join(args.mod, 'descriptor.mod')
    if os.path.exists(desc):
        d = load_script(desc)
        mod_version = f"{d.get('name', 'FUWG')} {d.get('version', '')}".strip()

    equip = load_equipment(layers)
    modules = load_modules(layers)
    units = load_units(layers, loc)

    # Only the hulls, airframes and chassis that the in-game designers start from,
    # not the older pre-built variants such as "Destroyer I" or "Fighter II".
    def naval_kind(e, arch):
        return 'ship' if str(e.get('archetype', '')).startswith('ship_hull') and 'hull' in e['_id'] else None

    def air_kind(e, arch):
        return 'plane' if str(e.get('archetype', '')).endswith('_airframe') and 'airframe' in e['_id'] else None

    def tank_kind(e, arch):
        a = str(e.get('archetype', ''))
        return 'tank' if (a.endswith('tank_chassis') or a == 'land_cruiser_chassis') and 'chassis' in e['_id'] else None

    hulls = designable(equip, modules, loc, naval_kind)
    airframes = designable(equip, modules, loc, air_kind)
    chassis = designable(equip, modules, loc, tank_kind)

    def modules_for(designs):
        cats = {c for d in designs.values() for s in d['slots'] for c in s['categories']}
        while True:  # some modules open slots to more categories (a bigger turret takes a bigger gun)
            mods = {mid: module_entry(m, loc, mid) for mid, m in modules.items() if m.get('category') in cats}
            more = {c for m in mods.values() for cs in m['slotCategories'].values() for c in cs} - cats
            if not more:
                break
            cats |= more
        names = {c: resolve_loc(loc, f'EQ_MOD_CAT_{c}_TITLE') or resolve_loc(loc, c) or humanize(c) for c in sorted(cats)}
        return mods, names

    ship_modules, ship_cats = modules_for(hulls)
    plane_modules, plane_cats = modules_for(airframes)
    tank_modules, tank_cats = modules_for(chassis)

    types = set()
    for designs, mods in ((hulls, ship_modules), (airframes, plane_modules)):
        for d in designs.values():
            types.update(d['type'])
            types.update(d.get('allowedTypes') or [])
        for m in mods.values():
            types.update(m['addTypes'])
    type_names = {t: resolve_loc(loc, t) or humanize(t) for t in sorted(types)}

    data = {
        'source': {
            'mod': mod_version,
            'generated': datetime.now(timezone.utc).strftime('%Y-%m-%d'),
        },
        'land': {
            'layout': {'regiments': 5, 'rows': 5, 'support': 5, 'regimentalSupport': 5, 'regimentalNeeds': 3,
                       'hq': {'regiments': 1, 'rows': 4, 'support': 4}},
            'groups': {g: resolve_loc(loc, 'UNIT_GROUP_' + g.upper()) or humanize(g) for g in LAND_GROUPS},
            'units': units,
            'equipment': land_equipment(equip, units, loc),
            'tanks': {'chassis': chassis, 'modules': tank_modules, 'categories': tank_cats,
                      'roles': {a: r for a, r in tank_roles(layers, loc).items()
                                if a.endswith('tank_chassis') or a == 'land_cruiser_chassis'}},
        },
        'naval': {'hulls': hulls, 'modules': ship_modules, 'categories': ship_cats},
        'air': {'airframes': airframes, 'modules': plane_modules, 'categories': plane_cats},
        'doctrines': load_doctrines(layers, loc),
        'typeNames': type_names,
    }
    data = tidy(data)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f"Wrote {args.out}: {len(units)} land units, {len(hulls)} hulls, {len(ship_modules)} ship modules, "
          f"{len(airframes)} airframes, {len(plane_modules)} plane modules, {len(chassis)} tank chassis, "
          f"{sum(len(v['grand']) for v in data['doctrines'].values())} grand doctrines.")


if __name__ == '__main__':
    sys.exit(main())
