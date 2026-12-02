// Fail-closed source/bundle and narration freshness checks for capture.
// Called by capture.mjs / capture.ts before the HTTP server or Chrome starts.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MANIFEST = 'build/.build-manifest.json';
const PAGES = ['index.html', 'sheet.html', 'castsheet.html', 'thumb.html', 'package.json', 'tsconfig.json'];
const OUTPUTS = ['main', 'sheet', 'castsheet', 'thumb'];
const MODE_BUNDLE = {
  check: 'main', cues: 'main', sheet: 'main', frames: 'main', video: 'main', preview: 'main',
  castsheet: 'castsheet', thumb: 'thumb', 'prop-reach': 'main',
};
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function sourceFiles(root) {
  const src = path.join(root, 'src');
  const files = [];
  const visit = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile() && /\.tsx?$/.test(entry.name)) files.push(full);
    }
  };
  visit(src);
  return files;
}

export function inputHashes(root) {
  const paths = new Set([
    ...sourceFiles(root).map((file) => path.relative(root, file)),
    ...PAGES,
  ]);
  const inputs = {};
  for (const rel of [...paths].sort()) {
    const file = path.join(root, rel);
    inputs[rel] = fs.existsSync(file) && fs.statSync(file).isFile()
      ? sha256(fs.readFileSync(file))
      : 'MISSING';
  }
  const fingerprint = sha256(Object.entries(inputs).map(([name, hash]) => `${name}\0${hash}\n`).join(''));
  return { inputs, fingerprint };
}

function outputHashes(root) {
  const outputs = {};
  for (const name of OUTPUTS) {
    const file = path.join(root, 'build', `${name}.js`);
    outputs[name] = fs.existsSync(file) && fs.statSync(file).isFile()
      ? sha256(fs.readFileSync(file))
      : 'MISSING';
  }
  return outputs;
}

export function writeBuildManifest(root) {
  const { inputs, fingerprint } = inputHashes(root);
  const outputs = outputHashes(root);
  const missing = Object.entries(outputs).filter(([, digest]) => digest === 'MISSING').map(([name]) => `build/${name}.js`);
  if (missing.length) throw new Error(`build manifest: missing build output(s): ${missing.join(', ')}`);
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(path.join(root, MANIFEST), `${JSON.stringify({ schema: 1, fingerprint, inputs, outputs }, null, 2)}\n`);
}

export function scriptLineHash(root) {
  const scriptPath = path.join(root, 'script.json');
  const linesPath = path.join(root, 'data', 'lines.json');
  if (!fs.existsSync(scriptPath)) throw new Error('STALE AUDIO: script.json is missing; restore the project script before capture.');
  if (!fs.existsSync(linesPath)) throw new Error('STALE AUDIO: data/lines.json is missing; run voice.py, then words.py, before capture.');
  let script, timing;
  try {
    script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
    timing = JSON.parse(fs.readFileSync(linesPath, 'utf8'));
  } catch (error) {
    throw new Error(`STALE AUDIO: cannot verify script/timing data (${error.message}); rerun voice.py and words.py.`);
  }
  const scriptLines = script?.lines;
  const timedLines = timing?.lines;
  if (!Array.isArray(scriptLines) || !Array.isArray(timedLines)
      || !scriptLines.length || scriptLines.some((line) => typeof line?.text !== 'string')
      || timedLines.some((line) => typeof line?.text !== 'string')) {
    throw new Error('STALE AUDIO: script.json or data/lines.json has no valid line text; rerun voice.py and words.py.');
  }
  return {
    script: sha256(JSON.stringify(scriptLines.map((line) => line.text))),
    timing: sha256(JSON.stringify(timedLines.map((line) => line.text))),
  };
}

export function verifyAudioFresh(root) {
  const { script, timing } = scriptLineHash(root);
  if (script !== timing) {
    throw new Error('STALE AUDIO: script.json changed after voice.py — rerun voice.py and words.py, then regenerate cues and mix.');
  }
}

function findBun() {
  const homeBun = path.join(os.homedir(), '.bun', 'bin', process.platform === 'win32' ? 'bun.exe' : 'bun');
  const candidates = [
    ...(process.env.PATH || '').split(path.delimiter).map((dir) => path.join(dir, process.platform === 'win32' ? 'bun.exe' : 'bun')),
    homeBun,
    '/opt/hatch-image/bin/bun',
  ].filter(Boolean);
  return candidates.find((candidate) => {
    try {
      return fs.statSync(candidate).isFile()
        && (process.platform === 'win32' || (fs.accessSync(candidate, fs.constants.X_OK), true));
    } catch { return false; }
  });
}

function manifestMatches(root, bundle) {
  const manifestPath = path.join(root, MANIFEST);
  if (!fs.existsSync(manifestPath)) return { ok: false, why: 'build/.build-manifest.json is missing' };
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); }
  catch (error) { return { ok: false, why: `build manifest is unreadable (${error.message})` }; }
  if (manifest?.schema !== 1 || !manifest.inputs || !manifest.outputs) return { ok: false, why: 'build manifest has an unsupported format' };
  const current = inputHashes(root);
  if (manifest.fingerprint !== current.fingerprint) return { ok: false, why: 'src/**/*.ts or a build page/config changed after the last build' };
  const actual = outputHashes(root)[bundle];
  if (!actual || actual === 'MISSING') return { ok: false, why: `build/${bundle}.js is missing` };
  if (manifest.outputs[bundle] !== actual) return { ok: false, why: `build/${bundle}.js changed since the build manifest was written` };
  return { ok: true };
}

function autobuildEnabled(noAutobuild) {
  if (noAutobuild) return false;
  const value = String(process.env.AUTO_BUILD ?? '1').trim().toLowerCase();
  return !['0', 'false', 'no', 'off'].includes(value);
}

export function ensureFreshBuild(root, mode, { noAutobuild = false } = {}) {
  const bundle = MODE_BUNDLE[mode];
  if (!bundle) return;
  const before = manifestMatches(root, bundle);
  if (before.ok) return;
  if (!autobuildEnabled(noAutobuild)) {
    throw new Error(`STALE BUILD: ${before.why}. Run "bun run build" or rerun capture without --no-autobuild / AUTO_BUILD=0.`);
  }
  const bun = findBun();
  if (!bun) throw new Error(`STALE BUILD: ${before.why}. Bun was not found; install Bun and run "bun run build". Capture refused to use the old bundle.`);
  console.log(`capture: stale build detected (${before.why}); rebuilding with ${bun}`);
  const build = spawnSync(bun, ['run', 'build'], { cwd: root, stdio: 'inherit', env: process.env });
  if (build.error) throw new Error(`STALE BUILD: automatic Bun build could not start (${build.error.message}); capture refused to use the old bundle.`);
  if (build.status !== 0) throw new Error(`STALE BUILD: automatic Bun build failed${build.status == null ? '' : ` (exit ${build.status})`}; capture refused to use the old bundle.`);
  // Enforce the same post-build contract even if a project overrides its build script.
  writeBuildManifest(root);
  const after = manifestMatches(root, bundle);
  if (!after.ok) throw new Error(`STALE BUILD: build completed but ${after.why}; capture refused to use the bundle.`);
  console.log(`capture: build fresh (${bundle})`);
}
