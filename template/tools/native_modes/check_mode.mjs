// check_mode.mjs — parity-complete native `check` for capture_native.mjs
// (CR-B1-04). Self-contained: spawn as a CLI, or import { runCheck }.
//
// The adapter's built-in check prints ONLY the binary's telemetry
// block (header + audit lines + `FILM TELEMETRY:` verdict) and its own
// CHECK OK/FAILED. Against template/tools/capture.mjs check, the
// following Chrome line classes were missing or divergent (verified
// in CR-B1-04-PARITY.md); this module closes each one skill-side,
// using the binary's `--film-telemetry --tables` output (which the
// adapter never requests) plus the project's own script.json:
//
//   1. `duration <d> s` line                — from the manifest.
//   2. Shot list lines (`S01  0.00 → 5.85  (5.85 s)  <note>`) —
//      reformatted from the tables' SHOT TABLE (at/end/dur exact).
//      SUBSTITUTION, labelled in the output: the trailing field is
//      the shot's set/atmo­sphere from the tables, because OP.shots()'
//      free-text `note` exists only page-side and is not in the film
//      data. Everything else in the line is identical in shape.
//   3. `captions:` list (`  s–e text`, time order) — reformatted
//      from the tables' CAPTION TABLE (window + text exact).
//   4. `CAST: a, b, …` line — from the tables' CAST LIST ids.
//   5. Caption-audit authored/estimate lines — CORRECTED. The binary
//      constructs every film caption with auto=true, so its
//      `CAPTION AUDIT: … 0/12 lines authored` + estimate-grade line
//      are artefacts on any project whose script.json authors caps
//      (Onoda: all 12 lines author `caps`). When script.json is
//      present, this module recomputes authored lines from
//      lines[].caps and replaces those two lines; without script.json
//      it passes the binary's lines through and says so.
//   6. CAP_CHECK semantics — Chrome defaults caption WIDTH/FIT to
//      WARN (verdict-neutral); only CAP_CHECK=strict folds them in.
//      The binary's film telemetry hard-codes strict (film.rs calls
//      print_caption_audit(&caps, true, …)), so its verdict counts
//      caption failures unconditionally. This module re-derives the
//      verdict from the binary's own FAILED counts: caption failures
//      count ONLY under CAP_CHECK=strict (the FAIL tag is downgraded
//      to WARN otherwise), exactly as in capture.mjs.
//   7. `renderer:` line — Chrome prints the WebGL renderer string.
//      There is no WebGL here; the module prints the native
//      equivalent (`renderer: native (TaleRender) · binary <path>`)
//      so the provenance slot in the output is never silently absent.
//   8. Per-shot post configuration lines (`post configuration …` +
//      one `post:` line per shot + a summary line) — NEW in P1a
//      (Seat 4, docs/POST-CONTRACTS.md §5; b2-20 P-PERF1 point 4).
//      Sourced from the staged scene files' `post` blocks, print
//      only: never feeds the verdict or the exit code.
//   9. Caption display-time (C2) line + strict fold — NEW in P2
//      (Seat 10; b2-15 S4): median display / % of chunks < 0.45 s /
//      count > 2.2 s, aggregated from the CAPTION TABLE windows the
//      binary already emits, judged against Gate 1's C2 bounds
//      (library/qa-gates.md). Violations fold into the verdict ONLY
//      under CAP_CHECK=strict, exactly like WIDTH/FIT; otherwise the
//      line prints with a WARN tag and the verdict is untouched.
//  10. Caption-zone collision gate (M3) line + strict fold — NEW in
//      P3 (Seat 8; b2-15 M3 + b4-32 S3): the binary's CAPTION ZONE
//      audit entries (a tracked face box intersecting the caption
//      zone, y 1340–1550, on a telemetry-sampled frame) are gated
//      when the entry's first sampled frame is caption-visible —
//      i.e. its time lies inside a CAPTION TABLE chunk window, the
//      same windows §9 aggregates. A gated entry FAILs the check
//      under CAP_CHECK=strict; outside strict it prints as a WARN
//      summary and the verdict is untouched. Entries whose first
//      sampled frame is NOT caption-visible stay advisory: the
//      telemetry reports only an entry's first time + sample count,
//      so no later frame of such an entry can be proven visible
//      from the data the check receives (see the M3 block below).
//
// Preserved exactly: the binary's audit line classes and formats
// (CANVAS OVERFLOW, EDGE TOUCH, CONTINUITY, CAPTION ZONE, SAFE AREA,
// FRAMING, COMPOSITION, CAPTION AUDIT/WIDTH/FIT) pass through
// byte-for-byte (except the §6 tag downgrade), in Chrome's print
// order; the final line is `CHECK OK` / `CHECK FAILED`.
//
// Exit codes: 0 = CHECK OK; 1 = CHECK FAILED or a prerequisite /
// film-data failure (adapter parity); 3 = the telemetry itself could
// not run (no verdict line — stale binary, unreadable data). The 3
// is NEW vs the adapter (which collapses it to 1) and is the binary's
// own EXIT-CODES-W02 code, surfaced instead of hidden; the lead may
// keep the adapter's 1 if strict adapter parity is preferred — the
// verdict line behaviour is identical either way.
// Env: TALERENDER_BIN, NATIVE_DIR, NATIVE_FILM_DIR, FPS, CAP_CHECK —
// as in capture_native.mjs.
import { spawnSync } from 'node:child_process';
import { eraHintMessage } from './era_hint.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const NATIVE_DIR = path.resolve(ROOT, process.env.NATIVE_DIR || 'native');
const STRICT = String(process.env.CAP_CHECK ?? '').trim().toLowerCase() === 'strict';
function fail(msg) { throw new Error(msg); }
function isExec(p) { try { return fs.statSync(p).isFile() && (fs.accessSync(p, fs.constants.X_OK), true); } catch { return false; } }

export function findBinary() {
  const env = process.env.TALERENDER_BIN;
  if (env) { if (isExec(env)) return { bin: env, via: 'TALERENDER_BIN' }; fail(`TALERENDER_BIN="${env}" is not an executable file`); }
  for (const [p, via] of [[path.join(NATIVE_DIR, 'talerender'), 'project native dir'], [path.join(os.homedir(), 'workspace', 'talerender', 'talerender'), 'TaleRender repo checkout']]) if (isExec(p)) return { bin: p, via };
  for (const d of String(process.env.PATH || '').split(path.delimiter)) { if (!d) continue; const p = path.join(d, 'talerender'); if (isExec(p)) return { bin: p, via: 'PATH' }; }
  fail('talerender binary not found (set TALERENDER_BIN)');
}
export function findFilmDir() {
  if (process.env.NATIVE_FILM_DIR) { const p = path.resolve(ROOT, process.env.NATIVE_FILM_DIR); if (fs.existsSync(path.join(p, 'onoda.json'))) return p; fail(`NATIVE_FILM_DIR="${p}" has no onoda.json`); }
  for (const p of [path.join(NATIVE_DIR, 'film'), NATIVE_DIR]) if (fs.existsSync(path.join(p, 'onoda.json'))) return p;
  fail('film data dir not found (no onoda.json)');
}
export function loadManifest() {
  for (const p of [path.join(NATIVE_DIR, 'film.json'), path.join(NATIVE_DIR, 'scenes', 'film', 'film.json')]) {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  fail('native film manifest not found');
}
// Authored-caption lines from script.json (lines[i].caps present =
// authored chunks; absent = auto-chunked, captions.ts:3-5).
export function authoredLines(root = ROOT) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(root, 'script.json'), 'utf8'));
    if (!Array.isArray(s.lines)) return null;
    const authored = new Set(), all = new Set();
    s.lines.forEach((l, i) => { all.add(i); if (typeof l.caps === 'string' && l.caps.trim()) authored.add(i); });
    return { authored, all };
  } catch { return null; }
}

// ---------------------------------------------------------------------
// Per-shot post configuration print (P1a Seat 4 — docs/POST-CONTRACTS.md
// §5; b2-20 P-PERF1 point 4: "`check` prints the per-shot post
// configuration, so an expensive shot is never silently on").
//
// PRINT ONLY. This block reads the staged scene files the film
// manifest names (native/<segment.scene>), extracts each file's
// `post` block (post.bokeh / post.bloom / post.grade — the native
// chain's per-shot post configuration, see POST-CONTRACTS.md §1.2),
// and formats it. It never writes, never feeds the verdict counts,
// and must never throw: any failure degrades to an honest
// "(scene file unavailable: …)" / "(none configured)" line so the
// CHECK verdict and exit code are exactly what they would be
// without this print. Fields staged in the file are printed
// verbatim; fields the file omits are the binary loader's defaults
// (scenefile.rs) and are NOT invented here.
// ---------------------------------------------------------------------
const POST_BLOCKS = [
  ['bokeh', ['focus', 'aperture', 'maxblur']],
  ['bloom', ['threshold', 'strength', 'radius']],
  ['grade', ['vignette', 'grain', 'warm', 'sat', 'exposure', 'time']],
];
function fmtPostVal(v) { return typeof v === 'number' || typeof v === 'boolean' ? String(v) : JSON.stringify(v); }
export function postConfigLines({ manifest, nativeDir = NATIVE_DIR } = {}) {
  const segs = manifest && Array.isArray(manifest.segments) ? manifest.segments : null;
  if (!segs || !segs.length) return ['post configuration: (no segments in the film manifest — no per-shot post configuration staged)'];
  const lines = ['post configuration (per shot, from staged scene data — print only, not a gate):'];
  let nPost = 0, nNone = 0, nUnavail = 0;
  for (const seg of segs) {
    let label = String((seg && seg.id) || '?');
    try {
      if (!seg || typeof seg.scene !== 'string' || !seg.scene) { lines.push(`  ${label.padEnd(5)} post: (scene file unavailable: manifest segment names no scene file)`); nUnavail++; continue; }
      let scene;
      try { scene = JSON.parse(fs.readFileSync(path.resolve(nativeDir, seg.scene), 'utf8')); }
      catch (e) { lines.push(`  ${label.padEnd(5)} post: (scene file unavailable: cannot read/parse ${seg.scene})`); nUnavail++; continue; }
      if (scene && scene.shot && typeof scene.shot.id === 'string' && scene.shot.id) label = scene.shot.id;
      const post = scene && typeof scene.post === 'object' && scene.post !== null ? scene.post : null;
      const present = post ? POST_BLOCKS.filter(([name]) => post[name] && typeof post[name] === 'object') : [];
      if (!present.length) { lines.push(`  ${label.padEnd(5)} post: (none configured)`); nNone++; continue; }
      nPost++;
      const parts = [];
      for (const [name, fields] of POST_BLOCKS) {
        const blk = post[name];
        if (!blk || typeof blk !== 'object') { parts.push(`${name}(absent)`); continue; }
        const keys = [...fields.filter((f) => f in blk), ...Object.keys(blk).filter((k) => !fields.includes(k)).sort()];
        parts.push(keys.length ? `${name}(${keys.map((k) => `${k}=${fmtPostVal(blk[k])}`).join(' ')})` : `${name}(no staged fields — loader defaults)`);
      }
      const extra = Object.keys(post).filter((k) => !POST_BLOCKS.some(([n]) => n === k)).sort();
      if (extra.length) parts.push(`extra: ${extra.join(', ')}`);
      lines.push(`  ${label.padEnd(5)} post: ${parts.join(' ')}`);
    } catch { lines.push(`  ${label.padEnd(5)} post: (scene file unavailable: unexpected error reading staged data)`); nUnavail++; }
  }
  lines.push(`post: ${segs.length} shots listed — ${nPost} with post configured, ${nNone} with (none configured), ${nUnavail} unavailable`);
  return lines;
}

const SHOT_ROW = /^(\S+)\s+\d+-\d+\s+(\d+\.\d+)-(\d+\.\d+)\s+(\d+\.\d+)\s{2,}(\S*)\s+(\S+)\s+(.*)$/;
const CAP_ROW = /^(\d+)\s+(\d+)\s+(\S+)\s+(\d+\.\d+)-(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+)\s+(\d+)\s{2}(\S*)\s+"(.*)"$/;
const CAST_ROW = /^(\S+)\s+\d+\s+\d+\s+\d+\s{2}(\S.*)$/;

export function reformatTables(tableLines) {
  const shots = [], caps = [], cast = [];
  let section = null;
  for (const l of tableLines) {
    if (l.startsWith('SHOT TABLE')) { section = 'shots'; continue; }
    if (l.startsWith('CAPTION TABLE')) { section = 'caps'; continue; }
    if (l.startsWith('CAST LIST')) { section = 'cast'; continue; }
    if (section === 'shots') { const m = l.match(SHOT_ROW); if (m) shots.push({ id: m[1], at: +m[2], end: +m[3], dur: +m[4], set: m[5], atmo: m[6] }); }
    else if (section === 'caps') { const m = l.match(CAP_ROW); if (m) caps.push({ s: +m[4], e: +m[5], text: m[10] }); }
    else if (section === 'cast') { const m = l.match(CAST_ROW); if (m && !l.includes('beats:')) cast.push(m[1]); }
  }
  return { shots, caps, cast };
}

// ---------------------------------------------------------------------
// Caption display-time enforcement — C2 (v7 P2 Seat 10; b2-15 S4).
//
// The bounds are Gate 1's C2 numbers, quoted from library/qa-gates.md
// Gate 1 (and library/captions.md §3 R5): median chunk display
// ≥ 0.65 s, ≤ 20 % of chunks < 0.45 s, ≤ 1 chunk > 2.2 s. Until this
// seat they were prose only — no tool computed them (b2-15 §3.5.1).
//
// Data: the per-chunk windows (s/e) of the binary's CAPTION TABLE —
// the audit data the check already receives. Display = e − s on
// those windows; the windows already carry the engine's chunk-end /
// hold rule (captions.ts buildCaptions: a chunk ends at the next
// chunk's start, or holds to line end + 0.25 s across a > 0.6 s
// inter-line gap), so no second timing model is introduced here.
// ---------------------------------------------------------------------
export const C2_BOUNDS = { medianMin: 0.65, underS: 0.45, underPctMax: 20, overS: 2.2, overMax: 1 };
export function captionDisplayStats(caps) {
  const ds = caps.map((c) => c.e - c.s).sort((a, b) => a - b);
  const n = ds.length;
  if (!n) return null;
  const median = n % 2 ? ds[(n - 1) / 2] : (ds[n / 2 - 1] + ds[n / 2]) / 2;
  const nUnder = ds.filter((d) => d < C2_BOUNDS.underS).length;
  const nOver = ds.filter((d) => d > C2_BOUNDS.overS).length;
  return { n, median, nUnder, pctUnder: (nUnder / n) * 100, nOver };
}
export function c2Verdict(stats) {
  if (!stats) return { bad: false, line: 'CAPTION DISPLAY (C2): no caption chunks in the telemetry tables — not computed' };
  const bad = stats.median < C2_BOUNDS.medianMin || stats.pctUnder > C2_BOUNDS.underPctMax || stats.nOver > C2_BOUNDS.overMax;
  const tag = bad ? (STRICT ? 'FAIL' : 'WARN') : 'PASS';
  return {
    bad,
    line: `CAPTION DISPLAY (C2): ${stats.n} chunks, median display ${stats.median.toFixed(2)} s, ${Math.round(stats.pctUnder)}% < ${C2_BOUNDS.underS} s (${stats.nUnder}/${stats.n}), ${stats.nOver} > ${C2_BOUNDS.overS} s — ${tag} (Gate 1 C2 bounds: median ≥ ${C2_BOUNDS.medianMin} s, ≤${C2_BOUNDS.underPctMax}% < ${C2_BOUNDS.underS} s, ≤${C2_BOUNDS.overMax} > ${C2_BOUNDS.overS} s${bad && !STRICT ? '; advisory outside CAP_CHECK=strict' : ''})`,
  };
}

// ---------------------------------------------------------------------
// Caption-zone collision gate — M3 (v7 P3 Seat 8; b2-15 M3, b4-32 S3).
//
// The zone is y 1340–1550 in the 1080×1920 frame (library/captions.md
// §5; the painter's caption band, captions.ts CAP.y = 1340). Until
// this seat the composition audit counted face-box ∩ zone intrusions
// and printed them as `CAPTION ZONE (warning)` lines that never fed
// the verdict — not even under CAP_CHECK=strict (b2-15 §3.5.3).
//
// Where the boxes come from (no new tracking is built here): the
// painter's OP.cutouts() channel projects each character's toon
// plane to a screen box per sampled frame; the audit derives the
// figure box and the face box from that plane box by the fixed stage
// fractions (legacy capture.mjs figBox/faceBox; the native binary's
// telemetry.rs fig_box/face_box is the same transcription) and
// records a `zone` entry when the face box's intersection with the
// zone exceeds 5 % of the face area. Sampling is the telemetry's own
// law: t = 0, 0.25, 0.50, … while t < duration (0.25 s cadence over
// the whole film — NOT every rendered frame). The binary emits one
// aggregated line per (shot, character): first sampled time + the
// count of sampled frames in the zone.
//
// Plaques / held props: NO separate box is tracked for them anywhere
// in either painter path today — OP.cutouts() and the native cutout
// walk emit character boxes only; held plates are painted INTO the
// holder's toon canvas (their ink feeds the holder's overflow scan,
// not a zone box), and plaques/text plates are composited textures
// with no cutout. So there is no tracked plaque/prop box for a zone
// check to consume. The parser below is kind-generic — it accepts
// `face`, `plaque` and `held prop` zone entries in the audit's line
// shape — so the moment a painter tracks such a box and emits the
// entry, this gate covers it with no further change; today only
// `face` entries exist, and the gate line says so by counting kinds.
//
// Caption visibility: a sampled frame at time t is caption-visible
// iff t lies inside a caption chunk window [s, e) from the CAPTION
// TABLE (the windows §9's C2 aggregation already consumes; they
// carry the engine's chunk-end/hold rule). An entry is GATED iff
// its FIRST sampled frame is caption-visible — that frame is then
// proven colliding (the binary's box test) AND proven caption-
// visible (the tables). An entry whose first frame falls in a
// caption gap is reported advisory with the reason: its remaining
// sampled frames are not individually timed in the telemetry
// output, so the gate makes no claim about them (it neither fails
// nor certifies them).
// ---------------------------------------------------------------------
export const CAPTION_ZONE_Y = [1340, 1550];
const ZONE_ROW = /^CAPTION ZONE \(warning\): (\S+) (\S+) (face|plaque|held prop) in caption zone \(first at t=(\d+\.\d+)s, (\d+) sampled frames\)$/;
export function parseCaptionZoneEntries(auditLines) {
  const entries = [];
  for (const l of auditLines) {
    const m = l.match(ZONE_ROW);
    if (m) entries.push({ shot: m[1], id: m[2], kind: m[3], first: +m[4], n: +m[5] });
  }
  return entries;
}
export function captionVisibleAt(caps, t) {
  return caps.some((c) => t >= c.s - 1e-9 && t < c.e - 1e-9);
}
export function captionZoneVerdict(entries, caps) {
  if (!entries.length) {
    return {
      bad: false, gated: [], advisory: [],
      line: `CAPTION ZONE GATE (M3): no caption-zone entries in the telemetry audit — PASS (zone y ${CAPTION_ZONE_Y[0]}–${CAPTION_ZONE_Y[1]}, telemetry-sampled frames only: 0.25 s cadence, not every frame)`,
    };
  }
  const gated = entries.filter((e) => captionVisibleAt(caps, e.first));
  const advisory = entries.filter((e) => !captionVisibleAt(caps, e.first));
  const bad = gated.length > 0;
  const tag = bad ? (STRICT ? 'FAIL' : 'WARN') : 'PASS';
  const fmt = (e) => `${e.shot} ${e.id} ${e.kind} (first at t=${e.first.toFixed(2)}s, ${e.n} sampled frames)`;
  const parts = [`${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`];
  parts.push(gated.length ? `${gated.length} caption-visible: ${gated.map(fmt).join('; ')}` : '0 caption-visible');
  if (advisory.length) parts.push(`${advisory.length} advisory (first sampled frame not caption-visible; later frames are not individually timed in the telemetry, so the gate makes no claim about them): ${advisory.map(fmt).join('; ')}`);
  return {
    bad, gated, advisory,
    line: `CAPTION ZONE GATE (M3): ${parts.join(' — ')} — ${tag} (zone y ${CAPTION_ZONE_Y[0]}–${CAPTION_ZONE_Y[1]}; sampled at the telemetry's 0.25 s cadence, not every frame; caption-visible = first sampled frame inside a CAPTION TABLE chunk window${bad && !STRICT ? '; advisory outside CAP_CHECK=strict' : ''})`,
  };
}

export function runCheck({ bin, via, filmDir, manifest, out = console.log } = {}) {
  if (!bin) ({ bin, via } = findBinary());
  filmDir = filmDir || findFilmDir();
  manifest = manifest || loadManifest();
  const r = spawnSync(bin, ['--film-telemetry', filmDir, '--tables'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) fail(`film telemetry failed to start: ${r.error.message}`);
  if (r.stderr) process.stderr.write(r.stderr);
  const lines = String(r.stdout || '').split('\n');
  const verdictIdx = lines.findIndex((l) => l.startsWith('FILM TELEMETRY: CHECK'));
  if (verdictIdx === -1) {
    // No verdict line: stale binary / refused or unreadable data
    // (EXIT-CODES-W02 exit 3 territory). Fail closed, distinctly — and
    // print the CLASSIFIED remedy (CR-B3-04: this path used to print no
    // remedy at all): era_hint separates stale-binary (provisioning)
    // from data-refused (re-bridge) from positive evidence.
    const hint = eraHintMessage({ status: r.status, signal: r.signal, stdout: r.stdout, stderr: r.stderr, bin, via });
    console.error(hint || 'check_mode: film telemetry produced no verdict line — treated as a FAILED gate (see stderr above)');
    out('CHECK FAILED');
    process.exitCode = 3;
    return false;
  }
  const verdictLine = lines[verdictIdx];
  const auditLines = lines.slice(0, verdictIdx).filter((l) => !l.startsWith('FILM TELEMETRY —') && !l.startsWith('paint-cache:') && l.trim() !== '');
  const { shots, caps, cast } = reformatTables(lines.slice(verdictIdx + 1));

  // Verdict counts from the binary's own FAILED line.
  let nOverflow = 0, nViol = 0, nCap = 0;
  const vm = verdictLine.match(/CHECK FAILED \((\d+) overflow groups, (\d+) continuity violations, (\d+) caption failures\)/);
  if (vm) { nOverflow = +vm[1]; nViol = +vm[2]; nCap = +vm[3]; }

  out(`duration ${Number(manifest.durationS).toFixed(2)} s`);
  out(`renderer: native (TaleRender) · binary ${bin} (via ${via || 'given'}) · no WebGL renderer string exists on the native path`);
  for (const s of shots) out(`${s.id.padEnd(5)} ${s.at.toFixed(2).padStart(6)} → ${s.end.toFixed(2).padStart(6)}  (${s.dur.toFixed(2)} s)  set=${s.set} atmosphere=${s.atmo} (tables dressing; OP.shots() note is page-side only)`);
  // Per-shot post configuration (P1a Seat 4, POST-CONTRACTS.md §5):
  // print only — postConfigLines never throws and its output never
  // feeds the verdict below; the try/catch is belt-and-braces so a
  // print defect can never change CHECK behaviour or the exit code.
  try { for (const l of postConfigLines({ manifest })) out(l); } catch { out('post configuration: (unavailable: unexpected error — print only, verdict unaffected)'); }
  out('captions:');
  for (const c of caps) out(`  ${c.s.toFixed(2).padStart(6)}–${c.e.toFixed(2).padEnd(6)} ${c.text}`);
  if (cast.length) out(`CAST: ${cast.join(', ')}`);

  // Audit lines, with the §5 authored correction and §6 tag rule.
  const auth = authoredLines();
  let auditSummarySeen = false;
  for (const l of auditLines) {
    if (l.startsWith('CAPTION AUDIT:')) {
      auditSummarySeen = true;
      if (auth) {
        const m = l.match(/^CAPTION AUDIT: (\d+) chunks, \d+\/\d+ lines authored, min fit (\S+), max rendered width (\S+) px$/);
        if (m) { out(`CAPTION AUDIT: ${m[1]} chunks, ${auth.authored.size}/${auth.all.size} lines authored, min fit ${m[2]}, max rendered width ${m[3]} px (authored count corrected from script.json — the binary marks every film caption auto)`); continue; }
      }
      out(l); continue;
    }
    if (l.startsWith('CAPTIONS: estimate-grade')) {
      if (auth) {
        const auto = [...auth.all].filter((i) => !auth.authored.has(i)).sort((a, b) => a - b);
        if (!auto.length) continue; // all lines authored: Chrome prints no such line
        out(`CAPTIONS: estimate-grade (auto-chunked) on lines ${auto.map((i) => i + 1).join(', ')} — author caps in script.json for a master (corrected from script.json)`);
        continue;
      }
      out(l); continue;
    }
    if (!STRICT && /^CAPTION (WIDTH|FIT) FAIL:/.test(l)) { out(l.replace(' FAIL:', ' WARN:')); continue; }
    out(l);
  }
  if (!auditSummarySeen) out('CAPTION AUDIT: (not present in telemetry output)');

  // C2 display-time line (P2 Seat 10; b2-15 S4): always printed from
  // the caption-table windows; folds into the verdict ONLY under
  // CAP_CHECK=strict, exactly like the WIDTH/FIT caption failures.
  const c2 = c2Verdict(captionDisplayStats(caps));
  out(c2.line);

  // M3 caption-zone collision gate (P3 Seat 8; b2-15 M3): always
  // printed from the binary's CAPTION ZONE audit entries + the
  // caption-table windows; folds into the verdict ONLY under
  // CAP_CHECK=strict, exactly like WIDTH/FIT and C2. The binary's
  // own CAPTION ZONE lines above pass through byte-for-byte (they
  // stay "(warning)"-tagged in the audit listing; the gate line
  // below is the verdict-bearing surface).
  const zone = captionZoneVerdict(parseCaptionZoneEntries(auditLines), caps);
  out(zone.line);

  const failed = nOverflow > 0 || nViol > 0 || (STRICT && nCap > 0) || (STRICT && c2.bad) || (STRICT && zone.bad);
  out(failed ? 'CHECK FAILED' : 'CHECK OK');
  if (failed) process.exitCode = 1;
  return !failed;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try { runCheck(); } catch (e) { console.error(`check_mode: ${e.message}`); process.exit(1); }
}
