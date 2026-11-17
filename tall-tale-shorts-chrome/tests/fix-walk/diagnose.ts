// FIX-WALK diagnosis — numeric evaluation of the CURRENT walk conventions.
// Imports the REAL work-copy modules; the leg functions (footOffsetX/footLift)
// are locomotion.ts's line-cited transcriptions of toon.ts leg() (verified
// against toon.ts:217-221 by this seat: fx centre = side*60 + sin(phase +
// sideOffset)*amp*34; lift = max(0, -cos(phase + sideOffset)) * 34|70).
// Staging model: profile cross — plane faces camera, painter local +x
// projects to screen +x, body travels toward local +x at speed v
// (the motion.ts:227 documented usage: walker.at(x0 + dist), phase from dist).
import { walkPhase, walkBob } from '../../template/src/core/motion';
import {
  locoState, WALK_STYLES, footOffsetX, footLift, stanceSide, locomotion,
} from '../../template/src/core/locomotion';

const V = 1.35;            // m/s (walkNormal natural speed)
const STRIDE = 0.6125;     // m (0.35 * 1.75 guidance)
const UPM = 1024 * 0.96 / 1.75; // stage units per metre at 1.75 m (locomotion.ts metresPerStageUnit inverse)
const DT = 1 / 960;

function phaseAt(dist: number) { return walkPhase(dist, STRIDE); }

// --- 1. per-side contact/swing body-relative foot velocity -------------------
// Sample one full cycle; for each side accumulate foot-x velocity while the
// foot is in contact (lift == 0) and while it is swinging (lift > 0).
for (const legs of ['walk', 'run'] as const) {
  const cycDist = 2 * STRIDE; // one full 2π cycle = 2 steps
  const acc = { '-1': { c: [] as number[], s: [] as number[] }, '1': { c: [] as number[], s: [] as number[] } };
  let prev: Record<string, number> = {};
  for (let d = 0; d <= cycDist; d += V * DT) {
    const ph = phaseAt(d);
    for (const side of [-1, 1] as const) {
      const x = footOffsetX(ph, legs, side);           // stage units, body frame
      const lift = footLift(ph, legs, side);
      const key = String(side);
      if (prev[key] !== undefined) {
        const vel = (x - prev[key]) / DT / UPM;         // m/s, body frame (+ = toward travel)
        (lift === 0 ? acc[key].c : acc[key].s).push(vel);
      }
      prev[key] = x;
    }
  }
  const mean = (a: number[]) => a.reduce((p, c) => p + c, 0) / Math.max(1, a.length);
  console.log(`[${legs}] travel v = ${V} m/s toward local +x`);
  for (const side of [-1, 1] as const) {
    const k = String(side) as '-1' | '1';
    console.log(`  side ${side}: CONTACT mean body-rel vel = ${mean(acc[k].c).toFixed(3)} m/s  (world = ${(V + mean(acc[k].c)).toFixed(3)}) | SWING mean body-rel vel = ${mean(acc[k].s).toFixed(3)} m/s`);
  }
}

// --- 2. bob at footstrike vs passing ----------------------------------------
// Left contact centred phase 0, right at π (stanceSide). Footstrike = entry
// into contact = split extreme |sin| = 1 (phases π/2, 3π/2 in painter phase);
// passing = contact centre (phase 0, π) where feet pass each other.
console.log(`[bob] walkBob at footstrike (|sin|=1, split): ${walkBob(Math.PI / 2, 6).toFixed(2)} px | at passing (sin=0): ${walkBob(0, 6).toFixed(2)} px  (bob ADDS downward px; body should be LOWEST at footstrike/double-support, HIGHEST at passing)`);

// --- 3. arm/leg phase relationship in locoState ------------------------------
// Hand screen-x proxy from the arm painter: hand offset ∝ side * sin(shoulder°)
// (toon.ts arm(): ex = sx + side*sin(a1)*u, hx follows a2). Correlate same-side
// hand-x with foot-x over a cycle: counter-phase (correct) => correlation < 0.
{
  const def = WALK_STYLES.normal;
  const N = 720; const hxL: number[] = [], fxL: number[] = [], hxR: number[] = [], fxR: number[] = [];
  for (let i = 0; i < N; i++) {
    const ph = (i / N) * 2 * Math.PI;
    const st = locoState(ph, def);
    const aL = (st.armL![0] * Math.PI) / 180, aR = (st.armR![0] * Math.PI) / 180;
    hxL.push(-1 * Math.sin(aL)); fxL.push(footOffsetX(ph, 'walk', -1));
    hxR.push(1 * Math.sin(aR)); fxR.push(footOffsetX(ph, 'walk', 1));
  }
  const corr = (a: number[], b: number[]) => {
    const ma = a.reduce((p, c) => p + c, 0) / a.length, mb = b.reduce((p, c) => p + c, 0) / b.length;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return num / Math.sqrt(da * db);
  };
  console.log(`[arms] corr(handLx, footLx) = ${corr(hxL, fxL).toFixed(3)} | corr(handRx, footRx) = ${corr(hxR, fxR).toFixed(3)}  (counter-phase correct gait => < 0)`);
}

// --- 4. driver facing emission ----------------------------------------------
{
  const drive = locomotion({ start: [0, 0], heading: Math.PI / 2, segments: [{ kind: 'steady', style: 'normal', dur: 1 }] });
  const f = drive(0.5);
  console.log(`[driver] frame keys: at=${JSON.stringify(f.at)} facing=${f.facing.toFixed(3)} state keys=${Object.keys(f.state).sort().join(',')}`);
  console.log(`[driver] state.flip = ${JSON.stringify((f.state as Record<string, unknown>).flip)} | state.headTurn = ${JSON.stringify((f.state as Record<string, unknown>).headTurn)}`);
  console.log(`[stance] stanceSide(0) = ${stanceSide(0)} (cos-even: unaffected by phase sign)`);
}
