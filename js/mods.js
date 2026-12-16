'use strict';
/* =========================================================================
   Mods: player-made content that runs on top of the game.

   A mod is one of three kinds:
     element  a custom element: name, colours, emblem and three moves picked
              from the existing roster and retuned within safe limits
     enemy    a custom foe that joins stage and Endless waves
     rules    match rules: hero / foe health, foe damage, low gravity

   While mods are switched on, play pays out nothing: no gems, stars, quest
   or event progress, trophies or bests (see Mods.active()).

   Everything a player types goes through ModGuard before it is saved,
   installed from a share code or shown: names and descriptions are checked
   for slurs, sexual or hateful content, links and contact details. Mods
   carry no images or code, only names, colours and numbers from fixed lists,
   so there is nothing else to moderate. Numbers are clamped to fixed ranges.

   Mods live only in the player's own save. Sharing is by copy/paste code
   between players; nothing is uploaded anywhere.
   ========================================================================= */

/* ------------------------------------------------------------ moderation */
const ModGuard = (() => {
  // Word lists are base64 so the source doesn't read as a list of slurs.
  // SUB: blocked anywhere inside a word. WORD: blocked as a whole word only
  // (short roots that also appear inside innocent words, e.g. "class", "peacock").
  const dec = s => atob(s).split(',');
  const SUB = dec('ZnVjayxmdWssZmNrLHNoaXQsYml0Y2gsY3VudCx3aG9yZSxzbHV0LG5pZ2csbmlnZ2EsZmFnZ290LGZhZ290LHJldGFyZCxyYXBlLHJhcGlzdCxwb3JuLGhlbnRhaSxuYXppLGhpdGxlcixra2sscGVkbyxwYWVkbyxtb2xlc3QsZGlsZG8scGVuaXMsdmFnaW5hLHB1c3N5LG1hc3R1cmJhdCxvcmdhc20sdHJhbm55LHdldGJhY2ssYmVhbmVyLGNvY2FpbmUsaGVyb2luLGFzc2hvbGUsa2lsbHlvdXJzZWxmLGtpbGx1cnNlbGYsc3VpY2lkZSxzd2FzdGlrYSxob2xvY2F1c3QsdGVycm9yaXMsYm9vYnMsbnVkZXMsc2V4eSxob3JueSxjdW1zaG90LGphY2tvZmYsYmxvd2pvYixoYW5kam9i');
  const WORD = dec('YXNzLGFyc2UsZGljayxjb2NrLGN1bSx0aXQsdGl0cyxzZXgsYW5hbCxreXMsbWV0aCxpc2lzLGNoaW5rLHNwaWMsa2lrZSxkeWtlLGNvb24sZ29vayxmYWcsZmFncyxudWRlLG5ha2VkLGJvb2IsYWRtaW4sbW9kZXJhdG9yLG9mZmljaWFsLGNyYXp5Z2FtZXMsZGV2ZWxvcGVy');
  const PHRASE = ['killyourself', 'killurself', 'kilyourself', 'hangyourself', 'slityourwrist'];
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '+': 't', '|': 'l' };
  // plain letters, digits, spaces and a little punctuation; no emoji, symbols or invisible characters
  const ALLOWED = /^[\p{L}\p{N} .,'!?&()\-:]*$/u;
  const CONTACT = [
    /https?:|www\.|\.(com|net|org|gg|io|ly|me|tv|xyz|co)\b/i,   // links
    /\S+@\S+\.\S+/,                                               // emails
    /(\d[\s.\-()]*){7,}/,                                         // phone numbers and long number strings
    /discord|snapchat|insta(gram)?|tiktok|telegram|whatsapp|youtube|twitch|onlyfans/i,
  ];
  const norm = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const deleet = s => s.replace(/[01345789@$!+|]/g, c => LEET[c] ?? c);
  const squash = s => s.replace(/(.)\1+/g, '$1');

  // the words to test: every word, letters only, plus runs of spaced single letters joined
  // ("f u c k") and each of those with repeated letters squashed ("fuuuck")
  function words(text) {
    const raw = deleet(norm(text)).split(/[^a-z]+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      if (raw[i].length === 1) {
        let j = i, joined = '';
        while (j < raw.length && raw[j].length === 1) joined += raw[j++];
        if (joined.length > 1) out.push(joined);
      }
      out.push(raw[i]);
    }
    const all = new Set();
    for (const w of out) { all.add(w); all.add(squash(w)); }
    return [...all];
  }

  function check(text, { max = 24, min = 1, label = 'Name' } = {}) {
    const t = String(text == null ? '' : text).trim();
    if (t.length < min) return { ok: false, reason: `${label} can't be empty.` };
    if (t.length > max) return { ok: false, reason: `${label} is too long (max ${max} characters).` };
    if (!ALLOWED.test(t)) return { ok: false, reason: `${label} can only use letters, numbers and simple punctuation.` };
    if (CONTACT.some(r => r.test(t))) return { ok: false, reason: `${label} can't contain links, usernames or contact details.` };
    const ws = words(t);
    // whole phrases that are only harmful together, matched across spaces
    const joined = deleet(norm(t)).replace(/[^a-z]/g, '');
    if (PHRASE.some(p => joined.includes(p) || squash(joined).includes(p))) return { ok: false, reason: `${label} contains a phrase that isn't allowed.` };
    if (ws.some(w => SUB.some(b => w.includes(b)) || WORD.includes(w))) return { ok: false, reason: `${label} contains a word that isn't allowed.` };
    return { ok: true, text: t.replace(/\s+/g, ' ') };
  }
  return { check };
})();

/* ------------------------------------------------------------ mods */
const Mods = (() => {
  const LIMITS = { mods: 24, elements: 8 };
  const RANGE = {
    dmg: [50, 200], cd: [50, 200], size: [60, 160], speed: [60, 150], knock: [50, 200],
    hp: [50, 300], foeDmg: [50, 200], scale: [80, 140], move: [70, 150], rate: [10, 100],
    heroHp: [50, 300], foeHp: [25, 300], allDmg: [25, 200],
  };
  const clampPct = (k, v) => { const [a, b] = RANGE[k]; v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : 100; };
  const HEX = /^#[0-9a-f]{6}$/i;
  const KINDS = ['element', 'enemy', 'rules'];
  const TYPES = ['grunt', 'caster', 'brute'];
  const NO_TEMPLATE = new Set(['rhythm']);   // Tempo's Encore pauses the match for a mini game: not a building block

  // move templates: every main attack, and every power, from the standard roster (no event exclusives)
  let MAINS = null, POWERS = null;
  function templates() {
    if (MAINS) return;
    MAINS = []; POWERS = [];
    for (const e of ELEMENTS) {
      if (e.event || e.mod) continue;
      for (const m of e.moves) {
        if (NO_TEMPLATE.has(m.kind)) continue;
        (m.slot === 'main' ? MAINS : POWERS).push({ id: m.id, name: m.name, el: e.id, elName: e.name, type: m.type, icon: m.icon, desc: m.desc });
      }
    }
  }
  function mains() { templates(); return MAINS; }
  function powers() { templates(); return POWERS; }
  function findMove(id) { for (const e of ELEMENTS) if (!e.mod) for (const m of e.moves) if (m.id === id) return { e, m }; return null; }

  const data = () => {
    const d = Save.data;
    if (!d.mods || typeof d.mods !== 'object') d.mods = { on: false, list: [] };
    if (!Array.isArray(d.mods.list)) d.mods.list = [];
    return d.mods;
  };
  const uid = () => 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);

  /* -------- validation: everything that is saved, installed or shared passes through here */
  function clean(raw, { fresh = false } = {}) {
    if (!raw || typeof raw !== 'object' || !KINDS.includes(raw.kind)) return { ok: false, reason: 'This isn\'t a valid mod.' };
    const name = ModGuard.check(raw.name, { max: 22, label: 'Mod name' });
    if (!name.ok) return name;
    const descIn = raw.desc == null ? '' : raw.desc;
    const desc = descIn === '' ? { ok: true, text: '' } : ModGuard.check(descIn, { max: 90, min: 0, label: 'Description' });
    if (!desc.ok) return desc;
    const m = { id: !fresh && /^m[a-z0-9]{3,16}$/.test(raw.id) ? raw.id : uid(), kind: raw.kind, name: name.text, desc: desc.text, on: raw.on !== false };
    if (raw.kind === 'element') {
      if (!HEX.test(raw.color) || !HEX.test(raw.deep)) return { ok: false, reason: 'Pick both colours.' };
      if (!ICON_PATHS[raw.icon] || raw.icon === 'none') return { ok: false, reason: 'Pick an emblem.' };
      Object.assign(m, { color: raw.color.toLowerCase(), deep: raw.deep.toLowerCase(), icon: raw.icon, moves: [] });
      const ms = Array.isArray(raw.moves) ? raw.moves : [];
      for (let i = 0; i < 3; i++) {
        const r = ms[i] || {}, pool = i === 0 ? mains() : powers();
        if (!pool.some(t => t.id === r.from)) return { ok: false, reason: `Pick a ${i === 0 ? 'main attack' : 'power ' + i}.` };
        const mn = r.name ? ModGuard.check(r.name, { max: 18, label: 'Move name' }) : { ok: true, text: '' };
        if (!mn.ok) return mn;
        m.moves.push({ from: r.from, name: mn.text, dmg: clampPct('dmg', r.dmg ?? 100), cd: clampPct('cd', r.cd ?? 100), size: clampPct('size', r.size ?? 100), speed: clampPct('speed', r.speed ?? 100), knock: clampPct('knock', r.knock ?? 100) });
      }
    } else if (raw.kind === 'enemy') {
      if (!TYPES.includes(raw.type)) return { ok: false, reason: 'Pick a body type.' };
      if (typeof raw.el !== 'string' || !/^[a-z0-9_]{2,24}$/.test(raw.el)) return { ok: false, reason: 'Pick an element.' };
      if (HATS.length && raw.hat && !HATS.some(h => h.id === raw.hat)) return { ok: false, reason: 'Unknown hat.' };
      Object.assign(m, { type: raw.type, el: raw.el, hat: raw.hat || null, hp: clampPct('hp', raw.hp ?? 100), dmg: clampPct('foeDmg', raw.dmg ?? 100), scale: clampPct('scale', raw.scale ?? 100), move: clampPct('move', raw.move ?? 100), rate: clampPct('rate', raw.rate ?? 35) });
    } else {
      Object.assign(m, { heroHp: clampPct('heroHp', raw.heroHp ?? 100), foeHp: clampPct('foeHp', raw.foeHp ?? 100), allDmg: clampPct('allDmg', raw.allDmg ?? 100), lowGrav: !!raw.lowGrav });
    }
    return { ok: true, mod: m };
  }

  /* -------- runtime: build the game objects for the enabled mods */
  const SIZE_KEYS = ['radius', 'reach', 'width', 'length', 'r'];
  function scale(node, keys, k, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 3) return;
    for (const key of Object.keys(node)) {
      const v = node[key];
      if (typeof v === 'number' && keys.includes(key)) node[key] = v * k;
      else if (v && typeof v === 'object' && !Array.isArray(v)) scale(v, keys, k, depth + 1);
    }
  }
  function buildMove(spec, slot, elId, i) {
    const src = findMove(spec.from);
    if (!src) return null;
    const mv = JSON.parse(JSON.stringify(src.m, (key, v) => (typeof v === 'function' ? undefined : v)));
    mv.slot = slot; mv.id = `${elId}_${i}_${src.m.id}`; mv.base = src.m.id;
    if (spec.name) mv.name = spec.name;
    mv.type = slot === 'main' ? src.m.type : 'power';
    scale(mv, ['dmg', 'dps', 'airDmg'], spec.dmg / 100);
    scale(mv, SIZE_KEYS, spec.size / 100);
    mv.cd *= spec.cd / 100;
    if (mv.speed) mv.speed *= spec.speed / 100;
    scale(mv, ['knock'], spec.knock / 100);
    return mv;
  }
  let applied = [];
  function apply() {
    // take out whatever was registered last time
    for (const id of applied) {
      const i = ELEMENTS.findIndex(e => e.id === id);
      if (i >= 0) ELEMENTS.splice(i, 1);
      delete ELEMENT_BY_ID[id]; delete AURA[id]; delete ICON_PATHS[id];
    }
    applied = [];
    if (!active()) return;
    for (const m of enabled('element')) {
      const id = 'mod_' + m.id;
      const moves = m.moves.map((s, i) => buildMove(s, ['main', 'p1', 'p2'][i], id, i));
      if (moves.some(x => !x)) continue;
      const e = { id, name: m.name, color: m.color, deep: m.deep, price: 0, mod: true, modIcon: m.icon, blurb: m.desc || 'A modded element.', moves };
      ELEMENTS.push(e); ELEMENT_BY_ID[id] = e; AURA[id] = m.color; ICON_PATHS[id] = ICON_PATHS[m.icon];
      applied.push(id);
    }
  }

  function list() { return data().list; }
  function enabled(kind) { const d = data(); return d.on ? d.list.filter(m => m.on && (!kind || m.kind === kind)) : []; }
  // mods count as "on" only when the master switch is on and at least one mod is enabled
  function active() { return enabled().length > 0; }

  function save(raw) {
    const r = clean(raw);
    if (!r.ok) return r;
    const L = list(), i = L.findIndex(m => m.id === r.mod.id);
    if (i < 0 && L.length >= LIMITS.mods) return { ok: false, reason: `You can keep up to ${LIMITS.mods} mods. Delete one first.` };
    if (r.mod.kind === 'element' && i < 0 && L.filter(m => m.kind === 'element').length >= LIMITS.elements) return { ok: false, reason: `Up to ${LIMITS.elements} custom elements.` };
    if (i >= 0) L[i] = r.mod; else L.unshift(r.mod);
    Save.save(); apply();
    return { ok: true, mod: r.mod };
  }
  function remove(id) { const d = data(); d.list = d.list.filter(m => m.id !== id); Save.save(); apply(); }
  function toggle(id, on) { const m = list().find(x => x.id === id); if (m) { m.on = on; Save.save(); apply(); } }
  function setOn(on) { data().on = !!on; Save.save(); apply(); }
  function isOn() { return !!data().on; }

  /* -------- share codes: ER1.<base64 json>.<checksum>; validated in full on the way in */
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function toCode(m) {
    const { id, on, ...body } = m;
    const json = JSON.stringify(body), b = btoa(unescape(encodeURIComponent(json)));
    return `ER1.${b}.${hash(json)}`;
  }
  function fromCode(code) {
    const s = String(code || '').replace(/\s+/g, '');
    if (s.length > 4000) return { ok: false, reason: 'That code is too long.' };
    const mm = /^ER1\.([A-Za-z0-9+/=]+)\.([a-z0-9]+)$/.exec(s);
    if (!mm) return { ok: false, reason: 'That doesn\'t look like an Element Rag mod code.' };
    let json, raw;
    try { json = decodeURIComponent(escape(atob(mm[1]))); raw = JSON.parse(json); } catch (e) { return { ok: false, reason: 'That code is damaged.' }; }
    if (hash(json) !== mm[2]) return { ok: false, reason: 'That code is damaged or was edited.' };
    return clean(raw, { fresh: true });
  }
  function install(raw) {
    const r = clean(raw, { fresh: true });
    if (!r.ok) return r;
    if (list().some(m => m.name === r.mod.name && m.kind === r.mod.kind)) return { ok: false, reason: 'You already have a mod with that name.' };
    return save(r.mod);
  }

  /* -------- hooks the game calls while a modded run is on */
  function rules() {
    const R = { heroHp: 1, foeHp: 1, allDmg: 1, lowGrav: false };
    for (const m of enabled('rules')) { R.heroHp *= m.heroHp / 100; R.foeHp *= m.foeHp / 100; R.allDmg *= m.allDmg / 100; R.lowGrav = R.lowGrav || m.lowGrav; }
    return R;
  }
  // a regular wave foe may be swapped for one of the custom enemies, at that enemy's join rate
  function swapFoe(spec) {
    const pool = enabled('enemy').filter(m => ELEMENT_BY_ID[m.el] || m.el === 'none');
    if (!pool.length || spec.type === 'boss' || spec.rival) return spec;
    const m = pool[Math.floor(Math.random() * pool.length)];
    if (Math.random() * 100 >= m.rate) return spec;
    return Object.assign({}, spec, { type: m.type, element: m.el, hpMul: (spec.hpMul || 1) * m.hp / 100, dmgBoost: (spec.dmgBoost || 1) * m.dmg / 100, scale: ENEMY_TYPES[m.type].scale * m.scale / 100, speedMul: (spec.speedMul || 1) * m.move / 100, hat: m.hat || spec.hat, modName: m.name });
  }

  /* -------- featured mods: made for the game, shown on the Community tab */
  const FEATURED = [
    { kind: 'element', name: 'Bubblegum Blaster', desc: 'Huge, slow gumballs and a sticky pool that leaves foes reeling.', color: '#ff8fd0', deep: '#7a2f8f', icon: 'candy',
      moves: [{ from: 'gumball', name: 'Mega Gum', dmg: 130, cd: 140, size: 150, speed: 85, knock: 140 }, { from: 'sugar_rush', dmg: 100, cd: 100, size: 100, speed: 100, knock: 100 }, { from: 'ink_pool', name: 'Gum Puddle', dmg: 80, cd: 100, size: 120, speed: 100, knock: 100 }] },
    { kind: 'element', name: 'Storm Knight', desc: 'A sword arm, a lightning blink and the whole sky on call.', color: '#e6f0ff', deep: '#3b5bd6', icon: 'lightning',
      moves: [{ from: 'blade_arc', name: 'Volt Edge', dmg: 100, cd: 100, size: 110, speed: 100, knock: 120 }, { from: 'blink', dmg: 100, cd: 90, size: 100, speed: 100, knock: 100 }, { from: 'thunderstorm', dmg: 110, cd: 120, size: 100, speed: 100, knock: 100 }] },
    { kind: 'enemy', name: 'Tiny Terrors', desc: 'Small, fast Ember imps that swarm in often.', type: 'grunt', el: 'fire', hp: 60, dmg: 80, scale: 80, move: 145, rate: 55 },
    { kind: 'enemy', name: 'Stone Giants', desc: 'Huge, slow brutes that hit like an avalanche.', type: 'brute', el: 'earth', hp: 220, dmg: 150, scale: 140, move: 75, rate: 25 },
    { kind: 'rules', name: 'Moon Gravity', desc: 'Everyone floats. Big air, big ring-outs.', heroHp: 100, foeHp: 100, allDmg: 100, lowGrav: true },
    { kind: 'rules', name: 'Glass Cannons', desc: 'Everyone has half the health. Every hit counts.', heroHp: 50, foeHp: 50, allDmg: 100, lowGrav: false },
  ];

  return { ModGuard, RANGE, LIMITS, TYPES, mains, powers, findMove, list, enabled, active, isOn, setOn, toggle, save, remove, clean, apply, toCode, fromCode, install, rules, swapFoe, FEATURED };
})();
