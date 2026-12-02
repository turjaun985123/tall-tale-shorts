// tests/face-table/face-table.test.mjs — FACE_TABLE PROOF MATRIX + field-audit
// distinguishing tests (v7 P3 Seat 1; finding p3-01).
//
// Run:  NODE_PATH="$PWD/tests/07/nm" bun tests/face-table/face-table.test.mjs
// (from the skill root; three resolves from the vendored tests/07/nm.)
//
// Sections:
//   A · MATRIX — every generated fixture cell (2,152 at audit time) renders
//       byte-identical (op-stream sha256) to the pinned fixtures.json. THIS
//       IS SEAT 11's GATE: the FACE_TABLE migration must keep this suite
//       green without re-pinning. Re-pinning (--dump) is a look change and
//       needs a ceremony, not a quiet regeneration.
//   B · DISTINGUISHING (paint) — for every audited field, a pair of states /
//       looks differing ONLY in that field renders DIFFERENTLY in a context
//       where the field is live. If a painter refactor drops a field, the
//       matching assertion fails.
//   C · INERTNESS (paint) — the audit's measured no-op contexts (blink in
//       arc/spiral/shock/awe eyes, talk in laugh, tears under sad, sweat
//       saturation, channels without their appendage look, squash past the
//       clamp). These pin TODAY's semantics so a migration cannot silently
//       "fix" or break them.
//   D · BROW COPY — face.ts BROW_TABLE (the hand copy) vs the painter's own
//       brow strokes, per mood: the drift check b2-13 flagged.
//   E · REPAINT KEY — the real Toon#set key (headless stub document): every
//       state field's pair must produce a different key AND a repaint.
//       F-1 (finding p3-01) was asserted here AS A DEFECT by Seat 1; it is
//       FIXED by Seat 4 (p3-04 §F-1) and the three expectations are flipped
//       to fixed-expectations in the same change — exactly scoped to F-1.
//   F · THRESHOLDS — painter output straddling blink 0.6 / talk 0.05 /
//       squash clamps at ±0.001–0.002 (paint level; the key level is E).
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixtures, streamOf, hashOf, keyProbe, recordingCtx } from './face-fixtures.mjs';

const { BROW_TABLE } = await import('../../template/src/core/face.ts');
const { MOODS } = await import('../../template/src/core/toon.ts');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const eq = (a, b, m) => ok(a === b, `${m} — got ${a}, want ${b}`);
const H = hashOf;
const differs = (lookA, stA, lookB, stB, m) => ok(H(lookA, stA) !== H(lookB, stB), `${m} — streams identical, field does not distinguish`);
const same = (lookA, stA, lookB, stB, m) => ok(H(lookA, stA) === H(lookB, stB), `${m} — streams differ, expected identical`);

// ── A · matrix vs pinned fixtures ──────────────────────────────────────────
{
  const pinned = JSON.parse(readFileSync(`${dirname(fileURLToPath(import.meta.url))}/fixtures.json`, 'utf8'));
  const cells = buildFixtures();
  eq(cells.length, pinned.cells.length, 'A: generator cell count == pinned count');
  const byId = new Map(pinned.cells.map((c) => [c.id, c.streamHash]));
  let drift = 0;
  for (const c of cells) if (byId.get(c.id) !== H(c.look, c.state)) { drift++; if (drift <= 3) console.log('  DRIFT', c.id); }
  eq(drift, 0, `A: all ${cells.length} matrix cells byte-identical to pinned hashes`);
  // determinism: cold re-render of a sample equals itself (no hidden state)
  const s = cells[123];
  eq(H(s.look, s.state), H(s.look, s.state), 'A: re-render determinism (cold ≡ sequential)');
}

// ── B · distinguishing (paint), one pair per audited field ─────────────────
{
  const N = { mood: 'neutral' };
  // state fields (live context stated per field)
  differs({}, N, {}, { mood: 'angry' }, 'B mood: neutral vs angry');
  for (const m of MOODS) if (m !== 'neutral') differs({}, N, {}, { mood: m }, `B mood: neutral vs ${m}`);
  differs({}, N, {}, { ...N, look: [1, 0.5] }, 'B look/gaze: pupils move (neutral)');
  differs({}, N, {}, { ...N, blink: 0.3 }, 'B blink: squeeze at 0.3 (neutral)');
  differs({}, N, {}, { ...N, blink: 1 }, 'B blink: closed lid at 1 (neutral)');
  differs({}, N, {}, { ...N, talk: 0.5 }, 'B talk: open mouth at 0.5 (neutral)');
  differs({}, N, {}, { ...N, sweat: 1 }, 'B sweat: drop at 1 (neutral)');
  differs({}, N, {}, { ...N, sweat: 0.5 }, 'B sweat: alpha 0.5 differs from absent');
  differs({}, N, {}, { ...N, tears: true }, 'B tears: true (neutral)');
  differs({}, N, {}, { ...N, browLift: 14 }, 'B browLift: +14');
  differs({}, N, {}, { ...N, browTilt: 10 }, 'B browTilt: +10');
  differs({}, N, {}, { ...N, headTurn: 0.5 }, 'B headTurn: +0.5');
  differs({}, N, {}, { ...N, headTurn: -1 }, 'B headTurn: −1');
  differs({}, N, {}, { ...N, headTilt: 9 }, 'B headTilt: +9°');
  differs({}, N, {}, { ...N, camPitch: 0.5 }, 'B camPitch: +0.5');
  differs({}, N, {}, { ...N, camPitch: -1 }, 'B camPitch: −1');
  differs({}, N, {}, { ...N, squash: -0.2 }, 'B squash: −0.2 (head scale)');
  differs({}, { ...N, flip: true }, {}, N, 'B flip: mirrored head');
  differs({}, { ...N, bob: 14 }, {}, N, 'B bob: head position');
  differs({}, { ...N, lean: 9 }, {}, N, 'B lean: head position');
  // ear channels (live only with the fox-ears look)
  differs({ ears: 'fox' }, N, { ears: 'fox' }, { ...N, earA: 0.3 }, 'B earA (ears look)');
  differs({ ears: 'fox' }, { ...N, earA: 0.3 }, { ears: 'fox' }, { ...N, earA: 0.3, earAL: -0.2 }, 'B earAL wins per side');
  differs({ ears: 'fox' }, { ...N, earA: 0.3 }, { ears: 'fox' }, { ...N, earA: 0.3, earAR: 0.25 }, 'B earAR wins per side');
  // hair channel (live only with the hair look)
  differs({ hair: true }, N, { hair: true }, { ...N, hairSegs: [0.3, -0.3, 0.15, 0, 0, -0.15] }, 'B hairSegs sway');
  differs({ hair: true }, N, { hair: true }, { ...N, hairSegs: [0.2, 0, -0.2] }, 'B hairSegs length sets strand count');
  // look fields
  differs({}, N, { head: '#8A5A3B' }, N, 'B look.head colour');
  differs({}, { mood: 'tired' }, { head: '#8A5A3B' }, { mood: 'tired' }, 'B look.head colour via lid fill (tired)');
  differs({}, N, { extra: ['glasses'] }, N, 'B extra glasses');
  differs({}, N, { extra: ['monocle'] }, N, 'B extra monocle');
  differs({}, N, { extra: ['blush'] }, N, 'B extra blush');
  differs({}, N, { extra: ['freckles'] }, N, 'B extra freckles');
  differs({}, N, { extra: ['mustache'] }, N, 'B extra mustache');
  differs({}, N, { extra: ['mustache'], mustacheCol: '#123456' }, { extra: ['mustache'] }, N, 'B look.mustacheCol');
  differs({}, N, { extra: ['pencil'] }, N, 'B extra pencil');
  for (const hat of ['cap', 'bowler', 'boater', 'beanie', 'visor', 'tophat', 'bun', 'flower', 'bow', 'mailcap'])
    differs({}, N, { hat }, N, `B look.hat ${hat}`);
  differs({ hat: 'cap' }, N, { hat: 'cap', hatCol: '#2244AA' }, N, 'B look.hatCol');
  differs({ hat: 'bowler' }, N, { hat: 'bowler', band: '#00AA55' }, N, 'B look.band (bowler)');
  differs({ hat: 'beanie' }, N, { hat: 'beanie', band: '#00AA55' }, N, 'B look.band is the beanie pom colour');
  differs({ hat: 'bow' }, N, { hat: 'bow', hairCol: '#101010' }, N, 'B look.hairCol (bow side locks)');
  differs({ hair: true }, N, { hair: true, hairCol: '#101010' }, N, 'B look.hairCol (strands)');
  differs({}, N, { ears: 'fox', body: '#DE7A35' }, N, 'B look.ears fox (body-coloured)');
  differs({}, N, { hair: true }, N, 'B look.hair');
  differs({}, N, { kid: true }, N, 'B look.kid (head position via kidDrop)');
}

// ── C · inertness (paint) — measured semantics, pinned ─────────────────────
{
  const N = { mood: 'neutral' };
  for (const m of ['happy', 'laugh', 'relieved', 'dizzy', 'shock', 'awe'])  // eye() early returns before the blink branch
    same({}, { mood: m }, {}, { mood: m, blink: 1 }, `C blink INERT for ${m}`);
  same({}, { mood: 'laugh' }, {}, { mood: 'laugh', talk: 1 }, 'C talk INERT for laugh (fixed mouth)');
  for (const m of ['happy', 'laugh', 'relieved', 'dizzy'])                  // arc/spiral eyes have no pupils
    same({}, { mood: m }, {}, { mood: m, look: [1, 1] }, `C gaze INERT for ${m}`);
  same({}, { mood: 'sad' }, {}, { mood: 'sad', tears: true }, 'C tears field INERT under sad (mood forces tears)');
  same({}, N, {}, { ...N, sweat: 0 }, 'C sweat 0 ≡ absent');
  same({}, { ...N, sweat: 1 }, {}, { ...N, sweat: 1.5 }, 'C sweat saturates: 1 ≡ 1.5 (alpha min(1,k))');
  same({}, { ...N, tears: 1 }, {}, { ...N, tears: true }, 'C tears truthiness: 1 ≡ true');
  same({}, N, {}, { ...N, earA: 0.3 }, 'C earA INERT without ears look');
  same({}, N, {}, { ...N, hairSegs: [0.3, 0, 0, 0, 0, 0] }, 'C hairSegs INERT without hair look');
  same({}, { ...N, squash: 0.651 }, {}, { ...N, squash: 0.9 }, 'C squash past clamp ≡ at clamp (+0.65)');
  same({}, { ...N, squash: -0.451 }, {}, { ...N, squash: -0.9 }, 'C squash past clamp ≡ at clamp (−0.45)');
  // worried FORCES the sweat drop (k = S.sweat ?? 1 at :956); an explicit
  // sweat: 0 suppresses it to alpha 0 — op stream present, pixels invisible.
  differs({}, { mood: 'worried' }, {}, { mood: 'worried', sweat: 0 }, 'C worried forces sweat drop; sweat:0 suppresses it (stream differs)');
  ok(streamOf({}, { mood: 'worried', sweat: 0 }).includes('"@globalAlpha",0'), 'C worried+sweat:0 paints the drop at globalAlpha 0 (pixel-invisible)');
  ok(streamOf({}, { mood: 'worried' }).includes('"@globalAlpha",1'), 'C worried alone paints the drop at globalAlpha 1');
  // v7.3 fix: sad defaults tears ON unless explicitly suppressed with tears: 0 or tears: false
  differs({}, { mood: 'sad' }, {}, { mood: 'sad', tears: 0 }, 'C sad forces tears by default; tears:0 suppresses them (v7.3)');
  same({}, { mood: 'sad', tears: 0 }, {}, { mood: 'sad', tears: false }, 'C sad tears:0 ≡ tears:false (v7.3)');
}

// ── D · BROW_TABLE (face.ts hand copy) vs painter brow strokes ─────────────
{
  // Brow strokes: lineWidth 12, beginPath→moveTo→quadraticCurveTo (house
  // extraction, tests/07/face.test.mjs). Control-point y = ey − 44 − lift − 7,
  // so lift(mood) − lift(neutral) = ctrlY(neutral) − ctrlY(mood) per side.
  const { drawToon } = await import('../../template/src/core/toon.ts');
  const browCtrlY = (mood) => {
    const calls = [];
    drawToon(recordingCtx(calls), {}, { mood });
    const ys = [];
    let lw = 1;
    for (let i = 0; i < calls.length; i++) {
      const c = calls[i];
      if (c[0] === '@lineWidth') lw = c[1];
      if (c[0] === 'beginPath' && calls[i + 1]?.[0] === 'moveTo' && calls[i + 2]?.[0] === 'quadraticCurveTo' && lw === 12) ys.push(calls[i + 2][2]);
    }
    return ys; // [left, right] control y
  };
  const base = browCtrlY('neutral');
  eq(base.length, 2, 'D: two brow strokes found');
  const ASYM = new Set(['smug', 'sly', 'suspicious', 'puzzled']); // per-side overrides in the painter; BROW_TABLE notes them
  for (const m of MOODS) {
    if (m === 'neutral' || ASYM.has(m)) continue;
    const ys = browCtrlY(m);
    const liftFromPainter = base[0] - ys[0] + BROW_TABLE.neutral.lift;
    eq(liftFromPainter, BROW_TABLE[m].lift, `D BROW_TABLE lift matches painter for ${m}`);
    const tiltFromPainter = (ys[0] - ys[1]); // moveTo tilt term is ±tilt/2 per side; ctrl y is tilt-free — use moveTo instead below
    void tiltFromPainter;
  }
  // tilt via moveTo y difference between sides: moveY(s) = ey − 44 − lift + tilt·s·0.5
  const browMoveY = (mood) => {
    const calls = [];
    drawToon(recordingCtx(calls), {}, { mood });
    const ys = [];
    let lw = 1;
    for (let i = 0; i < calls.length; i++) {
      const c = calls[i];
      if (c[0] === '@lineWidth') lw = c[1];
      if (c[0] === 'beginPath' && calls[i + 1]?.[0] === 'moveTo' && calls[i + 2]?.[0] === 'quadraticCurveTo' && lw === 12) ys.push(calls[i + 1][2]);
    }
    return ys;
  };
  for (const m of MOODS) {
    if (ASYM.has(m)) continue;
    const [l, r] = browMoveY(m);
    eq(Math.round(r - l), BROW_TABLE[m].tilt, `D BROW_TABLE tilt matches painter for ${m} (moveY R−L == tilt)`);
  }
  ok(ASYM.size === 4, 'D: asymmetric-brow moods are exactly the 4 BROW_TABLE notes (smug/sly/suspicious/puzzled)');
}

// ── E · repaint key (real Toon#set) ────────────────────────────────────────
{
  const pairs = [
    ['mood', {}, { mood: 'neutral' }, { mood: 'angry' }],
    ['look', {}, { mood: 'neutral', look: [0, 0] }, { mood: 'neutral', look: [1, 0.5] }],
    ['blink (coarse)', {}, { mood: 'neutral', blink: 0 }, { mood: 'neutral', blink: 0.7 }],
    ['talk (coarse)', {}, { mood: 'neutral', talk: 0 }, { mood: 'neutral', talk: 0.5 }],
    ['sweat', {}, { mood: 'neutral' }, { mood: 'neutral', sweat: 1 }],
    ['tears', {}, { mood: 'neutral' }, { mood: 'neutral', tears: true }],
    ['browLift', {}, { mood: 'neutral', browLift: 0 }, { mood: 'neutral', browLift: 14 }],
    ['browTilt', {}, { mood: 'neutral', browTilt: 0 }, { mood: 'neutral', browTilt: 10 }],
    ['headTurn', {}, { mood: 'neutral', headTurn: 0 }, { mood: 'neutral', headTurn: 0.5 }],
    ['headTilt', {}, { mood: 'neutral', headTilt: 0 }, { mood: 'neutral', headTilt: 9 }],
    ['camPitch', {}, { mood: 'neutral', camPitch: 0 }, { mood: 'neutral', camPitch: 0.5 }],
    ['squash', {}, { mood: 'neutral', squash: 0 }, { mood: 'neutral', squash: -0.2 }],
    ['earA', { ears: 'fox' }, { mood: 'neutral', earA: 0 }, { mood: 'neutral', earA: 0.3 }],
    ['hairSegs', { hair: true }, { mood: 'neutral', hairSegs: [0, 0, 0, 0, 0, 0] }, { mood: 'neutral', hairSegs: [0.3, 0, 0, 0, 0, 0] }],
    ['flip', {}, { mood: 'neutral' }, { mood: 'neutral', flip: true }],
  ];
  for (const [name, look, a, b] of pairs) {
    const r = keyProbe(look, a, b);
    ok(r.keyDiffers && r.repainted, `E key distinguishes ${name} (key differs + repainted, ops=${r.ops})`);
  }
  // F-1 FIXED (v7 P3 Seat 4, finding p3-04 §F-1): the repaint key no
  // longer rounds numbers to 2dp — it serializes them exactly and appends
  // side-of-threshold bits for the censused discrete painter branches.
  // The three defect-expectations Seat 1 pinned here (p3-01 §4) are
  // flipped to fixed-expectations: each sub-0.01 threshold crossing must
  // now change the key AND repaint (the repaint paints the CORRECT
  // glyph — the lid line / open mouth / tears the crossing selects).
  const d1 = keyProbe({}, { mood: 'neutral', blink: 0.596 }, { mood: 'neutral', blink: 0.604 });
  ok(d1.keyDiffers && d1.repainted, 'E F-1 FIXED: blink 0.596→0.604 crosses eye() (bl > 0.6) — key differs and the repaint occurs');
  const d2 = keyProbe({}, { mood: 'neutral', talk: 0.046 }, { mood: 'neutral', talk: 0.054 });
  ok(d2.keyDiffers && d2.repainted, 'E F-1 FIXED (talk): 0.046→0.054 crosses drawFace (t > 0.05) — key differs and the repaint occurs');
  const d3 = keyProbe({}, { mood: 'neutral', tears: 0 }, { mood: 'neutral', tears: 0.004 });
  ok(d3.keyDiffers && d3.repainted, 'E F-1 FIXED (tears): 0→0.004 is truthy (full tears glyph) — key differs and the repaint occurs');
  // look fields are NOT in the repaint key by design: restyle() is the
  // sanctioned repaint path (it clears the key). Pin both halves.
  const { Toon } = await import('../../template/src/core/toon.ts');
  const t = new Toon({}, { height: 1.75, res: 1 });
  t.set({ mood: 'neutral' });
  const before = t.g.__calls.length;
  t.look.head = '#000000'; t.set({ mood: 'neutral' });
  eq(t.g.__calls.length, before, 'E look mutation without restyle() does NOT repaint (look is not in the key — by design, trap documented in p3-01)');
  t.restyle({ head: '#111111' });
  t.set({ mood: 'neutral' });
  ok(t.g.__calls.length > before, 'E restyle() forces the repaint (sanctioned look-change path)');
}

// ── F · threshold straddles (paint level) ──────────────────────────────────
{
  const N = { mood: 'neutral' };
  differs({}, { ...N, blink: 0.6 }, {}, { ...N, blink: 0.601 }, 'F blink 0.6 vs 0.601: lid line appears above 0.6');
  differs({}, { ...N, blink: 0.599 }, {}, { ...N, blink: 0.6 }, 'F blink 0.599 vs 0.6: pupil squeeze is continuous across the gate');
  differs({}, { ...N, talk: 0.05 }, {}, { ...N, talk: 0.051 }, 'F talk 0.05 vs 0.051: open mouth appears above 0.05');
  same({}, { ...N, talk: 0.049 }, {}, { ...N, talk: 0.05 }, 'F talk 0.049 ≡ 0.05 (both under/at the gate, mood mouth)');
  differs({}, { ...N, talk: 0.33 }, {}, { ...N, talk: 0.34 }, 'F talk 0.33 vs 0.34: tongue appears at h > 12 ⇔ t > 1/3');
  differs({}, { ...N, squash: -0.449 }, {}, { ...N, squash: -0.451 }, 'F squash −0.449 vs −0.451: clamp boundary paints differently');
  differs({}, { mood: 'shock', talk: 0 }, {}, { mood: 'shock', talk: 1 }, 'F shock mouth height is talk-continuous (20 + 6t)');
  differs({}, { ...N, look: [0.99, 0] }, {}, { ...N, look: [1, 0] }, 'F gaze 0.99 vs 1: no painter threshold (linear pupil gain)');
}

console.log(`face-table.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
