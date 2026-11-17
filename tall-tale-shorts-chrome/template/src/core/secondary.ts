// secondary.ts — v6 secondary motion (Phase 2, Agent 14): tails, ears, hair,
// scarves and attached accessories, evaluated ANALYTICALLY from t.
// (v7 P3 adds the wing channel — wingFlap / wingChain / wingPose, §wing.)
//
// Seam S5 (findings6/p0-01.md §3): secondary motion is closed-form springs in
// the motion.ts settle/springStep family, driven by the character's motion
// as a FUNCTION of t — never by integrated simulation. Every evaluator here
// is a pure function of (t, params, driver functions): evaluating t = 10000
// before t = 1 gives bit-identical results to evaluating in order, and no
// evaluator keeps state between calls. That is what capture's random-access
// seeking requires (BOARD6 Hard Law 3).
//
// THE SPRING MODEL. One damped oscillator, in the house (freq, decay)
// parameterisation motion.ts already uses:
//   w = 2π·freq   (the DAMPED angular frequency, rad/s)
//   d = decay     (the envelope rate: response ~ e^(−d·τ); d = ζ·ω0)
//   ω0 = sqrt(w² + d²)  (natural frequency)   ζ = d / ω0  (damping ratio)
// The oscillator tracks a target u(t):  x'' = ω0²·(u − x) − 2·d·x'.
// Three exact kernels cover every driver shape this engine produces:
//   step   — motion.springStep (reused verbatim, not re-derived)
//   kick   — motion.settle / w (the impulse response: a velocity kick)
//   ramp   — springRampAt below (unit-slope target; the integral of step)
// A piecewise-LINEAR driver is a sum of steps and ramps, so its response is
// a sum of kernels — exact, no quadrature, no history (springTrack).
// An arbitrary driver FUNCTION is sampled onto an absolute time grid and
// fed through the same exact tracker (springResponse): the only approxima-
// tion in this file, bounded two ways — the piecewise-linear sampling error
// (∝ driver curvature · Δ², Δ ≤ 0.1 s) and the finite-memory error: the
// tracker is initialised at rest at the driver's value H seconds before t,
// with H = min(9/decay, 30), so the forgotten past is worth ≤ e^−9 ≈ 1.2e-4
// of the driver's range. Both bounds are pinned by tests (tests6/14).
//
// THE (stiffness, damping) ↔ (freq, decay) MAPPING — owned here (P1-B §13
// left it open; this file fixes it). For a UNIT-MASS oscillator
// x'' = k·(u − x) − c·x':  ω0 = sqrt(k) and 2·d = c, hence
//   stiffness k = ω0² = (2π·freq)² + decay²
//   damping   c = 2 · decay
//   freq  = sqrt(stiffness − damping²/4) / (2π)
//   decay = damping / 2
// AppendageDef (core/rig.ts) speaks (stiffness, damping); the evaluators
// speak (freq, decay); springFromAppendage / appendageSpring convert.
// Authoring guidance: AppendageDef springs must be UNDERDAMPED
// (damping < 2·sqrt(stiffness)) — every painter motion in v5 is. An
// overdamped def is clamped to the underdamped boundary inside
// springFromAppendage (its effective stiffness drops); see its doc.
//
// SIGN CONVENTIONS. Angles are RADIANS in the spike painter's convention
// (findings6/p1-B.md §6, the surface Agent 07 productises): a segment angle
// a places the next joint at prev + (sin a, cos a)·segLen — 0 hangs straight
// down, + rotates the tip toward +x. For a character facing +x, BEHIND is
// negative: a forward speed (signed, + = moving toward facing) streams a
// tail/scarf to negative angles via the (negative) `stream` defaults.
// Drivers are signed the same way: speed + = toward facing, turn + =
// heading rotating toward +x-of-travel... precisely: turn is heading rate
// in rad/s, sign as authored; the tail swings OUT of a turn by default
// (response subtracted — flip `turnGain` if a painter mirrors).
//
// OUTPUT SAFETY. Every public evaluator returns finite, bounded numbers
// for ANY t and ANY driver: chain bends are clamped per segment, absolute
// angles clamp to ±2.8 rad, and non-finite driver samples are read as 0.
// Zero state at rest: with still drivers and idle amplitudes 0, every
// channel sits exactly at its rest value.

import { clamp, TAU } from './lib';
import { settle, springStep } from './motion';
import type { AppendageDef } from './rig';

// ---------------------------------------------------------------- springs

/** The house spring parameters: freq = damped frequency (Hz), decay =
 *  envelope rate (1/s). The same pair motion.settle/springStep take. */
export interface SpringParams { freq: number; decay: number }

/** A normalised spring: the (freq, decay) pair plus the derived oscillator
 *  constants every kernel needs. Build via makeSpring. */
export interface Spring {
  freq: number; decay: number;
  /** damped angular frequency w = 2π·freq (rad/s) */
  omegaD: number;
  /** natural angular frequency ω0 = sqrt(w² + decay²) (rad/s) */
  omega: number;
  /** damping ratio ζ = decay / ω0, in (0, 1) after clamping */
  zeta: number;
}

export const FREQ_MIN = 0.05, FREQ_MAX = 15, DECAY_MIN = 0.3, DECAY_MAX = 60;

/** makeSpring(freq, decay) — clamp a (freq, decay) pair into the supported
 *  underdamped region and derive the oscillator constants. The clamps are
 *  part of the contract: freq ∈ [0.05, 15] Hz, decay ∈ [0.3, 60] /s, and
 *  ζ ≤ 0.98 (a spring at ζ ≥ 1 has no oscillation to evaluate — its ωd
 *  would vanish; decay is trimmed to meet the bound, freq wins). */
export function makeSpring(freq = 2.2, decay = 3.5): Spring {
  const f = clamp(freq, FREQ_MIN, FREQ_MAX);
  let d = clamp(decay, DECAY_MIN, DECAY_MAX);
  const w = TAU * f;
  // ζ ≤ 0.98 ⇔ d ≤ 0.98·sqrt(w² + d²) ⇔ d ≤ w·0.98/sqrt(1−0.98²) ≈ 4.924·w
  d = Math.min(d, 4.924 * w);
  const omega = Math.sqrt(w * w + d * d);
  return { freq: f, decay: d, omegaD: w, omega, zeta: d / omega };
}

/** Accept a Spring, a SpringParams, or nothing (house default 2.2 / 3.5 —
 *  motion.springStep's defaults) and return the normalised Spring. */
export function asSpring(sp?: SpringParams | Spring | null): Spring {
  if (sp && typeof (sp as Spring).omegaD === 'number') return sp as Spring;
  return makeSpring(sp?.freq ?? 2.2, sp?.decay ?? 3.5);
}

/** springFromAppendage(def) — convert an AppendageDef's (stiffness,
 *  damping) into house (freq, decay) via the unit-mass mapping in the file
 *  header: decay = damping/2, freq = sqrt(stiffness − damping²/4)/(2π).
 *  UNDERDAMPED defs only (damping < 2·sqrt(stiffness)); an overdamped def
 *  is clamped to the boundary (freq floored at 0.05 Hz) and its effective
 *  stiffness is then lower than authored — documented, not silent: the
 *  returned pair is what the evaluators will actually run. */
export function springFromAppendage(def: Pick<AppendageDef, 'stiffness' | 'damping'>): SpringParams {
  const decay = Math.max(def.damping, 0) / 2;
  const wd2 = def.stiffness - decay * decay;
  const freq = Math.sqrt(Math.max(wd2, 0)) / TAU;
  return { freq: Math.max(freq, FREQ_MIN), decay };
}

/** appendageSpring(sp) — the inverse map: the (stiffness, damping) an
 *  AppendageDef must carry to reproduce a house (freq, decay) spring
 *  exactly: stiffness = (2π·freq)² + decay², damping = 2·decay. Exact
 *  round-trip with springFromAppendage for every underdamped pair. */
export function appendageSpring(sp: SpringParams): { stiffness: number; damping: number } {
  const s = asSpring(sp);
  return { stiffness: s.omega * s.omega, damping: 2 * s.decay };
}

// ---------------------------------------------------------------- kernels
// All kernels take τ = t − t0 (seconds since the event) and are exactly 0
// for τ ≤ 0.

/** springStepAt(τ, sp) — unit step response: the tracker leaving 0 for a
 *  target of 1 at τ = 0. Rises past 1 (overshoot e^(−π·decay/ωd) at
 *  τ = π/ωd) and rings down to exactly 1. This IS motion.springStep with
 *  t0 = 0 — reused, so secondary channels ring with the house feel. */
export function springStepAt(tau: number, sp?: SpringParams | Spring | null): number {
  const s = asSpring(sp);
  return springStep(tau, 0, { freq: s.freq, decay: s.decay });
}

/** springImpulseAt(τ, sp) — the raw impulse response h(τ): the tracker,
 *  at rest at 0, given a unit velocity kick at τ = 0:
 *    h(τ) = e^(−decay·τ) · sin(ωd·τ) / ωd
 *  (identically motion.settle(τ, 0, freq, decay) / ωd). Its integral over
 *  [0, ∞) is 1/ω0² — a kick of magnitude K displaces the tracker by
 *  K·h(τ) at time τ. Use springImpulsePeakAt when you want to author by
 *  peak deflection instead of kick strength. */
export function springImpulseAt(tau: number, sp?: SpringParams | Spring | null): number {
  const s = asSpring(sp);
  if (tau <= 0) return 0;
  return settle(tau, 0, s.freq, s.decay) / s.omegaD;
}

/** springPeakTime(sp) — when the impulse response peaks:
 *  τ* = atan(ωd / decay) / ωd. An ear flick authored at τ* peaks exactly
 *  there; a step response overshoots at π/ωd. */
export function springPeakTime(sp?: SpringParams | Spring | null): number {
  const s = asSpring(sp);
  return Math.atan2(s.omegaD, s.decay) / s.omegaD;
}

/** springImpulsePeakAt(τ, sp) — the impulse response normalised to peak
 *  at EXACTLY 1 (at springPeakTime): the shape an author means by "flick
 *  with intensity I" — multiply by I and the channel peaks at I. */
export function springImpulsePeakAt(tau: number, sp?: SpringParams | Spring | null): number {
  const s = asSpring(sp);
  if (tau <= 0) return 0;
  const ts = springPeakTime(s);
  const peak = Math.exp(-s.decay * ts) * Math.sin(s.omegaD * ts);
  return (Math.exp(-s.decay * tau) * Math.sin(s.omegaD * tau)) / peak;
}

/** springRampAt(τ, sp) — unit RAMP response: the tracker, at rest at 0,
 *  following a target that starts at 0 and climbs with slope 1 at τ = 0:
 *    R(τ) = τ − [ 2d − e^(−dτ)·(2d·cos(wτ) + ((d² − w²)/w)·sin(wτ)) ] / ω0²
 *  (the integral of springStepAt — a ramp is an integral of steps).
 *  Steady state: R(τ) → τ − 2·decay/ω0² — the tracker trails a moving
 *  target by the constant lag 2ζ/ω0 seconds. Derived here; verified in
 *  tests6/14 against a numerical ODE integrator. */
export function springRampAt(tau: number, sp?: SpringParams | Spring | null): number {
  const s = asSpring(sp);
  if (tau <= 0) return 0;
  const d = s.decay, w = s.omegaD, D = s.omega * s.omega;
  const e = Math.exp(-d * tau);
  return tau - (2 * d - e * (2 * d * Math.cos(w * tau) + ((d * d - w * w) / w) * Math.sin(w * tau))) / D;
}

// ------------------------------------------------------- driver evaluation

/** One step/kick event for springEvents: `step` = the target jumps by
 *  this much at time t (response ∝ springStepAt); `kick` = the tracker
 *  receives this velocity impulse at time t (response ∝ springImpulseAt).
 *  An event may carry both. */
export interface SpringEvent { t: number; step?: number; kick?: number }

/** springEvents(events, t, sp, base = 0) — exact superposition of step
 *  and kick responses over anchored events. Events after t contribute 0.
 *  This is the primitive under earFlick/accessorySettle-style beats and
 *  under locomotion start/stop transients (a gait's speed keys are steps
 *  and ramps in disguise — prefer springTrack for those). */
export function springEvents(events: ReadonlyArray<SpringEvent>, t: number, sp?: SpringParams | Spring | null, base = 0): number {
  const s = asSpring(sp);
  let x = base;
  for (const ev of events) {
    const tau = t - ev.t;
    if (tau < 0) continue;
    if (ev.step) x += ev.step * springStepAt(tau, s);
    if (ev.kick) x += ev.kick * springImpulseAt(tau, s);
  }
  return Number.isFinite(x) ? x : base;
}

/** One key of a piecewise-linear target signal for springTrack. */
export interface TrackKey { t: number; v: number }

/** springTrack(keys, t, sp) — the EXACT tracker response to a piecewise-
 *  linear target: the signal holds keys[0].v before the first key, runs
 *  linearly between keys, and holds the last value after the last key;
 *  the tracker is at rest at keys[0].v in the distant past. Duplicate key
 *  times are instantaneous jumps (step responses). No sampling, no
 *  history: a sum of ramp/step kernels over the keys at or before t.
 *  Returns 0 for an empty key list. */
export function springTrack(keys: ReadonlyArray<TrackKey>, t: number, sp?: SpringParams | Spring | null): number {
  const s = asSpring(sp);
  if (keys.length === 0) return 0;
  const ks = [...keys].sort((a, b) => a.t - b.t);
  let x = ks[0].v;
  for (let i = 1; i < ks.length; i++) {
    const t0 = ks[i - 1].t, t1 = ks[i].t, dv = ks[i].v - ks[i - 1].v;
    if (dv === 0) continue;
    const dt = t1 - t0;
    if (dt <= 0) x += dv * springStepAt(t - t1, s);
    else {
      const m = dv / dt;
      x += m * springRampAt(t - t0, s) - m * springRampAt(t - t1, s);
    }
  }
  return Number.isFinite(x) ? x : ks[0].v;
}

/** springResponse(driver, t, sp, opts?) — THE function-driver evaluator:
 *  the tracker response to an arbitrary driver FUNCTION of t (an anchor's
 *  speed, a heading, a bob), evaluated history-free. The driver is sampled
 *  onto an ABSOLUTE time grid (anchored at 0, so seeks agree bit-for-bit)
 *  over the finite-memory window [t − H, t], H = min(9/decay, 30) s, and
 *  the samples run through the exact springTrack. Sampling step Δ defaults
 *  to clamp(1/(16·freq), 0.008, 0.1) s. Non-finite driver samples read
 *  as 0. This is the evaluator the brief's "respond to a movement signal"
 *  names; springTrack/springEvents are its exact special cases. */
export function springResponse(
  driver: (t: number) => number,
  t: number,
  sp?: SpringParams | Spring | null,
  opts: { horizon?: number; step?: number } = {},
): number {
  const s = asSpring(sp);
  const H = opts.horizon ?? Math.min(9 / s.decay, 30);
  const dt = opts.step ?? clamp(1 / (16 * s.freq), 0.008, 0.1);
  const start = t - H;
  const keys: TrackKey[] = [];
  const push = (tt: number) => {
    const v = driver(tt);
    keys.push({ t: tt, v: Number.isFinite(v) ? v : 0 });
  };
  push(start);
  const k0 = Math.ceil(start / dt), k1 = Math.floor(t / dt);
  for (let k = k0; k <= k1; k++) {
    const tt = k * dt;
    if (tt > start && tt < t) push(tt);
  }
  if (t > start) push(t);
  return springTrack(keys, t, s);
}

// ------------------------------------------------------------- the anchor

/** A character's motion as pure functions of t — the driver bundle every
 *  chain evaluator consumes. All fields optional; a missing field is a
 *  still anchor for that channel.
 *  speed: signed speed along facing (engine units/s — metres/s at the
 *    character's placement scale, as locomotion reports it).
 *  turn:  heading rate (rad/s), sign as authored.
 *  phase: gait phase (radians, walkPhase's output) for wag coupling. */
export interface AnchorMotion {
  speed?: (t: number) => number;
  turn?: (t: number) => number;
  phase?: (t: number) => number;
}

const ABS_LIMIT = 2.8; // rad — no appendage segment ever leaves this, for any input

/** Progressive chain shaping shared by tailChain/scarfWave: evaluate the
 *  raw per-segment angles, then clamp each segment's BEND relative to its
 *  parent to maxBend and the absolute angle to ±ABS_LIMIT. Clamping runs
 *  root→tip, so a wild driver degrades the tip, never the root. */
function shapeChain(raw: number[], maxBend: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < raw.length; k++) {
    let a = Number.isFinite(raw[k]) ? raw[k] : 0;
    a = clamp(a, -ABS_LIMIT, ABS_LIMIT);
    if (k > 0) a = clamp(a, out[k - 1] - maxBend, out[k - 1] + maxBend);
    out.push(a);
  }
  return out;
}

/** Resolve which spring a chain runs on: explicit params.spring, else the
 *  AppendageDef's (stiffness, damping) via the header mapping, else the
 *  house default. */
function chainSpring(params: { spring?: SpringParams; def?: AppendageDef }): Spring {
  if (params.spring) return asSpring(params.spring);
  if (params.def) return asSpring(springFromAppendage(params.def));
  return asSpring(null);
}

// ------------------------------------------------------------------ tail

export interface TailParams {
  /** the appendage's spring; wins over `def` when both are given */
  spring?: SpringParams;
  /** the AppendageDef this tail was declared with — supplies the spring
   *  (via the header mapping) when `spring` is absent */
  def?: AppendageDef;
  /** resting base angle (rad). Default 0.85 — the spike painter's rest,
   *  where tailA = 0 puts the base segment there. */
  rest?: number;
  /** resting per-segment curl (rad/segment). Default 0.24 (the spike). */
  curl?: number;
  /** base-angle offset at speed = speedRef (rad). Default −1.6: at full
   *  reference speed the tail streams to near-horizontal behind. Signed:
   *  negative = behind for +x facing. */
  stream?: number;
  /** the speed (driver units) at which `stream` is fully reached. Default 1.6 */
  speedRef?: number;
  /** base-angle response per rad/s of turn rate (the tail swings OUT of
   *  a turn — the response is subtracted). Default 0.9 */
  turnGain?: number;
  /** gait wag amplitude (rad), needs motion.phase. Default 0.18 */
  wagAmp?: number;
  /** wag phase lag per segment (rad). Default 0.55 */
  wagLag?: number;
  /** spring-response lag per segment (s) — the travelling wave that makes
   *  a chain read as a chain. Default 0.045 */
  lagPerSeg?: number;
  /** max bend between neighbouring segments (rad). Default 0.85 */
  maxBend?: number;
  /** idle sway amplitude at standstill (rad), faded out as speed rises.
   *  Default 0.12; 0 = a perfectly still tail at rest. */
  idleAmp?: number;
  /** idle sway frequency (Hz). Default 0.21 (the spike's 1.3 rad/s sway) */
  idleFreq?: number;
}

/** tailChain(motion, segments, params, t) → the tail's per-segment
 *  ABSOLUTE angles at t (painter convention, see header), root first.
 *  Composition per segment k, with the spring terms evaluated at
 *  t − k·lagPerSeg (the wave travels down the chain):
 *    rest + curl·k
 *    + stream · springResponse(speed/speedRef)     — streams with motion
 *    − turnGain · springResponse(turn)             — swings out of turns
 *    + wagAmp · sin(phase − k·wagLag)              — gait wag, if phased
 *    + idleAmp · sin(2π·idleFreq·t − k·wagLag) · (1 − speedResponse)
 *  Amplitude is ∝ driver motion throughout: still air (speed 0, no phase)
 *  leaves exactly rest + curl·k plus the idle term. */
export function tailChain(motion: AnchorMotion, segments: number, params: TailParams, t: number): number[] {
  const s = chainSpring(params);
  const rest = params.rest ?? 0.85, curl = params.curl ?? 0.24;
  const stream = params.stream ?? -1.6, speedRef = params.speedRef ?? 1.6;
  const turnGain = params.turnGain ?? 0.9, wagAmp = params.wagAmp ?? 0.18;
  const wagLag = params.wagLag ?? 0.55, lagPerSeg = params.lagPerSeg ?? 0.045;
  const maxBend = params.maxBend ?? 0.85;
  const idleAmp = params.idleAmp ?? 0.12, idleFreq = params.idleFreq ?? 0.21;
  const speedFn = motion.speed, turnFn = motion.turn, phaseFn = motion.phase;
  const norm = (tt: number) => (speedFn ? speedFn(tt) / speedRef : 0);
  const speedResp = (tt: number) => (speedFn ? springResponse(norm, tt, s) : 0);
  const turnResp = (tt: number) => (turnFn ? springResponse(turnFn, tt, s) : 0);
  const raw: number[] = [];
  for (let k = 0; k < segments; k++) {
    const lagT = t - k * lagPerSeg;
    let a = rest + curl * k + stream * speedResp(lagT) - turnGain * turnResp(lagT);
    if (phaseFn) a += wagAmp * Math.sin(phaseFn(t) - k * wagLag);
    a += idleAmp * Math.sin(TAU * idleFreq * t - k * wagLag) * (1 - clamp(speedResp(t), 0, 1));
    raw.push(a);
  }
  return shapeChain(raw, maxBend);
}

/** tailPose(motion, segments, params, t) → { base, curl }: the chain
 *  summarised for painters that take a (base angle, per-segment curl)
 *  pair — the spike painter's (0.85 + tailA, 0.24 + 0.45·tailA) family.
 *  base = segment 0's angle; curl = the mean per-segment increment.
 *  Painters that can take segment angles should use tailChain directly. */
export function tailPose(motion: AnchorMotion, segments: number, params: TailParams, t: number): { base: number; curl: number } {
  const angs = tailChain(motion, segments, params, t);
  if (angs.length === 0) return { base: params.rest ?? 0.85, curl: params.curl ?? 0.24 };
  const curl = angs.length > 1 ? (angs[angs.length - 1] - angs[0]) / (angs.length - 1) : 0;
  return { base: angs[0], curl };
}

// ------------------------------------------------------------------ ears

export interface EarFlickOpts {
  spring?: SpringParams;
  /** peak deflection (rad) — the flick peaks at EXACTLY this (the impulse
   *  shape is peak-normalised). Default 0.35 */
  intensity?: number;
  /** side/direction multiplier: +1 or −1 (mirror for the far ear). Default 1 */
  dir?: number;
}

/** earFlick(t, tHit, opts) → the ear's angle offset at t for a startle
 *  anchored at tHit (a word time, a reactCue hit): 0 before the hit, then
 *  the peak-normalised impulse response — peak = intensity at
 *  tHit + springPeakTime(spring), ringing down to nothing. Default spring
 *  (5 Hz, decay 3) is the spike's ear feel, normalised: the spike's
 *  −0.3·settle(...) peaked at ≈ 0.26 rad; intensity 0.3 here peaks at
 *  exactly 0.3. Emotion coupling is the caller's: scale intensity by the
 *  mood's arousal (a shocked flick at 1.0×, a curious ear-lift at 0.4×). */
export function earFlick(t: number, tHit: number, opts: EarFlickOpts = {}): number {
  const s = asSpring(opts.spring ?? { freq: 5, decay: 3 });
  const v = (opts.dir ?? 1) * (opts.intensity ?? 0.35) * springImpulsePeakAt(t - tHit, s);
  return Number.isFinite(v) ? v : 0;
}

/** One anchored flick for earFlicks. */
export interface FlickHit { t: number; intensity?: number; dir?: number }

/** earFlicks(t, hits, spring?) — superposed earFlicks over several
 *  anchored hits (a double-take = two hits ~0.4 s apart). Linear: the sum
 *  is exactly each flick evaluated alone, added. */
export function earFlicks(t: number, hits: ReadonlyArray<FlickHit>, spring?: SpringParams): number {
  let x = 0;
  for (const h of hits) x += earFlick(t, h.t, { spring, intensity: h.intensity, dir: h.dir });
  return Number.isFinite(x) ? x : 0;
}

// ------------------------------------------------------------ hair + scarf

export interface HairParams {
  spring?: SpringParams;
  def?: AppendageDef;
  /** deflection at speed = speedRef (rad), applied against the motion
   *  (hair streams back: negative for +x facing at +speed). Default 0.55 */
  gain?: number;
  speedRef?: number;
  /** spring lag per strand (s). Default 0.03 */
  lagPerStrand?: number;
  /** travelling-wave amplitude (rad). Default 0.16 */
  waveAmp?: number;
  /** travelling-wave frequency (Hz). Default 0.9 */
  waveFreq?: number;
  /** wave phase step per strand (rad). Default 0.7 */
  waveStep?: number;
  /** idle breeze amplitude at standstill (rad). Default 0.05 */
  idleAmp?: number;
  idleFreq?: number;
  /** absolute clamp per strand (rad). Default 1.15 */
  maxSway?: number;
}

/** hairSway(motion, strands, params, t) → per-strand angles (0 = hanging
 *  straight down the head's frame), root first. Hair is a short, light
 *  chain: a spring-lagged stream term (∝ anchor speed, so still air =
 *  still hair beyond the idle breeze) plus a travelling wave whose
 *  amplitude grows with speed. Default spring (1.8 Hz, decay 2.8) is
 *  looser than the tail's — hair settles slower than it swings. */
export function hairSway(motion: AnchorMotion, strands: number, params: HairParams = {}, t: number): number[] {
  const s = params.spring || params.def ? chainSpring(params) : asSpring({ freq: 1.8, decay: 2.8 });
  const gain = params.gain ?? 0.55, speedRef = params.speedRef ?? 1.6;
  const lag = params.lagPerStrand ?? 0.03;
  const waveAmp = params.waveAmp ?? 0.16, waveFreq = params.waveFreq ?? 0.9, waveStep = params.waveStep ?? 0.7;
  const idleAmp = params.idleAmp ?? 0.05, idleFreq = params.idleFreq ?? 0.3;
  const maxSway = params.maxSway ?? 1.15;
  const speedFn = motion.speed;
  const norm = (tt: number) => (speedFn ? speedFn(tt) / speedRef : 0);
  const resp = (tt: number) => (speedFn ? springResponse(norm, tt, s) : 0);
  const energy = Math.abs(resp(t));
  const out: number[] = [];
  for (let k = 0; k < strands; k++) {
    let a = -gain * resp(t - k * lag);
    a += waveAmp * Math.sin(TAU * waveFreq * t - k * waveStep) * clamp(energy, 0, 1);
    a += idleAmp * Math.sin(TAU * idleFreq * t - k * waveStep * 1.4);
    out.push(clamp(Number.isFinite(a) ? a : 0, -maxSway, maxSway));
  }
  return out;
}

export interface ScarfParams {
  spring?: SpringParams;
  def?: AppendageDef;
  /** resting base angle (rad). Default 0.15 — a scarf hangs nearly down */
  rest?: number;
  /** stream offset at speed = speedRef (rad). Default −1.05 */
  stream?: number;
  speedRef?: number;
  /** spring lag per segment (s). Default 0.06 — scarves trail slower than tails */
  lagPerSeg?: number;
  /** travelling-wave amplitude (rad) — the scarf's signature ripple. Default 0.3 */
  waveAmp?: number;
  /** ripple frequency (Hz). Default 1.6 */
  waveFreq?: number;
  /** ripple phase step per segment (rad). Default 0.85 */
  waveStep?: number;
  idleAmp?: number;
  idleFreq?: number;
  maxBend?: number;
}

/** scarfWave(motion, segments, params, t) → per-segment absolute angles,
 *  root first. A scarf is a tail worn at the neck with a stronger ripple:
 *  freedom grows toward the tip (the growth factor 0.5 → 1 along the
 *  chain scales both the stream and the wave), and the wave's phase
 *  advances with the smoothed speed, so a run literally ripples faster
 *  than a walk. Same rest/idle contract as the tail. */
export function scarfWave(motion: AnchorMotion, segments: number, params: ScarfParams = {}, t: number): number[] {
  const s = params.spring || params.def ? chainSpring(params) : asSpring({ freq: 2.4, decay: 3.2 });
  const rest = params.rest ?? 0.15, stream = params.stream ?? -1.05, speedRef = params.speedRef ?? 1.6;
  const lagPerSeg = params.lagPerSeg ?? 0.06;
  const waveAmp = params.waveAmp ?? 0.3, waveFreq = params.waveFreq ?? 1.6, waveStep = params.waveStep ?? 0.85;
  const idleAmp = params.idleAmp ?? 0.06, idleFreq = params.idleFreq ?? 0.25;
  const maxBend = params.maxBend ?? 0.8;
  const speedFn = motion.speed;
  const norm = (tt: number) => (speedFn ? speedFn(tt) / speedRef : 0);
  const resp = (tt: number) => (speedFn ? springResponse(norm, tt, s) : 0);
  const energy = resp(t);
  const raw: number[] = [];
  for (let k = 0; k < segments; k++) {
    const g = segments > 1 ? 0.5 + 0.5 * (k / (segments - 1)) : 1;
    let a = rest + stream * g * resp(t - k * lagPerSeg);
    a += waveAmp * g * Math.sin(TAU * waveFreq * t - k * waveStep + 1.5 * energy) * clamp(Math.abs(energy), 0, 1);
    a += idleAmp * Math.sin(TAU * idleFreq * t - k * waveStep) * (1 - clamp(Math.abs(energy), 0, 1));
    raw.push(a);
  }
  return shapeChain(raw, maxBend);
}

// ------------------------------------------------------------- accessories

export interface AccessorySettleOpts {
  spring?: SpringParams;
  /** swing amplitude (rad): the accessory (medal, charm, hat brim, a held
   *  prop's lag angle) peaks at exactly this after the landing. Default 0.5 */
  swing?: number;
  /** bounce amplitude: residual squash at the landing instant, recovering
   *  through the step response (1 − step). Default 0.35 */
  bounce?: number;
  /** swing direction (+1 / −1, facing-dependent). Default 1 */
  dir?: number;
}

/** accessorySettle(t, tLand, opts) → { swing, bounce } for anything
 *  rigidly attached to a character who lands at tLand (a jump's touchdown,
 *  a dropped catch, a door slam the character is holding):
 *    swing  — the peak-normalised impulse response: the accessory keeps
 *             moving after the body stops, peaks at `swing` radians at
 *             tLand + springPeakTime, rings down. Apply to the accessory's
 *             own angle (a medal on its cord, a held prop's lag).
 *    bounce — squash that starts at `bounce` at the instant of landing
 *             and recovers with the step response's overshoot (it passes
 *             through 0 and rings slightly negative — a hat that settles
 *             ON, a backpack that stops jiggling).
 *  Both are exactly 0 before tLand. Compose with Agent 12's landing time;
 *  the accessory does not need its own simulation. */
export function accessorySettle(t: number, tLand: number, opts: AccessorySettleOpts = {}): { swing: number; bounce: number } {
  const s = asSpring(opts.spring ?? { freq: 4.5, decay: 4 });
  const tau = t - tLand;
  if (tau <= 0) return { swing: 0, bounce: 0 };
  const swing = (opts.dir ?? 1) * (opts.swing ?? 0.5) * springImpulsePeakAt(tau, s);
  const bounce = (opts.bounce ?? 0.35) * (1 - springStepAt(tau, s));
  return { swing: Number.isFinite(swing) ? swing : 0, bounce: Number.isFinite(bounce) ? bounce : 0 };
}

// ------------------------------------------------------------------ wing
// The wing channel (v7 P3, D6 Pip third): the last appendage to get an
// evaluator. A wing is a SHORT chain (BIRD_RIG declares 2 segments) whose
// POSE is the channel: a fold amount interpolates two genuinely different
// silhouettes — folded, the outer segments tuck BACK along the body
// (per-joint bend −foldBend, a compact layered teardrop at the torso);
// spread, the chain straightens and lifts toward horizontal (base →
// spreadBase, bend → spreadBend). It is NOT one shape rotated: fold
// changes the bend between segments, spread changes both the base angle
// and the bend, and flap (phase-driven, amplitude ∝ spread — a folded
// wing does not flap) rides on top with a per-segment lag. Angles are
// the file's chain convention: 0 = straight down, + toward +x (facing);
// the painter's wing root sits on the torso's facing side.
//
// Composition mirrors tailChain: spring terms come from springResponse
// on the house spring (params.spring, else the AppendageDef's via
// springFromAppendage, else the house default), the authored fold may be
// a FUNCTION of t — spring-tracked the same way, so a fold→spread beat
// rings like every other secondary channel instead of snapping.

export interface WingParams {
  /** the appendage's spring; wins over `def` when both are given */
  spring?: SpringParams;
  /** the AppendageDef this wing was declared with — supplies the spring
   *  (via the header mapping) when `spring` is absent */
  def?: AppendageDef;
  /** authored fold amount 0..1: 1 = fully folded along the body,
   *  0 = fully spread. A function is spring-tracked; a number is taken
   *  as-is. Default 1 (folded — the resting bird). */
  fold?: number | ((t: number) => number);
  /** segment-0 absolute angle at full fold (rad). Default 1.25 — down
   *  the body's flank, tipped toward horizontal (the legacy ellipse's
   *  long axis sat at 0.72 in chain convention, but at 0.72 — and even
   *  at 1.0 — the tucked outer segment collapses INTO the torso
   *  silhouette and the fold stops reading: proof-still iterations in
   *  findings/p3-05-wing-channel.md. At 1.25 the base segment's joint
   *  protrudes past the body edge, the fold-back layers ON the flank,
   *  and the far wing's base panel crescents out behind the body —
   *  the folded profile the R12 acceptance wording is judged against). */
  foldBase?: number;
  /** segment-0 absolute angle at full spread (rad). Default 1.5 —
   *  near-horizontal, tipped fractionally up. */
  spreadBase?: number;
  /** fold-back bend magnitude per joint at full fold (rad, subtracted:
   *  outer segments tuck back toward the body). Default 2.0 */
  foldBend?: number;
  /** per-joint bend at full spread (rad). Default 0.18 — nearly
   *  straight, a slight continuation past the base direction. */
  spreadBend?: number;
  /** flap amplitude (rad) at full spread, driven by motion.phase
   *  (flight beats key phase = 2π·flapHz·t in shot code). Default 0.5 */
  flapAmp?: number;
  /** flap phase lag per segment (rad) — the tip trails the base through
   *  a flap, the travelling wave that makes it read as a wing. Default 0.6 */
  flapLag?: number;
  /** the speed (driver units) at which the speed response saturates.
   *  Default 1.6 (the tail's reference). */
  speedRef?: number;
  /** how much anchor speed opens an authored fold: at speed = speedRef
   *  the effective fold is multiplied by (1 − speedSpread), so fast
   *  motion (flight, a dive) spreads the wing even when the shot
   *  authored it folded; an authored spread (fold 0) is unaffected.
   *  Default 0.65 */
  speedSpread?: number;
  /** idle breathing amplitude (rad) at standstill, faded as speed
   *  rises. Default 0.03 — a folded wing barely breathes; 0 = still. */
  idleAmp?: number;
  /** idle breathing frequency (Hz). Default 0.25 */
  idleFreq?: number;
  /** max bend between neighbouring segments (rad). Default 2.2 — a
   *  wing fold is a deep tuck, far past the tail's 0.85. */
  maxBend?: number;
}

/** The wing's evaluated pose at t: the effective fold/spread after the
 *  speed response, the base flap angle, and the per-segment ABSOLUTE
 *  angles the painter consumes as state `wingSegs` (root first). */
export interface WingPose {
  /** effective fold 0..1 (authored fold after the speed response) */
  fold: number;
  /** 1 − fold */
  spread: number;
  /** base-segment flap angle at t (rad) — wingFlap's value */
  flap: number;
  /** segment 0's absolute angle (= segs[0] when segments > 0) */
  base: number;
  /** the per-joint bend applied (rad, signed) */
  bend: number;
  /** per-segment absolute angles, root first */
  segs: number[];
}

interface WingResolved {
  s: Spring;
  foldBase: number; spreadBase: number; foldBend: number; spreadBend: number;
  flapAmp: number; flapLag: number; speedSpread: number;
  idleAmp: number; idleFreq: number; maxBend: number;
  effFold: number; speedResp: number;
}

function resolveWing(motion: AnchorMotion, params: WingParams, t: number): WingResolved {
  const s = chainSpring(params);
  const speedRef = params.speedRef ?? 1.6;
  const speedFn = motion.speed;
  const norm = (tt: number) => (speedFn ? speedFn(tt) / speedRef : 0);
  const speedResp = speedFn ? clamp(springResponse(norm, t, s), 0, 1) : 0;
  const authored = typeof params.fold === 'function'
    ? springResponse(params.fold, t, s)
    : (params.fold ?? 1);
  const speedSpread = params.speedSpread ?? 0.65;
  const effFold = clamp((Number.isFinite(authored) ? authored : 1) * (1 - speedSpread * speedResp), 0, 1);
  return {
    s,
    foldBase: params.foldBase ?? 1.25, spreadBase: params.spreadBase ?? 1.5,
    foldBend: params.foldBend ?? 2.0, spreadBend: params.spreadBend ?? 0.18,
    flapAmp: params.flapAmp ?? 0.5, flapLag: params.flapLag ?? 0.6,
    speedSpread, idleAmp: params.idleAmp ?? 0.03, idleFreq: params.idleFreq ?? 0.25,
    maxBend: params.maxBend ?? 2.2,
    effFold, speedResp,
  };
}

/** wingFlap(motion, params, t) → the wing's base flap angle at t (rad):
 *  flapAmp · spread · sin(phase(t)) — exactly 0 with no phase driver,
 *  and exactly 0 at full fold whatever the phase does (a folded wing
 *  does not flap). Shot code that only needs the scalar (e.g. to add
 *  onto wingA for a legacy one-off) uses this; painters should take
 *  wingPose's segs. */
export function wingFlap(motion: AnchorMotion, params: WingParams = {}, t: number): number {
  const r = resolveWing(motion, params, t);
  const phaseFn = motion.phase;
  if (!phaseFn) return 0;
  const v = r.flapAmp * (1 - r.effFold) * Math.sin(phaseFn(t));
  return Number.isFinite(v) ? v : 0;
}

/** wingChain(motion, segments, params, t) → the wing's per-segment
 *  ABSOLUTE angles at t (chain convention, root first) for a chain of
 *  `segments` segments — ANY wing appendage def's declared count, not
 *  a fixed two. Per segment k:
 *    base = foldBase + (spreadBase − foldBase) · spread
 *    bend = −foldBend + (foldBend + spreadBend) · spread   (per joint)
 *    a_k  = base + bend·k
 *         + flapAmp · spread · sin(phase − k·flapLag)     — if phased
 *         + idleAmp · sin(2π·idleFreq·t − k·flapLag) · (1 − speedResp)
 *  then shapeChain's bend/absolute clamps. At rest (fold 1, no drivers,
 *  idleAmp 0) the chain is exactly [foldBase, foldBase − foldBend, …]:
 *  the folded profile. At fold 0 it is the straight lifted spread. */
export function wingChain(motion: AnchorMotion, segments: number, params: WingParams = {}, t: number): number[] {
  const r = resolveWing(motion, params, t);
  const spread = 1 - r.effFold;
  const base = r.foldBase + (r.spreadBase - r.foldBase) * spread;
  const bend = -r.foldBend + (r.foldBend + r.spreadBend) * spread;
  const phaseFn = motion.phase;
  const raw: number[] = [];
  for (let k = 0; k < segments; k++) {
    let a = base + bend * k;
    if (phaseFn) a += r.flapAmp * spread * Math.sin(phaseFn(t) - k * r.flapLag);
    a += r.idleAmp * Math.sin(TAU * r.idleFreq * t - k * r.flapLag) * (1 - r.speedResp);
    raw.push(a);
  }
  return shapeChain(raw, r.maxBend);
}

/** wingPose(motion, segments, params, t) → the full WingPose: the
 *  chain plus the fold/spread/flap summary, for painters and for shot
 *  code that wants to know HOW folded the wing currently reads. */
export function wingPose(motion: AnchorMotion, segments: number, params: WingParams = {}, t: number): WingPose {
  const r = resolveWing(motion, params, t);
  const spread = 1 - r.effFold;
  const segs = wingChain(motion, segments, params, t);
  const bend = -r.foldBend + (r.foldBend + r.spreadBend) * spread;
  const base = segs.length ? segs[0] : r.foldBase + (r.spreadBase - r.foldBase) * spread;
  return { fold: r.effFold, spread, flap: wingFlap(motion, params, t), base, bend, segs };
}
