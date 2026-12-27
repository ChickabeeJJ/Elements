'use strict';
/* =========================================================================
   Workshop attacks: main attacks that exist only for mods. None of them is
   used by a campaign element, so a custom element can look and feel new.
   Each one is ordinary projectile data (the combat code runs it like any
   other shot) plus its own art: MODFX.draw paints the shot, MODFX.emit
   leaves its trail particles and MODFX.impact plays its hit.
   ========================================================================= */

const MOD_MOVES = [
  { id: 'x_shuriken', name: 'Shuriken', icon: 'shards', desc: 'A spinning steel star that ricochets once.',
    cd: 0.42, speed: 1250, grav: 0, radius: 12, dmg: 10, knock: 300, lift: 0.25, bounce: 1, life: 1.4, style: 'shuriken' },
  { id: 'x_chakram', name: 'Chakram', icon: 'moondisc', desc: 'A bladed ring that cuts through foes and flies back.',
    cd: 0.62, speed: 900, grav: 0, radius: 18, dmg: 9, knock: 260, lift: 0.2, boomerang: 0.42, pierce: true, tick: 0.25, ghost: true, life: 2.2, style: 'chakram' },
  { id: 'x_arrow', name: 'Longbow', icon: 'lance', desc: 'A heavy arrow that arcs over long range.',
    cd: 0.62, speed: 1500, grav: 700, radius: 9, dmg: 15, knock: 380, lift: 0.3, life: 2, style: 'arrow' },
  { id: 'x_feather', name: 'Feather Fan', icon: 'feathers', desc: 'Three quills fanned out in a spread.',
    cd: 0.48, speed: 1050, grav: 120, radius: 9, dmg: 6, knock: 200, lift: 0.2, count: 3, spread: 0.16, life: 1.1, style: 'feather' },
  { id: 'x_snowball', name: 'Snowball', icon: 'snow', desc: 'A packed snowball that bursts and chills.',
    cd: 0.5, speed: 1000, grav: 900, radius: 15, dmg: 11, knock: 340, lift: 0.3, chill: 1.2, life: 2, style: 'snowball' },
  { id: 'x_laser', name: 'Laser Bolt', icon: 'beam', desc: 'Very fast, light bolts. Hold to rattle them off.',
    cd: 0.26, speed: 1900, grav: 0, radius: 7, dmg: 8, knock: 180, lift: 0.15, life: 0.8, style: 'laser' },
  { id: 'x_comet', name: 'Comet', icon: 'meteor', desc: 'A blazing rock with a long tail that bursts on impact.',
    cd: 0.62, speed: 850, grav: 300, radius: 16, dmg: 12, knock: 360, lift: 0.35, explode: { r: 70, dmg: 6, knock: 300 }, burn: { dps: 4, dur: 1.5 }, life: 2, style: 'comet' },
  { id: 'x_wisp', name: 'Spirit Wisp', icon: 'wisp', desc: 'A little ghost flame that hunts the nearest foe.',
    cd: 0.55, speed: 620, grav: 0, radius: 13, dmg: 10, knock: 240, lift: 0.25, homing: 4.5, life: 2.2, style: 'wisp' },
  { id: 'x_petal', name: 'Petal Storm', icon: 'spiritbloom', desc: 'A flurry of five blossom petals.',
    cd: 0.55, speed: 900, grav: 60, radius: 8, dmg: 4, knock: 150, lift: 0.15, count: 5, spread: 0.12, life: 1, style: 'petal' },
  { id: 'x_plane', name: 'Paper Plane', icon: 'wing', desc: 'A folded plane that glides and gently steers.',
    cd: 0.6, speed: 700, grav: 0, radius: 12, dmg: 12, knock: 280, lift: 0.3, homing: 1.6, life: 2.4, style: 'plane' },
  { id: 'x_cannon', name: 'Cannonball', icon: 'boulder', desc: 'Slow and heavy. Sends foes flying.',
    cd: 0.95, speed: 1050, grav: 1100, radius: 18, dmg: 18, knock: 620, lift: 0.5, life: 2.5, style: 'cannon' },
  { id: 'x_plasma', name: 'Plasma Ring', icon: 'plasmashot', desc: 'A crackling ring that grows as it travels through foes.',
    cd: 0.7, speed: 700, grav: 0, radius: 14, grow: 40, dmg: 7, knock: 220, lift: 0.2, pierce: true, ghost: true, tick: 0.3, life: 1.2, style: 'plasma' },
  { id: 'x_hammer', name: 'Thrown Hammer', icon: 'hammer', desc: 'A tumbling war hammer that lands like a falling anvil.',
    cd: 0.8, speed: 1000, grav: 900, radius: 16, dmg: 16, knock: 520, lift: 0.45, life: 2.2, style: 'hammer' },
  { id: 'x_bat', name: 'Bat Swarm', icon: 'swarm', desc: 'Three bats that flap off and chase foes down.',
    cd: 0.6, speed: 640, grav: 0, radius: 10, dmg: 5, knock: 160, lift: 0.15, count: 3, spread: 0.32, homing: 2.4, life: 1.8, style: 'bat' },
].map(m => Object.assign({ slot: 'main', type: 'ranged', kind: 'projectile', pose: 'cast', windup: 0.06, active: 0.05, recover: 0.14, workshop: true }, m));

const MODFX = (() => {
  const steel = (c, r) => { const g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#f4f8ff'); g.addColorStop(0.5, '#9aa7bb'); g.addColorStop(1, '#4b566a'); return g; };
  const glow = (c, col, r, a) => { c.globalCompositeOperation = 'lighter'; Glow.draw(c, col, 0, 0, r, a); c.globalCompositeOperation = 'source-over'; };
  // a soft streak along the shot's recent path, in world space
  function streak(c, p, col, w, a) {
    const tr = p.trail;
    if (tr.length < 4) return;
    c.save(); c.translate(-p.x, -p.y);
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 2; i < tr.length; i += 2) {
      const k = i / tr.length;
      c.strokeStyle = rgba(col, a * k); c.lineWidth = w * k;
      c.beginPath(); c.moveTo(tr[i - 2], tr[i - 1]); c.lineTo(tr[i], tr[i + 1]); c.stroke();
    }
    c.restore();
  }

  const draw = {
    shuriken(c, p, t) {
      const r = p.r * 1.35;
      c.globalAlpha = 0.25; c.strokeStyle = '#dfe6f2'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r * 0.95, 0, TAU); c.stroke(); c.globalAlpha = 1;
      c.rotate(t * 26 + p.rot);
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.34 : r; c.lineTo(Math.cos(a) * rr + 1.5, Math.sin(a) * rr + 2); }
      c.closePath(); c.fill();
      c.fillStyle = steel(c, r); c.strokeStyle = '#2b3242'; c.lineWidth = 1.4; c.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.34 : r; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1;
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3); c.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); c.stroke(); }
      c.fillStyle = '#1c2230'; c.beginPath(); c.arc(0, 0, r * 0.16, 0, TAU); c.fill();
    },
    chakram(c, p, t, el) {
      const r = p.r;
      glow(c, el.deep, r * 2.6, 0.5);
      c.rotate(t * 18 + p.rot);
      c.globalAlpha = 0.3; c.strokeStyle = el.color; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r * 1.25, 0, TAU); c.stroke(); c.globalAlpha = 1;
      c.fillStyle = steel(c, r); c.strokeStyle = '#2b3242'; c.lineWidth = 1.2;
      c.beginPath();
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, rr = i % 2 ? r * 0.86 : r * 1.08; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.closePath(); c.arc(0, 0, r * 0.55, 0, TAU, true); c.fill('evenodd'); c.stroke();
      c.strokeStyle = el.color; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r * 0.7, 0, TAU); c.stroke();
      c.strokeStyle = '#ffffff'; c.lineWidth = 1.2; c.beginPath(); c.arc(0, 0, r * 0.7, -0.6, 0.4); c.stroke();
    },
    arrow(c, p, t, el) {
      c.rotate(Math.atan2(p.vy, p.vx));
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-60, 0); c.lineTo(-26, 0); c.stroke();
      c.strokeStyle = '#6b4424'; c.lineWidth = 3.2; c.lineCap = 'round'; c.beginPath(); c.moveTo(-24, 0); c.lineTo(12, 0); c.stroke();
      c.strokeStyle = '#a5754a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-24, -0.8); c.lineTo(12, -0.8); c.stroke();
      c.fillStyle = steel(c, 8); c.strokeStyle = '#2b3242'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(22, 0); c.lineTo(10, -6); c.lineTo(13, 0); c.lineTo(10, 6); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = el.color;
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-14, 0); c.lineTo(-24, s * 8); c.lineTo(-30, s * 8); c.lineTo(-22, 0); c.closePath(); c.fill(); }
      c.fillStyle = mixHex(el.color, '#000000', 0.3); c.fillRect(-24, -1, 9, 2);
    },
    feather(c, p, t, el) {
      c.rotate(Math.atan2(p.vy, p.vx) + Math.sin(t * 18 + p.rot) * 0.18);
      const col = mixHex(el.color, '#ffffff', 0.35);
      const g = c.createLinearGradient(-16, 0, 16, 0); g.addColorStop(0, rgba(col, 0.2)); g.addColorStop(0.35, col); g.addColorStop(1, '#ffffff');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(16, 0); c.quadraticCurveTo(4, -8, -14, -3); c.lineTo(-10, 0); c.lineTo(-14, 3); c.quadraticCurveTo(4, 8, 16, 0); c.fill();
      c.strokeStyle = rgba(el.deep, 0.9); c.lineWidth = 1.3; c.beginPath(); c.moveTo(-18, 0); c.lineTo(16, 0); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1;
      for (const x of [-4, 3]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x - 4, -5); c.stroke(); c.beginPath(); c.moveTo(x, 0); c.lineTo(x - 4, 5); c.stroke(); }
    },
    snowball(c, p) {
      const r = p.r;
      c.fillStyle = 'rgba(40,70,110,0.25)'; c.beginPath(); c.arc(1.5, 2.5, r, 0, TAU); c.fill();
      const g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#e6f3ff'); g.addColorStop(1, '#9fc3e6');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.fillStyle = 'rgba(150,190,230,0.55)';
      for (let i = 0; i < 4; i++) { const a = p.rot * 3 + i * 1.7; c.beginPath(); c.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.16, 0, TAU); c.fill(); }
    },
    laser(c, p, t, el) {
      streak(c, p, el.color, p.r * 1.4, 0.35);
      c.rotate(Math.atan2(p.vy, p.vx));
      c.globalCompositeOperation = 'lighter';
      Glow.draw(c, el.deep, 0, 0, 40, 0.6);
      c.fillStyle = rgba(el.color, 0.55); c.beginPath(); c.roundRect(-30, -p.r, 46, p.r * 2, p.r); c.fill();
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(-24, -p.r * 0.42, 38, p.r * 0.84, p.r * 0.42); c.fill();
    },
    comet(c, p, t, el) {
      const a = Math.atan2(p.vy, p.vx), r = p.r;
      c.rotate(a);
      c.globalCompositeOperation = 'lighter';
      const g = c.createLinearGradient(-r * 6, 0, 0, 0); g.addColorStop(0, rgba(el.deep, 0)); g.addColorStop(0.7, rgba(el.color, 0.55)); g.addColorStop(1, rgba('#ffffff', 0.9));
      c.fillStyle = g;
      const wob = Math.sin(t * 30) * 2;
      c.beginPath(); c.moveTo(0, -r * 0.95); c.quadraticCurveTo(-r * 3, -r * 0.7 + wob, -r * 6.5, 0); c.quadraticCurveTo(-r * 3, r * 0.7 - wob, 0, r * 0.95); c.fill();
      Glow.draw(c, el.color, 0, 0, r * 3.2, 0.8);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = mixHex(el.deep, '#2a1a1a', 0.4); c.beginPath(); c.arc(0, 0, r * 0.85, 0, TAU); c.fill();
      c.fillStyle = mixHex(el.color, '#ffffff', 0.5); c.beginPath(); c.arc(r * 0.18, -r * 0.18, r * 0.6, 0, TAU); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(r * 0.3, -r * 0.25, r * 0.28, 0, TAU); c.fill();
    },
    wisp(c, p, t, el) {
      const a = Math.atan2(p.vy, p.vx), r = p.r;
      glow(c, el.color, r * 3.4, 0.7);
      c.save(); c.rotate(a + Math.PI);
      const f = Math.sin(t * 22 + p.rot) * 3;
      const g = c.createLinearGradient(-r, 0, r * 2.6, 0); g.addColorStop(0, mixHex(el.color, '#ffffff', 0.6)); g.addColorStop(1, rgba(el.deep, 0));
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, r, Math.PI / 2, -Math.PI / 2); c.quadraticCurveTo(r * 1.4, -r * 0.6 + f, r * 2.6, f * 0.5); c.quadraticCurveTo(r * 1.4, r * 0.6 - f, 0, r); c.fill();
      c.restore();
      // two little eyes looking where it flies
      const ex = Math.cos(a) * r * 0.25, ey = Math.sin(a) * r * 0.25;
      c.fillStyle = '#1b1530';
      c.beginPath(); c.ellipse(ex - r * 0.3, ey - r * 0.1, r * 0.13, r * 0.2, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(ex + r * 0.3, ey - r * 0.1, r * 0.13, r * 0.2, 0, 0, TAU); c.fill();
    },
    petal(c, p, t) {
      c.rotate(p.rot * 2 + t * 7);
      const s = 0.75 + 0.25 * Math.sin(t * 14 + p.rot * 5);
      c.scale(1, s);
      const g = c.createLinearGradient(-p.r, 0, p.r, 0); g.addColorStop(0, '#ff8fbf'); g.addColorStop(1, '#fff0f6');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(-p.r * 1.3, 0); c.quadraticCurveTo(0, -p.r * 1.1, p.r * 1.1, -p.r * 0.15); c.lineTo(p.r * 0.7, 0); c.lineTo(p.r * 1.1, p.r * 0.15); c.quadraticCurveTo(0, p.r * 1.1, -p.r * 1.3, 0); c.fill();
      c.strokeStyle = 'rgba(214,77,140,0.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-p.r, 0); c.lineTo(p.r * 0.5, 0); c.stroke();
    },
    plane(c, p, t, el) {
      // a dotted vapour line behind it
      const tr = p.trail;
      c.save(); c.translate(-p.x, -p.y); c.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < tr.length - 2; i += 4) { const k = i / tr.length; c.beginPath(); c.arc(tr[i], tr[i + 1], 1 + k * 1.6, 0, TAU); c.fill(); }
      c.restore();
      c.rotate(Math.atan2(p.vy, p.vx) + Math.sin(t * 6 + p.rot) * 0.08);
      c.fillStyle = 'rgba(0,0,0,0.22)'; c.beginPath(); c.moveTo(20, 4); c.lineTo(-16, -6); c.lineTo(-10, 4); c.lineTo(-16, 14); c.closePath(); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(18, 0); c.lineTo(-16, -11); c.lineTo(-9, 0); c.closePath(); c.fill();
      c.fillStyle = '#dfe5ef'; c.beginPath(); c.moveTo(18, 0); c.lineTo(-16, 10); c.lineTo(-9, 0); c.closePath(); c.fill();
      c.fillStyle = mixHex(el.color, '#ffffff', 0.4); c.beginPath(); c.moveTo(18, 0); c.lineTo(-9, 0); c.lineTo(-14, 4); c.closePath(); c.fill();
      c.strokeStyle = '#a9b3c4'; c.lineWidth = 1; c.beginPath(); c.moveTo(18, 0); c.lineTo(-12, 0); c.stroke();
    },
    cannon(c, p) {
      const r = p.r;
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.arc(2, 3, r, 0, TAU); c.fill();
      const g = c.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#8a93a6'); g.addColorStop(0.45, '#3a4150'); g.addColorStop(1, '#14171f');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(-r * 0.38, -r * 0.42, r * 0.26, r * 0.14, -0.6, 0, TAU); c.fill();
      // a lit fuse spark
      c.rotate(p.rot);
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, '#ffb347', r * 0.8, -r * 0.6, 12, 0.9); c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#fff3b0'; c.beginPath(); c.arc(r * 0.8, -r * 0.6, 2.2, 0, TAU); c.fill();
    },
    plasma(c, p, t, el) {
      const r = p.r;
      c.globalCompositeOperation = 'lighter';
      Glow.draw(c, el.deep, 0, 0, r * 2.2, 0.5);
      for (let i = 0; i < 2; i++) {
        c.strokeStyle = rgba(i ? '#ffffff' : el.color, i ? 0.9 : 0.75); c.lineWidth = i ? 1.6 : 5;
        c.beginPath(); c.arc(0, 0, r * (1 - i * 0.08), 0, TAU); c.stroke();
      }
      // crackling arcs between points on the ring
      c.strokeStyle = rgba(el.color, 0.9); c.lineWidth = 1.4;
      for (let k = 0; k < 3; k++) {
        const a0 = rand(0, TAU), a1 = a0 + rand(1.2, 2.4);
        c.beginPath(); c.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
        for (let s = 1; s <= 4; s++) { const u = s / 4, a = a0 + (a1 - a0) * u, rr = r * (0.55 + rand(-0.2, 0.2)); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        c.lineTo(Math.cos(a1) * r, Math.sin(a1) * r); c.stroke();
      }
      c.globalCompositeOperation = 'source-over';
    },
    hammer(c, p, t) {
      c.rotate(t * 14 * Math.sign(p.vx || 1) + p.rot);
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(-3, -4, 26, 7);
      c.fillStyle = '#7a4d2a'; c.beginPath(); c.roundRect(-4, -3, 28, 6, 3); c.fill();
      c.fillStyle = '#c99566'; c.fillRect(-4, -3, 28, 1.6);
      c.fillStyle = '#e0b04a'; c.fillRect(16, -3.5, 3, 7);
      c.fillStyle = steel(c, 14); c.strokeStyle = '#2b3242'; c.lineWidth = 1.2;
      c.beginPath(); c.roundRect(-18, -12, 18, 24, 3); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(-16, -10, 4, 20);
    },
    bat(c, p, t, el) {
      const a = Math.atan2(p.vy, p.vx), flap = Math.sin(t * 34 + p.rot * 4);
      const dir = Math.cos(a) < 0 ? -1 : 1;
      c.rotate(clamp(Math.sin(a), -0.6, 0.6) * dir);
      c.scale(dir, 1);
      c.fillStyle = '#2a1f3a';
      for (const s of [-1, 1]) {
        c.save(); c.scale(1, 1);
        c.beginPath(); c.moveTo(0, 0);
        const wy = -10 * flap;
        c.quadraticCurveTo(-4 * s, wy - 4, -16 * s, wy); c.lineTo(-12 * s, wy + 4); c.lineTo(-9 * s, wy + 1); c.lineTo(-6 * s, wy + 5); c.lineTo(-2 * s, 3);
        c.closePath(); c.fill();
        c.restore();
      }
      c.beginPath(); c.ellipse(0, 1, 6, 5, 0, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(-4, -3); c.lineTo(-3, -8); c.lineTo(-1, -4); c.moveTo(4, -3); c.lineTo(3, -8); c.lineTo(1, -4); c.fill();
      c.globalCompositeOperation = 'lighter'; Glow.draw(c, el.color, 2, -1, 10, 0.6); c.globalCompositeOperation = 'source-over';
      c.fillStyle = mixHex(el.color, '#ffffff', 0.5);
      c.beginPath(); c.arc(2.4, -1, 1.3, 0, TAU); c.arc(-1, -1, 1.3, 0, TAU); c.fill();
    },
  };

  // trail particles: r is a fresh random number per frame
  const emit = {
    shuriken(p, fx, r) { if (r < 0.3) fx.add({ kind: 'spark', x: p.x, y: p.y, vx: rand(-60, 60), vy: rand(-60, 60), color: '#e6ecf5', size: 2.5, life: 0.15 }); },
    chakram(p, fx, r, el) { if (r < 0.5) fx.add({ kind: 'spark', x: p.x + rand(-p.r, p.r), y: p.y + rand(-p.r, p.r), vx: rand(-90, 90), vy: rand(-90, 90), color: el.color, size: 3, life: 0.18 }); },
    feather(p, fx, r, el) { if (r < 0.08) fx.add({ kind: 'leaf', x: p.x, y: p.y, vx: rand(-30, 30), vy: rand(-20, 10), g: 120, vr: rand(-6, 6), color: mixHex(el.color, '#ffffff', 0.5), size: 3.5, life: 0.7, add: false }); },
    snowball(p, fx, r) { if (r < 0.5) fx.add({ x: p.x + rand(-6, 6), y: p.y + rand(-6, 6), vx: rand(-30, 30), vy: rand(-10, 40), color: '#ffffff', size: rand(2, 4), life: 0.45, add: false }); },
    comet(p, fx, r, el) { for (let i = 0; i < 2; i++) fx.add({ kind: 'ember', x: p.x + rand(-6, 6), y: p.y + rand(-6, 6), vx: -p.vx * 0.12 + rand(-40, 40), vy: -p.vy * 0.12 + rand(-40, 40), color: pick([el.color, el.deep, '#ffffff']), size: rand(4, 8), life: rand(0.25, 0.45), drag: 2 }); },
    wisp(p, fx, r, el) { if (r < 0.6) fx.add({ x: p.x + rand(-5, 5), y: p.y + rand(-5, 5), vx: rand(-20, 20), vy: -rand(20, 60), color: el.color, size: rand(3, 6), life: 0.45 }); },
    petal(p, fx, r) { if (r < 0.05) fx.add({ kind: 'leaf', x: p.x, y: p.y, vx: rand(-40, 40), vy: rand(-20, 20), g: 160, vr: rand(-8, 8), color: '#ffc4dd', size: 3.5, life: 0.8, add: false }); },
    cannon(p, fx, r) { if (r < 0.55) fx.add({ kind: 'smoke', x: p.x - p.vx * 0.012, y: p.y - p.vy * 0.012, vy: -20, color: '#8a8f99', size: rand(6, 10), life: 0.5, add: false }); },
    plasma(p, fx, r, el) { if (r < 0.7) { const a = rand(0, TAU); fx.add({ kind: 'spark', x: p.x + Math.cos(a) * p.r, y: p.y + Math.sin(a) * p.r, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, color: el.color, size: 2.5, life: 0.16 }); } },
    hammer(p, fx, r) { if (r < 0.2) fx.add({ kind: 'spark', x: p.x, y: p.y, vx: rand(-40, 40), vy: rand(-40, 40), color: '#ffffff', size: 2, life: 0.12 }); },
    bat(p, fx, r, el) { if (r < 0.15) fx.add({ x: p.x, y: p.y, vx: rand(-20, 20), vy: rand(-20, 20), color: el.deep, size: 3, life: 0.35 }); },
  };

  const impact = {
    shuriken(p, x, y, fx) { fx.burst(x, y, '#e6ecf5', 10, 260, { kind: 'spark' }); },
    chakram(p, x, y, fx, el) { fx.burst(x, y, el.color, 10, 240, { kind: 'spark' }); fx.ring(x, y, el.color, 40, 0.25, 4); },
    arrow(p, x, y, fx) { fx.burst(x, y, '#c9a27a', 8, 200, { kind: 'chunk', g: 1200, add: false, size: 3 }); },
    feather(p, x, y, fx, el) { for (let i = 0; i < 4; i++) fx.add({ kind: 'leaf', x, y, vx: rand(-120, 120), vy: rand(-160, 20), g: 260, vr: rand(-8, 8), color: mixHex(el.color, '#ffffff', 0.4), size: 4, life: 0.9, add: false }); },
    snowball(p, x, y, fx) { fx.burst(x, y, '#ffffff', 18, 300, { add: false }); fx.burst(x, y, '#bfe0ff', 8, 200, { add: false }); },
    laser(p, x, y, fx, el) { fx.burst(x, y, el.color, 8, 260, { kind: 'spark' }); fx.ring(x, y, el.color, 26, 0.18, 3); },
    comet(p, x, y, fx, el) { fx.ring(x, y, el.color, 80, 0.35, 8); fx.chunks(x, y, mixHex(el.deep, '#2a1a1a', 0.4), 8, 380, 6); },
    wisp(p, x, y, fx, el) { fx.burst(x, y, el.color, 14, 220); fx.ring(x, y, mixHex(el.color, '#ffffff', 0.5), 34, 0.3, 4); },
    petal(p, x, y, fx) { for (let i = 0; i < 3; i++) fx.add({ kind: 'leaf', x, y, vx: rand(-90, 90), vy: rand(-120, 0), g: 200, vr: rand(-8, 8), color: pick(['#ff8fbf', '#ffd1e4']), size: 4, life: 0.8, add: false }); },
    plane(p, x, y, fx) { fx.burst(x, y, '#ffffff', 8, 180, { add: false }); },
    cannon(p, x, y, fx) { fx.chunks(x, y, '#3a4150', 10, 420, 7); fx.ring(x, y, '#d0d4dc', 90, 0.35, 10); for (let i = 0; i < 6; i++) fx.add({ kind: 'smoke', x: x + rand(-20, 20), y: y + rand(-14, 6), vy: -rand(20, 60), color: '#9aa0aa', size: rand(10, 16), life: 0.7, add: false }); },
    plasma(p, x, y, fx, el) { fx.ring(x, y, el.color, p.r * 1.6, 0.3, 5); },
    hammer(p, x, y, fx) { fx.chunks(x, y, '#9aa7bb', 8, 360, 6); fx.ring(x, y, '#ffffff', 60, 0.25, 6); },
    bat(p, x, y, fx, el) { fx.burst(x, y, el.deep, 10, 200); },
  };

  return { draw, emit, impact, has: st => !!draw[st] };
})();

/* Santa (Winterfest special quest element): gift-box projectiles that burst into wrapping and snow. */
(() => {
  const WRAP = ['#e2394b', '#2fa35a', '#2f7fe0', '#e2394b'];
  MODFX.draw.present = (c, p, t) => {
    const s = p.r * 1.7, col = p.wrap || (p.wrap = WRAP[Math.floor(Math.random() * WRAP.length)]);
    c.rotate(Math.sin(t * 9 + p.r) * 0.5 + (p.vx || 0) * 0.0008 * t * 6);
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(-s / 2 + 2, -s / 2 + 3, s, s);
    c.fillStyle = col; c.fillRect(-s / 2, -s / 2, s, s);
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(-s / 2, -s / 2, s, s * 0.28);
    c.fillStyle = '#ffd34d'; c.fillRect(-s * 0.09, -s / 2, s * 0.18, s); c.fillRect(-s / 2, -s * 0.09, s, s * 0.18);
    c.beginPath(); c.ellipse(-s * 0.18, -s / 2 - 2, s * 0.2, s * 0.13, -0.5, 0, Math.PI * 2); c.ellipse(s * 0.18, -s / 2 - 2, s * 0.2, s * 0.13, 0.5, 0, Math.PI * 2); c.fill();
  };
  MODFX.emit.present = (p, fx, r) => {
    if (r < 0.45) fx.add({ x: p.x + rand(-6, 6), y: p.y + rand(-6, 6), vx: rand(-30, 30), vy: rand(-10, 40), color: '#ffffff', size: rand(2, 3.5), life: 0.5, add: false });
    if (r < 0.12) fx.add({ kind: 'star', x: p.x, y: p.y, vx: rand(-30, 30), vy: rand(-30, 30), color: '#ffd34d', size: 3, vr: 5, life: 0.35, add: true });
  };
  MODFX.impact.present = (p, x, y, fx) => {
    fx.burst(x, y, '#ffffff', 14, 280, { add: false });
    fx.burst(x, y, p.wrap || '#e2394b', 10, 260, { kind: 'chunk', g: 900, add: false, size: 4 });
    fx.burst(x, y, '#ffd34d', 6, 220, { kind: 'star' });
  };
})();

/* Firework (New Year element): little rockets that burst into real shells. */
(() => {
  MODFX.draw.fwrocket = (c, p, t) => {
    const gold = p.mv.golden, s = p.r / 11, a = Math.atan2(p.vy, p.vx), col = gold ? '#ffd15c' : p.fwc || (p.fwc = pick(NY_COLS.slice(1)));
    c.globalCompositeOperation = 'lighter'; Glow.draw(c, gold ? '#ffd15c' : '#ff9a4a', 0, 0, p.r * (gold ? 3.6 : 2.6), 0.55); c.globalCompositeOperation = 'source-over';
    c.rotate(a); c.scale(s, s);
    const fl = 14 + Math.sin(t * 60) * 5;
    c.fillStyle = '#ff9a4a'; c.beginPath(); c.moveTo(-13, -5); c.quadraticCurveTo(-13 - fl, -2, -16 - fl * 1.4, 0); c.quadraticCurveTo(-13 - fl, 2, -13, 5); c.closePath(); c.fill();
    c.fillStyle = '#fff1c4'; c.beginPath(); c.moveTo(-13, -2.6); c.lineTo(-16 - fl * 0.6, 0); c.lineTo(-13, 2.6); c.closePath(); c.fill();
    c.fillStyle = gold ? '#a8721a' : '#31408f'; c.beginPath(); c.moveTo(-13, -5); c.lineTo(-18, -12); c.lineTo(-4, -5); c.moveTo(-13, 5); c.lineTo(-18, 12); c.lineTo(-4, 5); c.fill();
    c.fillStyle = col; c.beginPath(); c.roundRect(-13, -6, 22, 12, 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(-7, -6, 3, 12); c.fillRect(1, -6, 3, 12);
    c.fillStyle = gold ? '#fff6d8' : '#ffe9a8'; c.beginPath(); c.moveTo(8, -8); c.lineTo(20, 0); c.lineTo(8, 8); c.closePath(); c.fill();
  };
  MODFX.emit.fwrocket = (p, fx, r) => {
    if (r < 0.7) fx.add({ kind: 'spark', x: p.x - p.vx * 0.012, y: p.y - p.vy * 0.012, vx: -p.vx * 0.12 + rand(-60, 60), vy: rand(-50, 70), color: r < 0.35 ? '#ffe9a8' : '#ff9a4a', size: rand(2, 4), life: 0.28 });
  };
  // MODFX.impact.fwrocket lives in js/game.js, next to the shells it lights
})();
