// Driftbloom Isle — the entrypoint (Node 22+, standard library only).
//
// The game is this repository's game/ folder: plain static files a desktop browser loads offline
// (game/index.html and its ES modules, no library and no network request). This program hands it in:
// it copies game/ and screenshots/ from beside this file to /output, then writes /output/dossier.json,
// the summary the judge reads, with the vendored make.fun library.
//
//   node serve.ts                                   play it at http://localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts    write the hand-in outside the grader

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The mount itself is never removed (the platform hands it to us); only our own output is refreshed, so
// a second run writes the same bytes as the first even over a warm /output.
mkdirSync(out, { recursive: true });
const outGame = join(out, 'game');
const outShots = join(out, 'screenshots');
rmSync(outGame, { recursive: true, force: true });
rmSync(outShots, { recursive: true, force: true });
rmSync(join(out, 'dossier.json'), { force: true });

cpSync(join(here, 'game'), outGame, { recursive: true });
mkdirSync(outShots, { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), outShots, { recursive: true });
}

// The scorer's own caps (the kit's gate): only text_max_bytes shapes the bytes; the rest refuse an entry
// the scorer would refuse anyway (more than 4 screenshots or one over 256 KiB, more than 993 entries in
// game/ or 48 MiB of game files, a path under game/ over 1000 bytes).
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

console.log(`Driftbloom Isle handed in at ${out}`);
