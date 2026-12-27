'use strict';
/* =========================================================================
   Cosmetics and items (the Shop)
   - COLOURS: the hero's body colour (shade is derived)
   - HATS:    accessories worn on the head, drawn on the ragdoll in play
   - ITEMS:   one-run boosts, bought with gems and armed for the next run
   Event exclusives (`event: 'winterfest' | 'newyear'`) can't be bought with gems: they are
   earned in that event (chapter milestones, or its token shop).
   ========================================================================= */

const COLOURS = [
  { id: 'snow', name: 'Snow', body: '#f4f4f4', price: 0 },
  { id: 'ash', name: 'Ash', body: '#9aa1ad', price: 120 },
  { id: 'sky', name: 'Sky', body: '#9fd4ff', price: 150 },
  { id: 'mint', name: 'Mint', body: '#a8f0cf', price: 150 },
  { id: 'peach', name: 'Peach', body: '#ffc6a3', price: 150 },
  { id: 'rose', name: 'Rose', body: '#ffa8c8', price: 180 },
  { id: 'lilac', name: 'Lilac', body: '#c9b2ff', price: 180 },
  { id: 'sun', name: 'Sunflower', body: '#ffe27a', price: 200 },
  { id: 'jade', name: 'Jade', body: '#5fcf97', price: 240 },
  { id: 'cobalt', name: 'Cobalt', body: '#5b8cff', price: 260 },
  { id: 'ember', name: 'Ember', body: '#ff7a59', price: 260 },
  { id: 'onyx', name: 'Onyx', body: '#3b3f4a', price: 320 },
  // Winterfest exclusives (event token shop)
  { id: 'holly', name: 'Holly Red', body: '#e2394b', event: 'winterfest', tokens: 160 },
  { id: 'evergreen', name: 'Evergreen', body: '#2f9e62', event: 'winterfest', tokens: 160 },
  { id: 'gingerbread', name: 'Gingerbread', body: '#c47a43', event: 'winterfest', tokens: 200 },
  { id: 'frostbite', name: 'Frostbite', body: '#bff0ff', event: 'winterfest', tokens: 220, glow: '#7fe0ff' },
  // New Year exclusives (Spark Shop)
  { id: 'champagne', name: 'Champagne', body: '#f2d98c', event: 'newyear', tokens: 160 },
  { id: 'confetti', name: 'Confetti Pink', body: '#ff6fae', event: 'newyear', tokens: 160 },
  { id: 'silver', name: 'Disco Silver', body: '#c3cde6', event: 'newyear', tokens: 180, glow: '#eaf0ff' },
  { id: 'midnight', name: 'Midnight', body: '#31408f', event: 'newyear', tokens: 220, glow: '#8fa2ff' },
  { id: 'aurora', name: 'Aurora', body: '#58dfae', event: 'newyear', tokens: 220, glow: '#8affd8' },
];

const HATS = [
  { id: 'party', name: 'Party Hat', price: 140 },
  { id: 'cat', name: 'Cat Ears', price: 160 },
  { id: 'headphones', name: 'Headphones', price: 200 },
  { id: 'cowboy', name: 'Ranger Hat', price: 240 },
  { id: 'viking', name: 'Horned Helm', price: 300 },
  { id: 'wizard', name: 'Star Hat', price: 340 },
  { id: 'crown', name: 'Crown', price: 450 },
  { id: 'halo', name: 'Halo', price: 520 },
  // Winterfest exclusives: milestones in the event chapter, plus one in the token shop
  { id: 'elf', name: 'Elf Cap', event: 'winterfest', how: 'Clear Winterfest stage 5' },
  { id: 'antlers', name: 'Reindeer Antlers', event: 'winterfest', how: 'Clear Winterfest stage 10' },
  { id: 'tophat', name: 'Frosty Top Hat', event: 'winterfest', how: 'Clear Winterfest stage 15' },
  { id: 'santa', name: 'Festive Hat', event: 'winterfest', how: 'Clear Winterfest stage 20' },
  { id: 'beanie', name: 'Pom Beanie', event: 'winterfest', tokens: 240 },
  // New Year exclusives: four in the Spark Shop, one for a three-star Midnight Rush, one for owning everything the Spark Shop sells to wear
  { id: 'nyglasses', name: 'Year Glasses', event: 'newyear', tokens: 200 },
  { id: 'nydisco', name: 'Disco Ball', event: 'newyear', tokens: 260 },
  { id: 'nyrocket', name: 'Rocket Hat', event: 'newyear', tokens: 280 },
  { id: 'nycrown', name: 'Firework Crown', event: 'newyear', tokens: 320 },
  { id: 'nytopper', name: 'Midnight Topper', event: 'newyear', how: 'Earn 3 stars in Midnight Rush' },
  { id: 'nyhalo', name: 'Sparkler Halo', event: 'newyear', how: 'Collect every colour and hat in the Spark Shop' },
];

// one-run boosts: arm up to two, they are used up when the next stage, Endless run or
// event stage starts (never in the Arena, where fights are even)
const ITEMS = [
  { id: 'tonic', name: 'Health Tonic', desc: '+30% max health for one run', price: 60, icon: 'heart', color: '#ff6b81' },
  { id: 'charm', name: 'Power Charm', desc: '+20% damage for one run', price: 80, icon: 'burst', color: '#ffb347' },
  { id: 'clover', name: 'Lucky Clover', desc: '+50% gems from one run', price: 70, icon: 'gem', color: '#7ee081' },
  { id: 'boots', name: 'Swift Boots', desc: '+15% speed and jump for one run', price: 60, icon: 'wing', color: '#59d0ff' },
  { id: 'feather', name: 'Guardian Feather', desc: 'Once, when you would be knocked out or fall, you come back at half health', price: 120, icon: 'heal', color: '#e8dcff' },
  { id: 'crystal', name: 'Focus Crystal', desc: 'Abilities recharge 20% faster for one run', price: 90, icon: 'prism', color: '#a98bff' },
];
const ITEM_ARM_MAX = 2;

const COLOUR_BY_ID = Object.fromEntries(COLOURS.map(c => [c.id, c]));
const HAT_BY_ID = Object.fromEntries(HATS.map(h => [h.id, h]));
const ITEM_BY_ID = Object.fromEntries(ITEMS.map(i => [i.id, i]));

const Cosmetics = (() => {
  const st = () => Save.data.cos;
  const inv = () => Save.data.items;

  /* --------------------------------------------------------- ownership */
  const ownsColour = id => id === 'snow' || st().colours.includes(id);
  const ownsHat = id => st().hats.includes(id);
  function grant(kind, id) {
    const list = kind === 'hat' ? st().hats : st().colours;
    if (list.includes(id)) return false;
    list.push(id); Save.save(); return true;
  }
  function buy(kind, id) {
    const def = kind === 'hat' ? HAT_BY_ID[id] : COLOUR_BY_ID[id];
    if (!def || def.event || (kind === 'hat' ? ownsHat(id) : ownsColour(id)) || Save.data.essence < def.price) return false;
    Save.data.essence -= def.price;
    return grant(kind, id);
  }
  function equip(kind, id) {
    if (kind === 'hat') { if (id && !ownsHat(id)) return false; st().hat = id || null; }
    else { if (!ownsColour(id)) return false; st().colour = id; }
    Save.save(); return true;
  }
  const colour = () => COLOUR_BY_ID[st().colour] || COLOURS[0];
  const hat = () => (st().hat && ownsHat(st().hat) ? st().hat : null);
  const shadeOf = body => mixHex(body, '#000000', 0.2);

  /* ------------------------------------------------------------- items */
  const count = id => inv().n[id] || 0;
  function buyItem(id) {
    const it = ITEM_BY_ID[id];
    if (!it || Save.data.essence < it.price) return false;
    Save.data.essence -= it.price; inv().n[id] = count(id) + 1; Save.save(); return true;
  }
  const armed = () => inv().armed.filter(id => count(id) > 0);
  function toggleArm(id) {
    const a = inv().armed;
    if (a.includes(id)) { inv().armed = a.filter(x => x !== id); Save.save(); return true; }
    if (count(id) <= 0 || armed().length >= ITEM_ARM_MAX) return false;
    a.push(id); Save.save(); return true;
  }
  // called when a run starts: spends the armed items and returns their effects
  function consume() {
    const used = armed();
    for (const id of used) inv().n[id] = count(id) - 1;
    inv().armed = inv().armed.filter(id => count(id) > 0);
    if (used.length) Save.save();
    return used;
  }

  /* ------------------------------------------------------------ hats */
  // The head is a rounded block: (x - hr .. x + hr) wide, its top at y - 1.05 hr, corner radius 0.8 hr.
  // capPath traces that outline from one side, over the top, to the other, `out` px outside it,
  // down to `depth` below the top, so hats sit ON the head instead of hovering over it.
  function capPath(ctx, x, top, hr, depth, out = 0, lift = 0) {
    const r = hr * 0.8 + out, L = x - hr - out, R = x + hr + out, T = top - out - lift;
    ctx.beginPath();
    ctx.moveTo(L, top + depth);
    ctx.lineTo(L, T + r);
    ctx.quadraticCurveTo(L, T, L + r, T);
    ctx.lineTo(R - r, T);
    ctx.quadraticCurveTo(R, T, R, T + r);
    ctx.lineTo(R, top + depth);
    ctx.quadraticCurveTo(x, top + depth + hr * 0.12, L, top + depth);   // the rim follows the brow, a touch lower in the middle
    ctx.closePath();
  }
  function headband(ctx, x, top, hr, depth, out, w, col) {
    const r = hr * 0.8 + out, L = x - hr - out, R = x + hr + out, T = top - out;
    ctx.strokeStyle = col; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(L, top + depth); ctx.lineTo(L, T + r); ctx.quadraticCurveTo(L, T, L + r, T); ctx.lineTo(R - r, T); ctx.quadraticCurveTo(R, T, R, T + r); ctx.lineTo(R, top + depth); ctx.stroke();
  }
  const shade = (ctx, x, y0, y1, a, b) => { const g = ctx.createLinearGradient(x, y0, x, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
  function fluff(ctx, cx, cy, r) {   // a soft round pom-pom
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.75, '#f1f4f8'); g.addColorStop(1, '#d5dde8');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  }

  // draws a hat on a head centred at (x, y) of radius hr, facing f (1 right, -1 left)
  function drawHat(ctx, id, x, y, hr, f, time, s = 1) {
    if (!id) return;
    const top = y - hr * 1.05;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    switch (id) {
      case 'santa': {
        // one smooth cap: rises over the crown and drapes down the back to a pom-pom, fur brim on the brow
        const b = -f, sway = Math.sin(time * 2.6) * 1.2 * s;
        const tipX = x + b * hr * 1.22 + sway, tipY = top + hr * 0.28;
        ctx.fillStyle = shade(ctx, x, top - hr * 0.9, top + hr * 0.5, '#ec4457', '#b51c31');
        ctx.beginPath();
        ctx.moveTo(x - b * hr * 1.04, top + hr * 0.4);
        ctx.bezierCurveTo(x - b * hr * 1.08, top - hr * 0.45, x - b * hr * 0.35, top - hr * 0.88, x + b * hr * 0.3, top - hr * 0.78);
        ctx.bezierCurveTo(x + b * hr * 0.85, top - hr * 0.7, x + b * hr * 1.2, top - hr * 0.3, tipX, tipY);
        ctx.quadraticCurveTo(x + b * hr * 1.0, top + hr * 0.12, x + b * hr * 1.04, top + hr * 0.4);
        ctx.closePath(); ctx.fill();
        // soft highlight along the crown
        ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = hr * 0.1;
        ctx.beginPath(); ctx.moveTo(x - b * hr * 0.75, top - hr * 0.2); ctx.quadraticCurveTo(x - b * hr * 0.2, top - hr * 0.7, x + b * hr * 0.45, top - hr * 0.62); ctx.stroke();
        // fur brim wrapping the brow
        ctx.fillStyle = shade(ctx, x, top + hr * 0.22, top + hr * 0.66, '#ffffff', '#d9e0ea');
        ctx.beginPath(); ctx.roundRect(x - hr * 1.1, top + hr * 0.24, hr * 2.2, hr * 0.42, hr * 0.21); ctx.fill();
        fluff(ctx, tipX, tipY + hr * 0.04, hr * 0.24);
        break;
      }
      case 'beanie': {
        // a smooth knitted dome, faint knit ribs, a ribbed cuff and a pom-pom
        const dome = () => { ctx.beginPath(); ctx.moveTo(x - hr * 1.06, top + hr * 0.42); ctx.bezierCurveTo(x - hr * 1.1, top - hr * 0.78, x + hr * 1.1, top - hr * 0.78, x + hr * 1.06, top + hr * 0.42); ctx.closePath(); };
        dome(); ctx.fillStyle = shade(ctx, x, top - hr * 0.5, top + hr * 0.5, '#ea4a5c', '#bd2236'); ctx.fill();
        ctx.save(); dome(); ctx.clip();
        ctx.strokeStyle = 'rgba(0,0,0,0.09)'; ctx.lineWidth = Math.max(1, hr * 0.06);
        for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(x + k * hr * 0.3, top + hr * 0.42); ctx.quadraticCurveTo(x + k * hr * 0.22, top - hr * 0.1, x + k * hr * 0.06, top - hr * 0.5); ctx.stroke(); }
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.ellipse(x - hr * 0.35, top - hr * 0.2, hr * 0.32, hr * 0.14, -0.4, 0, TAU); ctx.fill();
        ctx.restore();
        // ribbed cuff
        ctx.fillStyle = shade(ctx, x, top + hr * 0.26, top + hr * 0.66, '#f7f7f9', '#d6dce5');
        ctx.beginPath(); ctx.roundRect(x - hr * 1.08, top + hr * 0.28, hr * 2.16, hr * 0.38, hr * 0.17); ctx.fill();
        ctx.strokeStyle = 'rgba(150,160,180,0.3)'; ctx.lineWidth = Math.max(1, s * 0.6);
        for (let k = -3; k <= 3; k++) { const cx = x + k * hr * 0.28; ctx.beginPath(); ctx.moveTo(cx, top + hr * 0.35); ctx.lineTo(cx, top + hr * 0.59); ctx.stroke(); }
        fluff(ctx, x, top - hr * 0.56, hr * 0.22);
        break;
      }
      case 'elf': {
        // a green cap that hugs the head and rises into a curled point with a bell
        const sway = Math.sin(time * 3) * 1.4 * s;
        const tipX = x - f * hr * 0.95 + sway, tipY = top - hr * 1.5;
        ctx.fillStyle = shade(ctx, x, tipY, top + hr * 0.5, '#3fbf6e', '#228a49');
        ctx.beginPath();
        ctx.moveTo(x - hr * 1.04, top + hr * 0.4);
        ctx.bezierCurveTo(x - hr * 1.0, top - hr * 0.35, x - f * hr * 0.2, top - hr * 0.9, tipX, tipY);
        ctx.bezierCurveTo(x + f * hr * 0.35, top - hr * 0.8, x + hr * 1.0, top - hr * 0.35, x + hr * 1.04, top + hr * 0.4);
        ctx.closePath(); ctx.fill();
        // striped cuff
        ctx.save(); ctx.beginPath(); ctx.roundRect(x - hr * 1.1, top + hr * 0.18, hr * 2.2, hr * 0.42, hr * 0.14); ctx.clip();
        ctx.fillStyle = '#d8283b'; ctx.fillRect(x - hr * 1.1, top + hr * 0.18, hr * 2.2, hr * 0.42);
        ctx.fillStyle = '#ffffff'; for (let k = 0; k < 7; k++) { const sx = x - hr * 1.1 + k * hr * 0.36; ctx.beginPath(); ctx.moveTo(sx, top + hr * 0.6); ctx.lineTo(sx + hr * 0.14, top + hr * 0.18); ctx.lineTo(sx + hr * 0.28, top + hr * 0.18); ctx.lineTo(sx + hr * 0.14, top + hr * 0.6); ctx.closePath(); ctx.fill(); }
        ctx.restore();
        const bg = ctx.createRadialGradient(tipX - hr * 0.08, tipY - hr * 0.08, 1, tipX, tipY, hr * 0.24);
        bg.addColorStop(0, '#fff3b0'); bg.addColorStop(1, '#e0a420');
        ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(tipX, tipY, hr * 0.22, 0, TAU); ctx.fill();
        break;
      }
      case 'antlers': {
        // a slim headband over the crown with two branched antlers, and a red nose
        ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = hr * 0.2;
        for (const side of [-1, 1]) {
          const bx = x + side * hr * 0.62, by = top + hr * 0.02;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + side * hr * 0.1, by - hr * 0.9, bx + side * hr * 0.6, by - hr * 1.35); ctx.stroke();
          ctx.lineWidth = hr * 0.16;
          ctx.beginPath(); ctx.moveTo(bx + side * hr * 0.07, by - hr * 0.5); ctx.quadraticCurveTo(bx + side * hr * 0.45, by - hr * 0.55, bx + side * hr * 0.7, by - hr * 0.78); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(bx + side * hr * 0.3, by - hr * 1.05); ctx.quadraticCurveTo(bx + side * hr * 0.2, by - hr * 1.35, bx + side * hr * 0.25, by - hr * 1.6); ctx.stroke();
          ctx.lineWidth = hr * 0.2;
        }
        headband(ctx, x, top, hr, hr * 0.42, s * 0.6, hr * 0.16, '#6b4a2e');
        const ng = ctx.createRadialGradient(x + f * hr * 0.92, y + hr * 0.05, 1, x + f * hr * 1.0, y + hr * 0.12, hr * 0.26);
        ng.addColorStop(0, '#ff8a96'); ng.addColorStop(1, '#e0263c');
        ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(x + f * hr * 1.0, y + hr * 0.12, hr * 0.24, 0, TAU); ctx.fill();
        break;
      }
      case 'tophat': {
        // the brim sits on the head; a tall crown with a red band, a dusting of snow and holly
        const by = top + hr * 0.3;
        ctx.fillStyle = '#1d1f27';
        ctx.beginPath(); ctx.ellipse(x, by, hr * 1.42, hr * 0.26, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = shade(ctx, x - hr * 0.8, 0, x + hr * 0.8, '#30333d', '#15161c');
        ctx.fillStyle = (() => { const g = ctx.createLinearGradient(x - hr * 0.82, 0, x + hr * 0.82, 0); g.addColorStop(0, '#363944'); g.addColorStop(1, '#16171d'); return g; })();
        ctx.beginPath(); ctx.moveTo(x - hr * 0.78, by); ctx.lineTo(x - hr * 0.84, by - hr * 1.45); ctx.quadraticCurveTo(x, by - hr * 1.56, x + hr * 0.84, by - hr * 1.45); ctx.lineTo(x + hr * 0.78, by); ctx.quadraticCurveTo(x, by + hr * 0.12, x - hr * 0.78, by); ctx.fill();
        ctx.fillStyle = '#c62f3f';
        ctx.beginPath(); ctx.moveTo(x - hr * 0.79, by - hr * 0.2); ctx.lineTo(x - hr * 0.8, by - hr * 0.48); ctx.quadraticCurveTo(x, by - hr * 0.42, x + hr * 0.8, by - hr * 0.48); ctx.lineTo(x + hr * 0.79, by - hr * 0.2); ctx.quadraticCurveTo(x, by - hr * 0.12, x - hr * 0.79, by - hr * 0.2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath(); ctx.ellipse(x, by - hr * 1.47, hr * 0.8, hr * 0.12, 0, Math.PI, TAU); ctx.fill();
        const hx = x + f * hr * 0.42, hy = by - hr * 0.36;
        ctx.fillStyle = '#2e9e57';
        for (const a of [-0.55, 0.45]) { ctx.save(); ctx.translate(hx, hy); ctx.rotate(a * f); ctx.beginPath(); ctx.ellipse(hr * 0.26 * f, 0, hr * 0.3, hr * 0.12, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        ctx.fillStyle = '#ff2f45';
        for (const [dx, dy] of [[0, 0], [hr * 0.15, -hr * 0.1], [-hr * 0.08, -hr * 0.14]]) { ctx.beginPath(); ctx.arc(hx + dx * f, hy + dy, hr * 0.1, 0, TAU); ctx.fill(); }
        break;
      }
      case 'nyglasses': {
        // party glasses whose frames spell the current year (always up to date)
        const yr = String(new Date(Date.now()).getFullYear()), gy = y - hr * 0.08, w = hr * 2.35;
        ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = hr * 0.14;
        ctx.beginPath(); ctx.moveTo(x - hr * 1.02, gy); ctx.lineTo(x + hr * 1.02, gy); ctx.stroke();
        ctx.font = `900 ${hr * 1.02}px Rubik, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(20,24,58,0.82)'; ctx.beginPath(); ctx.roundRect(x - w * 0.47 + f * hr * 0.06, gy - hr * 0.34, w * 0.94, hr * 0.68, hr * 0.24); ctx.fill();
        ctx.save(); ctx.translate(x + f * hr * 0.06, gy + hr * 0.05); ctx.scale(Math.min(1, w / Math.max(1, ctx.measureText(yr).width)), 1);
        ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = hr * 0.24; ctx.strokeText(yr, 0, 0);
        ctx.fillStyle = shade(ctx, 0, -hr * 0.45, hr * 0.45, '#fff1b8', '#ffc233'); ctx.fillText(yr, 0, 0);
        ctx.restore();
        break;
      }
      case 'nyrocket': {
        // a firework strapped on top, its fuse always fizzing
        const by = top + hr * 0.12, rx = x + f * hr * 0.05, tilt = f * 0.12;
        headband(ctx, x, top, hr, hr * 0.62, hr * 0.03, hr * 0.17, '#31408f');
        ctx.save(); ctx.translate(rx, by); ctx.rotate(tilt);
        ctx.fillStyle = '#c3344c'; for (const q of [-1, 1]) { ctx.beginPath(); ctx.moveTo(q * hr * 0.3, -hr * 0.62); ctx.lineTo(q * hr * 0.66, -hr * 0.06); ctx.lineTo(q * hr * 0.28, -hr * 0.1); ctx.closePath(); ctx.fill(); }
        ctx.beginPath(); ctx.roundRect(-hr * 0.36, -hr * 1.3, hr * 0.72, hr * 1.36, hr * 0.12);
        ctx.fillStyle = shade(ctx, 0, -hr * 1.3, 0, '#ff6b7f', '#d93652'); ctx.fill(); ctx.save(); ctx.clip();
        ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = hr * 0.17; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-hr * 0.5, -hr * 0.05 - k * hr * 0.42); ctx.lineTo(hr * 0.5, -hr * 0.35 - k * hr * 0.42); ctx.stroke(); }
        ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(f > 0 ? -hr * 0.36 : hr * 0.12, -hr * 1.3, hr * 0.24, hr * 1.4); ctx.restore();
        ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.moveTo(-hr * 0.46, -hr * 1.27); ctx.quadraticCurveTo(-hr * 0.1, -hr * 1.6, 0, -hr * 2.02); ctx.quadraticCurveTo(hr * 0.1, -hr * 1.6, hr * 0.46, -hr * 1.27); ctx.closePath(); ctx.fill();
        const fx0 = -f * hr * 0.34, fy0 = -hr * 0.04, wob = Math.sin(time * 6) * hr * 0.06, ex = -f * hr * 0.86, ey = -hr * 0.34 + wob;
        ctx.strokeStyle = '#d9c9a8'; ctx.lineWidth = hr * 0.09; ctx.beginPath(); ctx.moveTo(fx0, fy0); ctx.quadraticCurveTo(-f * hr * 0.74, hr * 0.12, ex, ey); ctx.stroke();
        ctx.strokeStyle = '#fff3c0'; ctx.lineWidth = hr * 0.06;
        for (let k = 0; k < 5; k++) { const a = k * 1.257 + time * 9, l = hr * (0.18 + 0.1 * Math.abs(Math.sin(time * 17 + k * 2))); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(a) * l, ey + Math.sin(a) * l); ctx.stroke(); }
        ctx.fillStyle = '#ff9a3d'; ctx.beginPath(); ctx.arc(ex, ey, hr * 0.09, 0, TAU); ctx.fill();
        ctx.restore();
        break;
      }
      case 'nydisco': {
        // a mirror ball balanced on a silver band, its tiles catching coloured light as it turns
        const r = hr * 0.72, cy = top - r * 0.72, spin = time * 0.5;
        headband(ctx, x, top, hr, hr * 0.6, hr * 0.03, hr * 0.17, '#8b98bd');
        ctx.fillStyle = '#5c678c'; ctx.beginPath(); ctx.roundRect(x - hr * 0.22, top - hr * 0.16, hr * 0.44, hr * 0.24, hr * 0.06); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.arc(x, cy, r, 0, TAU);
        ctx.fillStyle = shade(ctx, 0, cy - r, cy + r, '#eef3ff', '#6f7ca6'); ctx.fill(); ctx.clip();
        const cols = ['#ff7ab8', '#7fe0ff', '#ffe27a', '#b79bff'];
        for (let j = -3; j <= 3; j++) for (let i = 0; i < 12; i++) {
          const a = i / 12 * TAU + spin, z = Math.cos(a); if (z < 0) continue;
          const q = Math.cos(j / 3.6 * 1.45), tw = Math.sin(time * 2.2 + i * 1.9 + j * 2.7);
          if (tw < 0.55) continue;
          ctx.globalAlpha = (tw - 0.55) * 2; ctx.fillStyle = tw > 0.9 ? '#ffffff' : cols[(i + j + 8) % 4];
          ctx.fillRect(x + Math.sin(a) * r * q - r * 0.11 * z, cy + Math.sin(j / 3.6 * 1.45) * r - r * 0.12, r * 0.24 * z + 0.3, r * 0.25);
        }
        ctx.globalAlpha = 1; ctx.strokeStyle = 'rgba(48,58,96,0.5)'; ctx.lineWidth = hr * 0.035;
        for (let j = -3; j <= 3; j++) { const y1 = cy + Math.sin((j + 0.5) / 3.6 * 1.45) * r; ctx.beginPath(); ctx.moveTo(x - r, y1); ctx.lineTo(x + r, y1); ctx.stroke(); }
        for (let i = 0; i < 6; i++) { const sn = Math.sin(((i / 6 * Math.PI + spin) % Math.PI) - Math.PI / 2); ctx.beginPath(); ctx.ellipse(x, cy, Math.abs(sn) * r, r, 0, sn > 0 ? -Math.PI / 2 : Math.PI / 2, sn > 0 ? Math.PI / 2 : Math.PI * 1.5); ctx.stroke(); }
        ctx.restore();
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(x - r * 0.38, cy - r * 0.42, r * 0.17, r * 0.1, -0.7, 0, TAU); ctx.fill();
        break;
      }
      case 'nycrown': {
        // five little bursts on gold stems
        const by = top + hr * 0.4, cols = ['#7fe0ff', '#ff7ab8', '#ffe27a', '#ff7ab8', '#7fe0ff'];
        for (let i = 0; i < 5; i++) {
          const u = i - 2, bx = x + u * hr * 0.36, ex = x + u * hr * 0.6, ey = by - hr * (1.42 - Math.abs(u) * 0.24), r = hr * (0.34 - Math.abs(u) * 0.035) * (1 + 0.1 * Math.sin(time * 4 + i * 1.7));
          ctx.strokeStyle = '#ffd15c'; ctx.lineWidth = hr * 0.1; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(bx, by - hr * 0.1); ctx.quadraticCurveTo(bx, ey + hr * 0.4, ex, ey); ctx.stroke();
          ctx.strokeStyle = cols[i]; ctx.lineWidth = hr * 0.09;
          for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + i * 0.3 + Math.sin(time + i) * 0.15; ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * r * 0.42, ey + Math.sin(a) * r * 0.42); ctx.lineTo(ex + Math.cos(a) * r, ey + Math.sin(a) * r); ctx.stroke(); }
          ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(ex, ey, hr * 0.09, 0, TAU); ctx.fill();
        }
        headband(ctx, x, top, hr, hr * 0.62, hr * 0.03, hr * 0.24, '#ffc93c'); ctx.stroke();
        for (const u of [-0.62, 0, 0.62]) { ctx.fillStyle = u ? '#7fe0ff' : '#ff5f8f'; ctx.beginPath(); ctx.arc(x + u * hr, top + hr * (u ? 0.13 : -0.02), hr * 0.09, 0, TAU); ctx.fill(); }
        break;
      }
      case 'nyhalo': {
        // a ring of burning sparklers: the reward for the whole Spark Shop collection
        const cy = top - hr * 0.46 + Math.sin(time * 2) * hr * 0.05, rx = hr * 1.12, ry = hr * 0.32;
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; Glow.draw(ctx, '#ffb347', x, cy, hr * 1.9, 0.3); ctx.restore();
        ctx.strokeStyle = '#ffcf5a'; ctx.lineWidth = hr * 0.15; ctx.beginPath(); ctx.ellipse(x, cy, rx, ry, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#fff6d8'; ctx.lineWidth = hr * 0.05; ctx.beginPath(); ctx.ellipse(x, cy, rx, ry, 0, 0, TAU); ctx.stroke();
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU + time * 1.3, sx = x + Math.cos(a) * rx, sy = cy + Math.sin(a) * ry;
          ctx.strokeStyle = i % 2 ? '#fff3c0' : '#ffb347'; ctx.lineWidth = hr * 0.055;
          for (let k = 0; k < 6; k++) { const b = k * 1.05 + time * 7 + i, l = hr * (0.13 + 0.15 * Math.abs(Math.sin(time * 13 + k * 2.3 + i))); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(b) * l, sy + Math.sin(b) * l); ctx.stroke(); }
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(sx, sy, hr * 0.075, 0, TAU); ctx.fill();
        }
        break;
      }
      case 'nytopper': {
        // midnight-blue silk, a gold band and a clock that stands at twelve
        const by = top + hr * 0.3;
        ctx.fillStyle = '#1a2260'; ctx.beginPath(); ctx.ellipse(x, by, hr * 1.44, hr * 0.27, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = shade(ctx, 0, by - hr * 1.6, by, '#3b4aa8', '#1c2566');
        ctx.beginPath(); ctx.moveTo(x - hr * 0.76, by); ctx.lineTo(x - hr * 0.9, by - hr * 1.5); ctx.quadraticCurveTo(x, by - hr * 1.66, x + hr * 0.9, by - hr * 1.5); ctx.lineTo(x + hr * 0.76, by); ctx.quadraticCurveTo(x, by + hr * 0.16, x - hr * 0.76, by); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#4c5cc4'; ctx.beginPath(); ctx.ellipse(x, by - hr * 1.5, hr * 0.9, hr * 0.13, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd15c'; ctx.beginPath(); ctx.moveTo(x - hr * 0.78, by - hr * 0.16); ctx.lineTo(x - hr * 0.8, by - hr * 0.42); ctx.quadraticCurveTo(x, by - hr * 0.3, x + hr * 0.8, by - hr * 0.42); ctx.lineTo(x + hr * 0.78, by - hr * 0.16); ctx.quadraticCurveTo(x, by - hr * 0.02, x - hr * 0.78, by - hr * 0.16); ctx.closePath(); ctx.fill();
        const cx = x + f * hr * 0.3, cy = by - hr * 0.72;
        ctx.fillStyle = '#ffd15c'; ctx.beginPath(); ctx.arc(cx, cy, hr * 0.4, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff8e6'; ctx.beginPath(); ctx.arc(cx, cy, hr * 0.3, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#241d47'; ctx.lineWidth = hr * 0.08; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - hr * 0.23); ctx.stroke();
        ctx.lineWidth = hr * 0.06; ctx.strokeStyle = '#e2394b'; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(time * TAU / 4) * hr * 0.2, cy - Math.cos(time * TAU / 4) * hr * 0.2); ctx.stroke();
        break;
      }
      case 'party': {
        // a cone perched on the crown, held by its curved base
        const bx = x + f * hr * 0.1, by = top + hr * 0.22, tx = x + f * hr * 0.35, ty = top - hr * 1.5;
        ctx.save();
        ctx.beginPath(); ctx.moveTo(bx - hr * 0.72, by); ctx.lineTo(tx, ty); ctx.lineTo(bx + hr * 0.72, by); ctx.quadraticCurveTo(bx, by + hr * 0.2, bx - hr * 0.72, by); ctx.closePath();
        ctx.fillStyle = '#ff5c8a'; ctx.fill(); ctx.clip();
        ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = hr * 0.2;
        for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(bx - hr, by - hr * 0.1 - k * hr * 0.42); ctx.lineTo(bx + hr, by + hr * 0.35 - k * hr * 0.42); ctx.stroke(); }
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(bx + f * hr * 0.15, ty, hr, hr * 2);
        ctx.restore();
        fluff(ctx, tx, ty, hr * 0.2);
        break;
      }
      case 'cat': {
        // a band that follows the head, with two ears on top
        for (const side of [-1, 1]) {
          const ax = x + side * hr * 0.66, ay = top - hr * 0.78;
          ctx.fillStyle = '#3b3f4a';
          ctx.beginPath(); ctx.moveTo(x + side * hr * 0.12, top + hr * 0.12); ctx.quadraticCurveTo(x + side * hr * 0.3, top - hr * 0.45, ax, ay); ctx.quadraticCurveTo(x + side * hr * 1.0, top - hr * 0.3, x + side * hr * 1.0, top + hr * 0.3); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffa8c8';
          ctx.beginPath(); ctx.moveTo(x + side * hr * 0.36, top + hr * 0.02); ctx.quadraticCurveTo(x + side * hr * 0.46, top - hr * 0.35, ax - side * hr * 0.02, ay + hr * 0.32); ctx.quadraticCurveTo(x + side * hr * 0.82, top - hr * 0.15, x + side * hr * 0.82, top + hr * 0.12); ctx.closePath(); ctx.fill();
        }
        headband(ctx, x, top, hr, hr * 0.42, s * 0.6, hr * 0.16, '#3b3f4a');
        break;
      }
      case 'headphones': {
        ctx.strokeStyle = '#2b2f3a'; ctx.lineWidth = hr * 0.2;
        ctx.beginPath(); ctx.ellipse(x, y - hr * 0.05, hr * 1.12, hr * 1.12, 0, Math.PI * 1.06, Math.PI * 1.94); ctx.stroke();
        for (const side of [-1, 1]) {
          ctx.fillStyle = '#2b2f3a'; ctx.beginPath(); ctx.roundRect(x + side * hr * 1.02 - hr * 0.28, y - hr * 0.4, hr * 0.56, hr * 0.9, hr * 0.26); ctx.fill();
          ctx.fillStyle = '#7fe0ff'; ctx.beginPath(); ctx.roundRect(x + side * hr * 1.1 - hr * 0.12, y - hr * 0.24, hr * 0.24, hr * 0.58, hr * 0.12); ctx.fill();
        }
        break;
      }
      case 'cowboy': {
        // the brim rests on the head; a pinched crown on top
        const by = top + hr * 0.32;
        ctx.fillStyle = '#7a4e2c';
        ctx.beginPath(); ctx.ellipse(x, by, hr * 1.75, hr * 0.3, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = shade(ctx, x, by - hr * 1.05, by, '#a8723f', '#8a5a33');
        ctx.beginPath(); ctx.moveTo(x - hr * 0.88, by); ctx.bezierCurveTo(x - hr * 0.95, by - hr * 0.8, x - hr * 0.5, by - hr * 1.05, x, by - hr * 0.85); ctx.bezierCurveTo(x + hr * 0.5, by - hr * 1.05, x + hr * 0.95, by - hr * 0.8, x + hr * 0.88, by); ctx.quadraticCurveTo(x, by + hr * 0.15, x - hr * 0.88, by); ctx.fill();
        ctx.fillStyle = '#4a2f1a';
        ctx.beginPath(); ctx.moveTo(x - hr * 0.9, by - hr * 0.08); ctx.lineTo(x - hr * 0.92, by - hr * 0.3); ctx.quadraticCurveTo(x, by - hr * 0.24, x + hr * 0.92, by - hr * 0.3); ctx.lineTo(x + hr * 0.9, by - hr * 0.08); ctx.quadraticCurveTo(x, by, x - hr * 0.9, by - hr * 0.08); ctx.fill();
        break;
      }
      case 'viking': {
        // a steel cap that hugs the head, a gold rim and nose guard, and two horns
        ctx.fillStyle = '#efe6d2';
        for (const side of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(x + side * hr * 0.75, top + hr * 0.3); ctx.quadraticCurveTo(x + side * hr * 1.75, top + hr * 0.2, x + side * hr * 1.5, top - hr * 0.95);
          ctx.quadraticCurveTo(x + side * hr * 1.3, top - hr * 0.2, x + side * hr * 0.75, top - hr * 0.1); ctx.closePath(); ctx.fill();
        }
        capPath(ctx, x, top, hr, hr * 0.5, s * 1.2, hr * 0.14);
        ctx.fillStyle = shade(ctx, x, top - hr * 0.2, top + hr * 0.5, '#b7c0cc', '#7f8a99'); ctx.fill();
        ctx.fillStyle = '#c9a85a';
        ctx.beginPath(); ctx.roundRect(x - hr * 1.08, top + hr * 0.32, hr * 2.16, hr * 0.22, hr * 0.1); ctx.fill();
        ctx.beginPath(); ctx.roundRect(x - hr * 0.1, top - hr * 0.12, hr * 0.2, hr * 0.5, hr * 0.08); ctx.fill();
        break;
      }
      case 'wizard': {
        // a wide brim on the head and a tall cone that bends back
        const by = top + hr * 0.3;
        ctx.fillStyle = '#4a33a8';
        ctx.beginPath(); ctx.ellipse(x, by, hr * 1.55, hr * 0.26, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = shade(ctx, x, by - hr * 2, by, '#7a5ce0', '#5b3fc4');
        ctx.beginPath(); ctx.moveTo(x - hr * 0.86, by); ctx.quadraticCurveTo(x - hr * 0.3, by - hr * 1.2, x - f * hr * 0.75, by - hr * 2.05); ctx.quadraticCurveTo(x + hr * 0.25, by - hr * 0.9, x + hr * 0.86, by); ctx.quadraticCurveTo(x, by + hr * 0.12, x - hr * 0.86, by); ctx.fill();
        ctx.fillStyle = '#ffe27a';
        const star = (sx, sy, r) => { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); };
        star(x + hr * 0.08, by - hr * 0.55, hr * 0.24); star(x - f * hr * 0.3, by - hr * 1.2, hr * 0.15);
        break;
      }
      case 'crown': {
        // a gold band around the crown of the head with five points
        const by = top + hr * 0.5, ty = top - hr * 0.25;
        ctx.fillStyle = shade(ctx, x, ty - hr * 0.4, by, '#ffe08a', '#e6a51f');
        ctx.beginPath(); ctx.moveTo(x - hr * 1.06, by);
        const pts = [[-1.06, -0.05], [-0.62, 0.3], [-0.3, -0.25], [0, 0.22], [0.3, -0.25], [0.62, 0.3], [1.06, -0.05]];
        ctx.lineTo(x - hr * 1.06, ty + hr * 0.3);
        for (const [px, py] of pts) ctx.lineTo(x + px * hr, ty + py * hr - (py < 0 ? hr * 0.2 : 0));
        ctx.lineTo(x + hr * 1.06, by); ctx.quadraticCurveTo(x, by + hr * 0.1, x - hr * 1.06, by); ctx.fill();
        ctx.fillStyle = '#d4931a'; ctx.beginPath(); ctx.roundRect(x - hr * 1.07, by - hr * 0.3, hr * 2.14, hr * 0.3, hr * 0.06); ctx.fill();
        for (const [gx, col] of [[-0.55, '#ff4f6d'], [0, '#5bd1ff'], [0.55, '#7ee081']]) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + gx * hr, by - hr * 0.15, hr * 0.1, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#fff3c4'; for (const px of [-0.3, 0.3]) { ctx.beginPath(); ctx.arc(x + px * hr, ty - hr * 0.45, hr * 0.08, 0, TAU); ctx.fill(); }
        break;
      }
      case 'halo': {
        const hy = top - hr * 0.5 + Math.sin(time * 2.5) * 1.5 * s;
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(x, hy, 0, x, hy, hr * 1.5);
        g.addColorStop(0, 'rgba(255,230,140,0.3)'); g.addColorStop(1, 'rgba(255,230,140,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, hy, hr * 1.5, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = '#ffe48a'; ctx.lineWidth = hr * 0.18;
        ctx.beginPath(); ctx.ellipse(x, hy, hr * 0.9, hr * 0.26, 0, 0, TAU); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  /* ---------------------------------------------------------- mannequin */
  // the hero in a relaxed stance, for the shop previews (same look as in play)
  // the shop / profile hero: a fighting stance (feet apart, both arms forward, the rear one behind the body), breathing gently
  function drawMannequin(ctx, cx, cy, sc, colourId, hatId, time, accent = '#bdf3e4') {
    const body = (COLOUR_BY_ID[colourId] || COLOURS[0]).body, shade = shadeOf(body);
    const br = Math.sin(time * 2.2), sway = Math.sin(time * 1.1);
    // y < -44 (above the hips) rises and falls with the breath; arms bob a touch more
    const p = (x, y, k = 1) => [cx + x * sc, cy + (y + (y < -44 ? br * 1.4 * k : 0)) * sc];
    const limb = (pts, w, col, k) => { ctx.strokeStyle = col; ctx.lineWidth = w * sc; ctx.beginPath(); ctx.moveTo(...p(...pts[0], k)); for (let i = 1; i < pts.length; i++) ctx.lineTo(...p(...pts[i], k)); ctx.stroke(); };
    const dot = (x, y, r, col, k) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(...p(x, y, k), r * sc, 0, TAU); ctx.fill(); };
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const glow = (COLOUR_BY_ID[colourId] || {}).glow;
    if (glow) { const g = ctx.createRadialGradient(cx, cy - 50 * sc, 0, cx, cy - 50 * sc, 85 * sc); g.addColorStop(0, glow + '55'); g.addColorStop(1, glow + '00'); ctx.fillStyle = g; ctx.fillRect(cx - 85 * sc, cy - 135 * sc, 170 * sc, 170 * sc); }
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(cx, cy + 2 * sc, 32 * sc, 6 * sc, 0, 0, TAU); ctx.fill();
    // back leg and back arm (in shade)
    limb([[-3, -47], [-12, -24], [-17, -1]], 12.5, shade);
    dot(-18, -1, 5.6, shade);
    // rear arm reaches forward at chest height, drawn before the torso so it sits behind the body
    limb([[-3, -77], [6, -64], [19, -66 + sway]], 10.5, shade, 1.3);
    dot(19, -66 + sway, 5.6, shade, 1.3);
    // torso: a tapered capsule leaning a touch forward
    limb([[0, -80], [-1, -50]], 23, body);
    // front leg, slightly bent
    limb([[3, -47], [12, -25], [15, -1]], 13, body);
    dot(16, -1, 6, body);
    // head + band and its streaming tail
    const [hx, hy] = p(2, -100), hr = 13 * sc;
    ctx.fillStyle = body; ctx.beginPath(); ctx.roundRect(hx - hr, hy - hr * 1.05, hr * 2, hr * 2.1, hr * 0.8); ctx.fill();
    ctx.fillStyle = accent; ctx.fillRect(hx - hr, hy - hr * 0.55, hr * 2, 5 * sc);
    ctx.strokeStyle = accent; ctx.lineWidth = 3.5 * sc;
    const wave = Math.sin(time * 6) * 3 * sc;
    ctx.beginPath(); ctx.moveTo(hx - hr, hy - hr * 0.45); ctx.quadraticCurveTo(hx - hr - 10 * sc, hy - hr * 0.5 + wave, hx - hr - 18 * sc, hy - hr * 0.1 + wave); ctx.stroke();
    drawHat(ctx, hatId, hx, hy, hr, 1, time, sc);
    // front arm points straight ahead, element cuff on the wrist
    const fy = -73 - sway * 0.8;
    limb([[4, -77], [17, -71], [30, fy]], 11, body, 1.3);
    ctx.strokeStyle = accent; ctx.lineWidth = 11.5 * sc; ctx.beginPath(); ctx.moveTo(...p(23, -72, 1.3)); ctx.lineTo(...p(27, fy, 1.3)); ctx.stroke();
    dot(30, fy, 6.2, body, 1.3);
    ctx.restore();
  }

  // shop item art: drawn, not icon-font, centred at (cx, cy), about 2r across
  function drawItem(ctx, id, cx, cy, r, time = 0) {
    const it = ITEM_BY_ID[id]; if (!it) return;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(r / 50, r / 50); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const lg = (y0, y1, a, b) => { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
    const shine = (x, y, w, h, rot = -0.5) => { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(x, y, w, h, rot, 0, TAU); ctx.fill(); };
    switch (id) {
      case 'tonic': {   // a round flask of red tonic with a cork
        ctx.fillStyle = 'rgba(220,235,255,0.25)'; ctx.beginPath(); ctx.arc(0, 12, 28, 0, TAU); ctx.fill();
        ctx.fillRect(-9, -26, 18, 12);
        ctx.save(); ctx.beginPath(); ctx.arc(0, 12, 25, 0, TAU); ctx.clip();
        ctx.fillStyle = lg(0, 38, '#ff6b81', '#c42747'); ctx.fillRect(-30, 2 + Math.sin(time * 3) * 1.5, 60, 40);
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-30, 2 + Math.sin(time * 3) * 1.5, 60, 3);
        ctx.restore();
        ctx.strokeStyle = 'rgba(235,245,255,0.85)'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(-9, -14.5); ctx.lineTo(-9, -24); ctx.moveTo(9, -24); ctx.lineTo(9, -14.5); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 12, 28, -Math.PI / 2 + 0.33, -Math.PI / 2 - 0.33 + TAU); ctx.stroke();
        ctx.fillStyle = lg(-38, -22, '#d9a067', '#9c6a3c'); ctx.beginPath(); ctx.roundRect(-11, -38, 22, 14, 4); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(-3.5, 11, 7, 19, 2); ctx.roundRect(-9.5, 17, 19, 7, 2); ctx.fill();
        break;
      }
      case 'charm': {   // a gold amulet holding a fiery gem, on a cord
        ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(-24, -40); ctx.quadraticCurveTo(-20, -16, -6, -14); ctx.moveTo(24, -40); ctx.quadraticCurveTo(20, -16, 6, -14); ctx.stroke();
        ctx.fillStyle = lg(-20, 40, '#ffe08a', '#c98a1c');
        ctx.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, rr = i % 2 ? 26 : 32; ctx.lineTo(Math.cos(a) * rr, 10 + Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#a56d12'; ctx.beginPath(); ctx.arc(0, 10, 21, 0, TAU); ctx.fill();
        ctx.fillStyle = lg(-6, 28, '#ffcf6a', '#ff6a2b');
        ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(15, 4); ctx.lineTo(10, 24); ctx.lineTo(-10, 24); ctx.lineTo(-15, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(15, 4); ctx.lineTo(0, 8); ctx.lineTo(-15, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c98a1c'; ctx.beginPath(); ctx.arc(0, -16, 5, 0, TAU); ctx.fill();
        break;
      }
      case 'clover': {   // a four-leaf clover with a curling stem
        ctx.strokeStyle = '#3c9a52'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(2, 4); ctx.bezierCurveTo(6, 22, 18, 30, 14, 42); ctx.stroke();
        for (let k = 0; k < 4; k++) {
          ctx.save(); ctx.rotate(k * Math.PI / 2 + Math.PI / 4);
          ctx.fillStyle = lg(-36, 0, '#9cf0a6', '#3fb35a');
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-24, -10, -20, -38, -4, -32); ctx.quadraticCurveTo(0, -30, 0, -26); ctx.quadraticCurveTo(0, -30, 4, -32); ctx.bezierCurveTo(20, -38, 24, -10, 0, 0); ctx.fill();
          ctx.strokeStyle = 'rgba(30,100,50,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -24); ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = '#2f8a48'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
        shine(-16, -16, 5, 3);
        break;
      }
      case 'boots': {   // a sleek boot with a swept wing at the ankle
        // wing first, so its root tucks behind the boot
        for (const [rot, len, w, c0, c1] of [[0.95, 46, 9, '#ffffff', '#d6f1ff'], [0.6, 42, 8.5, '#f4fbff', '#bfe8ff'], [0.28, 34, 8, '#e8f7ff', '#a6ddff']]) {
          ctx.save(); ctx.translate(-15, -12); ctx.rotate(Math.PI + rot);
          ctx.fillStyle = lg(-w, w, c0, c1);
          ctx.beginPath(); ctx.moveTo(0, -w * 0.4); ctx.quadraticCurveTo(len * 0.5, w * 1.4, len, w * 0.3); ctx.quadraticCurveTo(len * 0.55, -w * 0.9, 0, -w * 0.4); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(80,140,200,0.35)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(2, 0); ctx.quadraticCurveTo(len * 0.5, w * 0.35, len * 0.88, w * 0.25); ctx.stroke();
          ctx.restore();
        }
        const boot = () => { ctx.beginPath(); ctx.moveTo(-17, -30); ctx.lineTo(9, -30); ctx.lineTo(11, -1); ctx.bezierCurveTo(24, 1, 38, 8, 39, 21); ctx.lineTo(39, 27); ctx.quadraticCurveTo(39, 32, 34, 32); ctx.lineTo(-16, 32); ctx.quadraticCurveTo(-21, 32, -21, 27); ctx.lineTo(-21, -4); ctx.quadraticCurveTo(-21, -20, -17, -30); ctx.closePath(); };
        boot(); ctx.fillStyle = lg(-30, 32, '#6fd6ff', '#2a86d1'); ctx.fill();
        ctx.save(); boot(); ctx.clip();
        ctx.fillStyle = 'rgba(0,30,80,0.18)'; ctx.fillRect(-22, -32, 9, 60);                  // shaded heel side
        ctx.fillStyle = '#f2f8ff'; ctx.fillRect(-22, 24, 64, 9);                               // sole
        ctx.fillStyle = '#c9dcef'; ctx.fillRect(-22, 30, 64, 3);
        ctx.restore();
        ctx.fillStyle = lg(-38, -28, '#ffffff', '#d6ecff'); ctx.beginPath(); ctx.roundRect(-20, -38, 32, 10, 4); ctx.fill();   // cuff
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;                        // speed stripe
        ctx.beginPath(); ctx.moveTo(-14, 16); ctx.quadraticCurveTo(6, 10, 22, 18); ctx.stroke();
        break;
      }
      case 'feather': {   // a long pale feather with a gold quill
        ctx.rotate(0.5);
        ctx.fillStyle = lg(-44, 30, '#ffffff', '#c9b6ff');
        ctx.beginPath(); ctx.moveTo(0, 34); ctx.bezierCurveTo(-22, 14, -22, -26, 0, -44); ctx.bezierCurveTo(20, -26, 22, 14, 0, 34); ctx.fill();
        ctx.strokeStyle = 'rgba(120,100,190,0.35)'; ctx.lineWidth = 1.6;
        for (let y = -30; y < 24; y += 7) { ctx.beginPath(); ctx.moveTo(0, y + 4); ctx.lineTo(-14 + Math.abs(y) * 0.15, y - 4); ctx.moveTo(0, y + 4); ctx.lineTo(14 - Math.abs(y) * 0.15, y - 4); ctx.stroke(); }
        ctx.strokeStyle = '#e0b84a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 44); ctx.lineTo(0, -38); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(-24, -24, 2.5, 0, TAU); ctx.arc(22, -6, 2, 0, TAU); ctx.fill();
        break;
      }
      case 'crystal': {   // a faceted focus crystal floating over a ring
        const f = Math.sin(time * 2) * 2;
        ctx.strokeStyle = 'rgba(200,180,255,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 30, 24, 6, 0, 0, TAU); ctx.stroke();
        ctx.translate(0, f);
        const P = [[0, -42], [18, -14], [12, 22], [0, 30], [-12, 22], [-18, -14]];
        ctx.fillStyle = lg(-42, 30, '#e6dcff', '#6a4fd8'); ctx.beginPath(); P.forEach(q => ctx.lineTo(...q)); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(-18, -14); ctx.lineTo(-4, -8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(60,30,150,0.3)'; ctx.beginPath(); ctx.moveTo(0, -42); ctx.lineTo(18, -14); ctx.lineTo(12, 22); ctx.lineTo(4, -6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(0, 30); ctx.moveTo(-4, -8); ctx.lineTo(4, -6); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  // a canvas element that keeps animating its mannequin while it's on the page
  function liveMannequin(cv, get) {
    const ctx = cv.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth || cv.width, h = cv.clientHeight || cv.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const t0 = performance.now();
    const tick = now => {
      if (!cv.isConnected) return;
      const o = get();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      drawMannequin(ctx, w / 2, h * 0.9, Math.min(w / 110, h / 150), o.colour, o.hat, (now - t0) / 1000, o.accent);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  return {
    ownsColour, ownsHat, grant, buy, equip, colour, hat, shadeOf,
    count, buyItem, armed, toggleArm, consume,
    drawHat, drawMannequin, liveMannequin, drawItem,
  };
})();
