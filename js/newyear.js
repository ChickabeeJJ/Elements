'use strict';
/* =========================================================================
   New Year: the yearly January event (1-31 Jan, UTC). It comes back every
   year on its own; the year shown everywhere is worked out from the date.

     - The 12 Resolutions (js/meta.js): twelve quick tasks, one per hour on the
       clock. Finish all twelve to unlock the exclusive Firework element.
     - Midnight Rush: a 60-second countdown brawl under the clock tower.
     - Spark Shop: Glitch returns, plus exclusive colours, accessories and gems.
     - Two cinematics: the countdown (first visit each year) and the unlock.

   This file holds the fireworks engine, the night-festival backdrop, the
   Midnight Rush stage and the cinematics.
   ========================================================================= */

const NEWYEAR_REALM = {
  id: 'newyear', name: 'Midnight Festival', element: 'light',
  sky: ['#060a22', '#141c4d', '#3a2f74'], sun: '#fff1c4', sunPos: [0.5, 0.3],
  hills: ['#1c2358', '#141a42', '#0b0f2a'], fog: '#5a4fa8',
  top: '#e9c46a', topDark: '#b98a3a', rock: '#3a3f74', rockDark: '#232750',
  ambient: 'lantern', ambientN: 16, tint: '#ffd15c', decor: 'newyear', fireworks: true, musicIdx: 3,
};
const NY_COLS = ['#ffd15c', '#ff5f8f', '#6fd3ff', '#a98bff', '#7dffb0', '#ff9a4a'];
const NY_CLOCK = { x: 800, y: 268, r: 62 };   // the clock face, in world units
const NY_WATER = 655;                         // the lake's surface

/* ---------------------------------------------------------- fireworks
   Every spark's path is worked out from its age, so a shell costs nothing to
   simulate, and sparks of one colour share a single stroke: dozens of shells
   stay cheap even on phones. */
const NY_TYPES = {
  peony:  { n: 54, k: 3.4, g: 70, life: 1.5, tail: 0.07, r0: 0.55, lw: 2.4 },
  chrys:  { n: 60, k: 2.6, g: 80, life: 1.9, tail: 0.2, r0: 0.75, lw: 2 },
  ring:   { n: 34, k: 3.6, g: 50, life: 1.4, tail: 0.07, r0: 1, lw: 3 },
  double: { n: 66, k: 3.2, g: 60, life: 1.6, tail: 0.08, r0: 0.95, lw: 2.4 },
  willow: { n: 42, k: 1.7, g: 130, life: 2.7, tail: 0.34, r0: 0.5, lw: 1.8 },
  palm:   { n: 12, k: 2.2, g: 170, life: 2, tail: 0.34, r0: 0.85, lw: 4 },
  crackle:{ n: 50, k: 3, g: 60, life: 1.8, tail: 0.06, r0: 0.4, lw: 2 },
  heart:  { n: 44, k: 3.4, g: 40, life: 1.7, tail: 0.05, r0: 1, lw: 3 },
  star:   { n: 50, k: 3.4, g: 40, life: 1.7, tail: 0.05, r0: 1, lw: 3 },
  shape:  { n: 0, k: 3.2, g: 6, life: 3.4, tail: 0.03, r0: 1, lw: 3.4 },
};
const NY_SHOW = ['peony', 'chrys', 'ring', 'double', 'willow', 'palm', 'crackle', 'peony', 'chrys', 'star', 'heart'];

class FireworkShow {
  constructor() { this.rockets = []; this.shells = []; this.auto = 0; }
  clear() { this.rockets.length = 0; this.shells.length = 0; }

  // a rocket climbs from (x0, y0) and bursts at (x, y)
  launch(x0, y0, x, y, o = {}) {
    this.rockets.push({ x0, y0, x, y, t: -(o.delay || 0), dur: o.dur || 0.9, o, bend: rand(-30, 30), col: o.color || pick(NY_COLS) });
  }

  burst(x, y, o = {}) {
    const type = o.type || pick(NY_SHOW), T = NY_TYPES[type], size = o.size || 130;
    const pts = o.pts, n = pts ? pts.length : Math.max(8, Math.round(T.n * (o.dense || 1)));
    const dx = new Float32Array(n), dy = new Float32Array(n), split = type === 'double' ? Math.round(n * 0.6) : n;
    const tilt = rand(0.35, 1), rot = rand(0, TAU), up = -Math.PI / 2;
    for (let i = 0; i < n; i++) {
      if (pts) { dx[i] = pts[i][0]; dy[i] = pts[i][1]; continue; }
      if (type === 'ring') {
        const a = i / n * TAU, ex = Math.cos(a) * size, ey = Math.sin(a) * size * tilt;
        dx[i] = ex * Math.cos(rot) - ey * Math.sin(rot); dy[i] = ex * Math.sin(rot) + ey * Math.cos(rot); continue;
      }
      if (type === 'heart') {
        const a = i / n * TAU, s = Math.sin(a);
        dx[i] = 16 * s * s * s / 16 * size; dy[i] = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16 * size; continue;
      }
      if (type === 'star') {
        const u = i / n * 10, j = Math.floor(u), f = u - j, r1 = j % 2 ? 0.42 : 1, r2 = j % 2 ? 1 : 0.42;
        const a1 = up + j * Math.PI / 5, a2 = up + (j + 1) * Math.PI / 5;
        dx[i] = lerp(Math.cos(a1) * r1, Math.cos(a2) * r2, f) * size; dy[i] = lerp(Math.sin(a1) * r1, Math.sin(a2) * r2, f) * size; continue;
      }
      // spheres: evenly spread directions, projected flat, so shells look round and full
      const inner = i >= split, a = i * 2.39996 + rot, r = inner ? 0.5 : lerp(T.r0, 1, Math.sqrt(((i * 0.7548777) % 1)));   // not the golden ratio: the angle already uses it
      dx[i] = Math.cos(a) * r * size; dy[i] = Math.sin(a) * r * size;
    }
    this.shells.push({ x, y, dx, dy, n, split, k: T.k, g: T.g * size / 130, life: (o.life || T.life) * rand(0.94, 1.06), tail: T.tail, lw: T.lw * (o.lw || 1), t: 0,
      col: o.color || (type === 'willow' ? '#ffcf6a' : pick(NY_COLS)), col2: o.color2 || pick(NY_COLS), type, size, seed: Math.floor(rand(0, 1000)), soft: !!o.soft });
    if (this.shells.length > 26) this.shells.shift();
    if (o.onBurst) o.onBurst();
  }

  // a gentle show in the sky behind the action
  ambient(dt, view, rate = 1) {
    this.auto -= dt * rate;
    if (this.auto > 0 || this.shells.length > 4) return;
    this.auto = rand(0.7, 2.1);
    const x = rand(view.x0 + 90, view.x0 + view.w - 90), y = rand(Math.max(view.y0 + 60, 70), 330);
    this.launch(x + rand(-60, 60), NY_WATER, x, y, { size: rand(70, 135), dur: 1.1, soft: true, dense: 0.8 });
  }

  update(dt) {
    for (const r of this.rockets) {
      r.t += dt;
      if (r.t >= r.dur && !r.done) { r.done = true; this.burst(r.x, r.y, Object.assign({ color: r.col }, r.o)); }
    }
    for (const s of this.shells) s.t += dt;
    if (this.rockets.length) this.rockets = this.rockets.filter(r => !r.done);
    if (this.shells.length) this.shells = this.shells.filter(s => s.t < s.life);
  }

  draw(c, alpha = 1, lite = false) {
    if (!this.rockets.length && !this.shells.length) return;
    c.save();
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (const r of this.rockets) {
      if (r.t < 0) continue;
      const at = u => { const e = 1 - Math.pow(1 - u, 2); return [lerp(r.x0, r.x, e) + Math.sin(u * Math.PI) * r.bend, lerp(r.y0, r.y, e)]; };
      const u = Math.min(1, r.t / r.dur), [hx, hy] = at(u);
      for (let k = 0; k < 3; k++) {
        const [tx, ty] = at(Math.max(0, u - 0.06 * (k + 1)));
        c.globalAlpha = alpha * (0.6 - k * 0.18); c.strokeStyle = k ? '#ff9a4a' : '#fff1c4'; c.lineWidth = 3.4 - k * 0.8;
        c.beginPath(); c.moveTo(hx, hy); c.lineTo(tx, ty); c.stroke();
      }
      if (!lite) Glow.draw(c, '#ffd98a', hx, hy, 16, alpha * 0.8);
    }
    for (const s of this.shells) {
      const u = s.t / s.life, fade = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5, a = alpha * fade * (s.soft ? 0.75 : 1);
      if (s.t < 0.35 && !lite) Glow.draw(c, s.col, s.x, s.y, s.size * (1.5 + s.t), alpha * (1 - s.t / 0.35) * (s.soft ? 0.35 : 0.65));
      const e1 = (1 - Math.exp(-s.k * s.t)), t0 = Math.max(0, s.t - s.tail), e0 = 1 - Math.exp(-s.k * t0);
      const g1 = s.g * s.t * s.t * 0.5, g0 = s.g * t0 * t0 * 0.5, tw = Math.floor(s.t * 18) + s.seed;
      const pass = (from, to, col, white) => {
        c.strokeStyle = white ? '#ffffff' : col; c.beginPath();
        for (let i = from; i < to; i++) {
          if (u > 0.55 && (i * 7 + tw * 3) % 5 < (u > 0.8 ? 3 : 1)) continue;   // sparks wink out one by one
          const x = s.x + s.dx[i] * e1, y = s.y + s.dy[i] * e1 + g1;
          let x0 = s.x + s.dx[i] * e0, y0 = s.y + s.dy[i] * e0 + g0;
          if (white) { x0 = lerp(x, x0, 0.2); y0 = lerp(y, y0, 0.2); }
          c.moveTo(x0, y0); c.lineTo(x + 0.1, y);
        }
        c.stroke();
      };
      c.lineWidth = s.lw * (1 - u * 0.45);
      c.globalAlpha = a; pass(0, s.split, s.col, false);
      if (s.split < s.n) pass(s.split, s.n, s.col2, false);
      if (!lite) { c.lineWidth = s.lw * 0.55; c.globalAlpha = a * Math.max(0, 0.9 - u * 1.1); if (u < 0.8) pass(0, s.n, '', true); }
      if (s.type === 'crackle' && u > 0.35 && !lite) {
        c.fillStyle = '#fff6d8'; c.globalAlpha = a;
        for (let i = 0; i < 14; i++) { const j = (i * 13 + tw * 11) % s.n, x = s.x + s.dx[j] * e1 * 1.05, y = s.y + s.dy[j] * e1 + g1, q = 2 + (i % 3); c.fillRect(x - q / 2, y - q / 2, q, q); }
      }
    }
    c.restore();
  }

  // how brightly the sky is lit right now, and by which colour (for rim light and tints)
  light() {
    let a = 0, col = '#ffd15c';
    for (const s of this.shells) { const v = Math.max(0, 1 - s.t / 0.7) * Math.min(1.2, s.size / 150); if (v > a) { a = v; col = s.col; } }
    return { a: Math.min(1, a), col };
  }
}

/* text turned into spark positions (the year, the countdown's last word) */
const nyShapeCache = new Map();
function nyTextPoints(text, w, step = 7) {
  const key = text + ':' + w + ':' + step;
  if (nyShapeCache.has(key)) return nyShapeCache.get(key);
  const cv = document.createElement('canvas'), h = Math.round(w * 0.42);
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  let fs = h; c.font = `900 ${fs}px Rubik, sans-serif`;
  fs = Math.min(h, fs * w * 0.94 / Math.max(1, c.measureText(text).width)); c.font = `900 ${fs}px Rubik, sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(text, w / 2, h / 2);
  const d = c.getImageData(0, 0, w, h).data, on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 120, pts = [];
  // the outline crisp and close together, the inside sparse: digits read clearly
  for (let y = 0; y < h; y += step) for (let x = (y / step) % 2 ? step / 2 | 0 : 0; x < w; x += step) {
    if (!on(x, y)) continue;
    const edge = !on(x - step, y) || !on(x + step, y) || !on(x, y - step) || !on(x, y + step);
    if (edge || (x / step + y / step) % 3 < 1) pts.push([x - w / 2 + rand(-1, 1), y - h / 2 + rand(-1, 1)]);
  }
  nyShapeCache.set(key, pts);
  return pts;
}

/* ----------------------------------------------------------- backdrop
   A floating city at midnight: stars, a moonlit haze, two rows of lantern-lit
   towers, the great clock, and a lake that catches the fireworks. */
const NewYearArt = {
  // the clock tower (its hands are drawn live, see hands)
  tower(g) {
    const { x, y, r } = NY_CLOCK, base = NY_WATER + 4;
    const body = g.createLinearGradient(x - 80, 0, x + 80, 0);
    body.addColorStop(0, '#1a2050'); body.addColorStop(0.45, '#39407f'); body.addColorStop(1, '#141944');
    g.fillStyle = '#0f143a';
    g.beginPath(); g.moveTo(x - 118, base); g.lineTo(x - 104, base - 66); g.lineTo(x + 104, base - 66); g.lineTo(x + 118, base); g.closePath(); g.fill();
    g.fillStyle = body;
    g.beginPath(); g.moveTo(x - 66, base - 60); g.lineTo(x - 56, y + 78); g.lineTo(x + 56, y + 78); g.lineTo(x + 66, base - 60); g.closePath(); g.fill();
    // buttress lines and tall lit windows
    g.fillStyle = 'rgba(8,10,34,0.4)'; for (const dx of [-38, 38]) g.fillRect(x + dx - 2, y + 80, 4, base - 140 - y);
    for (let k = 0; k < 5; k++) for (const dx of [-18, 0, 18]) {
      const wy = y + 112 + k * 46; if (wy > base - 90) break;
      g.fillStyle = (k * 3 + dx) % 4 ? '#ffd27a' : '#ff9f5c'; g.globalAlpha = 0.85;
      g.beginPath(); g.moveTo(x + dx - 4, wy + 22); g.lineTo(x + dx - 4, wy + 5); g.arc(x + dx, wy + 5, 4, Math.PI, 0); g.lineTo(x + dx + 4, wy + 22); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
    // the clock house, its ledges and the spire
    g.fillStyle = body; g.beginPath(); g.moveTo(x - 80, y + 78); g.lineTo(x - 76, y - 74); g.lineTo(x + 76, y - 74); g.lineTo(x + 80, y + 78); g.closePath(); g.fill();
    g.fillStyle = '#e9c46a'; g.fillRect(x - 88, y + 76, 176, 7); g.fillRect(x - 84, y - 80, 168, 7);
    g.fillStyle = '#1b2154'; g.beginPath(); g.moveTo(x - 82, y - 80); g.quadraticCurveTo(x - 26, y - 112, x - 9, y - 176); g.lineTo(x + 9, y - 176); g.quadraticCurveTo(x + 26, y - 112, x + 82, y - 80); g.closePath(); g.fill();
    g.fillStyle = 'rgba(120,132,220,0.25)'; g.beginPath(); g.moveTo(x - 82, y - 80); g.quadraticCurveTo(x - 26, y - 112, x - 9, y - 176); g.lineTo(x - 2, y - 176); g.quadraticCurveTo(x - 10, y - 112, x - 44, y - 80); g.closePath(); g.fill();
    g.fillStyle = '#e9c46a'; g.fillRect(x - 1.6, y - 208, 3.2, 34); g.beginPath(); g.arc(x, y - 210, 5, 0, TAU); g.fill();
    for (const s of [-1, 1]) { g.fillStyle = '#1b2154'; g.beginPath(); g.moveTo(x + s * 84, y - 72); g.lineTo(x + s * 75, y - 116); g.lineTo(x + s * 66, y - 72); g.closePath(); g.fill(); }
    // face: gold rim, warm glass, twelve marks
    g.save(); g.globalCompositeOperation = 'lighter'; Glow.draw(g, '#ffcf7a', x, y, r * 2.7, 0.5); g.restore();
    g.fillStyle = '#e9c46a'; g.beginPath(); g.arc(x, y, r + 7, 0, TAU); g.fill();
    g.fillStyle = '#8f6a2a'; g.beginPath(); g.arc(x, y, r + 1.5, 0, TAU); g.fill();
    const f = g.createRadialGradient(x, y, 4, x, y, r); f.addColorStop(0, '#fffaf0'); f.addColorStop(0.7, '#ffeec6'); f.addColorStop(1, '#f6cf86');
    g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = '#2a2350'; g.lineCap = 'butt';
    for (let i = 0; i < 60; i++) {
      const a = i / 60 * TAU, big = i % 5 === 0, r0 = r * (big ? (i % 15 ? 0.8 : 0.74) : 0.9);
      g.lineWidth = big ? (i % 15 ? 3 : 4.6) : 0.9;
      g.beginPath(); g.moveTo(x + Math.sin(a) * r0, y - Math.cos(a) * r0); g.lineTo(x + Math.sin(a) * r * 0.96, y - Math.cos(a) * r * 0.96); g.stroke();
    }
  },
  // hands for a time given in minutes before (negative) or after midnight
  hands(c, mins, o = {}) {
    const { x, y, r } = o.at || NY_CLOCK, m = mins / 60 * TAU, h = mins / 720 * TAU;
    const hand = (a, len, w, tail) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(-w, tail); c.lineTo(-w * 0.8, -len * 0.78); c.lineTo(0, -len); c.lineTo(w * 0.8, -len * 0.78); c.lineTo(w, tail); c.closePath(); c.fill(); c.restore(); };
    c.fillStyle = o.color || '#241d47';
    hand(h, r * 0.56, r * 0.062, r * 0.12); hand(m, r * 0.84, r * 0.045, r * 0.16);
    if (o.sec != null) { c.fillStyle = '#e2394b'; hand(o.sec / 60 * TAU, r * 0.88, r * 0.017, r * 0.24); }
    c.fillStyle = o.color || '#241d47'; c.beginPath(); c.arc(x, y, r * 0.085, 0, TAU); c.fill();
    c.fillStyle = '#e9c46a'; c.beginPath(); c.arc(x, y, r * 0.04, 0, TAU); c.fill();
  },
  backdrop(g, realm, x0, x1, y0, y1) {
    const rng = mulberry32(20270101), w = x1 - x0;
    const sky = g.createLinearGradient(0, y0, 0, NY_WATER);
    sky.addColorStop(0, '#050820'); sky.addColorStop(0.5, '#121a4a'); sky.addColorStop(0.82, '#2f2a6d'); sky.addColorStop(1, '#6a4a8c');
    g.fillStyle = sky; g.fillRect(x0, y0, w, y1 - y0);
    // stars on a fixed field, so resizing never reshuffles them
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 260; i++) { const sx = -500 + rng() * 2600, sy = -500 + rng() * 1000, a = rng(), s = rng(); if (sx < x0 || sx > x1 || sy < y0) continue; g.globalAlpha = 0.15 + a * 0.65; const q = s > 0.93 ? 2.6 : 1.4; g.fillRect(sx, sy, q, q); }
    g.globalAlpha = 1;
    // a crescent moon
    g.save(); g.globalCompositeOperation = 'lighter'; Glow.draw(g, '#9fb4ff', 1290, 150, 190, 0.35); g.restore();
    g.fillStyle = '#fdf6dc'; g.beginPath(); g.arc(1290, 150, 34, 0.35, TAU - 1.1); g.bezierCurveTo(1287, 126, 1284, 160, 1290 + Math.cos(0.35) * 34, 150 + Math.sin(0.35) * 34); g.fill();
    // the horizon's glow
    const hz = g.createRadialGradient(800, NY_WATER, 20, 800, NY_WATER, 760); hz.addColorStop(0, 'rgba(255,170,110,0.42)'); hz.addColorStop(0.45, 'rgba(200,100,170,0.2)'); hz.addColorStop(1, 'rgba(120,80,200,0)');
    g.fillStyle = hz; g.fillRect(x0, y0, w, NY_WATER - y0);
    // city rows on a fixed grid
    const row = (seed, hMin, hMax, wMin, wMax, col, lit, dens, keep) => {
      const R = mulberry32(seed); let x = -620;
      while (x < 2220) {
        const bw = lerp(wMin, wMax, R()), near = 1 - Math.min(1, Math.abs(x - 800) / 900), bh = lerp(hMin, hMax, R() * (0.45 + near * 0.55)), kind = R(), top = NY_WATER - bh, on = x + bw > x0 && x < x1;
        if (!(keep && Math.abs(x + bw / 2 - 800) < 104) && on) {
          g.fillStyle = col; g.fillRect(x, top, bw + 1, bh + 4);
          if (kind < 0.25) { g.beginPath(); g.moveTo(x, top); g.lineTo(x + bw / 2, top - bw * 0.55); g.lineTo(x + bw, top); g.fill(); }
          else if (kind < 0.42) { g.beginPath(); g.arc(x + bw / 2, top, bw * 0.42, Math.PI, 0); g.fill(); g.fillRect(x + bw / 2 - 1, top - bw * 0.42 - 14, 2, 16); }
          else if (kind < 0.55) { g.fillRect(x + bw * 0.3, top - 10, bw * 0.4, 12); }
          for (let wy = top + 9; wy < NY_WATER - 10; wy += 13) for (let wx = x + 5; wx < x + bw - 6; wx += 10) {
            const v = R(); if (v > dens) continue;
            g.globalAlpha = 0.35 + R() * 0.6 * lit; g.fillStyle = v < dens * 0.12 ? '#8fd8ff' : v < dens * 0.3 ? '#ff9f6b' : '#ffd27a'; g.fillRect(wx, wy, 3.6, 5.4);
          }
          g.globalAlpha = 1;
        } else if (on) for (let q = 0; q < 1; q++) R();
        x += bw + (R() < 0.3 ? 6 : 1);
      }
    };
    row(71, 60, 190, 34, 66, '#232a68', 0.5, 0.18, false);
    const mist = g.createLinearGradient(0, NY_WATER - 170, 0, NY_WATER); mist.addColorStop(0, 'rgba(150,110,200,0)'); mist.addColorStop(1, 'rgba(190,120,190,0.34)');
    g.fillStyle = mist; g.fillRect(x0, NY_WATER - 170, w, 170);
    row(1913, 26, 130, 42, 84, '#131843', 1, 0.34, true);
    this.tower(g);
    // strings of festival lights swung from the tower to the rooftops
    for (const s of [-1, 1]) for (const [ax, ay, bx, by, sag] of [[800 + s * 80, 344, 800 + s * 470, NY_WATER - 70, 60], [800 + s * 66, 440, 800 + s * 300, NY_WATER - 34, 40]]) {
      g.strokeStyle = 'rgba(10,12,40,0.7)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by); g.stroke();
      for (let i = 1; i < 15; i++) { const t = i / 15, q = 1 - t, px = q * q * ax + 2 * q * t * (ax + bx) / 2 + t * t * bx, py = q * q * ay + 2 * q * t * ((ay + by) / 2 + sag) + t * t * by; Glow.draw(g, NY_COLS[i % NY_COLS.length], px, py + 3, 9, 0.75); g.fillStyle = '#fff8e2'; g.beginPath(); g.arc(px, py + 3, 1.7, 0, TAU); g.fill(); }
    }
    // the lake: the city's lights stretched into long ripples
    const lake = g.createLinearGradient(0, NY_WATER, 0, y1); lake.addColorStop(0, '#3b2f6e'); lake.addColorStop(0.25, '#171b4a'); lake.addColorStop(1, '#070a20');
    g.fillStyle = lake; g.fillRect(x0, NY_WATER, w, y1 - NY_WATER);
    g.save(); g.globalCompositeOperation = 'lighter';
    const L = mulberry32(5150);
    for (let i = 0; i < 250; i++) {
      const near = i < 70, px = near ? 800 + (L() - 0.5) * 130 : -500 + L() * 2600, d = Math.pow(L(), 1.5), py = NY_WATER + 4 + d * 230, lw = (near ? 20 : 12) + d * 40 * L();
      const col = near ? '#ffcf7a' : pick2(L, ['#ffcf7a', '#ff9f8a', '#9fb0ff']);
      if (px < x0 - 40 || px > x1 + 40) continue;
      g.globalAlpha = (near ? 0.34 : 0.17) * (1 - d * 0.8); g.fillStyle = col; g.beginPath(); g.ellipse(px, py, lw, 1.2 + d * 1.8, 0, 0, TAU); g.fill();
    }
    g.restore(); g.globalAlpha = 1;
    return true;
    function pick2(R, a) { return a[Math.floor(R() * a.length)]; }
  },
  // the live layer behind the islands: hands, fireworks and their reflection on the lake
  live(c, show, view, mins, sec) {
    this.hands(c, mins, { sec });
    show.draw(c);
    c.save(); c.beginPath(); c.rect(view.x0, NY_WATER, view.w, view.y0 + view.h - NY_WATER); c.clip();
    c.translate(0, NY_WATER * 1.5); c.scale(1, -0.5); show.draw(c, 0.22, true); c.restore();
  },
};

/* -------------------------------------------------------- Midnight Rush
   Sixty seconds under the clock. Every foe defeated is a point, ring-outs are
   worth two, and everything counts double in the last ten seconds. Firework
   strikes (telegraphed) hit friend and foe alike. */
const MIDNIGHT = { secs: 60, stars: [8, 15, 24], hatStars: 3 };
function buildMidnightRush() {
  const d = clamp(0.2 + Object.keys(Save.data.stars || {}).length / 90 * 0.7, 0.2, 0.8);   // keeps pace with the player's campaign progress
  const foe = () => {
    const r = Math.random();
    return { type: r < 0.66 ? 'grunt' : r < 0.9 ? 'caster' : 'brute', element: pick(['light', 'fire', 'arcane', 'lightning', 'none', 'none']), d, hpMul: r < 0.66 ? 0.55 : 0.6, hat: Math.random() < 0.6 ? pick(['party', 'party', 'nyglasses']) : null };
  };
  return {
    ny: true, i: 0, mode: 'midnight', twist: 'none', n: MIDNIGHT.secs, d, realm: NEWYEAR_REALM, waves: [], boss: false,
    arena: { name: 'Festival Square', isl: [[800, 720, 700], [330, 600, 260], [1270, 600, 260], [800, 500, 240]] },
    trickle: { cap: 4, every: 1.5, spec: foe },
  };
}

/* --------------------------------------------------------- cinematics
   Both are drawn on one full-screen canvas and share the letterbox, captions,
   SKIP button and clean-up. `run(t, S)` paints a frame; `cues` fire once. */
const NYCine = (() => {
  let busy = false;
  function play({ len, color, cues, paint, done, setup }) {
    if (busy) return;
    busy = true;
    const el = document.createElement('div');
    el.id = 'cine'; el.className = 'ny'; el.style.setProperty('--cc', color); el.style.setProperty('--ca', color);
    el.innerHTML = `<canvas></canvas><i class="cb top"></i><i class="cb bot"></i><div class="cine-cap"><small></small><b></b></div>
      <div class="ttl"><h1></h1><p></p></div><button class="btn small cine-skip" type="button"><b>SKIP</b></button>`;
    document.body.appendChild(el);
    const stage = document.getElementById('stage'); stage.style.visibility = 'hidden';
    const cv = el.querySelector('canvas'), g = cv.getContext('2d'), cap = el.querySelector('.cine-cap'), ttl = el.querySelector('.ttl');
    const S = { g, show: new FireworkShow(), w: 0, h: 0, k: 1, view: null, land: null, flash: 0, shake: 0 };
    const size = () => {
      const dpr = Math.min(innerWidth * innerHeight > 1.6e6 ? 1.25 : 2, devicePixelRatio || 1);
      cv.width = S.w = Math.round(innerWidth * dpr); cv.height = S.h = Math.round(innerHeight * dpr);
      S.portrait = innerHeight > innerWidth;
      // cover the screen; the clock tower always stays in frame
      const k = S.k = Math.max(S.w / W, S.h / H), vw = S.w / k, vh = S.h / k;
      S.view = { x0: (W - vw) / 2, y0: (H - vh) / 2, w: vw, h: vh };
      const q = S.q = Math.min(1.6, k * 1.15), pad = 60;
      S.pad = { x0: S.view.x0 - pad, y0: S.view.y0 - 440, w: vw + pad * 2, h: vh + 440 + pad };   // extra sky above, for the camera to tilt into
      const L = document.createElement('canvas'); L.width = Math.ceil(S.pad.w * q); L.height = Math.ceil(S.pad.h * q);
      const lc = L.getContext('2d'); lc.setTransform(q, 0, 0, q, -S.pad.x0 * q, -S.pad.y0 * q);
      NewYearArt.backdrop(lc, NEWYEAR_REALM, S.pad.x0, S.pad.x0 + S.pad.w, S.pad.y0, S.pad.y0 + S.pad.h);
      S.land = L;
    };
    size(); addEventListener('resize', size);
    // camera: world point (cx, cy) at the screen's centre, zoom z
    S.cam = (cx, cy, z) => {
      const vw = S.view.w / z, vh = S.view.h / z;
      cx = clamp(cx, S.pad.x0 + vw / 2, S.pad.x0 + S.pad.w - vw / 2); cy = clamp(cy, S.pad.y0 + vh / 2, S.pad.y0 + S.pad.h - vh / 2);
      const kk = S.k * z, sx = rand(-1, 1) * S.shake * S.k, sy = rand(-1, 1) * S.shake * S.k;
      g.setTransform(kk, 0, 0, kk, S.w / 2 - cx * kk + sx, S.h / 2 - cy * kk + sy);
      g.drawImage(S.land, S.pad.x0, S.pad.y0, S.pad.w, S.pad.h);
    };
    S.screen = () => g.setTransform(1, 0, 0, 1, 0, 0);
    S.caption = (kick, text) => {
      cap.classList.remove('in'); if (!text) return;
      setTimeout(() => { cap.querySelector('small').textContent = kick; cap.querySelector('b').textContent = text; cap.classList.add('in'); }, 160);
    };
    S.title = (h, p) => { cap.classList.remove('in'); ttl.querySelector('h1').textContent = h; ttl.querySelector('p').textContent = p; requestAnimationFrame(() => ttl.classList.add('in')); };
    setup && setup(S);
    const queue = cues.slice().sort((a, b) => a[0] - b[0]);
    let t = 0, last = 0, raf = 0, over = false;
    const end = () => {
      if (over) return; over = true; cancelAnimationFrame(raf); removeEventListener('resize', size);
      el.classList.add('out');
      done();
      setTimeout(() => { el.remove(); stage.style.visibility = ''; busy = false; }, 600);
    };
    el.querySelector('.cine-skip').onclick = () => { Sfx.click(); end(); };
    const frame = now => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now; t += dt;
      try {
        while (queue.length && queue[0][0] <= t) queue.shift()[1](S);
        S.show.update(dt); S.flash = Math.max(0, S.flash - dt * 1.5); S.shake = Math.max(0, S.shake - dt * 26);
        S.screen(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#04060e'; g.fillRect(0, 0, S.w, S.h);
        paint(t, S, dt);
        S.screen(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        if (S.flash > 0) { g.fillStyle = `rgba(255,246,222,${Math.min(0.8, S.flash)})`; g.fillRect(0, 0, S.w, S.h); }
      } catch (err) { console.error(err); end(); return; }   // a bad frame never traps the player here
      if (t >= len) { end(); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fade = (S, a) => { if (a > 0) { S.screen(); S.g.globalAlpha = 1; S.g.fillStyle = `rgba(4,6,14,${Math.min(1, a)})`; S.g.fillRect(0, 0, S.w, S.h); } };
  const vignette = (S, a) => {
    const g = S.g; S.screen();
    const v = g.createRadialGradient(S.w / 2, S.h * 0.48, Math.min(S.w, S.h) * 0.4, S.w / 2, S.h * 0.48, Math.max(S.w, S.h) * 0.72);
    v.addColorStop(0, 'rgba(4,6,14,0)'); v.addColorStop(1, `rgba(4,6,14,${a})`); g.fillStyle = v; g.fillRect(0, 0, S.w, S.h);
  };

  /* three fighters on a ledge, watching: silhouettes rim-lit by every burst */
  function crowd(S, t) {
    const g = S.g, li = S.show.light(), vw = S.view.w, x0 = 800 - Math.min(vw * 0.36, 520), by = S.view.y0 + S.view.h * 0.855;
    const fig = (x, s, look, o) => {
      const bob = Math.sin(t * 1.6 + x) * 1.2, body = '#080b20';
      const rim = li.a > 0.03 ? mixHex(body, li.col, Math.min(0.85, li.a)) : '#161c44';
      for (const [col, off] of [[rim, -2.6], [body, 0]]) {
        g.save(); g.translate(x - off * 0.9, by + off); g.scale(s, s);
        g.strokeStyle = col; g.fillStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
        g.lineWidth = 10; g.beginPath(); g.moveTo(-3, -34 + bob); g.lineTo(-10, -15); g.lineTo(-11, 0); g.moveTo(3, -34 + bob); g.lineTo(10, -16); g.lineTo(12, 0); g.stroke();
        g.lineWidth = 21; g.beginPath(); g.moveTo(0, -38 + bob); g.lineTo(1, -58 + bob); g.stroke();
        g.lineWidth = 8; const cheer = o.cheer ? S.cheer || 0 : 0, up = Math.sin(t * 9 + x) * 3 * cheer;
        g.beginPath(); g.moveTo(-9, -60 + bob); g.lineTo(-19 - cheer * 3, lerp(-44, -72, cheer) + bob); g.lineTo(-19 - cheer * 6, lerp(-28, -96, cheer) + bob + up);
        g.moveTo(10, -60 + bob); g.lineTo(20 + cheer * 3, lerp(-45, -74, cheer) + bob); g.lineTo(lerp(20, 28, cheer), lerp(-28, -98, cheer) + bob - up); g.stroke();
        g.save(); g.translate(1, -80 + bob); g.rotate(look); g.beginPath(); g.roundRect(-14, -15, 28, 29, 11); g.fill();
        if (o.hat) { g.beginPath(); g.moveTo(-11, -13); g.lineTo(2, -39); g.lineTo(12, -13); g.closePath(); g.fill(); }
        g.restore();
        if (o.cape) { const w = Math.sin(t * 2.2 + x) * 5; g.beginPath(); g.moveTo(-9, -66 + bob); g.quadraticCurveTo(-30 + w, -44, -36 + w * 1.6, -16); g.lineTo(-17 + w, -20); g.closePath(); g.fill(); }
        g.restore();
      }
    };
    // the ledge
    const lw = 250, lx = x0 + 96;
    g.fillStyle = li.a > 0.03 ? mixHex('#141a40', li.col, li.a * 0.5) : '#161c44';
    g.beginPath(); g.roundRect(lx - lw / 2, by - 4, lw, 12, 5); g.fill();
    g.fillStyle = '#080b20'; g.beginPath(); g.moveTo(lx - lw / 2, by); g.lineTo(lx + lw / 2, by); g.lineTo(lx + lw * 0.36, by + 44); g.lineTo(lx + lw * 0.12, by + 90); g.lineTo(lx - lw * 0.16, by + 78); g.lineTo(lx - lw * 0.4, by + 36); g.closePath(); g.fill();
    fig(lx - 66, 1.02, 0.24, { cape: true, cheer: true }); fig(lx + 2, 0.86, 0.3, { hat: true, cheer: true }); fig(lx + 64, 1.1, 0.2, { cheer: true });
  }

  /* ---------------- the countdown: first visit each January */
  function intro(year, done) {
    if (reduced()) { done(); return; }
    const T = 10.6;                               // midnight strikes here
    const cue = [], at = (t, fn) => cue.push([t, fn]);
    at(0.5, S => { Sfx.nyWind(); S.caption(`THE LAST NIGHT OF ${year - 1}`, 'Every island is looking up'); });
    at(4.1, S => S.caption('ONE MINUTE TO MIDNIGHT', 'Make it count'));
    for (let i = 0; i < 7; i++) at(3.7 + i * 0.5, () => Sfx.nyTick(i % 2));
    at(7.1, S => S.caption());
    for (let n = 3; n > 0; n--) at(T - n * 1.05, S => { S.num = n; S.numT = 0; S.shake = 5; Sfx.count(n); Sfx.nyTick(0); });
    at(T, S => { S.num = 0; S.flash = 0.8; S.shake = 14; S.struck = true; Sfx.count(0); Sfx.nyChime(0); });
    for (let i = 1; i < 6; i++) at(T + i * 1.15, () => Sfx.nyChime(i));
    // the barrage: first a fan from the rooftops, then waves that fill the sky
    const V = S => S.view, X = (S, u) => V(S).x0 + V(S).w * u, Y = (S, u) => Math.max(V(S).y0, 0) + 90 + u * 230;
    const shot = (t, u, v, o = {}) => at(t, S => {
      const x = X(S, u), y = Y(S, v);
      S.show.launch(lerp(800, x, 0.55) + rand(-40, 40), NY_WATER - 40, x, y, Object.assign({ dur: 0.75, onBurst: () => { Sfx.nyBoom(o.big ? 1 : 0.6); if (o.type === 'crackle' || o.type === 'willow') Sfx.nyCrackle(); } }, o));
      if (!o.quiet) Sfx.nyRise();
    });
    [[0.08, 0.7], [0.92, 0.7], [0.22, 0.35], [0.78, 0.35], [0.36, 0.1], [0.64, 0.1]].forEach(([u, v], i) => shot(T + 0.15 + Math.floor(i / 2) * 0.22, u, v, { type: i < 2 ? 'palm' : i < 4 ? 'peony' : 'chrys', size: 150, color: NY_COLS[i % 3], quiet: i % 2 > 0 }));
    // the year, written in sparks
    at(T + 2.1, S => {
      const w = Math.min(V(S).w * 0.8, 780), pts = nyTextPoints(String(year), Math.round(w), S.portrait ? 6 : 8), y = -72;
      for (const [dx, d] of [[-0.3, 0], [0.3, 0.08], [0, 0.04]]) S.show.launch(800 + dx * w, NY_WATER - 40, 800 + dx * w * 0.7, y, { dur: 0.7, delay: d, type: 'ring', size: 60, color: '#fff1c4' });
      S.yearAt = { pts, y, wait: 0.72 }; Sfx.nyRise();
    });
    [[0.1, 0.2, 'willow'], [0.9, 0.24, 'willow'], [0.2, 0.9, 'crackle'], [0.8, 0.86, 'crackle'], [0.06, 0.6, 'double'], [0.94, 0.6, 'double']].forEach(([u, v, type], i) => shot(T + 3.4 + i * 0.3, u, v, { type, size: type === 'willow' ? 190 : 120, quiet: i % 2 > 0 }));
    at(T + 5.7, S => { S.title('HAPPY NEW YEAR', String(year)); Sfx.unlock(); S.dim = 0; });
    for (let i = 0; i < 15; i++) shot(T + 5.3 + i * 0.26, (i * 0.618 + 0.13) % 1, (i * 0.37) % 1, { size: rand(110, 170), type: NY_SHOW[i % NY_SHOW.length], big: i % 4 === 0, quiet: i % 3 > 0 });
    const len = T + 10.4;
    play({
      len, color: '#ffd98a', cues: cue, done,
      paint(t, S, dt) {
        const g = S.g, C = NY_CLOCK;
        // shot 1: the whole city, pushing in slowly. shot 2: the clock face. shot 3: closing on twelve, then the sky opens
        let cx = 800, cy = 450, z = 1, mins, sec, tilt = 0;
        if (t < 3.6) { const u = easeInOut(t / 3.6); z = lerp(1, 1.22, u); cy = lerp(150, 400, u); mins = -1.05; sec = -3 + Math.floor(t * 2) - 60; }
        else if (t < T) {
          const u = (t - 3.6) / (T - 3.6), zoom = S.portrait ? 1.9 : 3.3; z = lerp(zoom, zoom * 1.35, easeInOut(u)); cy = C.y; cx = lerp(824, 800, easeOut(u));
          const tick = Math.floor((t - 3.6) / 0.5) * 0.5 / (T - 3.6), snap = Math.min(1, ((t - 3.6) % 0.5) / 0.09), s0 = tick * 60, s1 = Math.min(60, s0 + 60 * 0.5 / (T - 3.6)), s = lerp(s0, s1, easeOutBack(snap));
          mins = -(60 - s) / 60 * 1; sec = s;
        } else { const u = Math.min(1, (t - T) / 1.5); z = lerp(S.portrait ? 1.7 : 2.4, 1, easeOut(u)); mins = (t - T) / 60; sec = (t - T);
          // the camera tilts up to read the year, then settles back on the city for the title
          tilt = easeInOut(clamp((t - T - 1.4) / 1.1, 0, 1)) * (1 - easeInOut(clamp((t - T - 4.6) / 1.1, 0, 1))); cy = lerp(C.y, 450, easeOut(u)) - tilt * 300; }
        S.cheer = t > T + 0.3 ? Math.min(1, (t - T - 0.3) / 0.4) : 0;
        S.cam(cx, cy, z);
        NewYearArt.hands(g, mins, { sec });
        if (S.yearAt) { S.yearAt.wait -= dt; if (S.yearAt.wait <= 0) { const Y0 = S.yearAt; S.yearAt = null; S.show.burst(800, Y0.y, { type: 'shape', pts: Y0.pts, color: '#ffd98a', size: 170, life: 3, lw: 1.25 }); Sfx.nyBoom(1.2); Sfx.nyCrackle(); S.shake = 9; } }
        // paper lanterns drift up all night
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 18; i++) {
          const p = (i * 0.618034 + t * (0.016 + (i % 4) * 0.004)) % 1, lx = S.view.x0 + ((i * 0.377) % 1) * S.view.w + Math.sin(t * 0.5 + i) * 12, ly = lerp(NY_WATER + 30, 60, p), q = 5 + (i % 3) * 2.4;
          Glow.draw(g, '#ff9f4a', lx, ly, q * 4, 0.5 * (1 - p)); g.globalAlpha = 0.9 * (1 - p); g.fillStyle = '#ffd08a'; g.beginPath(); g.roundRect(lx - q * 0.5, ly - q * 0.7, q, q * 1.35, q * 0.4); g.fill();
        }
        g.globalAlpha = 1;
        S.show.draw(g);
        g.save(); g.beginPath(); g.rect(S.view.x0 - 60, NY_WATER, S.view.w + 120, 600); g.clip(); g.translate(0, NY_WATER * 1.5); g.scale(1, -0.5); S.show.draw(g, 0.32, true); g.restore();
        const li = S.show.light(); if (li.a > 0.02) { S.screen(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = li.a * 0.1; g.fillStyle = li.col; g.fillRect(0, 0, S.w, S.h); g.globalAlpha = 1; S.cam0 = 1; }
        g.globalCompositeOperation = 'source-over';
        if (t < 3.6 || t > T) { const kk = S.k * z; g.setTransform(kk, 0, 0, kk, S.w / 2 - 800 * kk, S.h / 2 - (450 + (z - 1) * 330 - tilt * 300) * kk); crowd(S, t); }
        vignette(S, t < T ? 0.85 : 0.55);
        // the giant numerals, with a clock hand sweeping round each
        if (S.num) {
          S.numT += dt; const u = Math.min(1, S.numT / 1.05), pop = easeOutBack(Math.min(1, u * 5)), a = u > 0.78 ? 1 - (u - 0.78) / 0.22 : 1, fs = Math.min(S.w, S.h) * 0.56 * lerp(1.6, 1, pop), mx = S.w / 2, my = S.h * 0.5, R = Math.min(S.w, S.h) * 0.36;
          g.globalAlpha = a; g.fillStyle = 'rgba(4,6,14,0.38)'; g.fillRect(0, 0, S.w, S.h);
          g.strokeStyle = 'rgba(255,217,138,0.25)'; g.lineWidth = R * 0.03; g.beginPath(); g.arc(mx, my, R, 0, TAU); g.stroke();
          g.strokeStyle = '#ffd98a'; g.lineCap = 'round'; g.beginPath(); g.arc(mx, my, R, -Math.PI / 2, -Math.PI / 2 + TAU * u); g.stroke();
          g.font = `900 ${fs}px Rubik, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.shadowColor = 'rgba(255,190,90,0.75)'; g.shadowBlur = fs * 0.12; g.fillStyle = '#fffaf0'; g.fillText(String(S.num), mx, my + fs * 0.05); g.shadowBlur = 0; g.globalAlpha = 1;
        }
        if (S.dim != null) { S.dim = Math.min(1, S.dim + dt); const gr = g.createLinearGradient(0, S.h * 0.22, 0, S.h * 0.78); gr.addColorStop(0, 'rgba(4,6,14,0)'); gr.addColorStop(0.5, `rgba(4,6,14,${S.dim * 0.62})`); gr.addColorStop(1, 'rgba(4,6,14,0)'); g.fillStyle = gr; g.fillRect(0, S.h * 0.22, S.w, S.h * 0.56); }
        // black at the start, a breath of black on the cut to the clock, black at the end
        fade(S, Math.max(1 - t / 1.3, 1 - Math.abs(t - 3.6) / 0.28, (t - (len - 0.9)) / 0.9));
      },
    });
  }

  /* ---------------- the twelfth hour: the Firework element is yours */
  function unlock(done, bought) {
    if (reduced()) { done(); return; }
    const cue = [], T = 3.2, E = ELEMENT_BY_ID.firework;
    for (let i = 0; i < 12; i++) cue.push([0.5 + i * 0.2 - i * i * 0.004, S => { S.hour = i + 1; S.hourT = 0; Sfx.nyTick(i % 2); }]);
    cue.push([0.3, S => (bought ? S.caption('FROM THE SPARK SHOP', 'The sky is yours') : S.caption('TWELVE RESOLUTIONS', 'Every one of them kept'))]);
    cue.push([T - 0.25, S => S.caption()]);
    cue.push([T, S => {
      S.flash = 0.75; S.shake = 14; S.open = 0; Sfx.nyChime(0); Sfx.nyBoom(1.3); Sfx.nyCrackle();
      const s = S.emR = Math.min(S.view.w * 0.32, 210);
      S.show.burst(800, 400, { type: 'chrys', size: s * 1.9, color: '#ffd15c', life: 2.4 });
      S.show.burst(800, 400, { type: 'ring', size: s * 1.4, color: '#ff5f8f' }); S.show.burst(800, 400, { type: 'double', size: s * 1.1, color: '#6fd3ff', color2: '#ffffff' });
    }]);
    cue.push([T + 0.7, S => { S.title('FIREWORK', 'NEW ELEMENT UNLOCKED'); Sfx.unlock(); }]);
    for (let i = 0; i < 12; i++) cue.push([T + 0.9 + i * 0.27, S => { const x = S.view.x0 + S.view.w * ((i * 0.618 + 0.1) % 1), y = Math.max(S.view.y0, 0) + 100 + ((i * 0.41) % 1) * 260; S.show.launch(x, NY_WATER, x, y, { dur: 0.6, size: rand(100, 150), onBurst: () => Sfx.nyBoom(0.5) }); }]);
    const len = T + 5.4;
    const emblem = new Path2D('M12 9.6a2.4 2.4 0 1 0 0 4.8a2.4 2.4 0 1 0 0-4.8zM12 7.7L10.55 3.85A1.45 1.45 0 0 1 13.45 3.85zM15.04 8.96L15.68 6.63A1.2 1.2 0 0 1 17.37 8.32zM16.3 12L20.15 10.55A1.45 1.45 0 0 1 20.15 13.45zM15.04 15.04L17.37 15.68A1.2 1.2 0 0 1 15.68 17.37zM12 16.3L13.45 20.15A1.45 1.45 0 0 1 10.55 20.15zM8.96 15.04L8.32 17.37A1.2 1.2 0 0 1 6.63 15.68zM7.7 12L3.85 13.45A1.45 1.45 0 0 1 3.85 10.55zM8.96 8.96L6.63 8.32A1.2 1.2 0 0 1 8.32 6.63z');
    play({
      len, color: E.color, cues: cue, done,
      paint(t, S, dt) {
        const g = S.g, R = Math.min(S.view.w * 0.32, 215), cx = 800, cy = 400;
        // only the spire and open sky behind the emblem, so nothing competes with it
        S.cam(800, lerp(20, -20, clamp(t / len, 0, 1)), 1);
        g.setTransform(S.k, 0, 0, S.k, S.w / 2 - 800 * S.k, S.h / 2 - 430 * S.k);
        g.fillStyle = `rgba(4,6,18,${S.open == null ? 0.7 : Math.max(0.2, 0.7 - S.open)})`; g.fillRect(S.pad.x0, S.pad.y0, S.pad.w, S.pad.h + 200);
        if (S.open == null) {
          // twelve marks light up around the dial while the hand sweeps home
          S.hourT = (S.hourT || 0) + dt; const h = S.hour || 0, pull = t > T - 0.45 ? easeInOut((t - T + 0.45) / 0.45) : 0, rr = R * (1 - pull * 0.85);
          g.strokeStyle = 'rgba(255,217,138,0.28)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.stroke();
          for (let i = 1; i <= 12; i++) {
            const a = i / 12 * TAU, on = i <= h, px = cx + Math.sin(a) * rr, py = cy - Math.cos(a) * rr, col = NY_COLS[i % NY_COLS.length], p = i === h ? 1 + Math.max(0, 1 - S.hourT * 5) : 1;
            if (on) { g.globalCompositeOperation = 'lighter'; Glow.draw(g, col, px, py, 44 * p, 0.8); g.globalCompositeOperation = 'source-over'; }
            g.fillStyle = on ? '#fffaf0' : 'rgba(255,255,255,0.22)'; g.beginPath(); g.arc(px, py, (i % 3 ? 7 : 10) * p, 0, TAU); g.fill();
          }
          NewYearArt.hands(g, h * 60 - 0.0001, { at: { x: cx, y: cy, r: rr * 0.86 }, color: '#ffe9b8' });
        } else {
          S.open += dt; S.show.draw(g);
          const pop = easeOutBack(Math.min(1, S.open / 0.4)), lift = easeInOut(clamp((S.open - 0.5) / 0.6, 0, 1)), s = R * 0.036 * pop * lerp(1.15, 0.8, lift), ey = cy - lift * (S.portrait ? 120 : 118);
          g.globalCompositeOperation = 'lighter'; Glow.draw(g, E.color, cx, ey, R * 1.35 * pop, 0.75);
          g.save(); g.translate(cx, ey); g.rotate(Math.sin(S.open * 0.8) * 0.06); for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); g.fillStyle = `rgba(255,225,150,${0.1 + 0.05 * Math.sin(S.open * 4 + i)})`; g.beginPath(); g.moveTo(0, 0); g.lineTo(-14, -R * 1.5); g.lineTo(14, -R * 1.5); g.closePath(); g.fill(); } g.restore();
          g.globalCompositeOperation = 'source-over';
          g.save(); g.translate(cx, ey); g.scale(s, s); g.translate(-12, -12); g.fillStyle = '#fffaf0'; g.fill(emblem); g.restore();
        }
        vignette(S, 0.7);
        if (S.open > 0.5) { g.globalAlpha = Math.min(0.45, (S.open - 0.5) * 0.6); const gr = g.createLinearGradient(0, S.h * 0.38, 0, S.h * 0.8); gr.addColorStop(0, 'rgba(4,6,14,0)'); gr.addColorStop(0.4, 'rgba(4,6,14,1)'); gr.addColorStop(1, 'rgba(4,6,14,0)'); g.fillStyle = gr; g.fillRect(0, S.h * 0.38, S.w, S.h * 0.42); g.globalAlpha = 1; }
        fade(S, Math.max(1 - t / 0.5, (t - (len - 0.6)) / 0.6));
      },
    });
  }
  return { intro, unlock, get busy() { return busy; } };
})();

/* --------------------------------------------------------- Spark Shop stage
   The shop's front window: a market stall by the lake with the selected item on show.
   `get()` returns { kind, id, colour, hat, accent }. Returns { cheer() } for a purchase. */
function sparkStage(cv, get) {
  const c = cv.getContext('2d'), show = new FireworkShow(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, d = 1, bg = null, last = 0, t = 0, wait = 0.4, shot = 0, key = '', pop = 0, gen = Redraw.gen;
  const K = 0.42;
  const size = () => {
    w = cv.clientWidth || 400; h = cv.clientHeight || 240; d = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    bg = document.createElement('canvas'); bg.width = cv.width; bg.height = cv.height;
    const g = bg.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#070b26'); sky.addColorStop(0.6, '#1f2560'); sky.addColorStop(1, '#5a4390'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const rng = mulberry32(77); g.fillStyle = '#fff';
    for (let i = 0; i < 60; i++) { g.globalAlpha = 0.2 + rng() * 0.5; g.fillRect(rng() * w, rng() * h * 0.6, 1.3, 1.3); } g.globalAlpha = 1;
    aw.n = Math.max(9, Math.round(w / 34)) | 1; aw.h = clamp(h * 0.1, 14, 34); aw.low = aw.h * 0.72 + w / aw.n / 2 + 12;
    const fl = h * 0.86;
    for (let i = 0; i * 34 < w + 34; i++) {   // rooftops across the water
      const bh = 24 + rng() * h * 0.2, bx = i * 34 - 6; g.fillStyle = '#141a45'; g.fillRect(bx, fl - bh, 32, bh); if (rng() > 0.5) { g.beginPath(); g.moveTo(bx - 2, fl - bh); g.lineTo(bx + 16, fl - bh - 14); g.lineTo(bx + 34, fl - bh); g.fill(); }
      g.fillStyle = '#ffcf7a'; for (let k = 0; k < 5; k++) if (rng() > 0.45) { g.globalAlpha = 0.35 + rng() * 0.5; g.fillRect(bx + 6 + (k % 3) * 8, fl - bh + 8 + Math.floor(k / 3) * 11, 3.5, 5); } g.globalAlpha = 1;
    }
    g.fillStyle = '#231b46'; g.fillRect(0, fl, w, h - fl); g.fillStyle = '#ffd15c'; g.globalAlpha = 0.5; g.fillRect(0, fl, w, 1.5); g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.05)'; for (let i = 0; i < 9; i++) g.fillRect(i / 9 * w, fl + 2, 1.5, h);
  };
  const aw = { n: 7, h: 20, low: 40 };   // the awning's size; everything on show stays below `low`
  // the stall's roof: a scalloped awning with a string of bulbs, over everything on show
  const awning = () => {
    const n = aw.n, sw = w / n, ah = aw.h;
    c.fillStyle = 'rgba(4,6,20,0.35)'; c.fillRect(0, 0, w, ah + 9);
    for (let i = 0; i < n; i++) {
      c.fillStyle = i % 2 ? '#fff1d0' : '#d8405f'; c.beginPath(); c.moveTo(i * sw, 0); c.lineTo((i + 1) * sw + 0.5, 0); c.lineTo((i + 1) * sw + 0.5, ah * 0.72); c.arc((i + 0.5) * sw, ah * 0.72, sw / 2, 0, Math.PI); c.closePath(); c.fill();
    }
    const sg = c.createLinearGradient(0, 0, 0, ah * 1.4); sg.addColorStop(0, 'rgba(8,8,32,0.45)'); sg.addColorStop(0.6, 'rgba(8,8,32,0)'); c.fillStyle = sg; c.fillRect(0, 0, w, ah * 1.4);
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * sw, y = ah * 0.72 + sw / 2 + 7, on = still ? 1 : 0.55 + 0.45 * Math.sin(t * 2.4 + i * 1.6), col = NY_COLS[i % NY_COLS.length];
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, col, x, y, 16, 0.75 * on); c.globalCompositeOperation = 'source-over'; c.fillStyle = mixHex(col, '#ffffff', 0.5 * on); c.beginPath(); c.arc(x, y, 3.1, 0, TAU); c.fill();
    }
  };
  const gem = (x, y, r) => {
    c.save(); c.translate(x, y); c.scale(r, r);
    for (const [col, p] of [['#59d8f0', [-1, -0.3, -0.5, -0.8, 0.5, -0.8, 1, -0.3, 0, 1]], ['#a5f3ff', [-0.5, -0.8, 0.5, -0.8, 0.34, -0.3, -0.34, -0.3]], ['#2fa9cf', [0.34, -0.3, 1, -0.3, 0, 1]], ['#7fe9fa', [-0.34, -0.3, 0.34, -0.3, 0, 1]]]) { c.fillStyle = col; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); }
    c.restore();
  };
  const frame = now => {
    if (!cv.isConnected) return;
    requestAnimationFrame(frame);
    if (cv.offsetParent === null) return;
    if (gen !== Redraw.gen || Math.abs(cv.clientWidth - w) > 1 || Math.abs(cv.clientHeight - h) > 1) { gen = Redraw.gen; size(); }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now; if (!still) t += dt;
    const o = get(), k2 = o.kind + o.id; if (k2 !== key) { key = k2; pop = 0; shot = 0.3; } pop = Math.min(1, pop + dt * 4.5);
    const fl = h * 0.9, cx = w / 2, el = o.kind === 'element' ? ELEMENT_BY_ID[o.id] : null, s = Math.min(w / 120, (fl - aw.low) / 152);
    if (!still) { wait -= dt; if (wait <= 0) { wait = rand(1.1, 2.4); const x = w / K * (Math.random() < 0.5 ? rand(0.06, 0.28) : rand(0.72, 0.94)); show.launch(x, fl / K, x + rand(-20, 20), h / K * rand(0.28, 0.5), { dur: 0.8, size: rand(50, 85), dense: 0.6, soft: true }); } }
    if (o.id === 'firework' && !still) { shot -= dt; if (shot <= 0) { shot = 0.85; const x = cx / K + rand(-1, 1) * w / K * 0.3; show.launch(cx / K + 34 * s, (fl - 62 * s) / K, x, h / K * rand(0.26, 0.42), { dur: 0.42, size: rand(70, 115), dense: 0.9 }); } }
    show.update(dt);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(bg, 0, 0);
    c.setTransform(d * K, 0, 0, d * K, 0, 0); show.draw(c, 0.9);
    c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    const acc = el ? el.color : o.glow || '#ffd15c', q = easeOutBack(pop);
    // a lit round plinth
    c.globalCompositeOperation = 'lighter'; Glow.draw(c, acc, cx, fl - 46 * s, 105 * s, 0.4); c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#120f2c'; c.beginPath(); c.ellipse(cx, fl + 5, 58 * s, 10 * s, 0, 0, TAU); c.fill();
    c.fillStyle = '#3a2f68'; c.beginPath(); c.ellipse(cx, fl + 1, 56 * s, 9 * s, 0, 0, TAU); c.fill(); c.strokeStyle = acc; c.lineWidth = 1.6; c.stroke();
    if (o.kind === 'boost') { c.save(); c.translate(cx, fl - 56 * s + Math.sin(t * 1.8) * 3 * s); c.scale(q, q); Cosmetics.drawItem(c, o.id, 0, 0, 44 * s, t); c.restore(); }
    else if (o.kind === 'cache') { for (const [x, y, r, a] of [[-26, 18, 15, -0.3], [27, 19, 14, 0.35], [0, 0, 25, 0]]) { c.save(); c.translate(cx + x * s, fl - (44 - y) * s + Math.sin(t * 1.8 + x) * 2.5 * s); c.rotate(a + Math.sin(t + x) * 0.05); gem(0, 0, r * s * q); c.restore(); } }
    else { c.save(); c.translate(cx, fl); c.scale(0.92 + 0.08 * q, 0.92 + 0.08 * q); Cosmetics.drawMannequin(c, 0, 0, s, o.colour, o.hat, t, el ? el.color : o.accent); c.restore(); }
    if (o.id === 'glitch' && !still) {
      // its own artwork breaks: slices of the picture slip sideways and pixels fall out
      const beat = Math.floor(t * 9), g = mulberry32(beat * 31 + 5), hit = g() > 0.45;
      if (hit) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < 4; i++) { const sy = (fl - 112 * s + g() * 108 * s) * d, sh = (3 + g() * 11) * s * d, x0 = Math.max(0, (cx - 50 * s) * d), sw = Math.min(cv.width - x0, 100 * s * d); if (sy < 0) continue; c.drawImage(cv, x0, sy, sw, sh, x0 + (g() - 0.5) * 26 * s * d, sy, sw, sh); } c.restore(); }
      for (let i = 0; i < 9; i++) { const a = g() * TAU, r = (34 + g() * 30) * s, z = (3 + g() * 7) * s; c.globalAlpha = 0.5 + g() * 0.5; c.fillStyle = ['#ff4fd8', '#4ff0ff', '#ffffff'][i % 3]; c.fillRect(cx + Math.cos(a) * r, fl - 56 * s + Math.sin(a) * r * 0.95, z * (1 + g() * 2), z * 0.6); } c.globalAlpha = 1;
    }
    awning();
  };
  size();
  if (still) { for (const u of [0.14, 0.85]) show.burst(w / K * u, h / K * 0.36, { size: 80 }); show.update(0.4); show.update = () => {}; }
  requestAnimationFrame(frame);
  return { cheer() { if (still) return; for (let i = 0; i < 6; i++) show.launch(w / K * (0.2 + i * 0.12), h / K, w / K * (0.1 + i * 0.16), h / K * rand(0.28, 0.5), { dur: 0.4, delay: i * 0.07, size: rand(80, 120), onBurst: i % 2 ? null : () => Sfx.nyBoom(0.4) }); } };
}
