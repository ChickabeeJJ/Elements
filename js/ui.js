'use strict';
/* =========================================================================
   UI: home, campaign, loadout editor, elements, upgrades, settings/pause/
   results, the battle HUD and touch controls. Stages start immediately
   with the saved loadout; the loadout is edited only when the player
   wants to (home card, map bar or pause menu).
   ========================================================================= */

const UI = (() => {
  const $ = id => document.getElementById(id);
  let current = 'home';
  let mapRealm = 0;
  let codexSel = 'wind';
  let lastStart = null;
  let hudCache = {};
  let coachStep = 0;
  let returnTo = 'home';

  const colorOf = id => (ELEMENT_BY_ID[id] || NEUTRAL).color;
  function applyAccentTheme(id = Save.loadout()[0]) {
    const el = ELEMENT_BY_ID[id] || NEUTRAL;
    document.documentElement.style.setProperty('--acc', el.color);
    document.documentElement.style.setProperty('--acc-hi', `color-mix(in srgb, ${el.color} 82%, white)`);
  }
  const hex = (id, cls = '') => `<span class="hex ${cls}" style="--c:${colorOf(id)}">${elementIcon(id)}</span>`;
  const NAME = id => (ELEMENT_BY_ID[id] || NEUTRAL).name.toUpperCase();
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (name, cls = '') => `<span class="ic ${cls}" data-icon="${name}"></span>`;
  // key labels follow the player's keyboard layout (AZERTY shows Z/Q/S/D, etc.)
  const keyNames = { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyQ: 'Q', KeyE: 'E', KeyP: 'P' };
  const key = code => keyNames[code] || code;
  const KEYS = ['CLICK', 'Q', 'E'];
  async function loadKeyLayout() {
    try {
      const map = await navigator.keyboard.getLayoutMap();
      for (const c of Object.keys(keyNames)) { const v = map.get(c); if (v && /^\S$/.test(v)) keyNames[c] = v.toUpperCase(); }
      KEYS[1] = key('KeyQ'); KEYS[2] = key('KeyE');
      document.querySelector('.orb-p1 kbd').textContent = KEYS[1];
      document.querySelector('.orb-p2 kbd').textContent = KEYS[2];
      document.querySelectorAll('.sk-key').forEach((k, i) => { k.textContent = KEYS[i + 1]; });
    } catch (e) { /* layout API not available: keep QWERTY labels */ }
  }
  const TIPS = [
    'Knock foes off the islands for an instant ring-out. Hurt foes fly further.',
    'Hitting an elemental weakness deals 160% damage.',
    'A "!" over an enemy means an attack is coming. Jump or dash away.',
    'Careful near edges: falling into the void ends the run.',
    'Frozen foes shatter under Stone and Ice Lance.',
    'Soak foes with Tide, then hit them with Storm.',
    'Swap elements mid-fight with 1, 2 and 3 to chain powers.',
    'Upgrades are permanent. Spend gems between stages.',
  ];

  /* ----------------------------------------------------------- screens */
  function show(name) {
    if (document.body.classList.contains('previewing')) {   // leaving mid-preview
      Game.stopPreview(); Game.hooks.onPreviewMove = null;
      document.body.classList.remove('previewing'); $('previewBar').classList.add('hidden');
    }
    current = name;
    for (const id of ['home', 'map', 'codex', 'forge', 'hub']) $(id).classList.toggle('hidden', id !== name);
    $('hud').classList.toggle('hidden', name !== null);
    document.body.classList.toggle('playing', name === null);
    // the soundtrack plays on the menus and in play alike (it only stops on a defeat screen)
    if (name === 'home') refreshHome();
    Sfx.setMusicPaused(false);
    homeShift();
    syncBanner();
    if (name) Platform.gameplayStop();   // no-op unless gameplay was on
    document.querySelectorAll('.essence-val').forEach(el => { el.textContent = fmt(Save.data.essence); });
  }

  function refreshHome() {
    markNewNotes();
    Meta.syncSeason();
    applyAccentTheme();
    const [r, s] = Save.nextStage();
    const all = Object.keys(Save.data.stars).length >= TOTAL_STAGES;
    $('playSub').textContent = all ? 'ALL STAGES CLEAR' : `STAGE ${stageLabel(r, s)} · ${REALMS[r].name.toUpperCase()}`;
    $('endlessSub').textContent = 'BEST ' + Save.data.endlessBest;
    const tier = Meta.tierOf(Save.data.arena.trophies);
    $('arenaSub').textContent = Mods.active() ? 'CLOSED' : tier.label;
    $('btnArena').title = Mods.active() ? 'The Arena is closed while mods are on' : '';
    document.body.classList.toggle('modded', Mods.active());   // shows the MODDED tag beside PLAY
    refreshRail();
    $('homeStars').textContent = Save.totalStars() + '/' + TOTAL_STAGES * 3;
    const cheapest = Math.min(...UPGRADES.map(u => Save.upgradeCost(u.id) ?? Infinity));
    $('homeForge').classList.toggle('hidden', !(cheapest <= Save.data.essence));
    $('homeLoadout').innerHTML = `<span class="lbl">YOUR ELEMENTS${Save.trial ? ` · <em class="trial-lbl">+ ${NAME(Save.trial)} TRIAL</em>` : ''}</span><div class="row">${(Save.trial ? [Save.trial] : []).concat(Save.loadout()).slice(0, 3).map(id => hex(id)).join('')}<button class="btn small" id="homeChange"><b>CHANGE</b></button></div>`;
    $('homeChange').onclick = () => { Sfx.ensure(); Sfx.click(); openLoadout(); };
    refreshUser(); refreshGemAd();
    setTimeout(() => { if (current === 'home' && !modalOpen() && !maybeEventIntro()) maybeSeasonSummary(); }, 400);
  }

  /* -------------------------------------------------------- banner ad */
  // CrazyGames only, one banner at a time and never during play. Two places:
  //  - #cgSide, 300x250 beside a result card, when the window has the room for it
  //  - #cgBanner, a strip on the menus (728x90 on big windows, 320x50 otherwise): at the bottom
  //    on computers, at the top on touch devices. body.banner-on keeps that strip free on every
  //    screen and pop-up, so it never covers the game's UI.
  // Short windows need all their height, so there only the Stages, Shop and Upgrades menus carry it.
  const LEADER = { width: 728, height: 90 }, STRIP = { width: 320, height: 50 }, BOX = { width: 300, height: 250 };
  let resultOpen = false, overlayOpen = false;
  function bannerSpot() {
    if (!Platform.bannersEnabled || !Save.data.tutorialDone || document.querySelector('#cine, .mm, #rotate:not(.hidden)')) return null;
    const short = innerHeight < 480, ui = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui')) || 1;
    if (resultOpen) {
      const r = $('sheet').getBoundingClientRect(), room = innerWidth - r.right;
      if (room >= BOX.width + 36 && innerHeight >= 420 && !Platform.bannerResting('cgSide')) return { id: 'cgSide', size: BOX, left: Math.round(r.right + (room - BOX.width) / 2) };
      if (short) return null;
    } else if (!current || document.body.classList.contains('previewing')) return null;
    else if (short && !['map', 'codex', 'forge'].includes(current)) return null;
    if (Platform.bannerResting('cgBanner')) return null;
    const size = innerHeight >= 640 && innerWidth - 410 * ui >= LEADER.width + 24 ? LEADER : STRIP;
    // computers' main menu: centred in the open space beside the menu column
    const from = current === 'home' && !resultOpen && !document.body.classList.contains('touch') ? document.querySelector('.home-panel').getBoundingClientRect().right : 0;
    return { id: 'cgBanner', size, left: Math.round(from + (innerWidth - from - size.width) / 2) };
  }
  function syncBanner() {
    const at = bannerSpot(), root = document.body;
    root.classList.toggle('banner-on', !!at && at.id === 'cgBanner');
    for (const id of ['cgBanner', 'cgSide']) {
      const el = $(id), on = !!at && at.id === id;
      el.classList.toggle('hidden', !on);
      if (on) {
        Object.assign(el.style, { left: at.left + 'px', width: at.size.width + 'px', height: at.size.height + 'px' });
        if (id === 'cgBanner') root.style.setProperty('--ad-h', at.size.height + 'px');
      }
      Platform.setBanner(id, on ? at.size : null);
    }
    fitScreen();
  }

  // Menus that must fit the game frame without a scrollbar: if the content is a little
  // taller than the frame (small windows, banner strip), scale it down to fit.
  const FIT_SCREENS = ['map', 'forge', 'hub'];
  function fitScreen() {
    for (const id of FIT_SCREENS) {
      const el = $(id);
      el.style.setProperty('--fit', 1);
      if (id !== current) continue;
      for (let i = 0; i < 3; i++) {
        const over = el.scrollHeight - el.clientHeight;
        if (over <= 1) break;
        const k = parseFloat(el.style.getPropertyValue('--fit')) || 1;
        el.style.setProperty('--fit', Math.max(0.85, k * el.clientHeight / el.scrollHeight).toFixed(3));
      }
    }
    // the Elements detail pane: scale its content down a little rather than scroll
    const det = $('codexDetail');
    det.style.setProperty('--fit', 1);
    // phones scroll the pane at full size instead: scaling made text and buttons too small to read or tap
    if (current === 'codex' && !document.body.classList.contains('touch')) for (let i = 0; i < 3; i++) {
      if (det.scrollHeight - det.clientHeight <= 1) break;
      const k = parseFloat(det.style.getPropertyValue('--fit')) || 1;
      det.style.setProperty('--fit', Math.max(0.85, k * det.clientHeight / det.scrollHeight).toFixed(3));
    }
  }

  // every rewarded-ad offer uses the same button as its alternative (same size, font and
  // colour, per CrazyGames rules), marked with a video-camera icon so it's clear an ad plays
  const adTag = () => `<span class="rw-mark" title="Watch a video">${ic('video')}</span>`;
  const adBtn = (id, label, extra = '') => `<button class="btn rw-offer${extra}" id="${id}">${adTag()}<b>${label}</b></button>`;

  // opt-in rewarded gems, five a day and worth less each time (300 a day in all): offered on
  // the main menu, and when something costs more than you have
  const GEM_ADS = [100, 70, 50, 40, 40], GEM_AD_CAP = GEM_ADS.length;
  const SPARK_AD = 25, SPARK_AD_CAP = 2;   // New Year: Sparks for an ad in the Spark Shop, per day
  const SHIELD_CAP = 3;            // Arena losses shielded by an ad, per day
  const FREE_ITEM_GAP = 4 * 3600 * 1000;   // a free item by ad every 4 hours
  function gemAdsLeft() {
    const a = Save.data.ads, d = Math.floor(Date.now() / 86400000);
    if (a.day !== d) { a.day = d; a.n = 0; }
    return Math.max(0, GEM_AD_CAP - a.n);
  }
  const nextGemAd = () => GEM_ADS[GEM_AD_CAP - gemAdsLeft()] || 0;
  function sparkAdsLeft() {
    const a = Save.data.ads, d = Math.floor(Date.now() / 86400000);
    if (a.sparkDay !== d) { a.sparkDay = d; a.sparkN = 0; }
    return Platform.rewardedAvailable ? Math.max(0, SPARK_AD_CAP - a.sparkN) : 0;
  }
  function refreshGemAd() {
    const b = $('homeGems'), on = Platform.rewardedAvailable && Save.data.tutorialDone && gemAdsLeft() > 0;
    b.classList.toggle('hidden', !on);
    if (on) { b.querySelector('b').textContent = `+${nextGemAd()}`; b.onclick = () => { Sfx.ensure(); Sfx.click(); needGems(0, refreshGemAd); }; }
  }
  // short > 0: a purchase came up short; short === 0: opened from the main menu's gem button
  function needGems(short, after) {
    if (short) Sfx.denied();
    if (!Platform.rewardedAvailable || gemAdsLeft() <= 0) {
      toast(Platform.adBlock ? 'REWARDED ADS UNAVAILABLE · AD BLOCKER DETECTED' : `NEED ${short} MORE GEMS`);
      return;
    }
    const GEM_AD = nextGemAd();
    modal(`<h2>${short ? `NEED ${short} MORE GEMS` : 'FREE GEMS'}</h2>
      <p class="tip">Watch a short ad for <b>+${GEM_AD} gems</b>. ${gemAdsLeft()} left today.</p>
      <div class="actions"><button class="btn" id="gaNo"><b>NOT NOW</b></button>${adBtn('gaYes', `+${GEM_AD} GEMS`)}</div>`, sh => {
      sh.querySelector('#gaNo').onclick = () => { Sfx.click(); closeModal(); };
      const yes = sh.querySelector('#gaYes');
      yes.onclick = () => {
        Sfx.click(); yes.disabled = true;
        Platform.rewarded(ok => {
          closeModal();
          if (!ok) { toast('AD UNAVAILABLE'); return; }
          Save.data.ads.n++; Save.data.essence += GEM_AD; Save.save();
          Sfx.pickup(); toast(`YOU GOT ${GEM_AD} GEMS`);
          document.querySelectorAll('.essence-val').forEach(el => { el.textContent = fmt(Save.data.essence); });
          after && after();
        });
      };
    });
  }

  function refreshUser() {
    const chip = $('userChip');
    if (!Platform.accountsAvailable) { chip.classList.add('hidden'); return; }
    chip.classList.remove('hidden');
    const user = Platform.user;
    chip.innerHTML = user ? `${user.profilePictureUrl ? `<img src="${esc(user.profilePictureUrl)}" alt="">` : ''}<b>${esc(String(user.username || 'PLAYER').toUpperCase().slice(0, 16))}</b>` : '<b>LOG IN TO SAVE</b>';
    chip.onclick = user ? () => { Sfx.click(); openProfile(); } : async () => { Sfx.click(); await Platform.login(); };
  }

  // CrazyGames profile: the player's own record (nothing here is shared with anyone)
  function openProfile() {
    const user = Platform.user || {};
    const a = Save.data.arena, d = Save.data, now = Meta.tierOf(a.trophies), best = Meta.tierOf(Math.max(a.peak, a.trophies));
    const games = a.wins + a.losses;
    const name = String(user.username || 'PLAYER');
    const cleared = Object.values(d.stars).filter(v => v > 0).length;
    const winterCleared = Object.values(d.winter.stars || {}).filter(v => v > 0).length;
    const cos = d.cos.hats.length + d.cos.colours.length - 1;
    const stats = [
      ['sword', 'FOES DEFEATED', fmt(d.stats.kills)], ['burst', 'RING OUTS', fmt(d.stats.ringouts)], ['crown', 'BOSSES BEATEN', fmt(d.stats.bosses)],
      ['map', 'STAGES CLEARED', `${cleared}/${TOTAL_STAGES}`], ['star', 'CAMPAIGN STARS', `${Save.totalStars()}/${TOTAL_STAGES * 3}`], ['infinity', 'ENDLESS BEST', fmt(d.endlessBest)],
      ['swirl', 'ELEMENTS', `${Save.unlockedElements().length}/${ELEMENTS.length}`], ['gift', 'COSMETICS', fmt(cos)], ['snow', 'WINTERFEST', `${winterCleared}/${WINTER_COUNT}`],
    ];
    const hist = (a.history || []).slice(-3).reverse();
    modal(`<div class="pf-head" style="--tc:${now.color}">
        <span class="pf-ava">${user.profilePictureUrl ? `<img src="${esc(user.profilePictureUrl)}" alt="">` : `<b>${esc(name.slice(0, 1).toUpperCase())}</b>`}</span>
        <div class="pf-id"><h2>${esc(name.toUpperCase().slice(0, 18))}</h2><div class="pf-tags">${tierBadge(now, 'sm')}<b>${now.label}</b>${seasonChip()}</div></div>
        <button class="round pf-x" id="pfClose" aria-label="Close">${ic('back')}</button>
      </div>
      <div class="pf-body">
        <div class="pf-hero ol"><canvas id="pfCanvas"></canvas><div class="pf-lo">${Save.loadout().map(id => hex(id)).join('')}</div></div>
        <div class="pf-main">
          <div class="pf-arena ol" style="--tc:${best.color}">
            ${tierBadge(best, 'lg')}
            <div class="pf-elo"><small>BEST ARENA RATING</small><b>${ic('trophy')}${fmt(Math.max(a.peak, a.trophies))}</b><span>${best.label} · ALL-TIME PEAK</span></div>
            <div class="pf-ar">
              <div><b>${fmt(a.trophies)}</b><small>NOW</small></div><div><b>${fmt(Math.max(a.seasonPeak || 0, a.trophies))}</b><small>SEASON PEAK</small></div>
              <div><b>${a.wins}–${a.losses}</b><small>RECORD</small></div><div><b>${games ? Math.round(a.wins / games * 100) : 0}%</b><small>WIN RATE</small></div><div><b>${a.bestStreak}</b><small>BEST STREAK</small></div>
            </div>
            ${hist.length ? `<div class="pf-hist">${hist.map(h => `<span>S${h.season}<b>${h.tier}</b>${fmt(h.peak)}</span>`).join('')}</div>` : ''}
          </div>
          <div class="pf-sec">LIFETIME</div>
          <div class="pf-stats">${stats.map(([i, l, v]) => `<div class="ol">${ic(i)}<b>${v}</b><small>${l}</small></div>`).join('')}</div>
        </div>
      </div>`, sh => {
      Icons.hydrate(sh);
      Cosmetics.liveMannequin(sh.querySelector('#pfCanvas'), () => ({ colour: Cosmetics.colour().id, hat: Cosmetics.hat(), accent: (ELEMENT_BY_ID[Save.loadout()[0]] || NEUTRAL).color }));
      sh.querySelector('#pfClose').onclick = () => { Sfx.click(); closeModal(); };
    }, 'profile');
  }

  /* --------------------------------------------------------------- map */
  function openMap(r) {
    const [nr] = Save.nextStage();
    mapRealm = r != null ? r : nr;
    tabPage = null;
    if (r != null || !Meta.winterLive()) mapMode = 'chapters';   // a specific chapter (or no event) means the chapter view
    Game.idleScene(mapMode === 'event' ? WINTER_REALM : mapRealm);
    show('map');
    renderMap();
  }

  // chapter tabs: one row of four, with arrows that page to the next / previous four
  const TAB_PAGE = 4;
  let tabPage = null, tabSlide = '';
  function renderTabs() {
    const tabs = $('realmTabs');
    const pages = Math.ceil(REALMS.length / TAB_PAGE);
    if (tabPage == null) tabPage = Math.floor(mapRealm / TAB_PAGE);
    tabPage = Math.max(0, Math.min(pages - 1, tabPage));
    const first = tabPage * TAB_PAGE;
    const arrow = (dir, label) => `<button type="button" class="tab-arrow ${dir}" aria-label="${label}" ${dir === 'prev' ? (tabPage === 0 ? 'disabled' : '') : (tabPage === pages - 1 ? 'disabled' : '')}>${ic('back')}</button>`;
    const oldRow = tabSlide && tabs.querySelector('.tab-page');
    const ghost = oldRow ? oldRow.cloneNode(true) : null;
    tabs.innerHTML = `${arrow('prev', 'Previous chapters')}<div class="tab-view"><div class="tab-page"></div></div>${arrow('next', 'Next chapters')}`;
    const row = tabs.querySelector('.tab-page');
    REALMS.slice(first, first + TAB_PAGE).forEach((realm, j) => {
      const i = first + j, open = Save.realmOpen(i);
      const b = document.createElement('button');
      b.className = (i === mapRealm && mapMode === 'chapters' ? 'active' : '') + (open ? '' : ' locked');
      b.style.setProperty('--c', realm.tint);
      b.innerHTML = `<small>${i + 1}</small>${realm.name.toUpperCase()}${open ? '' : '<span class="ic" data-icon="lock"></span>'}`;
      b.title = realm.name;
      b.onclick = () => {
        if (!open) { Sfx.denied(); toast(`DEFEAT ${REALMS[i - 1].boss.name.toUpperCase()} FIRST`); return; }
        Sfx.click(); mapRealm = i; mapMode = 'chapters'; Game.idleScene(i); renderMap();
      };
      row.appendChild(b);
    });
    // slide: the old page leaves one way while the new one comes in from the other side
    if (ghost && row.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const d = tabSlide === 'from-right' ? 1 : -1, opt = { duration: 340, easing: 'cubic-bezier(.25,.8,.25,1)' };
      ghost.classList.add('ghost'); ghost.setAttribute('aria-hidden', 'true');
      ghost.querySelectorAll('button').forEach(x => { x.tabIndex = -1; });
      row.parentNode.appendChild(ghost);
      ghost.animate([{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-d * 100}%)`, opacity: 0 }], opt).onfinish = () => ghost.remove();
      row.animate([{ transform: `translateX(${d * 100}%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], opt);
    }
    tabSlide = '';
    tabs.querySelector('.tab-arrow.prev').onclick = () => { Sfx.click(); tabPage--; tabSlide = 'from-left'; renderTabs(); };
    tabs.querySelector('.tab-arrow.next').onclick = () => { Sfx.click(); tabPage++; tabSlide = 'from-right'; renderTabs(); };
    Icons.hydrate(tabs);
  }

  // Winterfest: the event chapter lives under Stages while the event runs
  let mapMode = 'chapters';
  function renderMap() {
    const evBtn = $('mapEvent'), live = Meta.winterLive(), ny = Meta.newYearLive();
    evBtn.classList.toggle('hidden', !live && !ny);
    evBtn.classList.toggle('ny', !!ny);
    evBtn.innerHTML = ny ? `${ic('fireworkUi')}<b>NEW YEAR</b>` : `${ic('snow')}<b>WINTERFEST</b>`;
    Icons.hydrate(evBtn);
    if (!live) mapMode = 'chapters';
    evBtn.classList.toggle('on', mapMode === 'event');
    evBtn.onclick = ny ? () => { Sfx.click(); openHub('event'); } : () => { Sfx.click(); mapMode = mapMode === 'event' ? 'chapters' : 'event'; Game.idleScene(mapMode === 'event' ? WINTER_REALM : mapRealm); renderMap(); };
    // modded maps sit under Stages too, once there are any
    const mmBtn = $('mapMods'), myMaps = Mods.maps();
    mmBtn.classList.toggle('hidden', !myMaps.length);
    if (!myMaps.length && mapMode === 'mods') mapMode = 'chapters';
    mmBtn.classList.toggle('on', mapMode === 'mods');
    mmBtn.onclick = () => { Sfx.click(); mapMode = mapMode === 'mods' ? 'chapters' : 'mods'; Game.idleScene(mapRealm); renderMap(); };
    if (mapMode === 'mods') { renderModMaps(myMaps); return; }
    if (mapMode === 'event') { renderWinterMap(); return; }
    if (tabPage != null && Math.floor(mapRealm / TAB_PAGE) !== tabPage && !$('realmTabs').contains(document.activeElement)) tabPage = null;
    renderTabs();
    const realm = REALMS[mapRealm];
    const aff = AFFINITY[realm.element];
    const stars = Array.from({ length: STAGES_PER_REALM }, (_, s) => Save.data.stars[stageKey(mapRealm, s)] || 0).reduce((a, b) => a + b, 0);
    $('realmHead').innerHTML = `<h3>${realm.name.toUpperCase()}</h3>
      <span class="tag">${hex(realm.element)} ${NAME(realm.element)} FOES</span>
      <span class="tag">${aff.weak.map(w => hex(w)).join('')} WEAK TO</span>
      <span class="tag"><span class="ic star" data-icon="star"></span> ${stars}/${STAGES_PER_REALM * 3}</span>`;
    const [nr, ns] = Save.nextStage();
    const grid = $('stageGrid');
    grid.innerHTML = '';
    grid.className = 'stage-grid';
    grid.classList.toggle('nine', mapRealm === 0);
    if (mapRealm === 0) {
      // stage 0: the tutorial the first time, afterwards a sandbox to try elements on a dummy
      const done = Save.data.tutorialDone;
      const z = document.createElement('button');
      z.className = 'stage-card zero';
      z.style.setProperty('--c', realm.tint);
      z.innerHTML = `<span class="n">0</span><span class="ic zero-ic" data-icon="${done ? 'target' : 'book'}"></span><small>${done ? 'TESTING' : 'TUTORIAL'}</small>`;
      z.onclick = () => { Sfx.click(); done ? startTesting() : startTutorial(); };
      grid.appendChild(z);
    }
    for (let s = 0; s < STAGES_PER_REALM; s++) {
      const open = Save.stageOpen(mapRealm, s);
      const st = Save.data.stars[stageKey(mapRealm, s)] || 0;
      const boss = s === STAGES_PER_REALM - 1;
      const unlock = elementUnlockedBy(mapRealm, s);
      const cur = mapRealm === nr && s === ns && !st;
      const el = document.createElement('button');
      if (boss) el.title = realm.boss.name;
      el.className = 'stage-card' + (boss ? ' boss' : '') + (!open ? ' locked' : cur ? ' current' : '');
      el.style.setProperty('--c', realm.tint);
      el.innerHTML = `<span class="n">${open ? (boss ? '<span class="ic" data-icon="crown"></span>' : s + 1) : '<span class="ic" data-icon="lock"></span>'}</span>
        <span class="stars">${[1, 2, 3].map(k => `<span class="ic${k <= st ? ' on' : ''}" data-icon="star"></span>`).join('')}</span>
        <small>${boss ? 'BOSS' : '<span class="st-word">STAGE </span>' + stageLabel(mapRealm, s)}</small>
        ${unlock && !st ? `<span class="reward" title="Unlocks ${unlock.name}">${hex(unlock.id)}</span>` : ''}`;
      el.onclick = () => {
        if (!open) { Sfx.denied(); toast('CLEAR THE PREVIOUS STAGE FIRST'); return; }
        Sfx.click(); const r = mapRealm; Platform.maybeMidgame(() => startStage(r, s));
      };
      grid.appendChild(el);
    }
    Icons.hydrate($('realmHead')); Icons.hydrate(grid);
    fitScreen();
  }

  /* ------------------------------------------------------- Winterfest */
  function hatThumb(id, size = 34) { return `<canvas class="hat-thumb" data-hat="${id}" width="${size}" height="${size}"></canvas>`; }
  function drawHatThumbs(root) {
    root.querySelectorAll('canvas[data-hat]').forEach(cv => {
      const n = +cv.getAttribute('width'), dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = n * dpr; cv.height = n * dpr; cv.style.width = cv.style.height = n + 'px';
      const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sc = n / 52;   // frame the head and hat: the head sits ~100 units above the feet
      Cosmetics.drawMannequin(g, n / 2 - 1, n * 0.66 + 100 * sc, sc, Cosmetics.colour().id, cv.dataset.hat, 0);
    });
  }
  // the Winterfest chapter screen: event header, reward track, a 2 x 10 stage grid and a detail panel,
  // in the same panel language as the campaign screens
  const WF_COL = { gifts: '#f2c46b', snowman: '#8fd3ff', brawl: '#8be0a4', boss: '#ff6b7d' };
  let wfSel = null;
  function renderModMaps(list) {
    renderTabs();
    $('realmHead').innerHTML = `<div class="mm-head"><h3>MODDED MAPS</h3><p>Maps made in the map maker. <b>Modded maps never pay out.</b></p></div>`;
    const grid = $('stageGrid');
    grid.className = 'stage-grid mm-maps';
    grid.innerHTML = list.map(m => `<button class="mmap-card" data-play="${m.id}" style="--c:${m.accent}">
        <img alt="" src="${MapKit.preview(m, 320, 180)}">
        <div><b>${esc(m.name)}</b><small>${themeName(m.theme)} · ${m.waves.length} WAVES</small></div>
        <span class="mm-play">${ic('play')}</span>
      </button>`).join('');
    Icons.hydrate(grid);
    grid.querySelectorAll('[data-play]').forEach(b => b.onclick = () => { Sfx.click(); const m = Mods.list().find(x => x.id === b.dataset.play); if (m) startMap(m); });
  }
  function renderWinterMap() {
    renderTabs();
    const ev = Meta.liveEvent();
    const cleared = WINTER_STAGES.filter(w => winterStars(w.i) > 0).length, stars = WINTER_STAGES.reduce((t, w) => t + winterStars(w.i), 0);
    const firstOpen = WINTER_STAGES.find(w => !winterStars(w.i)) || WINTER_STAGES[WINTER_COUNT - 1];
    if (wfSel == null || !winterOpen(wfSel)) wfSel = firstOpen.i;
    $('realmHead').innerHTML = `<div class="wf-head">
        <div class="wf-brand">
          <small class="wf-kicker"><i class="live-dot"></i>LIMITED EVENT · ENDS IN <b data-until="${ev.end}">${Meta.fmtLeft(ev.end - Date.now())}</b></small>
          <h3>WINTERFEST</h3>
          <p>20 stages · new game modes · exclusive hats</p>
        </div>
        <div class="wf-stats">
          <div><b>${cleared}<small>/${WINTER_COUNT}</small></b><span>CLEARED</span></div>
          <div><b>${stars}<small>/${WINTER_COUNT * 3}</small></b><span>STARS</span></div>
        </div>
      </div>`;
    const grid = $('stageGrid');
    grid.className = 'stage-grid winter-v2';
    const track = `<div class="wf-track card ol">
      <span class="wf-track-l">REWARDS</span>
      <div class="wf-rail"><div class="wf-bar"><i style="width:${cleared / WINTER_COUNT * 100}%"></i></div>
      ${Object.entries(WINTER_MILESTONES).map(([i, h]) => { const got = Cosmetics.ownsHat(h); return `<div class="wf-reward ol${got ? ' got' : ''}" style="left:${(+i + 1) / WINTER_COUNT * 100}%" title="${HAT_BY_ID[h].name} · stage ${+i + 1}"><span class="pic">${hatThumb(h, 34)}</span><span class="txt"><b>${HAT_BY_ID[h].name.toUpperCase()}</b><small>${got ? 'EARNED' : 'STAGE ' + (+i + 1)}</small></span></div>`; }).join('')}</div></div>`;
    const tiles = WINTER_STAGES.map(w => {
      const open = winterOpen(w.i), st = winterStars(w.i), hat = WINTER_MILESTONES[w.i], M = WINTER_MODES[w.mode];
      const cls = ['wf-tile', 'ol', w.mode, open ? '' : 'locked', winterDateLocked(w.i) ? 'dated' : '', st ? 'done' : '', w === firstOpen && !st ? 'current' : '', w.i === wfSel ? 'sel' : ''].join(' ');
      return `<button type="button" class="${cls}" data-i="${w.i}" style="--c:${WF_COL[w.mode]}" title="${M.name}${w.twist !== 'none' ? ' · ' + TWISTS[w.twist].name : ''}">
        <span class="no">${open ? (w.mode === 'boss' ? ic('crown') : w.i + 1) : ic('lock')}</span>
        <span class="md">${ic(M.icon)}</span>
        <span class="st">${[1, 2, 3].map(k => `<i class="${k <= st ? 'on' : ''}"></i>`).join('')}</span>
        ${winterDateLocked(w.i) ? '<span class="dt">DEC 15</span>' : ''}${hat ? `<span class="rw${Cosmetics.ownsHat(hat) ? ' got' : ''}" title="Reward: ${HAT_BY_ID[hat].name}">${ic('gift')}</span>` : ''}</button>`;
    }).join('');
    grid.innerHTML = `${track}<div class="wf-main">
        <div class="wf-board card ol"><div class="wf-tiles">${tiles}</div>
          <div class="wf-legend">${['gifts', 'snowman', 'brawl', 'boss'].map(m => `<span style="--c:${WF_COL[m]}"><i></i>${WINTER_MODES[m].name.toUpperCase()}</span>`).join('')}<span class="rwk">${ic('gift')}HAT REWARD</span></div></div>
        <div class="wf-detail card ol" id="wfDetail"></div>
      </div>`;
    Icons.hydrate($('realmHead')); Icons.hydrate(grid); drawHatThumbs(grid);
    grid.querySelectorAll('.wf-tile').forEach(b => {
      b.onclick = () => {
        const i = +b.dataset.i;
        if (!winterOpen(i)) { Sfx.denied(); toast(winterLockMsg(i)); } else Sfx.click();
        wfSel = i;
        grid.querySelectorAll('.wf-tile.sel').forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
        renderWinterDetail();
      };
      b.ondblclick = () => { if (winterOpen(+b.dataset.i)) Platform.maybeMidgame(() => startWinter(+b.dataset.i)); };
    });
    renderWinterDetail();
    fitScreen();
  }
  function renderWinterDetail() {
    const det = $('wfDetail');
    if (!det) return;
    const w = WINTER_STAGES[wfSel], M = WINTER_MODES[w.mode], open = winterOpen(w.i), st = winterStars(w.i), hat = WINTER_MILESTONES[w.i];
    const tw = TWISTS[w.twist];
    const boss = w.mode === 'boss' ? WINTER_BOSSES[w.i < 10 ? 'gloomgrump' : 'frostbeard'] : null;
    const firstTime = w.i === 0 && !Save.data.winter.tutDone;
    const gems = 14 + w.i * 2 + (st ? 0 : 20);
    det.style.setProperty('--c', WF_COL[w.mode]);
    det.innerHTML = `<div class="wfd-top">
        <span class="wfd-ic">${ic(M.icon)}</span>
        <div><small>STAGE ${winterLabel(w.i)}${boss ? ' · BOSS' : ''}</small><h3>${boss ? boss.name.toUpperCase() : M.name.toUpperCase()}</h3></div>
      </div>
      <div class="wfd-body">
        <div class="wfd-row"><span class="k">GOAL</span><span class="v">${firstTime ? 'Guided how-to: grab presents, defend a snowman, see the rewards' : boss ? `${boss.title}. Defeat them` : M.goal(w.n)}</span></div>
        <div class="wfd-row"><span class="k">MODE</span><span class="v">${M.name}</span></div>
        <div class="wfd-row"><span class="k">TWIST</span><span class="v">${w.twist === 'none' || firstTime ? 'None' : `<b>${tw.name}</b> · ${tw.desc}`}</span></div>
        <div class="wfd-row"><span class="k">BEST</span><span class="v stars">${[1, 2, 3].map(k => `<span class="ic${k <= st ? ' on' : ''}" data-icon="star"></span>`).join('')}</span></div>
        <div class="wfd-row"><span class="k">REWARD</span><span class="v rw">${ic('gem', 'gem')}<b>${gems}</b>${hat ? `<span class="hatrw${Cosmetics.ownsHat(hat) ? ' got' : ''}">${hatThumb(hat, 22)}${HAT_BY_ID[hat].name}${Cosmetics.ownsHat(hat) ? ' · earned' : ''}</span>` : ''}</span></div>
      </div>
      <button class="btn primary wfd-play" id="wfdPlay" ${open ? '' : 'disabled'}>${open ? ic('play') : ic('lock')}<b>${open ? (st ? 'PLAY AGAIN' : 'PLAY') : winterLockMsg(w.i)}</b></button>`;
    Icons.hydrate(det); drawHatThumbs(det);
    const pb = det.querySelector('#wfdPlay');
    if (pb && open) pb.onclick = () => { Sfx.click(); Platform.maybeMidgame(() => startWinter(w.i)); };
  }
  function startWinter(i) {
    if (!Meta.winterLive()) { toast('WINTERFEST HAS ENDED'); return; }
    const tutorial = i === 0 && !Save.data.winter.tutDone;
    lastStart = { mode: 'event', i };
    closeModal(); show(null);
    Game.start({ mode: 'event', i, tutorial });
    hudCache = {};
    buildHud();
    const w = WINTER_STAGES[i], M = WINTER_MODES[w.mode];
    setChip('frost', `WINTERFEST ${winterLabel(i)}`);
    if (tutorial) return;
    banner(w.mode === 'boss' ? 'BOSS STAGE' : M.name.toUpperCase(), w.mode === 'boss' ? 'boss' : '');
    setTimeout(() => { if (Game.state === 'play') toast(M.goal(w.n).toUpperCase()); }, 1100);
    if (w.twist !== 'none') setTimeout(() => { if (Game.state === 'play') toast(`${TWISTS[w.twist].name.toUpperCase()} · ${TWISTS[w.twist].desc}`); }, 3000);
  }
  /* ------------------------------------------------------- event intros
     A short cinematic that plays the first time a player enters an event, before its how-to.
     For a future event: add an entry here (its backdrop realm, a colour, and its beats), then call
     playEventIntro('<key>', start) where that event's first stage starts. Each plays once per player
     (Save.data.intros), and can always be skipped. Beat kinds:
       line  { t, kicker?, text }        a caption: small kicker over a large line
       eyes  { t }                       pairs of glowing eyes blinking in the dark at the bottom
       title { t, text, sub }            the event title, with a light sweep across it
     t is when the beat starts (s); each lasts until the next one. */
  const EVENT_INTROS = {
    winterfest: {
      realm: () => WINTER_REALM, color: '#bfeaff', accent: '#ff5a6e', len: 12.5,
      beats: [
        { t: 0.6, kind: 'line', kicker: 'EVERY DECEMBER', text: 'The islands fall quiet under the snow' },
        { t: 3.6, kind: 'eyes', kicker: 'BUT IN THE DRIFTS', text: 'Something has been waiting' },
        { t: 6.6, kind: 'line', kicker: 'THE KRAMPLINGS ARE LOOSE', text: 'And every present is gone' },
        { t: 9.2, kind: 'title', text: 'WINTERFEST' },
      ],
    },
  };
  function playEventIntro(key, then, seenKey = key) {
    const I = EVENT_INTROS[key];
    const finish = () => { Save.data.intros[seenKey] = true; Save.save(); then && then(); };
    if (!I || matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
    closeModal();
    for (const id of ['home', 'map', 'codex', 'forge', 'hub']) $(id).classList.add('hidden');
    $('hud').classList.add('hidden');
    Game.idleScene(I.realm());
    const el = document.createElement('div');
    el.id = 'cine'; el.style.setProperty('--cc', I.color); el.style.setProperty('--ca', I.accent);
    el.innerHTML = `<canvas></canvas><i class="cb top"></i><i class="cb bot"></i><div class="cine-cap"><small></small><b></b></div>
      <div class="ttl"><h1></h1><p></p></div><button class="btn small cine-skip" type="button"><b>SKIP</b></button>`;
    document.body.appendChild(el);
    // the trailer shows the event's landscape alone (no arena, no fighters): its backdrop is drawn
    // straight onto the trailer canvas, framed to cover the screen
    $('stage').style.visibility = 'hidden';
    const cv = el.querySelector('canvas'), g = cv.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    let land = null;
    const size = () => {
      cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
      const k = Math.max(innerWidth / W, innerHeight / H), vw = innerWidth / k, vh = innerHeight / k;
      land = Backdrop.render(I.realm(), { x0: (W - vw) / 2, y0: (H - vh) / 2, w: vw, h: vh }, Math.min(2, k * dpr));
    };
    size(); addEventListener('resize', size);
    // a few large, soft flakes close to the lens, spread evenly (golden-ratio sequence) in three depths
    const flakes = Array.from({ length: 36 }, (_, i) => ({ x: (i * 0.618034) % 1, y: (i * 0.754878) % 1, z: [0.4, 0.65, 1][i % 3], ph: i * 1.7 }));
    // three pairs of eyes, each peeking from the foot of a chosen pine in the mid treeline, opening one
    // at a time (world positions; mapped through the push-in when drawn)
    let eyes = null;
    const pickEyes = () => {
      const T = WINTER_TREES.slice().sort((a, b) => a.x - b.x);
      if (!T.length) return [];
      const at = fx => T.reduce((best, t) => Math.abs(t.x - W * fx) < Math.abs(best.x - W * fx) ? t : best, T[0]);
      return [[0.3, 0.2], [0.76, 1.15], [0.12, 2.1]].map(([fx, on]) => { const t = at(fx); return { wx: t.x + 4, wy: t.y - t.h * 0.2, on, s: t.h / 100 }; });
    };
    const cap = el.querySelector('.cine-cap'), ttl = el.querySelector('.ttl');
    let t0 = performance.now(), raf = 0, beatIdx = -1, done = false;
    const end = () => {
      if (done) return; done = true;
      cancelAnimationFrame(raf); removeEventListener('resize', size);
      el.classList.add('out');
      setTimeout(() => { el.remove(); $('stage').style.visibility = ''; Backdrop.invalidate(); for (const f of Game.dev.all()) f.hidden = false; const hero = Game.dev.player(); if (hero) hero.hidden = false; finish(); }, 600);
    };
    el.querySelector('.cine-skip').onclick = () => { Sfx.click(); end(); };
    Sfx.whoosh();
    const frame = now => {
      const t = (now - t0) / 1000;
      if (t >= I.len) { end(); return; }
      // an empty landscape: the menu's demo fighters stay out of shot
      for (const f of Game.dev.all()) f.hidden = true; const hero = Game.dev.player(); if (hero) hero.hidden = true;
      // the current beat
      let bi = -1; for (let i = 0; i < I.beats.length; i++) if (t >= I.beats[i].t) bi = i;
      if (bi !== beatIdx) {
        beatIdx = bi; const B = I.beats[bi];
        cap.classList.remove('in'); ttl.classList.remove('in');
        if (B) {
          if (B.kind === 'title') { ttl.querySelector('h1').textContent = B.text; ttl.querySelector('p').textContent = B.sub || ''; requestAnimationFrame(() => ttl.classList.add('in')); Sfx.unlock(); }
          else { cap.querySelector('small').textContent = B.kicker || ''; cap.querySelector('b').textContent = B.text || ''; requestAnimationFrame(() => cap.classList.add('in')); Sfx.whoosh(); }
        }
      }
      const B = I.beats[beatIdx];
      const W2 = cv.width, H2 = cv.height;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W2, H2);
      // slow push-in on the landscape (eased), anchored a little below centre
      let toScr = null;
      if (land) {
        const u = Math.min(1, t / I.len), e = 1 - Math.pow(1 - u, 2), z = 1.14 - 0.14 * e;
        const dw = W2 * z, dh = H2 * z, dx = (W2 - dw) / 2, dy = (H2 - dh) * 0.62 - H2 * 0.03 * (1 - e);
        g.drawImage(land, dx, dy, dw, dh);
        const kk = Math.max(innerWidth / W, innerHeight / H), vw = innerWidth / kk, vh = innerHeight / kk, vx = (W - vw) / 2, vy = (H - vh) / 2;
        toScr = (wx, wy) => [dx + (wx - vx) / vw * dw, dy + (wy - vy) / vh * dh, dw / vw];
      }
      // vignette that opens from black at the start and closes at the end
      const open = Math.min(1, t / 1.4), close = Math.max(0, (t - (I.len - 1)) / 1);
      const vg = g.createRadialGradient(W2 / 2, H2 * 0.45, Math.min(W2, H2) * (0.15 + 0.4 * open), W2 / 2, H2 * 0.45, Math.max(W2, H2) * 0.75);
      vg.addColorStop(0, 'rgba(4,6,14,0)'); vg.addColorStop(1, 'rgba(4,6,14,0.85)');
      g.fillStyle = vg; g.fillRect(0, 0, W2, H2);
      g.fillStyle = `rgba(4,6,14,${Math.max(1 - open * 1.2, close)})`; g.fillRect(0, 0, W2, H2);
      // close, soft snow drifting across the lens
      for (const f of flakes) {
        const x = ((f.x + t * 0.008 * f.z + Math.sin(t * 0.5 + f.ph) * 0.004) % 1) * W2, y = ((f.y + t * 0.035 * f.z) % 1) * H2, r = f.z * 3.2 * dpr;
        const fg = g.createRadialGradient(x, y, 0, x, y, r * 2);
        fg.addColorStop(0, `rgba(238,246,255,${0.2 + f.z * 0.45})`); fg.addColorStop(1, 'rgba(238,246,255,0)');
        g.fillStyle = fg; g.beginPath(); g.arc(x, y, r * 2, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      // eyes in the drifts
      if (B && B.kind === 'eyes') {
        const k = Math.min(1, (t - B.t) / 0.8);
        if (!eyes) eyes = pickEyes();
        for (const e of eyes) {
          if (t - B.t < e.on || !toScr) continue;
          const [x, y, sc] = toScr(e.wx, e.wy), open = Math.min(1, (t - B.t - e.on) / 0.35);
          const blink = (((t - B.t - e.on) % 2.6) > 2.45 ? 0.1 : 1) * open, r = 2.6 * sc * e.s, gap = 9 * sc * e.s;
          for (const dx of [-gap / 2, gap / 2]) {
            g.globalAlpha = k * blink * 0.5; Glow.draw(g, I.accent, x + dx, y, r * 6, 1);
            g.globalAlpha = k * blink; g.fillStyle = '#ffd2d8'; g.beginPath(); g.ellipse(x + dx, y, r, r * 0.55 * open, 0, 0, TAU); g.fill();
          }
        }
        g.globalAlpha = 1;
      }
      // the title's light sweep
      if (B && B.kind === 'title') {
        const u = (t - B.t) / 1.6;
        if (u > 0 && u < 1) {
          const sx = (-0.3 + u * 1.6) * W2;
          const lg = g.createLinearGradient(sx - 160 * dpr, 0, sx + 160 * dpr, 0);
          lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.22)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
          g.globalCompositeOperation = 'lighter'; g.fillStyle = lg; g.fillRect(0, H2 * 0.3, W2, H2 * 0.3); g.globalCompositeOperation = 'source-over';
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  // the first-time how-to: cards between its three short parts (the game pauses on each)
  const WF_CARDS = {
    welcome: { icon: 'snow', title: 'WELCOME TO WINTERFEST', text: 'Winterfest is here all December, with its own 20-stage chapter and new game modes. Each stage shows its goal at the top of the screen.',
      extra: () => `<div class="wf-modes">${['gifts', 'snowman', 'brawl', 'boss'].map(m => `<div>${ic(WINTER_MODES[m].icon)}<b>${WINTER_MODES[m].name.toUpperCase()}</b></div>`).join('')}</div><p class="wf-next">First up: <b>Gift Rush</b>. Grab the 3 glowing presents.</p>`, btn: 'GRAB THE PRESENTS' },
    snowman: { icon: 'snowman', title: 'SNOWMAN DEFENCE', text: 'Kramplings march on the snowman to smash it. Knock them away and keep it standing until the timer runs out. If it falls, the stage is lost.', btn: 'DEFEND IT' },
    rewards: { icon: 'gift', title: 'EXCLUSIVE REWARDS', text: 'Clear stages 5, 10, 15 and 20 to win exclusive hats. Daily Winterfest quests pay Snowflakes: trade them in the Event tab for exclusive colours and the Pom Beanie. Everything you earn is yours to keep.',
      extra: () => `<div class="wf-prizes">${Object.values(WINTER_MILESTONES).map(h => hatThumb(h, 46)).join('')}${COLOURS.filter(c => c.event === 'winterfest').map(c => `<span class="sw" style="--c:${c.body}"></span>`).join('')}</div>`, btn: 'START WINTERFEST' },
  };
  function eventCard(key, go) {
    const C = WF_CARDS[key];
    modal(`<div class="wf-card-ic">${ic(C.icon)}</div><h2>${C.title}</h2><p class="tip">${C.text}</p>${C.extra ? C.extra() : ''}
      <div class="actions"><button class="btn primary" id="wfGo"><b>${C.btn}</b></button></div>`, sh => {
      drawHatThumbs(sh);
      sh.querySelector('#wfGo').onclick = () => { Sfx.click(); closeModal(); go(); if (key === 'welcome') toast('GRAB THE 3 PRESENTS'); };
    }, 'wf-card');
  }

  /* --------------------------------------------------- element browser */
  // Shared by the Elements screen and the loadout picker. Built to stay readable with
  // any number of elements: a search box, filter chips with live counts, an A-Z sort and
  // a dense auto-filling grid of tiles that scrolls on its own while the rest stays put.
  const SHOWS = [['all', 'ALL'], ['owned', 'OWNED'], ['locked', 'LOCKED'], ['event', 'EVENT']];
  const TYPES = [['all', 'ANY'], ['melee', 'MELEE'], ['ranged', 'RANGED']];
  const mainType = e => (e.moves[0].type === 'melee' ? 'melee' : 'ranged');
  function elMatch(e, f, skipShow) {
    const open = Save.elementOpen(e.id);
    if (!skipShow && ((f.show === 'owned' && !open) || (f.show === 'locked' && open) || (f.show === 'event' && !e.event))) return false;
    if (f.type !== 'all' && mainType(e) !== f.type) return false;
    const q = f.q.trim().toLowerCase();
    if (q && !(e.name.toLowerCase().includes(q) || e.moves.some(m => m.name.toLowerCase().includes(q)))) return false;
    return true;
  }
  function elList(f) {
    const list = ELEMENTS.filter(e => elMatch(e, f));
    if (f.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }
  function chipsHtml(f) {
    const pool = ELEMENTS.filter(e => elMatch(e, f, true));
    const n = { all: pool.length, owned: pool.filter(e => Save.elementOpen(e.id)).length, event: pool.filter(e => e.event).length };
    n.locked = n.all - n.owned;
    return `<div class="chips show" role="group" aria-label="Show">${SHOWS.map(([k, l]) => `<button type="button" class="chip${f.show === k ? ' on' : ''}" data-show="${k}" aria-pressed="${f.show === k}">${l}<i>${n[k]}</i></button>`).join('')}</div>
      <div class="chips tail"><button type="button" class="chip${f.type !== 'all' ? ' on' : ''}" data-type title="Main attack: tap to cycle">${ic(f.type === 'melee' ? 'fist' : f.type === 'ranged' ? 'fireball' : 'swirl')}${TYPES.find(t => t[0] === f.type)[1]}</button><button type="button" class="chip" data-sort title="Sort order: tap to switch">${ic('ranks')}${f.sort === 'name' ? 'A–Z' : 'PRICE'}</button></div>`;
  }
  function mountTools(root, f, onChange) {
    root.innerHTML = `<label class="search">${ic('search')}<input type="search" placeholder="Search elements or moves" value="${esc(f.q)}" autocomplete="off" spellcheck="false" maxlength="24" aria-label="Search elements"><button type="button" class="clear${f.q ? '' : ' hidden'}" aria-label="Clear search">${ic('close')}</button></label><div class="tool-chips"></div>`;
    const inp = root.querySelector('input'), clr = root.querySelector('.clear'), chips = root.querySelector('.tool-chips');
    const drawChips = () => {
      chips.innerHTML = chipsHtml(f);
      Icons.hydrate(chips);
      chips.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { Sfx.click(); f.show = b.dataset.show; update(); });
      chips.querySelector('[data-type]').onclick = () => { Sfx.click(); f.type = TYPES[(TYPES.findIndex(t => t[0] === f.type) + 1) % TYPES.length][0]; update(); };
      chips.querySelector('[data-sort]').onclick = () => { Sfx.click(); f.sort = f.sort === 'name' ? 'price' : 'name'; update(); };
    };
    const update = () => { clr.classList.toggle('hidden', !f.q); drawChips(); onChange(); };
    inp.oninput = () => { f.q = inp.value; update(); };
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape' && f.q) { e.preventDefault(); inp.value = ''; f.q = ''; update(); } };
    clr.onclick = () => { Sfx.click(); inp.value = ''; f.q = ''; update(); inp.focus(); };
    Icons.hydrate(root);
    drawChips();
  }
  function tileHtml(e, { on = false, slot = 0 } = {}) {
    const open = Save.elementOpen(e.id);
    const evNow = !open && e.event ? Meta.elementEvent(e.id) : null;   // a returning event element shows it can be bought right now
    const cost = open ? '' : e.quest ? `<i class="et-cost ev">${ic('gift')}QUEST</i>` : e.event
      ? `<i class="et-cost ev">${ic('token')}${e.tokenPrice}</i>`
      : `<i class="et-cost">${ic('gem', 'gem')}${fmt(e.price)}</i>`;
    return `<button type="button" class="et${on ? ' on' : ''}${open ? '' : ' locked'}${e.event ? ' event' : ''}${evNow && evNow.live ? ' evlive' : ''}" data-el="${e.id}" style="--c:${e.color}" title="${e.name}" aria-label="${e.name}${open ? '' : ', locked'}${slot ? ', equipped in slot ' + slot : ''}">
      ${hex(e.id, open ? '' : 'locked')}<b>${e.name.toUpperCase()}</b>${cost}${slot ? `<i class="et-slot">${slot}</i>` : ''}${open ? '' : `<span class="et-lock">${ic('lock')}</span>`}${e.event ? '<i class="et-ev" aria-hidden="true"></i>' : ''}</button>`;
  }
  const emptyHtml = f => `<div class="et-empty">${ic('search')}<b>NO MATCHES</b><small>${f.q ? `Nothing called "${esc(f.q)}"` : 'Nothing fits these filters'}</small></div>`;

  /* ---------------------------------------------------- loadout editor */
  const loFilter = { q: '', show: 'all', type: 'all', sort: 'price' };
  function openLoadout(after, back) {
    let sel = Save.loadout().slice();
    const inFight = Game.state === 'play';
    applyAccentTheme(sel[0]);
    modal(`
      <div class="lo-head">
        <button type="button" class="round sheet-back" id="loBack" aria-label="Back">${ic('back')}</button>
        <h2>YOUR ELEMENTS</h2>
        <div class="lo-slots" id="loSlots"></div>
      </div>
      <div class="el-tools compact" id="loTools"></div>
      <div class="el-grid lo-grid" id="loGrid"></div>
      <div class="lo-foot"><button class="btn primary" id="loDone"><b>DONE</b></button></div>`, sh => {
      const slots = sh.querySelector('#loSlots'), grid = sh.querySelector('#loGrid');
      const drawSlots = () => {
        slots.innerHTML = [0, 1, 2].map(i => `<button type="button" class="lo-slot" data-slot="${i}" aria-label="${sel[i] ? `Remove ${NAME(sel[i])} from slot ${i + 1}` : `Slot ${i + 1} empty`}" ${sel[i] ? '' : 'disabled'}>${sel[i] ? hex(sel[i]) : '<span class="empty"></span>'}<small>${sel[i] ? `${i + 1} · ${NAME(sel[i])}` : `${i + 1} · EMPTY`}</small></button>`).join('');
        Icons.hydrate(slots);
        slots.querySelectorAll('.lo-slot:not(:disabled)').forEach(slot => slot.onclick = () => {
          Sfx.click();
          sel.splice(Number(slot.dataset.slot), 1);
          refresh();
        });
      };
      const drawGrid = () => {
        const list = elList(loFilter);
        const own = list.filter(e => Save.elementOpen(e.id)), locked = list.filter(e => !Save.elementOpen(e.id));
        grid.innerHTML = !list.length ? emptyHtml(loFilter)
          : own.map(e => tileHtml(e, { on: sel.includes(e.id), slot: sel.indexOf(e.id) + 1 })).join('')
            + (locked.length ? `<div class="et-divider"><span>${ic('lock')}LOCKED · ${locked.length}</span><small>${inFight ? 'Unlock them from the Elements menu' : 'Tap one to see how to unlock it'}</small></div>${locked.map(e => tileHtml(e)).join('')}` : '');
        Icons.hydrate(grid);
        grid.querySelectorAll('.et').forEach(b => b.onclick = () => {
          const id = b.dataset.el;
          if (!Save.elementOpen(id)) {
            if (inFight) { Sfx.denied(); toast('UNLOCK IT FROM THE ELEMENTS MENU'); return; }
            Sfx.click(); closeModal(); codexSel = id; openCodex(); return;
          }
          Sfx.click();
          if (sel.includes(id)) sel = sel.filter(x => x !== id);
          else if (sel.length < 3) sel.push(id);
          else { sel.shift(); sel.push(id); }
          refresh();
        });
      };
      // nothing equipped: DONE greys out, and only explains itself when pressed
      const refresh = () => { applyAccentTheme(sel[0]); drawSlots(); drawGrid(); sh.querySelector('#loDone').classList.toggle('is-off', !sel.length); };
      mountTools(sh.querySelector('#loTools'), loFilter, drawGrid);
      refresh();
      // the back arrow saves like DONE, but with nothing equipped it discards the edits
      sh.querySelector('#loBack').onclick = () => {
        if (sel.length) { sh.querySelector('#loDone').click(); return; }
        Sfx.click(); applyAccentTheme();
        toast('CHANGES DISCARDED');
        back ? back() : (after ? after() : closeModal());
      };
      sh.querySelector('#loDone').onclick = () => {
        if (!sel.length) { Sfx.denied(); toast('EQUIP AT LEAST ONE ELEMENT'); return; }
        Sfx.click(); Save.setLoadout(sel);
        applyAccentTheme();
        if (current === 'home') refreshHome();
        if (current === 'codex') renderCodex();
        after ? after() : closeModal();
      };
    }, 'wide loadout');
  }

  /* -------------------------------------------------------------- codex */
  const cxFilter = { q: '', show: 'all', type: 'all', sort: 'price' };
  function openCodex(tab) {
    show('codex');
    mountTools($('codexTools'), cxFilter, renderCodexList);
    renderCodex();
    setShopTab(tab || 'elements');
    const on = $('codexList').querySelector('.et.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }

  /* --------------------------------------------------------------- shop */
  // the Shop: Elements (the element browser above) plus Items, Accessories and Colours
  let shopTab = 'elements';
  const shopSel = { items: ITEMS[0].id, hats: HATS[0].id, colours: 'snow' };
  function setShopTab(t) {
    shopTab = t;
    $('shopTabs').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.shop === t);
      b.onclick = () => { if (shopTab !== b.dataset.shop) { Sfx.click(); setShopTab(b.dataset.shop); } };
    });
    Icons.hydrate($('shopTabs'));
    const els = t === 'elements', mods = t === 'mods';
    $('codex').querySelector('.codex').classList.toggle('hidden', !els);
    $('shopPane').classList.toggle('hidden', els || mods);
    $('modsPane').classList.toggle('hidden', !mods);
    if (mods) renderMods(); else if (!els) renderShop(); else renderCodex();   // the element list is rebuilt so mods switched off are gone
    fitScreen();
    fitShopTabs();
  }
  // step the shop bar down one size at a time until all five tabs show without scrolling
  let fitTabsBound = false;
  function fitShopTabs() {
    const bar = $('codex').querySelector('.bar'), tabs = $('shopTabs');
    if (!bar || $('codex').classList.contains('hidden')) return;
    bar.classList.remove('fit-1', 'fit-2', 'fit-3');
    if (document.body.classList.contains('portrait')) return;
    for (let n = 1; n <= 3 && tabs.scrollWidth > tabs.clientWidth + 1; n++) bar.classList.add('fit-' + n);
    if (!fitTabsBound) { fitTabsBound = true; window.addEventListener('resize', () => requestAnimationFrame(fitShopTabs)); }
  }
  const tokIc = () => ic('snow', 'tok');
  function shopStatus(kind, def) {
    const owned = kind === 'hat' ? Cosmetics.ownsHat(def.id) : Cosmetics.ownsColour(def.id);
    const worn = kind === 'hat' ? Cosmetics.hat() === def.id : Cosmetics.colour().id === def.id;
    if (worn) return `<span class="sh-st worn">${ic('check')}WORN</span>`;
    if (owned) return '<span class="sh-st owned">OWNED</span>';
    if (def.event) return `<span class="sh-st ev${def.event === 'newyear' ? ' ny' : ''}">${ic(def.event === 'newyear' ? 'spark' : 'snow')}${def.tokens ? def.tokens : 'EVENT'}</span>`;
    return `<span class="sh-st price${Save.data.essence >= def.price ? ' can' : ''}">${ic('gem', 'gem')}${def.price}</span>`;
  }
  // shop item art: static on the cards and slots, gently animated in the detail panel
  function sizeCanvas(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth || 40, h = cv.clientHeight || 40;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return [g, w, h];
  }
  function paintItems(root) {
    root.querySelectorAll('canvas[data-item]').forEach(cv => { const [g, w, h] = sizeCanvas(cv); Cosmetics.drawItem(g, cv.dataset.item, w / 2, h / 2, Math.min(w, h) * 0.42); });
  }
  function liveItem(cv, id) {
    if (!cv) return;
    const [g, w, h] = sizeCanvas(cv), t0 = performance.now();
    const tick = now => {
      if (!cv.isConnected) return;
      const t = (now - t0) / 1000;
      g.clearRect(0, 0, w, h);
      Cosmetics.drawItem(g, id, w / 2, h / 2 + Math.sin(t * 1.6) * h * 0.02, Math.min(w, h) * 0.4, t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function renderShop() {
    const grid = $('shopGrid');
    if (shopTab === 'items') {
      const armed = Cosmetics.armed();
      grid.className = 'shop-grid items';
      grid.innerHTML = ITEMS.map(it => `<button type="button" class="sh-card item${shopSel.items === it.id ? ' on' : ''}${armed.includes(it.id) ? ' armed' : ''}" data-id="${it.id}" style="--c:${it.color}">
        <span class="sh-item-ic"><canvas data-item="${it.id}"></canvas></span><b>${it.name.toUpperCase()}</b>
        <span class="sh-count">×${Cosmetics.count(it.id)}</span>${armed.includes(it.id) ? '<span class="sh-armed">ARMED</span>' : ''}
        <span class="sh-st price${Save.data.essence >= it.price ? ' can' : ''}">${ic('gem', 'gem')}${it.price}</span></button>`).join('');
    } else {
      const kind = shopTab === 'hats' ? 'hat' : 'colour', list = shopTab === 'hats' ? HATS : COLOURS;
      grid.className = 'shop-grid ' + shopTab;
      grid.innerHTML = (kind === 'hat' ? [`<button type="button" class="sh-card none${!Cosmetics.hat() ? ' worn-c' : ''}${shopSel.hats === null ? ' on' : ''}" data-id=""><canvas class="sh-thumb" data-thumb="hat:"></canvas><b>NONE</b>${!Cosmetics.hat() ? `<span class="sh-st worn">${ic('check')}WORN</span>` : '<span class="sh-st owned">TAKE OFF</span>'}</button>`] : []).concat(list.map(d => `<button type="button" class="sh-card${(shopTab === 'hats' ? shopSel.hats : shopSel.colours) === d.id ? ' on' : ''}${d.event ? ' event' : ''}" data-id="${d.id}">
        ${d.event ? `<span class="sh-flag${d.event === 'newyear' ? ' ny' : ''}">${ic(d.event === 'newyear' ? 'spark' : 'snow')}</span>` : ''}<canvas class="sh-thumb" data-thumb="${kind}:${d.id}"></canvas><b>${d.name.toUpperCase()}</b>${shopStatus(kind, d)}</button>`)).join('');
      // static thumbnails: the hero wearing it (hats on the current colour, colours with the current hat)
      grid.querySelectorAll('canvas[data-thumb]').forEach(cv => {
        const [k, id] = cv.dataset.thumb.split(':');
        const dpr = Math.min(2, window.devicePixelRatio || 1), w = 76, h = 76;
        cv.width = w * dpr; cv.height = h * dpr;
        const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (k === 'hat') Cosmetics.drawMannequin(g, w / 2 - 2, h * 1.55, 0.78, Cosmetics.colour().id, id || null, 0);
        else Cosmetics.drawMannequin(g, w / 2 - 2, h * 0.98, 0.5, id, Cosmetics.hat(), 0);
      });
    }
    Icons.hydrate(grid); paintItems(grid);
    grid.querySelectorAll('.sh-card').forEach(b => b.onclick = () => {
      Sfx.click();
      const id = b.dataset.id || null;
      shopSel[shopTab] = id;
      grid.querySelectorAll('.sh-card.on').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      renderShopDetail();
    });
    renderShopDetail();
    document.querySelectorAll('.essence-val').forEach(el => { el.textContent = fmt(Save.data.essence); });
  }
  // a random item for a rewarded ad, every few hours (items are never event exclusives)
  function freeItemRow() {
    if (!Platform.rewardedAvailable) return '';
    const left = (Save.data.ads.freeItemAt || 0) + FREE_ITEM_GAP - Date.now();
    return left > 0 ? `<div class="sd-free"><span>NEXT FREE ITEM IN <b>${Meta.fmtLeft(left)}</b></span></div>`
      : `<div class="sd-free"><span>A random item, on us</span>${adBtn('sdFree', 'FREE ITEM', ' small')}</div>`;
  }
  function renderShopDetail() {
    const det = $('shopDetail');
    if (shopTab === 'items') {
      const it = ITEM_BY_ID[shopSel.items], n = Cosmetics.count(it.id), armed = Cosmetics.armed();
      const isArmed = armed.includes(it.id);
      det.innerHTML = `<div class="sd-item" style="--c:${it.color}"><span class="sh-item-ic big"><canvas id="sdItem"></canvas></span></div>
        <div class="sd-body"><small class="kicker">ONE-RUN BOOST</small><h3>${it.name.toUpperCase()}</h3><p>${it.desc}.</p>
          <div class="sd-own">YOU HAVE <b>${n}</b></div>
          <div class="sd-btns">
            <button class="btn${Save.data.essence >= it.price ? ' primary' : ''}" id="sdBuy">${ic('gem')}<b>BUY · ${it.price}</b></button>
            <button class="btn${isArmed ? ' primary' : ''}" id="sdArm" ${!n && !isArmed ? 'disabled' : ''}><b>${isArmed ? 'ARMED · TAP TO DISARM' : 'ARM FOR NEXT RUN'}</b></button>
          </div>
          ${freeItemRow()}
          <div class="sd-slots"><small>ARMED FOR YOUR NEXT RUN (${armed.length}/${ITEM_ARM_MAX})</small><div>${[0, 1].map(k => armed[k] ? `<span class="slot" style="--c:${ITEM_BY_ID[armed[k]].color}"><canvas data-item="${armed[k]}"></canvas>${ITEM_BY_ID[armed[k]].name.toUpperCase()}</span>` : '<span class="slot empty">EMPTY</span>').join('')}</div>
          <p class="fine">Armed items are used up when your next stage, Endless run or Winterfest stage starts. They are never used in the Arena.</p></div>
        </div>`;
      Icons.hydrate(det); paintItems(det); liveItem(det.querySelector('#sdItem'), it.id);
      const fr = det.querySelector('#sdFree');
      if (fr) fr.onclick = () => { Sfx.click(); fr.disabled = true; Platform.rewarded(ok => {
        if (!ok) { fr.disabled = false; toast('AD UNAVAILABLE'); return; }
        const pickIt = pick(ITEMS); Save.data.items.n[pickIt.id] = (Save.data.items.n[pickIt.id] || 0) + 1;
        Save.data.ads.freeItemAt = Date.now(); Save.save();
        Sfx.unlock(); toast(`YOU GOT ${pickIt.name.toUpperCase()}`); renderShop();
      }); };
      det.querySelector('#sdBuy').onclick = () => {
        if (Cosmetics.buyItem(it.id)) { Sfx.pickup(); toast(`PURCHASED ${it.name.toUpperCase()}`); renderShop(); }
        else needGems(it.price - Save.data.essence, () => renderShop());
      };
      det.querySelector('#sdArm').onclick = () => {
        if (Cosmetics.toggleArm(it.id)) { Sfx.click(); renderShop(); }
        else { Sfx.denied(); toast(n ? `ONLY ${ITEM_ARM_MAX} ITEMS CAN BE ARMED` : 'BUY ONE FIRST'); }
      };
      return;
    }
    const kind = shopTab === 'hats' ? 'hat' : 'colour';
    const id = shopTab === 'hats' ? shopSel.hats : shopSel.colours;
    const def = id ? (kind === 'hat' ? HAT_BY_ID[id] : COLOUR_BY_ID[id]) : null;
    const owned = !def || (kind === 'hat' ? Cosmetics.ownsHat(id) : Cosmetics.ownsColour(id));
    const worn = kind === 'hat' ? Cosmetics.hat() === id : Cosmetics.colour().id === id;
    const liveEv = Meta.liveEvent(), evLive = !!(def && def.event && liveEv && liveEv.kind === def.event), isNy = !!def && def.event === 'newyear';
    const evIc = isNy ? 'spark' : 'snow', evName = isNy ? 'New Year' : 'Winterfest';
    let btns = '';
    if (!def) btns = `<button class="btn${Cosmetics.hat() ? ' primary' : ''}" id="sdEquip" ${Cosmetics.hat() ? '' : 'disabled'}><b>${Cosmetics.hat() ? 'TAKE OFF YOUR HAT' : 'NOTHING WORN'}</b></button>`;
    else if (owned) btns = worn ? (kind === 'hat' ? '<button class="btn" id="sdUnequip"><b>TAKE OFF</b></button>' : '<button class="btn" disabled><b>WORN</b></button>') : '<button class="btn primary" id="sdEquip"><b>WEAR IT</b></button>';
    else if (def.event) btns = evLive ? `<button class="btn primary" id="sdEvent">${ic(evIc)}<b>GO TO ${evName.toUpperCase()}</b></button>` : `<button class="btn" disabled><b>RETURNS IN ${isNy ? 'JANUARY' : 'DECEMBER'}</b></button>`;
    else btns = `<button class="btn${Save.data.essence >= def.price ? ' primary' : ''}" id="sdBuy">${ic('gem')}<b>BUY · ${def.price}</b></button>`;
    const how = def && def.event ? (def.how ? def.how + '.' : isNy ? `Trade ${def.tokens} Sparks in the New Year Spark Shop.` : `Trade ${def.tokens} Snowflakes in the Winterfest token shop.`) : '';
    det.innerHTML = `<div class="sd-preview"><canvas id="sdCanvas"></canvas></div>
      <div class="sd-body">
        <small class="kicker">${def && def.event ? `${ic(evIc)}${evName.toUpperCase()} EXCLUSIVE` : kind === 'hat' ? 'ACCESSORY' : 'CHARACTER COLOUR'}</small>
        <h3>${def ? def.name.toUpperCase() : 'NO HAT'}</h3>
        <p>${def && def.event ? `Exclusive to ${evName} (every ${isNy ? 'January' : 'December'}). ${how}` : kind === 'hat' ? (def ? 'Worn on your hero in every fight.' : 'Go bare-headed: just your element band.') : 'Your hero\'s body colour in every fight.'}</p>
        <div class="sd-btns">${btns}</div>
      </div>`;
    Icons.hydrate(det);
    const look = () => ({ colour: kind === 'colour' && def ? def.id : Cosmetics.colour().id, hat: kind === 'hat' ? id : Cosmetics.hat(), accent: (ELEMENT_BY_ID[Save.loadout()[0]] || NEUTRAL).color });
    Cosmetics.liveMannequin(det.querySelector('#sdCanvas'), look);
    const on = (sel, fn) => { const b = det.querySelector(sel); if (b) b.onclick = fn; };
    on('#sdBuy', () => {
      if (Cosmetics.buy(kind, id)) { Sfx.unlock(); Cosmetics.equip(kind, id); toast(`PURCHASED ${def.name.toUpperCase()}`); renderShop(); }
      else needGems(def.price - Save.data.essence, () => renderShop());
    });
    on('#sdEquip', () => { Sfx.click(); Cosmetics.equip(kind, def ? id : null); renderShop(); });
    on('#sdUnequip', () => { Sfx.click(); Cosmetics.equip('hat', null); renderShop(); });
    on('#sdEvent', () => { Sfx.click(); if (isNy && def.tokens) sparkPick(`${kind}:${id}`); openHub('event', isNy && (def.tokens || id === 'nyhalo')); });
  }

  /* --------------------------------------------------------------- mods */
  // Shop → MODS: switch mods on or off, make and edit your own, and install shared or featured ones.
  // While any mod is on, play pays out nothing and the Arena is closed (see Mods / Game.finish).
  let modsTab = 'mine';
  const MOD_KIND = { element: 'ELEMENT', enemy: 'ENEMY', rules: 'RULES', map: 'MAP' };
  const modIcon = m => m.kind === 'element' ? elementIcon(m.icon) : ic(m.kind === 'enemy' ? 'skull' : m.kind === 'map' ? 'map' : 'gear');
  const modCol = m => m.kind === 'element' ? m.color : m.kind === 'enemy' ? colorOf(m.el) : m.kind === 'map' ? m.accent : '#c6ccdc';
  const themeName = id => (REALMS.find(r => r.id === id) || REALMS[0]).name.toUpperCase();
  function modSummary(m) {
    if (m.kind === 'map') { const foes = m.waves.reduce((a, w) => a + w.reduce((b, e) => b + e.n, 0), 0); return `${themeName(m.theme)} · ${m.islands.length} ISLANDS · ${m.waves.length} WAVES · ${foes} FOES`; }
    if (m.kind === 'enemy' && m.traits && m.traits.length) return `${NAME(m.el)} ${ENEMY_TYPES[m.type].label.toUpperCase()} · HP ${m.hp}% · ${m.traits.slice(0, 3).map(t => Mods.TRAITS[t].name.toUpperCase()).join(' · ')}${m.traits.length > 3 ? ` +${m.traits.length - 3}` : ''}`;
    if (m.kind === 'element') return m.moves.map((x, i) => esc(x.name || (Mods.findMove(x.from) || { m: { name: '?' } }).m.name)).join(' · ');
    if (m.kind === 'enemy') return `${NAME(m.el)} ${ENEMY_TYPES[m.type].label.toUpperCase()} · HP ${m.hp}% · DMG ${m.dmg}% · JOINS ${m.rate}%`;
    const r = [];
    if (m.heroHp !== 100) r.push(`HERO HP ${m.heroHp}%`); if (m.foeHp !== 100) r.push(`FOE HP ${m.foeHp}%`); if (m.allDmg !== 100) r.push(`DAMAGE ${m.allDmg}%`); if (m.lowGrav) r.push('LOW GRAVITY');
    return r.join(' · ') || 'NO CHANGES';
  }
  function modRow(m, featured) {
    const have = featured && Mods.list().some(x => x.name === m.name && x.kind === m.kind);
    return `<article class="mod-row${!featured && !m.on ? ' off' : ''}" style="--c:${modCol(m)}">
      <span class="mod-em">${modIcon(m)}</span>
      <div class="mod-txt"><b>${esc(m.name)}</b><span class="mod-kind">${MOD_KIND[m.kind]}</span>${m.desc ? `<p>${esc(m.desc)}</p>` : ''}<small>${modSummary(m)}</small></div>
      <div class="mod-act">${featured
        ? (have ? `<span class="mod-have">${ic('check')}INSTALLED</span>` : `<button class="btn small primary" data-fi="${Mods.FEATURED.indexOf(m)}"><b>INSTALL</b></button>`)
        : `${m.kind === 'map' ? `<button class="btn small primary" data-mp="${m.id}"><b>PLAY</b></button>` : `<button class="toggle${m.on ? ' on' : ''}" data-mt="${m.id}" aria-label="Enable ${esc(m.name)}"><span class="sw"></span></button>`}
           <button class="btn small" data-me="${m.id}"><b>EDIT</b></button><button class="btn small" data-ms="${m.id}"><b>SHARE</b></button><button class="round mini" data-md="${m.id}" aria-label="Delete">${ic('close')}</button>`}</div>
    </article>`;
  }
  // Mods are a one-time unlock: a locked pane shows what they do and the price
  function renderModsLocked(pane) {
    const have = Save.data.essence || 0, cost = Mods.UNLOCK_COST;
    pane.innerHTML = `<div class="mods-card card mods-locked">
      <span class="ml-badge">${ic('mods')}</span>
      <h3>MODS</h3>
      <p>Build your own content and play it any time. A one-time unlock.</p>
      <ul class="ml-list">
        <li>${ic('swirl')}<b>Custom elements</b><small>Colours, emblem and three moves, including ${MOD_MOVES.length} brand-new attacks</small></li>
        <li>${ic('skull')}<b>Custom enemies</b><small>Size, speed, power and traits like Blinker, Splitter or Boss</small></li>
        <li>${ic('map')}<b>Map maker</b><small>Islands, scenery, gadgets, spawn points and your own waves</small></li>
        <li>${ic('user')}<b>Community</b><small>Featured mods and share codes</small></li>
      </ul>
      <div class="ml-ways">
        <button class="btn primary ml-buy" id="modsBuy"><b>UNLOCK</b><span>${ic('gem')}${fmt(cost)}</span></button>
        ${Platform.rewardedAvailable ? `<span class="ml-or">OR</span><button class="btn ml-ad" id="modsAd">${ic('video')}<b>WATCH ADS</b><span class="ml-pips">${[0, 1, 2, 3, 4].map(i => `<i class="${i < (Save.data.modAds || 0) ? 'on' : ''}"></i>`).join('')}</span><small>${Save.data.modAds || 0}/5</small></button>` : ''}
      </div>
      <p class="fine">Modded play never earns gems, stars, quest progress or trophies.</p>
    </div>`;
    Icons.hydrate(pane);
    const adB = $('modsAd');
    if (adB) adB.onclick = () => {
      Sfx.click(); adB.disabled = true;
      Platform.rewarded(ok => {
        if (!ok) { adB.disabled = false; toast('AD UNAVAILABLE'); return; }
        Save.data.modAds = (Save.data.modAds || 0) + 1;
        if (Save.data.modAds >= 5) { Save.data.modsUnlocked = true; Save.save(); Sfx.unlock(); toast('MODS UNLOCKED!'); refreshHome(); renderMods(); return; }
        Save.save(); Sfx.pickup(); toast(`${5 - Save.data.modAds} MORE AD${Save.data.modAds === 4 ? '' : 'S'} TO UNLOCK MODS`); renderMods();
      });
    };
    $('modsBuy').onclick = () => {
      Sfx.click();
      const short = cost - have;
      modal(`<h2>UNLOCK MODS?</h2>
        <div class="ml-price">${ic('gem')}<b>${fmt(cost)}</b></div>
        <p class="tip">A <b>one-time purchase</b>: mods stay unlocked for good. You have ${fmt(have)} gems.</p>
        <div class="actions"><button class="btn primary" id="mlYes"${short > 0 ? ' disabled' : ''}><b>${short > 0 ? `NEED ${fmt(short)} MORE` : 'UNLOCK'}</b></button><button class="btn" id="mlNo"><b>NOT NOW</b></button></div>`, sh => {
        sh.querySelector('#mlYes').onclick = () => {
          const r = Mods.unlock();
          if (!r.ok) { closeModal(); needGems(cost - (Save.data.essence || 0), () => renderMods()); return; }
          Sfx.unlock(); closeModal(); toast('MODS UNLOCKED!'); refreshHome(); renderMods();
          document.querySelectorAll('.essence-val').forEach(g => { g.textContent = fmt(Save.data.essence); });
        };
        sh.querySelector('#mlNo').onclick = () => { Sfx.click(); closeModal(); };
      });
    };
  }
  function renderMods() {
    const pane = $('modsPane'), on = Mods.isOn(), L = Mods.list();
    if (!Mods.unlocked()) { renderModsLocked(pane); return; }
    const body = modsTab === 'mine'
      ? `<div class="mod-new">
          <button class="mod-make" data-new="element">${ic('swirl')}<b>NEW ELEMENT</b><small>Colours, emblem and three moves</small></button>
          <button class="mod-make" data-new="enemy">${ic('skull')}<b>NEW ENEMY</b><small>A foe that joins the waves</small></button>
          <button class="mod-make" data-new="rules">${ic('gear')}<b>NEW RULES</b><small>Health, damage and gravity</small></button>
          <button class="mod-make" data-new="map">${ic('map')}<b>NEW MAP</b><small>Build a stage in the map maker</small></button>
        </div>
        <h4 class="mod-h mod-h-mine">MY MODS · ${L.length}</h4>
        ${L.length ? L.map(m => modRow(m)).join('') : '<p class="mod-empty">No mods yet. Make one above, or install one from Community.</p>'}`
      : `<div class="mod-import">
          <label for="modCode"><b>INSTALL A SHARED MOD</b><small>Paste a code a friend sent you. Every code is checked before it installs.</small></label>
          <div class="mod-import-row"><input id="modCode" type="text" placeholder="ER1.…" autocomplete="off" spellcheck="false" maxlength="4000"><button class="btn small primary" id="modCodeGo"><b>INSTALL</b></button></div>
        </div>
        <h4 class="mod-h">FEATURED MAPS</h4>
        ${Mods.FEATURED.filter(m => m.kind === 'map').map(m => modRow(m, true)).join('')}
        <h4 class="mod-h">FEATURED MODS</h4>
        ${Mods.FEATURED.filter(m => m.kind !== 'map').map(m => modRow(m, true)).join('')}`;
    pane.innerHTML = `<div class="mods-card card">
      <header class="mods-head">
        <div><h3>MODS</h3><p class="mods-long">Make your own elements, foes, rules and maps. <b>While mods are on, play earns no gems, stars, quest progress or trophies, and the Arena is closed.</b> Modded maps never pay out.</p><p class="mods-short"><b>Modded play earns no rewards.</b> The Arena is closed while mods are on.</p></div>
        <button class="toggle big${on ? ' on' : ''}" id="modsMaster"><b>${on ? 'MODS ON' : 'MODS OFF'}</b><span class="sw"></span></button>
      </header>
      <nav class="seg mods-tabs"><button data-mtab="mine" class="${modsTab === 'mine' ? 'active' : ''}">${ic('mods')}<b>MY MODS</b><i>${L.length}</i></button><button data-mtab="community" class="${modsTab === 'community' ? 'active' : ''}">${ic('user')}<b>COMMUNITY</b></button></nav>
      <div class="mods-list">${body}</div>
    </div>`;
    Icons.hydrate(pane);
    const q = sel => pane.querySelectorAll(sel);
    $('modsMaster').onclick = () => {
      Sfx.click(); Mods.setOn(!Mods.isOn());
      toast(Mods.isOn() ? (Mods.active() ? 'MODS ON · NO REWARDS' : 'MODS ON · ENABLE A MOD TO USE IT') : 'MODS OFF');
      renderMods(); refreshHome();
    };
    q('[data-mtab]').forEach(b => b.onclick = () => { if (modsTab !== b.dataset.mtab) { Sfx.click(); modsTab = b.dataset.mtab; renderMods(); } });
    q('[data-new]').forEach(b => b.onclick = () => { Sfx.click(); if (b.dataset.new === 'map') openMapMaker(Mods.blankMap()); else openModEditor({ kind: b.dataset.new }); });
    q('[data-mp]').forEach(b => b.onclick = () => { Sfx.click(); const m = Mods.list().find(x => x.id === b.dataset.mp); if (m) startMap(m); });
    q('[data-mt]').forEach(b => b.onclick = () => { Sfx.click(); const m = Mods.list().find(x => x.id === b.dataset.mt); Mods.toggle(m.id, !m.on); renderMods(); refreshHome(); });
    q('[data-me]').forEach(b => b.onclick = () => { Sfx.click(); const m = JSON.parse(JSON.stringify(Mods.list().find(x => x.id === b.dataset.me))); if (m.kind === 'map') openMapMaker(m); else openModEditor(m); });
    q('[data-ms]').forEach(b => b.onclick = () => { Sfx.click(); shareMod(Mods.list().find(x => x.id === b.dataset.ms)); });
    q('[data-md]').forEach(b => b.onclick = () => {
      const m = Mods.list().find(x => x.id === b.dataset.md);
      Sfx.click();
      modal(`<h2>DELETE MOD?</h2><p class="tip">"${esc(m.name)}" will be removed. This can't be undone.</p>
        <div class="actions"><button class="btn danger" id="mdYes"><b>DELETE</b></button><button class="btn" id="mdNo"><b>KEEP</b></button></div>`, sh => {
        sh.querySelector('#mdYes').onclick = () => { Sfx.click(); Mods.remove(m.id); closeModal(); renderMods(); refreshHome(); };
        sh.querySelector('#mdNo').onclick = () => { Sfx.click(); closeModal(); };
      });
    });
    q('[data-fi]').forEach(b => b.onclick = () => {
      const r = Mods.install(Mods.FEATURED[+b.dataset.fi]);
      if (!r.ok) { Sfx.denied(); toast(r.reason.toUpperCase()); return; }
      Sfx.unlock(); toast(`INSTALLED ${r.mod.name.toUpperCase()}`); renderMods();
    });
    const go = $('modCodeGo');
    if (go) go.onclick = () => {
      const r = Mods.fromCode($('modCode').value);
      const fin = r.ok ? Mods.install(r.mod) : r;
      if (!fin.ok) { Sfx.denied(); toast(fin.reason.toUpperCase()); return; }
      Sfx.unlock(); toast(`INSTALLED ${fin.mod.name.toUpperCase()}`); modsTab = 'mine'; renderMods();
    };
  }

  function shareMod(m) {
    const code = Mods.toCode(m);
    modal(`<h2>SHARE MOD</h2>
      <p class="tip">Send this code to a friend. They paste it in <b>Shop → Mods → Community</b>. It holds only the mod's name, colours and numbers${m.kind === 'map' ? ', plus any custom enemies the map uses' : ''}.</p>
      <textarea class="mod-code" readonly rows="4">${esc(code)}</textarea>
      <div class="actions"><button class="btn primary" id="msCopy"><b>COPY CODE</b></button><button class="btn" id="msBack"><b>DONE</b></button></div>`, sh => {
      const ta = sh.querySelector('textarea');
      sh.querySelector('#msCopy').onclick = () => {
        Sfx.click(); ta.select();
        const done = () => toast('CODE COPIED');
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, () => { try { document.execCommand('copy'); done(); } catch (e) { toast('SELECT AND COPY THE CODE'); } });
        else { try { document.execCommand('copy'); done(); } catch (e) { toast('SELECT AND COPY THE CODE'); } }
      };
      sh.querySelector('#msBack').onclick = () => { Sfx.click(); closeModal(); };
    }, 'modshare');
  }

  // the editor: one form per kind; every change is checked live, and Save only works once it all passes
  const MOD_SLIDERS = {
    move: [['dmg', 'DAMAGE'], ['cd', 'COOLDOWN'], ['size', 'SIZE'], ['speed', 'SPEED'], ['knock', 'KNOCKBACK']],
    enemy: [['hp', 'HEALTH', 'hp'], ['dmg', 'DAMAGE', 'foeDmg'], ['scale', 'SIZE', 'scale'], ['move', 'SPEED', 'move'], ['rate', 'JOINS WAVES', 'rate']],
    rules: [['heroHp', 'YOUR HEALTH'], ['foeHp', 'FOE HEALTH'], ['allDmg', 'ALL DAMAGE']],
  };
  // the ranges run from a few percent to thousands, so the slider is curved: fine steps around 100%,
  // big jumps out at the extremes. The input holds a 0..1000 position; SL turns it into a value and back.
  const SL = {
    off: 10,
    val(pos, r) {
      const a = r[0] + SL.off, b = r[1] + SL.off, v = a * Math.pow(b / a, pos / 1000) - SL.off;
      const step = v < 200 ? 5 : v < 1000 ? 10 : 50;
      return clamp(Math.round(v / step) * step, r[0], r[1]);
    },
    pos(v, r) { const a = r[0] + SL.off, b = r[1] + SL.off; return Math.round(1000 * Math.log((clamp(v, r[0], r[1]) + SL.off) / a) / Math.log(b / a)); },
  };
  const slider = (key, label, val, range, attr) => `<label class="mod-sl"><span>${label}</span><input type="range" min="0" max="1000" step="1" value="${SL.pos(val, range)}" style="--p:${SL.pos(val, range) / 10}%" data-lo="${range[0]}" data-hi="${range[1]}" ${attr}="${key}"><b>${val}%</b></label>`;
  const slVal = inp => SL.val(+inp.value, [+inp.dataset.lo, +inp.dataset.hi]);
  // a move's traits: one chip each; trait kinds that only change shots dim on moves that fire none
  const shotMove = id => { const f = Mods.findMove(id), mv = f && f.m; return !!mv && (mv.kind === 'projectile' || mv.kind === 'rain' || (mv.shot && typeof mv.shot === 'object')); };
  const perkChips = (mv) => {
    const shots = shotMove(mv.from), on = mv.perks || [];
    return Object.entries(Mods.PERKS).map(([id, t]) => `<button type="button" class="me-chip${on.includes(id) ? ' on' : ''}${t.kind === 'shot' && !shots ? ' dim' : ''}" data-perk="${id}" aria-pressed="${on.includes(id)}">${esc(t.name)}</button>`).join('');
  };
  function openModEditor(src) {
    const kind = src.kind;
    const m = Object.assign(kind === 'element'
      ? { name: '', desc: '', color: '#7fd6ff', deep: '#2f4fa8', icon: 'arcane', moves: [{ from: 'fireball' }, { from: 'flame_dash' }, { from: 'frost_nova' }] }
      : kind === 'enemy' ? { name: '', desc: '', type: 'grunt', el: 'fire', hat: null, hp: 100, dmg: 100, scale: 100, move: 100, rate: 35, traits: [] }
      : { name: '', desc: '', heroHp: 100, foeHp: 100, allDmg: 100, lowGrav: false }, src);
    if (kind === 'element') {
      const def = ['fireball', 'flame_dash', 'frost_nova'];
      // traits live on each move; an older mod's single list is copied onto all three
      m.moves = [0, 1, 2].map(i => { const o = Object.assign({ from: def[i], dmg: 100, cd: 100, size: 100, speed: 100, knock: 100, name: '' }, (src.moves || [])[i] || {}); o.perks = (Array.isArray(o.perks) ? o.perks : Array.isArray(src.perks) ? src.perks : []).slice(); return o; });
      delete m.perks;
    }
    const R = Mods.RANGE;
    const opts = (list, cur) => {
      const groups = {};
      list.forEach(t => { (groups[t.elName] = groups[t.elName] || []).push(t); });
      return Object.keys(groups).map(g => `<optgroup label="${esc(g)}">${groups[g].map(t => `<option value="${t.id}"${t.id === cur ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</optgroup>`).join('');
    };
    const emblems = Object.keys(ICON_PATHS).filter(k => k !== 'none' && k !== 'glitch' && !k.startsWith('mod_'));
    const els = ELEMENTS.filter(e => !e.event);
    let form;
    if (kind === 'element') form = `
      <div class="me-row two">
        <div class="me-field"><span>COLOURS</span><div class="me-cols"><input type="color" data-f="color" value="${m.color}" aria-label="Main colour"><input type="color" data-f="deep" value="${m.deep}" aria-label="Dark colour"></div></div>
        <div class="me-field"><span>EMBLEM</span><div class="me-emblems">${emblems.map(k => `<button type="button" class="me-em${k === m.icon ? ' on' : ''}" data-em="${k}" aria-label="${k}">${elementIcon(k)}</button>`).join('')}</div></div>
      </div>
      ${m.moves.map((mv, i) => `<fieldset class="me-move" data-mi="${i}">
        <legend>${i === 0 ? 'MAIN ATTACK' : 'POWER ' + i}</legend>
        <div class="me-row two"><label class="me-field"><span>BASED ON</span><select data-mf="from">${opts(i === 0 ? Mods.mains() : Mods.powers(), mv.from)}</select></label>
          <label class="me-field"><span>RENAME (OPTIONAL)</span><input type="text" data-mf="name" maxlength="18" value="${esc(mv.name || '')}" placeholder="${esc((Mods.findMove(mv.from) || { m: { name: '' } }).m.name)}"></label></div>
        <div class="me-sliders">${MOD_SLIDERS.move.map(([k, l]) => slider(k, l, mv[k], R[k], 'data-ms')).join('')}</div>
        <div class="me-field me-mtraits"><span>TRAITS FOR THIS MOVE · BORROW A GIMMICK · <i class="me-pn">${mv.perks.length} PICKED</i></span>
          <div class="me-chips">${perkChips(mv)}</div>
          <p class="me-chip-tip">Tap traits to give them to this move. Pick as many as you like.</p></div>
      </fieldset>`).join('')}`;
    else if (kind === 'enemy') form = `
      <div class="me-row two">
        <label class="me-field"><span>ELEMENT</span><select data-f="el"><option value="none"${m.el === 'none' ? ' selected' : ''}>Brawler (no element)</option>${els.map(e => `<option value="${e.id}"${e.id === m.el ? ' selected' : ''}>${esc(e.name)}${e.mod ? ' (mod)' : ''}</option>`).join('')}</select></label>
        <label class="me-field"><span>HAT</span><select data-f="hat"><option value="">None</option>${HATS.map(h => `<option value="${h.id}"${h.id === m.hat ? ' selected' : ''}>${esc(h.name)}</option>`).join('')}</select></label>
      </div>
      <div class="me-field"><span>BODY</span><div class="seg me-seg">${Mods.TYPES.map(t => `<button type="button" data-type="${t}" class="${t === m.type ? 'active' : ''}"><b>${ENEMY_TYPES[t].label.toUpperCase()}</b></button>`).join('')}</div></div>
      <div class="me-sliders">${MOD_SLIDERS.enemy.map(([k, l, rk]) => slider(k, l, m[k], R[rk], 'data-f')).join('')}</div>
      <div class="me-field"><span>TRAITS & GIMMICKS · PICK AS MANY AS YOU LIKE · <i id="meTn">${(m.traits || []).length} PICKED</i></span>
        <div class="me-traits">${Object.entries(Mods.TRAITS).map(([id, t]) => `<button type="button" class="me-trait${(m.traits || []).includes(id) ? ' on' : ''}" data-trait="${id}"><b>${t.name}</b><small>${t.desc}</small></button>`).join('')}</div></div>
      <p class="mm-note">JOINS WAVES is how often it swaps into regular stages while mods are on. In your own maps you place it exactly, wave by wave.</p>`;
    else form = `
      <div class="me-sliders">${MOD_SLIDERS.rules.map(([k, l]) => slider(k, l, m[k], R[k], 'data-f')).join('')}</div>
      <button type="button" class="toggle${m.lowGrav ? ' on' : ''}" data-f="lowGrav">LOW GRAVITY<span class="sw"></span></button>`;
    modal(`
      <h2>${src.id ? 'EDIT' : 'NEW'} ${MOD_KIND[kind]}</h2>
      <div class="me-preview" id="mePrev"></div>
      <div class="me-row two">
        <label class="me-field"><span>NAME</span><input type="text" data-f="name" maxlength="22" value="${esc(m.name)}" placeholder="${kind === 'element' ? 'e.g. Storm Knight' : kind === 'enemy' ? 'e.g. Tiny Terrors' : 'e.g. Moon Gravity'}"></label>
        <label class="me-field"><span>DESCRIPTION (OPTIONAL)</span><input type="text" data-f="desc" maxlength="90" value="${esc(m.desc)}"></label>
      </div>
      ${form}
      <p class="me-err" id="meErr" role="alert"></p>
      <div class="actions"><button class="btn primary" id="meSave"><b>SAVE MOD</b></button><button class="btn" id="meBack"><b>CANCEL</b></button></div>`, sh => {
      const err = sh.querySelector('#meErr'), saveBtn = sh.querySelector('#meSave');
      const check = () => {
        const r = Mods.clean(Object.assign({}, m, { name: m.name || '' }));
        err.textContent = r.ok ? '' : r.reason;
        saveBtn.disabled = !r.ok;
        const pv = sh.querySelector('#mePrev'), col = kind === 'element' ? m.color : kind === 'enemy' ? colorOf(m.el) : '#c6ccdc';
        pv.style.setProperty('--c', col);
        pv.innerHTML = `<span class="mod-em" style="${kind === 'element' ? `background:${m.deep};color:${m.color}` : ''}">${kind === 'element' ? elementIcon(m.icon) : ic(kind === 'enemy' ? 'skull' : 'gear')}</span><b>${esc(m.name || 'UNNAMED')}</b><small>${MOD_KIND[kind]}</small>`;
        Icons.hydrate(pv);
        return r;
      };
      sh.querySelectorAll('[data-f]').forEach(inp => {
        const k = inp.dataset.f;
        if (inp.classList.contains('toggle')) inp.onclick = () => { m[k] = !m[k]; inp.classList.toggle('on', m[k]); Sfx.click(); check(); };
        else inp.oninput = () => {
          m[k] = inp.type === 'range' ? slVal(inp) : inp.tagName === 'SELECT' && k === 'hat' ? (inp.value || null) : inp.value;
          if (inp.type === 'range') inp.nextElementSibling.textContent = m[k] + '%';
          check();
        };
      });
      sh.querySelectorAll('[data-em]').forEach(b => b.onclick = () => { m.icon = b.dataset.em; sh.querySelectorAll('.me-em.on').forEach(x => x.classList.remove('on')); b.classList.add('on'); Sfx.click(); check(); });
      sh.querySelectorAll('[data-type]').forEach(b => b.onclick = () => { m.type = b.dataset.type; sh.querySelectorAll('[data-type]').forEach(x => x.classList.toggle('active', x === b)); Sfx.click(); check(); });
      sh.querySelectorAll('[data-trait]').forEach(b => b.onclick = () => {
        const t = b.dataset.trait, L = m.traits = m.traits || [];
        if (L.includes(t)) L.splice(L.indexOf(t), 1);
        else L.push(t);
        b.classList.toggle('on', L.includes(t)); sh.querySelector('#meTn').textContent = `${L.length} PICKED`; Sfx.click(); check();
      });
      sh.querySelectorAll('.me-move').forEach(fs => {
        const mv = m.moves[+fs.dataset.mi];
        fs.querySelectorAll('[data-mf]').forEach(inp => inp.oninput = () => {
          mv[inp.dataset.mf] = inp.value;
          if (inp.dataset.mf === 'from') {
            fs.querySelector('[data-mf="name"]').placeholder = (Mods.findMove(inp.value) || { m: { name: '' } }).m.name;
            const shots = shotMove(inp.value);
            fs.querySelectorAll('[data-perk]').forEach(b => b.classList.toggle('dim', Mods.PERKS[b.dataset.perk].kind === 'shot' && !shots));
          }
          check();
        });
        fs.querySelectorAll('[data-ms]').forEach(inp => inp.oninput = () => { mv[inp.dataset.ms] = slVal(inp); inp.nextElementSibling.textContent = mv[inp.dataset.ms] + '%'; });
        // this move's own traits
        const tip = fs.querySelector('.me-chip-tip'), cnt = fs.querySelector('.me-pn');
        fs.querySelectorAll('[data-perk]').forEach(b => b.onclick = () => {
          const t = b.dataset.perk, P = Mods.PERKS[t], L = mv.perks = mv.perks || [];
          if (L.includes(t)) L.splice(L.indexOf(t), 1); else L.push(t);
          const on = L.includes(t);
          b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
          cnt.textContent = `${L.length} PICKED`;
          tip.innerHTML = `<b>${esc(P.name)}</b> <em>FROM ${esc(P.from.toUpperCase())}</em> ${esc(P.desc)}${P.kind === 'shot' ? (b.classList.contains('dim') ? ' Only works on moves that fire shots, so it does nothing on this one.' : ' Shots only.') : ''}`;
          Sfx.click(); check();
        });
      });
      check();
      saveBtn.onclick = () => {
        const r = Mods.save(m);
        if (!r.ok) { Sfx.denied(); err.textContent = r.reason; return; }
        Sfx.unlock(); closeModal(); toast(`SAVED ${r.mod.name.toUpperCase()}`); modsTab = 'mine'; renderMods(); refreshHome();
      };
      sh.querySelector('#meBack').onclick = () => { Sfx.click(); closeModal(); };
    }, 'wide modedit');
  }

  // the map maker takes over the screen; it hands back a map to save or test
  function openMapMaker(src, after) {
    MapMaker.open(src, {
      ic, esc, toast, click: () => Sfx.click(), denied: () => Sfx.denied(),
      confirm(title, text, yes, fn) {
        modal(`<h2>${title}</h2><p class="tip">${esc(text)}</p><div class="actions"><button class="btn danger" id="cfYes"><b>${yes}</b></button><button class="btn" id="cfNo"><b>STAY</b></button></div>`, sh => {
          sh.querySelector('#cfYes').onclick = () => { Sfx.click(); closeModal(); fn(); };
          sh.querySelector('#cfNo').onclick = () => { Sfx.click(); closeModal(); };
        });
      },
      onSave(map) {
        const r = Mods.save(map);
        if (!r.ok) { Sfx.denied(); toast(r.reason.toUpperCase()); return r; }
        Sfx.unlock(); toast(`SAVED ${r.mod.name.toUpperCase()}`); modsTab = 'mine';
        return r;
      },
      onTest(map, draft) { startMap(map, draft); },
      onExit() { if (after) after(); else { renderMods(); refreshHome(); } },
    });
  }
  // play a modded map (from Mods, from Stages, or a test straight out of the map maker)
  function startMap(map, draft) {
    lastStart = { mode: 'map', map, draft: draft || null };
    closeModal(); show(null);
    Game.start({ mode: 'stage', map });
    hudCache = {};
    buildHud();
    const realm = REALMS.find(r => r.id === map.theme) || REALMS[0];
    setChip(realm.element, (draft ? 'TESTING · ' : 'MAP · ') + map.name.toUpperCase());
    banner(map.name.toUpperCase(), '');
  }

  function renderCodex() { renderCodexList(); renderCodexDetail(); }
  function renderCodexList() {
    const list = $('codexList');
    const els = elList(cxFilter), lo = Save.loadout();
    list.innerHTML = els.length ? els.map(e => tileHtml(e, { on: e.id === codexSel, slot: lo.indexOf(e.id) + 1 })).join('') : emptyHtml(cxFilter);
    Icons.hydrate(list);
    list.querySelectorAll('.et').forEach(b => b.onclick = () => {
      Sfx.click(); codexSel = b.dataset.el;
      list.querySelectorAll('.et.on').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      renderCodexDetail();
      // stacked layout: bring the details into view
      if (getComputedStyle($('codex').querySelector('.codex')).gridTemplateColumns.split(' ').length < 2) $('codexDetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  // Locked element: watch one ad to try it for the next stage, Arena match or Endless run.
  // One trial at a time and a few a day; the button is simply absent otherwise (or with an ad blocker).
  function trialBtn(e) {
    if (Save.trial === e.id) return '<button class="btn small primary" disabled><b>TRIAL READY</b></button>';
    if (!Platform.rewardedAvailable || Save.trial || Save.trialsLeft() <= 0) return '';
    return `<button class="btn small primary rw-offer" id="tryEl">${adTag()}<b>TRY ONCE</b></button>`;
  }
  function renderCodexDetail() {
    const e = ELEMENT_BY_ID[codexSel] || ELEMENTS[0];
    const open = Save.elementOpen(e.id);
    const lo = Save.loadout(), slot = lo.indexOf(e.id) + 1;
    if (open) Game.setPreviewElement(e.id);
    const det = $('codexDetail');
    det.style.setProperty('--c', e.color);
    let unlock = '';
    if (!open && e.event) {
      const ev = Meta.elementEvent(e.id);
      unlock = ev && ev.santa ? `<div class="buy-row ev" style="--ec:${ev.color}">${ic('gift')}<p>${ev.live ? `Unlock Santa by finishing the <b>Santa's Sleigh</b> quest in Winterfest. It ends in <b data-until="${ev.end}">${Meta.fmtLeft(ev.end - Date.now())}</b>.` : ev.upcoming ? `Unlock Santa with the <b>Santa's Sleigh</b> Winterfest quest, from 24 December (starts in <b data-until="${ev.start}">${Meta.fmtLeft(ev.start - Date.now())}</b>).` : "The <b>Santa's Sleigh</b> quest has ended. It returns next Christmas."}</p>${Meta.winterLive() ? '<button class="btn primary" id="goEvent"><b>GO TO WINTERFEST</b></button>' : ''}</div>`
      : `<div class="buy-row ev" style="--ec:${ev ? ev.color : e.color}">${ic('token')}<p>${!ev ? 'Exclusive to an event.'
        : ev.back && ev.live ? `<b>${e.name} is back!</b> Trade ${e.tokenPrice} Sparks for it until New Year ends in <b data-until="${ev.end}">${Meta.fmtLeft(ev.end - Date.now())}</b>. You have <b>${fmt(Meta.eventState().tokens)}</b> Sparks.`
        : ev.back && ev.upcoming ? `${e.name} returns to the shop in <b>New Year</b>, which starts in <b data-until="${ev.start}">${Meta.fmtLeft(ev.start - Date.now())}</b>.`
        : ev.ny ? (ev.live ? `Keep the <b>12 Resolutions</b> in the New Year event to unlock Firework, or buy it in the Spark Shop. It ends in <b data-until="${ev.end}">${Meta.fmtLeft(ev.end - Date.now())}</b>.` : `Unlock Firework with the <b>12 Resolutions</b> of the New Year event, which starts in <b data-until="${ev.start}">${Meta.fmtLeft(ev.start - Date.now())}</b>.`)
        : ev.live ? `Exclusive to the <b>${ev.name}</b> event, live for <b data-until="${ev.end}">${Meta.fmtLeft(ev.end - Date.now())}</b>. Earn tokens from event quests and Arena matches.`
        : ev.upcoming ? `Exclusive to the <b>${ev.name}</b> event, which starts in <b data-until="${ev.start}">${Meta.fmtLeft(ev.start - Date.now())}</b>.`
        : `Exclusive to the <b>${ev.name}</b> event, which has ended.`}</p>${ev && ev.live && ev.back ? `<button class="btn${Meta.eventState().tokens >= e.tokenPrice ? ' primary' : ''}" id="evBackBuy">${ic('spark')}<b>BUY · ${e.tokenPrice}</b></button>` : ''}${ev && ev.live ? `<button class="btn${ev.back ? '' : ' primary'}" id="goEvent"><b>${ev.back ? 'EARN SPARKS' : 'GO TO EVENT'}</b></button>` : ''}</div>`;
    } else if (!open) {
      unlock = `<div class="buy-row"><p>Unlock ${e.name} with gems from battles, pickups and stage clears.</p><button class="btn${Save.data.essence >= e.price ? ' primary' : ''}" id="buyEl">${ic('gem')}<b>UNLOCK · ${e.price}</b></button></div>`;
    }
    const tags = [mainType(e) === 'melee' ? '<span class="melee">MELEE</span>' : '<span class="ranged">RANGED</span>', e.event ? '<span class="evt">EVENT EXCLUSIVE</span>' : '', slot ? `<span class="eq">EQUIPPED · SLOT ${slot}</span>` : ''].join('');
    det.innerHTML = `
      <div class="cd-head">${hex(e.id, open ? '' : 'locked')}<div class="cd-title"><h3>${e.name.toUpperCase()}</h3><div class="cd-tags">${tags}</div><p>${e.blurb}</p></div>
        <div class="cd-btns"><button class="btn small preview-btn" id="previewEl">${ic('play')}<b>PREVIEW</b></button>${open ? `<button class="btn small${slot ? '' : ' primary'}" id="equipEl"><b>${slot ? 'UNEQUIP' : 'EQUIP'}</b></button>` : trialBtn(e)}</div></div>
      ${unlock}
      <div class="moves">${e.moves.map((mv, i) => `
        <div class="move"${open ? '' : ' style="opacity:.55"'}>
          <div class="move-top"><span class="move-ic" style="--c:${e.color};--d:${e.deep}">${ic(mv.icon)}</span>
            <div><h4>${mv.name.toUpperCase()}</h4><div class="tags"><span>${i === 0 ? 'MAIN' : 'POWER ' + i}</span>${mv.type === 'melee' ? '<span class="melee">MELEE</span>' : mv.type === 'ranged' ? '<span class="ranged">RANGED</span>' : ''}</div></div></div>
          <p>${mv.desc}</p>
          <div class="meta">${mv.dmg ? `<span>${mv.dmg}${mv.count ? '×' + mv.count : ''} DMG</span>` : ''}<span>${mv.cd}S</span><kbd>${KEYS[i]}</kbd></div>
        </div>`).join('')}</div>
      ${(() => {
        const mine = COMBOS.filter(cb => cb.b === e.id || cb.a.includes(e.id));
        if (!mine.length) return '';
        return `<div class="combos"><h4>COMBOS · ${mine.length}</h4><div class="combo-grid">${mine.map(cb => `
          <div class="combo-card">
            ${(() => { const alts = cb.b === e.id ? cb.a.filter(id => ELEMENT_BY_ID[id]).slice(0, 3) : [e.id];
              // alternatives overlap in one short row ("any of these + that"), so the card never wraps
              return `<div class="pair" title="${alts.map(NAME).join(' or ')} + ${NAME(cb.b)}"><span class="alts${alts.length > 1 ? ' many' : ''}">${alts.map(id => hex(id)).join('')}</span><span class="plus">+</span>${hex(cb.b)}</div>`; })()}
            <div><b>${cb.name.toUpperCase()}</b><p>${cb.desc}</p></div>
          </div>`).join('')}</div></div>`;
      })()}`;
    Icons.hydrate(det);
    requestAnimationFrame(fitScreen);
    det.scrollTop = 0;
    const bb = det.querySelector('#evBackBuy');
    if (bb) bb.onclick = () => { if (buyBack()) renderCodex(); };
    det.querySelector('#previewEl').onclick = () => { Sfx.click(); previewFrom = 'codex'; openPreview(e); };
    const eq = det.querySelector('#equipEl');
    if (eq) eq.onclick = () => {
      let l = Save.loadout();
      if (l.includes(e.id)) {
        if (l.length <= 1) { Sfx.denied(); toast('KEEP AT LEAST ONE ELEMENT EQUIPPED'); return; }
        l = l.filter(x => x !== e.id);
      } else { if (l.length >= 3) l.shift(); l.push(e.id); }
      Sfx.click(); Save.setLoadout(l); applyAccentTheme(); renderCodex();
      toast(l.includes(e.id) ? `${e.name.toUpperCase()} EQUIPPED` : `${e.name.toUpperCase()} UNEQUIPPED`);
    };
    const tr = det.querySelector('#tryEl');
    if (tr) tr.onclick = () => { Sfx.click(); tr.disabled = true; Platform.rewarded(ok => {
      if (ok) { Save.setTrial(e.id); Sfx.unlock(); toast(`${e.name.toUpperCase()} TRIAL READY · NEXT STAGE, ARENA MATCH OR ENDLESS RUN`); renderCodex(); }
      else { tr.disabled = false; toast('AD UNAVAILABLE'); }
    }); };
    const go = det.querySelector('#goEvent');
    if (go) go.onclick = () => { Sfx.click(); openHub('event'); };
    const buy = det.querySelector('#buyEl');
    if (buy) buy.onclick = () => {
      if (Save.buyElement(e.id)) {
        Sfx.unlock();
        const l = Save.loadout(); if (l.length < 3 && !l.includes(e.id)) Save.setLoadout(l.concat(e.id));
        toast(`PURCHASED ${e.name.toUpperCase()}`);
        show('codex'); renderCodex();
      } else needGems(e.price - Save.data.essence, () => renderCodexDetail());
    };
  }

  /* ------------------------------------------------------------ preview */
  // watch an element's whole kit in action before buying or equipping it
  let previewFrom = 'codex';
  function openPreview(e) {
    if (current !== 'hub') previewFrom = 'codex';
    const bar = $('previewBar');
    bar.style.setProperty('--c', e.color);
    bar.innerHTML = `<div class="pv-head">${hex(e.id)}<div><small>PREVIEW</small><b>${e.name.toUpperCase()}</b></div></div>
      <div class="pv-moves">${e.moves.map((mv, i) => `<div class="pv-move" data-i="${i}"><span class="move-ic" style="--c:${e.color};--d:${e.deep}">${Icons.svg(mv.icon)}</span><div><b>${mv.name.toUpperCase()}</b><small>${i === 0 ? 'MAIN ATTACK' : 'POWER ' + i}</small></div></div>`).join('')}</div>
      <button class="btn primary small" id="pvBack"><b>BACK</b></button>`;
    Icons.hydrate(bar);
    document.body.classList.add('previewing');
    $(previewFrom).classList.add('hidden');
    bar.classList.remove('hidden');
    Game.hooks.onPreviewMove = slot => bar.querySelectorAll('.pv-move').forEach(m => m.classList.toggle('on', +m.dataset.i === slot));
    Game.startPreview(e.id);
    $('pvBack').onclick = () => { Sfx.click(); closePreview(); };
  }
  function closePreview() {
    if (!document.body.classList.contains('previewing')) return;
    Game.stopPreview();
    Game.hooks.onPreviewMove = null;
    document.body.classList.remove('previewing');
    $('previewBar').classList.add('hidden');
    $(previewFrom).classList.remove('hidden');
    if (previewFrom === 'hub') renderHub(); else renderCodex();
  }

  /* ---------------------------------------------------------- live hub */
  // tier emblem: a shield in the tier colour with its division
  let badgeN = 0;
  function tierBadge(t, cls = '') {
    const id = 'tb' + (++badgeN);
    const mark = t.div < 0 ? '' : t.div ? `<text x="24" y="26" text-anchor="middle" dominant-baseline="central" font-size="${t.div === 3 ? 12 : 14}" font-weight="900" fill="#fff" font-family="Rubik, sans-serif">${['', 'I', 'II', 'III'][t.div]}</text>`
      : '<path d="m24 18 2.6 5.4 5.9.8-4.3 4.1 1 5.9L24 31.4l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" fill="#fff"/>';
    return `<svg class="tier-badge ${cls}" viewBox="0 0 48 52" aria-label="${t.label}" role="img"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.color}"/><stop offset="1" stop-color="${mixHex(t.color, '#101320', 0.55)}"/></linearGradient></defs>
      <path d="M24 2 44 9v17c0 12-9 20-20 24C13 46 4 38 4 26V9z" fill="url(#${id})" stroke="rgba(255,255,255,.55)" stroke-width="2"/>
      <path d="M24 8 38 13v13c0 8.5-6 14.5-14 17.5C16 40.5 10 34.5 10 26V13z" fill="rgba(0,0,0,.24)"/>${mark}</svg>`;
  }
  const QUEST_ICON = { kills: 'sword', ringouts: 'burst', stages: 'map', stars3: 'star', duels: 'swords', duelWins: 'trophy', endlessKills: 'infinity', combo: 'bolt', gems: 'gem', nyRuns: 'clock', nyScore: 'trophy', nyKills: 'fireworkUi' };
  const until = (ts, pre = '') => `<b data-until="${ts}" data-pre="${pre}">${pre}${Meta.fmtLeft(ts - Date.now())}</b>`;
  function questRow(q, reward, claimAttr, swap) {
    const pct = Math.round(q.prog / q.n * 100);
    const icon = q.el ? hex(q.el) : `<span class="q-ic">${ic(QUEST_ICON[q.type] || 'scroll')}</span>`;
    const right = q.claimed ? `<span class="q-done">${ic('check')}</span>`
      : q.done ? `<button class="btn small primary claim" ${claimAttr}>${reward}<b>CLAIM</b></button>`
      : `<span class="q-rw">${reward}</span>${swap ? `<button class="btn small rw-offer q-swap" data-swap="${q.i}" title="Watch a short ad to swap this quest (once a day)">${adTag()}<b>SWAP</b></button>` : ''}`;
    return `<div class="quest${q.done ? ' done' : ''}${q.claimed ? ' claimed' : ''}">${icon}
      <div class="q-body"><b>${q.text}</b><div class="q-bar"><i style="width:${pct}%"></i></div><small>${fmt(q.prog)} / ${fmt(q.n)}</small></div>${right}</div>`;
  }
  const gemRw = n => `<span class="rw">${ic('gem', 'gem')}${n}</span>`;
  const tokRw = n => `<span class="rw tok">${ic('token')}${n}</span>`;

  let hubTab = 'event';
  // `shop`: open the Event tab on its shop (New Year's Spark Shop) instead of the event page
  function openHub(tab, shop = false) { if (tab) hubTab = tab; spark.open = !!shop; show('hub'); renderHub(); }
  const hubHtml = () => hubTab === 'event' ? (sparkOpen() ? sparkShopTab() : eventTab()) : hubTab === 'quests' ? questsTab() : ranksTab();
  const hubDot = (tab, c) => tab === 'event' ? c.event : c.daily;
  function renderHub() {
    const c = Meta.claimable();
    $('hubTabs').querySelectorAll('button').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === hubTab);
      const dot = b.querySelector('.dot');
      if (dot) dot.classList.toggle('hidden', !hubDot(b.dataset.tab, c));
      b.onclick = () => { Sfx.click(); hubTab = b.dataset.tab; spark.open = false; renderHub(); };
    });
    const body = $('hubBody');
    body.innerHTML = hubHtml();
    if (hubTab === 'ranks') loadLeaderboard();
    Icons.hydrate(body); Icons.hydrate($('hubTabs')); drawHatThumbs(body);
    document.querySelectorAll('.essence-val').forEach(el => { el.textContent = fmt(Save.data.essence); });
    bindHub(body);
    fitScreen();
  }

  function eventTab() {
    const st = Meta.eventState();
    if (!st) return `<div class="hub-empty card">${ic('clock')}<h3>NO EVENT RIGHT NOW</h3><p>There's no event running at the moment. New events bring exclusive rewards, event quests and tokens. Check back soon.</p></div>`;
    if (st.ev.kind === 'winterfest') return winterTab(st);
    if (st.ev.kind === 'newyear') return newYearTab(st);
    const ev = st.ev, el = ELEMENT_BY_ID[ev.element];
    const pct = Math.min(100, Math.round(st.tokens / st.price * 100));
    const doneN = st.quests.filter(q => q.claimed).length;
    const cta = st.owned
      ? `<button class="btn primary" id="evEquip"><b>${Save.loadout().includes(el.id) ? 'EQUIPPED' : 'EQUIP ' + NAME(el.id)}</b></button>`
      : `<button class="btn${st.tokens >= st.price ? ' primary' : ''}" id="evBuy">${ic('token')}<b>UNLOCK · ${st.price}</b></button>`;
    return `<div class="hub-grid event-tab" style="--ec:${ev.color};--ed:${ev.deep}">
      <div class="ev-hero card">
        <div class="ev-art" style="background:radial-gradient(60% 50% at 50% 46%, ${ev.color}40, transparent 72%), linear-gradient(180deg, #171c2c, #0b0e16)">
          <span class="ev-glow" style="background:radial-gradient(closest-side, ${ev.color}66, ${ev.deep}22 60%, transparent)"></span>
          <span class="ev-grid" style="background-image:linear-gradient(${ev.color}55 1px, transparent 1px), linear-gradient(90deg, ${ev.deep}55 1px, transparent 1px)"></span>
          ${hex(el.id, 'ev-hex')}<span class="ev-floor"></span></div>
        <div class="ev-info">
          <span class="kicker"><i class="live-dot"></i>LIVE EVENT · ENDS IN ${until(ev.end)}</span>
          <h3>${ev.name.toUpperCase()}</h3>
          <p class="ev-tag">${ev.tagline}</p>
          <div class="ev-el"><small>EXCLUSIVE ELEMENT</small><b>${NAME(el.id)}</b><div class="ev-moves">${el.moves.map((mv, i) => `<span class="ev-move" title="${mv.name}"><span class="move-ic" style="--c:${el.color};--d:${el.deep}">${ic(mv.icon)}</span><small>${i ? 'POWER ' + i : 'MAIN'}</small><b>${mv.name.toUpperCase()}</b></span>`).join('')}</div></div>
          <div class="ev-progress" data-part="evprog">
            <div class="tok-line"><span class="tok-bal">${ic('token')}<b>${fmt(st.tokens)}</b><small>/ ${st.price} TOKENS</small></span>${st.owned ? `<span class="owned">${ic('check')}OWNED</span>` : ''}</div>
            <div class="bar-track"><i style="width:${st.owned ? 100 : pct}%"></i></div>
          </div>
          <div class="ev-cta" data-part="evcta">${cta}<button class="btn" id="evPreview">${ic('play')}<b>PREVIEW</b></button></div>
        </div>
      </div>
      <div class="hub-col">
        <div class="card panel">
          <div class="panel-head"><h4>${ic('scroll')}DAILY EVENT QUESTS</h4><small>NEW QUESTS IN ${until(st.refresh)}</small></div>
          <div class="quest-list" data-part="evq">${st.quests.map(q => questRow(q, tokRw(q.tokens), `data-evq="${q.i}"`)).join('')}</div>
          <p class="fine" data-part="evqn">${doneN}/${st.quests.length} claimed today · up to ${st.quests.reduce((t, q) => t + q.tokens, 0)} tokens a day</p>
        </div>
        <div class="card panel">
          <div class="panel-head"><h4>${ic('shop')}TOKEN SHOP</h4></div>
          <div class="shop-row" data-part="shop"><span class="q-ic gemc">${ic('gem')}</span><div><b>GEM CACHE</b><small>+${st.cache.gems} gems · buy as often as you like</small></div><button class="btn small${st.tokens >= st.cache.cost ? ' primary' : ''}" id="evCache">${ic('token')}<b>${st.cache.cost}</b></button></div>
          <p class="fine">Tokens come only from daily event quests. They expire when the event ends. Unlock the element before then: it's only available during this event, and it's yours to keep.</p>
        </div>
      </div>
    </div>`;
  }

  // Santa's Sleigh: the 24-31 December special quest that unlocks the Santa element
  function santaCard() {
    const st = Meta.santaState();
    const head = `<div class="santa-top"><span class="santa-em">${elementIcon('santa')}</span><div><small>${st.owned ? 'UNLOCKED' : st.live ? `SPECIAL QUEST · ENDS IN <b data-until="${st.end}">${Meta.fmtLeft(st.end - Date.now())}</b>` : st.upcoming ? `SPECIAL QUEST · STARTS IN <b data-until="${st.start}">${Meta.fmtLeft(st.start - Date.now())}</b>` : 'SPECIAL QUEST · ENDED'}</small><h4>SANTA'S SLEIGH</h4></div></div>`;
    let body;
    if (st.owned) body = `<p class="santa-p">${ic('check')}Santa is yours to keep. Equip him in your loadout!</p><button class="btn primary" id="santaEquip"><b>VIEW SANTA</b></button>`;
    else if (!st.live) body = `<p class="santa-p">${st.upcoming ? 'From 24 December, finish three quick tasks to unlock <b>Santa</b>, an exclusive element with glass gift prisons, a sleigh convoy and presents that power you up.' : 'Santa\'s Sleigh returns next Christmas.'}</p>`;
    else body = `<p class="santa-p">Finish all three to unlock <b>Santa</b> for good: glass gift prisons, a sleigh convoy and presents that power you up.</p>
      <div class="santa-steps">${st.steps.map(x => `<div class="santa-step${x.prog >= x.n ? ' done' : ''}"><span>${x.prog >= x.n ? ic('check') : ''}</span><b>${x.text}</b><i style="--p:${x.prog / x.n}"></i><small>${x.prog}/${x.n}</small></div>`).join('')}</div>
      <button class="btn${st.done ? ' primary' : ''}" id="santaClaim"${st.done ? '' : ' disabled'}><b>${st.done ? 'UNLOCK SANTA' : 'FINISH ALL 3 TO UNLOCK'}</b></button>`;
    return `<div class="card panel ol wfh-panel santa-card${st.owned ? ' owned' : ''}"><span class="santa-snow"></span>${head}${body}</div>`;
  }
  function winterTab(st) {
    const ev = st.ev, ch = st.chapter, doneN = st.quests.filter(q => q.claimed).length;
    const snow = n => `<span class="tok-rw">${ic('snow')}<b>${n}</b></span>`;
    const rewards = Object.entries(WINTER_MILESTONES).map(([i, h]) => {
      const got = Cosmetics.ownsHat(h);
      return `<div class="wfh-rw ol${got ? ' got' : ''}"><span class="pic">${hatThumb(h, 40)}</span><div><b>${HAT_BY_ID[h].name.toUpperCase()}</b><small>${got ? `${ic('check')}EARNED` : 'CLEAR STAGE ' + (+i + 1)}</small></div></div>`;
    }).join('');
    const shop = st.shop.map(it => {
      const preview = it.kind === 'hat' ? hatThumb(it.id, 52) : `<span class="sw" style="--c:${COLOUR_BY_ID[it.id].body}"></span>`;
      return `<div class="wfh-item ol${it.owned ? ' owned' : ''}"><span class="pv">${preview}</span><b>${it.name.toUpperCase()}</b><small>${it.kind === 'hat' ? 'HAT' : 'COLOUR'}</small>
        ${it.owned ? `<span class="own">${ic('check')}OWNED</span>` : `<button class="btn small${st.tokens >= it.cost ? ' primary' : ''}" data-wfbuy="${it.kind}:${it.id}">${ic('snow')}<b>${it.cost}</b></button>`}</div>`;
    }).join('') + `<div class="wfh-item ol cache"><span class="pv"><span class="q-ic gemc">${ic('gem')}</span></span><b>GEM CACHE</b><small>+${st.cache.gems} GEMS</small><button class="btn small${st.tokens >= st.cache.cost ? ' primary' : ''}" id="evCache">${ic('snow')}<b>${st.cache.cost}</b></button></div>`;
    return `<div class="hub-grid event-tab wfh">
      <div class="hub-col wfh-left">
        <div class="wfh-hero ol">
          <div class="wfh-banner"><span class="aur"></span><span class="mark">${ic('snow')}</span>
            <div class="ttl"><small><i class="live-dot"></i>LIMITED EVENT · ENDS IN <b data-until="${ev.end}">${Meta.fmtLeft(ev.end - Date.now())}</b></small><h3>WINTERFEST</h3></div></div>
          <p class="wfh-tag">${ev.tagline}</p>
          <div class="wfh-stats">
            <div><b>${ch.cleared}<small>/${ch.total}</small></b><span>STAGES CLEARED</span></div>
            <div><b>${ch.stars}<small>/${ch.total * 3}</small></b><span>STARS</span></div>
            <div data-part="evbal"><b class="tk">${ic('snow')}${fmt(st.tokens)}</b><span>SNOWFLAKES</span></div>
          </div>
          <div class="wfh-sec">CHAPTER REWARDS</div>
          <div class="wfh-rws">${rewards}</div>
          <div class="wfh-sec wfh-msec">GAME MODES</div>
          <div class="wfh-modes">${['gifts', 'snowman', 'brawl', 'boss'].map(m => `<span style="--c:${WF_COL[m]}">${ic(WINTER_MODES[m].icon)}<b>${WINTER_MODES[m].name.toUpperCase()}</b></span>`).join('')}</div>
          <button class="btn primary wfh-play" id="wfPlay">${ic('play')}<b>${ch.cleared ? 'CONTINUE' : 'PLAY'} WINTERFEST</b></button>
        </div>
      </div>
      <div class="hub-col">
        ${santaCard()}
        <div class="card panel ol wfh-panel">
          <div class="panel-head"><h4>${ic('scroll')}DAILY QUESTS</h4><small>NEW IN ${until(st.refresh)}</small></div>
          <div class="quest-list" data-part="evq">${st.quests.map(q => questRow(q, snow(q.tokens), `data-evq="${q.i}"`)).join('')}</div>
          <p class="fine" data-part="evqn">${doneN}/${st.quests.length} claimed today · up to ${st.quests.reduce((t, q) => t + q.tokens, 0)} Snowflakes a day</p>
        </div>
        <div class="card panel ol wfh-panel">
          <div class="panel-head"><h4>${ic('shop')}SNOWFLAKE SHOP</h4><small>EXCLUSIVE · YOURS TO KEEP</small></div>
          <div class="wfh-shop" data-part="shop">${shop}</div>
          <p class="fine">Snowflakes come only from Winterfest quests and melt when the event ends.</p>
        </div>
      </div>
    </div>`;
  }

  /* -------------------------------------------------------- New Year
     The Event tab all January: the 12 Resolutions clock (unlocks Firework), Midnight Rush,
     and the Spark Shop, where Glitch comes back. */
  function clockDial(R) {
    const seg = R.list.map((r, i) => {
      const a0 = (i / 12 + 0.006) * TAU, a1 = ((i + 1) / 12 - 0.006) * TAU, r1 = 47, r0 = 37, pt = (a, r) => `${(50 + Math.sin(a) * r).toFixed(2)} ${(50 - Math.cos(a) * r).toFixed(2)}`;
      return `<path class="${r.prog >= r.n ? 'on' : ''}" style="--i:${i};--c:${NY_COLS[i % NY_COLS.length]}" d="M${pt(a0, r0)}L${pt(a0, r1)}A${r1} ${r1} 0 0 1 ${pt(a1, r1)}L${pt(a1, r0)}A${r0} ${r0} 0 0 0 ${pt(a0, r0)}z"/>`;
    }).join('');
    const a = R.kept / 12 * 360;
    return `<div class="ny-dial${R.done ? ' full' : ''}"><svg viewBox="0 0 100 100" aria-hidden="true">${seg}<path class="hand" style="transform:rotate(${a}deg)" d="M49 52 49.300 18 50 15 50.700 18 51 52z"/></svg><span class="em">${elementIcon('firework')}</span></div>`;
  }
  function newYearTab(st) {
    const ev = st.ev, R = st.res, el = ELEMENT_BY_ID.firework, B = ELEMENT_BY_ID[st.rerun.id], doneN = st.quests.filter(q => q.claimed).length;
    const sp = n => `<span class="tok-rw">${ic('spark')}<b>${n}</b></span>`;
    const sh = Meta.eventShop(), newIn = sh.wear.filter(c => !c.owned).length;
    const eqd = Save.loadout().includes('firework');
    const cta = R.owned ? `<button class="btn small${eqd ? '' : ' primary'}" id="nyView"><b>${eqd ? 'EQUIPPED' : 'VIEW FIREWORK'}</b></button>`
      : R.done ? `<button class="btn primary ny-unlock" id="nyClaim">${ic('fireworkUi')}<b>UNLOCK FIREWORK</b></button>` : '';
    return `<div class="hub-grid event-tab wfh ny">
      <div class="hub-col wfh-left">
        <div class="wfh-hero ol">
          <div class="wfh-banner"><canvas class="ny-sky" aria-hidden="true"></canvas>
            <div class="ttl"><small><i class="live-dot"></i>LIMITED EVENT · ENDS IN <b data-until="${ev.end}">${Meta.fmtLeft(ev.end - Date.now())}</b></small><h3>NEW YEAR ${ev.year}</h3></div></div>
          <p class="wfh-tag">${ev.tagline}</p>
          <div class="ny-el">${clockDial(R)}
            <div class="ny-info"><small>${R.owned ? 'UNLOCKED · YOURS TO KEEP' : 'EXCLUSIVE ELEMENT'}</small><h4>FIREWORK</h4>
              <p>${R.owned ? 'Rockets, lift-offs and a grand finale at midnight. Equip it and light up the sky.' : R.done ? 'All twelve resolutions kept. The sky is yours!' : `Keep all 12 resolutions to unlock it for good. <b>${R.kept} of 12</b> kept.`}</p>
              <div class="ny-moves">${el.moves.map(m => `<span title="${m.name}">${ic(m.icon)}<b>${m.name.toUpperCase()}</b></span>`).join('')}</div>
              <div class="ny-cta">${cta}<button class="btn small" id="nyPreview">${ic('play')}<b>PREVIEW</b></button><button class="btn small" id="nyWatch">${ic('video')}<b>WATCH INTRO</b></button></div>
            </div></div>
          <div class="wfh-stats" data-part="evbal">
            <div><b>${st.best}</b><span>RUSH BEST</span></div>
            <div><b class="nys">${[1, 2, 3].map(k => `<span class="ic${k <= st.stars ? ' on' : ''}" data-icon="star"></span>`).join('')}</b><span>RUSH STARS</span></div>
            <div><b class="tk">${ic('spark')}${fmt(st.tokens)}</b><span>SPARKS</span></div>
          </div>
          <button class="ny-shopgo ol" id="nyShop" data-part="nyback" type="button">
            <span class="pics">${hex(B.id)}${hex('firework')}${hatThumb('nyrocket', 40)}</span>
            <span class="tx"><small>EVENT SHOP</small><b>SPARK SHOP</b><em>${sh.coll.ready ? 'Your collection reward is ready' : sh.deal && !sh.deal.owned ? `Today: ${sh.deal.name} for ${sh.deal.cost}` : st.rerun.owned ? `${newIn} left to collect` : 'Glitch is back'}</em></span>
            <span class="go">${ic('shop')}<b>OPEN</b></span></button>
          <div class="wfh-play ny-foot"><button class="btn primary" id="nyPlay">${ic('play')}<b>PLAY MIDNIGHT RUSH</b></button><button class="btn" id="nyShop2">${ic('shop')}<b>SHOP</b></button></div>
        </div>
      </div>
      <div class="hub-col">
        ${R.owned ? '' : `<div class="card panel ol wfh-panel ny-res">
          <div class="panel-head"><h4>${ic('clock')}12 RESOLUTIONS</h4><small>${R.kept}/12 KEPT · ALL COUNT AT ONCE</small></div>
          <div class="ny-list">${R.list.map((r, i) => `<div class="ny-r${r.prog >= r.n ? ' done' : ''}" style="--p:${r.prog / r.n};--c:${NY_COLS[i % NY_COLS.length]}"><span>${r.prog >= r.n ? ic('check') : i + 1}</span><b>${r.text}</b><small>${r.prog}/${r.n}</small></div>`).join('')}</div>
        </div>`}
        <div class="card panel ol wfh-panel">
          <div class="panel-head"><h4>${ic('scroll')}DAILY QUESTS</h4><small>NEW IN ${until(st.refresh)}</small></div>
          <div class="quest-list" data-part="evq">${st.quests.map(q => questRow(q, sp(q.tokens), `data-evq="${q.i}"`)).join('')}</div>
          <p class="fine" data-part="evqn">${doneN}/${st.quests.length} claimed today · up to ${st.quests.reduce((t, q) => t + q.tokens, 0)} Sparks a day</p>
        </div>
      </div>
    </div>`;
  }
  /* ---------------- the Spark Shop: New Year's event shop, opened inside the Event tab
     A stall window shows whatever is selected (hats and colours are tried on together);
     the shelves beside it only select, and the one BUY button sits under the window. */
  const sparkOpen = () => spark.open && !!Meta.newYearLive();
  const spark = { open: false, sel: 'element:glitch', colour: null, hat: null, stage: null };
  function sparkItem(sh, key = spark.sel) {
    if (key === 'cache:gems') return { kind: 'cache', id: 'gems', name: 'Gem Cache', cost: sh.cache.cost };
    if (key === 'hat:' + sh.coll.hat) return { kind: 'hat', id: sh.coll.hat, name: HAT_BY_ID[sh.coll.hat].name, reward: true, owned: sh.coll.owned };
    return [...sh.elements, ...sh.wear, ...sh.boosts].find(i => i.kind + ':' + i.id === key) || Object.assign({}, sh.elements[0]);
  }
  function sparkPick(key) {
    const [kind, id] = key.split(':');
    spark.sel = key;
    if (kind === 'colour' || kind === 'hat') spark[kind] = id;
  }
  function sparkDetail(sh) {
    const it = sparkItem(sh), el = it.kind === 'element' ? ELEMENT_BY_ID[it.id] : null, short = Math.max(0, (it.cost || 0) - sh.tokens), B = ITEM_BY_ID[it.id];
    const kick = el ? (it.id === 'glitch' ? 'ELEMENT · BACK FOR JANUARY' : 'ELEMENT · NEW YEAR EXCLUSIVE') : it.reward ? 'COLLECTION REWARD' : it.kind === 'hat' ? 'HAT · NEW YEAR EXCLUSIVE' : it.kind === 'colour' ? 'COLOUR · NEW YEAR EXCLUSIVE' : it.kind === 'boost' ? `ONE-RUN BOOST · YOU HAVE ${it.n}` : 'GEMS';
    const text = it.id === 'glitch' && el ? 'Corrupt foes until they crash, cut and paste them off the map, and trap them in error windows.'
      : el ? `Rockets, lift-offs and a grand finale at midnight. ${it.owned ? '' : `Buy it here, or keep all 12 Resolutions to get it free (${sh.res.kept}/12).`}`
      : it.reward ? `Own all ${sh.coll.total} colours and hats in this shop to earn it. You have ${sh.coll.have}.`
      : it.kind === 'boost' ? `${B.desc}. Arm it in the Shop's Items tab before a run.` : it.kind === 'cache' ? `${sh.cache.gems} gems to spend anywhere in the game. Buy as many as you like.`
      : it.kind === 'hat' ? 'Worn on your hero in every fight. Yours to keep.' : 'Your hero\'s body colour in every fight. Yours to keep.';
    const worn = it.kind === 'hat' ? Cosmetics.hat() === it.id : it.kind === 'colour' && Cosmetics.colour().id === it.id;
    const eq = el && Save.loadout().includes(it.id);
    const main = it.reward && !it.owned ? `<button class="btn${sh.coll.ready ? ' primary' : ''}" id="spClaim" ${sh.coll.ready ? '' : 'disabled'}><b>${sh.coll.ready ? 'CLAIM REWARD' : `${sh.coll.have} OF ${sh.coll.total} COLLECTED`}</b></button>`
      : it.owned ? (el ? `<button class="btn${eq ? '' : ' primary'}" id="spEquip" ${eq ? 'disabled' : ''}><b>${eq ? 'EQUIPPED' : 'EQUIP'}</b></button>` : `<button class="btn${worn ? '' : ' primary'}" id="spWear" ${worn ? 'disabled' : ''}><b>${worn ? 'WORN' : 'WEAR IT'}</b></button>`)
      : it.id === 'firework' && sh.res.done ? `<button class="btn primary" id="nyClaim">${ic('fireworkUi')}<b>UNLOCK FREE</b></button>`
      : `<button class="btn${short ? '' : ' primary'}" id="spBuy">${ic('spark')}<b>BUY · ${it.cost}</b>${it.deal ? `<s>${it.was}</s>` : ''}</button>`;
    const days = Math.ceil(short / 105);
    return `<div class="sp-det" data-part="spdet">
      <div class="sp-hd"><div><small>${kick}</small><h3>${it.name.toUpperCase()}</h3></div>${it.deal && !it.owned ? '<span class="sp-off">-30% TODAY</span>' : ''}</div>
      <p>${text}</p>
      <div class="sp-btns">${main}${el ? `<button class="btn" id="spTry">${ic('play')}<b>TRY IT</b></button>` : ''}</div>
      <p class="sp-need">${!it.owned && !it.reward && short && !(it.id === 'firework' && sh.res.done) ? `${ic('spark')}${short} more Sparks, about ${days} day${days > 1 ? 's' : ''} of quests${sparkAdsLeft() ? adBtn('spAd', `+${SPARK_AD} SPARKS`, ' small') : ''}` : ''}</p>
    </div>`;
  }
  function sparkShopTab() {
    const sh = Meta.eventShop();
    const tag = it => it.owned ? `<span class="own">${ic('check')}OWNED</span>` : `<span class="pr${sh.tokens >= it.cost ? ' can' : ''}">${ic('spark')}${it.cost}${it.deal ? `<s>${it.was}</s>` : ''}</span>`;
    const on = it => spark.sel === it.kind + ':' + it.id ? ' on' : '';
    const pv = it => it.kind === 'hat' ? hatThumb(it.id, 52) : it.kind === 'colour' ? `<span class="sw" style="--c:${COLOUR_BY_ID[it.id].body}"></span>` : it.kind === 'boost' ? `<canvas data-item="${it.id}"></canvas>` : `<span class="q-ic gemc">${ic('gem')}</span>`;
    const tile = it => `<button type="button" class="sp-tile ol${on(it)}${it.owned ? ' owned' : ''}${it.deal && !it.owned ? ' deal' : ''}" data-sp="${it.kind}:${it.id}">${it.deal && !it.owned ? '<i class="rib">-30%</i>' : ''}<span class="pv">${pv(it)}</span><b>${it.name.toUpperCase()}</b>${tag(it)}</button>`;
    const els = sh.elements.map(it => { const e = ELEMENT_BY_ID[it.id]; return `<button type="button" class="sp-el ol${on(it)}" data-sp="element:${it.id}" style="--c:${e.color};--d:${e.deep}"><span class="em">${elementIcon(it.id)}</span><small>${it.id === 'glitch' ? 'BACK FOR JANUARY' : 'NEW ELEMENT'}</small><b>${it.name.toUpperCase()}</b>${it.id === 'firework' && !it.owned && sh.res.done ? '<span class="own">FREE TO UNLOCK</span>' : tag(it)}</button>`; }).join('');
    const co = sh.coll, D = sh.deal;
    const deal = D ? `<button type="button" class="sp-deal ol${on(D)}" data-sp="${D.kind}:${D.id}"><span class="pv">${pv(D)}</span><span class="tx"><small>DEAL OF THE DAY<span class="nw"> · NEW IN ${until(sh.refresh)}</span></small><b>${D.name.toUpperCase()}</b></span>${tag(D)}</button>` : '';
    return `<div class="hub-grid event-tab wfh ny spk">
      <div class="hub-col sp-left"><div class="sp-win ol">
        <div class="sp-view"><canvas id="spStage" aria-label="Preview of the selected item"></canvas>
          <button class="btn small sp-back" id="spBack">${ic('back')}<b>EVENT</b></button>
          <div class="sp-sign"><b>SPARK SHOP</b><small>CLOSES IN <span data-until="${sh.ev.end}">${Meta.fmtLeft(sh.ev.end - Date.now())}</span></small></div>
          <span class="sp-bal" data-part="spbal">${ic('spark')}<b>${fmt(sh.tokens)}</b></span></div>
        ${sparkDetail(sh)}</div></div>
      <div class="hub-col sp-shelves" data-part="spshelf">
        <div class="sp-els">${els}</div>
        ${deal}
        <div class="card panel ol wfh-panel sp-coll-card">
          <div class="panel-head"><h4>${ic('crown')}WEAR IT</h4><small>${co.have}/${co.total} COLLECTED</small></div>
          <button type="button" class="sp-coll${co.ready ? ' ready' : ''}${spark.sel === 'hat:' + co.hat ? ' on' : ''}" data-sp="hat:${co.hat}"><span class="pv">${hatThumb(co.hat, 44)}</span><span class="tx"><b>${co.owned ? 'COLLECTION COMPLETE' : co.ready ? 'CLAIM YOUR SPARKLER HALO' : `COLLECT ALL ${co.total} FOR THE SPARKLER HALO`}</b><i class="segs">${sh.wear.map((w, i) => `<i class="${i < co.have ? 'on' : ''}"></i>`).join('')}</i></span></button>
          <div class="sp-grid">${sh.wear.map(tile).join('')}</div>
        </div>
        <div class="card panel ol wfh-panel">
          <div class="panel-head"><h4>${ic('bolt')}BOOSTS AND GEMS</h4><small>BUY ANY NUMBER</small></div>
          <div class="sp-grid">${sh.boosts.map(tile).join('')}${tile({ kind: 'cache', id: 'gems', name: `${sh.cache.gems} Gems`, cost: sh.cache.cost })}</div>
          <p class="fine">Sparks come only from New Year quests and fade when the event ends. Everything you buy is yours to keep.</p>
        </div>
      </div>
    </div>`;
  }
  // after a pick or a purchase: the window keeps playing, everything around it updates in place
  function refreshSpark() {
    const body = $('hubBody'), sc = body.querySelector('.sp-shelves'), top = sc ? sc.scrollTop : 0;
    softRefreshHub();
    const n = body.querySelector('.sp-shelves'); if (n) n.scrollTop = top;
  }
  function bindSpark(body, on) {
    const cv = body.querySelector('#spStage');
    if (!cv) return;
    paintItems(body);
    if (!cv.dataset.on) {
      cv.dataset.on = 1;
      spark.stage = sparkStage(cv, () => { const [kind, id] = spark.sel.split(':'); return { kind, id, colour: spark.colour || Cosmetics.colour().id, hat: spark.hat || Cosmetics.hat(), accent: (ELEMENT_BY_ID[Save.loadout()[0]] || NEUTRAL).color, glow: kind === 'boost' ? ITEM_BY_ID[id].color : kind === 'cache' ? '#6fe6ff' : null }; });
    }
    on('[data-sp]', b => { Sfx.click(); sparkPick(b.dataset.sp); refreshSpark(); });
    const done = name => { Sfx.unlock(); spark.stage && spark.stage.cheer(); toast(name); refreshSpark(); };
    const equipEl = id => { const l = Save.loadout(); if (l.length >= 3) l.shift(); l.push(id); Save.setLoadout(l); applyAccentTheme(); };
    on('#spAd', b => { Sfx.click(); b.disabled = true; Platform.rewarded(ok => {
      if (!ok || !Meta.newYearLive()) { b.disabled = false; toast('AD UNAVAILABLE'); return; }
      sparkAdsLeft(); Save.data.ads.sparkN++; Save.data.event.tokens += SPARK_AD; Save.save();
      Sfx.pickup(); toast(`YOU GOT ${SPARK_AD} SPARKS`); if (sparkOpen() && current === 'hub') renderHub();
    }); });
    on('#spBuy', () => {
      const sh = Meta.eventShop(); if (!sh) { renderHub(); return; }
      const it = sparkItem(sh);
      if (it.cost > sh.tokens) { Sfx.denied(); toast(`NEED ${it.cost - sh.tokens} MORE SPARKS`); return; }
      if (it.kind === 'element') {
        if (!Meta.buyEventElement(it.id)) return;
        if (Save.loadout().length < 3) equipEl(it.id);
        if (it.id === 'firework') NYCine.unlock(() => { toast('FIREWORK IS YOURS'); if (current === 'hub') renderHub(); }, true);
        else done('GLITCH IS YOURS');
      } else if (it.kind === 'boost') { if (Meta.buyBoost(it.id)) done(`PURCHASED ${it.name.toUpperCase()}`); }
      else if (it.kind === 'cache') { if (Meta.buyCache()) done(`YOU GOT ${sh.cache.gems} GEMS`); }
      else if (Meta.buyEventCosmetic(it.kind, it.id)) { Cosmetics.equip(it.kind, it.id); done(`PURCHASED ${it.name.toUpperCase()}`); }
    });
    on('#spClaim', () => { if (Meta.claimCollection()) { const h = spark.sel.split(':')[1]; Cosmetics.equip('hat', h); done('COLLECTION COMPLETE'); } });
    on('#spWear', () => { const [kind, id] = spark.sel.split(':'); if (Cosmetics.equip(kind, id)) { Sfx.click(); refreshSpark(); } });
    on('#spEquip', () => { const id = spark.sel.split(':')[1]; Sfx.click(); equipEl(id); toast(`${NAME(id)} EQUIPPED`); refreshSpark(); });
    on('#spTry', () => { Sfx.click(); previewFrom = 'hub'; openPreview(ELEMENT_BY_ID[spark.sel.split(':')[1]]); });
  }
  // the returning element, bought with event tokens (from the Event tab or its own page in the Shop)
  function buyBack() {
    const st = Meta.eventState(); if (!st || !st.rerun) return false;
    const el = ELEMENT_BY_ID[st.rerun.id];
    if (!Meta.buyEventElement()) { Sfx.denied(); toast(`NEED ${st.rerun.cost - st.tokens} MORE SPARKS`); return false; }
    Sfx.unlock(); const l = Save.loadout(); if (l.length < 3 && !l.includes(el.id)) Save.setLoadout(l.concat(el.id));
    toast(`OBTAINED ${el.name.toUpperCase()}`); return true;
  }
  // the event banner's own little firework show; stops by itself once the tab is gone
  function nySky(cv) {
    if (!cv) return;
    const c = cv.getContext('2d'), show = new FireworkShow(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = 0, wait = 0.2;
    const bw = cv.clientWidth || 400, bh = cv.clientHeight || 120, d = Math.min(2, devicePixelRatio || 1), k = 0.42;
    cv.width = bw * d; cv.height = bh * d;
    if (still) for (const u of [0.55, 0.75, 0.92]) show.burst(bw / k * u, bh / k * rand(0.25, 0.5), { size: 90 });
    const frame = now => {
      if (!cv.isConnected) return;
      requestAnimationFrame(frame);
      if (cv.offsetParent === null) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
      if (still) { if (show.t0) return; show.t0 = 1; show.update(0.4); } else {
        wait -= dt; if (wait <= 0) { wait = rand(0.5, 1.2); const x = bw / k * rand(0.42, 0.97); show.launch(x, bh / k + 10, x + rand(-20, 20), bh / k * rand(0.18, 0.55), { dur: 0.7, size: rand(60, 110), dense: 0.8 }); }
        show.update(dt);
      }
      c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, bw, bh); c.setTransform(d * k, 0, 0, d * k, 0, 0); show.draw(c, 0.95);
    };
    requestAnimationFrame(frame);
  }
  function claimFirework() {
    if (!Meta.claimFirework()) { Sfx.denied(); return; }
    const l = Save.loadout(); if (l.length < 3) Save.setLoadout(l.concat('firework'));
    NYCine.unlock(() => { applyAccentTheme(); toast('FIREWORK IS YOURS'); if (current === 'hub') renderHub(); });
  }
  function startRush() {
    if (!Meta.newYearLive()) { toast('NEW YEAR HAS ENDED'); return; }
    lastStart = { mode: 'event', ny: true };
    closeModal(); show(null);
    Game.start({ mode: 'event', ny: true });
    hudCache = {};
    buildHud();
    setChip('firework', 'MIDNIGHT RUSH');
    banner('SURVIVE TO MIDNIGHT');
    setTimeout(() => { if (Game.state === 'play') toast('RING OUTS SCORE DOUBLE'); }, 1300);
    setTimeout(() => { if (Game.state === 'play') toast('RED CIRCLES: FIREWORKS INCOMING'); }, 3600);
  }
  function showRushResult(res, tiles, reward, adRow, offers, bindAds) {
    const M = MIDNIGHT.stars, next = M.find(n => res.score < n);
    if (res.won && !res.modded) { Meta.track('nyRuns'); Meta.track('nyScore', res.score); }
    const R = Meta.resolutions(), toHub = () => { Sfx.click(); closeModal(); Game.quit(); homeScene(); openHub('event'); };
    modal(`
      <h2 class="${res.won ? 'win' : 'lose'}">${res.won ? (res.best ? 'NEW BEST!' : 'HAPPY NEW YEAR!') : 'OUT BEFORE MIDNIGHT'}</h2>
      <div class="result-content">
        ${res.won ? `<div class="big-stars">${[1, 2, 3].map(k => `<span class="ic${k <= res.stars ? ' on' : ''}" data-icon="star"></span>`).join('')}</div>` : ''}
        <p class="sub">MIDNIGHT RUSH · SCORE ${res.score}${res.won && next ? ` · ${next} FOR ${M.indexOf(next) + 1} STAR${next > M[0] ? 'S' : ''}` : ''}</p>
        ${tiles}${reward}${adRow}
        ${res.hat ? `<div class="unlock wf-unlock" style="--c:#ffd15c">${hatThumb(res.hat, 56)}<div><small>EXCLUSIVE HAT UNLOCKED</small><b>${HAT_BY_ID[res.hat].name.toUpperCase()}</b><p>Wear it from the Shop's Accessories tab.</p></div><button class="btn small primary" id="rWear"><b>WEAR IT</b></button></div>` : ''}
        ${!res.won ? '<p class="tip">Keep moving: red circles mark where the next fireworks land, and they hurt your foes too.</p>' : !R.owned && !res.hat ? `<p class="tip">${R.done ? 'All 12 resolutions kept! Unlock Firework in the Event tab.' : `${R.kept} of 12 resolutions kept.`}</p>` : ''}
      </div>
      ${resultActions('<button class="btn" id="rMenu"><b>EVENT</b></button>', `<button class="btn primary" id="rRetry"><b>${res.won ? 'PLAY AGAIN' : 'RETRY'}</b></button>`, offers)}`, sh => {
      bindAds(sh); drawHatThumbs(sh);
      sh.querySelector('#rMenu').onclick = toHub;
      sh.querySelector('#rRetry').onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startRush()); };
      const wr = sh.querySelector('#rWear'); if (wr) wr.onclick = () => { Sfx.click(); Cosmetics.equip('hat', res.hat); wr.disabled = true; wr.querySelector('b').textContent = 'WORN'; };
    }, 'result');
  }

  function questsTab() {
    const d = Meta.dailyState();
    const claimed = d.list.filter(q => q.claimed).length;
    const g = Meta.streakState();
    const cells = g.table.map((n, i) => {
      const d = i + 1, got = g.ready ? d < g.day : d <= g.day, now = g.ready && d === g.day, next = !g.ready && d === g.day % 7 + 1;
      return `<div class="stk${got ? ' got' : ''}${now ? ' now' : ''}${next ? ' next' : ''}"><small>DAY ${d}</small>${got ? ic('check') : ic('gem', 'gem')}<b>${n}</b></div>`;
    }).join('');
    const gift = `<div class="card panel gift-panel${g.ready ? ' ready' : ''}" data-part="gift">
        <div class="panel-head"><h4>${ic('gift')}DAILY GIFT</h4><small>${g.ready ? `DAY ${g.day} OF 7 · READY` : `NEXT GIFT IN ${until(Date.now() + g.left)}`}</small></div>
        <div class="gift-body"><div class="stk-row">${cells}</div>
        <div class="gift-act">${g.ready
          ? `<span class="gift-note">A gift every day you play · missing a day never resets it</span><button class="btn small claim" id="gfOk">${gemRw(g.gems)}<b>COLLECT</b></button>${Platform.rewardedAvailable ? `<button class="btn small claim rw-offer" id="gfAd">${adTag()}<b>COLLECT ×2</b></button>` : ''}`
          : `<span class="gift-done">${ic('check')}<b>COLLECTED</b><small>Come back tomorrow · missing a day never resets it</small></span>`}</div></div>
      </div>`;
    return `<div class="hub-grid quests-tab">
      ${gift}
      <div class="card panel">
        <div class="panel-head"><h4>${ic('scroll')}DAILY QUESTS</h4><small>NEW QUESTS IN ${until(Date.now() + d.left)}</small></div>
        <div class="quest-list" data-part="dq">${d.list.map(q => questRow(q, gemRw(q.gems), `data-dq="${q.i}"`, d.canReroll && Platform.rewardedAvailable && !q.done && !q.claimed)).join('')}</div>
        <div data-part="bonus" class="bonus${d.bonus ? ' claimed' : d.bonusReady ? ' ready' : ''}">
          <span class="q-ic gift">${ic('gift')}</span>
          <div class="q-body"><b>DAILY CHEST</b><small>Claim all three quests to open it</small><div class="pips">${[0, 1, 2].map(i => `<i class="${i < claimed ? 'on' : ''}"></i>`).join('')}</div></div>
          ${d.bonus ? `<span class="q-done">${ic('check')}</span>` : d.bonusReady ? `<button class="btn small claim" id="dqBonus">${gemRw(d.bonusGems)}<b>OPEN</b></button>${Platform.rewardedAvailable ? `<button class="btn small claim rw-offer" id="dqBonusAd">${adTag()}<b>OPEN ×2</b></button>` : Platform.adBlock ? '<span class="rw-note">×2 off · ad blocker</span>' : ''}` : `<span class="q-rw">${gemRw(d.bonusGems)}</span>`}
        </div>
      </div>
    </div>`;
  }

  function ranksTab() {
    Meta.syncSeason();
    const a = Save.data.arena, t = Meta.tierOf(a.trophies);
    const games = a.wins + a.losses;
    const recs = [
      ['trophy', 'PEAK TROPHIES', fmt(a.peak)], ['infinity', 'ENDLESS BEST', fmt(Save.data.endlessBest)],
      ['star', 'STARS', `${Save.totalStars()}/${TOTAL_STAGES * 3}`], ['crown', 'BOSSES BEATEN', fmt(Save.data.stats.bosses)],
      ['sword', 'FOES DEFEATED', fmt(Save.data.stats.kills)], ['burst', 'RING OUTS', fmt(Save.data.stats.ringouts)],
      ['swirl', 'ELEMENTS', `${Save.unlockedElements().length}/${ELEMENTS.length}`], ['bolt', 'BEST STREAK', fmt(a.bestStreak)],
    ];
    const strip = Meta.TIERS.map(T => {
      const tt = Meta.tierOf(T.min), here = tt.i === t.i, reached = T.min <= a.peak;
      return `<div class="tier-cell${here ? ' here' : ''}${reached ? ' reached' : ''}" style="--tc:${T.color}">${here ? '<span class="you">YOU</span>' : ''}${tierBadge(Object.assign({}, tt, { div: T.id === 'legend' ? 0 : -1, label: T.name }), 'sm')}<b>${T.name.toUpperCase()}</b><small>${fmt(T.min)}+</small><span class="rw">${T.reward ? `${ic('gem', 'gem')}${T.reward}` : '&nbsp;'}</span></div>`;
    }).join('');
    return `<div class="hub-grid ranks-tab">
      <div class="hub-col" id="rkLeft">
        <div class="card rank-hero" style="--tc:${t.color}">
          ${tierBadge(t, 'xl')}
          <div class="rk-info">
            ${seasonChip()}<small>ARENA RANK</small><h3>${t.label}</h3>
            <div class="trophies">${ic('trophy')}<b>${fmt(a.trophies)}</b><small>TROPHIES</small></div>
            <div class="bar-track"><i style="width:${Math.round(t.pct * 100)}%"></i></div>
            <small class="to-next">${t.next ? `${t.next.min - a.trophies} TO ${t.next.name.toUpperCase()}` : 'TOP TIER REACHED'}</small>
          </div>
          <div class="rk-stats">
            <div><b>${a.wins}</b><small>WINS</small></div><div><b>${a.losses}</b><small>LOSSES</small></div>
            <div><b>${games ? Math.round(a.wins / games * 100) : 0}%</b><small>WIN RATE</small></div><div><b>${a.streak > 0 ? a.streak : 0}</b><small>STREAK</small></div>
          </div>
          <button class="btn primary" id="rkPlay">${ic('swords')}<b>PLAY ARENA</b></button>
        </div>
      </div>
      <div class="hub-col">
        <div class="card panel">
          <div class="panel-head"><h4>${ic('trophy')}ARENA TIERS</h4><small>GEMS ON FIRST PROMOTION</small></div>
          <div class="tier-strip">${strip}</div>
        </div>
        <div class="card panel">
          <div class="panel-head"><h4>${ic('ranks')}PERSONAL RECORDS</h4></div>
          <div class="records">${recs.map(([i, l, v]) => `<div>${ic(i)}<b>${v}</b><small>${l}</small></div>`).join('')}</div>
        </div>
      </div>
    </div>`;
  }
  // CrazyGames only, and only with real entries: a top-10 panel under your rank card
  function loadLeaderboard() {
    if (!Platform.hasSdk) return;
    Platform.fetchLeaderboard().then(rows => {
      const left = $('rkLeft');
      if (!rows || !rows.length || !left || hubTab !== 'ranks') return;
      const panel = document.createElement('div');
      panel.className = 'card panel lb-panel';
      panel.innerHTML = `<div class="panel-head"><h4>${ic('ranks')}LEADERBOARD</h4><small>TOP 10</small></div>
        <div class="lb">${rows.slice(0, 10).map((r, i) => {
          const rank = r.rank || i + 1, tt = Meta.tierOf(r.score || 0);
          return `<div class="lb-row${rank <= 3 ? ' top top' + rank : ''}" style="--tc:${tt.color}"><span class="lb-rank">${rank <= 3 ? ic('crown') : ''}<b>${rank}</b></span><span class="lb-name"><b>${esc(String(r.name || ''))}</b><small>${tt.label}</small></span><span class="lb-tro">${ic('trophy')}${fmt(r.score || 0)}</span></div>`;
        }).join('')}</div>`;
      left.appendChild(panel);
      Icons.hydrate(panel);
    }).catch(() => {});
  }
  function softRefreshHub() {
    const body = $('hubBody'), tmp = document.createElement('div');
    tmp.innerHTML = hubHtml();
    const fresh = [...tmp.querySelectorAll('[data-part]')];
    if (!fresh.length || fresh.some(n => !body.querySelector(`[data-part="${n.dataset.part}"]`))) { renderHub(); return; }
    for (const n of fresh) body.querySelector(`[data-part="${n.dataset.part}"]`).replaceWith(n);
    Icons.hydrate(body); drawHatThumbs(body);
    const c = Meta.claimable();
    $('hubTabs').querySelectorAll('button').forEach(b => { const dot = b.querySelector('.dot'); if (dot) dot.classList.toggle('hidden', !hubDot(b.dataset.tab, c)); });
    document.querySelectorAll('.essence-val').forEach(el => { el.textContent = fmt(Save.data.essence); });
    bindHub(body);
    fitScreen();
  }
  // what the live event calls its tokens
  const tokenName = () => { const e = Meta.liveEvent(); return !e || e.kind === 'element' ? 'EVENT TOKENS' : e.kind === 'newyear' ? 'SPARKS' : 'SNOWFLAKES'; };
  function bindHub(body) {
    const on = (sel, fn) => body.querySelectorAll(sel).forEach(b => b.onclick = e => fn(b, e));
    const sky = body.querySelector('.ny-sky'); if (sky && !sky.dataset.on) { sky.dataset.on = 1; nySky(sky); }
    on('#nyPlay', () => { Sfx.click(); Platform.maybeMidgame(() => startRush()); });
    on('#nyClaim', claimFirework);
    on('#nyView', () => { Sfx.click(); codexSel = 'firework'; openCodex(); });
    on('#nyPreview', () => { Sfx.click(); previewFrom = 'hub'; openPreview(ELEMENT_BY_ID.firework); });
    on('#nyWatch', () => { Sfx.click(); const e = Meta.newYearLive(); if (e) NYCine.intro(e.year, () => {}); });
    on('#nyShop, #nyShop2', () => { Sfx.click(); spark.open = true; renderHub(); });
    on('#spBack', () => { Sfx.click(); spark.open = false; renderHub(); });
    bindSpark(body, on);
    on('[data-evq]', b => { const n = Meta.claimEvent(+b.dataset.evq); if (n) { Sfx.pickup(); toast(`YOU GOT ${n} ${tokenName()}`); softRefreshHub(); } });
    on('[data-swap]', b => { Sfx.click(); b.disabled = true; Platform.rewarded(ok => {
      if (ok && Meta.rerollDaily(+b.dataset.swap)) { Sfx.pickup(); toast('QUEST SWAPPED'); renderHub(); }
      else { b.disabled = false; if (!ok) toast('AD UNAVAILABLE'); }
    }); });
    on('[data-dq]', b => { const n = Meta.claimDaily(+b.dataset.dq); if (n) { Sfx.pickup(); toast(`YOU GOT ${n} GEMS`); softRefreshHub(); } });
    on('#dqBonusAd', b => { Sfx.click(); b.disabled = true; Platform.rewarded(ok => {
      if (!ok) { b.disabled = false; toast('AD UNAVAILABLE'); return; }
      const n = Meta.claimBonus(); if (!n) return;
      Save.data.essence += n; Save.save();
      Sfx.unlock(); toast(`YOU GOT ${n * 2} GEMS`); softRefreshHub();
    }); });
    const giftDone = n => { Sfx.unlock(); toast(`YOU GOT ${n} GEMS`); softRefreshHub(); refreshRail(); };
    on('#gfOk', () => { const g = Meta.takeStreak(); if (g) giftDone(g.gems); });
    on('#gfAd', b => { Sfx.click(); b.disabled = true; Platform.rewarded(ok => {
      if (!ok) { b.disabled = false; toast('AD UNAVAILABLE'); return; }
      const g = Meta.takeStreak(); if (!g) return;
      Save.data.essence += g.gems; Save.save(); giftDone(g.gems * 2);
    }); });
    on('#dqBonus', () => { const n = Meta.claimBonus(); if (n) { Sfx.unlock(); toast(`YOU GOT ${n} GEMS`); softRefreshHub(); } });
    on('#rkPlay', () => { Sfx.click(); openArena(); });
    on('#wfPlay', () => { Sfx.click(); mapMode = 'event'; openMap(); Game.idleScene(WINTER_REALM); });
    on('[data-wfbuy]', b => {
      const [kind, id] = b.dataset.wfbuy.split(':');
      if (Meta.buyEventCosmetic(kind, id)) { Sfx.unlock(); Cosmetics.equip(kind, id); toast(`PURCHASED ${(kind === 'hat' ? HAT_BY_ID[id] : COLOUR_BY_ID[id]).name.toUpperCase()}`); renderHub(); }
      else { Sfx.denied(); toast(`NOT ENOUGH ${tokenName()}`); }
    });
    on('#santaClaim', () => { if (Meta.claimSanta()) { Sfx.unlock(); toast('HO HO HO! SANTA IS YOURS'); renderHub(); } else Sfx.denied(); });
    on('#santaEquip', () => { Sfx.click(); codexSel = 'santa'; openCodex(); });
    on('#evCache', () => { if (Meta.buyCache()) { Sfx.pickup(); toast('GEM CACHE OPENED'); softRefreshHub(); } else { Sfx.denied(); toast(`NOT ENOUGH ${tokenName()}`); } });
    on('#evBuy', () => {
      const st = Meta.eventState(); if (!st) return;
      const el = ELEMENT_BY_ID[st.ev.element];
      if (Meta.buyEventElement()) {
        Sfx.unlock();
        const l = Save.loadout(); if (l.length < 3 && !l.includes(el.id)) Save.setLoadout(l.concat(el.id));
        toast(`OBTAINED ${el.name.toUpperCase()}`); softRefreshHub();
      } else { Sfx.denied(); toast(`NEED ${st.price - st.tokens} MORE TOKENS`); }
    });
    on('#evEquip', () => {
      const st = Meta.eventState(); if (!st) return;
      const id = st.ev.element; let l = Save.loadout();
      if (l.includes(id)) return;
      if (l.length >= 3) l.shift(); l.push(id);
      Sfx.click(); Save.setLoadout(l); applyAccentTheme(); toast(`${NAME(id)} EQUIPPED`); softRefreshHub();
    });
    on('#evPreview', () => { Sfx.click(); const st = Meta.eventState(); if (!st) return; previewFrom = 'hub'; openPreview(ELEMENT_BY_ID[st.ev.element]); });
  }

  // home: the live rail on the right (event, quests, rank)
  function refreshRail() {
    const es = Meta.eventState(), ds = Meta.dailyState(), c = Meta.claimable(), a = Save.data.arena, t = Meta.tierOf(a.trophies);
    const badge = n => (n ? '<i class="badge" aria-label="Rewards to claim"></i>' : '');
    const ev = $('railEvent');
    ev.classList.toggle('hidden', !es);   // no event, no card
    if (es) {
      ev.style.setProperty('--c', es.ev.color);
      ev.innerHTML = `<span class="rc-gl">${es.ev.element ? elementIcon(es.ev.element) : ic('snow')}</span><span class="rc-t"><small><i class="live-dot"></i>EVENT · ${until(es.ev.end)}</small><b>${es.ev.name.toUpperCase()}</b></span>${badge(c.event)}`;
    }
    $('railQuests').innerHTML = `<span class="rc-gl">${ic('scroll')}</span><span class="rc-t"><small>QUESTS</small><b>${ds.list.filter(q => q.done).length}/${ds.list.length} DONE</b></span>${badge(c.daily)}`;
    $('railRanks').style.setProperty('--c', t.color);
    $('railRanks').innerHTML = `<span class="rc-gl">${tierBadge(t, 'sm')}</span><span class="rc-t"><small>RANKS</small><b>${t.label}</b></span>`;
    Icons.hydrate($('homeRail'));
  }
  // countdowns tick quietly wherever they are on screen
  setInterval(() => {
    document.querySelectorAll('[data-until]').forEach(el => { if (el.offsetParent !== null) el.textContent = (el.dataset.pre || '') + Meta.fmtLeft(+el.dataset.until - Date.now()); });
  }, 15000);

  /* ------------------------------------------------------------- arena */
  let mmToken = 0;
  function seasonChip() {
    const S = Meta.seasonOf();
    return `<span class="season-chip ol">${ic('trophy')}SEASON ${S.n}<i></i>ENDS IN <b data-until="${S.end}">${Meta.fmtLeft(S.end - Date.now())}</b></span>`;
  }
  // a season ended since the last visit: a short summary with the reward
  // Winterfest's cinematic plays the first time the player reaches the main menu while the event
  // is live, once per year's event (never mid-game, never again until next December)
  const introKey = () => 'winterfest' + new Date().getFullYear();
  function maybeEventIntro() {
    const I = Save.data.intros;
    if (I.winterfest === true) { I[introKey()] = true; delete I.winterfest; Save.save(); }   // seen this year under the old trigger
    // the New Year countdown: once each January, over the main menu
    const ny = Meta.newYearLive();
    if (Save.data.tutorialDone && ny && !I[ny.id] && current === 'home' && !modalOpen()) {
      I[ny.id] = true; Save.save();
      NYCine.intro(ny.year, () => {});
      return true;
    }
    if (!Save.data.tutorialDone || !Meta.winterLive() || I[introKey()] || current !== 'home' || modalOpen()) return false;
    playEventIntro('winterfest', () => { homeScene(); show('home'); }, introKey());
    return true;
  }
  function maybeSeasonSummary(then) {
    const p = Meta.takeSeasonSummary();
    if (!p) return false;
    modal(`<div class="ssn-top" style="--tc:${p.color}"><small>SEASON ${p.ended} COMPLETE</small><h2>${p.tier}</h2><p>Your best rank this season</p></div>
      <div class="ssn-stats"><div><b>${fmt(p.peak)}</b><small>SEASON PEAK</small></div><div><b>${fmt(p.before)} → ${fmt(p.after)}</b><small>TROPHIES RESET</small></div><div class="rw"><b>${ic('gem', 'gem')}+${p.reward}</b><small>SEASON REWARD</small></div></div>
      <p class="tip">Season ${p.next} has begun. Trophies were halved, and tier rewards can be earned again as you climb.</p>
      <div class="actions"><button class="btn primary" id="ssnGo"><b>START SEASON ${p.next}</b></button></div>`, sh => {
      Icons.hydrate(sh);
      sh.querySelector('#ssnGo').onclick = () => { Sfx.click(); closeModal(); document.querySelectorAll('.essence-val').forEach(el => { el.textContent = fmt(Save.data.essence); }); then && then(); };
    }, 'season');
    Sfx.unlock();
    return true;
  }
  function openArena() {
    // the Arena is ranked: it never runs with mods on
    if (Mods.active()) {
      modal(`<h2>MODS ARE ON</h2><p class="tip">The Arena is ranked, so it only runs with mods off. Your mods stay installed.</p>
        <div class="actions"><button class="btn primary" id="amOff"><b>TURN MODS OFF</b></button><button class="btn" id="amBack"><b>BACK</b></button></div>`, sh => {
        sh.querySelector('#amOff').onclick = () => { Sfx.click(); Mods.setOn(false); refreshHome(); openArena(); };
        sh.querySelector('#amBack').onclick = () => { Sfx.click(); closeModal(); };
      });
      return;
    }
    if (maybeSeasonSummary(() => openArena())) return;
    const a = Save.data.arena, t = Meta.tierOf(a.trophies);
    mmToken++;
    modal(`
      <h2>${ic('swords')} ARENA</h2>
      ${seasonChip()}
      <p class="sub">1V1 · BEST OF 3 · KNOCK OUT OR RING OUT YOUR RIVAL</p>
      <div class="mm-card" style="--tc:${t.color}">
        ${tierBadge(t, 'lg')}
        <div class="mm-rank"><small>YOUR RANK</small><b>${t.label}</b><span>${ic('trophy')}${fmt(a.trophies)} TROPHIES</span></div>
        <div class="mm-lo"><small>YOUR ELEMENTS</small><div>${Save.loadout().map(id => hex(id)).join('')}<button class="btn small" id="mmLo"><b>CHANGE</b></button></div></div>
      </div>
      <div class="mm-stakes">
        <div class="win"><small>WIN</small><b>${ic('trophy')}+30</b><b>${ic('gem', 'gem')}+${30 + t.i * 8}</b></div>
        <div class="loss"><small>LOSS</small><b>${ic('trophy')}${a.trophies === 0 ? '0' : '−' + (a.trophies < Meta.TIERS[1].min ? 9 : 18)}</b><b>${ic('gem', 'gem')}+10</b></div>
      </div>
      <div class="actions" id="mmActions"><button class="btn" id="mmBack"><b>BACK</b></button><button class="btn primary" id="mmFind">${ic('swords')}<b>FIGHT</b></button></div>
`, sh => {
      sh.querySelector('#mmBack').onclick = () => { Sfx.click(); mmToken++; closeModal(); if (current === 'home') refreshHome(); };
      sh.querySelector('#mmLo').onclick = () => { Sfx.click(); openLoadout(() => openArena()); };
      sh.querySelector('#mmFind').onclick = e => { Sfx.click(); e.currentTarget.disabled = true; Platform.maybeMidgame(() => { if (modalOpen()) enterDuel(); }); };
    }, 'arena');
  }
  // straight into the fight: the bars cover the switch and lift on round 1
  function enterDuel() {
    const token = ++mmToken;
    Meta.findMatch().then(rival => {
      if (token !== mmToken) return;
      closeModal();
      barWipe(() => startDuel(rival));
    });
  }
  // bar transition: bars drop to cover the screen, the swap happens behind them, then they lift
  function barWipe(mid) {
    const b = $('bars');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { mid(); return; }
    b.className = 'in';
    Sfx.whoosh();
    setTimeout(() => {
      mid();
      // hold the cover a beat so the arena is built before the bars lift
      setTimeout(() => { b.className = 'out'; setTimeout(() => { b.className = ''; }, 1500); }, 220);
    }, 1300);
  }
  // your own name on the versus screen: your CrazyGames username if logged in, otherwise YOU
  const myName = () => String((Platform.user && Platform.user.username) || 'YOU').toUpperCase().slice(0, 16);
  const roundText = r => `ROUND ${r.n} · ${r.me} – ${r.them}`;
  function startDuel(rival) {
    lastStart = { mode: 'duel', rival };
    closeModal(); show(null);
    Game.start({ mode: 'duel', rival });
    hudCache = {};
    buildHud();
    setChip(rival.element, 'ARENA · ' + rival.name.toUpperCase());
    $('waveDots').innerHTML = ''; $('chipSub').textContent = roundText({ n: 1, me: 0, them: 0 });
    banner('ROUND 1');
  }
  function forfeitDuel() {
    const rv = lastStart && lastStart.rival;
    const r = Meta.recordDuel(false, rv);
    Meta.track('duels');
    toast(`MATCH FORFEITED ${r.delta} TROPHIES`);
  }

  /* -------------------------------------------------------------- forge */
  function openForge() { show('forge'); renderForge(); }
  function renderForge() {
    const grid = $('forgeGrid');
    grid.innerHTML = '';
    for (const u of UPGRADES) {
      const lv = Save.data.upgrades[u.id];
      const cost = Save.upgradeCost(u.id);
      const card = document.createElement('div');
      card.className = 'card up';
      card.style.setProperty('--c', u.color);
      card.innerHTML = `<div class="up-top"><span class="up-ic"><span class="ic" data-icon="${u.icon === 'shield' ? 'shieldUi' : u.icon}"></span></span><div><h4>${u.name.toUpperCase()}</h4><p>${u.desc}</p></div></div>
        <div class="meter">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>`;
      const b = document.createElement('button');
      if (cost == null) { b.className = 'btn'; b.innerHTML = '<b>MAXED</b>'; b.disabled = true; }
      else {
        b.className = 'btn' + (Save.data.essence >= cost ? ' primary' : '');
        b.innerHTML = `<span class="ic" data-icon="gem"></span><b>${cost}</b>`;
        b.onclick = () => {
          if (Save.buy(u.id)) { Sfx.pickup(); show('forge'); renderForge(); }
          else needGems(cost - Save.data.essence, () => renderForge());
        };
      }
      card.appendChild(b);
      grid.appendChild(card);
    }
    Icons.hydrate(grid);
    fitScreen();
  }

  /* -------------------------------------------------------------- modal */
  // keep: re-render the open sheet in place (no pop animation, scroll kept)
  function modal(html, onOpen, cls = '', keep = false) {
    const m = $('modal'), s = $('sheet');
    const top = s.scrollTop;
    s.className = 'sheet ' + cls;
    s.innerHTML = html;
    Icons.hydrate(s);
    Drop.enhance(s);
    m.classList.remove('hidden');
    if (keep) s.scrollTop = top;
    else { s.scrollTop = 0; s.style.animation = 'none'; void s.offsetWidth; s.style.animation = ''; }
    onOpen && onOpen(s);
    const was = resultOpen; resultOpen = cls === 'result';
    if (was || resultOpen) syncBanner();
  }

  function closeModal() { Drop.close(); $('modal').classList.add('hidden'); if (resultOpen) { resultOpen = false; syncBanner(); } }
  const modalOpen = () => !$('modal').classList.contains('hidden');

  function openSettings(fromPause) {
    const st = Save.data.settings;
    const rows = [['sfx', 'SOUND'], ['music', 'MUSIC'], ['shake', 'SCREEN SHAKE'], ['numbers', 'DAMAGE NUMBERS']];
    modal(`
      <h2>SETTINGS</h2>
      <button class="cl-btn${Save.data.seenLog === CHANGELOG_LATEST ? '' : ' fresh'}" id="setLog" aria-label="What's new: patch notes">
        <span class="cl-glyph"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 5A1.5 1.5 0 0 1 5 3.5h7l4 4V20a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 20z" fill="currentColor"/><path d="M12 3.5v3a1 1 0 0 0 1 1h3" fill="none" stroke="var(--acc)" stroke-width="1.4" stroke-linejoin="round"/><path d="M6.5 11.5h6.5M6.5 14.5h6.5M6.5 17.5h4" stroke="var(--acc)" stroke-width="1.7" stroke-linecap="round"/><path class="spk" d="M19.5 .8l1.1 3 3 1.1-3 1.1-1.1 3-1.1-3-3-1.1 3-1.1z" fill="currentColor" stroke="var(--acc)" stroke-width="1.2" stroke-linejoin="round"/><path class="spk b" d="M21 10.6l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor"/></svg></span>
        <span class="cl-txt"><b>WHAT'S NEW</b><small>v${CHANGELOG_LATEST} · ${CHANGELOG[0].title.toUpperCase()}</small></span>
        <span class="cl-new">NEW</span><span class="cl-go">${ic('back')}</span>
      </button>
      <div class="toggles">${rows.map(([k, label]) => `<button class="toggle${st[k] ? ' on' : ''}" data-k="${k}">${label}<span class="sw"></span></button>`).join('')}</div>
      ${document.body.classList.contains('touch') ? '' : `<div class="keys">
        <span><kbd>${key('KeyA')}</kbd><kbd>${key('KeyD')}</kbd></span><span>Move, <kbd>${key('KeyS')}</kbd> to drop through</span>
        <span><kbd>${key('KeyW')}</kbd><kbd>SPACE</kbd></span><span>Jump, again in the air</span>
        <span><kbd>CLICK</kbd></span><span>Main attack toward the cursor</span>
        <span><kbd>${KEYS[1]}</kbd><kbd>${KEYS[2]}</kbd></span><span>Element powers</span>
        <span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd></span><span>Swap element</span>
        <span><kbd>${key('KeyP')}</kbd></span><span>Pause</span>
      </div>`}
      ${Platform.hasSdk ? '<button class="link-btn" id="setPrivacy">Privacy &amp; Terms</button>' : ''}
      <div class="actions"><button class="btn primary" id="setBack"><b>${fromPause ? 'BACK' : 'DONE'}</b></button><button class="btn danger" id="setReset"><b>RESET</b></button></div>`, s => {
      s.querySelector('#setLog').onclick = () => { Sfx.click(); openChangelog(fromPause); };
      const pv = s.querySelector('#setPrivacy');
      if (pv) pv.onclick = () => { Sfx.click(); openPrivacy(fromPause); };   // only on CrazyGames (SDK present)
      s.querySelectorAll('.toggle').forEach(t => t.onclick = () => {
        const k = t.dataset.k;
        st[k] = !st[k];
        t.classList.toggle('on', st[k]);
        applySettings(); Save.save(); Sfx.click();
      });
      s.querySelector('#setBack').onclick = () => { Sfx.click(); fromPause ? openPause() : closeModal(); };
      s.querySelector('#setReset').onclick = () => confirmReset(fromPause);
    });
  }

  function confirmReset(fromPause) {
    modal(`<h2 class="lose">RESET PROGRESS?</h2><p class="tip">Stars, gems, upgrades and elements will be erased.</p>
      <div class="actions"><button class="btn" id="rsNo"><b>CANCEL</b></button><button class="btn danger" id="rsYes"><b>ERASE</b></button></div>`, s => {
      s.querySelector('#rsNo').onclick = () => openSettings(fromPause);
      s.querySelector('#rsYes').onclick = () => { Save.reset(); applySettings(); closeModal(); homeScene(); show('home'); toast('PROGRESS RESET'); };
    });
  }

  function applySettings() { const st = Save.data.settings; Sfx.setSfx(st.sfx); Sfx.setMusic(st.music); Mods.apply(); }

  function openPause() {
    if (Game.state !== 'play') return;
    // the Arena never pauses: its menu opens over the running match (like a real online match)
    if (Game.mode !== 'duel') { Game.paused = true; Platform.gameplayStop(); }
    else { Game.setKey('left', false); Game.setKey('right', false); Game.release('attack'); }   // let go of held controls
    // The menu must always open once the game is paused: a run that can't be named (a modded map has
    // no realm or stage number) used to throw here and left the game paused with no menu, frozen.
    try { buildPause(); } catch (err) {
      console.error(err);
      modal(`<h2>PAUSED</h2><div class="pause-stack"><button class="btn primary" id="pResume"><b>RESUME</b></button><button class="btn danger" id="pQuit"><b>QUIT TO MENU</b></button></div>`, s => {
        s.querySelector('#pResume').onclick = resume;
        s.querySelector('#pQuit').onclick = () => { Sfx.click(); closeModal(); Game.quit(); homeScene(); show('home'); };
      }, 'pause');
    }
  }
  function buildPause() {
    const isMap = !!(lastStart && lastStart.mode === 'map');
    const isDraft = !!(isMap && lastStart.draft);
    const label = isMap
      ? `${isDraft ? 'TESTING MAP' : 'CUSTOM MAP'} · ${esc(((lastStart.map && lastStart.map.name) || 'UNTITLED').toUpperCase())}`
      : Game.mode === 'event'
        ? lastStart && lastStart.ny ? 'NEW YEAR · MIDNIGHT RUSH' : `WINTERFEST · ${winterLabel(lastStart ? lastStart.i : 0)}`
        : Game.mode === 'stage' && lastStart && REALMS[lastStart.r]
          ? `${REALMS[lastStart.r].name.toUpperCase()} · ${stageLabel(lastStart.r, lastStart.s)}`
          : Game.mode === 'tutorial' ? 'TRAINING'
          : Game.mode === 'test' ? 'TESTING'
          : Game.mode === 'duel' ? `ARENA${lastStart && lastStart.rival ? ' · VS ' + esc(lastStart.rival.name.toUpperCase()) : ''}`
          : 'ENDLESS';
    if (Game.mode === 'duel') {
      // an Arena match cannot be restarted or re-equipped mid-fight; leaving it is a forfeit
      modal(`
        <h2>MATCH MENU</h2>
        <p class="sub">${label}</p>
        <div class="pause-stack">
          <button class="btn primary" id="pResume"><b>BACK TO THE FIGHT</b></button>
          <button class="btn" id="pSettings"><b>SETTINGS</b></button>
          <button class="btn danger" id="pQuit"><b>FORFEIT MATCH</b></button>
        </div>
        <p class="fine center">The match keeps going while this menu is open. Forfeiting counts as a loss.</p>`, s => {
        s.querySelector('#pResume').onclick = resume;
        s.querySelector('#pSettings').onclick = () => openSettings(true);
        s.querySelector('#pQuit').onclick = () => { Sfx.click(); closeModal(); forfeitDuel(); Game.quit(); homeScene(); show('home'); };
      }, 'pause');
      return;
    }
    modal(`
      <h2>PAUSED</h2>
      <p class="sub">${label}</p>
      <div class="pause-stack">
        <button class="btn primary" id="pResume"><b>RESUME</b></button>
        <button class="btn" id="pRestart"><b>RESTART</b></button>
        <button class="btn" id="pLoadout"><b>CHANGE ELEMENTS</b></button>
        <button class="btn" id="pSettings"><b>SETTINGS</b></button>
        <button class="btn danger" id="pQuit"><b>${isDraft ? 'BACK TO EDITOR' : 'QUIT TO MENU'}</b></button>
      </div>`, s => {
      s.querySelector('#pResume').onclick = resume;
      s.querySelector('#pRestart').onclick = () => { Sfx.click(); closeModal(); Game.quit(); relaunch(); };
      s.querySelector('#pLoadout').onclick = () => { Sfx.click(); openLoadout(() => { closeModal(); Game.quit(); relaunch(); toast('RESTARTED WITH NEW ELEMENTS'); }, openPause); };
      s.querySelector('#pSettings').onclick = () => openSettings(true);
      s.querySelector('#pQuit').onclick = () => {
        Sfx.click(); closeModal();
        Game.quit();
        if (isDraft) { openMapMaker(lastStart.draft); return; }
        // Quit always returns to the actual home screen, not back to stage selection.
        homeScene();
        show('home');
      };
    }, 'pause');
  }
  function resume() {
    Sfx.click(); closeModal();
    if (!Game.paused) return;
    Game.paused = false;
    if (Game.state === 'play') Platform.gameplayStart();
  }

  /* ------------------------------------------------------------ results */
  // Result buttons: with ad offers, the offers sit on one row with the main action (RETRY /
  // NEXT / AGAIN) and the menu-type buttons share the row below; without offers, one row.
  function resultActions(secondary, primary, offers) {
    if (!offers) return `<div class="actions result-actions">${secondary}${primary}</div>`;
    return `<div class="actions result-actions has-offers"><div class="act-row act-main">${offers}${primary}</div><div class="act-row">${secondary}</div></div>`;
  }

  // No midgame is launched on its own at the end of a run (CrazyGames review): midgames
  // come from the buttons that start the next run (Next, Retry, Again, Play, Endless,
  // Find Match, a stage in Stages).
  function showResult(res) {
    $('bossBar').classList.add('hidden');
    // the result screen must always open: if one can't be drawn, a plain one still lets the player move on
    try { renderResult(res); }
    catch (e) {
      console.warn('result screen fallback', e);
      modal(`<h2 class="${res.won ? 'win' : 'lose'}">${res.won ? 'CLEARED!' : 'DEFEATED'}</h2>
        <div class="actions result-actions"><button class="btn" id="rMenu"><b>MENU</b></button><button class="btn primary" id="rRetry"><b>RETRY</b></button></div>`, sh => {
        sh.querySelector('#rMenu').onclick = () => { Sfx.click(); closeModal(); Game.quit(); homeScene(); show('home'); };
        sh.querySelector('#rRetry').onclick = () => { Sfx.click(); closeModal(); Game.quit(); relaunch(); };
      }, 'result');
    }
  }
  function renderResult(res) {
    const tiles = `<div class="stat-tiles"><div><b>${res.kills}</b><small>DEFEATED</small></div><div><b>${res.ringouts}</b><small>RING OUTS</small></div><div><b>${res.bestCombo}</b><small>BEST COMBO</small></div></div>`;
    const reward = res.modded ? `<div class="payout modded">${ic('mods')}<span>MODDED RUN · NO REWARDS</span></div>` : `<div class="payout"><span class="ic" data-icon="gem"></span><span id="payoutNum">+${res.essence}</span>${res.bonus ? `<small>INCL. ${res.bonus} CLEAR BONUS</small>` : ''}</div>`;
    const hasRewardOpportunity = (!res.won && res.canRevive) || res.essence > 0;
    // dying offers one revive per run (the game allows one revive a run, and Retry starts a new
    // run, so it comes back); a win offers double gems
    const offerRevive = Platform.rewardedAvailable && !res.won && res.canRevive;
    res.revOffered = offerRevive;
    // one ad offer per screen at most: a revive replaces double-gems on that defeat
    const offers = offerRevive ? adBtn('rRevive', 'REVIVE') : Platform.rewardedAvailable && res.essence > 0 ? adBtn('rDouble', 'DOUBLE GEMS') : '';
    const adRow = !Platform.rewardedAvailable && Platform.adBlock && hasRewardOpportunity ? '<p class="fine center">Optional ad rewards are unavailable while an ad blocker is active. The game remains fully playable.</p>' : '';
    const bindAds = sh => {
      const d = sh.querySelector('#rDouble');
      if (d) d.onclick = () => { Sfx.click(); d.disabled = true; Platform.rewarded(ok => {
        if (ok) { Save.data.essence += res.essence; Save.save(); sh.querySelector('#payoutNum').textContent = '+' + res.essence * 2; toast('GEMS DOUBLED!'); d.remove(); }
        else { d.disabled = false; toast('AD UNAVAILABLE'); }
      }); };
      const rv = sh.querySelector('#rRevive');
      if (rv) rv.onclick = () => { Sfx.click(); rv.disabled = true; Platform.rewarded(ok => {
        if (ok && Game.revive()) { closeModal(); banner('REVIVED!'); }
        else { rv.disabled = false; toast('AD UNAVAILABLE'); }
      }); };
    };
    if (res.mode !== 'duel') Meta.track('gems', res.essence);
    if (res.mode === 'duel') { showDuelResult(res, tiles); return; }
    if (res.ny) { showRushResult(res, tiles, reward, adRow, offers, bindAds); return; }
    if (res.mode === 'event') { showWinterResult(res, tiles, reward, adRow, offers, bindAds); return; }
    if (res.mode === 'endless') {
      modal(`
        <h2 class="${res.best ? 'win' : ''}">${res.best ? 'NEW RECORD!' : 'RUN OVER'}</h2>
        <div class="result-content">
          <p class="sub">${res.kills} DEFEATED · BEST ${res.bestKills}</p>
          ${tiles}${reward}${adRow}
        </div>
        ${resultActions('<button class="btn" id="rMenu"><b>HOME</b></button>', '<button class="btn primary" id="rAgain"><b>AGAIN</b></button>', offers)}`, s => {
        bindAds(s);
        s.querySelector('#rMenu').onclick = () => { Sfx.click(); closeModal(); homeScene(); show('home'); };
        s.querySelector('#rAgain').onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startEndless()); };
      }, 'result');
      return;
    }
    if (res.custom) { showMapResult(res, tiles, reward); return; }
    const { r, s } = res;
    const boss = s === STAGES_PER_REALM - 1;
    if (res.won) {
      Meta.track('stages');
      if (res.stars >= 3) Meta.track('stars3');
      const nextR = s + 1 < STAGES_PER_REALM ? r : r + 1;
      const nextS = s + 1 < STAGES_PER_REALM ? s + 1 : 0;
      const hasNext = nextR < REALMS.length;
      const u = res.unlocked;
      modal(`
        <h2 class="win">${boss ? 'REALM CONQUERED!' : 'VICTORY!'}</h2>
        <div class="result-content">
          <div class="big-stars">${[1, 2, 3].map(k => `<span class="ic${k <= res.stars ? ' on' : ''}" data-icon="star"></span>`).join('')}</div>
          <p class="sub">${REALMS[r].name.toUpperCase()} · STAGE ${stageLabel(r, s)}</p>
          ${tiles}${reward}${adRow}
          ${u ? `<div class="unlock" style="--c:${u.color}">${hex(u.id)}<div><small>NEW ELEMENT UNLOCKED</small><b>${u.name.toUpperCase()}</b><p>${u.blurb}</p></div></div>` : ''}
          ${boss && res.firstClear && hasNext ? `<p class="sub">${REALMS[nextR].name.toUpperCase()} IS NOW OPEN</p>` : ''}
        </div>
        ${hasNext
          ? resultActions('<button class="btn" id="rMenu"><b>MENU</b></button><button class="btn" id="rRetry"><b>RETRY</b></button>', '<button class="btn primary" id="rNext"><b>NEXT</b></button>', offers)
          : resultActions('<button class="btn" id="rMenu"><b>MENU</b></button>', '<button class="btn primary" id="rRetry"><b>RETRY</b></button>', offers)}`, sh => {
        bindAds(sh);
        sh.querySelector('#rMenu').onclick = toMenu;
        sh.querySelector('#rRetry').onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startStage(r, s)); };
        const nb = sh.querySelector('#rNext');
        if (nb) nb.onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startStage(nextR, nextS)); };
      }, 'result');
    } else {
      modal(`
        <h2 class="lose">DEFEATED</h2>
        <div class="result-content">
          <p class="sub">${REALMS[r].name.toUpperCase()} · STAGE ${stageLabel(r, s)}</p>
          ${tiles}${reward}${adRow}
          <p class="tip">${pick(TIPS)}</p>
        </div>
        ${resultActions('<button class="btn" id="rMenu"><b>MENU</b></button><button class="btn" id="rForge"><b>UPGRADES</b></button>', '<button class="btn primary" id="rRetry"><b>RETRY</b></button>', offers)}`, sh => {
        bindAds(sh);
        sh.querySelector('#rMenu').onclick = toMenu;
        sh.querySelector('#rForge').onclick = () => { Sfx.click(); closeModal(); Game.idleScene(r); returnTo = 'map'; openForge(); };
        sh.querySelector('#rRetry').onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startStage(r, s)); };
      }, 'result');
    }
  }

  function showMapResult(res, tiles, reward) {
    const L = lastStart && lastStart.mode === 'map' ? lastStart : null;
    const editSrc = L && (L.draft || Mods.list().find(m => m.id === res.custom.id));
    modal(`
      <h2 class="${res.won ? 'win' : 'lose'}">${res.won ? 'MAP CLEARED!' : 'DEFEATED'}</h2>
      <div class="result-content">
        <p class="sub">${L && L.draft ? 'TEST RUN' : 'MODDED MAP'} · ${esc(res.custom.name.toUpperCase())}</p>
        ${tiles}${reward}
      </div>
      ${resultActions(`<button class="btn" id="rMenu"><b>MENU</b></button>${editSrc ? '<button class="btn" id="rEdit"><b>EDIT MAP</b></button>' : ''}`, '<button class="btn primary" id="rRetry"><b>RETRY</b></button>', '')}`, sh => {
      sh.querySelector('#rMenu').onclick = toMenu;
      sh.querySelector('#rRetry').onclick = () => { Sfx.click(); closeModal(); const go = () => startMap(L ? L.map : Mods.list().find(m => m.id === res.custom.id), L && L.draft); if (L && L.draft) go(); else Platform.maybeMidgame(go); };
      const e = sh.querySelector('#rEdit');
      if (e) e.onclick = () => {
        Sfx.click(); closeModal(); Game.quit(); Game.idleScene(0); show('codex'); setShopTab('mods');
        openMapMaker(JSON.parse(JSON.stringify(editSrc)));
      };
    }, 'result');
  }

  function showDuelResult(res, tiles) {
    const rv = res.rival;
    const r = Meta.recordDuel(res.won, rv);
    // a lost match can be shielded with a rewarded ad: the trophies come back (3 a day)
    const ads = Save.data.ads, dn = Math.floor(Date.now() / 86400000);
    if (ads.shieldDay !== dn) { ads.shieldDay = dn; ads.shieldN = 0; }
    const shield = !res.won && r.delta < 0 && ads.shieldN < SHIELD_CAP;
    Meta.track('duels');
    if (res.won) Meta.track('duelWins');
    modal(`
      <h2 class="${res.won ? 'win' : 'lose'}">${res.won ? 'VICTORY!' : 'DEFEAT'}</h2>
      <div class="result-content">
        <p class="sub">ARENA · VS ${esc(rv.name.toUpperCase())}${res.rounds ? ` · ROUNDS ${res.rounds.me} – ${res.rounds.them}` : ''}</p>
        <div class="trophy-delta ${res.won ? 'gain' : 'drop'}" style="--tc:${r.tier.color}">${tierBadge(r.tier, 'md')}<div><b>${ic('trophy')}${r.delta > 0 ? '+' : ''}${r.delta}</b><small>${fmt(r.trophies)} TROPHIES · ${r.tier.label}</small></div></div>
        ${tiles}
        <div class="payout">${ic('gem')}<span id="payoutNum">+${r.gems + res.essence}</span>${r.tierGems ? `<small>INCL. ${r.tierGems} PROMOTION REWARD</small>` : ''}</div>
        ${!Platform.rewardedAvailable && Platform.adBlock ? '<p class="fine center">Optional ad rewards are unavailable while an ad blocker is active.</p>' : ''}
        ${r.promoted ? `<div class="unlock" style="--c:${r.promoted.color}">${tierBadge(r.tier, 'md')}<div><small>PROMOTED</small><b>${r.promoted.name.toUpperCase()}</b><p>You reached a new Arena tier.</p></div></div>` : ''}
      </div>
      ${resultActions('<button class="btn" id="rMenu"><b>HOME</b></button><button class="btn" id="rRanks"><b>RANKS</b></button>', '<button class="btn primary" id="rAgain"><b>NEXT MATCH</b></button>', !Platform.rewardedAvailable ? '' : shield ? adBtn('rShield', 'KEEP TROPHIES') : adBtn('rDouble', 'DOUBLE GEMS'))}`, sh => {
      if (r.promoted) { Sfx.unlock(); }
      const dbl = sh.querySelector('#rDouble'), total = r.gems + res.essence;
      if (dbl) dbl.onclick = () => { Sfx.click(); dbl.disabled = true; Platform.rewarded(ok => {
        if (ok) { Save.data.essence += total; Save.save(); sh.querySelector('#payoutNum').textContent = '+' + total * 2; toast('GEMS DOUBLED!'); dbl.remove(); }
        else { dbl.disabled = false; toast('AD UNAVAILABLE'); }
      }); };
      const sb = sh.querySelector('#rShield');
      if (sb) sb.onclick = () => { Sfx.click(); sb.disabled = true; Platform.rewarded(ok => {
        if (!ok) { sb.disabled = false; toast('AD UNAVAILABLE'); return; }
        const a = Save.data.arena; a.trophies -= r.delta; Save.data.ads.shieldN++; Save.save();
        const d = sh.querySelector('.trophy-delta b'); if (d) d.innerHTML = `${ic('trophy')}0`;
        const sm = sh.querySelector('.trophy-delta small'); if (sm) sm.textContent = `${fmt(a.trophies)} TROPHIES · ${r.tier.label}`;
        Sfx.unlock(); toast('TROPHIES KEPT'); sb.remove();
      }); };
      sh.querySelector('#rMenu').onclick = toMenu;
      sh.querySelector('#rRanks').onclick = () => { Sfx.click(); closeModal(); Game.quit(); Game.idleScene(0); openHub('ranks'); };
      sh.querySelector('#rAgain').onclick = () => { Sfx.click(); Game.quit(); homeScene(); show('home'); openArena(); };
    }, 'result');
  }

  /* --------------------------------------------------------------- run */
  function startStage(r, s) {
    lastStart = { mode: 'stage', r, s };
    closeModal(); show(null);
    Game.start({ mode: 'stage', r, s });
    hudCache = {};
    buildHud();
    const realm = REALMS[r];
    setChip(realm.element, `${realm.name.toUpperCase()} ${stageLabel(r, s)}`);
    banner(s === STAGES_PER_REALM - 1 ? 'BOSS STAGE' : `STAGE ${stageLabel(r, s)}`, s === STAGES_PER_REALM - 1 ? 'boss' : '');
  }
  // stage twists: a badge on the stage card, and a heads-up when the stage starts
  function startEndless() {
    lastStart = { mode: 'endless' };
    closeModal(); show(null);
    Game.start({ mode: 'endless' });
    hudCache = {};
    buildHud();
    setChip('none', 'ENDLESS');
    banner('ENDLESS');
  }
  /* ----------------------------------------------------------- tutorial */
  /* ---------------------------------------------------------- tutorial */
  // one action per step, shown as a picture of the input (keycaps / mouse on desktop,
  // the real on-screen button pulsing on touch) plus a two- or three-word label
  const cap = k => `<span class="cap${k.length > 2 ? ' wide' : ''}">${k}</span>`;
  const MOUSE = '<svg class="mouse" viewBox="0 0 26 36"><rect x="2" y="2" width="22" height="32" rx="11" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M13 2.6V15H2.6v-2A10.4 10.4 0 0 1 13 2.6z" fill="var(--acc)"/><path d="M13 3v12M2.5 15h21" stroke="currentColor" stroke-width="2"/></svg>';
  const GOAL = '<svg class="goal" viewBox="0 0 80 44"><g fill="#8fd46b"><rect x="2" y="22" width="9" height="9"/><rect x="12" y="22" width="9" height="9"/><rect x="22" y="22" width="9" height="9"/><rect x="32" y="22" width="9" height="9"/></g><g fill="#6b5848"><rect x="12" y="32" width="9" height="9"/><rect x="22" y="32" width="9" height="9"/></g><g stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"><circle cx="14" cy="5" r="3.2" fill="#fff"/><path d="M14 8v7M14 15l-3 6M14 15l3 6M14 11l6-2"/></g><g stroke="#ff5a6a" stroke-width="3" stroke-linecap="round" fill="none"><circle cx="58" cy="14" r="3.2" fill="#ff5a6a"/><path d="M56 17l-4 6M52 23l-5 3M52 23l1 6M55 19l5-4"/></g><path d="M66 20q10 6 8 20" stroke="#fff" stroke-width="2.4" fill="none" stroke-dasharray="3 3"/><path d="M69 37l5 5 4-6" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';
  const JOY = '<svg class="joyv" viewBox="0 0 64 44"><circle cx="32" cy="22" r="19" fill="rgba(255,255,255,.08)" stroke="currentColor" stroke-width="2.4"/><circle class="k" cx="32" cy="22" r="9" fill="var(--acc)"/><path d="M8 22H2m4-4-4 4 4 4M56 22h6m-4-4 4 4-4 4" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const TUT = [
    { label: 'MOVE', key: () => cap(key('KeyA')) + cap(key('KeyD')), touchKey: () => JOY, focus: '.joy', done: t => t.moved > 0 },
    { label: 'DOUBLE JUMP', key: () => cap('SPACE') + cap('SPACE'), focus: '.orb-jump', icon: 'up', done: t => t.jumped >= 2 },
    { label: 'HIT THE DUMMY', key: () => MOUSE, focus: '.orb-main', icon: 'palm', count: t => `${Math.min(3, t.hits)}/3`, done: t => t.hits >= 3 },
    { label: 'USE A POWER', key: () => cap(KEYS[1]) + cap(KEYS[2]), focus: '.orb-p1, .orb-p2', icon: 'burst', done: t => t.powers >= 1 },
    { label: 'KNOCK THE DUMMY OFF', key: () => GOAL, touchKey: () => GOAL, done: t => (t.ringouts || 0) >= 1 },
  ];
  let tutIdx = 0, tutLast = 0, tutWait = 0;
  function startTutorial() {
    lastStart = { mode: 'tutorial' };
    closeModal(); show(null);
    Game.start({ mode: 'tutorial' });
    hudCache = {};
    buildHud();
    setChip('wind', 'TRAINING');
    $('waveDots').innerHTML = ''; $('chipSub').textContent = 'LEARN THE BASICS';
    tutIdx = 0; tutWait = 0; tutLast = performance.now();
    $('tutDots').innerHTML = TUT.map(() => '<i></i>').join('');
    $('tut').classList.remove('hidden', 'done', 'ok');
    $('tutSkip').onclick = () => { Sfx.click(); endTutorial(); };
    renderTut();
  }
  function renderTut() {
    const touch = document.body.classList.contains('touch');
    const step = TUT[Math.min(tutIdx, TUT.length - 1)];
    $('tutVis').innerHTML = touch ? (step.touchKey ? step.touchKey() : `<span class="tut-btn">${Icons.svg(step.icon)}</span>`) : step.key();
    $('tutText').textContent = step.label;
    $('tutCount').textContent = '';
    $('tutDots').querySelectorAll('i').forEach((d, i) => { d.className = i < tutIdx ? 'on' : i === tutIdx ? 'cur' : ''; });
    document.querySelectorAll('.tut-focus').forEach(el => el.classList.remove('tut-focus'));
    if (touch && step.focus) document.querySelectorAll(step.focus).forEach(el => el.classList.add('tut-focus'));
  }
  function tutTick() {
    const run = Game.run;
    if (!run || !run.tut) return;
    const now = performance.now(), dt = (now - tutLast) / 1000; tutLast = now;
    if (tutWait > 0) { tutWait -= dt; if (tutWait <= 0) { $('tut').classList.remove('ok'); renderTut(); } return; }
    const step = TUT[tutIdx];
    if (!step) return;
    if (step.count) $('tutCount').textContent = step.count(run.tut);
    if (step.done(run.tut, dt)) {
      tutIdx++; Sfx.pickup();
      $('tut').classList.add('ok');
      $('tutDots').querySelectorAll('i').forEach((d, i) => { if (i < tutIdx) d.className = 'on'; });
      if (tutIdx >= TUT.length) {
        document.querySelectorAll('.tut-focus').forEach(el => el.classList.remove('tut-focus'));
        $('tut').classList.add('done');
        $('tutVis').innerHTML = `<span class="tut-btn go">${Icons.svg('check')}</span>`;
        $('tutText').textContent = 'READY! FIRST BATTLE';
        $('tutCount').textContent = '';
        setTimeout(endTutorial, 1300);
        return;
      }
      tutWait = 0.55;
    }
  }
  function endTutorial() {
    if (lastStart && lastStart.mode !== 'tutorial') return;
    $('tut').classList.add('hidden');
    document.querySelectorAll('.tut-focus').forEach(el => el.classList.remove('tut-focus'));
    Save.data.tutorialDone = true; Save.data.seenHelp = true; Save.save();
    Game.quit();
    const [r, s] = Save.nextStage();
    startStage(r, s);
  }

  function relaunch() { if (!lastStart) return; if (lastStart.mode === 'map') { startMap(lastStart.map, lastStart.draft); return; } if (lastStart.mode === 'duel') { startDuel(lastStart.rival); return; } if (lastStart.mode === 'event') { lastStart.ny ? startRush() : startWinter(lastStart.i); return; } lastStart.mode === 'stage' ? startStage(lastStart.r, lastStart.s) : lastStart.mode === 'tutorial' ? startTutorial() : lastStart.mode === 'test' ? startTesting() : startEndless(); }

  // Testing ground: the tutorial island with a dummy that respawns; no waves, no rewards
  function startTesting() {
    lastStart = { mode: 'test' };
    closeModal(); show(null);
    Game.start({ mode: 'test' });
    hudCache = {};
    buildHud();
    setChip('wind', 'TESTING');
    $('waveDots').innerHTML = ''; $('chipSub').textContent = 'TRY YOUR ELEMENTS';
    $('tut').classList.add('hidden');
  }

  function fadeEmblem(e, el) {
    clearTimeout(e._fade);
    e.classList.add('em-out');
    e._fade = setTimeout(() => { e.style.setProperty('--c', colorOf(el)); e.innerHTML = elementIcon(el); e.classList.remove('em-out'); }, 160);
  }
  function setChip(el, title) {
    const e = $('chipEmblem');
    e.style.setProperty('--c', colorOf(el));
    e.innerHTML = elementIcon(el);
    $('chipTitle').textContent = title;
  }

  /* --------------------------------------------------------------- HUD */
  function buildHud() {
    $('modTag').classList.toggle('hidden', !Game.modded());
    const h = Game.hud();
    const dock = $('dock');
    dock.innerHTML = h.loadout.map((id, i) => `<div class="dock-slot" data-i="${i}">${hex(id)}<kbd>${i + 1}</kbd></div>`).join('');
    dock.querySelectorAll('.dock-slot').forEach(d => d.addEventListener('pointerdown', e => {
      e.stopPropagation(); e.preventDefault();
      if (Game.selectSlot(+d.dataset.i)) Sfx.click();
    }));
    dock.classList.toggle('hidden', h.loadout.length < 2);
    refreshAbilities(h);
  }

  function refreshAbilities(h) {
    const el = ELEMENT_BY_ID[h.el];
    $('dock').querySelectorAll('.dock-slot').forEach(d => d.classList.toggle('on', +d.dataset.i === h.elIdx));
    const orbs = [document.querySelector('.orb-main'), document.querySelector('.orb-p1'), document.querySelector('.orb-p2')];
    orbs.forEach((b, i) => {
      b.style.setProperty('--c', el.color);
      b.querySelector('.orb-icon').style.setProperty('--d', el.deep);
      b.querySelector('.orb-icon').innerHTML = Icons.svg(h.moves[i].mv.icon);
      b.title = h.moves[i].mv.name;
    });
    // desktop skill bar: the two element powers with name and hotkey
    document.querySelectorAll('.skill').forEach(sk => {
      const mv = h.moves[+sk.dataset.i].mv;
      sk.style.setProperty('--c', el.color);
      sk.style.setProperty('--d', el.deep);
      sk.querySelector('.sk-icon').innerHTML = Icons.svg(mv.icon);
      sk.querySelector('.sk-name').textContent = mv.name.toUpperCase();
    });
  }

  let tickOrbs = null;
  function tick() {
    if (current !== null) return;
    const h = Game.hud();
    if (!h) return;
    if (Game.mode === 'tutorial') tutTick();
    else if (!$('tut').classList.contains('hidden')) $('tut').classList.add('hidden');
    const set = (k, v, fn) => { if (hudCache[k] !== v) { hudCache[k] = v; fn(v); } };
    set('el', h.el + h.elIdx, () => refreshAbilities(h));
    const orbs = tickOrbs || (tickOrbs = [document.querySelector('.orb-main'), document.querySelector('.orb-p1'), document.querySelector('.orb-p2')]);
    h.moves.forEach((m, i) => {
      const p = m.left > 0 ? Math.round(m.left / m.full * 50) / 50 : 0;
      const num = i > 0 && m.left > 0.95 ? Math.ceil(m.left) : '';
      set('cd' + i, p + ':' + num, () => {
        orbs[i].style.setProperty('--p', p);
        orbs[i].classList.toggle('cooling', p > 0);
        orbs[i].querySelector('.cd-num').textContent = num;
        if (p === 0 && i > 0 && hudCache['was' + i]) { orbs[i].classList.remove('ready-flash'); void orbs[i].offsetWidth; orbs[i].classList.add('ready-flash'); }
        const sk = i > 0 && document.querySelector(`.skill[data-i="${i}"]`);
        if (sk) {
          sk.style.setProperty('--p', p);
          sk.classList.toggle('cooling', p > 0);
          if (p === 0 && hudCache['was' + i]) { sk.classList.remove('ready-flash'); void sk.offsetWidth; sk.classList.add('ready-flash'); }
        }
        hudCache['was' + i] = p > 0;
      });
    });
    h.moves.forEach((m, i) => {
      if (!i) return;
      const t = m.left > 0.05 ? (m.left >= 1 ? Math.ceil(m.left) : m.left.toFixed(1)) : '';
      set('skt' + i, t, v => { document.querySelector(`.skill[data-i="${i}"] .sk-cd`).textContent = v; });
    });
    if (Game.mode === 'stage') {
      set('wave', h.wave + ':' + h.waves + ':' + h.left, () => {
        $('waveDots').innerHTML = Array.from({ length: h.waves }, (_, i) => `<i class="${i < h.wave || (i === h.wave && h.left === 0) ? 'done' : i === h.wave ? 'now' : ''}"></i>`).join('');
        $('chipSub').textContent = `${h.left} FOE${h.left === 1 ? '' : 'S'} REMAIN`;
      });
    } else if (Game.mode === 'endless') {
      set('endless', h.kills, k => { $('waveDots').innerHTML = ''; $('chipSub').textContent = `${k} DEFEATED · BEST ${Save.data.endlessBest}`; });
    }
    else if (Game.mode === 'event' && h.obj) {
      const o = h.obj;
      const txt = o.kind === 'gifts' ? `PRESENTS ${o.cur}/${o.max}`
        : o.kind === 'snowman' ? `SNOWMAN ${Math.ceil(o.hp * 100)}% · ${Math.floor(o.left / 60)}:${String(Math.ceil(o.left) % 60).padStart(2, '0')}`
        : o.kind === 'midnight' ? `${Math.floor(o.left / 60)}:${String(Math.ceil(o.left) % 60).padStart(2, '0')} · SCORE ${o.score}`
        : o.kind === 'tut' ? 'HOW-TO' : `${h.left} FOE${h.left === 1 ? '' : 'S'} REMAIN`;
      set('evobj', txt + ':' + h.wave + ':' + h.waves, () => {
        $('waveDots').innerHTML = (o.kind === 'brawl' || o.kind === 'boss') ? Array.from({ length: h.waves }, (_, i) => `<i class="${i < h.wave || (i === h.wave && h.left === 0) ? 'done' : i === h.wave ? 'now' : ''}"></i>`).join('') : '';
        $('chipSub').textContent = txt;
        $('stageChip').classList.toggle('wf-urgent', (o.kind === 'snowman' && o.hp < 0.3) || (o.kind === 'midnight' && o.left <= 10));
      });
    }
    const bb = $('bossBar');
    if (h.boss) {
      if (bb.classList.contains('hidden')) {
        bb.classList.remove('hidden');
        $('bossName').textContent = h.boss.name.toUpperCase();
        $('bossTitle').textContent = h.boss.title.toUpperCase();
        const em = $('bossEmblem'); em.style.setProperty('--c', colorOf(h.boss.el)); em.innerHTML = elementIcon(h.boss.el);
        hudCache.rivalEl = h.boss.el;
      }
      // Arena: the emblems show the opponent's equipped element and fade when it swaps
      if (Game.mode === 'duel') set('rivalEl', h.boss.el, el => { fadeEmblem($('chipEmblem'), el); fadeEmblem($('bossEmblem'), el); });
      set('boss', Math.round(h.boss.ratio * 300), () => { $('bossFill').style.width = h.boss.ratio * 100 + '%'; });
    } else if (!bb.classList.contains('hidden')) bb.classList.add('hidden');
  }

  function onCombo(n) {
    const c = $('combo');
    if (n < 3) { c.classList.add('hidden'); return; }
    c.classList.remove('hidden');
    // sit just under the stage chip, whatever its size on this screen
    const chip = $('stageChip');
    c.style.top = (chip.offsetTop + chip.offsetHeight + 6) + 'px';
    $('comboNum').textContent = n + '×';
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  }

  let bannerTimer = null;
  function banner(text, cls = '') {
    const b = $('banner');
    b.className = 'banner ' + cls;
    const span = $('bannerText');
    span.textContent = text;
    span.style.animation = 'none'; void span.offsetWidth; span.style.animation = '';
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.add('hidden'), 1850);
  }

  /* ------------------------------------------------------------- coach */
  function maybeCoach() {
    const c = $('coach');
    if (Save.data.seenHelp) { c.classList.add('hidden'); return; }
    const touch = document.body.classList.contains('touch');
    const steps = touch
      ? ['DRAG ON THE LEFT TO MOVE · TAP THE BIG ORB TO ATTACK', 'THE SMALL ORBS ARE YOUR ELEMENT POWERS', 'KNOCK FOES OFF THE ISLANDS · DON\'T FALL YOURSELF!']
      : ['A / D MOVE · SPACE JUMP · CLICK TO ATTACK', 'Q / E POWERS · 1 2 3 SWAP ELEMENT', 'KNOCK FOES OFF THE ISLANDS · DON\'T FALL YOURSELF!'];
    coachStep = 0;
    const next = () => {
      if (coachStep >= steps.length) { c.classList.add('hidden'); Save.data.seenHelp = true; Save.save(); return; }
      $('coachText').textContent = steps[coachStep++];
      c.classList.remove('hidden');
      setTimeout(next, 4800);
    };
    next();
  }

  /* ------------------------------------------------------------ toasts */
  function toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), 2700);
  }

  /* ----------------------------------------------------- touch controls */
  function bindTouch() {
    const joy = $('joy'), knob = $('joyKnob'), base = joy.querySelector('.joy-base');
    let jp = null, ox = 0, oy = 0, dropped = false;
    joy.addEventListener('pointerdown', e => {
      if (jp != null) return;
      e.preventDefault();
      jp = e.pointerId; ox = e.clientX; oy = e.clientY; dropped = false;
      const r = joy.getBoundingClientRect();
      for (const el of [base, knob]) { el.style.left = (ox - r.left) + 'px'; el.style.top = (oy - r.top) + 'px'; }
      joy.classList.add('on');
      try { joy.setPointerCapture(jp); } catch (err) { /* ignore */ }
    });
    joy.addEventListener('pointermove', e => {
      if (e.pointerId !== jp) return;
      const r = joy.getBoundingClientRect();
      let dx = e.clientX - ox, dy = e.clientY - oy;
      const max = base.offsetWidth * 0.45 || 54, l = Math.hypot(dx, dy);
      if (l > max) { dx = dx / l * max; dy = dy / l * max; }
      knob.style.left = (ox - r.left + dx) + 'px'; knob.style.top = (oy - r.top + dy) + 'px';
      Game.setJoy(Math.abs(dx) > max * 0.18 ? clamp(dx / (max * 0.78), -1, 1) : 0);
      // drop-through needs a deliberate, mostly vertical pull
      if (dy > max * 0.85 && Math.abs(dx) < max * 0.45 && !dropped) { dropped = true; Game.press('drop'); }
      if (dy < 20) dropped = false;
    });
    const end = e => { if (e.pointerId !== jp) return; jp = null; joy.classList.remove('on'); Game.setJoy(0); for (const el of [base, knob]) { el.style.left = ''; el.style.top = ''; } };
    joy.addEventListener('pointerup', end);
    joy.addEventListener('pointercancel', end);

    document.querySelectorAll('.orb').forEach(b => {
      const act = b.dataset.act;
      let pid = null, sx = 0, sy = 0;
      b.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        Sfx.ensure();
        pid = e.pointerId; sx = e.clientX; sy = e.clientY;
        try { b.setPointerCapture(pid); } catch (err) { /* ignore */ }
        if (act !== 'p1' && act !== 'p2') Game.press(act);
      });
      b.addEventListener('pointermove', e => {
        if (e.pointerId !== pid || act === 'jump') return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.hypot(dx, dy) > 22) Game.setDirAim(Math.atan2(dy, dx));
      });
      const up = e => {
        if (e.pointerId !== pid) return;
        pid = null;
        if (act === 'p1' || act === 'p2') Game.press(act);
        Game.release(act);
        setTimeout(() => Game.setDirAim(null), 60);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    });
  }

  /* -------------------------------------------------------------- init */
  function init() {
    // no interstitials while someone is still learning the game (first three stages)
    Icons.hydrate();
    applyUiScale();
    loadKeyLayout();
    if (matchMedia('(pointer: coarse)').matches || /mobile|tablet/.test(Platform.device())) document.body.classList.add('touch');
    $('btnPlay').onclick = () => { Sfx.ensure(); Sfx.click(); if (!Save.data.tutorialDone) { startTutorial(); return; } const [r, s] = Save.nextStage(); Platform.maybeMidgame(() => startStage(r, s)); };
    $('btnEndless').onclick = () => { Sfx.ensure(); Sfx.click(); Platform.maybeMidgame(() => startEndless()); };
    $('btnArena').onclick = () => { Sfx.ensure(); Sfx.click(); openArena(); };
    document.querySelectorAll('[data-hub]').forEach(b => b.onclick = () => { Sfx.ensure(); Sfx.click(); openHub(b.dataset.hub); });
    document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => {
      Sfx.ensure(); Sfx.click();
      const k = b.dataset.open;
      if (k === 'settings') openSettings(false);
      else if (k === 'loadout') openLoadout();
      else if (k === 'stages') openMap();
      else if (k === 'codex') { codexSel = Save.loadout()[0]; openCodex(); }
      else if (k === 'forge') { returnTo = 'home'; openForge(); }
    });
    document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => {
      Sfx.click();
      if (b.closest('#hub') && hubTab === 'event' && sparkOpen()) { spark.open = false; renderHub(); return; }   // from the event's shop, back to the event
      if (b.closest('#forge') && returnTo === 'map') { returnTo = 'home'; openMap(Game.realmIdx); return; }
      if (b.closest('#map') && !Meta.newYearLive()) Game.idleScene(Game.realmIdx); else homeScene();
      show('home');
    });
    $('btnPause').addEventListener('pointerdown', e => { e.stopPropagation(); Sfx.click(); openPause(); });
    $('modal').addEventListener('pointerdown', e => e.stopPropagation());
    $('btnRotateOk').onclick = () => { Sfx.click(); $('rotate').classList.add('hidden'); syncBanner(); };
    $('rotate').onclick = e => { if (e.target === $('rotate')) $('btnRotateOk').click(); };
    bindTouch();

    Game.hooks.onEnd = res => showResult(res);
    // arena countdown: 3 · 2 · 1 · FIGHT, each slammed in over the frozen arena
    let countTimer = 0;
    Game.hooks.onCount = n => {
      const c = $('count'), t = $('countText');
      if (n === 3) { $('banner').classList.add('hidden'); clearTimeout(bannerTimer); }
      t.textContent = n > 0 ? n : 'FIGHT!';
      c.className = 'count' + (n > 0 ? '' : ' go');
      t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
      centreRing(t);
      clearTimeout(countTimer);
      countTimer = setTimeout(() => c.classList.add('hidden'), n > 0 ? 760 : 950);
    };
    // the ring sits on the glyphs' ink, not the text box (side bearings and line metrics shift it)
    const ringCtx = document.createElement('canvas').getContext('2d');
    function centreRing(t) {
      const cs = getComputedStyle(t), fs = parseFloat(cs.fontSize), ls = parseFloat(cs.letterSpacing) || 0;
      ringCtx.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
      const m = ringCtx.measureText(t.textContent);
      const boxW = t.offsetWidth, boxH = t.offsetHeight;
      const textW = m.width + ls * t.textContent.length;
      const startX = (boxW - textW) / 2;
      const inkCx = startX + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
      const fa = m.fontBoundingBoxAscent || fs * 0.935, fd = m.fontBoundingBoxDescent || fs * 0.25;
      const base = (boxH - (fa + fd)) / 2 + fa;
      const inkCy = base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      t.style.setProperty('--rx', (inkCx - boxW / 2).toFixed(1) + 'px');
      t.style.setProperty('--ry', (inkCy - boxH / 2).toFixed(1) + 'px');
    }
    Game.hooks.onRound = r => {
      $('chipSub').textContent = roundText(r);
      if (r.over) banner(r.won ? 'ROUND WON' : 'ROUND LOST', r.won ? '' : 'boss');
      else { hudCache = {}; buildHud(); banner(r.n === 3 ? 'FINAL ROUND' : `ROUND ${r.n}`); }
    };
    Game.hooks.onCombo = n => { onCombo(n); if (Game.mode === 'stage' || Game.mode === 'endless' || Game.mode === 'duel' || Game.mode === 'event') Meta.track('combo', n); };
    Game.hooks.onRhythm = (mv, o = {}) => Rhythm.start(mv, pct => Game.endRhythm(pct, o.owner), o);
    Game.hooks.onBoss = e => banner(((e.ai.boss && e.ai.boss.name) || 'BOSS').toUpperCase(), 'boss');
    Game.hooks.onToast = (t, big) => (big ? banner(t.toUpperCase()) : toast(t.toUpperCase()));
    Game.hooks.onWave = (i, n, boss) => { if (!boss && (Game.mode === 'stage' || Game.mode === 'event') && i > 0) banner(i === n - 1 ? 'FINAL WAVE' : `WAVE ${i + 1}`); };
    Game.hooks.onKill = (e, ringout) => {
      const m = Game.mode;
      if (ringout && m !== 'duel') toast('RING OUT! +2');
      if (m !== 'stage' && m !== 'endless' && m !== 'duel' && m !== 'event') return;   // training and testing never count
      Meta.track('kills');
      if (ringout) Meta.track('ringouts');
      if (m === 'endless') Meta.track('endlessKills');
      const h = Game.hud(); if (h) Meta.track('elKills', 1, { el: h.el });
    };
    Game.hooks.onEventCard = (key, go) => eventCard(key, go);
    Game.hooks.onGift = () => Meta.track('gifts');
    Game.hooks.onEventKill = () => Meta.track(lastStart && lastStart.ny ? 'nyKills' : 'evKills');
    Game.hooks.onItemUsed = () => {};
    Meta.onNotify(text => toast(text));

    Platform.onAuth(() => { Save.load(); applySettings(); if (current === 'home') refreshHome(); });
    // switching mods on or off (or adding, removing, toggling one) shows everywhere straight away
    Mods.onChange = () => {
      if (!ELEMENT_BY_ID[codexSel]) codexSel = Save.loadout()[0];
      if (current === 'home') refreshHome();
      if (current === 'codex' && shopTab === 'elements') renderCodex();
    };

    applySettings();
    homeScene();
    show('home');
    // a new player goes straight into the tutorial once loading has stopped (main.js calls
    // loadingStop before UI.init), and gameplayStart is sent as the tutorial starts
    if (!Save.data.tutorialDone) startTutorial();
    document.body.classList.add('ui-ready');   // starts the title's CSS slam-in together with TitleFx
    TitleFx.init();
    checkRotate();
    // the first midgame ad waits until a new player has found their feet
    Platform.setMidgameGate(() => Object.keys(Save.data.stars).length >= 3 || Save.data.stats.kills >= 60);
    Platform.onBannerRest(syncBanner);
    // still pictures on the open page are painted once too: paint them again after a graphics reset
    Redraw.on(() => { if (document.body.classList.contains('previewing')) return; if (current === 'codex') setShopTab(shopTab); else if (current === 'hub') renderHub(); else if (current === 'map') renderMap(); });
    // cinematics and the map maker cover the whole window: no banner under them
    new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes, ...m.removedNodes].some(n => n.id === 'cine' || (n.classList && n.classList.contains('mm'))))) { overlayOpen = !!document.querySelector('#cine, .mm'); syncBanner(); } }).observe(document.body, { childList: true });
  }

  // menus and HUD scale up on large screens (1280x760 is the design size)
  function applyUiScale() {
    const k = clamp(Math.min(innerWidth / 1280, innerHeight / 760), 1, 1.75);
    document.documentElement.style.setProperty('--ui', k.toFixed(3));
    homeShift();
    syncBanner();
  }

  // the home menu is a column on the left, so frame the arena in the space to its right
  function homeShift() {
    const panel = document.querySelector('.home-panel');
    const w = current === 'home' && innerWidth > 600 && !document.body.classList.contains('portrait') ? panel.getBoundingClientRect().width : 0;
    Game.setShift(w * 0.5);
  }

  // patch notes: a cinematic title, then every update as a card on a timeline, newest first
  const CL_TAGS = { elements: 'NEW ELEMENTS', event: 'EVENT', arena: 'ARENA', ui: 'INTERFACE', combat: 'COMBAT', shop: 'SHOP', mods: 'MODS', launch: 'LAUNCH' };
  // a small dot on the menu's settings button until the latest patch notes have been read
  function markNewNotes() { document.querySelectorAll('[data-open="settings"]').forEach(b => b.classList.toggle('has-new', Save.data.seenLog !== CHANGELOG_LATEST)); }
  function openChangelog(fromPause) {
    const fresh = Save.data.seenLog !== CHANGELOG_LATEST;
    const day = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase(); };
    modal(`
      <header class="cl-head">
        <span class="cl-kicker">ELEMENT RAG · PATCH NOTES</span>
        <h2 class="cl-title"><span>WHAT'S NEW</span></h2>
        <span class="cl-ver">VERSION ${CHANGELOG_LATEST}</span>
      </header>
      <div class="cl-list">
        ${CHANGELOG.map((u, i) => `<article class="cl-card${i === 0 ? ' latest' : ''}${u.major ? ' major' : ''}" style="--i:${Math.min(i, 8)}">
          <div class="cl-meta"><span class="cl-v">v${u.v}</span><span class="cl-date">${day(u.date)}</span>${i === 0 && fresh ? '<span class="cl-badge">NEW</span>' : i === 0 ? '<span class="cl-badge cur">CURRENT</span>' : ''}</div>
          <h3>${u.title.toUpperCase()}<small>${CL_TAGS[u.tag] || ''}</small></h3>
          ${u.major ? '<span class="cl-big">BIG UPDATE</span>' : ''}
          ${u.groups ? u.groups.map(g => `<h4 class="cl-sub">${g.h.toUpperCase()}</h4><ul>${g.items.map(t => `<li>${t}</li>`).join('')}</ul>`).join('') : `<ul>${u.items.map(t => `<li>${t}</li>`).join('')}</ul>`}
        </article>`).join('')}
      </div>
      <div class="actions"><button class="btn primary" id="clBack"><b>BACK</b></button></div>`, s => {
      s.querySelector('#clBack').onclick = () => { Sfx.click(); openSettings(fromPause); };
    }, 'changelog wide');
    if (fresh) { Save.data.seenLog = CHANGELOG_LATEST; Save.save(); }
    markNewNotes();
  }

  function openPrivacy(fromPause) {
    modal(`
      <h2>PRIVACY &amp; TERMS</h2>
      <div class="legal">
        <p>Element Rag saves your progress (stars, gems, unlocked elements, upgrades and settings) so you can continue later. On CrazyGames it is stored with the CrazyGames SDK, linked to your CrazyGames account if you are logged in; elsewhere it stays in this browser.</p>
        <p>Quests, events and Arena trophies are part of that same save. There is no chat, and nothing about you is shown to other players.</p>
        <p>If the CrazyGames leaderboard is active and you are logged in, your Arena trophy count (one number) is sent to it and shown with your CrazyGames username. Nothing else is sent.</p>
        <p>On CrazyGames the game shows ads served by CrazyGames: a short ad now and then before a match or stage, optional ads you can choose to watch for a bonus, and a banner on the menus and result screens. The game itself does not ask for or collect any other personal information and has no purchases.</p>
        <p>Playing on CrazyGames is covered by the CrazyGames <a href="https://www.crazygames.com/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a> and <a href="https://www.crazygames.com/terms-and-conditions" target="_blank" rel="noopener">Terms and Conditions</a>.</p>
      </div>
      <div class="actions"><button class="btn primary" id="prBack"><b>BACK</b></button></div>`, s => {
      s.querySelector('#prBack').onclick = () => { Sfx.click(); openSettings(fromPause); };
    });
  }

  // the main menu's backdrop: the New Year night city all January, the first realm otherwise
  function homeScene() { Game.idleScene(Meta.newYearLive() ? NEWYEAR_REALM : 0); }
  function toMenu() { Sfx.click(); closeModal(); Game.quit(); homeScene(); show('home'); }
  function toWinterMap() { Sfx.click(); closeModal(); Game.quit(); mapMode = Meta.winterLive() ? 'event' : 'chapters'; openMap(); if (mapMode === 'event') Game.idleScene(WINTER_REALM); }
  function showWinterResult(res, tiles, reward, adRow, offers, bindAds) {
    const i = res.evI, w = WINTER_STAGES[i], M = WINTER_MODES[w.mode];
    const hasNext = i + 1 < WINTER_COUNT;
    if (res.won) {
      if (!res.modded) { Meta.track('evStages'); if (w.mode === 'snowman') Meta.track('snowman'); }
      const hat = res.hat ? HAT_BY_ID[res.hat] : null;
      modal(`
        <h2 class="win">${res.tutorial ? 'READY FOR WINTERFEST!' : w.mode === 'boss' ? (i === WINTER_COUNT - 1 ? 'WINTERFEST SAVED!' : 'BOSS DEFEATED!') : 'STAGE CLEARED!'}</h2>
        <div class="result-content">
          <div class="big-stars">${[1, 2, 3].map(k => `<span class="ic${k <= res.stars ? ' on' : ''}" data-icon="star"></span>`).join('')}</div>
          <p class="sub">WINTERFEST · ${winterLabel(i)} · ${M.name.toUpperCase()}</p>
          ${tiles}${reward}${adRow}
          ${hat ? `<div class="unlock wf-unlock" style="--c:#7fe0ff">${hatThumb(hat.id, 56)}<div><small>EXCLUSIVE HAT UNLOCKED</small><b>${hat.name.toUpperCase()}</b><p>Wear it from the Shop's Accessories tab.</p></div><button class="btn small primary" id="rWear"><b>WEAR IT</b></button></div>` : ''}
        </div>
        ${hasNext
          ? resultActions('<button class="btn" id="rMenu"><b>MENU</b></button><button class="btn" id="rRetry"><b>RETRY</b></button>', '<button class="btn primary" id="rNext"><b>NEXT</b></button>', offers)
          : resultActions('<button class="btn" id="rMenu"><b>MENU</b></button>', '<button class="btn primary" id="rRetry"><b>RETRY</b></button>', offers)}`, sh => {
        bindAds(sh); drawHatThumbs(sh);
        const afterBoss = w.mode === 'boss' && !res.tutorial;
        sh.querySelector('#rMenu').onclick = toWinterMap;
        sh.querySelector('#rRetry').onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startWinter(i)); };
        const nb = sh.querySelector('#rNext'); if (nb) nb.onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startWinter(i + 1)); };
        const wr = sh.querySelector('#rWear'); if (wr) wr.onclick = () => { Sfx.click(); Cosmetics.equip('hat', hat.id); wr.disabled = true; wr.querySelector('b').textContent = 'WORN'; };
      }, 'result');
    } else {
      modal(`
        <h2 class="lose">${res.reason === 'snowman' || (w.mode === 'snowman' && !res.won) ? 'THE SNOWMAN FELL' : 'DEFEATED'}</h2>
        <div class="result-content">
          <p class="sub">WINTERFEST · ${winterLabel(i)} · ${M.name.toUpperCase()}</p>
          ${tiles}${reward}${adRow}
          <p class="tip">${w.mode === 'snowman' ? 'Stand between the snowman and the Kramplings, and knock them off its island.' : w.mode === 'gifts' ? 'Presents glow and gold arrows point to the ones off screen. Kramplings sometimes drop them too.' : pick(TIPS)}</p>
        </div>
        ${resultActions('<button class="btn" id="rMenu"><b>MENU</b></button>', '<button class="btn primary" id="rRetry"><b>RETRY</b></button>', offers)}`, sh => {
        bindAds(sh);
        sh.querySelector('#rMenu').onclick = toWinterMap;
        sh.querySelector('#rRetry').onclick = () => { Sfx.click(); closeModal(); Platform.maybeMidgame(() => startWinter(i)); };
      }, 'result');
    }
  }

  // Portrait phones get their own layout (body.portrait). Landscape still gives the widest view of the
  // arena, so every time the phone comes into portrait (on load, and each time it's turned back from
  // sideways) a small card suggests turning sideways. It never blocks play: PLAY IN PORTRAIT closes it
  // until the next time the phone goes sideways and back.
  let rotateArmed = true;
  function checkRotate() {
    const portrait = window.innerHeight > window.innerWidth * 1.1 && document.body.classList.contains('touch');
    const was = document.body.classList.contains('portrait');
    document.body.classList.toggle('portrait', portrait);
    if (was !== portrait) { Game.resize(); homeShift(); }
    // the phone's real orientation where the browser reports it, so the on-screen keyboard
    // (which shortens the window) doesn't count as turning the phone
    const t = screen.orientation && screen.orientation.type;
    const sideways = t ? t.indexOf('landscape') === 0 : !portrait;
    if (!portrait) {
      if (sideways || !t) rotateArmed = true;
      $('rotate').classList.add('hidden');
    } else if (rotateArmed && !(t && sideways)) {
      rotateArmed = false;
      $('rotate').classList.remove('hidden');
    }
    syncBanner();
  }

  return {
    init, tick, show, openPause, resume, toast, checkRotate, applyUiScale, modalOpen, closeModal, startStage,
    get screen() { return current; },
    get covered() { return overlayOpen || (current !== null && current !== 'home' && !document.body.classList.contains('previewing')); },
  };
})();
