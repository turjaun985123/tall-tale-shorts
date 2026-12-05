// tests/terrain — v7.6 terrain-following locomotion proofs.
// Run: bun terrain.test.mjs (CI regression step). No captures.
// terrain.ts is pure (no three.js): every number below is computed from
// the module under test against hand-derived ground truth.
import {
  flatGround, slopeGround, stepsGround, hillsGround, composeGround,
  terrainPose, terrainWalker,
} from '../../template/src/core/terrain.ts';
import { locomotion } from '../../template/src/core/locomotion.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

// ---------------------------------------------------------------------------
// 1. flatGround — constant everywhere; terrainPose on flat = zero tilt
// ---------------------------------------------------------------------------
eq(flatGround()(3, -7), 0, 'flatGround() defaults to 0');
eq(flatGround(2.5)(-100, 42), 2.5, 'flatGround(2.5) is constant');
for (const h of [0, Math.PI / 2, Math.PI, -1.1, 2.7]) {
  const p = terrainPose(flatGround(1.25), 5, -3, h);
  eq(p.y, 1.25, `flat pose y at heading ${h}`);
  eq(p.pitch, 0, `flat pose pitch = 0 at heading ${h}`);
  eq(p.roll, 0, `flat pose roll = 0 at heading ${h}`);
}

// ---------------------------------------------------------------------------
// 2. slopeGround — plateaus, midpoint height, pitch sign follows heading
// ---------------------------------------------------------------------------
const slope = slopeGround({ from: 0, to: 2, dir: [1, 0], length: 4 });
eq(slope(-1, 0), 0, 'slope: before the ramp = from');
eq(slope(0, 0), 0, 'slope: at the origin = from');
near(slope(2, 0), 1, 1e-12, 'slope: midpoint height = (from+to)/2');
eq(slope(4, 0), 2, 'slope: at ramp end = to');
eq(slope(9, 0), 2, 'slope: past the ramp holds to');
near(slope(2, 99), 1, 1e-12, 'slope: height independent of the across axis');
const upPose = terrainPose(slope, 2, 0, Math.PI / 2); // heading +x, uphill
near(upPose.pitch, Math.atan(0.5), 1e-9, 'slope: pitch = atan(rise/run) heading uphill');
ok(upPose.pitch > 0, 'slope: pitch positive uphill');
near(upPose.roll, 0, 1e-9, 'slope: no roll across a uniform ramp');
const downPose = terrainPose(slope, 2, 0, -Math.PI / 2); // heading −x, downhill
near(downPose.pitch, -Math.atan(0.5), 1e-9, 'slope: pitch negates heading downhill');

// ---------------------------------------------------------------------------
// 3. stepsGround — tread centres exact, riser belongs to the upper tread
// ---------------------------------------------------------------------------
const steps = stepsGround({ stepHeight: 0.2, stepDepth: 0.3, count: 4 });
eq(steps(-0.1, 0), 0, 'steps: before the first riser = base');
near(steps(0.15, 0), 0.2, 1e-12, 'steps: tread 0 centre = 1 step height');
near(steps(0.45, 0), 0.4, 1e-12, 'steps: tread 1 centre = 2 step heights');
near(steps(0.75, 0), 0.6, 1e-12, 'steps: tread 2 centre = 3 step heights');
near(steps(1.05, 0), 0.8, 1e-12, 'steps: tread 3 centre = 4 step heights');
near(steps(0, 0), 0.2, 1e-12, 'steps: the first riser stands AT the origin (upper tread owns the line)');
near(steps(0.3, 0), 0.4, 1e-12, 'steps: a riser line belongs to the upper tread');
near(steps(1.2, 0), 0.8, 1e-12, 'steps: top landing holds count*stepHeight');
near(steps(50, 0), 0.8, 1e-12, 'steps: far past the top still holds the landing');
eq(stepsGround({ stepHeight: 0.2, stepDepth: 0.3, count: 4, base: 1 })(-1, 0), 1, 'steps: base offsets the approach');

// ---------------------------------------------------------------------------
// 4. hillsGround — deterministic, bounded, seed-sensitive, non-flat
// ---------------------------------------------------------------------------
const hA = hillsGround({ amp: 1.5, freq: 0.8, seed: 7 });
const hB = hillsGround({ amp: 1.5, freq: 0.8, seed: 7 });
const hC = hillsGround({ amp: 1.5, freq: 0.8, seed: 8 });
let deterministic = true, bounded = true, varies = false, seedDiffers = false, prev = null;
for (let ix = -4; ix <= 4; ix++) {
  for (let iz = -4; iz <= 4; iz++) {
    const x = ix * 1.7, z = iz * 1.3;
    if (hA(x, z) !== hB(x, z)) deterministic = false;
    if (Math.abs(hA(x, z)) > 1.5 + 1e-9) bounded = false;
    if (hA(x, z) !== hC(x, z)) seedDiffers = true;
    if (prev !== null && Math.abs(hA(x, z) - prev) > 0.01) varies = true;
    prev = hA(x, z);
  }
}
ok(deterministic, 'hills: same (amp, freq, seed) = identical ground, every sample');
ok(bounded, 'hills: heights stay within ±amp');
ok(varies, 'hills: the ground actually varies (not a disguised flat)');
ok(seedDiffers, 'hills: a different seed gives different ground');

// ---------------------------------------------------------------------------
// 5. composeGround — max wins; empty composition is flat 0
// ---------------------------------------------------------------------------
eq(composeGround()(3, 4), 0, 'compose: no samplers = flat 0');
const comp = composeGround(flatGround(0.5), slope);
near(comp(2, 0), 1, 1e-12, 'compose: slope (1) beats the 0.5 floor at the ramp midpoint');
near(comp(-3, 0), 0.5, 1e-12, 'compose: the 0.5 floor beats the slope approach (0)');

// ---------------------------------------------------------------------------
// 6. terrainWalker — position follows the path, y follows the slope,
//    distance accumulates along the path (the distance law), monotonic
// ---------------------------------------------------------------------------
const walk = terrainWalker(slope, [
  { x: 0, z: 0, at: 0 }, { x: 4, z: 0, at: 4 }, { x: 6, z: 0, at: 6 },
]);
eq(walk(0).x, 0, 'walker: starts at waypoint 0');
eq(walk(0).distance, 0, 'walker: distance starts at 0');
near(walk(2).x, 2, 1e-12, 'walker: midpoint position lerps');
near(walk(2).y, 1, 1e-12, 'walker: y follows the slope (halfway up = half height)');
near(walk(2).distance, 2, 1e-12, 'walker: distance = path length so far');
near(walk(2).pitch, Math.atan(0.5), 1e-9, 'walker: pitch is the slope pitch along the segment heading');
near(walk(4).y, 2, 1e-12, 'walker: y at the ramp top = to');
near(walk(5).y, 2, 1e-12, 'walker: y holds on the far plateau');
near(walk(5).distance, 5, 1e-12, 'walker: distance keeps accumulating on the plateau segment');
near(walk(6).distance, 6, 1e-12, 'walker: total distance = total path length');
eq(walk(99).x, 6, 'walker: holds the last point after the path ends');
near(walk(99).distance, 6, 1e-12, 'walker: distance holds at the total after the end');
eq(walk(-3).distance, 0, 'walker: before the path starts, distance = 0');
let monotonic = true, lastD = -Infinity;
for (let t = 0; t <= 6.001; t += 0.05) {
  const d = walk(t).distance;
  if (d < lastD - 1e-12) monotonic = false;
  lastD = d;
}
ok(monotonic, 'walker: distance is monotonic non-decreasing in t');
// a pause waypoint: position and distance hold, then resume
const pauseWalk = terrainWalker(flatGround(0), [
  { x: 0, z: 0, at: 0 }, { x: 2, z: 0, at: 2 }, { x: 2, z: 0, at: 4 }, { x: 4, z: 0, at: 6 },
]);
near(pauseWalk(3).x, 2, 1e-12, 'walker: a pause waypoint holds position');
near(pauseWalk(3).distance, 2, 1e-12, 'walker: a pause adds no distance');
near(pauseWalk(5).distance, 3, 1e-12, 'walker: distance resumes after the pause');

// ---------------------------------------------------------------------------
// 7. locomotion driver hook — opt-in ground: groundY + lean from terrain;
//    no ground = the pre-v7.6 state, byte for byte
// ---------------------------------------------------------------------------
const baseSpec = { start: [0, 0], heading: Math.PI / 2, segments: [{ kind: 'steady', style: 'normal', dur: 2 }] };
const plain = locomotion(baseSpec)(1);
eq(plain.groundY, 0, 'driver: no ground declared -> groundY 0');
const plainAgain = locomotion(baseSpec)(1);
eq(JSON.stringify(plain.state), JSON.stringify(plainAgain.state), 'driver: no-ground state is deterministic');
const grounded = locomotion({ ...baseSpec, ground: slopeGround({ from: 0, to: 2, dir: [1, 0], length: 10 }) })(1);
near(grounded.groundY, 0.27, 1e-9, 'driver: groundY = slope height at the frame position (0.2/m * 1.35 m)');
near((grounded.state.lean ?? 0) - (plain.state.lean ?? 0), Math.atan(0.2) * 180 / Math.PI, 0.01,
  'driver: lean gains the ground pitch along the heading (degrees)');
const flatGrounded = locomotion({ ...baseSpec, ground: flatGround(3) })(1);
eq(flatGrounded.groundY, 3, 'driver: flat ground lifts groundY to its height');
near((flatGrounded.state.lean ?? 0) - (plain.state.lean ?? 0), 0, 1e-9, 'driver: flat ground adds no lean');

console.log(`terrain.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
