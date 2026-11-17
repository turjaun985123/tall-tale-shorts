// acting.ts — v6 ACTING LIBRARY (Phase 3, Agent 17): reusable emotional
// PERFORMANCES as parameterised ClipFns, built ON the frozen clips.ts
// contract (Phase 1, seat P1-C) and the cliplib authoring idiom (Agent 09).
// Every performance evaluates, at a clip-local time t, into a
// Partial<ToonState> — the S1 currency (ADR-1) — and a shot still ends with
// exactly one toon.set(merged) per character per frame. Nothing here is
// consumed by the v5 render path, so the golden is untouched by
// construction. Layer position (clips.ts LAYER_ORDER): these are the
// 'acting' layer — merge them OVER locomotion/action, UNDER a face track.
//
// REUSE, NOT RE-IMPLEMENTATION (brief Rule 4). This file invents no motion
// mathematics and no new semantics. It composes:
//   moodCue                              (motion.ts — masked mood swaps)
//   settle / snap / smootherstep         (motion.ts — analytic curves)
//   POSES                                (poses.ts — mourn / celebrate /
//                                          boast pose families, staged)
//   evalClip / mergePartials /
//   resolveClipParams                    (clips.ts — the contract)
//   scalePartial / CLIP_BASE_STATE       (cliplib.ts — Agent 09's scalers)
//
// THE TWO HALVES OF A PERFORMANCE. A performance is a BODY plus a FACE ARC:
//   body — state/scalar tracks in a ClipDef, evaluated by evalClip. The
//          exported XDef IS this body def at default params, so a JSON twin
//          of the def evaluates the body identically (Phase 1 gate §1).
//   face — a MoodKey[] arc evaluated by motion.ts's moodCue ITSELF, merged
//          over the body by withMoodCue (below). The face is FN-NATIVE for
//          the same reason cliplib's startle_clip is: moodCue's masked-swap
//          semantics (blink triangle peaking at exactly 1 ON the swap
//          instant, max-composed mask accents) are the behaviour, and
//          re-keying them into tracks would duplicate the helper and lose
//          the mask guarantee. Per P1-C ΔC-9, face-track blink is a HELD
//          value and masked swaps belong to moodCue — so NO track in this
//          file ever carries `mood`, and pose bundles staged into state
//          keys are stripped of their mood first (stripMood). The mood a
//          performance shows comes from its exported XMoodKeys and nowhere
//          else; unit tests prove mood changes ONLY at key times and that
//          blink == 1 at every interior key.
//   withMoodCue's merge rules: mood = moodCue's; blink = max(body, mask)
//   (a body-held heavy lid never weakens a swap mask); squash/headTilt =
//   body + mask accents (moodCue's accents are 0 outside mask windows, so
//   outside a swap the body's own values pass through untouched).
//
// CHANNEL DISCIPLINE (from clips.ts + cliplib headers): never key `phase`
// (walkPhase's distance law), never author sitOn/sitDrop, one owner per
// channel per performance (where a scalar track owns bob/squash/lean/
// headTilt/headTurn, state keys never touch it — cliplib's celebrate
// precedent), `blink` appears only as moodCue's mask or not at all.
//
// PARAMS (brief Rule 5): every performance declares `intensity` (0 = body
// at rest — face arc still plays, moods are discrete and cannot be 0.7×,
// the scalePartial precedent; 1 = as authored; 2 = broad), `duration`
// (seconds; staging is authored normalised and re-timed by the builder),
// and the contract's generic `speed`. suspicion_narrow and love_swoon add
// `dir` (the side the performance plays toward; continuous -1..1, gaze and
// headTurn scale with it). resolveClipParams clamps every range. Arm
// channels answer intensity through scaleAct, which clamps the scaled
// tuples to the rig's safe envelope (mechanics.ts's exaggerate precedent:
// exaggeration is clamped, never unbounded).
//
// EVENTS: none, deliberately. Acting beats are continuous emotion that
// usually plays UNDER narration; there is no hit instant to hang a cue on
// (anger's flare could take a 'sting', but sting placement belongs to the
// shot/recipe that knows the word it lands on — the S3 seam owns cues).
//
// DETERMINISM (Hard Law 3): builders are pure functions of resolved params;
// evaluation is pure in t. Sampled channels (settle rings, trembles,
// bounces) are baked into key arrays AT BUILD TIME by calling the analytic
// functions — the laugh_clip precedent — so a def stays serialisable data
// and shuffled/out-of-order evaluation is bit-identical (unit-proven).
import { evalClip, mergePartials, resolveClipParams } from './clips';
import type { ClipDef, ClipFn, ClipParamDef, ScalarKey, StateKey, Track } from './clips';
import { moodCue, settle, smootherstep, snap } from './motion';
import type { MoodKey } from './motion';
import { clamp } from './lib';
import { POSES } from './poses';
import { scalePartial } from './cliplib';
import type { ToonState } from './toon';

// ---------------------------------------------------------------------------
// Composition helpers — the acting layer's small algebra
// ---------------------------------------------------------------------------

type Params = Record<string, number>;

/**
 * withMoodCue(body, moodKeys) — THE acting composition: any body ClipFn
 * plus a moodCue face arc, merged with the rules in this file's header
 * (mood from moodCue alone; blink = max; squash/headTilt = body + mask
 * accents). This is the seam Agent 18's gestures and any project code
 * should use to give a body performance a face arc without re-deriving
 * moodCue's mask maths. Pure: the returned fn reads only (t, params).
 */
export function withMoodCue(body: ClipFn, moodKeys: ReadonlyArray<MoodKey>): ClipFn {
  return (t, params) => {
    const b = body(t, params);
    const mc = moodCue(moodKeys, t);
    const out: Partial<ToonState> = mergePartials(b, { mood: mc.mood });
    const blink = Math.max(b.blink ?? 0, mc.blink);
    if (b.blink !== undefined || blink > 0) out.blink = blink;
    const squash = (b.squash ?? 0) + mc.squash;
    if (b.squash !== undefined || mc.squash !== 0) out.squash = squash;
    const headTilt = (b.headTilt ?? 0) + mc.headTilt;
    if (b.headTilt !== undefined || mc.headTilt !== 0) out.headTilt = headTilt;
    return out;
  };
}

/** One segment of a chainActing sequence: a ClipFn, the seconds it owns,
 *  and the params it plays with (its own params, not the chain's). */
export interface ActingSegment { fn: ClipFn; duration: number; params?: Params }

/**
 * chainActing(segments) — performances back-to-back as ONE ClipFn: relief
 * into determination, suspicion into fear. Segment boundaries are
 * precomputed constants (no accumulated state — evaluation seeks freely);
 * t before 0 plays segment 0 at t, t past the end holds the last segment's
 * outro (ClipFns hold their final state by contract). Returns the fn plus
 * the total duration so callers can register/chain further. A chain is a
 * hard cut at each boundary — mask it with a blink beat or a camera cut,
 * the way you would between shots.
 */
export function chainActing(segments: ReadonlyArray<ActingSegment>): { fn: ClipFn; duration: number } {
  const starts: number[] = [];
  let total = 0;
  for (const s of segments) { starts.push(total); total += Math.max(0, s.duration); }
  const fn: ClipFn = (t) => {
    if (segments.length === 0) return {};
    let i = segments.length - 1;
    for (let k = 0; k < segments.length; k++) {
      if (t < starts[k] + Math.max(0, segments[k].duration)) { i = k; break; }
    }
    const seg = segments[i];
    return seg.fn(t - starts[i], seg.params);
  };
  return { fn, duration: total };
}

// ---------------------------------------------------------------------------
// Builder machinery (cliplib's pattern: resolve → re-key → evalClip)
// ---------------------------------------------------------------------------

/** A performance under construction: body tracks + the face arc. */
interface ActingBuild { tracks: Track[]; moodKeys: MoodKey[] }

/** A finished performance: the body def, the face arc, the ClipFn, and the
 *  staging note (when to use it, what it reads as) for docs/discovery. */
export interface ActingPerformance {
  id: string;
  def: ClipDef;
  fn: ClipFn;
  moodKeys: MoodKey[];
  note: string;
}

const INTENSITY: ClipParamDef = { def: 1, min: 0, max: 2 };
const SPEED: ClipParamDef = { def: 1, min: 0.25, max: 3 };
const DIR: ClipParamDef = { def: 1, min: -1, max: 1 };
const perfParams = (durDef: number, durMin: number, durMax: number, extra?: Record<string, ClipParamDef>): Record<string, ClipParamDef> => ({
  intensity: INTENSITY,
  duration: { def: durDef, min: durMin, max: durMax, unit: 's' },
  speed: SPEED,
  ...extra,
});

function makeActing(id: string, params: Record<string, ClipParamDef>, build: (p: Params) => ActingBuild): ActingPerformance {
  const proto: ClipDef = { id, duration: params.duration?.def ?? 3, loop: 'none', rootMotion: { kind: 'none' }, params, tracks: [] };
  const dflt = build(resolveClipParams(proto));
  const def: ClipDef = { ...proto, tracks: dflt.tracks };
  const fn: ClipFn = (t, p) => {
    const rp = resolveClipParams(proto, p);
    const b = build(rp);
    const bodyDef: ClipDef = { ...proto, duration: rp.duration ?? proto.duration, tracks: b.tracks };
    return withMoodCue((tt) => evalClip(bodyDef, tt), b.moodKeys)(t * (rp.speed || 1));
  };
  return { id, def, fn, moodKeys: dflt.moodKeys, note: '' };
}

/** sampled(step, f, dur) — bake an analytic channel into ScalarKeys by
 *  CALLING f (the laugh_clip precedent): keys every `step` seconds with a
 *  linear move of the same length, so poseTrack tracks f closely and the
 *  def stays serialisable data. f receives absolute seconds. */
function sampled(dur: number, step: number, f: (t: number) => number): ScalarKey[] {
  const keys: ScalarKey[] = [];
  const n = Math.max(1, Math.ceil(dur / step));
  for (let i = 0; i <= n; i++) {
    const t = Math.round(Math.min(dur, i * step) * 1000) / 1000;
    keys.push([t, f(t), step, 'linear']);
  }
  return keys;
}

/**
 * scaleAct(state, k) — a pose/stage bundle at intensity k: cliplib's
 * scalePartial (deviations from base scaled, discrete fields through),
 * with the result CLAMPED inside the rig's safe envelope — arm tuples to
 * shoulder [-20, 170] / elbow [-120, 100], sweat to [0, 1]. The elbow
 * bound sits 25° inside the drawn envelope [-145, 105] because the
 * clips.ts evaluator never clamps an easing's OUTPUT: an 'overshoot'
 * move into a clamped key extrapolates ~7% past it, and the clamp must
 * absorb that and still land in-envelope (unit-proven at intensity 2).
 * Intensity 2 broadens a performance without ever authoring an
 * impossible arm (mechanics.ts's exaggerate clamps the same way).
 */
export function scaleAct(state: Partial<ToonState>, k: number): Partial<ToonState> {
  const out = scalePartial(state, k) as Record<string, unknown>;
  for (const f of ['armL', 'armR'] as const) {
    const v = out[f];
    if (Array.isArray(v)) out[f] = [clamp(v[0] as number, -20, 170), clamp(v[1] as number, -120, 100)];
  }
  if (typeof out.sweat === 'number') out.sweat = clamp(out.sweat, 0, 1);
  return out as Partial<ToonState>;
}

/** stripFields(state, ...fields) — a copy without the named fields. The
 *  load-bearing use is stripMood: a pose bundle's mood must NEVER reach a
 *  state key, because state-track moods step UNMASKED — the face arc
 *  (moodCue) is the only legal source of mood in a performance. */
export function stripFields(state: Partial<ToonState>, ...fields: string[]): Partial<ToonState> {
  const out: Record<string, unknown> = { ...(state as Record<string, unknown>) };
  for (const f of fields) delete out[f];
  return out as Partial<ToonState>;
}
const stripMood = (state: Partial<ToonState>): Partial<ToonState> => stripFields(state, 'mood');

// ---------------------------------------------------------------------------
// laughing_fit — mirth that builds past the character's control
// ---------------------------------------------------------------------------

function buildLaughingFit(p: Params): ActingBuild {
  const D = p.duration ?? 3.2, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  // Bounce cycles: frequency ramps 2.0 → 3.2 Hz (cycles(t) is its integral,
  // so the bounce visibly SPEEDS UP as well as growing — escalation in two
  // channels). Envelope grows 0.3 → 1.0 linearly: the build.
  const cycles = (t: number) => 2.0 * t + (1.2 * t * t) / (2 * D);
  const env = (t: number) => 0.3 + 0.7 * clamp(t / D);
  const bounce = (t: number) => Math.abs(Math.sin(Math.PI * cycles(t)));
  return {
    moodKeys: [[0, 'happy'], [K(0.35), 'laugh']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { armL: [8, 6], armR: [8, 6] } },
          { t: K(0.3), state: scaleAct({ armL: [40, -28], armR: [40, -28] }, I), moveSecs: 0.3 },
          { t: K(0.72), state: scaleAct({ armL: [118, 14], armR: [118, 14] }, I), moveSecs: 0.32, ease: 'overshoot' },
        ],
      },
      { kind: 'scalar', field: 'bob', keys: sampled(D, 0.06, (t) => -6.5 * I * env(t) * bounce(t)) },
      { kind: 'scalar', field: 'squash', keys: sampled(D, 0.06, (t) => 0.05 * I * env(t) * Math.abs(Math.sin(Math.PI * cycles(t) - 0.9))) },
      { kind: 'scalar', field: 'headTilt', keys: sampled(D, 0.06, (t) => 3.2 * I * env(t) * Math.sin(Math.PI * cycles(t))) },
      { kind: 'scalar', field: 'lean', keys: [[0, 0], [D, -5 * I]] },
    ],
  };
}
const laughingFitParts = makeActing('laughing_fit', perfParams(3.2, 1.6, 6), buildLaughingFit);
export const laughingFitDef: ClipDef = laughingFitParts.def;
export const laughingFitMoodKeys: MoodKey[] = laughingFitParts.moodKeys;
/** laughing_fit — ESCALATING: happy cracks into laugh at ⅓ while the body
 *  bounce grows in amplitude AND rate (2.0 → 3.2 Hz) until the arms are
 *  thrown up and the character is gone. Ends HELD in the laugh (chain a
 *  relax or cut away). For a single polite chuckle use cliplib's
 *  laugh_clip instead — this one reads as helpless. */
export const laughingFitClip: ClipFn = laughingFitParts.fn;

// ---------------------------------------------------------------------------
// crying_sob — tears plus shoulder sobs; grief's shorter sibling
// ---------------------------------------------------------------------------

function buildCryingSob(p: Params): ActingBuild {
  const D = p.duration ?? 3.6, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  // Sob pulses at 1.5 Hz (smooth raised-cosine pulses, not sine — a sob
  // catches and releases), amplitude growing over the first half, then
  // sustained: the cry settles in rather than peaking and stopping.
  const pulse = (t: number) => Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * 1.5 * t), 1.5);
  const envS = (t: number) => Math.min(1, 0.45 + 1.1 * clamp(t / D));
  return {
    moodKeys: [[0, 'worried'], [K(0.22), 'sad']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { armL: [6, 4], armR: [6, 4] } },
          // tears step in at the exact instant the mood swaps to sad —
          // the blink mask covers both (they share the key time).
          { t: K(0.22), state: { tears: true } },
          { t: K(0.5), state: scaleAct({ armL: [12, -8], armR: [12, -8] }, I), moveSecs: 0.5 },
        ],
      },
      { kind: 'scalar', field: 'bob', keys: sampled(D, 0.05, (t) => 4.5 * I * envS(t) * pulse(t)) },
      { kind: 'scalar', field: 'squash', keys: sampled(D, 0.05, (t) => 0.03 * I * envS(t) * pulse(t)) },
      { kind: 'scalar', field: 'headTilt', keys: [[0, 0], [K(0.3), -3 * I], [D, -8 * I]] },
      { kind: 'scalar', field: 'lean', keys: [[0, 2], [D, 2 + 4 * I]] },
    ],
  };
}
const cryingSobParts = makeActing('crying_sob', perfParams(3.6, 2, 6), buildCryingSob);
export const cryingSobDef: ClipDef = cryingSobParts.def;
export const cryingSobMoodKeys: MoodKey[] = cryingSobParts.moodKeys;
/** crying_sob — worried breaks to sad under the mask, tears arrive with
 *  the new face, and the shoulders sob in 1.5 Hz pulses while the head
 *  droops to its low point. Ends held, mid-cry. Bad news, a hurt, a
 *  goodbye at the door. For the full knees-give-out collapse use
 *  grief_collapse; this one stays on its feet. */
export const cryingSobClip: ClipFn = cryingSobParts.fn;

// ---------------------------------------------------------------------------
// anger_build — the slow burn: tension accrues, then the flare
// ---------------------------------------------------------------------------

function buildAngerBuild(p: Params): ActingBuild {
  const D = p.duration ?? 4.0, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  return {
    moodKeys: [[0, 'neutral'], [K(0.4), 'suspicious'], [K(0.72), 'angry']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { armL: [8, 6], armR: [8, 6] } },
          { t: K(0.4), state: scaleAct({ armL: [16, -12], armR: [16, -12] }, I), moveSecs: 0.5 },
          // the flare: arms slam down-out on a snap curve, sweat arrives
          { t: K(0.72), state: { ...scaleAct({ armL: [40, -6], armR: [40, -6] }, I), sweat: 1 }, moveSecs: 0.16, ease: 'snap' },
        ],
      },
      // lean creeps for two-thirds of the build, then JUMPS at the flare
      { kind: 'scalar', field: 'lean', keys: [[0, 0], [K(0.4), 3 * I], [K(0.7), 5.5 * I], [K(0.74), 9 * I, 0.14], [D, 8 * I]] },
      // coiled squash through the burn, a stretch-pop at the flare, residue
      { kind: 'scalar', field: 'squash', keys: [[0, 0], [K(0.7), 0.035 * I, 0.4], [K(0.76), -0.02 * I, 0.12], [D, 0.008 * I, 0.5]] },
      // suppression tremble on the head: silent until halfway, growing to
      // the flare, then a residual shake — the effort of holding it in
      {
        kind: 'scalar', field: 'headTurn',
        keys: sampled(D, 0.04, (t) => {
          const u = t / D;
          const env = u < 0.5 ? 0 : u < 0.72 ? (u - 0.5) / 0.22 : 0.35;
          return 0.06 * I * env * Math.sin(2 * Math.PI * 9 * t);
        }),
      },
    ],
  };
}
const angerBuildParts = makeActing('anger_build', perfParams(4.0, 2.5, 7), buildAngerBuild);
export const angerBuildDef: ClipDef = angerBuildParts.def;
export const angerBuildMoodKeys: MoodKey[] = angerBuildParts.moodKeys;
/** anger_build — SLOW BURN → FLARE: neutral curdles to suspicious as the
 *  lean creeps and the fists tighten, a suppression tremble starts in the
 *  head, then at ~¾ everything goes at once — angry face under the mask,
 *  arms slammed down, lean jumping, sweat on. Ends held at full anger.
 *  Give it its full duration: cut the burn short and the flare reads as
 *  a tantrum instead of a breaking point. */
export const angerBuildClip: ClipFn = angerBuildParts.fn;

// ---------------------------------------------------------------------------
// fear_tremble_build — dread accrues as a tremble, then the scare lands
// ---------------------------------------------------------------------------

function buildFearTremble(p: Params): ActingBuild {
  const D = p.duration ?? 3.4, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  const scare = K(0.78);
  const envF = (t: number) => 0.25 + 0.75 * smootherstep(clamp((t / D) / 0.78));
  return {
    moodKeys: [[0, 'worried'], [scare, 'shock']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { armL: [14, -10], armR: [14, -10], look: [0, 0] as [number, number] } },
          // prey-scanning gaze darts — short moves, held between
          { t: K(0.15), state: { look: [-0.5, 0] as [number, number], headTurn: -0.2 }, moveSecs: 0.07 },
          { t: K(0.38), state: { look: [0.45, 0.08] as [number, number], headTurn: 0.18 }, moveSecs: 0.07 },
          { t: K(0.5), state: scaleAct({ armL: [48, -44], armR: [48, -44] }, I), moveSecs: 0.45 },
          { t: K(0.6), state: { look: [-0.25, -0.05] as [number, number], headTurn: -0.1 }, moveSecs: 0.07 },
          // the scare: arms fly up warding, gaze snaps to the threat
          { t: scare, state: { ...scaleAct({ armL: [86, -38], armR: [86, -38] }, I), look: [0.6, 0] as [number, number], headTurn: 0.24 }, moveSecs: 0.14, ease: 'snap' },
        ],
      },
      // one sampled channel carries baseline + tremble (single owner):
      // the baseline creeps forward in dread, then recoils at the scare
      {
        kind: 'scalar', field: 'lean',
        keys: sampled(D, 0.033, (t) => {
          const u = t / D;
          const trem = 1.6 * envF(t) * Math.sin(2 * Math.PI * 7.5 * t);
          const base = u <= 0.78 ? 2 * u : 2 - 8 * snap(clamp((u - 0.78) / 0.06));
          return I * (base + trem);
        }),
      },
      {
        kind: 'scalar', field: 'bob',
        keys: sampled(D, 0.033, (t) => I * 1.1 * envF(t) * Math.sin(2 * Math.PI * 7.5 * t + 1.3)),
      },
      // quiet coil, then the scare rings through the body (settle, baked)
      {
        kind: 'scalar', field: 'squash',
        keys: sampled(D, 0.05, (t) => (t < scare ? 0.012 : 0.012 + 0.05 * settle(t, scare, 2.7, 5.5)) * I),
      },
    ],
  };
}
const fearTrembleParts = makeActing('fear_tremble_build', perfParams(3.4, 2, 6), buildFearTremble);
export const fearTrembleBuildDef: ClipDef = fearTrembleParts.def;
export const fearTrembleBuildMoodKeys: MoodKey[] = fearTrembleParts.moodKeys;
/** fear_tremble_build — a 7.5 Hz tremble that starts at quarter strength
 *  (cold reads small; dread reads GROWING), gaze darting, arms creeping
 *  up to ward — then the scare lands at ~¾: shock face under the mask,
 *  arms flung up, body recoiling and ringing on settle. Ends held in the
 *  shock. The approach to a threat, a creaking door, a diagnosis wait. */
export const fearTrembleBuildClip: ClipFn = fearTrembleParts.fn;

// ---------------------------------------------------------------------------
// joy_burst — the crouch, the throw, the hops: lands ON POSES.celebrate
// ---------------------------------------------------------------------------

function buildJoyBurst(p: Params): ActingBuild {
  const D = p.duration ?? 2.2, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  // The endpoint is POSES.celebrate itself (mood stripped — the face arc
  // owns it; bob stripped — the hop track owns it), so the burst LANDS on
  // a catalogued pose: chain poseToClip('celebrate', …) after it and the
  // hold is seamless.
  const celeb = stripFields(scaleAct(POSES.celebrate, I), 'mood', 'bob');
  return {
    moodKeys: [[0, 'happy'], [K(0.3), 'laugh']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { armL: [8, 6], armR: [8, 6] } },
          { t: K(0.22), state: scaleAct({ armL: [20, -16], armR: [20, -16] }, I), moveSecs: 0.18 },
          { t: K(0.36), state: celeb, moveSecs: 0.24, ease: 'overshoot' },
        ],
      },
      // crouch, then three decaying hops riding to the pose's own bob
      {
        kind: 'scalar', field: 'bob',
        keys: [[0, 0], [K(0.22), 4.5 * I], [K(0.42), -10 * I], [K(0.62), -3 * I], [K(0.82), -9 * I], [D, -8 * I]],
      },
    ],
  };
}
const joyBurstParts = makeActing('joy_burst', perfParams(2.2, 1.4, 4), buildJoyBurst);
export const joyBurstDef: ClipDef = joyBurstParts.def;
export const joyBurstMoodKeys: MoodKey[] = joyBurstParts.moodKeys;
/** joy_burst — good news arriving: a quick anticipation crouch, the arms
 *  thrown up with overshoot INTO the laugh (the swap hides mid-jump), and
 *  three decaying hops that settle exactly onto POSES.celebrate, held.
 *  Don't trim the first 0.3 s — without the crouch the burst reads as
 *  teleporting happiness instead of a body that can't contain it. */
export const joyBurstClip: ClipFn = joyBurstParts.fn;

// ---------------------------------------------------------------------------
// grief_collapse — standing → stagger → knees → floor mourn (posed family)
// ---------------------------------------------------------------------------

function buildGriefCollapse(p: Params): ActingBuild {
  const D = p.duration ?? 5.0, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  // Composed from the pose families, not invented: the opening IS
  // POSES.mourn standing, the floor beat is mourn taken deeper — the
  // collapse is the PATH between two catalogued poses (mood stripped;
  // the face is a single held 'sad', grief doesn't change its mind).
  const mourn = stripMood(scaleAct(POSES.mourn, I));
  return {
    moodKeys: [[0, 'sad']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: mourn },
          // the stagger: a reach for balance that isn't there
          { t: K(0.28), state: { ...scaleAct({ armL: [28, -16], armR: [32, -20] }, I), lean: 8 * I, bob: 5, headTilt: -5 }, moveSecs: 0.4 },
          // the sink: legs step to 'sit' (the floor-collapse idiom
          // POSES.exhausted documents) at the key instant while the body
          // channels sink over a slow half-second; tears arrive
          { t: K(0.52), state: { legs: 'sit', ...scaleAct({ armL: [14, 8], armR: [14, 8] }, I), lean: 7 * I, bob: 3, headTilt: -6, tears: true }, moveSecs: 0.55 },
          // floor mourn: mourn's arms, the head lower than standing mourn
          { t: K(0.8), state: { ...scaleAct({ armL: [4, 4], armR: [4, 4] }, I), lean: 8 * I, bob: 4, headTilt: -4 - 5 * I }, moveSecs: 0.5 },
        ],
      },
      // sob pulses only AFTER the knees go — on the floor, not before
      {
        kind: 'scalar', field: 'squash',
        keys: sampled(D, 0.08, (t) => (t < K(0.52) ? 0 : 0.025 * I * Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * 1.3 * (t - K(0.52))), 1.5))),
      },
    ],
  };
}
const griefCollapseParts = makeActing('grief_collapse', perfParams(5.0, 3, 8), buildGriefCollapse);
export const griefCollapseDef: ClipDef = griefCollapseParts.def;
export const griefCollapseMoodKeys: MoodKey[] = griefCollapseParts.moodKeys;
/** grief_collapse — the heaviest beat in the library, in four stages:
 *  POSES.mourn standing, a stagger, the knees going (legs 'sit', tears),
 *  and floor mourning with sob pulses in the squash. 4–6 s; the duration
 *  IS the weight — a fast collapse reads as a pratfall. Reserve it for
 *  real loss. Disappointment gets crying_sob; nobody collapses over a
 *  parking ticket (unless that's the joke, and then it needs the time). */
export const griefCollapseClip: ClipFn = griefCollapseParts.fn;

// ---------------------------------------------------------------------------
// suspicion_narrow — the lean-in: gaze + body converge on the suspect fact
// ---------------------------------------------------------------------------

function buildSuspicionNarrow(p: Params): ActingBuild {
  const D = p.duration ?? 2.6, I = p.intensity ?? 1, dir = p.dir ?? 1;
  const K = (u: number) => u * D;
  return {
    moodKeys: [[0, 'neutral'], [K(0.3), 'suspicious']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { look: [0, 0] as [number, number], armR: [8, 6] as [number, number] } },
          // gaze lands on the suspect fact, head follows, one hand rises
          // toward the chin (POSES.think's family, at scrutiny distance)
          { t: K(0.45), state: { look: [0.55 * dir, 0.02] as [number, number], headTurn: 0.18 * dir, ...scaleAct({ armR: [40, -96] }, I) }, moveSecs: 0.35 },
          // a micro-adjustment — looking HARDER, not elsewhere
          { t: K(0.72), state: { look: [0.48 * dir, -0.02] as [number, number] }, moveSecs: 0.3 },
        ],
      },
      // the body leans IN — then rocks fractionally back: not convinced
      { kind: 'scalar', field: 'lean', keys: [[0, 0], [K(0.5), 7 * I], [K(0.85), 5.5 * I], [D, 5.5 * I]] },
      { kind: 'scalar', field: 'headTilt', keys: [[0, 0], [K(0.5), -2.5 * I], [D, -2.5 * I]] },
    ],
  };
}
const suspicionNarrowParts = makeActing('suspicion_narrow', perfParams(2.6, 1.5, 5, { dir: DIR }), buildSuspicionNarrow);
export const suspicionNarrowDef: ClipDef = suspicionNarrowParts.def;
export const suspicionNarrowMoodKeys: MoodKey[] = suspicionNarrowParts.moodKeys;
/** suspicion_narrow — "wait a minute…": the face narrows to suspicious
 *  under the mask while the gaze pins the suspect fact (`dir` side) and
 *  the whole body leans in to inspect it, rocking a fraction back at the
 *  end — unconvinced. Everything else stays still; the stillness is the
 *  tell. Stage it ON the line that doesn't add up. */
export const suspicionNarrowClip: ClipFn = suspicionNarrowParts.fn;

// ---------------------------------------------------------------------------
// relief_exhale — the shoulders drop: tension leaves on a long breath
// ---------------------------------------------------------------------------

function buildReliefExhale(p: Params): ActingBuild {
  const D = p.duration ?? 2.8, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  return {
    moodKeys: [[0, 'worried'], [K(0.28), 'relieved']],
    tracks: [
      {
        kind: 'state',
        keys: [
          // shoulders hiked toward the ears — where the performance starts
          { t: 0, state: scaleAct({ armL: [26, -22], armR: [26, -22] }, I) },
          // the drop: one long softLand float down (0.85 s of move)
          { t: K(0.62), state: { armL: [8, 6] as [number, number], armR: [8, 6] as [number, number] }, moveSecs: 0.85, ease: 'softLand' },
          { t: D, state: { armL: [10, 8] as [number, number], armR: [10, 8] as [number, number] }, moveSecs: 0.3 },
        ],
      },
      // the breath itself: sink on the exhale, partial recovery, rest low
      { kind: 'scalar', field: 'bob', keys: [[0, 1], [K(0.3), 2], [K(0.62), 1 + 3.5 * I], [K(0.85), 2.5], [D, 1.5]] },
      // held tension (positive squash) releases THROUGH zero into a brief
      // stretch — the body gets longer as the breath leaves
      { kind: 'scalar', field: 'squash', keys: [[0, 0.02], [K(0.62), -0.012 * I], [D, 0]] },
      { kind: 'scalar', field: 'headTilt', keys: [[0, -3], [K(0.62), 2.5 * I], [D, 2 * I]] },
      { kind: 'scalar', field: 'lean', keys: [[0, 4], [K(0.62), -1.5 * I], [D, -1 * I]] },
    ],
  };
}
const reliefExhaleParts = makeActing('relief_exhale', perfParams(2.8, 1.8, 5), buildReliefExhale);
export const reliefExhaleDef: ClipDef = reliefExhaleParts.def;
export const reliefExhaleMoodKeys: MoodKey[] = reliefExhaleParts.moodKeys;
/** relief_exhale — danger passed: worried holds while the shoulders stay
 *  hiked, then the face swaps to relieved under the mask and EVERYTHING
 *  releases on one long breath — arms floating down on softLand, body
 *  sinking, squash stretching through zero. Deliberately ring-free:
 *  relief is the ABSENCE of wobble. Cutting away before the shoulders
 *  land wastes the beat — the drop is the sentence's full stop. */
export const reliefExhaleClip: ClipFn = reliefExhaleParts.fn;

// ---------------------------------------------------------------------------
// determination_set — the resolve beat: everything moves UP, then plants
// ---------------------------------------------------------------------------

function buildDeterminationSet(p: Params): ActingBuild {
  const D = p.duration ?? 2.4, I = p.intensity ?? 1;
  const K = (u: number) => u * D;
  // The set pose is POSES.boast's arm family (fist to chest, hand on hip)
  // at acting distance — mood/lean/bob stripped (face arc + scalar tracks
  // own them). The performance is the CONTRAST: it starts in the previous
  // beat's droop and every channel travels up against it.
  const setPose = stripFields(scaleAct(POSES.boast, I), 'mood', 'lean', 'bob');
  return {
    moodKeys: [[0, 'worried'], [K(0.45), 'determined']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { armL: [6, 4], armR: [6, 4] } },
          { t: K(0.55), state: setPose, moveSecs: 0.3, ease: 'overshoot' },
        ],
      },
      { kind: 'scalar', field: 'headTilt', keys: [[0, -5], [K(0.5), 0.5], [K(0.62), 2.5 * I], [D, 2 * I]] },
      { kind: 'scalar', field: 'lean', keys: [[0, 5], [K(0.55), -2.5 * I], [D, -2 * I]] },
      { kind: 'scalar', field: 'bob', keys: [[0, 3], [K(0.5), 1], [K(0.62), -1], [D, 0]] },
      // the plant: a brief squash as the weight SETS, then a held residue
      { kind: 'scalar', field: 'squash', keys: [[0, 0.01], [K(0.55), 0.03 * I], [K(0.8), 0.005], [D, 0.005]] },
    ],
  };
}
const determinationSetParts = makeActing('determination_set', perfParams(2.4, 1.5, 4.5), buildDeterminationSet);
export const determinationSetDef: ClipDef = determinationSetParts.def;
export const determinationSetMoodKeys: MoodKey[] = determinationSetParts.moodKeys;
/** determination_set — the resolve beat: head down, shoulders low,
 *  worried — then the chin comes UP through the swap, the chest opens,
 *  a fist plants on it (POSES.boast's family) and the weight sets with a
 *  squash. Ends held, ready. Stage it immediately after a low beat
 *  (crying_sob, fear, a mourn) — the read is the reversal, "no — I'll do
 *  it myself", and it needs the droop in front of it to reverse. */
export const determinationSetClip: ClipFn = determinationSetParts.fn;

// ---------------------------------------------------------------------------
// love_swoon — first sight, played for comedy: sway, drift, soft knees
// ---------------------------------------------------------------------------

function buildLoveSwoon(p: Params): ActingBuild {
  const D = p.duration ?? 3.0, I = p.intensity ?? 1, dir = p.dir ?? 1;
  const K = (u: number) => u * D;
  const swayHz = 0.45;
  const grow = (t: number) => 0.4 + 0.6 * clamp(t / D);
  return {
    moodKeys: [[0, 'happy'], [K(0.3), 'awe']],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { look: [0, 0] as [number, number], armL: [8, 6] as [number, number], armR: [8, 6] as [number, number] } },
          // the gaze finds them and stays — up a little, `dir` side
          { t: K(0.3), state: { look: [0.5 * dir, -0.15] as [number, number], headTurn: 0.15 * dir }, moveSecs: 0.3 },
          // hand floats to the chest; the other arm forgets itself
          { t: K(0.38), state: { ...scaleAct({ armR: [30, -106], armL: [12, 10] }, I) }, moveSecs: 0.45, ease: 'overshoot' },
        ],
      },
      // the sway: a slow lean oscillation that GROWS, drifting toward
      // the beloved (`dir`); head counter-sways a quarter-beat behind
      {
        kind: 'scalar', field: 'lean',
        keys: sampled(D, 0.07, (t) => I * (2 * dir + grow(t) * 3.5 * Math.sin(2 * Math.PI * swayHz * t))),
      },
      {
        kind: 'scalar', field: 'headTilt',
        keys: sampled(D, 0.07, (t) => I * grow(t) * -4.5 * Math.sin(2 * Math.PI * swayHz * t + 0.7)),
      },
      // knees soften once, mid-swoon — the almost-faint that recovers
      { kind: 'scalar', field: 'bob', keys: [[0, 0], [K(0.55), 4 * I], [K(0.72), 1], [D, 1.5]] },
    ],
  };
}
const loveSwoonParts = makeActing('love_swoon', perfParams(3.0, 2, 5, { dir: DIR }), buildLoveSwoon);
export const loveSwoonDef: ClipDef = loveSwoonParts.def;
export const loveSwoonMoodKeys: MoodKey[] = loveSwoonParts.moodKeys;
/** love_swoon — LIGHT COMEDY: happy melts to awe under the mask, a hand
 *  floats to the chest, and the whole body starts to sway — gently at
 *  first, then helplessly — drifting toward the beloved (`dir`), knees
 *  softening once on the way. Ends held mid-sway. Keep it near 3 s:
 *  past ~3.5 s the sway reads as fainting, and an actual faint wants
 *  grief_collapse's sink played straight instead. */
export const loveSwoonClip: ClipFn = loveSwoonParts.fn;

// ---------------------------------------------------------------------------
// The registry — controllers / recipes / discovery resolve ids through here
// ---------------------------------------------------------------------------

const NOTE = (parts: ActingPerformance, note: string): ActingPerformance => ({ ...parts, note });

export const ACTING_LIBRARY: Record<string, ActingPerformance> = {
  laughing_fit: NOTE(laughingFitParts, 'Escalating mirth: happy cracks to laugh while the body bounce grows in amplitude and rate until the arms are thrown up. Use when a joke keeps landing; for one polite chuckle use laugh_clip. Ends held in the laugh.'),
  crying_sob: NOTE(cryingSobParts, 'Tears plus 1.5 Hz shoulder sobs under a drooping head; grief that stays on its feet. Bad news, a hurt, a goodbye. Ends held, mid-cry.'),
  anger_build: NOTE(angerBuildParts, 'Slow burn to flare: lean creeps, fists tighten, a suppression tremble grows, then everything flares at ~3/4. Give it the full duration or the flare reads as a tantrum. Ends held angry.'),
  fear_tremble_build: NOTE(fearTrembleParts, 'Dread as a growing 7.5 Hz tremble with darting gaze and warding arms, then the scare lands at ~3/4: shock, recoil, settle ring. Ends held in the shock.'),
  joy_burst: NOTE(joyBurstParts, 'Good news: anticipation crouch, arms thrown up into the laugh, three decaying hops landing exactly on POSES.celebrate, held. Do not trim the crouch.'),
  grief_collapse: NOTE(griefCollapseParts, 'The heaviest beat: POSES.mourn standing, a stagger, knees to the floor (legs sit), floor mourning with sob pulses. 4-6 s; reserve for real loss.'),
  suspicion_narrow: NOTE(suspicionNarrowParts, 'The lean-in: gaze pins the suspect fact (dir side), body leans in, hand rises toward the chin, a fractional rock-back at the end. Stillness is the tell. Ends held, unconvinced.'),
  relief_exhale: NOTE(reliefExhaleParts, 'Danger passed: hiked shoulders float down on one long softLand exhale as the face swaps worried to relieved. Ring-free by design. Do not cut before the shoulders land.'),
  determination_set: NOTE(determinationSetParts, 'The resolve beat: droop reverses — chin up through the swap, chest opens, fist plants (POSES.boast family), weight sets. Stage right after a low beat; the read is the reversal.'),
  love_swoon: NOTE(loveSwoonParts, 'Light-comedy first sight: awe under the mask, hand to chest, a growing sway drifting toward the beloved (dir), knees softening once. Past ~3.5 s it reads as fainting.'),
};

/** All acting body defs (catalog + controller resolution), id order. */
export const ACTING_DEFS: ClipDef[] = Object.values(ACTING_LIBRARY).map((a) => a.def);

/** getActingPerformance(id) — the registered performance; throws loud on
 *  an unknown id (Rule 8: no silent skips). */
export function getActingPerformance(id: string): ActingPerformance {
  const a = ACTING_LIBRARY[id];
  if (!a) throw new Error(`acting: unknown performance id '${id}' (see ACTING_LIBRARY)`);
  return a;
}

/** getActingFn(id) — the registered performance ClipFn. */
export function getActingFn(id: string): ClipFn {
  return getActingPerformance(id).fn;
}

/** getActingDef(id) — the registered body def. */
export function getActingDef(id: string): ClipDef {
  return getActingPerformance(id).def;
}
