'use strict';
/* =========================================================================
   Mods: player-made content that runs on top of the game.

   Mods unlock once, for UNLOCK_COST gems (Shop → Mods).

   A mod is one of four kinds:
     element  a custom element: name, colours, emblem and three moves picked
              from the existing roster and retuned within safe limits
     enemy    a custom foe that joins stage and Endless waves
     rules    match rules: hero / foe health, foe damage, low gravity
     map      a whole stage: islands, scenery, gadgets, spawn points and
              waves (see js/mapkit.js and js/mapmaker.js)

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
  const LIMITS = { mods: 32, elements: 8, maps: 12 };
  const UNLOCK_COST = 5000;
  const RANGE = {
    // wide on purpose: mods are for fun, so values can go far past anything in the campaign
    dmg: [5, 2000], cd: [10, 500], size: [20, 500], speed: [20, 500], knock: [0, 2000],
    hp: [5, 5000], foeDmg: [5, 2000], scale: [40, 300], move: [20, 500], rate: [5, 100],
    heroHp: [5, 5000], foeHp: [5, 5000], allDmg: [5, 2000],
  };
  const clampPct = (k, v) => { const [a, b] = RANGE[k]; v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : 100; };
  const HEX = /^#[0-9a-f]{6}$/i;
  const KINDS = ['element', 'enemy', 'rules', 'map'];
  // enemy traits: pick as many as you like (the game runs them in js/game.js)
  const TRAITS = {
    armored: { name: 'Armored', desc: 'Takes 35% less damage and less knockback.' },
    regen: { name: 'Regenerating', desc: 'Heals when it hasn\'t been hit for a moment.' },
    explosive: { name: 'Explosive', desc: 'Blows up when defeated. Get clear!' },
    splitter: { name: 'Splitter', desc: 'Splits into two small copies when defeated.' },
    blinker: { name: 'Blinker', desc: 'Teleports next to you every few seconds.' },
    vampiric: { name: 'Vampiric', desc: 'Heals by half the damage it deals.' },
    berserk: { name: 'Berserk', desc: 'Faster and fiercer below 40% health.' },
    shielded: { name: 'Bubble shield', desc: 'A bubble blocks one hit, then regrows.' },
    summoner: { name: 'Summoner', desc: 'Calls in small minions now and then.' },
    heavy: { name: 'Heavy', desc: 'Hard to knock back or ring out.' },
    floaty: { name: 'Floaty', desc: 'Low gravity: big, slow jumps.' },
    thorns: { name: 'Thorns', desc: 'Hitting it up close hurts you back.' },
    ghost: { name: 'Ghost', desc: 'Flickers. 25% of attacks pass through it.' },
    boss: { name: 'Boss', desc: 'Four times the health and a boss health bar.' },
  };
  const MAX_TRAITS = Infinity;   // no limit
  // element perks (shown as traits): gimmicks borrowed from the roster, picked separately for each move, no limit
  // shot: only changes moves that fire projectiles; hit: rides along on every hit the element lands
  const PERKS = {
    homing:   { name: 'Homing', from: 'Void', kind: 'shot', desc: 'Shots curve toward the nearest foe.' },
    pierce:   { name: 'Piercing', from: 'Echo', kind: 'shot', desc: 'Shots pass through foes instead of stopping.' },
    ricochet: { name: 'Ricochet', from: 'Crystal', kind: 'shot', desc: 'Shots bounce off the ground two more times.' },
    chain:    { name: 'Chain zap', from: 'Storm', kind: 'shot', desc: 'Hits arc on to two more foes for half damage.' },
    splinter: { name: 'Splinter', from: 'Slime', kind: 'shot', desc: 'Shots burst into three small pieces when they land.' },
    blast:    { name: 'Blast', from: 'Ember', kind: 'shot', desc: 'Shots explode on impact.' },
    twin:     { name: 'Twin shot', from: 'Joker', kind: 'shot', desc: 'Fires one more shot, each a bit weaker.' },
    growing:  { name: 'Growing', from: 'Echo', kind: 'shot', desc: 'Shots swell bigger the further they fly.' },
    burn:     { name: 'Burn', from: 'Ember', kind: 'hit', desc: 'Every hit sets foes on fire for a moment.' },
    poison:   { name: 'Poison', from: 'Venom', kind: 'hit', desc: 'Every hit poisons foes.' },
    chill:    { name: 'Chill', from: 'Rime', kind: 'hit', desc: 'Every hit slows foes down.' },
    leech:    { name: 'Lifesteal', from: 'Crimson', kind: 'hit', desc: 'Heal by 15% of the damage you deal.' },
    shock:    { name: 'Stun', from: 'Gravity', kind: 'hit', desc: 'Every hit stuns foes very briefly.' },
    fear:     { name: 'Fear', from: 'Shadow', kind: 'hit', desc: 'Foes you hit run away from you.' },
    heavy:    { name: 'Heavy hitter', from: 'Stone', kind: 'hit', desc: '30% more knockback on every move.' },
    slayer:   { name: 'Giant slayer', from: 'Workshop', kind: 'hit', desc: '50% more damage to bosses and brutes.' },
    lucky:    { name: 'Lucky crits', from: 'Joker', kind: 'hit', desc: '15% chance for any hit to deal double damage.' },
  };
  const MAX_PERKS = Infinity;   // no limit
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
    // the workshop's own attacks, never seen in the campaign, listed first
    MAINS.unshift(...MOD_MOVES.map(m => ({ id: m.id, name: m.name, el: 'workshop', elName: 'Workshop · new', type: m.type, icon: m.icon, desc: m.desc })));
  }
  function mains() { templates(); return MAINS; }
  function powers() { templates(); return POWERS; }
  const WORKSHOP = { id: 'workshop', name: 'Workshop' };
  // powers that were replaced keep working in saved and shared mods
  const RENAMED = { sugar_rush: 'gumball_machine', brush_stroke: 'ink_serpent' };
  function findMove(id) {
    if (RENAMED[id]) id = RENAMED[id];
    for (const e of ELEMENTS) if (!e.mod) for (const m of e.moves) if (m.id === id) return { e, m };
    const w = MOD_MOVES.find(m => m.id === id);
    return w ? { e: WORKSHOP, m: w } : null;
  }

  const unlocked = () => !!Save.data.modsUnlocked;
  function unlock() {
    if (unlocked()) return { ok: true };
    if ((Save.data.essence || 0) < UNLOCK_COST) return { ok: false, reason: `You need ${UNLOCK_COST - (Save.data.essence || 0)} more gems.` };
    Save.data.essence -= UNLOCK_COST; Save.data.modsUnlocked = true; Save.save();
    return { ok: true };
  }
  const data = () => {
    const d = Save.data;
    if (!d.mods || typeof d.mods !== 'object') d.mods = { on: false, list: [] };
    if (!Array.isArray(d.mods.list)) d.mods.list = [];
    if (!d.mods.perMove) { d.mods.list.forEach(migratePerks); d.mods.perMove = true; }
    return d.mods;
  };
  // older custom elements had one set of traits for the whole element: each move now gets its own copy
  function migratePerks(m) {
    if (!m || m.kind !== 'element' || !Array.isArray(m.moves)) return m;
    const old = Array.isArray(m.perks) ? m.perks : [];
    for (const mv of m.moves) if (mv && !Array.isArray(mv.perks)) mv.perks = old.slice();
    delete m.perks;
    return m;
  }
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
      // older share codes carry one trait list for the whole element: it becomes every move's list
      const legacy = Array.isArray(raw.perks) ? raw.perks : [];
      Object.assign(m, { color: raw.color.toLowerCase(), deep: raw.deep.toLowerCase(), icon: raw.icon, moves: [] });
      const ms = Array.isArray(raw.moves) ? raw.moves : [];
      for (let i = 0; i < 3; i++) {
        const r = Object.assign({}, ms[i] || {}), pool = i === 0 ? mains() : powers();
        if (RENAMED[r.from]) r.from = RENAMED[r.from];
        if (!pool.some(t => t.id === r.from)) return { ok: false, reason: `Pick a ${i === 0 ? 'main attack' : 'power ' + i}.` };
        const mn = r.name ? ModGuard.check(r.name, { max: 18, label: 'Move name' }) : { ok: true, text: '' };
        if (!mn.ok) return mn;
        const pk = [...new Set(Array.isArray(r.perks) ? r.perks : legacy)];
        if (pk.some(t => !PERKS[t])) return { ok: false, reason: 'Unknown trait.' };
        m.moves.push({ from: r.from, name: mn.text, dmg: clampPct('dmg', r.dmg ?? 100), cd: clampPct('cd', r.cd ?? 100), size: clampPct('size', r.size ?? 100), speed: clampPct('speed', r.speed ?? 100), knock: clampPct('knock', r.knock ?? 100), perks: pk });
      }
    } else if (raw.kind === 'enemy') {
      if (!TYPES.includes(raw.type)) return { ok: false, reason: 'Pick a body type.' };
      if (typeof raw.el !== 'string' || !/^[a-z0-9_]{2,24}$/.test(raw.el)) return { ok: false, reason: 'Pick an element.' };
      if (HATS.length && raw.hat && !HATS.some(h => h.id === raw.hat)) return { ok: false, reason: 'Unknown hat.' };
      const tr = Array.isArray(raw.traits) ? [...new Set(raw.traits)] : [];
      if (tr.some(t => !TRAITS[t])) return { ok: false, reason: 'Unknown trait.' };
      Object.assign(m, { type: raw.type, el: raw.el, hat: raw.hat || null, hp: clampPct('hp', raw.hp ?? 100), dmg: clampPct('foeDmg', raw.dmg ?? 100), scale: clampPct('scale', raw.scale ?? 100), move: clampPct('move', raw.move ?? 100), rate: clampPct('rate', raw.rate ?? 35), traits: tr });
    } else if (raw.kind === 'map') {
      const r = cleanMap(raw, m);
      if (!r.ok) return r;
    } else {
      Object.assign(m, { heroHp: clampPct('heroHp', raw.heroHp ?? 100), foeHp: clampPct('foeHp', raw.foeHp ?? 100), allDmg: clampPct('allDmg', raw.allDmg ?? 100), lowGrav: !!raw.lowGrav });
    }
    return { ok: true, mod: m };
  }

  /* -------- maps */
  const MAPL = { islands: 14, spawns: 8, props: 48, gadgets: 10, waves: 12, entries: 6, perWave: 10 };
  const MOTIONS = ['none', 'bob', 'slide', 'orbit'];
  const FOES = ['grunt', 'caster', 'brute', 'boss'];
  const int = (v, a, b, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };
  // islands keep a clear gap (motion included) so maps stay readable and can't be packed into pictures
  function islandBox(d) {
    const mo = d.mo === 'none' ? [0, 0] : d.mo === 'bob' ? [0, d.amp] : d.mo === 'slide' ? [d.amp, 0] : [d.amp, d.amp * 0.6];
    return { l: d.x - d.w / 2 - mo[0], r: d.x + d.w / 2 + mo[0], t: d.y - mo[1], b: d.y + d.rows * (d.w / Math.max(4, Math.round(d.w / 40))) + mo[1] };
  }
  function onIsl(raw, isls, pad) {
    if (!raw || typeof raw !== 'object') return null;
    const i = int(raw.i, 0, isls.length - 1, -1);
    if (i < 0 || i !== Math.round(Number(raw.i))) return null;
    const half = isls[i].w / 2 - pad;
    return { i, x: int(raw.x, -half, half, 0) };
  }
  function cleanMap(raw, m) {
    if (!REALMS.some(r => r.id === raw.theme)) return { ok: false, reason: 'Pick a theme.' };
    if (!MapKit.PALETTES[raw.palette]) return { ok: false, reason: 'Pick island colours.' };
    if (raw.palette === 'custom' && (!HEX.test(raw.top) || !HEX.test(raw.rock))) return { ok: false, reason: 'Pick both island colours.' };
    if (!HEX.test(raw.accent || '')) return { ok: false, reason: 'Pick an accent colour.' };
    if (!MapKit.WEATHER.includes(raw.weather)) return { ok: false, reason: 'Pick the weather.' };
    if (!MapKit.GRADES[raw.grade]) return { ok: false, reason: 'Pick a colour grade.' };
    const IS = Array.isArray(raw.islands) ? raw.islands : [];
    if (!IS.length) return { ok: false, reason: 'Add at least one island.' };
    if (IS.length > MAPL.islands) return { ok: false, reason: `Up to ${MAPL.islands} islands.` };
    const isls = IS.map(d => {
      const mo = MOTIONS.includes(d && d.mo) ? d.mo : 'none';
      return { x: int(d.x, 100, 1500, 800), y: int(d.y, 240, 820, 600), w: Math.round(int(d.w, 200, 1000, 400) / 40) * 40, rows: int(d.rows, 2, 5, 3), seed: int(d.seed, 1, 999999, 1), mo, amp: int(d.amp, 20, 160, 60), spd: int(d.spd, 30, 150, 80) };
    });
    for (let a = 0; a < isls.length; a++) for (let b = a + 1; b < isls.length; b++) {
      const A = islandBox(isls[a]), B = islandBox(isls[b]), g = 16;
      if (A.l < B.r + g && B.l < A.r + g && A.t < B.b + g && B.t < A.b + g) return { ok: false, reason: `Islands ${a + 1} and ${b + 1} overlap. Move one apart.` };
    }
    const hero = onIsl(raw.hero, isls, 30);
    if (!hero) return { ok: false, reason: 'Place the hero spawn on an island.' };
    const sp = (Array.isArray(raw.spawns) ? raw.spawns : []).map(q => onIsl(q, isls, 30));
    if (sp.some(q => !q)) return { ok: false, reason: 'A spawn point is off its island.' };
    if (sp.length > MAPL.spawns) return { ok: false, reason: `Up to ${MAPL.spawns} enemy spawn points.` };
    const PR = Array.isArray(raw.props) ? raw.props : [];
    if (PR.length > MAPL.props) return { ok: false, reason: `Up to ${MAPL.props} props.` };
    const props = [];
    for (const q of PR) {
      const at = onIsl(q, isls, 6);
      if (!at || !MapKit.PROPS[q.t]) return { ok: false, reason: 'A prop is broken or off its island.' };
      props.push({ t: q.t, i: at.i, x: at.x, s: int(q.s, 60, 160, 100), f: q.f ? 1 : 0 });
    }
    const GD = Array.isArray(raw.gadgets) ? raw.gadgets : [];
    if (GD.length > MAPL.gadgets) return { ok: false, reason: `Up to ${MAPL.gadgets} gadgets.` };
    const gadgets = [];
    for (const q of GD) {
      const G = MapKit.GADGETS[q && q.t], at = G && onIsl(q, isls, G.w / 2);
      if (!at) return { ok: false, reason: 'A gadget is broken or off its island.' };
      if (gadgets.some(o => o.i === at.i && Math.abs(o.x - at.x) < 70)) return { ok: false, reason: 'Two gadgets are too close together.' };
      gadgets.push({ t: q.t, i: at.i, x: at.x });
    }
    const WV = Array.isArray(raw.waves) ? raw.waves : [];
    if (!WV.length) return { ok: false, reason: 'Add at least one wave.' };
    if (WV.length > MAPL.waves) return { ok: false, reason: `Up to ${MAPL.waves} waves.` };
    const waves = [];
    for (let w = 0; w < WV.length; w++) {
      const E = Array.isArray(WV[w]) ? WV[w] : [];
      if (!E.length) return { ok: false, reason: `Wave ${w + 1} is empty.` };
      if (E.length > MAPL.entries) return { ok: false, reason: `Up to ${MAPL.entries} groups per wave.` };
      const wave = [];
      for (const e of E) {
        const foe = String(e && e.foe || '');
        if (!FOES.includes(foe) && !/^m[a-z0-9]{3,16}$/.test(foe)) return { ok: false, reason: `Wave ${w + 1} has an unknown foe.` };
        const el = String(e.el || 'theme');
        if (el !== 'theme' && el !== 'none' && !/^[a-z0-9_]{2,24}$/.test(el)) return { ok: false, reason: `Wave ${w + 1} has an unknown element.` };
        wave.push({ foe, el, n: foe === 'boss' ? 1 : int(e.n, 1, 6, 1), sp: int(e.sp, -1, sp.length - 1, -1) });
      }
      if (wave.reduce((a, e) => a + e.n, 0) > MAPL.perWave) return { ok: false, reason: `Wave ${w + 1} has more than ${MAPL.perWave} foes.` };
      if (wave.filter(e => e.foe === 'boss').length > 1) return { ok: false, reason: `One boss per wave.` };
      waves.push(wave);
    }
    Object.assign(m, {
      theme: raw.theme, palette: raw.palette, top: raw.palette === 'custom' ? raw.top.toLowerCase() : null, rock: raw.palette === 'custom' ? raw.rock.toLowerCase() : null,
      accent: raw.accent.toLowerCase(), weather: raw.weather, grade: raw.grade, tough: int(raw.tough, 0, 100, 40),
      islands: isls, hero, spawns: sp, props, gadgets, waves,
    });
    // last: the layout itself must not form a banned shape
    const g = MapKit.MapGuard.check(MapKit.islandsFor(m));
    if (!g.ok) return g;
    return { ok: true };
  }
  function blankMap() {
    return {
      kind: 'map', name: '', desc: '', theme: 'verdant', palette: 'theme', top: '#8fd46b', rock: '#6b5848', accent: '#ff6b8a', weather: 'theme', grade: 'none', tough: 40,
      islands: [{ x: 800, y: 680, w: 880, rows: 4, seed: 4242, mo: 'none', amp: 60, spd: 80 }, { x: 300, y: 520, w: 240, rows: 2, seed: 77, mo: 'none', amp: 60, spd: 80 }, { x: 1300, y: 520, w: 240, rows: 2, seed: 91, mo: 'none', amp: 60, spd: 80 }],
      hero: { i: 0, x: -200 }, spawns: [{ i: 1, x: 0 }, { i: 2, x: 0 }, { i: 0, x: 280 }], props: [{ t: 'oak', i: 0, x: -360, s: 100, f: 0 }, { t: 'bush', i: 0, x: 380, s: 100, f: 0 }, { t: 'flowers', i: 0, x: -60, s: 100, f: 0 }], gadgets: [],
      waves: [[{ foe: 'grunt', el: 'theme', n: 2, sp: -1 }], [{ foe: 'grunt', el: 'theme', n: 2, sp: -1 }, { foe: 'caster', el: 'theme', n: 1, sp: -1 }]],
    };
  }
  // the stage the game runs for a map
  function mapStage(m) {
    const realm = MapKit.realmFor(m), d = 0.1 + m.tough / 100 * 0.95;
    const elOf = el => el === 'theme' ? realm.element : el === 'none' || ELEMENT_BY_ID[el] ? el : realm.element;
    const waves = m.waves.map(w => {
      const out = [];
      for (const e of w) for (let k = 0; k < e.n; k++) {
        let spec;
        const em = /^m/.test(e.foe) ? list().find(x => x.id === e.foe && x.kind === 'enemy') : null;
        if (em) spec = foeSpec(em, { d });
        else if (e.foe === 'boss') spec = { type: 'boss', element: elOf(e.el), d, hpMul: 4.5, boss: { name: 'Warlord', title: m.name } };
        else spec = { type: FOES.includes(e.foe) ? e.foe : 'grunt', element: elOf(e.el), d };
        spec.sp = e.sp;
        out.push(spec);
      }
      return out;
    });
    return {
      realm: -1, stage: -1, custom: true, mapId: m.id, name: m.name, d, twist: 'none', map: m, realmDef: realm, heroAt: m.hero, spawnPts: m.spawns,
      arena: { name: m.name, isl: m.islands.map(q => [q.x, q.y, q.w, MapKit.motionOf(q), { rows: q.rows, seed: q.seed }]) },
      waves, boss: waves.some(w => w.some(sp => sp.type === 'boss')),
    };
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
    mv.cd = Math.max(0.05, mv.cd * spec.cd / 100);   // a floor so very short cooldowns can't flood the screen
    if (mv.speed) mv.speed *= spec.speed / 100;
    scale(mv, ['knock'], spec.knock / 100);
    return mv;
  }
  // give one built move the element's perks (see PERKS)
  function addPerks(mv, perks) {
    if (!perks || !perks.length) return;
    // a Gumball Machine's gumballs are shots too
    if (mv.shot && typeof mv.shot === 'object') { mv.shot.kind = 'projectile'; addPerks(mv.shot, perks); delete mv.shot.kind; }
    const shot = mv.kind === 'projectile' || mv.kind === 'rain';
    const d = mv.dmg || 6;
    for (const p of perks) {
      switch (p) {
        case 'homing': if (shot) mv.homing = Math.max(mv.homing || 0, 3.5); break;
        case 'pierce': if (shot) mv.pierce = true; break;
        case 'ricochet': if (shot) mv.bounce = (mv.bounce || 0) + 2; break;
        case 'chain': if (shot) mv.chain = mv.chain ? { ...mv.chain, n: mv.chain.n + 1 } : { n: 2, r: 260, mul: 0.5 }; break;
        case 'splinter': if (shot) mv.split = mv.split ? { ...mv.split, n: mv.split.n + 1 }
          : { n: 3, speed: 520, radius: Math.max(6, (mv.radius || 10) * 0.55), dmg: Math.max(1, Math.round(d * 0.35)), knock: 200, lift: 0.4, grav: 1200, life: 0.8, style: mv.style }; break;
        case 'blast': if (shot && !mv.explode) mv.explode = { r: 64, dmg: Math.max(2, Math.round(d * 0.45)), knock: 280 }; break;
        case 'twin': if (mv.kind === 'projectile' && !mv.radial) {
          const n = mv.count || 1; mv.count = n + 1; mv.spread = mv.spread || 0.12; mv.dmg = Math.max(1, d * (n + 0.6) / (n + 1)); } break;
        case 'growing': if (shot) mv.grow = Math.max(mv.grow || 0, 40); break;
        case 'burn': mv.burn = mv.burn || { dps: 5, dur: 2.2 }; break;
        case 'poison': mv.poison = mv.poison || { dps: 5, dur: 3 }; break;
        case 'chill': mv.chill = Math.max(mv.chill || 0, 1.2); break;
        case 'leech': mv.leech = Math.max(mv.leech || 0, 0.15); break;
        case 'shock': mv.shock = Math.max(mv.shock || 0, 0.35); break;
        case 'fear': mv.fear = Math.max(mv.fear || 0, 1); break;
        case 'heavy': if (mv.knock) mv.knock *= 1.3; break;
        case 'slayer': mv.bossMul = 1.5; break;
        case 'lucky': mv.critP = 0.15; break;
      }
    }
    // pieces and blasts spun off a shot keep its on-hit perks
    if (mv.split && typeof mv.split === 'object') for (const k of ['burn', 'poison', 'chill', 'leech', 'shock', 'fear', 'bossMul', 'critP']) if (mv[k] != null && mv.split[k] == null) mv.split[k] = mv[k];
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
      // each move carries its own traits (older saves: the element's one list)
      moves.forEach((mv, i) => addPerks(mv, (m.moves[i] && m.moves[i].perks) || m.perks));
      const e = { id, name: m.name, color: m.color, deep: m.deep, price: 0, mod: true, modIcon: m.icon, blurb: m.desc || 'A modded element.', moves };
      ELEMENTS.push(e); ELEMENT_BY_ID[id] = e; AURA[id] = m.color; ICON_PATHS[id] = ICON_PATHS[m.icon];
      applied.push(id);
    }
  }
  // the UI listens here so switching mods on or off shows everywhere at once
  let onChange = null;
  const applyRaw = apply;
  function applyAndNotify() { applyRaw(); if (onChange) try { onChange(); } catch (e) { console.warn('mods onChange', e); } }

  function list() { return data().list; }
  function enabled(kind) { const d = data(); return d.on ? d.list.filter(m => m.on && (!kind || m.kind === kind)) : []; }
  // mods count as "on" only once unlocked, with the master switch on and at least one mod (other than a map) enabled
  function active() { return unlocked() && enabled().some(m => m.kind !== 'map'); }
  function maps() { return unlocked() ? list().filter(m => m.kind === 'map') : []; }

  function save(raw) {
    const r = clean(raw);
    if (!r.ok) return r;
    const L = list(), i = L.findIndex(m => m.id === r.mod.id);
    if (i < 0 && L.length >= LIMITS.mods) return { ok: false, reason: `You can keep up to ${LIMITS.mods} mods. Delete one first.` };
    if (r.mod.kind === 'element' && i < 0 && L.filter(m => m.kind === 'element').length >= LIMITS.elements) return { ok: false, reason: `Up to ${LIMITS.elements} custom elements.` };
    if (r.mod.kind === 'map' && i < 0 && L.filter(m => m.kind === 'map').length >= LIMITS.maps) return { ok: false, reason: `Up to ${LIMITS.maps} maps.` };
    if (i >= 0) L[i] = r.mod; else L.unshift(r.mod);
    Save.save(); applyAndNotify();
    return { ok: true, mod: r.mod };
  }
  function remove(id) { const d = data(); d.list = d.list.filter(m => m.id !== id); Save.save(); applyAndNotify(); }
  function toggle(id, on) { const m = list().find(x => x.id === id); if (m) { m.on = on; Save.save(); applyAndNotify(); } }
  function setOn(on) { data().on = !!on; Save.save(); applyAndNotify(); }
  function isOn() { return !!data().on; }

  /* -------- share codes: ER1.<base64 json>.<checksum>; validated in full on the way in */
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  // a map's code carries the custom enemies its waves use, so it plays the same on a friend's game
  function toCode(m) {
    const { id, on, ...body } = m;
    if (m.kind === 'map') {
      const refs = [...new Set(m.waves.flat().map(e => e.foe).filter(f => /^m/.test(f)))];
      body.bundle = refs.map(r => list().find(x => x.id === r && x.kind === 'enemy')).filter(Boolean).map(({ on: _, ...b }) => b);
    }
    const json = JSON.stringify(body), b = btoa(unescape(encodeURIComponent(json)));
    return `ER1.${b}.${hash(json)}`;
  }
  function fromCode(code) {
    const s = String(code || '').replace(/\s+/g, '');
    if (s.length > 24000) return { ok: false, reason: 'That code is too long.' };
    const mm = /^ER1\.([A-Za-z0-9+/=]+)\.([a-z0-9]+)$/.exec(s);
    if (!mm) return { ok: false, reason: 'That doesn\'t look like an Element Rag mod code.' };
    let json, raw;
    try { json = decodeURIComponent(escape(atob(mm[1]))); raw = JSON.parse(json); } catch (e) { return { ok: false, reason: 'That code is damaged.' }; }
    if (hash(json) !== mm[2]) return { ok: false, reason: 'That code is damaged or was edited.' };
    return checkBundled(raw);
  }
  // a map plus the enemies it brings: every one is checked before anything installs
  function checkBundled(raw) {
    const bundle = raw && raw.kind === 'map' && Array.isArray(raw.bundle) ? raw.bundle.slice(0, 12) : [];
    const foes = [];
    for (const b of bundle) {
      if (!b || b.kind !== 'enemy') return { ok: false, reason: 'That map carries a broken enemy.' };
      const r = clean(b, { fresh: true });
      if (!r.ok) return { ok: false, reason: 'Bundled enemy: ' + r.reason };
      foes.push({ ref: b.id, mod: r.mod });
    }
    const r = clean(raw, { fresh: true });
    return r.ok ? Object.assign(r, { foes }) : r;
  }
  function install(raw) {
    const r = raw && raw.kind === 'map' && raw.bundle ? checkBundled(raw) : clean(raw, { fresh: true });
    if (!r.ok) return r;
    if (list().some(m => m.name === r.mod.name && m.kind === r.mod.kind)) return { ok: false, reason: 'You already have a mod with that name.' };
    const map = r.mod;
    if (map.kind === 'map') {
      if (list().filter(m => m.kind === 'map').length >= LIMITS.maps) return { ok: false, reason: `Up to ${LIMITS.maps} maps.` };
      const ids = {};
      for (const f of r.foes || []) {
        const have = list().find(m => m.kind === 'enemy' && m.name === f.mod.name);
        if (have) { ids[f.ref] = have.id; continue; }
        const s = save(f.mod);
        if (!s.ok) return s;
        ids[f.ref] = s.mod.id;
      }
      for (const w of map.waves) for (const e of w) if (/^m/.test(e.foe)) e.foe = ids[e.foe] || 'grunt';
    }
    return save(map);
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
    return foeSpec(m, spec);
  }
  function foeSpec(m, spec) {
    const tr = m.traits || [];
    const o = Object.assign({}, spec, { type: m.type, element: ELEMENT_BY_ID[m.el] || m.el === 'none' ? m.el : 'none', hpMul: (spec.hpMul || 1) * m.hp / 100 * (tr.includes('boss') ? 4 : 1), dmgBoost: (spec.dmgBoost || 1) * m.dmg / 100, scale: ENEMY_TYPES[m.type].scale * m.scale / 100 * (tr.includes('boss') ? 1.15 : 1), speedMul: (spec.speedMul || 1) * m.move / 100, hat: m.hat || spec.hat, modName: m.name, traits: tr.slice() });
    if (tr.includes('boss')) o.boss = { name: m.name, title: 'MODDED BOSS' };
    return o;
  }

  /* -------- featured mods: made for the game, shown on the Community tab */
  const FEATURED = [
    { kind: 'element', name: 'Bubblegum Blaster', desc: 'Huge, slow gumballs and a sticky pool that leaves foes reeling.', color: '#ff8fd0', deep: '#7a2f8f', icon: 'candy',
      moves: [{ from: 'gumball', name: 'Mega Gum', dmg: 130, cd: 140, size: 150, speed: 85, knock: 140 }, { from: 'gumball_machine', dmg: 100, cd: 100, size: 100, speed: 100, knock: 100 }, { from: 'ink_pool', name: 'Gum Puddle', dmg: 80, cd: 100, size: 120, speed: 100, knock: 100 }] },
    { kind: 'element', name: 'Storm Knight', desc: 'A sword arm, a lightning blink and the whole sky on call.', color: '#e6f0ff', deep: '#3b5bd6', icon: 'lightning',
      moves: [{ from: 'blade_arc', name: 'Volt Edge', dmg: 100, cd: 100, size: 110, speed: 100, knock: 120 }, { from: 'blink', dmg: 100, cd: 90, size: 100, speed: 100, knock: 100 }, { from: 'thunderstorm', dmg: 110, cd: 120, size: 100, speed: 100, knock: 100 }] },
    { kind: 'enemy', name: 'Tiny Terrors', desc: 'Small, fast Ember imps that split in two when beaten.', type: 'grunt', el: 'fire', hp: 60, dmg: 80, scale: 80, move: 145, rate: 55, traits: ['splitter'] },
    { kind: 'enemy', name: 'Stone Giants', desc: 'Huge, armoured brutes that hit like an avalanche.', type: 'brute', el: 'earth', hp: 220, dmg: 150, scale: 140, move: 75, rate: 25, traits: ['armored', 'heavy'] },
    { kind: 'map', name: 'Sky Ladder', desc: 'Climb the floating steps. A jump pad, a spring at the top, a Warlord at the end.', theme: 'verdant', palette: 'theme', top: null, rock: null, accent: '#ffcf4a', weather: 'leaf', grade: 'golden', tough: 45,
      islands: [{ x: 800, y: 720, w: 720, rows: 4, seed: 1201, mo: 'none', amp: 60, spd: 80 }, { x: 300, y: 600, w: 240, rows: 2, seed: 33, mo: 'bob', amp: 40, spd: 70 }, { x: 1300, y: 600, w: 240, rows: 2, seed: 44, mo: 'bob', amp: 40, spd: 70 }, { x: 560, y: 440, w: 240, rows: 2, seed: 55, mo: 'none', amp: 60, spd: 80 }, { x: 1040, y: 440, w: 240, rows: 2, seed: 66, mo: 'none', amp: 60, spd: 80 }, { x: 800, y: 300, w: 280, rows: 3, seed: 77, mo: 'slide', amp: 80, spd: 60 }],
      hero: { i: 0, x: -200 }, spawns: [{ i: 1, x: 0 }, { i: 2, x: 0 }, { i: 3, x: 0 }, { i: 4, x: 0 }, { i: 5, x: 0 }],
      props: [{ t: 'oak', i: 0, x: -290, s: 110, f: 0 }, { t: 'flowers', i: 0, x: -120, s: 100, f: 0 }, { t: 'bush', i: 0, x: 290, s: 100, f: 1 }, { t: 'mushroom', i: 0, x: 200, s: 90, f: 0 }, { t: 'banner', i: 0, x: 110, s: 100, f: 0 }, { t: 'grass', i: 1, x: -40, s: 100, f: 0 }, { t: 'grass', i: 2, x: 40, s: 100, f: 1 }, { t: 'lamp', i: 3, x: -80, s: 90, f: 0 }, { t: 'pine', i: 4, x: 70, s: 80, f: 0 }, { t: 'flowers', i: 5, x: -80, s: 80, f: 1 }],
      gadgets: [{ t: 'pad', i: 0, x: 0 }, { t: 'spring', i: 5, x: 40 }],
      waves: [[{ foe: 'grunt', el: 'theme', n: 2, sp: 0 }, { foe: 'grunt', el: 'theme', n: 1, sp: 1 }], [{ foe: 'caster', el: 'theme', n: 2, sp: 2 }, { foe: 'mfeat01', el: 'theme', n: 3, sp: -1 }], [{ foe: 'boss', el: 'theme', n: 1, sp: 4 }, { foe: 'grunt', el: 'theme', n: 2, sp: -1 }]],
      bundle: [{ id: 'mfeat01', kind: 'enemy', name: 'Tiny Terrors', desc: 'Small, fast Ember imps that split in two when beaten.', type: 'grunt', el: 'fire', hp: 60, dmg: 80, scale: 80, move: 145, rate: 55, traits: ['splitter'] }] },
    { kind: 'map', name: 'Lantern Night', desc: 'A frozen night lit by lanterns. Mind the spikes and the Stone Giants.', theme: 'frost', palette: 'snow', top: null, rock: null, accent: '#7fe0ff', weather: 'snow', grade: 'night', tough: 55,
      islands: [{ x: 460, y: 700, w: 560, rows: 4, seed: 901, mo: 'none', amp: 60, spd: 80 }, { x: 1140, y: 700, w: 560, rows: 4, seed: 902, mo: 'none', amp: 60, spd: 80 }, { x: 800, y: 520, w: 240, rows: 2, seed: 903, mo: 'orbit', amp: 40, spd: 60 }, { x: 260, y: 470, w: 200, rows: 2, seed: 904, mo: 'none', amp: 60, spd: 80 }, { x: 1340, y: 470, w: 200, rows: 2, seed: 905, mo: 'none', amp: 60, spd: 80 }, { x: 800, y: 300, w: 200, rows: 2, seed: 906, mo: 'slide', amp: 120, spd: 50 }],
      hero: { i: 0, x: -120 }, spawns: [{ i: 1, x: 120 }, { i: 3, x: 0 }, { i: 4, x: 0 }, { i: 5, x: 0 }],
      props: [{ t: 'lamp', i: 0, x: -200, s: 100, f: 0 }, { t: 'lamp', i: 1, x: 220, s: 100, f: 1 }, { t: 'snowman', i: 0, x: 40, s: 100, f: 0 }, { t: 'pine', i: 1, x: -40, s: 110, f: 0 }, { t: 'pine', i: 0, x: -250, s: 90, f: 1 }, { t: 'crystal', i: 3, x: -30, s: 90, f: 0 }, { t: 'crystal', i: 4, x: 30, s: 90, f: 1 }, { t: 'banner', i: 1, x: 80, s: 100, f: 0 }, { t: 'rock', i: 2, x: 60, s: 70, f: 0 }],
      gadgets: [{ t: 'pad', i: 0, x: 200 }, { t: 'spikes', i: 1, x: -170 }, { t: 'spring', i: 5, x: 0 }],
      waves: [[{ foe: 'grunt', el: 'theme', n: 2, sp: 0 }, { foe: 'caster', el: 'theme', n: 1, sp: 2 }], [{ foe: 'mfeat02', el: 'theme', n: 1, sp: 0 }, { foe: 'grunt', el: 'theme', n: 2, sp: 1 }], [{ foe: 'boss', el: 'theme', n: 1, sp: 0 }, { foe: 'caster', el: 'theme', n: 2, sp: -1 }]],
      bundle: [{ id: 'mfeat02', kind: 'enemy', name: 'Stone Giants', desc: 'Huge, armoured brutes that hit like an avalanche.', type: 'brute', el: 'earth', hp: 220, dmg: 150, scale: 140, move: 75, rate: 25, traits: ['armored', 'heavy'] }] },
    { kind: 'rules', name: 'Moon Gravity', desc: 'Everyone floats. Big air, big ring-outs.', heroHp: 100, foeHp: 100, allDmg: 100, lowGrav: true },
    { kind: 'rules', name: 'Glass Cannons', desc: 'Everyone has half the health. Every hit counts.', heroHp: 50, foeHp: 50, allDmg: 100, lowGrav: false },
  ];

  return { ModGuard, RANGE, LIMITS, UNLOCK_COST, TRAITS, MAX_TRAITS, PERKS, MAX_PERKS, MAPL, unlocked, unlock, maps, blankMap, mapStage, foeSpec, TYPES, mains, powers, findMove, list, enabled, active, isOn, setOn, toggle, save, remove, clean, apply: applyAndNotify, set onChange(fn) { onChange = fn; }, toCode, fromCode, install, rules, swapFoe, FEATURED };
})();
