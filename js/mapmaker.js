'use strict';
/* =========================================================================
   Map maker: a full-screen editor for modded maps (Shop → Mods → New map).
   The canvas shows the map exactly as the game draws it (theme backdrop,
   real island tiles, props, gadgets, colour grade). Tools on the left place
   and move things; the panel on the right edits the selection, the look,
   the waves and the map's info. Every change is checked with Mods.clean
   (limits, overlaps and the MapGuard shape check) and Save only works once
   the map passes.
   ========================================================================= */

const MapMaker = (() => {
  let root = null, cv = null, ctx = null, H = null;   // H: helpers from the UI (ic, esc, toast, onSave, onTest, onExit)
  let map = null, isl = [], sel = null, tool = 'select', tab = 'look', propType = 'oak', gadType = 'pad';
  let undo = [], drag = null, box = null, view = { k: 1, ox: 0, oy: 0 }, bg = null, bgKey = '', dirty = false, verdict = { ok: true }, raf = 0, t0 = 0;
  const $ = s => root.querySelector(s);
  const clone = o => JSON.parse(JSON.stringify(o));
  const TOOLS = [
    ['select', 'target', 'Select & move'], ['island', 'map', 'Islands'], ['hero', 'user', 'Hero spawn'], ['spawn', 'rift', 'Enemy spawns'],
    ['prop', 'spiritbloom', 'Props'], ['gadget', 'bouncepad', 'Gadgets'], ['erase', 'close', 'Erase'],
  ];
  const FOE_NAMES = { grunt: 'Grunt', caster: 'Caster', brute: 'Brute', boss: 'Boss' };

  /* ------------------------------------------------------------- open / close */
  function open(src, helpers) {
    H = helpers;
    map = clone(src);
    sel = null; box = null; tool = 'select'; tab = 'look'; undo = []; dirty = false;
    root = document.createElement('div');
    root.id = 'mapMaker'; root.className = 'mm';
    root.innerHTML = `
      <header class="mm-top">
        <button class="round" data-act="exit" aria-label="Exit map maker">${H.ic('back')}</button>
        <div class="mm-title"><small>MAP MAKER</small><b id="mmName"></b></div>
        <div class="mm-top-act">
          <button class="btn small" data-act="undo"><span>${H.ic('rewind')}</span><b>UNDO</b></button>
          <button class="btn small" data-act="test"><span>${H.ic('play')}</span><b>TEST</b></button>
          <button class="btn small primary" data-act="save"><span>${H.ic('check')}</span><b>SAVE</b></button>
        </div>
      </header>
      <nav class="mm-rail">${TOOLS.map(([id, icon, label]) => `<button data-tool="${id}" title="${label}" aria-label="${label}">${H.ic(icon)}<small>${label.split(' ')[0].toUpperCase()}</small></button>`).join('')}</nav>
      <div class="mm-stage"><canvas id="mmCanvas"></canvas><div class="mm-selbar hidden" id="mmSelBar"></div><p class="mm-hint" id="mmHint"></p></div>
      <aside class="mm-side">
        <nav class="seg mm-tabs">${['inspect', 'look', 'waves', 'info'].map(t => `<button data-tab="${t}"><b>${t.toUpperCase()}</b></button>`).join('')}</nav>
        <div class="mm-panel" id="mmPanel"></div>
      </aside>
      <footer class="mmk-status" id="mmStatus"></footer>`;
    document.body.appendChild(root);
    cv = $('#mmCanvas'); ctx = cv.getContext('2d');
    Icons.hydrate(root);
    root.addEventListener('click', onClick);
    cv.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', fit);
    rebuild(); fit(); setTool('select'); renderPanel(); check();
    t0 = performance.now();
    loop();
  }
  function close() {
    Drop.close();
    cancelAnimationFrame(raf);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', fit);
    if (root) root.remove();
    root = null; bg = null; bgKey = '';
    Backdrop.invalidate();   // the game redraws its own backdrop
  }
  const isOpen = () => !!root;

  /* ------------------------------------------------------------- state */
  function snapshot() { undo.push(JSON.stringify(map)); if (undo.length > 50) undo.shift(); dirty = true; }
  function changed(islandsToo) { if (islandsToo) rebuild(); check(); }
  function rebuild() { isl = MapKit.islandsFor(map); }
  let checkT = 0;
  function check() {
    clearTimeout(checkT);
    checkT = setTimeout(() => {
      if (!root) return;
      verdict = Mods.clean(Object.assign({}, map, { name: map.name || '' }));
      status();
    }, 120);
  }
  function status() {
    const s = $('#mmStatus');
    const n = `${map.islands.length}/${Mods.MAPL.islands} ISLANDS · ${map.props.length}/${Mods.MAPL.props} PROPS · ${map.gadgets.length}/${Mods.MAPL.gadgets} GADGETS · ${map.spawns.length}/${Mods.MAPL.spawns} SPAWNS · ${map.waves.length} WAVES`;
    s.innerHTML = `<span>${n}</span><b class="${verdict.ok ? 'ok' : 'bad'}">${verdict.ok ? 'READY TO SAVE' : (/^Mod name can/.test(verdict.reason) ? 'Name your map in the Info tab to save it.' : H.esc(verdict.reason))}</b>`;
    $('#mmName').textContent = (map.name || 'UNTITLED MAP').toUpperCase();
    root.querySelector('[data-act="save"]').disabled = !verdict.ok;
    root.querySelector('[data-act="test"]').disabled = !verdict.ok && !/^Mod name|^Name/.test(verdict.reason || '');
  }

  /* ------------------------------------------------------------- layout */
  function fit() {
    if (!root) return;
    const box = $('.mm-stage').getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.max(2, Math.round(box.width * dpr)); cv.height = Math.max(2, Math.round(box.height * dpr));
    cv.style.width = box.width + 'px'; cv.style.height = box.height + 'px';
    const k = Math.min(cv.width / W, cv.height / H_);
    view = { k, ox: (cv.width - W * k) / 2, oy: (cv.height - H_ * k) / 2, dpr };
    bgKey = '';
  }
  const H_ = 900;
  const toWorld = (e) => { const r = cv.getBoundingClientRect(), d = view.dpr; return { x: ((e.clientX - r.left) * d - view.ox) / view.k, y: ((e.clientY - r.top) * d - view.oy) / view.k }; };

  /* ------------------------------------------------------------- drawing */
  function backdrop() {
    const realm = MapKit.realmFor(map);
    const key = realm.id + map.palette + Math.round(view.k * 100);
    if (key === bgKey && bg) return bg;
    const v = { x0: 0, y0: 0, w: W, h: H_ };
    const src = Backdrop.render(realm, v, Math.min(1.5, view.k));
    bg = bg || document.createElement('canvas');
    bg.width = src.width; bg.height = src.height;
    bg.getContext('2d').drawImage(src, 0, 0);
    Backdrop.invalidate();
    bgKey = key;
    return bg;
  }
  Redraw.on(() => { bg = null; bgKey = ''; });
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!root) return;
    draw((performance.now() - t0) / 1000);
  }
  function draw(t) {
    const c = ctx, realm = MapKit.realmFor(map);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#0c0f17'; c.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(backdrop(), view.ox, view.oy, W * view.k, H_ * view.k);
    c.setTransform(view.k, 0, 0, view.k, view.ox, view.oy);
    c.save(); c.beginPath(); c.rect(0, 0, W, H_); c.clip();
    // motion envelopes for moving islands
    map.islands.forEach((d, i) => {
      if (d.mo === 'none') return;
      const m = MapKit.motionOf(d), q = isl[i];
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.setLineDash([8, 8]); c.lineWidth = 2;
      c.strokeRect(q.left - m.ax, q.top - m.ay, d.w + m.ax * 2, q.cells.rows.length * q.cells.t + m.ay * 2);
      c.setLineDash([]);
    });
    for (const q of isl) q.draw(c, realm, t);
    MapKit.drawWorld(c, map, isl, t);
    // spawn points: numbered portals
    map.spawns.forEach((s, k) => {
      const q = isl[s.i]; if (!q) return;
      const x = q.x + s.x, y = q.top;
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ff5a6a', x, y - 50, 60, 0.35); c.globalCompositeOperation = 'source-over';
      c.strokeStyle = '#ff5a6a'; c.lineWidth = 4; c.beginPath(); c.ellipse(x, y - 50, 20, 46, 0, 0, TAU); c.stroke();
      c.fillStyle = 'rgba(40,10,20,0.55)'; c.beginPath(); c.ellipse(x, y - 50, 16, 42, 0, 0, TAU); c.fill();
      tag(c, x, y - 112, String(k + 1), '#ff5a6a');
    });
    // the hero
    const hq = isl[map.hero.i];
    if (hq) {
      const x = hq.x + map.hero.x, y = hq.top;
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(x, y, 22, 5, 0, 0, TAU); c.fill();
      c.strokeStyle = '#56d364'; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y - 34); c.lineTo(x, y - 74); c.moveTo(x - 14, y); c.lineTo(x, y - 34); c.lineTo(x + 14, y);
      c.moveTo(x - 18, y - 60); c.lineTo(x, y - 68); c.lineTo(x + 20, y - 56); c.stroke();
      c.fillStyle = '#56d364'; c.beginPath(); c.arc(x, y - 88, 13, 0, TAU); c.fill();
      tag(c, x, y - 120, 'YOU', '#56d364');
    }
    // island numbers (overlap messages name them)
    if (tool === 'select' || tool === 'island' || tool === 'erase') isl.forEach((q, i) => tag(c, q.left + 18, q.top + 20, String(i + 1), 'rgba(16,19,31,0.8)', '#fff'));
    // selection
    for (const one of selItems()) {
      const b = boxOf(one);
      if (!b) continue;
      c.strokeStyle = sel.k === 'multi' ? '#ff6b6b' : '#ffffff'; c.lineWidth = 2.5; c.setLineDash([10, 6]); c.lineDashOffset = -t * 30;
      c.strokeRect(b.l - 6, b.t - 6, b.r - b.l + 12, b.b - b.t + 12); c.setLineDash([]);
    }
    // the box being dragged out with the Select tool
    if (box) {
      const l = Math.min(box.x0, box.x1), r = Math.max(box.x0, box.x1), tp = Math.min(box.y0, box.y1), bt = Math.max(box.y0, box.y1);
      c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(l, tp, r - l, bt - tp);
      c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.setLineDash([8, 6]); c.lineDashOffset = -t * 30;
      c.strokeRect(l, tp, r - l, bt - tp); c.setLineDash([]);
    }
    c.restore();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.save(); c.beginPath(); c.rect(view.ox, view.oy, W * view.k, H_ * view.k); c.clip();
    c.translate(view.ox, view.oy); MapKit.drawGrade(c, W * view.k, H_ * view.k, map.grade);
    c.restore();
  }
  function tag(c, x, y, txt, bgc, fg = '#10131f') {
    c.font = '800 18px Rubik, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = Math.max(26, c.measureText(txt).width + 14);
    c.fillStyle = bgc; c.beginPath(); c.roundRect(x - w / 2, y - 13, w, 26, 8); c.fill();
    c.fillStyle = fg; c.fillText(txt, x, y + 1);
    c.textBaseline = 'alphabetic';
  }

  /* ------------------------------------------------------------- picking */
  // what is under a world point, most specific first
  function pick(p) {
    const hq = isl[map.hero.i];
    if (hq && Math.abs(p.x - (hq.x + map.hero.x)) < 30 && p.y > hq.top - 110 && p.y < hq.top + 4) return { k: 'hero' };
    for (let n = map.spawns.length - 1; n >= 0; n--) { const s = map.spawns[n], q = isl[s.i]; if (q && Math.abs(p.x - (q.x + s.x)) < 26 && p.y > q.top - 100 && p.y < q.top + 4) return { k: 'spawn', n }; }
    for (let n = map.gadgets.length - 1; n >= 0; n--) { const g = map.gadgets[n], q = isl[g.i]; if (q && Math.abs(p.x - (q.x + g.x)) < MapKit.GADGETS[g.t].w / 2 && p.y > q.top - 40 && p.y < q.top + 6) return { k: 'gadget', n }; }
    for (let n = map.props.length - 1; n >= 0; n--) { const o = map.props[n], q = isl[o.i], s = o.s / 100; if (q && Math.abs(p.x - (q.x + o.x)) < 42 * s && p.y > q.top - 150 * s && p.y < q.top + 4) return { k: 'prop', n }; }
    for (let n = isl.length - 1; n >= 0; n--) { const q = isl[n]; if (p.x > q.left && p.x < q.right && p.y > q.top - 6 && p.y < q.top + q.cells.rows.length * q.cells.t) return { k: 'island', n }; }
    return null;
  }
  function boxOf(s) {
    if (s.k === 'island') { const q = isl[s.n]; return q && { l: q.left, r: q.right, t: q.top, b: q.top + q.cells.rows.length * q.cells.t }; }
    if (s.k === 'hero') { const q = isl[map.hero.i], x = q.x + map.hero.x; return { l: x - 26, r: x + 26, t: q.top - 104, b: q.top }; }
    if (s.k === 'spawn') { const o = map.spawns[s.n], q = o && isl[o.i]; return q && { l: q.x + o.x - 24, r: q.x + o.x + 24, t: q.top - 98, b: q.top }; }
    if (s.k === 'gadget') { const o = map.gadgets[s.n], q = o && isl[o.i], w = o && MapKit.GADGETS[o.t].w / 2; return q && { l: q.x + o.x - w, r: q.x + o.x + w, t: q.top - 36, b: q.top }; }
    if (s.k === 'prop') { const o = map.props[s.n], q = o && isl[o.i], k = o && o.s / 100; return q && { l: q.x + o.x - 40 * k, r: q.x + o.x + 40 * k, t: q.top - 150 * k, b: q.top }; }
    return null;
  }
  // a selection is one thing ({ k, n }) or several ({ k: 'multi', list: [...] })
  const selItems = () => (!sel ? [] : sel.k === 'multi' ? sel.list : [sel]);
  // everything the Select tool's box touches: small things by their middle, islands only when wholly inside
  function inBox(l, r, t, b) {
    const out = [], mid = o => { const q = boxOf(o); return q && (q.l + q.r) / 2 >= l && (q.l + q.r) / 2 <= r && (q.t + q.b) / 2 >= t && (q.t + q.b) / 2 <= b; };
    const whole = o => { const q = boxOf(o); return q && q.l >= l && q.r <= r && q.t >= t && q.b <= b; };
    map.islands.forEach((_, n) => { if (whole({ k: 'island', n })) out.push({ k: 'island', n }); });
    map.props.forEach((_, n) => { if (mid({ k: 'prop', n })) out.push({ k: 'prop', n }); });
    map.gadgets.forEach((_, n) => { if (mid({ k: 'gadget', n })) out.push({ k: 'gadget', n }); });
    map.spawns.forEach((_, n) => { if (mid({ k: 'spawn', n })) out.push({ k: 'spawn', n }); });
    return out;
  }
  function selectAll() {
    const list = [
      ...map.props.map((_, n) => ({ k: 'prop', n })), ...map.gadgets.map((_, n) => ({ k: 'gadget', n })),
      ...map.spawns.map((_, n) => ({ k: 'spawn', n })),
    ];
    setSel(list);
  }
  function setSel(list) {
    sel = !list.length ? null : list.length === 1 ? list[0] : { k: 'multi', list };
    if (sel) tab = 'inspect';
    renderPanel();
  }
  // the island surface a point should land on: the one whose top is nearest below (or just above) it
  function surfaceAt(p, pad) {
    let best = -1, bd = 1e9;
    isl.forEach((q, i) => {
      if (p.x < q.left + 4 || p.x > q.right - 4) return;
      const d = q.top - p.y;
      const score = d >= -40 ? d + 40 : 1e6 - d;
      if (score < bd) { bd = score; best = i; }
    });
    if (best < 0) return null;
    const q = isl[best], half = q.w / 2 - pad;
    return { i: best, x: Math.round(clamp(p.x - q.x, -half, half)) };
  }

  /* ------------------------------------------------------------- input */
  function onDown(e) {
    e.preventDefault();
    const p = toWorld(e), hit = pick(p);
    if (tool === 'erase') { if (hit) { snapshot(); erase(hit); } return; }
    if (tool === 'island') {
      if (hit && hit.k === 'island') { sel = hit; startDrag(p, hit); renderPanel(); return; }
      if (map.islands.length >= Mods.MAPL.islands) { deny(`Up to ${Mods.MAPL.islands} islands.`); return; }
      snapshot();
      map.islands.push({ x: snap(clamp(p.x, 240, 1360), 20), y: snap(clamp(p.y, 260, 800), 20), w: 280, rows: 3, seed: Math.floor(Math.random() * 999998) + 1, mo: 'none', amp: 60, spd: 80 });
      sel = { k: 'island', n: map.islands.length - 1 }; changed(true); renderPanel(); H.click();
      return;
    }
    if (tool === 'hero' || tool === 'spawn' || tool === 'prop' || tool === 'gadget') {
      const pad = tool === 'gadget' ? MapKit.GADGETS[gadType].w / 2 : tool === 'prop' ? 6 : 30;
      const at = surfaceAt(p, pad);
      if (!at) { deny('Place it on an island.'); return; }
      snapshot();
      if (tool === 'hero') { map.hero = at; sel = { k: 'hero' }; }
      else if (tool === 'spawn') { if (map.spawns.length >= Mods.MAPL.spawns) { undo.pop(); deny(`Up to ${Mods.MAPL.spawns} spawn points.`); return; } map.spawns.push(at); sel = { k: 'spawn', n: map.spawns.length - 1 }; }
      else if (tool === 'prop') { if (map.props.length >= Mods.MAPL.props) { undo.pop(); deny(`Up to ${Mods.MAPL.props} props.`); return; } map.props.push(Object.assign({ t: propType, s: 100, f: Math.random() < 0.5 ? 1 : 0 }, at)); sel = { k: 'prop', n: map.props.length - 1 }; }
      else { if (map.gadgets.length >= Mods.MAPL.gadgets) { undo.pop(); deny(`Up to ${Mods.MAPL.gadgets} gadgets.`); return; } map.gadgets.push(Object.assign({ t: gadType }, at)); sel = { k: 'gadget', n: map.gadgets.length - 1 }; }
      H.click(); changed(); renderPanel();
      startDrag(p, sel, true);
      return;
    }
    // select: tap a thing to pick it (and drag to move it), or drag across empty sky to box-select
    if (!hit) {
      sel = null; renderPanel();
      box = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      return;
    }
    sel = hit; tab = 'inspect';
    renderPanel();
    startDrag(p, hit);
  }
  function startDrag(p, s, already) {
    const o = s.k === 'island' ? map.islands[s.n] : null;
    drag = { s, p0: p, o0: o ? { x: o.x, y: o.y } : null, moved: false, snapped: !!already };
  }
  function onMove(e) {
    if (box && root) { const p = toWorld(e); box.x1 = p.x; box.y1 = p.y; return; }
    if (!drag || !root) return;
    const p = toWorld(e), s = drag.s;
    if (!drag.moved && Math.hypot(p.x - drag.p0.x, p.y - drag.p0.y) < 6) return;
    if (!drag.moved) { drag.moved = true; if (!drag.snapped) snapshot(); }
    if (s.k === 'island') {
      const d = map.islands[s.n];
      d.x = snap(clamp(drag.o0.x + p.x - drag.p0.x, 100, 1500), 20); d.y = snap(clamp(drag.o0.y + p.y - drag.p0.y, 240, 820), 20);
      const q = isl[s.n]; q.x = q.baseX = d.x; q.y = q.baseY = d.y; q.syncSolids();
    } else {
      const pad = s.k === 'gadget' ? MapKit.GADGETS[map.gadgets[s.n].t].w / 2 : s.k === 'prop' ? 6 : 30;
      const at = surfaceAt(p, pad);
      if (!at) return;
      const o = s.k === 'hero' ? map.hero : s.k === 'spawn' ? map.spawns[s.n] : s.k === 'gadget' ? map.gadgets[s.n] : map.props[s.n];
      o.i = at.i; o.x = at.x;
    }
    check();
  }
  function onUp() {
    if (box) {
      const b = box; box = null;
      const l = Math.min(b.x0, b.x1), r = Math.max(b.x0, b.x1), t = Math.min(b.y0, b.y1), bt = Math.max(b.y0, b.y1);
      if (r - l < 12 && bt - t < 12) return;   // a plain tap on empty sky just clears the selection
      const got = inBox(l, r, t, bt);
      if (got.length) H.click();
      setSel(got);
      return;
    }
    if (drag) { if (drag.moved && drag.s.k === 'island') changed(true); drag = null; } }
  function onKey(e) {
    if (!root || /INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); snapshot(); erase(sel); }
    if (e.key === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (tool !== 'select') setTool('select'); selectAll(); }
    if (e.key === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doUndo(); }
    if (e.key === 'Escape') { sel = null; renderPanel(); }
  }
  const snap = (v, g) => Math.round(v / g) * g;
  function deny(msg) { H.denied(); H.toast(msg.toUpperCase()); }

  // removing things keeps every index that points at them (waves, the hero, items on islands) right
  function removeSpawn(n) {
    map.spawns.splice(n, 1);
    for (const w of map.waves) for (const e of w) { if (e.sp === n) e.sp = -1; else if (e.sp > n) e.sp--; }
  }
  function removeIsland(n) {
    for (let k = map.spawns.length - 1; k >= 0; k--) if (map.spawns[k].i === n) removeSpawn(k);
    map.islands.splice(n, 1);
    const fix = arr => arr.filter(o => o.i !== n).map(o => (o.i > n ? Object.assign(o, { i: o.i - 1 }) : o));
    map.props = fix(map.props); map.gadgets = fix(map.gadgets); map.spawns = fix(map.spawns);
    if (map.hero.i === n) map.hero = { i: 0, x: 0 }; else if (map.hero.i > n) map.hero.i--;
  }
  // snapshot() comes first; a refusal drops that snapshot again
  function erase(s) {
    const list = (s.k === 'multi' ? s.list : [s]).filter(o => o.k !== 'hero');
    if (!list.length) { undo.pop(); deny('The hero spawn can be moved, not removed.'); return; }
    const of = k => list.filter(o => o.k === k).map(o => o.n).sort((x, y) => y - x);
    let isls = of('island'), kept = false;
    if (isls.length >= map.islands.length) { isls = isls.slice(0, map.islands.length - 1); kept = true; }
    if (!isls.length && kept && list.length === 1) { undo.pop(); deny('A map needs at least one island.'); return; }
    for (const n of of('prop')) map.props.splice(n, 1);
    for (const n of of('gadget')) map.gadgets.splice(n, 1);
    for (const n of of('spawn')) removeSpawn(n);
    for (const n of isls) removeIsland(n);
    changed(isls.length > 0);
    H.click(); sel = null; renderPanel();
    const gone = list.length - (kept ? 1 : 0);
    if (kept) H.toast('KEPT ONE ISLAND · A MAP NEEDS AT LEAST ONE');
    else if (gone > 1) H.toast(`DELETED ${gone} THINGS · UNDO BRINGS THEM BACK`);
  }
  function doUndo() {
    if (!undo.length) { H.denied(); return; }
    map = JSON.parse(undo.pop()); sel = null; changed(true); renderPanel(); H.click();
  }

  /* ------------------------------------------------------------- toolbar */
  function setTool(t) {
    tool = t; box = null;
    root.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    const hints = {
      select: 'Tap a thing to select it and drag to move it. Drag across empty sky to select several, then Delete. Islands snap to a grid.',
      island: 'Tap empty sky to add an island. Drag islands to move them; set size and motion in Inspect.',
      hero: 'Tap an island to set where you start.',
      spawn: 'Tap an island to add an enemy spawn point. Pick spawn points for each group in Waves.',
      prop: 'Pick a prop in Inspect, then tap island tops to place it.',
      gadget: 'Jump pads launch, springs heal, spikes hurt. Pick one in Inspect, then tap an island.',
      erase: 'Tap something to remove it.',
    };
    $('#mmHint').textContent = hints[t];
    if (t === 'prop' || t === 'gadget' || t === 'island') tab = 'inspect';
    renderPanel();
  }
  function onClick(e) {
    const b = e.target.closest('button, [data-chip]');
    if (!b || !root.contains(b)) return;
    if (b.dataset.tool) { H.click(); setTool(b.dataset.tool); return; }
    if (b.dataset.tab) { H.click(); tab = b.dataset.tab; renderPanel(); return; }
    const act = b.dataset.act;
    if (act === 'exit') {
      H.click();
      if (dirty) H.confirm('LEAVE THE MAP MAKER?', 'Unsaved changes to this map will be lost.', 'LEAVE', () => { close(); H.onExit(); });
      else { close(); H.onExit(); }
    } else if (act === 'undo') doUndo();
    else if (act === 'save') {
      const r = H.onSave(map);
      if (r.ok) { map = clone(r.mod); dirty = false; check(); }
    } else if (act === 'test') {
      const r = Mods.clean(Object.assign({}, map, { name: map.name || 'Test map' }));
      if (!r.ok) { deny(r.reason); return; }
      const draft = clone(map);
      close(); H.onTest(r.mod, draft);
    } else if (act === 'del' && sel) {
      snapshot(); erase(sel);
    } else if (act === 'desel') {
      H.click(); sel = null; renderPanel();
    } else if (act === 'flip' && sel && sel.k === 'prop') {
      snapshot(); map.props[sel.n].f = map.props[sel.n].f ? 0 : 1; H.click(); changed();
    } else if (act === 'dupe' && sel && sel.k === 'island') {
      if (map.islands.length >= Mods.MAPL.islands) { deny(`Up to ${Mods.MAPL.islands} islands.`); return; }
      snapshot();
      const d = clone(map.islands[sel.n]); d.x = clamp(d.x + 80, 140, 1460); d.y = clamp(d.y - 40, 260, 800); d.seed = Math.floor(Math.random() * 999998) + 1;
      map.islands.push(d); sel = { k: 'island', n: map.islands.length - 1 }; changed(true); renderPanel(); H.click();
    }
  }

  /* ------------------------------------------------------------- side panel */
  const field = (label, html) => `<label class="me-field"><span>${label}</span>${html}</label>`;
  const range = (key, label, val, min, max, step, unit = '') => `<label class="mod-sl"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-k="${key}" style="--p:${((val - min) / (max - min || 1) * 100).toFixed(1)}%"><b>${val}${unit}</b></label>`;
  const segs = (key, opts, cur) => `<div class="seg me-seg">${opts.map(([v, l]) => `<button type="button" data-seg="${key}" data-v="${v}" class="${String(v) === String(cur) ? 'active' : ''}"><b>${l}</b></button>`).join('')}</div>`;
  function thumb(kind, id) {
    const c = document.createElement('canvas'); c.width = 96; c.height = 96;
    const g = c.getContext('2d');
    if (kind === 'prop') { g.translate(48, 90); const k = 0.5; g.scale(k, k); MapKit.PROPS[id].draw(g, k, map.accent, 0.5, 1); }
    else { g.translate(48, 66); g.scale(1, 1); MapKit.drawGadget(g, { t: id }, 0, 0, map.accent, 0.4); }
    return c.toDataURL();
  }
  const thumbs = {};
  const thumbOf = (kind, id) => thumbs[kind + id + map.accent] || (thumbs[kind + id + map.accent] = thumb(kind, id));

  function selName(o) {
    return o.k === 'island' ? `ISLAND ${o.n + 1}`
      : o.k === 'prop' ? MapKit.PROPS[map.props[o.n].t].name.toUpperCase()
      : o.k === 'gadget' ? MapKit.GADGETS[map.gadgets[o.n].t].name.toUpperCase()
      : o.k === 'spawn' ? `ENEMY SPAWN ${o.n + 1}`
      : 'HERO SPAWN';
  }
  // floating bar over the map for whatever is selected: its name, quick actions and Delete
  function renderSelBar() {
    const bar = $('#mmSelBar');
    if (!bar) return;
    if (!sel || tool !== 'select' && tool !== 'island') { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
    const multi = sel.k === 'multi';
    const name = multi ? `${sel.list.length} SELECTED` : selName(sel);
    const extra = multi ? '' : sel.k === 'island' ? '<button type="button" class="btn small" data-act="dupe"><b>DUPLICATE</b></button>'
      : sel.k === 'prop' ? '<button type="button" class="btn small" data-act="flip"><b>FLIP</b></button>' : '';
    const del = multi || sel.k !== 'hero' ? `<button type="button" class="btn small danger" data-act="del"><span>${H.ic('close')}</span><b>DELETE</b></button>` : '';
    bar.innerHTML = `<span class="mm-sel-lbl"><b>${name}</b></span>${extra}${del}<button type="button" class="round mini" data-act="desel" aria-label="Deselect">${H.ic('close')}</button>`;
    bar.classList.remove('hidden');
    Icons.hydrate(bar);
  }

  function renderPanel() {
    if (!root) return;
    root.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    const P = $('#mmPanel');
    if (tab === 'inspect') P.innerHTML = inspectHtml();
    else if (tab === 'look') P.innerHTML = lookHtml();
    else if (tab === 'waves') P.innerHTML = wavesHtml();
    else P.innerHTML = infoHtml();
    Icons.hydrate(P);
    Drop.enhance(P);
    bindPanel(P);
    renderSelBar();
  }
  function inspectHtml() {
    const s = sel;
    let h = '';
    if (s && s.k === 'multi') {
      const count = {};
      for (const o of s.list) { const k = o.k === 'island' ? 'Islands' : o.k === 'prop' ? 'Props' : o.k === 'gadget' ? 'Gadgets' : 'Enemy spawns'; count[k] = (count[k] || 0) + 1; }
      h = `<h4 class="mm-h">${s.list.length} SELECTED</h4>
        <p class="mm-note">${Object.entries(count).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ')}. Deleting an island also removes what stands on it.</p>
        <div class="mm-row"><button class="btn small danger" data-do="del"><b>DELETE ALL ${s.list.length}</b></button><button class="btn small" data-act="desel"><b>DESELECT</b></button></div>`;
    } else if (s && s.k === 'island') {
      const d = map.islands[s.n];
      h = `<h4 class="mm-h">ISLAND ${s.n + 1}</h4>
        ${range('w', 'WIDTH', d.w, 200, 1000, 40)}
        ${field('DEPTH', segs('rows', [[2, '2'], [3, '3'], [4, '4'], [5, '5']], d.rows))}
        ${field('MOTION', segs('mo', [['none', 'STILL'], ['bob', 'BOB'], ['slide', 'SLIDE'], ['orbit', 'ORBIT']], d.mo))}
        ${d.mo !== 'none' ? range('amp', 'DISTANCE', d.amp, 20, 160, 10) + range('spd', 'SPEED', d.spd, 30, 150, 10, '%') : ''}
        <div class="mm-row"><button class="btn small" data-do="reshape"><b>RESHAPE</b></button><button class="btn small" data-do="dupe"><b>DUPLICATE</b></button><button class="btn small danger" data-do="del"><b>DELETE</b></button></div>`;
    } else if (s && s.k === 'prop') {
      const d = map.props[s.n];
      h = `<h4 class="mm-h">${MapKit.PROPS[d.t].name.toUpperCase()}</h4>
        ${range('s', 'SIZE', d.s, 60, 160, 5, '%')}
        <div class="mm-row"><button class="btn small" data-do="flip"><b>FLIP</b></button><button class="btn small danger" data-do="del"><b>DELETE</b></button></div>`;
    } else if (s && s.k === 'gadget') {
      h = `<h4 class="mm-h">${MapKit.GADGETS[map.gadgets[s.n].t].name.toUpperCase()}</h4><div class="mm-row"><button class="btn small danger" data-do="del"><b>DELETE</b></button></div>`;
    } else if (s && s.k === 'spawn') {
      h = `<h4 class="mm-h">ENEMY SPAWN ${s.n + 1}</h4><p class="mm-note">Pick it for a group of foes in the Waves tab. Several foes at one spawn come out side by side.</p><div class="mm-row"><button class="btn small danger" data-do="del"><b>DELETE</b></button></div>`;
    } else if (s && s.k === 'hero') {
      h = `<h4 class="mm-h">HERO SPAWN</h4><p class="mm-note">Where you start, and where you come back after a fall in Training. Drag it to move it.</p>`;
    }
    if (tool === 'prop' || (!h && tool !== 'gadget')) {
      h += `<h4 class="mm-h">PROPS · TAP TO PICK</h4><div class="mm-grid">${MapKit.PROP_IDS.map(id => `<button class="mm-tile${tool === 'prop' && propType === id ? ' on' : ''}" data-prop="${id}" title="${MapKit.PROPS[id].name}"><img alt="" src="${thumbOf('prop', id)}"><small>${MapKit.PROPS[id].name}</small></button>`).join('')}</div>`;
    }
    if (tool === 'gadget' || (!s && tool !== 'prop')) {
      h += `<h4 class="mm-h">GADGETS · TAP TO PICK</h4><div class="mm-grid g3">${Object.keys(MapKit.GADGETS).map(id => `<button class="mm-tile${tool === 'gadget' && gadType === id ? ' on' : ''}" data-gad="${id}"><img alt="" src="${thumbOf('gadget', id)}"><small>${MapKit.GADGETS[id].name}</small></button>`).join('')}</div>`;
    }
    return h;
  }
  function lookHtml() {
    const chip = (key, id, name, style = '') => `<button type="button" class="mm-chip${map[key] === id ? ' on' : ''}" data-set="${key}" data-v="${id}" style="${style}"><b>${H.esc(name)}</b></button>`;
    return `<h4 class="mm-h">THEME · SKY AND MUSIC</h4>
      <div class="mm-chips">${REALMS.map(r => chip('theme', r.id, r.name, `--a:${r.sky[0]};--b:${r.sky[2]}`)).join('')}</div>
      <h4 class="mm-h">ISLAND COLOURS</h4>
      <div class="mm-chips">${Object.entries(MapKit.PALETTES).map(([id, p]) => chip('palette', id, p.name, p.top ? `--a:${p.top};--b:${p.rock}` : '')).join('')}</div>
      ${map.palette === 'custom' ? `<div class="me-cols mm-cols"><input type="color" data-col="top" value="${map.top}" aria-label="Island top colour"><input type="color" data-col="rock" value="${map.rock}" aria-label="Rock colour"></div>` : ''}
      <h4 class="mm-h">ACCENT · BANNERS, FLOWERS, SWEETS</h4>
      <div class="me-cols mm-cols"><input type="color" data-col="accent" value="${map.accent}" aria-label="Accent colour"></div>
      <h4 class="mm-h">WEATHER</h4>
      ${field('', `<select data-sel="weather">${MapKit.WEATHER.map(w => `<option value="${w}"${w === map.weather ? ' selected' : ''}>${MapKit.WEATHER_NAMES[w]}</option>`).join('')}</select>`)}
      <h4 class="mm-h">COLOUR GRADE</h4>
      <div class="mm-chips">${Object.entries(MapKit.GRADES).map(([id, g]) => chip('grade', id, g.name, g.col ? `--a:${g.col};--b:${g.col}` : '')).join('')}</div>`;
  }
  function foeOptions(cur) {
    const mine = Mods.list().filter(m => m.kind === 'enemy');
    return `<optgroup label="Standard">${Object.entries(FOE_NAMES).map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('')}</optgroup>
      ${mine.length ? `<optgroup label="My enemies">${mine.map(m => `<option value="${m.id}"${m.id === cur ? ' selected' : ''}>${H.esc(m.name)}</option>`).join('')}</optgroup>` : ''}`;
  }
  function wavesHtml() {
    const els = ELEMENTS.filter(e => !e.event && !e.mod);
    const elOpts = cur => `<option value="theme"${cur === 'theme' ? ' selected' : ''}>Theme element</option><option value="none"${cur === 'none' ? ' selected' : ''}>No element</option>${els.map(e => `<option value="${e.id}"${e.id === cur ? ' selected' : ''}>${H.esc(e.name)}</option>`).join('')}`;
    const spOpts = cur => `<option value="-1"${cur === -1 ? ' selected' : ''}>Any spawn</option>${map.spawns.map((_, k) => `<option value="${k}"${k === cur ? ' selected' : ''}>Spawn ${k + 1}</option>`).join('')}`;
    const custom = !!Mods.list().find(m => m.kind === 'enemy');
    return `<p class="mm-note">Foes in each wave appear together; the next wave starts when they're all down.${custom ? '' : ' Make your own enemies in Mods → New enemy and they show up here.'}</p>
      ${map.waves.map((w, wi) => `<section class="mm-wave">
        <header><b>WAVE ${wi + 1}</b><small>${w.reduce((a, e) => a + e.n, 0)}/${Mods.MAPL.perWave} FOES</small>
          <button class="round mini" data-wv="up" data-w="${wi}" aria-label="Move up">${H.ic('up')}</button>
          <button class="round mini" data-wv="dupe" data-w="${wi}" aria-label="Duplicate wave">${H.ic('plus')}</button>
          <button class="round mini" data-wv="del" data-w="${wi}" aria-label="Delete wave">${H.ic('close')}</button></header>
        ${w.map((e, ei) => {
          const isMod = /^m/.test(e.foe);
          return `<div class="mm-foe" data-w="${wi}" data-e="${ei}">
            <select data-fe="foe" aria-label="Foe">${foeOptions(e.foe)}</select>
            ${isMod ? '<span class="mm-modfoe">CUSTOM</span>' : `<select data-fe="el" aria-label="Element">${elOpts(e.el)}</select>`}
            <div class="mm-count">${e.foe === 'boss' ? '<b>×1</b>' : `<button type="button" data-n="-1" aria-label="Fewer">−</button><b>×${e.n}</b><button type="button" data-n="1" aria-label="More">+</button>`}</div>
            <select data-fe="sp" aria-label="Spawn point">${spOpts(e.sp)}</select>
            <button class="round mini" data-fx aria-label="Remove group">${H.ic('close')}</button>
          </div>`;
        }).join('')}
        ${w.length < Mods.MAPL.entries ? `<button class="btn small mm-add" data-wv="add" data-w="${wi}"><b>+ ADD FOES</b></button>` : ''}
      </section>`).join('')}
      ${map.waves.length < Mods.MAPL.waves ? '<button class="btn small primary mm-add" data-wv="new"><b>+ ADD WAVE</b></button>' : ''}`;
  }
  function infoHtml() {
    return `${field('MAP NAME', `<input type="text" data-txt="name" maxlength="22" value="${H.esc(map.name || '')}" placeholder="e.g. Sky Ladder">`)}
      ${field('DESCRIPTION (OPTIONAL)', `<input type="text" data-txt="desc" maxlength="90" value="${H.esc(map.desc || '')}">`)}
      ${range('tough', 'TOUGHNESS', map.tough, 0, 100, 5, '%')}
      <p class="mm-note">Toughness sets how hard regular foes hit and how much they can take. Custom enemies keep their own settings on top.</p>
      <p class="mm-note">Modded maps never pay out gems, stars, quest progress or trophies. Names are checked for bad words, and island layouts are checked for banned shapes (such as hate symbols) before a map can be saved, shared or played.</p>`;
  }
  function bindPanel(P) {
    const s = sel;
    const target = () => s && (s.k === 'island' ? map.islands[s.n] : s.k === 'prop' ? map.props[s.n] : null);
    P.querySelectorAll('input[type=range][data-k]').forEach(inp => {
      inp.onpointerdown = () => snapshot();
      inp.onkeydown = () => snapshot();
      inp.oninput = () => {
        const k = inp.dataset.k, v = +inp.value;
        inp.nextElementSibling.textContent = v + (k === 'spd' || k === 's' || k === 'tough' ? '%' : '');
        if (k === 'tough') map.tough = v;
        else { const o = target(); if (!o) return; o[k] = v; if (s.k === 'island') clampAttached(s.n); }
        changed(s && s.k === 'island');
      };
    });
    P.querySelectorAll('[data-seg]').forEach(b => b.onclick = () => {
      const o = target(); if (!o) return;
      snapshot(); H.click();
      o[b.dataset.seg] = b.dataset.seg === 'rows' ? +b.dataset.v : b.dataset.v;
      changed(true); renderPanel();
    });
    P.querySelectorAll('[data-do]').forEach(b => b.onclick = () => {
      const o = target(), d = b.dataset.do;
      snapshot(); H.click();
      if (d === 'reshape' && o) { o.seed = Math.floor(Math.random() * 999998) + 1; changed(true); }
      else if (d === 'flip' && o) { o.f = o.f ? 0 : 1; changed(); }
      else if (d === 'dupe' && o) {
        if (map.islands.length >= Mods.MAPL.islands) { undo.pop(); deny(`Up to ${Mods.MAPL.islands} islands.`); return; }
        map.islands.push(Object.assign({}, o, { x: clamp(o.x + o.w / 2 + 160, 100, 1500), seed: Math.floor(Math.random() * 999998) + 1 }));
        sel = { k: 'island', n: map.islands.length - 1 }; changed(true);
      } else if (d === 'del') { undo.pop(); snapshot(); erase(s); return; }
      renderPanel();
    });
    P.querySelectorAll('[data-prop]').forEach(b => b.onclick = () => { H.click(); propType = b.dataset.prop; if (tool !== 'prop') setTool('prop'); else renderPanel(); });
    P.querySelectorAll('[data-gad]').forEach(b => b.onclick = () => { H.click(); gadType = b.dataset.gad; if (tool !== 'gadget') setTool('gadget'); else renderPanel(); });
    P.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { snapshot(); H.click(); map[b.dataset.set] = b.dataset.v; bgKey = ''; changed(true); renderPanel(); });
    P.querySelectorAll('[data-col]').forEach(inp => { inp.onfocus = () => snapshot(); inp.oninput = () => { map[inp.dataset.col] = inp.value; changed(true); }; inp.onchange = () => renderPanel(); });
    P.querySelectorAll('[data-sel]').forEach(inp => inp.onchange = () => { snapshot(); map[inp.dataset.sel] = inp.value; changed(); });
    P.querySelectorAll('[data-txt]').forEach(inp => { inp.onfocus = () => snapshot(); inp.oninput = () => { map[inp.dataset.txt] = inp.value; check(); }; });
    // waves
    P.querySelectorAll('[data-wv]').forEach(b => b.onclick = () => {
      snapshot(); H.click();
      const w = +b.dataset.w, a = b.dataset.wv;
      if (a === 'new') map.waves.push([{ foe: 'grunt', el: 'theme', n: 2, sp: -1 }]);
      else if (a === 'add') map.waves[w].push({ foe: 'grunt', el: 'theme', n: 1, sp: -1 });
      else if (a === 'del') { if (map.waves.length <= 1) { undo.pop(); deny('A map needs at least one wave.'); return; } map.waves.splice(w, 1); }
      else if (a === 'dupe') { if (map.waves.length >= Mods.MAPL.waves) { undo.pop(); deny(`Up to ${Mods.MAPL.waves} waves.`); return; } map.waves.splice(w + 1, 0, clone(map.waves[w])); }
      else if (a === 'up' && w > 0) { const t = map.waves[w]; map.waves[w] = map.waves[w - 1]; map.waves[w - 1] = t; }
      changed(); renderPanel();
    });
    P.querySelectorAll('.mm-foe').forEach(row => {
      const e = map.waves[+row.dataset.w][+row.dataset.e];
      row.querySelectorAll('[data-fe]').forEach(inp => inp.onchange = () => {
        snapshot();
        const k = inp.dataset.fe;
        e[k] = k === 'sp' ? +inp.value : inp.value;
        if (k === 'foe' && e.foe === 'boss') e.n = 1;
        changed(); renderPanel();
      });
      row.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { snapshot(); H.click(); e.n = clamp(e.n + +b.dataset.n, 1, 6); changed(); renderPanel(); });
      row.querySelector('[data-fx]').onclick = () => {
        const w = map.waves[+row.dataset.w];
        if (w.length <= 1) { deny('A wave needs at least one group. Delete the wave instead.'); return; }
        snapshot(); H.click(); w.splice(+row.dataset.e, 1); changed(); renderPanel();
      };
    });
  }
  // keep everything standing on an island inside it when the island shrinks
  function clampAttached(n) {
    const w = map.islands[n].w;
    for (const o of map.props) if (o.i === n) o.x = clamp(o.x, -(w / 2 - 6), w / 2 - 6);
    for (const o of map.gadgets) if (o.i === n) { const h = MapKit.GADGETS[o.t].w / 2; o.x = clamp(o.x, -(w / 2 - h), w / 2 - h); }
    for (const o of map.spawns.concat([map.hero])) if (o.i === n) o.x = clamp(o.x, -(w / 2 - 30), w / 2 - 30);
  }

  return { open, close, isOpen };
})();
