'use strict';
/* =========================================================================
   Patch notes shown from Settings → WHAT'S NEW. Newest first. Bump the top
   entry's `v` with each update: players who have not opened it yet see a
   NEW dot on the button (Save.data.seenLog holds the last version viewed).
   ========================================================================= */
const CHANGELOG = [
  { v: '3.2', date: '2027-01-01', title: 'New Year', tag: 'event', items: [
    'The <b>New Year</b> event runs every year from 1 to 31 January, and opens with a midnight countdown over a brand-new night city.',
    'New exclusive element, <b>Firework</b>: rockets that burst on impact, Lift Off to blast foes into the sky, and Midnight, a grand finale of twelve shells. Keep the <b>12 Resolutions</b> to unlock it for good.',
    'The <b>Spark Shop</b>: a full event shop with a live preview window. <b>Glitch is back</b>, Firework is on sale too, plus a daily deal, boosts and gems.',
    '<b>Midnight Rush</b>: survive 60 seconds under the clock tower. Ring outs score double, and so does everything in the last ten seconds.',
    'New <b>free gems</b> button on the main menu: watch an ad for gems, up to five times a day.',
    'Eleven New Year exclusives to wear: five colours and six hats. Collect everything in the Spark Shop to earn the Sparkler Halo.',
  ] },
  { v: '3.1', date: '2026-12-21', title: "Santa's Sleigh", tag: 'event', items: [
    'New Winterfest special quest, <b>Santa\'s Sleigh</b>, live 24-31 December: clear 3 Winterfest stages, ring out 20 foes and defeat 50 foes to unlock the exclusive <b>Santa</b> element for good.',
    'Santa locks foes in glass presents and puts them on the Naughty List, sends three sleighs racing across the map, and drops presents that hold damage, health, speed, jump and cooldown boosts. One in a hundred holds something bigger.',
    'Mods can now also be unlocked by watching 5 ads.',
    'Small text is bigger on every screen, and menus are easier to read in small windows.',
  ] },
  { v: '3.0', date: '2026-12-16', title: 'Make It Yours', tag: 'mods', major: true, groups: [
    { h: 'Mods', items: [
      'New <b>Mods</b> tab in the Shop. Build your own elements (colours, emblem and three moves you can retune), custom enemies that join the waves, and rule sets like low gravity or glass cannons.',
      'Turn mods on or off with one switch. Modded runs are just for fun: they earn no gems, stars, quest progress or trophies, and the Arena stays closed until mods are off.',
      'Mods are now a one-time unlock for 5,000 gems. Map layouts are checked for offensive shapes before they can be saved or installed.',
    ] },
    { h: 'Map Maker', items: [
      'A full <b>Map Maker</b> in Mods. Place and resize islands, make them bob, slide or orbit, then set your hero start and numbered enemy spawn points.',
      'Dress your map with 21 props (trees, lamps, torches, campfires, crystals and more), launch pads, healing springs and spike traps. Pick a theme, palette, weather and colour grade.',
      'Build your own waves: choose which foe, its element, how many, and which spawn point. Your own modded enemies can join any wave. Play maps from the Mods menu or the new <b>Modded Maps</b> button in Stages.',
    ] },
    { h: 'Make your own', items: [
      'Modded enemies get <b>traits</b>: armored, regenerating, explosive, splitter, blinker, vampiric, shielded, summoner, ghost, boss and more (up to three each).',
      '14 new <b>Workshop</b> main attacks to build elements from, like shurikens, a boomerang chakram, homing wisps, paper planes, a plasma orb and a cannonball.',
    ] },
    { h: 'Community', items: [
      'A <b>Community</b> tab with featured mods, and share codes so you can swap creations with friends. Every name and code is checked before it can be saved or installed.',
    ] },
  ] },
  { v: '2.4', date: '2026-12-15', title: 'Ink & Candy', tag: 'elements', items: [
    'Two new elements: <b>Candy</b> (gumball volleys, Sugar Rush, Sprinkle Storm) and <b>Ink</b> (splashing Ink Blots, Brush Stroke, confusing Ink Pools).',
    'Two new chapters: <b>11 Sugarcrest</b>, a pastel candyland ruled by Queen Gumdrop, and the finale <b>12 The Inkwell</b>, a night drawn in ink. The campaign now has 96 stages.',
    'New combo, <b>Smudge</b>: foes slowed by Ink or soaked by Tide take +50% from Candy.',
    'This patch notes screen, with every update so far.',
  ] },
  { v: '2.3', date: '2026-12-13', title: 'Gifts, Not Popups', tag: 'event', items: [
    'The daily gift now lives in the Quests tab instead of popping up when you log in. Collect it, or watch an ad for double.',
    'The Winterfest cinematic plays once, the first time you reach the menu during the event.',
    'Winterfest presents float at chest height, so walking into one grabs it.',
  ] },
  { v: '2.2', date: '2026-11-24', title: 'Fight Night', tag: 'arena', items: [
    'Arena matches open with a 3-2-1-FIGHT countdown. Nobody can attack during the intro any more.',
  ] },
  { v: '2.1', date: '2026-11-22', title: 'Pocket Edition', tag: 'ui', items: [
    'A new portrait layout for phones, with the live scene between the title and a thumb-reach menu.',
    'Redesigned end screens: the main action first and largest, optional rewards second.',
    'Result screens fit short desktop windows.',
  ] },
  { v: '2.0', date: '2026-11-18', title: 'Waves & Wonders', tag: 'combat', items: [
    'Cinematic attack effects across the roster, a Tide wave that really breaks and curls, a redesigned Prism Wall and Crimson\'s blood blade.',
    'A Winterfest intro cinematic, and a painted Winterfest night with its lit tree.',
    'Daily gift: missing a day never resets your progress.',
    'Floating islands sit higher, so there is room to fight beneath them.',
  ] },
  { v: '1.9', date: '2026-11-14', title: 'The Shop', tag: 'shop', items: [
    'The Shop opens: one-run items like the Focus Crystal, Swift Boots and Health Tonic, plus colours and hats.',
    'Revive once per run, and double gems on wins.',
    'The Radiant Citadel gets its painted castle and a living sand dune.',
    'No more melee stun-locks from foes; music plays on the menus.',
  ] },
  { v: '1.8', date: '2026-11-12', title: 'Winterfest', tag: 'event', items: [
    'The Winterfest event: its own chapter, festive foes and hats. Stages 11-20 open on December 15.',
    'Two new chapters: <b>9 Sunscorch Dunes</b> and <b>10 Radiant Citadel</b>.',
    'Ranked Arena seasons.',
  ] },
  { v: '1.7', date: '2026-11-11', title: 'First Impressions', tag: 'ui', items: [
    'An animated ELEMENT RAG title card.',
    'New players go straight into the tutorial.',
  ] },
  { v: '1.6', date: '2026-11-06', title: 'Full Launch', tag: 'elements', items: [
    'Try any locked element for one run by watching an ad.',
    'Square-pixel burn effects, and bosses no longer regenerate health.',
    'Campaign progress syncs with your CrazyGames account.',
  ] },
  { v: '1.5', date: '2026-11-01', title: 'Arena & Events', tag: 'arena', items: [
    'The Arena: best-of-three duels against player-like rivals, with trophies and a live top-10 leaderboard.',
    'Daily quests, monthly events and the event-exclusive <b>Glitch</b> element from the Error event.',
    'Slime\'s Bounce Pad redesigned.',
  ] },
  { v: '1.4', date: '2026-10-31', title: 'The Big Roster', tag: 'elements', items: [
    'Twenty new elements, including <b>Tempo</b> with its rhythm-game Encore, <b>Slime</b>, <b>Shadow</b>, <b>Midas</b> and <b>Chrono</b>.',
    'Chapter 8, <b>Crystal Caverns</b>.',
    'Every element now has its own combo partner.',
  ] },
  { v: '1.3', date: '2026-10-28', title: 'Element Rag', tag: 'ui', items: [
    'Elementfall becomes <b>Element Rag</b>, with a new minimalist look.',
    'The soundtrack, Weight of the Horizon.',
    'Upgrades: recovery, impact and scavenger.',
    'Tide\'s bubble volley, Thorn\'s vine swing and smoother combat animation.',
  ] },
  { v: '1.0', date: '2026-10-26', title: 'Launch', tag: 'launch', items: [
    'An elemental ragdoll brawler: a 56-stage campaign, Endless mode and a tutorial.',
    'Twelve elements to buy with gems, element combos and the legendary <b>Dragon</b>.',
    'Blocky floating islands across seven realms.',
  ] },
];
const CHANGELOG_LATEST = CHANGELOG[0].v;
