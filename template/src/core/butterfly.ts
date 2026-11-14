// butterfly.ts — v6 follow-up seat (BUTTERFLY): the butterfly creature +
// flight system. Closes p0-04 need #8 ("Butterfly prop / noticing
// interaction" — MISSING at the Phase 0 baseline: FOUND 2 / PARTIAL 4 /
// MISSING 4) which Agent 23's seat confirmed STILL MISSING after the world
// expansion (p4-23 §coverage: "no butterfly was built… a canvas `butterfly`
// PropFn is a ~30-line painter in props2 idiom" — this seat builds that
// painter PLUS the flight system the noticing beat actually needs: a
// butterfly a character can DISCOVER, watch, and FOLLOW).
//
// WHAT LIVES HERE
//   drawButterfly(g, x, y, opts) — the creature: a canvas painter in the
//     props2/toon PROPS idiom (flat colour + INK outline, painted relative
//     to its origin, no three.js, no DOM state). Two wing pairs that
//     counter-flap, body, head, antennae; heading flip via `dir`, turn
//     lean via `bank`, perched fold pose via `perchFold`.
//   followPath(points, opts) — story-beat flight: a Catmull-Rom path
//     through waypoints, arc-length parameterised, flown at a mean speed.
//     "The discovery moment": the butterfly leads, the character follows —
//     positions are DATA the shot hands to both painters.
//   wanderPath(opts) — free flight around an anchor: seeded sine-sum
//     wander, provably bounded by `radius`, for the watch/discovery beat.
//   perchState / perchAt — the landed butterfly: wings slow-fold open and
//     closed on a long cycle; in wind it rocks and presses its wings shut.
//   flapPhaseAt / wingFoldAt / bobOffsetAt — the flap clock and the
//     PHASE LOCK (below), exported so shots and tests share one truth.
//
// THE PHASE LOCK (the piece of physics that sells it): a butterfly's body
// bobs on the SAME clock as its wings — it rises on the downstroke and
// sinks as the wings sweep back up. Here that is not two animations tuned
// to look alike, it is one formula:
//     fold(φ) = cos φ                       (+1 wings up, −1 wings down)
//     bobY(φ) = −bobAmp · (1 − cos φ) / 2   (canvas y is DOWN, so the
//             negative offset is UP: bob is 0 with wings up/sunk, and
//             −bobAmp — fully risen — at φ = π, wings fully down/open)
// Every flight sampler adds bobOffsetAt(flapPhase) into y and reports it
// as pose.bobY; the unit suite proves the lock exactly on a phase grid.
//
// DETERMINISM (board law 3): everything is a pure function of
// (t, params, anchors, seed). No accumulated state, no frame-to-frame
// simulation, no Math.random — variation comes from lib.rnd seeded
// hashes. followPath's arc-length table is built ONCE at construction
// (data, not state); any t evaluates identically in any order, at any
// seek distance (unit-proven to t = 1e6). Wing patterns key off `seed`.
//
// WIND (Agent 22's seam, split as briefed): a PERCHED butterfly answers
// the real field — perchState samples envanim's windField and rocks /
// presses its wings with the gusts. A FLYING butterfly uses the local
// `gust` param (0..1) instead: a seeded wobble on the path, documented
// here because a path is authored in the caller's plane units while
// windField speaks metres — calibrating one against the other is a
// staging choice, not a hidden conversion.
//
// UNITS: points are plain {x, y} in the CALLER's 2D plane — the toon
// canvas plane in stage units for direct drawing (y DOWN, rise = −y),
// which is how the staged example and the DoD film use it. Sizes: at
// size 1 the drawing fits inside a ≈110-unit disc around its centre
// (a big meadow butterfly against a ~1250-unit figure).
//
// WHY NOT A CLIP: clips (clips.ts) evaluate into ToonState channels; a
// creature's POSITION is the caller's root motion — the same ΔC-6 split
// Agent 11's locomotion driver uses. Hence the fragments register the
// flight system as kind `motion` with rootMotion "external".
import { clamp, lerp, rnd, TAU } from './lib';
import { windField, smoothNoise } from './envanim';
import type { WindOpts } from './envanim';

// ---------------------------------------------------------------------------
// Palette — flat + shade pairs, the props2 discipline. `pattern` selects
// the wing markings the painter lays down.
// ---------------------------------------------------------------------------

export interface ButterflyPalette {
  /** forewing main fill */
  fore: string;
  /** forewing shade (far wing + lower band) */
  foreShade: string;
  /** hindwing main fill */
  hind: string;
  /** hindwing shade (far wing) */
  hindShade: string;
  /** body + head fill */
  body: string;
  /** wing spot / band colour */
  spot: string;
  /** outline ink — the house ink by default */
  ink: string;
  /** wing markings: 'spots' dots, 'bands' a fore band + dots, 'plain' none */
  pattern: 'spots' | 'bands' | 'plain';
}

export const BUTTERFLY_PALETTES: Record<'monarch' | 'blue' | 'white', ButterflyPalette> = {
  monarch: {
    fore: '#F39C2C', foreShade: '#C97A1E', hind: '#E8892B', hindShade: '#B96A1D',
    body: '#2A2438', spot: '#FFF3D6', ink: '#1F1C33', pattern: 'bands',
  },
  blue: {
    fore: '#5EA9D6', foreShade: '#3E7CB0', hind: '#7FB6D9', hindShade: '#5E94BE',
    body: '#2A2438', spot: '#EAF6FF', ink: '#1F1C33', pattern: 'spots',
  },
  white: {
    fore: '#F7F3E6', foreShade: '#DCD4BC', hind: '#FBF8EE', hindShade: '#E4DCC6',
    body: '#4A4438', spot: '#8A8272', ink: '#1F1C33', pattern: 'spots',
  },
};

export const DEFAULT_BUTTERFLY_PALETTE: ButterflyPalette = BUTTERFLY_PALETTES.monarch;

function resolvePalette(p?: ButterflyPalette | keyof typeof BUTTERFLY_PALETTES): ButterflyPalette {
  if (!p) return DEFAULT_BUTTERFLY_PALETTE;
  return typeof p === 'string' ? BUTTERFLY_PALETTES[p] : p;
}

// ---------------------------------------------------------------------------
// The flap clock + the phase lock. One clock, three readings.
// ---------------------------------------------------------------------------

export interface FlapOpts {
  /** wingbeat rate, Hz. Default 7.5 (a large butterfly; also safely under
   *  the 15 Hz Nyquist of the 30 fps capture). */
  flapHz?: number;
  /** clock seed — shifts the phase so two butterflies need not sync. Default 1. */
  seed?: number;
}

/** The flap clock at time t, radians. Pure in (t, flapHz, seed). */
export function flapPhaseAt(t: number, opts: FlapOpts = {}): number {
  const hz = clamp(opts.flapHz ?? 7.5, 0.1, 14);
  return TAU * hz * t + TAU * rnd((opts.seed ?? 1) * 3.71);
}

/** Wing fold at a flap phase: +1 wings swept fully UP, −1 fully DOWN/open. */
export function wingFoldAt(phase: number): number {
  return Math.cos(phase);
}

/**
 * Body bob (a y OFFSET in the caller's plane, y-down) at a flap phase —
 * THE PHASE LOCK: 0 when the wings are up (the body has sunk), −bobAmp
 * (fully risen) when the wings complete the downstroke at phase π.
 */
export function bobOffsetAt(phase: number, bobAmp = 7): number {
  return -bobAmp * (1 - Math.cos(phase)) / 2;
}

// ---------------------------------------------------------------------------
// The painter. Local frame: origin at the body centre, heading +x (before
// `dir` flip and `bank` rotation). All lengths scale by `size`.
// ---------------------------------------------------------------------------

export interface ButterflyDrawOpts {
  /** wing palette — a BUTTERFLY_PALETTES name or a full palette. Default monarch. */
  palette?: ButterflyPalette | keyof typeof BUTTERFLY_PALETTES;
  /** overall scale; 1 ≈ 105-unit wingspan. Default 1. */
  size?: number;
  /** flight pose: the flap clock reading (flapPhaseAt). Ignored if perchFold is set. */
  flapPhase?: number;
  /** perched pose: 0 = wings closed upright, 1 = basking flat open. Overrides flapPhase. */
  perchFold?: number;
  /** roll lean into a turn, radians (applied to the whole drawing). Default 0. */
  bank?: number;
  /** heading: +1 faces +x, −1 faces −x (mirrors the drawing). Default 1. */
  dir?: number;
  /** pattern seed — varies spot placement slightly. Default 1. */
  seed?: number;
}

/** Wing pose angles derived from ONE input — flap fold or perch fold. */
function wingPose(o: ButterflyDrawOpts): { thF: number; thH: number; sqF: number; dF: number } {
  if (o.perchFold != null) {
    const q = clamp(o.perchFold, 0, 1);
    // closed upright (q=0): wings near-vertical, seen edge-on (squashed);
    // basking (q=1): both wing pairs settle into one near-horizontal plane
    // at full width (thH stays close to thF — a basking butterfly is flat).
    return { thF: lerp(-1.52, -0.16, q), thH: lerp(-1.18, 0.10, q), sqF: lerp(0.42, 1, q), dF: lerp(19, 25, q) };
  }
  const F = wingFoldAt(o.flapPhase ?? 0);
  // flight: the forewing sweeps from up-back (F=+1, θ≈−1.12) to down past
  // the body line (F=−1, θ≈+0.52); slight foreshorten at the top.
  return { thF: -0.30 - 0.82 * F, thH: -0.30 - 0.82 * F + 0.52, sqF: 1 - 0.18 * Math.max(0, F), dF: 24 };
}

function wing(
  g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number,
  rot: number, fill: string, ink: string, lw: number,
): void {
  g.fillStyle = fill; g.strokeStyle = ink; g.lineWidth = lw;
  g.beginPath(); g.ellipse(cx, cy, rx, ry, rot, 0, TAU); g.fill(); g.stroke();
}

/**
 * Draw the butterfly at (x, y) in the caller's canvas plane.
 * PropFn-family currency (a (g, x, y, …) canvas painter, props2 idiom)
 * but NOT a grip prop: it is a free creature, posed by flap/perch state.
 */
export function drawButterfly(g: CanvasRenderingContext2D, x: number, y: number, o: ButterflyDrawOpts = {}): void {
  const pal = resolvePalette(o.palette);
  const s = o.size ?? 1;
  const seed = o.seed ?? 1;
  const { thF, thH, sqF, dF } = wingPose(o);
  const ink = pal.ink;
  g.save();
  g.translate(x, y);
  g.rotate(o.bank ?? 0);
  g.scale((o.dir ?? 1) < 0 ? -1 : 1, 1);
  g.lineCap = 'round';

  const px = -2 * s, py = -2 * s; // wing pivot, at the thorax
  const dirF = { x: Math.cos(thF), y: Math.sin(thF) };
  const dirH = { x: Math.cos(thH), y: Math.sin(thH) };

  // — far wings first (shade colours, a touch higher and smaller) —
  wing(g, px + dirF.x * dF * s * 0.92, py - 3 * s + dirF.y * dF * s * 0.92, 27 * s * sqF, 14.5 * s, thF + 0.10, pal.foreShade, ink, 3.5 * s);
  wing(g, px + dirH.x * 13 * s * 0.92, py + 1 * s + dirH.y * 13 * s * 0.92, 17 * s * sqF, 10.5 * s, thH + 0.10, pal.hindShade, ink, 3.5 * s);

  // — near hindwing, then near forewing (forewing overlaps) —
  const hx = px + dirH.x * 13 * s, hy = py + 3 * s + dirH.y * 13 * s;
  wing(g, hx, hy, 19 * s * sqF, 11.5 * s, thH, pal.hind, ink, 4 * s);
  const fx = px + dirF.x * dF * s, fy = py + dirF.y * dF * s;
  wing(g, fx, fy, 30 * s * sqF, 16.5 * s, thF, pal.fore, ink, 4.5 * s);

  // — markings on the near wings (seeded placement; pattern from palette) —
  if (pal.pattern !== 'plain') {
    const j1 = (rnd(seed * 5.3) - 0.5) * 4 * s, j2 = (rnd(seed * 8.9) - 0.5) * 4 * s;
    g.fillStyle = pal.spot;
    const spotAt = (cx: number, cy: number, r: number) => { g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill(); };
    spotAt(fx + dirF.x * 8 * s + j1, fy + dirF.y * 8 * s, 4.2 * s);
    spotAt(fx + dirF.x * 17 * s + j2, fy + dirF.y * 17 * s, 3.0 * s);
    if (pal.pattern === 'bands') {
      // a dark band across the forewing + white dots along the hind edge
      g.strokeStyle = ink; g.lineWidth = 5 * s; g.globalAlpha = 0.55;
      g.beginPath(); g.moveTo(fx - dirF.y * 10 * s, fy + dirF.x * 10 * s); g.lineTo(fx + dirF.y * 10 * s, fy - dirF.x * 10 * s); g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = pal.spot;
      for (let i = 0; i < 4; i++) {
        const u = (i - 1.5) / 1.5;
        spotAt(hx + dirH.x * 14 * s - dirH.y * u * 7 * s, hy + dirH.y * 14 * s + dirH.x * u * 7 * s, 1.9 * s);
      }
    }
  }

  // — body: abdomen, thorax, head, antennae —
  g.fillStyle = pal.body; g.strokeStyle = ink; g.lineWidth = 4 * s;
  g.beginPath(); g.ellipse(-6 * s, 1 * s, 24 * s, 7 * s, 0.06, 0, TAU); g.fill(); g.stroke();
  g.beginPath(); g.arc(8 * s, 0, 8.5 * s, 0, TAU); g.fill(); g.stroke();
  g.beginPath(); g.arc(24 * s, -2 * s, 6.5 * s, 0, TAU); g.fill(); g.stroke();
  // abdomen stripes
  g.strokeStyle = ink; g.lineWidth = 2.5 * s; g.globalAlpha = 0.55;
  [-16, -8, 0].forEach((dx) => { g.beginPath(); g.moveTo(dx * s, -4.5 * s); g.lineTo(dx * s, 6.5 * s); g.stroke(); });
  g.globalAlpha = 1;
  // antennae with clubbed tips
  g.strokeStyle = ink; g.lineWidth = 2.5 * s;
  g.beginPath(); g.moveTo(27 * s, -6 * s); g.quadraticCurveTo(36 * s, -15 * s, 43 * s, -16 * s); g.stroke();
  g.beginPath(); g.moveTo(26 * s, -7 * s); g.quadraticCurveTo(32 * s, -20 * s, 37 * s, -24 * s); g.stroke();
  g.fillStyle = ink;
  g.beginPath(); g.arc(43 * s, -16 * s, 2.3 * s, 0, TAU); g.fill();
  g.beginPath(); g.arc(37 * s, -24 * s, 2.3 * s, 0, TAU); g.fill();

  g.restore();
}

/** The painters map — library_check's held idiom (`^  id:` entries) can
 *  find the creature here, the PROPS2 precedent. */
export const BUTTERFLY_PAINTERS = {
  butterfly: drawButterfly,
};

// ---------------------------------------------------------------------------
// Flight poses — what every sampler returns. x/y are the FINAL draw
// position (bob already included); bobY reports the bob component.
// ---------------------------------------------------------------------------

export interface Pt { x: number; y: number }

export interface ButterflyPose {
  x: number;
  y: number;
  /** flap clock reading at this instant (perch: the slow fold phase) */
  flapPhase: number;
  /** wing fold −1..1 at flapPhase (perch: 1 − 2·perchFold) */
  fold: number;
  /** the bob component inside y (0 when perched) */
  bobY: number;
  /** roll lean into the current turn, radians */
  bank: number;
  /** heading sign for the painter's mirror: +1 / −1 */
  dir: number;
  /** heading angle in the plane, radians (atan2 convention, y-down) */
  heading: number;
  /** ground speed, plane units / s (0 when perched) */
  speed: number;
  perched: boolean;
  /** perched only: the fold cycle value 0 (closed) .. 1 (open flat) */
  perchFold?: number;
}

/** Draw a sampled pose — the one-call staging form of drawButterfly. */
export function drawButterflyPose(g: CanvasRenderingContext2D, pose: ButterflyPose, o: Omit<ButterflyDrawOpts, 'flapPhase' | 'perchFold' | 'bank' | 'dir'> = {}): void {
  drawButterfly(g, pose.x, pose.y, {
    ...o,
    bank: pose.bank,
    dir: pose.dir,
    ...(pose.perched ? { perchFold: pose.perchFold ?? 0 } : { flapPhase: pose.flapPhase }),
  });
}

// ---------------------------------------------------------------------------
// followPath — story-beat flight through waypoints (Catmull-Rom, arc-length
// parameterised). Built once; at(t) is pure. t clamps to [0, duration] —
// past the end the butterfly holds the final point, still flapping (the
// caller switches to perchAt for the landed beat).
// ---------------------------------------------------------------------------

export interface FollowOpts extends FlapOpts {
  /** MEAN ground speed, plane units/s. Default 150. (With easeEnds the
   *  peak is ≈1.9× the mean; the mean is exact either way.) */
  speed?: number;
  /** bob amplitude, plane units. Default 7. */
  bobAmp?: number;
  /** local gust wobble 0..1 — perpendicular seeded sway on the path.
   *  Default 0.35. (Flight uses this local param, NOT windField — see header.) */
  gust?: number;
  /** ease the speed in/out at the ends (smootherstep profile). Default true. */
  easeEnds?: boolean;
  /** flap-clock offset: the flap phase is read at (t + flapT0), so a shot
   *  can keep ONE continuous wing clock across beat seams. Default 0. */
  flapT0?: number;
}

export interface FollowPath {
  duration: number;
  length: number;
  at: (t: number) => ButterflyPose;
}

const smootherstep = (u: number): number => { const v = clamp(u, 0, 1); return v * v * v * (v * (v * 6 - 15) + 10); };
const smootherstepD = (u: number): number => { const v = clamp(u, 0, 1); return 30 * v * v * (1 - v) * (1 - v); };

export function followPath(points: Pt[], opts: FollowOpts = {}): FollowPath {
  if (points.length < 2) throw new Error('followPath: need at least 2 waypoints');
  const speed = Math.max(10, opts.speed ?? 150);
  const bobAmp = opts.bobAmp ?? 7;
  const gust = clamp(opts.gust ?? 0.35, 0, 1);
  const seed = opts.seed ?? 1;
  const flapT0 = opts.flapT0 ?? 0;
  const ease = opts.easeEnds ?? true;

  // extended control points (reflected ends) for uniform Catmull-Rom
  const P: Pt[] = [
    { x: 2 * points[0].x - points[1].x, y: 2 * points[0].y - points[1].y },
    ...points,
    { x: 2 * points[points.length - 1].x - points[points.length - 2].x, y: 2 * points[points.length - 1].y - points[points.length - 2].y },
  ];
  const segCount = P.length - 3;
  const crPoint = (seg: number, u: number): Pt => {
    const [p0, p1, p2, p3] = [P[seg], P[seg + 1], P[seg + 2], P[seg + 3]];
    const u2 = u * u, u3 = u2 * u;
    return {
      x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
      y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
    };
  };
  const crTangent = (seg: number, u: number): Pt => {
    const [p0, p1, p2, p3] = [P[seg], P[seg + 1], P[seg + 2], P[seg + 3]];
    return {
      x: 0.5 * ((-p0.x + p2.x) + 2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u + 3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u * u),
      y: 0.5 * ((-p0.y + p2.y) + 2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u + 3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u * u),
    };
  };

  // arc-length table — built once (data, not state): 24 subdivisions/segment
  const SUB = 24;
  const table: { s: number; seg: number; u: number }[] = [{ s: 0, seg: 0, u: 0 }];
  let length = 0;
  let prev = crPoint(0, 0);
  for (let seg = 0; seg < segCount; seg++) {
    for (let k = 1; k <= SUB; k++) {
      const u = k / SUB;
      const p = crPoint(seg, u);
      length += Math.hypot(p.x - prev.x, p.y - prev.y);
      table.push({ s: length, seg, u });
      prev = p;
    }
  }
  const duration = length / speed;

  const locate = (dist: number): { seg: number; u: number } => {
    const d = clamp(dist, 0, length);
    let lo = 0, hi = table.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (table[mid].s < d) lo = mid + 1; else hi = mid; }
    const b = table[Math.max(1, lo)], a = table[Math.max(1, lo) - 1];
    const span = b.s - a.s;
    const f = span > 1e-9 ? (d - a.s) / span : 0;
    // interpolate in the continuous (seg + u) coordinate — (seg, u=1) and
    // (seg+1, u=0) are the same spline point, so boundaries stay smooth
    const c = (a.seg + a.u) + ((b.seg + b.u) - (a.seg + a.u)) * f;
    const seg = Math.min(segCount - 1, Math.floor(c));
    return { seg, u: clamp(c - seg, 0, 1) };
  };

  const at = (tRaw: number): ButterflyPose => {
    const t = clamp(tRaw, 0, duration);
    const u01 = duration > 0 ? t / duration : 0;
    const prof = ease ? smootherstep(u01) : u01;
    const profD = ease ? smootherstepD(u01) / (duration || 1) : 1 / (duration || 1);
    const dist = prof * length;
    const { seg, u } = locate(dist);
    const base = crPoint(seg, u);
    const tan = crTangent(seg, u);
    const heading = Math.atan2(tan.y, tan.x);
    // bank from curvature: heading change over the next 2 units of arc
    const ahead = locate(dist + 2);
    const tan2 = crTangent(ahead.seg, ahead.u);
    const kappa = Math.atan2(tan2.y, tan2.x) - heading;
    const instSpeed = profD * length;
    const bank = clamp(kappa * instSpeed * 0.55, -0.6, 0.6);
    // gust wobble — perpendicular, seeded, zero at the very ends
    const endFade = Math.min(1, Math.min(dist, length - dist) / 30);
    const wob = gust * 9 * endFade * smoothNoise(t * 0.9, seed * 3.3);
    const flapPhase = flapPhaseAt(t + flapT0, opts);
    const bobY = bobOffsetAt(flapPhase, bobAmp);
    return {
      x: base.x - Math.sin(heading) * wob,
      y: base.y + Math.cos(heading) * wob + bobY,
      flapPhase, fold: wingFoldAt(flapPhase), bobY,
      bank, dir: Math.cos(heading) < 0 ? -1 : 1, heading,
      speed: instSpeed, perched: false,
    };
  };
  return { duration, length, at };
}

// ---------------------------------------------------------------------------
// wanderPath — free flight around an anchor. Seeded sine-sum wander; the
// per-axis amplitude budget is (radius − bobAmp) and the result is ALSO
// radially clamped, so |pos − anchor| ≤ radius holds by construction at
// every t, forever (unit-proven over long sweeps and far seeks).
// ---------------------------------------------------------------------------

export interface WanderOpts extends FlapOpts {
  /** centre of the wander. Default { x: 0, y: 0 }. */
  anchor?: Pt;
  /** hard bound on |pos − anchor|, plane units. Default 260. */
  radius?: number;
  /** bob amplitude, plane units. Default 7. */
  bobAmp?: number;
  /** local gust wobble 0..1 — scales the high-frequency wander components. Default 0.35. */
  gust?: number;
  /** flap-clock offset (see FollowOpts.flapT0). Default 0. */
  flapT0?: number;
}

export interface WanderPath {
  anchor: Pt;
  radius: number;
  at: (t: number) => ButterflyPose;
}

export function wanderPath(opts: WanderOpts = {}): WanderPath {
  const anchor = opts.anchor ?? { x: 0, y: 0 };
  const radius = Math.max(20, opts.radius ?? 260);
  const bobAmp = opts.bobAmp ?? 7;
  const gust = clamp(opts.gust ?? 0.35, 0, 1);
  const seed = opts.seed ?? 1;
  const flapT0 = opts.flapT0 ?? 0;
  const budget = Math.max(8, radius - bobAmp);

  // three components per axis: slow drift, medium loop, gust jitter —
  // frequencies jittered by seed, kept incommensurate so the path never
  // visibly repeats on story timescales.
  const mk = (axis: number) => [0, 1, 2].map((j) => ({
    f: [0.055, 0.13, 0.31][j] * (0.8 + 0.45 * rnd(seed * (axis * 7 + j * 3 + 1.7))),
    a: [0.55, 0.30, 0.15][j] * budget * (j === 2 ? 0.35 + 0.65 * gust : 1),
    p: TAU * rnd(seed * (axis * 13 + j * 5 + 0.9)),
  }));
  const cx = mk(1), cy = mk(2);
  const sum = (cs: { f: number; a: number; p: number }[], t: number) =>
    cs.reduce((acc, c) => acc + c.a * Math.sin(TAU * c.f * t + c.p), 0);
  const sumD = (cs: { f: number; a: number; p: number }[], t: number) =>
    cs.reduce((acc, c) => acc + c.a * TAU * c.f * Math.cos(TAU * c.f * t + c.p), 0);

  const at = (t: number): ButterflyPose => {
    const flapPhase = flapPhaseAt(t + flapT0, opts);
    const bobY = bobOffsetAt(flapPhase, bobAmp);
    let ox = sum(cx, t), oy = sum(cy, t) + bobY;
    const len = Math.hypot(ox, oy);
    if (len > radius) { ox *= radius / len; oy *= radius / len; }
    const vx = sumD(cx, t), vy = sumD(cy, t);
    const heading = Math.atan2(vy, vx);
    const speed = Math.hypot(vx, vy);
    // bank from heading rate (finite difference of a pure function —
    // still pure; h = 0.05 s)
    const h = 0.05;
    const h2 = Math.atan2(sumD(cy, t + h), sumD(cx, t + h));
    let dh = h2 - heading;
    dh = ((dh + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const bank = clamp(dh / h * 0.10, -0.55, 0.55);
    return {
      x: anchor.x + ox, y: anchor.y + oy,
      flapPhase, fold: wingFoldAt(flapPhase), bobY,
      bank, dir: Math.cos(heading) < 0 ? -1 : 1, heading,
      speed, perched: false,
    };
  };
  return { anchor, radius, at };
}

// ---------------------------------------------------------------------------
// Perch — the landed butterfly. Wings slow-fold on a long cycle (dwell at
// both ends via smoothstep shaping). In wind (Agent 22's windField, the
// real field — a perched creature sits IN the weather) it rocks with the
// gusts and presses its wings toward closed as the wind strengthens.
// ---------------------------------------------------------------------------

export interface PerchOpts {
  /** seconds per full open→close→open fold cycle. Default 6. */
  foldPeriod?: number;
  /** cycle seed. Default 1. */
  seed?: number;
  /** Agent 22 wind options; omit for a calm perch (rock exactly 0). */
  wind?: WindOpts;
  /** position along the wind axis passed to windField (travelling gusts). Default 0. */
  windX?: number;
}

export interface PerchState {
  /** the fold cycle value 0 (closed upright) .. 1 (open flat), before wind press */
  fold01: number;
  /** effective fold after wind press — what the painter should use */
  fold: number;
  /** gust rock angle, radians (0 in calm) */
  rock: number;
  /** wind gust envelope at this instant (0 in calm) */
  gust: number;
  /** the slow fold phase, radians */
  phase: number;
}

const smoothstep01 = (v: number): number => { const u = clamp(v, 0, 1); return u * u * (3 - 2 * u); };

export function perchState(t: number, opts: PerchOpts = {}): PerchState {
  const period = Math.max(1, opts.foldPeriod ?? 6);
  const phase = TAU * (t / period) + TAU * rnd((opts.seed ?? 1) * 9.13);
  const fold01 = smoothstep01(0.5 - 0.5 * Math.cos(phase));
  let rock = 0, gust = 0, fold = fold01;
  if (opts.wind) {
    const wf = windField(t, opts.wind, opts.windX ?? 0);
    gust = wf.gust;
    rock = (wf.gust - 0.5) * 0.14 * wf.speed + 0.05 * wf.speed * Math.sin(wf.phase);
    fold = fold01 * (1 - 0.45 * wf.speed); // wings press toward closed in wind
  }
  return { fold01, fold, rock, gust, phase };
}

/** A full perched pose at a fixed point — the staging form of perchState. */
export function perchAt(point: Pt, t: number, opts: PerchOpts & { dir?: number } = {}): ButterflyPose {
  const st = perchState(t, opts);
  return {
    x: point.x, y: point.y,
    flapPhase: st.phase, fold: 1 - 2 * st.fold, bobY: 0,
    bank: st.rock, dir: opts.dir ?? 1,
    heading: (opts.dir ?? 1) < 0 ? Math.PI : 0,
    speed: 0, perched: true, perchFold: st.fold,
  };
}
