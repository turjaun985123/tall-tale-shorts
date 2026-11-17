// V6 Agent 16 — face.ts unit tests (bun, no captures).
//
// Run:  bun tests/16/face.test.mjs        (from the skill root)
//
// Hand-computed expectations (worked from the source, not from the code):
//  · snap(u) = 1 − (1−u)^4  → snap(0.5) = 0.9375. smootherstep(0.5) = 0.5.
//  · gazeTrack defaults: saccade 0.06 s, headDelay 0.07, headSecs 0.34,
//    headShare 0.55. Key at t=1 to look [1, 0.2]: eyes land at 1.06 with
//    look EXACTLY [1, 0.2] while the head has not started (window opens at
//    1.07, headTurn still 0) — the pursuit-lag assertion. Head lands at
//    1.41 on 1 · 0.55 = 0.55; mid-head (t=1.24, u=0.5) it is 0.275.
//  · moodCue's mask: blink triangle peaks at 1 EXACTLY on the swap, squash
//    −0.02, headTilt +2 at the centre (motion.ts). expressionTrack at
//    accent 1 must equal moodCue bit-for-bit; expressionBlend's endpoints
//    must be pure (from-mood / to-mood with zeroed accents outside the mask).
//  · gazeAt with an axis-aligned camera (fwd (0,0,−1), right (1,0,0)):
//    head at (0, 1.4, 0) for pos (0,0,0), height 1.75 (1.75 · 0.8 = 1.4).
//    Target (2.906, 1.4, −4): dx/dz = 0.7265 = tan 36° → headTurn 1,
//    look[0] clamped to 1 from (36 − 20)/10 = 1.6. Target dy 0.42042 over
//    dz 4: tan⁻¹(0.1051) = 6° → look[1] = 6/12 = 0.5.
import {
  gazeTrack, gazePursuit, gazeAt, blinkTrack, blinkOnAnchors,
  expressionTrack, expressionBlend, expressionDef, browEmphasis, BROW_TABLE, combineFace,
} from '../../template/src/core/face.ts';
import { evalClip } from '../../template/src/core/clips.ts';
import { moodCue } from '../../template/src/core/motion.ts';
import { rnd } from '../../template/src/core/lib.ts';
// The 19 moods, copied from toon.ts's Mood union (toon.ts:45) — NOT imported:
// toon.ts pulls the 'three' package at runtime, which the template resolves
// from its vendor dir at build time, not from node_modules. (face.ts itself
// imports toon type-only, so it loads cleanly.) BROW_TABLE's coverage of the
// real union is additionally enforced by tsc: it is a Record<Mood, BrowRow>.
const MOODS = ['neutral', 'smug', 'happy', 'laugh', 'shock', 'worried', 'angry', 'sad', 'sly', 'proud',
  'tired', 'dizzy', 'determined', 'embarrassed', 'awe', 'suspicious', 'relieved', 'puzzled', 'deadpan'];

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL', msg); } };
const eq = (a, b, msg) => ok(a === b, `${msg} — got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const near = (a, b, eps, msg) => ok(typeof a === 'number' && Math.abs(a - b) <= eps, `${msg} — got ${a}, want ${b} ±${eps}`);
const throws = (fn, msg) => { try { fn(); ok(false, msg + ' — did not throw'); } catch { pass++; } };

// ── 1 · gazeTrack: pursuit lag (eyes land before the head starts) ──────────
{
  const g = gazeTrack([{ t: 0, look: [0, 0] }, { t: 1, look: [1, 0.2] }]);
  eq(g(0.5).look[0], 0, 'gaze holds before the stimulus');
  eq(g(0.5).headTurn, 0, 'head holds before the stimulus');
  near(g(1.03).look[0], 0.9375, 1e-9, 'mid-saccade look[0] = snap(0.5)');
  near(g(1.03).look[1], 0.1875, 1e-9, 'mid-saccade look[1] = 0.2 · snap(0.5)');
  eq(g(1.06).look[0], 1, 'EYES ON TARGET at saccade end (t=1.06)');
  eq(g(1.06).look[1], 0.2, 'eyes on target vertically at 1.06');
  eq(g(1.06).headTurn, 0, 'HEAD HAS NOT MOVED at 1.06 — pursuit lag proven');
  near(g(1.24).headTurn, 0.275, 1e-9, 'mid-head = 0.55 · smootherstep(0.5)');
  near(g(1.41).headTurn, 0.55, 1e-9, 'head lands at 1.41 on look[0] · headShare');
  const g2 = gazeTrack([{ t: 0, look: [0, 0], headTurn: 0 }, { t: 1, look: [-1, 0], headTurn: -0.9 }]);
  near(g2(1.41).headTurn, -0.9, 1e-9, 'an authored headTurn overrides the derivation');
  const g3 = gazeTrack([{ t: 2, look: [0.4, -0.4] }], { fromLook: [-0.2, 0.1], fromHeadTurn: 0.3 });
  eq(g3(0).look[0], -0.2, 'fromLook holds before the first key');
  eq(g3(0).headTurn, 0.3, 'fromHeadTurn holds before the first key');
  throws(() => gazeTrack([]), 'gazeTrack([]) throws');
}

// ── 2 · gazePursuit: stepped eyes, cruising head ───────────────────────────
{
  const step = (t) => ({ look: t < 2 ? [0, 0] : [0.8, 0] });
  const p = gazePursuit(step); // every 0.3 → first grid sample of the step is 2.1
  near(p(2.13).look[0], 0.75, 1e-9, 'pursuit mid-saccade = 0.8 · snap(0.5)');
  eq(p(2.16).look[0], 0.8, 'pursuit eyes on the stepped target at 2.16');
  eq(p(2.16).headTurn, 0, 'pursuit head still at the old fixation at 2.16');
  near(p(4).headTurn, 0.44, 1e-9, 'pursuit head settles on 0.8 · 0.55');
  throws(() => gazePursuit(step, { saccadeEvery: 0 }), 'gazePursuit saccadeEvery 0 throws');
}

// ── 3 · blink: mask == 1 exactly at anchors; cadence; rate ────────────────
{
  const a = blinkOnAnchors([2.0, 5.0]);
  eq(a(2.0).blink, 1, 'anchor blink == 1 EXACTLY at the anchor');
  eq(a(5.0).blink, 1, 'second anchor blink == 1 exactly');
  eq(a(2.03).blink, 1, 'blink still 1 inside the closed plateau');
  eq(a(2.5).blink, 0, 'blink 0 between anchors');
  eq(a(2.2).blink, 0, 'blink 0 after the mask closes');
  const b = blinkTrack({ seed: 3 });
  let plateaus = 0, wasIn = false, sawFull = false;
  for (let t = 0; t <= 12; t += 0.005) {
    const v = b(t).blink;
    if (v === 1) { sawFull = true; if (!wasIn) { plateaus++; wasIn = true; } } else wasIn = false;
    ok(v >= 0 && v <= 1, 'ambient blink in [0,1]');
  }
  ok(sawFull, 'ambient cadence reaches full blinks');
  ok(plateaus >= 2 && plateaus <= 6, `ambient plateaus in 12 s plausible (got ${plateaus})`);
  const b2 = blinkTrack({ seed: 3 });
  for (let t = 0; t <= 12; t += 0.37) eq(b(t).blink, b2(t).blink, 'same seed → identical cadence');
  const b4 = blinkTrack({ seed: 4 });
  let differs = false;
  for (let t = 0; t <= 20; t += 0.01) if (b(t).blink !== b4(t).blink) { differs = true; break; }
  ok(differs, 'a different seed gives a different pattern');
  const count = (fn) => { let n = 0, w = false; for (let t = 0; t <= 30; t += 0.004) { const v = fn(t).blink === 1; if (v && !w) n++; w = v; } return n; };
  ok(count(blinkTrack({ seed: 1, rate: 2 })) > count(blinkTrack({ seed: 1, rate: 1 })) * 1.4, 'rate 2 blinks ~twice as often');
  eq(blinkTrack({ seed: 9, anchors: [7.77] })(7.77).blink, 1, 'blinkTrack anchor peaks at exactly 1 on the anchor');
  throws(() => blinkTrack({ closed: 0 }), 'blinkTrack closed 0 throws');
}

// ── 4 · expression: moodCue parity, mask peaks, pure endpoints ─────────────
{
  const keys = [[0, 'neutral'], [1, 'shock', 0.2], [2.5, 'worried'], [4, 'happy', 0.1]];
  const ex = expressionTrack(keys);
  for (let t = 0; t <= 5; t += 0.013) {
    const a = ex(t), m = moodCue(keys, t);
    eq(a.mood, m.mood, 'expressionTrack mood == moodCue');
    near(a.blink, m.blink, 1e-12, 'expressionTrack blink == moodCue (bit-for-bit grammar)');
    near(a.squash, m.squash, 1e-12, 'expressionTrack squash == moodCue');
    near(a.headTilt, m.headTilt, 1e-12, 'expressionTrack headTilt == moodCue');
  }
  const loud = expressionTrack(keys, { accent: 2 });
  eq(loud(1).blink, 1, 'mask blink == 1 EXACTLY at the swap instant');
  eq(loud(1).squash, -0.04, 'accent 2 doubles the squash dip');
  eq(loud(1).headTilt, 4, 'accent 2 doubles the tilt lift');
  const bl = expressionBlend('neutral', 'shock', 1);
  const before = bl(0.2), after = bl(3);
  eq(before.mood, 'neutral', 'blend holds the from-mood before the swap');
  eq(before.blink, 0, 'blend endpoint pure: blink 0 before');
  eq(before.squash, 0, 'blend endpoint pure: squash 0 before');
  eq(before.headTilt, 0, 'blend endpoint pure: headTilt 0 before');
  eq(after.mood, 'shock', 'blend holds the to-mood after the swap');
  eq(after.blink, 0, 'blend endpoint pure: blink 0 after');
  eq(after.squash, 0, 'blend endpoint pure: squash 0 after');
  eq(bl(1).blink, 1, 'blend mask == 1 exactly at the swap');
  eq(bl(1).mood, 'shock', 'the mood steps AT the swap instant');
  const held = expressionTrack([{ t: 0, mood: 'neutral', look: [0.5, 0] }, { t: 1, mood: 'sly', blink: 0.8 }]);
  eq(held(0.5).look[0], 0.5, 'a beat look is HELD (state, not mask)');
  eq(held(2).blink, 0.8, 'a beat blink is HELD after its beat (mask has decayed)');
  throws(() => expressionTrack([]), 'expressionTrack([]) throws');
}

// ── 5 · expressionDef: the data form evaluates identically ────────────────
{
  const keys = [[0, 'neutral'], [1, 'shock', 0.2], [2.5, 'sad']];
  const def = expressionDef(keys, { duration: 5 });
  const fn = expressionTrack(keys);
  for (let t = 0; t <= 4; t += 0.017) {
    const a = evalClip(def, t), b = fn(t);
    eq(a.mood, b.mood, 'def mood == ClipFn mood');
    near(a.blink, b.blink, 1e-6, 'def blink == ClipFn blink (triangle on the scalar track)');
    near(a.squash, b.squash, 1e-6, 'def squash == ClipFn squash');
    near(a.headTilt, b.headTilt, 1e-6, 'def headTilt == ClipFn headTilt');
  }
  eq(def.tracks[0].kind, 'face', 'def leads with a face track');
  ok(!('blink' in (def.tracks[0].keys[1] ?? {})), 'def face keys carry NO mask blink (P1-C rule)');
  const heldDef = expressionDef([{ t: 0, mood: 'neutral' }, { t: 1, mood: 'tired', blink: 0.8 }]);
  eq(heldDef.tracks[0].keys[1].blink, 0.8, 'an authored HELD blink stays on the face key');
  throws(() => expressionDef([[0, 'neutral'], [0.1, 'shock'], [0.18, 'sad']]), 'dense swaps throw in the def form');
}

// ── 6 · browEmphasis + BROW_TABLE ──────────────────────────────────────────
{
  eq(Object.keys(BROW_TABLE).length, MOODS.length, 'BROW_TABLE covers every mood');
  for (const m of MOODS) ok(BROW_TABLE[m] && typeof BROW_TABLE[m].lift === 'number', `BROW_TABLE row for ${m}`);
  eq(BROW_TABLE.shock.lift, 24, 'shock brow lift matches drawFace');
  eq(BROW_TABLE.angry.tilt, 22, 'angry brow tilt matches drawFace');
  const be = browEmphasis('angry', 2.0); // settle 0.28, accent 0.35 + 1.25·0.75 = 1.2875
  eq(be(1.0).mood, 'angry', 'browEmphasis holds the mood outside the beat');
  eq(be(1.73).mood, 'neutral', 'the face relaxes into the settle window');
  eq(be(2.0).mood, 'angry', 'the mood re-asserts at the anchor');
  eq(be(2.0).blink, 1, 'the re-assertion is blink-masked (== 1 at the anchor)');
  near(be(2.0).squash, -0.02 * 1.2875, 1e-9, 'the accent scales with intensity');
  const off = browEmphasis('angry', 2.0, { intensity: 0 });
  eq(off(2.0).mood, 'angry', 'intensity 0 still holds the mood');
  eq(off(2.0).blink, undefined, 'intensity 0 is an honest no-op (no mask)');
  throws(() => browEmphasis('happy', []), 'browEmphasis with no anchors throws');
}

// ── 7 · gazeAt ─────────────────────────────────────────────────────────────
{
  const cam = { pos: { x: 0, y: 1.4, z: 8 }, look: { x: 0, y: 1.4, z: 0 } };
  const sub = { pos: { x: 0, y: 0, z: 0 }, height: 1.75 };
  const ahead = gazeAt(sub, { x: 0, y: 1.4, z: -5 }, cam);
  eq(ahead.look[0], 0, 'dead ahead: look[0] 0'); near(ahead.look[1], 0, 1e-9, 'dead ahead: look[1] 0');
  eq(ahead.headTurn, 0, 'dead ahead: headTurn 0'); eq(ahead.behind, false, 'dead ahead: not behind');
  near(ahead.head.y, 1.4, 1e-12, 'head point = pos + 0.8 · height');
  const side = gazeAt(sub, { x: 2.906, y: 1.4, z: -4 }, cam);
  near(side.angleDeg[0], 36, 0.01, 'side target yaw = 36°');
  near(side.headTurn, 1, 1e-3, 'headTurn saturates at 36°');
  eq(side.look[0], 1, 'pupils pin past the head share (36 − 20)/10 → clamp 1');
  const up = gazeAt(sub, { x: 0, y: 1.4 + 0.42042, z: -4 }, cam);
  near(up.look[1], 0.5, 0.01, 'a 6° elevation is half the pupil range');
  eq(gazeAt(sub, { x: 0, y: 1.4, z: 5 }, cam).behind, true, 'a target behind the camera plane reports behind');
  const framed = gazeAt(sub, { x: 0, y: 1.4, z: -5 }, { ...cam, fov: 36 });
  eq(framed.inFrame, true, 'centred target is in frame');
  eq(gazeAt(sub, { x: 10, y: 1.4, z: -5 }, { ...cam, fov: 36 }).inFrame, false, 'a wide target is out of frame');
  const zero = gazeAt(sub, { x: 0, y: 1.4, z: 0 }, cam);
  eq(zero.look[0], 0, 'zero-distance target: centred'); eq(zero.behind, false, 'zero-distance target: not behind');
}

// ── 8 · combineFace: blink max-merges, the rest last-wins ─────────────────
{
  const combo = combineFace(blinkTrack({ seed: 2 }), expressionBlend('neutral', 'shock', 3));
  eq(combo(3).blink, 1, 'the expression mask survives layering (max-merge)');
  eq(combo(3).mood, 'shock', 'mood comes from the later clip');
  const amb = blinkTrack({ seed: 2 });
  let tFull = -1;
  for (let t = 0; t <= 12; t += 0.005) if (amb(t).blink === 1) { tFull = t; break; }
  ok(tFull > 0 && combo(tFull).blink === 1, 'an ambient full blink survives layering');
}

// ── 9 · determinism: evaluation order never matters ───────────────────────
{
  const fns = [
    gazeTrack([{ t: 0, look: [0, 0] }, { t: 1.5, look: [0.7, -0.3] }, { t: 3, look: [-0.5, 0.2] }]),
    gazePursuit((t) => ({ look: [Math.sin(t), Math.cos(t * 0.7) * 0.5] })),
    blinkTrack({ seed: 7, anchors: [2.2] }),
    expressionTrack([[0, 'neutral'], [1.2, 'awe'], [2.8, 'suspicious', 0.24]]),
    browEmphasis('determined', [1.1, 3.3]),
  ];
  const times = [3.7, 0.2, 5.5, 1.1, 2.9];
  for (const fn of fns) {
    const fwd = times.map((t) => JSON.stringify(fn(t)));
    const rev = [...times].reverse().map((t) => JSON.stringify(fn(t))).reverse();
    eq(JSON.stringify(fwd), JSON.stringify(rev), 'out-of-order evaluation is identical (pure functions)');
  }
}

// ── 10 · fuzz: channel range safety under seeded random params ────────────
{
  const R = (i, a, b) => a + rnd(i) * (b - a);
  for (let i = 0; i < 300; i++) {
    const moodA = MOODS[Math.floor(rnd(i * 3 + 1) * MOODS.length) % MOODS.length];
    const moodB = MOODS[Math.floor(rnd(i * 5 + 2) * MOODS.length) % MOODS.length];
    const fns = [
      gazeTrack([{ t: 0, look: [R(i, -1.5, 1.5), R(i + 9, -1.5, 1.5)] }, { t: R(i + 1, 0.2, 3), look: [R(i + 2, -1.5, 1.5), R(i + 3, -1.5, 1.5)] }],
        { saccadeSecs: R(i + 4, 0.02, 0.3), headSecs: R(i + 5, 0.1, 0.9), headDelay: R(i + 6, 0, 0.3), headShare: R(i + 7, 0, 1) }),
      blinkTrack({ seed: R(i + 8, 0, 100), rate: R(i + 10, 0.25, 4) }),
      expressionTrack([[0, moodA], [R(i + 11, 0.3, 3), moodB]], { accent: R(i + 12, 0, 2) }),
      browEmphasis(moodA, R(i + 13, 0.5, 4), { intensity: R(i + 14, 0, 1) }),
    ];
    const t = R(i + 15, 0, 8);
    for (const fn of fns) {
      const v = fn(t);
      if (v.look) { ok(Math.abs(v.look[0]) <= 1 && Math.abs(v.look[1]) <= 1, 'fuzz: look within ±1'); }
      if (v.headTurn !== undefined) ok(Math.abs(v.headTurn) <= 1, 'fuzz: headTurn within ±1');
      if (v.blink !== undefined) ok(v.blink >= 0 && v.blink <= 1, 'fuzz: blink within [0,1]');
      if (v.squash !== undefined) ok(v.squash >= -0.041 && v.squash <= 0.001, 'fuzz: squash within accent bounds');
      if (v.headTilt !== undefined) ok(v.headTilt >= -0.001 && v.headTilt <= 4.01, 'fuzz: headTilt within accent bounds');
      if (v.mood !== undefined) ok(MOODS.includes(v.mood), 'fuzz: mood is a real Mood');
      for (const val of Object.values(v)) {
        if (typeof val === 'number') ok(Number.isFinite(val), 'fuzz: no NaN/Infinity');
        if (Array.isArray(val)) for (const n of val) ok(Number.isFinite(n), 'fuzz: no NaN in tuples');
      }
    }
    const gz = gazeAt(
      { pos: { x: R(i + 20, -8, 8), y: 0, z: R(i + 21, -8, 8) }, height: R(i + 22, 1.1, 2) },
      { x: R(i + 23, -10, 10), y: R(i + 24, 0, 4), z: R(i + 25, -10, 10) },
      { pos: { x: R(i + 26, -6, 6), y: R(i + 27, 1, 3), z: R(i + 28, 4, 12) }, look: { x: 0, y: 1.4, z: 0 }, fov: 36 });
    ok(Math.abs(gz.look[0]) <= 1 && Math.abs(gz.look[1]) <= 1 && Math.abs(gz.headTurn) <= 1, 'fuzz: gazeAt outputs clamped');
    ok(Number.isFinite(gz.angleDeg[0]) && Number.isFinite(gz.angleDeg[1]), 'fuzz: gazeAt angles finite');
  }
}

console.log(`\nface.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
