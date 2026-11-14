// tests/11 — Agent 11 (Locomotion) unit proofs. Run: bun locomotion.test.mjs
// No captures (Batch rule 8). Every number asserted here is computed from
// the module under test and, where the painter is involved, from an
// INDEPENDENT transcription of toon.ts's leg painter.
import {
  WALK_STYLES, RUN_STYLES, LOCO_CLIP_META,
  accelClip, accelDistance, accelSpeed, decelClip, decelDistance, decelState,
  footLift, footOffsetX, footSwingAmp, gaitStride, locoFrameAt, locoState,
  locoTotalDistance, locomotion, measureStanceDrift, metresPerStageUnit,
  nativeLockStride, ringKernel, runCycle, stanceSide, styleDefOf, turnClip,
  turnState, walkCycle,
} from '../../template/src/core/locomotion.ts';
import { walkPhase, walkBob } from '../../template/src/core/motion.ts';
import { POSES } from '../../template/src/core/poses.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

// ---------------------------------------------------------------------------
// A. Painter geometry — footOffsetX/footLift vs an independent transcription
//    of toon.ts leg(): fx = (256 + side·42) + sin(phase + (side>0? π:0))·amp·34
//    + side·8, ellipse centre fx + side·10; lift = max(0, −cos(·))·(70|34).
// ---------------------------------------------------------------------------
function painterFootOffset(phase, legs, side) {
  const amp = legs === 'run' ? 1.0 : 0.55;
  const fx = (256 + side * 42) + Math.sin(phase + (side > 0 ? Math.PI : 0)) * amp * 34 + side * 8;
  return fx + side * 10 - 256;
}
function painterLift(phase, legs, side) {
  return Math.max(0, -Math.cos(phase + (side > 0 ? Math.PI : 0))) * (legs === 'run' ? 70 : 34);
}
for (const legs of ['walk', 'run']) {
  for (const side of [-1, 1]) {
    for (const ph of [0, 0.3, Math.PI / 2, 2.1, Math.PI, 4.0, 3 * Math.PI / 2, 5.5]) {
      near(footOffsetX(ph, legs, side), painterFootOffset(ph, legs, side), 1e-12, `A footOffsetX ${legs} side${side} φ=${ph}`);
      near(footLift(ph, legs, side), painterLift(ph, legs, side), 1e-12, `A footLift ${legs} side${side} φ=${ph}`);
    }
  }
}
eq(stanceSide(0), -1, 'A stance at φ=0 is left');
eq(stanceSide(Math.PI), 1, 'A stance at φ=π is right');
eq(footLift(0, 'walk', -1), 0, 'A stance foot lift is 0 at its contact centre');
near(footSwingAmp('walk'), 18.7, 1e-12, 'A walk swing amp = 34·0.55');
eq(footSwingAmp('run'), 34, 'A run swing amp = 34');

// ---------------------------------------------------------------------------
// B. Phase–distance coherence: phase = walkPhase(distance), distance = ∫speed.
// ---------------------------------------------------------------------------
{
  const fn = walkCycle('normal', { speed: 1.35, stride: 0.6125 });
  near(fn(2).phase, walkPhase(2.7, 0.6125), 1e-9, 'B gait ClipFn phase from distance');
  near(fn(1, { speed: 2.7 }).phase, walkPhase(2.7, 0.6125), 1e-9, 'B ClipFn runtime params win (speed)');

  const spec = { start: [0, 0], heading: Math.PI / 2, segments: [{ kind: 'steady', style: 'normal', speed: 1.35, dur: 3 }] };
  const drive = locomotion(spec);
  near(drive(2).distance, 2.7, 1e-9, 'B steady driver distance = speed·t');
  near(drive(2).phase, -(2.7 / 0.6125) * Math.PI, 1e-9, 'B steady driver phase = −dist/stride·π (FIX-WALK gait sign)');
  near(drive(2).at[0], 2.7, 1e-9, 'B heading π/2 travels +x');
  near(drive(2).at[1], 0, 1e-9, 'B heading π/2 keeps z');

  const mixed = {
    start: [1, -2], heading: 0.3,
    segments: [
      { kind: 'accel', style: 'fast', from: 'normal', fromSpeed: 0, toSpeed: 2.8, dur: 1.0 },
      { kind: 'steady', style: 'fast', speed: 2.8, dur: 1.0 },
      { kind: 'decel', style: 'fast', fromSpeed: 2.8, dur: 1.0 },
    ],
  };
  const dm = locomotion(mixed);
  // ∫speed (trapezoid, dt 1e-3) vs reported distance, at several times
  for (const T of [0.5, 1.0, 1.7, 2.5, 3.0]) {
    let integ = 0; const dt = 1e-3;
    for (let t = 0; t < T; t += dt) integ += 0.5 * (dm(t).speed + dm(t + dt).speed) * dt;
    near(integ, dm(T).distance, 4e-3, `B ∫speed = distance at t=${T}`);
  }
  // phase continuity across segment boundaries (no pops when stride changes)
  near(dm(1 - 1e-7).phase, dm(1 + 1e-7).phase, 1e-3, 'B phase continuous at accel→steady seam');
  near(dm(2 - 1e-7).phase, dm(2 + 1e-7).phase, 1e-3, 'B phase continuous at steady→decel seam');
  // accel closed forms
  near(accelDistance(1.0, 1.0, 0, 2.8), 1.4, 1e-12, 'B accel total = dur·(v0+v1)/2');
  for (const tau of [0.3, 0.7]) {
    const h = 1e-5;
    const deriv = (accelDistance(tau + h, 1, 0.4, 2.8) - accelDistance(tau - h, 1, 0.4, 2.8)) / (2 * h);
    near(deriv, accelSpeed(tau, 1, 0.4, 2.8), 1e-4, `B d/dt accelDistance = accelSpeed at τ=${tau}`);
  }
  // accelClip: phase at dur from closed-form distance; keeps walking after
  const ac = accelClip('fast', { fromSpeed: 0, toSpeed: 1.9, dur: 0.8 });
  near(ac(0.8).phase, walkPhase(0.8 * 0.95, gaitStride(styleDefOf('fast'))), 1e-9, 'B accelClip phase at dur');
  ok(ac(2).phase < ac(0.8).phase, 'B accelClip keeps walking at toSpeed after dur (phase decreasing, FIX-WALK sign)');
}

// ---------------------------------------------------------------------------
// C. Style parameter effects.
// ---------------------------------------------------------------------------
{
  const maxBob = (fn, cyc) => { let m = -1e9; for (let i = 0; i <= 200; i++) m = Math.max(m, fn((i / 200) * cyc).bob); return m; };
  const cyc = (2 * 0.6) / 1.2; // two strides at the shared speed/stride
  const happyBob = maxBob(walkCycle('happy', { speed: 1.2, stride: 0.6 }), cyc);
  const normalBob = maxBob(walkCycle('normal', { speed: 1.2, stride: 0.6 }), cyc);
  ok(happyBob > normalBob, `C happy bounce (${happyBob}) > normal bounce (${normalBob}) at same speed`);
  near(locoState(Math.PI / 2, styleDefOf('happy')).bob, 11, 1e-12, 'C happy bob peak = bobAmp 11 (at split φ=π/2, FIX-WALK bob)');
  near(locoState(0, styleDefOf('normal')).bob, walkBob(0, 6), 1e-12, 'C normal bob = walkBob substrate');

  const sad = locoState(0.3, styleDefOf('sad'));
  ok(sad.lean > locoState(0.3, styleDefOf('normal')).lean, 'C sad droops (lean) more than normal');
  eq(sad.headTilt, -4, 'C sad headTilt −4 (droop via posture channels)');

  ok(gaitStride(styleDefOf('nervous')) < gaitStride(styleDefOf('normal')), 'C nervous stride shorter than normal');
  near(locoState(0.4, styleDefOf('nervous')).look[0], 0.28 * Math.sin(0.8), 1e-12, 'C nervous look darts deterministically');

  const sneakDef = styleDefOf('sneak');
  eq(JSON.stringify(sneakDef.armRest), JSON.stringify(POSES.sneak.armL), 'C sneak arms ARE POSES.sneak arms');
  ok(sneakDef.bobBase > 0, 'C sneak is crouched (bobBase > 0)');
  for (let i = 0; i <= 40; i++) ok(locoState((i / 40) * 2 * Math.PI, sneakDef).bob >= sneakDef.bobBase - 1e-12, 'C sneak bob never rises above crouch');
  eq(sneakDef.strideFactor, 0.6, 'C sneak strideFactor 0.6 = poses.ts pairing note');

  eq(locoState(0.2, styleDefOf('exhausted')).sweat, 0.7, 'C exhausted sweats');
  ok(!('sweat' in locoState(0.2, styleDefOf('normal'))), 'C normal has no sweat channel');
  ok(!('mood' in locoState(0.2, styleDefOf('happy'))), 'C locomotion layer never sets mood (face layer owns it)');

  // arm counter-swing: at φ=π/2 BOTH shoulders are +armAmp — the arm
  // painter's side factor turns the same shoulder sign into opposite hand
  // motion, counter-phase to the same-side foot on both sides (FIX-WALK:
  // the old armR −armAmp was in-phase with the right leg, corr +1.000).
  const st = locoState(Math.PI / 2, styleDefOf('normal'));
  near(st.armL[0], 18, 1e-12, 'C armL counter-swings +armAmp at φ=π/2');
  near(st.armR[0], 18, 1e-12, 'C armR counter-swings +armAmp at φ=π/2 (FIX-WALK sign)');

  // parameter surface: energy / bounce / armSwing / crouch
  near(walkCycle('normal', { energy: 2 })(0.30625 / 1.35).bob, 12, 1e-9, 'C energy 2 doubles bob (probed at split, FIX-WALK bob)');
  eq(walkCycle('normal', { bounce: 0 })(0.37).bob, 0, 'C bounce 0 kills bob');
  near(walkCycle('normal', { armSwing: 20, speed: 1, stride: 0.5 })(0.75).armL[0], 8 + 20, 1e-9, 'C armSwing overrides swing (probed at sin(phase)=+1 under the FIX-WALK sign)');
  eq(runCycle('sprint')(0).legs, 'run', 'C sprint uses the run painter gait');

  // catalog metadata: 14 styles, forward root motion with real strides
  eq(LOCO_CLIP_META.length, 14, 'C 14 style metas (9 walk + 5 run)');
  for (const m of LOCO_CLIP_META) {
    eq(m.rootMotion.kind, 'forward', `C ${m.id} rootMotion forward`);
    near(m.rootMotion.stride, gaitStride(m.def), 1e-12, `C ${m.id} rootMotion stride = guidance stride`);
  }
}

// ---------------------------------------------------------------------------
// D. Decel stop distance (smooth + skid), end state, no-pop guarantees.
// ---------------------------------------------------------------------------
{
  near(decelDistance(1.2, 1.2, 1.4), 0.84, 1e-12, 'D smooth stop distance = v0·dur/2');
  near(decelDistance(1.2, 1.2, 1.4, 0.12), 1.4 * 1.2 / 5, 1e-9, 'D skid stop distance = v0·dur/5 (ring zeroed at u=1)');
  eq(decelDistance(0, 1.2, 1.4, 0.12), 0, 'D skid distance starts at exactly 0 (no teleport)');
  ok(ringKernel(0) === 0 && ringKernel(-1) === 0, 'D ringKernel is 0 at/before 0');
  // overshoot exists mid-stop: ring adds ≥ 3 cm somewhere over the base profile
  let maxRing = 0;
  for (let tau = 0; tau <= 1.2; tau += 0.005) {
    const base = 1.4 * 1.2 * ((1 - Math.pow(1 - tau / 1.2, 5)) / 5);
    maxRing = Math.max(maxRing, decelDistance(tau, 1.2, 1.4, 0.12) - base);
  }
  ok(maxRing > 0.03, `D skid overshoot present (max ring ${maxRing.toFixed(3)} m)`);

  const spec = {
    start: [0, 0], heading: 0,
    segments: [
      { kind: 'steady', style: 'normal', speed: 1.4, dur: 2 },
      { kind: 'decel', style: 'normal', fromSpeed: 1.4, dur: 1.2 },
    ],
  };
  near(locoTotalDistance(spec), 2.8 + 0.84, 1e-9, 'D driver total = steady + v0·dur/2');
  const endF = locoFrameAt(spec, 3.2);
  eq(endF.state.legs, 'stand', 'D driver ends standing');
  eq(endF.speed, 0, 'D driver ends at speed 0');

  const skidSpec = { ...spec, segments: [spec.segments[0], { ...spec.segments[1], skid: 0.12 }] };
  near(locoTotalDistance(skidSpec), 2.8 + 1.4 * 1.2 / 5, 1e-9, 'D skid driver total exact');
  ok(locoTotalDistance(skidSpec) < locoTotalDistance(spec), 'D skid stops shorter than smooth');

  const dc = decelClip('normal', { fromSpeed: 1.4, dur: 1.2, skid: 0.12 });
  eq(dc(0).legs, 'walk', 'D decelClip starts in gait');
  near(dc(0).lean, locoState(0, styleDefOf('normal')).lean, 1e-9, 'D decelClip no lean pop at τ=0 (skid ring starts at 0)');
  eq(dc(10).legs, 'stand', 'D decelClip holds the stand');
  eq(decelState(styleDefOf('normal'), 1.1, 0, 1.2, 0.12).legs, 'walk', 'D decelState at τ=0 still in gait');
}

// ---------------------------------------------------------------------------
// E. Turn: position fixed, facing += angle, phase += steps·π.
// ---------------------------------------------------------------------------
{
  const spec = {
    start: [0, 0], heading: 0,
    segments: [
      { kind: 'steady', style: 'normal', speed: 1.35, dur: 1 },
      { kind: 'turn', angle: Math.PI, steps: 3, dur: 0.66 },
      { kind: 'steady', style: 'normal', speed: 1.35, dur: 1 },
    ],
  };
  const d = locomotion(spec);
  near(d(1.33).at[1], 1.35, 1e-9, 'E position frozen mid-turn (z)');
  near(d(1.33).at[0], 0, 1e-9, 'E position frozen mid-turn (x)');
  near(d(1.66).facing, Math.PI, 1e-9, 'E facing += angle after turn');
  near(d(1.66).phase - d(1.0).phase, -3 * Math.PI, 1e-9, 'E phase advances steps·π over the turn (FIX-WALK sign: decreasing)');
  near(d(1.66).distance, d(1.0).distance, 1e-12, 'E distance unchanged by turning');
  near(d(2.66).at[1], 0, 1e-6, 'E after a π turn the walk returns to z≈0');
  eq(d(1.33).state.legs, 'walk', 'E turn shuffles on walk legs');

  const tc = turnClip({ steps: 3, stepDur: 0.22 });
  near(tc.duration, 0.66, 1e-12, 'E turnClip duration = steps·stepDur');
  near(tc.fn(0.66).phase, -3 * Math.PI, 1e-9, 'E turnClip ends at steps·π (FIX-WALK sign: −steps·π)');
  near(tc.fn(5).phase, -3 * Math.PI, 1e-9, 'E turnClip holds after its duration');
  eq(turnState(0, styleDefOf('normal'), 0.5, 1).lean, 2 + 3, 'E turn leans into the pivot mid-way');
}

// ---------------------------------------------------------------------------
// F. Determinism: random-access evaluation order cannot change a frame.
// ---------------------------------------------------------------------------
{
  const spec = {
    start: [-3, 0.5], heading: Math.PI / 2, height: 1.1,
    segments: [
      { kind: 'accel', style: 'sneak', fromSpeed: 0, toSpeed: 0.55, dur: 0.8 },
      { kind: 'steady', style: 'sneak', dur: 2 },
      { kind: 'turn', angle: -Math.PI / 2, steps: 2, dur: 0.5 },
      { kind: 'steady', style: 'normal', dur: 1.5 },
      { kind: 'decel', style: 'normal', fromSpeed: 1.35, dur: 0.9, skid: 0.1 },
    ],
  };
  const d1 = locomotion(spec), d2 = locomotion(spec);
  const ts = [3.7, 0.2, 5.9, 1.1, 2.45, 4.4, 0, 5.7];
  const shuffled = ts.map((t) => JSON.stringify(d1(t)));
  const ascending = [...ts].sort((a, b) => a - b).map((t) => JSON.stringify(d1(t)));
  const byTime = new Map([...ts].sort((a, b) => a - b).map((t, i) => [t, ascending[i]]));
  ts.forEach((t, i) => eq(shuffled[i], byTime.get(t), `F frame at t=${t} identical regardless of eval order`));
  ts.forEach((t) => eq(JSON.stringify(d1(t)), JSON.stringify(d2(t)), `F two drivers from one spec agree at t=${t}`));
}

// ---------------------------------------------------------------------------
// G. Foot drift — the foot-locking evidence, all three regimes.
// ---------------------------------------------------------------------------
{
  const A = footSwingAmp('walk'); // 18.7 stage units
  const H = 1.75, mpu = metresPerStageUnit(H);

  // (1)+(2) CONVENTION UPDATE (Agent 07 seam a, p7-07): the driver now
  // emits strideU, so measureStanceDrift exercises the painter's
  // stance-LINEAR profile and the drift is ~0 at every stride — that is
  // the lock, asserted first. The pre-seam bound assertions are NOT
  // deleted: they described the LEGACY sinusoidal profile, which still
  // governs states staged without strideU, so they are re-measured
  // against that profile directly (phase-space harness below, the same
  // contact-run model measureStanceDrift used pre-seam).
  const legacyDrift = (strideUnits) => {
    let max = 0, side0 = null, w0 = 0;
    for (let phi = 0; phi >= -8 * Math.PI; phi -= 0.002) {
      const distU = -phi / Math.PI * strideUnits;
      const side = stanceSide(phi);
      const w = distU + footOffsetX(phi, 'walk', side); // NO strideU: legacy profile
      if (side !== side0) { side0 = side; w0 = w; }
      max = Math.max(max, Math.abs(w - w0));
    }
    return max;
  };

  // (1) production stride: the LOCK (driver, strideU emitted) — and the
  // legacy bound, still measured on the legacy profile.
  const prod = { start: [0, 0], heading: Math.PI / 2, segments: [{ kind: 'steady', style: 'normal', speed: 1.35, dur: 6 }] };
  const repP = measureStanceDrift(prod, 1 / 960);
  const strideU = gaitStride(styleDefOf('normal'), H) / mpu;
  const analytic = strideU - 2 * A;
  console.log(`  [G] production stride ${gaitStride(styleDefOf('normal'), H).toFixed(3)} m (${strideU.toFixed(1)} units): driver drift ${repP.maxDriftUnits.toFixed(4)} units (foot-lock), legacy-profile drift ${legacyDrift(strideU).toFixed(1)} units, analytic bound ${analytic.toFixed(1)} units, contacts ${repP.contacts.length}`);
  ok(repP.maxDriftUnits < 0.5, 'G production drift ≈ 0 under the driver (strideU stance-linear lock)');
  near(legacyDrift(strideU), analytic, 1.5, 'G legacy-profile production drift == |strideUnits − 2A| (measured, not hidden)');
  ok(repP.contacts.length >= 8, 'G production contacts sampled');

  // (2) native stride: lock via the driver; the sinusoidal wobble
  //     0.211·A — the floor for the LEGACY profile — still measured there.
  const nat = { start: [0, 0], heading: Math.PI / 2, stride: nativeLockStride(H, 'walk'), segments: [{ kind: 'steady', style: 'normal', speed: 0.5, dur: 8 }] };
  const repN = measureStanceDrift(nat, 1 / 960);
  const legN = legacyDrift(nativeLockStride(H, 'walk') / mpu);
  console.log(`  [G] native stride ${nativeLockStride(H, 'walk').toFixed(4)} m: driver drift ${repN.maxDriftUnits.toFixed(4)} units (lock), legacy-profile drift ${legN.toFixed(2)} units, wobble floor 0.211·A = ${(0.211 * A).toFixed(2)} units`);
  ok(repN.maxDriftUnits < 0.5, 'G native-stride drift ≈ 0 under the driver (lock holds at native stride too)');
  ok(legN < 0.25 * A + 0.5, 'G legacy native-stride drift at the wobble floor (< 0.25A + sampling)');
  ok(legN > 0.15 * A, 'G legacy native-stride wobble is real (not a broken measurement reading 0)');

  // (3) the plant-pinned construction (test harness only, NOT shipped):
  //     pinning the anchor to the plant makes drift ~0 — at the native
  //     stride ONLY — and costs ±0.33 rad of phase-vs-distance desync.
  // contacts tile [−π/2 + kπ, π/2 + kπ]; contact k's side is the side at
  // its CENTRE kπ (pointwise stanceSide is ambiguous exactly at boundaries)
  const sideK = (k) => (k % 2 === 0 ? -1 : 1);
  const otK = (phi) => -footOffsetX(phi, 'walk', sideK(Math.floor((phi + Math.PI / 2) / Math.PI)));
  const ot = otK;
  // build anchor offsets a_k by continuity across each boundary
  const aK = [ot(-Math.PI / 2)]; // anchor(−π/2) = a_0 − ot(−π/2) = 0
  for (let k = 1; k <= 8; k++) {
    const b = -Math.PI / 2 + k * Math.PI;
    const otBefore = -footOffsetX(b, 'walk', sideK(k - 1));
    const otAfter = -footOffsetX(b, 'walk', sideK(k));
    aK.push(aK[k - 1] - otBefore + otAfter);
  }
  const anchorAt = (phi) => {
    const k = Math.floor((phi + Math.PI / 2) / Math.PI);
    return aK[k] - ot(phi);
  };
  let surgeDrift = 0, surgeDesync = 0;
  for (let phi = -Math.PI / 2; phi <= -Math.PI / 2 + 4 * Math.PI; phi += 0.002) {
    const k = Math.floor((phi + Math.PI / 2) / Math.PI);
    const world = anchorAt(phi) + ot(phi); // = a_k inside a contact
    surgeDrift = Math.max(surgeDrift, Math.abs(world - aK[k]));
    const phiLaw = (anchorAt(phi) / (2 * A)) * Math.PI; // distance-law phase at native stride
    surgeDesync = Math.max(surgeDesync, Math.abs(phiLaw - (phi + Math.PI / 2)));
  }
  console.log(`  [G] plant-pinned harness: drift ${surgeDrift.toExponential(2)} units, phase desync ±${surgeDesync.toFixed(3)} rad, anchor advance/cycle ${(anchorAt(3 * Math.PI / 2 - 1e-6) - anchorAt(-Math.PI / 2)).toFixed(2)} units (= 2 contacts × 2A = ${(4 * A).toFixed(1)})`);
  ok(surgeDrift < 2, 'G plant-pinned anchor: drift < 2 units (the brief target, in the only regime it exists)');
  ok(surgeDesync > 0.25 && surgeDesync < 0.45, 'G plant-pinning costs ±~0.33 rad phase-vs-distance desync (the trade, quantified)');
  near(anchorAt(3 * Math.PI / 2 - 1e-6) - anchorAt(-Math.PI / 2), 4 * A, 1e-3, 'G plant-pinned anchor can only advance 2A per step (stride is forced native)');
}

console.log(`\nlocomotion.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
