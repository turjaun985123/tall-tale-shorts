// tests/07 — Agent 07 seam (a) FOOT-LOCK: painter-side proof.
// Run: cd tests/07 && NODE_PATH="$PWD/nm" bun footlock.test.mjs
//
// Three levels, all against the REAL modules:
//  (1) gaitSweep (lib.ts) — the shared profile's shape: linear through
//      contact, ±1 at the contact edges, −sin return in flight,
//      continuous at the boundaries.
//  (2) The REAL drawToon leg painter through a recording 2D context:
//      with strideU set, the stance foot's WORLD x (body advance +
//      painted ellipse centre) stays constant through each contact at
//      production stride; without strideU the same harness measures
//      the legacy ~306-unit slide (the harness itself is honest).
//  (3) Emission: locoState stays stride-agnostic bare; gait clips, the
//      driver and decel emit strideU; pivot turns do not (documented).
import { gaitSweep, TAU } from '../../template/src/core/lib.ts';
import { drawToon } from '../../template/src/core/toon.ts';
import { walkPhase } from '../../template/src/core/motion.ts';
import {
  WALK_STYLES, locoState, walkCycle, decelClip, locomotion, turnClip,
  footOffsetX, stanceSide, stageUnitsPerMetre,
} from '../../template/src/core/locomotion.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);

// ---------------------------------------------------------------- (1)
{
  near(gaitSweep(0), 0, 1e-12, 'sweep(0) = 0 (foot under hip at contact centre)');
  near(gaitSweep(-Math.PI / 2), 1, 1e-12, 'sweep(−π/2) = +1 (planted a half-stride ahead)');
  near(gaitSweep(Math.PI / 2), -1, 1e-12, 'sweep(+π/2) = −1 (toe-off a half-stride behind)');
  near(gaitSweep(Math.PI), 0, 1e-12, 'sweep(π) = 0 (mid-flight)');
  for (let i = 0; i <= 40; i++) {
    const th = -Math.PI / 2 + (i / 40) * Math.PI;
    near(gaitSweep(th), -th / (Math.PI / 2), 1e-12, `contact linearity at θ=${th.toFixed(2)}`);
  }
  for (const th of [2.0, 2.6, 3.1, -2.0, -2.6, -3.1, 4.2, -4.2]) {
    near(gaitSweep(th), -Math.sin(th), 1e-12, `flight return −sin at θ=${th}`);
  }
  const e = 1e-7;
  near(gaitSweep(Math.PI / 2 - e), gaitSweep(Math.PI / 2 + e), 1e-5, 'continuous at +π/2');
  near(gaitSweep(-Math.PI / 2 - e), gaitSweep(-Math.PI / 2 + e), 1e-5, 'continuous at −π/2');
  near(gaitSweep(Math.PI - e), gaitSweep(Math.PI + e), 1e-5, 'continuous across the ±π wrap');
  // the cancellation identity: sweep rate through contact == −body rate
  const h = 1e-6, th = 0.31;
  near((gaitSweep(th + h) - gaitSweep(th - h)) / (2 * h), -2 / Math.PI, 1e-4, 'contact sweep rate = −2/π per rad (× strideU/2 × π/strideU = −1 × body rate)');
}

// ------------------------------------------------------- recording ctx
globalThis.Path2D = class {
  moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {}
  ellipse() {} arc() {} rect() {} roundRect() {}
};
function recordingCtx() {
  const ellipses = [];
  let m = [1, 0, 0, 1, 0, 0]; const stack = [];
  const mul = (n) => { const [a, b, c, d, e, f] = m; m = [
    a * n[0] + c * n[1], b * n[0] + d * n[1], a * n[2] + c * n[3], b * n[2] + d * n[3],
    a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f]; };
  const g = {
    ellipses,
    save: () => stack.push([...m]), restore: () => { m = stack.pop() ?? m; },
    translate: (x, y) => mul([1, 0, 0, 1, x, y]),
    rotate: (a) => mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]),
    scale: (x, y) => mul([x, 0, 0, y, 0, 0]),
    setTransform: (a, b, c, d, e, f) => { m = [a, b, c, d, e, f]; },
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, quadraticCurveTo: () => {},
    bezierCurveTo: () => {}, closePath: () => {}, rect: () => {}, roundRect: () => {},
    arc: () => {}, fill: () => {}, stroke: () => {}, clip: () => {},
    fillRect: () => {}, strokeRect: () => {}, fillText: () => {}, setLineDash: () => {},
    ellipse: (x, y, rx, ry) => { ellipses.push({ x: x * m[0] + y * m[2] + m[4], y: x * m[1] + y * m[3] + m[5], rx, ry }); },
  };
  return g;
}
/** feet painted by one drawToon walk frame: [L, R] ellipse centres (stage coords) */
function feetOf(state) {
  const g = recordingCtx();
  drawToon(g, {}, state);
  const feet = g.ellipses.filter((e2) => e2.rx === 20 && e2.ry === 10);
  if (feet.length !== 2) throw new Error(`expected 2 foot ellipses, got ${feet.length}`);
  return feet; // leg() order: L first, then R
}

// ---------------------------------------------------------------- (2)
{
  const strideM = 0.6125, strideU = strideM * stageUnitsPerMetre(1.75);
  const measure = (withLock) => {
    let maxDrift = 0, side0 = null, w0 = 0;
    for (let d = 0; d <= 3 * strideM; d += strideM / 240) {
      const phase = walkPhase(d, strideM);
      const distU = d * stageUnitsPerMetre(1.75);
      const feet = feetOf({ legs: 'walk', phase, ...(withLock ? { strideU } : {}) });
      const side = stanceSide(phase);
      const foot = feet[side < 0 ? 0 : 1];
      const world = distU + (foot.x - 256);
      if (side !== side0) { side0 = side; w0 = world; }
      maxDrift = Math.max(maxDrift, Math.abs(world - w0));
    }
    return maxDrift;
  };
  const locked = measure(true), legacy = measure(false);
  console.log(`  [painter] production-stride stance drift through real drawToon: locked ${locked.toFixed(4)} units, legacy ${legacy.toFixed(1)} units`);
  ok(locked < 1, `painter stance drift with strideU < 1 unit (got ${locked})`);
  ok(legacy > 250 && legacy < 360, `same harness without strideU measures the legacy slide (got ${legacy.toFixed(1)})`);

  // legacy branch untouched: painted centres == footOffsetX transcription
  for (const phase of [0, 0.7, 1.9, 3.3, 4.4, 5.9]) {
    const feet = feetOf({ legs: 'walk', phase });
    near(feet[0].x - 256, footOffsetX(phase, 'walk', -1), 1e-9, `legacy L foot == transcription at phase ${phase}`);
    near(feet[1].x - 256, footOffsetX(phase, 'walk', 1), 1e-9, `legacy R foot == transcription at phase ${phase}`);
    const feetL = feetOf({ legs: 'walk', phase, strideU });
    near(feetL[0].x - 256, footOffsetX(phase, 'walk', -1, strideU), 1e-9, `locked L foot == transcription at phase ${phase}`);
    near(feetL[1].x - 256, footOffsetX(phase, 'walk', 1, strideU), 1e-9, `locked R foot == transcription at phase ${phase}`);
  }
  // run gait locks too
  const runU = 0.98 * stageUnitsPerMetre(1.75);
  const feet = feetOf({ legs: 'run', phase: 0.4, strideU: runU });
  near(feet[0].x - 256, footOffsetX(0.4, 'run', -1, runU), 1e-9, 'run locked foot == transcription');
}

// ---------------------------------------------------------------- (3)
{
  const def = WALK_STYLES.normal;
  ok(!('strideU' in locoState(0.5, def)), 'bare locoState emits no strideU (legacy staging unchanged)');
  near(locoState(0.5, def, 344.06).strideU, 344.06, 1e-9, 'locoState passes strideU through when given');
  const cyc = walkCycle('normal')(0.3);
  near(cyc.strideU, 0.6125 * stageUnitsPerMetre(1.75), 1e-6, 'gaitCycle emits strideU = stride × unitsPerMetre');
  const drive = locomotion({ start: [0, 0], heading: Math.PI / 2, segments: [{ kind: 'steady', style: 'normal', dur: 2 }] });
  near(drive(1).state.strideU, 0.6125 * stageUnitsPerMetre(1.75), 1e-6, 'driver frame emits strideU');
  const dec = decelClip('normal', { fromSpeed: 1.35, dur: 0.7 })(0.35);
  ok(typeof dec.strideU === 'number' && dec.strideU > 0, 'decel mid-blend still carries strideU (foot stays locked while stopping)');
  const decEnd = decelClip('normal', { fromSpeed: 1.35, dur: 0.7 })(1.4);
  ok(decEnd.legs === 'stand' && !('strideU' in decEnd), 'decel end state: stand, strideU dropped with the blend');
  const turn = turnClip({ steps: 3 }).fn(0.3);
  ok(!('strideU' in turn), 'pivot turn emits no strideU (in-place steps keep the legacy profile, documented)');
}

console.log(`footlock.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
