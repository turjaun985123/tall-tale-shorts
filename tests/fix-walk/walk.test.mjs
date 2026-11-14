// tests/fix-walk — FIX-WALK (user-reported "walking looks backward, face
// front") invariant proofs. Run: bun walk.test.mjs. No captures.
// Every gait number is computed from the REAL modules under test plus an
// independent transcription of toon.ts's leg/arm painters.
// BEFORE the fix (findings6/fix-WALK.md): contact foot mean body-relative
// velocity +0.147 m/s TOWARD travel (world 1.497 at v=1.35), swing foot
// -0.147; corr(handR, footR) = +1.000 (in-phase); walkBob 0 at footstrike,
// max at passing; driver emitted no flip/headTurn.
import {
  WALK_STYLES, footLift, footOffsetX, locoState, locomotion, locoFrameAt,
  walkCycle, facingOf, LOCO_HEAD_TURN,
} from '../../template/src/core/locomotion.ts';
import { walkPhase, walkBob } from '../../template/src/core/motion.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);

const V = 1.35, STRIDE = 0.6125, UPM = 1024 * 0.96 / 1.75, DT = 1 / 960;

// ---------------------------------------------------------------------------
// 1. Stance-foot velocity law. Over a full cycle each foot's mean velocity
//    equals travel velocity (feet keep up — true of any periodic gait).
//    The discriminating invariant is DURING CONTACT: the planted foot must
//    move BACKWARD relative to the body (negative = opposing travel), at
//    exactly the painter's sweep rate -(2A/stride)·v on average; and the
//    SWING foot must move FORWARD relative to the body.
// ---------------------------------------------------------------------------
for (const legs of ['walk', 'run']) {
  const cycDist = 2 * STRIDE;
  const A = (legs === 'run' ? 34 : 34 * 0.55); // stage units, footSwingAmp
  const expectContact = -(2 * A / UPM) / (STRIDE / V); // sweep metres / contact seconds
  for (const side of [-1, 1]) {
    let prevX = null, prevLift = null;
    const cv = [], sv = [];
    let cycleStartX = null, cycleEndX = null;
    for (let d = 0; d <= cycDist + 1e-9; d += V * DT) {
      const ph = walkPhase(Math.min(d, cycDist), STRIDE);
      const x = footOffsetX(ph, legs, side);
      const lift = footLift(ph, legs, side);
      if (cycleStartX === null) cycleStartX = x;
      cycleEndX = x;
      if (prevX !== null) {
        const vel = (x - prevX) / DT / UPM; // m/s, body frame (+ = toward travel)
        (lift === 0 && prevLift === 0 ? cv : sv).push(vel);
      }
      prevX = x; prevLift = lift;
    }
    const mean = (a) => a.reduce((p, c) => p + c, 0) / a.length;
    cycleEndX = footOffsetX(walkPhase(cycDist, STRIDE), legs, side); // exact endpoint (loop step doesn't divide the cycle)
    ok(mean(cv) < 0, `1 ${legs} side${side}: contact mean vel NEGATIVE (got ${mean(cv).toFixed(3)})`);
    near(mean(cv), expectContact, 0.01, `1 ${legs} side${side}: contact mean vel == -(2A/stride)·v`);
    ok(mean(sv) > 0, `1 ${legs} side${side}: swing mean vel POSITIVE (got ${mean(sv).toFixed(3)})`);
    // cycle average: foot net displacement over a cycle is 0 in body frame,
    // i.e. its world mean velocity equals travel velocity exactly.
    near((cycleEndX - cycleStartX), 0, 1e-9, `1 ${legs} side${side}: foot returns to cycle start (world mean vel == travel vel)`);
  }
}

// ---------------------------------------------------------------------------
// 2. Driver-level: stance foot world velocity (via the driver's own frame:
//    body position + painter offset along facing) is BELOW travel velocity
//    during contact and its contact-mean matches the sweep law; a full-cycle
//    average of stance-foot world speed never exceeds v by the old +11%.
// ---------------------------------------------------------------------------
{
  const spec = { start: [0, 0], heading: Math.PI / 2, segments: [{ kind: 'steady', style: 'normal', speed: V, dur: 3 }] };
  const drive = locomotion(spec);
  const height = 1.75, mpu = (height / 0.96) / 1024;
  let prev = null; const cv = [];
  for (let t = 0.3; t <= 2.7; t += DT) {
    const f = drive(t);
    const side = Math.cos(f.phase) >= 0 ? -1 : 1;
    const along = footOffsetX(f.phase, 'walk', side) * mpu;
    const wx = f.at[0] + Math.sin(f.facing) * along;
    if (prev && prev.side === side) cv.push((wx - prev.wx) / DT);
    prev = { wx, side };
  }
  const mean = cv.reduce((p, c) => p + c, 0) / cv.length;
  ok(mean < V, `2 driver stance-foot world mean vel < travel vel (got ${mean.toFixed(3)} vs ${V})`);
  ok(mean > 0, `2 driver stance-foot world mean vel still positive (painter amplitude bound — net slide remains, direction corrected; got ${mean.toFixed(3)})`);
}

// ---------------------------------------------------------------------------
// 3. Arm/leg counter-phase on BOTH sides: corr(hand-x, same-side foot-x) < 0.
//    Hand-x from the arm painter: hand offset ∝ side·sin(shoulder°).
// ---------------------------------------------------------------------------
{
  const def = WALK_STYLES.normal;
  const N = 720, hxL = [], fxL = [], hxR = [], fxR = [];
  for (let i = 0; i < N; i++) {
    const ph = (i / N) * 2 * Math.PI;
    const st = locoState(ph, def);
    hxL.push(-1 * Math.sin(st.armL[0] * Math.PI / 180)); fxL.push(footOffsetX(ph, 'walk', -1));
    hxR.push(1 * Math.sin(st.armR[0] * Math.PI / 180)); fxR.push(footOffsetX(ph, 'walk', 1));
  }
  const corr = (a, b) => {
    const ma = a.reduce((p, c) => p + c, 0) / a.length, mb = b.reduce((p, c) => p + c, 0) / b.length;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return num / Math.sqrt(da * db);
  };
  ok(corr(hxL, fxL) < -0.99, `3 corr(handL, footL) < 0 (got ${corr(hxL, fxL).toFixed(3)})`);
  ok(corr(hxR, fxR) < -0.99, `3 corr(handR, footR) < 0 (got ${corr(hxR, fxR).toFixed(3)})`);
}

// ---------------------------------------------------------------------------
// 4. Bob vs footfalls: bob MAX at footstrike (split, |sin| = 1), 0 at passing.
// ---------------------------------------------------------------------------
near(walkBob(Math.PI / 2, 6), 6, 1e-12, '4 walkBob at footstrike == amp');
near(walkBob(0, 6), 0, 1e-12, '4 walkBob at passing == 0');
near(walkBob(Math.PI, 6), 0, 1e-12, '4 walkBob at passing (π) == 0');
near(walkBob(3 * Math.PI / 2, 6), 6, 1e-12, '4 walkBob at footstrike (3π/2) == amp');

// ---------------------------------------------------------------------------
// 5. Phase law preserved: |walkPhase| still advances π per stride-metre and
//    phase still derives from distance (walkPhase(d) at 2d doubles).
// ---------------------------------------------------------------------------
near(Math.abs(walkPhase(STRIDE, STRIDE)), Math.PI, 1e-12, '5 one stride == π of phase');
near(walkPhase(2 * STRIDE, STRIDE), 2 * walkPhase(STRIDE, STRIDE), 1e-12, '5 phase linear in distance');
ok(walkPhase(STRIDE, STRIDE) < 0, '5 phase DECREASES with distance (the gait sign)');

// ---------------------------------------------------------------------------
// 6. Driver facing: sign matches travel in both directions; depth travel
//    keeps the face front; facing:false restores pre-v6 state keys; facing
//    persists into the decel stand; gait ClipFn dir opt-in emits, default not.
// ---------------------------------------------------------------------------
{
  const mk = (heading, extra = {}) => locomotion({ start: [0, 0], heading, segments: [{ kind: 'steady', style: 'normal', dur: 1 }], ...extra });
  const right = mk(Math.PI / 2)(0.5);
  ok(right.flip === false && right.headTurn > 0, `6 travel +x: flip=false, headTurn>0 (got ${right.flip}, ${right.headTurn})`);
  near(right.headTurn, LOCO_HEAD_TURN, 1e-9, '6 travel +x: full headTurn at lateral travel');
  ok(right.state.flip === false && right.state.headTurn === right.headTurn, '6 facing merged into state');
  const left = mk(-Math.PI / 2)(0.5);
  ok(left.flip === true && left.headTurn > 0, `6 travel -x: flip=true, headTurn>0 in local space (got ${left.flip}, ${left.headTurn})`);
  const toward = mk(0)(0.5); // heading 0 => travel +z (toward camera side): no lateral component
  ok(toward.flip === false && Math.abs(toward.headTurn) < 1e-9, `6 travel +z: face stays front (got ${toward.flip}, ${toward.headTurn})`);
  const off = mk(Math.PI / 2, { facing: false })(0.5);
  ok(off.flip === false && off.headTurn === 0 && !('flip' in off.state) && !('headTurn' in off.state), '6 facing:false emits nothing (pre-v6 state)');
  const stop = locomotion({ start: [0, 0], heading: -Math.PI / 2, segments: [{ kind: 'steady', style: 'normal', dur: 0.5 }, { kind: 'decel', style: 'normal', fromSpeed: 1.35, dur: 0.7 }] });
  const end = stop(1.19);
  ok(end.flip === true && end.headTurn > 0, `6 facing persists into the decel stand (got ${end.flip}, ${end.headTurn})`);
  const fR = facingOf(Math.PI / 2), fL = facingOf(-Math.PI / 2);
  ok(fR.flip === false && fL.flip === true && fR.headTurn === fL.headTurn, '6 facingOf symmetric across directions');
  const clipR = walkCycle('normal', { dir: 1 })(0.3);
  const clipL = walkCycle('normal', { dir: -1 })(0.3);
  const clip0 = walkCycle('normal')(0.3);
  ok(clipR.flip === false && clipR.headTurn === LOCO_HEAD_TURN, '6 gait dir:+1 emits flip=false + headTurn');
  ok(clipL.flip === true && clipL.headTurn === LOCO_HEAD_TURN, '6 gait dir:-1 emits flip=true + headTurn');
  ok(!('flip' in clip0) && !('headTurn' in clip0), '6 gait default emits no facing keys (back-compat)');
}

// ---------------------------------------------------------------------------
// 7. Determinism of the edited paths: shuffled-order driver evaluation is
//    deep-equal to ascending evaluation (render-level determinism is proven
//    separately via the lock: double-render md5 pairs, findings6/fix-WALK.md).
// ---------------------------------------------------------------------------
{
  const spec = { start: [-2.4, 0], heading: Math.PI / 2, segments: [
    { kind: 'accel', style: 'normal', fromSpeed: 0, toSpeed: 1.35, dur: 0.5 },
    { kind: 'steady', style: 'normal', dur: 2.6 },
    { kind: 'turn', angle: -Math.PI / 2, steps: 2, dur: 0.45 },
    { kind: 'decel', style: 'normal', fromSpeed: 1.35, dur: 0.7 },
  ] };
  const drive = locomotion(spec);
  const times = Array.from({ length: 61 }, (_, i) => i * 0.07);
  const asc = times.map((t) => JSON.stringify(drive(t)));
  const shuffled = [...times].sort(() => 0.5 - ((times.indexOf(0.07) + 1) % 7) / 10).reverse();
  const back = new Map(shuffled.map((t) => [t, JSON.stringify(drive(t))]));
  ok(times.every((t, i) => back.get(t) === asc[i]), '7 shuffled evaluation deep-equals ascending');
  const f1 = locoFrameAt(spec, 1.234), f2 = locoFrameAt(spec, 1.234);
  ok(JSON.stringify(f1) === JSON.stringify(f2), '7 locoFrameAt repeat-identical');
}

console.log(`walk.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
