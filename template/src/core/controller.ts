// controller.ts — v6 animation-controller CONTRACT (Phase 1, Agents 09+10
// seat P1-C). This file ships the TYPES and one pure resolver. Its runtime
// is control.ts (evaluateController / evaluatePriorityRig /
// locomotionController), which implements the protocol below against
// these types — do not re-implement it here or elsewhere.
//
// CONTRACT — Phase 2 reliance: resolveState's signature, the anchor
// semantics, and the blend protocol are frozen by this file. Changing them
// needs a phase-gate note in findings6 (integrator + Agent 01 arbitration).
//
// SEAM S4 (ADR-7): a controller is a FUNCTION, not a simulation. The state
// at time t is DERIVED from (t, anchors) by resolveState — never accumulated
// from previous frames. Capture seeks arbitrarily (backwards, forwards,
// random access); a frame-stepped FSM would need full-history replay per
// seek and is rejected by construction. This generalises moodCue's
// key-list semantics (motion.ts:438): the timeline is data, evaluation is
// a fold over it, identical inputs give identical outputs in any order.
//
// ANCHORS: resolveState never touches timing.ts's global singleton. The
// CALLER resolves anchors to absolute seconds and passes them as an
// AnchorMap (name → seconds, in the controller's own timeline):
//   'word'  — anchor names a word; the caller resolves it with Wd(word)
//             or L(line) from core/timing.ts before calling.
//   'event' — anchor names an event; per ADR-7, clip/recipe events are
//             compiled to anchor times at build time, so an event is just
//             a named time in the same map.
//   'time'  — anchor is the absolute time itself, as a DECIMAL STRING
//             ("9", "12.5") — the one wart in this contract: the briefed
//             transition shape carries only `anchor?: string`, and a
//             data (JSON) def has no other field for it. Documented here
//             so no Phase 2 seat has to guess.
// A transition whose anchor is missing from the map (or unparseable for
// 'time') NEVER FIRES. A transition whose `to` names no state STOPS the
// walk at the current state. Both are def errors that Phase 2 validation
// should lint loudly — resolveState itself stays total and render-safe
// rather than throwing mid-frame. (The one throw: an empty states array
// has no initial state to return; that is a build-time bug, caught loud.)
//
// RESOLUTION: states[0] is the INITIAL state, entered at t = 0 (the
// controller's epoch — callers pass t in controller-local seconds).
// From the current state, the pending transition with the EARLIEST anchor
// time <= t fires; ties break by array order. The walk repeats from the
// entered state (chains at the same instant are allowed) with two guards:
// anchor times are non-decreasing along the walk, and a (state, time)
// pair already visited at that instant ends the walk — a zero-time cycle
// (A→B→A at one anchor time) resolves deterministically instead of
// looping forever.
//
// BLEND PROTOCOL (implemented by Agent 10's runtime, specified here):
// when resolveState returns blendFrom, t is inside the crossfade window
// [enteredAt, enteredAt + blend] of the transition that just fired, and
// blendWeight is the INCOMING state's weight, smootherstep-eased over the
// window (0 at entry = pure previous clip, 1 at window end = pure current
// clip). The runtime evaluates BOTH clips —
//   fromPartial = clipFn(fromClip)(blendFromLocalT, params)
//   toPartial   = clipFn(toClip)(localT, params)
// and merges them with clips.ts's blendPartials(fromPartial, toPartial,
// blendWeight), then places the result at the controller's S1 layer via
// mergePartials. Outside a window, only the current clip evaluates.
// blend == 0 (or absent window) means a hard cut: no blendFrom is returned.
import { clamp } from './lib';
import { smootherstep } from './motion';

export type TransitionKind = 'word' | 'time' | 'event';

export interface ControllerTransition {
  /** id of the state this transition enters */
  to: string;
  at: TransitionKind;
  /** word/event: a name in the caller's AnchorMap. time: decimal seconds, as a string (see header). */
  anchor?: string;
  /** crossfade window in seconds; 0 = hard cut */
  blend: number;
}

export interface ControllerState {
  id: string;
  /** id of the clip (ClipDef.id or a registered ClipFn) this state plays */
  clip: string;
  transitions: ControllerTransition[];
}

export interface ControllerDef {
  /** states[0] is the initial state. Ids must be unique; on duplicates the first definition wins in resolution. */
  states: ControllerState[];
}

/** Anchor name → absolute seconds in the controller's timeline. Supplied by the caller (see header). */
export type AnchorMap = Readonly<Record<string, number>>;

export interface ResolvedState {
  stateId: string;
  /** the current state's clip id (convenience copy of the state's `clip`) */
  clip: string;
  /** seconds since the current state was entered — feed this to the state's clip */
  localT: number;
  /** previous state's id, present only inside a crossfade window */
  blendFrom?: string;
  /** previous state's clip id */
  blendFromClip?: string;
  /** seconds since the PREVIOUS state was entered — feed this to the previous clip */
  blendFromLocalT?: number;
  /** incoming state's blend weight in (0, 1), smootherstep-eased; blend via blendPartials */
  blendWeight?: number;
}

function anchorTime(tr: ControllerTransition, anchors: AnchorMap): number {
  if (tr.at === 'time') {
    const v = Number(tr.anchor);
    return Number.isFinite(v) ? v : Number.POSITIVE_INFINITY;
  }
  const v = tr.anchor !== undefined ? anchors[tr.anchor] : undefined;
  return typeof v === 'number' && Number.isFinite(v) ? v : Number.POSITIVE_INFINITY;
}

/**
 * resolveState(def, anchors, t) — the state of the controller at time t,
 * derived purely from (def, anchors, t). No hidden state: calling it for
 * t=9 and then t=2 gives exactly the fresh-call results. Algorithm and
 * edge rules are specified in this file's header — Phase 2 implements
 * clip evaluation AROUND this function, never instead of it.
 */
export function resolveState(def: ControllerDef, anchors: AnchorMap, t: number): ResolvedState {
  if (!def.states || def.states.length === 0) {
    throw new Error('controller: ControllerDef has no states (no initial state to resolve)');
  }
  const byId = new Map<string, ControllerState>();
  for (const s of def.states) if (!byId.has(s.id)) byId.set(s.id, s);

  let cur: ControllerState = def.states[0];
  let enteredAt = 0;
  let prev: { state: ControllerState; enteredAt: number } | null = null;
  let lastBlend = 0;
  let lastFiredAt = Number.NEGATIVE_INFINITY;
  const visited = new Set<string>();

  for (;;) {
    let best: { tr: ControllerTransition; at: number } | null = null;
    for (const tr of cur.transitions ?? []) {
      const at = anchorTime(tr, anchors);
      if (at <= t && at >= lastFiredAt && Number.isFinite(at)) {
        if (!best || at < best.at) best = { tr, at };
      }
    }
    if (!best) break;
    const target = byId.get(best.tr.to);
    if (!target) break; // dangling `to`: stop at the current state (see header)
    const visitKey = `${best.tr.to}@${best.at}`;
    if (visited.has(visitKey)) break; // zero-time cycle guard
    visited.add(visitKey);
    prev = { state: cur, enteredAt };
    cur = target;
    enteredAt = best.at;
    lastFiredAt = best.at;
    lastBlend = Math.max(0, best.tr.blend || 0);
  }

  const out: ResolvedState = { stateId: cur.id, clip: cur.clip, localT: t - enteredAt };
  if (prev && lastBlend > 0 && t < enteredAt + lastBlend) {
    out.blendFrom = prev.state.id;
    out.blendFromClip = prev.state.clip;
    out.blendFromLocalT = t - prev.enteredAt;
    out.blendWeight = smootherstep(clamp((t - enteredAt) / lastBlend));
  }
  return out;
}
