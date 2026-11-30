// UPFALL: a cosmic two-sided voxel sandbox in Three.js, our make-minecraft-01 entry. The game is
// this directory's game/ folder of plain static files, handed in as below and summarised in dossier.json.
//
// Round one built the rock: a procedurally generated ground island mirrored by an upside-down sky
// island, mining and placing across seven block types, six sky crystals, a gravity flip that trades
// one floor for the other, hearts, void deaths and synthesized WebAudio effects.
//
// Round two populated it: villagers who wander and chat, sky-sheep overhead, a day / night cycle and
// night wisps; round three added the Ember Highlands, slimes, bats, a stone golem, the three-phase
// Void Lord, trading and quests, the altar portal, the minimap and the ending score.
//
// Round four rewrites the world underneath every one of those systems: one large landmass split into
// a glass-domed volcanic zone, an ice zone with a frozen lake and pines, a red mesa with an oasis and
// biodome, a living cyan-and-magenta village, a stepped neon mine cutaway on the south rim and small
// floating isles overhead, all hanging in a cosmic sky with a ringed planet, aurora, asteroids,
// constellations, a star sea and little boats. Chunked meshing (only dirty chunks rebuild), gravity,
// mining, crafting, villagers, mobs, the boss and the portal all keep working in the new layout.
//
// The program (Node 22, standard library only) copies game/ and screenshots/ from beside this file to
// /output and writes /output/dossier.json, the summary the judge reads, with the vendored make.fun
// library. Everything the game loads is local: no library CDN, no network request, no eval.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);
