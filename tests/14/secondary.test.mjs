// secondary.test.mjs — Agent 14 (secondary motion) unit proofs.
// Run: bun tests/14/secondary.test.mjs   (from the skill root)
// Idiom follows tests/p1c-tests/clips.test.mjs: pass/fail counters, ok/near.
import {
  makeSpring, asSpring, springFromAppendage, appendageSpring,
  springStepAt, springImpulseAt, springImpulsePeakAt, springPeakTime, springRampAt,
  springEvents, springTrack, springResponse,
  tailChain, tailPose, earFlick, earFlicks, hairSway, scarfWave, accessorySettle,
} from '../../template/src/core/secondary.ts';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };
const near = (name, a, b, tol) => ok(`${name} (got ${a}, want ${b} ±${tol})`, Math.abs(a - b) <= tol);
const TAU = Math.PI * 2;

// ---------------------------------------------------------- the (k, c) map
// Known values: freq 2, decay 3 -> w = 4π, stiffness = 16π² + 9, damping = 6.
{
  const { stiffness, damping } = appendageSpring({ freq: 2, decay: 3 });
  near('map: stiffness(freq2,decay3) = 16π²+9', stiffness, 16 * Math.PI * Math.PI + 9, 1e-9);
  near('map: damping(freq2,decay3) = 6', damping, 6, 1e-12);
  const back = springFromAppendage({ stiffness, damping });
  near('map: roundtrip freq', back.freq, 2, 1e-9);
  near('map: roundtrip decay', back.decay, 3, 1e-12);
  // Roundtrip sweep over the underdamped region the painters live in.
  let rt = true;
  for (const f of [0.3, 1, 2.2, 5, 9]) for (const d of [0.5, 2, 3.5, 6]) {
    const kd = appendageSpring({ freq: f, decay: d });
    const b = springFromAppendage(kd);
    if (Math.abs(b.freq - f) > 1e-9 || Math.abs(b.decay - d) > 1e-9) rt = false;
  }
  ok('map: roundtrip exact across underdamped sweep', rt);
  // Monotonicity: stiffness ↑ with freq (fixed decay) and with decay (fixed
  // freq); decay ↑ with damping; freq ↑ with stiffness (fixed damping).
  let mono = true;
  let prev = -Infinity;
  for (const f of [0.2, 0.5, 1, 2, 4, 8]) { const k = appendageSpring({ freq: f, decay: 3 }).stiffness; if (!(k > prev)) mono = false; prev = k; }
  prev = -Infinity;
  for (const d of [0.4, 1, 2, 4, 8]) { const k = appendageSpring({ freq: 2, decay: d }).stiffness; if (!(k > prev)) mono = false; prev = k; }
  prev = -Infinity;
  for (const c of [1, 2, 4, 8, 16]) { const dc = springFromAppendage({ stiffness: 400, damping: c }).decay; if (!(dc > prev)) mono = false; prev = dc; }
  prev = -Infinity;
  for (const k of [60, 120, 240, 480]) { const f = springFromAppendage({ stiffness: k, damping: 4 }).freq; if (!(f > prev)) mono = false; prev = f; }
  ok('map: monotonicity (freq->k, decay->k, damping->decay, k->freq)', mono);
  // Overdamped def clamps to the boundary, decay preserved.
  const od = springFromAppendage({ stiffness: 100, damping: 30 });
  ok('map: overdamped def -> freq floored, decay = damping/2', od.freq === 0.05 && od.decay === 15);
  // makeSpring clamps: freq ceiling, decay floor, ζ ≤ 0.98.
  const cl = makeSpring(100, 0);
  ok('makeSpring: freq clamps to 15', cl.freq === 15);
  ok('makeSpring: decay clamps to 0.3', cl.decay === 0.3);
  const zc = makeSpring(0.05, 60);
  ok('makeSpring: zeta clamped ≤ 0.98', zc.zeta <= 0.9801 && zc.zeta > 0.97);
}

// ------------------------------------------------- kernels vs an ODE solver
// Test-only semi-implicit Euler integrator for x'' = ω0²(u−x) − 2·decay·x'.
// dt = 1e-4: an INDEPENDENT check of the closed forms (not the same math).
function integrate(sp, u, tau, x0 = 0, v0 = 0) {
  const s = makeSpring(sp.freq, sp.decay);
  const dt = 1e-4;
  let x = x0, v = v0, tt = 0;
  const n = Math.max(0, Math.round(tau / dt));
  for (let i = 0; i < n; i++) { const a = s.omega * s.omega * (u(tt) - x) - 2 * s.decay * v; v += a * dt; x += v * dt; tt += dt; }
  return x;
}
{
  const sp = { freq: 2.2, decay: 3.5 };
  for (const tau of [0.15, 0.4, 0.9, 1.6]) {
    near(`kernel step vs ODE @${tau}`, springStepAt(tau, sp), integrate(sp, () => 1, tau), 6e-3);
    near(`kernel impulse vs ODE @${tau}`, springImpulseAt(tau, sp), integrate(sp, () => 0, tau, 0, 1), 6e-3);
    near(`kernel ramp vs ODE @${tau}`, springRampAt(tau, sp), integrate(sp, (tt) => tt, tau), 6e-3);
  }
  ok('kernels are 0 for τ ≤ 0', springStepAt(-1, sp) === 0 && springImpulseAt(0, sp) === 0 && springRampAt(-0.5, sp) === 0);
  // Ramp steady-state lag = 2·decay/ω0².
  const s = makeSpring(sp.freq, sp.decay);
  near('ramp steady-state lag = 2ζ/ω0', 10 - springRampAt(10, sp), (2 * sp.decay) / (s.omega * s.omega), 1e-6);
  // Peak-normalised impulse peaks at exactly 1, at springPeakTime.
  const ts = springPeakTime({ freq: 5, decay: 3 });
  near('impulsePeak(τ*) = 1', springImpulsePeakAt(ts, { freq: 5, decay: 3 }), 1, 1e-12);
  // Raw impulse integral over [0,∞) = 1/ω0² (trapezoid check).
  let sum = 0; const h = 0.002;
  for (let tt = h / 2; tt < 12; tt += h) sum += springImpulseAt(tt, sp) * h;
  near('impulse ∫ = 1/ω0²', sum, 1 / (s.omega * s.omega), 2e-4);
}

// ------------------------------------------------------------ springTrack
{
  const sp = { freq: 2.2, decay: 3.5 };
  ok('track: empty keys -> 0', springTrack([], 5, sp) === 0);
  ok('track: pre-first-key holds v0', springTrack([{ t: 3, v: 2.5 }, { t: 4, v: 9 }], 1, sp) === 2.5);
  ok('track: constant keys exact', springTrack([{ t: 0, v: 1.7 }, { t: 2, v: 1.7 }], 1.3, sp) === 1.7);
  // Duplicate-time keys = a step; long after, the tracker sits on the value.
  near('track: step settles to target', springTrack([{ t: 0, v: 0 }, { t: 0, v: 1 }], 30, sp), 1, 1e-9);
  near('track: settled tail < 1e-6 @t=10000', springTrack([{ t: 0, v: 0 }, { t: 1, v: 0.8 }], 10000, sp), 0.8, 1e-9);
  // 3-key piecewise-linear signal vs the ODE integrator.
  const keys = [{ t: 0, v: 0 }, { t: 0.8, v: 1.2 }, { t: 1.6, v: -0.4 }, { t: 2.4, v: 0.6 }];
  const uOf = (tt) => {
    if (tt <= keys[0].t) return keys[0].v;
    for (let i = 1; i < keys.length; i++) if (tt <= keys[i].t) {
      const a = keys[i - 1], b = keys[i];
      return a.v + (b.v - a.v) * ((tt - a.t) / (b.t - a.t));
    }
    return keys[keys.length - 1].v;
  };
  near('track vs ODE @2.4', springTrack(keys, 2.4, sp), integrate(sp, uOf, 2.4), 6e-3);
  near('track vs ODE @3.5 (hold)', springTrack(keys, 3.5, sp), integrate(sp, uOf, 3.5), 6e-3);
}

// ---------------------------------------------------------- springResponse
{
  const sp = { freq: 2.2, decay: 3.5 };
  // A driver whose breakpoints sit ON the sampling grid must reproduce the
  // exact springTrack of those breakpoints (horizon 3 -> window starts at
  // t−3 = 2.0, a grid point at step 0.25).
  const bp = [{ t: 2, v: 0.2 }, { t: 2.75, v: 1.1 }, { t: 3.5, v: -0.3 }, { t: 4.25, v: 0.7 }, { t: 5, v: 0.7 }];
  const driver = (tt) => {
    if (tt <= bp[0].t) return bp[0].v;
    for (let i = 1; i < bp.length; i++) if (tt <= bp[i].t) {
      const a = bp[i - 1], b = bp[i];
      return a.v + (b.v - a.v) * ((tt - a.t) / (b.t - a.t));
    }
    return bp[bp.length - 1].v;
  };
  near('response == track when breakpoints on grid',
    springResponse(driver, 5, sp, { horizon: 3, step: 0.25 }), springTrack(bp, 5, sp), 1e-9);
  // Constant driver -> the constant, exactly (tracker rested there).
  near('response: constant driver exact', springResponse(() => 0.42, 7.3, sp), 0.42, 1e-12);
  // NaN / Infinity samples are sanitised to 0.
  ok('response: NaN driver -> 0', springResponse(() => NaN, 3, sp) === 0);
  ok('response: Infinity driver -> 0', springResponse(() => Infinity, 3, sp) === 0);
  ok('response: huge driver stays finite', Number.isFinite(springResponse(() => 1e6, 3, sp)));
}

// ------------------------------------------------------------ springEvents
{
  const sp = { freq: 3, decay: 4 };
  near('events: step response', springEvents([{ t: 1, step: 2 }], 1.7, sp), 2 * springStepAt(0.7, sp), 1e-12);
  near('events: kick response', springEvents([{ t: 1, kick: 3 }], 1.7, sp), 3 * springImpulseAt(0.7, sp), 1e-12);
  ok('events: future events contribute 0', springEvents([{ t: 9, step: 5 }], 2, sp, 1.25) === 1.25);
}

// ------------------------------------------------------- response delay band
{
  const sp = { freq: 2.2, decay: 3.5 };
  const s = makeSpring(sp.freq, sp.decay);
  // Step overshoot peaks at π/ωd with value 1 + e^(−decay·π/ωd) — the
  // DOCUMENTED response-delay band for a step driver at the default spring.
  const tPeak = Math.PI / s.omegaD;
  let bestT = 0, bestV = -Infinity;
  for (let tt = 0; tt <= 1; tt += 0.0005) { const v = springStepAt(tt, sp); if (v > bestV) { bestV = v; bestT = tt; } }
  near('delay: step overshoot peak time = π/ωd', bestT, tPeak, 0.002);
  near('delay: step overshoot value = 1 + e^(−decay·π/ωd)', bestV, 1 + Math.exp(-sp.decay * tPeak), 0.005);
  // Ear flick peaks at the analytic τ*.
  const hit = 2.0, ts = springPeakTime({ freq: 5, decay: 3 });
  let bT = 0, bV = -Infinity;
  for (let tt = hit; tt <= hit + 0.5; tt += 0.0005) { const v = earFlick(tt, hit, {}); if (v > bV) { bV = v; bT = tt; } }
  near('delay: earFlick peak at tHit + τ*', bT, hit + ts, 0.002);
  near('delay: earFlick peak value = intensity', earFlick(hit + ts, hit, { intensity: 0.3 }), 0.3, 1e-12);
}

// --------------------------------------------------------------- rest state
{
  const still = {};
  const angs = tailChain(still, 4, { idleAmp: 0 }, 3.7);
  ok('rest: tail at rest = rest + curl·k exactly',
    angs.every((a, k) => a === 0.85 + 0.24 * k));
  const angs0 = tailChain({ speed: () => 0 }, 3, { idleAmp: 0 }, 100);
  ok('rest: zero-speed driver = rest exactly', angs0.every((a, k) => a === 0.85 + 0.24 * k));
  ok('rest: earFlick before hit = 0', earFlick(1.0, 2.0, {}) === 0);
  const acc = accessorySettle(1.0, 2.0, {});
  ok('rest: accessorySettle before landing = {0,0}', acc.swing === 0 && acc.bounce === 0);
  const hair = hairSway(still, 5, { idleAmp: 0, waveAmp: 0 }, 2.2);
  ok('rest: hair still with no drivers/idle/wave', hair.every((a) => a === 0));
  const scarf = scarfWave(still, 4, { idleAmp: 0, waveAmp: 0 }, 2.2);
  ok('rest: scarf still = rest angle', scarf.every((a) => a === 0.15));
  const pose = tailPose(still, 4, { idleAmp: 0 }, 3.7);
  ok('rest: tailPose summarises the chain', pose.base === 0.85 && Math.abs(pose.curl - 0.24) < 1e-12);
}

// ------------------------------------------------- amplitude ∝ driver motion
{
  const ref = 1.6; // default speedRef
  const at = (spd) => tailChain({ speed: () => spd }, 3, { idleAmp: 0 }, 20)[0];
  const full = at(ref) - 0.85, half = at(ref / 2) - 0.85;
  near('prop: settled stream at speedRef = stream (−1.6)', full, -1.6, 1e-9);
  near('prop: half speed = half stream', half / full, 0.5, 1e-9);
  // Backward motion flips the stream sign (signed driver).
  near('prop: backward speed streams forward', at(-ref) - 0.85, 1.6, 1e-9);
}

// ------------------------------------------------------------ chain dynamics
{
  // Speed steps 0 -> speedRef at t = 1: the BASE segment must lead the TIP
  // (per-segment spring lag) — at t = 1.3 the base has streamed further.
  const stepSpeed = (tt) => (tt < 1 ? 0 : 1.6);
  const angs = tailChain({ speed: stepSpeed }, 4, { idleAmp: 0 }, 1.3);
  const dev = angs.map((a, k) => a - (0.85 + 0.24 * k));
  ok('chain: base leads tip after a speed step', dev[0] < dev[3] && dev[3] < 0);
  // Turn response swings the tail (subtracted turnGain · response).
  const turn = tailChain({ turn: () => 1 }, 3, { idleAmp: 0 }, 20);
  near('chain: steady turn offset = −turnGain', turn[0] - 0.85, -0.9, 1e-9);
  // AppendageDef-supplied spring: def (k=170, c=7) ≈ freq 2.03 / decay 3.5.
  const viaDef = tailChain({ speed: () => 1.6 }, 3, { idleAmp: 0, def: { id: 'tail', kind: 'tail', attach: 'hip', segments: 3, segLen: 50, stiffness: 170, damping: 7 } }, 20);
  near('chain: def spring settles to same stream', viaDef[0] - 0.85, -1.6, 1e-9);
}

// --------------------------------------------------------------- ear flicks
{
  ok('flicks: superposition = sum of singles',
    Math.abs(earFlicks(2.3, [{ t: 2.0 }, { t: 2.15, intensity: 0.2 }]) -
      (earFlick(2.3, 2.0, {}) + earFlick(2.3, 2.15, { intensity: 0.2 }))) < 1e-12);
  ok('flicks: dir mirrors', earFlick(2.1, 2.0, { dir: -1 }) === -earFlick(2.1, 2.0, {}));
}

// ---------------------------------------------------------- accessory settle
{
  const ts = springPeakTime({ freq: 4.5, decay: 4 });
  near('accessory: swing peaks at swing amp', accessorySettle(3 + ts, 3, { swing: 0.5 }).swing, 0.5, 1e-9);
  near('accessory: bounce at landing instant = bounce amp', accessorySettle(3.000001, 3, { bounce: 0.35 }).bounce, 0.35, 1e-3);
  const late = accessorySettle(30, 3, {});
  ok('accessory: settled by tLand+27', Math.abs(late.swing) < 1e-9 && Math.abs(late.bounce) < 1e-9);
}

// ------------------------------------------------------------- boundedness
{
  const wild = {
    speed: (tt) => 40 * Math.sin(tt * 1.7) + 25 * Math.sin(tt * 0.31),
    turn: (tt) => 3 * Math.sin(tt * 0.9),
    phase: (tt) => tt * 5.1,
  };
  const adv = { speed: () => 1e6, turn: () => -1e6, phase: (tt) => tt };
  const nanM = { speed: () => NaN };
  let bounded = true;
  for (const tt of [-10, 0, 0.37, 5, 100, 10000, 1e6]) {
    for (const m of [wild, adv, nanM]) {
      for (const a of tailChain(m, 6, {}, tt)) if (!Number.isFinite(a) || Math.abs(a) > 2.8) bounded = false;
      for (const a of scarfWave(m, 6, {}, tt)) if (!Number.isFinite(a) || Math.abs(a) > 2.8) bounded = false;
      for (const a of hairSway(m, 6, {}, tt)) if (!Number.isFinite(a) || Math.abs(a) > 1.15) bounded = false;
    }
    if (!Number.isFinite(earFlick(tt, 1, { intensity: 1e6 }))) bounded = false;
    const ac = accessorySettle(tt, 1, {});
    if (!Number.isFinite(ac.swing) || !Number.isFinite(ac.bounce)) bounded = false;
    if (!Number.isFinite(springResponse(wild.speed, tt, { freq: 2.2, decay: 3.5 }))) bounded = false;
  }
  ok('bounded: all evaluators finite + in bounds for t ∈ {−10..1e6}, wild/adversarial/NaN drivers', bounded);
  // Seek to t = 10000 must not explode: spring kernels at huge τ.
  ok('bounded: kernels sane at τ=10000',
    springStepAt(10000, { freq: 2.2, decay: 3.5 }) === 1 &&
    springImpulseAt(10000, { freq: 2.2, decay: 3.5 }) === 0 &&
    Math.abs(springRampAt(10000, { freq: 2.2, decay: 3.5 }) - (10000 - (2 * 3.5) / (makeSpring(2.2, 3.5).omega ** 2))) < 1e-9);
}

// -------------------------------------------- determinism + shuffled equality
{
  const motion = {
    speed: (tt) => (tt < 2 ? 0 : tt < 6 ? 1.6 : 0.4),
    turn: (tt) => 0.6 * Math.sin(tt),
    phase: (tt) => tt * 4.4,
  };
  const times = [7.3, 0.2, 10000, 3.3, 1.05, 55.5, 2.0];
  const evalAll = (tt) => JSON.stringify([
    tailChain(motion, 5, {}, tt), hairSway(motion, 4, {}, tt), scarfWave(motion, 4, {}, tt),
    earFlicks(tt, [{ t: 1.2 }, { t: 3.0, intensity: 0.2 }]), accessorySettle(tt, 4.5, {}),
  ]);
  const inOrder = times.map(evalAll);
  const shuffledIdx = [3, 6, 0, 5, 1, 4, 2]; // fixed permutation
  const shuffled = new Array(times.length);
  for (const i of shuffledIdx) shuffled[i] = evalAll(times[i]);
  ok('determinism: shuffled evaluation order gives identical results', JSON.stringify(inOrder) === JSON.stringify(shuffled));
  ok('determinism: repeated evaluation identical', evalAll(3.3) === evalAll(3.3));
}

console.log(`secondary.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
