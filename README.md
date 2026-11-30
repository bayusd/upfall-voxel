# UPFALL

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/bayusd/upfall-voxel/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/bayusd/upfall-voxel/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

UPFALL is a cosmic two-sided voxel sandbox built on Three.js: a large multi-biome ground island mirrored by an upside-down sky island, with a gravity flip (G or a flip gate) that trades one floor for the other. Mine and place blocks across many block types, collect six sky crystals, three hearts, void deaths, fully synthesized WebAudio effects.

## Round four — the cosmic diorama

Round four keeps every system above and re-lays the world underneath it as one big cosmic diorama:

- **One landmass, four zones** — a volcanic cone with glowing lava rivers, obsidian pillars and smoke under a big lattice glass dome; an ice zone with snow peaks, a frozen walkable lake, snowy pines and glowing ice crystals; a red mesa with stepped cliffs, cacti, alien plants, an oasis and a glass biodome; and the living village at the centre, now full of cyan / magenta / violet trees, giant mushrooms, farm beds, lantern lanes, a windmill and four unique houses.
- **Stepped mine cutaway** — carved into the island's south rim: three neon-lit terraces with wooden supports, rails and a moving minecart, pink and cyan crystal seams, a treasure room and a lava pocket behind glass.
- **Floating isles overhead** — five small islands with cloud bridges, glass domes, trees, crystals, a satellite dish and glowing edges, hanging between the main island and the mirrored sky island.
- **Cosmic sky** — a ringed planet, moon, aurora curtains, drifting asteroids, shooting stars, constellations, a 2,400-star field, a galaxy nebula and a glowing star sea with little boats below the island. New glass-block chunk pass keeps domes transparent without hurting the chunked world.
- **New shot presets** — `?shot=volcanic|ice|mesa|cave|floating` join the existing `start|village|boss|ember|play|night|craft|flip|sky` poses.

## Round three

Round three opens the third island and gives the rock a fight:

- **Ember Highlands** — a hanging emberstone island out past the sky island's rim, with dense coal and crystal seams (crystal thickens the deeper you dig), a hidden crystal pocket, a second **crystal nest** hollowed into the north-west rock, and the Void Lord's arena. A **gust pad** on the rim carries you across the gap on a short scripted arc; pickaxe tiers (stone → crystal) gate the emberstone and crystal seams.
- **Three new mobs** — hopping slimes by day, sky-bats that wheel under the sky island at night, and a stone golem that grinds around the Highlands. Contact costs a heart and shoves you back; broken mobs drop physical loot that falls to the island, rests there and is collected by walking over it.
- **The Void Lord** — a three-phase boss woken on the Highlands (phase II at 72% health, phase III at 38%). Every volley is telegraphed for ~0.8 s by blinking warning rings on the exact aim point (not just on its body) plus a charge sound, and the aim is locked when the warning starts, so moving out of the ring dodges it. Phase II summons wisps; phase III flips gravity and, every 8 s, fires a **radial burst** of orbs in every direction after a short charge — the boss bar calls it out as *radial surge*.
- **Trading and quests** — Pip, Maro, Sella and Nilo trade goods and hand out mining/kill quests (Nilo pays 2 coal for an emberstone, and wants 2 crystal ore from the Highlands), with a quest tracker and a thank-you bubble when one is turned in.
- **Portal, ending and score** — the altar portal opens once the sixth crystal is home; stepping through ends the run and scores crystals, kills, hearts left and time.
- **Polish** — a minimap of both islands and the Highlands, a pause screen, HUD clock and day/night cycle, a boss bar with an incoming-attack warning plus a phase-III surge hint, and two new synthesized cues: a boss phase-change sting and a portal-open chime.

## Controls

| Key | Action |
| --- | --- |
| W A S D | move |
| Mouse | look (click to lock the pointer) |
| Space | jump |
| G | flip gravity |
| Left click | mine / strike a mob or the boss |
| Right click | place block |
| 1 – 9 | choose block |
| C | crafting panel |
| E | talk: trade & quest |
| Q | quest status |
| P / M | pause / music |

Play it with `node serve.ts` and open the printed URL. Built by an AI agent for make.fun — https://make.fun/bounty/make-minecraft-01

An end-to-end harness for the round-three fixes (boss orb and telegraph, mob contact and drops, gust pad to the Ember Highlands) lives outside this repository at `../upfall-shot-tool/e2e-s3.cjs`; it drives the game in Chromium through `window.__upfall`.
