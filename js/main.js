'use strict';
/* =========================================================================
   Boot, main loop and keyboard/mouse input. Touch controls live in ui.js.
   ========================================================================= */

(async function boot() {
  const canvas = document.getElementById('stage');
  // SDK order: init, loadingStart, load everything, loadingStop, and only then the UI,
  // which may start the tutorial (the first gameplayStart must come after loadingStop)
  await Platform.init();
  Platform.loadingStart();
  Save.load();
  try { await Promise.all([document.fonts.load('900 20px Rubik'), document.fonts.load('600 20px Rubik')]); } catch (e) { /* fonts are optional */ }
  Game.init(canvas);
  Platform.loadingStop();
  UI.init();

  // audio may only start from a user gesture: any tap, click or key anywhere wakes it (not just a few buttons)
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, () => Sfx.ensure(), { capture: true, passive: true });

  const inFight = () => UI.screen === null && !UI.modalOpen() && Game.state === 'play';

  /* ------------------------------------------------------------ mouse */
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') Game.setMouse(e.clientX, e.clientY); });
  canvas.addEventListener('pointerdown', e => {
    Sfx.ensure();
    if (e.pointerType !== 'mouse') { document.body.classList.add('touch'); return; }
    document.body.classList.remove('touch');
    Game.setMouse(e.clientX, e.clientY);
    if (!inFight()) return;
    if (e.button === 0) Game.press('attack');
    else if (e.button === 2) Game.press('p1');
    else if (e.button === 1) { e.preventDefault(); Game.press('p2'); }
  });
  window.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) Game.release('attack'); });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { if (inFight()) Game.cycleSlot(e.deltaY > 0 ? 1 : -1); }, { passive: true });

  /* --------------------------------------------------------- keyboard */
  const MOVE = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
  window.addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;   // typing in a search box
    // P pauses. Escape is left to the browser (it leaves fullscreen); it only closes an open pause menu.
    if (e.code === 'KeyP' || (e.code === 'Escape' && UI.modalOpen() && (Game.paused || Game.mode === 'duel'))) {
      if (UI.screen !== null) return;
      if (UI.modalOpen()) { if ((Game.paused || Game.mode === 'duel') && Game.state === 'play') UI.resume(); }
      else UI.openPause();
      return;
    }
    if (!inFight()) return;
    if (MOVE[e.code]) { Game.setKey(MOVE[e.code], true); e.preventDefault(); return; }
    if (e.repeat) return;
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': case 'Space': e.preventDefault(); Game.press('jump'); break;
      case 'KeyS': case 'ArrowDown': e.preventDefault(); Game.press('drop'); break;
      case 'KeyJ': Game.press('attack'); break;
      case 'KeyQ': case 'KeyK': Game.press('p1'); break;
      case 'KeyE': case 'KeyL': Game.press('p2'); break;
      case 'Tab': e.preventDefault(); Game.cycleSlot(1); break;
      case 'Digit1': case 'Digit2': case 'Digit3': Game.selectSlot(+e.code.slice(5) - 1); break;
      default: break;
    }
  });
  window.addEventListener('keyup', e => {
    if (MOVE[e.code]) Game.setKey(MOVE[e.code], false);
    if (e.code === 'KeyJ') Game.release('attack');
  });
  window.addEventListener('blur', () => { Game.setKey('left', false); Game.setKey('right', false); Game.release('attack'); });

  window.addEventListener('resize', () => { Game.resize(); UI.checkRotate(); UI.applyUiScale(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (UI.screen === null && Game.state === 'play' && !Game.paused && Game.mode !== 'duel') UI.openPause();   // the Arena never pauses
      Sfx.suspend(true);
    } else Sfx.suspend(false);
  });

  /* ------------------------------------------------------------- loop */
  let last = performance.now();
  // The next frame is booked first, and each step is guarded: one bad frame (say, from odd data in a
  // mod) is logged and skipped instead of stopping the loop for good, which froze the whole game.
  let lastErr = 0;
  const guard = (fn, dt) => {
    try { fn(dt); } catch (err) {
      const t = performance.now();
      if (t - lastErr > 2000) { lastErr = t; console.error(err); }
    }
  };
  let skipped = false;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    guard(Game.update, dt);
    // under a menu page, a cinematic or the map maker the scene hardly shows: draw every other frame
    skipped = !skipped && UI.covered;
    if (!skipped) guard(Game.render);
    guard(UI.tick);
  }
  requestAnimationFrame(frame);
})();
