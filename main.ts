// Token Radar — the entrypoint. Node 22, standard library only.
//
// A run reads the sealed snapshot (a file, or a directory holding
// snapshot.json), scores every pre-token protocol with the radar-3 model in
// lib/model.ts, and lays out the hand-in under the output directory:
// board.json, data.js, a copy of dashboard/ and screenshots/, and dossier.json
// built by the vendored make.fun library. The same snapshot always produces
// the same bytes.
//
// Outside the grader's container, the output directory is MAKEFUN_OUTPUT_DIR:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// Where this file lives, so the dashboard and the screenshots can be found.
const rootDir = fileURLToPath(new URL('.', import.meta.url));

// The caps the gate holds the hand-in to.
const MAX_DOSSIER_TEXT = 65_536;
const SHOT_LIMIT = { max: 4, max_bytes: 524_288 };
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Stop the run with a message on stderr and the given exit code. */
function die(message: string, code: number): never {
  process.stderr.write(message + '\n');
  process.exit(code);
}

/** The value after `--name`, or after `--name=`, or the fallback when absent. */
function flag(name: string, fallback: string): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === `--${name}` && i + 1 < args.length) return args[i + 1]!;
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return fallback;
}

/**
 * Copy a directory's regular files into `dest`, skipping dotfiles. Returns the
 * names copied, in directory order.
 */
function copyDir(src: string, dest: string): string[] {
  if (!fs.existsSync(src)) return [];
  fs.mkdirSync(dest, { recursive: true });
  const names: string[] = [];
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    fs.copyFileSync(path.join(src, entry.name), path.join(dest, entry.name));
    names.push(entry.name);
  }
  return names;
}

function main(): void {
  const inputArg = flag('input', '/input');
  const snapshotPath = inputArg.endsWith('.json')
    ? inputArg
    : path.join(inputArg, 'snapshot.json');
  if (!fs.existsSync(snapshotPath)) {
    die(
      'token radar: no snapshot at ' + snapshotPath +
        ': pass --input <snapshot.json|directory> or mount the sealed /input',
      2,
    );
  }
  const outDir = flag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

  const snapshot = parseSnapshot(fs.readFileSync(snapshotPath, 'utf8'));
  const scored = buildRadar(snapshot);
  const issue = boardIssue(scored.board, snapshot);
  if (issue) {
    die('token radar: the model wrote a board the gate refuses: ' + issue, 1);
  }

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'board.json'),
    JSON.stringify({ rows: scored.board }) + '\n',
  );
  fs.writeFileSync(path.join(outDir, 'data.js'), dataScript(scored.radar));

  copyDir(path.join(rootDir, 'dashboard'), path.join(outDir, 'dashboard'));
  const shots = copyDir(path.join(rootDir, 'screenshots'), path.join(outDir, 'screenshots'));
  if (shots.length <= 2) {
    die(
      'token radar: screenshots/ holds ' + shots.length +
        ' image' + (shots.length === 1 ? '' : 's') +
        ': hand in 3, the board, a detail view and a filtered view',
      1,
    );
  }
  for (const shot of shots) {
    if (!SHOT_NAME.test(shot)) {
      die(
        'token radar: screenshots/' + shot +
          ': a name is letters, digits and . _ -, 1 to 128 characters',
        1,
      );
    }
  }

  // The dossier goes last: it is rebuilt from this /output and must match.
  fs.writeFileSync(
    path.join(outDir, 'dossier.json'),
    buildDossier(outDir, {
      text_max_bytes: MAX_DOSSIER_TEXT,
      screenshots: SHOT_LIMIT,
      dashboard: { max_files: 400, max_bytes: 4_194_304 },
    }),
  );

  const onWatchlist = scored.board.filter((row) => snapshot.watchlist.includes(row.slug)).length;
  const lines = [
    'token radar: ' + snapshot.protocols.length + ' protocols, ' +
      snapshot.watchlist.length + ' on the watchlist, ' + scored.board.length +
      ' rows scored (' + onWatchlist + ' watchlist, ' + scored.radar.early_size +
      ' early, ' + scored.radar.set_aside_size + ' pre-token set aside, ' +
      scored.radar.live_size + ' live set aside)',
    'token radar: market median market-cap-per-TVL x' + scored.radar.calibration.market_median +
      ', ' + scored.radar.calibration.multiples.filter((m) => m.category_median !== null).length +
      ' categories priced by their own median',
    'token radar: wrote ' + path.join(outDir, 'board.json') + ', ' +
      path.join(outDir, 'data.js') + ', ' + path.join(outDir, 'dashboard') +
      ' (3 files), ' + path.join(outDir, 'screenshots') + ' (' + shots.length +
      ' images) and ' + path.join(outDir, 'dossier.json'),
  ];
  process.stdout.write(lines.join('\n') + '\n');
}

main();
