'use strict';
// older Safari / Firefox lack CanvasRenderingContext2D.roundRect: fall back to a simple rounded path
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rr = Array.isArray(r) ? r : [r, r, r, r];
    const [tl, tr, br, bl] = rr.length === 4 ? rr : [rr[0], rr[0], rr[0], rr[0]];
    this.moveTo(x + tl, y); this.lineTo(x + w - tr, y); this.quadraticCurveTo(x + w, y, x + w, y + tr);
    this.lineTo(x + w, y + h - br); this.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    this.lineTo(x + bl, y + h); this.quadraticCurveTo(x, y + h, x, y + h - bl);
    this.lineTo(x, y + tl); this.quadraticCurveTo(x, y, x + tl, y);
    return this;
  };
}
/* =========================================================================
   Small shared helpers: math, easing, seeded random, color utilities.
   ========================================================================= */

const TAU = Math.PI * 2;
const W = 1600;          // logical world width
const H = 900;           // logical world height

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = t => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/* deterministic generator so stages always lay out the same way */
function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* closest distance from point p to segment ab, plus the param t along ab */
function segPointDist(ax, ay, bx, by, px, py) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1e-6;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  const cx = ax + dx * t, cy = ay + dy * t;
  return { d: Math.hypot(px - cx, py - cy), t };
}

/* closest approach between two segments (approximate, sampled on the moving one) */
function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
  let best = Infinity, bt = 0, bu = 0;
  const N = 6;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const px = lerp(ax, bx, t), py = lerp(ay, by, t);
    const r = segPointDist(cx, cy, dx, dy, px, py);
    if (r.d < best) { best = r.d; bt = t; bu = r.t; }
  }
  return { d: best, t: bt, u: bu };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const c = A.map((v, i) => Math.round(lerp(v, B[i], t)));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}

/* pre-rendered radial glow sprites, cached per color */
const Glow = (() => {
  const cache = new Map();
  function get(color) {
    let c = cache.get(color);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, rgba(color, 1));
    grd.addColorStop(0.25, rgba(color, 0.55));
    grd.addColorStop(0.6, rgba(color, 0.12));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    cache.set(color, c);
    return c;
  }
  function draw(ctx, color, x, y, r, alpha = 1) {
    if (alpha <= 0 || r <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(get(color), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }
  return { get, draw };
})();

/* CanvasRenderingContext2D.roundRect for older browsers */
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(typeof r === 'number' ? r : 0, w / 2, h / 2);
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}

function fmt(n) {
  return n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.floor(n));
}

/* =========================================================================
   Drop: built-in custom dropdown menus replacing native <select> popups on
   both PC (anchored floating menu) and mobile (touch-friendly sheet picker).
   ========================================================================= */
const Drop = (() => {
  let active = null; // { sel, btn, pop, sheet, onKey, onDown }

  function close() {
    if (!active) return;
    const a = active; active = null;
    a.btn.classList.remove('open');
    a.btn.setAttribute('aria-expanded', 'false');
    if (a.pop) a.pop.remove();
    window.removeEventListener('keydown', a.onKey, true);
    window.removeEventListener('pointerdown', a.onDown, true);
    window.removeEventListener('resize', close);
  }

  function labelOf(sel) {
    const o = sel.options[sel.selectedIndex];
    return o ? o.textContent : '';
  }

  function titleOf(sel) {
    if (sel.getAttribute('aria-label')) return sel.getAttribute('aria-label').toUpperCase();
    const lbl = sel.closest('label');
    const sp = lbl && lbl.querySelector('span');
    return sp && sp.textContent.trim() ? sp.textContent.trim().toUpperCase() : 'SELECT';
  }

  function open(sel, btn) {
    if (active && active.sel === sel) { close(); return; }
    close();
    const isMobile = document.body.classList.contains('touch') || window.innerWidth <= 600;
    const pop = document.createElement('div');
    pop.className = isMobile ? 'dd-overlay' : 'dd-pop';
    pop.setAttribute('role', 'listbox');

    const list = document.createElement('div');
    list.className = isMobile ? 'dd-sheet' : 'dd-list';

    if (isMobile) {
      const head = document.createElement('div');
      head.className = 'dd-head';
      head.innerHTML = `<b>${titleOf(sel)}</b><button type="button" class="dd-x" aria-label="Close">✕</button>`;
      head.querySelector('.dd-x').onclick = () => close();
      list.appendChild(head);
    }

    const scroll = document.createElement('div');
    scroll.className = 'dd-scroll';

    const items = [];
    const addOpt = opt => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'dd-opt' + (opt.value === sel.value ? ' on' : '');
      b.dataset.v = opt.value;
      b.innerHTML = `<span>${opt.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>${opt.value === sel.value ? '<i class="dd-chk">✓</i>' : ''}`;
      b.onclick = e => {
        e.stopPropagation();
        if (sel.value !== opt.value) {
          sel.value = opt.value;
          btn.querySelector('.dd-val').textContent = opt.textContent;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        close();
        btn.focus();
      };
      scroll.appendChild(b);
      items.push(b);
    };

    for (const child of sel.children) {
      if (child.tagName === 'OPTGROUP') {
        const g = document.createElement('div');
        g.className = 'dd-grp';
        g.textContent = child.label;
        scroll.appendChild(g);
        for (const o of child.children) if (o.tagName === 'OPTION') addOpt(o);
      } else if (child.tagName === 'OPTION') {
        addOpt(child);
      }
    }

    list.appendChild(scroll);
    pop.appendChild(list);
    document.body.appendChild(pop);

    btn.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');

    if (!isMobile) {
      const r = btn.getBoundingClientRect();
      const vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.max(r.width, 160);
      pop.style.minWidth = Math.min(w, vw - 16) + 'px';
      pop.style.maxWidth = Math.min(320, vw - 16) + 'px';
      const ph = Math.min(280, pop.offsetHeight || 240);
      const below = vh - r.bottom - 8;
      const above = r.top - 8;
      const top = below >= ph || below >= above ? Math.min(r.bottom + 4, vh - ph - 8) : Math.max(8, r.top - ph - 4);
      const left = clamp(r.left, 8, Math.max(8, vw - Math.max(w, pop.offsetWidth) - 8));
      pop.style.top = top + 'px';
      pop.style.left = left + 'px';
      scroll.style.maxHeight = Math.max(120, Math.min(260, (below >= above ? below : above) - 8)) + 'px';
    } else {
      pop.onclick = e => { if (e.target === pop) close(); };
    }

    const curEl = scroll.querySelector('.dd-opt.on');
    if (curEl) curEl.scrollIntoView({ block: 'nearest' });

    let idx = Math.max(0, items.findIndex(x => x.classList.contains('on')));
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[idx] && items[idx].focus();
      } else if (e.key === 'Enter' && document.activeElement && items.includes(document.activeElement)) {
        e.preventDefault(); document.activeElement.click();
      }
    };
    const onDown = e => {
      if (!pop.contains(e.target) && !btn.contains(e.target)) close();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', close);
    active = { sel, btn, pop, onKey, onDown };
  }

  function enhance(root) {
    if (!root) return;
    root.querySelectorAll('select').forEach(sel => {
      if (sel.dataset.ddDone) return;
      sel.dataset.ddDone = '1';
      sel.classList.add('dd-native');
      const wrap = document.createElement('div');
      wrap.className = 'dd';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dd-btn';
      btn.setAttribute('aria-haspopup', 'listbox');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = `<span class="dd-val"></span><span class="dd-chev" aria-hidden="true">▾</span>`;
      btn.querySelector('.dd-val').textContent = labelOf(sel);
      btn.onclick = e => { e.preventDefault(); e.stopPropagation(); open(sel, btn); };
      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      wrap.appendChild(btn);
    });
  }

  return { enhance, close };
})();

