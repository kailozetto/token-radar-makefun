// Entry point for the token-radar-01 submission.
//
// The pipeline, in the order it runs:
//   1. locate the sealed snapshot and parse it (lib/model.ts owns the format),
//   2. fit the model and build the ranked board from it,
//   3. stop early if the board breaks a rule the gate enforces,
//   4. emit board.json and the dashboard's data.js into the output folder,
//   5. mirror dashboard/ and screenshots/ alongside them,
//   6. write dossier.json last of all, because it summarises the finished
//      output tree and the scorer regenerates it from that tree.
//
// Graders run this with the snapshot mounted at /input and results collected
// from /output. For a local run, point both ends somewhere else:
//   MAKEFUN_OUTPUT_DIR=./out node main.ts --input ../input/snapshot.json

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as url from 'node:url';

import { parseSnapshot, buildRadar, boardIssue, dataScript } from './lib/model.ts';
import { buildDossier as makeDossier } from './vendor/makefun-board.ts';

// Limits handed to the vendored dossier builder, taken from the gate's own
// description of the entry format. Breaching one makes the builder refuse.
const DOSSIER_LIMITS = {
  text_max_bytes: 65536,
  screenshots: { max: 4, max_bytes: 524288 },
  dashboard: { max_files: 400, max_bytes: 4194304 },
};

// Names the dossier accepts for screenshots: they start with a letter, a
// digit or an underscore, continue with those plus . _ -, and stay within
// 128 characters overall.
const SHOT_NAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Report a problem on stderr and stop the process with the given code. */
function die(code: number, message: string): never {
  process.stderr.write(`radar: ${message}\n`);
  process.exit(code);
}

/** Collect the `--flag value` and `--flag=value` options out of argv. */
function readOptions(argv: string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!;
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq > 2) {
      found.set(token.slice(2, eq), token.slice(eq + 1));
    } else if (i + 1 < argv.length) {
      found.set(token.slice(2), argv[i + 1]!);
      i += 1;
    }
  }
  return found;
}

/**
 * Mirror the plain files sitting directly inside `sourceDir` into
 * `targetDir`, creating the target when needed, and hand back the names
 * copied, in directory order. Dot-prefixed names and anything that is not
 * a regular file are left alone; a missing source yields an empty list.
 */
function mirrorFiles(sourceDir: string, targetDir: string): string[] {
  if (!fs.existsSync(sourceDir)) return [];
  fs.mkdirSync(targetDir, { recursive: true });
  const names: string[] = [];
  for (const entry of fs.readdirSync(sourceDir)) {
    if (entry.startsWith('.')) continue;
    const full = path.join(sourceDir, entry);
    if (!fs.statSync(full).isFile()) continue;
    fs.copyFileSync(full, path.join(targetDir, entry));
    names.push(entry);
  }
  return names;
}

function run(): void {
  const options = readOptions(process.argv.slice(2));

  const inputOption = options.get('input') ?? '/input';
  const snapshotPath = inputOption.endsWith('.json')
    ? inputOption
    : path.join(inputOption, 'snapshot.json');
  if (!fs.existsSync(snapshotPath)) {
    die(2, `no snapshot at ${snapshotPath}; pass --input <snapshot.json|dir> or mount the sealed /input`);
  }
  const outputDir = options.get('output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const repoDir = path.dirname(url.fileURLToPath(import.meta.url));

  const snap = parseSnapshot(fs.readFileSync(snapshotPath, 'utf8'));
  const built = buildRadar(snap);
  const problem = boardIssue(built.board, snap);
  if (problem !== null) {
    die(1, `the gate rejects this board: ${problem}`);
  }

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'board.json'), JSON.stringify({ rows: built.board }) + '\n');
  fs.writeFileSync(path.join(outputDir, 'data.js'), dataScript(built.radar));

  mirrorFiles(path.join(repoDir, 'dashboard'), path.join(outputDir, 'dashboard'));
  const shotNames = mirrorFiles(path.join(repoDir, 'screenshots'), path.join(outputDir, 'screenshots'));
  if (shotNames.length < 3) {
    die(1, `screenshots/ holds ${shotNames.length} image(s); the entry needs 3 (board, detail, filtered)`);
  }
  for (const name of shotNames) {
    if (!SHOT_NAME_PATTERN.test(name)) {
      die(1, `bad screenshot name "${name}"; use letters, digits and . _ -, 1-128 characters`);
    }
  }

  fs.writeFileSync(path.join(outputDir, 'dossier.json'), makeDossier(outputDir, DOSSIER_LIMITS));

  process.stdout.write(
    `radar: ${snap.protocols.length} protocols in, ${snap.watchlist.length} watchlisted, ${built.board.length} rows on the board (${built.radar.early_size} early, ${built.radar.live_size} live held back)\n` +
      `radar: output in ${outputDir}: board.json, data.js, dashboard/, screenshots/ (${shotNames.length} images), dossier.json\n`,
  );
}

run();
