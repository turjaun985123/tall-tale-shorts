// gestures tests (Agent 18) — run: bun gestures.test.mjs
// Proves, per the seat brief: every gesture's PEAK channel values match the
// GESTURE_SPEC table exactly (for the ClipFn AND for evalClip(def) — the
// catalogued def IS the default performance at the peak, because Agent 13's
// anticipation/recoil are exactly {} at their anchor instants); applaud's
// rhythm (contacts at the param frequency, count == beats); the counting
// ladder steps in sequence; determinism under shuffled evaluation order;
// no-NaN / in-envelope sweeps across the parameter grid; one-shot honesty
// (loop 'none', final state holds forever); the crossed→unfold chain; side
// mirroring; and the mechanics staging being LIVE (anticipation visible
// before the peak, recoil ringing after the hit).
import {
  COUNT_STEPS, GESTURE_DEFS, GESTURE_LIBRARY, GESTURE_SPEC, applaudClip,
  armsCrossedClip, armsCrossedFinal, armsUnfoldClip, countClip, getGestureDef,
  getGestureFn, pointAtClip, shrugGestureClip, stopPalmClip, thumbsDownClip,
  thumbsUpClip, waveHelloClip,
} from '../../template/src/core/gestures.ts';
import { evalClip } from '../../template/src/core/clips.ts';
import { POSES } from '../../template/src/core/poses.ts';
import { EXAMPLE_DURATION, friendStateAt, heroStateAt } from './example-scene.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const near = (a, b, m, e = 1e-6) => ok(typeof a === 'number' && Math.abs(a - b) <= e, `${m} (got ${a}, want ${b})`);
const canon = (v) => {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${k}:${canon(v[k])}`).join(',')}}`;
  return String(v);
};
const eqCanon = (a, b, m) => ok(canon(a) === canon(b), `${m}\n  got  ${canon(a)}\n  want ${canon(b)}`);

const MOODS = ['neutral', 'smug', 'happy', 'laugh', 'shock', 'worried', 'angry', 'sad', 'sly', 'proud',
  'tired', 'dizzy', 'determined', 'embarrassed', 'awe', 'suspicious', 'relieved', 'puzzled', 'deadpan'];
// Documented channel envelopes. Arms: AUTHORED key values are clamped to
// the rig's advisory ranges (shoulder -30..175, elbow -135..120 — proven
// exactly by the endpoint tests); sampled TRANSIENTS may exceed them
// because easing overshoot is never clamped (clips.ts contract), so the
// sweep envelope carries that headroom. The rest are shipped-content
// extremes with headroom (anticipation at intensity 2 included).
const RANGES = {
  lean: [-22, 22], bob: [-22, 18], squash: [-0.12, 0.2], headTilt: [-26, 26],
  headTurn: [-1, 1], camPitch: [-1, 1], blink: [0, 1], talk: [0, 1], sweat: [0, 1],
};
function sane(partial, label) {
  ok(partial && typeof partial === 'object', `${label}: returns an object`);
  for (const [f, v] of Object.entries(partial ?? {})) {
    if (v === undefined) continue;
    if (f === 'mood') { ok(MOODS.includes(v), `${label}: mood '${v}' is a real mood`); continue; }
    if (Array.isArray(v)) {
      ok(v.every((c) => Number.isFinite(c)), `${label}: ${f} tuple all finite`);
      if (f === 'look') ok(v.length === 2 && v.every((c) => c >= -1 - 1e-9 && c <= 1 + 1e-9), `${label}: look in [-1,1] (got ${v})`);
      if (f === 'armL' || f === 'armR') ok(v[0] >= -30 - 1e-9 && v[0] <= 195 + 1e-9 && v[1] >= -152 - 1e-9 && v[1] <= 132 + 1e-9, `${label}: ${f} in transient envelope (got ${v})`);
      continue;
    }
    if (typeof v === 'number') {
      ok(Number.isFinite(v), `${label}: ${f} finite`);
      const r = RANGES[f];
      if (r) ok(v >= r[0] - 1e-9 && v <= r[1] + 1e-9, `${label}: ${f}=${v} in [${r}]`);
    }
  }
}

/** Assert a partial carries exactly the spec's channel values. */
function checkPeak(partial, spec, label) {
  for (const [f, want] of Object.entries(spec.peak)) {
    const got = partial[f];
    if (Array.isArray(want)) {
      ok(Array.isArray(got) && got.length === want.length, `${label}: ${f} is a ${want.length}-tuple (got ${got})`);
      want.forEach((w, i) => near(got?.[i], w, `${label}: ${f}[${i}]`));
    } else if (typeof want === 'number') near(got, want, `${label}: ${f}`);
    else ok(got === want, `${label}: ${f} (got ${got}, want ${want})`);
  }
}

// ---------------------------------------------------------- registry + defs
const IDS = Object.keys(GESTURE_LIBRARY);
ok(IDS.length === 18, `18 gestures registered (got ${IDS.length})`);
ok(new Set(GESTURE_DEFS.map((d) => d.id)).size === 18, 'gesture ids unique');
eqCanon(Object.keys(GESTURE_SPEC).sort(), [...IDS].sort(), 'GESTURE_SPEC covers every gesture');
for (const def of GESTURE_DEFS) {
  ok(def.duration > 0, `${def.id}: duration > 0`);
  ok(def.loop === 'none', `${def.id}: honest loop mode 'none' (one-shot)`);
  ok(def.rootMotion && def.rootMotion.kind === 'none', `${def.id}: rootMotion none`);
  for (const [name, pd] of Object.entries(def.params ?? {})) {
    ok(pd.def >= (pd.min ?? -Infinity) && pd.def <= (pd.max ?? Infinity), `${def.id}: param ${name} default inside its range`);
  }
  eqCanon(getGestureDef(def.id), def, `${def.id}: getGestureDef round-trips`);
  ok(typeof getGestureFn(def.id) === 'function', `${def.id}: getGestureFn resolves`);
}
let threw = false;
try { getGestureFn('no_such_gesture'); } catch { threw = true; }
ok(threw, 'getGestureFn throws loud on an unknown id (Rule 8)');

// ---------------------------------------------------------- endpoints (spec table)
for (const [id, { def, fn }] of Object.entries(GESTURE_LIBRARY)) {
  const spec = GESTURE_SPEC[id];
  checkPeak(fn(spec.peakT), spec, `${id} fn @peak ${spec.peakT}`);
  if (id !== 'shrug_gesture') {
    // data clips: the catalogued def IS the default performance at the peak
    checkPeak(evalClip(def, spec.peakT), spec, `${id} def @peak ${spec.peakT}`);
  }
}
// the composed poses are the POSES bundles themselves, not re-typed numbers
eqCanon(facepalmPeakArms(), POSES.facepalm.armR, 'facepalm_gesture peak armR IS POSES.facepalm.armR');
function facepalmPeakArms() { return getGestureFn('facepalm_gesture')(0.5).armR; }
eqCanon(shrugGestureClip(GESTURE_SPEC.shrug_gesture.peakT).armL, POSES.shrug.armL, 'shrug_gesture peak armL IS POSES.shrug.armL');
eqCanon(getGestureFn('chin_stroke')(0.5).armR, POSES.think.armR, 'chin_stroke peak armR IS POSES.think.armR');

// ---------------------------------------------------------- no-NaN + envelope sweeps
const GRIDS = [
  {}, { intensity: 0 }, { intensity: 2 }, { side: -1 }, { side: 0 }, { speed: 0.5 }, { speed: 2 },
  { wags: 4 }, { wags: 5 }, { curls: 4 }, { counts: 1 }, { counts: 3 }, { beats: 8 }, { beats: 1 },
  { interval: 0.22 }, { interval: 0.6 }, { scratches: 5 }, { strokes: 4 }, { wiggles: 4 },
  { intensity: 2, side: -1, speed: 1.7 },
];
for (const [id, { def, fn }] of Object.entries(GESTURE_LIBRARY)) {
  for (const grid of GRIDS) {
    for (let t = -0.3; t <= def.duration + 1.5; t += 0.061) {
      sane(fn(t, grid), `${id} ${JSON.stringify(grid)} t=${t.toFixed(2)}`);
    }
  }
}

// ---------------------------------------------------------- applaud rhythm
function contactCenters(params) {
  // Contact time ≈ the START of each closed run (the elbow crosses -50
  // just before it lands on -52 at the contact key). Run starts are
  // uniform across contacts — run CENTRES are not, because the last
  // contact's closed run extends into the exit move.
  const fn = applaudClip;
  const dt = 0.004, dur = 4.5;
  const starts = [];
  let inRun = false;
  for (let t = 0; t <= dur; t += dt) {
    const elbow = fn(t, params).armR?.[1];
    const closed = typeof elbow === 'number' && elbow <= -50;
    if (closed && !inRun) { starts.push(t + 0.012); inRun = true; }
    if (!closed) inRun = false;
  }
  return starts;
}
{
  const c = contactCenters({});
  ok(c.length === 4, `applaud default: 4 contacts (got ${c.length}: ${c.map((x) => x.toFixed(2))})`);
  for (let i = 1; i < c.length; i++) near(c[i] - c[i - 1], 0.34, `applaud spacing ${i}`, 0.05);
  near(c[0], 0.69, 'applaud first contact at 0.35 + interval', 0.06);
  const c7 = contactCenters({ beats: 7 });
  ok(c7.length === 7, `applaud beats=7: 7 contacts (got ${c7.length})`);
  const cs = contactCenters({ interval: 0.5 });
  ok(cs.length === 4, 'applaud interval=0.5: 4 contacts');
  for (let i = 1; i < cs.length; i++) near(cs[i] - cs[i - 1], 0.5, `applaud slow spacing ${i}`, 0.05);
}

// ---------------------------------------------------------- counting ladder
for (let k = 0; k < 5; k++) {
  const out = countClip(0.45 + k * 0.42);
  eqCanon(out.armR, [...COUNT_STEPS[k]], `count step ${k + 1} armR == COUNT_STEPS[${k}]`);
}
{
  const three = countClip(0.45 + 2 * 0.42, { counts: 3 });
  eqCanon(three.armR, [...COUNT_STEPS[2]], 'counts=3: final arm is step 3');
  ok(three.mood === 'happy', 'counts=3: final count turns happy');
  const midFive = countClip(0.45 + 2 * 0.42, { counts: 5 });
  ok(midFive.mood === 'determined', 'counts=5: step 3 is still determined (not final)');
}

// ---------------------------------------------------------- side behaviour
{
  const L = pointAtClip(0.42, { side: -1 });
  eqCanon(L.armL, [92, -6], 'point_at side -1: LEFT arm points');
  eqCanon(L.armR, [12, 8], 'point_at side -1: right arm is the companion');
  near(L.look?.[0], -0.55, 'point_at side -1: gaze flips');
  near(L.headTurn, -0.15, 'point_at side -1: headTurn flips');
  const B = pointAtClip(0.42, { side: 0 });
  eqCanon(B.armL, [92, -6], 'point_at side 0: both point (L)');
  eqCanon(B.armR, [92, -6], 'point_at side 0: both point (R)');
  near(B.headTurn, 0, 'point_at side 0: head centred');
  eqCanon(waveHelloClip(0.4, { side: -1 }).armL, [150, 10], 'wave_hello side -1: left hand waves');
  const tu = thumbsUpClip(0.38, { side: 0 });
  eqCanon(tu.armL, [64, -96], 'thumbs_up side 0: both fists (L)');
  eqCanon(tu.armR, [64, -96], 'thumbs_up side 0: both fists (R)');
  const sp = stopPalmClip(0.3, { side: 0 });
  eqCanon(sp.armL, [96, -2], 'stop_palm side 0: double stop (L)');
  eqCanon(sp.armR, [96, -2], 'stop_palm side 0: double stop (R)');
}

// ---------------------------------------------------------- mechanics staging is LIVE
{
  // anticipation: before point_at's peak the body counter-leans; the bare
  // def (no staging) has NO lean there at all (builders omit it at t=0).
  const stagedLean = pointAtClip(0.25).lean;
  near(stagedLean, -4.05, 'point_at anticipation counter-lean at u=0.5', 0.3);
  ok(evalClip(getGestureDef('point_at'), 0.25).lean === undefined, 'point_at def alone: no lean at 0.25 (staging is the fn layer)');
  ok(pointAtClip(0.25, { intensity: 0 }).lean === undefined, 'point_at intensity 0: no anticipation, no lean');
  // recoil: after thumbs_down's slam the body rings on bob; the def has none.
  const ring = thumbsDownClip(0.6).bob;
  ok(typeof ring === 'number' && Math.abs(ring) > 0.05, `thumbs_down recoil rings bob after the hit (got ${ring})`);
  ok(evalClip(getGestureDef('thumbs_down'), 0.6).bob === undefined, 'thumbs_down def alone: no bob at 0.6');
  ok('squash' in stopPalmClip(0.55), 'stop_palm recoil contributes squash after the hit');
  ok(!('squash' in evalClip(getGestureDef('stop_palm'), 0.55)), 'stop_palm def alone: no squash');
}

// ---------------------------------------------------------- crossed -> unfold chain
{
  const fin = armsCrossedFinal();
  const held = armsCrossedClip(getGestureDef('arms_crossed').duration + 2);
  const start = armsUnfoldClip(0);
  for (const f of ['armL', 'armR', 'lean', 'headTilt', 'mood']) {
    eqCanon(held[f], fin[f], `arms_crossed holds armsCrossedFinal.${f} past duration`);
    eqCanon(start[f], fin[f], `arms_unfold starts at armsCrossedFinal.${f} (no pop)`);
  }
}

// ---------------------------------------------------------- one-shot honesty + holds
// The two recoil gestures converge onto the held state asymptotically
// (Agent 13's settle tail) — compare them with tolerance; every other
// gesture must hold EXACTLY.
const RECOIL_GESTURES = new Set(['thumbs_down', 'stop_palm']);
function nearPartial(a, b, m, e = 1e-4) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const x = a[k], y = b[k];
    if (Array.isArray(x) && Array.isArray(y)) x.forEach((v, i) => near(v, y[i], `${m}: ${k}[${i}]`, e));
    else if (typeof x === 'number' && typeof y === 'number') near(x, y, `${m}: ${k}`, e);
    else ok(x === y, `${m}: ${k} (got ${x}, want ${y})`);
  }
}
for (const [id, { def, fn }] of Object.entries(GESTURE_LIBRARY)) {
  if (RECOIL_GESTURES.has(id)) nearPartial(fn(def.duration + 3), fn(def.duration + 1), `${id}: final state converges (recoil tail)`);
  else eqCanon(fn(def.duration + 3), fn(def.duration + 1), `${id}: final state holds forever (one-shot)`);
  eqCanon(fn(-1), fn(-0.5), `${id}: pre-start state is stable`);
}

// ---------------------------------------------------------- speed consistency
checkPeak(pointAtClip(0.21, { speed: 2 }), GESTURE_SPEC.point_at, 'point_at speed 2 @half-peak-time');
checkPeak(applaudClip(0.35 + 0.17, { speed: 2 }), GESTURE_SPEC.applaud, 'applaud speed 2 @half-contact-time');

// ---------------------------------------------------------- determinism (shuffled order)
{
  const ts = [0, 0.13, 0.42, 0.69, 1.3, 2.13, 3.4];
  for (const [id, { fn }] of Object.entries(GESTURE_LIBRARY)) {
    const fwd = ts.map((t) => canon(fn(t, { intensity: 1.3, side: -1 })));
    const shuffledIdx = [3, 0, 6, 1, 5, 2, 4];
    const back = new Array(ts.length);
    for (const i of shuffledIdx) back[i] = canon(fn(ts[i], { intensity: 1.3, side: -1 }));
    eqCanon(back, fwd, `${id}: deterministic under shuffled evaluation`);
  }
}

// ---------------------------------------------------------- example scene smoke
ok(EXAMPLE_DURATION >= 13, 'example scene duration covers the arc');
for (let t = 0; t <= EXAMPLE_DURATION; t += 0.37) {
  sane(heroStateAt(t), `hero t=${t.toFixed(2)}`);
  sane(friendStateAt(t), `friend t=${t.toFixed(2)}`);
}
ok((heroStateAt(1.0).armR?.[0] ?? 0) > 100, 'example: hero is mid-wave at 1.0 (arm raised)');
ok(friendStateAt(5.5).mood === 'determined', 'example: friend is mid-count at 5.5 (determined)');
ok(heroStateAt(11.5).mood === 'embarrassed', 'example: hero is mid-facepalm at 11.5');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
