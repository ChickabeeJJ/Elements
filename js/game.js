'use strict';
/* =========================================================================
   Game: elemental ragdoll brawl. Owns the arena, fighters, every move's
   runtime (projectiles, melee hitboxes, dashes, novas, waves, zones,
   strikes, beams), enemy AI, wave flow and rendering.
   ========================================================================= */

const STEP = 1 / 120;
const RINGOUT_Y = H + 240;
const SWAP_CD = 0.35;

const Game = (() => {
  let canvas, ctx, dpr = 1;
  const view = { x0: 0, y0: 0, w: W, h: H, scale: 1, ox: 0, oy: 0, cw: 1, ch: 1 };
  // camera: on small screens it zooms in and follows the player so fighters stay readable
  const cam = { z: 1, x: W / 2, y: H / 2, k: 1, ox: 0, oy: 0 };
  const fx = new FX();
  const amb = new Ambience();
  let realmIdx = 0, realm = REALMS[0], arena = ARENAS[0];
  let state = 'idle';
  let readyT = 0, readyN = -1;   // arena countdown: nobody can act until FIGHT
  let paused = false;
  let mode = null, stageDef = null, waveIdx = -1, waveTimer = 0, endlessWaveNo = 0;
  let islands = [], player = null, enemies = [];
  let projectiles = [], zones = [], waves = [], strikes = [], spawns = [], pickups = [];
  let eruptions = [], walls = [], mines = [], resonances = [], dragons = [];
  let vineSwing = null, enemyVines = [];
  let lavas = [], coils = [], links = [], pianos = [], blasts = [];   // newer element powers
  let pads = [], grasps = [], slots = [], geysers = [], turrets = [];
  let clips = [], errors = [], glitchFx = 0;   // Glitch: cut & paste selections, error windows, screen tearing
  let sleighs = [], gifts = [], merry = null;   // Santa: the sleigh convoy, buff presents, the Merry Christmas finale
  let lifts = [], midnights = [], nyWarn = [];   // Firework: strapped rockets, the Midnight clock; Midnight Rush's incoming shells
  const shells = new FireworkShow(), skyShow = new FireworkShow();   // bursts in the fight, and the show behind the New Year islands
  let rhythmFreeze = false;   // Tempo's Encore: the world holds still while the song plays
  let dummyTimer = 0;
  let time = 0, timeScale = 1, slowmo = 0, hitstop = 0, shake = 0, hurtFlash = 0, healFlash = 0, acc = 0, endTimer = 0, realmFlash = 0;
  let run = null, pStats = Save.playerStats(), pickupTimer = 8;
  const combo = { n: 0, t: 0, best: 0 };
  const hooks = {};
  const input = { left: false, right: false, joyX: 0, attack: false, mouse: null, dirAim: null, queued: {} };
  let idleDemo = { t: 2, i: 0 };

  /* ------------------------------------------------------------ setup */
  function init(cv) {
    canvas = cv;
    ctx = canvas.getContext('2d', { alpha: false });   // it always fills the window: no blending with the page behind it
    resize();
    Redraw.on(() => { tintCv = null; });
    idleScene(0);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = window.innerWidth, ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    // fit the arena; allow a slight crop on odd aspect ratios instead of heavy letterboxing
    const scale = Math.min(cw / (W * 0.94), ch / (H * 0.9), Math.max(cw / W, ch / H));
    view.scale = scale; view.cw = cw; view.ch = ch;
    view.ox = (cw - W * scale) / 2; view.oy = (ch - H * scale) / 2;
    view.x0 = -view.ox / scale; view.y0 = -view.oy / scale;
    view.w = cw / scale; view.h = ch / scale;
    updateCam(0, true);
  }

  let shiftX = 0;   // screen-space offset for the menu scene (home menu column)
  function setShift(px) { shiftX = px; }

  // portrait phones: the arena is framed for width, so the camera zooms in further and sits higher,
  // leaving the lower part of the screen for the thumbs (joystick and attack buttons)
  const portraitView = () => view.ch > view.cw * 1.1;
  function wantZoom() {
    if (dev.camOverride) return dev.camOverride.z;
    if (dev.cinematic) return 1;
    if (state === 'idle') return portraitView() ? 1.35 : 1;
    return clamp(0.64 / view.scale, 1, portraitView() ? 2.05 : 1.42);
  }
  function updateCam(dt, snap) {
    const z = wantZoom();
    cam.z = snap ? z : lerp(cam.z, z, Math.min(1, dt * 3));
    let tx = W / 2, ty = H / 2;
    if (dev.camOverride) { tx = dev.camOverride.x; ty = dev.camOverride.y; }
    else if (cam.z > 1.001 && player) {
      const r = player.root;
      tx = r.x; ty = Math.min(r.y - 70, H * 0.62);
    }
    const vw = view.w / cam.z, vh = view.h / cam.z;
    tx = clamp(tx, view.x0 + vw / 2, view.x0 + view.w - vw / 2);
    ty = clamp(ty, view.y0 + vh / 2, view.y0 + view.h - vh / 2);
    const f = snap ? 1 : Math.min(1, dt * 5);
    cam.x = lerp(cam.x, tx, f); cam.y = lerp(cam.y, ty, f);
    cam.x = clamp(cam.x, view.x0 + vw / 2, view.x0 + view.w - vw / 2);
    cam.y = clamp(cam.y, view.y0 + vh / 2, view.y0 + view.h - vh / 2);
    cam.k = view.scale * cam.z;
    const sx = state === 'idle' ? shiftX : 0;
    cam.sx = snap ? sx : lerp(cam.sx || 0, sx, Math.min(1, dt * 6));
    cam.ox = view.cw / 2 - cam.x * cam.k + cam.sx;
    cam.oy = view.ch * (portraitView() ? (state === 'idle' ? 0.31 : 0.42) : 0.5) - cam.y * cam.k;
  }

  function setRealm(i) {
    const def = typeof i === 'object' ? i : null;
    realmIdx = def ? (def.musicIdx ?? 3) : i; realm = def || REALMS[i];   // the Winterfest realm borrows Frostpeak's music
    amb.setRealm(realm, view);
    Sfx.setRealm(realmIdx);
    hooks.onRealm && hooks.onRealm(realmIdx);
  }
  const idleRealm = () => (realm && realm.id === 'winterfest' ? WINTER_REALM : realm && realm.id === 'newyear' ? NEWYEAR_REALM : realmIdx);

  // variant reseeds island shapes so each stage looks a little different
  const ISLAND_MIN_W = 200;
  function buildArena(a, variant = 0) {
    arena = a;
    // no island narrower than 200: smaller ones were too hard to stand and fight on
    // floating islands (well above the lowest ground) are built thinner, so their undersides never crowd the fighting below
    const ground = Math.max(...a.isl.map(d => d[1]));
    islands = a.isl.map(([x, y, w, motion, extra], i) => {
      const W = Math.max(ISLAND_MIN_W, w);
      return new Island(x, y, W, { seed: (extra && extra.seed) || 101 + i * 37 + realmIdx * 11 + variant * 7919, motion, rows: extra && extra.rows, depth: y < ground - 60 ? Math.min(110, W * 0.3 + 50) : 0 });
    });
  }

  const arenaNamed = n => ARENAS.find(a => a.name === n) || ARENAS[0];
  // a modded map puts the hero where its maker chose; everywhere else it's the main island
  function spawnPoint() {
    const h = stageDef && stageDef.heroAt, hi = h && islands[h.i];
    if (hi) return { x: hi.x + h.x, y: hi.top, isl: hi, exact: true };
    const m = islands[0]; return { x: m.x, y: m.top, isl: m };
  }

  function makePlayer() {
    const sp = spawnPoint();
    const f = new Fighter({
      x: sp.exact ? sp.x : sp.x - 120, y: sp.y, facing: 1, isPlayer: true, scale: 1.05, body: Cosmetics.colour().body, shade: Cosmetics.shadeOf(Cosmetics.colour().body),
      hp: pStats.hp, speed: 380 * pStats.speedMul, jumpV: 1060 * pStats.jumpMul, maxJumps: 2, weight: 1,
    });
    f.hat = Cosmetics.hat();
    if (run && run.twist === 'lowgrav') f.gMul = LOWGRAV;
    f.root.grounded = true; f.root.plat = sp.isl;
    f.team = 'player';
    f.loadout = Save.loadout();
    if (run && run.trial) f.loadout = [run.trial].concat(f.loadout.filter(id => id !== run.trial)).slice(0, 3);   // ad trial leads
    f.elIdx = 0; f.swapT = 0; f.comboIdx = 0; f.comboT = 0;
    setPlayerElement(f, f.loadout[0], true);
    return f;
  }

  function setPlayerElement(f, id, quiet) {
    f.el = id;
    f.accent = AURA[id];
    f.capeColor = ELEMENT_BY_ID[id].deep;
    if (!quiet) {
      const h = f.hand();
      fx.burst(h.x, h.y, ELEMENT_BY_ID[id].color, 16, 220, { life: 0.4 });
      fx.ring(f.center().x, f.center().y, ELEMENT_BY_ID[id].color, 70, 0.35);
      Sfx.swap(id);
    }
    hooks.onElement && hooks.onElement(id);
  }

  function clearField() {
    fx.clear();
    enemies = []; projectiles = []; zones = []; waves = []; strikes = []; spawns = []; pickups = [];
    eruptions = []; walls = []; mines = []; resonances = []; dragons = []; lavas = []; coils = []; links = []; pianos = []; blasts = []; rhythmFreeze = false; pads = []; grasps = []; slots = []; geysers = []; turrets = []; clips = []; errors = []; glitchFx = 0; sleighs = []; gifts = []; merry = null; fx.thin = 0; lifts = []; midnights = []; nyWarn = []; shells.clear();
    timeScale = 1; slowmo = 0; hitstop = 0; shake = 0; hurtFlash = 0; healFlash = 0; acc = 0;
    combo.n = 0; combo.t = 0; combo.best = 0;
    input.attack = false; input.queued = {}; vineSwing = null; enemyVines = []; booms = [];
  }

  /* menu backdrop: the hero shows off moves against a sparring dummy */
  function idleScene(r) {
    state = 'idle'; mode = null; paused = false; run = null; preview = null; stageDef = null;
    setRealm(r);
    pStats = Save.playerStats();
    buildArena(arenaNamed('Crossing'));
    clearField();
    player = makePlayer();
    const sp = islands[0];
    const dummy = spawnEnemyAt({ type: 'grunt', element: realm.element, d: 0 }, sp.x + 170, sp.top, true);
    dummy.decor = true; dummy.facing = -1;
    idleDemo = { t: 1.5, i: 0 };
  }

  function start(opts) {
    mode = opts.mode;
    paused = false;
    pStats = Save.playerStats();
    run = { kills: 0, ringouts: 0, hits: 0, essence: 0, essenceRemainder: 0, dmgTaken: 0, r: opts.r || 0, s: opts.s || 0, falls: 0 };
    // mods: a modded run pays out nothing (see finish / quit); the Arena never runs modded
    run.modded = mode !== 'duel' && mode !== 'tutorial' && (Mods.active() || !!opts.map);   // a modded map is always a modded run
    run.rules = run.modded ? Mods.rules() : null;
    // a trial element lasts this whole run (stage, Arena match or Endless run), then it's gone
    if (!run.modded && (mode === 'stage' || mode === 'duel' || mode === 'endless' || mode === 'event')) run.trial = Save.takeTrial();
    // armed Shop items are spent on a stage, an Endless run or an event stage (never the Arena)
    run.items = !run.modded && (mode === 'stage' || mode === 'endless' || mode === 'event') ? Cosmetics.consume() : [];   // modded play never spends items
    applyItems(run.items);
    if (mode === 'stage' && opts.map) {
      // a player-made map: its islands, theme, scenery, gadgets, spawn points and waves
      stageDef = Mods.mapStage(opts.map);
      run.twist = 'none';
      setRealm(stageDef.realmDef);
      buildArena(stageDef.arena, 0);
      waveIdx = -1;
    } else if (mode === 'stage') {
      stageDef = buildStage(opts.r, opts.s);
      run.twist = stageDef.twist || 'none';
      setRealm(opts.r);
      buildArena(stageDef.arena, 1 + opts.r * 16 + opts.s);
      waveIdx = -1;
    } else if (mode === 'event') {
      // Winterfest: one of the 20 event stages (or the first-time how-to)
      stageDef = opts.ny ? buildMidnightRush() : buildWinterStage(opts.i);   // or New Year's Midnight Rush
      run.twist = opts.tutorial ? 'none' : stageDef.twist;
      run.evI = opts.i;
      setRealm(stageDef.realm);
      buildArena(opts.tutorial ? { name: 'Snowfield', isl: [[800, 700, 760], [330, 590, 200], [1270, 590, 200], [800, 470, 200]] } : stageDef.arena, 5000 + opts.i * 13);
      waveIdx = -1;
    } else if (mode === 'duel') {
      // Arena: one rival, one island chain, first knock-out or ring-out wins
      stageDef = null;
      run.rival = opts.rival;
      run.rounds = { n: 1, me: 0, them: 0 };   // best of three
      setRealm(opts.rival.realm % REALMS.length);
      buildArena(arenaNamed(opts.rival.arena) || ARENAS[opts.rival.realm % ARENAS.length], 900 + opts.rival.seed);
    } else if (mode === 'tutorial' || mode === 'test') {
      stageDef = null;
      setRealm(0);
      buildArena(ARENAS[0]);
      if (mode === 'tutorial') run.tut = { moved: 0, jumped: 0, attacks: 0, powers: 0, hits: 0 };
    } else {
      stageDef = null;
      setRealm(0);
      buildArena(arenaNamed('Crossing'));
      endlessWaveNo = 0;
    }
    clearField();
    if (run.rules && run.rules.lowGrav) run.twist = 'lowgrav';
    player = makePlayer();
    player.invuln = 1;
    if (run.rules) { player.maxHp = Math.round(player.maxHp * run.rules.heroHp); player.hp = player.maxHp; }
    if (mode === 'tutorial') {
      const sp = islands[0];
      const dummy = spawnEnemyAt({ type: 'grunt', element: 'nature', d: 0 }, sp.x + 200, sp.top, true);
      dummy.decor = true; dummy.facing = -1;
    }
    if (mode === 'test') spawnTestDummy();
    if (mode === 'duel') spawnRival(opts.rival);
    if (mode === 'event') setupEvent(!!opts.tutorial);
    waveTimer = 1.0;
    pickupTimer = rand(9, 13);
    state = 'play';
    readyT = 0; readyN = -1;
    if (mode === 'duel') startCount(1.6);   // after the bars lift
    Platform.gameplayStart();
    hooks.onStart && hooks.onStart();
  }

  /* Arena rival: built like a player (upgrades, three elements it swaps between,
     double jump) and played by the AI; skill scales with the rival's rank */
  function spawnRival(rv) {
    const sp = islands[0];
    const x = clamp(sp.x + 240, sp.left + 70, sp.right - 70);
    const u = rv.stats;
    const f = spawnEnemyAt({ type: 'rival', element: rv.loadout[0], d: rv.d, scale: 1.05, weight: 1, hp: u.hp, rival: true, hat: rv.hat || null, boss: { name: rv.name, title: rv.tier.label } }, x, sp.top, true);
    f.body = rv.body; f.shade = mixHex(rv.body, '#10131b', 0.16);
    f.speed = 400 * u.speedMul; f.jumpV = 1060 * u.jumpMul;
    f.facing = -1;
    const ai = f.ai;
    ai.rv = u; ai.loadout = rv.loadout; ai.elIdx = 0; ai.swapT = rand(3, 5);
    ai.net = !!rv.live && !rv.dropped;   // a live opponent drives this fighter over the network
    ai.stats.cdMul = u.cdMul * 0.85;          // attacks come a little quicker than a player's base rate
    ai.stats.think *= 0.7;                    // reads and reacts faster
    ai.thinkT = 1.4;   // a beat to get ready before the first exchange
    setRivalElement(f, rv.loadout[0], true);
    return f;
  }
  function setRivalElement(f, id, quiet) {
    f.el = id; f.accent = AURA[id]; f.capeColor = ELEMENT_BY_ID[id].deep;
    f.ai.kit = enemyKit(id, 'boss', realm.id);
    if (f.ai.d < 0.55) f.ai.kit.powers = f.ai.kit.powers.slice(0, 1);   // low ranks: one power per element
    if (!quiet) {
      const h = f.hand();
      fx.burst(h.x, h.y, ELEMENT_BY_ID[id].color, 16, 220, { life: 0.4 });
      fx.ring(f.center().x, f.center().y, ELEMENT_BY_ID[id].color, 70, 0.35);
      Sfx.swap(id);
    }
  }

  // a live opponent left: the AI quietly takes over the same fighter, mid-round
  function rivalTakeover() {
    if (run && run.rival) run.rival.dropped = true;
    for (const e of enemies) if (e.ai && e.ai.rival) { e.ai.net = false; e.ai.thinkT = 0.2; }
  }

  // Arena rounds: first to two
  function duelRoundOver(won) {
    const R = run.rounds;
    if (won) R.me++; else R.them++;
    if (R.me >= 2 || R.them >= 2) { if (won) win(); else lose(true); return; }
    state = 'round'; endTimer = 2.4; slowmo = Math.max(slowmo, 1.1);
    if (won) Sfx.pickup(); else Sfx.ringout();
    hooks.onRound && hooks.onRound({ n: R.n, me: R.me, them: R.them, over: true, won });
  }
  function nextRound() {
    const R = run.rounds, best = combo.best;
    R.n++;
    clearField();
    combo.best = best;
    player = makePlayer(); player.invuln = 1;
    spawnRival(run.rival);
    state = 'play';
    startCount(1.1);   // after the round banner
    hooks.onRound && hooks.onRound({ n: R.n, me: R.me, them: R.them, over: false });
  }
  // lead seconds of the round banner, then 3 · 2 · 1 at COUNT_STEP each, then FIGHT
  const COUNT_STEP = 0.75;
  function startCount(lead) {
    readyT = lead + COUNT_STEP * 3; readyN = 4;
    input.queued = {}; input.attack = false;
  }
  function countTick(dt) {
    readyT = Math.max(0, readyT - dt);
    const n = readyT <= 0 ? 0 : Math.ceil(readyT / COUNT_STEP);
    if (n < readyN && n <= 3) {
      readyN = n;
      hooks.onCount && hooks.onCount(n);
      Sfx.count(n);
      if (n === 0) {
        shake = Math.max(shake, 10);
        input.queued = {}; input.attack = false;   // nothing pressed early fires at the bell
        for (const e of enemies) if (e.ai && e.ai.rival) e.ai.thinkT = 0.35;
        if (player) player.invuln = Math.max(player.invuln, 0.5);
      }
    }
  }
  const counting = () => readyT > 0;

  /* Testing ground: a passive dummy that can be killed and comes back */
  function spawnTestDummy() {
    const sp = islands[0];
    const d = spawnEnemyAt({ type: 'grunt', element: 'none', d: 0.4, hpMul: 3 }, sp.x + 220, sp.top, true);
    d.dummy = true; d.facing = -1;
    return d;
  }

  /* -------------------------------------------------------- enemies */
  // Keep rear limbs readable: shaded, but only subtly darker than the torso.
  function bodyColors(el, type) {
    const E = ELEMENT_BY_ID[el] || NEUTRAL;
    const vivid = E.color || E.deep || '#e6e1d6';
    const bodyMix = type === 'boss' ? 0.68 : type === 'brute' ? 0.76 : 0.82;
    const body = mixHex(E.deep, vivid, bodyMix);
    // Rear limbs and hands should be only a touch darker, not nearly black.
    const shade = mixHex(body, '#10131b', type === 'boss' ? 0.16 : 0.13);
    return [body, shade];
  }

  const AI_KINDS = new Set(['nova', 'updraft', 'dash', 'wave', 'slam', 'strike', 'zone', 'blink', 'shield', 'heal', 'beam', 'projectile', 'pillars', 'orbit', 'pull', 'crush', 'resonance', 'fatal', 'rhythm', 'candymachine', 'sleigh', 'giftdrop', 'liftoff', 'midnight']);
  function enemyKit(el, type, realmId) {
    const E = ELEMENT_BY_ID[el];
    if (!E) return { melee: type === 'caster' ? null : ENEMY_PUNCH, ranged: type === 'grunt' ? null : ENEMY_ROCK, powers: [] };
    const [main, p1, p2] = E.moves;
    const melee = main.type === 'melee' ? main : ENEMY_PUNCH;
    const verdantThorn = realmId === 'verdant' && el === 'nature' && main.vineSwing;
    const ranged = main.type === 'ranged'
      ? (main.vineSwing
        ? (verdantThorn ? Object.assign({}, main, {
            id: 'enemy_vine_lash',
            name: 'Thorn Vine Lash',
            // A visible telegraph and longer cooldown make this a deliberate enemy attack,
            // not the player's rapid hold-to-fire input.
            cd: type === 'boss' ? 3.0 : type === 'brute' ? 3.35 : 3.8,
            windup: type === 'boss' ? 0.32 : 0.4,
            active: 0.08,
            recover: 0.28,
            speed: 1120,
            reach: 580,
            radius: 16,
            dmg: type === 'boss' ? 13 : type === 'brute' ? 11 : 10,
            knock: 210,
            lift: 0.14,
            enemyVine: true,
          }) : ENEMY_ROCK)
        : main)
      : [p1, p2].find(m => m.kind === 'projectile') || ENEMY_ROCK;
    let powers = [];
    if (type === 'brute') powers = [p1, p2].filter(m => AI_KINDS.has(m.kind) && m !== ranged).slice(0, 1);
    if (type === 'boss') powers = [p1, p2].filter(m => AI_KINDS.has(m.kind) && m.kind !== 'heal');
    return {
      melee: type === 'caster' ? null : melee,
      ranged: type === 'grunt' && main.type === 'melee' ? null : ranged,
      powers,
    };
  }

  function spawnEnemyAt(spec, x, y, instant, isl) {
    const T = ENEMY_TYPES[spec.type];
    const stats = enemyStats(spec.type, spec.d);
    if (spec.dmgBoost) stats.dmgMul *= spec.dmgBoost;
    if (spec.cdMul) { stats.cdMul *= spec.cdMul; stats.think *= spec.cdMul; }
    const [body, shade] = bodyColors(spec.element, spec.type);
    const f = new Fighter({
      x, y: instant ? y : y - 520, facing: player && x > player.root.x ? -1 : 1, scale: (spec.scale || T.scale) * (spec.elite ? 1.2 : 1),
      kind: spec.type, el: spec.element, body, shade, accent: AURA[spec.element], weight: (spec.weight || T.weight) * (spec.elite ? 1.4 : 1),
      speed: T.speed * (1 + Math.min(spec.d, 1.2) * 0.3) * (spec.speedMul || 1), jumpV: 1000, maxJumps: spec.type === 'boss' ? 3 : 2,
      hp: spec.hp || Math.round(stats.hp * (spec.hpMul || 1) * (run && run.rules ? run.rules.foeHp : 1)),
    });
    f.team = 'enemy';
    if (spec.modName) f.modName = spec.modName;
    if (spec.elite) f.elite = true;
    if (spec.raider) f.raider = true;
    if (spec.hat) f.hat = spec.hat;
    // during Winterfest some foes everywhere else dress for the season too
    else if (!spec.rival && (mode === 'stage' || mode === 'endless') && Meta.winterLive() && Math.random() < (spec.type === 'boss' ? 0.6 : 0.35)) f.hat = pick(['santa', 'santa', 'elf', 'beanie', 'antlers']);
    else if (!spec.rival && (mode === 'stage' || mode === 'endless') && Meta.newYearLive() && Math.random() < (spec.type === 'boss' ? 0.6 : 0.3)) f.hat = pick(['party', 'party', 'nyglasses']);
    if (spec.frenzy || spec.speedMul > 1) f.frenzy = true;
    if (run && run.twist === 'lowgrav') f.gMul = LOWGRAV;
    f.ai = { stats, thinkT: 0.6, kit: enemyKit(spec.element, spec.type, realm.id), boss: spec.boss || null, rival: !!spec.rival, summoned: 0, d: spec.d, jumpCd: 0 };
    if (spec.traits && spec.traits.length) setupTraits(f, spec);
    if (instant) { f.root.grounded = true; f.root.plat = islands.find(i => x >= i.left && x <= i.right && Math.abs(i.top - y) < 4) || null; }
    else { f.root.grounded = false; f.root.vy = 600; f.root.ghostTo = isl || null; }
    enemies.push(f);
    if (spec.type === 'boss' || f.traitBoss) { hooks.onBoss && hooks.onBoss(f); shake = Math.max(shake, 12); Sfx.boom(1.5); }
    return f;
  }

  function queueSpawn(spec, placement = null) {
    if (run && run.modded && !(stageDef && stageDef.custom)) spec = Mods.swapFoe(spec);   // a map's waves are exactly as authored
    let isl, x;
    if (placement) {
      isl = placement.isl;
      const margin = Math.min(45, isl.w * 0.18);
      x = clamp(placement.x, isl.left + margin, isl.right - margin);
    } else {
      const away = islands.filter(i => !(player && player.root.plat === i));
      isl = spec.type === 'boss' ? islands[0] : pick(away.length ? away : islands);
      const margin = Math.min(60, isl.w * 0.3);
      // Portals open as far from the hero as the island allows (single-island arenas included).
      x = rand(isl.left + margin, isl.right - margin);
      if (player) for (let k = 0; k < 6; k++) { const c = rand(isl.left + margin, isl.right - margin); if (Math.abs(c - player.root.x) > Math.abs(x - player.root.x)) x = c; }
      if (spec.type === 'boss') x = player.root.x < isl.x ? isl.right - 120 : isl.left + 120;
    }
    spawns.push({ spec, isl, ox: x - isl.x, t: 1.0, el: spec.element });
    Sfx.portal();
  }

  // Allocate portal positions per wave, not per enemy, so independently queued enemies
  // cannot accidentally cluster at the same rough spawn spot.
  function queueSpawnWave(specs) {
    if (!specs.length) return;
    // a modded map's foes come out of the spawn points their maker picked; several at one point spread out
    const pts = stageDef && stageDef.spawnPts;
    if (pts) {
      const fixed = specs.filter(sp => sp.sp >= 0 && pts[sp.sp] && islands[pts[sp.sp].i]);
      const at = {};
      for (const spec of fixed) {
        const P = pts[spec.sp], isl = islands[P.i], k = at[spec.sp] = (at[spec.sp] || 0) + 1;
        queueSpawn(spec, { isl, x: isl.x + P.x + (k % 2 ? 1 : -1) * Math.floor(k / 2) * 52 });
      }
      specs = specs.filter(sp => !fixed.includes(sp));
      if (!specs.length) return;
    }
    if (specs.some(spec => spec.type === 'boss')) {
      specs.forEach(spec => queueSpawn(spec));
      return;
    }

    const maxPerPosition = specs.length === 2 ? 1 : 2;
    const makePositions = sourceIslands => {
      const positions = [];
      sourceIslands.forEach(isl => {
        const margin = Math.min(45, isl.w * 0.18);
        const left = isl.left + margin, right = isl.right - margin;
        const span = Math.max(0, right - left);
        // Use distinct left/right zones on small islands and three zones on wider islands.
        const ratios = span >= 420 ? [0.18, 0.5, 0.82] : span >= 180 ? [0.14, 0.86] : [0.5];
        ratios.forEach((ratio, zone) => {
          positions.push({ isl, x: left + span * ratio, key: islands.indexOf(isl) + ':' + zone, margin });
        });
      });
      return positions;
    };

    const awayIslands = islands.filter(isl => !(player && player.root.plat === isl));
    const awayPositions = makePositions(awayIslands);
    // Prefer platforms away from the player, but use the whole arena if that would
    // force enemies to reuse a rough position beyond the allowed limit.
    let positions = awayPositions.length * maxPerPosition >= specs.length
      ? awayPositions : makePositions(islands);

    const used = new Map();
    const placements = [];
    for (const spec of specs) {
      let available = positions.filter(pos => (used.get(pos.key) || 0) < maxPerPosition);
      if (!available.length) {
        positions = makePositions(islands);
        available = positions.filter(pos => (used.get(pos.key) || 0) < maxPerPosition);
      }

      // Spread across empty positions before allowing a second enemy into any one area.
      const minUsed = Math.min(...available.map(pos => used.get(pos.key) || 0));
      available = available.filter(pos => (used.get(pos.key) || 0) === minUsed);
      if (player) {
        available.sort((a, b) => {
          const da = Math.hypot(a.x - player.root.x, a.isl.top - player.root.y);
          const db = Math.hypot(b.x - player.root.x, b.isl.top - player.root.y);
          return db - da;
        });
        // Keep some randomness while favouring positions furthest from the player.
        available = available.slice(0, Math.min(3, available.length));
      }
      const pos = pick(available);
      const count = used.get(pos.key) || 0;
      used.set(pos.key, count + 1);
      // If a larger wave needs two enemies in the same rough area, stagger their
      // portal positions a little so they do not appear perfectly stacked.
      const offset = maxPerPosition === 2 ? (count === 0 ? -22 : 22) : rand(-8, 8);
      placements.push({ isl: pos.isl, x: clamp(pos.x + offset, pos.isl.left + pos.margin, pos.isl.right - pos.margin) });
    }

    specs.forEach((spec, i) => queueSpawn(spec, placements[i]));
  }

  const aliveEnemies = () => enemies.filter(e => e.alive && !e.decor);
  // the sparring dummy (menu demo / training) can be hit; elsewhere decor fighters are ignored
  const blocked = t => t.decor && !(mode === 'tutorial' || state === 'idle');
  const opponents = f => (f.team === 'player' ? enemies.filter(e => e !== f && e.team !== 'player') : player ? [player] : []);

  /* ----------------------------------------------------------- moves */
  function aimFrom(f) { const n = f.pts[P.NECK]; return { x: n.x, y: n.y + 8 * f.s }; }

  // the two lashes are projectiles in code but play as close-range whips, so they keep their pace
  const FOE_SHORT_REACH = new Set(['water_whip', 'vine_lash']);
  // the most oppressive ranged foes get more delay: rapid ice shards, seeking void orbs, the
  // three-pellet slowing sand blast, and the nail gun (a hold-to-spray weapon with a 0.12 s cooldown,
  // which in a foe's hands was a near-constant stream)
  const FOE_MELEE_MIN_CD = 0.7;
  const FOE_RANGED_CD = { ice_shards: 1.45, void_orb: 1.45, sand_blast: 2.4, nail_gun: 7 };
  function tryMove(f, mv, tx, ty) {
    if (!mv || !f.canAct || f.action) return false;
    if ((f.cds[mv.id] || 0) > 0) return false;
    const enemy = f.team === 'enemy';
    let cd = mv.cd;
    if (f.isPlayer && mv.slot !== 'main') cd *= pStats.cdMul;
    if (enemy) cd *= f.ai.stats.cdMul;
    // ranged foes fire a little slower than a player would, so their shots don't feel like a hail
    // (Arena rivals mirror a player and keep the normal rate)
    if (enemy && !f.ai.rival && mv.slot === 'main' && mv.kind === 'projectile' && !FOE_SHORT_REACH.has(mv.id)) cd *= FOE_RANGED_CD[mv.id] || 1.3;
    // ...and never swing faster than a beat apart, so a fast blade combo can't chain into a stun-lock
    if (enemy && !f.ai.rival && mv.kind === 'melee') cd = Math.max(cd, FOE_MELEE_MIN_CD);
    f.cds[mv.id] = cd;
    const o = aimFrom(f);
    const ang = Math.atan2(ty - o.y, tx - o.x);
    f.aim = ang;
    f.facing = Math.cos(ang) >= 0 ? 1 : -1;
    const m = !enemy ? mv : f.ai.rival ? Object.assign({}, mv, { windup: mv.windup * lerp(1.45, 0.95, Math.min(f.ai.d, 1.2)) + 0.02 })
      : Object.assign({}, mv, { windup: mv.windup * f.ai.stats.windupMul + 0.08 });
    const lockKinds = { dive: 1, dragon: 1, sleigh: 1, liftoff: 1, midnight: 1, nova: 1, beam: 1, strike: 1, zone: 1, heal: 1, shield: 1, slam: 1, pillars: 1, pull: 1, crush: 1, resonance: 1, wall: 1 };
    let comboStep = 0;
    if (mv.combo) {
      f.comboIdx = f.comboT > 0 ? (f.comboIdx + 1) % mv.combo.n : 0;
      f.comboT = 0.9;
      comboStep = f.comboIdx;
    }
    f.comboAlt ^= 1;
    f.action = { move: m, t: 0, fired: false, tx, ty, el: f.el, alt: !!f.comboAlt, lock: !!lockKinds[mv.kind], hitSet: new Set(), comboStep };
    if (enemy && !f.ai.rival) Sfx.telegraph();
    return true;
  }

  // custom (modded) elements wash their colour over everything their moves make: shots, zones and particles
  const modTint = el => { const E = ELEMENT_BY_ID[el]; return E && E.mod ? E.color : null; };
  function withTint(el, fn) { const was = fx.tint; fx.tint = modTint(el); try { return fn(); } finally { fx.tint = was; } }
  function updateAction(f, dt) { return f.action ? withTint(f.action.el, () => updateActionRaw(f, dt)) : updateActionRaw(f, dt); }
  function updateActionRaw(f, dt) {
    const act = f.action;
    if (!act) return;
    if (f.mode !== 'active') { f.action = null; f.slam = false; return; }
    if (f.status.freeze > 0) return;
    const mv = act.move;
    act.t += dt;
    if (f.isPlayer && mv.kind === 'beam') {
      const a = playerAim();
      const o = aimFrom(f);
      f.aim = Math.atan2(a.y - o.y, a.x - o.x);
      f.facing = Math.cos(f.aim) >= 0 ? 1 : -1;
    } else if (f.ai && !f.ai.rival && mv.kind === 'beam' && act.t >= mv.windup) {
      // foes sweep the beam through an arc that starts off-target, so it can be read and dodged
      if (!act.sweep) { const dir = Math.random() < 0.5 ? -1 : 1; act.sweep = { a0: f.aim - dir * 0.55, dir }; }
      const u = clamp((act.t - mv.windup) / mv.active, 0, 1);
      f.aim = act.sweep.a0 + act.sweep.dir * 1.1 * u;
    }
    if (!act.fired && act.t >= mv.windup) { act.fired = true; fireMove(f, act); }
    const inActive = act.t >= mv.windup && act.t < mv.windup + mv.active;
    if (inActive) {
      if (mv.kind === 'melee') meleeTick(f, act);
      if (mv.kind === 'beam') beamTick(f, act, dt);
    }
    if (f.dash && mv.kind === 'dash') dashTick(f, act);
    if (mv.kind === 'dive' && f.dive) {
      f.dive.t -= dt;
      if (f.dive.t <= 0 && !f.slam) { f.slam = true; f.root.vy = 1900; f.root.vx = clamp((f.dive.tx - f.root.x) * 2.6, -1000, 1000); }
      act.t = Math.min(act.t, mv.windup + 0.01);
      if (f.slam && f.root.grounded) { f.slam = false; f.dive = null; diveImpact(f, act); act.t = mv.windup + mv.active; }
      return;
    }
    if (mv.kind === 'slam' && f.slam) {
      act.t = Math.min(act.t, mv.windup + 0.01);
      if (f.root.grounded) { f.slam = false; quake(f, act); act.t = mv.windup + mv.active; }
      return;
    }
    if (act.t >= mv.windup + mv.active + mv.recover) f.action = null;
  }

  function fireMove(f, act) { return withTint(act.el, () => fireMoveRaw(f, act)); }
  function fireMoveRaw(f, act) {
    const mv = act.move, el = act.el;
    const o = aimFrom(f);
    const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
    const s = f.s;
    switch (mv.kind) {
      case 'melee':
        Sfx.swing(el, mv.dmg > 18);
        if (f.root.grounded) f.root.vx += f.facing * (mv.pose === 'heavy' ? 260 : 150);
        break;
      case 'projectile': {
        if (mv.enemyVine && f.team === 'enemy') {
          launchEnemyVine(f, mv);
          Sfx.cast(el);
          break;
        }
        // Skyrocket: every third shot is a golden shell
        const G = mv.gold, big = G && (f.fwShot = (f.fwShot || 0) + 1) % G.every === 0;
        const shot = big ? (mv.goldMv || (mv.goldMv = Object.assign({}, mv, G, { golden: true }))) : mv;
        const n = mv.count || 1;
        for (let i = 0; i < n; i++) {
          const a = mv.radial ? i / n * TAU : f.aim + (i - (n - 1) / 2) * (mv.spread || 0);
          let x = o.x + Math.cos(a) * 34 * s, y = o.y + Math.sin(a) * 34 * s;
          let vx = Math.cos(a) * mv.speed, vy = Math.sin(a) * mv.speed;
          if (mv.flat) { x = f.root.x + f.facing * 40; y = f.root.y - 60; vx = f.facing * mv.speed; vy = 0; }
          if (mv.radial) { const c = f.center(); x = c.x + Math.cos(a) * 30; y = c.y + Math.sin(a) * 30; }
          const suit = mv.cards ? Math.floor(Math.random() * 4) : -1;
          const pr = { owner: f, team: f.team, mv: shot, el, x, y, px: x, py: y, vx, vy, r: shot.radius, life: mv.life || 3, hitSet: new Set(), tickT: new Map(), rot: rand(0, 6), trail: [], age: 0, bounces: 0, suit };
          if (mv.spreadTargets) {
            const foes = opponents(f).filter(t => t.alive && !blocked(t)).sort((a, b) => Math.abs(a.root.x - f.root.x) - Math.abs(b.root.x - f.root.x));
            if (foes.length) pr.target = foes[i % foes.length];
          }
          projectiles.push(pr);
        }
        Sfx.cast(el);
        break;
      }
      case 'dash': {
        const dy = clamp(ay, -0.45, 0.45);
        const l = Math.hypot(ax, dy) || 1;
        f.dash = { t: mv.active, vx: (ax / l) * mv.speed, vy: (dy / l) * mv.speed };
        if (mv.invuln) f.invuln = Math.max(f.invuln, mv.active + 0.12);
        f.root.grounded = false; f.root.plat = null;
        Sfx.dash(el);
        break;
      }
      case 'nova':
        nova(f, f.center().x, f.center().y, mv, el);
        break;
      case 'updraft': {
        const c = f.center();
        nova(f, c.x, c.y + 30, mv, el);
        f.root.vy = -mv.selfJump; f.root.grounded = false; f.root.plat = null; f.root.jumps = 1;
        for (let i = 0; i < 24; i++) fx.add({ x: f.root.x + rand(-30, 30), y: f.root.y - rand(0, 40), vx: rand(-60, 60), vy: -rand(300, 700), color: '#dffcf2', size: rand(4, 9), life: rand(0.3, 0.6), drag: 2 });
        break;
      }
      case 'wave':
        spawnWave(f, f.facing, mv, el, f.root.x + f.facing * 30);
        Sfx.splash();
        break;
      case 'slam':
        if (f.root.grounded) quake(f, act);
        else { f.slam = true; f.root.vy = 1500; }
        break;
      case 'shield':
        f.shield = mv.absorb; f.shieldT = mv.dur; f.shieldEl = el;
        heal(f, mv.heal);
        Sfx.shield();
        fx.ring(f.center().x, f.center().y, el === 'steel' ? '#dfe5ee' : el === 'water' ? '#7cc8ff' : (ELEMENT_BY_ID[el] || NEUTRAL).color, 90, 0.4);
        break;
      case 'heal': {
        f.regen = (f.maxHp * mv.heal) / mv.dur; f.regenT = mv.dur;
        if (mv.rebirth) f.rebirth = mv.rebirth;
        const st = f.status; st.burn = st.poison = st.chill = st.soak = st.root = st.shock = 0;
        nova(f, f.center().x, f.center().y, mv, el);
        if (el === 'nature') for (let i = 0; i < 16; i++) fx.add({ kind: 'leaf', x: f.center().x + rand(-40, 40), y: f.center().y + rand(-40, 40), vx: rand(-80, 80), vy: -rand(60, 200), g: 200, vr: rand(-6, 6), color: pick(['#9ae66e', '#c3f08e', '#ffd6e8']), size: rand(4, 7), life: rand(0.8, 1.4), add: false });
        else { const HE = ELEMENT_BY_ID[el] || NEUTRAL; for (let i = 0; i < 18; i++) fx.add({ kind: 'star', x: f.center().x + rand(-40, 40), y: f.center().y + rand(-40, 40), vx: rand(-60, 60), vy: -rand(80, 220), vr: rand(-6, 6), color: pick([HE.color, '#ffffff']), size: rand(4, 7), life: rand(0.6, 1.1), add: true }); }
        Sfx.heal();
        break;
      }
      case 'blink': {
        const c = f.center();
        let tx = act.tx, ty = act.ty;
        const d = dist(c.x, c.y, tx, ty);
        if (d > mv.range) { tx = c.x + (tx - c.x) / d * mv.range; ty = c.y + (ty - c.y) / d * mv.range; }
        tx = clamp(tx, 40, W - 40); ty = clamp(ty, 80, H - 140);
        const BL = el === 'lightning' ? { color: '#fff27a', deep: '#a77bff' } : (ELEMENT_BY_ID[el] || NEUTRAL);
        fx.burst(c.x, c.y, BL.color, 20, 260);
        teleport(f, tx, ty + 30 * f.s);
        f.root.vy = -260;
        const c2 = f.center();
        fx.arc(c.x, c.y, c2.x, c2.y, BL.deep, 0.3);
        nova(f, c2.x, c2.y, mv, el);
        Sfx.blink();
        break;
      }
      case 'strike': {
        const targets = opponents(f).filter(t => t.alive && !blocked(t)).sort((a, b) => dist(a.root.x, a.root.y, act.tx, act.ty) - dist(b.root.x, b.root.y, act.tx, act.ty)).slice(0, mv.targets);
        targets.forEach((t, i) => strikes.push({ owner: f, mv, el, target: t, t: 0.25 + i * mv.delay, x: t.center().x }));
        if (!targets.length) strikes.push({ owner: f, mv, el, target: null, t: 0.25, x: act.tx, y: act.ty });
        Sfx.charge();
        break;
      }
      case 'pillars': {
        // flame pillars march forward along the ground, one after another
        for (let i = 0; i < mv.n; i++) {
          const x = f.root.x + f.facing * (90 + i * mv.gap);
          const isl = islands.filter(q => x >= q.left && x <= q.right && q.top >= f.root.y - 160).sort((a, b) => a.top - b.top)[0];
          if (isl) eruptions.push({ owner: f, mv, el, isl, ox: x - isl.x, x, y: isl.top, t: 0.05 + i * mv.delay, warn: 0.05 + i * mv.delay });
        }
        Sfx.rumble();
        break;
      }
      case 'dive': {
        // leap high, then dive at the aim point on the nearest island under it
        const isl = platformBelow(act.tx, Math.min(act.ty, f.root.y) - 400, 1400) || f.root.plat || nearestIsland(f.root.x);
        f.dive = { t: 0.3, tx: clamp(act.tx, isl.left + 40, isl.right - 40) };
        f.root.vy = -1250; f.root.grounded = false; f.root.plat = null;
        for (let i = 0; i < 16; i++) fx.add({ kind: 'ember', x: f.root.x + rand(-20, 20), y: f.root.y - rand(0, 20), vx: rand(-80, 80), vy: rand(80, 260), color: pick(['#ffcf5a', '#ff8a3d']), size: rand(6, 10), life: rand(0.3, 0.5), drag: 2 });
        Sfx.dash('fire');
        break;
      }
      case 'dragon': {
        // a great serpent dragon sweeps across the arena from behind the caster
        const dir = f.facing;
        const y0 = clamp(f.root.y - 150, 180, 640);
        dragons.push({ owner: f, mv, el, dir, t: 0, x0: dir > 0 ? view.x0 - 260 : view.x0 + view.w + 260, span: view.w + 520, y0, path: [], hit: new Map() });
        shake = Math.max(shake, 14); realmFlash = Math.max(realmFlash, 0.25); Sfx.boom(1.6); Sfx.rumble();
        break;
      }
      case 'sleigh': startSleighs(f, mv, el); break;
      case 'giftdrop': dropGifts(f, mv, el, act.tx, act.ty); break;
      case 'liftoff': startLiftoff(f, mv, el); break;
      case 'midnight': startMidnight(f, mv, el, act.tx, act.ty); break;
      case 'orbit':
        f.orbit = { t: mv.dur, mv, el, a: 0, hit: new Map() };
        Sfx.charge();
        break;
      case 'pull': {
        const c = f.center();
        for (const t of opponents(f)) {
          if (!t.alive || blocked(t)) continue;
          const tc = t.center(), d = dist(c.x, c.y, tc.x, tc.y);
          if (d > mv.radius) continue;
          const dir = Math.sign(c.x - tc.x) || 1;
          applyHit(f, t, { mv, el, dmg: mv.dmg, knock: 0, lift: 0, dirX: dir, dirY: 0, idx: P.PELVIS, px: tc.x, py: tc.y, quiet: true });
          if (t.mode === 'active') { t.root.vx = dir * mv.pullV * clamp(d / mv.radius + 0.35, 0.5, 1.1); t.root.vy = -240; t.root.grounded = false; t.root.plat = null; t.knockT = 0.45; }
          else t.impulse(P.PELVIS, dir * mv.pullV * 0.6, -200, 1);
          t.status.shock = Math.max(t.status.shock, mv.stun);
          fx.arc(tc.x, tc.y, c.x, c.y, (ELEMENT_BY_ID[el] || NEUTRAL).color, 0.25);
          for (let i = 0; i < 6; i++) { const u = rand(0.2, 1); fx.add({ kind: 'spark', x: lerp(c.x, tc.x, u), y: lerp(c.y, tc.y, u) + rand(-14, 14), vx: dir * 700, vy: 0, color: '#e6ebf2', size: 4, life: 0.2 }); }
        }
        fx.ring(c.x, c.y, (ELEMENT_BY_ID[el] || NEUTRAL).color, 70, 0.3, 6);
        Sfx.zap();
        break;
      }
      case 'wall': {
        const x = clamp(f.root.x + f.facing * mv.dist, 30, W - 30);
        const isl = islands.filter(q => x >= q.left - 20 && x <= q.right + 20 && q.top >= f.root.y - 80).sort((a, b) => a.top - b.top)[0];
        const base = isl ? isl.top : f.root.y;
        walls.push({ owner: f, team: f.team, el, isl, ox: isl ? x - isl.x : 0, x, bottom: base, top: base - mv.wallH, t: 0, dur: mv.dur });
        for (let i = 0; i < 18; i++) fx.add({ kind: 'shard', x: x + rand(-14, 14), y: base - rand(0, mv.wallH), vx: rand(-60, 60), vy: -rand(80, 260), color: pick(['#9ff0e8', '#e6fffb']), size: rand(5, 8), life: 0.45, drag: 3 });
        Sfx.shield();
        break;
      }
      case 'mines': {
        for (let i = 0; i < mv.n; i++) {
          const x = f.root.x + f.facing * (70 + i * mv.spreadX);
          const isl = islands.filter(q => x >= q.left + 10 && x <= q.right - 10 && q.top >= f.root.y - 120).sort((a, b) => a.top - b.top)[0];
          if (!isl) continue;
          mines.push({ owner: f, team: f.team, mv, el, isl, ox: x - isl.x, x, y: isl.top, t: 0, arm: 0.6 + i * 0.1 });
          fx.burst(x, isl.top - 10, '#9ff0e8', 8, 160, { kind: 'shard' });
        }
        Sfx.cast(el);
        break;
      }
      case 'crush': {
        const c = f.center();
        for (const t of opponents(f)) {
          if (!t.alive || blocked(t)) continue;
          const tc = t.center();
          if (dist(c.x, c.y, tc.x, tc.y) > mv.radius) continue;
          const air = !t.root.grounded || t.mode !== 'active';
          applyHit(f, t, { mv, el, dmg: air ? mv.airDmg : mv.dmg, knock: 0, lift: 0, dirX: 0, dirY: 1, idx: P.PELVIS, px: tc.x, py: tc.y });
          if (air) {
            if (t.mode === 'active') { t.root.vy = mv.slamV; t.root.vx *= 0.3; } else t.impulse(P.PELVIS, 0, mv.slamV * 0.7, 1);
            for (let i = 0; i < 5; i++) fx.add({ kind: 'spark', x: tc.x + rand(-26, 26), y: tc.y - rand(60, 140), vx: 0, vy: 1400, color: '#b9a6ff', size: 6, life: 0.22 });
          } else t.status.shock = Math.max(t.status.shock, mv.stun);
          fx.ring(t.root.x, t.root.y, '#b9a6ff', 60, 0.35, 6);
        }
        shake = Math.max(shake, 14);
        Sfx.boom(0.9);
        break;
      }
      case 'resonance': {
        const c = f.center();
        for (const t of opponents(f)) {
          if (!t.alive || blocked(t)) continue;
          const tc = t.center();
          if (dist(c.x, c.y, tc.x, tc.y) > mv.radius) continue;
          resonances.push({ owner: f, mv, el, target: t, t: mv.delay, max: mv.delay });
        }
        fx.ring(c.x, c.y, '#ffc6a8', mv.radius, 0.5, 4);
        Sfx.charge();
        break;
      }
      case 'rewind': {
        // snap back to the latest safe (grounded) spot from ~1.5s ago
        const h = f.hist || [];
        let to = null;
        for (const e of h) if (e.t <= time - mv.back) to = e;
        if (!to) to = h[0];
        if (to) {
          const c = f.center();
          for (let i = 0; i < 3; i++) fx.add({ kind: 'ring', x: c.x, y: c.y, color: '#ffc6a8', size: 50 + i * 30, life: 0.3 + i * 0.1, width: 4 });
          teleport(f, to.x, to.y);
          f.root.vx = 0; f.root.vy = 0;
          const st = f.status; st.burn = st.poison = st.chill = st.soak = st.root = st.shock = 0; st.freeze = 0;
          heal(f, f.maxHp * mv.heal);
          f.invuln = Math.max(f.invuln, 0.5);
          const c2 = f.center();
          fx.ring(c2.x, c2.y, '#ffc6a8', 90, 0.4, 8);
          fx.burst(c2.x, c2.y, '#ffc6a8', 20, 280);
        }
        Sfx.blink();
        break;
      }
      case 'zone': {
        const c = f.center();
        let tx = act.tx, ty = act.ty;
        const d = dist(c.x, c.y, tx, ty);
        if (d > mv.range) { tx = c.x + (tx - c.x) / d * mv.range; ty = c.y + (ty - c.y) / d * mv.range; }
        addZone(f, el, mv.zone, tx, ty);
        break;
      }
      case 'beam':
        Sfx.beam();
        break;
      case 'lavafloor': {
        const isl = platformBelow(act.tx, act.ty - 60, 700) || f.root.plat || nearestIsland(act.tx);
        lavas = lavas.filter(l => l.isl !== isl);
        lavas.push({ owner: f, mv, el, isl, t: 0, dur: mv.dur, tick: 0 });
        fx.chunks(isl.x, isl.top, '#ff8a4c', 16, 420, 8);
        shake = Math.max(shake, 10); Sfx.rumble(); Sfx.boom(0.6);
        break;
      }
      case 'backstab': {
        const c = f.center();
        const t = opponents(f).filter(e => e.alive && !blocked(e) && dist(e.root.x, e.root.y, c.x, c.y) < mv.range).sort((a, b) => dist(a.root.x, a.root.y, act.tx, act.ty) - dist(b.root.x, b.root.y, act.tx, act.ty))[0];
        for (let i = 0; i < 14; i++) fx.add({ kind: 'smoke', x: c.x + rand(-30, 30), y: c.y + rand(-40, 30), vy: -rand(20, 60), color: '#7a7488', size: rand(16, 26), life: rand(0.5, 0.8), add: false });
        if (!t) { Sfx.whoosh(); break; }
        const side = t.facing || 1;
        const isl = t.root.plat || platformBelow(t.root.x, t.root.y - 5, 400);
        let bx = t.root.x - side * 60;
        if (isl) bx = clamp(bx, isl.left + 20, isl.right - 20);
        teleport(f, bx, t.root.y);
        f.facing = Math.sign(t.root.x - bx) || side;
        const tc = t.center();
        applyHit(f, t, { mv, el, dmg: mv.dmg, knock: mv.knock, lift: mv.lift, dirX: f.facing, dirY: 0, idx: P.NECK, px: tc.x, py: tc.y });
        fx.text(tc.x, tc.y - 90, 'CRITICAL!', '#ffe066', 26, { dur: 0.9 });
        fx.ring(tc.x, tc.y, '#c9c3d8', 80, 0.3, 6);
        for (let i = 0; i < 10; i++) fx.add({ kind: 'smoke', x: bx + rand(-20, 20), y: t.root.y - rand(20, 90), vy: -rand(20, 50), color: '#9c96aa', size: rand(14, 22), life: rand(0.4, 0.7), add: false });
        Sfx.dash(el);
        break;
      }
      case 'link': {
        const c = f.center();
        const foes = opponents(f).filter(e => e.alive && !blocked(e) && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
          .sort((a, b) => dist(a.root.x, a.root.y, act.tx, act.ty) - dist(b.root.x, b.root.y, act.tx, act.ty)).slice(0, mv.n);
        if (foes.length < 2) { if (foes[0]) applyHit(f, foes[0], { mv, el, dmg: mv.dmg * 2, knock: 200, lift: 0.2, dirX: f.facing, dirY: 0, idx: P.PELVIS, px: foes[0].center().x, py: foes[0].center().y }); Sfx.cast(el); break; }
        for (const e of foes) { e.link = true; const ec = e.center(); fx.arc(c.x, c.y, ec.x, ec.y, '#b8f5ff', 0.3); applyHit(f, e, { mv, el, dmg: mv.dmg, knock: 120, lift: 0.1, dirX: Math.sign(ec.x - c.x) || 1, dirY: 0, idx: P.PELVIS, px: ec.x, py: ec.y, quiet: true }); }
        links.push({ owner: f, foes, t: mv.dur, share: mv.share });
        Sfx.charge();
        break;
      }
      case 'pact': {
        const cost = f.maxHp * mv.cost;
        f.hp = Math.max(1, f.hp - cost);
        f.pact = mv.dur; f.pactMul = mv.mul; f.pactLeech = mv.leech;
        const c = f.center();
        fx.ring(c.x, c.y, '#ff6f86', 110, 0.45, 10);
        for (let i = 0; i < 24; i++) { const a = rand(0, TAU); fx.add({ kind: 'drop', x: c.x + Math.cos(a) * 70, y: c.y + Math.sin(a) * 70, vx: -Math.cos(a) * 260, vy: -Math.sin(a) * 260, color: pick(['#ff6f86', '#a3173a']), size: rand(3, 6), life: 0.35, add: false }); }
        if (Save.data.settings.numbers) fx.text(c.x, c.y - 80, '-' + Math.round(cost), '#ff8a8a', 22);
        hurtFlash = Math.min(1, hurtFlash + 0.3);
        Sfx.charge();
        break;
      }
      case 'turret': {
        const isl = f.root.plat || platformBelow(f.root.x, f.root.y - 5, 600) || nearestIsland(f.root.x);
        const x = clamp(f.root.x + f.facing * 50, isl.left + 20, isl.right - 20);
        coils.push({ owner: f, mv, el, isl, ox: x - isl.x, x, y: isl.top, t: 0, dur: mv.dur, zap: 0.35 });
        fx.burst(x, isl.top - 30, '#7affea', 16, 260);
        Sfx.zap();
        break;
      }
      case 'swap': {
        const c = f.center();
        const t = opponents(f).filter(e => e.alive && !blocked(e) && e.kind !== 'boss' && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
          .sort((a, b) => dist(a.center().x, a.center().y, act.tx, act.ty) - dist(b.center().x, b.center().y, act.tx, act.ty))[0];
        if (!t) {
          // bosses can't be swapped: say so on the boss instead of failing silently
          const boss = opponents(f).find(e => e.alive && e.kind === 'boss' && dist(e.center().x, e.center().y, c.x, c.y) < mv.range);
          if (boss) fx.text(boss.center().x, boss.center().y - 120, 'IMMUNE', '#dfe1ff', 20, { dur: 0.8 });
          Sfx.denied(); f.cds[mv.id] = 0.5; break;
        }
        const a = { x: f.root.x, y: f.root.y }, b = { x: t.root.x, y: t.root.y };
        fx.ring(c.x, c.y, '#dfe1ff', 70, 0.35, 6); fx.ring(t.center().x, t.center().y, '#dfe1ff', 70, 0.35, 6);
        teleport(f, b.x, b.y - 4);
        teleport(t, a.x, a.y - 4);
        t.status.chill = Math.max(t.status.chill, mv.chill);
        const tc = t.center();
        applyHit(f, t, { mv, el, dmg: mv.dmg, knock: mv.knock, lift: mv.lift, dirX: Math.sign(tc.x - f.root.x) || 1, dirY: 0, idx: P.PELVIS, px: tc.x, py: tc.y });
        fx.arc(f.center().x, f.center().y, tc.x, tc.y, '#6b6fd6', 0.35);
        Sfx.blink();
        break;
      }
      case 'piano': {
        const isl = platformBelow(act.tx, act.ty - 40, 900);
        pianos.push({ owner: f, mv, el, x: act.tx, y: view.y0 - 160, vy: 300, ground: isl ? isl.top : null, t: 0, landed: false, rot: rand(-0.08, 0.08) });
        Sfx.whoosh();
        break;
      }
      case 'candymachine': {
        // Candy's Gumball Machine: a little machine that lobs gumballs at the nearest foe (one per fighter)
        const isl = f.root.plat || platformBelow(f.root.x, f.root.y - 5, 600) || nearestIsland(f.root.x);
        if (!isl) break;
        turrets = turrets.filter(tu => tu.owner !== f);
        const x = clamp(f.root.x + f.facing * 90, isl.left + 26, isl.right - 26);
        const sm = Object.assign({ id: mv.id + '_shot', kind: 'projectile', type: 'ranged', slot: mv.slot }, mv.shot);
        turrets.push({ owner: f, team: f.team, mv, sm, el, isl, ox: x - isl.x, x, y: isl.top, t: 0, dur: mv.dur, next: 0.4, kick: 0, aim: f.facing > 0 ? -0.6 : Math.PI + 0.6 });
        fx.burst(x, isl.top - 24, (ELEMENT_BY_ID[el] || NEUTRAL).color, 14, 260, { kind: 'drop', add: false });
        Sfx.jump();
        break;
      }
      case 'pad': {
        const isl = f.root.plat || platformBelow(f.root.x, f.root.y - 5, 600) || nearestIsland(f.root.x);
        const x = clamp(f.root.x + f.facing * 110, isl.left + 30, isl.right - 30);
        pads.push({ owner: f, mv, el, isl, ox: x - isl.x, x, y: isl.top, t: 0, dur: mv.dur, squish: 0, cool: new Map() });
        fx.burst(x, isl.top - 6, '#8dfc9a', 14, 240, { kind: 'drop', add: false });
        Sfx.splash();
        break;
      }
      case 'engulf': {
        const c = f.center();
        const t = opponents(f).filter(e => e.alive && !blocked(e) && !e.engulf && e.kind !== 'boss' && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
          .sort((a, b) => dist(a.center().x, a.center().y, act.tx, act.ty) - dist(b.center().x, b.center().y, act.tx, act.ty))[0];
        if (!t) { Sfx.denied(); f.cds[mv.id] = 0.5; break; }
        t.engulf = { owner: f, mv, t: mv.dur, tick: 0.3, x: t.root.x, y0: t.root.y };
        fx.arc(c.x, c.y, t.center().x, t.center().y, '#8dfc9a', 0.25);
        Sfx.splash();
        break;
      }
      case 'grasp': {
        const c = f.center();
        const foes = opponents(f).filter(e => e.alive && !blocked(e) && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
          .sort((a, b) => dist(a.root.x, a.root.y, act.tx, act.ty) - dist(b.root.x, b.root.y, act.tx, act.ty)).slice(0, mv.n);
        for (const t of foes) {
          const gy = (t.root.plat && t.root.plat.top) || (platformBelow(t.root.x, t.root.y - 5, 400) || { top: t.root.y }).top;
          grasps.push({ target: t, x: t.root.x, y: gy, t: 0, dur: mv.root });
          if (t.mode === 'active') { t.root.vy = Math.max(t.root.vy, 600); t.root.vx *= 0.2; }
          const tc = t.center();
          applyHit(f, t, { mv, el, dmg: mv.dmg, knock: 80, lift: 0, dirX: 0, dirY: 1, idx: P.PELVIS, px: tc.x, py: tc.y });
        }
        if (!foes.length) Sfx.denied(); else Sfx.thorns();
        break;
      }
      case 'gild': {
        const c = f.center();
        const t = opponents(f).filter(e => e.alive && !blocked(e) && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
          .sort((a, b) => dist(a.center().x, a.center().y, act.tx, act.ty) - dist(b.center().x, b.center().y, act.tx, act.ty))[0];
        if (!t) { Sfx.denied(); f.cds[mv.id] = 0.5; break; }
        const k = t.kind === 'boss' ? 0.4 : t.kind === 'brute' ? 0.7 : 1;
        t.status.gilded = mv.dur * k; t.status.freeze = Math.max(t.status.freeze, mv.dur * k); t.action = null;
        const tc = t.center();
        applyHit(f, t, { mv: null, el, dmg: mv.dmg, knock: 0, lift: 0, dirX: 0, dirY: 0, idx: P.PELVIS, px: tc.x, py: tc.y, quiet: true });
        fx.arc(c.x, c.y, tc.x, tc.y, '#ffd34d', 0.3);
        for (let i = 0; i < 16; i++) fx.add({ kind: 'star', x: tc.x + rand(-30, 30), y: tc.y + rand(-50, 40), vx: rand(-80, 80), vy: -rand(40, 160), vr: rand(-6, 6), color: pick(['#ffd34d', '#fff3b0']), size: rand(4, 7), life: 0.7, add: true });
        Sfx.freeze();
        break;
      }
      case 'rain': {
        for (let i = 0; i < mv.n; i++) {
          const x = act.tx + rand(-mv.spread, mv.spread), y = view.y0 - rand(20, 420);
          projectiles.push({ owner: f, team: f.team, mv, el, x, y, px: x, py: y, vx: rand(-40, 40), vy: mv.speed, r: mv.radius, life: mv.life, hitSet: new Set(), tickT: new Map(), rot: rand(0, 6), trail: [], age: 0, bounces: 0 });
        }
        Sfx.charge();
        break;
      }
      case 'haste':
        f.baseSpeed = f.baseSpeed || f.speed;
        f.speed = f.baseSpeed * mv.speed; f.haste = mv.dur;
        fx.ring(f.center().x, f.center().y, '#ffe9a8', 100, 0.4, 8);
        Sfx.charge();
        break;
      case 'timestop': {
        const c = f.center();
        let n = 0;
        for (const t of opponents(f)) {
          if (!t.alive || blocked(t) || dist(t.center().x, t.center().y, c.x, c.y) > mv.radius) continue;
          t.stopT = mv.dur * (t.kind === 'boss' ? 0.6 : 1); t.stored = 0; t.stopBonus = mv.bonus; t.stopOwner = f;
          t.status.freeze = t.stopT; t.action = null; n++;
        }
        // time stops: one soft pressure wave, and a dial of clock ticks flung outward that slow to a halt
        fx.ring(c.x, c.y, '#ffe9a8', mv.radius, 0.7, 8);
        for (let i = 0; i < 36; i++) {
          const a = i / 36 * TAU, v = rand(520, 760) * (i % 3 ? 1 : 1.25);
          fx.add({ kind: 'spark', x: c.x + Math.cos(a) * 30, y: c.y + Math.sin(a) * 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color: i % 3 ? '#ffe9a8' : '#ffffff', size: i % 3 ? 3 : 5, life: 0.6, drag: 4.5 });
        }
        fx.add({ x: c.x, y: c.y, color: "#fff6d6", size: 90, life: 0.35, grow: 220 });
        realmFlash = Math.max(realmFlash, 0.25); shake = Math.max(shake, 8);
        Sfx.freeze(); Sfx.charge();
        break;
      }
      case 'slingshot': {
        const dy = Math.min(Math.sin(f.aim), -0.25);
        const l = Math.hypot(Math.cos(f.aim), dy) || 1;
        f.root.vx = Math.cos(f.aim) / l * mv.speed; f.root.vy = dy / l * mv.speed;
        f.root.grounded = false; f.root.plat = null;
        f.sling = { t: mv.active, mv, hit: new Set() };
        fx.ring(f.center().x, f.center().y, '#ffb3c7', 60, 0.3, 6);
        Sfx.jump(); Sfx.whoosh();
        break;
      }
      case 'bouncy':
        f.bouncy = mv.dur; f.bouncyKnock = mv.reflect;
        fx.ring(f.center().x, f.center().y, '#ffb3c7', 90, 0.4, 8); Sfx.shield();
        break;
      case 'dice': {
        const roll = 1 + Math.floor(Math.random() * 6), c = f.center();
        slots.push({ owner: f, kind: 'die', face: roll, t: 0, x: c.x, y: c.y - 110 });
        fx.text(c.x, c.y - 160, ['', 'HEAL', '+3 GEMS', 'SHOCK', 'RESET', 'BOOM', 'STRIKE ALL'][roll], '#ff5c8a', 22, { dur: 1.1 });
        if (roll === 1) heal(f, f.maxHp * 0.08);
        else if (roll === 2) { if (f.isPlayer && run) grantEssence(3, c.x, c.y - 80); }
        else if (roll === 3) { const t = opponents(f).filter(e => e.alive && !blocked(e)).sort((a, b) => dist(a.root.x, a.root.y, f.root.x, f.root.y) - dist(b.root.x, b.root.y, f.root.x, f.root.y))[0]; if (t) { const tc = t.center(); fx.arc(c.x, c.y, tc.x, tc.y, '#fff27a', 0.3); applyHit(f, t, { mv: { shock: 1.5 }, el: 'joker', dmg: 12, knock: 300, lift: 0.3, dirX: Math.sign(tc.x - c.x) || 1, dirY: 0, idx: P.HEAD, px: tc.x, py: tc.y }); } }
        else if (roll === 4) { for (const k in f.cds) if (k !== mv.id) f.cds[k] = 0; fx.ring(c.x, c.y, '#ff5c8a', 80, 0.35, 6); }
        else if (roll === 5) nova(f, c.x, c.y, { radius: 200, dmg: 24, knock: 760, lift: 0.7 }, 'joker');
        else for (const t of opponents(f)) { if (!t.alive || blocked(t)) continue; const tc = t.center(); fx.arc(tc.x, tc.y - 300, tc.x, tc.y, '#ff5c8a', 0.3); applyHit(f, t, { mv: null, el: 'joker', dmg: 20, knock: 420, lift: 0.5, dirX: Math.sign(tc.x - c.x) || 1, dirY: 0, idx: P.HEAD, px: tc.x, py: tc.y }); }
        Sfx.click(); Sfx.pickup();
        break;
      }
      case 'cutpaste': startCutPaste(f, mv, act); break;
      case 'fatal': startFatal(f, mv); break;
      case 'jackpot': {
        const SYM = ['cherry', 'bell', 'seven', 'gem'];
        const reels = [0, 1, 2].map(() => SYM[Math.floor(Math.random() * SYM.length)]);
        // a little luck: one time in four the last reel copies the first
        if (Math.random() < 0.25) reels[2] = reels[0];
        slots.push({ owner: f, kind: 'slot', reels, t: 0, paid: false, x: f.center().x, y: f.center().y - 150 });
        Sfx.charge();
        break;
      }
      case 'puppet': {
        const c = f.center();
        const t = opponents(f).filter(e => e.alive && !blocked(e) && e.kind !== 'boss' && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
          .sort((a, b) => dist(a.center().x, a.center().y, act.tx, act.ty) - dist(b.center().x, b.center().y, act.tx, act.ty))[0];
        if (!t) { Sfx.denied(); f.cds[mv.id] = 0.5; break; }
        t.team = 'player'; t.puppet = { t: mv.dur, owner: f }; t.action = null;
        fx.text(t.center().x, t.center().y - 100, 'PUPPET!', '#f0d2a8', 22, { dur: 0.9 });
        Sfx.charge();
        break;
      }
      case 'tether': {
        const c = f.center();
        const t = opponents(f).filter(e => e.alive && !blocked(e) && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
          .sort((a, b) => dist(a.center().x, a.center().y, c.x, c.y) - dist(b.center().x, b.center().y, c.x, c.y))[0];
        if (!t) { Sfx.denied(); f.cds[mv.id] = 0.5; break; }
        f.tether = { foe: t, t: mv.dur };
        Sfx.thorns();
        break;
      }
      case 'grapple': {
        const o = aimFrom(f), ang = f.aim, ux = Math.cos(ang), uy = Math.sin(ang);
        let hit = null;
        for (let d = 30; d <= mv.range && !hit; d += 14) {
          const x = o.x + ux * d, y = o.y + uy * d;
          const foe = opponents(f).find(e => e.alive && !blocked(e) && dist(e.center().x, e.center().y, x, y) < 40 * e.s);
          if (foe) { hit = { x: foe.center().x, y: foe.center().y, foe }; break; }
          const isl = islands.find(i => x >= i.left && x <= i.right && y >= i.top && y <= i.top + 40);
          if (isl) hit = { x, y: isl.top - 40 };
        }
        if (!hit) { Sfx.denied(); f.cds[mv.id] = 0.6; break; }
        f.zip = { x: hit.x, y: hit.y, foe: hit.foe || null, mv, t: 0.8, x0: o.x, y0: o.y };
        Sfx.whoosh();
        break;
      }
      case 'jetpack':
        f.jet = mv.dur; f.jetDps = mv.dps;
        fx.burst(f.root.x, f.root.y, '#9fd4ff', 16, 260); Sfx.dash('gadget');
        break;
      case 'burrow': {
        const isl = f.root.plat || platformBelow(f.root.x, f.root.y - 5, 400) || nearestIsland(f.root.x);
        const tx = clamp(act.tx, isl.left + 20, isl.right - 20);
        const dir = Math.sign(tx - f.root.x) || f.facing;
        const d = Math.min(Math.abs(tx - f.root.x), mv.range);
        f.burrow = { isl, dir, tx: f.root.x + dir * d, t: d / mv.speed + 0.05, mv };
        f.hidden = true;
        fx.burst(f.root.x, isl.top, '#f2d28b', 20, 300, { kind: 'drop', add: false });
        Sfx.rumble();
        break;
      }
      case 'phases': {
        const ph = (f.moonPhase || 0) % 3, c = f.center();
        f.moonPhase = ph + 1;
        fx.text(c.x, c.y - 120, ['NEW MOON', 'HALF MOON', 'FULL MOON'][ph], '#dfe1ff', 22, { dur: 1 });
        if (ph === 0) { f.vanish = 2.5; fx.burst(c.x, c.y, '#6b6fd6', 20, 260); }
        else if (ph === 1) { heal(f, f.maxHp * 0.15); fx.ring(c.x, c.y, '#dfe1ff', 90, 0.4, 8); Sfx.heal(); }
        else { nova(f, c.x, c.y, mv, 'moon'); realmFlash = Math.max(realmFlash, 0.25); }
        Sfx.blink();
        break;
      }
      case 'secondlife':
        f.secondLife = mv.dur;
        fx.ring(f.center().x, f.center().y, '#b8f5ff', 110, 0.5, 8); Sfx.heal();
        break;
      case 'transfusion': {
        const c = f.center();
        const foes = opponents(f).filter(e => e.alive && !blocked(e) && dist(e.center().x, e.center().y, c.x, c.y) < mv.range).slice(0, mv.n);
        let total = 0;
        for (const t of foes) {
          const amt = t.hp * mv.pct * (t.kind === 'boss' ? 0.4 : 1);
          if (!t.dummy) t.hp -= amt;
          total += amt; t.flash = 1;
          const tc = t.center();
          fx.arc(tc.x, tc.y, c.x, c.y, '#ff6f86', 0.35);
          for (let i = 0; i < 8; i++) { const u = Math.random(); fx.add({ kind: 'drop', x: lerp(tc.x, c.x, u), y: lerp(tc.y, c.y, u) + rand(-10, 10), vx: (c.x - tc.x) * 1.5, vy: (c.y - tc.y) * 1.5, color: '#ff6f86', size: rand(3, 5), life: 0.3, add: false }); }
          if (Save.data.settings.numbers) fx.text(tc.x, tc.y - 40, Math.max(1, Math.round(amt)), '#ff8a8a', 22);
          if (t.hp <= 0) kill(t, f, 0, -200, P.PELVIS);
        }
        if (total > 0) heal(f, total); else Sfx.denied();
        Sfx.heal();
        break;
      }
      case 'rhythm':
        if (f.isPlayer && state === 'play' && hooks.onRhythm) {
          rhythmFreeze = true;
          f.cds[mv.id] = 999;   // the real cooldown starts when the song ends
          hooks.onRhythm(mv, { owner: f });
        } else if (f.ai && f.ai.rival && state === 'play' && hooks.onRhythm) {
          // the Arena opponent plays its own Encore: the match pauses and the player watches
          rhythmFreeze = true;
          f.cds[mv.id] = 999;
          hooks.onRhythm(mv, { owner: f, spectate: true, skill: 0.45 + 0.45 * Math.min(f.ai.d, 1) });
        } else soundBlast(f, mv, 0.75);
        break;
      default: break;
    }
  }

  function meleeTick(f, act) {
    const mv = act.move;
    const n = f.pts[P.NECK], h = f.hand();

    // The hit tip follows the animated hand. This is important for the arc of
    // sword-style swings: it restores the moving slash trail instead of turning
    // every melee hit into a fixed straight line along aim.
    let dx = h.x - n.x, dy = h.y - n.y;
    let l = Math.hypot(dx, dy);
    if (l < 1) { dx = Math.cos(f.aim); dy = Math.sin(f.aim); l = 1; }
    const ext = Math.max(0, mv.reach * f.s - l);
    const tx = h.x + dx / l * ext;
    const ty = h.y + dy / l * ext;

    // Keep Gale's crescent VFX aligned with the chosen target, independently
    // of where its palm is during the wind-up.
    let aimDx = (act.tx ?? f.root.x + Math.cos(f.aim) * mv.reach) - n.x;
    let aimDy = (act.ty ?? f.root.y + Math.sin(f.aim) * mv.reach) - n.y;
    let aimLen = Math.hypot(aimDx, aimDy);
    if (aimLen < 1) { aimDx = Math.cos(f.aim); aimDy = Math.sin(f.aim); aimLen = 1; }
    const ux = aimDx / aimLen, uy = aimDy / aimLen;
    act.tip = { x: tx, y: ty, nx: n.x, ny: n.y };
    act.trail = act.trail || [];
    if (!act.gust && act.el === 'wind') {
      act.gust = true;
      // Original layered Gale crescents, emitted low and just ahead of the torso.
      // Their travel follows aim, while the lower origin keeps shallow swings clear of the head.
      const ang = Math.atan2(uy, ux);
      const sx = n.x + ux * 24 * f.s;
      const sy = n.y + uy * 24 * f.s + (27 + Math.max(0, -uy * 52)) * f.s;
      for (let i = 0; i < 3; i++) {
        const speed = 260 + i * 120;
        fx.add({
          kind: 'crescent',
          x: sx, y: sy,
          vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
          ang, size: 34 + i * 16, color: '#e6fff7',
          life: 0.28 + i * 0.05, drag: 3, add: true
        });
      }
      for (let i = 0; i < 6; i++) {
        const b = ang + rand(-0.35, 0.35), v = rand(500, 900);
        fx.add({ kind: 'spark', x: sx, y: sy, vx: Math.cos(b) * v, vy: Math.sin(b) * v, color: '#dffcf2', size: rand(4, 7), life: rand(0.18, 0.3), drag: 4, add: true });
      }
    }
    act.trail.push({ x: tx, y: ty, ix: lerp(n.x, tx, 0.45), iy: lerp(n.y, ty, 0.45) });
    if (act.trail.length > 10) act.trail.shift();
    if (!mv.stretch) swingAccent(f, act, tx, ty, ux, uy);
    const r = mv.radius * f.s;
    let mul = 1, kmul = 1;
    if (mv.combo && act.comboStep === mv.combo.n - 1) { mul = mv.combo.dmg; kmul = mv.combo.knock; }
    if (f.ai && !f.ai.rival) { mul = Math.min(mul, 1.4); kmul = Math.min(kmul, 1.4); }   // foes' finishers stay a jab, not a launcher
    for (const t of opponents(f)) {
      if (act.hitSet.has(t) || blocked(t)) continue;
      const hit = t.hitCapsule(n.x, n.y, tx, ty, r);
      if (!hit) continue;
      act.hitSet.add(t);
      fx.ring(hit.px, hit.py, (ELEMENT_BY_ID[act.el] || NEUTRAL).color, 46, 0.25, 5);
      applyHit(f, t, { mv, el: act.el, dmg: mv.dmg * mul, knock: mv.knock * kmul, lift: mv.lift, dirX: f.facing, dirY: Math.sin(f.aim) * 0.6, idx: hit.idx, head: hit.head, px: hit.px, py: hit.py });
    }
    if (f.isPlayer) for (const p of pickups) if (!p.dead && segPointDist(n.x, n.y, tx, ty, p.x, p.y).d < r + 24) collectPickup(p);
  }

  function dashTick(f, act) {
    const mv = act.move;
    const n = f.pts[P.NECK], pv = f.pelvis;
    for (const t of opponents(f)) {
      if (act.hitSet.has(t) || blocked(t)) continue;
      const hit = t.hitCapsule(n.x, n.y, pv.x, pv.y, 30 * f.s);
      if (!hit) continue;
      act.hitSet.add(t);
      applyHit(f, t, { mv, el: act.el, dmg: mv.dmg, knock: mv.knock, lift: mv.lift, dirX: Math.sign(f.dash ? f.dash.vx : f.facing), dirY: 0, idx: hit.idx, px: hit.px, py: hit.py });
    }
    const c = f.center();
    const voidish = act.el === 'void' || act.el === 'smoke' || act.el === 'ink';
    const DE = ELEMENT_BY_ID[act.el] || NEUTRAL;
    const col = act.el === 'void' ? pick(['#c08bff', '#2a1250']) : act.el === 'ink' ? pick(['#1a1d4a', '#2b2f6e', '#7b8bff']) : act.el === 'candy' ? pick(['#ff9ecf', '#2fc4b2', '#fff3a6', '#b48cff']) : act.el === 'fire' ? pick(['#ffb347', '#ff5a1f', '#ffd76a']) : pick([DE.color, DE.deep, DE.color]);
    for (let i = 0; i < 3; i++) fx.add({ x: c.x + rand(-14, 14), y: c.y + rand(-40, 30), vx: rand(-40, 40), vy: rand(-80, 0), color: col, size: rand(6, 12), life: rand(0.25, 0.45), add: !voidish });
  }

  function beamTick(f, act, dt) {
    const mv = act.move;
    const h = f.hand();
    const ax = Math.cos(f.aim), ay = Math.sin(f.aim);
    const ex = h.x + ax * mv.length, ey = h.y + ay * mv.length;
    act.beam = { x0: h.x, y0: h.y, x1: ex, y1: ey, el: act.el };
    act.tickT = (act.tickT || 0) - dt;
    const tick = act.tickT <= 0;
    if (tick) act.tickT = 0.12;
    for (const t of opponents(f)) {
      if (!t.alive || blocked(t)) continue;
      const hit = t.hitCapsule(h.x, h.y, ex, ey, mv.width);
      if (!hit) continue;
      const pushK = f.ai && !f.ai.rival ? 0.22 : 1;   // a foe's beam stings but doesn't hurl the hero off the island
      if (t.mode === 'active') { t.root.vx += ax * mv.push * pushK * dt * 2 / t.weight; t.root.vy += ay * mv.push * pushK * dt / t.weight - 400 * pushK * dt; }
      if (tick) applyHit(f, t, { mv, el: act.el, dmg: mv.dps * 0.12, knock: 160 * (pushK < 1 ? 0.5 : 1), lift: pushK < 1 ? 0.05 : 0.2, dirX: ax, dirY: ay, idx: hit.idx, px: hit.px, py: hit.py, quiet: true });
    }
    if (Math.random() < 0.6) fx.add({ x: lerp(h.x, ex, Math.random()), y: lerp(h.y, ey, Math.random()), vx: rand(-40, 40), vy: rand(-40, 40), color: act.el === 'light' ? '#fff3b0' : (ELEMENT_BY_ID[act.el] || NEUTRAL).color, size: rand(4, 9), life: 0.3 });
  }

  function nova(f, x, y, mv, el) {
    const col = ELEMENT_BY_ID[el] ? ELEMENT_BY_ID[el].color : '#ffffff';
    fx.ring(x, y, col, mv.radius, 0.45, 8);
    fx.burst(x, y, col, 16, mv.radius * 2.2);
    // each nova leaves its own vapour rolling outward: frost mist, nightmare ink, wind spray
    const VAP = { frost: ['#e6f8ff', '#bfeaff', true], shadow: ['#1b1029', '#3a2160', false], wind: ['#e6fff7', '#bff5e4', true], void: ['#1b1029', '#5b3fa0', false] }[el];
    if (VAP) for (let i = 0; i < 14; i++) {
      const a = i / 14 * TAU + rand(-0.2, 0.2), v = mv.radius * rand(1.6, 2.4);
      fx.add({ kind: 'smoke', x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 20, color: pick([VAP[0], VAP[1]]), size: rand(12, 20), life: rand(0.5, 0.8), drag: 4, grow: 30, add: false });
    }
    novaShapes(x, y, mv.radius, el, col);
    if (el === 'fire') { for (let i = 0; i < 10; i++) fx.add({ kind: 'smoke', x: x + rand(-50, 50), y: y + rand(-30, 30), vy: -rand(30, 80), color: '#3a2a2a', size: rand(16, 28), life: rand(0.7, 1.2), add: false }); Sfx.boom(0.8); }
    else if (el === 'frost') Sfx.freeze();
    else if (el === 'lightning') { for (let i = 0; i < 5; i++) { const a = rand(0, TAU); fx.arc(x, y, x + Math.cos(a) * mv.radius, y + Math.sin(a) * mv.radius, '#a77bff', 0.2); } Sfx.zap(); }
    else if (el === 'earth') Sfx.boom(0.6);
    else Sfx.whoosh();
    shake = Math.max(shake, 8);
    for (const t of opponents(f)) {
      if (blocked(t)) continue;
      const c = t.center();
      if (dist(x, y, c.x, c.y) > mv.radius + 30 * t.s) continue;
      const dx = c.x - x;
      applyHit(f, t, { mv, el, dmg: mv.dmg || 0, knock: mv.knock, lift: mv.lift, dirX: Math.sign(dx) || f.facing, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y });
    }
  }

  // element-shaped debris for bursts so each nova reads differently
  function novaShapes(x, y, radius, el, col) {
    const n = 18, sp = radius * 3.2;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rand(-0.12, 0.12), v = sp * rand(0.75, 1.1);
      const base = { x: x + Math.cos(a) * 14, y: y + Math.sin(a) * 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 4.5, life: rand(0.35, 0.5) };
      if (el === 'fire' || el === 'dragon') fx.add(Object.assign(base, { kind: 'flame', color: el === 'dragon' ? pick(['#ffcf5a', '#ff8a3d', '#fff0b0']) : pick(['#ff6a2a', '#ff8a3d', '#ffb347']), size: rand(8, 12), add: true }));
      else if (el === 'frost') fx.add(Object.assign(base, { kind: 'shard', color: pick(['#bfeaff', '#9fe6ff', '#e6f8ff']), size: rand(7, 10), add: true }));
      else if (el === 'arcane' || el === 'light') fx.add(Object.assign(base, { kind: 'star', color: el === 'light' ? '#fff3b0' : pick(['#ff8ad8', '#ffd6f2']), size: rand(7, 11), vr: rand(-8, 8), add: true }));
      else if (el === 'wind') fx.add(Object.assign(base, { kind: 'spark', color: '#e6fff7', size: rand(5, 8), add: true }));
      else if (el === 'crystal') fx.add(Object.assign(base, { kind: 'shard', color: pick(['#9ff0e8', '#e6fffb']), size: rand(7, 10), add: true }));
      else fx.add(Object.assign(base, { kind: 'spark', color: col, size: rand(5, 8), add: true }));
    }
  }

  function diveImpact(f, act) {
    const mv = act.move, x = f.root.x, y = f.root.y;
    nova(f, x, y - 30, { radius: mv.radius, dmg: mv.dmg, knock: mv.knock, lift: mv.lift, burn: mv.burn }, 'dragon');
    const isl = f.root.plat;
    if (isl) for (const k of [-1, 1]) for (let i = 1; i <= 2; i++) {
      const ex = x + k * i * 105;
      if (ex > isl.left + 10 && ex < isl.right - 10) eruptions.push({ owner: f, mv: { radius: 50, dmg: mv.dmg * 0.4, knock: 380, lift: 1.3, burn: mv.burn }, el: 'dragon', isl, ox: ex - isl.x, x: ex, y: isl.top, t: 0.06 * i, warn: 0.06 * i });
    }
    fx.chunks(x, y, '#5c3b37', 14, 520, 9);
    shake = Math.max(shake, 18); Sfx.boom(1.4);
  }

  function quake(f, act) {
    const mv = act.move;
    spawnWave(f, 1, mv, act.el, f.root.x + 20);
    spawnWave(f, -1, mv, act.el, f.root.x - 20);
    fx.chunks(f.root.x, f.root.y, '#b08a66', 20, 520, 10);
    fx.ring(f.root.x, f.root.y, '#e0b98f', 160, 0.4, 10);
    shake = Math.max(shake, 16);
    Sfx.rumble();
  }

  function spawnWave(f, dir, mv, el, x) {
    waves.push({ owner: f, team: f.team, mv, el, x, y: f.root.y, dir, life: mv.life, max: mv.life, hitSet: new Set(), h: mv.height * f.s });
  }

  function addZone(f, el, z, x, y) {
    let gy = y, isl = null;
    if (z.style === 'thorns' || z.style === 'quicksand') {
      isl = islands.filter(i => x >= i.left && x <= i.right && i.top >= y - 40).sort((a, b) => a.top - b.top)[0] || null;
      if (isl) gy = isl.top;
    }
    zones.push(Object.assign({ owner: f, team: f.team, el, x, y: gy, t: 0, tickT: 0, isl, ox: isl ? x - isl.x : 0 }, z));
    if (z.style === 'rift' || z.style === 'antigrav') Sfx.rift(); else Sfx.thorns();
  }

  function teleport(f, x, y) {
    const r = f.root;
    const dx = x - r.x, dy = y - r.y;
    r.x = x; r.y = y; r.vx = 0; r.vy = 0; r.grounded = false; r.plat = null;
    for (const p of f.pts) { p.x += dx; p.y += dy; p.px += dx; p.py += dy; }
    for (const t of f.T) { t.x += dx; t.y += dy; }
    for (const t of f.Tp) { t.x += dx; t.y += dy; }
    if (f.cape) for (const p of f.cape) { p.x += dx; p.y += dy; p.px += dx; p.py += dy; }
  }

  function heal(f, n) {
    if (!f.alive || n <= 0) return;
    if (f.isPlayer) n *= pStats.healMul;
    const before = f.hp;
    f.hp = Math.min(f.maxHp, f.hp + n);
    const got = f.hp - before;
    if (got >= 1 && Save.data.settings.numbers) fx.text(f.center().x + 20, f.center().y - 80, '+' + Math.round(got), '#9ae66e', 22);
    if (f.isPlayer && got >= 1) healFlash = 0.4;
  }

  /* ------------------------------------------------------------- hits */
  function applyHit(att, t, o) {
    if (t.decor) {
      // the menu / training dummy reacts but never dies
      if (run && run.tut && att && att.isPlayer) run.tut.hits++;
      t.flash = 1;
      if (o.mv && o.mv.prison) { imprison(t, o.mv.prison); return; }
      // in training the dummy flies properly so it can be knocked off; the menu dummy stays tame
      const k = mode === 'tutorial' ? 1.35 : 0.6;
      t.knock(o.dirX * o.knock * k, -Math.max(o.lift, mode === 'tutorial' ? 0.35 : 0) * o.knock * k, o.idx, o.knock * k > (mode === 'tutorial' ? 300 : 360) ? 0.6 : 0);
      fx.burst(o.px, o.py, (ELEMENT_BY_ID[o.el] || NEUTRAL).color, 10, 240);
      return;
    }
    if (!t.alive) { const k = o.knock * 0.9; t.impulse(o.idx, o.dirX * k, (o.dirY - o.lift) * k, 0.6); return; }
    if (t.invuln > 0) return;
    const enemyTarget = t.team === 'enemy';
    if (att && att.isPlayer && enemyTarget) o = Object.assign({}, o, { knock: o.knock * pStats.knockDealtMul });
    let dmg = o.dmg;
    if (att) dmg *= att.isPlayer ? pStats.dmgMul : att.ai && att.ai.rv ? att.ai.rv.dmgMul : att.ai ? att.ai.stats.dmgMul * (att.kind === 'boss' ? 0.5 : 0.66) : 1;   // enemy hit scaling (bosses much gentler)
    if (att && att.pact > 0) dmg *= att.pactMul;
    if (att && att.gift && att.gift.damage > 0) dmg *= 1.35;
    if (t.status.naughty > 0) dmg *= NAUGHTY_MUL;
    if (o.el === 'tempo') dmg *= 1.25;
    if (run && run.rules) dmg *= run.rules.allDmg;   // Tempo hits 25% harder across its whole kit (incl. the rhythm finale)
    if (o.crit) dmg *= 2;
    if (t.bouncy > 0) {
      // Rubber's Bounce Back: half damage, and the attacker is flung away
      dmg *= 0.5;
      if (att && att !== t && att.alive && !att.decor) {
        const d = Math.sign(att.root.x - t.root.x) || 1;
        if (att.mode === 'active') { att.root.vx = d * t.bouncyKnock / att.weight; att.root.vy = -360; att.root.grounded = false; att.root.plat = null; att.knockT = 0.5; }
        fx.ring(t.center().x, t.center().y, '#ffb3c7', 70, 0.3, 6); Sfx.jump();
      }
    }
    let mul = 1, tag = null;
    if (enemyTarget) mul = affinityMul(t.el, o.el);
    dmg *= mul;
    if (o.head && !o.quiet) dmg *= t.kind === 'boss' || t.kind === 'brute' ? 1.15 : 1.35;
    const mv = o.mv || {};
    // modded element perks: Giant slayer and Lucky crits (see PERKS in js/mods.js)
    if (mv.bossMul && (t.kind === 'boss' || t.kind === 'brute' || t.traitBoss)) dmg *= mv.bossMul;
    if (mv.critP && !o.crit && !o.quiet && Math.random() < mv.critP) { dmg *= 2; tag = 'CRIT'; }
    if (mv.shatter && t.status.freeze > 0) { dmg *= mv.shatter; t.status.freeze = 0; tag = 'SHATTER'; fx.chunks(o.px, o.py, '#d8f6ff', 18, 460, 9); Sfx.freeze(); }
    for (const cb of COMBOS) {
      if (!cb.when(t.status, o.el, t)) continue;
      dmg *= cb.mul; tag = tag || cb.name.toUpperCase();
      if (cb.knock) o = Object.assign({}, o, { knock: o.knock * cb.knock });
      if (cb.clear) { t.status[cb.clear] = 0; fx.chunks(o.px, o.py, '#d8f6ff', 18, 460, 9); Sfx.freeze(); }
      break;
    }
    if (t.isPlayer) dmg *= pStats.armor;
    else if (t.ai && t.ai.rv) dmg *= t.ai.rv.armor;
    if (t.traits) { dmg = traitDefend(att, t, o, dmg); if (dmg < 0) return; }
    if (t.shield > 0) {
      const ab = Math.min(t.shield, dmg);
      t.shield -= ab; dmg -= ab;
      fx.burst(o.px, o.py, '#bfe6ff', 8, 160);
      if (t.shield <= 0) { t.shieldT = 0; fx.ring(t.center().x, t.center().y, '#7cc8ff', 100, 0.3); Sfx.splash(); }
    }
    if (t.stopT > 0 && !o.release) {
      t.stored = (t.stored || 0) + dmg;
      t.storedDir = Math.sign(o.dirX) || t.storedDir || 1;
      if (Save.data.settings.numbers && dmg >= 0.5) fx.text(o.px + rand(-12, 12), o.py - 40, Math.max(1, Math.round(dmg)), '#c9ccd6', 20);
      fx.burst(o.px, o.py, '#ffe9a8', 6, 160);
      return;
    }
    t.hp -= dmg;
    if (t.dummy) t.hp = t.maxHp;   // the Testing dummy never runs out of health
    if (att && att.traits && att.traits.has('vampiric') && dmg > 0 && att.alive) heal(att, dmg * 0.5);
    t.flash = 1;
    if (att && att.pact > 0 && dmg > 0) heal(att, dmg * att.pactLeech);
    // spirit link: part of the hit echoes into every other linked foe
    if (t.link && !o.linked) for (const L of links) if (L.foes.includes(t)) for (const u of L.foes) {
      if (u === t || !u.alive || u.gone) continue;
      const c = u.center();
      fx.arc(t.center().x, t.center().y, c.x, c.y, '#b8f5ff', 0.2);
      applyHit(L.owner, u, { mv: null, el: 'spirit', dmg: dmg * L.share / Math.max(0.01, (att && att.pact > 0 ? att.pactMul : 1) * (att && att.isPlayer ? pStats.dmgMul : 1)), knock: 80, lift: 0.1, dirX: Math.sign(c.x - t.root.x) || 1, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y, quiet: true, linked: true });
    }

    const st = t.status;
    const bossy = t.kind === 'boss' ? 0.4 : t.kind === 'brute' ? 0.7 : 1;
    if (mv.burn) { st.burn = Math.max(st.burn, mv.burn.dur); st.burnDps = mv.burn.dps * (att && att.isPlayer ? pStats.dmgMul : 0.62); }
    if (COMBO_MARKS[o.el] && t.alive) st[COMBO_MARKS[o.el]] = 2.5;
    if (mv.poison) { st.poison = Math.max(st.poison, mv.poison.dur); st.poisonDps = mv.poison.dps * (att && att.isPlayer ? pStats.dmgMul : 0.62); }
    if (mv.chill) st.chill = Math.max(st.chill, mv.chill);
    if (mv.sink) st.sink = Math.max(st.sink, mv.sink);
    if (mv.stitch && t !== att) {
      t.stitches = (t.stitches || 0) + 1;
      if (t.stitches >= mv.stitch) { t.stitches = 0; st.root = Math.max(st.root, 1.2 * bossy); fx.text(o.px, o.py - 70, 'STITCHED!', '#f0d2a8', 18, { dur: 0.7 }); }
    }
    if (mv.fear) st.fear = Math.max(st.fear, mv.fear * (t.kind === 'boss' ? 0.4 : 1));
    if (mv.confuse) st.confuse = Math.max(st.confuse, mv.confuse * (t.kind === 'boss' ? 0.5 : 1));
    if (mv.soak) st.soak = Math.max(st.soak, mv.soak);
    if (mv.root) st.root = Math.max(st.root, mv.root * bossy);
    if (mv.freeze) { st.freeze = Math.max(st.freeze, mv.freeze * bossy); t.action = null; }
    if (mv.shock) st.shock = Math.max(st.shock, mv.shock * bossy);
    if (mv.prison) imprison(t, mv.prison);
    if (mv.corrupt) corrupt(att, t, mv.corrupt);
    if (mv.leech && att) {
      heal(att, dmg * mv.leech);
      // life drawn out of the target, streaming back into the attacker
      const ac = att.chest();
      for (let i = 0; i < 7; i++) {
        const tt = rand(0.28, 0.42), sx = o.px + rand(-10, 10), sy = o.py + rand(-10, 10);
        fx.add({ x: sx, y: sy, vx: (ac.x - sx) / tt + rand(-80, 80), vy: (ac.y - sy) / tt - rand(60, 160), g: 500, color: pick(['#ff2e4d', '#c8143a']), size: rand(2.5, 4), life: tt, drag: 0.2 });
      }
    }
    if (o.zoneRoot) st.root = Math.max(st.root, o.zoneRoot * bossy);

    // knockback: foes fly further the more hurt they are
    let K = o.knock;
    K *= t.ai && t.ai.rv ? t.ai.rv.knockMul : enemyTarget ? 1 + (1 - clamp(t.hp / t.maxHp, 0, 1)) * 0.9 : pStats.knockMul;
    K /= t.weight;
    if (t.traits && t.traits.has('armored')) K *= 0.6;
    if (t.kind === 'boss' && t.root.plat) {
      // bosses brace against the drop: knockback toward a nearby edge is softened
      const p = t.root.plat, out = o.dirX > 0 ? p.right - t.root.x : t.root.x - p.left;
      if (out < 220) K *= lerp(0.6, 0.85, clamp(out / 220, 0, 1));
    }
    const dl = Math.hypot(o.dirX, o.dirY) || 1;
    let kx = (o.dirX / dl) * K;
    let ky = (o.dirY / dl) * K * 0.5 - (o.lift || 0) * K * 0.85;
    if (t.tether && t.tether.t > 0 && t.tether.foe.alive && !t.tether.foe.gone) {
      // Strings Attached: the knockback runs down the string into the tied foe
      const u = t.tether.foe;
      u.knock(kx, ky, P.PELVIS, Math.hypot(kx, ky) > 620 ? 0.6 : 0);
      fx.arc(t.center().x, t.center().y, u.center().x, u.center().y, '#f0d2a8', 0.2);
      kx *= 0.12; ky *= 0.12; K *= 0.12;
    }
    const dead = t.hp <= 0;
    let tumbleFor = 0;
    if (st.freeze <= 0 && (K > 620 || mv.stun || dead)) tumbleFor = mv.stun || clamp(K / 1150, 0.35, 1.1);
    if (t.kind === 'boss' && !dead) tumbleFor *= 0.55;   // bosses get back on their feet fast
    // the hero can't be knocked down again right after getting up (no stun-locks); hits still land
    if (t.isPlayer && !dead && att && att !== t) {
      if (time < (t.tumbleGuard || 0)) tumbleFor = 0;
      else if (tumbleFor > 0) t.tumbleGuard = time + tumbleFor + 0.9;
    }
    t.knock(kx, ky, o.idx, tumbleFor);

    if (!o.quiet || Math.random() < 0.3) {
      const col = ELEMENT_BY_ID[o.el] ? ELEMENT_BY_ID[o.el].color : '#ffffff';
      fx.burst(o.px, o.py, col, o.quiet ? 4 : 12, 260);
      fx.burst(o.px, o.py, '#ffffff', o.quiet ? 2 : 5, 200, { life: 0.2 });
      Sfx.impact(o.el, K > 600);
    }
    if (Save.data.settings.numbers && dmg >= 0.5) {
      fx.text(o.px + rand(-12, 12), o.py - 40, Math.max(1, Math.round(dmg)), t.isPlayer ? '#ff8a8a' : tag ? '#ffe066' : mul > 1 ? '#ffd166' : '#ffffff', dmg >= 20 ? 32 : 24);
      if (mul > 1 && !o.quiet) fx.text(o.px + 34, o.py - 70, 'WEAK!', '#ffe066', 18, { dur: 0.8 });
      if (mul < 1 && !o.quiet) fx.text(o.px + 34, o.py - 70, 'RESIST', '#a7adbd', 16, { dur: 0.8 });
      if (tag && !(t.tagCd > 0)) { fx.text(o.px, o.py - 96, tag, '#ffe066', 26, { dur: 1 }); t.tagCd = 0.6; }   // one label per foe at a time
    }
    if (!o.quiet) {
      hitstop = Math.max(hitstop, K > 700 ? 0.07 : 0.035);
      shake = Math.max(shake, K > 700 ? 10 : 4);
    }
    if (t.isPlayer) { hurtFlash = Math.min(1, hurtFlash + 0.5); Sfx.hurt(); if (run) run.dmgTaken += dmg; }
    if (att && att.isPlayer && enemyTarget && !o.quiet) addCombo();
    if (att && att.isPlayer && run) run.hits++;

    if (dead) kill(t, att, kx, ky, o.idx);
  }

  function addCombo() {
    combo.n = combo.t > 0 ? combo.n + 1 : 1;
    combo.t = 2.4;
    combo.best = Math.max(combo.best, combo.n);
    hooks.onCombo && hooks.onCombo(combo.n);
  }

  // Shop items: their effects for this run
  function applyItems(ids) {
    const has = id => ids.includes(id);
    if (has('tonic')) pStats.hp = Math.round(pStats.hp * 1.3);
    if (has('charm')) pStats.dmgMul *= 1.2;
    if (has('clover')) pStats.essenceMul *= 1.5;
    if (has('boots')) { pStats.speedMul *= 1.15; pStats.jumpMul *= 1.08; }
    if (has('crystal')) pStats.cdMul *= 0.8;
    run.feather = has('feather');
  }
  // Guardian Feather: the first knock-out or fall of the run is undone
  function useFeather(f) {
    run.feather = false;
    const sp = spawnPoint();
    f.gone = false;
    teleport(f, sp.x, sp.y - 300);
    f.mode = 'active'; f.m = 1; f.stunT = 0; f.action = null; f.dash = null; f.slam = false;
    f.hp = f.maxHp * 0.5; f.invuln = 2.5;
    for (const k in f.status) f.status[k] = 0;
    const c = f.center();
    fx.ring(c.x, c.y, '#e8dcff', 120, 0.5, 10); fx.burst(c.x, c.y, '#ffffff', 30, 380);
    fx.text(c.x, c.y - 120, 'GUARDIAN FEATHER!', '#e8dcff', 30, { dur: 1.4 });
    Sfx.unlock(); hooks.onItemUsed && hooks.onItemUsed('feather');
  }

  function kill(t, att, kx, ky, idx, ringout) {
    if (t.decor) return;
    if (t.mode === 'dead' && !ringout) return;
    if (t.isPlayer && t.secondLife > 0 && state === 'play' && !ringout) { secondLife(t); return; }
    if (t.isPlayer && run && run.feather && state === 'play') { useFeather(t); return; }
    t.die(kx, ky, idx);
    if (t.isPlayer) { lose(); return; }
    const c = t.center();
    if (t.dummy) {
      fx.burst(c.x, c.y, '#ece6da', 20, 300); fx.ring(c.x, c.y, '#ece6da', 100, 0.45, 8); Sfx.kill();
      if (ringout) t.gone = true;
      dummyTimer = 1.5;
      return;
    }
    fx.burst(c.x, c.y, t.accent, 26, 360);
    fx.ring(c.x, c.y, t.accent, 110, 0.5, 10);
    if (run) {
      run.kills++;
      if (!run.modded) Save.data.stats.kills++;
      const reward = t.ai && t.ai.rival ? 0 : (t.kind === 'boss' ? 25 : t.elite ? 12 : t.kind === 'brute' ? 4 : 2) + (t.status.gilded > 0 ? 5 : 0);   // golden foes pay out; Arena pays on the result screen
      const at = ringout && player ? player.center() : c;
      if (!run.modded) grantEssence(reward + (ringout ? 1 : 0), clamp(at.x, 60, W - 60), clamp(at.y - 80, 60, H - 60));
    }
    Sfx.kill();
    hitstop = Math.max(hitstop, 0.08);
    shake = Math.max(shake, t.kind === 'boss' ? 24 : 10);
    if (t.kind === 'boss') {
      if (!t.happytimeSent && !(run && run.modded)) { t.happytimeSent = true; Platform.happytime(); }
      Sfx.boom(2); fx.ring(c.x, c.y, t.accent, 300, 0.9, 16); slowmo = 1.6; if (!(t.ai && t.ai.rival) && !(run && run.modded)) Save.data.stats.bosses++;
      // the boss's reinforcements collapse with it
      if (mode === 'stage' || mode === 'event') {
        spawns.length = 0;
        for (const e of aliveEnemies()) { const ec = e.center(); e.die(0, -300, P.PELVIS); fx.burst(ec.x, ec.y, e.accent, 18, 300); fx.ring(ec.x, ec.y, e.accent, 90, 0.45, 8); }
      }
    }
    if (run && run.ev) eventKill(t, c, ringout);
    if (t.traits) traitDeath(t, c, ringout);
    hooks.onKill && hooks.onKill(t, ringout);
    if (state === 'play' && aliveEnemies().length === 0 && spawns.length === 0) waveCleared();
  }

  /* ---------------------------------------------- mod enemy traits
     Custom enemies can carry up to three traits (js/mods.js TRAITS). */
  const TRAIT_COL = { armored: '#c9d2e0', regen: '#9ae66e', explosive: '#ff8a3d', splitter: '#8dfc9a', blinker: '#b9a6ff', vampiric: '#ff2e4d', berserk: '#ff5a5a', shielded: '#9fd8ff', summoner: '#ffd76a', heavy: '#8d877b', floaty: '#e6fff7', thorns: '#6fbf2e', ghost: '#d8dcff', boss: '#ffcf4a' };
  let booms = [];
  function setupTraits(f, spec) {
    const T = f.traits = new Set(spec.traits);
    f.spec = spec;
    f.trT = { blink: rand(3, 5), summon: rand(4, 6), regen: 0, bubble: 0, warp: null };
    if (T.has('heavy')) f.weight *= 2.2;
    if (T.has('floaty')) f.gMul = LOWGRAV;
    if (T.has('shielded')) f.bubble = 1;
    if (T.has('boss')) { f.traitBoss = true; if (!f.ai.boss) f.ai.boss = { name: spec.modName || 'Modded Boss', title: 'MODDED BOSS' }; }
  }
  // a hit on a trait foe: the damage that gets through, or -1 when the hit is cancelled
  function traitDefend(att, t, o, dmg) {
    const T = t.traits;
    t.trT.regen = 2.2;   // regeneration waits for a quiet moment
    if (T.has('ghost') && Math.random() < 0.25) { if (!o.quiet) fx.text(o.px, o.py - 40, 'MISS', '#d8dcff', 18, { dur: 0.5 }); return -1; }
    if (T.has('shielded') && t.bubble >= 1) {
      t.bubble = 0; t.trT.bubble = 6;
      const c = t.center(); fx.ring(c.x, c.y, '#9fd8ff', 90 * t.s, 0.35, 8); fx.burst(c.x, c.y, '#d9f5ff', 16, 260); Sfx.shield();
      return -1;
    }
    if (T.has('armored')) { dmg *= 0.65; if (!o.quiet) fx.burst(o.px, o.py, '#c9d2e0', 5, 200, { kind: 'spark' }); }
    if (T.has('thorns') && att && att !== t && att.alive && !att.decor && o.mv && o.mv.kind === 'melee') {
      const ac = att.center();
      applyHit(null, att, { mv: null, el: 'none', dmg: Math.max(2, dmg * 0.3), knock: 220, lift: 0.2, dirX: Math.sign(att.root.x - t.root.x) || 1, dirY: 0, idx: P.PELVIS, px: ac.x, py: ac.y, quiet: true });
      fx.burst(ac.x, ac.y, '#6fbf2e', 10, 220, { kind: 'shard' });
    }
    return dmg;
  }
  function traitTick(dt) {
    for (const e of enemies) {
      if (!e.traits || !e.alive || e.decor) continue;
      const T = e.traits, S = e.trT, c = e.center();
      S.regen = Math.max(0, S.regen - dt);
      if (T.has('regen') && S.regen <= 0 && e.hp < e.maxHp) {
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.04 * dt);
        if (Math.random() < dt * 8) fx.add({ x: c.x + rand(-20, 20), y: c.y + rand(-30, 30), vy: -rand(40, 90), color: '#9ae66e', size: rand(3, 5), life: 0.5 });
      }
      if (T.has('shielded') && e.bubble < 1) { S.bubble -= dt; if (S.bubble <= 0) { e.bubble = 1; fx.ring(c.x, c.y, '#9fd8ff', 70 * e.s, 0.3, 5); } }
      if (T.has('berserk') && !e.rage && e.hp < e.maxHp * 0.4) {
        e.rage = true; e.speed *= 1.4; e.ai.stats.cdMul *= 0.65; e.ai.stats.think *= 0.7;
        fx.ring(c.x, c.y, '#ff3d3d', 110, 0.4, 8); fx.text(c.x, c.y - 90, 'BERSERK!', '#ff5a5a', 20, { dur: 0.8 }); Sfx.boom(0.6);
      }
      if (e.mode !== 'active' || counting() || state !== 'play') continue;
      // Blinker: a portal opens next to the hero first, so the jump is fair
      if (T.has('blinker') && player && player.alive) {
        if (S.warp) {
          S.warp.t -= dt;
          if (S.warp.t <= 0) {
            fx.burst(c.x, c.y, '#b9a6ff', 18, 260); teleport(e, S.warp.x, S.warp.y - 6);
            fx.burst(S.warp.x, S.warp.y - 60, '#b9a6ff', 18, 260); Sfx.blink(); e.ai.thinkT = Math.max(e.ai.thinkT, 0.3); S.warp = null;
          }
        } else if ((S.blink -= dt) <= 0) {
          S.blink = rand(4.5, 6.5);
          const pl = player.root.plat;
          if (pl && Math.abs(player.root.x - e.root.x) > 220) {
            const side = player.root.x - pl.left > pl.right - player.root.x ? -1 : 1;
            const x = clamp(player.root.x + side * 110, pl.left + 30, pl.right - 30);
            S.warp = { x, y: pl.top, t: 0.6 };
          }
        }
      }
      if (T.has('summoner') && (S.summon -= dt) <= 0) {
        S.summon = rand(7, 9);
        if (enemies.filter(x => x.alive && x.minionOf === e).length < 2 && aliveEnemies().length < 12) {
          const isl = e.root.plat || nearestIsland(e.root.x);
          const x = clamp(e.root.x + rand(-90, 90), isl.left + 30, isl.right - 30);
          const m = spawnEnemyAt({ type: 'grunt', element: e.el, d: (e.ai.d || 0.3) * 0.8, hpMul: 0.4, scale: ENEMY_TYPES.grunt.scale * 0.72, speedMul: 1.15 }, x, isl.top, false, isl);
          m.minionOf = e;
          fx.ring(c.x, c.y, '#ffd76a', 80, 0.35, 6); fx.text(c.x, c.y - 90, 'MINIONS!', '#ffd76a', 18, { dur: 0.7 }); Sfx.portal();
        }
      }
    }
    // Explosive: a short, glowing fuse, then the blast
    for (const b of booms) {
      b.t -= dt;
      if (b.t <= 0) {
        nova(b.owner, b.x, b.y, { radius: b.r, dmg: 20, knock: 700, lift: 0.8 }, b.el);
        fx.burst(b.x, b.y, '#ff8a3d', 30, 420); fx.ring(b.x, b.y, '#ffcf5a', b.r, 0.45, 12);
        shake = Math.max(shake, 14); Sfx.boom(1.2);
      }
    }
    booms = booms.filter(b => b.t > 0);
  }
  function traitDeath(t, c, ringout) {
    const T = t.traits;
    if (T.has('explosive') && !ringout) booms.push({ x: c.x, y: c.y, t: 0.7, r: 150 * t.s, el: t.el, owner: t });
    if (T.has('splitter') && !ringout && !t.splitChild) {
      for (const d of [-1, 1]) {
        const spec = Object.assign({}, t.spec, { traits: t.spec.traits.filter(x => x !== 'splitter' && x !== 'boss'), hpMul: (t.spec.hpMul || 1) * 0.35, scale: (t.spec.scale || ENEMY_TYPES[t.spec.type].scale) * 0.7, boss: null });
        const f = spawnEnemyAt(spec, c.x + d * 26, c.y, true);
        f.splitChild = true; f.root.grounded = false; f.root.plat = null; f.root.vx = d * 320; f.root.vy = -520; f.invuln = 0.35;
      }
      fx.burst(c.x, c.y, '#8dfc9a', 20, 300); Sfx.splash();
    }
  }
  function drawTraitFx(c) {
    for (const e of enemies) {
      if (!e.traits || !e.alive || e.decor) continue;
      const ce = e.center();
      if (e.bubble >= 1) {
        const r = 62 * e.s + Math.sin(time * 4) * 2;
        c.fillStyle = 'rgba(159,216,255,0.16)'; c.strokeStyle = 'rgba(217,245,255,0.75)'; c.lineWidth = 2.5;
        c.beginPath(); c.arc(ce.x, ce.y - 6, r, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.ellipse(ce.x - r * 0.4, ce.y - 6 - r * 0.45, r * 0.2, r * 0.1, -0.7, 0, TAU); c.fill();
      }
      if (e.rage) { c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff3d3d', ce.x, ce.y, 80 * e.s, 0.35 + Math.sin(time * 10) * 0.1); c.globalCompositeOperation = 'source-over'; }
      const w = e.trT.warp;
      if (w) {
        const k = 1 - w.t / 0.6;
        c.strokeStyle = rgba('#b9a6ff', 0.4 + k * 0.5); c.lineWidth = 3;
        c.beginPath(); c.ellipse(w.x, w.y - 60, 22 + k * 10, 50 + k * 14, 0, 0, TAU); c.stroke();
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#b9a6ff', w.x, w.y - 60, 60, 0.3 + k * 0.4); c.globalCompositeOperation = 'source-over';
      }
    }
    for (const b of booms) {
      const k = 1 - b.t / 0.7;
      c.strokeStyle = rgba('#ff5a3d', 0.4 + k * 0.5); c.lineWidth = 3; c.setLineDash([10, 8]);
      c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.stroke(); c.setLineDash([]);
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff8a3d', b.x, b.y, 40 + k * 60, 0.5 + k * 0.4); c.globalCompositeOperation = 'source-over';
    }
  }
  // a modded foe's name over its bar, with one coloured pip per trait
  function drawModTag(c, e, y) {
    const x = e.head().x, T = e.traits ? [...e.traits] : [];
    c.font = `800 ${Math.max(12, Math.round(11.5 / cam.k))}px Rubik, sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(20,18,28,0.85)'; c.lineWidth = 3.5; c.fillStyle = '#f1f3f8';
    const ty = y - (T.length ? 16 : 6);
    c.strokeText(e.modName, x, ty); c.fillText(e.modName, x, ty);
    T.forEach((t, i) => {
      const px = x + (i - (T.length - 1) / 2) * 12;
      c.fillStyle = 'rgba(20,18,28,0.85)'; c.beginPath(); c.arc(px, y - 7, 5.5, 0, TAU); c.fill();
      c.fillStyle = TRAIT_COL[t] || '#fff'; c.beginPath(); c.arc(px, y - 7, 3.6, 0, TAU); c.fill();
    });
  }

  /* ---------------------------------------------- modded map gadgets */
  function mapTick(dt) {
    const M = stageDef && stageDef.map;
    if (!M || !M.gadgets.length || !run) return;
    const used = run.gUsed = run.gUsed || [];
    const fs = player ? enemies.concat([player]) : enemies;
    M.gadgets.forEach((g, k) => {
      used[k] = Math.max(0, (used[k] || 0) - dt * 1.5);
      const isl = islands[g.i];
      if (!isl) return;
      const gx = isl.x + g.x, half = MapKit.GADGETS[g.t].w / 2;
      for (const f of fs) {
        if (!f.alive || f.decor || f.mode !== 'active' || !f.root.grounded || f.root.plat !== isl || Math.abs(f.root.x - gx) > half) continue;
        if (g.t === 'pad') {
          f.root.vy = -1550; f.root.grounded = false; f.root.plat = null; used[k] = 0.3;
          fx.ring(gx, isl.top - 10, '#7fe0ff', 60, 0.3, 6); fx.burst(gx, isl.top - 6, '#c9f2ff', 10, 260); Sfx.jump();
        } else if (g.t === 'spring') {
          if (f.hp < f.maxHp) { f.hp = Math.min(f.maxHp, f.hp + (f.isPlayer ? 9 : 5) * dt); if (Math.random() < dt * 10) fx.add({ x: f.root.x + rand(-20, 20), y: f.root.y - rand(20, 90), vy: -rand(40, 90), color: '#7dffb0', size: rand(3, 5), life: 0.5 }); }
        } else if (g.t === 'spikes' && !(f.spikeT > 0)) {
          f.spikeT = 0.7;
          applyHit(null, f, { mv: null, el: 'none', dmg: 8, knock: 440, lift: 1.1, dirX: Math.sign(f.root.x - gx) || 1, dirY: -1, idx: P.PELVIS, px: f.root.x, py: f.root.y - 20 });
          fx.burst(f.root.x, f.root.y - 10, '#e5484d', 10, 240, { kind: 'spark' });
        }
      }
    });
    for (const f of fs) if (f.spikeT > 0) f.spikeT -= dt;
  }

  function grantEssence(n, x, y) {
    n = Math.round(n);
    if (!run || mode === 'test') return;
    // Carry fractional bonus between rewards so small drops benefit from Scavenger too.
    const scaled = n * pStats.essenceMul + (run.essenceRemainder || 0);
    n = Math.floor(scaled);
    run.essenceRemainder = scaled - n;
    run.essence += n;
    fx.text(x, y, '+' + n, '#ffd76a', 22, { dur: 1.2, vy: -50 });
  }

  // Spirit's Second Life: the soul pulls the hero back onto the island
  function secondLife(f) {
    f.secondLife = 0;
    const sp = spawnPoint();
    teleport(f, sp.x, sp.y - 120);
    f.mode = 'active'; f.m = 1; f.stunT = 0; f.action = null; f.dash = null; f.invuln = Math.max(f.invuln, 1.2);
    f.hp = Math.max(f.hp, f.maxHp * 0.35);
    const c = f.center();
    fx.ring(c.x, c.y, '#b8f5ff', 160, 0.5, 10); fx.burst(c.x, c.y, '#b8f5ff', 30, 360);
    hooks.onToast && hooks.onToast('SECOND LIFE!');
    shake = 12; Sfx.blink(); Sfx.heal();
  }

  function ringOut(f) {
    if (f.isPlayer && (mode === 'tutorial' || mode === 'test')) {
      const sp = spawnPoint();
      teleport(f, sp.x, sp.y - 300);
      f.mode = 'active'; f.m = 1; f.stunT = 0; f.action = null;
      if (mode === 'tutorial') hooks.onToast && hooks.onToast('Careful! In battle, falling ends the run');
      return;
    }
    if (f.isPlayer && f.secondLife > 0 && f.alive && state === 'play') { secondLife(f); return; }
    if (f.isPlayer && run && run.feather && state === 'play') { useFeather(f); return; }
    if (f.isPlayer) {
      f.gone = true;
      if (f.mode === 'dead' || state !== 'play') return;
      // the void is final
      run.falls++;
      Sfx.ringout();
      shake = 14;
      f.hp = 0; f.mode = 'dead';
      hooks.onToast && hooks.onToast('Lost to the void', true);
      lose();
      return;
    }
    if (f.mode !== 'dead') {
      fx.text(clamp(f.root.x, 140, W - 140), H - 130, 'RING OUT!', '#ffd76a', 36, { dur: 1.2 });
      if (run) run.ringouts++;
      if (!(run && run.modded)) Save.data.stats.ringouts++;
      Sfx.ringout();
      kill(f, null, 0, 0, P.PELVIS, true);
    }
    f.gone = true;
  }

  /* ------------------------------------------------------- projectiles */
  function updateProjectiles(dt) {
    for (const p of projectiles) {
      if (p.dead) continue;
      const mv = p.mv;
      p.life -= dt;
      p.age += dt;
      p.px = p.x; p.py = p.y;
      p.rot += dt * 8;
      if (mv.grow) p.r = mv.radius + p.age * mv.grow;
      if (mv.boomerang && p.age > mv.boomerang && p.owner.alive) {
        // fly back to the thrower and vanish on arrival
        const oc = p.owner.center(), d = dist(p.x, p.y, oc.x, oc.y), sp = mv.speed * 1.1;
        if (d < 40) { p.dead = true; continue; }
        p.vx = lerp(p.vx, (oc.x - p.x) / d * sp, 0.18); p.vy = lerp(p.vy, (oc.y - p.y) / d * sp, 0.18);
        if (!p.returning) { p.returning = true; p.tickT.clear(); }
      }
      if (mv.homing) {
        let best = null, bd = 700;
        if (p.target && p.target.alive) best = p.target.chest();
        else for (const t of opponents(p.owner)) { if (!t.alive || blocked(t)) continue; const c = t.chest(); const d = dist(p.x, p.y, c.x, c.y); if (d < bd) { bd = d; best = c; } }
        if (best) {
          const sp = Math.hypot(p.vx, p.vy);
          const want = Math.atan2(best.y - p.y, best.x - p.x), cur = Math.atan2(p.vy, p.vx);
          const na = cur + clamp(angDiff(cur, want), -mv.homing * dt, mv.homing * dt);
          p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp;
        }
      }
      for (const z of zones) if (z.style === 'rift' && z.team !== p.team) {
        const d = dist(z.x, z.y, p.x, p.y);
        if (d < z.r && d > 1) { p.vx += (z.x - p.x) / d * 1800 * dt; p.vy += (z.y - p.y) / d * 1800 * dt; if (d < 30) { p.dead = true; fx.burst(p.x, p.y, '#c08bff', 10, 140); } }
      }
      if (p.dead) continue;
      p.vy += (mv.grav || 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.trail.push(p.x, p.y); if (p.trail.length > (p.mv.style === 'serpent' ? 40 : 20)) p.trail.splice(0, 2);
      emitTrail(p);
      // Check the complete movement segment before a fighter collision can consume the projectile.
      // Bubble Beam can collect a nearby orb even on the same frame its bubble hits an enemy.
      if (p.team === 'player') {
        for (const pk of pickups) {
          if (!pk.dead && segPointDist(p.px, p.py, p.x, p.y, pk.x, pk.y).d < p.r + 24) collectPickup(pk);
        }
      }
      // prism walls send enemy shots back the way they came
      for (const w of walls) {
        if (w.team === p.team) continue;
        if ((p.px - w.x) * (p.x - w.x) <= 0 && p.y > w.top - 6 && p.y < w.bottom) {
          p.vx = -p.vx; p.x = w.x + Math.sign(p.vx) * 16; p.team = w.team; p.owner = w.owner; p.hitSet.clear(); p.tickT.clear();
          fx.burst(w.x, p.y, '#e6fffb', 10, 260, { kind: 'shard' }); Sfx.shield();
        }
      }

      for (const t of opponents(p.owner)) {
        if (blocked(t) || t.gone || (!t.alive && t.deadT > 2)) continue;
        if (mv.pierce) {
          if (mv.tick ? time - (p.tickT.get(t) || -9) < mv.tick : p.hitSet.has(t)) continue;
        }
        const hit = t.hitCapsule(p.px, p.py, p.x, p.y, p.r);
        if (!hit) continue;
        if (!t.alive) { t.impulse(hit.idx, p.vx * 0.4, p.vy * 0.4 - 100, 0.5); if (!mv.pierce) { p.dead = true; break; } continue; }
        if (t.invuln > 0) continue;
        p.hitSet.add(t); p.tickT.set(t, time);
        const sp = Math.hypot(p.vx, p.vy) || 1;
        if (mv.style === 'cyclone') {
          if (t.mode === 'active') { t.root.vx = lerp(t.root.vx, p.vx * 1.1, 0.6); t.root.vy = Math.min(t.root.vy, -380); t.root.grounded = false; t.root.plat = null; }
          applyHit(p.owner, t, { mv, el: p.el, dmg: mv.dmg, knock: 120, lift: 0.2, dirX: Math.sign(p.vx), dirY: 0, idx: hit.idx, px: hit.px, py: hit.py, quiet: true });
          continue;
        }
        applyHit(p.owner, t, { mv, el: p.el, dmg: mv.dmg, knock: mv.knock, lift: mv.lift, dirX: p.vx / sp, dirY: p.vy / sp, idx: hit.idx, head: hit.head, px: hit.px, py: hit.py, crit: p.suit === 1 || p.suit === 2 });
        if (mv.chain) chainFrom(p, t, mv);
        if (mv.hook && t.alive) {
          // reel the caught foe in to the thrower
          const dir = Math.sign(p.owner.root.x - t.root.x) || 1;
          if (t.mode === 'active') { t.root.vx = dir * mv.hook * clamp(Math.abs(p.owner.root.x - t.root.x) / 500 + 0.4, 0.5, 1.2); t.root.vy = -340; t.root.grounded = false; t.root.plat = null; t.knockT = 0.4; }
          else t.impulse(P.PELVIS, dir * mv.hook * 0.6, -260, 1);
          t.status.shock = Math.max(t.status.shock, 0.3);
          fx.arc(hit.px, hit.py, p.owner.hand().x, p.owner.hand().y, '#b9a6ff', 0.2);
        }
        if (!mv.pierce) { p.dead = true; detonate(p, hit.px, hit.py); break; }
      }
      if (p.dead) continue;

      if (!mv.ghost) {
        for (const isl of islands) {
          if (p.x < isl.left || p.x > isl.right) continue;
          if ((p.py <= isl.prevTop && p.y >= isl.top) || (p.y > isl.top + 4 && isl.solidAt(p.x, p.y))) {
            if (mv.bounce && p.bounces < mv.bounce) {
              // ricochet: off the top surface bounce up, otherwise off the side
              p.bounces++;
              if (p.py <= isl.prevTop + 2) { p.y = isl.top - 1; p.vy = -Math.abs(p.vy) * 0.85; }
              else { p.x = p.px; p.vx = -p.vx * 0.9; }
              p.hitSet.clear();
              fx.burst(p.x, p.y, '#9ff0e8', 8, 220, { kind: 'shard' }); Sfx.thud();
              break;
            }
            p.dead = true;
            detonate(p, p.x, Math.min(p.y, isl.top + 2));
            if (!mv.explode && !mv.zone) { fx.burst(p.x, isl.top, '#8d8d8d', 6, 140, { add: false, kind: 'chunk', g: 1200, size: 4, life: 0.5 }); Sfx.thud(); }
            break;
          }
        }
      }
      if (!p.dead && (p.life <= 0 || p.x < -300 || p.x > W + 300 || p.y > H + 300 || p.y < -1200)) {
        p.dead = true;
        if (p.life <= 0) detonate(p, p.x, p.y);
      }
    }
    projectiles = projectiles.filter(p => !p.dead);
  }

  function detonate(p, x, y) { return withTint(p.el, () => detonateRaw(p, x, y)); }
  function detonateRaw(p, x, y) {
    const mv = p.mv;
    if (mv.split) {
      const S = mv.split, base = Math.atan2(p.vy, p.vx) + Math.PI;
      for (let i = 0; i < S.n; i++) {
        const a = -Math.PI / 2 + (i - (S.n - 1) / 2) * 1.1;
        const sm = Object.assign({ id: mv.id + '_blob', kind: 'projectile', type: 'ranged' }, S);
        projectiles.push({ owner: p.owner, team: p.team, mv: sm, el: p.el, x, y: y - 6, px: x, py: y - 6, vx: Math.cos(a) * S.speed, vy: Math.sin(a) * S.speed, r: S.radius, life: S.life, hitSet: new Set(p.hitSet), tickT: new Map(), rot: 0, trail: [], age: 0, bounces: 0 });
      }
      fx.burst(x, y, '#8dfc9a', 12, 260, { kind: 'drop', add: false });
    }
    const blast = mv.explode || mv.endBlast;
    if (blast && mv.style === 'fwrocket') {
      const gold = mv.golden;
      fwBurst(x, y, blast.r * (gold ? 1.25 : 1.05), { type: gold ? 'chrys' : pick(['peony', 'ring', 'crackle', 'star', 'heart', 'double']), color: gold ? '#ffd15c' : p.fwc, dense: (gold ? 1 : 0.7) * LITE });
      if (gold) fwBurst(x, y, blast.r * 0.7, { type: 'ring', color: '#ffffff' });
      Sfx.nyBoom(gold ? 0.95 : 0.45); if (gold) Sfx.nyCrackle();
      shake = Math.max(shake, gold ? 10 : 5);
      fwBlast(p.owner, x, y, blast, p.el);
    } else if (blast) {
      nova(p.owner, x, y, { radius: blast.r, dmg: blast.dmg, knock: blast.knock, lift: blast.lift != null ? blast.lift : 0.5 }, p.el);
      if (p.el === 'earth') fx.chunks(x, y, '#9b7653', 16, 480, 10);
    }
    if (mv.zone) addZone(p.owner, p.el, mv.zone, x, y);
    if (mv.style === 'shard' || mv.style === 'lance') fx.burst(x, y, '#c9f2ff', 10, 200);
    if (mv.style === 'bolt') fx.burst(x, y, '#fff27a', 10, 300, { kind: 'spark' });
    if (mv.style === 'ink') { fx.burst(x, y, '#1a1d4a', 14, 300, { kind: 'drop', add: false }); fx.burst(x, y, '#7b8bff', 6, 200, { kind: 'drop', add: false }); }
    if (mv.style === 'serpent') { fx.burst(x, y, '#14163a', 16, 280, { kind: 'drop', add: false }); fx.burst(x, y, '#7b8bff', 8, 200, { kind: 'drop', add: false }); }
    if (mv.style === 'gumball') fx.burst(x, y, p.gum || '#ff9ecf', 8, 220, { kind: 'drop', add: false });
    if (MODFX.impact[mv.style]) MODFX.impact[mv.style](p, x, y, fx, ELEMENT_BY_ID[p.el] || NEUTRAL);
  }

  function chainFrom(p, first, mv) {
    let from = first;
    const hit = new Set([first]);
    for (let n = 0; n < mv.chain.n; n++) {
      const fc = from.center();
      let best = null, bd = mv.chain.r;
      for (const t of opponents(p.owner)) {
        if (hit.has(t) || !t.alive || blocked(t)) continue;
        const c = t.center(), d = dist(fc.x, fc.y, c.x, c.y);
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) break;
      hit.add(best);
      const c = best.center();
      fx.arc(fc.x, fc.y, c.x, c.y, '#a77bff', 0.3);
      applyHit(p.owner, best, { mv, el: p.el, dmg: mv.dmg * mv.chain.mul, knock: mv.knock, lift: mv.lift, dirX: Math.sign(c.x - fc.x) || 1, dirY: 0, idx: P.NECK, px: c.x, py: c.y });
      from = best;
    }
  }

  function emitTrail(p) { return withTint(p.el, () => emitTrailRaw(p)); }
  function emitTrailRaw(p) {
    const r = Math.random();
    if (MODFX.emit[p.mv.style]) { MODFX.emit[p.mv.style](p, fx, r, ELEMENT_BY_ID[p.el] || NEUTRAL); return; }
    switch (p.mv.style) {
      case 'glitch': if (r < 0.9) fx.add({ kind: 'pixel', x: (p.gx ?? p.x) + rand(-10, 10), y: (p.gy ?? p.y) + rand(-10, 10), color: pick(['#ff4fe1', '#19d3ff', '#ffffff']), size: rand(3, 7), life: rand(0.15, 0.3), add: false }); break;
      case 'dragonfire': for (let i = 0; i < 2; i++) fx.add({ kind: 'ember', x: p.x + rand(-8, 8), y: p.y + rand(-8, 8), vx: p.vx * 0.15 + rand(-40, 40), vy: rand(-90, -20), color: pick(['#ffcf5a', '#ff8a3d', '#ff5a1f']), size: rand(7, 12), life: rand(0.25, 0.4), drag: 2 }); break;
      case 'fireball': if (r < 0.8) fx.add({ x: p.x, y: p.y, vx: rand(-30, 30), vy: rand(-60, 0), color: pick(['#ffb347', '#ff6a2a', '#ffd76a']), size: rand(6, 11), life: rand(0.25, 0.45) }); break;
      case 'shard': case 'lance': if (r < 0.4) fx.add({ x: p.x, y: p.y, vx: rand(-20, 20), vy: rand(-20, 20), color: '#c9f2ff', size: rand(3, 5), life: 0.4 }); break;
      case 'voidorb': if (r < 0.7) fx.add({ x: p.x, y: p.y, vx: rand(-40, 40), vy: rand(-40, 40), color: pick(['#c08bff', '#6a35d0']), size: rand(5, 10), life: 0.45 }); break;
      case 'bolt': if (r < 0.6) fx.add({ kind: 'spark', x: p.x, y: p.y, vx: rand(-300, 300), vy: rand(-300, 300), color: '#fff27a', size: 4, life: 0.15 }); break;
      case 'cyclone': if (r < 0.9) { const a = rand(0, TAU); fx.add({ x: p.x + Math.cos(a) * 40, y: p.y + rand(-60, 50), vx: -Math.sin(a) * 200, vy: -rand(80, 200), color: '#e6fff7', size: rand(3, 6), life: 0.35 }); } break;
      case 'spit': if (r < 0.5) fx.add({ kind: 'drop', x: p.x, y: p.y, vx: rand(-30, 30), vy: rand(-20, 20), g: 900, color: pick(['#a6e35b', '#6fbf2e']), size: rand(2, 4), life: 0.45, add: false }); break;
      case 'star': if (r < 0.6) fx.add({ kind: 'star', x: p.x, y: p.y, vx: rand(-30, 30), vy: rand(-30, 30), color: pick(['#ff8ad8', '#ffd6f2']), size: rand(4, 7), vr: rand(-6, 6), life: 0.4, add: true }); break;
      case 'saw': if (r < 0.4) fx.add({ kind: 'spark', x: p.x, y: p.y + 14, vx: rand(-260, 260), vy: -rand(60, 260), color: '#ffe3a6', size: 3, life: 0.2 }); break;
      case 'seed': if (r < 0.2) fx.add({ kind: 'leaf', x: p.x, y: p.y, vx: rand(-40, 40), vy: rand(-40, 10), g: 200, vr: rand(-8, 8), color: '#9ae66e', size: 4, life: 0.7, add: false }); break;
      case 'serpent': if (r < 0.4) fx.add({ kind: 'drop', x: p.x + rand(-6, 6), y: p.y + rand(-6, 6), vx: rand(-20, 20), vy: rand(0, 40), g: 900, color: pick(['#14163a', '#2b2f6e', '#7b8bff']), size: rand(2.5, 5), life: 0.5, add: false }); break;
      case 'ink': if (r < 0.55) fx.add({ kind: 'drop', x: p.x, y: p.y, vx: rand(-30, 30), vy: rand(-10, 30), g: 900, color: pick(['#14163a', '#2b2f6e']), size: rand(3, 6), life: 0.5, add: false }); break;
      case 'gumball': if (r < 0.15) fx.add({ kind: 'star', x: p.x, y: p.y, vx: rand(-20, 20), vy: rand(-20, 20), color: '#ffffff', size: 3, vr: 4, life: 0.25, add: true }); break;
      case 'boulder': case 'rock': if (r < 0.25) fx.add({ kind: 'smoke', x: p.x, y: p.y, vy: -10, color: '#b08a66', size: 7, life: 0.4, add: false }); break;
      default: break;
    }
  }

  /* ----------------------------------------------- waves, zones, strikes */
  function updateWaves(dt) {
    for (const w of waves) {
      w.life -= dt;
      w.x += w.dir * w.mv.speed * dt;
      for (const t of opponents(w.owner)) {
        if (w.hitSet.has(t) || blocked(t) || !t.alive) continue;
        const c = t.center();
        if (Math.abs(c.x - w.x) < 40 && t.root.y > w.y - w.h - 40 && t.root.y < w.y + 30) {
          w.hitSet.add(t);
          applyHit(w.owner, t, { mv: w.mv, el: w.el, dmg: w.mv.dmg, knock: w.mv.knock, lift: w.mv.lift, dirX: w.dir, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y });
        }
      }
      if (w.el === 'water') {
        waveSim(w, dt);
        const ph = 1 - w.life / w.max;
        // spray only once the lip is pitching over: droplets thrown forward that arc and fall
        if (ph > 0.5 && w.lip && Math.random() < 0.45) fx.add({ kind: 'drop', x: w.x + w.dir * (40 + w.lip.x * 0.6), y: w.y - w.h * rand(0.35, 0.7) * (1.2 - ph), vx: w.dir * rand(140, 300), vy: -rand(120, 300), g: 1500, color: pick(['#9fd8ff', '#c9ecff', '#5aaee6']), size: rand(1.5, 3), life: 0.5, add: false });
      }
      if (w.el !== 'water' && Math.random() < 0.6) fx.add({ kind: 'chunk', x: w.x, y: w.y, vx: rand(-60, 60), vy: -rand(200, 450), g: 1600, color: pick(['#9b7653', '#c4a07a']), size: rand(3, 7), life: 0.6, vr: rand(-10, 10), add: false });
    }
    waves = waves.filter(w => w.life > 0);
  }

  function zoneForce(x, y, f) {
    let ox = 0, oy = 0;
    for (const z of zones) {
      if (!(z.style === 'rift' || (z.style === 'aura' && z.pull)) || (f && f.team === z.team)) continue;
      const dx = z.x - x, dy = z.y - y, d = Math.hypot(dx, dy);
      if (d < z.r * 1.25 && d > 6) {
        const k = z.pull * (1 - d / (z.r * 1.25));
        ox += (dx / d) * k; oy += (dy / d) * k - 900 * (1 - d / (z.r * 1.25));
      }
    }
    return { x: ox, y: oy };
  }

  function updateZones(dt) {
    for (const z of zones) {
      fx.tint = modTint(z.el);
      z.t += dt;
      if (z.isl) { z.x = z.isl.x + z.ox; z.y = z.isl.top; }
      z.tickT -= dt;
      const tick = z.tickT <= 0;
      if (tick) z.tickT = 0.25;
      for (const t of opponents(z.owner)) {
        if (!t.alive || blocked(t)) continue;
        const c = t.center();
        const inside = z.style === 'thorns' || z.style === 'quicksand' ? Math.abs(t.root.x - z.x) < z.r && Math.abs(t.root.y - z.y) < 40 : dist(c.x, c.y, z.x, z.y) < z.r;
        if (!inside) continue;
        if (z.style === 'quicksand' && t.mode === 'active' && t.root.grounded) { t.root.vx *= 0.6; t.root.vx += Math.sign(z.x - t.root.x) * 60 * dt * 10; }
        if (z.style === 'antigrav') {
          if (t.mode === 'active') { t.root.vy = Math.min(lerp(t.root.vy, -260, 0.25), t.root.vy); t.root.vx *= 0.9; t.root.grounded = false; t.root.plat = null; t.knockT = Math.max(t.knockT, 0.2); }
          else t.impulse(P.PELVIS, 0, -60, 0.3);
        }
        if (tick) applyHit(z.owner, t, { mv: z.fx || null, el: z.el, dmg: z.dps * 0.25, knock: z.style === 'rift' || z.style === 'antigrav' ? 0 : 60, lift: 0, dirX: 0, dirY: 1, idx: P.PELVIS, px: c.x, py: c.y, quiet: true, zoneRoot: z.root });
      }
      if (z.style === 'antigrav' && Math.random() < 0.8) fx.add({ x: z.x + rand(-z.r, z.r) * 0.8, y: z.y + rand(0, z.r) * 0.8, vy: -rand(120, 260), color: pick(['#b9a6ff', '#e4dcff']), size: rand(3, 6), life: 0.6 });
      if (z.style === 'quicksand') {
        if (!z.opened) { z.opened = true; for (let i = 0; i < 26; i++) { const a = rand(-0.3, Math.PI + 0.3); fx.add({ kind: 'smoke', x: z.x + Math.cos(a) * z.r * 0.6, y: z.y - 4, vx: Math.cos(a) * rand(60, 160), vy: -rand(30, 90), color: pick(['#d9b56a', '#c2902f']), size: rand(10, 18), life: rand(0.4, 0.7), add: false }); } Sfx.rumble(); }
        if (Math.random() < 0.9) { const side = Math.random() < 0.5 ? -1 : 1, d = rand(0.6, 1) * z.r; fx.add({ x: z.x + side * d, y: z.y - rand(0, 4), vx: -side * rand(40, 90), vy: rand(-10, 4), color: pick(['#f2d28b', '#e8c070', '#c2902f']), size: rand(2, 4), life: rand(0.6, 1), drag: 0.5, add: false }); }
      }
      if (z.style === 'aura' && Math.random() < 0.7) { const ZE = ELEMENT_BY_ID[z.el] || NEUTRAL; const a = rand(0, TAU), r = rand(0, z.r) * 0.9; fx.add({ x: z.x + Math.cos(a) * r, y: z.y + Math.sin(a) * r * 0.6, vx: z.pull ? -Math.cos(a) * 160 : 0, vy: -rand(40, 140), color: pick([ZE.color, ZE.deep]), size: rand(3, 7), life: 0.6, add: true }); }
      if (z.style === 'toxic' && Math.random() < 0.5) fx.add({ x: z.x + rand(-z.r, z.r) * 0.7, y: z.y + rand(-z.r, z.r) * 0.4, vy: -rand(20, 60), color: pick(['#a6e35b', '#6fbf2e']), size: rand(4, 8), life: 0.6 });
      if (z.style === 'rift') {
        if (Math.random() < 0.9) {
          const a = rand(0, TAU), r = rand(z.r * 0.4, z.r);
          fx.add({ x: z.x + Math.cos(a) * r, y: z.y + Math.sin(a) * r, vx: -Math.cos(a) * r * 2 - Math.sin(a) * 200, vy: -Math.sin(a) * r * 2 + Math.cos(a) * 200, color: pick(['#c08bff', '#7a4ae0', '#ffffff']), size: rand(3, 7), life: 0.45, drag: 1 });
        }
        for (const pk of pickups) { const d = dist(z.x, z.y, pk.x, pk.y); if (d < z.r && z.team === 'player' && d < 40) collectPickup(pk); }
        if (z.t >= z.dur) { fx.ring(z.x, z.y, '#c08bff', 140, 0.4, 10); fx.burst(z.x, z.y, '#c08bff', 24, 320); }
      }
    }
    for (const z of zones) if (z.t >= z.dur && z.endBlast && !z.blasted) {
      z.blasted = true;
      const B = z.endBlast, ZE = ELEMENT_BY_ID[z.el] || NEUTRAL;
      for (const t of opponents(z.owner)) {
        if (!t.alive || blocked(t)) continue;
        const c = t.center();
        const inside = z.style === 'quicksand' ? Math.abs(t.root.x - z.x) < z.r && Math.abs(t.root.y - z.y) < 60 : dist(c.x, c.y, z.x, z.y) < z.r * 1.15;
        if (!inside) continue;
        applyHit(z.owner, t, { mv: null, el: z.el, dmg: B.dmg, knock: B.knock, lift: B.lift, dirX: B.out ? Math.sign(c.x - z.x) || 1 : 0, dirY: B.out ? Math.sign(c.y - z.y) * 0.4 : -1, idx: P.PELVIS, px: c.x, py: c.y });
      }
      if (z.style === 'quicksand') { geysers.push({ x: z.x, y: z.y, w: z.r * 0.4, t: 0 }); for (let i = 0; i < 40; i++) fx.add({ kind: 'drop', x: z.x + rand(-z.r * 0.6, z.r * 0.6), y: z.y, vx: rand(-120, 120), vy: -rand(500, 1100), g: 1500, color: pick(['#f2d28b', '#c2902f', '#e8c070']), size: rand(3, 7), life: rand(0.6, 1), add: false }); Sfx.rumble(); }
      else { fx.ring(z.x, z.y, ZE.color, z.r * 1.4, 0.5, 14); fx.burst(z.x, z.y, ZE.color, 40, 600); realmFlash = Math.max(realmFlash, 0.2); Sfx.boom(1.3); }
      shake = Math.max(shake, 14);
    }
    fx.tint = null;
    zones = zones.filter(z => z.t < z.dur);
  }

  /* fire pillars, prism walls, geode mines, resonance tags, orbiting stars, rewind history */
  // Tempo's Encore blast: damage scales with the share of notes hit
  function soundBlast(f, mv, pct) {
    const c = f.center();
    for (const t of opponents(f)) {
      if (!t.alive || blocked(t)) continue;
      const tc = t.center();
      // the 15 s minigame pays off against bosses: triple damage to them
      const bossMul = t.kind === 'boss' ? 3 : 1;
      applyHit(f, t, { mv: { shock: 0.6 * pct }, el: 'tempo', dmg: mv.dmg * pct * bossMul, knock: mv.knock * (0.35 + 0.65 * pct), lift: mv.lift, dirX: Math.sign(tc.x - c.x) || 1, dirY: -0.2, idx: P.PELVIS, px: tc.x, py: tc.y });
    }
    for (let i = 0; i < 5; i++) blasts.push({ x: c.x, y: c.y, t: -i * 0.09, done: false });
    for (let i = 0; i < 26; i++) { const a = rand(0, TAU); fx.add({ kind: 'star', x: c.x, y: c.y, vx: Math.cos(a) * rand(300, 700), vy: Math.sin(a) * rand(300, 700), vr: rand(-6, 6), color: pick(['#b9a8ff', '#ff3d9a', '#ffffff']), size: rand(5, 9), life: 0.7, drag: 2, add: true }); }
    shake = Math.max(shake, 10 + pct * 10); realmFlash = Math.max(realmFlash, 0.15 + pct * 0.2);
    Sfx.chord(0.6 + pct * 0.6); Sfx.boom(0.6 + pct * 0.8);
  }
  function endRhythm(pct, owner) {
    rhythmFreeze = false;
    const f = owner || player;
    if (!f || !f.alive) return;
    const mv = ELEMENT_BY_ID.tempo.moves[2];
    f.cds[mv.id] = mv.cd * (f.isPlayer ? pStats.cdMul : f.ai ? f.ai.stats.cdMul : 1);
    soundBlast(f, mv, clamp(pct, 0, 1));
  }

  function payJackpot(sl) {
    const f = sl.owner, c = f.center(), r = sl.reels;
    const counts = {}; for (const x of r) counts[x] = (counts[x] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const sym = top[0], n = top[1];
    const hitAll = (dmg, shock, knock) => { for (const t of opponents(f)) { if (!t.alive || blocked(t)) continue; const tc = t.center(); fx.arc(tc.x, tc.y - 260, tc.x, tc.y, '#ffd34d', 0.3); applyHit(f, t, { mv: shock ? { shock } : null, el: 'joker', dmg, knock, lift: 0.5, dirX: Math.sign(tc.x - c.x) || 1, dirY: 0, idx: P.HEAD, px: tc.x, py: tc.y }); } };
    if (n === 3) {
      fx.text(c.x, c.y - 200, 'JACKPOT!', '#ffd34d', 34, { dur: 1.4 });
      if (sym === 'cherry') heal(f, f.maxHp * 0.5);
      else if (sym === 'bell') hitAll(30, 2, 300);
      else if (sym === 'seven') hitAll(60, 0, 900);
      else if (f.isPlayer && run) grantEssence(25, c.x, c.y - 80);
      for (let i = 0; i < 40; i++) fx.add({ kind: 'star', x: c.x, y: c.y - 120, vx: rand(-500, 500), vy: -rand(200, 700), g: 900, vr: rand(-8, 8), color: pick(['#ffd34d', '#ff5c8a', '#ffffff']), size: rand(5, 9), life: 1, add: true });
      realmFlash = Math.max(realmFlash, 0.3); shake = Math.max(shake, 14); Sfx.unlock();
    } else if (n === 2) {
      fx.text(c.x, c.y - 200, 'TWO OF A KIND', '#ff5c8a', 24, { dur: 1.1 });
      if (sym === 'cherry') heal(f, f.maxHp * 0.2);
      else if (sym === 'bell') hitAll(15, 1, 200);
      else if (sym === 'seven') hitAll(30, 0, 520);
      else if (f.isPlayer && run) grantEssence(8, c.x, c.y - 80);
      Sfx.pickup();
    } else {
      fx.text(c.x, c.y - 200, 'NO LUCK', '#a4abbf', 20, { dur: 1 });
      nova(f, c.x, c.y, { radius: 160, dmg: 12, knock: 420, lift: 0.4 }, 'joker');
    }
  }

  function updateNewPowers(dt) {
    for (const gz of geysers) gz.t += dt;
    geysers = geysers.filter(gz => gz.t < 0.8);
    for (const sl of slots) {
      sl.t += dt;
      const f = sl.owner;
      if (f.alive) { const c = f.center(); sl.x = c.x; sl.y = c.y - (sl.kind === 'slot' ? 150 : 110); }
      if (sl.kind === 'slot' && !sl.paid && sl.t > 1.5) { sl.paid = true; payJackpot(sl); }
      if (sl.kind === 'slot' && sl.t > 0.3 && sl.t < 1.5 && Math.random() < dt * 14) Sfx.click();
    }
    slots = slots.filter(sl => sl.t < (sl.kind === 'slot' ? 2.4 : 1.2));
    for (const pd of pads) {
      pd.t += dt; pd.squish = Math.max(0, pd.squish - dt * 4);
      pd.x = pd.isl.x + pd.ox; pd.y = pd.isl.top;
      const all = player ? enemies.concat([player]) : enemies;
      for (const t of all) {
        if (!t.alive || t.gone || t.decor || (pd.cool.get(t) || 0) > pd.t) continue;
        if (Math.abs(t.root.x - pd.x) > 44 || Math.abs(t.root.y - pd.y) > 12 || t.root.vy < -100) continue;
        pd.cool.set(t, pd.t + 0.5); pd.squish = 1; pd.hitT = pd.t;
        const foe = t.team !== pd.owner.team;
        if (foe && blocked(t)) continue;
        if (t.mode === 'active') { t.root.vy = -pd.mv.launch * (foe ? 1 : 0.85); t.root.grounded = false; t.root.plat = null; if (foe) t.knockT = Math.max(t.knockT || 0, 0.6); }
        else t.impulse(P.PELVIS, 0, -pd.mv.launch * 0.8, 1);
        if (foe) { const c = t.center(); applyHit(pd.owner, t, { mv: null, el: 'slime', dmg: pd.mv.dmg, knock: 0, lift: 0, dirX: 0, dirY: -1, idx: P.PELVIS, px: c.x, py: c.y, quiet: true }); }
        fx.burst(pd.x, pd.y - 8, '#8dfc9a', 10, 260, { kind: 'drop', add: false });
        Sfx.jump();
      }
    }
    pads = pads.filter(pd => pd.t < pd.dur);
    for (const tu of turrets) {
      tu.t += dt; tu.kick = Math.max(0, tu.kick - dt * 6);
      tu.x = tu.isl.x + tu.ox; tu.y = tu.isl.top;
      if (!tu.owner.alive) { tu.t = Math.max(tu.t, tu.dur); continue; }
      const mx = tu.x, my = tu.y - 50;
      let best = null, bd = 1000;
      for (const t of opponents(tu.owner)) {
        if (!t.alive || t.decor || t.gone || blocked(t)) continue;
        const c = t.center(), d = dist(mx, my, c.x, c.y);
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) continue;
      const c = best.center(), sm = tu.sm, fl = bd / sm.speed;
      const want = Math.atan2(c.y - my - 0.5 * (sm.grav || 0) * fl * fl, c.x - mx);
      tu.aim += Math.atan2(Math.sin(want - tu.aim), Math.cos(want - tu.aim)) * Math.min(1, dt * 12);
      if (tu.t >= tu.next && tu.t < tu.dur) {
        tu.next = tu.t + tu.mv.rate; tu.kick = 1;
        const x = mx + Math.cos(tu.aim) * 20, y = my + Math.sin(tu.aim) * 20;
        projectiles.push({ owner: tu.owner, team: tu.team, mv: sm, el: tu.el, x, y, px: x, py: y, vx: Math.cos(tu.aim) * sm.speed, vy: Math.sin(tu.aim) * sm.speed, r: sm.radius, life: sm.life || 1.4, hitSet: new Set(), tickT: new Map(), rot: rand(0, 6), trail: [], age: 0, bounces: 0, suit: -1 });
        if (Math.random() < 0.5) Sfx.click();
      }
    }
    turrets = turrets.filter(tu => tu.t < tu.dur);
    for (const g of grasps) {
      g.t += dt;
      const t = g.target;
      if (t.alive && t.mode === 'active' && g.t < g.dur) { t.root.vx *= 0.5; t.status.root = Math.max(t.status.root, 0.1); }
    }
    grasps = grasps.filter(g => g.t < g.dur + 0.3);
    for (const b of blasts) { b.t += dt; if (!b.done && b.t >= 0) { b.done = true; fx.ring(b.x, b.y, b.col || pick(['#b9a8ff', '#ff3d9a']), 260 + Math.random() * 380, 0.55, 10); } }
    blasts = blasts.filter(b => !b.done);
    for (const l of lavas) {
      l.t += dt; l.tick -= dt;
      const isl = l.isl;
      if (Math.random() < dt * 30) fx.add({ kind: 'ember', x: rand(isl.left + 10, isl.right - 10), y: isl.top - 4, vx: rand(-20, 20), vy: -rand(120, 320), color: pick(['#ff8a4c', '#ffb347', '#ff5a1f']), size: rand(4, 8), life: rand(0.3, 0.6), drag: 2 });
      if (l.tick > 0) continue;
      l.tick = 0.35;
      for (const t of opponents(l.owner)) {
        if (!t.alive || blocked(t) || t.root.x < isl.left - 10 || t.root.x > isl.right + 10 || Math.abs(t.root.y - isl.top) > 14) continue;
        const c = t.center();
        applyHit(l.owner, t, { mv: { burn: l.mv.burn }, el: l.el, dmg: l.mv.dps * 0.35, knock: l.mv.knock, lift: l.mv.lift, dirX: rand(-0.3, 0.3), dirY: -1, idx: P.PELVIS, px: c.x, py: c.y, quiet: true });
      }
    }
    lavas = lavas.filter(l => l.t < l.dur);
    for (const k of coils) {
      k.t += dt; k.zap -= dt;
      k.x = k.isl.x + k.ox; k.y = k.isl.top;
      if (k.zap > 0) continue;
      k.zap = k.mv.rate;
      const top = { x: k.x, y: k.y - 70 };
      const t = opponents(k.owner).filter(e => e.alive && !blocked(e) && dist(e.center().x, e.center().y, top.x, top.y) < k.mv.range).sort((a, b) => dist(a.center().x, a.center().y, top.x, top.y) - dist(b.center().x, b.center().y, top.x, top.y))[0];
      if (!t) continue;
      const c = t.center();
      fx.arc(top.x, top.y, c.x, c.y, '#7affea', 0.18); fx.arc(top.x, top.y, c.x, c.y, '#ffffff', 0.1);
      applyHit(k.owner, t, { mv: k.mv, el: k.el, dmg: k.mv.dmg, knock: k.mv.knock, lift: k.mv.lift, dirX: Math.sign(c.x - k.x) || 1, dirY: 0, idx: P.NECK, px: c.x, py: c.y });
      Sfx.zap();
    }
    coils = coils.filter(k => k.t < k.dur);
    for (const L of links) { L.t -= dt; L.foes = L.foes.filter(e => e.alive && !e.gone); }
    const live = links.filter(L => L.t > 0 && L.foes.length > 1);
    for (const L of links) if (!live.includes(L)) for (const e of L.foes) if (!live.some(M => M.foes.includes(e))) e.link = false;
    links = live;
    for (const pn of pianos) {
      pn.t += dt;
      if (pn.landed) {
        for (const d of pn.debris || []) {
          d.vy += 2600 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.vr * dt;
          if (!d.bounced && pn.ground != null && d.vy > 0 && d.y >= pn.ground - 8 && Math.abs(d.x - pn.x) < 400) { d.bounced = true; d.y = pn.ground - 8; d.vy *= -0.35; d.vx *= 0.6; d.vr *= 0.5; }
        }
        continue;
      }
      pn.vy += 3400 * dt; pn.y += pn.vy * dt;
      let hit = null;
      for (const t of opponents(pn.owner)) { if (!t.alive || blocked(t)) continue; const h = t.pts[P.HEAD]; if (Math.abs(h.x - pn.x) < pn.mv.radius * 0.8 && pn.y > h.y - 10 && pn.y < h.y + 80) { hit = t; break; } }
      if (hit || (pn.ground != null && pn.y >= pn.ground)) {
        pn.landed = true; pn.t = 0;
        if (pn.ground != null && !hit) pn.y = pn.ground;
        for (const t of opponents(pn.owner)) {
          if (!t.alive || blocked(t)) continue;
          const c = t.center();
          if (Math.abs(c.x - pn.x) > pn.mv.radius + 30 * t.s || c.y < pn.y - 220 || c.y > pn.y + 60) continue;
          applyHit(pn.owner, t, { mv: pn.mv, el: pn.el, dmg: pn.mv.dmg, knock: pn.mv.knock, lift: pn.mv.lift, dirX: Math.sign(c.x - pn.x) || 1, dirY: 0.3, idx: P.HEAD, px: c.x, py: c.y });
        }
        // burst apart: every part flies off on its own, lighter parts further
        pn.debris = PIANO_PARTS.map(part => {
          const ox = part.cx * PIANO_SCALE, oy = part.cy * PIANO_SCALE;
          const dir = Math.sign(ox) || (Math.random() < 0.5 ? -1 : 1);
          return { part, x: pn.x + ox, y: pn.y + oy, vx: (dir * rand(140, 360) + ox * 2.2) * part.w, vy: -rand(380, 760) * part.w, rot: pn.rot, vr: rand(-9, 9) * part.w, bounced: false };
        });
        for (let k = 0; k < 14; k++) fx.add({ kind: 'chunk', x: pn.x - 100 + rand(-10, 10), y: pn.y - 55, vx: rand(-320, 120), vy: -rand(250, 600), g: 1500, vr: rand(-12, 12), color: k % 3 ? '#f6f2e8' : '#0b0a10', size: rand(3, 5), life: rand(0.6, 1), add: false });
        fx.chunks(pn.x, pn.y - 30, '#1c1a22', 12, 420, 7);
        for (let i = 0; i < 10; i++) fx.add({ kind: 'star', x: pn.x + rand(-60, 60), y: pn.y - rand(20, 80), vx: rand(-200, 200), vy: -rand(200, 500), g: 900, vr: rand(-8, 8), color: pick(['#b9a8ff', '#ff3d9a', '#ffffff']), size: rand(5, 8), life: 0.8, add: true });
        shake = Math.max(shake, 16); Sfx.chord(1); Sfx.boom(1.1);
      }
    }
    pianos = pianos.filter(pn => (pn.landed ? pn.t < 1.6 : pn.y < view.y0 + view.h + 300));
  }

  function updateSpecials(dt) {
    updateNewPowers(dt);
    updateGlitch(dt);
    for (const e of eruptions) {
      e.t -= dt;
      e.x = e.isl.x + e.ox; e.y = e.isl.top;
      if (e.t > 0 || e.done) continue;
      e.done = true;
      const mv = e.mv;
      for (let i = 0; i < 22; i++) fx.add({ kind: 'ember', x: e.x + rand(-mv.radius * 0.5, mv.radius * 0.5), y: e.y - rand(0, 30), vx: rand(-40, 40), vy: -rand(400, 900), color: pick(['#ff6a2a', '#ff8a3d', '#ffb347']), size: rand(9, 15), life: rand(0.35, 0.6), drag: 2.5 });
      fx.add({ kind: 'beam', x: e.x, y: e.y, color: '#ff8a3d', size: mv.radius * 0.7, life: 0.35 });
      fx.chunks(e.x, e.y, '#5c3b37', 6, 420, 7);
      for (const t of opponents(e.owner)) {
        if (!t.alive || blocked(t)) continue;
        // The visible flame beam spans from the top of the playfield to the ground.
        // Test the actual ragdoll points against that full column instead of testing
        // only the fighter's feet/root (which made the upper pillar look harmless).
        const withinPillar = t.pts.some(p =>
          Math.abs(p.x - e.x) <= mv.radius + 10 * t.s &&
          p.y >= -200 - 12 * t.s && p.y <= e.y + 30
        );
        if (!withinPillar) continue;
        const c = t.center();
        applyHit(e.owner, t, { mv, el: e.el, dmg: mv.dmg, knock: mv.knock, lift: mv.lift, dirX: Math.sign(t.root.x - e.owner.root.x) || 1, dirY: -1, idx: P.PELVIS, px: c.x, py: c.y });
      }
      shake = Math.max(shake, 6); Sfx.boom(0.4);
    }
    eruptions = eruptions.filter(e => !e.done || e.t > -0.4);

    for (const w of walls) {
      w.t += dt;
      if (w.isl) { const h = w.bottom - w.top; w.x = w.isl.x + w.ox; w.bottom = w.isl.top; w.top = w.bottom - h; }
      for (const t of opponents(w.owner)) {
        if (!t.alive || t.mode !== 'active') continue;
        if (Math.abs(t.root.x - w.x) < 22 && t.root.y > w.top && t.root.y < w.bottom + 4) {
          const side = Math.sign(t.root.x - w.x) || Math.sign(w.x - w.owner.root.x) || 1;
          t.root.x = w.x + side * 23; t.root.vx = side * Math.max(Math.abs(t.root.vx), 160);
        }
      }
    }
    walls = walls.filter(w => w.t < w.dur);

    for (const m of mines) {
      m.t += dt;
      m.x = m.isl.x + m.ox; m.y = m.isl.top;
      if (m.t < m.arm || m.done) continue;
      const near = opponents(m.owner).some(t => t.alive && !blocked(t) && dist(t.root.x, t.root.y - 30, m.x, m.y - 12) < 80);
      if (near || m.t > m.mv.dur) {
        m.done = true;
        if (near) nova(m.owner, m.x, m.y - 16, { radius: m.mv.radius, dmg: m.mv.dmg, knock: m.mv.knock, lift: m.mv.lift }, m.el);
        else fx.burst(m.x, m.y - 10, '#9ff0e8', 8, 140, { kind: 'shard' });
      }
    }
    mines = mines.filter(m => !m.done);

    for (const r of resonances) {
      r.t -= dt;
      if (r.t > 0 || r.done) continue;
      r.done = true;
      const t = r.target;
      if (!t.alive) continue;
      const c = t.center();
      applyHit(r.owner, t, { mv: r.mv, el: r.el, dmg: r.mv.dmg, knock: r.mv.knock, lift: r.mv.lift, dirX: Math.sign(c.x - r.owner.root.x) || 1, dirY: -1, idx: P.NECK, px: c.x, py: c.y });
      t.status.shock = Math.max(t.status.shock, r.mv.shock);
      for (let i = 0; i < 3; i++) fx.add({ kind: 'ring', x: c.x, y: c.y, color: '#ffc6a8', size: 40 + i * 28, life: 0.25 + i * 0.08, width: 5 });
      fx.burst(c.x, c.y, '#ffe1cf', 14, 300, { kind: 'spark' });
      Sfx.zap();
    }
    resonances = resonances.filter(r => !r.done);

    for (const d of dragons) {
      d.t += dt;
      const u = d.t / d.mv.dur;
      const hx = d.x0 + d.dir * d.span * u;
      const hy = d.y0 + Math.sin(d.t * 4.2) * 85 + Math.sin(d.t * 1.7 + 1) * 35;
      d.path.unshift({ x: hx, y: hy });
      if (d.path.length > 260) d.path.pop();
      d.segs = dragonSegments(d.path, 26, 30);
      for (let i = 0; i < d.segs.length; i += 2) {
        const sg = d.segs[i];
        if (Math.random() < 0.03) fx.add({ kind: 'ember', x: sg.x + rand(-10, 10), y: sg.y + rand(-10, 10), vx: rand(-30, 30), vy: -rand(40, 120), color: pick(['#ffcf5a', '#ff8a3d']), size: rand(5, 9), life: rand(0.3, 0.5), drag: 1.5 });
      }
      for (const t of opponents(d.owner)) {
        if (!t.alive || blocked(t)) continue;
        const tc = t.center();
        if (time - (d.hit.get(t) || -9) < 0.6) continue;
        const hd = d.segs[0], jx = hd.x + Math.cos(hd.a) * 160, jy = hd.y + Math.sin(hd.a) * 160;
        if (!d.segs.some((sg, i) => i % 2 === 0 && dist(sg.x, sg.y, tc.x, tc.y) < 46 * t.s + sg.r) && dist(jx, jy, tc.x, tc.y) > 70) continue;
        d.hit.set(t, time);
        applyHit(d.owner, t, { mv: d.mv, el: d.el, dmg: d.mv.dmg, knock: d.mv.knock, lift: d.mv.lift, dirX: d.dir, dirY: -1, idx: P.PELVIS, px: tc.x, py: tc.y });
        fx.burst(tc.x, tc.y, '#ffcf5a', 14, 320, { kind: 'flame', size: 9 });
      }
    }
    dragons = dragons.filter(d => d.t < d.mv.dur + 0.6);
    updateSanta(dt);
    updateFireworks(dt);

    const fighters = player ? enemies.concat([player]) : enemies;
    for (const f of fighters) {
      if (f.orbit) {
        const o = f.orbit;
        o.t -= dt; o.a += dt * 4.2;
        if (o.t <= 0 || !f.alive) { f.orbit = null; continue; }
        const c = f.center();
        for (let k = 0; k < o.mv.n; k++) {
          const a = o.a + k * TAU / o.mv.n, sx = c.x + Math.cos(a) * o.mv.orbitR, sy = c.y + Math.sin(a) * o.mv.orbitR * 0.8;
          if (Math.random() < 0.35) fx.add({ kind: 'star', x: sx, y: sy, vx: -Math.sin(a) * 60, vy: Math.cos(a) * 60, color: pick(['#ff8ad8', '#ffd6f2']), size: rand(3, 5), vr: 5, life: 0.3 });
          for (const t of opponents(f)) {
            if (!t.alive || blocked(t)) continue;
            const tc = t.center();
            if (dist(sx, sy, tc.x, tc.y) > 34 * t.s + 12) continue;
            if (time - (o.hit.get(t) || -9) < o.mv.tick) continue;
            o.hit.set(t, time);
            applyHit(f, t, { mv: o.mv, el: o.el, dmg: o.mv.dmg, knock: o.mv.knock, lift: o.mv.lift, dirX: Math.sign(tc.x - c.x) || 1, dirY: 0, idx: P.PELVIS, px: sx, py: sy });
            fx.burst(sx, sy, '#ffd6f2', 6, 200, { kind: 'star', size: 5, vr: 6 });
          }
        }
      }
      if (f.isPlayer && f.alive && f.mode === 'active' && f.root.grounded) {
        f.hist = f.hist || [];
        const last = f.hist[f.hist.length - 1];
        if (!last || time - last.t > 0.1) { f.hist.push({ t: time, x: f.root.x, y: f.root.y }); if (f.hist.length > 40) f.hist.shift(); }
      }
    }
  }

  // body segments placed at fixed spacing along the head's recent path
  function dragonSegments(path, n, gap) {
    const out = [];
    if (!path.length) return out;
    let acc = 0, idx = 0, prev = path[0];
    out.push({ x: prev.x, y: prev.y, a: 0, r: 40 });
    for (let i = 1; i < path.length && out.length < n; i++) {
      const q = path[i], l = dist(prev.x, prev.y, q.x, q.y);
      acc += l;
      while (acc >= gap && out.length < n) {
        acc -= gap; idx = out.length;
        const k = 1 - acc / Math.max(l, 1e-3);
        const x = lerp(prev.x, q.x, k), y = lerp(prev.y, q.y, k);
        const back = out[out.length - 1];
        out.push({ x, y, a: Math.atan2(back.y - y, back.x - x), r: 40 * (1 - idx / n * 0.72) });
      }
      prev = q;
    }
    out[0].a = out.length > 1 ? Math.atan2(out[0].y - out[1].y, out[0].x - out[1].x) : 0;
    return out;
  }

  // the summoned dragon: a smooth obsidian serpent with a molten belly and seams, swept spines
  // trailing fire, beating wings and an angular horned head breathing a jet of flame. No outlines.
  function drawDragon(c, d) {
    const segs = d.segs || [];
    if (segs.length < 4) return;
    const n = segs.length;
    const alpha = Math.min(1, d.t * 4) * clamp((d.mv.dur + 0.6 - d.t) / 0.6, 0, 1);
    const width = i => {
      const u = i / (n - 1);
      return 34 * (i === 0 ? 0.5 : i === 1 ? 0.62 : u < 0.14 ? 0.7 + u * 2.1 : 1 - Math.pow((u - 0.14) / 0.86, 1.15) * 0.9);
    };
    // which side of the spine faces up (spines go on top, belly underneath)
    const up = sg => (Math.cos(sg.a) >= 0 ? 1 : -1);
    const edge = (i, side, k = 1) => { const sg = segs[i], s2 = side * up(sg) * width(i) * k; return { x: sg.x - Math.sin(sg.a) * s2, y: sg.y + Math.cos(sg.a) * s2 }; };
    const ribbon = (k, offs = 0) => {
      const top = [], bot = [];
      for (let i = 0; i < n; i++) {
        const sg = segs[i], o = offs * width(i) * up(sg);
        const nx = -Math.sin(sg.a), ny = Math.cos(sg.a), w = width(i) * k * (k < 1 ? Math.min(1, i / 3) : 1);   // belly stripes taper into the neck
        top.push({ x: sg.x + nx * (o - w * up(sg)), y: sg.y + ny * (o - w * up(sg)) });
        bot.push({ x: sg.x + nx * (o + w * up(sg)), y: sg.y + ny * (o + w * up(sg)) });
      }
      const pts = top.concat(bot.reverse());
      c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) { const p0 = pts[i - 1], p1 = pts[i]; c.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2); }
      c.closePath();
    };
    c.save();
    c.globalAlpha = alpha;
    // heat glow on the ground and around the body
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i += 4) Glow.draw(c, '#ff4a12', segs[i].x, segs[i].y, width(i) * 3.2, 0.16);
    c.globalCompositeOperation = 'source-over';

    // far wing (behind the body)
    const wi = Math.min(3, n - 1), ws = segs[wi];
    const flap = Math.sin(d.t * 9);
    const wing = (sideK, shade) => {
      // bat wing: finger bones fanning back from the shoulder, scalloped membrane between them
      const sx = ws.x, sy = ws.y, back = ws.a + Math.PI, lift = up(ws);
      const span = 180 * sideK, ang = back + lift * (1.3 + flap * 0.5);
      const fingers = [[0, 1], [-0.42, 0.86], [-0.8, 0.7], [-1.12, 0.56]].map(([da, l]) => ({ x: sx + Math.cos(ang + da * lift) * span * l, y: sy + Math.sin(ang + da * lift) * span * l }));
      const tail = { x: sx + Math.cos(back) * 120, y: sy + Math.sin(back) * 120 };
      const pts = fingers.concat([tail]);
      c.fillStyle = shade;
      c.beginPath(); c.moveTo(sx, sy); c.lineTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1], p1 = pts[i], mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2;
        c.quadraticCurveTo(lerp(mx, sx, 0.3), lerp(my, sy, 0.3), p1.x, p1.y);
      }
      c.closePath(); c.fill();
      // bones, with a molten glow along the leading one
      c.fillStyle = '#120404';
      for (const f of fingers) {
        const dx = f.x - sx, dy = f.y - sy, l = Math.hypot(dx, dy) || 1, nx = -dy / l * 3, ny = dx / l * 3;
        c.beginPath(); c.moveTo(sx + nx, sy + ny); c.lineTo(f.x, f.y); c.lineTo(sx - nx, sy - ny); c.closePath(); c.fill();
      }
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = 'rgba(255, 110, 40, 0.5)'; c.lineWidth = 2.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(sx, sy); c.lineTo(fingers[0].x, fingers[0].y); c.stroke();
      c.globalCompositeOperation = 'source-over';
    };
    wing(0.85, '#1c0707');

    // body: obsidian ribbon, darker underside shading, molten belly stripe
    ribbon(1); c.fillStyle = '#2a0a09'; c.fill();
    ribbon(0.55, 0.42); c.fillStyle = '#41110d'; c.fill();
    c.globalCompositeOperation = 'lighter';
    ribbon(0.22, 0.62); c.fillStyle = 'rgba(255, 96, 30, 0.75)'; c.fill();
    // molten seams pulsing down the body
    for (let i = 2; i < n - 2; i += 2) {
      const pulse = 0.35 + 0.35 * Math.sin(time * 8 - i * 0.6);
      const a1 = edge(i, -1, 0.75), a2 = edge(i, 1, 0.2), mid = segs[i], fwd = Math.cos(mid.a), fwy = Math.sin(mid.a);
      c.strokeStyle = `rgba(255, 140, 50, ${pulse})`; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(a1.x, a1.y); c.quadraticCurveTo(mid.x - fwd * 8, mid.y - fwy * 8, a2.x, a2.y); c.stroke();
    }
    c.globalCompositeOperation = 'source-over';

    // swept-back dorsal spines with fire licking off the tips
    for (let i = 1; i < n - 3; i++) {
      const sg = segs[i], base = edge(i, -1, 0.85), w = width(i);
      const back = sg.a + Math.PI, out = -up(sg);
      const len = w * (i < 4 ? 1.5 : 1.1), sweep = 0.75;
      const tip = { x: base.x + (Math.cos(back) * Math.sin(sweep) - Math.sin(sg.a) * out * Math.cos(sweep)) * len, y: base.y + (Math.sin(back) * Math.sin(sweep) + Math.cos(sg.a) * out * Math.cos(sweep)) * len };
      const b1 = { x: base.x + Math.cos(sg.a) * w * 0.35, y: base.y + Math.sin(sg.a) * w * 0.35 }, b2 = { x: base.x - Math.cos(sg.a) * w * 0.35, y: base.y - Math.sin(sg.a) * w * 0.35 };
      c.fillStyle = '#1a0606';
      c.beginPath(); c.moveTo(b1.x, b1.y); c.quadraticCurveTo((b1.x + tip.x) / 2, (b1.y + tip.y) / 2, tip.x, tip.y); c.lineTo(b2.x, b2.y); c.closePath(); c.fill();
      if (i % 3 === 0 && Math.random() < 0.2) fx.add({ kind: 'ember', x: tip.x, y: tip.y, vx: Math.cos(back) * 60 + rand(-20, 20), vy: -rand(80, 180), color: pick(['#ff3a0a', '#e0532d', '#ff5a1f']), size: rand(6, 10), life: rand(0.25, 0.45), drag: 2 });
    }
    // tail: a whip of fire
    const tl = segs[n - 1];
    c.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 4; k++) Glow.draw(c, ['#ff3a0a', '#ff6a1f', '#ffa040', '#ffe0a0'][k], tl.x - Math.cos(tl.a) * (8 + k * 10), tl.y - Math.sin(tl.a) * (8 + k * 10) + Math.sin(time * 16 + k) * 5, 16 - k * 3, 0.8);
    c.globalCompositeOperation = 'source-over';
    if (Math.random() < 0.5) fx.add({ kind: 'smoke', x: tl.x, y: tl.y, vx: rand(-20, 20), vy: -rand(20, 50), color: '#2a1414', size: rand(10, 16), life: rand(0.6, 0.9), add: false });

    // near wing (in front of the body)
    wing(1, '#320c0a');

    // head: angular skull, swept horns, blazing slit eye, open jaw with a roaring jet of flame
    const h = segs[0];
    c.translate(h.x, h.y); c.rotate(h.a);
    if (Math.cos(h.a) < 0) c.scale(1, -1);
    c.scale(1.7, 1.7);
    const jaw = 0.28 + Math.abs(Math.sin(time * 7)) * 0.18;
    // horns
    c.fillStyle = '#140505';
    c.beginPath(); c.moveTo(-4, -16); c.quadraticCurveTo(-34, -30, -74, -26); c.quadraticCurveTo(-40, -20, -14, -8); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(8, -18); c.quadraticCurveTo(-18, -44, -56, -52); c.quadraticCurveTo(-24, -34, 0, -8); c.closePath(); c.fill();
    // lower jaw (open)
    c.save(); c.translate(6, 6); c.rotate(jaw);
    c.fillStyle = '#240807';
    c.beginPath(); c.moveTo(-14, -2); c.lineTo(48, 2); c.lineTo(40, 9); c.lineTo(-10, 10); c.closePath(); c.fill();
    c.fillStyle = '#f4e6d0';
    for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(10 + k * 9, 2); c.lineTo(14 + k * 9, -4); c.lineTo(18 + k * 9, 2); c.closePath(); c.fill(); }
    c.restore();
    // mouth glow
    c.globalCompositeOperation = 'lighter';
    Glow.draw(c, '#ff6a1f', 30, 8, 30, 0.9);
    c.globalCompositeOperation = 'source-over';
    // frill: swept plates behind the skull that hide where the neck joins
    c.fillStyle = '#1a0606';
    c.beginPath(); c.moveTo(-14, -16); c.lineTo(-52, -24); c.lineTo(-34, -8); c.lineTo(-58, 0); c.lineTo(-34, 6); c.lineTo(-50, 18); c.lineTo(-12, 14); c.closePath(); c.fill();
    // skull + snout
    c.fillStyle = '#2a0a09';
    c.beginPath(); c.moveTo(-26, -10); c.lineTo(-6, -22); c.lineTo(26, -16); c.lineTo(62, -4); c.lineTo(58, 4); c.lineTo(20, 6); c.lineTo(-20, 14); c.closePath(); c.fill();
    c.fillStyle = '#41110d';
    c.beginPath(); c.moveTo(-6, -22); c.lineTo(26, -16); c.lineTo(50, -8); c.lineTo(18, -10); c.closePath(); c.fill();
    c.fillStyle = '#f4e6d0';
    for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(22 + k * 9, 4); c.lineTo(25 + k * 9, 11); c.lineTo(29 + k * 9, 4); c.closePath(); c.fill(); }
    // blazing slit eye under a heavy brow
    c.fillStyle = '#140505';
    c.beginPath(); c.moveTo(4, -20); c.lineTo(30, -14); c.lineTo(10, -10); c.closePath(); c.fill();
    c.globalCompositeOperation = 'lighter';
    Glow.draw(c, '#ffb020', 16, -9, 12, 1);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#ffe680';
    c.beginPath(); c.moveTo(8, -9); c.lineTo(24, -11); c.lineTo(10, -6); c.closePath(); c.fill();
    c.restore();

    // roaring jet of flame from the jaws
    const fxh = Math.cos(h.a), fyh = Math.sin(h.a), mx = h.x + fxh * 78, my = h.y + fyh * 78;
    c.save(); c.globalAlpha = alpha; c.globalCompositeOperation = 'lighter';
    const L = 170;
    const g = c.createLinearGradient(mx, my, mx + fxh * L, my + fyh * L);
    g.addColorStop(0, 'rgba(255, 230, 150, 0.85)'); g.addColorStop(0.35, 'rgba(255, 120, 40, 0.55)'); g.addColorStop(1, 'rgba(255, 60, 10, 0)');
    c.fillStyle = g;
    const nxh = -fyh, nyh = fxh, spread = 36 + Math.sin(time * 30) * 6;
    c.beginPath(); c.moveTo(mx + nxh * 6, my + nyh * 6); c.lineTo(mx + fxh * L + nxh * spread, my + fyh * L + nyh * spread);
    c.lineTo(mx + fxh * L - nxh * spread, my + fyh * L - nyh * spread); c.lineTo(mx - nxh * 6, my - nyh * 6); c.closePath(); c.fill();
    c.restore();
    for (let k = 0; k < 2; k++) fx.add({ kind: 'ember', x: mx, y: my, vx: fxh * rand(700, 1000) + rand(-80, 80), vy: fyh * rand(700, 1000) + rand(-80, 80), color: pick(['#ffcf5a', '#ff8a3d', '#ff5a1f']), size: rand(8, 13), life: rand(0.18, 0.3), drag: 2 });
  }

  function drawSlotSymbol(c, sym, x, y) {
    if (sym === 'cherry') {
      c.strokeStyle = '#2f8a3a'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 6, y + 3); c.quadraticCurveTo(x - 2, y - 10, x + 6, y - 13); c.moveTo(x + 6, y + 5); c.quadraticCurveTo(x + 5, y - 6, x + 6, y - 13); c.stroke();
      c.fillStyle = '#e0243a'; c.beginPath(); c.arc(x - 6, y + 6, 6, 0, TAU); c.arc(x + 6, y + 8, 6, 0, TAU); c.fill();
    } else if (sym === 'bell') {
      c.fillStyle = '#e8b21a'; c.beginPath(); c.moveTo(x - 11, y + 8); c.quadraticCurveTo(x - 9, y - 12, x, y - 12); c.quadraticCurveTo(x + 9, y - 12, x + 11, y + 8); c.closePath(); c.fill();
      c.fillRect(x - 13, y + 7, 26, 3); c.beginPath(); c.arc(x, y + 12, 3, 0, TAU); c.fill();
    } else if (sym === 'seven') {
      c.fillStyle = '#e0243a'; c.font = '900 28px Rubik, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('7', x, y + 2);
    } else {
      c.fillStyle = '#3fa9ff'; c.beginPath(); c.moveTo(x, y - 12); c.lineTo(x + 10, y - 2); c.lineTo(x, y + 12); c.lineTo(x - 10, y - 2); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.moveTo(x, y - 12); c.lineTo(x - 10, y - 2); c.lineTo(x - 3, y - 2); c.closePath(); c.fill();
    }
  }
  // one clawed shadow hand reaching up out of the ground, leaning in and curling over the foe
  // Slime bounce pad: a jelly dome on a gooey puddle. Pops in with an overshoot,
  // wobbles like a spring when something bounces, bubbles inside, and chevrons
  // above hint at the launch. Blinks for its last second.
  function drawTurret(c, tu) {
    const E = ELEMENT_BY_ID[tu.el] || NEUTRAL;
    const body = E.mod ? E.color : '#ff5fa2', trim = E.mod ? E.deep : '#2fc4b2';
    const life = tu.dur - tu.t;
    let a = Math.min(1, tu.t * 6, life * 3);
    if (life < 1) a *= 0.65 + 0.35 * Math.cos(tu.t * 22);
    const pop = Math.min(1, tu.t * 5), grow = 1 + 1.7 * Math.pow(pop - 1, 3) + 0.7 * Math.pow(pop - 1, 2);
    const sq = 1 - tu.kick * 0.08;
    const x = tu.x, y = tu.y;
    c.save(); c.globalAlpha = a;
    c.translate(x, y); c.scale(grow * (2 - sq), grow * sq);
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(0, 1, 30, 6, 0, 0, TAU); c.fill();
    // stand and body
    c.fillStyle = mixHex(body, '#000000', 0.35); c.fillRect(-20, -8, 40, 8);
    const g = c.createLinearGradient(-18, 0, 18, 0); g.addColorStop(0, mixHex(body, '#000000', 0.2)); g.addColorStop(0.4, body); g.addColorStop(1, mixHex(body, '#000000', 0.3));
    c.fillStyle = g; c.beginPath(); c.moveTo(-16, -8); c.lineTo(-13, -34); c.lineTo(13, -34); c.lineTo(16, -8); c.closePath(); c.fill();
    c.fillStyle = trim; c.fillRect(-15, -36, 30, 5);
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-5, -24, 10, 7);
    c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(0, -15, 2.6, 0, TAU); c.fill();
    // the chute turns toward its target
    c.save(); c.translate(0, -50); c.rotate(tu.aim);
    c.fillStyle = trim; c.fillRect(8, -5, 14 - tu.kick * 4, 10);
    c.restore();
    // glass globe full of gumballs
    c.fillStyle = 'rgba(220,240,255,0.25)'; c.beginPath(); c.arc(0, -50, 17, 0, TAU); c.fill();
    const cols = ['#ff5fa2', '#ffd23f', '#43d9c4', '#9b7bff', '#ff8a3d', '#7be06a'];
    for (let i = 0; i < 9; i++) {
      const bx = Math.cos(i * 2.4) * (i % 3 ? 9 : 4), by = -44 - Math.sin(i * 1.7) * 5 - (i % 2) * 6 + (i % 3 === 0 ? 3 : 0) - tu.kick * 2 * Math.sin(i);
      c.fillStyle = E.mod ? mixHex(cols[i % 6], body, 0.55) : cols[i % 6]; c.beginPath(); c.arc(bx, by, 4, 0, TAU); c.fill();
    }
    c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 2; c.beginPath(); c.arc(0, -50, 17, 0, TAU); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(0, -50, 12, -2.6, -1.7); c.stroke();
    c.fillStyle = trim; c.beginPath(); c.arc(0, -68, 4, Math.PI, 0); c.fill();
    c.restore();
  }
  function drawBouncePad(c, pd) {
    const life = pd.dur - pd.t;
    let a = Math.min(1, pd.t * 6, life * 3);
    if (life < 1.2) a *= 0.65 + 0.35 * Math.cos(pd.t * 22);
    const pop = Math.min(1, pd.t * 5), grow = 1 + 1.7 * Math.pow(pop - 1, 3) + 0.7 * Math.pow(pop - 1, 2);   // ease-out-back
    const since = pd.t - (pd.hitT ?? -9), wob = since < 1.2 ? Math.exp(-since * 6) * Math.cos(since * 24) : 0;
    const idle = Math.sin(time * 3 + pd.ox) * 0.04;
    const x = pd.x, y = pd.y;
    const w = 42 * grow * (1 + wob * 0.22 - idle), h = 32 * grow * (1 - wob * 0.55 + idle * 1.5);
    c.save(); c.globalAlpha = a;
    // soft glow and contact shadow
    c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#3dff8a', x, y - h * 0.4, 90 * grow, 0.32 + Math.max(0, wob) * 0.4); c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(x, y + 1, w + 12, 6, 0, 0, TAU); c.fill();
    // gooey puddle with little blobs oozing out around the base
    c.fillStyle = '#16804a'; c.beginPath(); c.ellipse(x, y - 2, w + 9, 6, 0, 0, TAU); c.fill();
    for (const side of [-1, 1]) for (let i = 0; i < 2; i++) {
      const r = (i ? 4 : 6) * grow * (1 + 0.12 * Math.sin(time * 3 + i + side));
      c.fillStyle = i ? '#2fc06a' : '#1f9e5a';
      c.beginPath(); c.arc(x + side * (w + 4 + i * 10), y - r * 0.7, r, 0, TAU); c.fill();
    }
    // jelly dome
    const g = c.createLinearGradient(0, y - h, 0, y);
    g.addColorStop(0, '#d6ffe0'); g.addColorStop(0.35, '#7cf7a0'); g.addColorStop(0.8, '#2fc06a'); g.addColorStop(1, '#1a8f50');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(x - w, y - 2);
    c.bezierCurveTo(x - w, y - h * 1.25, x + w, y - h * 1.25, x + w, y - 2);
    c.quadraticCurveTo(x, y + 3, x - w, y - 2); c.fill();
    // rising bubbles inside, clipped to the dome
    c.save(); c.clip();
    for (let i = 0; i < 5; i++) {
      const ph = (time * 0.6 + i * 0.37 + pd.ox * 0.01) % 1, bx = x + Math.sin(i * 2.4 + time * 1.3) * w * 0.55, by = y - 2 - ph * h * 1.05;
      c.fillStyle = `rgba(230,255,236,${0.55 * (1 - ph)})`; c.beginPath(); c.arc(bx, by, 2 + (i % 3), 0, TAU); c.fill();
    }
    c.restore();
    // rim light and gloss
    c.strokeStyle = 'rgba(235,255,240,0.75)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x - w * 0.86, y - h * 0.55); c.bezierCurveTo(x - w * 0.6, y - h * 0.98, x + w * 0.6, y - h * 0.98, x + w * 0.86, y - h * 0.55); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.ellipse(x - w * 0.38, y - h * 0.68, w * 0.18, h * 0.12, -0.35, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.arc(x - w * 0.12, y - h * 0.8, 1.8, 0, TAU); c.fill();
    // launch chevrons drifting up
    c.strokeStyle = '#d9ffe2'; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 0; i < 2; i++) {
      const ph = (time * 1.4 + i * 0.5) % 1, cy = y - h - 12 - ph * 30, cw = 11 * grow;
      c.globalAlpha = a * Math.sin(ph * Math.PI) * (0.7 + Math.max(0, wob) * 0.3);
      c.beginPath(); c.moveTo(x - cw, cy + 5); c.lineTo(x, cy - 2); c.lineTo(x + cw, cy + 5); c.stroke();
    }
    c.restore();
  }

  function drawShadowHand(c, bx, gy, side, rise, tm) {
    const h = 74 * rise, sway = Math.sin(tm * 3) * 2.5;
    const wx = bx - side * 7 + sway, wy = gy - h;   // wrist leans in toward the foe
    const grad = c.createLinearGradient(0, gy, 0, wy - 40);
    grad.addColorStop(0, '#07040d'); grad.addColorStop(0.55, '#21173a'); grad.addColorStop(1, '#4a3878');
    c.fillStyle = grad;
    // slim, bony forearm
    c.beginPath();
    c.moveTo(bx - 7, gy + 2);
    c.bezierCurveTo(bx - 6, gy - h * 0.4, wx - 6 + side * 2, wy + h * 0.25, wx - 5, wy - 8);
    c.lineTo(wx + 5, wy - 8);
    c.bezierCurveTo(wx + 6 + side * 2, wy + h * 0.25, bx + 6, gy - h * 0.4, bx + 7, gy + 2);
    c.closePath(); c.fill();
    if (rise < 0.3) return;
    // palm, tilted toward the foe
    c.save(); c.translate(wx, wy - 6); c.rotate(-side * 0.35);
    c.beginPath(); c.ellipse(0, 0, 7.5, 9, 0, 0, TAU); c.fill();
    // four long, jointed fingers fanning out then hooking inward
    const curl = 0.35 + rise * 0.55;
    const lens = [19, 25, 24, 18];
    for (let i = 0; i < 4; i++) {
      const fx0 = (i - 1.5) * 4, fy0 = -3;
      const spread = (i - 1.5) * 0.18;
      const len = lens[i];
      const kx = fx0 + Math.sin(spread) * len * 0.55, ky = fy0 - len * 0.55;                       // knuckle
      const tx = kx - side * len * 0.5 * curl, ty = ky - len * 0.45 * (1 - curl * 0.6);            // claw tip
      c.beginPath();
      c.moveTo(fx0 - 2, fy0);
      c.quadraticCurveTo(kx - 2.2, ky + 2, kx - 1.6, ky);
      c.quadraticCurveTo((kx + tx) / 2 - 1, (ky + ty) / 2, tx, ty);
      c.quadraticCurveTo((kx + tx) / 2 + 1.4, (ky + ty) / 2 + 1, kx + 1.6, ky);
      c.quadraticCurveTo(kx + 2.2, ky + 2, fx0 + 2, fy0);
      c.closePath(); c.fill();
      c.fillStyle = '#d6c8ff'; c.beginPath(); c.arc(tx, ty, 1.4, 0, TAU); c.fill(); c.fillStyle = grad;
    }
    // thumb hooking across
    c.beginPath(); c.moveTo(side * 3, 2); c.quadraticCurveTo(side * 13, -6, side * 9 - side * 9 * curl, -18); c.lineTo(side * 1, -6); c.closePath(); c.fill();
    c.restore();
    // faint rim light along the outer edge of the arm
    c.strokeStyle = 'rgba(170,150,230,0.5)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(bx + side * 7, gy); c.bezierCurveTo(bx + side * 6, gy - h * 0.4, wx + side * 6, wy + h * 0.25, wx + side * 4, wy); c.stroke();
    if (Math.random() < 0.25) fx.add({ x: bx + rand(-6, 6), y: gy - rand(0, h), vx: rand(-12, 12), vy: -rand(30, 70), color: pick(['#2b2140', '#6b4fb0']), size: rand(3, 6), life: 0.5 });
  }

  /* ------------------------------------------------------------ Glitch */
  // Corruption, Cut & Paste and Fatal Error. Everything is drawn as pixels,
  // marching-ants selections and little OS windows, with RGB-split edges.
  const GL_M = '#ff4fe1', GL_C = '#19d3ff';
  const glPix = (x, y, o = {}) => fx.add(Object.assign({ kind: 'pixel', x, y, color: pick([GL_M, GL_C, '#ffffff']), size: rand(4, 8), life: rand(0.25, 0.5), add: false }, o));
  function corrupt(att, t, n = 1) {
    if (!t || !t.alive || t.decor || t.gone) return;
    const g = t.glitch || (t.glitch = { n: 0, t: 0, crash: 0 });
    g.n += n; g.t = 4;
    const c = t.center();
    for (let i = 0; i < 6; i++) glPix(c.x + rand(-26, 26), c.y + rand(-50, 40), { vx: rand(-60, 60), vy: rand(-60, 20), size: rand(3, 6) });
    if (g.n >= 3) { g.n = 0; g.crash = 0.07; g.att = att; }
  }
  function crash(t) {
    const g = t.glitch, c = t.center();
    const k = t.kind === 'boss' ? 0.4 : t.kind === 'brute' ? 0.7 : 1;
    t.status.freeze = Math.max(t.status.freeze, 0.75 * k); t.action = null;
    for (let i = 0; i < 34; i++) { const a = rand(0, TAU), v = rand(120, 460); glPix(c.x, c.y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 700, drag: 1.5, size: rand(4, 10), life: rand(0.4, 0.8) }); }
    fx.ring(c.x, c.y, GL_M, 120, 0.35, 8); fx.ring(c.x + 6, c.y, GL_C, 100, 0.3, 6);
    fx.text(c.x, c.y - 110, 'CRASH!', GL_C, 30, { dur: 1 });
    glitchFx = Math.max(glitchFx, 0.16); shake = Math.max(shake, 8); hitstop = Math.max(hitstop, 0.05);
    Sfx.blink();
    applyHit(g.att, t, { mv: null, el: 'glitch', dmg: 16, knock: 380, lift: 0.6, dirX: g.att ? Math.sign(c.x - g.att.root.x) || 1 : 1, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y });
  }
  function startCutPaste(f, mv, act) {
    const c = f.center();
    const t = opponents(f).filter(e => e.alive && !blocked(e) && !e.engulf && !e.gone && dist(e.center().x, e.center().y, c.x, c.y) < mv.range)
      .sort((a, b) => dist(a.center().x, a.center().y, act.tx, act.ty) - dist(b.center().x, b.center().y, act.tx, act.ty))[0];
    if (!t) { Sfx.denied(); f.cds[mv.id] = 0.5; return; }
    const from = t.center();
    const to = { x: act.tx, y: act.ty };
    if (t.kind === 'boss') {   // bosses and rivals only shift a little
      const d = dist(from.x, from.y, to.x, to.y);
      if (d > mv.bossRange) { to.x = from.x + (to.x - from.x) / d * mv.bossRange; to.y = from.y + (to.y - from.y) / d * mv.bossRange; }
    }
    to.x = clamp(to.x, 40, W - 40); to.y = clamp(to.y, 60, H - 40);
    clips.push({ owner: f, mv, target: t, from, to, t: 0, done: false, w: 74 * t.s, h: 150 * t.s });
    t.status.freeze = Math.max(t.status.freeze, 0.5); t.action = null;
    Sfx.charge();
  }
  function startFatal(f, mv) {
    const c = f.center();
    const foes = opponents(f).filter(e => e.alive && !blocked(e) && !e.gone && dist(e.center().x, e.center().y, c.x, c.y) < mv.radius)
      .sort((a, b) => dist(a.center().x, a.center().y, c.x, c.y) - dist(b.center().x, b.center().y, c.x, c.y)).slice(0, mv.n);
    if (!foes.length) { Sfx.denied(); f.cds[mv.id] = 0.5; return; }
    foes.forEach((t, i) => errors.push({ owner: f, mv, target: t, t: -i * 0.13, dur: mv.dur * (t.kind === 'boss' ? 0.55 : 1), x: t.center().x, y: t.center().y, s: t.s, code: '0x' + randi(4096, 65535).toString(16).toUpperCase(), crashed: false, popped: false }));
    glitchFx = Math.max(glitchFx, 0.22);
    Sfx.blink();
  }
  function updateGlitch(dt) {
    glitchFx = Math.max(0, glitchFx - dt);
    const fighters = player ? enemies.concat([player]) : enemies;
    for (const f of fighters) {
      const g = f.glitch;
      if (g) {
        if (g.crash > 0) { g.crash -= dt; if (g.crash <= 0 && f.alive) crash(f); }
        if (g.n > 0 && (g.t -= dt) <= 0) g.n = 0;
        if (g.n > 0 && f.alive && Math.random() < dt * 5 * g.n) { const c = f.center(); glPix(c.x + rand(-24, 24), c.y + rand(-50, 40), { size: rand(3, 5), life: 0.25 }); }
      }
      // a Glitch fighter leaks pixels and occasionally tears
      if (f.el === 'glitch' && f.alive && !f.gone && Math.random() < dt * 9) {
        const q = f.pts[randi(0, f.pts.length - 1)];
        glPix(q.x + rand(-6, 6), q.y + rand(-6, 6), { vx: rand(-30, 30), vy: rand(-50, -10), size: rand(3, 6), life: rand(0.2, 0.4) });
      }
    }
    for (const cl of clips) {
      cl.t += dt;
      const t = cl.target;
      if (cl.done) continue;
      if (t.alive && !t.gone) { cl.from = t.center(); t.status.freeze = Math.max(t.status.freeze, 0.05); t.action = null; }
      if (Math.random() < dt * 40) glPix(cl.from.x + rand(-cl.w / 2, cl.w / 2), cl.from.y + rand(-cl.h / 2, cl.h / 2), { size: rand(3, 6), life: 0.3 });
      if (cl.t < 0.42) continue;
      cl.done = true;
      if (!t.alive || t.gone) continue;
      // dissolve into a stream of pixels, then paste
      for (let i = 0; i < 30; i++) {
        const sx = cl.from.x + rand(-cl.w / 2, cl.w / 2), sy = cl.from.y + rand(-cl.h / 2, cl.h / 2), life = rand(0.18, 0.32);
        glPix(sx, sy, { vx: (cl.to.x - sx) / life, vy: (cl.to.y - sy) / life, life, size: rand(4, 8), add: true });
      }
      const off = t.root.y - t.center().y;
      teleport(t, cl.to.x, cl.to.y + off);
      t.root.vx = 0; t.root.vy = 0; t.knockT = Math.max(t.knockT || 0, 0.3);
      t.status.freeze = Math.max(t.status.freeze, 0.3);
      applyHit(cl.owner, t, { mv: null, el: 'glitch', dmg: cl.mv.dmg, knock: 0, lift: 0, dirX: 0, dirY: 0, idx: P.PELVIS, px: cl.to.x, py: cl.to.y, quiet: true });
      corrupt(cl.owner, t);
      fx.text(cl.to.x, cl.to.y - cl.h / 2 - 30, 'CTRL+V', GL_C, 24, { dur: 0.8 });
      for (let i = 0; i < 18; i++) glPix(cl.to.x + rand(-cl.w / 2, cl.w / 2), cl.to.y + rand(-cl.h / 2, cl.h / 2), { vx: rand(-80, 80), vy: rand(-80, 80) });
      glitchFx = Math.max(glitchFx, 0.2); shake = Math.max(shake, 7);
      Sfx.blink();
    }
    clips = clips.filter(cl => cl.t < 1);
    for (const e of errors) {
      e.t += dt;
      if (e.t < 0) continue;
      const t = e.target;
      if (!e.popped) { e.popped = true; Sfx.click(); glitchFx = Math.max(glitchFx, 0.08); }
      if (t.alive && !t.gone) { const c = t.center(); e.x = c.x; e.y = c.y; }
      if (e.crashed) continue;
      if (t.alive && !t.gone) { t.status.freeze = Math.max(t.status.freeze, 0.05); t.action = null; if (t.mode === 'active') { t.root.vx *= 0.5; t.root.vy = Math.min(t.root.vy, 60); } }
      if (e.t < e.dur) continue;
      e.crashed = true;
      if (!t.alive || t.gone) continue;
      const w = 128 * e.s, h = 176 * e.s;
      for (let i = 0; i < 44; i++) {
        const x = e.x + rand(-w / 2, w / 2), y = e.y + rand(-h / 2, h / 2), a = Math.atan2(y - e.y, x - e.x), v = rand(160, 520);
        glPix(x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, g: 900, drag: 1.2, color: pick([GL_M, GL_C, '#ffffff', '#d7dbe8', '#2a2f45']), size: rand(5, 11), life: rand(0.5, 0.9) });
      }
      fx.ring(e.x, e.y, '#ffffff', 140, 0.3, 6);
      applyHit(e.owner, t, { mv: e.mv, el: 'glitch', dmg: e.mv.dmg, knock: e.mv.knock, lift: e.mv.lift, dirX: Math.sign(e.x - e.owner.root.x) || 1, dirY: 0, idx: P.PELVIS, px: e.x, py: e.y });
      glitchFx = Math.max(glitchFx, 0.28); shake = Math.max(shake, 12); hitstop = Math.max(hitstop, 0.06);
      Sfx.boom(0.7);
    }
    errors = errors.filter(e => e.t < e.dur + 0.4);
  }
  function marchingRect(c, x, y, w, h, a) {
    c.globalAlpha = a; c.lineWidth = 2;
    c.setLineDash([7, 5]);
    c.strokeStyle = '#0b0d14'; c.lineDashOffset = -time * 40; c.strokeRect(x, y, w, h);
    c.strokeStyle = '#ffffff'; c.lineDashOffset = -time * 40 + 6; c.strokeRect(x, y, w, h);
    c.setLineDash([]);
    c.fillStyle = '#ffffff'; c.strokeStyle = '#0b0d14'; c.lineWidth = 1.5;
    for (const [hx, hy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y], [x + w / 2, y + h], [x, y + h / 2], [x + w, y + h / 2]]) { c.fillRect(hx - 4, hy - 4, 8, 8); c.strokeRect(hx - 4, hy - 4, 8, 8); }
    c.globalAlpha = 1;
  }
  function glitchLabel(c, text, x, y, color) {
    c.font = '900 13px Rubik, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(text).width + 14;
    c.fillStyle = '#0b0d14'; c.fillRect(x - w / 2, y - 11, w, 22);
    c.fillStyle = GL_M; c.fillText(text, x - 1.5, y); c.fillStyle = GL_C; c.fillText(text, x + 1.5, y);
    c.fillStyle = color; c.fillText(text, x, y);
  }
  function drawGlitch(c) {
    for (const cl of clips) {
      const { from, to, w, h } = cl;
      if (!cl.done) {
        const k = Math.min(1, cl.t / 0.12);
        // the selection snaps on with a little overshoot, the paste target pulses where you aim
        const sw = w * (1.25 - 0.25 * easeOutBack(k)), sh = h * (1.25 - 0.25 * easeOutBack(k));
        c.fillStyle = 'rgba(25,211,255,0.10)'; c.fillRect(from.x - sw / 2, from.y - sh / 2, sw, sh);
        marchingRect(c, from.x - sw / 2, from.y - sh / 2, sw, sh, k);
        glitchLabel(c, 'CTRL+X', from.x, from.y - sh / 2 - 20, '#ffffff');
        c.globalAlpha = 0.45 + Math.sin(time * 20) * 0.2;
        c.strokeStyle = GL_C; c.setLineDash([4, 6]); c.lineWidth = 2;
        c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(to.x, to.y); c.stroke();
        c.strokeStyle = GL_M; c.strokeRect(to.x - w / 2, to.y - h / 2, w, h); c.setLineDash([]);
        c.beginPath(); c.moveTo(to.x - 10, to.y); c.lineTo(to.x + 10, to.y); c.moveTo(to.x, to.y - 10); c.lineTo(to.x, to.y + 10); c.stroke();
        c.globalAlpha = 1;
      } else {
        const k = clamp((cl.t - 0.42) / 0.58, 0, 1), a = 1 - k, g = 1 + k * 0.35;
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = rgba(GL_M, a); c.lineWidth = 3; c.strokeRect(to.x - w * g / 2 - 4, to.y - h * g / 2, w * g, h * g);
        c.strokeStyle = rgba(GL_C, a); c.strokeRect(to.x - w * g / 2 + 4, to.y - h * g / 2, w * g, h * g);
        c.globalCompositeOperation = 'source-over';
        if (k < 0.5) marchingRect(c, to.x - w / 2, to.y - h / 2, w, h, 1 - k * 2);
      }
    }
    for (const e of errors) {
      if (e.t < 0) continue;
      const pop = easeOutBack(Math.min(1, e.t / 0.2));
      const fade = e.crashed ? Math.max(0, 1 - (e.t - e.dur) / 0.15) : 1;
      if (fade <= 0) continue;
      const late = e.crashed ? 1 : clamp((e.t - e.dur + 0.45) / 0.45, 0, 1);
      const w = 128 * e.s, h = 176 * e.s, bar = 20, jx = late > 0 ? rand(-5, 5) * late : 0, jy = late > 0 ? rand(-3, 3) * late : 0;
      c.save(); c.translate(e.x + jx, e.y + jy); c.scale(pop, pop); c.globalAlpha = fade;
      // RGB-split ghosts of the frame tear apart as it is about to crash
      if (late > 0) {
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = rgba(GL_M, 0.8 * late); c.lineWidth = 3; c.strokeRect(-w / 2 - 6 * late, -h / 2 - bar, w, h + bar);
        c.strokeStyle = rgba(GL_C, 0.8 * late); c.strokeRect(-w / 2 + 6 * late, -h / 2 - bar, w, h + bar);
        c.globalCompositeOperation = 'source-over';
      }
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-w / 2 + 6, -h / 2 - bar + 8, w, h + bar);
      // glass pane: the trapped foe shows through, with scanlines
      c.fillStyle = 'rgba(160,230,255,0.16)'; c.fillRect(-w / 2, -h / 2, w, h);
      c.fillStyle = 'rgba(255,255,255,0.07)';
      for (let y = -h / 2 + ((time * 60) % 6); y < h / 2; y += 6) c.fillRect(-w / 2, y, w, 2);
      c.strokeStyle = '#d7dbe8'; c.lineWidth = 4; c.strokeRect(-w / 2, -h / 2 - bar, w, h + bar);
      // title bar
      const tg = c.createLinearGradient(-w / 2, 0, w / 2, 0); tg.addColorStop(0, '#2b0d6b'); tg.addColorStop(1, '#c0187f');
      c.fillStyle = tg; c.fillRect(-w / 2, -h / 2 - bar, w, bar);
      c.fillStyle = '#ffffff'; c.font = '800 10px Rubik, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText('fatal_error.exe', -w / 2 + 6, -h / 2 - bar / 2);
      c.fillStyle = '#ff3b4f'; c.fillRect(w / 2 - 17, -h / 2 - bar + 3, 14, 14);
      c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.moveTo(w / 2 - 14, -h / 2 - bar + 6); c.lineTo(w / 2 - 6, -h / 2 - bar + 14); c.moveTo(w / 2 - 6, -h / 2 - bar + 6); c.lineTo(w / 2 - 14, -h / 2 - bar + 14); c.stroke();
      // warning badge and code
      c.fillStyle = '#ffcc33'; c.beginPath(); c.moveTo(-w / 2 + 16, -h / 2 + 6); c.lineTo(-w / 2 + 28, -h / 2 + 26); c.lineTo(-w / 2 + 4, -h / 2 + 26); c.closePath(); c.fill();
      c.fillStyle = '#1a1424'; c.font = '900 13px Rubik, sans-serif'; c.textAlign = 'center'; c.fillText('!', -w / 2 + 16, -h / 2 + 19);
      c.fillStyle = '#ffffff'; c.font = '900 11px Rubik, sans-serif'; c.textAlign = 'left'; c.fillText('FATAL ERROR', -w / 2 + 34, -h / 2 + 12);
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.font = '700 9px Rubik, sans-serif'; c.fillText(e.code, -w / 2 + 34, -h / 2 + 24);
      // crash progress bar
      const pr = clamp(e.t / e.dur, 0, 1);
      c.fillStyle = 'rgba(11,13,20,0.85)'; c.fillRect(-w / 2 + 6, h / 2 - 16, w - 12, 10);
      c.fillStyle = pr > 0.75 ? '#ff3b4f' : GL_C; c.fillRect(-w / 2 + 8, h / 2 - 14, (w - 16) * pr, 6);
      c.restore();
    }
    // corruption pips over each corrupted fighter
    const fighters = player ? enemies.concat([player]) : enemies;
    for (const f of fighters) {
      const g = f.glitch;
      if (!g || g.n <= 0 || !f.alive || f.gone) continue;
      const hd = f.head();
      for (let i = 0; i < 3; i++) {
        const x = hd.x - 16 + i * 12 + (Math.random() < 0.08 ? rand(-3, 3) : 0), y = hd.y - 44 * f.s;
        c.fillStyle = i < g.n ? (i % 2 ? GL_C : GL_M) : 'rgba(255,255,255,0.18)';
        c.fillRect(x - 4, y - 4, 8, 8);
      }
    }
  }
  // screen-space tearing: horizontal slices of the frame slide sideways for a moment
  function drawGlitchScreen(c) {
    if (glitchFx <= 0 || !Save.data.settings.shake) return;
    const cw = view.cw, ch = view.ch, k = Math.min(1, glitchFx / 0.2);
    for (let i = 0; i < 6; i++) {
      const y = Math.random() * ch, h = rand(6, 34), dx = rand(-28, 28) * k;
      try { c.drawImage(canvas, 0, y * dpr, canvas.width, h * dpr, dx, y, cw, h); } catch (err) { /* ignore */ }
    }
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) { c.fillStyle = Math.random() < 0.5 ? `rgba(255,79,225,${0.14 * k})` : `rgba(25,211,255,${0.14 * k})`; c.fillRect(0, Math.random() * ch, cw, rand(2, 10)); }
    c.globalCompositeOperation = 'source-over';
  }

  function drawNewPowers(c) {
    for (const sl of slots) {
      const a = Math.min(1, sl.t * 8, ((sl.kind === 'slot' ? 2.4 : 1.2) - sl.t) * 4);
      c.save(); c.globalAlpha = a; c.translate(sl.x, sl.y);
      if (sl.kind === 'die') {
        const spin = sl.t < 0.35, k = 1 + Math.max(0, 0.35 - sl.t) * 1.5;
        c.rotate(spin ? sl.t * 20 : 0); c.scale(k, k);
        c.fillStyle = '#ffffff'; c.strokeStyle = '#3a2d8f'; c.lineWidth = 3;
        c.beginPath(); c.roundRect(-22, -22, 44, 44, 9); c.fill(); c.stroke();
        const face = spin ? 1 + Math.floor(sl.t * 30) % 6 : sl.face;
        const P6 = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
        c.fillStyle = face === 6 || face === 1 ? '#ff5c8a' : '#2a2340';
        for (const [x, y] of P6[face]) { c.beginPath(); c.arc(x * 11, y * 11, 4.5, 0, TAU); c.fill(); }
      } else {
        const w = 150, h = 62;
        c.fillStyle = '#3a2d8f'; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 10); c.fill();
        c.strokeStyle = '#ffd34d'; c.lineWidth = 3; c.stroke();
        c.fillStyle = '#ffd34d'; c.font = '900 11px Rubik, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('JACKPOT', 0, -h / 2 - 9);
        c.font = '900 26px Rubik, sans-serif';
        const SY = ['cherry', 'bell', 'seven', 'gem'];
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * 46;
          c.fillStyle = '#fff8e6'; c.beginPath(); c.roundRect(x - 20, -22, 40, 44, 6); c.fill();
          const stop = 0.6 + i * 0.4;
          const sym = sl.t < stop ? SY[Math.floor(sl.t * 22 + i * 3) % 4] : sl.reels[i];
          drawSlotSymbol(c, sym, x, 0);
        }
      }
      c.restore();
    }
    const fighters = player ? enemies.concat([player]) : enemies;
    for (const f of fighters) {
      if (f.puppet && f.alive) {
        // marionette strings from the hero's hand to the puppet's limbs
        const h = f.puppet.owner.hand();
        c.strokeStyle = 'rgba(240,210,168,0.75)'; c.lineWidth = 1.5;
        for (const i of [P.HEAD, P.FHAND, P.BHAND]) { const q = f.pts[i]; c.beginPath(); c.moveTo(h.x, h.y); c.quadraticCurveTo((h.x + q.x) / 2, Math.min(h.y, q.y) - 60, q.x, q.y); c.stroke(); }
      }
      if (f.tether && f.tether.foe.alive) {
        const a = f.center(), b = f.tether.foe.center();
        c.strokeStyle = '#f0d2a8'; c.lineWidth = 3; c.setLineDash([6, 4]);
        c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo((a.x + b.x) / 2, Math.max(a.y, b.y) + 40, b.x, b.y); c.stroke(); c.setLineDash([]);
      }
      if (f.zip) {
        const h = f.hand();
        c.strokeStyle = '#3d5a80'; c.lineWidth = 3; c.beginPath(); c.moveTo(h.x, h.y); c.lineTo(f.zip.x, f.zip.y); c.stroke();
        c.fillStyle = '#9fd4ff'; c.beginPath(); c.arc(f.zip.x, f.zip.y, 6, 0, TAU); c.fill();
      }
      const a = f.action;
      if (a && a.move.stretch && a.tip && a.t >= a.move.windup && a.t < a.move.windup + a.move.active + a.move.recover) {
        // Rubber's arm is a real elastic: it overshoots the target, wobbles, then snaps back
        const mv = a.move, h = f.hand(), sh = f.pts[P.NECK];
        const tt = a.t - mv.windup;
        let e, wob;
        if (tt < mv.active) { const k = tt / mv.active; e = 1 - Math.exp(-6 * k) * Math.cos(k * 9); wob = (1 - k) * 0.6 + 0.4; }
        else { const k = (tt - mv.active) / mv.recover; e = (1 - k) * (1 - k) * (1 + 0.18 * Math.sin(k * 14)); wob = 1 - k; }
        const fxp = h.x + (a.tip.x - h.x) * e, fyp = h.y + (a.tip.y - h.y) * e;
        const dx = fxp - sh.x, dy = fyp - sh.y, L = Math.hypot(dx, dy) || 1;
        const bend = Math.sin(tt * 38) * 16 * wob * Math.min(1, L / 120);
        const cx = (sh.x + fxp) / 2 - dy / L * bend, cy = (sh.y + 6 + fyp) / 2 + dx / L * bend;
        c.strokeStyle = '#ffb3c7'; c.lineWidth = 9 * f.s * clamp(1.25 - L / 320, 0.55, 1); c.lineCap = 'round';   // thins as it stretches
        c.beginPath(); c.moveTo(sh.x, sh.y + 6); c.quadraticCurveTo(cx, cy, fxp, fyp); c.stroke();
        c.fillStyle = '#ffb3c7'; c.beginPath(); c.arc(fxp, fyp, 11 * f.s, 0, TAU); c.fill();
      }
    }
    for (const pd of pads) drawBouncePad(c, pd);
    for (const tu of turrets) drawTurret(c, tu);
    for (const g of grasps) {
      const rise = Math.min(1, g.t * 7), out = g.t > g.dur ? Math.max(0, 1 - (g.t - g.dur) / 0.3) : 1;
      const t = g.target, x = t.alive ? t.root.x : g.x, gy = g.y;
      c.globalAlpha = out;
      // a pool of shadow under the foe
      const pg = c.createRadialGradient(x, gy, 0, x, gy, 56);
      pg.addColorStop(0, 'rgba(10,6,20,0.95)'); pg.addColorStop(0.7, 'rgba(43,33,64,0.55)'); pg.addColorStop(1, 'rgba(43,33,64,0)');
      c.fillStyle = pg; c.beginPath(); c.ellipse(x, gy + 1, 56, 10, 0, 0, TAU); c.fill();
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#6b4fb0', x, gy - 30, 70, 0.35 * out); c.globalCompositeOperation = 'source-over';
      for (const side of [-1, 1]) drawShadowHand(c, x + side * 24, gy, side, rise, time + side);
      c.globalAlpha = 1;
    }
    for (const e of enemies) if (e.engulf && e.alive) {
      const q = e.center(), r = 58 * e.s + Math.sin(time * 6) * 3;
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#1f9e5a', q.x, q.y, r * 1.4, 0.4); c.globalCompositeOperation = 'source-over';
      c.fillStyle = 'rgba(141,252,154,0.28)'; c.strokeStyle = 'rgba(200,255,210,0.9)'; c.lineWidth = 2.5;
      c.beginPath(); c.ellipse(q.x, q.y, r, r * 1.08, 0, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.8)'; c.beginPath(); c.ellipse(q.x - r * 0.4, q.y - r * 0.5, r * 0.16, r * 0.08, -0.6, 0, TAU); c.fill();
    }
    for (const l of lavas) {
      const isl = l.isl, a = Math.min(1, l.t * 6, (l.dur - l.t) * 3);
      c.globalCompositeOperation = 'lighter';
      for (let x = isl.left + 20; x < isl.right; x += 46) Glow.draw(c, '#ff5a1f', x, isl.top - 2, 46, 0.5 * a);
      c.globalCompositeOperation = 'source-over';
      const g = c.createLinearGradient(0, isl.top - 6, 0, isl.top + 12);
      g.addColorStop(0, rgba('#ffd26a', 0.95 * a)); g.addColorStop(0.5, rgba('#ff6a2a', 0.9 * a)); g.addColorStop(1, rgba('#8a1f0a', 0));
      c.fillStyle = g;
      c.beginPath(); c.moveTo(isl.left, isl.top + 12);
      for (let x = isl.left; x <= isl.right; x += 12) c.lineTo(x, isl.top - 3 - Math.sin(x * 0.07 + time * 6) * 3);
      c.lineTo(isl.right, isl.top + 12); c.closePath(); c.fill();
    }
    for (const k of coils) {
      const a = Math.min(1, (k.dur - k.t) * 3), x = k.x, y = k.y;
      c.globalAlpha = a;
      c.fillStyle = '#20343c'; c.fillRect(x - 12, y - 10, 24, 10);
      c.fillStyle = '#3b5b66'; c.fillRect(x - 5, y - 62, 10, 54);
      c.strokeStyle = '#7affea'; c.lineWidth = 3;
      for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(x, y - 18 - i * 10, 11, 3.5, 0, 0, TAU); c.stroke(); }
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#1aa6c4', x, y - 70, 40 + Math.sin(time * 20) * 6, 0.9); c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#dffffa'; c.beginPath(); c.arc(x, y - 70, 8, 0, TAU); c.fill();
      c.globalAlpha = 1;
    }
    for (const L of links) {
      const pts = L.foes.map(e => e.center());
      c.strokeStyle = rgba('#b8f5ff', 0.7); c.lineWidth = 3; c.setLineDash([10, 8]); c.lineDashOffset = -time * 60;
      c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.stroke(); c.setLineDash([]);
      for (const q of pts) { c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#4aa9c9', q.x, q.y, 34, 0.6); c.globalCompositeOperation = 'source-over'; }
    }
    for (const pn of pianos) {
      if (!pn.landed && pn.ground != null) { c.fillStyle = 'rgba(0,0,0,0.3)'; const k = clamp(1 - (pn.ground - pn.y) / 900, 0.2, 1); c.beginPath(); c.ellipse(pn.x, pn.ground, 80 * k, 9 * k, 0, 0, TAU); c.fill(); }
      if (pn.landed) {
        const a = clamp(1 - (pn.t - 1.1) / 0.5, 0, 1);
        for (const d of pn.debris || []) { c.save(); c.globalAlpha = a; c.translate(d.x, d.y); c.rotate(d.rot); drawPianoPart(c, d.part); c.restore(); }
        continue;
      }
      c.save(); c.translate(pn.x, pn.y); c.rotate(pn.rot);
      drawPiano(c);
      c.restore();
    }
  }
  // a side-on grand piano, origin at the floor under its centre; every part overlaps the
  // part it hangs from so the silhouette reads as one solid instrument
  // the piano is a set of parts; each draws around its own centre (cx, cy in piano space)
  const P_BODY = '#17151f', P_LID = '#2a2636', P_GOLD = '#d9b25a';
  const PIANO_PARTS = [
    { cx: -66, cy: -22, w: 1.0, draw(c) { c.fillStyle = P_BODY; c.beginPath(); c.moveTo(-73, -38); c.lineTo(-59, -38); c.lineTo(-61, -6); c.lineTo(-71, -6); c.closePath(); c.fill(); c.fillStyle = P_GOLD; c.beginPath(); c.arc(-66, -4, 4, 0, TAU); c.fill(); } },
    { cx: 66, cy: -22, w: 1.0, draw(c) { c.fillStyle = P_BODY; c.beginPath(); c.moveTo(59, -38); c.lineTo(73, -38); c.lineTo(71, -6); c.lineTo(61, -6); c.closePath(); c.fill(); c.fillStyle = P_GOLD; c.beginPath(); c.arc(66, -4, 4, 0, TAU); c.fill(); } },
    { cx: -20, cy: -22, w: 1.0, draw(c) { c.fillStyle = P_BODY; c.beginPath(); c.moveTo(-34, -38); c.lineTo(-28, -38); c.lineTo(-26, -12); c.lineTo(-14, -12); c.lineTo(-12, -38); c.lineTo(-6, -38); c.lineTo(-8, -6); c.lineTo(-32, -6); c.closePath(); c.fill(); c.fillStyle = P_GOLD; c.fillRect(-29, -8, 4, 3); c.fillRect(-22, -8, 4, 3); c.fillRect(-15, -8, 4, 3); } },
    { cx: 12, cy: -90, w: 0.6, draw(c) { c.fillStyle = P_LID; c.beginPath(); c.moveTo(-70, -62); c.lineTo(84, -120); c.quadraticCurveTo(96, -122, 95, -110); c.lineTo(-58, -62); c.closePath(); c.fill(); } },
    { cx: 34, cy: -80, w: 1.4, draw(c) { c.fillStyle = P_BODY; c.fillRect(32, -100, 4, 40); } },
    { cx: -66, cy: -72, w: 1.3, draw(c) { c.fillStyle = P_BODY; c.beginPath(); c.moveTo(-74, -61); c.lineTo(-64, -84); c.lineTo(-58, -84); c.lineTo(-66, -61); c.closePath(); c.fill(); } },
    { cx: 5, cy: -49, w: 0.35, draw(c) {
      const g = c.createLinearGradient(0, -64, 0, -34); g.addColorStop(0, '#2e2a3a'); g.addColorStop(1, '#100f16');
      c.fillStyle = g; c.beginPath(); c.moveTo(-82, -64); c.lineTo(62, -64); c.bezierCurveTo(90, -64, 96, -54, 92, -44); c.quadraticCurveTo(88, -34, 72, -34); c.lineTo(-82, -34); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(-80, -62, 140, 2); c.fillStyle = P_GOLD; c.fillRect(-80, -39, 150, 1.4);
    } },
    { cx: -91, cy: -47, w: 1.2, draw(c) { c.fillStyle = P_BODY; c.fillRect(-104, -54, 26, 14); c.fillStyle = '#f6f2e8'; c.fillRect(-102, -52, 20, 6); c.fillStyle = '#0b0a10'; for (let k = 0; k < 4; k++) c.fillRect(-100 + k * 5, -52, 2.2, 3.6); } },
  ];
  const PIANO_SCALE = 1.15;
  // a whole grand piano, origin at the floor under its centre
  function drawPiano(c) {
    c.save(); c.scale(PIANO_SCALE, PIANO_SCALE);
    // back to front: legs and lyre, lid and stick, stand, case, keyboard
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) PIANO_PARTS[i].draw(c);
    c.restore();
  }
  // one loose piece, drawn about its own centre
  function drawPianoPart(c, part) {
    c.save(); c.scale(PIANO_SCALE, PIANO_SCALE); c.translate(-part.cx, -part.cy); part.draw(c); c.restore();
  }




  /* ------------------------------------------------------------ Santa
     Gift Wrap's glass prison, the sleigh convoy, the buff presents and the
     1% "Merry Christmas" finale that fires every ability in the game. */
  const GIFTS = {
    damage: { color: '#ff4d5e', label: 'DAMAGE UP' }, health: { color: '#4fd06f', label: 'HEALTH' }, speed: { color: '#4aa8ff', label: 'SPEED UP' },
    jump: { color: '#b07bff', label: 'JUMP UP' }, cdr: { color: '#ff9f43', label: 'FASTER COOLDOWNS' }, merry: { color: '#ffd34d', label: 'MERRY CHRISTMAS!' },
  };
  const GIFT_COMMON = ['damage', 'health', 'speed', 'jump', 'cdr'];
  const MERRY_CHANCE = 0.01, GIFT_DUR = 8, NAUGHTY_DUR = 5, NAUGHTY_MUL = 1.25;

  // lock a foe in a glass present. A foe that just broke out can't be wrapped again straight away
  function imprison(t, dur) {
    t.status.naughty = NAUGHTY_DUR;
    if (t.prison || time < (t.prisonSafe || 0)) return;
    const d = dur * (t.kind === 'boss' ? 0.4 : t.kind === 'brute' ? 0.7 : t.isPlayer ? 0.5 : 1);
    t.prison = { t: 0, dur: d };
    t.status.freeze = Math.max(t.status.freeze, d); t.action = null;
    const c = t.center();
    fx.ring(c.x, c.y, '#ffd9dd', 74 * t.s, 0.28, 4);
    fx.text(c.x, c.y - 100 * t.s, 'NAUGHTY!', '#ff8c97', 20, { dur: 0.8 });
    Sfx.freeze();
  }
  function breakPrison(t) {
    t.prison = null; t.prisonSafe = time + 2;
    const c = t.center();
    for (let i = 0; i < 12; i++) fx.add({ kind: 'shard', x: c.x + rand(-34, 34) * t.s, y: c.y + rand(-52, 52) * t.s, vx: rand(-260, 260), vy: rand(-320, 40), g: 900, vr: rand(-8, 8), color: i % 4 ? '#ffe3e6' : '#ffd34d', size: rand(4, 8), life: rand(0.35, 0.6), add: false });
    Sfx.splash();
  }

  function startSleighs(f, mv, el) {
    const dir = f.facing, back = dir > 0 ? view.x0 - 240 : view.x0 + view.w + 240, y0 = clamp(f.root.y - 80, 200, 700);
    // a V of three: the big lead sleigh, then two smaller ones above and level with it
    [[0, 0, 1], [0.3, -150, 0.8], [0.6, -20, 0.8]].forEach(([wait, oy, s], i) => sleighs.push({ owner: f, mv, el, dir, i, s, t: -wait, x: back, y: y0 + oy, y0: y0 + oy, x0: back, vx: (view.w + 720) / mv.dur, tilt: 0, hit: new Set() }));
    shake = Math.max(shake, 8); Sfx.bells(); Sfx.whoosh();
  }

  function dropGifts(f, mv, el, tx, ty) {
    const kinds = GIFT_COMMON.slice().sort(() => Math.random() - 0.5);
    const base = platformBelow(tx, ty - 60, 900) || nearestIsland(tx);
    for (let i = 0; i < mv.n; i++) {
      const want = tx + (i - (mv.n - 1) / 2) * mv.gap;
      const isl = want >= base.left && want <= base.right ? base : platformBelow(want, ty - 60, 900) || base;
      const x = clamp(want, isl.left + 26, isl.right - 26);
      const type = f.isPlayer && !f.src && Math.random() < MERRY_CHANCE ? 'merry' : kinds[i % kinds.length];
      gifts.push({ owner: f, taker: f.src || f, mv, el, type, isl, ox: x - isl.x, x, y: view.y0 - 60, vy: 260, wait: i * 0.14, t: 0, landed: false, life: mv.life, squash: 0, dead: false });
    }
    Sfx.bells();
  }

  function openGift(g) {
    const f = g.taker, G = GIFTS[g.type];
    g.dead = true;
    fx.burst(g.x, g.y - 18, G.color, 14, 280, { kind: 'star', size: 6, vr: 6 });
    fx.burst(g.x, g.y - 18, '#ffffff', 8, 220);
    fx.ring(g.x, g.y - 18, G.color, 70, 0.35, 6);
    fx.text(g.x, g.y - 70, G.label, G.color, g.type === 'merry' ? 38 : 22, { dur: g.type === 'merry' ? 1.8 : 1 });
    Sfx.pickup();
    if (g.type === 'health') heal(f, f.maxHp * 0.25);
    else if (g.type === 'merry') startMerry(f, g.x, g.y);
    else { f.gift = f.gift || {}; f.gift[g.type] = GIFT_DUR; }
  }

  /* Merry Christmas. The casts are spread over about six seconds and share a light effects
     budget, so the frame rate holds however busy the arena gets. */
  const SELF_KINDS = new Set(['heal', 'shield', 'haste', 'bouncy', 'secondlife']);
  const BODY_KINDS = new Set(['melee', 'dash', 'orbit', 'slingshot', 'grapple', 'burrow', 'jetpack', 'tether', 'rewind']);   // moves that need the caster's own body: released as a burst
  function startMerry(f, x, y) {
    const queue = [];
    for (const E of ELEMENTS) if (!E.mod) for (const mv of E.moves) queue.push({ el: E.id, mv });
    for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j], queue[i]]; }
    merry = { f, x, y, queue, total: queue.length, next: 0.5, t: 0 };
    hooks.onToast && hooks.onToast('MERRY CHRISTMAS!');
    Sfx.bells(); Sfx.unlock();
  }
  // a stand-in for the hero at the present: shares the hero's stats, owns its body, cooldowns and status
  function merryCaster(f, x, y, aim) {
    const g = Object.create(f), dx = x - f.root.x, dy = y - f.root.y;
    const isl = platformBelow(x, y - 20, 200) || nearestIsland(x);
    g.src = f; g.mode = 'active';
    g.root = Object.assign({}, f.root, { x, y, vx: 0, vy: 0, grounded: true, plat: isl });
    for (const k of ['pts', 'T', 'Tp']) g[k] = f[k].map(p => Object.assign({}, p, { x: p.x + dx, y: p.y + dy, px: x, py: y }));
    g.cape = null; g.cds = {}; g.status = Object.assign({}, f.status); g.hist = []; g.action = g.dash = g.dive = g.orbit = null; g.slam = false;
    g.moonPhase = 2; g.aim = aim; g.facing = Math.cos(aim) >= 0 ? 1 : -1;
    return g;
  }
  function merryCast(M, q) {
    const n = M.total - M.queue.length, foes = opponents(M.f).filter(t => t.alive && !blocked(t));
    const o = { x: M.x, y: M.y - 60 }, a = n * 2.4, foe = foes.length && n % 3 ? foes[n % foes.length].chest() : null;
    const tx = foe ? foe.x : M.x + Math.cos(a) * 380, ty = foe ? foe.y : o.y - Math.abs(Math.sin(a)) * 220;
    const g = merryCaster(M.f, M.x, M.y, Math.atan2(ty - o.y, tx - o.x));
    let mv = q.mv;
    const k = mv.kind, el = q.el, act = { move: mv, el, tx, ty, t: 0, hitSet: new Set() };
    if (SELF_KINDS.has(k)) fireMove(M.f, act);
    else if (k === 'pact') { M.f.pact = mv.dur; M.f.pactMul = mv.mul; M.f.pactLeech = mv.leech; }   // the boost without its price
    else if (k === 'rhythm') soundBlast(g, mv, 0.7);
    else if (k === 'dive') diveImpact(g, act);
    else if (k === 'beam') {
      const ex = o.x + Math.cos(g.aim) * mv.length, ey = o.y + Math.sin(g.aim) * mv.length, col = (ELEMENT_BY_ID[el] || NEUTRAL).color;
      for (let i = 0; i < 3; i++) fx.arc(o.x, o.y, ex, ey, col, 0.35);
      for (const t of foes) { const h = t.hitCapsule(o.x, o.y, ex, ey, mv.width); if (h) applyHit(g, t, { mv, el, dmg: mv.dps * 0.6, knock: 420, lift: 0.3, dirX: Math.cos(g.aim), dirY: Math.sin(g.aim), idx: h.idx, px: h.px, py: h.py }); }
      Sfx.beam();
    } else if (BODY_KINDS.has(k)) nova(g, o.x, o.y, { radius: 190, dmg: mv.dmg || 12, knock: mv.knock || 360, lift: mv.lift || 0.4, burn: mv.burn, chill: mv.chill, poison: mv.poison }, el);
    else {
      if (k === 'rain') act.move = mv = Object.assign({}, mv, { n: Math.min(mv.n, 7) });
      fireMove(g, act);
    }
  }
  function updateMerry(dt) {
    const M = merry;
    if (!M) return;
    if (!M.f.alive || M.f.gone || (state !== 'play' && state !== 'idle')) { merry = null; fx.thin = 0; return; }
    M.t += dt; M.next -= dt;
    fx.thin = 0.6;
    if (M.next <= 0 && M.queue.length && projectiles.length < 90) { M.next = 0.075; merryCast(M, M.queue.pop()); }
    // no hit-stop, white-outs or heavy shake while this many hits land at once
    hitstop = 0; shake = Math.min(shake, 7); realmFlash = Math.min(realmFlash, 0.08);
    if (!M.queue.length && (M.end = (M.end || 0) + dt) > 0.7) { merry = null; fx.thin = 0; }
  }

  function updateSanta(dt) {
    for (const f of player ? enemies.concat([player]) : enemies) {
      const pr = f.prison;
      if (pr) { pr.t += dt; if (!f.alive || f.gone || f.status.freeze <= 0 || pr.t > pr.dur + 0.1) { if (f.gone) f.prison = null; else breakPrison(f); } }
      const G = f.gift;
      if (G) {
        for (const k in G) if (G[k] > 0) G[k] -= dt;
        if (G.cdr > 0) for (const k in f.cds) if (f.cds[k] > 0 && f.cds[k] < 900) f.cds[k] -= dt * 0.6;
      }
    }
    for (const s of sleighs) {
      s.t += dt;
      if (s.t < 0) continue;
      const w = s.t * 3.1 + s.i * 1.9;
      s.x = s.x0 + s.dir * s.vx * s.t; s.y = s.y0 + Math.sin(w) * 34;
      s.tilt = Math.atan2(Math.cos(w) * 34 * 3.1, s.vx);
      if (Math.random() < 0.55) fx.add({ x: s.x - s.dir * rand(120, 170) * s.s, y: s.y + rand(0, 34) * s.s, vx: -s.dir * rand(20, 90), vy: rand(-20, 50), color: '#ffffff', size: rand(2.5, 5), life: rand(0.5, 0.9), drag: 1.5, add: false });
      if (Math.random() < 0.3) fx.add({ kind: 'star', x: s.x - s.dir * rand(60, 170) * s.s, y: s.y + rand(10, 40) * s.s, vx: -s.dir * rand(20, 80), vy: rand(-10, 60), vr: 5, color: '#ffd34d', size: rand(3, 6), life: rand(0.4, 0.8), drag: 1.5 });
      for (const t of opponents(s.owner)) {
        if (!t.alive || blocked(t) || s.hit.has(t)) continue;
        const tc = t.center();
        if (Math.abs(tc.x - s.x) > 165 * s.s || Math.abs(tc.y - s.y) > 62 * s.s + 44 * t.s) continue;
        s.hit.add(t);
        applyHit(s.owner, t, { mv: s.mv, el: s.el, dmg: s.mv.dmg, knock: s.mv.knock, lift: s.mv.lift, dirX: s.dir, dirY: -0.3, idx: P.PELVIS, px: tc.x, py: tc.y });
        fx.burst(tc.x, tc.y, '#ffffff', 10, 300, { add: false });
      }
    }
    sleighs = sleighs.filter(s => s.t < s.mv.dur + 0.1);

    for (const g of gifts) {
      g.t += dt;
      if (g.wait > 0) { g.wait -= dt; continue; }
      g.x = g.isl.x + g.ox;
      if (!g.landed) {
        g.vy = Math.min(1500, g.vy + 2200 * dt); g.y += g.vy * dt;
        if (Math.random() < 0.4) fx.add({ x: g.x + rand(-12, 12), y: g.y - 20, vy: -rand(20, 60), color: '#ffffff', size: rand(2, 4), life: 0.4, add: false });
        if (g.y >= g.isl.top) {
          g.landed = true; g.y = g.isl.top; g.squash = 1;
          nova(g.owner, g.x, g.y - 24, { radius: g.mv.radius, dmg: g.mv.dmg, knock: g.mv.knock, lift: g.mv.lift, chill: g.mv.chill }, g.el);
          Sfx.thud();
        }
        continue;
      }
      g.y = g.isl.top; g.life -= dt; g.squash = Math.max(0, g.squash - dt * 3.5);
      const f = g.taker, c = f.center();
      if (g.squash < 0.4 && f.alive && !f.gone && Math.abs(c.x - g.x) < 46 && Math.abs(c.y - (g.y - 30)) < 78) openGift(g);
      else if (g.life <= 0) { g.dead = true; fx.burst(g.x, g.y - 16, '#ffffff', 8, 140, { add: false }); }
    }
    gifts = gifts.filter(g => !g.dead);
    updateMerry(dt);
  }

  // one reindeer, facing right, origin at the shoulder; ph drives the gallop
  function drawReindeer(c, x, ph, lead) {
    const bob = Math.sin(ph) * 3;
    c.save(); c.translate(x, bob);
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = '#6b4431'; c.lineWidth = 5;
    c.beginPath();
    for (const [lx, o] of [[-20, 0], [-13, 1.1], [15, 2.6], [21, 3.6]]) { const a = Math.sin(ph + o) * 0.75, kx = lx + Math.sin(a) * 13, ky = 7 + Math.cos(a) * 13; c.moveTo(lx, 5); c.lineTo(kx, ky); c.lineTo(kx + Math.sin(a - 0.6) * 13, ky + Math.cos(a - 0.6) * 13); }
    c.stroke();
    c.fillStyle = '#8f5f44';
    c.beginPath(); c.ellipse(0, 0, 28, 12.5, 0, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(14, -8); c.lineTo(29, -31); c.lineTo(39, -26); c.lineTo(27, 6); c.closePath(); c.fill();
    c.beginPath(); c.ellipse(40, -30, 12, 7, 0.25, 0, TAU); c.fill();
    c.fillStyle = '#f3e6d8'; c.beginPath(); c.ellipse(-28, -5, 6, 4, -0.6, 0, TAU); c.fill();
    c.strokeStyle = '#e9d3b4'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(33, -36); c.lineTo(26, -53); c.lineTo(31, -62); c.moveTo(28, -48); c.lineTo(18, -54); c.moveTo(38, -37); c.lineTo(40, -52); c.lineTo(48, -59); c.stroke();
    c.strokeStyle = '#e2394b'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(17, -11); c.lineTo(20, 9); c.stroke();
    c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(19, 10, 3.4, 0, TAU); c.fill();
    c.fillStyle = '#2a1a16'; c.beginPath(); c.arc(41, -32, 1.8, 0, TAU); c.fill();
    c.fillStyle = lead ? '#ff4d5e' : '#2a1a16'; c.beginPath(); c.arc(51, -27, lead ? 4.6 : 3, 0, TAU); c.fill();
    if (lead) { c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff4d5e', 51, -27, 22, 0.8); c.globalCompositeOperation = 'source-over'; }
    c.restore();
  }
  function drawSleigh(c, s) {
    if (s.t < 0) return;
    c.save();
    c.translate(s.x, s.y); c.scale(s.dir * s.s, s.s); c.rotate(s.tilt);
    // twin ribbons of light left by the runners
    c.globalCompositeOperation = 'lighter';
    for (const [y, w, col] of [[37, 5, 'rgba(255,211,77,0.38)'], [28, 3, 'rgba(255,255,255,0.3)']]) { c.fillStyle = col; c.beginPath(); c.moveTo(-120, y - w); c.lineTo(-120, y + w); c.lineTo(-400, y + 6 + Math.sin(s.t * 8) * 8); c.closePath(); c.fill(); }
    c.globalCompositeOperation = 'source-over';
    // reins
    c.strokeStyle = '#ffd34d'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-46, -14); c.quadraticCurveTo(-10, 8, 34, -8); c.lineTo(118, -8); c.stroke();
    drawReindeer(c, 28, s.t * 17 + s.i, false);
    drawReindeer(c, 112, s.t * 17 + s.i + 1.4, s.i === 0);
    // sack and presents
    c.fillStyle = '#9b6a3e'; c.beginPath(); c.moveTo(-134, 4); c.quadraticCurveTo(-146, -44, -118, -48); c.quadraticCurveTo(-90, -46, -92, 4); c.closePath(); c.fill();
    for (const [x, y, z, col] of [[-133, -60, 17, '#2fa35a'], [-113, -66, 20, '#4aa8ff']]) { c.fillStyle = col; c.fillRect(x, y, z, z); c.fillStyle = '#ffd34d'; c.fillRect(x + z * 0.4, y, z * 0.2, z); }
    // the driver: coat, beard, hat
    c.fillStyle = '#e2394b'; c.beginPath(); c.ellipse(-70, -20, 19, 24, 0, 0, TAU); c.fill();
    c.strokeStyle = '#e2394b'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(-64, -26); c.lineTo(-46, -15); c.stroke();
    c.fillStyle = '#f7d3bd'; c.beginPath(); c.arc(-66, -50, 11, 0, TAU); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(-61, -42, 11, 10, 0.2, 0, TAU); c.fill();
    c.fillStyle = '#e2394b'; c.beginPath(); c.moveTo(-79, -56); c.quadraticCurveTo(-74, -76, -98, -72 + Math.sin(s.t * 14) * 4); c.quadraticCurveTo(-68, -92, -54, -57); c.closePath(); c.fill();
    c.fillStyle = '#ffffff'; c.fillRect(-81, -60, 28, 6); c.beginPath(); c.arc(-98, -71 + Math.sin(s.t * 14) * 4, 5, 0, TAU); c.fill();
    // the sleigh body, a lighter rim, then the gold runner
    c.fillStyle = '#c92a3d'; c.beginPath(); c.moveTo(-146, -26); c.quadraticCurveTo(-138, 26, -108, 26); c.lineTo(-56, 26); c.quadraticCurveTo(-28, 24, -28, -20); c.quadraticCurveTo(-44, -16, -52, -2); c.lineTo(-118, -2); c.quadraticCurveTo(-130, -8, -146, -26); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.beginPath(); c.moveTo(-134, 8); c.quadraticCurveTo(-126, 26, -108, 26); c.lineTo(-56, 26); c.quadraticCurveTo(-40, 25, -34, 8); c.closePath(); c.fill();
    c.strokeStyle = '#ffe2a0'; c.lineWidth = 3; c.beginPath(); c.moveTo(-146, -26); c.quadraticCurveTo(-130, -8, -118, -2); c.lineTo(-52, -2); c.quadraticCurveTo(-44, -16, -28, -20); c.stroke();
    c.strokeStyle = '#ffd34d'; c.lineWidth = 4; c.beginPath(); c.moveTo(-142, 38); c.lineTo(-34, 38); c.quadraticCurveTo(-12, 37, -14, 20); c.moveTo(-112, 26); c.lineTo(-112, 38); c.moveTo(-60, 26); c.lineTo(-60, 38); c.stroke();
    c.restore();
  }

  function drawBuffGift(c, g) {
    if (g.wait > 0) return;
    const G = GIFTS[g.type], q = g.squash, k = g.landed && g.life < 2 ? 0.45 + 0.55 * Math.abs(Math.sin(time * 6)) : 1;
    const bob = g.landed ? Math.sin(g.t * 3) * 2 + 3 : 0, w = 34 * (1 + q * 0.3), h = 28 * (1 - q * 0.35);
    if (!g.landed) {   // where it will land
      c.globalAlpha = 0.5; c.strokeStyle = G.color; c.lineWidth = 2.5; c.beginPath(); c.ellipse(g.x, g.isl.top, g.mv.radius * 0.55, 8, 0, 0, TAU); c.stroke(); c.globalAlpha = 1;
    }
    c.save(); c.translate(g.x, g.y - bob); c.globalAlpha = k;
    if (g.landed) { c.globalCompositeOperation = 'lighter'; Glow.draw(c, G.color, 0, -16, g.type === 'merry' ? 80 : 46, 0.5); c.globalCompositeOperation = 'source-over'; }
    drawBox(c, w, h, G.color, g.type === 'merry' ? '#e2394b' : '#fff6e0');
    c.restore(); c.globalAlpha = 1;
  }
  // a wrapped box standing on y = 0
  function drawBox(c, w, h, col, ribbon) {
    c.fillStyle = col; c.beginPath(); c.roundRect(-w / 2, -h, w, h, 3); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(-w / 2, -h + 9, w, 3);
    c.fillStyle = col; c.beginPath(); c.roundRect(-w / 2 - 3, -h - 1, w + 6, 10, 2.5); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.roundRect(-w / 2 - 3, -h - 1, w + 6, 4, 2); c.fill();
    c.fillStyle = ribbon; c.fillRect(-3, -h - 1, 6, h + 1);
    c.strokeStyle = ribbon; c.lineWidth = 3; c.beginPath(); c.ellipse(-7, -h - 6, 6.5, 4, 0.45, 0, TAU); c.ellipse(7, -h - 6, 6.5, 4, -0.45, 0, TAU); c.stroke();
  }

  function drawSanta(c) {
    for (const g of gifts) drawBuffGift(c, g);
    for (const s of sleighs) drawSleigh(c, s);
    if (merry) {
      const M = merry, u = Math.min(1, M.t * 3), r = 46 + Math.sin(M.t * 9) * 4;
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ffd34d', M.x, M.y - 60, 150 * u, 0.55); c.globalCompositeOperation = 'source-over';
      // a turning star over the open present, with a ring that empties as the casts run out
      c.save(); c.translate(M.x, M.y); c.scale(u, u); drawBox(c, 40, 26, '#e2394b', '#ffd34d');
      c.translate(0, -62); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * M.queue.length / M.total); c.stroke();
      c.rotate(M.t * 1.6); c.fillStyle = '#ffd34d'; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 11 : 25; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
      c.closePath(); c.fill(); c.restore();
    }
    for (const f of player ? enemies.concat([player]) : enemies) {
      if (!f.alive || f.gone) continue;
      const hd = f.head();
      if (f.status.naughty > 0 && !f.isPlayer) {   // the list: a small card beside the health bar
        const x = hd.x + 32 * Math.max(1, f.s), y = hd.y - 24 * f.s - 24;
        c.globalAlpha = Math.min(1, f.status.naughty * 2);
        c.fillStyle = '#fff6e0'; c.beginPath(); c.roundRect(x, y, 15, 19, 2.5); c.fill();
        c.strokeStyle = '#e2394b'; c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + 4.5, y + 6); c.lineTo(x + 10.5, y + 13); c.moveTo(x + 10.5, y + 6); c.lineTo(x + 4.5, y + 13); c.stroke();
        c.globalAlpha = 1;
      }
      if (f.gift) {   // active present buffs: one pip each, its rim running down
        const on = GIFT_COMMON.filter(k => f.gift[k] > 0), y = hd.y - 24 * f.s - (f.isPlayer ? 60 : 38);
        on.forEach((k, i) => {
          const x = hd.x + (i - (on.length - 1) / 2) * 22;
          c.fillStyle = 'rgba(20,18,28,0.8)'; c.beginPath(); c.arc(x, y, 9.5, 0, TAU); c.fill();
          c.strokeStyle = GIFTS[k].color; c.lineWidth = 2.5; c.lineCap = 'butt'; c.beginPath(); c.arc(x, y, 8, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(f.gift[k] / GIFT_DUR, 0, 1)); c.stroke();
          c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
          if (k === 'damage') { c.moveTo(x - 3, y + 3); c.lineTo(x + 3.5, y - 3.5); c.moveTo(x - 3.5, y); c.lineTo(x, y + 3.5); }
          else if (k === 'speed') { c.moveTo(x - 3.5, y - 3); c.lineTo(x - 0.5, y); c.lineTo(x - 3.5, y + 3); c.moveTo(x + 0.5, y - 3); c.lineTo(x + 3.5, y); c.lineTo(x + 0.5, y + 3); }
          else if (k === 'jump') { c.moveTo(x - 3, y); c.lineTo(x, y - 3.5); c.lineTo(x + 3, y); c.moveTo(x, y - 3); c.lineTo(x, y + 4); }
          else { c.moveTo(x, y - 4); c.lineTo(x, y); c.lineTo(x + 3, y + 1.5); }
          c.stroke();
        });
      }
    }
  }

  /* --------------------------------------------------------- Firework
     Lift Off straps a rocket to each foe; Midnight dims the sky, sweeps a giant clock to twelve
     and rains a finale of shells. All the sparks come from one FireworkShow (js/newyear.js). */
  const LITE = matchMedia('(pointer: coarse)').matches ? 0.65 : 1;   // fewer sparks on phones
  function fwBurst(x, y, size, o = {}) { shells.burst(x, y, Object.assign({ size, dense: (merry ? 0.4 : 1) * LITE }, o)); }
  // the damage of a burst, without nova's own ring and whoosh on top of the sparks
  function fwBlast(f, x, y, B, el, hits, cap = 9) {
    for (const t of opponents(f)) {
      if (blocked(t) || t.gone || !t.alive) continue;
      const c = t.center();
      if (dist(x, y, c.x, c.y) > B.r + 30 * t.s) continue;
      if (hits) { const n = hits.get(t) || 0; if (n >= cap) continue; hits.set(t, n + 1); }
      applyHit(f, t, { mv: null, el, dmg: B.dmg, knock: B.knock, lift: B.lift, dirX: Math.sign(c.x - x) || f.facing, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y });
    }
  }
  function startLiftoff(f, mv, el) {
    const c = f.center();
    const foes = opponents(f).filter(t => t.alive && !blocked(t) && !t.gone && !t.engulf && !lifts.some(l => l.t === t) && dist(t.center().x, t.center().y, c.x, c.y) < mv.radius)
      .sort((a, b) => dist(a.center().x, a.center().y, c.x, c.y) - dist(b.center().x, b.center().y, c.x, c.y)).slice(0, mv.n);
    if (!foes.length) { Sfx.denied(); f.cds[mv.id] = 0.5; return; }
    foes.forEach((t, i) => {
      const tc = t.center();
      lifts.push({ owner: f, mv, el, t, age: -i * 0.06, fly: -1, tick: 0, power: t.kind === 'boss' ? 0.35 : t.isPlayer || t.ai && t.ai.rival ? 0.55 : t.kind === 'brute' ? 0.8 : 1, x: tc.x, y: tc.y, col: NY_COLS[i % NY_COLS.length] });
      fx.arc(f.hand().x, f.hand().y, tc.x, tc.y, '#ffd15c', 0.18);
    });
    Sfx.charge();
  }
  function startMidnight(f, mv, el, tx, ty) {
    midnights.push({ owner: f, mv, el, t: 0, n: 0, next: mv.wait, x: f.center().x, y: Math.max(f.center().y - 90, 230), tx, ty, hits: new Map(), tick: 0 });
    Sfx.nyTick(0);
  }
  function updateFireworks(dt) {
    shells.update(dt);
    for (const L of lifts) {
      const t = L.t, mv = L.mv;
      L.age += dt;
      if (!t.alive || t.gone) { if (L.fly < 0 || t.gone) { L.dead = true; continue; } }
      const c = t.center(); L.x = c.x; L.y = c.y;
      if (L.fly < 0) {
        const step = Math.floor(Math.max(0, L.age) / (mv.fuse / 3));
        if (L.age > 0 && step >= L.tick && L.tick < 3) { L.tick++; fx.text(c.x, c.y - 105 * t.s, String(4 - L.tick), L.col, 26 + L.tick * 5, { dur: 0.3, life: 0.4, max: 0.4 }); Sfx.nyTick(L.tick % 2); }
        if (Math.random() < dt * 45) fx.add({ kind: 'spark', x: c.x - t.facing * 18, y: c.y + 34 * t.s, vx: rand(-90, 90), vy: rand(20, 160), color: pick(['#ffe9a8', '#ff9a4a']), size: rand(2, 4), life: 0.25 });
        if (L.age < mv.fuse) continue;
        L.fly = 0; L.y0 = c.y; t.action = null; Sfx.nyRise(); shake = Math.max(shake, 7);
        fx.burst(c.x, c.y + 40, '#ffb347', 14, 300, { kind: 'flame', size: 9 }); fx.ring(c.x, c.y + 40, '#ffd15c', 70, 0.3, 6);
      }
      L.fly += dt;
      const v = -mv.launch * Math.sqrt(L.power), up = 0.46;
      if (t.mode === 'active') { t.root.vy = v; t.root.vx *= Math.pow(0.05, dt); t.root.grounded = false; t.root.plat = null; t.knockT = Math.max(t.knockT || 0, 0.25); }
      else { const q = t.pts[P.PELVIS]; if ((q.y - q.py) * 60 > v * 0.6) t.impulse(P.PELVIS, 0, v * 0.3, 1); }
      for (let i = 0; i < 2; i++) fx.add({ kind: 'flame', x: c.x + rand(-7, 7), y: c.y + 44 * t.s, vx: rand(-50, 50), vy: rand(180, 420), color: pick(['#ffd15c', '#ff8a3d', '#fff1c4']), size: rand(6, 10), life: rand(0.2, 0.38), drag: 2 });
      if (L.fly < up * (0.6 + L.power * 0.4) && c.y > 95) continue;
      L.dead = true;
      if (t.mode === 'active') t.root.vy = -120;
      fwBurst(c.x, c.y, mv.blast.r * 1.25, { type: pick(['peony', 'double', 'chrys']), color: L.col }); fwBurst(c.x, c.y, mv.blast.r * 0.9, { type: 'ring', color: '#ffffff' });
      Sfx.nyBoom(0.9); shake = Math.max(shake, 11); hitstop = Math.max(hitstop, 0.04);
      applyHit(L.owner, t, { mv, el: L.el, dmg: mv.dmg, knock: mv.knock, lift: mv.lift, dirX: Math.sign(c.x - L.owner.root.x) || 1, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y });
      const near = new Map([[t, 9]]);
      fwBlast(L.owner, c.x, c.y, mv.blast, L.el, near);
    }
    if (lifts.length) lifts = lifts.filter(l => !l.dead);
    for (const M of midnights) {
      const mv = M.mv;
      M.t += dt;
      if (M.t < mv.wait) { M.tick -= dt; if (M.tick <= 0) { M.tick = lerp(0.24, 0.08, M.t / mv.wait); Sfx.nyTick((M.alt = !M.alt) ? 1 : 0); } continue; }
      if (!M.struck) {
        M.struck = true; Sfx.nyChime(0); Sfx.nyBoom(1.2); shake = Math.max(shake, 14); realmFlash = Math.max(realmFlash, merry ? 0.05 : 0.4);
        fwBurst(M.x, M.y, 190, { type: 'chrys', color: '#ffd15c' }); fwBurst(M.x, M.y, 120, { type: 'ring', color: '#ffffff' });
        if (M.owner.isPlayer && !M.owner.src && !preview) shells.burst(800, 105, { type: 'shape', pts: nyTextPoints(String(new Date(Date.now()).getFullYear()), 420, 9), color: '#ffe2a0', size: 90, life: 2.2, lw: 1.1 });
      }
      M.next -= dt;
      while (M.n < mv.n && M.t - mv.wait > M.n * 0.1) {
        const i = M.n++, foes = opponents(M.owner).filter(t => t.alive && !blocked(t) && !t.gone);
        let x, y;
        if (foes.length && i % 4 !== 3) { const c = foes[i % foes.length].center(); x = c.x + rand(-45, 45); y = c.y + rand(-55, 25); }
        else { x = M.tx + rand(-260, 260); y = M.ty + rand(-150, 60); }
        shells.launch(x + rand(-220, 220), view.y0 - 40, x, y, { dur: 0.3, type: NY_SHOW[i % NY_SHOW.length], color: NY_COLS[i % NY_COLS.length], size: mv.radius * 1.15, dense: (merry ? 0.4 : 0.9) * LITE, onBurst: () => {
          if (state === 'done') return;
          Sfx.nyBoom(i === mv.n - 1 ? 1.2 : 0.6); if (i % 4 === 0) Sfx.nyCrackle(); shake = Math.max(shake, 8);
          fwBlast(M.owner, x, y, { r: mv.radius, dmg: mv.dmg, knock: mv.knock, lift: mv.lift }, M.el, M.hits, mv.maxHits);
        } });
      }
    }
    if (midnights.length) midnights = midnights.filter(M => M.t < M.mv.wait + 2.4);
  }
  function drawFireworks(c) {
    for (const M of midnights) {
      const mv = M.mv, u = clamp(M.t / mv.wait, 0, 1), open = easeOutBack(Math.min(1, M.t / 0.22)), after = clamp((M.t - mv.wait) / 0.4, 0, 1), a = (1 - after) * Math.min(1, M.t / 0.15);
      if (a <= 0 || merry) continue;
      const R = 118 * open * (1 + after * 0.8), ang = easeInOut(u);
      c.save(); c.translate(M.x, M.y);
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ffd15c', 0, 0, R * 2, 0.35 * a); c.globalCompositeOperation = 'source-over';
      c.globalAlpha = a * 0.55; c.fillStyle = '#141a46'; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
      c.globalAlpha = a; c.strokeStyle = '#ffd98a'; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
      for (let i = 1; i <= 12; i++) { const q = i / 12 * TAU, on = u * 12 >= i - 0.4, r1 = R * 0.84; c.fillStyle = on ? '#fff6dc' : 'rgba(255,217,138,0.35)'; c.beginPath(); c.arc(Math.sin(q) * r1, -Math.cos(q) * r1, i % 3 ? 4 : 6.5, 0, TAU); c.fill(); }
      c.restore(); c.globalAlpha = a;
      NewYearArt.hands(c, ang * 720 - 0.001, { at: { x: M.x, y: M.y, r: R * 0.86 }, color: '#fff1c8' });
      c.globalAlpha = 1;
    }
    for (const L of lifts) {
      if (L.age < 0) continue;
      const t = L.t, s = t.s, k = easeOutBack(Math.min(1, L.age / 0.18)), x = L.x - t.facing * 15 * s, y = L.y - 6, jit = L.fly >= 0 ? rand(-1.5, 1.5) : 0;
      c.save(); c.translate(x + jit, y); c.scale(s * k, s * k);
      c.fillStyle = '#31408f'; c.beginPath(); c.moveTo(-9, 12); c.lineTo(-18, 30); c.lineTo(-7, 26); c.moveTo(9, 12); c.lineTo(18, 30); c.lineTo(7, 26); c.fill();
      c.fillStyle = L.col; c.beginPath(); c.roundRect(-9, -28, 18, 56, 3); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(-9, -14, 18, 5); c.fillRect(-9, 6, 18, 5);
      c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(3, -28, 6, 56);
      c.fillStyle = '#fff1c4'; c.beginPath(); c.moveTo(-12, -27); c.lineTo(0, -46); c.lineTo(12, -27); c.closePath(); c.fill();
      if (L.fly < 0) {
        const left = 1 - clamp(L.age / L.mv.fuse, 0, 1);
        c.strokeStyle = '#e8d9b8'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 28); c.quadraticCurveTo(4, 36, 2 + 10 * left, 30 + 18 * left); c.stroke();
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ffb347', 2 + 10 * left, 30 + 18 * left, 16, 0.9);
      }
      c.restore();
    }
    // Midnight Rush: where the next shells will land
    for (const w of nyWarn) {
      const u = clamp(w.t / w.dur, 0, 1), y = w.isl.top, x = w.isl.x + w.ox;
      c.globalAlpha = 0.16 + u * 0.16; c.fillStyle = '#ff5f6f'; c.beginPath(); c.ellipse(x, y - 2, w.r, 13, 0, 0, TAU); c.fill();
      c.globalAlpha = 0.95; c.strokeStyle = '#ff8a94'; c.lineWidth = 3; c.beginPath(); c.ellipse(x, y - 2, w.r, 13, 0, 0, TAU); c.stroke();
      c.strokeStyle = '#ffe9a8'; c.beginPath(); c.ellipse(x, y - 2, Math.max(1, w.r * (1 - u)), Math.max(1, 13 * (1 - u)), 0, 0, TAU); c.stroke();
      c.globalAlpha = 0.5 + 0.4 * Math.sin(time * 18); c.fillStyle = '#ffe9a8'; c.beginPath(); c.moveTo(x - 9, y - 58); c.lineTo(x + 9, y - 58); c.lineTo(x, y - 42); c.closePath(); c.fill();
      c.globalAlpha = 1;
    }
    shells.draw(c, 1, !!merry);
  }

  function drawSpecials(c) {
    drawGeysers(c);
    drawNewPowers(c);
    drawGlitch(c);
    drawSanta(c);
    drawFireworks(c);
    for (const d of dragons) drawDragon(c, d);
    for (const e of eruptions) {
      if (e.done) continue;
      // ground crack glows brighter just before the pillar bursts
      const k = 1 - clamp(e.t / Math.max(0.05, e.warn), 0, 1);
      c.globalCompositeOperation = 'lighter';
      Glow.draw(c, '#ff6a2a', e.x, e.y - 4, 30 + k * 30, 0.35 + k * 0.5);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = rgba('#ffb347', 0.5 + k * 0.5);
      c.beginPath(); c.ellipse(e.x, e.y - 2, 14 + k * 26, 3, 0, 0, TAU); c.fill();
    }
    for (const w of walls) drawPrismWall(c, w);
    for (const m of mines) {
      const armed = m.t >= m.arm;
      c.fillStyle = '#2fb0a8';
      c.beginPath(); c.moveTo(m.x - 12, m.y); c.lineTo(m.x - 8, m.y - 12); c.lineTo(m.x, m.y - 18); c.lineTo(m.x + 9, m.y - 11); c.lineTo(m.x + 12, m.y); c.closePath(); c.fill();
      c.fillStyle = '#9ff0e8';
      c.beginPath(); c.moveTo(m.x - 8, m.y - 12); c.lineTo(m.x, m.y - 18); c.lineTo(m.x + 2, m.y - 6); c.closePath(); c.fill();
      if (armed) { c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#9ff0e8', m.x, m.y - 9, 16, 0.4 + 0.4 * Math.abs(Math.sin(time * 6))); c.globalCompositeOperation = 'source-over'; }
    }
    for (const r of resonances) {
      if (!r.target.alive) continue;
      const tc = r.target.center(), k = r.t / r.max;
      c.strokeStyle = rgba('#ffc6a8', 0.9 - k * 0.5); c.lineWidth = 2.5;
      for (let i = 0; i < 2; i++) { c.beginPath(); c.arc(tc.x, tc.y, 22 + (k * 50 + i * 18) % 60, 0, TAU); c.stroke(); }
    }
    const fighters = player ? enemies.concat([player]) : enemies;
    for (const f of fighters) {
      if (!f.orbit) continue;
      const o = f.orbit, cc = f.center();
      for (let k = 0; k < o.mv.n; k++) {
        const a = o.a + k * TAU / o.mv.n, sx = cc.x + Math.cos(a) * o.mv.orbitR, sy = cc.y + Math.sin(a) * o.mv.orbitR * 0.8;
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff8ad8', sx, sy, 22, 0.8); c.globalCompositeOperation = 'source-over';
        c.save(); c.translate(sx, sy); c.rotate(time * 6 + k);
        c.fillStyle = '#ffe6f7'; c.beginPath();
        for (let i = 0; i < 10; i++) { const b = i / 10 * TAU, rr = i % 2 ? 5 : 12; c.lineTo(Math.cos(b) * rr, Math.sin(b) * rr); }
        c.closePath(); c.fill(); c.restore();
      }
    }
  }

  function updateStrikes(dt) {
    for (const s of strikes) {
      s.t -= dt;
      if (s.t > 0) { if (s.target && s.target.alive) s.x = lerp(s.x, s.target.center().x, 0.2); continue; }
      s.done = true;
      const t = s.target;
      const tx = t ? t.center().x + (s.owner.isPlayer ? 0 : rand(-30, 30)) : s.x;
      const ty = t ? t.center().y : s.y;
      if (s.mv.style === 'sun') { fx.add({ kind: 'beam', x: tx, y: ty + 70, color: '#ffe48a', size: 34, life: 0.5 }); Sfx.beam(); }
      else if (s.mv.style === 'meteor') { fx.chunks(tx, ty, '#7a4a6e', 18, 520, 10); fx.ring(tx, ty, '#ff8ad8', 120, 0.45, 12); fx.burst(tx, ty, '#ffb36b', 24, 360); Sfx.boom(1); }
      else if (s.mv.style === 'beam') { const SE = ELEMENT_BY_ID[s.el] || NEUTRAL; fx.add({ kind: 'beam', x: tx, y: ty + 70, color: SE.color, size: 30, life: 0.45 }); fx.ring(tx, ty, SE.color, 90, 0.4, 8); Sfx.beam(); }
      else { fx.arc(tx + rand(-60, 60), -80, tx, ty, '#a77bff', 0.35); fx.arc(tx + rand(-40, 40), -80, tx, ty, '#fff27a', 0.25); Sfx.zap(); }
      fx.burst(tx, ty, s.mv.style === 'sun' ? '#fff3b0' : s.mv.style === 'beam' || s.mv.style === 'meteor' && s.el !== 'arcane' ? (ELEMENT_BY_ID[s.el] || NEUTRAL).color : '#fff27a', 22, 320);
      shake = Math.max(shake, 7);
      for (const o of opponents(s.owner)) {
        if (!o.alive || blocked(o)) continue;
        const c = o.center();
        if (Math.abs(c.x - tx) < 48 * o.s && c.y < ty + 120) applyHit(s.owner, o, { mv: s.mv, el: s.el, dmg: s.mv.dmg, knock: s.mv.knock, lift: s.mv.lift, dirX: Math.sign(c.x - tx) || 1, dirY: 0.5, idx: P.HEAD, px: c.x, py: c.y });
      }
    }
    strikes = strikes.filter(s => !s.done);
  }

  /* --------------------------------------------------------- pickups */
  const PICKUPS = { heal: { color: '#ff7a8a' }, power: { color: '#62b6ff' }, essence: { color: '#ffd76a' } };
  function spawnPickup() {
    const r = Math.random();
    const type = r < 0.45 ? 'heal' : r < 0.72 ? 'power' : 'essence';
    const isl = pick(islands);
    pickups.push({ type, isl, ox: rand(-isl.w * 0.35, isl.w * 0.35), oy: -rand(130, 200), x: isl.x, y: isl.top - 150, t: rand(0, 6), life: 12, dead: false });
  }
  function collectPickup(p) {
    if (p.dead || !player || !player.alive) return;
    p.dead = true;
    const def = PICKUPS[p.type];
    fx.burst(p.x, p.y, def.color, 24, 300);
    fx.ring(p.x, p.y, def.color, 70, 0.4);
    Sfx.pickup();
    if (p.type === 'heal') heal(player, player.maxHp * 0.25);
    else if (p.type === 'power') { for (const k in player.cds) player.cds[k] = 0; fx.text(p.x, p.y - 30, 'Powers ready!', def.color, 24); }
    else grantEssence(5, p.x, p.y - 30);
  }

  /* ---------------------------------------------------------- twists */
  // the runtime half of the stage twists (the data half is in realms.js)
  const LOWGRAV = 0.6;
  function updateTwist(dt) {
    if (!run || state !== 'play') return;
    if (run.twist === 'gale') {
      // a gust every few seconds: 1.3 s of warning arrows, then 2.4 s of wind
      const G = run.gust || (run.gust = { t: 3.5, phase: 'calm', dir: 1 });
      G.t -= dt;
      if (G.t <= 0) {
        if (G.phase === 'calm') { G.phase = 'warn'; G.t = 1.3; G.dir = (run.gustN = (run.gustN || 0) + 1) % 3 === 0 ? -G.dir : Math.random() < 0.5 ? 1 : -1; Sfx.whoosh(); }
        else if (G.phase === 'warn') { G.phase = 'blow'; G.t = 2.4; shake = Math.max(shake, 4); }
        else { G.phase = 'calm'; G.t = rand(3.2, 4.6); }
      }
      if (G.phase === 'blow') {
        for (const f of player ? enemies.concat([player]) : enemies) {
          if (!f.alive || f.decor || f.mode !== 'active') continue;
          f.root.vx += G.dir * (f.root.grounded ? 1500 : 1100) * dt / Math.max(0.6, f.weight);
        }
        if (Math.random() < dt * 60) fx.add({ x: G.dir > 0 ? view.x0 - 20 : view.x0 + view.w + 20, y: rand(view.y0 + 60, view.y0 + view.h - 120), vx: G.dir * rand(900, 1400), vy: rand(-20, 20), color: pick(['rgba(255,255,255,0.7)', realm.fog]), size: rand(2, 4), life: 1.4 });
      }
    }
  }
  function drawTwistWorld(c) {
    if (!run) return;
    for (const e of enemies) if (e.alive && e.elite) {
      // Elite: a pulsing aura and a crown marker
      const q = e.center(), pulse = 0.5 + Math.sin(time * 5) * 0.2;
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, e.accent, q.x, q.y, 120 * e.s, 0.35 * pulse); c.globalCompositeOperation = 'source-over';
    }
    const G = run.gust;
    if (run.twist === 'gale' && G && G.phase !== 'calm') {
      // big chevrons sweeping across the top of the arena in the wind's direction
      const a = G.phase === 'warn' ? 0.35 + Math.sin(time * 14) * 0.25 : 0.55;
      c.save(); c.globalAlpha = a; c.fillStyle = '#ffffff'; c.strokeStyle = 'rgba(20,18,28,0.6)'; c.lineWidth = 4; c.lineJoin = 'round';
      const y = view.y0 + 150, span = view.w, off = (time * 420 * G.dir) % 160;
      for (let x = view.x0 - 160; x < view.x0 + span + 160; x += 160) {
        const cx = x + off;
        c.beginPath(); c.moveTo(cx - G.dir * 18, y - 26); c.lineTo(cx + G.dir * 18, y); c.lineTo(cx - G.dir * 18, y + 26); c.lineTo(cx - G.dir * 2, y); c.closePath(); c.stroke(); c.fill();
      }
      c.restore();
    }
  }
  function drawTwistScreen(c) {
    if (!run || run.twist !== 'night' || !player) return;
    // Nightfall: everything dark except a pool of light around the hero (and faint glows on foes)
    const p = player.chest(), sx = p.x * cam.k + cam.ox, sy = p.y * cam.k + cam.oy, R = 260 * cam.k;
    const g = c.createRadialGradient(sx, sy, R * 0.35, sx, sy, R);
    g.addColorStop(0, 'rgba(4,6,16,0)'); g.addColorStop(1, 'rgba(4,6,16,0.86)');
    c.fillStyle = g; c.fillRect(0, 0, view.cw, view.ch);
    c.globalCompositeOperation = 'lighter';
    for (const e of enemies) if (e.alive && !e.decor) { const q = e.head(); Glow.draw(c, e.accent, q.x * cam.k + cam.ox, q.y * cam.k + cam.oy, 26 * cam.k, 0.55); }
    c.globalCompositeOperation = 'source-over';
  }

  /* -------------------------------------------------------- Winterfest */
  // the event chapter's own game modes (data in winterfest.js)
  const GIFT_COLS = [['#e2394b', '#ffd34d'], ['#2f9e62', '#ffffff'], ['#4f8cff', '#ffd34d'], ['#ffcf4a', '#e2394b'], ['#b46bff', '#7fe0ff']];
  function setupEvent(tutorial) {
    const def = stageDef, i = run.evI;
    if (def.ny) { run.ev = { mode: 'midnight', ny: { left: def.n, score: 0, strike: 7, sec: 99 }, n: def.n, d: def.d, trickleT: 1, spawned: 0 }; return; }
    const ev = run.ev = { mode: tutorial ? 'tut' : def.mode, n: def.n, d: def.d, gifts: null, snow: null, left: 0, trickleT: 2.2, spawned: 0, tut: null };
    if (tutorial) { ev.tut = { phase: 'intro' }; return; }
    if (def.mode === 'gifts') { ev.gifts = { need: def.n, got: 0, list: [], spawnT: 0.4 }; }
    if (def.mode === 'snowman') makeSnowman(def.snowmanHp, def.n);
  }
  function makeSnowman(hp, secs) {
    const isl = islands[0];
    run.ev.snow = { isl, ox: 0, hp, max: hp, hitT: 0, wob: 0 };
    run.ev.left = secs;
    if (player) { const sp = spawnPoint(); if (Math.abs(player.root.x - sp.x) < 60) teleport(player, sp.x - 150, player.root.y); }
  }
  function placeGift(near) {
    const g = run.ev.gifts;
    // spread presents out: prefer an island other than the hero's, away from the last one
    const pool = islands.filter(isl => !near || isl !== (player && player.root.plat));
    const isl = pick(pool.length ? pool : islands);
    const ox = rand(-isl.w * 0.38, isl.w * 0.38);
    const [col, rib] = pick(GIFT_COLS);
    g.list.push({ isl, ox, t: rand(0, 6), col, rib, born: 0 });
  }
  function giftAt(x, y) {
    const isl = platformBelow(x, y - 5, 900) || nearestIsland(x);
    const [col, rib] = pick(GIFT_COLS);
    run.ev.gifts.list.push({ isl, ox: clamp(x - isl.x, -isl.w * 0.42, isl.w * 0.42), t: 0, col, rib, born: 0 });
  }
  function eventKill(t, c, ringout) {
    const ev = run.ev;
    hooks.onEventKill && hooks.onEventKill();
    if (ev.ny && ev.ny.left > 0) {
      const pts = (ringout ? 2 : 1) * (ev.ny.left <= 10 ? 2 : 1);
      ev.ny.score += pts;
      const at = player ? player.head() : c; fx.text(clamp(ringout ? at.x : c.x, 60, W - 60), clamp((ringout ? at.y : c.y) - 70, 90, H - 90), '+' + pts, '#ffd15c', 24 + pts * 5, { dur: 0.9 });
    }
    // Gift Rush: a defeated Krampling sometimes drops a present
    if (ev.gifts && ev.gifts.got + ev.gifts.list.length < ev.gifts.need + 1 && Math.random() < 0.35 && !t.gone) giftAt(c.x, c.y);
  }
  function trickle(dt, raiders) {
    const ev = run.ev, tr = stageDef.trickle;
    if (!tr) return;
    ev.trickleT -= dt;
    if (ev.trickleT > 0 || aliveEnemies().length + spawns.length >= (ev.cap || tr.cap)) return;
    ev.trickleT = tr.every * rand(0.85, 1.15);
    const spec = Object.assign(tr.spec(), ev.weak ? { d: 0.08, hpMul: 0.55 } : {});
    ev.spawned++;
    if (raiders && ev.spawned % 3 !== 0) {
      // raiders walk in from the ends of the snowman's island
      spec.raider = true;
      const isl = islands[0], side = Math.random() < 0.5 ? -1 : 1;
      spawns.push({ spec, isl, ox: side * (isl.w / 2 - 50), t: 1.0, el: spec.element });
    } else queueSpawn(spec);
  }
  function card(key, then) {
    // the how-to pauses on a card; the UI resumes it
    paused = true;
    const go = () => { paused = false; then && then(); };
    if (hooks.onEventCard) hooks.onEventCard(key, go); else go();
  }
  function updateEvent(dt) {
    const ev = run && run.ev;
    if (!ev || state !== 'play') return;
    // ---- the first-time how-to
    if (ev.tut) {
      const T = ev.tut;
      if (T.phase === 'intro') { T.phase = 'wait'; card('welcome', () => {
        T.phase = 'gifts'; ev.gifts = { need: 3, got: 0, list: [], spawnT: 99 };
        for (let k = 0; k < 3; k++) placeGift(k > 0);
      }); }
      else if (T.phase === 'gifts' && ev.gifts.got >= 3) { T.phase = 'wait'; card('snowman', () => {
        T.phase = 'snowman'; ev.gifts = null; ev.weak = true; ev.cap = 2; makeSnowman(70, 16);
      }); }
      else if (T.phase === 'snowman' && ev.left <= 0) {
        T.phase = 'wait';
        for (const e of aliveEnemies()) { const ec = e.center(); e.die(0, -300, P.PELVIS); fx.burst(ec.x, ec.y, '#ffffff', 18, 300); }
        spawns.length = 0;
        card('rewards', () => { T.phase = 'done'; Save.data.winter.tutDone = true; Save.save(); win(); });
      }
    }
    if (ev.ny) { updateMidnightRush(ev, dt); return; }
    // ---- presents
    const g = ev.gifts;
    if (g) {
      if (!ev.tut) {
        g.spawnT -= dt;
        const want = g.need - g.got > 2 ? 2 : 1;
        if (g.spawnT <= 0 && g.list.length < want && g.got + g.list.length < g.need + 1) { placeGift(true); g.spawnT = rand(1.2, 2.4); }
      }
      for (const p of g.list) {
        p.t += dt; p.born += dt;
        p.x = p.isl.x + p.ox; p.y = p.isl.top - 70 + Math.sin(p.t * 2.4) * 5;   // chest height: walking into one grabs it
        if (p.born > 0.3 && player && player.alive && dist(player.chest().x, player.chest().y, p.x, p.y) < 62) {
          p.dead = true; g.got++;
          fx.burst(p.x, p.y, p.col, 26, 340); fx.burst(p.x, p.y, p.rib, 14, 260); fx.ring(p.x, p.y, '#ffffff', 80, 0.4, 6);
          for (let k = 0; k < 18; k++) fx.add({ kind: 'star', x: p.x, y: p.y, vx: rand(-320, 320), vy: -rand(200, 520), g: 900, vr: rand(-8, 8), color: pick(['#ffd34d', '#ffffff', p.col]), size: rand(4, 7), life: 0.9, add: true });
          fx.text(p.x, p.y - 60, `${Math.min(g.got, g.need)}/${g.need}`, '#ffd34d', 26, { dur: 0.9 });
          Sfx.pickup(); grantEssence(2, p.x, p.y - 30);
          hooks.onGift && hooks.onGift();
        }
      }
      g.list = g.list.filter(p => !p.dead);
      if (!ev.tut && g.got >= g.need) win();
      else if (!ev.tut) trickle(dt, false);
    }
    // ---- the snowman
    const S = ev.snow;
    if (S) {
      S.hitT = Math.max(0, S.hitT - dt); S.wob *= Math.pow(0.02, dt);
      ev.left = Math.max(0, ev.left - dt);
      trickle(dt, true);
      if (S.hp <= 0) {
        const x = S.isl.x + S.ox, y = S.isl.top;
        fx.chunks(x, y - 60, '#ffffff', 30, 520, 12); fx.burst(x, y - 60, '#dff4ff', 40, 420);
        ev.snow = null; shake = Math.max(shake, 16);
        ev.snowFell = true;
        hooks.onToast && hooks.onToast('The snowman fell!', true);
        lose();
      } else if (!ev.tut && ev.left <= 0) {
        for (const e of aliveEnemies()) { const ec = e.center(); e.die(0, -300, P.PELVIS); fx.burst(ec.x, ec.y, '#ffffff', 18, 300); }
        spawns.length = 0;
        win();
      }
    }
  }
  /* New Year's Midnight Rush (see js/newyear.js): survive to the last stroke, score on the way */
  function updateMidnightRush(ev, dt) {
    const N = ev.ny, last = N.left <= 10;
    N.left = Math.max(0, N.left - dt);
    ev.cap = N.left > 42 ? 3 : last ? 5 : 4;
    if (last) ev.trickleT -= dt * 0.8;
    trickle(dt, false);
    // incoming fireworks: marked on the ground first, then they hit everyone standing there
    N.strike -= dt;
    if (N.strike <= 0 && N.left > 2) {
      N.strike = last ? 1.7 : rand(3.6, 5);
      const n = last ? 2 : N.left < 35 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const isl = i === 0 && player && player.root.plat ? player.root.plat : pick(islands);
        const at = i === 0 && player && player.root.plat ? player.root.x - isl.x + rand(-70, 70) : rand(-isl.w * 0.4, isl.w * 0.4);
        nyWarn.push({ isl, ox: clamp(at, -isl.w / 2 + 40, isl.w / 2 - 40), t: -i * 0.25, dur: 1.35, r: 92, col: pick(NY_COLS) });
      }
      Sfx.telegraph();
    }
    for (const w of nyWarn) {
      w.t += dt;
      const x = w.isl.x + w.ox, y = w.isl.top - 34;
      if (!w.shot && w.t > w.dur - 0.32) { w.shot = true; shells.launch(x + rand(-160, 160), view.y0 - 40, x, y, { dur: 0.32, type: pick(['peony', 'chrys', 'double', 'palm']), color: w.col, size: 135, dense: LITE }); }
      if (w.t < w.dur) continue;
      w.dead = true; Sfx.nyBoom(0.9); shake = Math.max(shake, 9);
      for (const t of player ? aliveEnemies().concat(player) : aliveEnemies()) {
        const c = t.center();
        if (!t.alive || t.gone || Math.abs(c.x - x) > w.r + 18 * t.s || Math.abs(c.y - y) > 125) continue;
        applyHit(t.isPlayer ? null : player, t, { mv: null, el: 'firework', dmg: t.isPlayer ? 13 : 16, knock: t.isPlayer ? 420 : 560, lift: 0.8, dirX: Math.sign(c.x - x) || 1, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y });
      }
    }
    if (nyWarn.length) nyWarn = nyWarn.filter(w => !w.dead);
    if (state !== 'play') return;   // a shell can finish the hero off
    // the last ten seconds are counted out loud, for double points
    const s = Math.ceil(N.left);
    if (s !== N.sec) {
      if (s === 10) hooks.onToast && hooks.onToast('DOUBLE POINTS!', true);
      N.sec = s; N.secT = 0;
      if (s <= 10 && s > 0) { Sfx.nyTick(s % 2); if (s <= 3) Sfx.count(s); }
    }
    N.secT += dt;
    if (N.left > 0) return;
    // midnight: every foe left goes up with the fireworks
    spawns.length = 0; nyWarn = [];
    for (const e of aliveEnemies()) { const c = e.center(); fwBurst(c.x, c.y, 130, { type: 'peony' }); e.die(rand(-200, 200), -700, P.PELVIS); }
    for (let i = 0; i < 9; i++) shells.launch(rand(300, 1300), 640, view.x0 + view.w * (0.1 + 0.8 * ((i * 0.618) % 1)), rand(120, 330), { delay: i * 0.13, dur: 0.6, size: rand(130, 190), dense: LITE, onBurst: () => Sfx.nyBoom(0.6) });
    shells.burst(800, 112, { type: 'shape', pts: nyTextPoints(String(stageDef.year || new Date(Date.now()).getFullYear()), 560, 9), color: '#ffe2a0', size: 90, life: 3, lw: 1.2 });
    Sfx.nyChime(0); Sfx.nyCrackle(); realmFlash = Math.max(realmFlash, 0.5); shake = Math.max(shake, 14);
    N.over = true;
    win();
  }
  // the big numerals of the last ten seconds, behind the HUD
  function drawMidnightCount(c) {
    const N = run && run.ev && run.ev.ny;
    if (!N || state !== 'play' || N.left > 10 || N.left <= 0) return;
    const u = clamp(N.secT, 0, 1), fs = Math.min(view.cw, view.ch) * 0.42 * lerp(1.35, 1, easeOut(Math.min(1, u * 4)));
    c.save(); c.globalAlpha = 0.34 * (1 - u * u); c.font = `900 ${fs}px Rubik, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = N.left <= 3 ? '#ff8a94' : '#ffe2a0';
    c.fillText(String(N.sec), view.cw / 2, view.ch * 0.42); c.restore();
  }
  function hitSnowman(e, dmg) {
    const S = run.ev.snow;
    if (!S || S.hp <= 0) return;
    S.hp = Math.max(0, S.hp - dmg); S.hitT = 0.25; S.wob = Math.sign(S.isl.x + S.ox - e.root.x) * 1 || 1;
    const x = S.isl.x + S.ox, y = S.isl.top - 70;
    fx.burst(x, y, '#ffffff', 12, 260); fx.chunks(x, y, '#e8f6ff', 5, 300, 7);
    Sfx.thud && Sfx.thud();
  }
  // raiders go for the snowman, but turn on the hero if they get close
  function raiderAI(e, dt) {
    const S = run.ev.snow, me = e.root, ai = e.ai;
    if (player && player.alive && dist(player.root.x, player.root.y, me.x, me.y) < 130) return false;
    const sx = S.isl.x + S.ox, dx = sx - me.x;
    if (me.plat !== S.isl) return false;                     // knocked off the snowman's island: fight normally
    if (Math.abs(dx) > 70) { e.input.x = Math.sign(dx); e.facing = Math.sign(dx); return true; }
    e.input.x = 0; e.facing = Math.sign(dx) || 1;
    ai.smashT = (ai.smashT ?? 0.6) - dt;
    if (ai.smashT <= 0 && !e.action) {
      ai.smashT = lerp(1.6, 1.0, run.ev.d) * (e.frenzy ? 0.78 : 1);
      const mv = ai.kit.melee || ai.kit.powers[0] || ai.kit.ranged;
      if (mv) { e.cds[mv.id] = 0; tryMove(e, mv, sx, S.isl.top - 60); }
      hitSnowman(e, (7 + run.ev.d * 7) * (e.kind === 'brute' ? 1.5 : 1));
    }
    return true;
  }

  function drawGift(c, p) {
    const x = p.x, y = p.y, w = 34, h = 26, pop = Math.min(1, p.born * 5);
    c.save(); c.translate(x, y); c.scale(pop, pop);
    c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ffe9a8', 0, 0, 58, 0.35 + Math.sin(p.t * 4) * 0.1); c.globalCompositeOperation = 'source-over';
    const gr = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    gr.addColorStop(0, mixHex(p.col, '#ffffff', 0.25)); gr.addColorStop(1, mixHex(p.col, '#000000', 0.2));
    c.fillStyle = gr; c.beginPath(); c.roundRect(-w / 2, -h / 2 + 4, w, h - 4, 3); c.fill();
    c.fillStyle = mixHex(p.col, '#ffffff', 0.12); c.beginPath(); c.roundRect(-w / 2 - 3, -h / 2 - 2, w + 6, 9, 3); c.fill();   // lid
    c.fillStyle = p.rib; c.fillRect(-3.5, -h / 2 - 2, 7, h + 2); c.fillRect(-w / 2, -2, w, 6);
    // bow
    c.beginPath(); c.ellipse(-8, -h / 2 - 7, 8, 5, -0.5, 0, TAU); c.ellipse(8, -h / 2 - 7, 8, 5, 0.5, 0, TAU); c.fill();
    c.fillStyle = mixHex(p.rib, '#000000', 0.25); c.beginPath(); c.arc(0, -h / 2 - 5, 3.5, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(-w / 2 + 3, -h / 2 + 7, 4, h - 12);
    // a twinkle
    const tw = Math.max(0, Math.sin(p.t * 3));
    c.globalCompositeOperation = 'lighter'; c.fillStyle = `rgba(255,255,255,${tw})`;
    c.beginPath(); c.moveTo(w / 2 + 2, -h / 2 - 12); c.lineTo(w / 2 + 4, -h / 2 - 6); c.lineTo(w / 2 + 10, -h / 2 - 4); c.lineTo(w / 2 + 4, -h / 2 - 2); c.lineTo(w / 2 + 2, -h / 2 + 4); c.lineTo(w / 2, -h / 2 - 2); c.lineTo(w / 2 - 6, -h / 2 - 4); c.lineTo(w / 2, -h / 2 - 6); c.closePath(); c.fill();
    c.restore();
  }
  function drawSnowman(c, S) {
    const x = S.isl.x + S.ox, base = S.isl.top, wob = S.wob * Math.sin(time * 30) * 0.08 + (S.hitT > 0 ? Math.sin(time * 60) * 0.03 : 0);
    const dmg = 1 - S.hp / S.max;
    c.save(); c.translate(x, base); c.rotate(wob);
    const ball = (y, r) => {
      const g = c.createRadialGradient(-r * 0.35, y - r * 0.4, r * 0.1, 0, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#eef7ff'); g.addColorStop(1, '#c6dcef');
      c.fillStyle = S.hitT > 0 ? '#ffffff' : g; c.beginPath(); c.arc(0, y, r, 0, TAU); c.fill();
    };
    ball(-34, 36); ball(-92, 27); ball(-136, 20);
    // cracks as it takes damage
    if (dmg > 0.35) { c.strokeStyle = 'rgba(120,150,180,0.7)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-14, -50); c.lineTo(-4, -36); c.lineTo(-12, -22); c.lineTo(-2, -10); if (dmg > 0.65) { c.moveTo(12, -110); c.lineTo(4, -96); c.lineTo(14, -84); } c.stroke(); }
    // stick arms
    c.strokeStyle = '#6b4a2e'; c.lineWidth = 3.5; c.lineCap = 'round';
    const wave = Math.sin(time * 2) * 0.15;
    c.beginPath(); c.moveTo(-22, -98); c.lineTo(-58, -122 + wave * 20); c.moveTo(-48, -116 + wave * 15); c.lineTo(-56, -132); c.moveTo(22, -98); c.lineTo(58, -118 - wave * 20); c.moveTo(48, -113 - wave * 15); c.lineTo(60, -104); c.stroke();
    // buttons, eyes, smile, carrot
    c.fillStyle = '#2b2f3a';
    for (const by of [-78, -96, -112]) { c.beginPath(); c.arc(0, by, 3.4, 0, TAU); c.fill(); }
    c.beginPath(); c.arc(-7, -141, 3, 0, TAU); c.arc(7, -141, 3, 0, TAU); c.fill();
    for (let k = -2; k <= 2; k++) { c.beginPath(); c.arc(k * 4.5, -126 + Math.abs(k) * -1.4, 1.6, 0, TAU); c.fill(); }
    c.fillStyle = '#ff8a2a'; c.beginPath(); c.moveTo(0, -136); c.lineTo(20, -132); c.lineTo(0, -131); c.closePath(); c.fill();
    // scarf
    // wrapped snugly round the neck: a band that follows the pinch between head and body
    c.fillStyle = '#e2394b';
    c.beginPath(); c.ellipse(0, -116, 18, 6.5, 0, 0, TAU); c.fill();
    c.fillStyle = '#c42a3c'; c.beginPath(); c.ellipse(0, -114, 17, 3, 0, 0, Math.PI); c.fill();
    c.fillStyle = '#e2394b';
    c.beginPath(); c.moveTo(7, -114); c.quadraticCurveTo(13, -104, 15 + Math.sin(time * 4) * 2, -95); c.lineTo(7 + Math.sin(time * 4) * 2, -94); c.quadraticCurveTo(6, -104, 1, -113); c.closePath(); c.fill();
    c.fillStyle = '#ffffff'; for (const sx of [-11, -3, 5]) c.fillRect(sx, -121, 3, 10);
    // top hat
    c.fillStyle = '#1d1f27'; c.beginPath(); c.roundRect(-24, -158, 48, 6, 3); c.fill(); c.fillRect(-15, -184, 30, 28);
    c.fillStyle = '#2f9e62'; c.fillRect(-15, -164, 30, 5);
    c.restore();
    // health bar
    const w = 90, bx = x - w / 2, by = base - 206;
    c.fillStyle = 'rgba(20,18,28,0.75)'; c.beginPath(); c.roundRect(bx - 2, by - 2, w + 4, 12, 6); c.fill();
    c.fillStyle = S.hp / S.max < 0.3 ? '#ff6b6b' : '#7fe0ff'; c.beginPath(); c.roundRect(bx, by, Math.max(8, w * S.hp / S.max), 8, 4); c.fill();
  }
  function drawEventWorld(c) {
    const ev = run && run.ev;
    if (!ev) return;
    if (ev.snow) drawSnowman(c, ev.snow);
    if (ev.gifts) for (const p of ev.gifts.list) if (p.x != null) drawGift(c, p);
  }
  // gold edge arrows for presents outside the zoomed camera
  function drawEventScreen(c) {
    const ev = run && run.ev;
    drawMidnightCount(c);
    if (!ev || !ev.gifts || state !== 'play') return;
    const cw = view.cw, ch = view.ch, m = 30;
    for (const p of ev.gifts.list) {
      if (p.x == null) continue;
      const sx = p.x * cam.k + cam.ox, sy = p.y * cam.k + cam.oy;
      if (sx > 0 && sx < cw && sy > 0 && sy < ch) continue;
      const x = clamp(sx, m, cw - m), y = clamp(sy, m + 110, ch - m), a = Math.atan2(sy - y, sx - x);
      c.save(); c.translate(x, y);
      c.fillStyle = 'rgba(16,19,31,0.8)'; c.beginPath(); c.arc(0, 0, 17, 0, TAU); c.fill();
      c.fillStyle = p.col; c.fillRect(-7, -5, 14, 11); c.fillStyle = p.rib; c.fillRect(-1.5, -5, 3, 11);
      c.rotate(a); c.fillStyle = '#ffd34d'; c.beginPath(); c.moveTo(24, 0); c.lineTo(15, -6); c.lineTo(15, 6); c.closePath(); c.fill();
      c.restore();
    }
  }
  function eventObjective() {
    const ev = run && run.ev;
    if (!ev) return null;
    if (ev.ny) return { kind: 'midnight', left: ev.ny.left, score: ev.ny.score };
    if (ev.gifts) return { kind: 'gifts', cur: Math.min(ev.gifts.got, ev.gifts.need), max: ev.gifts.need };
    if (ev.snow) return { kind: 'snowman', hp: ev.snow.hp / ev.snow.max, left: ev.left };
    if (ev.tut) return { kind: 'tut' };
    return { kind: ev.mode };
  }

  /* ----------------------------------------------------------- waves */
  function waveCleared() {
    if (state !== 'play') return;
    if (mode === 'duel') duelRoundOver(true);
    else if ((mode === 'stage' || (mode === 'event' && stageDef.waves.length)) && waveIdx >= stageDef.waves.length - 1) win();
    else waveTimer = 1.2;
  }

  function nextWave() {
    if (mode === 'tutorial' || mode === 'test' || mode === 'duel') return;
    if (mode === 'event' && !stageDef.waves.length) return;      // gift / snowman stages use the trickle instead
    if (mode === 'stage' || mode === 'event') {
      waveIdx++;
      queueSpawnWave(stageDef.waves[waveIdx]);
      hooks.onWave && hooks.onWave(waveIdx, stageDef.waves.length, stageDef.boss && waveIdx === stageDef.waves.length - 1);
    } else {
      const w = endlessWave(run.kills, endlessWaveNo++);
      if (w.realm !== realmIdx) {
        setRealm(w.realm);
        buildArena(ARENAS[w.realm % ARENAS.length], 200 + w.realm);
        const sp = spawnPoint();
        teleport(player, sp.x, sp.y - 300);
        player.invuln = 1.2;
        zones = []; waves = []; pickups = [];
        enemies = enemies.filter(e => e.alive);
        realmFlash = 1;
        hooks.onToast && hooks.onToast(REALMS[w.realm].name, true);
      }
      queueSpawnWave(w.wave);
      hooks.onWave && hooks.onWave(endlessWaveNo - 1, 0, w.wave.some(s => s.type === 'boss'));
    }
    enemies = enemies.filter(e => e.alive || (e.deadT < 5.5 && !e.gone));
  }

  function summon(boss, n) {
    const reinforcements = Array.from({ length: n }, () => ({ type: 'grunt', element: boss.el, d: boss.ai.d }));
    queueSpawnWave(reinforcements);
    fx.text(boss.head().x, boss.head().y - 90, 'Reinforcements!', boss.accent, 26, { dur: 1.4 });
  }

  function win() {
    state = 'won'; endTimer = 2.2; slowmo = Math.max(slowmo, 1.3);
    Sfx.win();
  }
  function lose(final) {
    if (state !== 'play') return;
    if (mode === 'duel' && !final) { duelRoundOver(false); return; }
    state = 'lost'; endTimer = 2.0; slowmo = 1.2;
    Sfx.setMusicPaused(true);
    Sfx.lose();
  }

  function finish(won) {
    Platform.gameplayStop();
    const hpRatio = Math.max(0, player.hp) / player.maxHp;
    const res = {
      mode, won, canRevive: !won && !run.revived && mode !== 'duel' && !(run.ev && (run.ev.snowFell || run.ev.tut)), rival: run.rival || null, rounds: run.rounds || null, hpLeft: hpRatio, r: run.r, s: run.s, kills: run.kills, ringouts: run.ringouts, bestCombo: combo.best,
      essence: run.essence + Math.round(run.essenceRemainder || 0), stars: 0, unlocked: null, firstClear: false, best: false,
    };
    if (run.modded) {
      // modded: the result is shown, but nothing is recorded or paid
      res.modded = true; res.essence = 0; res.canRevive = false;
      res.custom = stageDef && stageDef.custom ? { id: stageDef.mapId, name: stageDef.name } : null;
      if (res.won && (mode === 'stage' || mode === 'event')) res.stars = hpRatio >= 0.65 && run.falls === 0 ? 3 : hpRatio >= 0.3 ? 2 : 1;
      if (mode === 'endless') res.bestKills = Save.data.endlessBest;
      // a Winterfest result needs its stage to draw, modded or not (without it the result screen never opened)
      if (mode === 'event' && stageDef.ny) { res.ny = true; res.score = run.ev.ny.score; res.stars = res.won ? MIDNIGHT.stars.filter(n => res.score >= n).length : 0; }
      else if (mode === 'event') { res.evI = run.evI; res.evMode = stageDef.mode; res.tutorial = !!(run.ev && run.ev.tut); }
      hooks.onEnd && hooks.onEnd(res);
      return;
    }
    if (mode === 'stage' && res.won) {
      res.stars = hpRatio >= 0.65 && run.falls === 0 ? 3 : hpRatio >= 0.3 ? 2 : 1;
      const rec = Save.recordClear(run.r, run.s, res.stars);
      res.firstClear = rec.firstClear;
      const levelNumber = run.r * STAGES_PER_REALM + run.s + 1;
      if (rec.firstClear && levelNumber % 10 === 0) Platform.happytime();
      res.bonus = Math.round((10 + run.r * 5 + (rec.firstClear ? 15 : 0) + rec.newStars * 5) * pStats.essenceMul);
      res.essence += res.bonus;
      if (rec.firstClear) res.unlocked = elementUnlockedBy(run.r, run.s);
    }
    if (mode === 'event' && stageDef.ny) {
      // Midnight Rush: stars come from the score
      const score = run.ev.ny.score;
      res.ny = true; res.score = score;
      if (res.won) {
        res.stars = MIDNIGHT.stars.filter(n => score >= n).length;
        const rec = Meta.recordRush(score, res.stars);
        res.best = rec.best; res.newStars = Math.max(0, res.stars - rec.prevStars);
        res.bonus = Math.round((14 + Math.min(score, 30) + res.newStars * 8) * pStats.essenceMul);
        res.essence += res.bonus;
        if (res.stars >= MIDNIGHT.hatStars && Cosmetics.grant('hat', 'nytopper')) res.hat = 'nytopper';
        if (res.newStars && res.stars === 3) Platform.happytime();
      }
    } else if (mode === 'event') {
      res.evI = run.evI; res.evMode = stageDef.mode; res.tutorial = !!(run.ev && run.ev.tut);
      if (res.won) {
        res.stars = hpRatio >= 0.65 && run.falls === 0 ? 3 : hpRatio >= 0.3 ? 2 : 1;
        const W = Save.data.winter, k = winterKey(run.evI), prev = W.stars[k] || 0;
        if (res.stars > prev) W.stars[k] = res.stars;
        res.firstClear = prev === 0;
        res.bonus = Math.round((14 + run.evI * 2 + (res.firstClear ? 20 : 0) + Math.max(0, res.stars - prev) * 5) * pStats.essenceMul);
        res.essence += res.bonus;
        // milestone stages award an exclusive hat the first time they're cleared
        const hat = WINTER_MILESTONES[run.evI];
        if (hat && Cosmetics.grant('hat', hat)) res.hat = hat;
        if (res.firstClear && (run.evI + 1) % 10 === 0) Platform.happytime();
      }
    }
    if (mode === 'endless') {
      res.best = run.kills > Save.data.endlessBest;
      if (res.best) Save.data.endlessBest = run.kills;
      res.bestKills = Save.data.endlessBest;
    }
    Save.data.essence += res.essence;
    Save.save();
    hooks.onEnd && hooks.onEnd(res);
  }

  // rewarded-ad revive: once per run, back on the main island at half health
  function revive() {
    if (!run || run.revived || state !== 'done' || !player) return false;
    run.revived = true;
    run.falls++;
    run.essence = 0; run.essenceRemainder = 0;   // the gems so far were paid out when the player died: don't pay them twice
    const f = player, sp = spawnPoint();
    f.gone = false;
    teleport(f, sp.x, sp.y - 300);
    f.mode = 'active'; f.m = 1; f.stunT = 0; f.action = null; f.dash = null; f.slam = false;
    f.hp = f.maxHp * 0.5; f.invuln = 2.5;
    for (const k in f.status) f.status[k] = 0;
    state = 'play'; slowmo = 0; timeScale = 1;
    Sfx.setMusicPaused(false);
    Platform.gameplayStart();
    return true;
  }

  function quit() {
    if (run && !run.modded && (state === 'play' || state === 'won' || state === 'lost')) {
      Save.data.essence += run.essence + Math.round(run.essenceRemainder || 0);
      if (mode === 'endless' && run.kills > Save.data.endlessBest) Save.data.endlessBest = run.kills;
      Save.save();
    }
    Platform.gameplayStop();
    idleScene(idleRealm());
  }

  /* --------------------------------------------------------------- AI */
  function groundAt(x, y, tol) { return islands.find(i => x >= i.left && x <= i.right && Math.abs(i.top - y) < tol); }
  function platformBelow(x, y, maxDrop, except) { return islands.filter(i => i !== except && x >= i.left && x <= i.right && i.top > y + 8 && i.top - y < maxDrop).sort((a, b) => a.top - b.top)[0]; }
  function nearestIsland(x) { return islands.slice().sort((a, b) => Math.abs(clamp(x, a.left, a.right) - x) - Math.abs(clamp(x, b.left, b.right) - x))[0]; }

  function updateAI(e, dt) {
    const ai = e.ai, me = e.root;
    if (e.decor || e.dummy) { e.input.x = 0; return; }
    ai.jumpCd = Math.max(0, ai.jumpCd - dt);
    if (e.mode !== 'active') { e.input.x = 0; return; }
    if (e.engulf || e.stopT > 0) { e.input.x = 0; return; }
    if (e.puppet) { puppetAI(e, dt); return; }
    if (counting()) { e.input.x = 0; return; }
    if (ai.net) { e.input.x = e.netInput || 0; return; }
    if (player && player.vanish > 0 && me.grounded) {
      // New Moon: the hero is gone; mill about where they were last seen
      if (!ai.wander || Math.random() < dt * 1.2) ai.wander = pick([-1, 0, 0, 1]);
      let w = ai.wander;
      if (w && !groundAt(me.x + Math.sign(w) * 50, me.y, 10)) { w = -w; ai.wander = w; }
      e.input.x = w * 0.6;
      return;
    }
    if (e.status.fear > 0 && me.grounded && player) {
      // panic: run from the hero, but not over the edge
      let w = -Math.sign(player.root.x - me.x) || 1;
      if (!groundAt(me.x + w * 50, me.y, 10)) w = 0;
      e.input.x = w;
      return;
    }
    if (e.status.confuse > 0 && me.grounded) {
      // lost in smoke: wander, never attack, but still refuse to walk off an edge
      if (!ai.wander || Math.random() < dt * 1.5) ai.wander = pick([-1, -0.5, 0, 0.5, 1]);
      let w = ai.wander;
      if (w && !groundAt(me.x + Math.sign(w) * 50, me.y, 10)) { w = -w; ai.wander = w; }
      e.input.x = w;
      return;
    }
    if (!me.grounded && !platformBelow(me.x, me.y - 5, 900)) {
      const isl = nearestIsland(me.x);
      e.input.x = Math.sign(isl.x - me.x);
      if (e.kind === 'boss' || ai.rival) {
        // recover like a player: double/triple jump as soon as the fall starts, never at the last moment
        if (me.vy > -60 && me.jumps < e.maxJumps && ai.jumpCd <= 0) { e.jump(); ai.jumpCd = 0.22; me.vx += Math.sign(isl.x - me.x) * 160; }
      } else if (me.vy > 0 && me.y > isl.top - 40) e.jump();
      return;
    }
    if (!player || !player.alive || state !== 'play') { e.input.x = 0; return; }
    if (e.raider && run && run.ev && run.ev.snow && run.ev.snow.hp > 0 && me.grounded && raiderAI(e, dt)) return;
    if (e.action) { e.input.x = 0; return; }
    if (ai.boss) {
      const ratio = e.hp / e.maxHp;
      if (ratio < 0.5 && ai.summoned === 0 && !ai.rival) { ai.summoned = 1; summon(e, 1); }
    }
    if (ai.rival && ai.loadout.length > 1) {
      // swap elements like a player: on a timer, sooner when this kit's powers are spent
      ai.swapT -= dt;
      const spent = ai.kit.powers.length && ai.kit.powers.every(p => (e.cds[p.id] || 0) > 0);
      if (ai.swapT <= 0 || (spent && ai.swapT < 2.5 && ai.d > 0.5)) {
        ai.elIdx = (ai.elIdx + 1) % ai.loadout.length;
        setRivalElement(e, ai.loadout[ai.elIdx]);
        ai.swapT = rand(3.5, 6) * lerp(1.3, 0.75, Math.min(ai.d, 1));
      }
    }
    ai.thinkT -= dt;
    if (ai.thinkT > 0) return;
    ai.thinkT = ai.stats.think * rand(0.45, 0.8);

    const pr = player.mode === 'active' ? player.root : { x: player.pelvis.x, y: player.pelvis.y + 50 };
    const dx = pr.x - me.x, dy = pr.y - me.y, adx = Math.abs(dx);
    const kit = ai.kit;
    const pc = player.chest(), ec = e.chest();
    const dd = dist(pc.x, pc.y, ec.x, ec.y);
    e.facing = dx >= 0 ? 1 : -1;
    e.aim = Math.atan2(pc.y - ec.y, pc.x - ec.x);
    const err = () => (Math.random() - 0.5) * 2 * ai.stats.aimErr * dd;
    const ready = mv => mv && (e.cds[mv.id] || 0) <= 0;

    if (kit.melee && ready(kit.melee) && dd < (kit.melee.reach + 34) * e.s && Math.abs(dy) < 110) { tryMove(e, kit.melee, pc.x, pc.y); return; }
    for (const pw of kit.powers) {
      if (!ready(pw) || Math.random() > (ai.rival ? 0.5 + 0.4 * Math.min(ai.d, 1) : e.kind === 'boss' ? 0.45 : 0.8)) continue;
      const k = pw.kind;
      const ok = (k === 'nova' || k === 'updraft') ? dd < (pw.radius || 140) * 0.9
        : k === 'heal' ? e.hp < e.maxHp * 0.5
        : k === 'shield' ? e.hp < e.maxHp * 0.8
        : (k === 'dash' || k === 'wave') ? adx < 520 && Math.abs(dy) < 70
        : k === 'slam' ? me.grounded && adx < 420 && Math.abs(dy) < 60
        : k === 'blink' ? dd > 200
        : k === 'beam' ? adx > 150 && Math.abs(dy) < 160
        : k === 'pillars' ? adx < 520 && Math.abs(dy) < 90
        : k === 'sleigh' ? adx < 700 && Math.abs(dy) < 120
        : k === 'giftdrop' ? dd < 620
        : k === 'liftoff' ? dd < 440
        : k === 'midnight' ? dd < 750
        : k === 'orbit' ? dd < 220
        : k === 'pull' ? dd < 400 && dd > 120
        : k === 'crush' ? !player.root.grounded && dd < 650
        : k === 'resonance' ? dd < 520
        : k === 'fatal' ? dd < 560
        : k === 'rhythm' ? ai.rival && dd < 650
        : true;
      if (ok) { tryMove(e, pw, pc.x + err(), pc.y + err()); return; }
    }
    if (kit.ranged && ready(kit.ranged) && adx > 110 && dd < 950 && (e.kind === 'caster' || !kit.melee || adx > 260 || Math.abs(dy) > 120)) {
      const sp = kit.ranged.speed || 900;
      const tt = dd / sp;
      const tx = pc.x + player.root.vx * Math.min(0.5, tt) * 0.6 + err();
      let ty = pc.y + err();
      if (kit.ranged.grav) ty -= 0.5 * kit.ranged.grav * tt * tt;
      tryMove(e, kit.ranged, tx, ty);
      return;
    }

    // ---- navigation: chase the hero across islands
    const prefer = !kit.melee ? 300 : 30;
    const myIsl = me.grounded ? me.plat : null;
    let goal = (player.root.grounded && player.root.plat) || platformBelow(pr.x, pr.y - 5, 900) || nearestIsland(pr.x);
    let dir = 0;
    // bosses wait for the hero on solid ground; rivals only hold back from really small islands,
    // and good ones chase onto anything they can stand on
    const holdBelow = ai.rival ? (ai.d > 0.8 ? 0 : 220) : 320;
    if ((e.kind === 'boss' || ai.rival) && myIsl && goal && goal !== myIsl && goal.right - goal.left < holdBelow) goal = myIsl;
    if ((e.kind === 'boss' || ai.rival) && myIsl && goal === myIsl) {
      const margin = Math.min(150, (myIsl.right - myIsl.left) * 0.3);
      // rivals take the side nearer the island's middle, so the drop is behind the hero
      const side = ai.rival && Math.abs(pr.x - myIsl.x) > 60 ? Math.sign(pr.x - myIsl.x) : Math.sign(dx || 1);
      const want = clamp(pr.x - side * (kit.melee ? 40 : 260), myIsl.left + margin, myIsl.right - margin);
      dir = Math.abs(want - me.x) > 24 ? Math.sign(want - me.x) : 0;
      // keep the void behind the hero, not behind the boss: step around to the open side
      const toEdge = Math.min(me.x - myIsl.left, myIsl.right - me.x);
      if (toEdge < margin) dir = Math.sign(myIsl.x - me.x);
      if (me.grounded && dy < -140 && adx < 200 && ai.jumpCd <= 0) { e.jump(); ai.jumpCd = 0.6; }
      ai.nav = null;
      e.input.x = dir;
      return;
    }
    if (myIsl && goal && myIsl !== goal) {
      const hop = nextHop(myIsl, goal);
      ai.nav = hop;
      const over = me.x > hop.left + 12 && me.x < hop.right - 12;
      if (hop.top < me.y - 30 && over) {
        // directly beneath: jump straight up through it
        if (ai.jumpCd <= 0) { e.jump(); ai.jumpCd = 0.5; }
        dir = Math.sign(hop.x - me.x) * 0.4;
      } else if (hop.top > me.y + 30 && over) {
        if (ai.jumpCd <= 0) { e.drop(); ai.jumpCd = 0.6; }
      } else {
        const edgeX = hop.x > me.x ? hop.left : hop.right;
        dir = Math.sign(edgeX - me.x);
        const gap = Math.abs(edgeX - me.x);
        const noGround = !groundAt(me.x + dir * 44, me.y, 10);
        const rise = me.y - hop.top;
        if (ai.jumpCd <= 0 && (noGround || (rise > 60 && gap < 260) || (rise > -40 && gap < 140))) { e.jump(); ai.jumpCd = 0.5; }
      }
    } else if (!me.grounded && ai.nav) {
      dir = 0;   // mid-jump: aiAir steers onto the target island
    } else {
      ai.nav = null;
      if (adx > prefer + 20) dir = Math.sign(dx);
      else if (prefer > 100 && adx < prefer - 140) dir = -Math.sign(dx);
      if (me.grounded && dir !== 0 && !groundAt(me.x + dir * 50, me.y, 10)) dir = 0;   // never back off an edge
      // hop at a hero standing on the same island but airborne above
      if (me.grounded && dy < -120 && adx < 160 && ai.jumpCd <= 0) { e.jump(); ai.jumpCd = 0.7; }
    }
    if (!me.grounded && !ai.nav && !platformBelow(me.x + dir * 30, me.y - 5, 900)) dir = Math.sign(nearestIsland(me.x).x - me.x);
    e.input.x = dir;
  }

  // a foe on Puppet Strings hunts its own side
  function puppetAI(e, dt) {
    const ai = e.ai, me = e.root;
    const foes = enemies.filter(x => x !== e && x.alive && x.team !== 'player' && !x.decor);
    const t = foes.sort((a, b) => Math.abs(a.root.x - me.x) - Math.abs(b.root.x - me.x))[0];
    if (!t || e.action) { e.input.x = 0; return; }
    const tc = t.center(), ec = e.chest(), dd = dist(tc.x, tc.y, ec.x, ec.y);
    e.facing = tc.x >= me.x ? 1 : -1;
    const ready = mv => mv && (e.cds[mv.id] || 0) <= 0;
    const kit = ai.kit;
    if (kit.melee && ready(kit.melee) && dd < (kit.melee.reach + 40) * e.s) { tryMove(e, kit.melee, tc.x, tc.y); e.input.x = 0; return; }
    if (kit.ranged && ready(kit.ranged) && dd < 800) { tryMove(e, kit.ranged, tc.x, tc.y); e.input.x = 0; return; }
    let dir = Math.abs(tc.x - me.x) > 60 ? Math.sign(tc.x - me.x) : 0;
    if (me.grounded && dir && !groundAt(me.x + dir * 50, me.y, 10)) dir = 0;
    e.input.x = dir;
  }

  // islands reachable in one jump (with double jump) from a
  function canHop(a, b) {
    const gap = Math.max(0, b.left - a.right, a.left - b.right);
    return gap < 380 && b.top > a.top - 280;
  }
  // breadth-first search over islands; returns the first island to head for
  function nextHop(from, goal) {
    if (canHop(from, goal)) return goal;
    const prev = new Map([[from, null]]), q = [from];
    while (q.length) {
      const c = q.shift();
      if (c === goal) break;
      for (const n of islands) if (!prev.has(n) && canHop(c, n)) { prev.set(n, c); q.push(n); }
    }
    if (!prev.has(goal)) return nearestIsland(goal.x);
    let n = goal;
    while (prev.get(n) !== from) n = prev.get(n);
    return n;
  }

  // per-frame air control: steer onto the island being jumped to, double jump if short
  function aiAir(e) {
    const ai = e.ai, me = e.root, t = ai && ai.nav;
    if (!t || me.grounded || e.mode !== 'active' || e.action) return;
    const tx = clamp(me.x, t.left + 40, t.right - 40);
    e.input.x = Math.abs(tx - me.x) > 8 ? Math.sign(tx - me.x) : 0;
    if (me.vy > -120 && me.y > t.top - 30 && me.jumps < e.maxJumps) e.jump();
  }

  /* ---------------------------------------------------------- input */
  function screenToWorld(sx, sy) { return { x: (sx - cam.ox) / cam.k, y: (sy - cam.oy) / cam.k }; }

  function autoTarget() {
    if (!player) return null;
    const c = player.chest();
    let best = null, bd = Infinity;
    for (const e of enemies) {
      if (!e.alive || (e.decor && state !== 'idle')) continue;
      const ec = e.chest();
      const d = dist(c.x, c.y, ec.x, ec.y) * (Math.sign(ec.x - c.x) === player.facing ? 0.8 : 1);
      if (d < bd) { bd = d; best = ec; }
    }
    return best;
  }
  function playerAim() {
    const c = player.chest();
    if (input.dirAim != null) return { x: c.x + Math.cos(input.dirAim) * 300, y: c.y + Math.sin(input.dirAim) * 300 };
    if (input.mouse) return input.mouse;
    return autoTarget() || { x: c.x + player.facing * 300, y: c.y };
  }

  function vineRopeLength(hand, tip) {
    const d = Math.hypot(tip.x - hand.x, tip.y - hand.y);
    // The original hook distance is the baseline; total rope length may extend by 10%.
    return Math.max(1, d * 1.10);
  }

  function makeVineRope(hand, tip, length) {
    const count = Math.max(8, Math.min(28, Math.ceil(length / 28) + 1));
    const rope = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = hand.x + (tip.x - hand.x) * t;
      const y = hand.y + (tip.y - hand.y) * t;
      rope.push({ x, y, px: x, py: y });
    }
    return rope;
  }

  function updateVineRope(v, hand, tip, dt) {
    if (!v.rope || v.rope.length < 3) v.rope = makeVineRope(hand, tip, v.length);
    const rope = v.rope, last = rope.length - 1;
    const segmentLength = v.length / last;

    // Verlet particles give the vine weight and flop; the ends stay attached to the
    // fighter's hand and the current hook point.
    rope[0].x = hand.x; rope[0].y = hand.y;
    rope[last].x = tip.x; rope[last].y = tip.y;
    for (let i = 1; i < last; i++) {
      const p = rope[i];
      const vx = (p.x - p.px) * 0.985;
      const vy = (p.y - p.py) * 0.985;
      p.px = p.x; p.py = p.y;
      p.x += vx;
      p.y += vy + 900 * dt * dt;
    }

    // Distance constraints keep the rope from stretching, while gravity lets it sag.
    for (let iter = 0; iter < 7; iter++) {
      rope[0].x = hand.x; rope[0].y = hand.y;
      rope[last].x = tip.x; rope[last].y = tip.y;
      for (let i = 0; i < last; i++) {
        const a = rope[i], b = rope[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.001) continue;
        const error = (d - segmentLength) / d;
        const cx = dx * error, cy = dy * error;
        if (i === 0) {
          b.x -= cx; b.y -= cy;
        } else if (i === last - 1) {
          a.x += cx; a.y += cy;
        } else {
          a.x += cx * 0.5; a.y += cy * 0.5;
          b.x -= cx * 0.5; b.y -= cy * 0.5;
        }
      }
      rope[0].x = hand.x; rope[0].y = hand.y;
      rope[last].x = tip.x; rope[last].y = tip.y;
    }
    rope[0].px = hand.x; rope[0].py = hand.y;
    rope[last].px = tip.x; rope[last].py = tip.y;
  }

  function collectVinePickups(x1, y1, x2, y2) {
    // Use the same swept-segment pickup radius as ordinary player projectiles.
    for (const pk of pickups) {
      if (!pk.dead && segPointDist(x1, y1, x2, y2, pk.x, pk.y).d < 15 + 24) collectPickup(pk);
    }
  }

  function setVineTravelRope(v, hand) {
    const tip = { x: v.x, y: v.y };
    const d = Math.hypot(tip.x - hand.x, tip.y - hand.y);
    v.length = Math.max(1, d);
    v.rope = makeVineRope(hand, tip, v.length);
    // A little sag keeps the travelling/retracting vine organic without changing its path.
    const sag = Math.min(18, d * 0.045);
    for (let i = 1; i < v.rope.length - 1; i++) {
      const p = v.rope[i], t = i / (v.rope.length - 1);
      p.y += Math.sin(t * Math.PI) * sag;
      p.py = p.y;
    }
  }

  function latchVineEnemy(f, v, target, hit, hand) {
    const tip = { x: hit.px ?? v.x, y: hit.py ?? v.y };
    v.phase = 'attached';
    v.x = tip.x; v.y = tip.y;
    v.target = target;
    v.isl = null;
    v.ox = tip.x - target.root.x;
    v.oy = tip.y - target.root.y;
    v.length = vineRopeLength(hand, tip);
    v.rope = makeVineRope(hand, tip, v.length);
    v.age = 0;
    f.action = null;

    // Only this first contact deals damage. The attached rope never deals repeat hits.
    const move = ELEMENT_BY_ID.nature.moves[0];
    const dmg = move.dmg || 8, knock = move.knock || 160, lift = move.lift || 0.1;
    applyHit(f, target, {
      mv: { dmg, knock, lift }, el: 'nature', dmg, knock, lift,
      dirX: Math.sign(target.root.x - f.root.x) || f.facing, dirY: -0.08,
      idx: hit.idx, head: hit.head, px: tip.x, py: tip.y
    });
    fx.burst(tip.x, tip.y, '#9ae66e', 7, 100, { life: 0.24 });
  }

  function latchVineTerrain(v, isl, x, y, hand) {
    const tip = { x, y };
    v.phase = 'attached';
    v.target = null;
    v.isl = isl;
    v.x = x; v.y = y;
    v.length = vineRopeLength(hand, tip);
    v.rope = makeVineRope(hand, tip, v.length);
    v.age = 0;
    fx.burst(x, y, '#9ae66e', 8, 110, { life: 0.25 });
  }

  function attachVine(f, aim) {
    const hand = f.hand();
    const dx = aim.x - hand.x, dy = aim.y - hand.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    // Launch a real travelling vine. Collision checks happen as the tip advances,
    // so it grabs the first enemy or terrain it actually reaches instead of ray-latching instantly.
    const maxRange = 620;
    const startX = hand.x, startY = hand.y;
    vineSwing = {
      phase: 'shooting',
      x: startX, y: startY,
      startX, startY, dirX: ux, dirY: uy,
      travelled: 0, maxRange, shotSpeed: 1500, retractSpeed: 2800,
      length: 1, rope: makeVineRope(hand, { x: startX + ux, y: startY + uy }, 1),
      age: 0
    };
    f.action = null;
  }

  function updateVineSwing(f, dt) {
    if (!vineSwing || !input.attack || !f || f.el !== 'nature' || !f.alive) { vineSwing = null; return; }
    const v = vineSwing, r = f.root;
    const hand = f.hand();

    if (v.phase === 'shooting') {
      const remaining = Math.max(0, v.maxRange - v.travelled);
      const advance = Math.min(v.shotSpeed * dt, remaining);
      const frameStartX = v.x, frameStartY = v.y;
      const samples = Math.max(1, Math.ceil(advance / 8));
      let prevX = frameStartX, prevY = frameStartY;

      // Sweep in short steps so the moving tip catches the first thing along its path.
      for (let i = 1; i <= samples; i++) {
        const fraction = i / samples;
        const x = frameStartX + v.dirX * advance * fraction;
        const y = frameStartY + v.dirY * advance * fraction;
        collectVinePickups(prevX, prevY, x, y);
        let best = null, bestDistance = Infinity;
        for (const target of opponents(f)) {
          if (!target.alive || target.gone || blocked(target)) continue;
          const hit = target.hitCapsule(prevX, prevY, x, y, 15);
          if (!hit) continue;
          const hitDistance = Math.hypot((hit.px ?? x) - prevX, (hit.py ?? y) - prevY);
          if (hitDistance < bestDistance) { best = { target, hit }; bestDistance = hitDistance; }
        }
        if (best) {
          latchVineEnemy(f, v, best.target, best.hit, hand);
          return;
        }
        for (const isl of islands) {
          if (x < isl.left || x > isl.right) continue;
          if (isl.solidAt(x, y) || (Math.abs(y - isl.top) < 12 && v.dirY > 0)) {
            latchVineTerrain(v, isl, x, Math.min(y, isl.top), hand);
            return;
          }
        }
        prevX = x; prevY = y;
      }

      v.travelled += advance;
      v.x = frameStartX + v.dirX * advance;
      v.y = frameStartY + v.dirY * advance;
      setVineTravelRope(v, hand);
      if (v.travelled >= v.maxRange - 0.001) v.phase = 'retracting';
      return;
    }

    if (v.phase === 'retracting') {
      const dx = hand.x - v.x, dy = hand.y - v.y;
      const d = Math.hypot(dx, dy);
      const step = v.retractSpeed * dt;
      if (d <= step + 12) {
        vineSwing = null;
        return;
      }
      const previousX = v.x, previousY = v.y;
      v.x += dx / d * step;
      v.y += dy / d * step;
      collectVinePickups(previousX, previousY, v.x, v.y);
      setVineTravelRope(v, hand);
      return;
    }

    if (v.target) {
      if (!v.target.alive || v.target.gone) { vineSwing = null; return; }
      v.x = v.target.root.x + v.ox;
      v.y = v.target.root.y + v.oy;
    }
    v.age += dt;

    if (v.target) {
      // The hooked tip follows the enemy. When the player's movement takes the
      // hand beyond rope length, tension moves the enemy/tip instead of dragging
      // or teleporting the player back toward the enemy.
      const target = v.target;
      let dx = hand.x - v.x, dy = hand.y - v.y;
      const d = Math.hypot(dx, dy);
      if (d > v.length && d > 0.001) {
        const nx = dx / d, ny = dy / d;
        const dragScale = target.kind === 'boss' ? 0.32 : target.kind === 'brute' ? 0.62 : 1;
        const extension = d - v.length;
        target.root.vx = clamp(target.root.vx + nx * (700 + extension * 4) * dragScale * dt, -1250, 1250);
        target.root.vy = clamp(target.root.vy + ny * (700 + extension * 4) * dragScale * dt, -1050, 1050);

        // Hard maximum: the endpoint is repositioned to the rope's 110% length
        // limit. Rope particles still sag and flop; only the hooked endpoint is constrained.
        const correction = extension;
        const correctionX = nx * correction, correctionY = ny * correction;
        target.root.x += correctionX; target.root.y += correctionY;
        for (let i = 0; i < target.pts.length; i++) {
          target.pts[i].x += correctionX; target.pts[i].y += correctionY;
          target.pts[i].px += correctionX; target.pts[i].py += correctionY;
          target.T[i].x += correctionX; target.T[i].y += correctionY;
          target.Tp[i].x += correctionX; target.Tp[i].y += correctionY;
        }
        v.x = target.root.x + v.ox;
        v.y = target.root.y + v.oy;
      }
      updateVineRope(v, hand, { x: v.x, y: v.y }, dt);
      if (Math.random() < dt * 12) fx.add({x:v.x+rand(-4,4),y:v.y+rand(-4,4),vx:rand(-18,18),vy:rand(-18,18),color:'#9ae66e',size:rand(2,4),life:0.25});
      return;
    }

    // Terrain hooks still swing the player when the vine reaches its maximum length.
    let dx = hand.x - v.x, dy = hand.y - v.y;
    let d = Math.hypot(dx, dy);
    if (d < 0.001) { dx = 1; dy = 0; d = 1; }
    const nx = dx / d, ny = dy / d;
    const correctionX = d > v.length ? v.x + nx * v.length - hand.x : 0;
    const correctionY = d > v.length ? v.y + ny * v.length - hand.y : 0;
    if (Math.abs(correctionX) > 0.001 || Math.abs(correctionY) > 0.001) {
      r.x += correctionX; r.y += correctionY;
      for (let i = 0; i < f.pts.length; i++) {
        f.pts[i].x += correctionX; f.pts[i].y += correctionY;
        f.pts[i].px += correctionX; f.pts[i].py += correctionY;
        f.T[i].x += correctionX; f.T[i].y += correctionY;
        f.Tp[i].x += correctionX; f.Tp[i].y += correctionY;
      }
    }
    // Only remove outward velocity when the rope is actually taut.
    if (d >= v.length) {
      const radial = r.vx * nx + r.vy * ny;
      if (radial > 0) { r.vx -= radial * nx; r.vy -= radial * ny; }
      r.grounded = false; r.plat = null;
      r.vy += 520 * dt;
      r.vx += -ny * (f.input.x || 0) * 1150 * dt;
      r.vy += nx * (f.input.x || 0) * 1150 * dt;
    }
    updateVineRope(v, f.hand(), { x: v.x, y: v.y }, dt);
    if (Math.random() < dt * 12) fx.add({x:v.x+rand(-4,4),y:v.y+rand(-4,4),vx:rand(-18,18),vy:rand(-18,18),color:'#9ae66e',size:rand(2,4),life:0.25});
  }

  // Verdant Vale Thorn enemies use the same flexible travelling vine as the player,
  // but as a finite AI attack: shoot, latch once, tug briefly, then retract.
  function launchEnemyVine(f, mv) {
    const hand = f.hand();
    const dx = Math.cos(f.aim), dy = Math.sin(f.aim);
    const tip = { x: hand.x + dx, y: hand.y + dy };
    enemyVines.push({
      owner: f, move: mv, phase: 'shooting',
      x: hand.x, y: hand.y, dirX: dx, dirY: dy,
      travelled: 0, maxRange: mv.reach || 580,
      shotSpeed: mv.speed || 1120, retractSpeed: 2500,
      length: 1, rope: makeVineRope(hand, tip, 1),
      age: 0, attachFor: 0.62,
    });
  }

  function updateEnemyVines(dt) {
    const keep = [];
    for (const v of enemyVines) {
      const owner = v.owner;
      if (!owner || !owner.alive || owner.gone) continue;
      const hand = owner.hand();

      if (v.phase === 'shooting') {
        const remaining = Math.max(0, v.maxRange - v.travelled);
        const advance = Math.min(v.shotSpeed * dt, remaining);
        const frameStartX = v.x, frameStartY = v.y;
        const samples = Math.max(1, Math.ceil(advance / 8));
        let prevX = frameStartX, prevY = frameStartY;

        for (let i = 1; i <= samples; i++) {
          const fraction = i / samples;
          const x = frameStartX + v.dirX * advance * fraction;
          const y = frameStartY + v.dirY * advance * fraction;
          let best = null, bestDistance = Infinity;
          for (const target of opponents(owner)) {
            if (!target.alive || target.gone || target.invuln > 0 || blocked(target)) continue;
            const hit = target.hitCapsule(prevX, prevY, x, y, v.move.radius || 16);
            if (!hit) continue;
            const hitDistance = Math.hypot((hit.px ?? x) - prevX, (hit.py ?? y) - prevY);
            if (hitDistance < bestDistance) { best = { target, hit }; bestDistance = hitDistance; }
          }
          if (best) {
            const target = best.target, hit = best.hit;
            const tip = { x: hit.px ?? x, y: hit.py ?? y };
            v.phase = 'attached';
            v.target = target;
            v.x = tip.x; v.y = tip.y;
            v.ox = tip.x - target.root.x;
            v.oy = tip.y - target.root.y;
            v.length = vineRopeLength(hand, tip);
            v.rope = makeVineRope(hand, tip, v.length);
            v.age = 0;
            applyHit(owner, target, {
              mv: v.move, el: 'nature', dmg: v.move.dmg,
              knock: v.move.knock, lift: v.move.lift,
              dirX: Math.sign(target.root.x - owner.root.x) || owner.facing,
              dirY: -0.08, idx: hit.idx, head: hit.head,
              px: tip.x, py: tip.y,
            });
            fx.burst(tip.x, tip.y, '#9ae66e', 7, 105, { life: 0.25 });
            break;
          }

          let hitTerrain = false;
          for (const isl of islands) {
            if (x < isl.left || x > isl.right) continue;
            if (isl.solidAt(x, y) || (Math.abs(y - isl.top) < 12 && v.dirY > 0)) {
              v.x = x; v.y = Math.min(y, isl.top);
              v.phase = 'retracting';
              hitTerrain = true;
              break;
            }
          }
          if (hitTerrain) break;
          prevX = x; prevY = y;
        }

        if (v.phase === 'shooting') {
          v.travelled += advance;
          v.x = frameStartX + v.dirX * advance;
          v.y = frameStartY + v.dirY * advance;
          setVineTravelRope(v, hand);
          if (v.travelled >= v.maxRange - 0.001) v.phase = 'retracting';
        }
      } else if (v.phase === 'attached') {
        const target = v.target;
        if (!target || !target.alive || target.gone) {
          v.phase = 'retracting';
          v.target = null;
        } else {
          v.x = target.root.x + v.ox;
          v.y = target.root.y + v.oy;
          const dx = hand.x - v.x, dy = hand.y - v.y;
          const d = Math.hypot(dx, dy);
          if (d > v.length && d > 0.001 && target.mode === 'active') {
            const nx = dx / d, ny = dy / d;
            const extension = d - v.length;
            const tug = (420 + Math.min(520, extension * 3)) * 0.46;
            target.root.vx = clamp(target.root.vx + nx * tug * dt, -1050, 1050);
            target.root.vy = clamp(target.root.vy + ny * tug * dt, -850, 850);
            if (d > v.length + 8) { target.root.grounded = false; target.root.plat = null; }
          }
          updateVineRope(v, hand, { x: v.x, y: v.y }, dt);
          v.age += dt;
          if (v.age >= v.attachFor) {
            v.phase = 'retracting';
            v.target = null;
          }
        }
      }

      if (v.phase === 'retracting') {
        const dx = hand.x - v.x, dy = hand.y - v.y;
        const d = Math.hypot(dx, dy);
        const step = v.retractSpeed * dt;
        if (d <= step + 12) continue;
        const safeD = Math.max(d, 0.001);
        const oldX = v.x, oldY = v.y;
        v.x += dx / safeD * step;
        v.y += dy / safeD * step;
        setVineTravelRope(v, hand);
      }
      keep.push(v);
    }
    enemyVines = keep;
  }

  function playerControl(dt) {
    const f = player;
    if (!f) return;
    f.swapT = Math.max(0, f.swapT - dt);
    f.comboT = Math.max(0, f.comboT - dt);
    if (state !== 'play' || counting()) { f.input.x = 0; return; }
    const mx = input.joyX || (input.right ? 1 : 0) - (input.left ? 1 : 0);
    f.input.x = mx;
    const q = input.queued;
    if (run && run.tut && mx) run.tut.moved += dt;   // any steer input counts as moving
    if (q.jump) { if (f.jump()) { if (run && run.tut) run.tut.jumped++; Sfx.jump(); fx.burst(f.root.x, f.root.y, '#ffffff', 8, 140, { life: 0.3 }); } q.jump = false; }
    if (q.drop) {
      // only drop through when there is an island below to land on, never into the void
      if (f.root.grounded && platformBelow(f.root.x, f.root.y, 900, f.root.plat)) f.drop();
      q.drop = false;
    }
    const a = playerAim();
    const o = aimFrom(f);
    if (!f.action) {
      f.aim = Math.atan2(a.y - o.y, a.x - o.x);
      if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
      else if (input.mouse) f.facing = a.x >= f.root.x ? 1 : -1;
    }
    const kit = ELEMENT_BY_ID[f.el].moves;
    const count = mv => { if (run && run.tut) { if (mv === kit[0]) run.tut.attacks++; else run.tut.powers++; } };
    for (const [key, mv] of [['p1', kit[1]], ['p2', kit[2]]]) {
      if (!q[key]) continue;
      // a power pressed while another move is still finishing waits briefly instead of being dropped
      const held = (q[key + 'T'] || 0) + dt;
      if (tryMove(f, mv, a.x, a.y)) { count(mv); q[key] = false; }
      else if ((f.cds[mv.id] || 0) > 0.15) { Sfx.denied(); q[key] = false; }
      else if (held > 0.45) q[key] = false;
      q[key + 'T'] = q[key] ? held : 0;
    }
    if (f.el === 'nature' && kit[0].vineSwing) {
      if (input.attack || q.attack) {
        if (!vineSwing) attachVine(f, a);
        q.attack = false;
      } else if (vineSwing) vineSwing = null;
    } else if (input.attack || q.attack) { if (tryMove(f, kit[0], a.x, a.y)) count(kit[0]); q.attack = false; }
  }

  function press(action) {
    if (state !== 'play' || paused || !player || counting()) return;
    if (action === 'attack') input.attack = true;
    input.queued[action] = true;
  }
  function release(action) { if (action === 'attack') input.attack = false; }
  function setKey(dir, on) { input[dir] = on; }
  function setJoy(x) { input.joyX = x; }
  function setDirAim(a) { input.dirAim = a; }
  function setMouse(sx, sy) { input.mouse = sx == null ? null : screenToWorld(sx, sy); }

  function selectSlot(i) {
    const f = player;
    if (!f || state !== 'play' || counting() || i >= f.loadout.length || f.elIdx === i || f.swapT > 0) return false;
    f.elIdx = i; f.swapT = SWAP_CD;
    setPlayerElement(f, f.loadout[i]);
    return true;
  }
  function cycleSlot(d) { if (player && player.loadout.length > 1) selectSlot((player.elIdx + d + player.loadout.length) % player.loadout.length); }

  /* ---------------------------------------------------------- update */
  function update(realDt) {
    time += realDt;
    if (paused || rhythmFreeze) return;
    if (readyT > 0 && state === 'play') countTick(realDt);
    if (hitstop > 0) { hitstop -= realDt; return; }
    if (slowmo > 0) { slowmo -= realDt; timeScale = lerp(timeScale, 0.3, 0.2); } else timeScale = lerp(timeScale, 1, 0.1);
    shake = Math.max(0, shake - realDt * 40);
    hurtFlash = Math.max(0, hurtFlash - realDt * 1.6);
    healFlash = Math.max(0, healFlash - realDt * 1.5);
    realmFlash = Math.max(0, realmFlash - realDt * 1.2);
    combo.t = Math.max(0, combo.t - realDt);
    if (combo.t <= 0 && combo.n) { combo.n = 0; hooks.onCombo && hooks.onCombo(0); }

    if (state === 'round') { endTimer -= realDt; if (endTimer <= 0) nextRound(); }
    if (state === 'won' || state === 'lost') {
      endTimer -= realDt;
      if (endTimer <= 0) { const won = state === 'won'; state = 'done'; finish(won); }
    }
    if (state === 'idle') demoTick(realDt);
    if (mode === 'test' && dummyTimer > 0 && state === 'play') {
      dummyTimer -= realDt;
      if (dummyTimer <= 0) { const d = spawnTestDummy(); fx.ring(d.center().x, d.center().y, '#ece6da', 90, 0.4, 8); Sfx.portal(); }
    }

    acc += realDt * timeScale;
    let steps = 0;
    while (acc >= STEP && steps < 10) { acc -= STEP; steps++; step(STEP); }
    if (steps >= 10) acc = 0;
    amb.update(realDt * timeScale, view);
    if (realm.fireworks) { skyShow.ambient(realDt, view); skyShow.update(realDt * timeScale); }
    updateCam(realDt, false);
  }

  /* element preview: the hero runs through every move of an element against sparring dummies */
  let preview = null;
  const PREVIEW_SEQ = [0, 0, 1, 0, 2];
  function startPreview(id) {
    idleScene(idleRealm());
    player.loadout = [id];
    setPlayerElement(player, id, true);
    const sp = islands[0];
    for (const dx of [320, -230]) { const d = spawnEnemyAt({ type: 'grunt', element: realm.element, d: 0 }, sp.x + dx, sp.top, true); d.decor = true; d.facing = dx > 0 ? -1 : 1; }
    preview = { el: id, i: 0, t: 0.7 };
  }
  function stopPreview() { preview = null; idleDemo.t = 0.6; }
  function previewTick(dt) {
    preview.t -= dt;
    if (preview.t > 0 || !player || !player.canAct || player.action) return;
    const slot = PREVIEW_SEQ[preview.i % PREVIEW_SEQ.length];
    const mv = ELEMENT_BY_ID[preview.el].moves[slot];
    const foes = enemies.filter(e => e.alive).sort((a, b) => Math.abs(a.root.x - player.root.x) - Math.abs(b.root.x - player.root.x));
    const t = foes[0];
    const tc = t ? t.chest() : { x: player.root.x + player.facing * 300, y: player.root.y - 80 };
    for (const k in player.cds) player.cds[k] = 0;
    player.facing = tc.x >= player.root.x ? 1 : -1;
    if (!tryMove(player, mv, tc.x, tc.y)) { preview.t = 0.2; return; }
    hooks.onPreviewMove && hooks.onPreviewMove(slot, preview.i % PREVIEW_SEQ.length);
    preview.i++;
    preview.t = slot === 0 ? 0.9 : 2.1;
  }

  function demoTick(dt) {
    if (preview) { previewTick(dt); return; }
    if (dev.noDemo) return;
    idleDemo.t -= dt;
    if (idleDemo.t > 0 || !player || !player.canAct) return;
    const kit = ELEMENT_BY_ID[player.el].moves;
    const target = enemies[0];
    const tc = target ? target.chest() : { x: player.root.x + 300, y: player.root.y - 80 };
    const mv = kit[[0, 0, 1, 0, 2][idleDemo.i++ % 5]];
    const safe = { melee: 1, projectile: 1, nova: 1, shield: 1, heal: 1, strike: 1, beam: 1, zone: 1, wave: 1 };
    if (!safe[mv.kind] || mv.flat || mv.vineSwing) { idleDemo.t = 0.4; return; }
    player.facing = tc.x >= player.root.x ? 1 : -1;
    tryMove(player, mv, tc.x, tc.y);
    idleDemo.t = rand(1.1, 1.8);
  }

  function step(dt) {
    for (const isl of islands) isl.update(dt);
    playerControl(dt);
    for (const e of enemies) if (e.ai) { updateAI(e, dt); aiAir(e); }
    traitTick(dt);
    mapTick(dt);
    const fighters = player ? enemies.concat([player]) : enemies;
    for (const f of fighters) {
      if (f.gone) continue;
      if (f.tagCd > 0) f.tagCd -= dt;
      if (f.dummy) f.hp = f.maxHp;
      if (f.pact > 0) { f.pact -= dt; if (Math.random() < dt * 20) { const q = f.center(); fx.add({ x: q.x + rand(-20, 20), y: q.y + rand(-40, 30), vy: -rand(40, 120), color: pick(['#ff6f86', '#a3173a']), size: rand(3, 6), life: 0.5 }); } }
      if (f.haste > 0) {
        f.haste -= dt;
        for (const k in f.cds) if (f.cds[k] > 0 && f.cds[k] < 900) f.cds[k] -= dt;   // cooldowns run twice as fast
        if (Math.random() < dt * 25) { const q = f.center(); fx.add({ x: q.x - f.facing * rand(10, 30), y: q.y + rand(-40, 40), vx: -f.facing * rand(80, 200), color: pick(['#ffe9a8', '#ffffff']), size: rand(3, 6), life: 0.3 }); }
        if (f.haste <= 0) f.speed = f.baseSpeed;
      }
      if (f.stopT > 0) {
        f.stopT -= dt;
        if (f.stopT <= 0) {
          f.status.freeze = 0;
          const c = f.center(), dmg = (f.stored || 0) * (f.stopBonus || 1);
          fx.ring(c.x, c.y, '#ffe9a8', 90, 0.35, 8);
          if (dmg > 0 && f.alive) {
            applyHit(f.stopOwner, f, { mv: null, el: 'time', dmg, knock: 300 + Math.min(900, dmg * 14), lift: 0.5, dirX: f.storedDir || 1, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y, release: true });
            fx.text(c.x, c.y - 100, 'TIME RESUMES!', '#ffe9a8', 22, { dur: 0.9 });
          }
          f.stored = 0;
        } else f.status.freeze = Math.max(f.status.freeze, 0.1);
      }
      if (f.engulf) {
        const E = f.engulf;
        E.t -= dt; E.tick -= dt;
        f.status.freeze = 0;
        const by = E.y0 - 130 - Math.sin(time * 3) * 8;
        teleport(f, E.x + Math.sin(time * 2) * 10, by + 60 * f.s);
        f.action = null;
        if (E.tick <= 0) { E.tick = 0.3; applyHit(E.owner, f, { mv: null, el: 'slime', dmg: E.mv.dps * 0.3, knock: 0, lift: 0, dirX: 0, dirY: 0, idx: P.PELVIS, px: f.center().x, py: f.center().y, quiet: true }); }
        if (E.t <= 0 || !f.alive) {
          f.engulf = null;
          const c = f.center();
          fx.burst(c.x, c.y, '#8dfc9a', 30, 420, { kind: 'drop', add: false });
          fx.ring(c.x, c.y, '#8dfc9a', 90, 0.35, 8);
          if (f.alive) applyHit(E.owner, f, { mv: E.mv, el: 'slime', dmg: E.mv.dmg, knock: E.mv.knock, lift: E.mv.lift, dirX: Math.sign(c.x - E.owner.root.x) || 1, dirY: 0, idx: P.PELVIS, px: c.x, py: c.y });
          Sfx.splash();
        }
      }
      if (f.secondLife > 0) { f.secondLife -= dt; if (Math.random() < dt * 12) { const q = f.center(); fx.add({ x: q.x + rand(-18, 18), y: q.y + rand(-30, 30), vy: -rand(40, 100), color: pick(['#b8f5ff', '#ffffff']), size: rand(3, 6), life: 0.5 }); } }
      if (f.vanish > 0) f.vanish -= dt;
      if (f.bouncy > 0) { f.bouncy -= dt; if (Math.random() < dt * 10) { const q = f.center(); fx.add({ kind: 'ring', x: q.x, y: q.y, color: '#ffb3c7', size: 40, life: 0.3, width: 2 }); } }
      if (f.tether) { f.tether.t -= dt; if (f.tether.t <= 0 || !f.tether.foe.alive) f.tether = null; }
      if (f.jet > 0) {
        f.jet -= dt; f.root.jumps = 0;   // jump as often as you like
        const q = f.pts[P.PELVIS];
        if (Math.random() < dt * 40) fx.add({ kind: 'flame', x: q.x - f.facing * 10, y: q.y + 10, vx: rand(-30, 30), vy: rand(200, 360), color: pick(['#ffd36b', '#ff8a3d', '#9fd4ff']), size: rand(6, 10), life: 0.25, add: true });
        f.jetTick = (f.jetTick || 0) - dt;
        if (f.jetTick <= 0 && !f.root.grounded) {
          f.jetTick = 0.2;
          for (const t of opponents(f)) { if (!t.alive || blocked(t)) continue; const c = t.center(); if (Math.abs(c.x - q.x) < 50 && c.y > q.y && c.y - q.y < 260) applyHit(f, t, { mv: { burn: { dps: 3, dur: 1.5 } }, el: 'gadget', dmg: f.jetDps * 0.2, knock: 200, lift: 0, dirX: 0, dirY: 1, idx: P.HEAD, px: c.x, py: c.y, quiet: true }); }
        }
      }
      if (f.zip) {
        const Z = f.zip, c = f.center(), dx = Z.x - c.x, dy = Z.y - c.y, d = Math.hypot(dx, dy);
        Z.t -= dt;
        if (d < 50 || Z.t <= 0) {
          f.zip = null; f.root.vx *= 0.3; f.root.vy = -300;
          if (Z.foe && Z.foe.alive) { const tc = Z.foe.center(); applyHit(f, Z.foe, { mv: Z.mv, el: 'gadget', dmg: Z.mv.dmg, knock: Z.mv.knock, lift: Z.mv.lift, dirX: f.facing, dirY: 0, idx: P.PELVIS, px: tc.x, py: tc.y }); }
        } else { f.root.vx = dx / d * Z.mv.speed; f.root.vy = dy / d * Z.mv.speed; f.root.grounded = false; f.root.plat = null; if (Z.foe) { Z.x = Z.foe.center().x; Z.y = Z.foe.center().y; } }
      }
      if (f.burrow) {
        const B = f.burrow;
        B.t -= dt;
        const isl = B.isl, nx = clamp(f.root.x + B.dir * B.mv.speed * dt, isl.left + 20, isl.right - 20);
        teleport(f, nx, isl.top);
        f.invuln = Math.max(f.invuln, 0.1); f.action = null;
        if (Math.random() < dt * 40) fx.add({ kind: 'drop', x: nx + rand(-14, 14), y: isl.top - 2, vx: rand(-80, 80), vy: -rand(120, 300), g: 1400, color: pick(['#f2d28b', '#c2902f']), size: rand(3, 6), life: 0.5, add: false });
        if (B.t <= 0 || Math.abs(nx - B.tx) < 12 || nx <= isl.left + 21 || nx >= isl.right - 21) {
          f.burrow = null; f.hidden = false;
          f.root.vy = -900; f.root.grounded = false; f.root.plat = null;
          nova(f, nx, isl.top - 20, B.mv, 'sand');
          for (let i = 0; i < 30; i++) fx.add({ kind: 'drop', x: nx + rand(-40, 40), y: isl.top, vx: rand(-200, 200), vy: -rand(400, 900), g: 1500, color: pick(['#f2d28b', '#c2902f', '#e8c070']), size: rand(3, 7), life: 0.8, add: false });
        }
      }
      if (f.sling) {
        f.sling.t -= dt;
        const c = f.center();
        for (const t of opponents(f)) {
          if (!t.alive || blocked(t) || f.sling.hit.has(t)) continue;
          const tc = t.center();
          if (dist(c.x, c.y, tc.x, tc.y) > 60 * t.s) continue;
          f.sling.hit.add(t);
          applyHit(f, t, { mv: f.sling.mv, el: 'rubber', dmg: f.sling.mv.dmg, knock: f.sling.mv.knock, lift: f.sling.mv.lift, dirX: Math.sign(f.root.vx) || f.facing, dirY: 0, idx: P.PELVIS, px: tc.x, py: tc.y });
        }
        if (f.sling.t <= 0 || f.root.grounded) f.sling = null;
      }
      if (f.puppet) {
        f.puppet.t -= dt;
        if (f.puppet.t <= 0 || !f.alive) { f.team = 'enemy'; f.puppet = null; fx.burst(f.center().x, f.center().y, '#f0d2a8', 14, 220); }
      }
      updateAction(f, dt);
      if (f.status.burn > 0 && f.alive && !f.decor) {
        f.hp -= f.status.burnDps * dt * (f.isPlayer ? pStats.armor : 1);
        if (Math.random() < dt * 40) {   // translucent square embers drifting up off the body
          const q = f.pts[pick([P.HEAD, P.NECK, P.PELVIS, P.FELB, P.BELB, P.FKNEE, P.BKNEE, P.FHAND, P.BHAND])];
          fx.add({ kind: 'cinder', x: q.x + rand(-7, 7), y: q.y + rand(-7, 5), vx: rand(-25, 25), vy: -rand(70, 150), color: pick(['#ff5a1f', '#ff7a2a', '#ff9a3c', '#ffc05a']), size: rand(4, 8), life: rand(0.4, 0.75), drag: 1.4, rot: rand(0, 1.6), vr: rand(-3, 3), add: false });
        }
        if (f.hp <= 0) kill(f, null, 0, -200, P.PELVIS);
      }
      if (f.status.poison > 0 && f.alive && !f.decor) {
        f.hp -= f.status.poisonDps * dt * (f.isPlayer ? pStats.armor : 1);
        if (Math.random() < dt * 14) { const c = f.center(); fx.add({ x: c.x + rand(-14, 14), y: c.y + rand(-30, 20), vy: -rand(30, 80), color: pick(['#a6e35b', '#6fbf2e']), size: rand(4, 7), life: rand(0.4, 0.7) }); }
        if (f.hp <= 0) kill(f, null, 0, -200, P.PELVIS);
      }
      f.update(dt, islands, zoneForce);
      if (f.isPlayer && vineSwing) updateVineSwing(f, dt);
      if (f.decor) {
        f.hp = f.maxHp;
        if (f.mode === 'active' && mode !== 'tutorial') f.root.x = clamp(f.root.x, islands[0].left + 60, islands[0].right - 60);
      }
      const yy = f.alive ? Math.min(f.root.y, f.pelvis.y + 60) : f.pelvis.y;
      if (yy > RINGOUT_Y) {
        if (f.decor || (state === 'idle' && f.isPlayer)) {
          const isl = islands[0];
          if (f.decor && run && run.tut) { run.tut.ringouts = (run.tut.ringouts || 0) + 1; Sfx.kill(); hooks.onToast && hooks.onToast('RING OUT!'); }
          teleport(f, isl.x + (f.decor ? 170 : -120), isl.top - 300);
          f.mode = 'active'; f.m = 1; f.stunT = 0;
        } else ringOut(f);
      }
    }
    updateEnemyVines(dt);
    for (let i = 0; i < fighters.length; i++) for (let j = i + 1; j < fighters.length; j++) {
      const a = fighters[i], b = fighters[j];
      if (!a.alive || !b.alive || a.mode !== 'active' || b.mode !== 'active') continue;
      const dx = b.root.x - a.root.x;
      if (Math.abs(dx) < 34 && Math.abs(b.root.y - a.root.y) < 60) { const push = (34 - Math.abs(dx)) * 4 * (Math.sign(dx) || 1); a.root.vx -= push; b.root.vx += push; }
    }

    updateTwist(dt);
    updateEvent(dt);
    updateProjectiles(dt);
    updateWaves(dt);
    updateZones(dt);
    updateStrikes(dt);
    updateSpecials(dt);

    for (const s of spawns) {
      s.t -= dt;
      if (Math.random() < 0.5) fx.add({ x: s.isl.x + s.ox + rand(-30, 30), y: s.isl.top - rand(0, 20), vy: -rand(80, 220), color: AURA[s.el], size: rand(4, 8), life: 0.5 });
      if (s.t <= 0) {
        // step out of the portal standing on the marked island (no drop, so no landing bounce)
        s.done = true;
        const e = spawnEnemyAt(s.spec, s.isl.x + s.ox, s.isl.top, true, s.isl);
        const c = e.center(), col = (ELEMENT_BY_ID[s.el] || NEUTRAL).color;
        fx.ring(c.x, c.y, col, 80, 0.35, 8); fx.burst(c.x, c.y, col, 14, 240);
      }
    }
    spawns = spawns.filter(s => !s.done);

    if (state === 'play' && mode !== 'duel') {
      pickupTimer -= dt;
      if (pickupTimer <= 0 && pickups.length < 2) { spawnPickup(); pickupTimer = rand(11, 17); }
    }
    for (const pk of pickups) {
      pk.t += dt; pk.life -= dt;
      pk.x = pk.isl.x + pk.ox; pk.y = pk.isl.top + pk.oy + Math.sin(pk.t * 2) * 12;
      if (player && player.alive && dist(player.chest().x, player.chest().y, pk.x, pk.y) < 55) collectPickup(pk);
      if (pk.life <= 0) pk.dead = true;
    }
    pickups = pickups.filter(p => !p.dead);

    if (state === 'play' && waveTimer > 0 && aliveEnemies().length === 0 && spawns.length === 0) {
      waveTimer -= dt;
      if (waveTimer <= 0) nextWave();
    }
    fx.update(dt);
  }

  /* ---------------------------------------------------------- render */
  function drawVineRope(c, v, owner) {
    if (!v || !owner || !owner.alive) return;
    const hand = owner.hand();
    const rope = v.rope;
    c.save();
    c.strokeStyle = '#6ebd51'; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    if (rope && rope.length > 2) {
      c.moveTo(hand.x, hand.y);
      for (let i = 1; i < rope.length - 1; i++) {
        const midX = (rope[i].x + rope[i + 1].x) * 0.5;
        const midY = (rope[i].y + rope[i + 1].y) * 0.5;
        c.quadraticCurveTo(rope[i].x, rope[i].y, midX, midY);
      }
      c.lineTo(v.x, v.y);
    } else {
      c.moveTo(hand.x, hand.y); c.lineTo(v.x, v.y);
    }
    c.stroke();

    // The same small leaves used by the player's original vine grow along enemy lashes.
    if (rope && rope.length > 3) {
      const stride = Math.max(2, Math.floor(rope.length / 7));
      c.save();
      c.lineWidth = 1.15;
      for (let i = stride, leafIndex = 0; i < rope.length - 1; i += stride, leafIndex++) {
        const prev = rope[Math.max(0, i - 1)];
        const p = rope[i];
        const next = rope[Math.min(rope.length - 1, i + 1)];
        const tangent = Math.atan2(next.y - prev.y, next.x - prev.x);
        const side = leafIndex % 2 === 0 ? -1 : 1;
        const angle = tangent + side * 0.92;
        const size = 0.82 + (leafIndex % 3) * 0.12;
        c.save();
        c.translate(p.x, p.y);
        c.rotate(angle);
        c.scale(size, size);
        c.fillStyle = '#6ebd51';
        c.beginPath();
        c.moveTo(-1, 0);
        c.quadraticCurveTo(1, -4.5, 9, -5.5);
        c.quadraticCurveTo(8.5, 0.5, -1, 0);
        c.fill();
        c.restore();
      }
      c.restore();
    }
    c.globalCompositeOperation = 'lighter';
    Glow.draw(c, '#9ae66e', v.x, v.y, 15, 0.55);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#d8ffb7';
    c.beginPath(); c.arc(v.x, v.y, 6, 0, TAU); c.fill();
    c.restore();
  }

  function render() {
    const c = ctx;
    // a mod element can be switched off or deleted while still worn: fall back to the loadout
    if (player && player.el !== 'none' && !ELEMENT_BY_ID[player.el]) setPlayerElement(player, Save.loadout().find(id => ELEMENT_BY_ID[id]) || ELEMENTS[0].id, true);
    c.setTransform(1, 0, 0, 1, 0, 0);
    const pxScale = Math.min(view.scale * dpr, 1.5);
    const bg = Backdrop.render(realm, view, pxScale);
    if (cam.z > 1.001) {
      // backdrop zooms less than the play field for a little parallax depth
      const zp = 1 + (cam.z - 1) * 0.4;
      const sw = bg.width / zp, sh = bg.height / zp;
      const fx = (cam.x * view.scale + view.ox) / view.cw, fy = (cam.y * view.scale + view.oy) / view.ch;
      // a backdrop built around a centrepiece (the Radiant Citadel's castle) never pans sideways,
      // so the centrepiece stays dead centre on screen
      const lockX = realm.decor === 'citadel';
      const sx = lockX ? (bg.width - sw) / 2 : clamp(fx * bg.width - sw / 2, 0, bg.width - sw), sy = clamp(fy * bg.height - sh / 2, 0, bg.height - sh);
      c.drawImage(bg, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      drawLiveSand(c, bg, pxScale, sx, sy, sw, sh);
    } else { c.drawImage(bg, 0, 0, canvas.width, canvas.height); drawLiveSand(c, bg, pxScale, 0, 0, bg.width, bg.height); }
    if (realm.fireworks) {
      // New Year: hands and fireworks are drawn in the backdrop's own space, so they stay on the
      // clock however the camera sits. On the menu the city slides out from under the button column.
      const off = Math.round((cam.sx || 0) * dpr), zp = cam.z > 1.001 ? 1 + (cam.z - 1) * 0.4 : 1, sw = bg.width / zp, sh = bg.height / zp;
      if (off > 0) { c.save(); c.scale(-1, 1); c.drawImage(bg, 0, 0, bg.width, bg.height, -off, 0, canvas.width, canvas.height); c.restore(); c.drawImage(bg, off, 0, canvas.width, canvas.height); }
      const fx = zp > 1 ? (cam.x * view.scale + view.ox) / view.cw : 0.5, fy = zp > 1 ? (cam.y * view.scale + view.oy) / view.ch : 0.5;
      const sx = off > 0 ? 0 : clamp(fx * bg.width - sw / 2, 0, bg.width - sw), sy = off > 0 ? 0 : clamp(fy * bg.height - sh / 2, 0, bg.height - sh);
      const kx = canvas.width / (off > 0 ? bg.width : sw), ky = canvas.height / (off > 0 ? bg.height : sh);
      c.save();
      c.setTransform(pxScale * kx, 0, 0, pxScale * ky, (-view.x0 * pxScale - sx) * kx + Math.max(0, off), (-view.y0 * pxScale - sy) * ky);
      // the tower's clock counts Midnight Rush down for real; on the menu it tells the player's own time
      const N = run && run.ev && run.ev.ny, d = N ? null : new Date(Date.now());
      NewYearArt.live(c, skyShow, view, N ? -N.left / 60 * 12 : d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60, N ? 60 - Math.ceil(N.left) : d.getSeconds());
      c.restore();
    }
    const sk = shake > 0 && Save.data.settings.shake ? shake * 0.6 : 0;
    const k = cam.k * dpr;
    const shakeX = rand(-sk, sk), shakeY = rand(-sk, sk);
    const worldTop = -(cam.oy + shakeY) / cam.k;
    c.setTransform(k, 0, 0, k, (cam.ox + shakeX) * dpr, (cam.oy + shakeY) * dpr);

    amb.drawBack(c, view, time);
    if (midnights.length && !merry) {
      let k = 0; for (const M of midnights) k = Math.max(k, Math.min(1, M.t / 0.3) * clamp((M.mv.wait + 1.9 - M.t) / 0.6, 0, 1));
      c.fillStyle = `rgba(6,8,30,${0.62 * k})`; c.fillRect(view.x0, view.y0, view.w, view.h);
    }
    for (const z of zones) drawZoneT(c, z, true);
    for (const isl of islands) isl.draw(c, realm, time);
    if (stageDef && stageDef.map) MapKit.drawWorld(c, stageDef.map, islands, time, run && run.gUsed);
    for (const z of zones) drawZoneT(c, z, false);
    for (const s of spawns) drawPortal(c, s, worldTop);
    for (const p of pickups) drawPickup(c, p);

    c.globalCompositeOperation = 'lighter';
    for (const e of enemies) if (e.alive && e.action && !e.action.fired && !e.decor) Glow.draw(c, e.accent, e.hand().x, e.hand().y, 22 + 26 * Math.min(1, e.action.t / e.action.move.windup), 0.7);
    c.globalCompositeOperation = 'source-over';

    for (const e of enemies) if (!e.alive && !e.gone) e.draw(c, time);
    for (const e of enemies) if (e.alive) {
      if (e.traits && e.traits.has('ghost')) c.globalAlpha = 0.5 + Math.sin(time * 9 + e.root.x * 0.01) * 0.2;
      e.draw(c, time); c.globalAlpha = 1;
    }
    drawTraitFx(c);
    if (player && !player.gone) { player.draw(c, time); drawSwipe(c, player); drawMeleeWeapon(c, player); }
    for (const e of enemies) if (e.alive) { drawSwipe(c, e); drawMeleeWeapon(c, e); }

    for (const w of waves) drawWave(c, w);
    for (const p of projectiles) drawProjectileT(c, p);
    if (vineSwing && player && input.attack) drawVineRope(c, vineSwing, player);
    for (const v of enemyVines) drawVineRope(c, v, v.owner);
    for (const f of player ? enemies.concat([player]) : enemies) {
      const a = f.action;
      if (a && a.beam && a.move.kind === 'beam' && a.t < a.move.windup + a.move.active) drawBeam(c, a.beam);
    }

    drawStrikeMarkers(c);
    drawSpecials(c);
    drawTwistWorld(c);
    drawEventWorld(c);
    fx.draw(c);
    if (dev.cinematic) { amb.drawFront(c, view, time); c.setTransform(dpr, 0, 0, dpr, 0, 0); return; }
    for (const e of enemies) if (e.alive && !e.decor && e.kind !== 'boss' && !e.traitBoss) drawEnemyBar(c, e);
    if (player && player.alive && state !== 'idle') drawPlayerMarker(c);
    for (const e of enemies) if (e.alive && e.action && !e.action.fired && !e.decor) drawTelegraph(c, e);
    if (player && player.alive && state === 'play' && input.mouse) drawReticle(c);

    amb.drawFront(c, view, time);
    fx.drawTexts(c, cam.k);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTwistScreen(c);
    drawEventScreen(c);
    if (cam.z > 1.001 && state === 'play') drawOffscreen(c);
    drawVignettes(c);
    if (stageDef && stageDef.map && state !== 'idle') MapKit.drawGrade(c, view.cw, view.ch, stageDef.map.grade);
  }

  // edge arrows for foes outside the zoomed camera
  function drawOffscreen(c) {
    const cw = view.cw, ch = view.ch, m = 26;
    for (const e of enemies) {
      if (!e.alive || e.decor) continue;
      const p = e.chest();
      const sx = p.x * cam.k + cam.ox, sy = p.y * cam.k + cam.oy;
      if (sx > 0 && sx < cw && sy > 0 && sy < ch) continue;
      const x = clamp(sx, m, cw - m), y = clamp(sy, m + 110, ch - m);
      const a = Math.atan2(sy - y, sx - x);
      c.save(); c.translate(x, y); c.rotate(a);
      c.fillStyle = 'rgba(16, 19, 31, 0.75)';
      c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill();
      c.fillStyle = e.kind === 'boss' ? '#ffcf5a' : '#ff5a6a';
      c.beginPath(); c.moveTo(11, 0); c.lineTo(-5, -8); c.lineTo(-2, 0); c.lineTo(-5, 8); c.closePath(); c.fill();
      c.restore();
    }
  }

  // Melee looks, one per element: body/edge colours, ribbon width, how long it lingers and an
  // accent emitted along the edge while the swing is live (see swingAccent)
  const SWING_LOOK = {
    light:   { body: '#f2b41c', edge: '#fffbe5', w: 0.5, hold: 1.0, accent: 'glint', echo: 2 },
    crimson: { body: '#7a0c24', edge: '#ff2e4d', w: 0.46, hold: 1.0, accent: 'blood', echo: 1, dark: true },
    moon:    { body: '#6f7fc4', edge: '#eef2ff', w: 0.38, hold: 1.4, accent: 'mote', echo: 1 },
    shadow:  { body: '#2a1840', edge: '#b48cff', w: 0.62, hold: 1.1, accent: 'ink', echo: 0, dark: true },
    time:    { body: '#b88a2e', edge: '#fff1c4', w: 0.32, hold: 1.0, accent: 'tick', echo: 3 },
    steel:   { body: '#7f8ea3', edge: '#ffffff', w: 0.3, hold: 0.8, accent: 'spark', echo: 0 },
    smoke:   { body: '#6f6a7c', edge: '#d9d5e2', w: 0.4, hold: 0.6, accent: 'puff', echo: 0 },
    arcane:  { body: '#7a3fd0', edge: '#f4e7ff', w: 0.48, hold: 1.1, accent: 'glint', echo: 1 },
  };
  const swingLook = el => SWING_LOOK[el] || { body: (ELEMENT_BY_ID[el] || NEUTRAL).deep, edge: mixHex((ELEMENT_BY_ID[el] || NEUTRAL).color, '#ffffff', 0.5), w: 0.45, hold: 1.0, accent: null, echo: 0 };

  // particles thrown off the edge of a live swing or the head of a live punch
  function swingAccent(f, act, x, y, ux, uy) {
    const el = act.el, L = swingLook(el), E = ELEMENT_BY_ID[el] || NEUTRAL;
    switch (L.accent) {
      case 'glint': if (Math.random() < 0.7) fx.add({ kind: 'spark', x, y, vx: ux * rand(80, 220) + rand(-60, 60), vy: uy * rand(80, 220) + rand(-90, 20), color: L.edge, size: rand(3, 5), life: rand(0.18, 0.32), drag: 5 }); break;
      case 'blood':
        if (Math.random() < 0.5) fx.add({ kind: 'smoke', x, y, vx: ux * rand(20, 60), vy: uy * rand(20, 60) - rand(10, 30), color: pick(['#a3122f', '#c8143a']), size: rand(3, 5), life: rand(0.25, 0.4), grow: 8, add: false });
        if (Math.random() < 0.35) fx.add({ kind: 'drop', x, y, vx: ux * rand(120, 320) + rand(-50, 50), vy: uy * rand(60, 200) - rand(40, 160), g: 1400, color: pick(['#8e0f2a', '#b3163a', '#5e0a1c']), size: rand(2.5, 4), life: rand(0.35, 0.55), add: false }); break;
      case 'mote': if (Math.random() < 0.6) fx.add({ x, y, vx: rand(-30, 30), vy: rand(-50, -10), color: '#dfe6ff', size: rand(2.5, 4), life: rand(0.5, 0.9), drag: 1.5 }); break;
      case 'ink': fx.add({ kind: 'smoke', x: x + rand(-6, 6), y: y + rand(-6, 6), vx: ux * 40 + rand(-25, 25), vy: rand(-60, -20), color: pick(['#1b1029', '#2a1840']), size: rand(5, 9), life: rand(0.45, 0.7), grow: 14, add: false }); break;
      case 'puff':   // a brief smoke trail: soft puffs left in the fist's wake, drifting up and thinning out
        for (let i = 0; i < 3; i++) { const k = rand(0, 1); fx.add({ kind: 'smoke', x: x - ux * k * 22 + rand(-2, 2), y: y - uy * k * 22 + rand(-2, 2), vx: -ux * rand(20, 60) + rand(-8, 8), vy: -rand(10, 30), drag: 3, color: pick(['#c9c5d3', '#b3aebf', '#9d98aa']), size: rand(2.5, 4.5), life: rand(0.28, 0.42), grow: 34, add: false }); }
        break;
      case 'tick': if (Math.random() < 0.5) fx.add({ kind: 'spark', x, y, vx: -uy * rand(120, 200), vy: ux * rand(120, 200), color: '#ffe7a8', size: rand(2.5, 3.5), life: 0.16, drag: 8 }); break;
      case 'spark': if (Math.random() < 0.55) fx.add({ kind: 'spark', x, y, vx: ux * rand(250, 520) + rand(-120, 120), vy: uy * rand(250, 520) - rand(0, 200), g: 900, color: pick(['#ffffff', '#ffe9b0', '#cfd8e6']), size: rand(2.5, 4), life: rand(0.15, 0.3), drag: 2 }); break;
      default:
        if (Math.random() < 0.4) fx.add({ x, y, vx: ux * rand(40, 140), vy: uy * rand(40, 140) - 30, color: E.color, size: rand(3, 5), life: rand(0.2, 0.35), drag: 4 });
    }
  }

  // Prism Wall: a tall cut-crystal slab seen edge-on. Three faces (shaded left, bright front, cool
  // right) under a bevelled point, crisp edge highlights, a specular sheen that sweeps up the face,
  // a thin spectral sliver along one edge, and a soft glow where it meets the ground.
  function drawPrismWall(c, w) {
    const a = Math.min(1, w.t * 6) * Math.min(1, (w.dur - w.t) * 3);
    const grow = 1 - Math.pow(1 - Math.min(1, w.t * 6), 3);                     // rises with an eased snap
    const h = (w.bottom - w.top) * grow;
    if (h < 2) return;
    const x = w.x, B = w.bottom, T = B - h;
    const path = pts => { c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); };
    // a crystal: translucent, slightly asymmetric, with a jagged off-centre point and two small shards at its foot
    const main = [[x - 17, B], [x - 15, T + h * 0.3], [x - 9, T + h * 0.1], [x + 2, T], [x + 11, T + h * 0.14], [x + 16, T + h * 0.36], [x + 15, B]];
    const shardL = [[x - 30, B], [x - 27, B - h * 0.3], [x - 21, B - h * 0.42], [x - 15, B - h * 0.2], [x - 14, B]];
    const shardR = [[x + 13, B], [x + 18, B - h * 0.24], [x + 25, B - h * 0.3], [x + 28, B]];
    c.save(); c.globalAlpha = a;
    // ground glow
    c.globalCompositeOperation = 'lighter';
    c.save(); c.translate(x, B); c.scale(1, 0.42); c.translate(-x, -B);
    const gg = c.createRadialGradient(x, B, 0, x, B, 64); gg.addColorStop(0, 'rgba(159,240,232,0.4)'); gg.addColorStop(1, 'rgba(159,240,232,0)');
    c.fillStyle = gg; c.beginPath(); c.arc(x, B, 64, 0, TAU); c.fill(); c.restore();
    c.globalCompositeOperation = 'source-over';
    const body = (pts, x0, x1) => {
      const g = c.createLinearGradient(x0, T, x1, B);
      g.addColorStop(0, 'rgba(214,255,250,0.5)'); g.addColorStop(0.45, 'rgba(140,232,222,0.3)'); g.addColorStop(1, 'rgba(70,170,180,0.42)');
      path(pts); c.fillStyle = g; c.fill();
    };
    body(shardL, x - 30, x - 14); body(shardR, x + 13, x + 28); body(main, x - 17, x + 16);
    // facets: the lit left plane and the shaded right plane, both still see-through
    c.fillStyle = 'rgba(235,255,252,0.22)'; path([[x - 17, B], [x - 15, T + h * 0.3], [x - 9, T + h * 0.1], [x + 2, T], [x - 3, B]]); c.fill();
    c.fillStyle = 'rgba(30,110,130,0.18)'; path([[x + 2, T], [x + 11, T + h * 0.14], [x + 16, T + h * 0.36], [x + 15, B], [x + 6, B]]); c.fill();
    c.save(); path(main); c.clip();
    // facet edges inside the crystal: every line runs from a corner of the outline to a point on the central
    // ridge, each at its own point (staggered, never sharing one), kept faint so they read as depth
    const ridge = f => [lerp(x + 2, x - 3, f), T + h * f];
    const leftAt = f => [lerp(x - 15, x - 17, (f - 0.3) / 0.7), T + h * f], rightAt = f => [lerp(x + 16, x + 15, (f - 0.36) / 0.64), T + h * f];
    const seg = (p0, p1) => { c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); };
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(240,255,253,0.32)'; c.lineWidth = 1;
    c.beginPath(); seg([x + 2, T], [x - 3, B]); c.stroke();                        // the central ridge
    c.strokeStyle = 'rgba(240,255,253,0.2)'; c.lineWidth = 0.9;
    c.beginPath();
    seg([x - 9, T + h * 0.1], ridge(0.22)); seg([x + 11, T + h * 0.14], ridge(0.33));
    seg([x - 15, T + h * 0.3], ridge(0.47)); seg([x + 16, T + h * 0.36], ridge(0.6));
    seg(leftAt(0.72), ridge(0.8)); seg(rightAt(0.68), ridge(0.9));
    c.stroke();
    // a sheen sweeping up through it, and a thin spectral sliver along the right edge (light split by the prism)
    c.globalCompositeOperation = 'lighter';
    const sy = B - ((time * 0.55 + w.x * 0.001) % 1.4) * (h + 80);
    const sg = c.createLinearGradient(x - 17, sy + 26, x + 16, sy - 26);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.45)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sg; c.fillRect(x - 18, sy - 40, 36, 80);
    const sp = c.createLinearGradient(0, T, 0, B);
    sp.addColorStop(0, 'rgba(255,120,200,0.4)'); sp.addColorStop(0.35, 'rgba(255,230,120,0.32)'); sp.addColorStop(0.65, 'rgba(120,255,190,0.32)'); sp.addColorStop(1, 'rgba(120,170,255,0.4)');
    c.fillStyle = sp; c.fillRect(x + 11, T, 4, h);
    c.restore();
    // crisp bright edges
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(236,255,252,0.95)'; c.lineWidth = 1.8;
    path(main); c.stroke();
    c.lineWidth = 1.3; c.strokeStyle = 'rgba(236,255,252,0.75)'; path(shardL); c.stroke(); path(shardR); c.stroke();
    c.restore();
  }

  // the backdrop's living sand, drawn in world units through the same crop/scale as the backdrop
  let sandT = 0;
  function drawLiveSand(c, bg, pxScale, sx, sy, sw, sh) {
    if (realm.decor !== 'citadel') return;
    const dt = sandT ? Math.max(0, Math.min(0.05, time - sandT)) : 0; sandT = time;
    const kx = canvas.width / sw, ky = canvas.height / sh;
    c.save();
    c.setTransform(pxScale * kx, 0, 0, pxScale * ky, (-view.x0 * pxScale - sx) * kx, (-view.y0 * pxScale - sy) * ky);
    Backdrop.drawSand(c, dt);
    c.restore();
  }

  // melee slash: a tapered ribbon swept through the recent tip positions, bright at the leading
  // edge and dissolving toward the tail, with faint after-images for the faster blades
  function drawSwipe(c, f) {
    const act = f.action;
    if (!act || act.move.kind !== 'melee' || act.move.stretch || !act.trail || act.trail.length < 2) return;
    const mv = act.move;
    const u = (act.t - mv.windup) / mv.active;
    const L = swingLook(act.el);
    if (u < 0 || u > 1 + L.hold) return;
    if (mv.pose === 'punch' || mv.pose === 'heavy') { drawThrust(c, f, act, u, L); return; }
    const tr = act.trail, n = tr.length;
    const fade = clamp((1 + L.hold - u) / L.hold, 0, 1);
    const finisher = mv.combo && act.comboStep === mv.combo.n - 1;
    const inner = (i, k) => {
      const w = L.w * (finisher ? 1.35 : 1) * Math.pow(k, 0.7);
      return [lerp(tr[i].x, tr[i].ix, w), lerp(tr[i].y, tr[i].iy, w)];
    };
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    // after-images: the same arc a beat behind, thinner and fainter
    for (let e = L.echo; e >= 0; e--) {
      const off = e * 1;
      if (n - off < 2) continue;
      const ea = e ? 0.22 / e : 1;
      c.globalCompositeOperation = L.dark ? 'source-over' : 'lighter';
      // body: one quad per trail step, alpha rising toward the head of the swing
      for (let i = 1; i < n - off; i++) {
        const k = i / (n - 1), k0 = (i - 1) / (n - 1);
        const [ax, ay] = inner(i - 1, k0), [bx, by] = inner(i, k);
        c.globalAlpha = fade * ea * Math.pow(k, 1.6) * (L.dark ? 0.75 : 0.55);
        c.fillStyle = L.body;
        c.beginPath(); c.moveTo(tr[i - 1].x, tr[i - 1].y); c.lineTo(tr[i].x, tr[i].y); c.lineTo(bx, by); c.lineTo(ax, ay); c.closePath(); c.fill();
      }
      // the edge: a hairline that thickens toward the head, white-hot at the tip
      c.globalCompositeOperation = 'lighter';
      for (let i = 1; i < n - off; i++) {
        const k = i / (n - 1);
        c.globalAlpha = fade * ea * Math.pow(k, 1.2);
        c.strokeStyle = k > 0.8 ? '#ffffff' : L.edge;
        c.lineWidth = (0.6 + k * (finisher ? 4.2 : 3)) * f.s;
        c.beginPath(); c.moveTo(tr[i - 1].x, tr[i - 1].y); c.lineTo(tr[i].x, tr[i].y); c.stroke();
      }
    }
    // a soft bloom at the blade's head while it is cutting
    if (u <= 1) {
      const h = tr[n - 1];
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.55 * fade;
      Glow.draw(c, L.edge, h.x, h.y, (finisher ? 34 : 24) * f.s, 1);
    }
    c.restore();
  }

  // punches: a short spear of displaced air along the strike, a pressure cone at the fist and
  // speed lines peeling back, instead of a slash arc
  function drawThrust(c, f, act, u, L) {
    const h = f.hand(), sh = f.pts[P.FELB];
    let dx = h.x - sh.x, dy = h.y - sh.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const heavy = act.move.pose === 'heavy';
    const fade = clamp((1 + L.hold * 0.6 - u) / (L.hold * 0.6 + 0.4), 0, 1);
    const len = (heavy ? 120 : 90) * f.s * clamp(u * 1.8, 0.2, 1), wid = (heavy ? 16 : 10) * f.s;
    const nx = -dy, ny = dx;
    const tipX = h.x + dx * 18 * f.s, tipY = h.y + dy * 18 * f.s;
    c.save();
    c.globalCompositeOperation = L.dark ? 'source-over' : 'lighter';
    // the spear: widest just behind the fist, tapering to nothing behind the shoulder
    const g = c.createLinearGradient(tipX - dx * len, tipY - dy * len, tipX, tipY);
    g.addColorStop(0, rgba(L.body, 0)); g.addColorStop(0.7, rgba(L.body, 0.45 * fade)); g.addColorStop(1, rgba(L.edge, 0.8 * fade));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(tipX - dx * len, tipY - dy * len);
    c.quadraticCurveTo(tipX - dx * len * 0.3 + nx * wid, tipY - dy * len * 0.3 + ny * wid, tipX, tipY);
    c.quadraticCurveTo(tipX - dx * len * 0.3 - nx * wid, tipY - dy * len * 0.3 - ny * wid, tipX - dx * len, tipY - dy * len);
    c.fill();
    // pressure cone in front of the fist: two thin curved fronts that expand and thin out
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (let i = 0; i < (heavy ? 3 : 2); i++) {
      const r = (14 + i * 11 + u * 26) * f.s, a = Math.atan2(dy, dx);
      c.globalAlpha = fade * (0.7 - i * 0.2); c.strokeStyle = L.edge; c.lineWidth = (2.2 - i * 0.5) * f.s * fade;
      c.beginPath(); c.arc(tipX - dx * 10 * f.s, tipY - dy * 10 * f.s, r, a - 0.6 + i * 0.1, a + 0.6 - i * 0.1); c.stroke();
    }
    // speed lines peeling back from the strike
    c.globalAlpha = fade * 0.6; c.strokeStyle = L.edge; c.lineWidth = 1.2 * f.s;
    for (let i = -2; i <= 2; i++) {
      const o = i * 7 * f.s, l = (40 - Math.abs(i) * 8) * f.s;
      const x0 = tipX - dx * (20 * f.s) + nx * o, y0 = tipY - dy * (20 * f.s) + ny * o;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 - dx * l, y0 - dy * l); c.stroke();
    }
    c.globalAlpha = fade * 0.6; Glow.draw(c, L.edge, tipX, tipY, (heavy ? 30 : 20) * f.s, 1);
    c.restore();
  }

  // Visible weapon silhouettes for sword-style melee; their angle follows the live forearm.
  function drawMeleeWeapon(c, f) {
    const act = f.action;
    if (!act || act.move.kind !== 'melee' || act.move.pose !== 'swing') return;
    const mv = act.move;
    const style = mv.style || (mv.id === 'blade_arc' ? 'steel' : mv.id === 'radiant_blade' ? 'light' : act.el);
    const palettes = {
      steel:  { blade: '#d7e0ec', edge: '#f8fbff', core: '#8797ac', hilt: '#39485b', guard: '#9aa8bb', glow: null },
      light:  { blade: '#ffe88d', edge: '#fffbe5', core: '#fff6c0', hilt: '#94651c', guard: '#f6c64a', glow: '#ffe58a' },
      arcane: { blade: '#bd8aff', edge: '#f4e7ff', core: '#e9caff', hilt: '#513078', guard: '#a76aff', glow: '#a96cff' }
    };
    const pal = palettes[style];
    if (!pal) return;
    const u = (act.t - mv.windup) / Math.max(0.001, mv.active);
    if (u < -0.7 || u > 1.8) return;

    const hand = f.pts[P.FHAND], elbow = f.pts[P.FELB];
    const dx = hand.x - elbow.x, dy = hand.y - elbow.y;
    const angle = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : f.aim;
    const s = f.s, length = (style === 'steel' ? 46 : 41) * s;
    c.save();
    c.translate(hand.x, hand.y);
    c.rotate(angle);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // Glow first, followed by the crisp blade so it stays readable on every realm.
    if (pal.glow) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.shadowColor = pal.glow;
      c.shadowBlur = 10 * s;
      c.fillStyle = pal.blade;
      c.beginPath();
      c.moveTo(0, -3.2 * s);
      c.lineTo(length * 0.76, -3.2 * s);
      c.lineTo(length, 0);
      c.lineTo(length * 0.76, 3.2 * s);
      c.lineTo(0, 3.2 * s);
      c.closePath();
      c.fill();
      c.restore();
    }

    // Hilt and crossguard.
    c.strokeStyle = pal.hilt;
    c.lineWidth = 4.5 * s;
    c.beginPath(); c.moveTo(-12 * s, 0); c.lineTo(1.5 * s, 0); c.stroke();
    c.strokeStyle = pal.guard;
    c.lineWidth = 3 * s;
    c.beginPath(); c.moveTo(-1.5 * s, -7 * s); c.lineTo(2.5 * s, 7 * s); c.stroke();

    // Tapered blade, with a bright edge and a centre ridge.
    c.fillStyle = pal.blade;
    c.beginPath();
    c.moveTo(0, -3.2 * s);
    c.lineTo(length * 0.78, -2.7 * s);
    c.lineTo(length, 0);
    c.lineTo(length * 0.78, 2.7 * s);
    c.lineTo(0, 3.2 * s);
    c.closePath();
    c.fill();
    c.strokeStyle = pal.edge;
    c.lineWidth = 1.1 * s;
    c.beginPath();
    c.moveTo(1 * s, -2.2 * s);
    c.lineTo(length * 0.78, -1.7 * s);
    c.lineTo(length * 0.96, 0);
    c.stroke();
    c.strokeStyle = pal.core;
    c.lineWidth = 1 * s;
    c.beginPath(); c.moveTo(4 * s, 0); c.lineTo(length * 0.78, 0); c.stroke();
    c.restore();
  }

  function drawStrikeMarkers(c) {
    for (const s of strikes) {
      const t = s.target;
      const x = s.x, y = t && t.alive ? t.root.y : (s.y || 0);
      const col = s.mv.style === 'sun' ? '#ffe48a' : s.mv.style === 'meteor' ? '#ff8ad8' : '#fff27a';
      const k = clamp(1 - s.t / 0.6, 0, 1);
      c.strokeStyle = col; c.lineWidth = 3;
      c.globalAlpha = 0.5 + k * 0.5;
      c.beginPath(); c.ellipse(x, y, 34 - k * 10, 9 - k * 3, 0, 0, TAU); c.stroke();
      c.globalAlpha = 0.25 * k;
      c.fillStyle = col; c.fillRect(x - 2, y - 600, 4, 600);
      c.globalAlpha = 1;
    }
  }

  function drawProjectile(c, p) {
    const st = p.mv.style;
    const ang = Math.atan2(p.vy, p.vx);
    const tr = p.trail;
    const el = ELEMENT_BY_ID[p.el] || NEUTRAL;
    if (p.mv.hook && p.owner.alive) {
      const h = p.owner.hand();
      c.strokeStyle = rgba('#b9a6ff', 0.85); c.lineWidth = 3; c.setLineDash([8, 6]);
      c.beginPath(); c.moveTo(h.x, h.y); c.lineTo(p.x, p.y); c.stroke(); c.setLineDash([]);
    }
    if (tr.length >= 4 && !['cyclone', 'halo', 'sonic', 'hook', 'fly', 'dragonfire', 'bubble', 'soundwave', 'coin', 'card', 'needle', 'glitch', 'grit', 'ink', 'gumball', 'sprinkle', 'serpent'].includes(st) && !MODFX.has(st)) {
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(el.deep, st === 'bolt' ? 0.9 : 0.4); c.lineWidth = st === 'bolt' ? 5 : p.r * 0.9; c.lineCap = 'round';
      c.beginPath(); c.moveTo(tr[0], tr[1]);
      for (let i = 2; i < tr.length; i += 2) { const j = st === 'bolt' ? rand(-6, 6) : 0; c.lineTo(tr[i] + j, tr[i + 1] + j); }
      c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
    c.save(); c.translate(p.x, p.y);
    switch (st) {
      case 'glitch': {
        // the packet skips: it is drawn at a position that only updates every few frames
        if (p.gt == null || time - p.gt > 0.045) { p.gt = time; p.gx = p.x; p.gy = p.y; p.j1 = rand(-4, 4); p.j2 = rand(-4, 4); }
        c.translate(p.gx - p.x, p.gy - p.y);
        const r = p.r;
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff4fe1', 0, 0, r * 2.8, 0.5);
        c.fillStyle = 'rgba(255,79,225,0.9)'; c.fillRect(-r - 4 + p.j1, -r, r * 2, r * 2);
        c.fillStyle = 'rgba(25,211,255,0.9)'; c.fillRect(-r + 4 + p.j2, -r, r * 2, r * 2);
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#ffffff'; c.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
        c.fillStyle = '#16121f'; c.fillRect(-r * 0.35, -r * 0.35, r * 0.4, r * 0.4); c.fillRect(r * 0.1, r * 0.05, r * 0.3, r * 0.3);
        break;
      }
      case 'bubble': {
        const pulse = 0.85 + Math.sin(time * 12 + p.rot) * 0.12;
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#7cc8ff', 0, 0, p.r * 2.5, 0.45); c.globalCompositeOperation = 'source-over';
        c.fillStyle = 'rgba(124,200,255,0.42)'; c.strokeStyle = '#d9f5ff'; c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, p.r * pulse, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(-p.r*0.3, -p.r*0.35, p.r*0.24, 0, TAU); c.fill();
        break;
      }
      case 'dragonfire': {
        const a = clamp(p.life / (p.mv.life || 1), 0, 1);
        c.globalCompositeOperation = 'lighter';
        Glow.draw(c, '#ff5a1f', 0, 0, p.r * (3.4 - a * 1.4), 0.75); Glow.draw(c, '#ffcf5a', 0, 0, p.r * 1.6, 0.9);
        c.globalCompositeOperation = 'source-over';
        break;
      }
      case 'crystal':
        c.rotate(ang);
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#2fb0a8', 0, 0, 22, 0.7); c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#9ff0e8'; c.beginPath(); c.moveTo(16, 0); c.lineTo(0, -7); c.lineTo(-10, 0); c.lineTo(0, 7); c.closePath(); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(16, 0); c.lineTo(0, -7); c.lineTo(2, 0); c.closePath(); c.fill();
        break;
      case 'hook':
        c.rotate(ang);
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#5b45c9', 0, 0, 22, 0.8); c.globalCompositeOperation = 'source-over';
        c.strokeStyle = '#e4dcff'; c.lineWidth = 4; c.lineCap = 'round';
        c.beginPath(); c.arc(-2, 0, 9, -1.9, 1.9); c.stroke();
        c.fillStyle = '#b9a6ff'; c.beginPath(); c.arc(-4, 0, 5, 0, TAU); c.fill();
        break;
      case 'sonic': {
        c.rotate(ang);
        const a = clamp(p.life / (p.mv.life || 1), 0, 1);
        c.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          c.globalAlpha = a * (0.9 - i * 0.25); c.strokeStyle = i ? '#ffc6a8' : '#fff1e8'; c.lineWidth = 5 - i;
          c.beginPath(); c.arc(-i * 12 - p.r * 0.6, 0, p.r, -0.8, 0.8); c.stroke();
        }
        c.globalAlpha = 1;
        break;
      }
      case 'halo':
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ffd76a', 0, 0, p.r * 1.6, 0.7); c.globalCompositeOperation = 'source-over';
        c.rotate(time * 14);
        c.strokeStyle = '#fff6cf'; c.lineWidth = 6; c.beginPath(); c.ellipse(0, 0, p.r, p.r * 0.45, 0, 0, TAU); c.stroke();
        c.strokeStyle = '#f2b41c'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, 0, p.r - 5, p.r * 0.45 - 3, 0, 0, TAU); c.stroke();
        break;
      case 'fly': {
        c.rotate(ang);
        const flap = Math.sin(time * 50 + p.rot) * 0.6;
        c.fillStyle = 'rgba(230,255,200,0.6)';
        c.beginPath(); c.ellipse(-1, -5, 6, 3, -0.6 + flap, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(-1, 5, 6, 3, 0.6 - flap, 0, TAU); c.fill();
        c.fillStyle = '#4f8a23'; c.beginPath(); c.ellipse(0, 0, 7, 4.5, 0, 0, TAU); c.fill();
        c.fillStyle = '#a6e35b'; c.beginPath(); c.arc(5, 0, 3, 0, TAU); c.fill();
        break;
      }
      case 'fireball':
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff5a1f', 0, 0, p.r * 3.4, 0.9); Glow.draw(c, '#ffd76a', 0, 0, p.r * 1.8, 1); c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#fff3c4'; c.beginPath(); c.arc(0, 0, p.r * 0.6, 0, TAU); c.fill(); break;
      case 'cyclone':
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 6; i++) {
          const y = 40 - i * 18, w = 14 + i * 7;
          c.strokeStyle = `rgba(220,255,245,${0.35 + i * 0.07})`; c.lineWidth = 3;
          c.beginPath(); c.ellipse(Math.sin(time * 9 + i) * 6, y, w, 5 + i, 0, time * 12 + i, time * 12 + i + 4.5); c.stroke();
        }
        c.globalCompositeOperation = 'source-over'; break;
      case 'shard': case 'lance': {
        const L = st === 'lance' ? 46 : 18, Wd = st === 'lance' ? 7 : 5;
        c.rotate(ang);
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#4fb6e0', 0, 0, L, 0.6); c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#e6fbff';
        c.beginPath(); c.moveTo(L * 0.6, 0); c.lineTo(-L * 0.4, -Wd); c.lineTo(-L * 0.6, 0); c.lineTo(-L * 0.4, Wd); c.closePath(); c.fill();
        c.fillStyle = '#9fe6ff'; c.beginPath(); c.moveTo(L * 0.6, 0); c.lineTo(-L * 0.4, -Wd); c.lineTo(-L * 0.2, 0); c.closePath(); c.fill();
        break;
      }
      case 'bolt':
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#fff27a', 0, 0, 30, 1); Glow.draw(c, '#a77bff', 0, 0, 56, 0.5); c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill(); break;
      case 'boulder': case 'rock': {
        c.rotate(p.rot);
        const R = p.r;
        c.fillStyle = st === 'boulder' ? '#9b7653' : '#8c8c96';
        c.beginPath();
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, rr = R * (0.82 + ((i * 37) % 7) / 30); i ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        c.closePath(); c.fill();
        c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.arc(R * 0.25, R * 0.2, R * 0.45, 0, TAU); c.fill();
        break;
      }
      case 'saw': {
        c.rotate(time * 22);
        c.fillStyle = '#cfd6e0';
        c.beginPath();
        for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, rr = i % 2 ? p.r : p.r * 0.78; i ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        c.closePath(); c.fill();
        c.fillStyle = '#6d7a8c'; c.beginPath(); c.arc(0, 0, p.r * 0.32, 0, TAU); c.fill();
        break;
      }
      case 'spit':
        c.rotate(ang);
        c.fillStyle = '#a6e35b';
        c.beginPath(); c.ellipse(0, 0, p.r * 1.25, p.r * 0.85, 0, 0, TAU); c.fill();
        c.fillStyle = '#d9ff9c'; c.beginPath(); c.arc(p.r * 0.35, -p.r * 0.3, p.r * 0.3, 0, TAU); c.fill();
        break;
      case 'star':
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff8ad8', 0, 0, 26, 0.9); c.globalCompositeOperation = 'source-over';
        c.rotate(time * 8);
        c.fillStyle = '#ffe6f7';
        c.beginPath();
        for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, rr = i % 2 ? 6.5 : 16; i ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        c.closePath(); c.fill();
        break;
      case 'seed':
        c.fillStyle = '#6b4a2b'; c.beginPath(); c.arc(0, 0, p.r * 0.8, 0, TAU); c.fill();
        c.fillStyle = '#9ae66e'; c.beginPath(); c.ellipse(4, -8, 7, 3.5, -0.6, 0, TAU); c.fill(); break;
      case 'card': {
        c.rotate(p.rot + p.age * 18);
        c.fillStyle = '#ffffff'; c.strokeStyle = '#3a2d8f'; c.lineWidth = 1.5;
        c.beginPath(); c.roundRect(-7, -10, 14, 20, 3); c.fill(); c.stroke();
        c.fillStyle = p.suit === 1 || p.suit === 2 ? '#e0243a' : '#1d1a2e';
        c.font = '900 11px Rubik, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(['♠', '♥', '♦', '♣'][Math.max(0, p.suit)], 0, 1);
        break;
      }
      case 'needle':
        c.rotate(ang);
        c.strokeStyle = '#e8e8f0'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-14, 0); c.lineTo(10, 0); c.stroke();
        c.strokeStyle = '#d1495b'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-14, 0); c.quadraticCurveTo(-24, -6, -32, 2); c.stroke();
        break;
      case 'nail':
        c.rotate(ang);
        c.fillStyle = '#c9d6e3'; c.fillRect(-8, -1.5, 14, 3); c.fillRect(-9, -3.5, 2.5, 7);
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#9fd4ff', -10, 0, 10, 0.5); c.globalCompositeOperation = 'source-over';
        break;
      case 'slime': {
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#1f9e5a', 0, 0, p.r * 2.2, 0.5); c.globalCompositeOperation = 'source-over';
        const sq = 1 + Math.sin(time * 18 + p.rot) * 0.12;
        c.fillStyle = '#8dfc9a'; c.beginPath(); c.ellipse(0, 0, p.r * sq, p.r / sq, ang, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.arc(-p.r * 0.3, -p.r * 0.35, p.r * 0.25, 0, TAU); c.fill();
        break;
      }
      case 'ink': {
        // a heavy, wobbling blot: dark body, an indigo sheen and a teardrop tail pulled back along its flight
        c.rotate(ang);
        const wob = Math.sin(time * 18 + p.rot) * 0.12;
        c.fillStyle = '#7b8bff'; c.globalAlpha = 0.35;
        c.beginPath(); c.ellipse(0, 0, p.r * 1.35, p.r * 1.15, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
        c.fillStyle = '#14163a';
        c.beginPath(); c.moveTo(-p.r * 2.4, 0); c.quadraticCurveTo(-p.r * 0.6, -p.r * (1 + wob), p.r * 0.2, -p.r * (1 - wob));
        c.arc(p.r * 0.2, 0, p.r * (1 - wob), -Math.PI / 2, Math.PI / 2); c.quadraticCurveTo(-p.r * 0.6, p.r * (1 + wob), -p.r * 2.4, 0); c.fill();
        c.fillStyle = 'rgba(150,165,255,0.8)'; c.beginPath(); c.ellipse(p.r * 0.35, -p.r * 0.4, p.r * 0.32, p.r * 0.18, -0.4, 0, TAU); c.fill();
        break;
      }
      case 'serpent': {
        // an ink serpent: a tapering, wriggling body traced along its path, with a head that looks where it goes
        const n = tr.length / 2;
        const body = [];
        for (let i = 0; i < n; i++) {
          const x = tr[i * 2] - p.x, y = tr[i * 2 + 1] - p.y;
          const j = Math.min(n - 1, i + 1), k = Math.max(0, i - 1);
          let nx = -(tr[j * 2 + 1] - tr[k * 2 + 1]), ny = tr[j * 2] - tr[k * 2];
          const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
          const u = i / Math.max(1, n - 1);   // 0 at the tail, 1 at the head
          const w = Math.sin(time * 11 - i * 0.75 + p.rot) * p.r * 0.55 * u * (1 - u * 0.6);
          body.push([x + nx * w, y + ny * w, p.r * (0.25 + u * 0.75)]);
        }
        body.push([0, 0, p.r]);
        c.fillStyle = 'rgba(123,139,255,0.35)';
        for (const [x, y, r] of body) { c.beginPath(); c.arc(x, y, r + 3, 0, TAU); c.fill(); }
        c.fillStyle = '#14163a';
        for (const [x, y, r] of body) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
        c.fillStyle = 'rgba(150,165,255,0.55)';
        for (let i = 2; i < body.length - 1; i += 3) { const [x, y, r] = body[i]; c.beginPath(); c.arc(x - r * 0.25, y - r * 0.3, r * 0.28, 0, TAU); c.fill(); }
        c.rotate(ang);
        c.fillStyle = '#14163a'; c.beginPath(); c.ellipse(p.r * 0.3, 0, p.r * 1.25, p.r * 0.95, 0, 0, TAU); c.fill();
        c.fillStyle = '#e8ecff';
        for (const s of [-1, 1]) { c.beginPath(); c.arc(p.r * 0.75, s * p.r * 0.42, p.r * 0.22, 0, TAU); c.fill(); }
        c.fillStyle = '#14163a';
        for (const s of [-1, 1]) { c.beginPath(); c.arc(p.r * 0.82, s * p.r * 0.42, p.r * 0.1, 0, TAU); c.fill(); }
        const fl = Math.sin(time * 20 + p.rot) > 0.2;
        if (fl) { c.strokeStyle = '#7b8bff'; c.lineWidth = 2; c.beginPath(); c.moveTo(p.r * 1.5, 0); c.lineTo(p.r * 2.1, 0); c.lineTo(p.r * 2.4, -p.r * 0.25); c.moveTo(p.r * 2.1, 0); c.lineTo(p.r * 2.4, p.r * 0.25); c.stroke(); }
        break;
      }
      case 'gumball': {
        if (!p.gum) p.gum = pick(['#ff5fa2', '#ffd23f', '#43d9c4', '#9b7bff', '#ff8a3d', '#7be06a']);
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.arc(1.5, 2, p.r, 0, TAU); c.fill();
        const g = c.createRadialGradient(-p.r * 0.35, -p.r * 0.4, p.r * 0.1, 0, 0, p.r);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, p.gum); g.addColorStop(1, mixHex(p.gum, '#000000', 0.35));
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, p.r, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.ellipse(-p.r * 0.35, -p.r * 0.45, p.r * 0.28, p.r * 0.16, -0.6, 0, TAU); c.fill();
        break;
      }
      case 'sprinkle': {
        // a cluster of three candy sprinkles tumbling together
        const cols = ['#ff5fa2', '#ffd23f', '#43d9c4', '#9b7bff', '#ffffff'];
        c.lineCap = 'round'; c.lineWidth = 4.5;
        for (let k = 0; k < 3; k++) {
          const a = p.rot + time * (3 + k) + k * 2.1, ox = Math.cos(k * 2.4) * 6, oy = Math.sin(k * 2.4) * 6;
          c.strokeStyle = cols[(Math.floor(p.rot * 7) + k) % cols.length];
          c.beginPath(); c.moveTo(ox - Math.cos(a) * 6, oy - Math.sin(a) * 6); c.lineTo(ox + Math.cos(a) * 6, oy + Math.sin(a) * 6); c.stroke();
        }
        break;
      }
      case 'coin': {
        const w = Math.abs(Math.cos(time * 10 + p.rot));
        c.fillStyle = '#b07a10'; c.beginPath(); c.ellipse(0, 1.5, p.r * Math.max(0.15, w), p.r, 0, 0, TAU); c.fill();
        c.fillStyle = '#ffd34d'; c.beginPath(); c.ellipse(0, 0, p.r * Math.max(0.15, w), p.r, 0, 0, TAU); c.fill();
        c.fillStyle = '#fff3b0'; c.beginPath(); c.ellipse(-p.r * 0.25 * w, -p.r * 0.3, p.r * 0.2 * w + 0.5, p.r * 0.25, 0, 0, TAU); c.fill();
        break;
      }
      case 'soundwave': {
        c.rotate(ang);
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff3d9a', 0, 0, p.r * 2.4, 0.5); c.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 3; i++) {
          const rr = p.r * (0.55 + i * 0.4) * (1 + p.age * 0.8);
          c.strokeStyle = rgba(i % 2 ? '#ff3d9a' : '#b9a8ff', 0.95 - i * 0.22); c.lineWidth = 4 - i;
          c.beginPath(); c.arc(-i * 6, 0, rr, -0.9, 0.9); c.stroke();
        }
        c.rotate(-ang);
        c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(-6, 6, 5, 3.6, -0.4, 0, TAU); c.fill();
        c.fillRect(-2, -12, 2.4, 18); c.fillRect(-2, -12, 8, 2.6);
        break;
      }
      case 'voidorb':
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#7a4ae0', 0, 0, p.r * 3.6, 0.9); c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#0b0614'; c.beginPath(); c.arc(0, 0, p.r * 0.75, 0, TAU); c.fill();
        c.strokeStyle = '#c08bff'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, p.r, time * 6, time * 6 + 4); c.stroke(); break;
      case 'grit': {
        // a loose clump of sand grains, tumbling, with a few stragglers sprinkled along its path
        const GR = ['#f2d28b', '#a8701f', '#e0b562', '#7a4e16', '#fff0c4'];
        const seed = p.rot * 1000;
        c.rotate(time * 9 + p.rot);
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4 + seed, rr = (i % 3 + 1) * p.r * 0.32;
          const gs = 2.8 + ((i * 7 + seed) % 2.4);
          c.fillStyle = GR[i % GR.length];
          c.fillRect(Math.cos(a) * rr - gs / 2, Math.sin(a) * rr - gs / 2, gs, gs);
        }
        c.restore(); c.save();
        // stragglers along the trail, smaller and fading
        for (let i = 2; i < tr.length - 2; i += 4) {
          const k = i / tr.length, gs = 2 + k * 1.6;
          c.globalAlpha = 0.25 + k * 0.6;
          c.fillStyle = GR[(i >> 2) % GR.length];
          c.fillRect(tr[i] - gs / 2 + Math.sin(i * 3.1 + seed) * 4, tr[i + 1] - gs / 2 + Math.cos(i * 2.3 + seed) * 4, gs, gs);
        }
        c.globalAlpha = 1;
        break;
      }
      default:
        if (MODFX.has(st)) { MODFX.draw[st](c, p, time, el); break; }   // workshop (mod-only) attacks
        c.globalCompositeOperation = 'lighter'; Glow.draw(c, el.deep, 0, 0, p.r * 3, 0.9); c.globalCompositeOperation = 'source-over';
        c.fillStyle = el.color; c.beginPath(); c.arc(0, 0, p.r, 0, TAU); c.fill();
    }
    c.restore();
  }

  // Tide: a breaking wave simulated as a row of water columns. Each column is a damped spring
  // pulled toward the wave's shape and coupled to its neighbours, so the surface ripples, sloshes
  // and settles like water. Over its life the wave rises, rolls, peaks, pitches its lip forward and
  // collapses into a spreading wash.
  const WAVE_COLS = 34;
  function waveShape(w, i, phase) {
    // column i spans from far behind the crest (0) to just ahead of it (WAVE_COLS-1)
    const u = i / (WAVE_COLS - 1);
    const grow = clamp(phase / 0.18, 0, 1), fall = clamp((phase - 0.6) / 0.4, 0, 1);
    const crestU = 0.72 + fall * 0.1;                               // the crest pitches forward as it breaks
    let hgt;
    if (u <= crestU) hgt = Math.pow(u / crestU, 2.4);               // long gentle back slope
    else hgt = Math.max(0, 1 - Math.pow((u - crestU) / (1 - crestU), 0.6) * (1.05 - fall * 0.4));   // steep face, flattening as it falls
    const amp = w.h * grow * (1 - fall * 0.75);                     // collapses into a low wash
    return amp * hgt;
  }
  function waveSim(w, dt) {
    if (!w.cols) {
      w.cols = Array.from({ length: WAVE_COLS }, () => ({ h: 0, v: 0 }));
      w.len = 260 * (w.h / 95);
    }
    const phase = 1 - w.life / w.max;
    w.len += dt * 60 * clamp((phase - 0.55) * 4, 0, 1);              // the wash spreads as it collapses
    const C = w.cols, K = 140, NB = 900, D = 7;
    for (let it = 0; it < 2; it++) {
      const sdt = dt / 2;
      for (let i = 0; i < C.length; i++) {
        const c = C[i], l = C[i - 1] || c, r = C[i + 1] || c;
        const a = (waveShape(w, i, phase) - c.h) * K + (l.h + r.h - 2 * c.h) * NB - c.v * D;
        c.v += a * sdt;
      }
      for (const c of C) c.h += c.v * sdt;
    }
    // the lip: a weighted tip on a spring, thrown forward off the crest, then hooking over and
    // plunging under gravity as the wave breaks (positions relative to the crest top)
    let crest = 0; for (let i = 1; i < C.length; i++) if (C[i].h > C[crest].h) crest = i;
    const Hc = Math.max(1, C[crest].h);
    const lip = w.lip || (w.lip = { x: 0, y: 0, vx: 0, vy: 0 });
    const reach = Hc * (0.22 + clamp(phase * 1.2, 0, 0.26)), drop = Hc * (0.15 + clamp((phase - 0.35) * 1.6, 0, 0.6));   // a short, hooked lip
    const ax = (reach - lip.x) * 60 - lip.vx * 9, ay = (drop - lip.y) * 60 - lip.vy * 9 + (phase > 0.45 ? 260 : 0);
    lip.vx += ax * dt; lip.vy += ay * dt; lip.x += lip.vx * dt; lip.y += lip.vy * dt;
    lip.y = Math.min(lip.y, Hc * 0.98);   // the lip lands on the water, never through the ground
    w.crest = crest;
  }
  function drawWaterWave(c, w, h, k) {
    if (!w.cols || !w.lip) return;
    const d = w.dir, X = w.x, Y = w.y, C = w.cols, n = C.length, L = w.len;
    const px = i => X - d * L * (1 - i / (n - 1)) + d * 40;
    const cr = w.crest || 0, H = Math.max(1, C[cr].h);
    if (H < 4) return;
    // The classic breaking wave: a long back slope climbs to the crest, the lip throws forward and curls down
    // into a big open C, its point hooking back into the hollow; the trough water runs on out in front.
    // The simulated columns set the height and position, the spring-driven lip sets how far it has curled.
    const ph = clamp((w.lip.x / H - 0.22) / 0.26, 0, 1);
    const rh = H * (0.13 + 0.19 * ph);                          // the hollow, opening as it curls
    const Oy = Y - H * 0.1 - rh;                                // its floor stays at the trough
    const ro = Oy - (Y - H);                                    // crest top sits at Y - H: the lip thins as it throws
    const thick = ro - rh;
    const Ox = px(cr);
    const P = (A, r) => [Ox + d * Math.cos(A) * r, Oy + Math.sin(A) * r];
    const As = -Math.PI / 2 - 0.75;                             // where the back slope meets the curl
    const E = -0.75 + ph * 0.5;                                 // the lip's end angle (0 = straight ahead)
    // the outline across the top: back slope (a smooth curve from the tail, tangent to the curl) + outer curl
    const tail = [px(0), Y], s0 = P(As, ro);
    const tg = [-d * Math.sin(As), Math.cos(As)];               // direction of travel along the curl at its start
    const reach = Math.max(30, Math.abs(s0[0] - tail[0]));
    const c1 = [tail[0] + d * reach * 0.45, Y - H * 0.04], c2 = [s0[0] - tg[0] * reach * 0.35, s0[1] - tg[1] * reach * 0.35];
    const top = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, u = 1 - t;
      top.push([u * u * u * tail[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * s0[0],
                u * u * u * tail[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * s0[1]]);
    }
    const nSlope = top.length;
    const NA = 34, inner = [];
    for (let i = 1; i <= NA; i++) {
      const u = i / NA, A = As + (E - As) * u;
      const bl = clamp((A + Math.PI / 2 + 0.4) / 0.8, 0, 1), sm = bl * bl * (3 - 2 * bl);
      const roA = ro - (ro - rh) * Math.pow(u, 2.2) * (0.4 + 0.6 * sm);   // the lip thins toward its point (smoothly, no step)
      top.push(P(A, Math.max(rh * 0.9, roA)));
    }
    const tip = top[top.length - 1];
    // the hollow's edge, from the tip back round the C to the trough (the point hooks slightly inward)
    const Cend = Math.PI / 2 - 0.55;                            // where the C opens into the trough in front
    for (let i = 0; i <= 40; i++) {
      const u = i / 40, A = E + (Cend - Math.PI * 2 - E) * u;   // runs backwards (up, back, down, forward)
      const r = rh * (u < 0.12 ? 0.82 + 1.5 * u : 1);
      inner.push(P(A, r));
    }
    const lipOff = inner[inner.length - 1];
    const front = [Ox + d * (rh * 1.6 + thick * 0.4), Y - H * 0.06], toe = [Ox + d * (rh * 2.6 + thick), Y];
    const outline = () => {
      c.beginPath(); c.moveTo(tail[0], tail[1]);
      for (const q of top) c.lineTo(q[0], q[1]);
      for (const q of inner) c.lineTo(q[0], q[1]);
      c.quadraticCurveTo(lerp(lipOff[0], front[0], 0.6), lipOff[1] + (Y - lipOff[1]) * 0.15, front[0], front[1]);
      c.quadraticCurveTo(lerp(front[0], toe[0], 0.5), front[1], toe[0], toe[1]);
      c.closePath();
    };
    // a filled ribbon along a polyline, offset into the water by depth with a width per point
    const normal = (pts, j) => {
      const a0 = pts[Math.max(0, j - 2)], a1 = pts[Math.min(pts.length - 1, j + 2)];
      const tx = a1[0] - a0[0], ty = a1[1] - a0[1], l = Math.hypot(tx, ty) || 1;
      return [d * -ty / l, d * tx / l];                          // points into the water
    };
    const ribbon = (pts, i0, i1, depth, wf, fill) => {
      const A = [], B = [];
      for (let j = i0; j <= i1; j++) {
        const nn = normal(pts, j), u = (j - i0) / Math.max(1, i1 - i0), wd = wf(u), dd = depth(u);
        A.push([pts[j][0] + nn[0] * dd, pts[j][1] + nn[1] * dd]);
        B.push([pts[j][0] + nn[0] * (dd + wd), pts[j][1] + nn[1] * (dd + wd)]);
      }
      c.fillStyle = fill; c.beginPath(); c.moveTo(A[0][0], A[0][1]);
      for (const q of A) c.lineTo(q[0], q[1]);
      for (let j = B.length - 1; j >= 0; j--) c.lineTo(B[j][0], B[j][1]);
      c.closePath(); c.fill();
    };
    c.save();
    // 1. the water body, one shape
    const g = c.createLinearGradient(0, Y - H, 0, Y);
    g.addColorStop(0, rgba('#5ed0e6', 0.95 * k)); g.addColorStop(0.55, rgba('#2f9fd0', 0.95 * k)); g.addColorStop(1, rgba('#1a6db0', 0.95 * k));
    c.fillStyle = g; outline(); c.fill();
    c.save(); outline(); c.clip();
    // 2. streaks that follow the water's motion: up the back slope and round into the curl
    const T = top.length - 1, sw = (m, p) => u => H * m * Math.pow(Math.sin(Math.PI * u), p);
    ribbon(top, Math.floor(nSlope * 0.35), T - 8, u => H * (0.07 + 0.02 * u), sw(0.045, 0.7), rgba('#1c64b4', 0.55 * k));
    ribbon(top, Math.floor(nSlope * 0.5), T - 13, u => H * (0.15 + 0.03 * u), sw(0.035, 0.7), rgba('#8fe6f5', 0.5 * k));
    ribbon(top, Math.floor(nSlope * 0.25), T - 18, u => H * (0.23 + 0.02 * u), sw(0.04, 0.7), rgba('#1c64b4', 0.45 * k));
    // the hollow's rim reads darker where the water curves away from the light
    ribbon(inner, 6, inner.length - 4, () => 0, sw(0.06, 0.6), rgba('#165a9e', 0.45 * k));
    c.restore();
    // 3. light through the thin lip
    c.globalCompositeOperation = 'lighter';
    const lp = P(-0.3, ro * 0.9), lg = c.createRadialGradient(lp[0], lp[1], 1, lp[0], lp[1], ro);
    lg.addColorStop(0, rgba('#b4f2ff', 0.2 * k)); lg.addColorStop(1, rgba('#b4f2ff', 0));
    c.fillStyle = lg; c.fillRect(lp[0] - ro, lp[1] - ro, ro * 2, ro * 2);
    c.globalCompositeOperation = 'source-over';
    // 4. the foam cap: piled on the crest and over the lip, with a soft billowing underside
    const f0 = nSlope - 9, f1 = Math.min(T - 2, nSlope + Math.floor(NA * (0.55 + 0.35 * ph)));
    const foamW = u => H * (0.13 + 0.09 * ph) * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.05)), 0.9) * (1 + 0.3 * Math.sin(u * 17 + time * 3) * Math.sin(Math.PI * u));
    ribbon(top, f0, f1, () => -H * 0.012, u => foamW(u) * 1.08, rgba('#cdeefa', 0.95 * k));
    ribbon(top, f0, f1, () => -H * 0.012, u => foamW(u) * 0.8, rgba('#ffffff', 0.95 * k));
    // 5. where the lip lands: a soft mist, only once it has plunged
    if (ph > 0.75) { c.globalAlpha = (ph - 0.75) * 4 * k * 0.3; Glow.draw(c, '#eaf8ff', tip[0], Y - 6, H * 0.4, 1); }
    c.restore();
  }



  /* strong colour tint for custom elements: draw into a scratch canvas, wash the drawn pixels with the
     element's colour, then put the result back in the world. The box is in world units. */
  let tintCv = null, tintCx = null;
  function drawTinted(c, color, x0, y0, x1, y1, draw) {
    const m = c.getTransform ? c.getTransform() : { a: 1, b: 0 };
    let k = Math.hypot(m.a, m.b) || 1;
    const bw = x1 - x0, bh = y1 - y0;
    if (!(bw > 0 && bh > 0)) return;
    k = Math.min(k, 1400 / bw, 1400 / bh);
    const pw = Math.max(1, Math.ceil(bw * k)), ph = Math.max(1, Math.ceil(bh * k));
    if (!tintCv) { tintCv = document.createElement('canvas'); tintCx = tintCv.getContext('2d'); }
    if (!tintCx) { draw(c); return; }
    if (tintCv.width < pw || tintCv.height < ph) { tintCv.width = Math.max(tintCv.width, pw); tintCv.height = Math.max(tintCv.height, ph); }
    const o = tintCx;
    o.setTransform(1, 0, 0, 1, 0, 0); o.globalAlpha = 1; o.globalCompositeOperation = 'source-over';
    o.clearRect(0, 0, pw, ph);
    o.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    o.save(); draw(o); o.restore();
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.globalCompositeOperation = 'source-atop'; o.globalAlpha = 0.62; o.fillStyle = color; o.fillRect(0, 0, pw, ph);
    o.globalCompositeOperation = 'source-over'; o.globalAlpha = 1;
    c.save(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    c.drawImage(tintCv, 0, 0, pw, ph, x0, y0, pw / k, ph / k);
    c.restore();
  }
  function drawProjectileT(c, p) {
    const col = modTint(p.el);
    if (!col) { drawProjectile(c, p); return; }
    let x0 = p.x, x1 = p.x, y0 = p.y, y1 = p.y;
    const tr = p.trail;
    for (let i = 0; i < tr.length; i += 2) { if (tr[i] < x0) x0 = tr[i]; if (tr[i] > x1) x1 = tr[i]; if (tr[i + 1] < y0) y0 = tr[i + 1]; if (tr[i + 1] > y1) y1 = tr[i + 1]; }
    const pad = (p.r || 10) * 4 + 40;
    if (p.mv.hook && p.owner.alive) { const h = p.owner.hand(); x0 = Math.min(x0, h.x); x1 = Math.max(x1, h.x); y0 = Math.min(y0, h.y); y1 = Math.max(y1, h.y); }
    drawTinted(c, col, x0 - pad, y0 - pad, x1 + pad, y1 + pad, o => drawProjectile(o, p));
  }
  function drawZoneT(c, z, back) {
    const col = modTint(z.el);
    if (!col) { drawZone(c, z, back); return; }
    const r = (z.r || 160) * 1.3 + 60, h = r + 220;
    drawTinted(c, col, z.x - r, z.y - h, z.x + r, z.y + r, o => drawZone(o, z, back));
  }
  function drawWave(c, w) {
    const k = clamp(w.life / w.max * 1.6, 0, 1);
    const h = w.h * (0.4 + k * 0.6);
    if (w.el === 'water') { drawWaterWave(c, w, h, k); return; }
    if (w.el !== 'earth') {
      const WE = ELEMENT_BY_ID[w.el] || NEUTRAL;
      const g = c.createLinearGradient(0, w.y - h, 0, w.y);
      if (w.el === 'water') { g.addColorStop(0, 'rgba(214,239,255,0.95)'); g.addColorStop(1, 'rgba(47,127,224,0.8)'); }
      else { g.addColorStop(0, rgba(WE.color, 0.95)); g.addColorStop(1, rgba(WE.deep, 0.82)); }
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(w.x - w.dir * 90, w.y);
      c.quadraticCurveTo(w.x - w.dir * 40, w.y - h * 0.5, w.x, w.y - h);
      c.quadraticCurveTo(w.x + w.dir * 30, w.y - h * 0.95, w.x + w.dir * 22, w.y - h * 0.62);
      c.quadraticCurveTo(w.x + w.dir * 30, w.y - h * 0.3, w.x + w.dir * 36, w.y);
      c.closePath(); c.fill();
    } else {
      c.fillStyle = '#8a6a4c';
      for (let i = 0; i < 4; i++) {
        const x = w.x - w.dir * i * 26, hh = h * (1 - i * 0.22);
        c.beginPath(); c.moveTo(x - 14, w.y + 4); c.lineTo(x + w.dir * 4, w.y - hh); c.lineTo(x + 14, w.y + 4); c.closePath(); c.fill();
      }
      c.fillStyle = '#c4a07a';
      c.beginPath(); c.moveTo(w.x - 9, w.y); c.lineTo(w.x + w.dir * 4, w.y - h); c.lineTo(w.x - 2, w.y); c.closePath(); c.fill();
    }
  }

  function drawBeam(c, b) {
    const ang = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
    const len = dist(b.x0, b.y0, b.x1, b.y1);
    c.save(); c.translate(b.x0, b.y0); c.rotate(ang);
    c.globalCompositeOperation = 'lighter';
    const w = 26 + Math.sin(time * 40) * 4;
    const BE = b.el && b.el !== 'light' && ELEMENT_BY_ID[b.el];
    const outer = BE ? BE.deep : '#ffc93c', inner = BE ? BE.color : '#fff3b0';
    const g = c.createLinearGradient(0, -w, 0, w);
    g.addColorStop(0, rgba(outer, 0)); g.addColorStop(0.5, rgba(inner, 0.95)); g.addColorStop(1, rgba(outer, 0));
    c.fillStyle = g; c.fillRect(0, -w, len, w * 2);
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(0, -4, len, 8);
    Glow.draw(c, outer, 0, 0, 60, 0.9);
    c.globalCompositeOperation = 'source-over';
    c.restore();
  }

  // Quicksand: a sunken, swirling sand pit that bulges up just before its geyser
  function drawQuicksand(c, z, back, grow, k) {
    const r = z.r * grow, ry = Math.max(6, r * 0.14), x = z.x, y = z.y + 2;
    const bulge = clamp((k - 0.78) / 0.22, 0, 1);
    if (back) {
      // the pit floor: darker toward the sucking centre
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, '#5a3a14'); g.addColorStop(0.35, '#8a6224'); g.addColorStop(0.75, '#c2902f'); g.addColorStop(1, 'rgba(226,190,120,0)');
      c.fillStyle = g; c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, TAU); c.fill();
      // three spiral arms of lighter sand winding inward
      c.lineCap = 'round';
      for (let arm = 0; arm < 3; arm++) {
        c.beginPath();
        for (let q = 0; q <= 24; q++) {
          const u = q / 24, th = time * 2.2 + arm * TAU / 3 + u * 4.2, rr = r * 0.95 * (1 - u);
          const px = x + Math.cos(th) * rr, py = y + Math.sin(th) * rr * (ry / r);
          q ? c.lineTo(px, py) : c.moveTo(px, py);
        }
        c.strokeStyle = 'rgba(242,210,139,0.55)'; c.lineWidth = 2.4; c.stroke();
      }
      // as the geyser builds, the middle heaves up
      if (bulge > 0) {
        const bh = 22 * bulge + Math.sin(time * 40) * 2 * bulge;
        const bg = c.createLinearGradient(0, y - bh, 0, y);
        bg.addColorStop(0, '#f2d28b'); bg.addColorStop(1, '#a57427');
        c.fillStyle = bg; c.beginPath(); c.ellipse(x, y, r * 0.32, bh, 0, Math.PI, TAU); c.fill();
      }
      return;
    }
    // near lip of the pit, drawn over the foes' feet so they look sunk in
    const lg = c.createLinearGradient(0, y, 0, y + ry + 6);
    lg.addColorStop(0, '#e8c27a'); lg.addColorStop(1, '#b07f2a');
    c.fillStyle = lg;
    c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, Math.PI); c.ellipse(x, y + 1, r * 0.92, ry * 0.55, 0, Math.PI, 0, true); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,240,200,0.45)';
    c.beginPath(); c.ellipse(x, y + ry * 0.55, r * 0.7, 1.6, 0, 0, TAU); c.fill();
  }

  function drawGeysers(c) {
    for (const gz of geysers) {
      const k = gz.t / 0.75, up = Math.min(1, gz.t / 0.12), h = 260 * up * (1 - Math.max(0, k - 0.5) * 0.6), a = 1 - Math.max(0, (k - 0.45) / 0.55);
      if (a <= 0) continue;
      c.globalAlpha = a;
      const w0 = gz.w, w1 = gz.w * 0.35;
      const g = c.createLinearGradient(0, gz.y - h, 0, gz.y);
      g.addColorStop(0, 'rgba(242,210,139,0.2)'); g.addColorStop(0.25, '#f2d28b'); g.addColorStop(1, '#a57427');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(gz.x - w0, gz.y);
      c.quadraticCurveTo(gz.x - w1 - Math.sin(gz.t * 30) * 4, gz.y - h * 0.6, gz.x - w1 * 0.6, gz.y - h);
      c.quadraticCurveTo(gz.x, gz.y - h - 30 * up, gz.x + w1 * 0.6, gz.y - h);
      c.quadraticCurveTo(gz.x + w1 + Math.sin(gz.t * 30) * 4, gz.y - h * 0.6, gz.x + w0, gz.y);
      c.closePath(); c.fill();
      c.globalAlpha = 1;
    }
  }

  function drawZone(c, z, back) {
    const k = z.t / z.dur;
    const grow = Math.min(1, z.t * 5) * (k > 0.85 ? (1 - k) / 0.15 : 1);
    if (z.style === 'antigrav') {
      if (!back) return;
      const g = c.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.r * grow);
      g.addColorStop(0, 'rgba(185,166,255,0.05)'); g.addColorStop(0.8, 'rgba(185,166,255,0.16)'); g.addColorStop(1, 'rgba(185,166,255,0.35)');
      c.fillStyle = g; c.beginPath(); c.arc(z.x, z.y, z.r * grow, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(228,220,255,0.8)'; c.lineWidth = 2;
      for (let i = 0; i < 3; i++) { const u = ((time * 0.6 + i / 3) % 1); c.globalAlpha = 1 - u; c.beginPath(); c.arc(z.x, z.y, z.r * grow * u, 0, TAU); c.stroke(); }
      c.globalAlpha = 1;
      return;
    }
    if (z.style === 'quicksand') { drawQuicksand(c, z, back, grow, k); return; }
    if (z.style === 'aura') {
      if (!back) return;
      const ZE = ELEMENT_BY_ID[z.el] || NEUTRAL, r = z.r * grow;
      const g = c.createRadialGradient(z.x, z.y, 0, z.x, z.y, r);
      g.addColorStop(0, rgba(ZE.color, 0.28)); g.addColorStop(0.75, rgba(ZE.deep, 0.18)); g.addColorStop(1, rgba(ZE.deep, 0));
      c.fillStyle = g; c.beginPath(); c.arc(z.x, z.y, r, 0, TAU); c.fill();
      c.strokeStyle = rgba(ZE.color, 0.7); c.lineWidth = 2;
      for (let i = 0; i < 2; i++) { const u = (time * (z.pull ? -0.7 : 0.7) + i / 2) % 1, uu = u < 0 ? u + 1 : u; c.globalAlpha = 1 - uu; c.beginPath(); c.arc(z.x, z.y, r * uu, 0, TAU); c.stroke(); }
      c.globalAlpha = 1;
      return;
    }
    if (z.style === 'ink') {
      // a swirling cloud of ink: dark lobes turning slowly behind the fighters, pale spiral wisps in front
      const r = z.r * grow;
      if (back) {
        const g = c.createRadialGradient(z.x, z.y, 0, z.x, z.y, r);
        g.addColorStop(0, 'rgba(20,22,58,0.4)'); g.addColorStop(0.7, 'rgba(26,29,74,0.28)'); g.addColorStop(1, 'rgba(26,29,74,0)');
        c.fillStyle = g; c.beginPath(); c.arc(z.x, z.y, r, 0, TAU); c.fill();
        c.fillStyle = '#14163a';
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU + time * 0.5, d = r * 0.42;
          c.globalAlpha = 0.2;
          c.beginPath(); c.arc(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d * 0.7, r * (0.36 + 0.06 * Math.sin(time * 2 + i)), 0, TAU); c.fill();
        }
        c.globalAlpha = 1;
        return;
      }
      c.strokeStyle = '#8f9cff'; c.lineWidth = 2.5; c.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const base = time * 1.6 + i * TAU / 4;
        c.globalAlpha = 0.38 * grow;
        c.beginPath();
        for (let j = 0; j <= 14; j++) { const u = j / 14, a = base + u * 3.2, d = r * (0.2 + u * 0.7); const x = z.x + Math.cos(a) * d, y = z.y + Math.sin(a) * d * 0.7; j ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke();
      }
      c.globalAlpha = 1;
      return;
    }
    if (z.style === 'rift') {
      if (!back) return;
      c.globalCompositeOperation = 'lighter';
      Glow.draw(c, '#7a4ae0', z.x, z.y, z.r * 1.1 * grow, 0.5);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#05020a';
      c.beginPath(); c.arc(z.x, z.y, 34 * grow, 0, TAU); c.fill();
      c.strokeStyle = '#c08bff'; c.lineWidth = 3;
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(z.x, z.y, (40 + i * 18) * grow, time * (4 - i) + i, time * (4 - i) + i + 2.2); c.stroke(); }
    } else if (z.style === 'toxic') {
      if (back) return;
      c.fillStyle = '#8fd14a';
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU + time * 0.4, rr = z.r * 0.55;
        c.globalAlpha = 0.22 * grow;
        c.beginPath(); c.arc(z.x + Math.cos(a) * rr * 0.6, z.y + Math.sin(a) * rr * 0.35, z.r * 0.48, 0, TAU); c.fill();
      }
      c.globalAlpha = 0.3 * grow;
      c.beginPath(); c.arc(z.x, z.y, z.r * 0.55, 0, TAU); c.fill();
      c.globalAlpha = 1;
    } else if (z.style === 'thorns') {
      if (back) return;
      // curved thorn stalks that burst up from the centre outward, with side thorns, leaves and buds
      if (!z.spikes) {
        const rng = mulberry32(Math.floor(z.x * 7 + z.y * 3));
        const n = Math.floor(z.r / 17);
        z.spikes = [];
        for (let i = -n; i <= n; i++) {
          const e = Math.abs(i) / (n + 1);
          z.spikes.push({ dx: i * 17 + (rng() - 0.5) * 8, h: (30 + rng() * 22) * (1 - e * 0.45), lean: i / (n + 1) * 0.55 + (rng() - 0.5) * 0.25, d: e * 0.22, w: 5.5 + rng() * 2.5, leaf: rng() < 0.35, bud: rng() < 0.22 });
        }
      }
      const fade = k > 0.85 ? (1 - k) / 0.15 : 1;
      c.globalAlpha = 0.45 * fade; c.fillStyle = '#1f3d1a';
      c.beginPath(); c.ellipse(z.x, z.y + 2, z.r * 0.95, 6, 0, 0, TAU); c.fill();
      c.globalAlpha = fade;
      for (const sp of z.spikes) {
        const u = clamp((z.t - sp.d) * 7, 0, 1), g = 1 - Math.pow(1 - u, 3);
        if (g <= 0) continue;
        const h = sp.h * g, x = z.x + sp.dx, y = z.y + 2;
        const lean = sp.lean + Math.sin(time * 2 + sp.dx) * 0.04;
        const tx = x + Math.sin(lean) * h, ty = y - Math.cos(lean) * h;
        const mx = (x + tx) / 2 + Math.cos(lean) * sp.w * 0.6, my = (y + ty) / 2;
        // stalk: dark body with a lit left edge
        c.fillStyle = '#2f6b2a';
        c.beginPath(); c.moveTo(x - sp.w, y); c.quadraticCurveTo(mx - sp.w * 0.5, my, tx, ty); c.quadraticCurveTo(mx + sp.w * 0.5, my, x + sp.w, y); c.closePath(); c.fill();
        c.fillStyle = '#5fa84a';
        c.beginPath(); c.moveTo(x - sp.w, y); c.quadraticCurveTo(mx - sp.w * 0.5, my, tx, ty); c.quadraticCurveTo(mx - sp.w * 0.1, my, x - sp.w * 0.2, y); c.closePath(); c.fill();
        // side thorns
        c.fillStyle = '#2f6b2a';
        for (const [t, side] of [[0.38, -1], [0.62, 1]]) {
          const px = lerp(x, tx, t), py = lerp(y, ty, t), w = sp.w * (1 - t) + 1.5;
          const ox = Math.cos(lean) * side, oy = Math.sin(lean) * side;
          c.beginPath(); c.moveTo(px - Math.sin(lean) * 3, py + Math.cos(lean) * 3); c.lineTo(px + ox * (w + 7) - Math.sin(lean) * 4, py + oy * (w + 7) - Math.cos(lean) * 4); c.lineTo(px + Math.sin(lean) * 3, py - Math.cos(lean) * 3); c.closePath(); c.fill();
        }
        if (sp.leaf && g > 0.6) {
          c.fillStyle = '#7cc95a';
          c.beginPath(); c.ellipse(lerp(x, tx, 0.5) - Math.cos(lean) * 8, lerp(y, ty, 0.5), 7, 3.2, lean - 0.9, 0, TAU); c.fill();
        }
        if (sp.bud && g > 0.85) {
          c.fillStyle = '#ff7aa8';
          c.beginPath(); c.arc(tx, ty + 1, 4, 0, TAU); c.fill();
          c.fillStyle = '#ffd1e3';
          c.beginPath(); c.arc(tx - 1.2, ty - 0.3, 1.6, 0, TAU); c.fill();
        }
      }
      c.globalAlpha = 1;
    }
  }

  function drawPortal(c, s, worldTop) {
    const x = s.isl.x + s.ox, y = s.isl.top;
    const k = 1 - s.t;
    c.globalCompositeOperation = 'lighter';
    Glow.draw(c, AURA[s.el], x, y - 10, 60 + k * 50, 0.6);
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = AURA[s.el]; c.lineWidth = 3;
    c.beginPath(); c.ellipse(x, y - 2, 40 * (0.5 + k * 0.5), 8, 0, 0, TAU); c.stroke();
    // Convert the actual viewport top to world space so the spawn beam always
    // meets the top edge, regardless of camera zoom, vertical offset or shake.
    const beamTop = Math.min(worldTop, y);
    c.globalAlpha = 0.25 + k * 0.4;
    c.fillStyle = AURA[s.el];
    c.fillRect(x - 3, beamTop, 6, Math.max(0, y - beamTop));
    c.globalAlpha = 1;
  }

  // floating relic: soft halo, two-tone hex gem with an icon, an orbiting glint and a
  // shadow on the island below. Fades (not blinks) when about to expire.
  function drawPickup(c, p) {
    const def = PICKUPS[p.type];
    const x = p.x, y = p.y + Math.sin(p.t * 3) * 4;
    const k = p.life < 2 ? 0.45 + 0.55 * Math.abs(Math.sin(time * 6)) : 1;
    const dark = mixHex(def.color, '#1d2233', 0.45), light = mixHex(def.color, '#ffffff', 0.35);
    if (p.isl) {
      c.globalAlpha = 0.25 * k; c.fillStyle = '#000';
      c.beginPath(); c.ellipse(x, p.isl.top + 2, 16, 4, 0, 0, TAU); c.fill();
    }
    c.globalAlpha = k;
    c.globalCompositeOperation = 'lighter';
    Glow.draw(c, def.color, x, y, 34, 0.55);
    c.globalCompositeOperation = 'source-over';
    const R = 15, hexPath = r => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * TAU / 6; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); };
    c.fillStyle = dark; hexPath(R + 3); c.fill();
    c.fillStyle = def.color; hexPath(R); c.fill();
    // upper facet
    c.fillStyle = light;
    c.beginPath(); c.moveTo(x - R * 0.866, y - R * 0.5); c.lineTo(x, y - R); c.lineTo(x + R * 0.866, y - R * 0.5); c.lineTo(x, y - R * 0.1); c.closePath(); c.fill();
    // icon
    c.fillStyle = '#ffffff';
    if (p.type === 'heal') { c.fillRect(x - 2.2, y - 6.5, 4.4, 13); c.fillRect(x - 6.5, y - 2.2, 13, 4.4); }
    else if (p.type === 'power') { c.beginPath(); c.moveTo(x + 2, y - 8); c.lineTo(x - 5, y + 1.5); c.lineTo(x, y + 1.5); c.lineTo(x - 2, y + 8); c.lineTo(x + 5, y - 1.5); c.lineTo(x, y - 1.5); c.closePath(); c.fill(); }
    else { c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x + 6, y - 1.5); c.lineTo(x, y + 7); c.lineTo(x - 6, y - 1.5); c.closePath(); c.fill(); }
    // orbiting glint
    const a = p.t * 2.6;
    c.globalCompositeOperation = 'lighter';
    Glow.draw(c, light, x + Math.cos(a) * 24, y + Math.sin(a) * 9, 7, 0.9);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  }

  // one clean bar style for every fighter: dark rounded track, single fill colour
  function drawHeadBar(c, f, fill, w) {
    const hd = f.head();
    const h = 8, x = hd.x - w / 2, y = hd.y - 24 * f.s - 18;
    const r = clamp(f.hp / f.maxHp, 0, 1);
    c.fillStyle = 'rgba(20,18,28,0.72)';
    c.beginPath(); c.roundRect(x - 2, y - 2, w + 4, h + 4, 6); c.fill();
    if (r > 0) { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, Math.max(h, w * r), h, 4); c.fill(); }
    if (f.shield > 0) { c.fillStyle = 'rgba(160,215,255,0.9)'; c.beginPath(); c.roundRect(x, y, Math.max(4, w * clamp(f.shield / f.maxHp, 0, 1)), h / 2, 2); c.fill(); }
    return y;
  }
  function drawEnemyBar(c, e) {
    const y = drawHeadBar(c, e, e.elite ? '#ffcf4a' : '#e5484d', 50 * Math.max(1, e.s * 0.9));
    if (e.modName) drawModTag(c, e, y);
    if (e.elite) {   // a small crown over the Elite's bar
      const x = e.head().x, yy = y - 10;
      c.fillStyle = '#ffcf4a'; c.strokeStyle = 'rgba(20,18,28,0.85)'; c.lineWidth = 3; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(x - 11, yy + 5); c.lineTo(x - 11, yy - 5); c.lineTo(x - 5, yy); c.lineTo(x, yy - 8); c.lineTo(x + 5, yy); c.lineTo(x + 11, yy - 5); c.lineTo(x + 11, yy + 5); c.closePath(); c.stroke(); c.fill();
    }
  }
  function drawPlayerMarker(c) {
    const f = player;
    const y = drawHeadBar(c, f, '#56d364', 62);
    // bobbing arrow so you can always find yourself
    const ax = f.head().x, ay = y - 14 + Math.sin(time * 5) * 3;
    c.fillStyle = ELEMENT_BY_ID[f.el].color;
    c.strokeStyle = 'rgba(20,18,28,0.85)'; c.lineWidth = 3; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(ax - 10, ay - 10); c.lineTo(ax + 10, ay - 10); c.lineTo(ax, ay + 2); c.closePath();
    c.stroke(); c.fill();
  }

  function drawTelegraph(c, e) {
    const hd = e.head();
    const k = Math.min(1, e.action.t / e.action.move.windup);
    c.font = `900 ${Math.round(24 + k * 10)}px Rubik, Impact, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 5; c.lineJoin = 'round'; c.strokeStyle = 'rgba(24,16,8,0.9)';
    const y = hd.y - 62 * e.s;
    c.strokeText('!', hd.x, y);
    c.fillStyle = k > 0.7 ? '#ff5a5a' : '#f5b041';
    c.fillText('!', hd.x, y);
  }

  // element-coloured reticle over a dark outline so it reads on any background
  function drawReticle(c) {
    const m = input.mouse;
    const el = ELEMENT_BY_ID[player.el];
    const shape = () => {
      c.beginPath(); c.arc(m.x, m.y, 12, 0, TAU); c.stroke();
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + time * 1.5;
        c.beginPath(); c.moveTo(m.x + Math.cos(a) * 16, m.y + Math.sin(a) * 16); c.lineTo(m.x + Math.cos(a) * 22, m.y + Math.sin(a) * 22); c.stroke();
      }
    };
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(12, 14, 26, 0.7)'; c.lineWidth = 5.5; shape();
    c.strokeStyle = el.color; c.lineWidth = 2.5; shape();
    c.fillStyle = 'rgba(12, 14, 26, 0.7)'; c.beginPath(); c.arc(m.x, m.y, 4.2, 0, TAU); c.fill();
    c.fillStyle = el.color; c.beginPath(); c.arc(m.x, m.y, 2.5, 0, TAU); c.fill();
  }

  function drawVignettes(c) {
    const cw = view.cw, ch = view.ch;
    const low = player && player.alive && state === 'play' && player.hp / player.maxHp < 0.3 ? (0.25 + Math.sin(time * 5) * 0.12) : 0;
    const a = Math.max(hurtFlash * 0.55, low);
    if (a > 0.01) {
      const g = c.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
      g.addColorStop(0, 'rgba(255,40,60,0)'); g.addColorStop(1, `rgba(200,20,40,${a})`);
      c.fillStyle = g; c.fillRect(0, 0, cw, ch);
    }
    if (healFlash > 0.01) {
      const g = c.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.4, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
      g.addColorStop(0, 'rgba(120,255,140,0)'); g.addColorStop(1, `rgba(120,255,140,${healFlash * 0.3})`);
      c.fillStyle = g; c.fillRect(0, 0, cw, ch);
    }
    if (realmFlash > 0) { c.fillStyle = `rgba(255,255,255,${realmFlash * 0.6})`; c.fillRect(0, 0, cw, ch); }
    drawGlitchScreen(c);
  }

  /* ------------------------------------------------------------- api */
  function hud() {
    if (!player) return null;
    const boss = enemies.find(e => (e.kind === 'boss' || e.traitBoss || (e.ai && e.ai.rival)) && e.alive && !e.decor);
    const kit = ELEMENT_BY_ID[player.el].moves;
    return {
      hp: Math.max(0, player.hp), maxHp: player.maxHp, shield: player.shield, el: player.el, elIdx: player.elIdx, loadout: player.loadout,
      swap: player.swapT / SWAP_CD,
      moves: kit.map(mv => ({ mv, left: player.cds[mv.id] || 0, full: mv.cd * (mv.slot !== 'main' ? pStats.cdMul : 1) })),
      kills: run ? run.kills : 0, essence: run ? run.essence : 0, combo: combo.n,
      wave: waveIdx, waves: stageDef ? stageDef.waves.length : 0,
      left: aliveEnemies().length + spawns.length + (stageDef && waveIdx >= 0 ? stageDef.waves.slice(waveIdx + 1).reduce((n, w) => n + w.length, 0) : 0),
      boss: boss ? { name: boss.ai.boss.name, title: boss.ai.boss.title, ratio: boss.hp / boss.maxHp, el: boss.el } : null,
      status: player.status, rounds: run && run.rounds ? Object.assign({}, run.rounds) : null,
      obj: eventObjective(), twist: run ? run.twist : null, items: run ? run.items : [],
    };
  }

  /* test hook used by automated playtests */
  const dev = {
    cinematic: false,            // capture mode for store art: no bars, markers or combat text
    camOverride: null,           // {z, x, y} framing for store art
    all: () => enemies,
    toScreen: (x, y) => ({ x: x * cam.k + cam.ox, y: y * cam.k + cam.oy }),
    enemies: () => aliveEnemies(),
    player: () => player,
    use: (slot, x, y) => tryMove(player, ELEMENT_BY_ID[player.el].moves[slot], x, y),
    islands: () => islands,
    arena: a => { buildArena(a); Backdrop.invalidate && Backdrop.invalidate(); },
    spawnPickup: () => spawnPickup(),
    setEl: id => { setPlayerElement(player, id, true); for (const k in player.cds) player.cds[k] = 0; },
    spawn: (spec, x, y) => spawnEnemyAt(Object.assign({ type: 'grunt', element: realm.element, d: 0.3 }, spec), x, y, true),
    hold: () => { waveTimer = 1e9; spawns = []; },   // stop the stage's own waves (staged scenes)
    ev: () => run && run.ev,
    tp: (x, y) => teleport(player, x, y),
    clearWave: () => { for (const e of aliveEnemies()) kill(e, player, 0, -200, P.PELVIS); },   // test helper
    gift: (type, x) => { const f = player, isl = platformBelow(x, f.root.y - 60, 900) || nearestIsland(x); gifts.push({ owner: f, taker: f, mv: ELEMENT_BY_ID.santa.moves[2], el: 'santa', type, isl, ox: x - isl.x, x, y: isl.top, vy: 0, wait: 0, t: 0, landed: true, life: 12, squash: 0, dead: false }); }, merry: () => merry, gifts: () => gifts, sleighs: () => sleighs,
    turrets: () => turrets, shots: () => projectiles,   // test helpers
  };

  return {
    modded: () => !!(run && run.modded),
    dev, init, resize, update, render, start, quit, revive, idleScene, hud, hooks, setShift, rivalTakeover,
    press, release, setKey, setJoy, setDirAim, setMouse, selectSlot, cycleSlot,
    startPreview, stopPreview, get previewing() { return !!preview; }, endRhythm, get rhythm() { return rhythmFreeze; },
    setPreviewElement(id) { if (player && state === 'idle') { player.loadout = [id]; setPlayerElement(player, id, true); idleDemo.t = 0.3; } },
    get state() { return state; }, get mode() { return mode; }, get realmIdx() { return realmIdx; },
    get paused() { return paused; },
    set paused(v) { paused = v; if (v) { input.attack = false; input.left = input.right = false; input.joyX = 0; } },
    get run() { return run; },
  };
})();
