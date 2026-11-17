// mechanics.test.ts — Agent 13 unit tests for template/src/core/mechanics.ts.
// Run:  bun tests/13/mechanics.test.ts
// Plain assertions, no framework: exits 1 on the first failing suite count.
import {
  anticipation, drag, dragLag, exaggerate, followThrough, followThroughValue,
  overlap, recoil, squashStretch, squashStretchFactors, weightShiftPhase,
  weightShiftTo, EXAGGERATE_ARM_REST, EXAGGERATE_LIMITS,
} from '../../template/src/core/mechanics';
import type { PartialDriver } from '../../template/src/core/mechanics';
import { bodyMechanicsBigRead, bodyMechanicsReel, bodyMechanicsWalk, hopDriver } from './example-scene';

let passed = 0, failed = 0;
const failures: string[] = [];
function ok(name: string, cond: boolean, detail = '') {
  if (cond) { passed++; } else { failed++; failures.push(`${name} ${detail}`); }
}
function approx(name: string, a: number, b: number, tol = 1e-9) {
  ok(name, Number.isFinite(a) && Math.abs(a - b) <= tol, `got ${a}, want ${b} ±${tol}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// --- 1. Squash & stretch: volume (area) preservation ----------------------
for (const s of [0.55, 0.7, 0.88, 1, 1.25, 1.65]) {
  const f = squashStretchFactors(s);
  approx(`volume preserved at scaleY=${s}`, f.scaleX * f.scaleY, 1, 1e-12);
}
// clamping cannot break the law: out-of-range requests clamp, product stays 1
for (const s of [0.01, 0.2, 3, 40]) {
  const f = squashStretchFactors(s);
  approx(`volume preserved under clamp at ${s}`, f.scaleX * f.scaleY, 1, 1e-12);
}
{
  const ss = squashStretch(0.8);
  approx('squash channel = scaleY - 1', ss.squash ?? NaN, -0.2);
  approx('head offset for a squash (down, +)', ss.headOffsetY ?? NaN, 0.2 * 822 * 0.99, 1e-9);
  ok('squash pushes head down', (ss.headOffsetY ?? 0) > 0);
  const st = squashStretch(1.25);
  approx('stretch channel', st.squash ?? NaN, 0.25);
  ok('stretch lifts head (offset < 0)', (st.headOffsetY ?? 0) < 0);
  const id = squashStretch(1);
  ok('identity scale is all-zero channels', id.squash === 0 && id.bob === 0 && id.headOffsetY === 0);
}

// --- 2. Anticipation: sign law + window ------------------------------------
{
  const mid = anticipation(0.19, 0.38, { direction: 1 }); // u = 0.5, env = 1
  ok('anticipation active mid-window', (mid.lean ?? 0) !== 0);
  ok('dir +1 (act right) leans LEFT first', (mid.lean ?? 0) < 0, `lean=${mid.lean}`);
  ok('anticipation drops the body (+bob)', (mid.bob ?? 0) > 0);
  ok('anticipation pre-squashes', (mid.squash ?? 0) > 0);
  const midL = anticipation(0.19, 0.38, { direction: -1 });
  ok('dir -1 leans RIGHT first', (midL.lean ?? 0) > 0, `lean=${midL.lean}`);
  approx('mirror symmetry of the two directions', (mid.lean ?? 0) + (midL.lean ?? 0), 0, 1e-12);
  ok('silent at the action instant', eq(anticipation(0.38, 0.38, { direction: 1 }), {}));
  ok('silent before the window', eq(anticipation(0.0, 2, { direction: 1 }), {}));
  ok('silent after the action', eq(anticipation(1.2, 0.38, { direction: 1 }), {}));
  const q1 = anticipation(0.095, 0.38, {}), q3 = anticipation(0.285, 0.38, {});
  approx('pulse symmetric in the window', q1.lean ?? NaN, q3.lean ?? NaN, 1e-12);
  ok('amount 0 is silent', eq(anticipation(0.19, 0.38, { amount: 0 }), {}));
}

// --- 3. Follow-through: spring stability, settling, overshoot --------------
{
  const drv = { from: 0, to: 10, at: 1 };
  approx('follower holds `from` before the step', followThroughValue(0.5, drv), 0, 1e-12);
  approx('follower at the step start', followThroughValue(1, drv), 0, 1e-12);
  let max = -Infinity, blewUp = false;
  for (let t = 0; t <= 30; t += 0.01) {
    const v = followThroughValue(t, drv);
    if (!Number.isFinite(v) || Math.abs(v) > 20) blewUp = true;
    if (t > 1 && v > max) max = v;
  }
  ok('spring overshoots the target (follow-through read)', max > 10, `max=${max}`);
  ok('spring never blows up over 30 s of samples', !blewUp);
  approx('settles to the driver at t=30', followThroughValue(30, drv), 10, 1e-6);
  approx('settles to the driver at t=1e6', followThroughValue(1e6, drv), 10, 1e-9);
  approx('finite at t=1e9', followThroughValue(1e9, drv), 10, 1e-9);
  approx('finite at t=-1e6 (long before)', followThroughValue(-1e6, drv), 0, 1e-12);
  const part = followThrough('squash', 5, drv);
  ok('field form returns exactly one channel', Object.keys(part).length === 1 && 'squash' in part);
  approx('field form equals the scalar form', part.squash ?? NaN, followThroughValue(5, drv), 1e-12);
}

// --- 4. Overlap: per-channel clocks -----------------------------------------
{
  const driver: PartialDriver = (x) => ({ lean: x, bob: 99, armL: [x, x * 2] });
  const o = overlap(driver, 2, { lean: 0.1, armL: 0.3 });
  approx('lean read at t - 0.1', o.lean ?? NaN, 1.9, 1e-12);
  ok('arm read at t - 0.3', eq(o.armL, [1.7, 3.4]), JSON.stringify(o.armL));
  ok('unlisted channel not returned', !('bob' in o));
  const constant: PartialDriver = () => ({ lean: 7, headTilt: -3 });
  const oc = overlap(constant, 5); // default lag map
  ok('constant driver: listed channels pass through', oc.lean === 7 && oc.headTilt === -3);
  ok('constant driver: unlisted channels (bob) absent', !('bob' in oc));
}

// --- 5. Weight shift ---------------------------------------------------------
{
  // CONVENTION UPDATE (FIX-WALK D3, dispositioned by Agent 07 in p7-07):
  // walkBob was inverted pre-fix (body highest at split). The corrected
  // doctrine — body LOWEST at full split, HIGHEST at passing — flips the
  // two bob assertions below; weightShiftPhase's values ride walkBob and
  // self-corrected, exactly as fix-WALK §5 predicted.
  const split = weightShiftPhase(Math.PI / 2, { swayDeg: 4 });
  approx('full split: weight fully committed', split.lean ?? NaN, 4, 1e-12);
  approx('full split: body lowest (bob max)', split.bob ?? NaN, 1.7, 1e-12);
  const passing = weightShiftPhase(0, { swayDeg: 4, bobPx: 2 });
  approx('passing: lean centred', passing.lean ?? NaN, 0, 1e-12);
  approx('passing: body highest (bob 0)', passing.bob ?? NaN, 0, 1e-12);
  ok('phase echoed for set()', split.phase === Math.PI / 2);
  approx('transfer holds the start lean', weightShiftTo(-2, 6, 0.4, { at: 0.5, duration: 0.4 }).lean ?? NaN, -2, 1e-12);
  approx('transfer lands on the target lean', weightShiftTo(-2, 6, 2, { at: 0.5, duration: 0.4 }).lean ?? NaN, 6, 1e-12);
  approx('transfer midpoint is the mean lean', weightShiftTo(-2, 6, 0.7, { at: 0.5, duration: 0.4 }).lean ?? NaN, 2, 1e-9);
}

// --- 6. Recoil: mass law + settle behaviour ----------------------------------
{
  ok('silent before the hit', eq(recoil(0.5, 1, 1, 1), {}));
  ok('silent at the hit', eq(recoil(1, 1, 1, 1), {}));
  // first settle crest is at dt = 1/(2·freq): the ring's largest excursion
  const crest = 1 + 1 / (2 * 2.7);
  const light = recoil(crest, 1, 1, 0.5), heavy = recoil(crest, 1, 1, 2);
  approx('mass law: light rings 4x the heavy', (light.lean ?? 0) / (heavy.lean ?? 1), 4, 1e-9);
  ok('recoil leans WITH the blow (dir +1)', (light.lean ?? 0) > 0);
  ok('head counter-tilts against the blow', (light.headTilt ?? 0) < 0);
  const flipped = recoil(crest, 1, 1, 0.5, { direction: -1 });
  approx('direction flips the lean', flipped.lean ?? NaN, -(light.lean ?? 0), 1e-12);
  approx('ring is gone at t=+60 s', recoil(61, 1, 4, 0.25).lean ?? NaN, 0, 1e-9);
  ok('ring finite at extreme t', Number.isFinite(recoil(1e9, 1, 4, 0.25).lean ?? NaN));
  ok('zero impulse is silent', eq(recoil(1.5, 1, 0, 1), {}));
}

// --- 7. Drag: bounded, speed-driven lag ---------------------------------------
{
  const still = dragLag(() => 5, 3);
  approx('still driver: lag = baseLag', still.lag, 0.035, 1e-12);
  approx('still driver: velocity 0', still.velocity, 0, 1e-12);
  const ramp = dragLag((x) => 100 * x, 3);
  ok('moving driver: lag grows past base', ramp.lag > still.lag, `lag=${ramp.lag}`);
  approx('lag is capped at maxLag', dragLag((x) => 1e7 * x, 3).lag, 0.18, 1e-12);
  const driver: PartialDriver = (x) => ({ lean: 40 * x, headTurn: x, look: [x, 0] });
  const d = drag(driver, 2, { velocityField: 'lean' });
  const { lag } = dragLag((x) => 40 * x, 2);
  approx('dragged head reads the driver at t - lag', d.headTurn ?? NaN, 2 - lag, 1e-9);
  ok('unlisted channel (lean itself) not dragged', !('lean' in d));
  ok('drag of a constant driver is the driver', eq(drag(() => ({ headTurn: 0.5 }), 9), { headTurn: 0.5 }));
}

// --- 8. Exaggerate: scaling law + clamps + purity ------------------------------
{
  const input = {
    mood: 'angry' as const, legs: 'stand' as const, phase: 2.2, blink: 1, camPitch: 0.4,
    lean: 10, headTilt: -8, bob: 5, squash: 0.1, talk: 0.4, sweat: 0.3, look: [0.4, -0.2] as [number, number],
    armL: [58, -54] as [number, number], armR: [200, 300] as [number, number],
  };
  const snapshot = JSON.stringify(input);
  const x2 = exaggerate(input, 2);
  approx('lean scales x2', x2.lean ?? NaN, 20, 1e-12);
  approx('headTilt scales x2', x2.headTilt ?? NaN, -16, 1e-12);
  approx('bob scales x2', x2.bob ?? NaN, 10, 1e-12);
  approx('squash scales x2', x2.squash ?? NaN, 0.2, 1e-12);
  approx('talk scales x2', x2.talk ?? NaN, 0.8, 1e-12);
  ok('look scales per axis', eq(x2.look, [0.8, -0.4]));
  ok('arms scale as departures from rest', eq(x2.armL, [
    EXAGGERATE_ARM_REST[0] + (58 - EXAGGERATE_ARM_REST[0]) * 2,
    EXAGGERATE_ARM_REST[1] + (-54 - EXAGGERATE_ARM_REST[1]) * 2,
  ]), JSON.stringify(x2.armL));
  ok('shoulder clamped to the rig envelope', (x2.armR?.[0] ?? NaN) === EXAGGERATE_LIMITS.armShoulder[1]);
  ok('elbow clamped to the rig envelope', (x2.armR?.[1] ?? NaN) === EXAGGERATE_LIMITS.armElbow[1]);
  ok('mood untouched', x2.mood === 'angry');
  ok('phase untouched (distance law)', x2.phase === 2.2);
  ok('blink untouched (timing mask)', x2.blink === 1);
  ok('camPitch untouched (camera, not acting)', x2.camPitch === 0.4);
  ok('input never mutated', JSON.stringify(input) === snapshot);
  const wild = exaggerate({ lean: 100, headTurn: -5, squash: 2, look: [9, 9], talk: 4 }, 3);
  ok('lean clamped', wild.lean === EXAGGERATE_LIMITS.lean[1]);
  ok('headTurn clamped', wild.headTurn === EXAGGERATE_LIMITS.headTurn[0]);
  ok('squash clamped', wild.squash === EXAGGERATE_LIMITS.squash[1]);
  ok('look clamped both axes', eq(wild.look, [1, 1]));
  ok('talk clamped to 1', wild.talk === 1);
  ok('k = 0 returns neutral channels', exaggerate({ lean: 9, armL: [90, 90] }, 0).lean === 0);
  ok('k = 0 returns the rest arms', eq(exaggerate({ armL: [90, 90] }, 0).armL, [...EXAGGERATE_ARM_REST]));
  ok('k = 1 is the identity on safe values', eq(exaggerate({ lean: 5, squash: 0.1 }, 1), { lean: 5, squash: 0.1 }));
  ok('null input is an empty partial', eq(exaggerate(null, 2), {}));
  ok('boolean tears pass through unscaled', exaggerate({ tears: true }, 3).tears === true);
}

// --- 9. Determinism: shuffled / out-of-order evaluation -----------------------
{
  const driver: PartialDriver = (x) => ({ lean: Math.sin(x * 2) * 8, headTurn: Math.cos(x), armL: [x * 3, -x] });
  const probes: Array<[string, () => unknown]> = [
    ['anticipation', () => anticipation(0.19, 0.38, { direction: 1, amount: 1.3 })],
    ['squashStretch', () => squashStretch(0.83)],
    ['followThrough', () => followThrough('bob', 2.7, { from: -4, to: 3, at: 0.9 })],
    ['overlap', () => overlap(driver, 2.7)],
    ['weightShiftPhase', () => weightShiftPhase(4.1, { swayDeg: 5 })],
    ['weightShiftTo', () => weightShiftTo(-3, 5, 2.7, { at: 1, duration: 0.8 })],
    ['recoil', () => recoil(2.7, 1.1, 1.6, 0.7)],
    ['drag', () => drag(driver, 2.7)],
    ['exaggerate', () => exaggerate({ lean: 7, armR: [40, -20] }, 1.8)],
    ['reel', () => bodyMechanicsReel(1.03)],
    ['walk', () => bodyMechanicsWalk(2.4)],
  ];
  const forward = probes.map(([, f]) => f());
  // evaluate everything again in reverse order, then interleaved with noise calls
  const reversed = [...probes].reverse().map(([, f]) => f()).reverse();
  for (const [, f] of probes) { f(); f(); }
  const again = probes.map(([, f]) => f());
  probes.forEach(([name], i) => {
    ok(`deterministic under reversed eval order: ${name}`, eq(forward[i], reversed[i]));
    ok(`deterministic after repeated eval: ${name}`, eq(forward[i], again[i]));
  });
  ok('example big read: clamps held in the staged demo',
    Math.abs(bodyMechanicsBigRead.lean ?? 0) <= 24 && (bodyMechanicsBigRead.armL?.[0] ?? 0) <= 175);
  ok('hop driver is pure', eq(hopDriver(0.5), hopDriver(0.5)));
}

console.log(`mechanics.test: ${passed} passed, ${failed} failed`);
for (const f of failures) console.log(`  FAIL ${f}`);
if (failed > 0) throw new Error(`${failed} mechanics assertion(s) failed`);
console.log('MECHANICS TESTS PASSED');
