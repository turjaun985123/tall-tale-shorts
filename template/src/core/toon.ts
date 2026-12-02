// Toon people: flat 2D cartoon characters (thick ink outlines, big round heads, bean bodies, stick limbs) that live
// inside the 3D world as camera-facing cut-outs with real shadows.
//
//   drawToon(g, look, st)   draws one character into any 2D context, in a 512 x 1024 box (feet at y 1000)
//   new Toon(look, { height })  a 3D cut-out:  .set(st) every frame, .face(camera), .group (position it), .tint(col)
//
// CANVAS MARGIN (v3): drawToon still draws in its unchanged 512 x 1024 stage (feet at stage y 1000), but the
// Toon canvas is 1280 x 1408 with the stage anchored centre-x inside it — stage offset OX=384, OY=256
// (see STAGE below), so in canvas coords the stage box is x 384..896, y 256..1280: margins of 384 units
// to each side, 256 above the head and 128 BELOW the feet. Anything drawToon paints outside the stage
// used to vanish at the old 512 x 1024 canvas edge: raised arms, a tophat crown (stage y ≈ -96) and held
// props (e.g. the tip of a long held prop reaching stage y ≈ -12 at its raise peak, clipped to a nub).
// The margins give that overflow somewhere to land; the below-feet margin exists because lean rotates
// the figure about its feet, dipping a foot a few units under the stage floor, and the wider side
// margins absorb the sideways shift lean gives a raised hand (both found by the universal stress
// reel). scanCanvasOverflow / Toon#overflow report anything that STILL reaches the new canvas edge.
// The plane keeps the old unit scale (H/1024 per logical unit) and the same feet anchor, so a rest
// pose renders pixel-identical in placement and size — only previously-clipped pixels can newly appear.
//
// V4 ADDITIONS (all opt-in; with every new option/state at its default the output is pixel-identical
// to v3): head control (st.headTilt / st.headTurn) and five new moods in drawToon/drawFace; the POSES
// starting bundles live in core/poses.ts; perspective-aware presentation (Toon { perspective } pitches
// the plane in face(), camPitchOf() + st.camPitch compensate in the drawing); the multiPlane prototype
// (Toon { multiPlane } draws the head on a second, slightly forward plane via drawToonLayer);
// ground contact (groundY + sitOn); environmental colour integration (Toon { envMatch } + matchEnv);
// and attach3D (attach/detach real 3D props to the drawn hands).
//
// look = { body: '#E8734A', shade?, pattern: 'plain'|'check'|'stripes'|'overalls'|'vest'|'apron', patCol,
//          hat: 'none'|'cap'|'bowler'|'boater'|'beanie'|'visor'|'tophat'|'bun'|'flower', hatCol, band,
//          neck: 'none'|'bowtie'|'tie'|'scarf'|'collar', neckCol, dots,
//          extra: ['mustache','glasses','freckles','blush','pencil','monocle'], head: '#F7F7FA' }
// st   = { mood: 'neutral'|'smug'|'happy'|'laugh'|'shock'|'worried'|'angry'|'sad'|'sly'|'proud'|'tired'|'dizzy',
//          look: [dx, dy] (-1..1 pupils), blink 0..1, talk 0..1 (mouth open), sweat, tears,
//          armL / armR: [shoulder°, elbow°]  (0 = hanging down, + = outward/up, elbow + = bends up),
//          legs: 'stand'|'walk'|'run'|'sit'|'jump', phase (walk cycle, radians), lean°, bob (px), squash,
//          holdL / holdR: (g, x, y, angle) => draws a prop in that hand,  flip (mirror left/right) }
import * as THREE from 'three';
import { DEFAULT_RIG, DEFAULT_RIG_GEOMETRY as GEO, type RigDef } from './rig';
import { squashStretchFactors } from './mechanics';

export const INK = '#1F1C33';
// v6 (Agent 07, rig consumption): the painter's proportions and draw geometry
// are CONSUMED from core/rig.ts (DEFAULT_RIG / DEFAULT_RIG_GEOMETRY) — the
// frozen contract whose values are cited to this file's pre-v6 constants, so
// consumption is a lookup, not a retune (golden-proven byte-identical apart
// from FIX-SIT's S17 delta; findings6/p7-07.md). If a constant below ever
// needs to change, change rig.ts in the same commit or the contract lies.
const LW = GEO.inkWidth;
const R2D = Math.PI / 180;
/** rig joints by id (shoulder/hip anchors + arm rest angles are consumed) */
const RIG_JOINTS: Record<string, (typeof DEFAULT_RIG.joints)[number]> = {};
for (const j of DEFAULT_RIG.joints) RIG_JOINTS[j.id] = j;
/** drawToon's rest arm [shoulder°, elbow°] = the rig joints' restDeg pair */
const REST_ARM: [number, number] = [RIG_JOINTS.shoulderL.restDeg, RIG_JOINTS.elbowL.restDeg];


export type Mood = 'neutral' | 'smug' | 'happy' | 'laugh' | 'shock' | 'worried' | 'angry' | 'sad' | 'sly' | 'proud' | 'tired' | 'dizzy' | 'determined' | 'embarrassed' | 'awe' | 'suspicious' | 'relieved' | 'puzzled' | 'deadpan';
export type LegPose = 'stand' | 'walk' | 'run' | 'sit' | 'jump' | 'kneel';
export type HatKind = 'none' | 'cap' | 'bowler' | 'boater' | 'beanie' | 'visor' | 'tophat' | 'bun' | 'flower' | 'bow' | 'mailcap';
export type NeckKind = 'none' | 'bowtie' | 'tie' | 'scarf' | 'collar';
// Runtime name lists mirroring the unions above (v5, D4 §1.1): sheets, docs and tests iterate
// THESE instead of hardcoding names, so a union member added without a list entry is caught by
// tests/acting.probe.ts instead of silently drifting (the v4 style sheet listed only 12 of 17
// moods). Keep each list in union order.
export const MOODS: readonly Mood[] = ['neutral', 'smug', 'happy', 'laugh', 'shock', 'worried', 'angry', 'sad', 'sly', 'proud', 'tired', 'dizzy', 'determined', 'embarrassed', 'awe', 'suspicious', 'relieved', 'puzzled', 'deadpan'];
export const HATS: readonly HatKind[] = ['none', 'cap', 'bowler', 'boater', 'beanie', 'visor', 'tophat', 'bun', 'flower', 'bow', 'mailcap'];
export const NECKS: readonly NeckKind[] = ['none', 'bowtie', 'tie', 'scarf', 'collar'];
export type PatternKind = 'plain' | 'check' | 'stripes' | 'overalls' | 'vest' | 'apron' | 'stamps';
/** draws a prop held in a hand: (context, hand x, hand y, hand angle in radians, side -1|+1) */
export type PropFn = ((g: CanvasRenderingContext2D, x: number, y: number, angle: number, side: number) => void) & { __key?: string };
export interface ToonLook {
  name?: string; body?: string; shade?: string; pattern?: PatternKind; patCol?: string; patCol2?: string;
  hat?: HatKind; hatCol?: string; band?: string; neck?: NeckKind; neckCol?: string; dots?: number;
  extra?: string[]; head?: string; kid?: boolean; stamps?: number; mustacheCol?: string; hairCol?: string;
  /** opt-in iris fill colour (v7.2); omitted = black ink eye glyph */
  eyeCol?: string;
  /** opt-in expressive sclera+iris style ('expressive' | 'large') vs default 'dot' (v7.2) */
  eyeStyle?: 'dot' | 'expressive' | 'large';
  /** opt-in vector hair silhouette (v7.2): 'messy' | 'tiedBack' | 'shoulder' | 'crop' | 'none' */
  hairStyle?: 'none' | 'messy' | 'tiedBack' | 'shoulder' | 'crop';
  /** opt-in fitted shorts (cuffs automatically omitted when seated or kneeling; v7.2) */
  shorts?: boolean; shortsCol?: string;
  /** opt-in flared dress skirt adapting height across stand / sit / kneel (v7.2); optional dressCol (v7.3) */
  dress?: boolean; dressCol?: string;
  /** opt-in full-length trousers + waist band (v7.3) */
  trousers?: boolean; trousersCol?: string;
  /** opt-in shoe fill colour with ink outline; omitted = solid INK foot (v7.3) */
  shoeCol?: string;
  /** opt-in subtle under-eye line on tired / sad / worried moods (v7.2) */
  softTired?: boolean;
  /** opt-in light jawline stubble dots (v7.3) */
  stubble?: boolean;
  /** opt-in side hair clip colour painted cleanly above hairStyle bangs (v7.3) */
  hairClipCol?: string;
  /** opt-in open work coat over inner shirt + reflective stripe (v7.3) */
  workJacket?: boolean; jacketCol?: string; stripeCol?: string;
  /** opt-in insulated work glove fill colour for hand discs (v7.3) */
  gloveCol?: string;
  // ── appendages (v6, Agent 07 seam b — the Phase 1 spike painters, landed;
  //    findings6/p1-GATE.md + p2-14.md §10.1). All opt-in: a look without
  //    these fields renders exactly as before. characters.ts instantiate()
  //    derives them from a CharacterDef's rig appendages. ──
  /** fox ears drawn behind the head disc (drawHeadPart), tilted by state earA / earAL / earAR */
  ears?: 'fox';
  /** a segmented tail chain drawn behind the legs and body from the hip */
  tail?: boolean; tailCol?: string;
  /** per-segment tail lengths (stage units); default the spike's [54, 50, 44] pattern (extended −6/segment) */
  tailLens?: number[];
  /** a segmented wing chain (v7 P3 wing channel): the near wing drawn over
   *  the body, under the arms; the far wing behind the body in shade tone.
   *  Segment angles come from state wingSegs (secondary.ts wingPose /
   *  wingChain), lengths from wingLens. */
  wing?: boolean;
  /** wing fill colour; default the body colour (characters.ts derives it from the wing appendage's palette) */
  wingCol?: string;
  /** per-segment wing lengths (stage units); default the BIRD_RIG pattern [58, 46, 34, …] (−12/segment, floor 24) */
  wingLens?: number[];
  /** hair strands on the head, swayed per-strand by state hairSegs (Agent 14's channel) */
  hair?: boolean;
  /** a scarf streamer flowing from the neck, waved per-segment by state scarfSegs (pair with neck: 'scarf' for the wrap) */
  scarf?: boolean; scarfCol?: string;
  // ── v7 P3 (Seat 2): head contour + per-part outline widths — ONE change.
  //    headContour ABSENT = today's exact ellipse() head path, byte-identical
  //    (proven by op-stream A/B in tests/29). Present = a bounded seeded
  //    superellipse contour (HeadContour below) stroked with the thick–thin
  //    ink ring; the body bean takes the ring in the same change. Seed +
  //    params are IDENTITY: cast.ts lookSignature signs the resolved
  //    contour, and characters.ts validates it, in this same change. ──
  /** bounded seeded head contour (superellipse bean); absent = plain ellipse */
  headContour?: HeadContour;
  /** per-part outline-width overrides over OUTLINE_WIDTHS; the limb entry
   *  is hard-capped in the painter (R6: limbs are strokes, not tubes) */
  outline?: PartialOutlineWidths;
}

// ---------- head contour + ink ring (v7 P3, Seat 2; ROADMAP §4.8 + R1/R6) ----------
// Adapted — bounded — from the reference skill's blobPts/headBlob (b2-13 §1):
// a superellipse with separate crown/jaw exponents, egg chin taper, one-side
// bulge, small rotation and seeded harmonic noise. The reference medians sit
// INSIDE the envelope below; the envelope itself is charter law, because an
// unbounded version sculpts a cartoon head and breaks the stickman read.
//
// R1 JOINT DEVIATION BUDGET: per-parameter clamps alone do NOT satisfy R1 —
// the corner where every parameter sits at its limit compounds. So validation
// ALSO computes one scalar metric, headContourDeviation (the max radial
// distance from today's ellipse, in units of head radius, over 360 samples),
// and rejects any contour whose metric exceeds HEAD_DEVIATION_BUDGET. The
// envelope was calibrated so the worst corner measures inside the budget:
// corner enumeration (every parameter at a limit, both egg signs, seeds
// 0..99, n = 6,400) → max D = 0.1577 ≤ 0.16 (tests/29 re-runs the census).
export interface HeadContour {
  /** identity seed (integer ≥ 0): drives the noise phases; same seed + params = same head, forever */
  seed: number;
  /** crown superellipse exponent (2 = ellipse); envelope [1.80, 2.20] */
  nTop?: number;
  /** jaw superellipse exponent (2 = ellipse); envelope [1.80, 2.30] */
  nBot?: number;
  /** chin taper: X *= 1 + egg·Y (negative = narrower chin); envelope [−0.10, +0.10] */
  egg?: number;
  /** one-side bulge: X *= 1 + asym·sign(X); envelope [−0.06, +0.06] */
  asym?: number;
  /** whole-contour rotation, degrees; envelope [−4, +4] */
  rot?: number;
  /** seeded harmonic wobble amplitude; envelope [0, 0.008] */
  noise?: number;
  /** height/width ratio of the contour (today's ellipse is 0.97); envelope [0.93, 1.00] */
  hw?: number;
}
export interface ResolvedHeadContour { seed: number; nTop: number; nBot: number; egg: number; asym: number; rot: number; noise: number; hw: number }
export const HEAD_CONTOUR_ENVELOPE = {
  nTop: [1.80, 2.20], nBot: [1.80, 2.30], egg: [-0.10, 0.10], asym: [-0.06, 0.06],
  rot: [-4, 4], noise: [0, 0.008], hw: [0.93, 1.00],
} as const;
/** R1 budget: max radial deviation from the plain ellipse, in head radii */
export const HEAD_DEVIATION_BUDGET = 0.16;
/** crowd sub-envelope (R1): strictly tighter than the lead envelope on every axis */
export const CROWD_CONTOUR_ENVELOPE = {
  nTop: [1.88, 2.12], nBot: [1.88, 2.18], egg: [-0.05, 0.05], asym: [-0.03, 0.03],
  rot: [-2, 2], noise: [0, 0.004], hw: [0.95, 0.99],
} as const;
/** the 7-shape crowd seed cycle (R1 rationing): crowdLook(i) draws shape i mod 7.
 *  Every shape sits inside CROWD_CONTOUR_ENVELOPE; measured deviations ≤ 0.08
 *  (half the lead budget) are asserted in tests/29. */
export const CROWD_HEAD_CONTOURS: readonly ResolvedHeadContour[] = [
  { seed: 101, nTop: 2.00, nBot: 2.00, egg: 0, asym: 0, rot: 0, noise: 0.002, hw: 0.97 },
  { seed: 102, nTop: 1.92, nBot: 2.10, egg: -0.04, asym: 0.02, rot: 1, noise: 0.003, hw: 0.96 },
  { seed: 103, nTop: 2.08, nBot: 1.94, egg: 0.03, asym: -0.02, rot: -1.5, noise: 0.002, hw: 0.98 },
  { seed: 104, nTop: 1.95, nBot: 2.15, egg: -0.05, asym: 0.03, rot: 0.5, noise: 0.004, hw: 0.95 },
  { seed: 105, nTop: 2.12, nBot: 2.05, egg: 0.05, asym: -0.03, rot: 2, noise: 0.003, hw: 0.99 },
  { seed: 106, nTop: 1.88, nBot: 1.90, egg: -0.02, asym: 0.01, rot: -2, noise: 0.002, hw: 0.96 },
  { seed: 107, nTop: 2.05, nBot: 2.18, egg: 0.01, asym: -0.01, rot: 1.5, noise: 0.004, hw: 0.97 },
];
export function resolveHeadContour(c: HeadContour): ResolvedHeadContour {
  return {
    seed: c.seed, nTop: c.nTop ?? 2, nBot: c.nBot ?? 2, egg: c.egg ?? 0,
    asym: c.asym ?? 0, rot: c.rot ?? 0, noise: c.noise ?? 0, hw: c.hw ?? 0.97,
  };
}
/** unit contour points (centre 0, radius 1, y down — crown is −y), clockwise from +x */
function contourUnitPoints(c: ResolvedHeadContour, n: number): Array<[number, number]> {
  const ph = [0, 1, 2].map((k) => rnd(c.seed * 131 + 17 + k * 7) * Math.PI * 2);
  const cr = Math.cos(c.rot * R2D), sr = Math.sin(c.rot * R2D);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, co = Math.cos(t), si = Math.sin(t);
    const e = 2 / (si < 0 ? c.nTop : c.nBot);
    let X = Math.sign(co) * Math.abs(co) ** e;
    const Y = Math.sign(si) * Math.abs(si) ** e;
    X *= (1 + c.egg * Y) * (1 + c.asym * Math.sign(X));
    const r = 1 + c.noise * (Math.cos(2 * t + ph[0]) + 0.7 * Math.cos(3 * t + ph[1]) + 0.5 * Math.cos(4 * t + ph[2]));
    const x = X * r, y = c.hw * Y * r;
    pts.push([x * cr - y * sr, x * sr + y * cr]);
  }
  return pts;
}
/** stage-space contour points for a head centred (hx, hy) with radius rp */
export function headContourPoints(c: ResolvedHeadContour, hx: number, hy: number, rp: number, n = 72): Array<[number, number]> {
  return contourUnitPoints(c, n).map(([x, y]) => [hx + x * rp, hy + y * rp]);
}
/** R1's single scalar: max radial deviation from today's ellipse (radii 1 × 0.97), in head radii */
export function headContourDeviation(c: ResolvedHeadContour): number {
  let d = 0;
  for (const [x, y] of contourUnitPoints(c, 360)) {
    const phi = Math.atan2(y, x);
    const re = 1 / Math.sqrt(Math.cos(phi) ** 2 + (Math.sin(phi) / 0.97) ** 2);
    d = Math.max(d, Math.abs(Math.hypot(x, y) - re));
  }
  return d;
}
/** validation for a headContour value: shape, per-parameter clamps, AND the R1 joint budget */
export function validateHeadContour(c: unknown): string[] {
  const p: string[] = [];
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['headContour must be an object { seed, nTop?, nBot?, egg?, asym?, rot?, noise?, hw? }'];
  const o = c as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!(k in { seed: 1, nTop: 1, nBot: 1, egg: 1, asym: 1, rot: 1, noise: 1, hw: 1 })) p.push(`unknown field '${k}'`);
  if (typeof o.seed !== 'number' || !Number.isInteger(o.seed) || o.seed < 0) p.push(`seed must be an integer ≥ 0, got ${JSON.stringify(o.seed)}`);
  const env = HEAD_CONTOUR_ENVELOPE as unknown as Record<string, readonly [number, number]>;
  for (const k of Object.keys(env)) {
    const v = o[k];
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v < env[k][0] || v > env[k][1])) {
      p.push(`${k} must be in [${env[k][0]}, ${env[k][1]}], got ${JSON.stringify(v)}`);
    }
  }
  if (!p.length) {
    const d = headContourDeviation(resolveHeadContour(o as unknown as HeadContour));
    if (d > HEAD_DEVIATION_BUDGET) p.push(`joint deviation ${d.toFixed(4)} exceeds the R1 budget ${HEAD_DEVIATION_BUDGET} (per-parameter clamps do not bound the corner — reduce a parameter or change the seed)`);
  }
  return p;
}

// ---------- per-part outline widths + ink ring (R6; b1-03 P2) ----------
// ONE outline-width parameter, expressed as a per-part table. The defaults
// ARE today's scattered literals (head LW+1, body LW, leg/arm GEO widths,
// ear/wing 7), so a look without `outline` paints byte-identically.
// R6: our limbs ARE strokes — an uncapped limb entry would thicken them
// into tubes. The limb entry is therefore capped twice: an absolute cap
// (LIMB_WIDTH_ABS_CAP stage units) and a ratio cap (LIMB_WIDTH_RATIO_CAP ×
// the shortest segment the stroke spans). resolveOutlineWidths applies the
// caps in the painter itself, so even an unvalidated raw look cannot tube
// a limb; validateOutlineWidths reports them for def authors.
export interface OutlineWidthTable { head: number; body: number; limb: { leg: number; arm: number }; appendage: number }
export interface PartialOutlineWidths { head?: number; body?: number; limb?: { leg?: number; arm?: number }; appendage?: number }
export const OUTLINE_WIDTHS: OutlineWidthTable = { head: LW + 1, body: LW, limb: { leg: GEO.legWidth, arm: GEO.armWidth }, appendage: 7 };
export const LIMB_WIDTH_ABS_CAP = 20;
export const LIMB_WIDTH_RATIO_CAP = 0.14;
/** the effective cap for a limb stroke spanning segments of the given shortest length */
export function limbWidthCap(shortestSegment: number): number {
  return Math.min(LIMB_WIDTH_ABS_CAP, LIMB_WIDTH_RATIO_CAP * shortestSegment);
}
export function resolveOutlineWidths(o?: PartialOutlineWidths): OutlineWidthTable {
  const legCap = limbWidthCap(DEFAULT_RIG.proportions.thigh);
  const armCap = limbWidthCap(DEFAULT_RIG.proportions.foreArm);
  return {
    head: o?.head ?? OUTLINE_WIDTHS.head,
    body: o?.body ?? OUTLINE_WIDTHS.body,
    limb: {
      leg: Math.min(o?.limb?.leg ?? OUTLINE_WIDTHS.limb.leg, legCap),
      arm: Math.min(o?.limb?.arm ?? OUTLINE_WIDTHS.limb.arm, armCap),
    },
    appendage: o?.appendage ?? OUTLINE_WIDTHS.appendage,
  };
}
export function validateOutlineWidths(o: unknown): string[] {
  const p: string[] = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['outline must be an object { head?, body?, limb?: { leg?, arm? }, appendage? }'];
  const oo = o as Record<string, unknown>;
  for (const k of Object.keys(oo)) if (!(k in { head: 1, body: 1, limb: 1, appendage: 1 })) p.push(`unknown field '${k}'`);
  const num = (v: unknown, name: string) => {
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 40)) p.push(`${name} must be a number in (0, 40], got ${JSON.stringify(v)}`);
  };
  num(oo.head, 'outline.head'); num(oo.body, 'outline.body'); num(oo.appendage, 'outline.appendage');
  if (oo.limb !== undefined) {
    if (!oo.limb || typeof oo.limb !== 'object' || Array.isArray(oo.limb)) p.push('outline.limb must be an object { leg?, arm? }');
    else {
      const l = oo.limb as Record<string, unknown>;
      for (const k of Object.keys(l)) if (!(k in { leg: 1, arm: 1 })) p.push(`unknown field 'limb.${k}'`);
      num(l.leg, 'outline.limb.leg'); num(l.arm, 'outline.limb.arm');
      if (typeof l.leg === 'number' && l.leg > limbWidthCap(DEFAULT_RIG.proportions.thigh)) p.push(`outline.limb.leg ${l.leg} exceeds the R6 limb cap ${limbWidthCap(DEFAULT_RIG.proportions.thigh)} (abs ${LIMB_WIDTH_ABS_CAP} / ratio ${LIMB_WIDTH_RATIO_CAP} × thigh ${DEFAULT_RIG.proportions.thigh}) — the painter would clamp it`);
      if (typeof l.arm === 'number' && l.arm > limbWidthCap(DEFAULT_RIG.proportions.foreArm)) p.push(`outline.limb.arm ${l.arm} exceeds the R6 limb cap ${limbWidthCap(DEFAULT_RIG.proportions.foreArm)} (abs ${LIMB_WIDTH_ABS_CAP} / ratio ${LIMB_WIDTH_RATIO_CAP} × foreArm ${DEFAULT_RIG.proportions.foreArm}) — the painter would clamp it`);
    }
  }
  return p;
}
/** thick–thin ring constants (reference inkRing, b1-03 §7): w(θ) = w0·(1 + K·cos(θ − THICK)) */
export const RING_K = 0.45;
/** thickest direction, canvas radians (y down): down-left — away from the
 *  upper-right light, pulled toward the ground (reference measured ≈64°
 *  in its y-up convention for an upper-left light; ours is the same read) */
export const RING_THICK = 115 * R2D;
/** a filled thick–thin ring (annulus polygon) around a closed point contour.
 *  Applies to CONTOUR entries only (head contour, body bean) — never to limb
 *  strokes, which are strokes already (R6). */
export function inkRingPath(pts: Array<[number, number]>, cx: number, cy: number, w0: number): Path2D {
  const n = pts.length;
  const out: Array<[number, number]> = [], inn: Array<[number, number]> = [];
  pts.forEach((q, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    let nx = b[1] - a[1], ny = a[0] - b[0];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    if (nx * (q[0] - cx) + ny * (q[1] - cy) < 0) { nx = -nx; ny = -ny; }
    const h = 0.5 * w0 * (1 + RING_K * Math.cos(Math.atan2(q[1] - cy, q[0] - cx) - RING_THICK));
    out.push([q[0] + nx * h, q[1] + ny * h]); inn.push([q[0] - nx * h, q[1] - ny * h]);
  });
  const path = new Path2D();
  out.forEach(([x, y], i) => { if (i) path.lineTo(x, y); else path.moveTo(x, y); });
  path.closePath();
  inn.reverse().forEach(([x, y]) => path.lineTo(x, y));
  path.closePath();
  return path;
}
export interface ToonState {
  mood?: Mood; look?: [number, number]; blink?: number; talk?: number; sweat?: number; tears?: number | boolean;
  armL?: [number, number]; armR?: [number, number]; legs?: LegPose; phase?: number; lean?: number; bob?: number;
  squash?: number; holdL?: PropFn | null; holdR?: PropFn | null; flip?: boolean;
  /** head rotation in degrees about the neck pivot (+ = head top tips toward screen-right); default 0 */
  headTilt?: number;
  /** face turn -1..1 (+ = face turns toward screen-right); shifts features/hat with parallax; default 0 */
  headTurn?: number;
  /** camera pitch compensation -1..1 (from camPitchOf); subtle head-size/feature shift; default 0 */
  camPitch?: number;
  /** seat height in METRES above the feet line (legs 'sit'); Toon#set converts it to sitDrop */
  sitOn?: number;
  /** seat height in STAGE units above the feet line, for direct drawToon callers */
  sitDrop?: number;
  /** stride length in STAGE units for the walk/run leg painter (v6 Agent 07,
   *  foot-lock): when set (> 0), the planted foot follows the stance-linear
   *  profile (lib.ts gaitSweep) and its world velocity through contact is
   *  ~0 at any stride; when absent, the painter keeps the pre-v6 sinusoidal
   *  sweep (byte-identical legacy path — hand-staged phase without a stride
   *  cannot lock, and old projects must not move). Emitted by
   *  locomotion.ts's driver and gait ClipFns from the resolved stride. */
  strideU?: number;
  /** kneel (legs: 'kneel'): which leg kneels — −1 = the figure's left (default), +1 = right (figure space, pre-flip) */
  kneelSide?: -1 | 1;
  /** kneel depth 0..1 (default 1 = knee on the floor); below 1 the painter holds a partial dip */
  kneelDepth?: number;
  // ── appendage channels (v6, Agent 07 seam b): all closed-form functions
  //    of t in shot code (Agent 14's secondary.ts evaluates them), so
  //    seeking stays exact. Scalars are the spike's surface; the *Segs
  //    arrays are the per-segment channels of p2-14 §10.1. ──
  /** tail chain base-angle offset, radians (0 = the resting down-right curl); fallback when tailSegs is absent */
  tailA?: number;
  /** per-segment ABSOLUTE tail angles (0 = straight down, + toward +x), root first; wins over tailA when present */
  tailSegs?: number[];
  /** ear tilt offset, radians (+ = tips lean toward screen-right), both ears */
  earA?: number;
  /** per-ear tilt offsets; each wins over earA for its side when present */
  earAL?: number; earAR?: number;
  /** wing rotation offset, radians (0 = folded along the body); fallback when wingSegs is absent */
  wingA?: number;
  /** per-segment ABSOLUTE wing angles (0 = straight down, + toward +x), root first; wins over wingA when present.
   *  Produced by secondary.ts wingPose/wingChain from ANY wing appendage def (fold + spread + flap). */
  wingSegs?: number[];
  /** per-strand hair angles (0 = hanging straight down the head's frame), root first */
  hairSegs?: number[];
  /** per-segment ABSOLUTE scarf angles (0 = straight down, + toward +x), root first */
  scarfSegs?: number[];
  /** brow LIFT offset in stage units, added to BOTH brows' per-mood lift
   *  (v6 Agent 07, seam c — Agent 16's filed spec, p2-16 note 2): + raises
   *  the brows against whatever mood is drawn. Default 0 = the mood's own
   *  brow, byte-identical. This is the channel face.ts's browEmphasis
   *  always lacked (it could only dip + masked-swap moods); face.browTrack
   *  keys it. */
  browLift?: number;
  /** brow TILT offset, added as tilt·s per side (the brow table's own sign
   *  convention: + = inner ends lower, the anger direction, mirrored per
   *  side). Applied AFTER the per-side mood overrides, so an asymmetric
   *  mood brow (puzzled/suspicious/smug) keeps its asymmetry and gains
   *  the offset. Default 0. */
  browTilt?: number;
  /** body pitch in DEGREES (v7 P3, bodyPitch Option A — ROADMAP §4.8 /
   *  b2-12 §4): the UPPER assembly (body bean, arms, head, wing, tail and
   *  scarf roots) rotates about the hip pivot (bx, hipY); the legs are NOT
   *  pitched and stay in the un-pitched frame. + = the torso tips toward
   *  screen-right (the canvas rotate() direction, the same sign sense as
   *  `lean`); with flip the painted direction mirrors with the figure, as
   *  lean does. 0 (the resolved default) = today's drawing EXACTLY —
   *  byte-proven against the pre-channel painter (finding p3-04). The
   *  hands drawToon RETURNS are the pitched positions (stage coords);
   *  held-prop callbacks still receive figure-local coords and paint
   *  inside the pitched frame, exactly as they do under lean. In the
   *  Toon#set repaint key via the generic stringify (see the key audit
   *  in p3-04). Envelope: solveCanvasAnchor models the pitch, so a
   *  pitched figure is re-anchored inside the canvas like a lying one. */
  bodyPitch?: number;
  /** head counter-tilt fraction for bodyPitch (v7 P3, p3-04): the head's
   *  effective headTilt is headTilt − bodyPitch·bodyPitchCounter, applied
   *  about the neck pivot INSIDE the pitched frame, so the head's net
   *  world tilt is headTilt + bodyPitch·(1 − bodyPitchCounter). b2-12 §4
   *  requires the counter-tilt path but leaves the amount open ("likely
   *  headTilt authored against pitch by the clip"), so the amount is
   *  this parameter, never a hidden constant: default 1 = FULL counter
   *  (the head keeps its un-pitched world orientation, only its position
   *  rides the pitch — the face stays camera-readable at crawl pitch);
   *  0 = no counter (the head pitches rigidly with the torso). Clips may
   *  set any value in [0, 1]; values outside are used as given. */
  bodyPitchCounter?: number;
  // shots attach extra cache-busting keys (e.g. `v: 'open1'`) that only feed the repaint key in Toon#set
  [key: string]: unknown;
}
export type ResolvedLook = ToonLook & { body: string; head: string; hat: HatKind; neck: NeckKind; pattern: PatternKind; extra: string[] };
export interface ResolvedState {
  mood: Mood; look: [number, number]; blink: number; talk: number; sweat?: number; tears?: number | boolean;
  armL: [number, number]; armR: [number, number]; legs: LegPose; phase: number; lean: number; bob: number;
  squash: number; holdL?: PropFn | null; holdR?: PropFn | null; flip?: boolean;
  headTilt: number; headTurn: number; camPitch: number; sitDrop?: number; strideU?: number; kneelSide?: -1 | 1; kneelDepth?: number;
  tailA: number; earA: number; wingA: number;
  tailSegs?: number[]; earAL?: number; earAR?: number; hairSegs?: number[]; scarfSegs?: number[]; wingSegs?: number[];
  browLift: number; browTilt: number;
  bodyPitch: number; bodyPitchCounter: number;
}
export type Hands = { L?: [number, number]; R?: [number, number] };
export interface OverflowCounts { top: number; right: number; bottom: number; left: number }
export interface PropsMap {
  parcels: PropFn; book: (title?: string, open?: number) => PropFn; ticket: PropFn; purse: PropFn;
  letters: PropFn; rubberStamp: PropFn; stamp: PropFn; cash: (n?: number) => PropFn; bill: PropFn;
  stack: PropFn; paper: (text?: string) => PropFn; mirror: PropFn; cup: PropFn; key: PropFn;
  sign: (text?: string, col?: string) => PropFn;
  // v5 (additive): the D5 prop wave — reach of every entry ≤190 units from the grip
  axe: PropFn; hammer: PropFn; wrench: PropFn; shovel: PropFn; apple: PropFn; bottle: PropFn;
  sandwich: PropFn; fish: PropFn; flower: PropFn; egg: PropFn; feather: PropFn; ball: PropFn;
  trophy: PropFn; phone: PropFn; camera: PropFn; radio: PropFn; umbrella: PropFn; lantern: PropFn;
  map: (text?: string) => PropFn; rope: PropFn; medal: PropFn;
}
export interface ToonOptions { height?: number; res?: number; castShadow?: boolean; perspective?: boolean; multiPlane?: boolean; envMatch?: boolean }
/** environmental colour grade for a toon cut-out, produced by an atmosphere preset (core/env.ts) */
export interface EnvTint { sat: number; warm: number; exposure: number; fogColor: string; fogMix: number }
interface AttachEntry { obj: THREE.Object3D; hand: 'L' | 'R'; offset: THREE.Vector3; rotQ: THREE.Quaternion }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function shadeOf(hex: string, k = 0.78) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + ((1 << 24) + (f(r) << 16) + (f(gg) << 8) + f(b)).toString(16).slice(1);
}

// ---------- stage / canvas geometry (v3) ----------
// W x H = the drawToon stage (unchanged); CW x CH = the Toon canvas; (OX, OY) = where the stage's
// top-left corner sits on the canvas: stage (0,0) -> canvas (384,256), stage feet y 1000 -> canvas
// y 1256, stage bottom 1024 -> canvas y 1280 (128 units of margin below the feet, 384 to each side).
export const STAGE = { W: GEO.stage.w, H: GEO.stage.h, CW: GEO.stage.canvasW, CH: GEO.stage.canvasH, OX: GEO.stage.ox, OY: GEO.stage.oy };

/** every constructed Toon, in construction order (Toon#overflow / capture checks scan this list) */
export const TOONS: Toon[] = [];
export const SEAT_HEIGHT_RISKS: string[] = [];
export const USED_PROPS = new Set<string>();
const seatRiskKeys = new Set<string>();

/**
 * A canvas registered for overflow auditing. The built-in Toon registers itself; a project-local
 * canvas-drawn character (any custom class that paints a figure into its own canvas) registers
 * via registerOverflowCanvas so the capture check/sheet overflow gate covers it too — the
 * detector is character-agnostic, not Toon-specific.
 */
export interface OverflowCanvasEntry {
  canvas: HTMLCanvasElement;
  /** canvas pixels per logical unit (the border strip is measured in logical units) */
  res: number;
  label: string;
  /** optional live pose description, printed alongside any overflow report for this canvas */
  pose?: () => string;
}
export const OVERFLOW_CANVASES: OverflowCanvasEntry[] = [];

/**
 * Register ANY canvas-drawn character's canvas for the overflow gate. Call once, where the
 * canvas is created:
 *   registerOverflowCanvas(myCanvas, 'my-character', { res: 2, pose: () => `arm=${arm}` });
 * `res` = canvas pixels per logical unit of the drawing (default 1: the strip is then measured
 * in raw pixels). Built-in Toons register automatically; registering the same canvas twice is
 * a no-op (identity check), so a Toon canvas never needs — and never gets — a second entry.
 */
export function registerOverflowCanvas(canvas: HTMLCanvasElement, label: string, opts: { res?: number; pose?: () => string } = {}): void {
  if (!canvas || OVERFLOW_CANVASES.some((e) => e.canvas === canvas)) return;
  OVERFLOW_CANVASES.push({ canvas, res: opts.res ?? 1, label, pose: opts.pose });
}

/**
 * Counts opaque-ish pixels (alpha > 32) in the four border strips of a canvas — the overflow
 * signal: a non-zero count means drawing reached that canvas edge and may be clipped there.
 * Reads ONLY the strips (strip logical units wide, via one getImageData per strip), never the
 * whole canvas. Corners belong to two strips and are counted in both. Returns { top, right, bottom, left }.
 * The default strip is the outermost 1 logical unit — paint actually CUT at the edge. A wider
 * strip false-positives on legal paint that merely comes close: the seated knee's stroke
 * legitimately reaches stage y ≈ 1021.5 of 1024 without clipping (found by the v3 template check).
 */
export function scanCanvasOverflow(canvas: HTMLCanvasElement | null, res = 1, strip = 1): OverflowCounts {
  const counts: OverflowCounts = { top: 0, right: 0, bottom: 0, left: 0 };
  if (!canvas || !canvas.width || !canvas.height) return counts;
  const g = canvas.getContext('2d');
  if (!g) return counts;
  const W = canvas.width, Hh = canvas.height;
  const s = Math.max(1, Math.round(strip * res));
  const scan = (x: number, y: number, w: number, h: number) => {
    if (w <= 0 || h <= 0) return 0;
    const d = g.getImageData(x, y, w, h).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 32) n++;
    return n;
  };
  counts.top = scan(0, 0, W, Math.min(s, Hh));
  counts.bottom = scan(0, Hh - Math.min(s, Hh), W, Math.min(s, Hh));
  counts.left = scan(0, 0, Math.min(s, W), Hh);
  counts.right = scan(W - Math.min(s, W), 0, Math.min(s, W), Hh);
  return counts;
}

// ---------- sitting: the seat-contact solver (v6 FIX-SIT) ----------
// Replaces the pre-v6 sit geometry (hip pivot placed AT seat height, so the body bottom sank
// 26 units into the seat; a constant 220.2-unit leg drop, so feet floated on any chair above
// ~0.38 m and dangled stiff-flat on high seats; the kid standing offset stacked on the sit
// drop, sinking a seated kid ~212 units into the chair — findings6/fix-SIT.md). Two pure
// functions of the seat height; no state, seek-safe like everything else in this engine.
export interface SitBody { by: number; hipY: number; botY: number; seatY: number; thigh: number; shin: number }
export interface SitLegs { thighDeg: number; shinDeg: number; kneeDy: number; footDy: number; footY: number; planted: boolean; footTiltDeg: number }
const SIT_THIGH = DEFAULT_RIG.proportions.thigh, SIT_SHIN = DEFAULT_RIG.proportions.shin;   // leg span 426 = feetY - hipY
const KID_LEG_TOTAL = GEO.feetY - (GEO.hipY + 0.98 * GEO.kidDrop);    // 239.8 — the kid's standing leg span (the kidDrop body drop leaves this much leg)
/** sitBodyDrop (the seated body-drop shared with moves.ts) is defined in lib.ts and
 *  re-exported here — see its doc there. solveSitBody builds on it: bot = hipY + 26 =
 *  1000 - sitDrop (the body bottom lands exactly ON the seat surface). */
export { sitBodyDrop } from './lib';
import { sitBodyDrop, gaitSweep, kneelBodyDrop, rnd } from './lib';
export function solveSitBody(sitDrop: number, kid = false, rig?: RigDef): SitBody {
  const seatY = GEO.feetY - sitDrop;
  const by = sitBodyDrop(sitDrop);
  const hipY = GEO.hipY + 0.98 * by;                // == seatY - (bodyBot - hipY) by construction
  // v7 P3: a build-resolved rig (rig.ts BUILDS) supplies its own leg
  // lengths directly — the build already encodes the figure's leg ratio,
  // so no kid scaling applies on top of it. Without a rig the legacy
  // adult/kid path below is unchanged, value for value.
  if (rig) return { by, hipY, botY: hipY + 26, seatY, thigh: rig.proportions.thigh, shin: rig.proportions.shin };
  const scale = kid ? KID_LEG_TOTAL / (SIT_THIGH + SIT_SHIN) : 1;
  return { by, hipY, botY: hipY + 26, seatY, thigh: SIT_THIGH * scale, shin: SIT_SHIN * scale };
}
/** Two-bone sit solve for a hip pivot at stage y `hipY`: thigh angle below horizontal and
 *  shin angle from vertical (side plane), chosen so the foot PLANTS exactly on the floor
 *  whenever the leg can reach, and blends into a relaxed pointed dangle when it cannot.
 *  Families meet continuously: hh >= shin -> thigh angles down, shin vertical;
 *  hh < shin -> thigh horizontal, shin slants forward (very low seats: shin clamps at 58 deg
 *  and the knees rise); hh past full reach -> dangle angles (54 deg / -8 deg / foot 62 deg)
 *  interpolated over 40 units of hip height, so a bobbing sit can never pop at the boundary. */
export function solveSitLegs(hipY: number, thigh: number, shin: number): SitLegs {
  const hh = GEO.feetY - hipY;                      // hip height above the floor
  const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const sstep = (x: number) => { x = cl(x, 0, 1); return x * x * (3 - 2 * x); };
  let a: number, b: number;                         // thigh below horizontal / shin from vertical (+ = foot forward), radians
  if (hh >= shin) { a = Math.asin(cl((hh - shin) / thigh, 0, 1)); b = 0; }
  else {
    b = Math.acos(cl(hh / shin, -1, 1));
    if (b > 58 * R2D) { b = 58 * R2D; a = Math.asin(cl((hh - shin * Math.cos(b)) / thigh, -1, 1)); }
    else a = 0;
  }
  const k = sstep((hh - (thigh + shin)) / 40);      // 0 = planted family, 1 = full dangle
  let footTiltDeg = 0;
  if (k > 0) { a += (54 * R2D - a) * k; b += (-8 * R2D - b) * k; footTiltDeg = 62 * k; }
  const kneeDy = thigh * Math.sin(a);
  const footDy = kneeDy + shin * Math.cos(b);
  return { thighDeg: a / R2D, shinDeg: b / R2D, kneeDy, footDy, footY: hipY + footDy, planted: k === 0, footTiltDeg };
}

/** Kneel solve (v6 Agent 07, seam e — Agent 15's 'kneel' LegPose request,
 *  granted; its 'crawl' twin is NOT painter-expressible — see p7-07).
 *  The kneeling KNEE fixes the hip exactly as a seat does for sit: hip
 *  pivot one thigh-length above the floor, thigh vertical — hipY =
 *  feetY − thigh, by = (hipY − hipPivotY)/0.98 (adult: hipY 790,
 *  by 220.41; the figure loses ~one thigh of height). The planted leg
 *  reuses solveSitLegs from this hip (forward fold, foot flat). Unlike
 *  sit, the drop IS proportion-dependent — the constraint runs through
 *  the figure's own thigh — so kid lengths scale by the sit ratio. */
export interface KneelBody { by: number; hipY: number; thigh: number; shin: number }
export function solveKneelBody(kid = false, rig?: RigDef): KneelBody {
  // v7 P3: with a build-resolved rig, the kneel runs through that rig's
  // own thigh (by = (legSpan − thigh)/0.98, the kneelBodyDrop formula
  // with the rig's thigh in place of the scaled default). Without a rig
  // the legacy adult/kid path below is unchanged, value for value.
  if (rig) {
    const thigh = rig.proportions.thigh, shin = rig.proportions.shin;
    return { by: (GEO.legSpan - thigh) / 0.98, hipY: GEO.feetY - thigh, thigh, shin };
  }
  const scale = kid ? KID_LEG_TOTAL / (SIT_THIGH + SIT_SHIN) : 1;
  const thigh = SIT_THIGH * scale, shin = SIT_SHIN * scale;
  const hipY = GEO.feetY - thigh;
  return { by: kneelBodyDrop(kid), hipY, thigh, shin };
}

// ---------- canvas re-anchor (v7 P2, D4) ----------
// The cut-out canvas is finite (1280×1408, stage anchored at OX/OY), and two
// UNIVERSAL pose families paint outside it:
//   (a) high-|lean| states — lean rotates the figure about its feet, so at
//       the lying lean (82°) the head lands up to ~370 stage units past the
//       side edge (measured, P2 Seat 3 scale matrix: every fall/recovery
//       clip, every scale); and
//   (b) high seats at small scales — sitDrop = sitOn·1024/H grows as the
//       character shrinks, so a 0.5 m character on a 0.44 m log is lifted
//       ~865 units and her head crosses the canvas top (ex06, 174.7 units).
// Capping the lean or the seat would rewrite clip contracts (LIE_LEAN_DEG
// is the sequence-join contract; the seat surface is staging truth), so
// the painter instead RE-ANCHORS: solveCanvasAnchor rebuilds the painted
// envelope from the painter's own geometry (the same primitives the P2
// scale-matrix evaluator samples — bean cubics, head ellipse, arm FK,
// every leg branch, wing/tail/ears), runs it through the painter's
// transform stack (headTilt → lean about the feet → flip), and returns
// the smallest whole-figure translation, in stage units, that brings the
// envelope inside the canvas (inset by ANCHOR_INSET so antialiased paint
// never touches the border strip scanCanvasOverflow reads). It is a pure
// function of (look, state): deterministic (cold ≡ sequential), ZERO for
// every state that already fits — the rest pose and every previously
// clean clip paint byte-identically — and continuous in the state, so an
// animated fall slides its anchor instead of popping. drawToonLayer
// applies it as the outermost transform; Toon#set reads the same value
// and counter-offsets the plane mesh, so a re-anchored figure keeps its
// exact world position — only the transparent canvas margins around it
// redistribute (the feet/ground anchor and seat contact are world-truth
// and do not move). Held props are NOT modelled (their reach is bounded
// by the 200-unit prop contract and they ride the hands, which are).
export interface CanvasAnchor { ax: number; ay: number }
const ANCHOR_INSET = 4;
export function solveCanvasAnchor(look: ToonLook = {}, st: ToonState = {}): CanvasAnchor {
  const L: ResolvedLook = { body: '#E8734A', head: '#F7F7FA', hat: 'none', neck: 'none', pattern: 'plain', extra: [], ...look };
  const S: ResolvedState = { mood: 'neutral', look: [0, 0], blink: 0, talk: 0, armL: [...REST_ARM], armR: [...REST_ARM], legs: 'stand', phase: 0, lean: 0, bob: 0, squash: 0, ...st, headTilt: st.headTilt ?? 0, headTurn: st.headTurn ?? 0, camPitch: st.camPitch ?? 0, tailA: st.tailA ?? 0, earA: st.earA ?? 0, wingA: st.wingA ?? 0, browLift: st.browLift ?? 0, browTilt: st.browTilt ?? 0, bodyPitch: st.bodyPitch ?? 0, bodyPitchCounter: st.bodyPitchCounter ?? 1 };
  const sit = S.legs === 'sit', jump = S.legs === 'jump';
  const sitS = S.sitDrop ?? GEO.defaultSitDrop;
  const sitBody = sit ? solveSitBody(sitS, !!L.kid) : null;
  const kneelBody = S.legs === 'kneel' ? solveKneelBody(!!L.kid) : null;
  const by = (sitBody ? sitBody.by : kneelBody ? kneelBody.by * (S.kneelDepth ?? 1) : (L.kid ? GEO.kidDrop : 0)) + (S.bob || 0) + (jump ? -GEO.jumpLift : 0);
  const bx = GEO.centreX, top = GEO.bodyTop + by, bot = GEO.bodyBot + by * 0.98, bw = GEO.bodyHalfW;
  const hipY = bot - (GEO.bodyBot - GEO.hipY);
  const hx = GEO.centreX, hy = GEO.headCentreY + by * 0.99, r = GEO.headR, pivotY = GEO.headPivotY + by * 0.99;
  const lean = S.lean || 0;
  // bodyPitch (v7 P3, p3-04): upper-assembly points rotate about the hip
  // pivot (bx, hipY) between the headTilt and lean steps — the painter's
  // own composition order (lean ∘ pitch ∘ headTilt). Head points use the
  // EFFECTIVE tilt (headTilt − pitch·counter) the painter passes
  // drawHeadPart. Leg points are never pitched. At pitch 0 every rot()
  // below is the identity, so pre-channel envelopes are unchanged.
  const pitch = S.bodyPitch || 0;
  const effHeadTilt = (S.headTilt || 0) - pitch * (S.bodyPitchCounter ?? 1);
  type Pt = { x: number; y: number; r: number };
  const pts: Pt[] = [];
  const rot = (x: number, y: number, cx: number, cy: number, deg: number): [number, number] => {
    if (!deg) return [x, y];
    const c = Math.cos(deg * R2D), s = Math.sin(deg * R2D), dx = x - cx, dy = y - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  };
  const push = (x: number, y: number, rad: number, head = false, upper = false) => {
    let px = x, py = y;
    if (head) { const q = rot(px, py, GEO.centreX, pivotY, effHeadTilt); px = q[0]; py = q[1]; }
    if (upper) { const q = rot(px, py, bx, hipY, pitch); px = q[0]; py = q[1]; }
    const q = rot(px, py, GEO.centreX, GEO.feetY, lean); px = q[0]; py = q[1];
    if (S.flip) px = GEO.stage.w - px;
    pts.push({ x: px, y: py, r: rad });
  };
  const quad = (p0: number[], p1: number[], p2: number[], n: number): number[][] => {
    const out: number[][] = [];
    for (let i = 0; i <= n; i++) { const u = i / n, v = 1 - u; out.push([v * v * p0[0] + 2 * v * u * p1[0] + u * u * p2[0], v * v * p0[1] + 2 * v * u * p1[1] + u * u * p2[1]]); }
    return out;
  };
  const cubic = (p0: number[], p1: number[], p2: number[], p3: number[], n: number): number[][] => {
    const out: number[][] = [];
    for (let i = 0; i <= n; i++) { const u = i / n, v = 1 - u; out.push([v ** 3 * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u ** 3 * p3[0], v ** 3 * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u ** 3 * p3[1]]); }
    return out;
  };
  // body bean — the painter's four cubics
  const bean: number[][][] = [
    cubic([bx - 58, top + 10], [bx - 80, top + 40], [bx - bw - 6, bot - 120], [bx - bw, bot - 50], 12),
    cubic([bx - bw, bot - 50], [bx - bw + 4, bot + 6], [bx + bw - 4, bot + 6], [bx + bw, bot - 50], 12),
    cubic([bx + bw, bot - 50], [bx + bw + 6, bot - 120], [bx + 80, top + 40], [bx + 58, top + 10], 12),
    cubic([bx + 58, top + 10], [bx + 30, top - 8], [bx - 30, top - 8], [bx - 58, top + 10], 12),
  ];
  for (const seg of bean) for (const p of seg) push(p[0], p[1], GEO.inkWidth / 2, false, true);
  // head ellipse (squash about its centre, then headTilt via push(head))
  {
    const rp = r * (1 + 0.04 * (S.camPitch || 0));
    const sqF = squashStretchFactors(1 + (S.squash || 0));
    if (L.headContour) {
      // v7 P3 Seat 2: envelope the REAL contour points (the painter's own
      // sampler), padded by the ink ring's max half-width — a contoured
      // head can reach HEAD_DEVIATION_BUDGET·rp past the ellipse model.
      const wHead = resolveOutlineWidths(L.outline).head;
      for (const [x, y] of headContourPoints(resolveHeadContour(L.headContour), hx, hy, rp)) {
        push(hx + (x - hx) * sqF.scaleX, hy + (y - hy) * sqF.scaleY, (wHead * (1 + RING_K)) / 2 + 0.5, true, true);
      }
    } else {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = hx + rp * Math.cos(a), y = hy + rp * 0.97 * Math.sin(a);
        push(hx + (x - hx) * sqF.scaleX, hy + (y - hy) * sqF.scaleY, (GEO.inkWidth + 1) / 2, true, true);
      }
    }
    // fox ears: the painter's triangles, tips included
    if (L.ears === 'fox') {
      [-1, 1].forEach((s) => {
        const exx = hx + s * rp * 0.52, eyy = hy - rp * 0.74;
        const ea = (s < 0 ? S.earAL : S.earAR) ?? S.earA;
        const ca = Math.cos(s * 0.16 + ea), sa = Math.sin(s * 0.16 + ea);
        for (const [lx, ly] of [[-28, 8], [0, -88], [28, 8]] as const) {
          push(exx + lx * ca - ly * sa, eyy + lx * sa + ly * ca, 3.5, true, true);
        }
      });
    }
    // tophat crown: the one hat that reaches materially above the head disc
    if (L.hat === 'tophat') push(hx, hy - rp - 84, 50, true, true);
  }
  // tail chain (behind the legs): root + segment ends, ink-pass radii
  if (L.tail) {
    const segs = S.tailSegs;
    const n = segs ? segs.length : 3;
    let px = bx + 24, py = hipY - 4;
    push(px, py, 21.5, false, true);
    for (let k = 0; k < n; k++) {
      const len = L.tailLens?.[k] ?? (k < 3 ? [54, 50, 44][k] : Math.max(16, 44 - 6 * (k - 2)));
      const a = segs ? segs[k] : (0.85 + S.tailA) + k * 0.24 + S.tailA * 0.45 * k;
      px += Math.sin(a) * len; py += Math.cos(a) * len;
      push(px, py, ((k < 3 ? [34, 28, 20][k] : Math.max(12, 20 - 6 * (k - 2))) + 9) / 2, false, true);
    }
  }
  // scarf streamer: chain ends from the neck
  if (L.scarf) {
    const segs = S.scarfSegs;
    const n = segs ? segs.length : 4;
    let px = bx + 26, py = top + 34;
    push(px, py, 16, false, true);
    for (let k = 0; k < n; k++) {
      const a = segs ? segs[k] : 0.15;
      px += Math.sin(a) * 30; py += Math.cos(a) * 30;
      push(px, py, 16, false, true);
    }
  }
  // wing chains (near + far): the shared wingChainGeom points, radii =
  // segment half-widths + the ink stroke (upper assembly: pitched)
  if (L.wing) {
    for (const far of [true, false]) {
      const geom = wingChainGeom(L, S, bx, top, far);
      for (let k = 0; k < geom.pts.length; k++) {
        const rad = (k < geom.widths.length ? geom.widths[k] / 2 : geom.widths[geom.widths.length - 1] / 2) + 3.5;
        push(geom.pts[k][0], geom.pts[k][1], rad, false, true);
      }
    }
  }
  // arms — painter FK, quadratic samples + the hand disc
  const arm = (side: number, aE: [number, number]) => {
    const sx = bx + side * 66, sy = top + 46;
    const [a, e] = aE, a1 = a * R2D, a2 = (a + e) * R2D;
    const ex = sx + side * Math.sin(a1) * 118, ey = sy + Math.cos(a1) * 118;
    const hxp = ex + side * Math.sin(a2) * 112, hyp = ey + Math.cos(a2) * 112;
    for (const p of quad([sx, sy], [ex, ey], [hxp, hyp], 8)) push(p[0], p[1], GEO.armWidth / 2, false, true);
    push(hxp, hyp, GEO.handRy, false, true);
  };
  arm(-1, S.armL); arm(1, S.armR);
  // legs — the painter's branches
  const leg = (sx: number, side: number) => {
    const footPt = (fx: number, fy: number, cxoff = 10) => push(fx + side * cxoff, fy - 4, GEO.footRx);
    if (sit && sitBody) {
      const sol = solveSitLegs(hipY, sitBody.thigh, sitBody.shin);
      const kx = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky = hipY + sol.kneeDy;
      const fx = sx + side * (34 + sitBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22), fy = hipY + sol.footDy;
      push(sx, hipY, 7.5); push(kx, ky, 7.5); push(fx, fy, 7.5);
      const k = sol.footTiltDeg / 62;
      if (k > 0) push(fx + side * (10 - 6 * k), fy - 4 + 10 * k, GEO.footRx); else footPt(fx, fy);
      return;
    }
    if (S.legs === 'kneel' && kneelBody) {
      const kd = S.kneelDepth ?? 1, ks = S.kneelSide ?? -1;
      if (side === ks) {
        const kx = sx - ks * 20 * kd, ky = hipY + (GEO.feetY - hipY) * kd;
        const fx = kx - kneelBody.shin * 0.9 * kd, fy = ky - 4 * kd;
        push(sx, hipY, 7.5); push(kx, ky, 7.5); push(fx, fy, 7.5); push(fx - 6, fy, GEO.footRx);
        return;
      }
      const sol = solveSitLegs(hipY, kneelBody.thigh, kneelBody.shin);
      const kx = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky = hipY + sol.kneeDy;
      const fx = sx + side * (34 + kneelBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22), fy = hipY + sol.footDy;
      push(sx, hipY, 7.5); push(kx, ky, 7.5); push(fx, fy, 7.5);
      const k = sol.footTiltDeg / 62;
      if (k > 0) push(fx + side * (10 - 6 * k), fy - 4 + 10 * k, GEO.footRx); else footPt(fx, fy);
      return;
    }
    let kx: number, ky: number, fx: number, fy: number;
    if (S.legs === 'walk' || S.legs === 'run') {
      const ph = S.phase + (side > 0 ? Math.PI : 0);
      const lift = Math.max(0, -Math.cos(ph)) * (S.legs === 'run' ? GEO.runLift : GEO.walkLift);
      if (S.strideU != null && S.strideU > 0) {
        const sweep = gaitSweep(-ph) * (S.strideU / 2);
        kx = sx + sweep * (22 / 34) + side * 6; ky = hipY + 200 - lift * 0.6; fx = sx + sweep + side * 8; fy = GEO.feetY - lift;
      } else {
        const amp = S.legs === 'run' ? GEO.runAmp : GEO.walkAmp, a = Math.sin(ph) * amp;
        kx = sx + a * 22 + side * 6; ky = hipY + 200 - lift * 0.6; fx = sx + a * 34 + side * 8; fy = GEO.feetY - lift;
      }
    } else if (S.legs === 'jump') { kx = sx + side * 40; ky = hipY + 170; fx = sx + side * 18; fy = 940; }
    else { kx = sx + side * 4; ky = hipY + 210; fx = sx + side * 10; fy = GEO.feetY; }
    for (const p of quad([sx, hipY], [kx, ky], [fx, fy], 8)) push(p[0], p[1], GEO.legWidth / 2);
    footPt(fx, fy);
  };
  leg(bx - 42, -1); leg(bx + 42, 1);
  // excursions against the canvas bounds (stage coords), inset for paint AA
  const BL = -GEO.stage.ox + ANCHOR_INSET, BR = GEO.stage.canvasW - GEO.stage.ox - ANCHOR_INSET;
  const BT = -GEO.stage.oy + ANCHOR_INSET, BB = GEO.stage.canvasH - GEO.stage.oy - ANCHOR_INSET;
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (const p of pts) {
    minx = Math.min(minx, p.x - p.r); maxx = Math.max(maxx, p.x + p.r);
    miny = Math.min(miny, p.y - p.r); maxy = Math.max(maxy, p.y + p.r);
  }
  let ax = 0, ay = 0;
  if (maxx - minx <= BR - BL) { if (minx < BL) ax = BL - minx; else if (maxx > BR) ax = BR - maxx; }
  else ax = (BL + BR) / 2 - (minx + maxx) / 2;
  if (maxy - miny <= BB - BT) { if (miny < BT) ay = BT - miny; else if (maxy > BB) ay = BB - maxy; }
  else ay = (BT + BB) / 2 - (miny + maxy) / 2;
  return { ax, ay };
}

// ---------- wing chain geometry + painting (v7 P3, D6 Pip third) ----------
// ONE geometry source for the wing, shared by solveCanvasAnchor's
// envelope and both wing painters (near + far), the way the tail's chain
// arithmetic is shared. The wing is a chain of flat segment panels from a
// root on the torso: segment angles are ABSOLUTE in the chain convention
// (0 = straight down, + toward +x). With state wingSegs the painter takes
// those angles directly — secondary.ts wingPose/wingChain evaluates them
// for ANY wing appendage def (its declared segment count is simply the
// array's length); without them it falls back to the folded scalar
// family — base 1.25 + wingA (the evaluator's foldBase: down the flank),
// second segment tucked back by the evaluator's fold bend (−2.0) — so
// wingA-era staging still reads folded, now with the declared 2 segments.
// Segment lengths come from the look's wingLens, else the BIRD_RIG
// pattern: segLen 58 then −12/segment, floor 24 (the tailLens idiom).
// The FAR wing is the same chain mirrored about the vertical through its
// own root on the body's far side, lengths ×0.88 — the ears idiom (both
// sides drawn, far side first, behind the body) in the tail's
// behind-the-body layer, filled with the shade tone.
export interface WingGeom { pts: Array<[number, number]>; lens: number[]; widths: number[] }
export function wingChainGeom(
  look: { wingLens?: number[] },
  st: { wingSegs?: number[]; wingA?: number },
  bx: number, top: number, far: boolean,
): WingGeom {
  const segs = st.wingSegs;
  const n = segs ? segs.length : 2;
  const lens: number[] = [];
  for (let k = 0; k < n; k++) lens.push((look.wingLens?.[k] ?? (k === 0 ? 58 : Math.max(24, 58 - 12 * k))) * (far ? 0.88 : 1));
  const widths: number[] = [];
  for (let k = 0; k < n; k++) widths.push(Math.max(20, 46 - 12 * k) * (far ? 0.88 : 1));
  let px = bx + (far ? -38 : 46), py = top + (far ? 84 : 96);
  const pts: Array<[number, number]> = [[px, py]];
  for (let k = 0; k < n; k++) {
    const a0 = segs ? segs[k] : (k === 0 ? 1.25 + (st.wingA || 0) : 1.25 + (st.wingA || 0) - 2.0);
    const a = far ? -a0 : a0;
    px += Math.sin(a) * lens[k]; py += Math.cos(a) * lens[k];
    pts.push([px, py]);
  }
  return { pts, lens, widths };
}

/** Paint one wing chain (near or far) as flat segment panels: one filled
 *  ellipse per segment (long axis on the segment, radii = half-length + a
 *  joint overlap, half the segment width), ink-stroked like the legacy
 *  wing; a shade feather line along each near segment and a shade joint
 *  line across each internal joint, so the segment count READS. The far
 *  wing is shade-filled and featherless — bilateral mass behind the
 *  body, never a second detailed wing (stickman first). */
function paintWingChain(g: CanvasRenderingContext2D, geom: WingGeom, col: string, far: boolean): void {
  const { pts, lens, widths } = geom;
  const n = lens.length;
  for (let k = 0; k < n; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
    g.save(); g.translate((x0 + x1) / 2, (y0 + y1) / 2); g.rotate(Math.atan2(y1 - y0, x1 - x0));
    g.fillStyle = far ? shadeOf(col, 0.72) : col; g.strokeStyle = INK; g.lineWidth = far ? 6 : 7;
    g.beginPath(); g.ellipse(0, 0, lens[k] / 2 + 7, widths[k] / 2, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  }
  if (far) return;
  g.strokeStyle = shadeOf(col, 0.75); g.lineWidth = 4;
  for (let k = 0; k < n; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, ox = uy * -widths[k] * 0.18, oy = ux * widths[k] * 0.18;
    g.beginPath();
    g.moveTo(x0 + ux * 8 + ox, y0 + uy * 8 + oy);
    g.quadraticCurveTo((x0 + x1) / 2 + ox * 1.6, (y0 + y1) / 2 + oy * 1.6, x1 - ux * 8 + ox, y1 - uy * 8 + oy);
    g.stroke();
  }
  g.strokeStyle = shadeOf(col, 0.7); g.lineWidth = 3;
  for (let k = 1; k < n; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const px = -dy / len, py = dx / len, hw = widths[k] * 0.42;
    g.beginPath(); g.moveTo(x1 - px * hw, y1 - py * hw); g.lineTo(x1 + px * hw, y1 + py * hw); g.stroke();
  }
}

// ---------- the drawing ----------
export function drawToon(g: CanvasRenderingContext2D, look: ToonLook = {}, st: ToonState = {}): Hands {
  return drawToonLayer(g, look, st, 'full');
}
/**
 * drawToon with a layer split for the multiPlane prototype: 'full' is exactly drawToon;
 * 'nohead' draws everything except the head; 'headonly' applies only the flip/lean
 * transforms and draws the head (returning no hands).
 */
export function drawToonLayer(g: CanvasRenderingContext2D, look: ToonLook = {}, st: ToonState = {}, layer: 'full' | 'nohead' | 'headonly'): Hands {
  const L: ResolvedLook = { body: '#E8734A', head: '#F7F7FA', hat: 'none', neck: 'none', pattern: 'plain', extra: [], ...look };
  const S: ResolvedState = { mood: 'neutral', look: [0, 0], blink: 0, talk: 0, armL: [...REST_ARM], armR: [...REST_ARM], legs: 'stand', phase: 0, lean: 0, bob: 0, squash: 0, ...st, headTilt: st.headTilt ?? 0, headTurn: st.headTurn ?? 0, camPitch: st.camPitch ?? 0, tailA: st.tailA ?? 0, earA: st.earA ?? 0, wingA: st.wingA ?? 0, browLift: st.browLift ?? 0, browTilt: st.browTilt ?? 0, bodyPitch: st.bodyPitch ?? 0, bodyPitchCounter: st.bodyPitchCounter ?? 1 };
  // per-part outline widths (v7 P3 Seat 2): defaults are the legacy literals,
  // so an `outline`-less look emits the identical op stream.
  const W = resolveOutlineWidths(L.outline);
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  // canvas re-anchor (v7 P2 D4, solveCanvasAnchor): the outermost
  // transform, applied ONLY when the state's envelope leaves the canvas —
  // every previously fitting state keeps the exact pre-v7 op stream.
  const anchor = solveCanvasAnchor(look, st);
  if (anchor.ax !== 0 || anchor.ay !== 0) g.translate(anchor.ax, anchor.ay);
  if (S.flip) { g.translate(GEO.stage.w, 0); g.scale(-1, 1); }
  // whole-body lean pivots at the feet
  g.translate(GEO.centreX, GEO.feetY); g.rotate((S.lean || 0) * R2D); g.translate(-GEO.centreX, -GEO.feetY);
  const sit = S.legs === 'sit', jump = S.legs === 'jump';
  const sitS = S.sitDrop ?? GEO.defaultSitDrop;   // seat height in stage units above the feet line (rig.ts defaultSitDrop)
  // v6 FIX-SIT: when seated, the body drop comes from the seat-contact solver (body bottom ON
  // the seat surface) and the kid leg term is folded into it — a seated hip is at the seat
  // whatever the leg length; the legs solve separately in the leg painter below. Standing
  // (and every other legs mode) keeps the exact pre-v6 terms.
  const sitBody = sit ? solveSitBody(sitS, !!L.kid) : null;
  // kneel: the painter owns the settled drop the same way (solveKneelBody,
  // scaled by kneelDepth) — clips carry only the descent + a settle ring.
  const kneelBody = S.legs === 'kneel' ? solveKneelBody(!!L.kid) : null;
  const by = (sitBody ? sitBody.by : kneelBody ? kneelBody.by * (S.kneelDepth ?? 1) : (L.kid ? GEO.kidDrop : 0)) + (S.bob || 0) + (jump ? -GEO.jumpLift : 0);
  // body box
  const bx = GEO.centreX, top = GEO.bodyTop + by, bot = GEO.bodyBot + by * 0.98, bw = GEO.bodyHalfW;     // half width at the hips
  const hipY = bot - (GEO.bodyBot - GEO.hipY);
  // head geometry (drawn later by drawHeadPart; the neck pivot drops with the body exactly like hy)
  const hx = GEO.centreX, hy = GEO.headCentreY + by * 0.99, r = GEO.headR, pivotY = GEO.headPivotY + by * 0.99;
  // ---- bodyPitch hip-pivot seam (v7 P3 Option A, p3-04) ----
  // The upper assembly (tail/scarf, body bean + pattern + neckwear, wing,
  // arms, head) paints inside a rotation about the hip pivot (bx, hipY);
  // the legs paint OUTSIDE it, in the un-pitched frame. At pitch 0 the
  // seam emits NO canvas ops at all (pitched === false skips both
  // sandwiches), so the op stream is byte-identical to the pre-channel
  // painter. The head counter-tilts inside the pitched frame: drawHeadPart
  // receives headTilt − pitch·counter about the neck pivot, so its net
  // world tilt is headTilt + pitch·(1 − counter). Returned hands are the
  // PITCHED stage positions (rotPt below); held-prop callbacks keep the
  // figure-local coords and paint inside the pitched frame, as under lean.
  const pitch = S.bodyPitch || 0;
  const pitched = pitch !== 0;
  const pitchBegin = () => { g.save(); g.translate(bx, hipY); g.rotate(pitch * R2D); g.translate(-bx, -hipY); };
  const rotPt = (x: number, y: number): [number, number] => {
    const c = Math.cos(pitch * R2D), s = Math.sin(pitch * R2D), dx = x - bx, dy = y - hipY;
    return [bx + dx * c - dy * s, hipY + dx * s + dy * c];
  };
  const SHead: ResolvedState = pitched ? { ...S, headTilt: S.headTilt - pitch * S.bodyPitchCounter } : S;
  if (layer === 'headonly') {
    if (pitched) { pitchBegin(); drawHeadPart(g, L, SHead, hx, hy, r, pivotY); g.restore(); }
    else drawHeadPart(g, L, S, hx, hy, r, pivotY);
    g.restore(); return {};
  }

  // bodyPitch: tail + scarf ride the pitched frame (roots on the upper assembly)
  if (pitched) pitchBegin();
  // ---- appendage: tail (behind legs and body) — v6 seam b (Phase 1 spike
  // painter, landed; Agent 14's channels). A chain of segments from the hip;
  // angles are ABSOLUTE (0 = straight down, + toward +x). With state
  // tailSegs the painter takes those angles directly (segment lengths from
  // the look's tailLens, else the spike's [54, 50, 44] pattern); without
  // them it falls back to the spike's scalar family — baseA = 0.85 + tailA,
  // a_k = baseA + k·0.24 + tailA·0.45·k over [54, 50, 44] — so spike-era
  // staging renders identically. Drawn before the legs: the tail passes
  // BEHIND them (p1-GATE §4c).
  if (L.tail) {
    const segs = S.tailSegs;
    const n = segs ? segs.length : 3;
    const lens: number[] = [];
    for (let k = 0; k < n; k++) lens.push(L.tailLens?.[k] ?? (k < 3 ? [54, 50, 44][k] : Math.max(16, 44 - 6 * (k - 2))));
    let px = bx + 24, py = hipY - 4;
    const pts: Array<[number, number]> = [[px, py]];
    for (let k = 0; k < n; k++) {
      const a = segs ? segs[k] : (0.85 + S.tailA) + k * 0.24 + S.tailA * 0.45 * k;
      px += Math.sin(a) * lens[k]; py += Math.cos(a) * lens[k];
      pts.push([px, py]);
    }
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < n; k++) {
      const w = k < 3 ? [34, 28, 20][k] : Math.max(12, 20 - 6 * (k - 2));
      g.strokeStyle = pass === 0 ? INK : (k === n - 1 ? '#F7F1E3' : (L.tailCol || L.body));
      g.lineWidth = w + (pass === 0 ? 9 : 0);
      g.beginPath(); g.moveTo(pts[k][0], pts[k][1]); g.lineTo(pts[k + 1][0], pts[k + 1][1]); g.stroke();
    }
  }

  // ---- appendage: scarf streamer (behind the body) — v6 seam b. A chain
  // from the neck flowing on state scarfSegs (scarfWave's absolute angles;
  // rest 0.15 when the channel is absent). The neck WRAP itself is the
  // neck: 'scarf' neckwear; this is the loose end that answers the wind.
  if (L.scarf) {
    const segs = S.scarfSegs;
    const n = segs ? segs.length : 4;
    let px = bx + 26, py = top + 34;
    const pts: Array<[number, number]> = [[px, py]];
    for (let k = 0; k < n; k++) {
      const a = segs ? segs[k] : 0.15;
      px += Math.sin(a) * 30; py += Math.cos(a) * 30;
      pts.push([px, py]);
    }
    const col = L.scarfCol || L.neckCol || '#D8343F';
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < n; k++) {
      const w = Math.max(10, 24 - 4 * k);
      g.strokeStyle = pass === 0 ? INK : col;
      g.lineWidth = w + (pass === 0 ? 8 : 0);
      g.beginPath(); g.moveTo(pts[k][0], pts[k][1]); g.lineTo(pts[k + 1][0], pts[k + 1][1]); g.stroke();
    }
  }

  if (pitched) g.restore();
  // ---- legs (behind the body) — NOT pitched: they stay in the un-pitched frame ----
  g.strokeStyle = INK; g.lineWidth = W.limb.leg;
  const paintShoe = (cx: number, cy: number, rot = 0) => {
    if (!L.shoeCol) {
      g.fillStyle = INK; g.beginPath();
      if (rot) { g.save(); g.translate(cx, cy); g.rotate(rot); g.ellipse(0, 0, GEO.footRx, GEO.footRy, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
      else { g.ellipse(cx, cy, GEO.footRx, GEO.footRy, 0, 0, Math.PI * 2); g.fill(); }
      return;
    }
    g.save(); g.translate(cx, cy); if (rot) g.rotate(rot);
    g.beginPath(); g.ellipse(0, 0, GEO.footRx, GEO.footRy, 0, 0, Math.PI * 2);
    g.fillStyle = L.shoeCol; g.fill(); g.strokeStyle = INK; g.lineWidth = 4.5; g.stroke();
    g.restore();
  };
  const strokeLeg = (drawPath: () => void) => {
    if (L.trousers) {
      g.strokeStyle = INK; g.lineWidth = W.limb.leg + 8; drawPath(); g.stroke();
      g.strokeStyle = L.trousersCol || '#282D38'; g.lineWidth = W.limb.leg; drawPath(); g.stroke();
      g.strokeStyle = INK;
    } else {
      drawPath(); g.stroke();
    }
  };
  const leg = (sx: number, side: number) => {
    let kx: number, ky: number, fx: number, fy: number;
    if (sit && sitBody) {                                // seat-contact solve (v6 FIX-SIT): thigh angles so the foot plants whenever the floor is reachable; past reach the legs dangle with pointed feet
      const sol = solveSitLegs(hipY, sitBody.thigh, sitBody.shin);
      const kx2 = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky2 = hipY + sol.kneeDy;
      fx = sx + side * (34 + sitBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22); fy = hipY + sol.footDy;
      strokeLeg(() => { g.beginPath(); g.moveTo(sx, hipY); g.lineTo(kx2, ky2); g.lineTo(fx, fy); });
      const k = sol.footTiltDeg / 62;                    // 0 = flat planted foot (the legacy ellipse, unchanged), 1 = pointed dangle
      if (k > 0) paintShoe(fx + side * (10 - 6 * k), fy - 4 + 10 * k, side * sol.footTiltDeg * R2D);
      else paintShoe(fx + side * 10, fy - 4);
      return;
    }
    else if (S.legs === 'kneel' && kneelBody) {
      // v6 Agent 07 (seam e): one knee on the floor, the other leg planted.
      // The body drop was applied via `by` above (solveKneelBody ×
      // kneelDepth); hipY here is already the kneeling hip. The PLANTED leg
      // is the sit branch's drawing verbatim with kneel lengths (the sit
      // solver from this hip — foot plants, or dangles past reach). The
      // KNEELING leg: knee straight down to the floor line, shin trailing
      // back along the floor from the knee (frontal idiom: the tucked foot
      // drawn as the flat legacy ellipse at the trail's end). At partial
      // depth the knee hovers on the interpolated span — a dip, not a
      // contact; exact at depth 1.
      const kd = S.kneelDepth ?? 1, ks = S.kneelSide ?? -1;
      if (side === ks) {
        const kx2 = sx - ks * 20 * kd, ky2 = hipY + (GEO.feetY - hipY) * kd;
        fx = kx2 - kneelBody.shin * 0.9 * kd; fy = ky2 - 4 * kd; // the tucked foot trails BACKWARD (−x) on either side
        strokeLeg(() => { g.beginPath(); g.moveTo(sx, hipY); g.lineTo(kx2, ky2); g.lineTo(fx, fy); });
        paintShoe(fx - 6, fy);
        return;
      }
      const sol = solveSitLegs(hipY, kneelBody.thigh, kneelBody.shin);
      const kx2 = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky2 = hipY + sol.kneeDy;
      fx = sx + side * (34 + kneelBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22); fy = hipY + sol.footDy;
      strokeLeg(() => { g.beginPath(); g.moveTo(sx, hipY); g.lineTo(kx2, ky2); g.lineTo(fx, fy); });
      const k = sol.footTiltDeg / 62;
      if (k > 0) paintShoe(fx + side * (10 - 6 * k), fy - 4 + 10 * k, side * sol.footTiltDeg * R2D);
      else paintShoe(fx + side * 10, fy - 4);
      return;
    }
    else if (S.legs === 'walk' || S.legs === 'run') {
      const ph = S.phase + (side > 0 ? Math.PI : 0);
      const lift = Math.max(0, -Math.cos(ph)) * (S.legs === 'run' ? GEO.runLift : GEO.walkLift);
      if (S.strideU != null && S.strideU > 0) {
        // stance-linear profile (v6 Agent 07, seam a): with a stride known,
        // the foot's sweep is gaitSweep's linear-through-contact profile —
        // the planted foot's world velocity is ~0 through contact at ANY
        // stride (pre-v6 sinusoid: 306 units of stance drift at production
        // stride; Agent 11's filed fix, p2-11.md). The knee keeps the
        // legacy 22:34 ratio to the foot. Lift is unchanged (cos-based,
        // even under the FIX-WALK sign law, so contact timing is shared).
        const sweep = gaitSweep(-ph) * (S.strideU / 2);
        kx = sx + sweep * (22 / 34) + side * 6; ky = hipY + 200 - lift * 0.6; fx = sx + sweep + side * 8; fy = GEO.feetY - lift;
      } else {
        const amp = S.legs === 'run' ? GEO.runAmp : GEO.walkAmp, a = Math.sin(ph) * amp;
        kx = sx + a * 22 + side * 6; ky = hipY + 200 - lift * 0.6; fx = sx + a * 34 + side * 8; fy = GEO.feetY - lift;
      }
    } else if (jump) { kx = sx + side * 40; ky = hipY + 170; fx = sx + side * 18; fy = 940; }
    else { kx = sx + side * 4; ky = hipY + DEFAULT_RIG.proportions.thigh; fx = sx + side * 10; fy = GEO.feetY; }
    strokeLeg(() => { g.beginPath(); g.moveTo(sx, hipY); g.quadraticCurveTo(kx, ky, fx, fy); });
    paintShoe(fx + side * 10, fy - 4);
  };
  leg(bx + RIG_JOINTS.hipL.anchor!.dx, -1); leg(bx + RIG_JOINTS.hipR.anchor!.dx, 1);

  // bodyPitch: body + wing + arms + head ride the pitched frame (legs did not)
  if (pitched) pitchBegin();
  // ---- appendage: far wing (behind the body) — v7 P3 wing channel. The
  // same chain as the near wing, mirrored to the body's far side and
  // shade-filled: the ears/tail behind-layer idiom (both sides drawn,
  // far side first, behind the body disc/bean) so a folded wing has
  // bilateral mass and a spread wing reads on both sides of the torso.
  if (L.wing) paintWingChain(g, wingChainGeom(L, S, bx, top, true), L.wingCol || L.body, true);
  // ---- body (a bean) ----
  const body = new Path2D();
  body.moveTo(bx - 58, top + 10);
  body.bezierCurveTo(bx - 80, top + 40, bx - bw - 6, bot - 120, bx - bw, bot - 50);
  body.bezierCurveTo(bx - bw + 4, bot + 6, bx + bw - 4, bot + 6, bx + bw, bot - 50);
  body.bezierCurveTo(bx + bw + 6, bot - 120, bx + 80, top + 40, bx + 58, top + 10);
  body.bezierCurveTo(bx + 30, top - 8, bx - 30, top - 8, bx - 58, top + 10);
  body.closePath();
  g.fillStyle = L.body; g.fill(body);
  g.save(); g.clip(body);
  if (!L.workJacket) drawPattern(g, L, bx, top, bot, bw);
  g.fillStyle = L.shade || shadeOf(L.body, 0.8); g.globalAlpha = 0.85;
  g.beginPath(); g.ellipse(bx + bw + 40, (top + bot) / 2 + 20, 70, 260, 0, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 0.25; g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(bx - 50, top + 90, 16, 60, 0.2, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1;
  if (L.workJacket) {
    drawPattern(g, L, bx, top, bot, bw);
    const jc = L.jacketCol || '#233654';
    g.fillStyle = shadeOf(jc, 0.72); g.globalAlpha = 0.72;
    g.beginPath(); g.ellipse(bx + bw + 42, (top + bot) / 2 + 20, 66, 260, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }
  g.restore();
  if (L.headContour) {
    // ink ring on the body contour entry (v7 P3 Seat 2): the ring ships WITH
    // the head contour as one change — a contour-less look keeps the exact
    // legacy stroke below, so existing characters are byte-identical. The
    // ring follows a 24-step-per-curve sampling of the same bean cubics the
    // fill uses (max deviation < 0.2 units from the true curve).
    const cubic = (p0: number[], p1: number[], p2: number[], p3: number[], n: number): Array<[number, number]> => {
      const out: Array<[number, number]> = [];
      for (let i = 0; i < n; i++) { const u = i / n, v = 1 - u; out.push([v ** 3 * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u ** 3 * p3[0], v ** 3 * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u ** 3 * p3[1]]); }
      return out;
    };
    const beanPts: Array<[number, number]> = [
      ...cubic([bx - 58, top + 10], [bx - 80, top + 40], [bx - bw - 6, bot - 120], [bx - bw, bot - 50], 24),
      ...cubic([bx - bw, bot - 50], [bx - bw + 4, bot + 6], [bx + bw - 4, bot + 6], [bx + bw, bot - 50], 24),
      ...cubic([bx + bw, bot - 50], [bx + bw + 6, bot - 120], [bx + 80, top + 40], [bx + 58, top + 10], 24),
      ...cubic([bx + 58, top + 10], [bx + 30, top - 8], [bx - 30, top - 8], [bx - 58, top + 10], 24),
    ];
    g.fillStyle = INK; g.fill(inkRingPath(beanPts, bx, (top + bot) / 2, W.body), 'evenodd');
  } else {
    g.strokeStyle = INK; g.lineWidth = W.body; g.stroke(body);
  }
  const drawWaistBand = (col: string, wTop: number, wBot: number) => {
    const shade = shadeOf(col, 0.78);
    const waist = new Path2D();
    waist.moveTo(bx - bw + 2, wTop);
    waist.lineTo(bx + bw - 2, wTop);
    waist.quadraticCurveTo(bx + bw + 4, (wTop + wBot) / 2, bx + bw - 4, wBot);
    waist.lineTo(bx - bw + 4, wBot);
    waist.quadraticCurveTo(bx - bw - 4, (wTop + wBot) / 2, bx - bw + 2, wTop);
    waist.closePath();
    g.fillStyle = col; g.fill(waist);
    g.save(); g.clip(waist);
    g.fillStyle = shade; g.globalAlpha = 0.72;
    g.fillRect(bx + 18, wTop - 10, bw, wBot - wTop + 20);
    g.globalAlpha = 1; g.restore();
    g.strokeStyle = INK; g.lineWidth = 7; g.stroke(waist);
  };
  if (L.shorts) {
    const shortCol = L.shortsCol || L.patCol || '#6E4B35';
    const wBot = sit || S.legs === 'kneel' ? bot + 14 : bot + 10;
    drawWaistBand(shortCol, bot - 72, wBot);
    // Only paint downward thigh cuffs while standing/walking; seated & kneeling legs fold forward away from hips
    if (!sit && S.legs !== 'kneel') {
      [-1, 1].forEach((s) => {
        const cx = bx + s * 42;
        const cy = wBot + 10;
        g.fillStyle = shortCol; g.strokeStyle = INK; g.lineWidth = 6.5;
        g.beginPath(); g.roundRect(cx - 26, cy - 16, 52, 34, 10);
        g.fill(); g.stroke();
      });
    }
  } else if (L.trousers) {
    drawWaistBand(L.trousersCol || '#282D38', bot - 62, sit || S.legs === 'kneel' ? bot + 14 : bot + 10);
  } else if (L.dress) {
    const skCol = L.dressCol || L.body;
    const skShade = L.dressCol ? shadeOf(L.dressCol, 0.82) : (L.shade || shadeOf(L.body, 0.8));
    const flareH = sit ? 54 : S.legs === 'kneel' ? 68 : 106;
    const flareW = bw + (sit ? 18 : 26);
    const skTop = bot - 56;
    const skBot = bot + flareH;
    const skirt = new Path2D();
    skirt.moveTo(bx - bw + 8, skTop);
    skirt.lineTo(bx + bw - 8, skTop);
    skirt.quadraticCurveTo(bx + flareW, skTop + flareH * 0.65, bx + flareW - 6, skBot);
    skirt.quadraticCurveTo(bx, skBot + 16, bx - flareW + 6, skBot);
    skirt.quadraticCurveTo(bx - flareW, skTop + flareH * 0.65, bx - bw + 8, skTop);
    skirt.closePath();
    g.fillStyle = skCol; g.fill(skirt);
    g.save(); g.clip(skirt);
    g.fillStyle = skShade; g.globalAlpha = 0.75;
    g.beginPath(); g.ellipse(bx + flareW - 14, (skTop + skBot) / 2 + 10, 48, flareH + 40, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1; g.restore();
    g.strokeStyle = INK; g.lineWidth = W.body; g.stroke(skirt);
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(bx - bw + 12, skTop + 6); g.quadraticCurveTo(bx, skTop + 16, bx + bw - 12, skTop + 6); g.stroke();
  }
  drawNeckwear(g, L, bx, top);

  // ---- appendage: near wing (over the body, under the arms) — v6 seam b
  // painter, upgraded v7 P3 to the wing channel: a chain of flat segment
  // panels honouring the wing def's declared segment count (state
  // wingSegs' length; 2 at the scalar fallback) instead of the legacy
  // single ellipse. Angles from wingSegs (secondary.ts wingPose), else
  // the folded wingA family — see wingChainGeom.
  if (L.wing) paintWingChain(g, wingChainGeom(L, S, bx, top, false), L.wingCol || L.body, false);

  // ---- arms (in front of the body) ----
  const hands: Hands = {};
  const arm = (side: number, [a, e]: [number, number], hold: PropFn | null | undefined) => {
    // Shoulder x consumes the rig joint anchor dx (±66). Shoulder y stays the
    // painter's own top + 46: rig.ts restates the same point as +58 from the
    // neck pivot AT REST, but the painter anchors to the body box (by-rate 1.0)
    // while the pivot drops at 0.99 — consuming the pivot form would move
    // shoulders by 0.01·by on every non-rest frame. The basis is the painter's;
    // the restated dy is a rest-frame identity, recorded here so nobody
    // "fixes" it into a pixel change.
    const sx = bx + (side < 0 ? RIG_JOINTS.shoulderL.anchor!.dx : RIG_JOINTS.shoulderR.anchor!.dx), sy = top + 46;
    const u = DEFAULT_RIG.proportions.upperArm, lo = DEFAULT_RIG.proportions.foreArm;
    const a1 = a * R2D, a2 = (a + e) * R2D;
    const ex = sx + side * Math.sin(a1) * u, ey = sy + Math.cos(a1) * u;
    const hx = ex + side * Math.sin(a2) * lo, hy = ey + Math.cos(a2) * lo;
    g.strokeStyle = INK; g.lineWidth = W.limb.arm;
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(ex, ey, hx, hy); g.stroke();
    if (hold) { g.save(); hold(g, hx, hy, side * (a + e) * R2D, side); g.restore(); }
    if (L.gloveCol) {
      g.fillStyle = L.gloveCol; g.strokeStyle = INK; g.lineWidth = 4.5;
      g.beginPath(); g.ellipse(hx, hy, GEO.handRx + 3, GEO.handRy + 3, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    } else {
      g.fillStyle = INK; g.beginPath(); g.ellipse(hx, hy, GEO.handRx, GEO.handRy, 0, 0, Math.PI * 2); g.fill();
    }
    // returned hands are the PITCHED positions when pitched (attach3D /
    // seat-contact consumers read these); at pitch 0 the exact legacy pair.
    hands[side < 0 ? 'L' : 'R'] = pitched ? rotPt(hx, hy) : [hx, hy];
  };
  arm(-1, S.armL, S.holdL); arm(1, S.armR, S.holdR);

  // ---- head ----
  if (layer === 'full') drawHeadPart(g, L, SHead, hx, hy, r, pivotY);
  if (pitched) g.restore();
  g.restore();
  return hands;
}

/**
 * The head block of drawToon, extracted verbatim (v4) so drawToonLayer can draw it on its own
 * plane. v4 head control wraps it: headTilt rotates about the neck pivot (256, pivotY) in an
 * identity transform sandwich at tilt 0; headTurn shifts the face features by turn*30, the
 * shading arc likewise, and the hat/bun by turn*18 (parallax lag), while the head outline stays
 * centred on hx; camPitch scales the head radius by (1 + 0.04*camPitch) and slides the features
 * — compensation for high/low camera angles, not a cure (characters read correctly to ~±75° of
 * facing). At headTilt 0 / headTurn 0 / camPitch 0 every value below equals the pre-v4 code.
 */
function drawHeadPart(g: CanvasRenderingContext2D, L: ResolvedLook, S: ResolvedState, hx: number, hy: number, r: number, pivotY: number) {
  const turn = S.headTurn || 0;
  const rp = r * (1 + 0.04 * (S.camPitch || 0));
  const fx = hx + turn * 30;
  // v7 P3 Seat 2: the contour + width table for THIS head. contour === null
  // keeps every op below on the exact legacy ellipse path.
  const contour = L.headContour ? resolveHeadContour(L.headContour) : null;
  const W = resolveOutlineWidths(L.outline);
  const contourPts = contour ? headContourPoints(contour, hx, hy, rp) : null;
  // crown offset: how far the contour's crown sits from the ellipse crown —
  // hats and the bun anchor to the CONTOUR crown, not the ellipse's.
  const crownOff = contourPts ? Math.min(...contourPts.map((p) => p[1])) - (hy - rp * 0.97) : 0;
  g.save(); g.translate(GEO.centreX, pivotY); g.rotate((S.headTilt || 0) * R2D); g.translate(-GEO.centreX, -pivotY);
  // Squash (v6 Agent 07, seam d): the head's scale pair is mechanics.ts's
  // EXACT volume-preserving factors (scaleX · scaleY = 1) instead of the
  // pre-v6 approximation scaleX = 1 − 0.3·squash, which leaked area on
  // every squash beat (at squash −0.35: 1.105 vs the exact 1.538 — a
  // landing that barely widened). squashStretchFactors also clamps the
  // vertical scale to mechanics' sanctioned [0.55, 1.65] envelope; states
  // beyond it were never mechanics-legal. At squash 0 the pair is (1, 1)
  // — the identity — so unsquashed frames are untouched.
  const sqF = squashStretchFactors(1 + (S.squash || 0));
  g.save(); g.translate(hx, hy); g.scale(sqF.scaleX, sqF.scaleY); g.translate(-hx, -hy);
  // ---- appendages on the head (behind the head disc, so the bases tuck
  // under it) — v6 seam b. Fox ears: the Phase 1 spike painter, plus
  // per-ear offsets (earAL/earAR win over earA per side, p2-14 §10.2).
  if (L.ears === 'fox') {
    [-1, 1].forEach((s) => {
      const exx = hx + s * rp * 0.52, eyy = hy - rp * 0.74;
      const ea = (s < 0 ? S.earAL : S.earAR) ?? S.earA;
      g.save(); g.translate(exx, eyy); g.rotate(s * 0.16 + ea);
      g.fillStyle = L.body; g.strokeStyle = INK; g.lineWidth = W.appendage;
      g.beginPath(); g.moveTo(-28, 8); g.lineTo(0, -88); g.lineTo(28, 8); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#F7F1E3'; g.beginPath(); g.moveTo(-14, 2); g.lineTo(0, -52); g.lineTo(14, 2); g.closePath(); g.fill();
      g.restore();
    });
  }
  // Hair: strands rooted along the head's top arc, each hanging on its
  // hairSegs angle (0 = straight down the head's frame — hairSway's
  // convention); two-pass strokes (ink under, colour over) in the tail's
  // idiom. Without the channel the strands hang at rest. The disc covers
  // the roots; the falls frame the face at the sides.
  if (L.hair) {
    const segs = S.hairSegs;
    const n = segs ? segs.length : 6;
    const col = L.hairCol || '#6B4A3A';
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < n; k++) {
      const arcA = n > 1 ? -1.0 + (2.0 * k) / (n - 1) : 0;
      const rx0 = hx + Math.sin(arcA) * rp * 0.98, ry0 = hy - Math.cos(arcA) * rp * 0.95;
      const a = segs ? segs[k] : 0;
      const tx = rx0 + Math.sin(a) * 74, ty = ry0 + Math.cos(a) * 74;
      const cx = rx0 + Math.sin(a) * 36 + Math.cos(arcA) * 7, cy = ry0 + Math.cos(a) * 36;
      g.strokeStyle = pass === 0 ? INK : col; g.lineWidth = pass === 0 ? 17 : 11;
      g.beginPath(); g.moveTo(rx0, ry0); g.quadraticCurveTo(cx, cy, tx, ty); g.stroke();
    }
  }
  if (L.hat === 'bun') { g.fillStyle = L.hatCol || '#6B4A3A'; g.beginPath(); g.arc(hx + 10 + turn * 18, hy - rp - 8 + crownOff, 46, 0, Math.PI * 2); g.fill(); g.strokeStyle = INK; g.lineWidth = LW; g.stroke(); }
  if (L.hairStyle === 'shoulder') {
    const col = L.hairCol || '#211B1A';
    const x0 = hx + turn * 10;
    g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 7;
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.moveTo(x0 + s * rp * 0.55, hy - rp * 0.55);
      g.quadraticCurveTo(x0 + s * (rp + 30), hy + rp * 0.35, x0 + s * (rp + 18), hy + rp * 1.48);
      g.quadraticCurveTo(x0 + s * (rp - 16), hy + rp * 1.56, x0 + s * rp * 0.45, hy + rp * 1.05);
      g.closePath(); g.fill(); g.stroke();
    });
  }
  const head = new Path2D();
  if (contourPts) {
    contourPts.forEach(([x, y], i) => { if (i) head.lineTo(x, y); else head.moveTo(x, y); });
    head.closePath();
  } else {
    head.ellipse(hx, hy, rp, rp * 0.97, 0, 0, Math.PI * 2);
  }
  g.fillStyle = L.head; g.fill(head);
  g.save(); g.clip(head);
  g.fillStyle = shadeOf(L.head, 0.9); g.beginPath(); g.arc(hx + 52 + turn * 30, hy + 44, rp, 0, Math.PI * 2); g.rect(hx - 400, hy - 400, 800, 800); g.fill('evenodd');
  g.restore();
  if (contourPts) {
    // thick–thin ink ring following the NEW contour path (never the old
    // ellipse): width varies w0·(1 + RING_K·cos(θ − RING_THICK)) around it.
    g.fillStyle = INK; g.fill(inkRingPath(contourPts, hx, hy, W.head), 'evenodd');
  } else {
    g.strokeStyle = INK; g.lineWidth = W.head; g.stroke(head);
  }
  drawFace(g, L, S, fx, hy);
  drawHat(g, L, hx + turn * 18, hy + crownOff, rp);
  if (L.hairStyle && L.hairStyle !== 'none') {
    const col = L.hairCol || '#1B1718';
    const hxC = hx + turn * 18;
    const crownY = hy - rp * 0.97 + crownOff;
    if (L.hairStyle === 'crop') {
      g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 0.95, hy - rp * 0.14);
      g.quadraticCurveTo(hxC - rp * 0.88, crownY - 12, hxC + 10, crownY - 6);
      g.quadraticCurveTo(hxC + rp * 0.90, crownY - 8, hxC + rp * 0.95, hy - rp * 0.16);
      g.quadraticCurveTo(hxC + rp * 0.52, crownY + 26, hxC + 6, crownY + 20);
      g.quadraticCurveTo(hxC - rp * 0.48, crownY + 28, hxC - rp * 0.95, hy - rp * 0.14);
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = shadeOf(col, 0.85);
      [-1, 1].forEach((s) => { g.beginPath(); g.ellipse(hxC + s * rp * 0.88, hy - rp * 0.04, 10, 20, s * 0.15, 0, Math.PI * 2); g.fill(); });
    } else if (L.hairStyle === 'shoulder') {
      g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 1.02, hy + rp * 0.06);
      g.quadraticCurveTo(hxC - rp * 0.96, crownY - 22, hxC, crownY - 14);
      g.quadraticCurveTo(hxC + rp * 0.96, crownY - 22, hxC + rp * 1.02, hy + rp * 0.06);
      g.quadraticCurveTo(hxC + rp * 0.58, crownY + 26, hxC + 14, crownY + 34);
      g.lineTo(hxC + 4, crownY + 14);
      g.quadraticCurveTo(hxC - rp * 0.45, crownY + 32, hxC - rp * 1.02, hy + rp * 0.06);
      g.closePath(); g.fill(); g.stroke();
    } else if (L.hairStyle === 'tiedBack') {
      g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 1.00, hy - rp * 0.04);
      g.quadraticCurveTo(hxC - rp * 0.94, crownY - 20, hxC, crownY - 12);
      g.quadraticCurveTo(hxC + rp * 0.94, crownY - 20, hxC + rp * 1.00, hy - rp * 0.04);
      g.quadraticCurveTo(hxC + rp * 0.56, crownY + 22, hxC + 8, crownY + 26);
      g.lineTo(hxC - 2, crownY + 10);
      g.quadraticCurveTo(hxC - rp * 0.52, crownY + 26, hxC - rp * 1.00, hy - rp * 0.04);
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = L.band || shadeOf(L.body, 0.85); g.strokeStyle = INK; g.lineWidth = 4.5;
      g.beginPath(); g.roundRect(hxC - 16, crownY - 18, 52, 14, 7); g.fill(); g.stroke();
    } else if (L.hairStyle === 'messy') {
      g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 0.98, hy - rp * 0.14);
      g.quadraticCurveTo(hxC - rp * 0.92, crownY - 14, hxC - rp * 0.45, crownY - 12);
      g.lineTo(hxC - rp * 0.34, crownY - 36);
      g.lineTo(hxC - rp * 0.08, crownY - 18);
      g.lineTo(hxC + rp * 0.10, crownY - 40);
      g.lineTo(hxC + rp * 0.32, crownY - 16);
      g.lineTo(hxC + rp * 0.56, crownY - 30);
      g.quadraticCurveTo(hxC + rp * 0.90, crownY - 10, hxC + rp * 0.98, hy - rp * 0.16);
      g.quadraticCurveTo(hxC + rp * 0.62, crownY + 28, hxC + rp * 0.34, crownY + 34);
      g.lineTo(hxC + rp * 0.22, crownY + 14);
      g.lineTo(hxC + rp * 0.02, crownY + 38);
      g.lineTo(hxC - rp * 0.16, crownY + 16);
      g.lineTo(hxC - rp * 0.44, crownY + 34);
      g.quadraticCurveTo(hxC - rp * 0.72, crownY + 26, hxC - rp * 0.98, hy - rp * 0.14);
      g.closePath(); g.fill(); g.stroke();
    }
  }
  if (L.hairClipCol) {
    const clipX = hx + turn * 18;
    g.save();
    g.translate(clipX + rp * 0.62, hy - rp * 0.60);
    g.rotate(0.45);
    g.fillStyle = L.hairClipCol;
    g.strokeStyle = INK;
    g.lineWidth = 4.5;
    g.beginPath(); g.roundRect(-20, -8, 40, 16, 7); g.fill(); g.stroke();
    g.fillStyle = '#F5D076';
    g.beginPath(); g.arc(10, 0, 3.2, 0, 7); g.fill();
    g.restore();
  }
  g.restore();
  g.restore();
}

function drawPattern(g: CanvasRenderingContext2D, L: ResolvedLook, bx: number, top: number, bot: number, bw: number) {
  const pc = L.patCol || shadeOf(L.body, 0.7);
  if (L.pattern === 'check') {
    g.strokeStyle = pc; g.globalAlpha = 0.55; g.lineWidth = 6;
    for (let x = bx - 120; x < bx + 120; x += 34) { g.beginPath(); g.moveTo(x, top - 20); g.lineTo(x, bot + 20); g.stroke(); }
    for (let y = top; y < bot + 20; y += 34) { g.beginPath(); g.moveTo(bx - 130, y); g.lineTo(bx + 130, y); g.stroke(); }
    g.lineWidth = 2; g.globalAlpha = 0.5; g.strokeStyle = L.patCol2 || '#B5372E';
    for (let x = bx - 103; x < bx + 120; x += 68) { g.beginPath(); g.moveTo(x, top - 20); g.lineTo(x, bot + 20); g.stroke(); }
    g.globalAlpha = 1;
  } else if (L.pattern === 'stripes') {
    g.fillStyle = pc; for (let x = bx - 130; x < bx + 130; x += 36) g.fillRect(x, top - 20, 14, bot - top + 40);
  } else if (L.pattern === 'overalls') {
    g.fillStyle = L.patCol || '#3E5FA8';
    g.beginPath(); g.roundRect(bx - 62, top + 110, 124, 110, 14); g.fill(); g.fillRect(bx - 130, top + 190, 260, 200);
    g.strokeStyle = shadeOf(g.fillStyle as string, 0.75); g.lineWidth = 4; g.setLineDash([8, 7]); g.strokeRect(bx - 48, top + 124, 96, 80); g.setLineDash([]);
    g.fillStyle = L.patCol || '#3E5FA8'; g.fillRect(bx - 58, top, 16, 120); g.fillRect(bx + 42, top, 16, 120);
    g.fillStyle = '#F1C24B'; [[-50, 118], [50, 118]].forEach(([dx, dy]) => { g.beginPath(); g.arc(bx + dx, top + dy, 8, 0, 7); g.fill(); });
  } else if (L.pattern === 'vest') {
    g.fillStyle = L.patCol || '#3B3346';
    g.beginPath(); g.moveTo(bx - 140, top - 10); g.lineTo(bx - 8, top + 120); g.lineTo(bx - 8, bot + 20); g.lineTo(bx - 140, bot + 20); g.fill();
    g.beginPath(); g.moveTo(bx + 140, top - 10); g.lineTo(bx + 8, top + 120); g.lineTo(bx + 8, bot + 20); g.lineTo(bx + 140, bot + 20); g.fill();
    g.fillStyle = '#E9C46A'; [150, 195, 240].forEach((dy) => { g.beginPath(); g.arc(bx + 26, top + dy, 6, 0, 7); g.fill(); });
  } else if (L.pattern === 'stamps' || L.stamps) {
    const n = L.stamps ?? 6; const spots = [[-50, 70, -0.2], [30, 60, 0.15], [-10, 140, 0.05], [50, 150, -0.12], [-60, 180, 0.18], [10, 215, -0.1], [-30, 100, 0.3], [60, 105, 0.08], [20, 175, 0.25], [-45, 240, -0.05]];
    spots.slice(0, n).forEach(([dx, dy, r], i) => { g.save(); g.translate(bx + dx, top + dy); g.rotate(r); const cols = ['#D8343F', '#3C6FB6', '#2E8A5A', '#E2B33C', '#8C6FC9']; g.fillStyle = '#FFFDF4'; g.strokeStyle = INK; g.lineWidth = 3;
      g.beginPath(); g.rect(-22, -27, 44, 54); g.fill(); g.stroke(); g.fillStyle = cols[i % 5]; g.fillRect(-15, -20, 30, 32); g.fillStyle = '#FFFDF4'; g.font = '900 13px Inter'; g.textAlign = 'center'; g.fillText(i % 2 ? '5¢' : '2¢', 0, 22);
      g.beginPath(); g.arc(0, -6, 8, 0, 7); g.fill(); g.restore(); });
  } else if (L.pattern === 'apron') {
    g.fillStyle = L.patCol || '#F4EFE4'; g.beginPath(); g.roundRect(bx - 70, top + 90, 140, bot - top, 18); g.fill();
    g.strokeStyle = shadeOf(L.patCol || '#F4EFE4', 0.8); g.lineWidth = 4; g.beginPath(); g.roundRect(bx - 40, top + 190, 80, 60, 8); g.stroke();
  }
  if (L.workJacket) {
    const jc = L.jacketCol || '#253954';
    const sc = L.stripeCol || '#F0D54A';
    // Open jacket panels reveal inner shirt and pocket seam inside the torso clip
    g.fillStyle = jc;
    g.beginPath(); g.moveTo(bx - 140, top - 10); g.lineTo(bx - 18, top + 20); g.lineTo(bx - 12, top + 92); g.lineTo(bx - 12, bot + 20); g.lineTo(bx - 140, bot + 20); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(bx + 140, top - 10); g.lineTo(bx + 18, top + 20); g.lineTo(bx + 12, top + 92); g.lineTo(bx + 12, bot + 20); g.lineTo(bx + 140, bot + 20); g.closePath(); g.fill();
    g.fillStyle = shadeOf(jc, 1.15); g.strokeStyle = INK; g.lineWidth = 3.5;
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.moveTo(bx + s * 20, top + 12);
      g.lineTo(bx + s * 46, top + 26);
      g.lineTo(bx + s * 14, top + 86);
      g.closePath();
      g.fill(); g.stroke();
    });
    g.fillStyle = sc;
    g.fillRect(bx - 140, top + 148, 128, 22);
    g.fillRect(bx + 12, top + 148, 128, 22);
    g.fillStyle = 'rgba(255,255,235,0.45)';
    g.fillRect(bx - 140, top + 151, 128, 5);
    g.fillRect(bx + 12, top + 151, 128, 5);
    g.strokeStyle = shadeOf(jc, 0.7); g.lineWidth = 3;
    g.beginPath(); g.moveTo(bx - 12, top + 20); g.lineTo(bx - 12, bot); g.moveTo(bx + 12, top + 20); g.lineTo(bx + 12, bot); g.stroke();
    g.fillStyle = '#E8DFC8'; g.strokeStyle = INK; g.lineWidth = 2.5;
    g.fillRect(bx + 24, top + 106, 36, 10); g.strokeRect(bx + 24, top + 106, 36, 10);
  }
}

function drawNeckwear(g: CanvasRenderingContext2D, L: ResolvedLook, bx: number, top: number) {
  const c = L.neckCol || '#D8343F';
  g.strokeStyle = INK; g.lineWidth = 6;
  if (L.neck === 'bowtie') {
    const y = top + 24, bt = new Path2D();
    bt.moveTo(bx, y); bt.bezierCurveTo(bx - 30, y - 30, bx - 64, y - 26, bx - 62, y); bt.bezierCurveTo(bx - 64, y + 26, bx - 30, y + 30, bx, y);
    bt.bezierCurveTo(bx + 30, y - 30, bx + 64, y - 26, bx + 62, y); bt.bezierCurveTo(bx + 64, y + 26, bx + 30, y + 30, bx, y);
    g.fillStyle = c; g.fill(bt);
    if (L.dots) { g.save(); g.clip(bt); g.fillStyle = '#FFFFFF'; for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) { g.beginPath(); g.arc(bx + i * 18 + (j & 1) * 9, y + j * 15, 4.5, 0, 7); g.fill(); } g.restore(); }
    g.stroke(bt); g.fillStyle = shadeOf(c, 0.75); g.beginPath(); g.roundRect(bx - 13, y - 13, 26, 26, 6); g.fill(); g.stroke();
  } else if (L.neck === 'tie') {
    g.fillStyle = c; g.beginPath(); g.moveTo(bx - 14, top + 10); g.lineTo(bx + 14, top + 10); g.lineTo(bx + 20, top + 140); g.lineTo(bx, top + 170); g.lineTo(bx - 20, top + 140); g.closePath(); g.fill(); g.stroke();
  } else if (L.neck === 'scarf') {
    g.fillStyle = c; g.beginPath(); g.moveTo(bx + 20, top + 20); g.lineTo(bx + 58, top + 130); g.lineTo(bx + 24, top + 138); g.lineTo(bx + 6, top + 26); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(bx - 70, top + 4); g.quadraticCurveTo(bx, top + 44, bx + 70, top + 4); g.lineTo(bx + 66, top + 34); g.quadraticCurveTo(bx, top + 76, bx - 66, top + 34); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = shadeOf(c, 0.75); g.lineWidth = 4; g.beginPath(); g.moveTo(bx - 50, top + 26); g.quadraticCurveTo(bx, top + 56, bx + 50, top + 26); g.stroke();
  } else if (L.neck === 'collar') {
    g.fillStyle = '#FFFFFF';
    [-1, 1].forEach((s) => { g.beginPath(); g.moveTo(bx, top + 18); g.lineTo(bx + s * 56, top + 2); g.lineTo(bx + s * 40, top + 46); g.closePath(); g.fill(); g.stroke(); });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// FACE_TABLE (v7 P3 Seat 11, finding p3-11) — the ONE declarative face table.
//
// Step 1 of the migration extracted the glyph painters (paintEye* /
// paintMouth below) as clean units; step 2 expresses all 19 moods as rows
// in this table. The table REPLACES both former sources of brow/face truth:
// the inline brow dict that lived in drawFace, and the hand-copied
// BROW_TABLE that lived in face.ts — face.ts now DERIVES its BROW_TABLE
// view from these rows (a projection, not a copy), so there is exactly one
// brow/face table in the tree. Step 3 keeps the dynamic channels as
// POST-TABLE layers in their historical order: talk override (mouth),
// browLift/browTilt offsets (brows), gaze pupils (eye), then sweat / tears
// / extras — none of that lives in a row.
//
// A row is pure DATA (branch-ready for the deferred Rust half, board rule):
//   brow       [lift, tilt] — tilt is the UNSIGNED per-side value; the
//              painter applies tilt·s per side (tilt > 0 = inner end lower).
//   browSide   per-side REPLACEMENTS as [lift, SIGNED tilt] for the
//              asymmetric moods (the signed tilt is the exact value the
//              pre-table painter assigned for that side).
//   browNote   the authoring note face.ts's BROW_TABLE view carries.
//   eye        glyph kind; 'wide' rows carry pupilR (+ sparkle for awe);
//              'pupil' rows may carry lid (heavy-lid offset; absent = no
//              lid), glint (white catch-light), pupilScaleY (deadpan 0.8)
//              and slitLeft (suspicious: viewer's-left pupil slit 0.55).
//   mouth      glyph kind for paintMouth (the talk override and the shock
//              row's talk-continuous height stay in the dispatch, below).
//   blush / forceSweat / forceTears — mood-forced layers: the mood alone
//              paints blush cheeks / the sweat drop / the tear ellipses
//              even when the matching extra/state channel is absent.
// Every value below is transcribed from the pre-migration painter; the
// proof is Seat 1's matrix (tests/face-table, 2,152 cells byte-identical).
// ═══════════════════════════════════════════════════════════════════════════
export type EyeKind = 'arc' | 'spiral' | 'wide' | 'pupil';
export type MouthKind = 'shockOpen' | 'laugh' | 'smile' | 'smirk' | 'worriedWaver' | 'angryFrown' | 'sadFrown' | 'flat' | 'determinedLine' | 'embarrassedWaver' | 'aweOpen' | 'suspiciousSlope' | 'puzzledSlope' | 'relievedSmile' | 'neutralCurve';

export interface FaceRow {
  brow: [number, number];
  browSide?: { left?: [number, number]; right?: [number, number] };
  browNote?: string;
  eye: EyeKind;
  pupilR?: number;
  sparkle?: boolean;
  lid?: number;
  glint?: boolean;
  pupilScaleY?: number;
  slitLeft?: boolean;
  mouth: MouthKind;
  blush?: boolean;
  forceSweat?: boolean;
  forceTears?: boolean;
}

export const FACE_TABLE: Record<Mood, FaceRow> = {
  neutral: { brow: [4, 0], eye: 'pupil', mouth: 'neutralCurve' },
  smug: { brow: [-8, 10], browSide: { right: [16, -4] }, browNote: 'asymmetric in the renderer: one brow lifts to 16/−4', eye: 'pupil', lid: 0, mouth: 'smirk' },
  happy: { brow: [8, 0], eye: 'arc', mouth: 'smile' },
  laugh: { brow: [10, 0], eye: 'arc', mouth: 'laugh', blush: true },
  shock: { brow: [24, 0], eye: 'wide', pupilR: 7, mouth: 'shockOpen' },
  worried: { brow: [10, -16], eye: 'pupil', glint: true, mouth: 'worriedWaver', forceSweat: true },
  angry: { brow: [-10, 22], eye: 'pupil', mouth: 'angryFrown' },
  sad: { brow: [8, -18], eye: 'pupil', glint: true, mouth: 'sadFrown', forceTears: true },
  sly: { brow: [-6, 12], browSide: { right: [16, -4] }, browNote: 'asymmetric in the renderer: one brow lifts to 16/−4', eye: 'pupil', lid: 0, mouth: 'smirk' },
  proud: { brow: [6, 4], eye: 'pupil', lid: 0, mouth: 'smile', blush: true },
  tired: { brow: [-2, 0], eye: 'pupil', lid: 6, mouth: 'flat' },
  dizzy: { brow: [14, 0], browNote: 'the spiral eyes are the read — the brow barely registers', eye: 'spiral', mouth: 'flat' },
  determined: { brow: [-4, 16], eye: 'pupil', lid: 0, mouth: 'determinedLine' },
  embarrassed: { brow: [12, -10], eye: 'pupil', mouth: 'embarrassedWaver', blush: true },
  awe: { brow: [26, 0], eye: 'wide', pupilR: 9, sparkle: true, mouth: 'aweOpen' },
  suspicious: { brow: [-2, 6], browSide: { left: [18, -6] }, browNote: 'asymmetric in the renderer: one brow lifts to 18/−6, and one eye is drawn as a slit', eye: 'pupil', slitLeft: true, mouth: 'suspiciousSlope' },
  relieved: { brow: [14, -4], eye: 'arc', mouth: 'relievedSmile' },
  puzzled: { brow: [6, 4], browSide: { left: [16, -2], right: [-2, 8] }, browNote: 'fully asymmetric in the renderer: brows at 16/−2 and −2/8 per side', eye: 'pupil', mouth: 'puzzledSlope' },
  deadpan: { brow: [2, 0], browNote: 'near-flat by design — emphasis reads through the accent, not the brow', eye: 'pupil', lid: 8, pupilScaleY: 0.8, mouth: 'flat' },
};

// ── eye glyph painters (extracted units; each paints ONE eye glyph) ───────
function paintEyeArc(g: CanvasRenderingContext2D, x: number, y: number) {
  g.lineWidth = 10; g.beginPath(); g.arc(x, y + 10, 20, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
}
function paintEyeSpiral(g: CanvasRenderingContext2D, x: number, y: number, side: number) {
  g.lineWidth = 6; g.beginPath(); for (let a = 0; a < 12; a += 0.3) { const rr = a * 1.6; g.lineTo(x + Math.cos(a * side) * rr, y + Math.sin(a * side) * rr); } g.stroke();
}
function paintEyeWide(g: CanvasRenderingContext2D, x: number, y: number, lx: number, ly: number, row: FaceRow, L?: ResolvedLook) {
  g.fillStyle = '#FFFFFF'; g.lineWidth = 6; g.beginPath(); g.ellipse(x, y, 26, 30, 0, 0, 7); g.fill(); g.stroke();
  if (L?.eyeCol) {
    g.fillStyle = L.eyeCol; g.beginPath(); g.arc(x + lx * 8, y + ly * 8, (row.pupilR ?? 7) + 2, 0, 7); g.fill();
    g.fillStyle = INK; g.beginPath(); g.arc(x + lx * 8, y + ly * 8, Math.max(4, (row.pupilR ?? 7) - 2), 0, 7); g.fill();
  } else {
    g.fillStyle = INK; g.beginPath(); g.arc(x + lx * 8, y + ly * 8, row.pupilR ?? 7, 0, 7); g.fill();
  }
  if (row.sparkle) { g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(x + lx * 8 - 3, y + ly * 8 - 3, 3, 0, 7); g.fill(); }
}
function paintEyeClosed(g: CanvasRenderingContext2D, x: number, y: number) {
  g.lineWidth = 8; g.beginPath(); g.moveTo(x - 14, y + 4); g.quadraticCurveTo(x, y + 10, x + 14, y + 4); g.stroke();
}
function paintEyePupil(g: CanvasRenderingContext2D, x: number, y: number, S: ResolvedState, side: number, L: ResolvedLook, row: FaceRow) {
  const [lx, ly] = S.look; const bl = S.blink || 0;
  // pupil (suspicious: the viewer's-left eye is narrowed to a slit)
  const px = x + lx * 9, py = y + ly * 8;
  const ry = 17 * (1 - bl * 0.6) * (row.slitLeft && side < 0 ? 0.55 : 1) * (row.pupilScaleY ?? 1);
  if (L.eyeStyle === 'large' || L.eyeStyle === 'expressive') {
    const large = L.eyeStyle === 'large';
    const ew = large ? 22 : 19;
    const eh = (large ? 25 : 21) * (1 - bl * 0.65) * (row.slitLeft && side < 0 ? 0.55 : 1);
    g.fillStyle = '#FFFFFF'; g.strokeStyle = INK; g.lineWidth = 4.5;
    g.beginPath(); g.ellipse(x, y, ew, eh, 0, 0, 7); g.fill(); g.stroke();
    const ir = large ? 14 : 12;
    const irY = Math.min(eh - 2, ir * (1 - bl * 0.55));
    g.fillStyle = L.eyeCol || '#4B2E1E';
    g.beginPath(); g.ellipse(px, py, ir, irY, 0, 0, 7); g.fill();
    g.fillStyle = INK;
    g.beginPath(); g.ellipse(px, py, ir * 0.56, irY * 0.58, 0, 0, 7); g.fill();
    g.fillStyle = '#FFFFFF';
    g.beginPath(); g.arc(px - 4, py - 4, large ? 4.2 : 3.2, 0, 7); g.fill();
  } else if (L.eyeCol) {
    g.fillStyle = L.eyeCol;
    g.beginPath(); g.ellipse(px, py, 14, ry, 0, 0, 7); g.fill();
    g.fillStyle = INK;
    g.beginPath(); g.ellipse(px, py, 8, ry * 0.62, 0, 0, 7); g.fill();
  } else {
    g.beginPath(); g.ellipse(px, py, 13, ry, 0, 0, 7); g.fill();
  }
  if (row.lid !== undefined) {           // heavy lid over the top half
    const lid = row.lid;
    g.fillStyle = L.head; g.fillRect(x - 24, y - 28, 48, 26 + lid);
    g.lineWidth = 7; g.beginPath(); g.moveTo(x - 20, y - 2 + lid); g.lineTo(x + 20, y - 2 + lid); g.stroke();
  }
  if (row.glint) { g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(px - 3, py - 5, 3.5, 0, 7); g.fill(); }
}

function eye(g: CanvasRenderingContext2D, x: number, y: number, S: ResolvedState, side: number, L: ResolvedLook, row: FaceRow) {
  const [lx, ly] = S.look; const bl = S.blink || 0;
  g.fillStyle = INK; g.strokeStyle = INK;
  // The table's glyph kinds return BEFORE the blink branch — that order is
  // what makes blink (and gaze) inert for the arc/spiral/wide moods, a
  // measured fact Seat 1's suite §C pins. (Two pre-table branches were dead
  // by construction — `proud && side > 0 && false`, `angry && false` — and
  // are not carried into the table; they painted nothing.)
  if (row.eye === 'arc') { paintEyeArc(g, x, y); return; }
  if (row.eye === 'spiral') { paintEyeSpiral(g, x, y, side); return; }
  if (row.eye === 'wide') { paintEyeWide(g, x, y, lx, ly, row, L.eyeCol || L.eyeStyle ? L : undefined); return; }
  if (bl > 0.6) { paintEyeClosed(g, x, y); return; }
  paintEyePupil(g, x, y, S, side, L, row);
}

// ── mouth glyph painters (extracted units; each paints ONE mouth glyph) ───
function paintOpenMouth(g: CanvasRenderingContext2D, fx: number, my: number, w: number, h: number, tongue = true) {
  g.beginPath(); g.ellipse(fx, my + h * 0.3, w, Math.max(4, h), 0, 0, 7); g.fillStyle = '#3A1A2A'; g.fill(); g.stroke();
  if (tongue && h > 12) { g.save(); g.clip(); g.fillStyle = '#E2697A'; g.beginPath(); g.ellipse(fx, my + h * 1.1, w * 0.7, h * 0.6, 0, 0, 7); g.fill(); g.restore(); }
}
function paintMouth(g: CanvasRenderingContext2D, kind: MouthKind, fx: number, my: number, t: number) {
  switch (kind) {
    case 'shockOpen': paintOpenMouth(g, fx, my, 16, 20 + t * 6); return;
    case 'laugh': { g.beginPath(); g.moveTo(fx - 40, my - 6); g.quadraticCurveTo(fx, my - 2, fx + 40, my - 6); g.quadraticCurveTo(fx + 34, my + 52, fx, my + 52); g.quadraticCurveTo(fx - 34, my + 52, fx - 40, my - 6); g.closePath(); g.fillStyle = '#3A1A2A'; g.fill(); g.save(); g.clip(); g.fillStyle = '#E2697A'; g.beginPath(); g.ellipse(fx, my + 50, 24, 18, 0, 0, 7); g.fill(); g.fillStyle = '#FFFFFF'; g.fillRect(fx - 40, my - 10, 80, 12); g.restore(); g.stroke(); return; }
    case 'smile': { g.beginPath(); g.moveTo(fx - 28, my); g.quadraticCurveTo(fx, my + 26, fx + 28, my); g.stroke(); return; }
    case 'smirk': { g.beginPath(); g.moveTo(fx - 22, my + 6); g.quadraticCurveTo(fx + 4, my + 16, fx + 24, my - 4); g.stroke(); return; }
    case 'worriedWaver': { g.beginPath(); g.moveTo(fx - 26, my + 8); g.bezierCurveTo(fx - 12, my - 4, fx + 8, my + 14, fx + 26, my + 2); g.stroke(); return; }
    case 'angryFrown': { g.beginPath(); g.moveTo(fx - 30, my + 12); g.quadraticCurveTo(fx, my - 8, fx + 30, my + 12); g.stroke(); g.lineWidth = 5; g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(fx - 24, my - 2, 48, 14, 6); g.fill(); g.stroke(); return; }
    case 'sadFrown': { g.beginPath(); g.moveTo(fx - 24, my + 12); g.quadraticCurveTo(fx, my - 4, fx + 24, my + 12); g.stroke(); return; }
    case 'flat': { g.beginPath(); g.moveTo(fx - 18, my + 6); g.lineTo(fx + 18, my + 6); g.stroke(); return; }
    case 'determinedLine': { g.beginPath(); g.moveTo(fx - 24, my + 5); g.lineTo(fx + 24, my + 1); g.stroke(); return; }
    case 'embarrassedWaver': { g.beginPath(); g.moveTo(fx - 17, my + 4); g.quadraticCurveTo(fx - 8, my - 2, fx, my + 4); g.quadraticCurveTo(fx + 8, my + 10, fx + 17, my + 4); g.stroke(); return; }
    case 'aweOpen': paintOpenMouth(g, fx, my, 11, 13, false); return;
    case 'suspiciousSlope': { g.beginPath(); g.moveTo(fx - 22, my); g.quadraticCurveTo(fx, my + 2, fx + 24, my + 9); g.stroke(); return; }
    case 'puzzledSlope': { g.beginPath(); g.moveTo(fx - 16, my + 5); g.quadraticCurveTo(fx, my + 1, fx + 16, my - 1); g.stroke(); return; }
    case 'relievedSmile': { g.beginPath(); g.moveTo(fx - 20, my); g.quadraticCurveTo(fx, my + 18, fx + 20, my); g.stroke(); g.fillStyle = '#3A1A2A'; g.beginPath(); g.ellipse(fx, my + 16, 5, 3, 0, 0, 7); g.fill(); return; }
    case 'neutralCurve': { g.beginPath(); g.moveTo(fx - 20, my + 2); g.quadraticCurveTo(fx, my + 14, fx + 20, my + 2); g.stroke(); return; }
  }
}

// fx = the FEATURE centre x (head centre + headTurn*30, passed by drawHeadPart); every feature
// below is drawn around fx while the head outline/shading stay centred on the head centre.
// Eye spacing compresses with |headTurn| and the features slide down the face with camPitch —
// both are exact no-ops (ex 46, ey hy+4) at headTurn 0 / camPitch 0.
function drawFace(g: CanvasRenderingContext2D, L: ResolvedLook, S: ResolvedState, fx: number, hy: number) {
  const m = S.mood, ex = 46 * (1 - 0.18 * Math.abs(S.headTurn || 0)), ey = hy + 4 + (S.camPitch || 0) * 8;
  // The mood's FACE_TABLE row (v7 P3 Seat 11). An out-of-union mood falls
  // back to the neutral row — the pre-table painter's own fallback
  // (brow `|| [4, 0]`, pupil eye, final-else mouth).
  const row = FACE_TABLE[m] ?? FACE_TABLE.neutral;
  // eyebrows — the row's base brow, its per-side replacement where the row
  // carries one, then the POST-TABLE brow channels.
  g.strokeStyle = INK; g.lineWidth = 12;
  [-1, 1].forEach((s) => {
    const sideRow = s < 0 ? row.browSide?.left : row.browSide?.right;
    let lift = sideRow ? sideRow[0] : row.brow[0], tilt = sideRow ? sideRow[1] : row.brow[1] * s;           // tilt > 0: inner end lower (angry)
    // v6 brow channels (Agent 07 seam c): offsets ride AFTER the mood's own
    // brow (incl. its per-side overrides), so asymmetry survives and the
    // offset is mood-independent — at 0/0 this is the pre-v6 arithmetic.
    lift += S.browLift; tilt += S.browTilt * s;
    const y = ey - 44 - lift;
    g.beginPath(); g.moveTo(fx + s * (ex - 26), y + tilt * 0.5); g.quadraticCurveTo(fx + s * ex, y - 7, fx + s * (ex + 26), y - tilt * 0.5);
    g.stroke();
  });
  eye(g, fx - ex, ey, S, -1, L, row); eye(g, fx + ex, ey, S, 1, L, row);
  if (L.softTired && (S.mood === 'tired' || S.mood === 'sad' || S.mood === 'worried')) {
    g.strokeStyle = 'rgba(145,105,88,0.28)'; g.lineWidth = 2.6;
    [-1, 1].forEach((s) => { g.beginPath(); g.arc(fx + s * ex, ey + 14, 16, 0.35, Math.PI - 0.35); g.stroke(); });
  }
  if (L.extra.includes('glasses')) { g.strokeStyle = INK; g.lineWidth = 5; [-1, 1].forEach((s) => { g.beginPath(); g.arc(fx + s * ex, ey, 30, 0, 7); g.stroke(); }); g.beginPath(); g.moveTo(fx - 16, ey - 4); g.lineTo(fx + 16, ey - 4); g.stroke(); }
  if (L.extra.includes('monocle')) { g.strokeStyle = '#C9A13B'; g.lineWidth = 5; g.beginPath(); g.arc(fx + ex, ey, 30, 0, 7); g.stroke(); g.beginPath(); g.moveTo(fx + ex + 22, ey + 22); g.quadraticCurveTo(fx + ex + 40, ey + 90, fx + ex + 10, ey + 140); g.stroke(); }
  if (L.extra.includes('blush') || row.blush) { g.fillStyle = 'rgba(240,120,130,0.35)'; [-1, 1].forEach((s) => { g.beginPath(); g.ellipse(fx + s * 78, ey + 40, 22, 12, 0, 0, 7); g.fill(); }); }
  if (L.extra.includes('freckles')) { g.fillStyle = '#C98A64'; [-1, 1].forEach((s) => [[0, 0], [12, 8], [-10, 10]].forEach(([dx, dy]) => { g.beginPath(); g.arc(fx + s * (74 + dx), ey + 36 + dy, 3.5, 0, 7); g.fill(); })); }
  // mouth — dispatch order is the pre-table order, preserved exactly:
  // shock's own talk-continuous open mouth first, laugh's fixed mouth
  // second (talk-inert), then the POST-TABLE talk override, then the
  // row's mouth glyph.
  if (L.stubble) {
    g.fillStyle = 'rgba(34, 30, 42, 0.34)';
    [
      [-58, 72], [-44, 86], [-28, 96], [-12, 102], [12, 102], [28, 96], [44, 86], [58, 72],
      [-48, 66], [-32, 78], [-18, 88], [0, 94], [18, 88], [32, 78], [48, 66],
      [-36, 94], [0, 104], [36, 94],
    ].forEach(([dx, dy]) => { g.beginPath(); g.arc(fx + dx, ey + dy, 2.1, 0, 7); g.fill(); });
  }
  const my = ey + 62, t = S.talk || 0;
  g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 8;
  if (row.mouth === 'shockOpen') paintMouth(g, row.mouth, fx, my, t);
  else if (row.mouth === 'laugh') paintMouth(g, row.mouth, fx, my, t);
  else if (t > 0.05) paintOpenMouth(g, fx, my, 14 + t * 10, 6 + t * 18);
  else paintMouth(g, row.mouth, fx, my, t);
  if (L.extra.includes('mustache')) {
    g.fillStyle = L.mustacheCol || '#3A2A22'; g.strokeStyle = INK; g.lineWidth = 4;
    g.beginPath(); g.moveTo(fx, my - 18); g.bezierCurveTo(fx - 20, my - 32, fx - 60, my - 22, fx - 64, my - 2); g.bezierCurveTo(fx - 44, my - 8, fx - 20, my - 4, fx, my - 10);
    g.bezierCurveTo(fx + 20, my - 4, fx + 44, my - 8, fx + 64, my - 2); g.bezierCurveTo(fx + 60, my - 22, fx + 20, my - 32, fx, my - 18); g.fill(); g.stroke();
  }
  if (L.extra.includes('pencil')) { g.save(); g.translate(fx + 132, hy - 50); g.rotate(-0.5); g.fillStyle = '#F2C230'; g.fillRect(-8, -60, 16, 120); g.fillStyle = '#E58A9A'; g.fillRect(-8, -70, 16, 14); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(-8, -70, 16, 130); g.restore(); }
  if (S.sweat || row.forceSweat) { const k = S.sweat ?? 1; g.globalAlpha = Math.min(1, k); g.fillStyle = '#8FD3F4'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); const sx = fx + 104, sy = hy - 70; g.moveTo(sx, sy - 26); g.quadraticCurveTo(sx + 18, sy, sx, sy + 12); g.quadraticCurveTo(sx - 18, sy, sx, sy - 26); g.fill(); g.stroke(); g.globalAlpha = 1; }
  if (typeof S.tears === 'number' && S.tears > 0 && S.tears < 1) {
    const tearLevel = S.tears;
    g.save();
    [-1, 1].forEach((s) => {
      const rimA = Math.min(0.72, tearLevel * 1.4);
      g.fillStyle = `rgba(143, 211, 244, ${rimA.toFixed(3)})`;
      g.beginPath();
      g.ellipse(fx + s * ex, ey + 20, 14, 3 + Math.min(1, tearLevel * 2) * 3, 0, 0, Math.PI);
      g.fill();
      if (tearLevel > 0.22) {
        const dropP = Math.min(1, (tearLevel - 0.22) / 0.78);
        const dropY = ey + 26 + dropP * 26;
        const dropR = 3.5 + dropP * 4;
        g.globalAlpha = Math.min(0.92, dropP * 1.25);
        g.fillStyle = '#8FD3F4';
        g.beginPath();
        g.ellipse(fx + s * (ex + 7), dropY, dropR, dropR * 1.85, 0, 0, 7);
        g.fill();
      }
    });
    g.restore();
  } else if (S.tears !== 0 && S.tears !== false && (S.tears || row.forceTears)) {
    g.fillStyle = '#8FD3F4'; [-1, 1].forEach((s) => { g.beginPath(); g.ellipse(fx + s * (ex + 6), ey + 40, 7, 14, 0, 0, 7); g.fill(); });
  }
}

function drawHat(g: CanvasRenderingContext2D, L: ResolvedLook, hx: number, hy: number, r: number) {
  const c = L.hatCol || '#7A5236', top = hy - r * 0.97;
  g.strokeStyle = INK; g.lineWidth = LW; g.fillStyle = c;
  const band = (y: number, w: number, col: string) => { g.fillStyle = col; g.fillRect(hx - w, y - 12, w * 2, 24); g.strokeRect(hx - w, y - 12, w * 2, 24); };
  if (L.hat === 'cap') {                                  // newsboy cap
    g.beginPath(); g.ellipse(hx + 6, top + 34, r * 0.98, 62, -0.05, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = shadeOf(c, 0.75); g.beginPath(); g.ellipse(hx - 24, top + 40, r * 0.78, 22, 0.05, 0, Math.PI); g.fill(); g.stroke();
    g.fillStyle = shadeOf(c, 1.15); g.beginPath(); g.arc(hx + 6, top - 26, 12, 0, 7); g.fill(); g.stroke();
  } else if (L.hat === 'bowler') {
    g.beginPath(); g.ellipse(hx, top + 26, r * 1.02, 22, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(hx, top + 14, r * 0.66, 80, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    band(top + 4, r * 0.64, L.band || shadeOf(c, 0.6));
  } else if (L.hat === 'boater') {
    g.fillStyle = c; g.beginPath(); g.ellipse(hx, top + 30, r * 1.3, 26, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(hx - r * 0.66, top - 46, r * 1.32, 76, [16, 16, 4, 4]); g.fill(); g.stroke();
    band(top + 8, r * 0.66, L.band || '#3C6FB6');
    g.strokeStyle = shadeOf(c, 0.82); g.lineWidth = 3; for (let x = -r * 0.6; x < r * 0.6; x += 16) { g.beginPath(); g.moveTo(hx + x, top - 40); g.lineTo(hx + x + 6, top - 6); g.stroke(); }
  } else if (L.hat === 'beanie') {
    g.beginPath(); g.ellipse(hx, top + 50, r * 0.95, 96, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = shadeOf(c, 0.8); g.beginPath(); g.roundRect(hx - r * 0.98, top + 30, r * 1.96, 40, 18); g.fill(); g.stroke();
    g.fillStyle = L.band || '#F4EFE4'; g.beginPath(); g.arc(hx, top - 52, 22, 0, 7); g.fill(); g.stroke();
  } else if (L.hat === 'visor') {
    g.fillStyle = 'rgba(70,190,120,0.85)'; g.beginPath(); g.moveTo(hx - r * 1.0, top + 70); g.quadraticCurveTo(hx, top + 10, hx + r * 1.0, top + 70); g.lineTo(hx + r * 1.15, top + 98); g.quadraticCurveTo(hx, top + 54, hx - r * 1.15, top + 98); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = c; g.beginPath(); g.moveTo(hx - r * 0.96, top + 64); g.quadraticCurveTo(hx, top + 4, hx + r * 0.96, top + 64); g.lineTo(hx + r * 0.9, top + 80); g.quadraticCurveTo(hx, top + 24, hx - r * 0.9, top + 80); g.closePath(); g.fill(); g.stroke();
  } else if (L.hat === 'tophat') {
    g.beginPath(); g.ellipse(hx, top + 24, r * 1.0, 20, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(hx - r * 0.6, top - 140, r * 1.2, 164, 8); g.fill(); g.stroke();
    band(top - 4, r * 0.6, L.band || '#B5372E');
  } else if (L.hat === 'bow') {
    const fx = hx + r * 0.5, fy = top + 26, c2 = L.hatCol || '#D8343F'; g.fillStyle = c2; g.lineWidth = 6;
    [-1, 1].forEach((s2) => { g.beginPath(); g.moveTo(fx, fy); g.bezierCurveTo(fx + s2 * 30, fy - 46, fx + s2 * 66, fy - 30, fx + s2 * 60, fy); g.bezierCurveTo(fx + s2 * 66, fy + 30, fx + s2 * 30, fy + 40, fx, fy); g.fill(); g.stroke(); });
    g.beginPath(); g.arc(fx, fy, 15, 0, 7); g.fill(); g.stroke();
    if (!L.hairStyle || L.hairStyle === 'none') {
      g.fillStyle = L.hairCol || '#6B4A3A'; [-1, 1].forEach((s2) => { g.beginPath(); g.ellipse(hx + s2 * (r + 4), hy + 10, 22, 50, s2 * -0.2, 0, 7); g.fill(); g.stroke(); });
    }
  } else if (L.hat === 'mailcap') {
    g.fillStyle = c; g.beginPath(); g.roundRect(hx - r * 0.72, top - 40, r * 1.44, 70, [20, 20, 4, 4]); g.fill(); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.ellipse(hx - 10, top + 34, r * 0.82, 18, 0.04, 0, Math.PI); g.fill();
    g.fillStyle = '#E2B33C'; g.beginPath(); g.arc(hx, top - 6, 13, 0, 7); g.fill(); g.lineWidth = 4; g.stroke();
  } else if (L.hat === 'flower') {
    const fx = hx + r * 0.62, fy = top + 40;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.fillStyle = L.hatCol || '#F29BB5'; g.beginPath(); g.arc(fx + Math.cos(a) * 18, fy + Math.sin(a) * 18, 14, 0, 7); g.fill(); g.lineWidth = 4; g.stroke(); }
    g.fillStyle = '#F6C945'; g.beginPath(); g.arc(fx, fy, 11, 0, 7); g.fill(); g.stroke();
  }
}

// ---------- props held in a hand: (g, x, y, angle, side) ----------
export const PROPS: PropsMap = {
  parcels: (g, x, y) => { [[0, 0, 150, 90], [10, -88, 120, 80], [-6, -160, 96, 64]].forEach(([dx, dy, w, h], i) => { g.fillStyle = ['#C8935A', '#B9844E', '#D3A26A'][i]; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.rect(x - w / 2 + dx - 40, y - h + dy, w, h); g.fill(); g.stroke(); g.fillStyle = '#E9D7A5'; g.fillRect(x + dx - 46, y - h + dy, 12, h); g.fillStyle = '#D8343F'; g.fillRect(x + dx + w / 2 - 70, y - h + dy + 10, 18, 22); }); },
  book: (title = 'RULES', open = 0) => (g, x, y) => { g.save(); g.translate(x, y - 70); g.strokeStyle = INK; g.lineWidth = 6;
    if (open > 0.5) { g.fillStyle = '#F4EFE4'; g.beginPath(); g.rect(-110, -70, 110, 140); g.rect(0, -70, 110, 140); g.fill(); g.stroke(); g.fillStyle = '#9B958A'; for (let i = 0; i < 6; i++) { g.fillRect(-96, -50 + i * 20, 82, 6); g.fillRect(14, -50 + i * 20, 82, 6); } }
    else { g.fillStyle = '#8A2E2E'; g.beginPath(); g.roundRect(-80, -100, 160, 200, 8); g.fill(); g.stroke(); g.fillStyle = '#E2B33C'; g.font = '900 30px Inter'; g.textAlign = 'center'; g.fillText(title, 0, -20); g.fillRect(-50, 10, 100, 6); }
    g.restore(); },
  ticket: (g, x, y) => { g.save(); g.translate(x + 10, y - 40); g.rotate(-0.2); g.fillStyle = '#F2D37A'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.roundRect(-70, -40, 140, 80, 6); g.fill(); g.stroke(); g.fillStyle = INK; g.font = '900 24px Inter'; g.textAlign = 'center'; g.fillText('TICKET', 0, -4); g.font = '900 30px Inter'; g.fillStyle = '#B5372E'; g.fillText('$$$', 0, 30); g.restore(); },
  purse: (g, x, y) => { g.fillStyle = '#7A5236'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.ellipse(x, y - 30, 44, 34, 0, 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#C9A13B'; g.beginPath(); g.moveTo(x - 30, y - 56); g.lineTo(x + 30, y - 56); g.stroke(); g.fillStyle = '#C9C2B5'; g.beginPath(); g.arc(x + 30, y - 6, 4, 0, 7); g.fill(); },
  letters: (g, x, y) => { for (let i = 0; i < 3; i++) { g.save(); g.translate(x - 10 + i * 10, y - 40 - i * 8); g.rotate(-0.3 + i * 0.2); g.fillStyle = i === 1 ? '#F2E6CF' : '#FFFDF4'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.rect(-50, -30, 100, 60); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-50, -30); g.lineTo(0, 6); g.lineTo(50, -30); g.stroke(); g.fillStyle = '#D8343F'; g.fillRect(28, -24, 14, 16); g.restore(); } },
  rubberStamp: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 5; g.fillStyle = '#7A5236'; g.beginPath(); g.roundRect(x - 14, y - 90, 28, 60, 8); g.fill(); g.stroke(); g.fillStyle = '#B5372E'; g.beginPath(); g.roundRect(x - 40, y - 34, 80, 28, 4); g.fill(); g.stroke(); g.fillStyle = '#7A5236'; g.beginPath(); g.arc(x, y - 100, 20, 0, 7); g.fill(); g.stroke(); },
  stamp: (g, x, y) => { g.save(); g.translate(x, y - 40); g.fillStyle = '#FFFDF4'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.rect(-24, -30, 48, 60); g.fill(); g.stroke(); g.fillStyle = '#D8343F'; g.fillRect(-16, -22, 32, 36); g.restore(); },
  cash: (n = 1) => (g, x, y) => { for (let i = 0; i < n; i++) bill(g, x - 30, y - 34 - i * 12, 0.06 * (i % 2 ? -1 : 1)); },
  bill: (g, x, y) => bill(g, x - 10, y - 50, -0.5),
  stack: (g, x, y) => { for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#7FBF7A' : '#8FD08A'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.roundRect(x - 60, y - 40 - i * 16, 120, 18, 4); g.fill(); g.stroke(); } g.fillStyle = '#E9D7A5'; g.fillRect(x - 12, y - 120, 24, 82); g.strokeRect(x - 12, y - 120, 24, 82); },
  paper: (text = 'NEWS') => (g, x, y) => { g.save(); g.translate(x, y - 70); g.rotate(-0.08); g.fillStyle = '#F2EDE0'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.rect(-70, -90, 140, 180); g.fill(); g.stroke(); g.fillStyle = INK; g.font = '900 30px Inter'; g.textAlign = 'center'; g.fillText(text, 0, -50); g.fillStyle = '#9B958A'; for (let i = 0; i < 6; i++) g.fillRect(-56, -26 + i * 18, i === 2 ? 60 : 112, 7); g.restore(); },
  mirror: (g, x, y) => { g.strokeStyle = '#B8862F'; g.lineWidth = 12; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 60); g.stroke(); g.fillStyle = '#E6B850'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.arc(x, y - 110, 54, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#BFE6F5'; g.beginPath(); g.arc(x, y - 110, 40, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(x - 14, y - 124, 9, 18, 0.6, 0, 7); g.fill(); },
  cup: (g, x, y) => { g.fillStyle = '#F4EFE4'; g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.roundRect(x - 30, y - 70, 60, 70, [4, 4, 14, 14]); g.fill(); g.stroke(); g.beginPath(); g.arc(x + 34, y - 36, 16, -1.4, 1.4); g.stroke(); g.fillStyle = '#7A4A2A'; g.fillRect(x - 24, y - 64, 48, 10); },
  key: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 5; g.fillStyle = '#E6B850'; g.beginPath(); g.arc(x, y - 60, 22, 0, 7); g.fill(); g.stroke(); g.fillRect(x - 5, y - 40, 10, 50); g.strokeRect(x - 5, y - 40, 10, 50); },
  sign: (text = 'SALE', col = '#F2EDE0') => (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#9A6A43'; g.fillRect(x - 6, y - 150, 12, 160); g.strokeRect(x - 6, y - 150, 12, 160); g.fillStyle = col; g.beginPath(); g.roundRect(x - 100, y - 250, 200, 110, 10); g.fill(); g.stroke(); g.fillStyle = INK; g.font = '900 44px Inter'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y - 194); },
  // ---------- v5 props (additive) — reach = farthest painted point from the grip (0,0), measured from the draw code; contract: ≤190 ----------
  axe: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#9A6A43'; g.beginPath(); g.roundRect(x - 8, y - 135, 16, 150, 7); g.fill(); g.stroke(); g.fillStyle = '#C9CDD4'; g.beginPath(); g.moveTo(x + 4, y - 138); g.lineTo(x + 18, y - 95); g.lineTo(x + 2, y - 88); g.quadraticCurveTo(x - 30, y - 104, x - 45, y - 150); g.quadraticCurveTo(x - 22, y - 140, x + 4, y - 138); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#8A8D91'; g.fillRect(x - 4, y - 140, 12, 46); },
  hammer: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#9A6A43'; g.beginPath(); g.roundRect(x - 7, y - 100, 14, 120, 6); g.fill(); g.stroke(); g.fillStyle = '#B9BEC7'; g.beginPath(); g.roundRect(x - 52, y - 128, 104, 32, 6); g.fill(); g.stroke(); g.fillStyle = '#8A8D91'; g.fillRect(x - 52, y - 118, 14, 12); g.fillRect(x + 38, y - 118, 14, 12); },
  wrench: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#B9BEC7'; g.beginPath(); g.roundRect(x - 9, y - 95, 18, 113, 8); g.fill(); g.stroke(); g.beginPath(); g.arc(x, y - 104, 19, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(x, y - 104); g.lineTo(x + 20, y - 122); g.lineTo(x + 22, y - 96); g.closePath(); g.fill(); },
  shovel: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#9A6A43'; g.fillRect(x - 7, y - 140, 14, 200); g.strokeRect(x - 7, y - 140, 14, 200); g.lineWidth = 7; g.beginPath(); g.roundRect(x - 20, y - 168, 40, 34, 10); g.stroke(); g.fillStyle = '#8A8D91'; g.beginPath(); g.moveTo(x - 13, y + 52); g.lineTo(x + 13, y + 52); g.lineTo(x + 26, y + 128); g.quadraticCurveTo(x + 24, y + 168, x, y + 186); g.quadraticCurveTo(x - 24, y + 168, x - 26, y + 128); g.closePath(); g.fill(); g.stroke(); },
  apple: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#D8343F'; g.beginPath(); g.arc(x, y - 26, 24, 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#6B4A3A'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, y - 44); g.quadraticCurveTo(x + 4, y - 54, x + 8, y - 56); g.stroke(); g.fillStyle = '#5DA83E'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.ellipse(x + 14, y - 50, 11, 6, -0.5, 0, 7); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(x - 9, y - 34, 6, 10, 0.4, 0, 7); g.fill(); },
  bottle: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#3E7C59'; g.beginPath(); g.roundRect(x - 17, y - 80, 34, 80, 8); g.fill(); g.stroke(); g.beginPath(); g.moveTo(x - 17, y - 80); g.quadraticCurveTo(x - 8, y - 92, x - 7, y - 100); g.lineTo(x + 7, y - 100); g.quadraticCurveTo(x + 8, y - 92, x + 17, y - 80); g.fill(); g.fillRect(x - 7, y - 104, 14, 8); g.fillStyle = '#C9A13B'; g.fillRect(x - 9, y - 112, 18, 9); g.strokeRect(x - 9, y - 112, 18, 9); g.fillStyle = '#F2E6CF'; g.fillRect(x - 12, y - 62, 24, 30); },
  sandwich: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#EFBE7D'; g.beginPath(); g.moveTo(x - 40, y - 40); g.lineTo(x + 40, y - 40); g.lineTo(x, y + 6); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = '#5DA83E'; g.lineWidth = 5; g.beginPath(); g.moveTo(x - 30, y - 26); for (let i = 0; i < 4; i++) g.quadraticCurveTo(x - 22 + i * 16, y - 34, x - 14 + i * 16, y - 26); g.stroke(); g.fillStyle = '#D8343F'; g.beginPath(); g.arc(x - 8, y - 18, 7, 0, 7); g.fill(); g.fillStyle = '#F6C945'; g.beginPath(); g.moveTo(x - 24, y - 12); g.lineTo(x + 16, y - 12); g.lineTo(x - 4, y + 2); g.closePath(); g.fill(); },
  fish: (g, x, y) => { g.save(); g.translate(x + 22, y - 38); g.rotate(-0.6); g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#E8873A'; g.beginPath(); g.ellipse(0, 0, 55, 24, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(-50, 0); g.lineTo(-78, -20); g.lineTo(-78, 20); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(34, -6, 8, 0, 7); g.fill(); g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(36, -6, 4, 0, 7); g.fill(); g.strokeStyle = '#C25E1E'; g.lineWidth = 4; [-16, 0, 16].forEach((dx) => { g.beginPath(); g.arc(dx, 0, 12, -0.9, 0.9); g.stroke(); }); g.restore(); },
  flower: (g, x, y) => { g.strokeStyle = '#3E7C43'; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y + 10); g.quadraticCurveTo(x - 4, y - 30, x, y - 70); g.stroke(); g.fillStyle = '#5DA83E'; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.ellipse(x - 13, y - 38, 12, 6, -0.6, 0, 7); g.fill(); g.stroke(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.fillStyle = '#F29BB5'; g.beginPath(); g.arc(x + Math.cos(a) * 15, y - 86 + Math.sin(a) * 15, 12, 0, 7); g.fill(); g.lineWidth = 4; g.stroke(); } g.fillStyle = '#F6C945'; g.beginPath(); g.arc(x, y - 86, 10, 0, 7); g.fill(); g.stroke(); },
  egg: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#F7F1E3'; g.beginPath(); g.ellipse(x, y - 28, 21, 27, 0, 0, 7); g.fill(); g.stroke(); g.strokeStyle = '#C9BFA8'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 20, y - 30); g.lineTo(x - 8, y - 22); g.lineTo(x + 2, y - 31); g.lineTo(x + 12, y - 23); g.lineTo(x + 20, y - 29); g.stroke(); },
  feather: (g, x, y) => { g.save(); g.translate(x, y); g.rotate(0.3); g.strokeStyle = INK; g.lineWidth = 5; g.fillStyle = '#BFD9EA'; g.beginPath(); g.moveTo(0, 10); g.bezierCurveTo(-24, -20, -20, -70, 6, -104); g.bezierCurveTo(26, -66, 22, -18, 0, 10); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = '#7FA3BC'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 10); g.quadraticCurveTo(2, -50, 6, -102); g.stroke(); g.restore(); },
  ball: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#F4EFE4'; g.beginPath(); g.arc(x, y - 36, 34, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#D8343F'; g.beginPath(); g.arc(x, y - 36, 34, 0.9, 2.2); g.lineTo(x, y - 36); g.closePath(); g.fill(); g.beginPath(); g.arc(x, y - 36, 34, 3.6, 4.9); g.lineTo(x, y - 36); g.closePath(); g.fill(); g.fillStyle = '#3C6FB6'; g.beginPath(); g.arc(x, y - 36, 34, 5.6, 6.9); g.lineTo(x, y - 36); g.closePath(); g.fill(); },
  trophy: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#E6B850'; g.beginPath(); g.moveTo(x - 30, y - 95); g.lineTo(x + 30, y - 95); g.quadraticCurveTo(x + 28, y - 48, x + 8, y - 40); g.lineTo(x - 8, y - 40); g.quadraticCurveTo(x - 28, y - 48, x - 30, y - 95); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(x - 32, y - 72, 13, Math.PI * 0.5, Math.PI * 1.6); g.stroke(); g.beginPath(); g.arc(x + 32, y - 72, 13, -Math.PI * 0.6, Math.PI * 0.5); g.stroke(); g.fillRect(x - 6, y - 40, 12, 20); g.strokeRect(x - 6, y - 40, 12, 20); g.fillRect(x - 22, y - 20, 44, 14); g.strokeRect(x - 22, y - 20, 44, 14); g.fillStyle = '#FFF3C4'; g.beginPath(); g.arc(x, y - 72, 9, 0, 7); g.fill(); },
  phone: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#2A2A33'; g.beginPath(); g.roundRect(x - 21, y - 78, 42, 76, 8); g.fill(); g.stroke(); g.fillStyle = '#BFE6F5'; g.fillRect(x - 15, y - 64, 30, 48); g.fillStyle = '#8A8D91'; g.beginPath(); g.arc(x, y - 70, 3, 0, 7); g.fill(); g.fillStyle = '#F4EFE4'; g.beginPath(); g.arc(x, y - 9, 4, 0, 7); g.fill(); },
  camera: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.fillStyle = '#4A4A52'; g.beginPath(); g.roundRect(x - 46, y - 78, 92, 72, 8); g.fill(); g.stroke(); g.fillStyle = '#6E6A6A'; g.fillRect(x - 14, y - 92, 24, 14); g.strokeRect(x - 14, y - 92, 24, 14); g.fillStyle = '#B9BEC7'; g.beginPath(); g.arc(x, y - 42, 20, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#2B4A70'; g.beginPath(); g.arc(x, y - 42, 12, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(x - 4, y - 46, 4, 0, 7); g.fill(); g.fillStyle = '#D8343F'; g.beginPath(); g.arc(x + 36, y - 68, 5, 0, 7); g.fill(); },
  radio: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(x + 26, y - 90); g.lineTo(x + 64, y - 140); g.stroke(); g.fillStyle = '#D8343F'; g.beginPath(); g.arc(x + 64, y - 140, 5, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#7A5236'; g.beginPath(); g.roundRect(x - 52, y - 96, 82, 100, 8); g.fill(); g.stroke(); g.fillStyle = '#3A2A22'; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { g.beginPath(); g.arc(x - 34 + c * 13, y - 62 + r * 15, 4, 0, 7); g.fill(); } g.fillStyle = '#F2D37A'; g.beginPath(); g.arc(x + 8, y - 52, 13, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#F4EFE4'; g.fillRect(x - 44, y - 88, 66, 14); },
  umbrella: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y - 100); g.lineTo(x, y + 4); g.stroke(); g.beginPath(); g.arc(x + 8, y + 6, 8, 0, Math.PI); g.stroke(); g.fillStyle = '#3C6FB6'; g.beginPath(); g.moveTo(x - 100, y - 56); g.quadraticCurveTo(x, y - 128, x + 100, y - 56); g.quadraticCurveTo(x + 66, y - 42, x + 33, y - 56); g.quadraticCurveTo(x, y - 42, x - 33, y - 56); g.quadraticCurveTo(x - 66, y - 42, x - 100, y - 56); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#2A2A33'; g.fillRect(x - 3, y - 116, 6, 14); },
  lantern: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.arc(x, y - 96, 16, Math.PI, 0); g.stroke(); g.fillStyle = '#3A3A3F'; g.fillRect(x - 20, y - 96, 40, 12); g.strokeRect(x - 20, y - 96, 40, 12); g.fillStyle = '#FFDF8A'; g.beginPath(); g.roundRect(x - 22, y - 84, 44, 60, 6); g.fill(); g.stroke(); g.fillStyle = '#FFB84D'; g.beginPath(); g.ellipse(x, y - 52, 8, 13, 0, 0, 7); g.fill(); g.fillStyle = '#3A3A3F'; g.fillRect(x - 24, y - 24, 48, 12); g.strokeRect(x - 24, y - 24, 48, 12); },
  map: (text = '') => (g, x, y) => { g.save(); g.translate(x, y - 58); g.rotate(-0.05); g.fillStyle = '#F2E6CF'; g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.rect(-75, -55, 150, 110); g.fill(); g.stroke(); g.strokeStyle = '#C9BFA8'; g.lineWidth = 3; g.beginPath(); g.moveTo(-25, -55); g.lineTo(-25, 55); g.moveTo(25, -55); g.lineTo(25, 55); g.stroke(); g.strokeStyle = '#D8343F'; g.lineWidth = 4; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(-58, 34); g.quadraticCurveTo(-10, -6, 30, -18); g.stroke(); g.setLineDash([]); g.lineWidth = 6; g.beginPath(); g.moveTo(38, -34); g.lineTo(56, -16); g.moveTo(56, -34); g.lineTo(38, -16); g.stroke(); if (text) { g.fillStyle = INK; g.font = '900 20px Inter'; g.textAlign = 'center'; g.fillText(text, 0, 46); } g.restore(); },
  rope: (g, x, y) => { g.strokeStyle = '#9A6A43'; g.lineWidth = 9; [-16, -34, -52].forEach((cy) => { g.beginPath(); g.ellipse(x, y + cy, 40, 15, 0, 0, 7); g.stroke(); }); g.strokeStyle = INK; g.lineWidth = 3; [-16, -34, -52].forEach((cy) => { g.beginPath(); g.ellipse(x, y + cy, 40, 15, 0, 0, 7); g.stroke(); }); g.strokeStyle = '#9A6A43'; g.lineWidth = 8; g.beginPath(); g.moveTo(x + 34, y - 20); g.quadraticCurveTo(x + 48, y + 6, x + 30, y + 26); g.stroke(); },
  medal: (g, x, y) => { g.strokeStyle = INK; g.lineWidth = 5; g.fillStyle = '#3C6FB6'; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x - 18, y + 36); g.lineTo(x - 6, y + 40); g.lineTo(x, y + 10); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#D8343F'; g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x, y + 10); g.lineTo(x + 6, y + 40); g.lineTo(x + 18, y + 36); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#E6B850'; g.beginPath(); g.arc(x, y + 58, 23, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#FFF3C4'; g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * (Math.PI * 4 / 5); g.lineTo(x + Math.cos(a) * 12, y + 58 + Math.sin(a) * 12); } g.closePath(); g.fill(); },
};
const withPropKey = (draw: PropFn, key: string): PropFn => {
  Object.defineProperty(draw, '__key', { value: key, configurable: false, enumerable: false });
  return draw;
};
const parameterizedProps = new Set<keyof PropsMap>(['book', 'cash', 'paper', 'sign', 'map']);
for (const name of Object.keys(PROPS) as Array<keyof PropsMap>) {
  const entry = PROPS[name];
  if (parameterizedProps.has(name)) {
    const factory = entry as (...args: unknown[]) => PropFn;
    (PROPS as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => withPropKey(factory(...args), `${name}:${JSON.stringify(args)}`);
  } else {
    withPropKey(entry as PropFn, String(name));
  }
}
const PROP_FACTORY_ARGS: Partial<Record<keyof PropsMap, unknown[]>> = {
  book: ['RULES', 0], cash: [1], paper: ['NEWS'], sign: ['POST', '#B5372E'], map: [''],
};
/** Pixel-exact maximum vertical reach from the hand grip, for the library audit. */
export function measurePropReach(): Array<{ name: string; reach: number }> {
  const size = 2048, grip = size / 2, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const results: Array<{ name: string; reach: number }> = [];
  for (const name of Object.keys(PROPS) as Array<keyof PropsMap>) {
    g.clearRect(0, 0, size, size);
    const entry = PROPS[name] as PropFn | ((...args: unknown[]) => PropFn);
    const draw = (PROP_FACTORY_ARGS[name] ? (entry as (...args: unknown[]) => PropFn)(...PROP_FACTORY_ARGS[name]!) : entry) as PropFn;
    draw(g, grip, grip, 0, 1);
    const pixels = g.getImageData(0, 0, size, size).data;
    let maxReach = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (pixels[(y * size + x) * 4 + 3] > 0) maxReach = Math.max(maxReach, Math.abs(y - grip));
    }
    results.push({ name, reach: Math.ceil(maxReach) });
  }
  return results;
}
function bill(g: CanvasRenderingContext2D, x: number, y: number, rot: number) {
  g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = '#9ED39A'; g.strokeStyle = INK; g.lineWidth = 5;
  g.beginPath(); g.roundRect(-10, -26, 100, 52, 6); g.fill(); g.stroke();
  g.strokeStyle = '#4F8F55'; g.lineWidth = 3; g.beginPath(); g.roundRect(-2, -18, 84, 36, 4); g.stroke();
  g.fillStyle = '#4F8F55'; g.beginPath(); g.arc(40, 0, 11, 0, 7); g.fill(); g.restore();
}

// ---------- the 3D cut-out ----------
let shadowTex: THREE.CanvasTexture | null = null;
function blobTex() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(30,20,40,0.75)'); gr.addColorStop(0.6, 'rgba(30,20,40,0.25)'); gr.addColorStop(1, 'rgba(30,20,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); shadowTex = new THREE.CanvasTexture(c); shadowTex.colorSpace = THREE.SRGBColorSpace; return shadowTex;
}

export class Toon {
  look: ToonLook; res: number; name: string;
  _overflowKey: string | null; _overflowCache: OverflowCounts | null;
  canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; tex: THREE.CanvasTexture;
  mat: THREE.MeshBasicMaterial; mesh: THREE.Mesh; blob: THREE.Mesh;
  group: THREE.Group; pivot: THREE.Group; key: string; H: number; heightM: number;
  _facePos: THREE.Vector3; st: ToonState | undefined; hands: Hands | undefined;
  perspective: boolean; envMatch: boolean; multiPlane: boolean;
  /** canvas re-anchor of the last painted state (v7 P2 D4): the mesh is
   *  counter-offset by this each set(), so the figure's world position is
   *  unchanged — see solveCanvasAnchor. */
  _anchor: CanvasAnchor = { ax: 0, ay: 0 };
  /** world Y of the surface the character stands on (shots raise it for platforms/benches) */
  groundY = 0;
  headCanvas: HTMLCanvasElement | null; headG: CanvasRenderingContext2D | null; headTex: THREE.CanvasTexture | null;
  headMesh: THREE.Mesh | null; headPivot: THREE.Group | null;
  private _attachments: AttachEntry[] = [];
  private _attQ = new THREE.Quaternion(); private _attOff = new THREE.Vector3(); private _attW = new THREE.Vector3();
  private _envC = new THREE.Color(); private _envFog = new THREE.Color();
  /** height = metres from feet to the top of the head (≈1.75); res = canvas scale (2 = 2560x2816, canvas is 1280x1408 logical — see STAGE) */
  constructor(look: ToonLook = {}, { height = GEO.heightDefaultM, res = 2, castShadow = true, perspective = false, multiPlane = false, envMatch = false }: ToonOptions = {}) {
    this.look = look; this.res = res; this.heightM = height;
    this.perspective = perspective; this.multiPlane = multiPlane; this.envMatch = envMatch;
    this.headCanvas = null; this.headG = null; this.headTex = null; this.headMesh = null; this.headPivot = null;
    this.name = look.name || `toon#${TOONS.length}`;
    TOONS.push(this);
    this._overflowKey = null; this._overflowCache = null;      // overflow() scan cache, keyed by this.key
    this.canvas = document.createElement('canvas'); this.canvas.width = STAGE.CW * res; this.canvas.height = STAGE.CH * res;
    OVERFLOW_CANVASES.push({ canvas: this.canvas, res, label: this.name, pose: () => this.poseSummary() });
    this.g = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const H = height / GEO.heightDivisor;                      // the head top sits ~4% below the stage top
    // Plane: same unit scale as before (H/1024 m per logical unit, both axes) and the same feet anchor,
    // now spanning the full 1280x1408 canvas: width 1280 units = 1.25H, height 1408 units = 1.375H.
    // Centre derivation: canvas row 1256 (feet) must sit at world 0 and the plane centre is canvas
    // row 704, so the centre sits at (1256 - 704) = 552 (in H/1024 units) above the feet. Stage rows
    // 0 / 1000 / 1024 land at exactly the same world heights as always (1000 / 0 / -24, in H/1024
    // units) — the wider/taller plane only adds transparent margin around the same stage picture.
    // PlaneGeometry's default UVs map the full texture across the plane, so the shadow depth material
    // (same texture) stays aligned with the colour pass.
    const planeW = H * 1280 / 1024, planeH = H * 1408 / 1024;
    const geo = new THREE.PlaneGeometry(planeW, planeH); geo.translate(0, H * 552 / 1024, 0);
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.castShadow = castShadow;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const blobW = (H / 2) * 0.9;                               // blob shadow keeps the FIGURE width (H/2), not the new plane width
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(blobW, (H / 2) * 0.34), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.55 }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = 0.01;
    this.group = new THREE.Group(); this.pivot = new THREE.Group(); this.pivot.rotation.order = 'YXZ'; this.pivot.add(this.mesh); this.group.add(this.pivot, this.blob);
    this.group.userData.toon = this;
    this.key = ''; this.H = H; this._facePos = new THREE.Vector3();
    if (multiPlane) {
      // Head layer (prototype): a second canvas + plane carrying ONLY the head, centred exactly
      // where the main plane draws it and pushed 0.055 m toward the viewer for parallax.
      // Head-canvas mapping: stage (sx, sy) -> head canvas (sx + 256, sy + 160), so the head
      // canvas centre (512, 512) is stage (256, 352), whose main-plane local coords are
      // ((384 + 256 - 640) * s, (1256 - (256 + 352)) * s) = (0, 648 * s) with s = H / 1024.
      const s = H / 1024;
      this.headCanvas = document.createElement('canvas'); this.headCanvas.width = 1024 * res; this.headCanvas.height = 1024 * res;
      this.headG = this.headCanvas.getContext('2d')!;
      this.headTex = new THREE.CanvasTexture(this.headCanvas); this.headTex.colorSpace = THREE.SRGBColorSpace; this.headTex.anisotropy = 4;
      const headMat = new THREE.MeshBasicMaterial({ map: this.headTex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false });
      this.headMesh = new THREE.Mesh(new THREE.PlaneGeometry(1024 * s, 1024 * s), headMat);
      this.headMesh.castShadow = true;
      this.headMesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.headTex, alphaTest: 0.5 });
      this.headMesh.renderOrder = this.mesh.renderOrder + 1;
      this.headPivot = new THREE.Group(); this.headPivot.position.set(0, 648 * s, 0.055);
      this.headPivot.add(this.headMesh); this.pivot.add(this.headPivot);
      OVERFLOW_CANVASES.push({ canvas: this.headCanvas, res, label: this.name + ':head', pose: () => this.poseSummary() });
    }
    this.set({});
  }
  /** redraws only when the state changed */
  set(st: ToonState = {}): this {
    // Invisible cut-outs contribute no colour and no shadow (three.js projectObject and the shadow
    // pass both bail on visible === false, and the blob hangs off the same group), so repainting one
    // cannot change a pixel — skip before paying for the key. this.key is deliberately left alone:
    // shots re-call set() every frame for every toon they show, so the first visible frame re-issues
    // its state and repaints iff it differs from the last *painted* key.
    if (this.group.visible === false) return this;
    if (st.sitOn != null && this.heightM > 0 && st.sitOn / this.heightM > 0.65) {
      const key = `${this.name}:${st.sitOn}:${this.heightM}`;
      if (!seatRiskKeys.has(key)) {
        seatRiskKeys.add(key);
        SEAT_HEIGHT_RISKS.push(`SEAT_HEIGHT_RISK: ${this.name} sitOn=${st.sitOn.toFixed(2)}m is ${(st.sitOn / this.heightM * 100).toFixed(0)}% of heightM=${this.heightM.toFixed(2)}m (safe max ~0.30m)`);
      }
    }
    // REPAINT KEY (audited v7 P3, p3-04; F-1 fixed v7 P3, p3-04 §F-1):
    // this stringify is GENERIC over the whole state object — every
    // enumerable field of st is in the key, including bodyPitch /
    // bodyPitchCounter (the TaleRender state-key defect was a
    // HAND-MAINTAINED key omitting a painted channel; this key cannot
    // omit one). The look is NOT in the key — restyle() resets this.key.
    //
    // F-1 (Seat 1's field audit, p3-01 §4): the pre-fix key rounded every
    // number to 2 dp, so sub-0.01 steps CROSSING a painter threshold
    // collided and the repaint was skipped (blink 0.596→0.604 across
    // eye()'s bl > 0.6; talk 0.046→0.054 across drawFace's t > 0.05;
    // tears 0→0.004 across truthiness). The fix is EXACT keying, not a
    // finer rounding — any fixed-decimal rounding has a collision band
    // around every threshold on its grid. Numbers now serialize at full
    // float64 precision: JSON number serialization is shortest-round-trip,
    // hence INJECTIVE over finite doubles, so two different numeric
    // states can never share a key, at any threshold, direct or derived,
    // present or future. As a second, explicit layer, the censused
    // discrete painter branches append their side-of-threshold bits
    // (computed from the RAW state), so the threshold respect is visible
    // in the key itself and survives any future re-quantization:
    //   blink > 0.6        eye(): the closed-lid line replaces the pupil
    //   talk > 0.05        drawFace: open mouth replaces the mood mouth
    //   talk > 1/3         openMouth: h = 6+18t crosses h > 12 (tongue)
    //   tears truthy       drawFace: tear ellipses paint at ANY nonzero
    //   sweat truthy       drawFace: the sweat drop paints at ANY nonzero
    //   strideU > 0        leg painter + anchor: gaitSweep stance-linear
    //                      profile replaces the legacy sinusoid (a real
    //                      discontinuity at 0, unlike the continuous
    //                      clamps — squash saturation, sit-dangle blend —
    //                      whose crossings are continuous and are covered
    //                      by exact keying alone)
    // Residual, unchanged and out of F-1 scope: functions still key by
    // name/length only, and non-finite numbers serialize as null.
    // Cost note: exact keying can repaint on last-bit float differences
    // between mathematically-equal states; producers are deterministic
    // functions of t, so a held state reproduces bit-identical values
    // and still hits the key — the cost lands only on genuinely
    // different states, which is the correctness side of the trade.
    const thrBits =
      ((st.blink ?? 0) > 0.6 ? '1' : '0') +
      ((st.talk ?? 0) > 0.05 ? '1' : '0') +
      ((st.talk ?? 0) > 1 / 3 ? '1' : '0') +
      (st.tears ? '1' : '0') +
      (st.sweat ? '1' : '0') +
      (st.strideU != null && st.strideU > 0 ? '1' : '0');
    const heldPropKeys = [st.holdL, st.holdR].map((prop) => prop ? (prop.__key ?? String(prop)) : '').join('|');
    [st.holdL, st.holdR].forEach((prop) => { if (prop) USED_PROPS.add(prop.__key ?? 'custom'); });
    const key = JSON.stringify(st, (k: string, v: unknown) => (typeof v === 'function' ? (v.name || String(v).length) : v)) + `|props=${heldPropKeys}|` + thrBits;
    if (key === this.key) { this.syncBlob(); return this; }
    this.key = key; this.st = st;
    // sitOn (metres above the feet line) becomes sitDrop (stage units) for drawToon; the repaint
    // key above is computed from the ORIGINAL st, which already contains sitOn.
    const drawSt: ToonState = st.sitOn != null && st.sitDrop == null ? { ...st, sitDrop: st.sitOn * 1024 / this.H } : st;
    // Canvas re-anchor compensation (v7 P2 D4): drawToon shifts a
    // canvas-overflowing figure inside its texture by _anchor; shifting
    // the MESH by the opposite world amount (anchor units are stage
    // units; the plane scale is H/1024 m per unit) keeps every painted
    // pixel at its un-anchored world position — the ground anchor, seat
    // contact and attach3D hand mapping (which reads stage coords and
    // goes through this mesh) are all preserved exactly. At anchor 0
    // this writes the construction position (0, 0, 0).
    this._anchor = solveCanvasAnchor(this.look, drawSt);
    {
      const s = this.H / 1024;
      this.mesh.position.set(-this._anchor.ax * s, this._anchor.ay * s, 0);
      if (this.headMesh) this.headMesh.position.set(-this._anchor.ax * s, this._anchor.ay * s, 0);
    }
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // Anchor the unchanged 512x1024 stage inside the larger canvas. drawToon returns hands in STAGE
    // coordinates: they are computed purely from stage-space numbers inside drawToon and never read the
    // transform back, so this translate shifts only where stage pixels land on the canvas — the returned
    // hand positions stay in stage space, exactly as before.
    g.scale(this.res, this.res); g.translate(STAGE.OX, STAGE.OY);
    if (this.multiPlane && this.headCanvas && this.headG && this.headTex) {
      this.hands = drawToonLayer(g, this.look, drawSt, 'nohead');
      const g2 = this.headG; g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, this.headCanvas.width, this.headCanvas.height);
      // head-canvas stage mapping: stage (sx, sy) -> head canvas (sx + 256, sy + 160)
      g2.scale(this.res, this.res); g2.translate(256, 160); drawToonLayer(g2, this.look, drawSt, 'headonly');
      this.headTex.needsUpdate = true;
    } else {
      this.hands = drawToon(g, this.look, drawSt);
    }
    this.tex.needsUpdate = true; this.syncBlob(); return this;
  }
  /**
   * Border-strip overflow of the last painted frame (see scanCanvasOverflow), or null if this toon
   * has never painted (key ''). Cached: rescans only when this.key changed since the last scan.
   */
  overflow(): OverflowCounts | null {
    if (!this.key) return null;
    if (this._overflowKey === this.key && this._overflowCache) return this._overflowCache;
    const r = scanCanvasOverflow(this.canvas, this.res);
    this._overflowKey = this.key; this._overflowCache = r; return r;
  }
  /** short look summary, e.g. `hat=cap body=#7A9A4A pattern=overalls` */
  describe(): string {
    const L = this.look || {};
    return `hat=${L.hat ?? 'none'} body=${L.body ?? '#E8734A'} pattern=${L.pattern ?? 'plain'}`;
  }
  /** short pose summary from the last painted state, e.g. `mood=happy armL=[8,6] armR=[8,6] legs=stand` */
  poseSummary(): string {
    if (!this.st) return 'never painted';
    const s = this.st, fmt = (a: [number, number] | undefined) => `[${(Array.isArray(a) ? a : [8, 6]).join(',')}]`;   // [8,6] = drawToon's arm default when st omits it
    const base = `mood=${s.mood ?? 'neutral'} armL=${fmt(s.armL)} armR=${fmt(s.armR)} legs=${s.legs ?? 'stand'}`;
    const ht = s.headTilt || 0, hn = s.headTurn || 0;
    return ht || hn ? `${base} head=${ht}/${hn}` : base;
  }
  /**
   * Turn the cut-out to face the camera. By default this is yaw only, exactly as before. With
   * { perspective: true } the plane also pitches toward the camera's height: the pivot order is
   * YXZ, so after the yaw a positive rotation.x tips the plane's top toward the camera — and a
   * camera above the character gives pitchAng > 0, hence rotation.x > 0 (top toward camera);
   * a camera below gives a negative pitch (top away). When perspective is off, rotation.x is
   * never written and stays exactly 0.
   */
  face(cam: { position: THREE.Vector3 }): this {
    if (this.group.visible === false) { this.syncAttachments(); return this; }
    const p = this._facePos; this.group.getWorldPosition(p);
    this.pivot.rotation.y = Math.atan2(cam.position.x - p.x, cam.position.z - p.z) - this.group.rotation.y;
    if (this.perspective) {
      const dy = cam.position.y - (p.y + this.H * 0.6), dh = Math.hypot(cam.position.x - p.x, cam.position.z - p.z);
      const pitchAng = dh < 1e-4 ? 0 : Math.atan2(dy, dh);
      this.pivot.rotation.x = clamp(pitchAng * 0.45, -0.38, 0.38);
    }
    if (this.multiPlane && this.headPivot) this.headPivot.rotation.y = (this.st?.headTurn || 0) * -0.22;
    this.syncBlob(); this.syncAttachments(); return this;
  }
  /**
   * Keep the blob shadow glued to the ground: air = height above groundY (clamped 0..3 m).
   * The blob drops to the ground plane, shrinks and fades with height. At air 0 this writes
   * exactly the construction values (y 0.01, scale 1, opacity 0.55).
   */
  private syncBlob(): void {
    const air = clamp(this.group.position.y - this.groundY, 0, 3);
    this.blob.position.y = 0.01 - air;
    const sc = 1 / (1 + air * 0.55);
    this.blob.scale.set(sc, sc, 1);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.55 * Math.exp(-air * 1.1);
  }
  /**
   * Grade the cut-out's material colour from an atmosphere tint (see core/env.ts). A multiply
   * tint can only mute toward grey, so sat < 1 mixes every channel toward 0.92 by (1 - sat) * 0.25
   * (documented approximation; sat > 1 leaves the colour alone). Overrides tint() — last call
   * wins. Never called unless the project opts in ({ envMatch: true }) and applies an atmosphere.
   */
  matchEnv(t: EnvTint): this {
    let r = 1, gg = 1, b = 1;
    r *= 1 + t.warm * 0.6; b *= 1 - t.warm * 0.6;
    if (t.sat < 1) { const k = (1 - t.sat) * 0.25; r += (0.92 - r) * k; gg += (0.92 - gg) * k; b += (0.92 - b) * k; }
    const e = clamp(Math.sqrt(Math.max(t.exposure, 0)), 0, 1.15); r *= e; gg *= e; b *= e;
    const c = this._envC.setRGB(r, gg, b);
    if (t.fogMix > 0) c.lerp(this._envFog.set(t.fogColor), clamp(t.fogMix, 0, 1));
    this.mat.color.copy(c);
    if (this.headMesh) (this.headMesh.material as THREE.MeshBasicMaterial).color.copy(c);
    return this;
  }
  /**
   * Attach a REAL 3D object to a drawn hand: the object must be added to the same scene by the
   * shot; from then on face() poses it at the hand every frame — it occludes, is occluded and
   * casts real shadows. It is not canvas-bound, but keep its size sane in the spirit of the
   * 200-unit canvas prop-reach contract: the hand must visually meet it.
   */
  attach(obj: THREE.Object3D, hand: 'L' | 'R', opts: { offset?: [number, number, number]; rot?: [number, number, number] } = {}): this {
    this._attachments = this._attachments.filter((e) => e.obj !== obj);
    const [rx, ry, rz] = opts.rot ?? [0, 0, 0];
    this._attachments.push({ obj, hand, offset: new THREE.Vector3(...(opts.offset ?? [0, 0, 0])), rotQ: new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)) });
    return this;
  }
  /** detach one attached object, or all of them when called with no argument */
  detach(obj?: THREE.Object3D): this {
    this._attachments = obj ? this._attachments.filter((e) => e.obj !== obj) : [];
    return this;
  }
  private syncAttachments(): void {
    if (!this._attachments.length) return;
    if (this.group.visible === false) { for (const e of this._attachments) e.obj.visible = false; return; }
    const s = this.H / 1024;
    this.mesh.updateWorldMatrix(true, false);
    this.mesh.getWorldQuaternion(this._attQ);
    for (const e of this._attachments) {
      const h = this.hands?.[e.hand]; if (!h) continue;
      const w = this._attW.set((STAGE.OX + h[0] - STAGE.CW / 2) * s, (1256 - (STAGE.OY + h[1])) * s, 0);
      this.mesh.localToWorld(w);
      e.obj.position.copy(w).add(this._attOff.copy(e.offset).applyQuaternion(this._attQ));
      e.obj.quaternion.copy(this._attQ).multiply(e.rotQ);
      e.obj.visible = true;
    }
  }
  tint(col: string): this { this.mat.color.set(col); return this; }
  /** change the look (e.g. more stamps) and force a redraw */
  restyle(patch: Partial<ToonLook>): this { Object.assign(this.look, patch); this.key = ''; return this; }
  at(x: number, y: number, z: number): this { this.group.position.set(x, y, z); this.syncBlob(); return this; }
}

const _camPitchTmp = new THREE.Vector3();
/**
 * The DRAWING-side companion of the perspective pitch in face(): the camera pitch relative to
 * a toon, normalised to -1..1 (pitchAng / 0.9, clamped). Shots pass it as st.camPitch so the
 * drawn head compensates for the same angle the plane pitches by. Uses the same geometry as
 * face(): height reference p.y + H * 0.6, horizontal distance with the same 1e-4 guard.
 */
export function camPitchOf(toon: Toon, camPos: { x: number; y: number; z: number }): number {
  const p = _camPitchTmp; toon.group.getWorldPosition(p);
  const dy = camPos.y - (p.y + toon.H * 0.6), dh = Math.hypot(camPos.x - p.x, camPos.z - p.z);
  const pitchAng = dh < 1e-4 ? 0 : Math.atan2(dy, dh);
  return clamp(pitchAng / 0.9, -1, 1);
}

// ---------- catalog registration (v7 P2) ----------
// Catalog metadata lives ONLY in library/index.json (the single source
// of truth; scripts/library_check.py gates it). This module owns the
// runtime registries the catalog's existence check greps: the Mood /
// HatKind / NeckKind unions above and the MOODS / HATS / NECKS lists.
/** the extra strings drawFace/drawPattern actually honour (unknown strings are silently ignored) */
export const EXTRAS: readonly string[] = ['mustache', 'glasses', 'freckles', 'blush', 'pencil', 'monocle'];
