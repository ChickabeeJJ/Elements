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

/* Pictures that are painted once and reused (sky, islands, glows, props) live in off-screen
   canvases. When the browser resets the graphics card (driver restart, waking from sleep, too many
   heavy tabs) those canvases come back blank and nothing tells the game, which left the menu and
   the fights on black. Redraw notices the reset, throws every saved picture away, and each one is
   painted again the next time it's needed.
   Redraw.on(fn) registers a cache; `gen` goes up with every reset. */
const Redraw = (() => {
  const fns = [];
  let gen = 0, timer = 0, hiddenAt = 0;
  function now() {
    timer = 0; gen++;
    for (const fn of fns) { try { fn(); } catch (e) { console.error(e); } }
    window.dispatchEvent(new Event('resize'));   // everything that sizes a canvas also repaints it
  }
  const soon = () => { clearTimeout(timer); timer = setTimeout(now, 60); };   // every canvas reports: act once
  window.addEventListener('contextrestored', soon, true);
  // browsers that don't report a reset: start fresh after a long time in the background
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 60000 && !('oncontextrestored' in window || 'oncontextrestored' in HTMLCanvasElement.prototype)) soon();
  });
  return { on(fn) { fns.push(fn); }, now, get gen() { return gen; } };
})();

/* pre-rendered radial glow sprites, cached per color */
const Glow = (() => {
  const cache = new Map();
  Redraw.on(() => cache.clear());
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
   Drop: the game's own drop-down menus. Every <select> in the page is swapped
   for a Drop button the moment it appears (a MutationObserver watches the
   whole page), so no browser or OS picker ever opens, on PC or on phones.
   The hidden <select> stays as the value holder, so code that reads
   .value or listens for input/change keeps working unchanged.
   - PC: a floating menu under (or over) the button. Arrow keys, Home/End,
     type-to-find, Enter or Space to pick, Esc or Tab to close.
   - Touch / narrow screens: a bottom sheet with large rows.
   ========================================================================= */
const Drop = (() => {
  let active = null;   // { sel, btn, pop, items, cleanup }
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const isSheet = () => document.body.classList.contains('touch') || window.innerWidth <= 600 || (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);

  function labelOf(sel) {
    const o = sel.options[sel.selectedIndex];
    return o ? o.textContent : '';
  }
  function titleOf(sel) {
    if (sel.getAttribute('aria-label')) return sel.getAttribute('aria-label').toUpperCase();
    const lbl = sel.closest('label, .me-field, .mm-field');
    const sp = lbl && lbl.querySelector('span, small');
    return sp && sp.textContent.trim() ? sp.textContent.trim().toUpperCase() : 'CHOOSE';
  }
  function sync(sel) {
    const btn = sel && sel._ddBtn;
    if (!btn) return;
    btn.querySelector('.dd-val').textContent = labelOf(sel);
    btn.disabled = sel.disabled;
  }

  function close(refocus) {
    if (!active) return;
    const a = active; active = null;
    a.cleanup();
    a.btn.classList.remove('open');
    a.btn.setAttribute('aria-expanded', 'false');
    a.pop.classList.add('closing');
    setTimeout(() => a.pop.remove(), a.pop.classList.contains('dd-overlay') ? 160 : 0);
    if (refocus && document.contains(a.btn)) a.btn.focus({ preventScroll: true });
  }

  function pick(sel, opt) {
    if (sel.value !== opt.value) {
      sel.value = opt.value;
      sync(sel);
      // both events: some screens listen for input, others for change
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function open(sel, btn, fromKey) {
    if (active && active.sel === sel) { close(true); return; }
    close();
    if (typeof ColourPick !== 'undefined') ColourPick.close();
    if (sel.disabled) return;
    const sheet = isSheet();
    const pop = document.createElement('div');
    pop.className = sheet ? 'dd-overlay' : 'dd-pop';
    const list = document.createElement('div');
    list.className = sheet ? 'dd-sheet' : 'dd-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', titleOf(sel));
    if (sheet) {
      const head = document.createElement('div');
      head.className = 'dd-head';
      head.innerHTML = `<b>${esc(titleOf(sel))}</b><button type="button" class="dd-x" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>`;
      head.querySelector('.dd-x').onclick = e => { e.stopPropagation(); close(true); };
      list.appendChild(head);
    }
    const scroll = document.createElement('div');
    scroll.className = 'dd-scroll';
    const items = [];
    const addOpt = opt => {
      const b = document.createElement('button');
      b.type = 'button';
      const on = opt.value === sel.value;
      b.className = 'dd-opt' + (on ? ' on' : '');
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = -1;
      b.disabled = opt.disabled;
      b.innerHTML = `<span>${esc(opt.textContent)}</span><svg class="dd-chk" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      b.onclick = e => { e.stopPropagation(); pick(sel, opt); close(true); };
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
      } else if (child.tagName === 'OPTION') addOpt(child);
    }
    // long lists get a search box (it never grabs focus on a tap, so no keyboard pops up uninvited)
    let search = null, none = null;
    if (items.length > 10) {
      const wrapS = document.createElement('label');
      wrapS.className = 'dd-search';
      wrapS.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M16 16l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg><input type="text" placeholder="Search" autocomplete="off" spellcheck="false" aria-label="Search the list">';
      search = wrapS.querySelector('input');
      none = document.createElement('div');
      none.className = 'dd-none hidden';
      none.textContent = 'Nothing matches';
      scroll.appendChild(none);
      search.oninput = () => {
        const q = search.value.trim().toLowerCase();
        let shown = 0, grp = null, grpHas = false;
        const endGrp = () => { if (grp) grp.classList.toggle('hidden', !grpHas); };
        for (const el of scroll.children) {
          if (el.classList.contains('dd-grp')) { endGrp(); grp = el; grpHas = false; continue; }
          if (!el.classList.contains('dd-opt')) continue;
          const hit = !q || el.textContent.toLowerCase().includes(q) || (grp && grp.textContent.toLowerCase().includes(q));
          el.classList.toggle('hidden', !hit);
          if (hit) { shown++; grpHas = true; }
        }
        endGrp();
        none.classList.toggle('hidden', shown > 0);
        scroll.scrollTop = 0;
      };
      list.insertBefore(wrapS, list.firstChild && list.firstChild.classList.contains('dd-head') ? list.firstChild.nextSibling : list.firstChild);
    }
    list.appendChild(scroll);
    pop.appendChild(list);
    document.body.appendChild(pop);
    btn.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');

    if (!sheet) {
      const r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.min(Math.max(r.width, 170), vw - 16);
      pop.style.minWidth = w + 'px';
      pop.style.maxWidth = Math.max(w, Math.min(340, vw - 16)) + 'px';
      const below = vh - r.bottom - 10, above = r.top - 10;
      const down = below >= 200 || below >= above;
      const room = Math.max(120, Math.min(300, down ? below : above));
      scroll.style.maxHeight = room + 'px';
      const ph = Math.min(pop.offsetHeight || room, room + 10);
      pop.style.top = (down ? r.bottom + 4 : Math.max(8, r.top - ph - 4)) + 'px';
      pop.style.left = clamp(r.left, 8, Math.max(8, vw - (pop.offsetWidth || w) - 8)) + 'px';
      pop.classList.toggle('up', !down);
    } else {
      pop.onclick = e => { if (e.target === pop) close(true); };
    }

    let idx = items.findIndex(x => x.classList.contains('on'));
    if (idx < 0) idx = 0;
    const cur = items[idx];
    if (cur) cur.scrollIntoView({ block: sheet ? 'center' : 'nearest' });
    const usable = b => !b.disabled && !b.classList.contains('hidden');
    const focusAt = (i, d = 1) => {
      if (!items.some(usable)) return;
      for (let n = 0; n < items.length; n++) {
        const k = ((i + n * d) % items.length + items.length) % items.length;
        if (usable(items[k])) { idx = k; break; }
      }
      items[idx].focus({ preventScroll: true });
      items[idx].scrollIntoView({ block: 'nearest' });
    };
    // keyboard users land on the current choice; a tap leaves focus alone (no outline flash)
    if (fromKey || !sheet) setTimeout(() => { if (active && active.pop === pop) focusAt(idx); }, 0);

    let typed = '', typedT = 0;
    const onKey = e => {
      const k = e.key;
      if (k !== 'Tab') e.stopPropagation();   // while a menu is open, keys belong to it, not the game or editor behind
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (k === 'Tab') { close(); return; }
      const inSearch = search && document.activeElement === search;
      if (inSearch) {
        if (k === 'ArrowDown' || k === 'Enter') { e.preventDefault(); const first = items.findIndex(usable); if (first >= 0) { if (k === 'Enter' && items.filter(usable).length === 1) items[first].click(); else focusAt(first); } }
        return;   // letters go into the search box
      }
      if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); focusAt(idx + (k === 'ArrowDown' ? 1 : -1), k === 'ArrowDown' ? 1 : -1); return; }
      if (k === 'Home' || k === 'End') { e.preventDefault(); e.stopPropagation(); focusAt(k === 'Home' ? 0 : items.length - 1, k === 'Home' ? 1 : -1); return; }
      if ((k === 'Enter' || k === ' ') && items.includes(document.activeElement)) { e.preventDefault(); e.stopPropagation(); document.activeElement.click(); return; }
      if (k.length === 1 && /\S/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.stopPropagation();
        const now = performance.now();
        typed = (now - typedT < 700 ? typed : '') + k.toLowerCase(); typedT = now;
        const hit = items.findIndex(b => usable(b) && b.textContent.trim().toLowerCase().startsWith(typed));
        if (hit >= 0) focusAt(hit);
      }
    };
    const onDown = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(); };
    // a fixed menu would drift away from its button if the page behind it scrolls
    const onScroll = e => { if (!sheet && !pop.contains(e.target)) close(); };
    // a phone's keyboard opening (for search) resizes the page, so the centred menu stays open
    const onResize = () => { if (!sheet) close(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    active = {
      sel, btn, pop, items,
      cleanup() {
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('pointerdown', onDown, true);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onResize);
      },
    };
  }

  function upgrade(sel) {
    if (sel._ddBtn || sel.dataset.ddSkip != null) return;
    const wrap = document.createElement('div');
    wrap.className = 'dd';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dd-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    if (sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
    btn.innerHTML = `<span class="dd-val"></span><svg class="dd-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    btn.onclick = e => { e.preventDefault(); e.stopPropagation(); open(sel, btn, e.detail === 0); };
    btn.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); if (!active || active.sel !== sel) open(sel, btn, true); }
    };
    // the real <select> becomes a hidden value holder: no focus, no taps, no native picker
    sel.classList.add('dd-native');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');
    sel.inert = true;
    sel._ddBtn = btn;
    sel.addEventListener('change', () => sync(sel));
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    wrap.appendChild(btn);
    // a tap on the field's label opens our menu, not the browser's
    const lbl = wrap.closest('label');
    if (lbl && !lbl._ddLbl) {
      lbl._ddLbl = true;
      lbl.addEventListener('click', e => {
        if (e.target.tagName === 'SELECT') { e.preventDefault(); return; }   // the label's own forwarded click
        if (e.target.closest('.dd-btn, input, textarea, button, a')) return;
        const s = lbl.querySelector('select.dd-native');
        if (!s) return;
        e.preventDefault();
        open(s, s._ddBtn, false);
      });
    }
    sync(sel);
  }
  function enhance(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.tagName === 'SELECT') upgrade(root);
    root.querySelectorAll('select').forEach(upgrade);
  }

  // every select, wherever and whenever it is added, gets the built-in menu
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    const watch = () => {
      enhance(document.body);
      new MutationObserver(muts => {
        for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) enhance(n);
        // a menu whose select left the page closes with it
        if (active && !document.contains(active.sel)) close();
      }).observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
  }

  return { enhance, close, sync, get isOpen() { return !!active; } };
})();

/* ------------------------------------------------------------------ built-in colour picker
   Every <input type="color"> becomes the game's own picker, so it looks and works the same on
   every phone and computer. The input stays as the hidden value holder: picks fire input (live,
   while dragging) and change (when the picker closes), so screens keep their own listeners.
   On PC it opens under its button; on touch screens it opens as a centred card.
   Pick from swatches, drag the shade square and hue bar, or type a hex code. */
const ColourPick = (() => {
  const SWATCHES = ['#ffffff', '#c6ccdc', '#7d8597', '#3b4150', '#16181f', '#000000',
    '#ff4d4d', '#ff8a3d', '#ffcf4a', '#b6f04a', '#4ade80', '#2ec4a6',
    '#4dd2ff', '#3b82f6', '#6d5dfc', '#a855f7', '#ff6bd5', '#ff6b8a',
    '#7a1f2b', '#7a4a1f', '#5c5a1a', '#1f5c34', '#1f3f7a', '#4a1f7a'];
  let active = null;
  const isCard = () => document.body.classList.contains('touch') || window.innerWidth <= 600 || (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
  const HEXRE = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;
  const normHex = s => {
    const m = HEXRE.exec(String(s || '').trim());
    if (!m) return null;
    let h = m[1].toLowerCase();
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return '#' + h;
  };
  function toHsv(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx };
  }
  function toHex({ h, s, v }) {
    const f = k => { const x = (k + h / 60) % 6; return v - v * s * Math.max(0, Math.min(x, 4 - x, 1)); };
    return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
  }
  const titleOf = inp => {
    const l = inp.getAttribute('aria-label') || '';
    return (l || 'Colour').toUpperCase();
  };
  function sync(inp) {
    const b = inp._cpBtn;
    if (!b) return;
    const v = normHex(inp.value) || '#000000';
    b.querySelector('.cp-sw').style.background = v;
    b.querySelector('.cp-hex').textContent = v.toUpperCase();
  }
  function close(refocus) {
    if (!active) return;
    const a = active; active = null;
    a.cleanup();
    a.btn.classList.remove('open');
    a.btn.setAttribute('aria-expanded', 'false');
    a.pop.classList.add('closing');
    setTimeout(() => a.pop.remove(), a.card ? 160 : 0);
    if (a.inp.value !== a.start) a.inp.dispatchEvent(new Event('change', { bubbles: true }));
    if (refocus && document.contains(a.btn)) a.btn.focus({ preventScroll: true });
  }
  function open(inp, btn) {
    if (active && active.inp === inp) { close(true); return; }
    close();
    if (typeof Drop !== 'undefined') Drop.close();
    if (inp.disabled) return;
    inp.dispatchEvent(new FocusEvent('focus'));   // screens that snapshot for undo on focus still get it
    const card = isCard();
    const start = normHex(inp.value) || '#000000';
    let hsv = toHsv(start);
    const pop = document.createElement('div');
    pop.className = card ? 'dd-overlay cp-overlay' : 'cp-pop';
    pop.innerHTML = `<div class="cp-box" role="dialog" aria-label="${titleOf(inp)}">
      ${card ? `<div class="dd-head"><b>${titleOf(inp)}</b><button type="button" class="dd-x" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button></div>` : ''}
      <div class="cp-body">
        <div class="cp-sv" tabindex="0" aria-label="Shade"><i class="cp-dot"></i></div>
        <div class="cp-hue" tabindex="0" aria-label="Hue"><i class="cp-knob"></i></div>
        <div class="cp-sws">${SWATCHES.map(c => `<button type="button" class="cp-s" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
        <div class="cp-foot"><span class="cp-prev"><i class="cp-old" style="background:${start}"></i><i class="cp-new"></i></span><label class="cp-in"><span>#</span><input type="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex code"></label>${card ? '<button type="button" class="btn primary small cp-ok"><b>DONE</b></button>' : ''}</div>
      </div></div>`;
    document.body.appendChild(pop);
    const sv = pop.querySelector('.cp-sv'), dot = pop.querySelector('.cp-dot'), hue = pop.querySelector('.cp-hue'), knob = pop.querySelector('.cp-knob');
    const hexIn = pop.querySelector('.cp-in input'), nw = pop.querySelector('.cp-new');
    const paint = (fromText) => {
      const hex = toHex(hsv);
      sv.style.background = `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, rgba(255,255,255,0)), hsl(${hsv.h}, 100%, 50%)`;
      dot.style.left = hsv.s * 100 + '%'; dot.style.top = (1 - hsv.v) * 100 + '%';
      dot.style.background = hex;
      knob.style.left = hsv.h / 360 * 100 + '%';
      knob.style.background = `hsl(${hsv.h}, 100%, 50%)`;
      nw.style.background = hex;
      if (!fromText) hexIn.value = hex.slice(1).toUpperCase();
      pop.querySelectorAll('.cp-s').forEach(s => s.classList.toggle('on', s.dataset.c === hex));
    };
    const commit = (hex, fromText) => {
      if (fromText !== 'keep') { const n = toHsv(hex); if (n.s === 0 || n.v === 0) n.h = hsv.h; hsv = n; }   // greys keep the hue you were on
      paint(fromText === true);
      const out = toHex(hsv);
      if (inp.value !== out) { inp.value = out; sync(inp); inp.dispatchEvent(new Event('input', { bubbles: true })); }
    };
    const fromHsv = () => commit(toHex(hsv), 'keep');
    // drag on the shade square and the hue bar
    const drag = (el, fn) => {
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (el.setPointerCapture && e.pointerId != null) try { el.setPointerCapture(e.pointerId); } catch (_) {}
        const move = ev => { const r = el.getBoundingClientRect(); fn(Math.max(0, Math.min(1, (ev.clientX - r.left) / (r.width || 1))), Math.max(0, Math.min(1, (ev.clientY - r.top) / (r.height || 1)))); fromHsv(); };
        move(e);
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
    };
    drag(sv, (x, y) => { hsv.s = x; hsv.v = 1 - y; });
    drag(hue, x => { hsv.h = Math.min(359.9, x * 360); });
    sv.onkeydown = e => {
      const d = e.shiftKey ? 0.1 : 0.02, k = e.key;
      if (k === 'ArrowLeft') hsv.s = Math.max(0, hsv.s - d); else if (k === 'ArrowRight') hsv.s = Math.min(1, hsv.s + d);
      else if (k === 'ArrowUp') hsv.v = Math.min(1, hsv.v + d); else if (k === 'ArrowDown') hsv.v = Math.max(0, hsv.v - d); else return;
      e.preventDefault(); fromHsv();
    };
    hue.onkeydown = e => {
      const d = e.shiftKey ? 20 : 4, k = e.key;
      if (k === 'ArrowLeft' || k === 'ArrowDown') hsv.h = (hsv.h - d + 360) % 360; else if (k === 'ArrowRight' || k === 'ArrowUp') hsv.h = (hsv.h + d) % 360; else return;
      e.preventDefault(); fromHsv();
    };
    pop.querySelectorAll('.cp-s').forEach(s => s.onclick = e => { e.stopPropagation(); commit(s.dataset.c); });
    hexIn.oninput = () => { const h = normHex(hexIn.value); hexIn.parentNode.classList.toggle('bad', !h && hexIn.value.length > 0); if (h && hexIn.value.replace('#', '').length === 6) commit(h, true); };
    hexIn.onblur = () => paint();
    const x = pop.querySelector('.dd-x'); if (x) x.onclick = e => { e.stopPropagation(); close(true); };
    const ok = pop.querySelector('.cp-ok'); if (ok) ok.onclick = e => { e.stopPropagation(); close(true); };
    paint();
    btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
    if (!card) {
      const r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
      const w = pop.offsetWidth || 248, h = pop.offsetHeight || 300;
      const down = vh - r.bottom - 8 >= h || vh - r.bottom >= r.top;
      pop.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
      pop.style.top = (down ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + 'px';
      pop.classList.toggle('up', !down);
      setTimeout(() => { if (active && active.pop === pop) sv.focus({ preventScroll: true }); }, 0);
    } else pop.onclick = e => { if (e.target === pop) close(true); };
    const onKey = e => {
      if (e.key === 'Tab') return;
      e.stopPropagation();   // keys belong to the picker, not the game or editor behind it
      if (e.key === 'Escape') { e.preventDefault(); if (inp.value !== start) { hsv = toHsv(start); fromHsv(); } close(true); }
      else if (e.key === 'Enter' && document.activeElement !== hexIn) { e.preventDefault(); close(true); }
      else if (e.key === 'Enter') { e.preventDefault(); hexIn.blur(); }
    };
    const onDown = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(); };
    const onScroll = e => { if (!card && !pop.contains(e.target)) close(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    active = { inp, btn, pop, card, start, cleanup() {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
    } };
  }
  function upgrade(inp) {
    if (inp._cpBtn || inp.type !== 'color') return;
    const wrap = document.createElement('span');
    wrap.className = 'cp';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cp-btn';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', inp.getAttribute('aria-label') || 'Colour');
    btn.innerHTML = '<span class="cp-sw"></span><span class="cp-hex"></span>';
    btn.onclick = e => { e.preventDefault(); e.stopPropagation(); open(inp, btn); };
    inp.classList.add('dd-native');
    inp.tabIndex = -1;
    inp.setAttribute('aria-hidden', 'true');
    inp.inert = true;
    inp._cpBtn = btn;
    inp.addEventListener('input', () => sync(inp));
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);
    wrap.appendChild(btn);
    sync(inp);
  }
  function enhance(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.tagName === 'INPUT') upgrade(root);
    root.querySelectorAll('input[type="color"]').forEach(upgrade);
  }
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    const watch = () => {
      enhance(document.body);
      new MutationObserver(muts => {
        for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) enhance(n);
        if (active && !document.contains(active.inp)) close();
      }).observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
  }
  return { enhance, close, sync, get isOpen() { return !!active; }, toHsv, toHex };
})();

/* The game's own sliders: range inputs are drawn by css/style.css (.mod-sl); this keeps the filled
   part of the track (--p) following the knob as it moves. */
document.addEventListener('input', e => {
  const t = e.target;
  if (t && t.type === 'range') { const lo = +t.min || 0, hi = +t.max || 100; t.style.setProperty('--p', ((+t.value - lo) / (hi - lo || 1) * 100).toFixed(1) + '%'); }
}, true);
