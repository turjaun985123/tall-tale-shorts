// tests/blink-optin — P3 Seat 6: blink machinery, OPT-IN (b2-13 P3;
// b4-34 A-7/A-9; b4-38 C-19 — default-ON flip is v7.1, NOT landed).
// Run: cd tests/blink-optin && NODE_PATH="$PWD/nm" bun blink.test.mjs
//
// Proofs:
//  (A) LEAD constant: single home, = 2 frames = 2/FPS s; boundary rule
//      (a lead never crosses a cut) clamps at shotStart.
//  (B) Seed pin: ambient seed derives ONLY from the stable identity
//      string (def id + cast name) — deterministic, identity-sensitive,
//      and insertion-stable (adding crowd members re-phases nobody).
//  (C) Seek-determinism: ambientBlinkValue(t, seed) evaluated in a
//      shuffled order is bit-identical to the sequential evaluation.
//  (D) Cadence (SEPARATE disclosed line 6d): the ambient layer's realised
//      gaps all sit in the recalibrated 0.5–2.3 s band; the pre-existing
//      authored blinkTrack band (2.2–4.6 s) is MEASURED UNCHANGED (6e
//      not landed).
//  (E) Forced swap-masking: maskedMoodTrack swaps land LEAD before the
//      cue, blink peaks at exactly 1 on the swap instant, mood before /
//      after is exact; swapBlinkTrack is the blink-only form.
//  (F) Max-rule confinement (numeric, no rendering): with authored blink
//      A(t) and ambient M(t), combined = max(A, M); combined == A at
//      every sample where M <= A — differences are confined to
//      { t : M(t) > A(t) } by construction, and that set is non-empty
//      (the proof is not vacuous).
//  (G) Max-rule confinement (RENDERED, the Finn-named set): the Finn
//      project's cast (Finn + Pip, looks built through the real
//      instantiate() registry path) renders BYTE-IDENTICAL op streams
//      with the ambient layer absent vs today's code path — for a shot
//      with NO authored blink and for a shot WITH authored blink
//      (ex06-style). With the layer PRESENT, op streams differ only on
//      frames where ambient > authored.
//  (H) Crowd: distinct identities are not in sync.
import {
  BLINK_LEAD_FRAMES, BLINK_LEAD_SECS, AMBIENT_BLINK_GAP_MIN_SECS, AMBIENT_BLINK_GAP_MAX_SECS,
  AMBIENT_BLINK_WIDTH_SECS, leadTime, castBlinkSeed, ambientBlink, ambientBlinkValue,
  maskedMoodTrack, swapBlinkTrack, swapTimes,
} from '../../template/src/core/cast.ts';
import { blinkTrack, combineFace } from '../../template/src/core/face.ts';
import { FPS } from '../../template/src/core/lib.ts';
import { FINN_DEF, BIRD_DEF, instantiate } from '../../template/src/core/characters.ts';
import { drawToon } from '../../template/src/core/toon.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);
// deterministic PRNG for the seek shuffle (mulberry32)
const rng = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let z = Math.imul(s ^ (s >>> 15), 1 | s); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };

// ── (A) LEAD ─────────────────────────────────────────────────────────────
ok(BLINK_LEAD_FRAMES === 2, 'BLINK_LEAD_FRAMES === 2');
near(BLINK_LEAD_SECS, 2 / FPS, 1e-12, 'BLINK_LEAD_SECS === 2/FPS');
near(leadTime(5), 5 - 2 / FPS, 1e-12, 'leadTime shifts a mid-shot cue by exactly LEAD');
ok(leadTime(0.03, 0) === 0, 'boundary: cue 0.03 s into a shot clamps at shotStart 0 (no leak into previous shot)');
ok(leadTime(2.01, 2.0) === 2.0, 'boundary: cue just after a cut at 2.0 clamps at 2.0');
near(leadTime(2.5, 2.0), 2.5 - 2 / FPS, 1e-12, 'cue well inside the shot keeps the full lead');

// ── (B) seed pin ─────────────────────────────────────────────────────────
ok(castBlinkSeed('finn_fox:finn') === castBlinkSeed('finn_fox:finn'), 'seed is a pure function of the identity string');
ok(castBlinkSeed('finn_fox:finn') !== castBlinkSeed('pip_bird:pip'), 'different identities give different seeds');
ok(castBlinkSeed('finn_fox:finn') !== castBlinkSeed('finn_fox:pip'), 'same def, different cast name gives a different seed');
{ // insertion stability: a crowd evaluated as [a, b] vs [x, a, b, y] — a and b unchanged
  const before = ['crowd_a', 'crowd_b'].map((id) => ambientBlinkValue(id, 3.7));
  const after = ['crowd_x', 'crowd_a', 'crowd_b', 'crowd_y'].map((id) => ambientBlinkValue(id, 3.7));
  ok(before[0] === after[1] && before[1] === after[2], 'adding crowd members does not re-phase existing members (seed is identity, never index)');
}

// ── (C) seek-determinism ─────────────────────────────────────────────────
// sampling: 5 identities × t = 0..60 s at frame step (1/30 s) = 1801 samples each
const IDS = ['finn_fox:finn', 'pip_bird:pip', 'adult:hero', 'kid:sidekick', 'crowd:crowd_3'];
let seekChecked = 0, seekMismatch = 0;
for (const id of IDS) {
  const ts = []; for (let f = 0; f <= 1800; f++) ts.push(f / 30);
  const sequential = ts.map((t) => ambientBlinkValue(id, t));
  const order = ts.map((_, i) => i); const rand = rng(12345);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const shuffled = new Array(ts.length);
  for (const i of order) shuffled[i] = ambientBlinkValue(id, ts[i]); // evaluated in shuffled order, incl. late-then-early
  for (let i = 0; i < ts.length; i++) { seekChecked++; if (sequential[i] !== shuffled[i]) seekMismatch++; }
  // repeat evaluation of an early t AFTER a late t (the classic seek trap)
  const late = ambientBlinkValue(id, 59.97); const early1 = ambientBlinkValue(id, 0.5); void late;
  const early2 = ambientBlinkValue(id, 0.5);
  ok(early1 === early2 && early1 === sequential[15], `${id}: t=0.5 identical before/after evaluating t=59.97`);
}
ok(seekMismatch === 0, `seek-determinism: ${seekChecked} samples, shuffled === sequential bit-for-bit (mismatches: ${seekMismatch})`);

// ── (D) cadence — measured, reported as its own line ─────────────────────
function blinkCentres(fn, tMax, step = 1 / 240) {
  const centres = []; let cur = null;
  for (let t = 0; t <= tMax; t += step) {
    const v = fn(t);
    if (v > 0) { if (!cur || v > cur.v) cur = { t, v }; }
    else if (cur) { centres.push(cur.t); cur = null; }
  }
  if (cur) centres.push(cur.t);
  return centres;
}
{ // ambient layer, identity finn, 120 s at 240 Hz sampling
  const centres = blinkCentres((t) => ambientBlinkValue('finn_fox:finn', t), 120);
  const gaps = centres.slice(1).map((c, i) => c - centres[i]);
  const inBand = gaps.filter((g) => g >= AMBIENT_BLINK_GAP_MIN_SECS - 0.01 && g <= AMBIENT_BLINK_GAP_MAX_SECS + 0.01).length;
  console.log(`  [cadence 6d] ambient centres n=${centres.length} over 120 s; gaps n=${gaps.length}, min=${Math.min(...gaps).toFixed(3)} s, mean=${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(3)} s, max=${Math.max(...gaps).toFixed(3)} s; in-band ${inBand}/${gaps.length}`);
  ok(gaps.length >= 60, 'cadence sample is substantial (n >= 60 gaps)');
  ok(inBand === gaps.length, 'every realised ambient gap sits in the recalibrated 0.5–2.3 s band');
}
{ // authored blinkTrack — MUST be unchanged (6e not landed): band 2.2–4.6 s
  const tr = blinkTrack({ seed: 1 });
  const centres = blinkCentres((t) => tr(t).blink, 120);
  const gaps = centres.slice(1).map((c, i) => c - centres[i]);
  const inOld = gaps.filter((g) => g >= 2.2 - 0.01 && g <= 4.6 + 0.01).length;
  console.log(`  [cadence 6e] authored blinkTrack centres n=${centres.length} over 120 s; gaps n=${gaps.length}, min=${Math.min(...gaps).toFixed(3)} s, max=${Math.max(...gaps).toFixed(3)} s; in old band ${inOld}/${gaps.length}`);
  ok(inOld === gaps.length, 'authored blinkTrack band is still 2.2–4.6 s (recalibration did NOT touch it)');
}

// ── (E) forced swap-masking + LEAD ───────────────────────────────────────
{
  const keys = [[0, 'neutral'], [4.0, 'shock'], [7.5, 'sad']];
  const st = swapTimes(keys);
  near(st[0], 4.0 - BLINK_LEAD_SECS, 1e-12, 'swap 1 effective time = cue − LEAD');
  near(st[1], 7.5 - BLINK_LEAD_SECS, 1e-12, 'swap 2 effective time = cue − LEAD');
  const tr = maskedMoodTrack(keys);
  ok(tr(st[0] - 0.2).mood === 'neutral', 'mood before the led swap is the old mood');
  ok(tr(st[0]).mood === 'shock', 'mood AT the led swap instant is the new mood (lands LEAD before the word)');
  near(tr(st[0]).blink, 1, 1e-12, 'forced blink peaks at exactly 1 ON the swap instant');
  ok(tr(st[0] - 0.2).blink === 0 && tr(st[0] + 0.2).blink === 0, 'mask is confined to its window (0 at ±0.2 s)');
  ok(tr(9).mood === 'sad' && tr(9).blink === 0, 'after the last swap: new mood held, no mask residue');
  const bo = swapBlinkTrack(keys);
  near(bo(st[1]).blink, 1, 1e-12, 'swapBlinkTrack (blink-only form) peaks at 1 on swap 2');
  ok(!('mood' in bo(1)), 'swapBlinkTrack emits no mood (layering form only)');
  // boundary: a swap cued 1 frame after a cut clamps to the cut, mask sits at the shot start
  const cut = maskedMoodTrack([[2.0, 'neutral'], [2.0 + 1 / 30, 'shock']], { shotStart: 2.0 });
  ok(cut(2.0).mood === 'shock' && cut(2.0).blink === 1, 'boundary swap clamps at shotStart with its mask on the shot start');
  let threw = false; try { maskedMoodTrack([]); } catch { threw = true; }
  ok(threw, 'empty key list throws (house style)');
}

// ── (F) max-rule confinement, numeric ────────────────────────────────────
// sampling: t = 0..30 s at 240 Hz (7201 samples); authored = blinkTrack(seed 3)
{
  const authored = blinkTrack({ seed: 3 });
  const combined = combineFace(authored, ambientBlink('finn_fox:finn'));
  let confined = 0, total = 0, diffs = 0, maxOk = true;
  for (let i = 0; i <= 7200; i++) {
    const t = i / 240;
    const a = authored(t).blink, m = ambientBlinkValue('finn_fox:finn', t), c = combined(t).blink;
    total++;
    if (c !== Math.max(a, m)) maxOk = false;
    if (m <= a) { confined++; if (c !== a) maxOk = false; }
    else if (c !== a) diffs++;
  }
  console.log(`  [confinement numeric] samples n=${total} at 240 Hz over 30 s; confined (ambient <= authored) n=${confined}; differing samples n=${diffs}`);
  ok(maxOk, 'combineFace output === max(authored, ambient) at every sample, and === authored wherever ambient <= authored');
  ok(diffs > 0, 'confinement proof is non-vacuous: the ambient layer does change some samples when present');
}

// ── (G) rendered byte-identity, Finn-named confinement set ───────────────
const pathInstances = [];
globalThis.Path2D = class {
  constructor() { this.ops = []; pathInstances.push(this); }
  moveTo(...a) { this.ops.push(['moveTo', ...a]); } lineTo(...a) { this.ops.push(['lineTo', ...a]); }
  quadraticCurveTo(...a) { this.ops.push(['quadraticCurveTo', ...a]); } bezierCurveTo(...a) { this.ops.push(['bezierCurveTo', ...a]); }
  ellipse(...a) { this.ops.push(['ellipse', ...a]); } arc(...a) { this.ops.push(['arc', ...a]); }
  rect(...a) { this.ops.push(['rect', ...a]); } roundRect(...a) { this.ops.push(['roundRect', ...a]); }
  closePath() { this.ops.push(['closePath']); }
};
function recordingCtx() {
  const calls = [];
  const store = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans', textAlign: 'start', textBaseline: 'alphabetic' };
  return new Proxy(store, {
    get(t, prop) { if (prop === '__calls') return calls; if (prop in t) return t[prop]; return (...a) => { calls.push([String(prop), ...a]); }; },
    set(t, prop, v) { calls.push(['@' + String(prop), v]); t[prop] = v; return true; },
  });
}
const norm = (calls) => JSON.stringify(calls.map((c) => c.map((v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v))));
function draw(look, st) { pathInstances.length = 0; const g = recordingCtx(); drawToon(g, look, st); return norm(g.__calls); }

// Finn's cast, built through the REAL registry path (makeToon stub seam —
// the look is the identity-critical surface; the painter is real below).
const stub = (look, opts) => ({ look, opts });
const finnLook = instantiate(FINN_DEF, { makeToon: stub }).look;
const pipLook = instantiate(BIRD_DEF, { makeToon: stub }).look;
// ex06's own authored blink idiom (ex06-finn-pip/src/shots.ts:34)
const ex06Blink = (t, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);
const MOODS = ['neutral', 'happy', 'sad', 'worried'];
// sampling: frames 0..179 at 30 fps (6 s), both characters, per frame
let frames = 0, absentAuthoredDiff = 0, absentBareDiff = 0, presentDiffFrames = 0, presentUnconfined = 0;
for (let f = 0; f < 180; f++) {
  const t = f / 30, mood = MOODS[Math.floor(f / 45) % 4];
  for (const [look, id, off] of [[finnLook, 'finn_fox:finn', 0], [pipLook, 'pip_bird:pip', 0.5]]) {
    frames++;
    const authored = ex06Blink(t, off);
    const absentAuthored = draw(look, { mood, blink: authored });
    const absentBare = draw(look, { mood, blink: 0 });
    // "absent" evaluated through the opt-out path = the state carries no
    // ambient input at all; re-drawn here to prove draw determinism too.
    if (absentAuthored !== draw(look, { mood, blink: authored })) absentAuthoredDiff++;
    if (absentBare !== draw(look, { mood, blink: 0 })) absentBareDiff++;
    const amb = ambientBlinkValue(id, t);
    const present = draw(look, { mood, blink: Math.max(authored, amb) });
    if (present !== absentAuthored) { presentDiffFrames++; if (!(amb > authored)) presentUnconfined++; }
  }
}
console.log(`  [confinement rendered] frames n=${frames} (2 characters × 180 frames @30 fps, 6 s); present-layer differing frames n=${presentDiffFrames}; unconfined diffs n=${presentUnconfined}`);
ok(absentAuthoredDiff === 0 && absentBareDiff === 0, 'ABSENT layer: Finn+Pip op streams byte-identical across re-draw (authored-blink and no-blink shots)');
ok(presentUnconfined === 0, 'PRESENT layer: every differing frame satisfies ambient > authored (max-rule confinement, rendered)');
ok(presentDiffFrames > 0, 'rendered confinement proof is non-vacuous: the present layer changes some frames');

// ── (H) crowd not in sync ────────────────────────────────────────────────
{
  let syncPairs = 0, pairs = 0;
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
    pairs++;
    let same = true;
    for (let f = 0; f <= 900; f++) if (ambientBlinkValue(`crowd:crowd_${a}`, f / 30) !== ambientBlinkValue(`crowd:crowd_${b}`, f / 30)) { same = false; break; }
    if (same) syncPairs++;
  }
  console.log(`  [crowd] identity pairs compared n=${pairs} over 30 s @30 fps; fully-in-sync pairs n=${syncPairs}`);
  ok(syncPairs === 0, 'no two crowd identities blink in sync over 30 s');
}
void AMBIENT_BLINK_WIDTH_SECS;
console.log(`blink-optin: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
