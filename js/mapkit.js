'use strict';
/* =========================================================================
   Map kit: the pieces a modded map is built from, shared by the map maker
   and the game.
     PROPS     scenery that stands on an island's top (drawn behind fighters)
     GADGETS   jump pads, healing springs and spike strips (they do things)
     GRADES    a colour grade over the whole scene
     PALETTES  island colour sets
     MapGuard  checks a layout for banned shapes (see below)
   Everything is placed on islands: there is no free drawing, no text on the
   map and no image upload, so the only way to "draw" is with the islands
   themselves, and MapGuard looks at exactly that.
   ========================================================================= */

const MapKit = (() => {
  const wood = (g, x, y, w, h, r = 3) => {
    const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#a8744a'); gr.addColorStop(1, '#6f4526');
    g.fillStyle = gr; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
  };
  const stone = (g, x, y, w, h) => { const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#d7d3c8'); gr.addColorStop(1, '#8d877b'); return gr; };
  const leafy = (g, pts, base, hi, lo) => {
    g.fillStyle = lo; for (const [x, y, r] of pts) { g.beginPath(); g.arc(x + r * 0.15, y + r * 0.2, r, 0, TAU); g.fill(); }
    g.fillStyle = base; for (const [x, y, r] of pts) { g.beginPath(); g.arc(x, y, r * 0.94, 0, TAU); g.fill(); }
    g.fillStyle = hi; for (const [x, y, r] of pts) { g.beginPath(); g.arc(x - r * 0.3, y - r * 0.32, r * 0.5, 0, TAU); g.fill(); }
  };
  const flame = (g, x, y, h, t, seed) => {
    const f = Math.sin(t * 17 + seed) * 0.12 + Math.sin(t * 29 + seed * 2) * 0.08;
    g.globalCompositeOperation = 'lighter'; Glow.draw(g, '#ffb347', x, y - h * 0.4, h * 1.6, 0.55); g.globalCompositeOperation = 'source-over';
    for (const [k, col] of [[1, '#ff6a2a'], [0.7, '#ffb347'], [0.4, '#fff3b0']]) {
      const hh = h * k, ww = h * 0.42 * k;
      g.fillStyle = col; g.beginPath(); g.moveTo(x - ww, y);
      g.quadraticCurveTo(x - ww * 1.1, y - hh * 0.6, x + f * h, y - hh);
      g.quadraticCurveTo(x + ww * 1.1, y - hh * 0.6, x + ww, y); g.closePath(); g.fill();
    }
  };

  // every prop draws with its foot at (0, 0), facing right; s is its scale and a the map's accent colour
  const PROPS = {
    pine: { name: 'Pine', draw(g, s) {
      wood(g, -6, -30, 12, 32);
      const tiers = [[0, 92, 70], [-42, 74, 62], [-80, 54, 56]];
      for (const [y, w, h] of tiers) {
        g.fillStyle = '#24563b'; g.beginPath(); g.moveTo(-w / 2, y - 24); g.lineTo(0, y - 24 - h); g.lineTo(w / 2, y - 24); g.closePath(); g.fill();
        g.fillStyle = '#3f8a5e'; g.beginPath(); g.moveTo(-w / 2, y - 24); g.lineTo(0, y - 24 - h); g.lineTo(w * 0.06, y - 24); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(-w / 2, y - 26, w, 3);
      }
    } },
    oak: { name: 'Tree', draw(g) {
      g.fillStyle = '#6f4526'; g.beginPath(); g.moveTo(-10, 0); g.lineTo(-6, -64); g.lineTo(6, -64); g.lineTo(10, 0); g.fill();
      g.fillStyle = '#a8744a'; g.fillRect(-6, -60, 4, 58);
      leafy(g, [[0, -112, 44], [-38, -86, 34], [38, -84, 36], [-14, -70, 32], [18, -66, 30]], '#4f9a4c', '#6cbf5f', '#3c7a3b');
    } },
    bush: { name: 'Bush', draw(g, s, a) {
      leafy(g, [[-22, -20, 22], [16, -22, 24], [-2, -34, 24]], '#4f9a4c', '#6cbf5f', '#3c7a3b');
      g.fillStyle = a; for (const [x, y] of [[-20, -26], [10, -36], [22, -16], [-4, -14]]) { g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); }
    } },
    flowers: { name: 'Flowers', draw(g, s, a) {
      const heads = [[-26, 26, a], [-12, 38, '#ffd23f'], [2, 30, '#ffffff'], [16, 42, a], [28, 24, '#9b7bff']];
      g.strokeStyle = '#4f9a4c'; g.lineWidth = 2.5;
      for (const [x, h] of heads) { g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x - 4, -h / 2, x, -h); g.stroke(); }
      for (const [x, h, c] of heads) {
        g.fillStyle = c; for (let k = 0; k < 5; k++) { const q = k / 5 * TAU; g.beginPath(); g.arc(x + Math.cos(q) * 4.5, -h + Math.sin(q) * 4.5, 3.6, 0, TAU); g.fill(); }
        g.fillStyle = '#ffcc33'; g.beginPath(); g.arc(x, -h, 2.6, 0, TAU); g.fill();
      }
    } },
    grass: { name: 'Grass', live: true, draw(g, s, a, t, seed) {
      const sway = Math.sin(t * 1.6 + seed) * 4;
      for (let k = 0; k < 9; k++) {
        const x = -30 + k * 7.5, h = 16 + ((k * 7 + seed) % 5) * 5;
        g.fillStyle = k % 2 ? '#6cbf5f' : '#4f9a4c';
        g.beginPath(); g.moveTo(x - 3, 0); g.quadraticCurveTo(x, -h * 0.6, x + sway * (h / 30), -h); g.quadraticCurveTo(x + 1, -h * 0.5, x + 3, 0); g.fill();
      }
    } },
    mushroom: { name: 'Mushroom', draw(g) {
      const shroom = (x, h, r) => {
        g.fillStyle = '#f4ead8'; g.beginPath(); g.roundRect(x - r * 0.28, -h, r * 0.56, h, r * 0.2); g.fill();
        g.fillStyle = 'rgba(120,90,60,0.25)'; g.fillRect(x + r * 0.05, -h, r * 0.22, h);
        g.fillStyle = '#e04848'; g.beginPath(); g.ellipse(x, -h, r, r * 0.7, 0, Math.PI, 0); g.closePath(); g.fill();
        g.fillStyle = '#b52f3a'; g.beginPath(); g.ellipse(x, -h, r, r * 0.16, 0, 0, Math.PI); g.fill();
        g.fillStyle = '#ffffff'; for (const [dx, dy, rr] of [[-0.4, -0.35, 0.16], [0.2, -0.5, 0.13], [0.5, -0.2, 0.1]]) { g.beginPath(); g.arc(x + dx * r, -h + dy * r, rr * r, 0, TAU); g.fill(); }
      };
      shroom(-14, 34, 28); shroom(20, 18, 15);
    } },
    rock: { name: 'Rock', draw(g) {
      g.fillStyle = stone(g, -40, 0, 80, 0);
      g.beginPath(); g.moveTo(-40, 0); g.lineTo(-34, -26); g.lineTo(-14, -42); g.lineTo(14, -40); g.lineTo(34, -24); g.lineTo(40, 0); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(-30, -26); g.lineTo(-14, -38); g.lineTo(4, -36); g.lineTo(-12, -26); g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.moveTo(10, -10); g.lineTo(34, -22); g.lineTo(40, 0); g.lineTo(6, 0); g.fill();
      g.fillStyle = '#6cbf5f'; g.beginPath(); g.ellipse(-20, -36, 12, 4, -0.5, 0, TAU); g.fill();
    } },
    crystal: { name: 'Crystals', live: true, draw(g, s, a, t, seed) {
      const col = '#7fe0ff';
      g.globalCompositeOperation = 'lighter'; Glow.draw(g, col, 0, -40, 70, 0.35 + Math.sin(t * 2 + seed) * 0.1); g.globalCompositeOperation = 'source-over';
      for (const [x, h, w, lean] of [[-18, 50, 16, -0.3], [12, 38, 14, 0.35], [-2, 74, 20, 0.05]]) {
        g.save(); g.translate(x, 0); g.rotate(lean);
        g.fillStyle = mixHex(col, '#1a3a6e', 0.35); g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-w / 2, -h * 0.75); g.lineTo(0, -h); g.lineTo(w / 2, -h * 0.75); g.lineTo(w / 2, 0); g.fill();
        g.fillStyle = col; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(-w / 2, -h * 0.75); g.lineTo(0, -h); g.lineTo(0, 0); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(-w / 2 + 2, -h * 0.7, 2, h * 0.55);
        g.restore();
      }
    } },
    lamp: { name: 'Lamp post', live: true, draw(g, s, a, t, seed) {
      g.fillStyle = '#2b2f3a'; g.fillRect(-3, -118, 6, 118); g.fillRect(-10, -6, 20, 6); g.fillRect(-3, -118, 24, 4);
      const fl = 0.85 + Math.sin(t * 11 + seed) * 0.06 + Math.sin(t * 23 + seed) * 0.04;
      g.globalCompositeOperation = 'lighter'; Glow.draw(g, '#ffd27a', 20, -100, 70 * fl, 0.7); g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#2b2f3a'; g.fillRect(12, -114, 16, 4); g.fillRect(12, -88, 16, 4);
      g.fillStyle = '#ffe9a8'; g.fillRect(14, -110, 12, 22);
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(15, -108, 3, 18);
    } },
    torch: { name: 'Torch', live: true, draw(g, s, a, t, seed) {
      wood(g, -3.5, -58, 7, 58, 2);
      g.fillStyle = '#3a3f4b'; g.beginPath(); g.moveTo(-10, -60); g.lineTo(10, -60); g.lineTo(6, -50); g.lineTo(-6, -50); g.closePath(); g.fill();
      flame(g, 0, -60, 30, t, seed);
    } },
    campfire: { name: 'Campfire', live: true, draw(g, s, a, t, seed) {
      g.fillStyle = '#8d877b'; for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(-30 + k * 10, -3, 7, 5, 0, 0, TAU); g.fill(); }
      g.save(); g.rotate(0.35); wood(g, -26, -12, 44, 8); g.restore(); g.save(); g.rotate(-0.35); wood(g, -18, 4, 44, 8); g.restore();
      flame(g, 0, -8, 40, t, seed);
      if (Math.sin(t * 3 + seed) > 0.6) { g.fillStyle = '#ffd27a'; g.fillRect(Math.sin(t * 7 + seed) * 10, -50 - (t * 40 % 30), 2, 2); }
    } },
    fence: { name: 'Fence', draw(g) {
      for (const x of [-54, -18, 18, 54]) { wood(g, x - 5, -46, 10, 46, 2); g.fillStyle = '#6f4526'; g.beginPath(); g.moveTo(x - 5, -46); g.lineTo(x, -54); g.lineTo(x + 5, -46); g.fill(); }
      wood(g, -60, -38, 120, 7, 2); wood(g, -60, -20, 120, 7, 2);
    } },
    crate: { name: 'Crate', draw(g) {
      wood(g, -24, -48, 48, 48, 3);
      g.strokeStyle = '#5a361d'; g.lineWidth = 3; g.strokeRect(-21, -45, 42, 42);
      g.beginPath(); g.moveTo(-21, -45); g.lineTo(21, -3); g.moveTo(21, -45); g.lineTo(-21, -3); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-22, -46, 44, 4);
    } },
    barrel: { name: 'Barrel', draw(g) {
      g.fillStyle = '#7a4d2a'; g.beginPath(); g.moveTo(-17, 0); g.quadraticCurveTo(-24, -27, -17, -54); g.lineTo(17, -54); g.quadraticCurveTo(24, -27, 17, 0); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(-12, -52, 6, 50);
      g.fillStyle = '#3a3f4b'; for (const y of [-46, -10]) g.fillRect(-21, y, 42, 5);
      g.fillStyle = '#5a361d'; g.beginPath(); g.ellipse(0, -54, 17, 4, 0, 0, TAU); g.fill();
    } },
    column: { name: 'Ruin column', draw(g) {
      g.fillStyle = stone(g, -24, 0, 48, 0); g.fillRect(-24, -12, 48, 12); g.fillRect(-18, -118, 36, 106);
      g.fillStyle = 'rgba(0,0,0,0.12)'; for (const x of [-10, 0, 10]) g.fillRect(x, -116, 3, 104);
      g.fillStyle = stone(g, -24, 0, 48, 0); g.beginPath(); g.moveTo(-22, -118); g.lineTo(-14, -128); g.lineTo(-4, -122); g.lineTo(6, -134); g.lineTo(14, -124); g.lineTo(22, -118); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(60,50,40,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-6, -80); g.lineTo(2, -66); g.lineTo(-4, -52); g.stroke();
      g.fillStyle = '#6cbf5f'; g.beginPath(); g.ellipse(-16, -12, 10, 4, 0, 0, TAU); g.fill();
    } },
    banner: { name: 'Banner', live: true, draw(g, s, a, t, seed) {
      g.fillStyle = '#3a3f4b'; g.fillRect(-2.5, -150, 5, 150); g.beginPath(); g.arc(0, -152, 5, 0, TAU); g.fill();
      const w = (x) => Math.sin(t * 4 + seed + x * 0.08) * 5 * (x / 56);
      g.fillStyle = a; g.beginPath(); g.moveTo(2, -144);
      for (let x = 0; x <= 56; x += 8) g.lineTo(2 + x, -144 + w(x));
      for (let x = 56; x >= 0; x -= 8) g.lineTo(2 + x, -108 + w(x) + (x === 56 ? -6 : 0));
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.moveTo(2, -112); for (let x = 0; x <= 56; x += 8) g.lineTo(2 + x, -112 + w(x)); for (let x = 56; x >= 0; x -= 8) g.lineTo(2 + x, -108 + w(x)); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.arc(28, -126 + w(26), 6, 0, TAU); g.fill();
    } },
    lollipop: { name: 'Lollipop', draw(g, s, a) { lollipop(g, 0, 0, 110, 0, 26, [a, '#ffffff'], '#ff4f7e'); } },
    pumpkin: { name: 'Pumpkin', draw(g) {
      for (const [x, w, c] of [[-14, 18, '#d9661e'], [14, 18, '#d9661e'], [0, 22, '#f28a2e']]) { g.fillStyle = c; g.beginPath(); g.ellipse(x, -22, w, 22, 0, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.ellipse(-6, -32, 5, 8, 0.3, 0, TAU); g.fill();
      g.fillStyle = '#4f7a2e'; g.beginPath(); g.roundRect(-3, -50, 6, 10, 2); g.fill();
      g.strokeStyle = '#4f9a4c'; g.lineWidth = 2; g.beginPath(); g.moveTo(2, -46); g.quadraticCurveTo(14, -56, 18, -44); g.stroke();
    } },
    snowman: { name: 'Snowman', draw(g, s, a) {
      for (const [y, r] of [[-22, 24], [-58, 17], [-84, 12]]) {
        const gr = g.createRadialGradient(-r * 0.3, y - r * 0.3, r * 0.2, 0, y, r); gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#b9d6f0');
        g.fillStyle = gr; g.beginPath(); g.arc(0, y, r, 0, TAU); g.fill();
      }
      g.fillStyle = a; g.fillRect(-14, -72, 28, 6); g.fillRect(6, -72, 7, 18);
      g.fillStyle = '#1c2230'; for (const [x, y] of [[-4, -88], [4, -88], [0, -58], [0, -48]]) { g.beginPath(); g.arc(x, y, 2, 0, TAU); g.fill(); }
      g.fillStyle = '#ff8a3d'; g.beginPath(); g.moveTo(0, -84); g.lineTo(12, -82); g.lineTo(0, -80); g.fill();
    } },
    cactus: { name: 'Cactus', draw(g) {
      const arm = (x, y, h, d) => { g.beginPath(); g.roundRect(x, y - h, 14, h, 7); g.fill(); g.beginPath(); g.roundRect(d < 0 ? x : x - 14, y - 12, 28, 14, 7); g.fill(); };
      g.fillStyle = '#3f8a4a'; g.beginPath(); g.roundRect(-11, -96, 22, 96, 11); g.fill();
      arm(-34, -36, 34, -1); arm(20, -50, 30, 1);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-7, -90, 4, 84);
      g.fillStyle = '#f4ead8'; for (let y = -88; y < -8; y += 14) { g.fillRect(-12, y, 2, 2); g.fillRect(10, y + 7, 2, 2); }
    } },
    sign: { name: 'Signpost', draw(g) {
      wood(g, -4, -64, 8, 64, 2);
      wood(g, -30, -70, 60, 28, 4);
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(-26, -56, 52, 3); g.fillRect(-26, -50, 40, 3);
    } },
  };
  const PROP_IDS = Object.keys(PROPS);

  // static props are drawn once into a small sprite (by type, size, colour and facing)
  const cache = new Map();
  Redraw.on(() => { cache.clear(); previews.clear(); });
  function sprite(t, s, a, flip) {
    const key = t + '|' + s + '|' + a + '|' + flip;
    let cv = cache.get(key);
    if (cv) return cv;
    const k = s / 100, W = Math.ceil(200 * k), Hh = Math.ceil(200 * k), SS = 2;
    cv = document.createElement('canvas'); cv.width = W * SS; cv.height = Hh * SS;
    const g = cv.getContext('2d');
    g.setTransform(SS * k * (flip ? -1 : 1), 0, 0, SS * k, W * SS / 2, Hh * SS);
    PROPS[t].draw(g, k, a, 0, 0);
    if (cache.size > 300) cache.clear();
    cache.set(key, cv);
    return cv;
  }
  function drawProp(g, pr, x, y, a, t, seed = 0) {
    const P = PROPS[pr.t];
    if (!P) return;
    const k = pr.s / 100;
    if (P.live) {
      g.save(); g.translate(x, y); g.scale(k * (pr.f ? -1 : 1), k);
      P.draw(g, k, a, t, seed); g.restore();
      return;
    }
    const cv = sprite(pr.t, pr.s, a, pr.f ? 1 : 0), W = cv.width / 2, Hh = cv.height / 2;
    g.drawImage(cv, x - W / 2, y - Hh, W, Hh);
  }

  /* ---------------------------------------------------------- gadgets */
  const GADGETS = {
    pad: { name: 'Jump pad', w: 64 },
    spring: { name: 'Healing spring', w: 70 },
    spikes: { name: 'Spikes', w: 72 },
  };
  function drawGadget(g, gd, x, y, a, t, used = 0) {
    g.save(); g.translate(x, y);
    if (gd.t === 'pad') {
      const squash = used > 0 ? 1 - used * 1.6 : 1;
      g.fillStyle = '#2b2f3a'; g.beginPath(); g.roundRect(-34, -8, 68, 10, 3); g.fill();
      g.fillStyle = '#4b5263'; g.fillRect(-28, -14 * squash - 2, 56, 6);
      g.fillStyle = '#9aa7bb'; g.fillRect(-28, -14 * squash - 2, 56, 2);
      g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        const ph = (t * 1.6 + k / 3) % 1;
        g.strokeStyle = rgba('#7fe0ff', 0.8 * (1 - ph)); g.lineWidth = 3;
        g.beginPath(); g.moveTo(-12, -24 - ph * 40); g.lineTo(0, -34 - ph * 40); g.lineTo(12, -24 - ph * 40); g.stroke();
      }
      Glow.draw(g, '#7fe0ff', 0, -16, 34, 0.35 + used);
      g.globalCompositeOperation = 'source-over';
    } else if (gd.t === 'spring') {
      g.fillStyle = '#8d877b'; for (let k = 0; k < 8; k++) { g.beginPath(); g.ellipse(-35 + k * 10, -3, 7, 5, 0, 0, TAU); g.fill(); }
      const gr = g.createLinearGradient(0, -14, 0, 0); gr.addColorStop(0, '#9ff0e8'); gr.addColorStop(1, '#2fb5a6');
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, -6, 30, 7, 0, 0, TAU); g.fill();
      g.globalCompositeOperation = 'lighter'; Glow.draw(g, '#7dffb0', 0, -14, 46, 0.4 + Math.sin(t * 3) * 0.1);
      for (let k = 0; k < 4; k++) {
        const ph = (t * 0.7 + k * 0.27) % 1;
        g.fillStyle = rgba('#b8ffd6', 0.9 * (1 - ph)); g.font = 'bold 12px Rubik, sans-serif'; g.textAlign = 'center';
        g.fillText('+', -18 + k * 12, -12 - ph * 46);
      }
      g.globalCompositeOperation = 'source-over';
    } else if (gd.t === 'spikes') {
      g.fillStyle = '#2b2f3a'; g.fillRect(-36, -6, 72, 6);
      for (let k = 0; k < 6; k++) {
        const x = -30 + k * 12;
        const gr = g.createLinearGradient(x - 6, 0, x + 6, 0); gr.addColorStop(0, '#e6ecf5'); gr.addColorStop(1, '#6b7488');
        g.fillStyle = gr; g.beginPath(); g.moveTo(x - 6, -6); g.lineTo(x, -28); g.lineTo(x + 6, -6); g.closePath(); g.fill();
        g.fillStyle = '#e5484d'; g.beginPath(); g.moveTo(x - 1.6, -22); g.lineTo(x, -28); g.lineTo(x + 1.6, -22); g.closePath(); g.fill();
      }
    }
    g.restore();
  }

  /* ---------------------------------------------------------- looks */
  const GRADES = {
    none: { name: 'None' },
    dawn: { name: 'Dawn', col: '#ffb37a', a: 0.16, op: 'soft-light' },
    golden: { name: 'Golden hour', col: '#ffcf6a', a: 0.22, op: 'overlay' },
    dusk: { name: 'Dusk', col: '#c2457a', a: 0.22, op: 'multiply' },
    night: { name: 'Night', col: '#1d2a66', a: 0.42, op: 'multiply' },
    mist: { name: 'Mist', col: '#e8f0ff', a: 0.16, op: 'screen' },
    toxic: { name: 'Toxic', col: '#7dff6a', a: 0.14, op: 'soft-light' },
    blood: { name: 'Blood moon', col: '#ff2e4d', a: 0.2, op: 'multiply' },
  };
  function drawGrade(g, w, h, id) {
    const G = GRADES[id];
    if (!G || !G.col) return;
    g.save(); g.globalCompositeOperation = G.op; g.fillStyle = rgba(G.col, G.a); g.fillRect(0, 0, w, h);
    if (id === 'night' || id === 'blood') {
      g.globalCompositeOperation = 'source-over';
      const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(5,8,25,0.45)');
      g.fillStyle = v; g.fillRect(0, 0, w, h);
    }
    g.restore();
  }
  const PALETTES = {
    theme: { name: 'Theme' },
    meadow: { name: 'Meadow', top: '#8fd46b', rock: '#6b5848' },
    snow: { name: 'Snowcap', top: '#eef6ff', rock: '#6f7d96' },
    sand: { name: 'Desert', top: '#f2d28b', rock: '#b07a3e' },
    lava: { name: 'Lava rock', top: '#4a302c', rock: '#5c3b37' },
    crystal: { name: 'Crystal', top: '#9fe8ff', rock: '#4a4f8a' },
    candy: { name: 'Candy', top: '#ffd1e4', rock: '#c77dab' },
    autumn: { name: 'Autumn', top: '#e39b4a', rock: '#6f4c3a' },
    moss: { name: 'Mossy stone', top: '#7ea65a', rock: '#7d7f86' },
    ink: { name: 'Ink', top: '#3a3f73', rock: '#1d2042' },
    custom: { name: 'Custom' },
  };
  const WEATHER = ['theme', 'none', 'leaf', 'ember', 'snow', 'rain', 'storm', 'mote', 'bubble', 'spore', 'shard', 'glimmer', 'sprinkle', 'inkdrop', 'grit'];
  const WEATHER_NAMES = { theme: 'Theme', none: 'Clear', leaf: 'Falling leaves', ember: 'Embers', snow: 'Snow', rain: 'Rain', storm: 'Thunderstorm', mote: 'Void motes', bubble: 'Bubbles', spore: 'Spores', shard: 'Ice shards', glimmer: 'Glimmer', sprinkle: 'Sprinkles', inkdrop: 'Ink drops', grit: 'Sandstorm' };

  // a playable realm object for a map: the theme's sky and music, the chosen island colours and weather
  function realmFor(map) {
    const base = REALMS.find(r => r.id === map.theme) || REALMS[0];
    const R = Object.assign({}, base);
    const P = map.palette === 'custom' ? { top: map.top, rock: map.rock } : PALETTES[map.palette];
    if (P && P.top) { R.top = P.top; R.topDark = mixHex(P.top, '#000000', 0.25); R.rock = P.rock; R.rockDark = mixHex(P.rock, '#000000', 0.32); }
    if (map.weather && map.weather !== 'theme') {
      R.ambient = map.weather === 'storm' ? 'rain' : map.weather === 'none' ? null : map.weather;
      R.flashes = map.weather === 'storm';
      delete R.ambientN;
    }
    R.musicIdx = REALMS.indexOf(base);
    return R;
  }

  // where things stand: islands are built exactly as the game builds them (same seed, same rows)
  function islandsFor(map) {
    return map.islands.map(d => new Island(d.x, d.y, d.w, { seed: d.seed, rows: d.rows, motion: motionOf(d) }));
  }
  function motionOf(d) {
    if (!d.mo || d.mo === 'none') return null;
    const sp = d.spd / 100 * 0.9, ph = (d.seed % 628) / 100;
    if (d.mo === 'bob') return { ax: 0, ay: d.amp, speed: sp, phase: ph };
    if (d.mo === 'slide') return { ax: d.amp, ay: 0, speed: sp, phase: ph };
    return { ax: d.amp, ay: d.amp * 0.6, speed: sp, phase: ph };   // orbit
  }

  function drawWorld(g, map, islands, t, used) {
    const a = map.accent || '#ff6b8a';
    for (let k = 0; k < map.props.length; k++) {
      const p = map.props[k], isl = islands[p.i];
      if (isl) drawProp(g, p, isl.x + p.x, isl.top + 1, a, t, k * 1.7);
    }
    for (let k = 0; k < map.gadgets.length; k++) {
      const d = map.gadgets[k], isl = islands[d.i];
      if (isl) drawGadget(g, d, isl.x + d.x, isl.top + 1, a, t, used ? used[k] || 0 : 0);
    }
  }

  // a small picture of a map for cards: the theme's sky and hills, the real islands and scenery
  const previews = new Map();
  function preview(map, w, h) {
    const key = JSON.stringify([map.theme, map.palette, map.top, map.rock, map.accent, map.grade, map.islands, map.props, map.gadgets, w, h]);
    if (previews.has(key)) return previews.get(key);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), R = realmFor(map);
    const sky = g.createLinearGradient(0, 0, 0, h);
    R.sky.forEach((col, i) => sky.addColorStop(i / (R.sky.length - 1), col));
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    (R.hills || []).forEach((col, i) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 6) g.lineTo(x, h * (0.5 + i * 0.13) + Math.sin(x * 0.03 + i * 2.1) * h * 0.04 + Math.sin(x * 0.011 + i) * h * 0.05);
      g.lineTo(w, h); g.fill();
    });
    g.scale(w / W, h / H);
    const isls = islandsFor(map);
    for (const q of isls) q.draw(g, R, 0);
    drawWorld(g, map, isls, 0.5);
    g.setTransform(1, 0, 0, 1, 0, 0);
    drawGrade(g, w, h, map.grade);
    const url = c.toDataURL();
    if (previews.size > 40) previews.clear();
    previews.set(key, url);
    return url;
  }

  /* ---------------------------------------------------------- MapGuard
     Players build maps from islands, so a hateful symbol could only be made by
     arranging islands into one. The layout is rasterised on a 20-unit grid
     (the islands' real tile shapes), small gaps are closed, and the grid is
     scanned for a swastika in either direction, upright or turned 45°, at
     every size and aspect that fits the arena. */
  const MapGuard = (() => {
    const CELL = 20, GW = Math.ceil(W / CELL), GH = Math.ceil(H / CELL);
    // the symbol on a 5 x 5 grid of blocks (1 = filled); MIRROR is the other direction
    const SYM = ['10111', '10100', '11111', '00101', '11101'].map(r => [...r].map(Number));
    const MIRROR = SYM.map(r => r.slice().reverse());
    function raster(islands) {
      const g = new Uint8Array(GW * GH);
      for (const isl of islands) for (const q of isl.solids) {
        const x0 = Math.max(0, Math.floor(q.l / CELL)), x1 = Math.min(GW - 1, Math.floor((q.r - 1) / CELL));
        const y0 = Math.max(0, Math.floor(q.t / CELL)), y1 = Math.min(GH - 1, Math.floor((q.b - 1) / CELL));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * GW + x] = 1;
      }
      return g;
    }
    function morph(g, grow) {
      const o = new Uint8Array(GW * GH);
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
        let v = grow ? 0 : 1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy, c = xx < 0 || yy < 0 || xx >= GW || yy >= GH ? 0 : g[yy * GW + xx];
          if (grow ? c : !c) v = grow ? 1 : 0;
        }
        o[y * GW + x] = v;
      }
      return o;
    }
    const close = g => morph(morph(morph(morph(g, true), true), false), false);
    function sat(g) {
      const S = new Float64Array((GW + 1) * (GH + 1));
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) S[(y + 1) * (GW + 1) + x + 1] = g[y * GW + x] + S[y * (GW + 1) + x + 1] + S[(y + 1) * (GW + 1) + x] - S[y * (GW + 1) + x];
      return (x, y, w, h) => (S[(y + h) * (GW + 1) + x + w] - S[y * (GW + 1) + x + w] - S[(y + h) * (GW + 1) + x] + S[y * (GW + 1) + x]) / (w * h);
    }
    // a candidate matches when the filled blocks are mostly solid and the empty ones mostly empty
    function judge(fill, pat) {
      let on = 0, off = 0, minOn = 1, maxOff = 0;
      for (let by = 0; by < 5; by++) for (let bx = 0; bx < 5; bx++) {
        const f = fill(bx, by);
        if (pat[by][bx]) { on += f; minOn = Math.min(minOn, f); } else { off += f; maxOff = Math.max(maxOff, f); }
      }
      return on / 17 >= 0.62 && minOn >= 0.3 && off / 8 <= 0.22 && maxOff <= 0.5;
    }
    function scan(g) {
      const A = sat(g);
      for (const pat of [SYM, MIRROR]) {
        for (let uy = 2; uy * 5 <= GH; uy++) for (let ux = 2; ux * 5 <= GW; ux++) {
          if (ux > uy * 4 || uy > ux * 4) continue;
          for (let oy = 0; oy + uy * 5 <= GH; oy++) for (let ox = 0; ox + ux * 5 <= GW; ox++) {
            if (judge((bx, by) => A(ox + bx * ux, oy + by * uy, ux, uy), pat)) return true;
          }
        }
        // turned 45 degrees: sample each block at 3 x 3 points in rotated space
        for (let u = 2; u * 5 * 1.42 <= GH + 2; u++) {
          const half = u * 2.5, c = Math.SQRT1_2;
          for (let cy = Math.ceil(half * 1.42); cy < GH - half * 1.42 + 1; cy++) for (let cx = Math.ceil(half * 1.42); cx < GW - half * 1.42 + 1; cx++) {
            const fill = (bx, by) => {
              let n = 0;
              for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) {
                const lx = (bx + (sx + 0.5) / 3) * u - half, ly = (by + (sy + 0.5) / 3) * u - half;
                const x = Math.floor(cx + (lx - ly) * c), y = Math.floor(cy + (lx + ly) * c);
                if (x >= 0 && y >= 0 && x < GW && y < GH && g[y * GW + x]) n++;
              }
              return n / 9;
            };
            if (judge(fill, pat)) return true;
          }
        }
      }
      return false;
    }
    function check(islands) {
      const g = close(raster(islands));
      return scan(g) ? { ok: false, reason: 'This island layout forms a shape that isn\'t allowed. Move some islands around.' } : { ok: true };
    }
    return { check, raster, CELL, GW, GH };
  })();

  return { PROPS, PROP_IDS, GADGETS, GRADES, PALETTES, WEATHER, WEATHER_NAMES, preview, drawProp, drawGadget, drawGrade, drawWorld, realmFor, islandsFor, motionOf, MapGuard };
})();
