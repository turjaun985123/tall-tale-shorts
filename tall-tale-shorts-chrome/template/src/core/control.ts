// control.ts — the v6 animation-controller RUNTIME (Phase 2, Agent 10).
// Turns a ControllerDef (controller.ts, frozen P1-C) plus a character's clip
// set into a per-frame Partial<ToonState>: the missing half of the contract.
// controller.ts says WHICH state a character is in at time t and how far a
// crossfade has run; this file evaluates the clips and composes the pose.
//
//   const pose = evaluateController(heroDef, heroClips, anchors, t, params);
//   hero.set(mergePartials([basePose, pose]));        // the S1 layer merge
//
// The returned Partial is placed by the CALLER at the controller's S1 layer
// via mergePartials (architecture S1: base → locomotion → action → acting →
// face). A PriorityRig's output already contains its base controller, so a
// rig is placed ONCE, never per band.
//
// Everything here is a pure function of (def, clips, anchors, t, params) —
// no accumulated state, no clocks, no randomness (ADR-7). Probing times in
// any order, repeatedly, or from a scrubbing playhead gives identical
// results; the unit suite asserts exactly that.
//
// ── The blend protocol (frozen by P1-C, implemented verbatim) ────────────
// resolveState is the only state authority; this runtime never re-derives
// state. When resolveState reports an open blend window, the from-clip is
// evaluated at blendFromLocalT, the to-clip at localT, and the two partials
// are composed with clips.ts blendPartials at blendWeight (the INCOMING
// state's weight). Outside a window only the current clip evaluates.
// blendPartials is endpoint-exact — weight 0 is purely the from-pose,
// weight 1 purely the to-pose — so a crossfade starts and lands clean.
//
// ── Interrupt semantics (defined here; the protocol's one generalisation) ─
// resolveState reports only the LAST transition's blend. If that transition
// fired while an EARLIER crossfade was still open, the pose on screen at the
// interrupt instant is not clip(blendFrom) — the earlier blend's from-clip
// is still mixed into it. Evaluating the bare intermediate clip would pop.
// So the from-side is defined RECURSIVELY (the "interrupted prefix"):
//
//   V(def, t):  R = resolveState(def, anchors, t)
//     no blend open → eval clip(R.clip) at R.localT
//     blend open    → blendPartials(V(def⁻, t), eval clip(R.clip) at
//                     R.localT, R.blendWeight)
//   where def⁻ is def with the interrupted state (R.blendFrom) stripped of
//   every transition whose anchor time is ≥ the interrupt instant
//   (t − R.localT). In def⁻ the interrupted state's story ends where the
//   interrupt cut it away, so the prefix keeps resolving — and keeps
//   blending — exactly as it would have, had the interrupt never come.
//
// Properties (all unit-tested in tests6/10):
//   COINCIDENCE — when no earlier blend was open at the interrupt (the
//     normal case), the prefix resolves to the bare from-clip at
//     blendFromLocalT and the result IS the frozen protocol's composition,
//     bit for bit.
//   CONTINUITY — at the interrupt instant the new weight is 0 and
//     blendPartials(x, y, 0) === x, so V equals the prefix's value, which is
//     the left-hand limit: re-targeting never pops, at any chain depth.
//   LIVE FROM-SIDE — during the new crossfade the from-side keeps
//     animating as the interrupted evaluation (its own blends still
//     resolving), it does not freeze at the interrupt pose. This mirrors
//     the protocol itself, whose from-side is a live clip evaluation; a
//     freeze-frame was considered and rejected for exactly that reason.
// Termination: every recursion strips at least the transition that fired,
// so depth is bounded by the def's transition count.
//
// ── Priorities and recovery (the brief's react > interact > locomotion >
// idle) ───────────────────────────────────────────────────────────────────
// The frozen ControllerDef has no priority fields, and this runtime does
// not fork it. Priorities live one layer up, in a PriorityRig: a base
// ControllerDef (usually locomotion) plus PriorityStateDefs — anchored,
// time-boxed clips in a priority BAND. A priority state engages at its
// anchor time τ, blends in over blendIn, holds at full weight until
// τ + hold, blends out over blendOut, and is gone. Its envelope weight is
// a smootherstep ramp in, a plateau, a smootherstep ramp out; the envelope
// value is handed to blendPartials as-is (never eased twice).
//
// Composition folds bands in ASCENDING rank — base first, then idle,
// locomotion, interact, react — each engaged band's winner blended over
// everything below it. Within a band the LATEST-entered engaged state wins
// outright; ties at the same instant go to the later array entry.
// RECOVERY is the dual of preemption and needs no bookkeeping: every
// engaged state keeps its own clock (clip localT = t − τ) whether or not
// it is currently winning, so when a higher band's window closes — or a
// same-band usurper's does — control falls back to the interrupted state
// RESUMED MID-ACTION at its current local time, provided its own window is
// still open; if that window has also closed, the next layer down shows.
// Because engagement is derived from (anchors, t) alone, "recovery" is
// just evaluation: scrub backwards and the preempted state is back.
//
// Cost: evaluateController is O(chain²) resolveState folds in the worst
// case (one per open blend in the chain); defs are shot-scale (a handful
// of states), so this is noise next to a clip evaluation.

import { smootherstep } from './motion';
import type { ToonState } from './toon';
import { evalClip, blendPartials, type ClipDef, type ClipFn } from './clips';
import {
  resolveState,
  type AnchorMap,
  type ControllerDef,
  type ControllerTransition,
  type TransitionKind,
} from './controller';

/** A character's clip set: each entry a ClipDef (evaluated by evalClip)
 *  or an imperative ClipFn — both are ClipFn-currency at evaluation. */
export type ClipSet = Readonly<Record<string, ClipDef | ClipFn>>;

/** Evaluate one clip-set entry at a local time; a missing id contributes
 *  the empty partial (resolveState's totality, extended to clips: a shot
 *  renders, and validateControllerDef below is where the typo is loud). */
function evalFromSet(
  clipsById: ClipSet,
  id: string,
  localT: number,
  params: Record<string, number>,
): Partial<ToonState> {
  const c = clipsById[id];
  if (!c) return {};
  return typeof c === 'function' ? c(localT, params) : evalClip(c, localT, params);
}

/** Anchor time of a transition under a map — mirrors controller.ts's
 *  (module-private) anchorTime exactly: word/event read the caller-built
 *  map, 'time' parses its decimal-string anchor; a missing or unparseable
 *  anchor is +Infinity and never fires. Kept in lockstep with the contract
 *  by the unit suite, which runs both over the same timelines. */
function anchorTimeOf(tr: ControllerTransition, anchors: AnchorMap): number {
  if (tr.at === 'time') {
    const v = tr.anchor === undefined ? NaN : Number(tr.anchor);
    return Number.isFinite(v) ? v : Number.POSITIVE_INFINITY;
  }
  const v = tr.anchor === undefined ? undefined : anchors[tr.anchor];
  return v === undefined ? Number.POSITIVE_INFINITY : v;
}

/**
 * evaluateController — the ControllerDef runtime: which clip, at which
 * local time, blended how, as ONE Partial<ToonState> for time t.
 *   def       the state machine (states[0] is initial, entered at t = 0)
 *   clipsById the character's clip set, keyed by the states' clip ids
 *   anchors   word/event anchor times, resolved by the CALLER (timing.ts
 *             Wd semantics for words; event anchors compiled at build)
 *   params    clip parameters, passed through to every clip evaluation
 * Implements the frozen crossfade protocol; an anchored transition that
 * fires DURING an open blend re-targets from the current blended pose per
 * the interrupt semantics in the header.
 */
export function evaluateController(
  def: ControllerDef,
  clipsById: ClipSet,
  anchors: AnchorMap,
  t: number,
  params: Record<string, number> = {},
): Partial<ToonState> {
  const r = resolveState(def, anchors, t);
  const to = evalFromSet(clipsById, r.clip, r.localT, params);
  if (r.blendFrom === undefined || r.blendFromClip === undefined || r.blendWeight === undefined) return to;
  const from = evalInterruptedPrefix(def, r.blendFrom, t - r.localT, clipsById, anchors, t, params);
  // Defensive: the prefix is the protocol's from-side by construction; if a
  // pathological def ever made it vanish, fall back to the literal protocol.
  return blendPartials(from ?? evalFromSet(clipsById, r.blendFromClip, r.blendFromLocalT ?? r.localT, params), to, r.blendWeight);
}

/** The interrupted prefix V(def⁻, t) from the header: evaluate the
 *  controller as if the transition that left `fromStateId` at `firedAt`
 *  (and every later exit of that state) had never been declared. Returns
 *  undefined only when the def has no such state — impossible for a
 *  blendFrom that resolveState itself produced from this def. */
function evalInterruptedPrefix(
  def: ControllerDef,
  fromStateId: string,
  firedAt: number,
  clipsById: ClipSet,
  anchors: AnchorMap,
  t: number,
  params: Record<string, number>,
): Partial<ToonState> | undefined {
  const idx = def.states.findIndex((s) => s.id === fromStateId);
  if (idx < 0) return undefined;
  const reduced: ControllerDef = {
    states: def.states.map((s, i) =>
      i === idx
        ? { ...s, transitions: s.transitions.filter((tr) => anchorTimeOf(tr, anchors) < firedAt) }
        : s,
    ),
  };
  return evaluateController(reduced, clipsById, anchors, t, params);
}

// ── priorities ────────────────────────────────────────────────────────────

/** Priority bands, lowest to highest: a higher band preempts every band
 *  below it while engaged. This ordering is the brief's, verbatim. */
export type PriorityBand = 'idle' | 'locomotion' | 'interact' | 'react';

export const BAND_RANK: Record<PriorityBand, number> = {
  idle: 0,
  locomotion: 1,
  interact: 2,
  react: 3,
};

const BANDS_ASC: PriorityBand[] = ['idle', 'locomotion', 'interact', 'react'];

/** One anchored, time-boxed priority state. `hold` is measured from entry
 *  to the START of the fade-out: the state is fully itself on
 *  [τ + blendIn, τ + hold], and its whole engaged span is
 *  [τ, τ + hold + blendOut). blendIn / blendOut default to 0 (hard edges).
 *  The clip plays on its own clock from entry (localT = t − τ), engaged or
 *  shadowed alike — that is what makes recovery resume mid-action. */
export interface PriorityStateDef {
  id: string;
  clip: string;
  band: PriorityBand;
  at: TransitionKind;
  anchor?: string;
  hold: number;
  blendIn?: number;
  blendOut?: number;
}

/** A base controller plus its priority states. The base is evaluated by
 *  evaluateController (full state machine, blends and interrupts); the
 *  priority states are NOT states of that machine and never disturb its
 *  resolution — they only blend over its output while engaged. */
export interface PriorityRig {
  base: ControllerDef;
  states?: PriorityStateDef[];
}

/** A band's current winner, as evaluatePriorityRig composes it. */
export interface PriorityWinner {
  id: string;
  band: PriorityBand;
  clip: string;
  /** the state's own clock: t − entry time */
  localT: number;
  /** envelope weight at t, in (0, 1] — exactly what blendPartials gets */
  weight: number;
}

function priorityAnchorTime(s: PriorityStateDef, anchors: AnchorMap): number {
  return anchorTimeOf({ to: s.id, at: s.at, anchor: s.anchor, blend: 0 }, anchors);
}

/** The envelope: smootherstep in over blendIn, 1 until τ + hold,
 *  smootherstep out over blendOut, 0 outside [τ, τ + hold + blendOut).
 *  At the entry instant with blendIn > 0 the weight is 0 — engagement is
 *  continuous, never a pop. */
function envelopeWeight(s: PriorityStateDef, tau: number, t: number): number {
  const blendIn = s.blendIn ?? 0;
  const blendOut = s.blendOut ?? 0;
  const local = t - tau;
  if (local < 0 || local >= s.hold + blendOut) return 0;
  if (blendIn > 0 && local < blendIn) return smootherstep(local / blendIn);
  if (blendOut > 0 && local >= s.hold) return 1 - smootherstep((local - s.hold) / blendOut);
  return 1;
}

/**
 * resolvePriority — which priority states are winning at t: at most one
 * per band (the latest-entered engaged state; a same-instant tie goes to
 * the later array entry), returned in ascending band order — the exact
 * fold order evaluatePriorityRig composes in. The introspection surface
 * for QA and for shots that want to KNOW a reaction is live.
 */
export function resolvePriority(rig: PriorityRig, anchors: AnchorMap, t: number): PriorityWinner[] {
  const winners: PriorityWinner[] = [];
  for (const band of BANDS_ASC) {
    let best: { s: PriorityStateDef; tau: number; w: number } | undefined;
    for (const s of rig.states ?? []) {
      if (s.band !== band) continue;
      const tau = priorityAnchorTime(s, anchors);
      if (!Number.isFinite(tau)) continue;
      const w = envelopeWeight(s, tau, t);
      if (w <= 0) continue;
      // latest entry wins; >= keeps the later array entry on a tie
      if (!best || tau >= best.tau) best = { s, tau, w };
    }
    if (best) winners.push({ id: best.s.id, band, clip: best.s.clip, localT: t - best.tau, weight: best.w });
  }
  return winners;
}

/**
 * evaluatePriorityRig — base controller first, then each band's winner
 * blended over the accumulated pose in ascending rank, at its envelope
 * weight. Envelope weights are NOT renormalised across bands: two
 * half-faded bands compose through blendPartials' per-field rules, which
 * is the specified behaviour (and what keeps entry/exit continuous).
 */
export function evaluatePriorityRig(
  rig: PriorityRig,
  clipsById: ClipSet,
  anchors: AnchorMap,
  t: number,
  params: Record<string, number> = {},
): Partial<ToonState> {
  let acc = evaluateController(rig.base, clipsById, anchors, t, params);
  for (const w of resolvePriority(rig, anchors, t)) {
    acc = blendPartials(acc, evalFromSet(clipsById, w.clip, w.localT, params), w.weight);
  }
  return acc;
}

// ── the worked example: a locomotion controller factory ──────────────────

export type GaitId = 'idle' | 'walk' | 'run';

export interface LocomotionControllerOpts {
  /** clip id per gait; defaults are the gait names themselves */
  clips?: Partial<Record<GaitId, string>>;
  /** crossfade seconds on every gait change; default 0.18 */
  blend?: number;
  /** event-anchor names; defaults 'loco:walk', 'loco:run',
   *  'loco:walk:down', 'loco:idle' */
  anchors?: Partial<Record<'toWalk' | 'toRun' | 'toWalkDown' | 'toIdle', string>>;
}

export const LOCO_ANCHORS = {
  toWalk: 'loco:walk',
  toRun: 'loco:run',
  toWalkDown: 'loco:walk:down',
  toIdle: 'loco:idle',
} as const;

/**
 * locomotionController — the default locomotion state machine:
 * idle ⇄ walk ⇄ run, every change an event-anchored crossfade. The event
 * anchors are the seam between planning and playback: the shot (or Agent
 * 11's locomotion runtime) decides WHEN gaits change — from a speed
 * profile via gaitForSpeed, from word anchors, from blocking — compiles
 * those decisions to times, and hands them in as the AnchorMap (built by
 * locomotionAnchors below). Skip-level changes (idle → run) work because
 * idle declares the run anchor directly; a same-instant walk + run anchor
 * chains through walk within the one instant (array order: toRun is
 * declared first on walk, so the chain lands on run). Multi-cycle shots
 * (walk → run → walk → run …) declare more anchors on the returned def —
 * it is plain data; extend it, don't fork it.
 */
export function locomotionController(opts: LocomotionControllerOpts = {}): ControllerDef {
  const clip = (g: GaitId) => opts.clips?.[g] ?? g;
  const blend = opts.blend ?? 0.18;
  const a = { ...LOCO_ANCHORS, ...opts.anchors };
  const ev = (to: GaitId, anchor: string): ControllerTransition => ({ to, at: 'event', anchor, blend });
  return {
    states: [
      { id: 'idle', clip: clip('idle'), transitions: [ev('walk', a.toWalk), ev('run', a.toRun)] },
      { id: 'walk', clip: clip('walk'), transitions: [ev('run', a.toRun), ev('idle', a.toIdle)] },
      { id: 'run', clip: clip('run'), transitions: [ev('walk', a.toWalkDown), ev('idle', a.toIdle)] },
    ],
  };
}

/** Compile gait-change times into the AnchorMap locomotionController
 *  reads (with matching custom anchor names when the factory got them). */
export function locomotionAnchors(
  times: { walkAt?: number; runAt?: number; walkDownAt?: number; idleAt?: number },
  names: Partial<Record<'toWalk' | 'toRun' | 'toWalkDown' | 'toIdle', string>> = {},
): AnchorMap {
  const a = { ...LOCO_ANCHORS, ...names };
  const out: Record<string, number> = {};
  if (times.walkAt !== undefined) out[a.toWalk] = times.walkAt;
  if (times.runAt !== undefined) out[a.toRun] = times.runAt;
  if (times.walkDownAt !== undefined) out[a.toWalkDown] = times.walkDownAt;
  if (times.idleAt !== undefined) out[a.toIdle] = times.idleAt;
  return out;
}

/**
 * gaitForSpeed — the default speed → gait classification the factory's
 * worked example plans with. Thresholds are metres/second for a standard
 * ~1.75 m character (amble below 0.8, honest walk below 2.6, run above);
 * they are heuristics, not physics — pass thresholds for kids, elders or
 * a hurry. A negative speed is idle (root motion direction is the clip's
 * business, not the gait's).
 */
export function gaitForSpeed(
  speed: number,
  thresholds: { walkAt?: number; runAt?: number } = {},
): GaitId {
  const walkAt = thresholds.walkAt ?? 0.8;
  const runAt = thresholds.runAt ?? 2.6;
  const s = Math.max(0, speed);
  return s < walkAt ? 'idle' : s < runAt ? 'walk' : 'run';
}

// ── validation (the loud half of the contract) ────────────────────────────
// resolveState and the evaluators above are total by design — a dangling
// reference degrades to a held pose instead of crashing a render. These
// validators are where authoring errors are LOUD instead: run them at
// build/check time (Phase 2's check tooling calls them; a shot may too).
// Each returns human-readable problems; an empty array is a clean bill.

export function validateControllerDef(def: ControllerDef, clipsById?: ClipSet): string[] {
  const problems: string[] = [];
  if (def.states.length === 0) {
    problems.push('controller has no states (states[0] is the initial state — a def needs at least one)');
    return problems;
  }
  const ids = new Set<string>();
  for (const s of def.states) {
    if (ids.has(s.id)) problems.push(`duplicate state id '${s.id}' (resolution keeps the first; the rest is dead data)`);
    ids.add(s.id);
    if (clipsById && !(s.clip in clipsById)) problems.push(`state '${s.id}' references missing clip '${s.clip}'`);
  }
  for (const s of def.states) {
    for (const tr of s.transitions) {
      if (!ids.has(tr.to)) problems.push(`state '${s.id}' transitions to unknown state '${tr.to}' (resolution stops at '${s.id}' instead)`);
      if (tr.blend < 0) problems.push(`state '${s.id}' → '${tr.to}': negative blend ${tr.blend}`);
      if (tr.at === 'time') {
        if (tr.anchor === undefined || !Number.isFinite(Number(tr.anchor)))
          problems.push(`state '${s.id}' → '${tr.to}': 'time' transition anchor '${tr.anchor}' is not a finite decimal string — it can never fire`);
      } else if (tr.anchor === undefined) {
        problems.push(`state '${s.id}' → '${tr.to}': '${tr.at}' transition has no anchor name — it can never fire`);
      }
    }
  }
  return problems;
}

export function validatePriorityRig(rig: PriorityRig, clipsById?: ClipSet): string[] {
  const problems = validateControllerDef(rig.base, clipsById);
  const ids = new Set<string>();
  for (const s of rig.states ?? []) {
    if (ids.has(s.id)) problems.push(`duplicate priority state id '${s.id}'`);
    ids.add(s.id);
    if (!(s.band in BAND_RANK)) problems.push(`priority state '${s.id}': unknown band '${s.band}' (idle | locomotion | interact | react)`);
    if (s.hold < 0) problems.push(`priority state '${s.id}': negative hold ${s.hold}`);
    if ((s.blendIn ?? 0) < 0) problems.push(`priority state '${s.id}': negative blendIn ${s.blendIn}`);
    if ((s.blendOut ?? 0) < 0) problems.push(`priority state '${s.id}': negative blendOut ${s.blendOut}`);
    if (s.at !== 'time' && s.anchor === undefined) problems.push(`priority state '${s.id}': '${s.at}' state has no anchor name — it can never engage`);
    if (s.at === 'time' && (s.anchor === undefined || !Number.isFinite(Number(s.anchor))))
      problems.push(`priority state '${s.id}': 'time' anchor '${s.anchor}' is not a finite decimal string — it can never engage`);
    if (clipsById && !(s.clip in clipsById)) problems.push(`priority state '${s.id}' references missing clip '${s.clip}'`);
  }
  return problems;
}
