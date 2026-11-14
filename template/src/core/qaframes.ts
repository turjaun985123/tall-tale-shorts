// core/qaframes.ts — v6 VISUAL QA, state side (Agent 27, Phase 6).
//
// The house gates (capture check/sheet) audit PIXELS: overflow, framing,
// captions, continuity. This module audits STATE: the evaluated
// ToonState / EnvState / CamState the pixel gates are downstream of. It
// exists because p0-01 W11 named the gap — determinism and channel sanity
// were convention, not enforcement — and because clip-era animation
// (Agents 09–22) produces state no pixel gate can attribute: when a frame
// looks wrong, a reviewer needs to know WHICH clip, controller state,
// wind value and gaze error produced it.
//
// Three pure pieces, all seek-safe (functions of t only, Hard Law 3):
//
//   traceScene(spec, opts)  — sample a declared scene every `step`
//     seconds (default 0.25, the house audit cadence) into a TraceDoc:
//     per character the merged ToonState, active clip names, controller
//     state, world position, stance foot (Agent 11) and gaze residual
//     (Agent 16); per sample the EnvState and CamState. "Declared scene"
//     = the same pure building blocks a shot's draw() composes
//     (evaluatePriorityRig, locomotion(), gazeAt, envStateAt, cam clips)
//     re-declared as data — the OP seam's evaluation half, runnable in
//     node/bun with NO browser and NO capture. A trace spec is written
//     alongside the shots it mirrors (see tests6/27/example-trace.ts).
//
//   scanTrace(doc, opts)    — the anomaly scan over a TraceDoc: non-finite
//     channels, out-of-range channels (house ranges below), foot drift
//     (measureStanceDrift, whole-path, attached to the doc), gaze error
//     (the degrees of target angle gazeAt's face CANNOT express).
//     Pure — unit-tested on synthetic docs with planted defects.
//
//   encodeTrace(doc)        — JSON with non-finite numbers encoded as
//     "NaN"/"Infinity" marker strings (JSON has no NaN; the scan reads
//     the markers back as defects, so a saved trace stays auditable).
//
// The render-side companion is template/tools/qa_visual.py (contact
// sheets with these annotations burned in, the two-run determinism gate,
// the regression pack). This file never touches capture.* or check.py.

import type { ToonState } from './toon';
import { envStateAt, type EnvParams, type EnvState } from './envanim';
import type { CamState } from './cinema';
import { gazeAt, type GazeCam, type GazeResult } from './face';
import type { Vec3Like } from './motion';
import {
  measureStanceDrift, stanceFootWorld,
  type LocomotionSpec, type StanceDriftReport,
} from './locomotion';

// ---------------------------------------------------------------------------
// Scene declaration — the trace spec
// ---------------------------------------------------------------------------

export interface TraceCharSpec {
  /** cast id used in the trace + annotations (e.g. 'finn'). */
  id: string;
  /** The character's merged ToonState at film time t — compose it from the
   *  same blocks the shot uses (clips/controller/locomotion/face). Pure. */
  stateAt: (t: number) => Partial<ToonState>;
  /** Names of the clips active at t (introspection — e.g. resolvePriority
   *  winners + the base controller's clip). Optional but the contact
   *  sheet's main annotation; omit only for pre-v6 hand-posed characters. */
  clipsAt?: (t: number) => string[];
  /** Controller state id at t (e.g. resolveState().stateId, with blend
   *  shown as 'walk→idle' by the caller's formatting if it wants). */
  controllerAt?: (t: number) => string | undefined;
  /** World position (feet/base point, metres) at t — feeds gaze + stance. */
  posAt?: (t: number) => Vec3Like;
  /** Locomotion path spec (Agent 11) — enables stance sampling per sample
   *  and the whole-path measureStanceDrift report on the doc. */
  loco?: LocomotionSpec;
  /** What this character is looking at: a fixed world point or a function
   *  of t. With a camera (spec.cam / spec.camAt) the sample records the
   *  gazeAt result + the residual the face cannot express. A function may
   *  return undefined for times when the character is NOT aiming at the
   *  target — gaze is only audited while the look is intended; a face
   *  walking past a prop it never looks at is not a gaze defect. */
  gazeTarget?: Vec3Like | ((t: number) => Vec3Like | undefined);
  /** character height in metres for gazeAt's head position. Default 1.75. */
  height?: number;
}

export interface TraceSpec {
  /** film duration in seconds; sampling runs 0..duration unless narrowed. */
  duration: number;
  chars: TraceCharSpec[];
  /** environment at t. Default: envStateAt(t, spec.envParams). */
  envAt?: (t: number) => EnvState;
  /** params for the default envAt (ignored when envAt is given). */
  envParams?: EnvParams;
  /** camera state at t (cinema CamState or a partial). Also supplies the
   *  gaze camera when spec.cam is absent. */
  camAt?: (t: number) => Partial<CamState>;
  /** gaze camera override (pos/look[/fov]) when camAt's pose is not the
   *  one gaze should be judged against. */
  cam?: GazeCam | ((t: number) => GazeCam);
  /** shot id active at t — the contact sheet's headline annotation. */
  shotAt?: (t: number) => string | undefined;
}

export interface TraceOpts {
  /** sample cadence, seconds. Default 0.25 (the house audit cadence). */
  step?: number;
  from?: number;
  to?: number;
}

// ---------------------------------------------------------------------------
// The trace document
// ---------------------------------------------------------------------------

export interface TraceGaze {
  /** gazeAt's unclamped [yawDeg, elevationDeg] of the target. */
  angleDeg: [number, number];
  headTurn: number;
  look: [number, number];
  /** degrees of target angle the drawn face does NOT express:
   *  [yaw residual, pitch residual] — see gazeResidualDeg. */
  residualDeg: [number, number];
  behind: boolean;
}

export interface TraceCharSample {
  id: string;
  /** sanitised ToonState: PropFn holds become '<fn>', everything else is
   *  copied as evaluated (non-finite numbers KEPT — the scan must see
   *  them; encodeTrace marks them for JSON). */
  state: Partial<ToonState>;
  clips: string[];
  controller?: string;
  pos?: Vec3Like;
  stance?: { side: -1 | 1; world: [number, number] };
  gaze?: TraceGaze;
}

export interface TraceSample {
  t: number;
  shot?: string;
  chars: TraceCharSample[];
  env: EnvState;
  cam?: Partial<CamState>;
}

export interface TraceDoc {
  kind: 'tt-state-trace';
  version: 1;
  duration: number;
  step: number;
  samples: TraceSample[];
  /** whole-path foot-drift reports, keyed by character id (loco chars). */
  drift: Record<string, StanceDriftReport>;
}

// ---------------------------------------------------------------------------
// Gaze residual — the part of the target angle the face cannot say
// ---------------------------------------------------------------------------

/**
 * gazeResidualDeg(res) — degrees of the gazeAt target angle left
 * unexpressed after the head's share and the pupils' share are spent.
 * Derived from gazeAt's own documented mapping (face.ts §2: a full
 * headTurn accounts for 20° of yaw; pupils take 10° more horizontally and
 * 12° vertically), so a residual of 0 means the drawn face is aimed
 * exactly at the target, and 20° means the eyes saturate 20° short.
 * If the caller passed non-default GazeAtOpts to gazeAt, this residual
 * (which assumes the defaults) does not apply — the trace path always
 * uses the defaults for exactly this reason.
 */
export function gazeResidualDeg(res: GazeResult): [number, number] {
  const yawCovered = res.headTurn * 20 + res.look[0] * 10;
  const pitchCovered = res.look[1] * 12;
  return [res.angleDeg[0] - yawCovered, res.angleDeg[1] - pitchCovered];
}

// ---------------------------------------------------------------------------
// State sanitising — traces are data; functions become markers
// ---------------------------------------------------------------------------

function sanitizeValue(v: unknown): unknown {
  if (typeof v === 'function') return '<fn>';
  if (Array.isArray(v)) return v.map(sanitizeValue);
  if (v !== null && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = sanitizeValue(val);
    return out;
  }
  return v;
}

/** sanitizeState(state) — a data-only copy of an evaluated ToonState. */
export function sanitizeState(state: Partial<ToonState>): Partial<ToonState> {
  return sanitizeValue(state) as Partial<ToonState>;
}

// ---------------------------------------------------------------------------
// traceScene — the sampler
// ---------------------------------------------------------------------------

function gazeCamAt(spec: TraceSpec, t: number, cam: Partial<CamState> | undefined): GazeCam | undefined {
  if (spec.cam) return typeof spec.cam === 'function' ? spec.cam(t) : spec.cam;
  if (cam && cam.pos && cam.look) {
    return { pos: { x: cam.pos[0], y: cam.pos[1], z: cam.pos[2] }, look: { x: cam.look[0], y: cam.look[1], z: cam.look[2] }, fov: cam.fov };
  }
  return undefined;
}

function sampleChar(spec: TraceSpec, c: TraceCharSpec, t: number, cam: Partial<CamState> | undefined): TraceCharSample {
  const out: TraceCharSample = {
    id: c.id,
    state: sanitizeState(c.stateAt(t)),
    clips: c.clipsAt ? [...c.clipsAt(t)] : [],
  };
  const ctrl = c.controllerAt?.(t);
  if (ctrl !== undefined) out.controller = ctrl;
  const pos = c.posAt?.(t);
  if (pos) out.pos = { x: pos.x, y: pos.y, z: pos.z };
  if (c.loco) {
    try {
      out.stance = stanceFootWorld(c.loco, t);
    } catch { /* t outside the path's span: no stance claim for this sample */ }
  }
  if (c.gazeTarget !== undefined && pos) {
    const gc = gazeCamAt(spec, t, cam);
    const target = typeof c.gazeTarget === 'function' ? c.gazeTarget(t) : c.gazeTarget;
    if (gc && target) {
      const res = gazeAt({ pos, height: c.height }, target, gc);
      out.gaze = {
        angleDeg: res.angleDeg, headTurn: res.headTurn, look: res.look,
        residualDeg: gazeResidualDeg(res), behind: res.behind,
      };
    }
  }
  return out;
}

/**
 * traceScene(spec, opts) — evaluate the declared scene at every step.
 * Pure: evaluating t=9 then t=2 yields the fresh-call values (there is no
 * accumulator anywhere in the chain — clips, controller, locomotion,
 * env and gaze are all closed-form in t).
 */
export function traceScene(spec: TraceSpec, opts: TraceOpts = {}): TraceDoc {
  const step = opts.step ?? 0.25;
  const from = opts.from ?? 0;
  const to = opts.to ?? spec.duration;
  const drift: Record<string, StanceDriftReport> = {};
  for (const c of spec.chars) if (c.loco) drift[c.id] = measureStanceDrift(c.loco);
  const samples: TraceSample[] = [];
  const n = Math.max(0, Math.floor((to - from) / step + 1e-9));
  for (let i = 0; i <= n; i++) {
    const t = +(from + i * step).toFixed(6);
    const cam = spec.camAt?.(t);
    const s: TraceSample = {
      t,
      chars: spec.chars.map((c) => sampleChar(spec, c, t, cam)),
      env: spec.envAt ? spec.envAt(t) : envStateAt(t, spec.envParams),
    };
    const shot = spec.shotAt?.(t);
    if (shot !== undefined) s.shot = shot;
    if (cam) s.cam = cam;
    samples.push(s);
  }
  return { kind: 'tt-state-trace', version: 1, duration: spec.duration, step, samples, drift };
}

/** encodeTrace(doc) — JSON text; non-finite numbers become the marker
 *  strings "NaN" / "Infinity" / "-Infinity", which scanTrace reads back
 *  as defects. Round-tripping a trace through disk never launders a
 *  NaN into a silent null. */
export function encodeTrace(doc: TraceDoc): string {
  return JSON.stringify(doc, (_k, v: unknown) =>
    typeof v === 'number' && !Number.isFinite(v) ? (Number.isNaN(v) ? 'NaN' : v > 0 ? 'Infinity' : '-Infinity') : v, 1);
}

// ---------------------------------------------------------------------------
// scanTrace — the anomaly scan
// ---------------------------------------------------------------------------

export type AnomalyKind = 'nonfinite' | 'range' | 'drift' | 'gaze';
export type AnomalySeverity = 'FAIL' | 'WARN';

export interface Anomaly {
  /** film time of the sample; null for whole-path findings (drift). */
  t: number | null;
  char: string | null;
  channel: string;
  kind: AnomalyKind;
  severity: AnomalySeverity;
  detail: string;
}

export interface ScanOpts {
  /** stance drift (stage units) above this → WARN. Default 12. */
  driftWarnUnits?: number;
  /** stance drift above this → FAIL. Default 80. */
  driftFailUnits?: number;
  /** gaze residual (deg) above this → WARN. Default 10. */
  gazeWarnDeg?: number;
  /** gaze residual above this → FAIL. Default 25. */
  gazeFailDeg?: number;
}

export const QA_THRESHOLDS: Required<ScanOpts> = {
  driftWarnUnits: 12, driftFailUnits: 80, gazeWarnDeg: 10, gazeFailDeg: 25,
};

interface ChanSpec { hard?: [number, number]; soft?: [number, number] }

// House channel ranges for ToonState. HARD = the value drawToon would
// clamp, wrap or misdraw silently (the state is lying about the frame);
// SOFT = physically possible but outside what the v5 library produces —
// a smell worth a reviewer's eye, not a failed gate.
const TOON_CHANNELS: Record<string, ChanSpec> = {
  blink: { hard: [0, 1] },
  talk: { hard: [0, 1] },
  sweat: { hard: [0, 1] },
  headTurn: { hard: [-1, 1] },
  camPitch: { hard: [-1, 1] },
  // squash is a 0-BASED DELTA in this engine, not a 1-based scale:
  // drawToon resolves `squash: 0` (toon.ts:192) and draws
  // scale(1 − 0.3·squash, 1 + squash) (toon.ts:282); poses/moodCue/
  // reactCue all emit small deltas around 0. Hard bounds are where the
  // drawn scale inverts (squash ≤ −1 flattens/inverts the figure;
  // squash ≥ 3.33 zeroes the width); soft bounds are the library's
  // produced band, generously widened.
  squash: { hard: [-0.95, 3.3], soft: [-0.45, 0.45] },
  lean: { soft: [-45, 45] },
  headTilt: { soft: [-60, 60] },
  bob: { soft: [-400, 400] },
  sitOn: { soft: [0, 2] },
  sitDrop: { soft: [0, 1024] },
};
const TOON_PAIR_CHANNELS: Record<string, ChanSpec> = {
  look: { hard: [-1, 1] },
  armL: { soft: [-220, 220] },
  armR: { soft: [-220, 220] },
};
const ENV_CHANNELS: Record<string, ChanSpec> = {
  wind: { soft: [0, 1.6] },
  gust: { soft: [0, 1.2] },
  waterLevel: { soft: [-2, 2] },
  wavePhase: { soft: [0, Math.PI * 2 + 1e-6] },
  lightFlicker: { soft: [0.1, 1.6] },
  sunElev: { soft: [-1.05, 1.05] },
  rainAmt: { hard: [0, 1] },
  snowAmt: { hard: [0, 1] },
};
const CAM_CHANNELS: Record<string, ChanSpec> = {
  fov: { soft: [10, 120] },
  roll: { soft: [-180, 180] },
  focusScale: { soft: [0, 4] },
};

/** Read a would-be number: real numbers pass; the encodeTrace markers
 *  map back to their non-finite values; anything else is not a number. */
function asNum(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (v === 'NaN') return NaN;
  if (v === 'Infinity') return Infinity;
  if (v === '-Infinity') return -Infinity;
  return null;
}

function checkChan(
  out: Anomaly[], t: number | null, char: string | null,
  channel: string, v: unknown, spec: ChanSpec,
): void {
  const n = asNum(v);
  if (n === null) return;
  if (!Number.isFinite(n)) {
    out.push({ t, char, channel, kind: 'nonfinite', severity: 'FAIL', detail: `${channel} is ${Number.isNaN(n) ? 'NaN' : 'infinite'} — the evaluated state is not a number` });
    return;
  }
  if (spec.hard && (n < spec.hard[0] - 1e-9 || n > spec.hard[1] + 1e-9)) {
    out.push({ t, char, channel, kind: 'range', severity: 'FAIL', detail: `${channel} = ${+n.toFixed(4)} outside hard range [${spec.hard[0]}, ${spec.hard[1]}] — drawToon would clamp/misdraw this silently` });
    return;
  }
  if (spec.soft && (n < spec.soft[0] || n > spec.soft[1])) {
    out.push({ t, char, channel, kind: 'range', severity: 'WARN', detail: `${channel} = ${+n.toFixed(4)} outside the library's usual range [${spec.soft[0]}, ${spec.soft[1]}]` });
  }
}

function scanStateChannels(out: Anomaly[], t: number, char: string, state: Partial<ToonState>): void {
  const rec = state as Record<string, unknown>;
  for (const [field, spec] of Object.entries(TOON_CHANNELS)) {
    if (rec[field] !== undefined) checkChan(out, t, char, field, rec[field], spec);
  }
  for (const [field, spec] of Object.entries(TOON_PAIR_CHANNELS)) {
    const v = rec[field];
    if (Array.isArray(v)) {
      checkChan(out, t, char, `${field}[0]`, v[0], spec);
      checkChan(out, t, char, `${field}[1]`, v[1], spec);
    } else if (v !== undefined) {
      checkChan(out, t, char, field, v, {}); // wrong shape entirely: only the finiteness law applies
    }
  }
  // phase gets a finite-only check: any finite phase is legal (it wraps in
  // the painter), a non-finite one poisons the whole leg pose.
  if (rec.phase !== undefined) checkChan(out, t, char, 'phase', rec.phase, {});
  // unknown extra numeric keys (shots attach cache-busting / v-keys): the
  // only universal law is finiteness.
  const known = new Set([...Object.keys(TOON_CHANNELS), ...Object.keys(TOON_PAIR_CHANNELS), 'phase']);
  for (const [k, v] of Object.entries(rec)) {
    if (!known.has(k) && (typeof v === 'number' || v === 'NaN' || v === 'Infinity' || v === '-Infinity')) {
      checkChan(out, t, char, k, v, {});
    }
  }
}

/**
 * scanTrace(doc, opts) — every anomaly in a trace, in film order (drift
 * findings last, at their worst contact's time in the detail text).
 * Deterministic and total: the same doc always scans to the same list.
 */
export function scanTrace(doc: TraceDoc, opts: ScanOpts = {}): Anomaly[] {
  const th: Required<ScanOpts> = { ...QA_THRESHOLDS, ...opts };
  const out: Anomaly[] = [];
  for (const s of doc.samples) {
    for (const c of s.chars) {
      scanStateChannels(out, s.t, c.id, c.state);
      if (c.gaze) {
        // Number() so a JSON-round-tripped marker string ("NaN") degrades
        // to NaN here instead of throwing in toFixed below.
        const rx = Number(c.gaze.residualDeg[0]), ry = Number(c.gaze.residualDeg[1]);
        const worst = Math.max(Math.abs(rx), Math.abs(ry));
        if (c.gaze.behind) {
          out.push({ t: s.t, char: c.id, channel: 'gaze', kind: 'gaze', severity: 'FAIL', detail: `gaze target is BEHIND the camera plane through the head (angle ${Number(c.gaze.angleDeg[0]).toFixed(1)}°) — restage; no face value can sell it` });
        } else if (worst > th.gazeFailDeg) {
          out.push({ t: s.t, char: c.id, channel: 'gaze', kind: 'gaze', severity: 'FAIL', detail: `gaze residual ${worst.toFixed(1)}° (yaw ${rx.toFixed(1)}°, pitch ${ry.toFixed(1)}°) exceeds ${th.gazeFailDeg}° — the drawn look lands visibly off-target` });
        } else if (worst > th.gazeWarnDeg) {
          out.push({ t: s.t, char: c.id, channel: 'gaze', kind: 'gaze', severity: 'WARN', detail: `gaze residual ${worst.toFixed(1)}° (yaw ${rx.toFixed(1)}°, pitch ${ry.toFixed(1)}°) exceeds ${th.gazeWarnDeg}° — pupils/head saturate short of the target` });
        }
        if (!Number.isFinite(rx) || !Number.isFinite(ry)) {
          out.push({ t: s.t, char: c.id, channel: 'gaze', kind: 'nonfinite', severity: 'FAIL', detail: 'gaze residual is not finite' });
        }
      }
    }
    const env = s.env as unknown as Record<string, unknown>;
    for (const [field, spec] of Object.entries(ENV_CHANNELS)) {
      if (env[field] !== undefined) checkChan(out, s.t, null, `env.${field}`, env[field], spec);
    }
    if (s.cam) {
      const cam = s.cam as unknown as Record<string, unknown>;
      for (const [field, spec] of Object.entries(CAM_CHANNELS)) {
        if (cam[field] !== undefined) checkChan(out, s.t, null, `cam.${field}`, cam[field], spec);
      }
      for (const vec of ['pos', 'look'] as const) {
        const v = cam[vec];
        if (Array.isArray(v)) v.forEach((comp, i) => checkChan(out, s.t, null, `cam.${vec}[${i}]`, comp, {}));
      }
    }
  }
  for (const [id, rep] of Object.entries(doc.drift)) {
    if (!rep.contacts.length) continue;
    const worst = rep.contacts.reduce((a, c) => (c.driftUnits > a.driftUnits ? c : a), rep.contacts[0]);
    if (rep.maxDriftUnits > th.driftFailUnits) {
      out.push({ t: null, char: id, channel: 'stanceDrift', kind: 'drift', severity: 'FAIL', detail: `stance foot drifts up to ${rep.maxDriftUnits.toFixed(1)} stage units (worst contact t${worst.t0.toFixed(2)}–${worst.t1.toFixed(2)}, ${rep.maxDriftM.toFixed(3)} m) — over the ${th.driftFailUnits}-unit fail line; the feet visibly skate` });
    } else if (rep.maxDriftUnits > th.driftWarnUnits) {
      out.push({ t: null, char: id, channel: 'stanceDrift', kind: 'drift', severity: 'WARN', detail: `stance foot drifts up to ${rep.maxDriftUnits.toFixed(1)} stage units (worst contact t${worst.t0.toFixed(2)}–${worst.t1.toFixed(2)}, ${rep.maxDriftM.toFixed(3)} m) — past the ${th.driftWarnUnits}-unit review line (native-stride wobble is ≈4; stride mismatch grows it linearly)` });
    }
  }
  return out;
}

/** formatAnomalyTable(anomalies) — the report as a reviewer reads it. */
export function formatAnomalyTable(anomalies: Anomaly[]): string {
  if (!anomalies.length) return 'ANOMALIES: none';
  const fails = anomalies.filter((a) => a.severity === 'FAIL').length;
  const lines = [`ANOMALIES: ${anomalies.length} (${fails} FAIL, ${anomalies.length - fails} WARN)`];
  for (const a of anomalies) {
    const t = a.t === null ? '  path' : `t=${a.t.toFixed(2)}`;
    lines.push(`  ${t}  ${(a.char ?? '—').padEnd(10)} ${a.severity.padEnd(4)} ${a.kind.padEnd(9)} ${a.detail}`);
  }
  return lines.join('\n');
}
