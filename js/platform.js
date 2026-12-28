'use strict';
/* =========================================================================
   Platform layer: the CrazyGames HTML5 SDK v3, fully wrapped.
   - init + environment + device info
   - loading / gameplay events, happytime
   - midgame ads (frequency handled by the SDK) and rewarded ads, ad-block detection
   - banners on menus and result screens (cleared during gameplay)
   - user accounts: current user, auth prompt, auth listener
   - data module for cloud saves (localStorage when standalone)
   - game settings (muteAudio) with a change listener
   Every call is guarded so the game runs unchanged offline or elsewhere.
   ========================================================================= */

const Platform = (() => {
  let sdk = null;
  let env = 'standalone';
  let ready = false;
  let inGameplay = false;
  let adInFlight = false;
  let adWaitOverlay = null;
  let adBlock = false;
  let accountsOk = false;   // sdk.user.isUserAccountAvailable, read once at init (CrazyGames asked for a single check)
  let user = null;
  let lastProgress = null;
  const authListeners = [];
  const PREFIX = 'elementfall_';
  // Ads are for a Full Launch on CrazyGames (Basic Launch builds must not show any:
  // set this to false for a Basic Launch upload). Off CrazyGames no ad is ever requested.
  //  - midgame: requested at every break where the player starts or restarts a run (Play,
  //    Endless, Find Match, picking a stage, Next / Retry / Again), never on MENU, SHOP or
  //    other navigation buttons and never on its own; the SDK decides whether one plays
  //    (at most one every 3 minutes, counting rewarded ads)
  //  - rewarded: always opt-in, for a clear bonus
  //  - banner: one at a time, on menus and result screens only (see js/ui.js, syncBanner)
  const ADS_ENABLED = true;
  // false: no banner is requested and no screen reserves space for one
  const BANNERS_ENABLED = true;
  // CrazyGames leaderboards are invite-only and need the encryption key from the
  // developer portal. Leave the key empty and no score is ever sent.
  // The score is AES-GCM encrypted (random 12-byte IV, sent as base64 of IV + ciphertext + tag)
  // and submitted as { encryptedScore, score }. Check it in the CrazyGames QA tool before launch.
  const LEADERBOARD_KEY = '';           // base64 AES key from the CrazyGames developer portal
  const LEADERBOARD_COOLDOWN = 12 * 1000;
  let lastScoreAt = 0, pendingScore = null, scoreTimer = null;

  const safe = (fn, fallback) => { try { return fn(); } catch (e) { return fallback; } };

  async function init() {
    try {
      if (window.CrazyGames && window.CrazyGames.SDK) {
        await window.CrazyGames.SDK.init();
        sdk = window.CrazyGames.SDK;
        env = sdk.environment || 'crazygames';
        if (env === 'disabled') sdk = null;
      }
    } catch (e) { sdk = null; }
    ready = true;
    if (!sdk) return;
    // platform audio setting wins over the in-game toggles
    safe(() => {
      applySettings(sdk.game.settings);
      sdk.game.addSettingsChangeListener(applySettings);
    });
    // accounts
    safe(() => sdk.user.addAuthListener(u => {
      user = u || null;
      lastProgress = null;
      authListeners.forEach(cb => safe(() => cb(user)));
    }));
    accountsOk = !!safe(() => sdk.user.isUserAccountAvailable, false);
    if (accountsOk) {
      try { user = await sdk.user.getUser(); } catch (e) { user = null; }
    }
    if (ADS_ENABLED) { try { adBlock = !!(await sdk.ad.hasAdblock()); } catch (e) { adBlock = false; } }
  }

  function applySettings(s) {
    if (!s) return;
    if (typeof Sfx !== 'undefined' && Sfx.setPlatformMute) Sfx.setPlatformMute(!!s.muteAudio);
  }

  /* ----------------------------------------------------------- storage */
  function store() {
    if (sdk && sdk.data) return sdk.data;
    try { localStorage.setItem(PREFIX + 't', '1'); return localStorage; } catch (e) { return null; }
  }
  const memory = {};
  function getItem(k) {
    const s = store();
    try { return s ? s.getItem(PREFIX + k) : (memory[k] ?? null); } catch (e) { return memory[k] ?? null; }
  }
  function setItem(k, v) {
    const s = store();
    try { if (s) s.setItem(PREFIX + k, v); else memory[k] = v; } catch (e) { memory[k] = v; }
  }
  function removeItem(k) {
    const s = store();
    try { if (s) s.removeItem(PREFIX + k); } catch (e) { /* ignore */ }
    delete memory[k];
  }

  /* ------------------------------------------------------------ events */
  function loadingStart() { safe(() => sdk && sdk.game.loadingStart()); }
  function loadingStop() { safe(() => sdk && sdk.game.loadingStop()); }
  function gameplayStart() {
    if (inGameplay) return; inGameplay = true;
    clearBanners();
    safe(() => sdk && sdk.game.gameplayStart());
  }
  function gameplayStop() {
    if (!inGameplay) return; inGameplay = false;
    safe(() => sdk && sdk.game.gameplayStop());
  }
  function happytime() { safe(() => sdk && sdk.game.happytime()); }
  function reportProgress(percent) {
    const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    if (value === lastProgress) return;
    lastProgress = value;
    safe(() => sdk && sdk.game && typeof sdk.game.reportGameCompletedPercentage === 'function' && sdk.game.reportGameCompletedPercentage(value));
  }

  /* --------------------------------------------------------------- ads */
  // While an ad is being requested, an invisible layer swallows taps and clicks so nothing
  // underneath can be pressed twice. It shows no text (no "preparing ad" screen).
  function setAdWaitOverlay(visible) {
    if (!visible) {
      if (adWaitOverlay) adWaitOverlay.remove();
      adWaitOverlay = null;
      return;
    }
    if (adWaitOverlay || !document.body) return;
    const overlay = document.createElement('div');
    overlay.setAttribute('aria-hidden', 'true');
    Object.assign(overlay.style, {
      position: 'fixed', inset: '0', zIndex: '2147483647', background: 'transparent',
      pointerEvents: 'auto', touchAction: 'none', userSelect: 'none',
    });
    document.body.appendChild(overlay);
    adWaitOverlay = overlay;
  }

  // cb(success:boolean). Without the SDK (other hosts, local testing) no ad runs and no reward is given.
  // A safety timer keeps the game from hanging if the ad network goes quiet:
  //  - midgame: no start within 8 s, carry on without it
  //  - rewarded: wait up to 30 s for it to start (rewarded ads often take longer to load), and
  //    even after that the player is never told "no ad" while one could still play: the result
  //    is reported only once the SDK says the ad finished or failed
  //  - once an ad has started, up to 75 s for it to finish
  function requestAd(kind, cb) {
    if (!ADS_ENABLED || !sdk) { cb && cb(false); return; }
    if (adInFlight) { cb && cb(false); return; }
    adInFlight = true;
    setAdWaitOverlay(true);
    let done = false, started = false, watchdog = 0;
    const settle = (code, timedOut) => { quietUntil = Date.now() + (started ? 120000 : timedOut ? 60000 : code === 'adsDisabled' ? 3600000 : 15000); };
    const wasPlaying = inGameplay;
    const finish = ok => {
      if (done) return; done = true; adInFlight = false;
      clearTimeout(watchdog); clearTimeout(unblock);
      setAdWaitOverlay(false);
      Sfx.setAdMuted(false);
      if (wasPlaying) gameplayStart();
      cb && cb(ok);
    };
    const START_WAIT = kind === 'rewarded' ? 30000 : 5000;   // a midgame that hasn't started in 5 s is skipped, so play is never held up long
    watchdog = setTimeout(() => { settle('', true); finish(false); }, START_WAIT);
    // the tap blocker never stays up longer than 8 s: a slow rewarded ad keeps loading behind it
    const unblock = setTimeout(() => { if (!done && !started) setAdWaitOverlay(false); }, 8000);
    gameplayStop();
    try {
      const p = sdk.ad.requestAd(kind, {
        adStarted: () => {
          if (done) { Sfx.setAdMuted(true); return; }   // a midgame that turned up late: just keep it quiet
          started = true;
          clearTimeout(watchdog); watchdog = setTimeout(() => finish(false), 75000);
          setAdWaitOverlay(false); Sfx.setAdMuted(true);
        },
        adFinished: () => { settle(); if (done) { Sfx.setAdMuted(false); return; } finish(true); },
        adError: err => { if (kind === 'midgame' || started) settle(err && err.code); if (done) { Sfx.setAdMuted(false); return; } finish(false); },   // e.g. "No ad available": the game just continues
      });
      // the v3 SDK resolves when the ad flow ends; only a rejection that comes before the ad has
      // started means it failed (some SDK builds resolve/reject alongside the callbacks)
      if (p && p.catch) p.catch(() => { if (!started) finish(false); });
    } catch (e) { finish(false); }
  }
  // Midgame ads. Every break asks: the SDK already limits them to one every 3 minutes (rewarded
  // ads included), so rolling dice on top of that would only lose ads. Two things hold a request back:
  //  - a new player gets none until the gate below opens (js/ui.js: three stages or 60 foes)
  //  - quietUntil: just after an ad played, or right after a request the network refused or
  //    never answered, asking again could only make the player wait for nothing
  let quietUntil = 0, midgameGate = () => true;
  function setMidgameGate(fn) { midgameGate = fn; }
  function maybeMidgame(cb) {
    if (!ADS_ENABLED || !sdk || Date.now() < quietUntil || !safe(midgameGate, true)) { cb && cb(); return; }
    requestAd('midgame', () => cb && cb());
  }
  function rewarded(cb) { requestAd('rewarded', cb); }

  /* ----------------------------------------------------------- banners */
  // setBanner(slotId, size) puts a banner in a slot, setBanner(slotId, null) takes the slot off
  // screen. The caller only names the slot it wants now; this side keeps to the CrazyGames rules:
  //  - a slot is asked for once its screen has been open a moment, then again every 30 s
  //  - never during gameplay, under a video ad, in a hidden tab or for a slot that isn't visible
  //  - everything is cleared when gameplay starts
  // A slot that fails three times in a row rests for 5 minutes, and its space is given back.
  const BANNER_GAP = 31000, BANNER_SETTLE = 700, BANNER_CAP = 60;
  const slots = {};
  let onBannerRest = null;
  const slotVisible = id => { const el = document.getElementById(id); return !!(el && el.offsetWidth && el.offsetHeight); };
  function planBanner(id, wait) {
    const b = slots[id];
    clearTimeout(b.timer);
    if (!b.on || b.count >= BANNER_CAP) return;
    b.timer = setTimeout(() => {
      if (!b.on) return;
      if (inGameplay || adInFlight || document.hidden || !slotVisible(id)) { planBanner(id, 2000); return; }
      b.last = Date.now(); b.count++;
      const bad = e => {
        if (e && e.code === 'bannerCooldown') return;
        if (++b.fails >= 3) { b.fails = 0; b.restUntil = Date.now() + 300000; onBannerRest && onBannerRest(); }
      };
      try {
        const r = sdk.banner.requestBanner({ id, width: b.size.width, height: b.size.height });
        if (r && r.then) r.then(() => { b.fails = 0; }, bad);
      } catch (e) { bad(e); }
      planBanner(id, BANNER_GAP);
    }, Math.max(wait, b.last + BANNER_GAP - Date.now()));
  }
  function setBanner(id, size) {
    const b = slots[id] || (slots[id] = { on: false, size: null, last: 0, count: 0, fails: 0, restUntil: 0, timer: 0 });
    if (!size || !BANNERS_ENABLED || !ADS_ENABLED || !sdk) { b.on = false; clearTimeout(b.timer); return; }
    const resized = b.size && b.size.width !== size.width;
    if (resized) safe(() => sdk.banner.clearBanner(id));
    b.size = size;
    if (!b.on || resized) { b.on = true; planBanner(id, BANNER_SETTLE); }
  }
  const bannerResting = id => !!(slots[id] && Date.now() < slots[id].restUntil);
  function clearBanners() {
    let any = false;
    for (const id in slots) { const b = slots[id]; any = any || b.last > 0; b.on = false; clearTimeout(b.timer); }
    if (any) safe(() => sdk.banner.clearAllBanners());
  }

  /* -------------------------------------------------------------- user */
  async function login() {
    if (!sdk || !accountsOk) return null;
    try { user = await sdk.user.showAuthPrompt(); } catch (e) { /* cancelled */ }
    return user;
  }
  function onAuth(cb) { authListeners.push(cb); }

  /* ------------------------------------------------------ leaderboard */
  // Only a single number (Arena trophies) is sent, and only on CrazyGames with a key.
  // The platform shows it under the player's own CrazyGames username; nothing else is shared.
  const leaderboardOn = () => !!(sdk && LEADERBOARD_KEY && sdk.user && typeof sdk.user.submitScore === 'function' && window.crypto && crypto.subtle);
  async function encryptScore(score) {
    const raw = Uint8Array.from(atob(LEADERBOARD_KEY), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(String(score))));
    const out = new Uint8Array(iv.length + ct.length);
    out.set(iv); out.set(ct, iv.length);
    let bin = ''; out.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }
  function submitScore(score) {
    if (!leaderboardOn() || !user) return false;   // logged-in players only
    pendingScore = Math.max(0, Math.floor(score));
    const wait = Math.max(0, lastScoreAt + LEADERBOARD_COOLDOWN - Date.now());
    clearTimeout(scoreTimer);
    scoreTimer = setTimeout(async () => {
      const v = pendingScore; pendingScore = null; lastScoreAt = Date.now();
      try {
        const p = sdk.user.submitScore({ encryptedScore: await encryptScore(v), score: v });
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* ignore */ }
    }, wait);
    return true;
  }

  // Arena leaderboard entries for the in-game top 10, CrazyGames only. Resolve to
  // [{ rank, name, score }] from a real source; null hides the leaderboard panel.
  // The CrazyGames SDK documents score submission but no way to read entries yet,
  // so this stays null until such an API (or your own backend) is available.
  async function fetchLeaderboard() {
    if (!sdk) return null;
    return null;
  }

  function device() {
    const t = safe(() => sdk && sdk.user.systemInfo && sdk.user.systemInfo.device && sdk.user.systemInfo.device.type, null);
    if (t) return t;
    return matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop';
  }

  return {
    init, getItem, setItem, removeItem, loadingStart, loadingStop, gameplayStart, gameplayStop,
    happytime, reportProgress, requestAd, maybeMidgame, setMidgameGate, rewarded, setBanner, bannerResting, onBannerRest: fn => { onBannerRest = fn; }, login, onAuth, device, submitScore, fetchLeaderboard,
    get leaderboardEnabled() { return leaderboardOn(); },
    get hasSdk() { return !!sdk; }, get ready() { return ready; }, get env() { return env; },
    get inGameplay() { return inGameplay; },
    get adBlock() { return adBlock; }, get adsEnabled() { return ADS_ENABLED && !!sdk; },
    get rewardedAvailable() { return ADS_ENABLED && !!sdk && !adBlock; },
    get bannersEnabled() { return BANNERS_ENABLED && ADS_ENABLED && !!sdk && !adBlock; }, get user() { return user; },
    get accountsAvailable() { return !!sdk && accountsOk; },
  };
})();
