// Cast registry: define the cast ONCE, build every set's copy of a character
// from castLook, and capture check then proves the same person looks identical
// in every set/shot.
//
//   registerCast('name', look)  — once, at the top of the story's shot setup.
//   castLook('name')            — every time a set needs its own copy of that
//                                 character (each set builds its own Toons, so
//                                 each set asks the registry for a fresh clone
//                                 of the one true look instead of re-typing it).
//
// If a name is registered twice with a different identity, registerCast logs
// a console.error naming the character and the differing fields and keeps the
// FIRST registration — the page's console errors fail capture check, so that
// is the gate working, not a silent restyle.
import { FPS, clamp, rnd } from './lib';
import { smootherstep } from './motion';
import type { ClipFn } from './clips';
import type { Mood, ToonLook, ToonState } from './toon';
import { resolveHeadContour, resolveOutlineWidths, OUTLINE_WIDTHS } from './toon';

/** The cast registry: character name -> the one true look for that character. */
export const CAST = new Map<string, ToonLook>();

/**
 * Canonical signature of a look's IDENTITY, as a JSON string.
 *
 * Identity fields only, in this fixed key order:
 *   body, pattern, patCol, hat, hatCol, band, neck, neckCol, head, kid, extra,
 *   contour, outline
 *
 * Missing fields become null, `kid` is coerced to a boolean, and `extra` is a
 * sorted copy of the array (so ordering of extras never changes identity).
 *
 * v7 P3 (Seat 2): `contour` is the RESOLVED head contour (defaults filled,
 * numbers rounded to 1e-4) or null when absent — a contoured head is a
 * different character from the same head plain, and { seed: 3 } must sign
 * identically to { seed: 3, egg: 0 }. `outline` is the RESOLVED per-part
 * width table, or null when it resolves to the shipped defaults (an explicit
 * all-default table is the same identity as no table).
 *
 * Deliberately EXCLUDED — stamps, dots, shade, patCol2, hairCol, mustacheCol
 * (and `name` itself): these are surface details a story may legitimately
 * restyle mid-film, e.g. stamps accumulating on a coat, so they are not part
 * of who the character is and must not trip the continuity gate.
 */
export function lookSignature(look: ToonLook): string {
  const round4 = (v: number) => Math.round(v * 10000) / 10000;
  const contour = look.headContour
    ? (() => { const c = resolveHeadContour(look.headContour); return { seed: c.seed, nTop: round4(c.nTop), nBot: round4(c.nBot), egg: round4(c.egg), asym: round4(c.asym), rot: round4(c.rot), noise: round4(c.noise), hw: round4(c.hw) }; })()
    : null;
  const resolvedOutline = look.outline ? resolveOutlineWidths(look.outline) : null;
  const outline = resolvedOutline && JSON.stringify(resolvedOutline) !== JSON.stringify(OUTLINE_WIDTHS) ? resolvedOutline : null;
  return JSON.stringify({
    body: look.body ?? null,
    pattern: look.pattern ?? null,
    patCol: look.patCol ?? null,
    hat: look.hat ?? null,
    hatCol: look.hatCol ?? null,
    band: look.band ?? null,
    neck: look.neck ?? null,
    neckCol: look.neckCol ?? null,
    head: look.head ?? null,
    kid: Boolean(look.kid),
    extra: [...(look.extra ?? [])].sort(),
    ...(look.eyeCol ? { eyeCol: look.eyeCol } : {}),
    ...(look.eyeStyle && look.eyeStyle !== 'dot' ? { eyeStyle: look.eyeStyle } : {}),
    ...(look.hairStyle && look.hairStyle !== 'none' ? { hairStyle: look.hairStyle } : {}),
    ...(look.shorts ? { shorts: true, ...(look.shortsCol ? { shortsCol: look.shortsCol } : {}) } : {}),
    ...(look.dress ? { dress: true, ...(look.dressCol ? { dressCol: look.dressCol } : {}) } : {}),
    ...(look.trousers ? { trousers: true, ...(look.trousersCol ? { trousersCol: look.trousersCol } : {}) } : {}),
    ...(look.shoeCol ? { shoeCol: look.shoeCol } : {}),
    ...(look.softTired ? { softTired: true } : {}),
    ...(look.stubble ? { stubble: true } : {}),
    ...(look.hairClipCol ? { hairClipCol: look.hairClipCol } : {}),
    ...(look.workJacket ? { workJacket: true, ...(look.jacketCol ? { jacketCol: look.jacketCol } : {}), ...(look.stripeCol ? { stripeCol: look.stripeCol } : {}) } : {}),
    ...(look.gloveCol ? { gloveCol: look.gloveCol } : {}),
    contour,
    outline,
  });
}

/**
 * Register a character's one true look under `name`.
 *
 * Stores a frozen-in-time clone `{ ...look, extra: [...(look.extra ?? [])], name }`
 * so later mutation of the caller's object cannot change the registry.
 * If `name` is already registered with a DIFFERENT signature, logs a
 * console.error naming the character and the differing fields and keeps the
 * FIRST registration. Returns the stored clone.
 */
export function registerCast(name: string, look: ToonLook): ToonLook {
  const existing = CAST.get(name);
  if (existing) {
    const prevSig = lookSignature(existing);
    const nextSig = lookSignature(look);
    if (prevSig !== nextSig) {
      const prev = JSON.parse(prevSig) as Record<string, unknown>;
      const next = JSON.parse(nextSig) as Record<string, unknown>;
      const keys = [...Object.keys(prev), ...Object.keys(next).filter((k) => !(k in prev))];
      const fields = keys.filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
      console.error(`registerCast: character "${name}" already registered with a different look — differing fields: ${fields.join(', ')}; keeping the first registration`);
    }
    return existing;
  }
  const stored: ToonLook = { ...look, extra: [...(look.extra ?? [])], name };
  CAST.set(name, stored);
  return stored;
}

/**
 * Return a fresh clone of the registered look for `name` (with `name` set),
 * so a caller can mutate or pass it to a Toon without touching the registry.
 * Throws a clear Error for an unregistered name.
 */
export function castLook(name: string): ToonLook {
  const stored = CAST.get(name);
  if (!stored) throw new Error(`castLook: unregistered character "${name}" — call registerCast("${name}", look) first`);
  return { ...stored, extra: [...(stored.extra ?? [])], name };
}

// ═══════════════════════════════════════════════════════════════════════════
// BLINK MACHINERY — OPT-IN cast layer (v7 Phase 3, seat P3-06; b2-13 P3,
// b4-34 A-7/A-9, b4-38 C-19). The default-ON flip is v7.1 work and is NOT
// done here: NOTHING in this section is installed by registerCast,
// castLook or characters.instantiate, and no existing function changes
// behaviour. A shot opts in by explicitly layering one of these clips
// (combineFace / mergePartials, max-merged on blink like every face clip).
//
// OPT-OUT, defined (b4-34 H-5.2): the opt-out is AMBIENT-LAYER-ABSENT.
// There is no flag, no state field and nothing to serialise — a shot that
// never calls these helpers has no ambient input to the blink max-merge,
// so its renders are exactly today's, authored blink clips included.
// "Off" never means "blink clamped to 0".
//
// The item lands as FIVE separately-disclosed sub-changes (b4-34 H-5.1):
//   6a ambient install (ambientBlink / ambientBlinkValue, below)
//   6b forced swap-masking for plain mood changes (maskedMoodTrack /
//      swapBlinkTrack)
//   6c the −2-frame LEAD library constant (BLINK_LEAD_FRAMES / _SECS)
//   6d the ambient cadence recalibration — a SEPARATE line, see the
//      CADENCE block below; it touches nothing pre-existing
//   6e authored-blinkTrack band recalibration — NOT LANDED (it would
//      re-time v6 projects that authored blinkTrack clips even with the
//      ambient layer absent, breaking byte-identity-at-absence; the
//      authored band stays 2.2–4.6 s in face.ts, untouched)
// ═══════════════════════════════════════════════════════════════════════════

/** 6c — LEAD: cued expression/action changes land this many frames BEFORE
 *  the word onset they answer (reference cast.ts LEAD = 2/FPS, b1-02 §6).
 *  Single home for the constant — shot code must import it, never re-type
 *  the number. */
export const BLINK_LEAD_FRAMES = 2;
/** BLINK_LEAD_FRAMES in seconds at the engine frame rate (2/30 ≈ 0.0667 s). */
export const BLINK_LEAD_SECS = BLINK_LEAD_FRAMES / FPS;

/**
 * The LEAD boundary rule (b4-34 A-9): a lead may not cross a cut. The
 * effective time of a change cued at `cueT` inside a shot starting at
 * `shotStart` is max(shotStart, cueT − BLINK_LEAD_SECS) — a cue on a
 * shot's first frames clamps AT the shot start; the new expression never
 * leaks into the previous shot's last frames.
 */
export function leadTime(cueT: number, shotStart = 0): number {
  return Math.max(shotStart, cueT - BLINK_LEAD_SECS);
}

// ── 6d · CADENCE — SEPARATE DISCLOSED LINE (b4-34 H-5.1; never bundled) ──
// The ambient layer below runs on the REFERENCE'S MEASURED band: gaps of
// 0.5–2.3 s between successive blink centres (reference lidAt: next blink
// 15–69 frames later at 30 fps, b1-02 §6 / b2-13 §3). This recalibration
// applies ONLY to this new opt-in layer. It does NOT retime any existing
// surface: face.ts blinkTrack keeps its authored 2.2–4.6 s band and
// motion.ts blinkDirector keeps its [2.7…3.6] s interval list — both are
// byte-untouched, so a project that authored either renders identically
// with the ambient layer absent (see 6e above).
export const AMBIENT_BLINK_GAP_MIN_SECS = 0.5;
export const AMBIENT_BLINK_GAP_MAX_SECS = 2.3;
/** full blink width (plateau + both ramps) of one ambient/swap blink. */
export const AMBIENT_BLINK_WIDTH_SECS = 0.16;

/** one blink's value at offset dt from its centre: 1 across the plateau,
 *  smootherstep ramps outside it — the house blink shape (face.ts
 *  blinkTrack's trapezoid at its default closed/edge), re-derived here so
 *  the cast layer does not depend on face.ts internals. */
function blinkPulse(dt: number, width = AMBIENT_BLINK_WIDTH_SECS): number {
  const closed = width * (0.07 / 0.16), edge = width * (0.045 / 0.16);
  const a = Math.abs(dt), half = closed / 2;
  if (a <= half) return 1;
  if (a >= half + edge) return 0;
  return 1 - smootherstep((a - half) / edge);
}

/**
 * The ambient seed, PINNED (b4-34 A-9): derived ONLY from a stable
 * character identity string — pass `${def.id}:${castName}` (e.g.
 * 'finn_fox:finn'). NEVER an instantiation order, array index or crowd
 * position: adding a crowd member must not re-phase anyone else's blink.
 * FNV-1a over the identity string; pure and portable.
 */
export function castBlinkSeed(identity: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < identity.length; i++) {
    h ^= identity.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296 * 1000;
}

export interface AmbientBlinkOpts {
  /** blink-rate multiplier (gaps ÷ rate). 1 = the 6d band as measured,
   *  >1 anxious, <1 drowsy. Clamped to [0.25, 4] (blinkTrack's clamp). */
  rate?: number;
  /** explicit numeric seed override — replaces the identity-derived seed.
   *  For tests and deliberate unison only; production cast code should
   *  let the seed come from the identity. */
  seed?: number;
}

/**
 * 6a — the ambient blink VALUE for one character at time t: a pure
 * function of (t, seed). The cadence is a hash walk (lib.rnd, the same
 * walk idiom as face.blinkTrack): centres are cumulative gaps from t=0,
 * recomputed from scratch on every call — no clocks, no accumulation, no
 * playback history — so evaluating t out of order (seeking) yields
 * exactly the values a sequential pass yields. Proved in
 * tests/blink-optin (seek-shuffle equality, n + sampling stated there).
 */
export function ambientBlinkValue(identity: string, t: number, opts: AmbientBlinkOpts = {}): number {
  const seed = opts.seed ?? castBlinkSeed(identity);
  const rate = clamp(opts.rate ?? 1, 0.25, 4);
  const gap = (i: number): number =>
    (AMBIENT_BLINK_GAP_MIN_SECS + rnd(seed * 977 + i * 131) * (AMBIENT_BLINK_GAP_MAX_SECS - AMBIENT_BLINK_GAP_MIN_SECS)) / rate;
  let blink = 0;
  let centre = gap(0);
  for (let i = 1; centre <= t + AMBIENT_BLINK_WIDTH_SECS / 2; i++) {
    blink = Math.max(blink, blinkPulse(t - centre));
    centre += gap(i);
  }
  return blink;
}

/** 6a, clip form: `ambientBlink('finn_fox:finn')` layered under a shot's
 *  face clips via combineFace (blink max-merges; authored masks win). */
export function ambientBlink(identity: string, opts: AmbientBlinkOpts = {}): ClipFn {
  return (t: number): Partial<ToonState> => ({ blink: ambientBlinkValue(identity, t, opts) });
}

// ── 6b · FORCED SWAP-MASKING for plain mood changes ─────────────────────
// moodCue / expressionTrack users already get masked swaps. What was
// missing (b2-13 P3): a PLAIN mood change staged as state — a key list
// read directly — carried no mask. maskedMoodTrack is that plain form,
// staged through the cast layer: every swap after the first key is
// forced under a blink whose plateau sits exactly ON the swap instant,
// and the swap itself is LEAD-shifted (6c, boundary-clamped).

/** one maskedMoodTrack key: moodCue's tuple [t, mood, maskSecs?] or the
 *  object form. `t` is the WORD/cue time; the swap lands LEAD before it. */
export type MoodSwapKey = readonly [number, Mood, number?] | { t: number; mood: Mood; maskSecs?: number };

export interface MoodSwapOpts {
  /** shot-local start the LEAD may not cross (the boundary rule, 6c).
   *  Default 0. */
  shotStart?: number;
  /** also layer the 6a ambient blink for this identity (max-merged). */
  ambient?: string;
  /** rate for the ambient layer when `ambient` is set. */
  rate?: number;
}

interface NormSwap { cueT: number; at: number; mood: Mood; maskSecs?: number }

function normSwaps(keys: MoodSwapKey[], shotStart: number): NormSwap[] {
  if (!keys.length) throw new Error('cast.maskedMoodTrack: at least one key is required');
  const isTuple = (k: MoodSwapKey): k is readonly [number, Mood, number?] => Array.isArray(k);
  return keys
    .map((k): NormSwap => isTuple(k)
      ? { cueT: k[0], at: leadTime(k[0], shotStart), mood: k[1], maskSecs: k[2] }
      : { cueT: k.t, at: leadTime(k.t, shotStart), mood: k.mood, maskSecs: k.maskSecs })
    .sort((a, b) => a.cueT - b.cueT);
}

/** The effective (LEAD-shifted, boundary-clamped) swap times of a key
 *  list — every swap after the first key. Exported so gates and shot
 *  code can audit exactly when masks land without evaluating the track. */
export function swapTimes(keys: MoodSwapKey[], shotStart = 0): number[] {
  return normSwaps(keys, shotStart).slice(1).map((s) => s.at);
}

/** 6b, blink-only form: ONLY the forced swap blinks (no mood, no
 *  ambient) — for shots that stage mood elsewhere and need the masks
 *  layered on via combineFace. Peaks at exactly 1 on each swap instant. */
export function swapBlinkTrack(keys: MoodSwapKey[], opts: MoodSwapOpts = {}): ClipFn {
  const swaps = normSwaps(keys, opts.shotStart ?? 0).slice(1);
  return (t: number): Partial<ToonState> => {
    let blink = 0;
    for (const s of swaps) blink = Math.max(blink, blinkPulse(t - s.at, s.maskSecs ?? AMBIENT_BLINK_WIDTH_SECS));
    if (opts.ambient) blink = Math.max(blink, ambientBlinkValue(opts.ambient, t, { rate: opts.rate }));
    return { blink };
  };
}

/**
 * 6b — a plain masked mood track: `mood` = the last swap whose effective
 * (LEAD-shifted) time is <= t (the first key's mood before it), and
 * `blink` carries the forced mask peaking at 1 on each swap instant,
 * max-merged over the ambient layer when `opts.ambient` names one.
 * Pure in t, like every clip in the engine.
 */
export function maskedMoodTrack(keys: MoodSwapKey[], opts: MoodSwapOpts = {}): ClipFn {
  const swaps = normSwaps(keys, opts.shotStart ?? 0);
  return (t: number): Partial<ToonState> => {
    let mood: Mood = swaps[0].mood;
    for (const s of swaps) if (t >= s.at) mood = s.mood;
    let blink = 0;
    for (let i = 1; i < swaps.length; i++) blink = Math.max(blink, blinkPulse(t - swaps[i].at, swaps[i].maskSecs ?? AMBIENT_BLINK_WIDTH_SECS));
    if (opts.ambient) blink = Math.max(blink, ambientBlinkValue(opts.ambient, t, { rate: opts.rate }));
    return { mood, blink };
  };
}
