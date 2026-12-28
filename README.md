# Element Rag

A ragdoll brawler set on floating islands. Every fighter is an **active ragdoll**: a verlet skeleton held upright by muscle springs, so bodies wobble, flinch and get flung around. Big hits make them go limp and tumble, and they pick themselves back up once they land. Knock a foe off the islands for an instant **ring-out**, but careful: if you fall into the void yourself, the run is over.

You don't use a bow. You fight with **elements**: each one has a **main attack** (melee or ranged) plus **two element powers**. There are **31 elements**: 30 are unlocked with **gems** earned in battle, and **Glitch** is an event exclusive earned with event tokens. The campaign has **64 stages** across eight realms. Your loadout of up to three elements is saved. **Play** drops you straight into your next stage, and **Stage Select** lets you replay any cleared one. Change your loadout from the home screen, the map or the pause menu, and swap between the three mid-combo. There's also an **Endless** mode, an **Arena** (1v1 PvP with trophies), **daily quests**, weekly **events** and a **Ranks** page, plus a short, skippable tutorial on first launch.

It's pure HTML5 and vanilla JS, with no build step and no dependencies. All art is drawn procedurally and every sound is synthesized.

To play, serve the folder (for example `python3 -m http.server`) and open `index.html`.

## Elements

| Element | Main attack | Power 1 | Power 2 | Gems |
| --- | --- | --- | --- | --- |
| Gale (wind) | Gust Palm (melee, big knockback) | Updraft: launch up and fling foes | Cyclone: travelling tornado that drags foes | free |
| Ember (fire) | Fireball (ranged, burns) | Flame Dash | Fire Pillars: four flame pillars march forward along the ground | 60 |
| Tide (water) | Water Whip (long melee, soaks) | Tidal Wave: sweeps foes off edges | Bubble Shield | 90 |
| Stone (earth) | Stone Fist (heavy melee) | Boulder | Quake: ground slam / air plunge that stuns | 130 |
| Rime (frost) | Ice Shards (3 ranged shards, chill) | Frost Nova: freeze everything near | Ice Lance: pierces and shatters frozen foes | 170 |
| Storm (lightning) | Shock Bolt (instant ranged, chains) | Blink Strike: teleport + discharge | Thunderstorm: lightning on 4 foes | 220 |
| Thorn (nature) | Vine Lash (melee, roots, lifesteal) | Thorn Snare: rooting thorn patch | Bloom: heal and cleanse | 270 |
| Steel | Blade Arc (wide melee) | Magnetize: yanks nearby foes toward you | Saw Disc: piercing spinning blade | 320 |
| Venom | Venom Spit (ranged, poisons) | Toxic Cloud: lingering poison zone | Plague Swarm: five flies hunt separate foes | 380 |
| Void | Void Orb (homing ranged) | Rift: black hole that pulls foes and eats projectiles | Shadow Step: untouchable dash | 450 |
| Arcane | Star Bolts (2 homing bolts) | Orbiting Stars: three stars circle you and strike | Meteor Fall: meteors on marked foes | 520 |
| Radiance (light) | Radiant Blade (fast melee combo) | Sunbeam: channelled beam | Halo: a ring of light that returns to you | 600 |
| Crystal | Crystal Shot (ricochets off islands) | Prism Wall: reflects enemy shots | Geode Mines: proximity mines | 680 |
| Gravity | Gravity Hook (reels a foe in) | Anti-Grav Field: foes float helplessly | Collapse: slams airborne foes down, stuns the rest | 760 |
| Echo | Sonic Clap (widening wave through everything) | Resonance: tag foes, then stun them | Rewind: snap back 1.5s, even out of a fall | 840 |
| Dragon | Dragonfire (roaring flame burst) | Dragon Dive: leap and crash down in flame | Summon Dragon: a great golden dragon sweeps the arena | 1500 |
| Sand | Sand Blast (3 slowing grit shots) | Burrow: tunnel through the island untouchable, then erupt under foes | Quicksand: foes sink, then a geyser launches them | 110 |
| Smoke | Smoke Jab (fast melee) | Smoke Bomb: foes inside lose track of you and wander | Backstab: appear behind a foe for a critical hit | 290 |
| Spirit | Wisp (homing) | Spirit Link: chain 3 foes, damage to one is shared | Second Life: if you die or fall within 8s you come back with 35% health | 350 |
| Crimson | Crimson Lash (life-steal whip) | Transfusion: rip 15% health out of 3 foes into you | Blood Pact: spend health for +50% damage and life steal | 400 |
| Moon | Crescent Cut (melee) | Lunar Swap: trade places with a foe | Moon Phases: cycles New Moon (invisible), Half Moon (heal), Full Moon (burst) | 580 |
| Slime | Slime Ball (splits into two blobs, slows) | Bounce Pad: flings foes sky-high, you can bounce too | Engulf: traps a foe in a floating bubble | 360 |
| Shadow | Shadow Claw (drains) | Umbral Grasp: hands pin up to 3 foes | Nightmare: foes flee in terror | 620 |
| Midas | Gilded Fist (heavy melee) | Golden Touch: turns a foe to gold (+5 gems if defeated golden) | Coin Rain: coins pour over an area | 900 |
| Chrono | Clock Hand (melee, slows) | Haste: faster movement, cooldowns run 2x | Time Stop: nearby foes turn grey and store every hit for 1.9s, then take it all at once, +25% | 1150 |
| Rubber | Stretch Punch (an elastic arm that stretches 3x further, overshoots and snaps back) | Slingshot: fire yourself in an arc through foes | Bounce Back: half damage, attackers are flung away | 540 |
| Joker | Card Toss (hearts and diamonds hit double) | Roll the Dice: one of six random effects | Jackpot: a slot machine; two or three of a kind pay out | 777 |
| Puppet | Needles (every 3rd stitch pins a foe) | Puppet Strings: a foe fights for you for 5s | Strings Attached: knockback aimed at you goes to a tied foe | 1100 |
| Gadget | Nail Gun (hold for rapid fire) | Grapple: zip yourself to an island or foe | Jetpack: endless jumps, exhaust scorches foes below | 1300 |
| Glitch (event) | Bit Burst (skipping pixel shots; 3 hits of Corruption make a foe CRASH) | Cut & Paste: select a foe and paste it where you aim, even over the void | Fatal Error: error windows trap up to 4 foes, then crash and launch them | 600 tokens |
| Tempo | Sound Wave (piercing, staggers) | Grand Piano: drops a piano on your aim | Encore: time stops for a 15s four-lane rhythm game with tap and hold notes (keys 5 6 7 8 or tap; stray taps count against you); your hit rate becomes a sound blast on every foe | 2500 |

Each realm's warriors share an element. Hitting their weakness deals 160% damage and resisted hits deal 55%. The battle-prep screen marks which of your elements are **strong** against the stage. Elements combo (each element's combos are shown in the Elements menu): **Shatter** (Rime → Stone), **Overload** (Tide → Storm), **Wildfire** (Thorn → Ember), **Ignite** (Venom → Ember), **Firestorm** (Ember/Dragon → Gale), **Resonate** (Storm/Echo → Steel), **Starfall** (Gravity → Arcane), **Prismatic** (Crystal → Radiance), **Eclipse** (Radiance → Void), **Singularity** (Void → Gravity), **Inferno** (Ember → Dragon), **Thunderwing** (Storm/Echo → Dragon), plus **Mudslide** (Tide → Sand), **Harmony** (Echo/Gadget/Storm → Tempo), **Smokescreen** (Radiance/Arcane, or any confused foe → Smoke), **Haunt** (Moon/Sand/Rime → Spirit), **Bloodlust** (Thorn/Sand → Crimson), **Blood Moon** (Crimson/Venom → Moon), **Landslide** (Sand/Smoke → Stone), **Frostbite** (Rime → Crystal), **Sticky Situation** (Thorn/Sand → Slime), **Ambush** (Smoke/Shadow → Shadow), **Gold Rush** (Crystal/Radiance → Midas), **Paradox** (Echo/Gadget/Tempo → Chrono), **Overclock** (Storm/Echo/Tempo → Gadget), **Wild Card** (any foe with two effects → Joker), **Cut the Strings** (Thorn/Sand/Shadow → Puppet) and **Snapback** (airborne foes → Rubber). Every element is part of at least two combos, and each element has a **Preview** in the Elements menu that plays its whole kit. Crystal, Radiance and Void hits leave a short mark (glint, dazzle, drain) that their partner cashes in.

## Campaign and progression

- Verdant Vale also has **stage 0**: the tutorial the first time, then a **Testing** ground with a dummy that respawns, to try elements freely (no rewards).
- Ten realms with eight stages each: Verdant Vale, Ember Wastes, Tidal Reef, Frostpeak, Stormspire, Toxic Mire, The Void Rift, Crystal Caverns, Sunscorch Dunes and Radiant Citadel. Each realm has its own arena layouts, and some have moving islands. Stage 8 is a boss: Thornwarden, Cinder Tyrant, Tidecaller, Rimeheart, Storm Herald, Plaguebinder, The Starless Regent, The Shardmother, Dunemaw or Solaris Ascendant. Bosses use their element's full kit and summon reinforcements.
- Enemy types are Warriors, Casters (keep their distance and cast), Brutes (heavy, hard to knock away, carry a power) and Bosses. Hurt enemies fly further when hit.
- Stages have at most three waves; when a boss falls, its reinforcements fall with it. Stars come from the health you have left (3 stars also needs no falls). Gems come from kills, ring-outs, pickups and clears. They unlock new elements and buy permanent upgrades: Vitality, Might, Ward, Focus, Swiftness and Anchor.
- Every campaign stage has a fixed twist so neighbouring stages never play alike (boss stages and the first two stages are classic): Swarm (more, frailer foes), Elite (a big glowing brute), Gale Force (telegraphed gusts), Low Gravity, Drifting Isles, Frenzy (faster foes), Nightfall (only the area around you is lit) and Tight Quarters (narrower islands). Twists show as a badge on the stage card and are announced when the stage starts. There are 12 arena layouts.
- The Shop (formerly Elements) has four tabs: Elements, Items (one-run boosts bought with gems: Health Tonic, Power Charm, Lucky Clover, Swift Boots, Guardian Feather; arm up to two, used up when the next stage, Endless run or Winterfest stage starts, never in the Arena), Accessories (hats worn on your hero) and Colours (your hero's body colour). Winterfest exclusives can't be bought with gems.
- Winterfest runs every year from 1 to 31 December (UTC). Stages gets a WINTERFEST button for its 20-stage chapter with its own modes: Gift Rush (grab the presents while Kramplings keep coming; gold arrows point to off-screen presents), Snowman Defence (keep the snowman standing until the timer runs out; raiders go for it), Brawl, and bosses Gloomgrump (stage 10) and Frostbeard (stage 20). Campaign twists layer on top. Stages 5/10/15/20 award exclusive hats (Elf Cap, Reindeer Antlers, Frosty Top Hat, Festive Hat). Daily Winterfest quests pay Snowflakes for its token shop (Holly Red, Evergreen, Gingerbread and Frostbite colours, the Pom Beanie, gem caches). The first time a player ever plays it, stage 1 is a guided how-to (never again, even next year). Stars in the chapter carry over between years; Snowflakes reset each year. The Glitch event (November 2026) does not return.
- Arena seasons follow the calendar quarters (UTC; October-December 2026 is Season 1). When a season ends, trophies are halved, the season's best tier pays gems (40 Bronze up to 800 Legend), tier rewards can be earned again, and a season summary is shown on the next visit. The season and its countdown show in the Arena and on the Ranks tab.
- On CrazyGames, the profile chip opens the player's profile: avatar and name, current rank and season, best Arena rating (all-time peak trophies) with record, win rate and best streak, past seasons, and lifetime stats. It shows only the player's own data.
- During Winterfest about a third of regular foes (and many bosses) wear festive hats. Winterfest stars are kept separately and never count towards campaign stars.
- Falling into the void ends a stage. Ads (CrazyGames only, `ADS_ENABLED` in `js/platform.js`) are set for a Full Launch. Following the CrazyGames review, midgames are requested from the buttons that start play: Play, Endless, Arena FIGHT, picking a stage in Stages, and NEXT / RETRY / AGAIN on result screens. None is launched on its own (not at the end of a boss stage), there is no "preparing ad" screen, and the CrazyGames SDK applies its own limits. Rewarded ads are opt-in and use the same button as their alternative, marked with a video-camera icon. A result screen shows at most one offer, on the top row beside the main action (RETRY / NEXT / AGAIN), with the menu buttons on the row below. Offers: revive (offered at most once per 4 minutes), double gems, double the daily chest, gems from the main menu or when you are short (100, 70, 50, 40, 40 a day), +25 Sparks in the New Year shop (2 a day), and TRY ONCE on a locked element in the Elements shop (in the EQUIP button's place; the element leads your loadout for the next stage, Arena match or Endless run; one trial at a time, 5 a day; unlocking with gems is the non-ad alternative). Midgames are requested at every one of those breaks (never on MENU, SHOP or other navigation buttons); the SDK allows at most one every 3 minutes, and a new player sees none until three stages or 60 foes. Banners (`BANNERS_ENABLED`) show on menus and result screens only, one at a time, cleared at gameplay: a 728x90 or 320x50 strip that every screen keeps free (`syncBanner` in `js/ui.js`), or 300x250 beside a result card, refreshed about every 30 s. gameplayStart is only sent when a run actually starts (a new player's tutorial starts from Play, not after loading). Set `ADS_ENABLED = false` for a Basic Launch upload.
- **Endless** sends waves forever. Realms and arenas rotate every 10 kills, and an elder champion appears every 8th wave.

## Elements menu

The Elements screen and the loadout picker share one browser built for a long roster. It has a search box (it matches element and move names), filter chips with live counts (All, Owned, Locked, Event), a main-attack filter (Any, Melee, Ranged) and a Price / A-Z sort. Elements show as a dense grid of tiles that scrolls inside its own panel, so the details and DONE button never move. Each tile shows the element's slot number when equipped, a lock and price when locked, and a star when it's an event exclusive. In the picker, owned elements come first and locked ones sit under a divider.

## Arena, quests, events and ranks

- **Arena**: a best-of-three 1v1 duel (knock out or ring out the opponent). Pressing FIGHT goes straight into the match: no search and no waiting. The opponent is a computer fighter built like a player at your rank: a player-style name, rank-scaled upgrades, three elements it swaps between, and AI that plays better the higher the rank. Matches move trophies through seven tiers (Bronze to Legend), the first promotion to each tier pays gems, and leaving a match is a forfeit. Pausing a duel pauses it like any other mode. (Live matchmaking is kept on the `multiplayer` branch.)
- **Daily quests**: three per day, resetting at 00:00 UTC, paid in gems, plus a daily chest for claiming all three. Training and Testing don't count.
- **Events**: added by hand in `EVENTS` in `js/meta.js`. Each has an id, its exclusive element and start and end dates (UTC, about a month). The first is **System Error** (Glitch), from 2026-11-01 to 2026-12-01. The Event tab has three **daily event quests** (new each day at 00:00 UTC, 100-120 tokens in total), so the 600-token element takes several days. Event tokens come only from event quests; spare tokens buy gem caches. The element can only be unlocked while its event is live, and tokens expire when the event ends. With no live event, the Event tab shows an empty state and the home card is hidden.
- **Ranks**: your Arena rank card, a tier strip and personal records. A top-10 leaderboard appears only on CrazyGames and only with real entries from `Platform.fetchLeaderboard()`. The CrazyGames SDK documents score submission but no way to read entries, so the panel stays hidden until such a source exists. A small row in the bottom-right corner of the home screen shows the live event, quest progress and your rank, with a small dot in your theme colour when something can be claimed.

## Controls

| Desktop | Action |
| --- | --- |
| `A` / `D` (or arrows) | Move |
| `W` / `Space` | Jump (double jump in the air) |
| `S` | Drop through an island |
| Mouse + left click (or `J`) | Main attack toward the cursor |
| `Q` / right click (or `K`) | Power 1 |
| `E` / middle click (or `L`) | Power 2 |
| `1` `2` `3`, `Tab`, wheel | Swap element |
| `P` (or `Esc`) | Pause |

On touch screens, a floating joystick on the left handles movement (pull down to drop through). On the right, the attack, power and jump buttons sit in a thumb arc around a big attack button and scale with the screen. Attacks auto-aim at the nearest foe, or you can drag off a button to aim it yourself. On small screens the camera zooms in and follows you, and edge arrows point to foes off screen.

Key labels follow the player's keyboard layout (for example, AZERTY shows Z Q S D), and `P` pauses so `Esc` can stay free for leaving fullscreen.

## Project layout

```
index.html
css/style.css     UI: ink panels with cut corners, square element tiles, skill badges, touch orbs
js/util.js        math, seeded RNG, glow sprite cache
js/platform.js    CrazyGames SDK v3 wrapper: events, ads, banners, accounts, data
js/cosmetics.js   Shop catalogue: colours, hats (and how they're drawn), one-run items
js/winterfest.js  Winterfest: the yearly December event chapter (modes, stages, rewards)
js/titlefx.js     the animated title card on the home screen
js/audio.js       synthesized SFX + generative per-realm music
js/elements.js    element kits (moves as data), affinities, emblems
js/realms.js      realm themes, arenas, enemy archetypes, stages, endless waves
js/progress.js    save data, unlocks, loadout, upgrades
js/meta.js        Arena trophies and tiers, bots, daily quests, hand-scheduled events
js/ragdoll.js     Fighter: active ragdoll, poses, tumble/recover, hurtboxes
js/world.js       one-way floating islands (blocky tile pyramids), backdrop, weather
js/fx.js          particles, rings, arcs, beams, combat text
js/game.js        moves runtime, hits/knockback/ring-outs, enemy AI, waves, rendering
js/icons.js       UI and move icons
js/ui.js          home, stage select, element browser, forge, live hub, arena, pause, tutorial, HUD, touch
js/main.js        boot, loop, keyboard/mouse
assets/fonts/     Rubik (SIL Open Font License)
crazygames/       listing text (CRAZYGAMES_LISTING.md), 3 covers, 2 preview videos
```

The CrazyGames SDK v3 script is always included. Every call is guarded, so the game also runs offline or on other hosts, and progress falls back to `localStorage`. See `crazygames/CRAZYGAMES_LISTING.md` for the full list of SDK features used.

**Leaderboard:** CrazyGames leaderboards are invite-only. Once your game is invited, put the encryption key from the developer portal in `LEADERBOARD_KEY` in `js/platform.js`. First check the payload format against the [leaderboard docs](https://docs.crazygames.com/sdk/leaderboards/). The game then submits Arena trophies (one number, logged-in players only) after each match. While the key is empty, nothing is sent.

**Live PvP:** the `multiplayer` branch keeps the matchmaking version (`Platform.findLiveMatch()` against your own backend, with an AI fallback). `main` always uses computer opponents.

## Credits

Font: [Rubik](https://fonts.google.com/specimen/Rubik) by Hubert and Fischer, under the SIL Open Font License 1.1.
