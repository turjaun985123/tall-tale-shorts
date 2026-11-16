// rig.ts — the v6 rig contract (Phase 1, Agents 06+07): TYPES + CONSTANTS ONLY.
//
// Phase 1 landed it unconsumed, so Phase 2 (Agent 07's proportion seam,
// Agent 08's IK, Agent 14's secondary motion) could build against a frozen,
// evidence-cited description of the skeleton drawToon ALREADY draws.
// AS OF v6 CLOSE (Agent 07, findings6/p7-07.md): drawToon CONSUMES
// DEFAULT_RIG / DEFAULT_RIG_GEOMETRY in place of its inline constants —
// golden-proven a pure lookup (sheet byte-identical apart from FIX-SIT's
// documented S17 delta). The equality law below now binds BOTH directions.
// see findings6/p0-01.md §4.2 (the draft this file lands) and ADR-3: the rig
// parameterises drawToon, it does not replace it. Seam S2: rig + IK live BEFORE
// drawToon, never inside it on the default path.
//
// UNITS: stage units of the drawToon stage (512 × 1024, feet at y 1000, centre
// x 256 — toon.ts:117 STAGE) unless a name says otherwise. Angles are DEGREES,
// in drawToon's own convention (toon.ts:34): for arms, [shoulder°, elbow°] with
// 0 = hanging down, + = outward/up, and the elbow angle RELATIVE (the forearm's
// absolute angle is shoulder + elbow, toon.ts arm()).
//
// THE EQUALITY LAW: DEFAULT_RIG's proportions and geometry are drawToon's
// CURRENT constants, each cited to its toon.ts line, so Phase 2's byte-equality
// proof (golden sheet md5 + castsheet diff) is a lookup against this file, not
// an excavation. If drawToon ever changes a constant, this file must change in
// the same commit or the rig contract is lying.
//
// JOINT LIMITS — READ THIS BEFORE USING THEM: drawToon clamps NOTHING. Any
// angle a shot passes is drawn verbatim. The minDeg/maxDeg values below are
// therefore NOT renderer limits: they are the envelope of angles shipped v5
// content actually produces (poses.ts, read in full), padded — recorded so
// Phase 2's IK (ADR-4: a pre-solver that clamps to the rig) tightens from
// evidence instead of inventing anatomy. Widening them later is safe; treating
// them as v5 behaviour is not.

/** One named joint of the 2D/2.5D stickman skeleton.
 *  `len` = length of the segment ENDING at this joint (parent anchor → this
 *  joint's anchor at rest). `anchor` = rest offset from the parent's anchor in
 *  stage units, present where drawToon anchors the joint by offsetting from
 *  the body box (shoulders, hips) rather than by a bone length — FK joints
 *  (elbow, wrist, knee, ankle, head) omit it and are placed by len + angle.
 *  CROSS-SEAT DELTA (Phase 1, RATIFIED at the Phase 1 gate): `anchor` was
 *  missing from P1-A's character.schema.json JointDef (D-B7); the gate
 *  landed the amendment — `anchor` is now an optional JointDef property
 *  in the schema (findings6/p1-GATE.md), so a serialized DEFAULT_RIG
 *  validates. This TS file and the schema agree; if they ever diverge,
 *  the file with the toon.ts citations is the rig truth. */
export interface JointDef {
  id: string;
  parent?: string;
  len: number;
  anchor?: { dx: number; dy: number };
  minDeg: number;
  maxDeg: number;
  restDeg: number;
}

/** A secondary-motion appendage chain declared on a rig (Seam S5: evaluated
 *  analytically from t — closed-form springs in the motion.ts settle/springStep
 *  family — never by integrated simulation, so seeking stays exact).
 *  `attach` = the joint id it hangs from. For kind 'ears' the def describes
 *  ONE ear; the painter mirrors it (flip-aware, like drawToon's own flip).
 *  Spring vocabulary: `stiffness`/`damping` follow p0-01 §4.2; how they map
 *  onto motion.ts's (freq, decay) parameterisation is Agent 14's Phase 2 call,
 *  to be fixed in core/secondary.ts — not silently assumed here.
 *  CROSS-SEAT DELTA (RATIFIED at the Phase 1 gate): kind 'wing' (the
 *  bird, F1) was missing from P1-A's schema enum (D-B8); the gate added
 *  it — the schema enum is now tail|ears|hair|scarf|wing|custom,
 *  matching this union (findings6/p1-GATE.md). */
export interface AppendageDef {
  id: string;
  kind: 'tail' | 'ears' | 'hair' | 'scarf' | 'wing' | 'custom';
  attach: string;
  segments: number;
  segLen: number;
  stiffness: number;
  damping: number;
  palette?: string;
}

/** The rig contract (p0-01 §4.2). `proportions` are the six segment lengths
 *  drawToon hardcodes today; `joints` is the hierarchy Agent 07's brief lists
 *  (head, neck, torso, shoulderL/R, elbowL/R, wristL/R, hipL/R, kneeL/R,
 *  ankleL/R). Ankle joints exist for placement/IK MATH; the drawn limb stays
 *  the v5 footless stick line with its terminal ink mark (conflict F2 —
 *  a CharacterDef may opt into more, off by default, never in DEFAULT_RIG). */
export interface RigDef {
  id: string;
  proportions: {
    upperArm: number;
    foreArm: number;
    thigh: number;
    shin: number;
    neck: number;
    torso: number;
  };
  joints: JointDef[];
  appendages?: AppendageDef[];
}

/** Draw constants of the default figure that are NOT segment proportions but
 *  that any re-implementation of the drawing (Phase 2 rig seam, QA fixtures)
 *  needs. Every value is cited to its toon.ts line; rest pose = adult,
 *  by = 0 (drawToonLayer's body-drop offset, toon.ts:200), state defaults
 *  from toon.ts:192. Derived values show their arithmetic inline. */
export const DEFAULT_RIG_GEOMETRY = {
  /** stage size + canvas placement (toon.ts:117) */
  stage: { w: 512, h: 1024, canvasW: 1280, canvasH: 1408, ox: 384, oy: 256 },
  /** figure centre x; the lean pivot x (toon.ts:202 bx, :197 translate) */
  centreX: 256,
  /** the feet line: leg painter's fy and the lean pivot y (toon.ts:222, :197) */
  feetY: 1000,
  /** body box: top 330 + by, bot 600 + by*0.98, half-width 92 at the hips (toon.ts:202) */
  bodyTop: 330,
  bodyBot: 600,
  bodyHalfW: 92,
  /** hip line: hipY = bot − 26 = 574 at rest (toon.ts:203) */
  hipY: 574,
  /** head: centre (256, 178 + by*0.99), radius 138 (drawn ×0.97 vertically),
   *  neck pivot pivotY = 318 + by*0.99 (toon.ts:205) */
  headCentreY: 178,
  headR: 138,
  headPivotY: 318,
  /** the head's exposed gap: head bottom (178 + 138*0.97 ≈ 311.9) vs torso
   *  top 330 — the head nearly touches the body; there is no neck segment
   *  drawing, neckwear paints at top + 24 area (toon.ts:334) */
  headGap: 18,
  /** body-drop offsets in the `by` formula: kids +kidDrop (short legs),
   *  jump −jumpLift. The SEATED body drop is NOT this formula: it is
   *  sitBodyDrop(sitDrop) = (400 − sitDrop)/0.98 (lib.ts), the v6 FIX-SIT
   *  seat-contact solver — the pre-v6 (426 − sitDrop)/0.98 put the body's
   *  bottom 26 units INTO the seat (findings6/fix-SIT.md). defaultSitDrop
   *  below is only the state default when no seat is staged. */
  kidDrop: 190,
  jumpLift: 60,
  defaultSitDrop: 220.2,
  /** leg painter spans: hip→feet = 1000 − 574 = 426 (the same 426 the sit
   *  formula uses, toon.ts:200); walk swing amp 0.55 / run 1.0, foot lift
   *  34 / 70 (toon.ts:218–220) */
  legSpan: 426,
  walkAmp: 0.55,
  runAmp: 1.0,
  walkLift: 34,
  runLift: 70,
  /** stroke widths: ink LW 9 (toon.ts:41), legs 15, arms 14 */
  inkWidth: 9,
  legWidth: 15,
  armWidth: 14,
  /** terminal marks: hand ellipse 15×17 at the wrist point (toon.ts arm());
   *  foot ellipse 20×10 at (fx + side*10, fy − 4) (toon.ts leg()) — the only
   *  "foot" v5 draws (see F2 note on RigDef) */
  handRx: 15,
  handRy: 17,
  footRx: 20,
  footRy: 10,
  /** whole-plane scale: H = height / 0.96 (toon.ts:569), H/1024 metres per
   *  stage unit; sitOn (metres) → sitDrop (units) = sitOn * 1024 / H
   *  (toon.ts:624); default height 1.75 m (toon.ts:558) */
  heightDefaultM: 1.75,
  heightDivisor: 0.96,
} as const;

/** THE DEFAULT RIG — proportions == drawToon's current constants.
 *  Citation key (all toon.ts): upperArm 118 = arm()'s `u` (:250); foreArm
 *  112 = arm()'s `lo` (:250); thigh 210 = standing knee drop hipY + 210
 *  (:222, corroborated by the sit arithmetic at :199 "0.98*210"); shin 216 =
 *  legSpan 426 − thigh 210 (feet line :222 minus knee :222, hip line :203);
 *  neck 140 = head pivot 318 (:205) → head centre 178 (:205), the lever
 *  drawHeadPart rotates about; torso 270 = body box bot 600 − top 330 (:202).
 *  Joint anchors: shoulders (±66, +58) from the neck pivot = drawToon's
 *  (bx + side*66, top + 46) (:249) restated from (256, 318); hips (±42, 0)
 *  from the hip centre = leg(bx ± 42, ·) (:226). Rests: arms [8, 6] (:192).
 *  KNOWN CONTRACT NOTE (v6 integration, from p7-07 Step 1): the shoulder
 *  anchor's two forms are NOT interchangeable at consumption time. The
 *  painter anchors shoulders to the BODY BOX (`sy = top + 46`, by-rate
 *  1.0), while the pivot form above drops at 0.99·by — consuming the
 *  pivot form in the painter would shift shoulders by 0.01·by on every
 *  non-rest frame (kid: 1.9 units) and move the golden sheet. The
 *  painter therefore consumes only the ±66 dx from this rig and keeps
 *  its literal `top + 46`; this +58 dy is the correct statement of the
 *  same point FROM THE NECK PIVOT, for solvers that work in pivot space.
 *  Appendages: NONE — a character on the default rig is exactly today's
 *  character (p0-01 §4.2 invariant). */
export const DEFAULT_RIG: RigDef = {
  id: 'default',
  proportions: { upperArm: 118, foreArm: 112, thigh: 210, shin: 216, neck: 140, torso: 270 },
  joints: [
    // root: the hip centre (256, hipY 574). Whole-body lean pivots at the FEET
    // (256, 1000) in drawToon (:197), not here — lean is this joint's angle
    // channel. Shipped lean envelope: −4..+9 (poses.ts) → advisory ±30.
    { id: 'torso', len: 0, minDeg: -30, maxDeg: 30, restDeg: 0 },
    // hip centre → neck pivot: 574 − 318 = 256. The neck itself has NO
    // rotation channel in v5 (headTilt rotates the head about this pivot);
    // limits record "unconstrained / not a channel", per the header note.
    { id: 'neck', parent: 'torso', len: 256, minDeg: -180, maxDeg: 180, restDeg: 0 },
    // headTilt channel (drawHeadPart's rotate about the neck pivot).
    // Shipped envelope −7..+9 (poses.ts) → advisory ±25. headTurn is a
    // −1..1 feature-shift (toon.ts:70), deliberately NOT a joint angle.
    { id: 'head', parent: 'neck', len: 140, minDeg: -25, maxDeg: 25, restDeg: 0 },
    // shoulders: anchor offsets from the neck pivot (see citation key).
    // Shipped shoulder envelope 4..158 (poses.ts) → advisory −30..175.
    { id: 'shoulderL', parent: 'neck', len: 0, anchor: { dx: -66, dy: 58 }, minDeg: -30, maxDeg: 175, restDeg: 8 },
    { id: 'shoulderR', parent: 'neck', len: 0, anchor: { dx: 66, dy: 58 }, minDeg: -30, maxDeg: 175, restDeg: 8 },
    // elbows: the RELATIVE elbow angle (absolute = shoulder + elbow).
    // Shipped envelope −118..+78 (poses.ts) → advisory −135..120.
    // CONSOLE EVIDENCE (p3-19, disposition by Agent 07 in p7-07 §f): ONE
    // staged solve (interact.ts consolePair, partners leaning 5° together)
    // needs a2 ≈ 135° — past this envelope's +120. It stays a LOCAL widening
    // at that solve site (solveHand's documented `limits` passthrough,
    // ±160, with the geometry in its comment), NOT an envelope change: this
    // envelope is by definition the shipped-content envelope + pad, and a
    // single recipe's deep fold is not an envelope. Widening it globally
    // would bless 135°+ folds in poses where they read as a broken arm.
    { id: 'elbowL', parent: 'shoulderL', len: 118, minDeg: -135, maxDeg: 120, restDeg: 6 },
    { id: 'elbowR', parent: 'shoulderR', len: 118, minDeg: -135, maxDeg: 120, restDeg: 6 },
    // wrists: terminal — drawToon draws the hand ellipse AT the wrist point;
    // there is no wrist angle channel (hand orientation follows the forearm).
    { id: 'wristL', parent: 'elbowL', len: 112, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: 'wristR', parent: 'elbowR', len: 112, minDeg: -180, maxDeg: 180, restDeg: 0 },
    // hips: anchor offsets from the hip centre (leg() call, toon.ts:226).
    // Legs have NO angle state in v5 — they are procedural from LegPose +
    // phase (toon.ts:211–225); hip/knee/ankle limits record "no channel".
    { id: 'hipL', parent: 'torso', len: 0, anchor: { dx: -42, dy: 0 }, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: 'hipR', parent: 'torso', len: 0, anchor: { dx: 42, dy: 0 }, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: 'kneeL', parent: 'hipL', len: 210, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: 'kneeR', parent: 'hipR', len: 210, minDeg: -180, maxDeg: 180, restDeg: 0 },
    // ankles exist for placement math (F2): ground contact, sitOn, step
    // targets. The painter's terminal mark is the foot ellipse above.
    { id: 'ankleL', parent: 'kneeL', len: 216, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: 'ankleR', parent: 'kneeR', len: 216, minDeg: -180, maxDeg: 180, restDeg: 0 },
  ],
  appendages: [],
};

// ---------- builds: segment-length ratio sets (v7 P3, charter R5) ----------
//
// A build is a body-proportion choice expressed SOLELY as three LENGTH
// ratios along the body axis — head : torso : legs — each a multiplier on
// the default figure's corresponding segment lengths (adult = 1 : 1 : 1).
// There are exactly three fields; a build object carrying any other field
// is rejected (buildProblems / resolveBuildRatios), because any further
// field would describe the figure across its axis rather than along it,
// and this engine's figures are stick lines: they have lengths, nothing
// else to size. The named builds below are defined in length terms only
// (see library/acting.md for the prose definitions).
//
// Resolution (resolveBuildRig): the ratios multiply DEFAULT_RIG's
// proportions — head scales `neck` (the head's lever length, pivot ->
// centre), torso scales `torso` + `upperArm` + `foreArm` (the arms hang
// from the torso, so their lengths follow its length), legs scales
// `thigh` + `shin` keeping their split. Joint `len` fields that mirror a
// proportion are re-derived from the resolved proportions, and the neck
// joint's span scales with the torso ratio. Joint ANCHORS are never
// touched: they are painter placement offsets, not segment lengths.
// Resolution is a pure function of (template rig, build) and is
// idempotent — resolving an already-resolved rig returns the same rig —
// because proportions always derive from DEFAULT_RIG, never from the
// template's own proportions; the template supplies id, joints and
// appendages only.

/** The three length ratios of a build, each a multiplier on the default
 *  figure's segment lengths along the body axis. No other field exists. */
export interface BuildRatios {
  /** head lever length multiplier (the `neck` proportion) */
  head: number;
  /** torso length multiplier (also scales the arm segment lengths) */
  torso: number;
  /** leg length multiplier (scales thigh + shin, keeping their split) */
  legs: number;
}

export type BuildName = 'adult' | 'kid' | 'elder' | 'tall' | 'stout';

/** A build as authored on a CharacterDef: a named build or a custom
 *  ratio set. Custom sets obey the same envelope as the named ones. */
export type BuildSpec = BuildName | BuildRatios;

/** The complete field list of a build object — the schema lock. Any key
 *  outside this list makes the build invalid. */
export const BUILD_FIELDS: readonly ('head' | 'torso' | 'legs')[] = ['head', 'torso', 'legs'];

/** The validated ratio envelope binding EVERY build, named or custom.
 *  Bounds are length multipliers on the default figure. */
export const BUILD_ENVELOPE: Readonly<Record<'head' | 'torso' | 'legs', { min: number; max: number }>> = {
  head: { min: 0.8, max: 1.25 },
  torso: { min: 0.75, max: 1.3 },
  legs: { min: 0.45, max: 1.35 },
};

/** The kid leg ratio, derived — not tuned: it is exactly the leg scaling
 *  the sit/kneel solvers have always applied to a `kid` figure
 *  (toon.ts KID_LEG_TOTAL / (thigh + shin), with KID_LEG_TOTAL =
 *  feetY − (hipY + 0.98·kidDrop) from DEFAULT_RIG_GEOMETRY). Defining the
 *  kid build from it is what makes `kid` sugar exact: a kid character's
 *  resolved rig carries the leg lengths the solvers already used. */
const KID_LEG_RATIO =
  (DEFAULT_RIG_GEOMETRY.feetY - (DEFAULT_RIG_GEOMETRY.hipY + 0.98 * DEFAULT_RIG_GEOMETRY.kidDrop)) /
  (DEFAULT_RIG.proportions.thigh + DEFAULT_RIG.proportions.shin);

/** The named builds, as length ratios only (adult = the default figure).
 *  Total axis length (torso + legs, stage units at resolution): adult
 *  696, kid 509.8 (legs carry the whole difference — today's kid figure
 *  is the adult figure on shorter legs), elder 659.6, tall 768.7,
 *  stout 680.4 — stout stands at a similar height to adult, reached by a
 *  longer torso ratio against a shorter leg ratio. */
export const BUILDS: Readonly<Record<BuildName, BuildRatios>> = {
  adult: { head: 1, torso: 1, legs: 1 },
  kid: { head: 1, torso: 1, legs: KID_LEG_RATIO },
  elder: { head: 1, torso: 0.96, legs: 0.94 },
  tall: { head: 1, torso: 1.08, legs: 1.12 },
  stout: { head: 1, torso: 1.1, legs: 0.9 },
};

/** Rejection of an invalid build: an unknown name, a field outside the
 *  length list, a missing ratio, or a ratio outside BUILD_ENVELOPE. */
export class BuildError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`BuildError: ${problems.join('; ')}`);
    this.name = 'BuildError';
    this.problems = problems;
  }
}

/** The provenance label of a build: its name, or 'custom'. */
export function buildLabel(spec: BuildSpec): string {
  return typeof spec === 'string' ? spec : 'custom';
}

/**
 * buildProblems(spec) → every problem with a build spec (empty = valid).
 * This is the R5 lock in validator form: a build object may carry ONLY
 * the three length fields, each present, finite, and inside the envelope.
 */
export function buildProblems(spec: unknown): string[] {
  const p: string[] = [];
  if (typeof spec === 'string') {
    if (!(spec in BUILDS)) p.push(`build ${JSON.stringify(spec)} is not a named build (${Object.keys(BUILDS).join(', ')}) or a { head, torso, legs } ratio set`);
    return p;
  }
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    p.push('build must be a named build or a { head, torso, legs } ratio set');
    return p;
  }
  const obj = spec as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (!(BUILD_FIELDS as readonly string[]).includes(k)) {
      p.push(`build.${k} is not a length ratio — a build carries only head, torso, legs (lengths along the body axis)`);
    }
  }
  for (const f of BUILD_FIELDS) {
    const v = obj[f];
    if (v === undefined) { p.push(`build.${f} is missing — a custom build states all three length ratios`); continue; }
    if (typeof v !== 'number' || !Number.isFinite(v)) { p.push(`build.${f} must be a finite number, got ${JSON.stringify(v)}`); continue; }
    const env = BUILD_ENVELOPE[f];
    if (v < env.min || v > env.max) p.push(`build.${f} ${v} is outside the validated ratio envelope [${env.min}, ${env.max}]`);
  }
  return p;
}

/** resolveBuildRatios(spec) → the validated ratios, or throws BuildError. */
export function resolveBuildRatios(spec: BuildSpec): BuildRatios {
  const problems = buildProblems(spec);
  if (problems.length) throw new BuildError(problems);
  if (typeof spec === 'string') return { ...BUILDS[spec] };
  return { head: spec.head, torso: spec.torso, legs: spec.legs };
}

/**
 * resolveBuildRig(template, spec) → a RigDef whose proportions are the
 * build's ratios applied to DEFAULT_RIG's proportions (see the section
 * header for the segment mapping). The template supplies the rig id,
 * joint graph and appendages; its own proportions are NOT the base, so
 * resolution is idempotent. The resolved id records its provenance:
 * `<template id>+<build label>`. Throws BuildError on an invalid build.
 */
export function resolveBuildRig(template: RigDef, spec: BuildSpec): RigDef {
  const r = resolveBuildRatios(spec);
  const d = DEFAULT_RIG.proportions;
  const proportions = {
    upperArm: d.upperArm * r.torso,
    foreArm: d.foreArm * r.torso,
    thigh: d.thigh * r.legs,
    shin: d.shin * r.legs,
    neck: d.neck * r.head,
    torso: d.torso * r.torso,
  };
  const neckSpan = (DEFAULT_RIG.joints.find((j) => j.id === 'neck')?.len ?? 256) * r.torso;
  const joints = template.joints.map((j) => {
    const out = { ...j, ...(j.anchor ? { anchor: { ...j.anchor } } : {}) };
    if (j.id === 'head') out.len = proportions.neck;
    else if (j.id === 'neck') out.len = neckSpan;
    else if (j.id === 'elbowL' || j.id === 'elbowR') out.len = proportions.upperArm;
    else if (j.id === 'wristL' || j.id === 'wristR') out.len = proportions.foreArm;
    else if (j.id === 'kneeL' || j.id === 'kneeR') out.len = proportions.thigh;
    else if (j.id === 'ankleL' || j.id === 'ankleR') out.len = proportions.shin;
    return out;
  });
  const baseId = template.id.replace(/\+(adult|kid|elder|tall|stout|custom)$/, '');
  return {
    id: `${baseId}+${buildLabel(spec)}`,
    proportions,
    joints,
    ...(template.appendages ? { appendages: template.appendages.map((a) => ({ ...a })) } : {}),
  };
}
