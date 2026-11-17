// ─────────────────────────────────────────────────────────────────────────────
// dialogue.ts — DIALOGUE + LIP-SYNC for the Tall Tale engine (v6, Agent 24).
//
// ═══════════════════════════════════════════════════════════════════════════
// THE HONEST-APPROXIMATION STATEMENT (P0 F6 — docs carry this verbatim):
//
//   words.json carries WORD timings only — no phonemes, no audio energy.
//   Everything in this module is an APPROXIMATION layered on word spans:
//   mouth openness is shaped by viseme CLASSES guessed from a word's letters
//   (vowels open, b/p/m close, s/f narrow), never by measured phonetics.
//   It reads as speech rhythm at cartoon scale. It is NOT phonetic truth,
//   and no tool in the skill may claim otherwise. Dialogue TEXT is never
//   altered by this module or by dialogue_plan.py — letters are read from a
//   normalised COPY for classification; the original strings pass through
//   untouched.
// ═══════════════════════════════════════════════════════════════════════════
//
// THE SUBSTRATE (reused, not forked — library-first):
//   · motion.talkTrack — the v5 word-pulse: drives `talk` from timings
//     alone with a syllable pulse. visemeTrack keeps its envelope, its pulse
//     rate, its gain and its 0.05 quantisation, and adds LETTER SHAPE on
//     top. For words with no letters at all ("1914") visemeTrack falls back
//     to talkTrack verbatim — numbers are spoken, but they have no letters
//     to guess shapes from, and the module says so rather than inventing.
//   · face.ts (Agent 16) — the face stack this module composes with:
//     browEmphasis supplies emphasisTrack's brow punch (there is NO brow
//     channel in the engine; the brow is mood-derived — see face.ts §5),
//     blinkTrack + gazeTrack build listenerTrack, combineFace layers them.
//   · The `talk` channel itself (toon.ts drawFace): talk > 0.05 draws the
//     open mouth (14 + t·10 wide, 6 + t·18 tall) for the mouth-bearing
//     moods — neutral/happy/smug/worried and the fallback. With laugh/awe
//     the mouth is a fixed shape and talk is inert; shock adds t·6. Pair
//     dialogue clips with a mouth-bearing mood, exactly as talkTrack's own
//     docs demand. Dialogue is for ON-CAMERA lines: narration is voice-over
//     and faces pantomime it (talkTrack's rubric rule, unchanged here).
//
// DETERMINISM (board law 3): every factory precomputes its keys once from
// (words, opts); the returned ClipFn is a pure function of t — no state, no
// accumulation, no clocks. Evaluating t=3 then t=1 equals a fresh t=1 (the
// unit tests prove it for every factory here).
// ─────────────────────────────────────────────────────────────────────────────

import { clamp, rnd } from './lib';
import { smootherstep, talkTrack } from './motion';
import type { ClipFn } from './clips';
import { blinkTrack, browEmphasis, combineFace, gazeTrack } from './face';
import type { Mood, ToonState } from './toon';

// ═══════════════════════════════════════════════════════════════════════════
// 0 · WORDS + THE LETTER-CLASS ANALYSER (the approximation, made explicit)
// ═══════════════════════════════════════════════════════════════════════════

/** one timed word, words.json shape ({ w, line, s, e }) — timing.ts's
 *  TimingWord is exactly this. `w` is READ for classification and echoed by
 *  the plan tool; it is never modified. */
export interface DialogueWord { w: string; s: number; e: number; line?: number }

/** the viseme CLASSES a letter span can be guessed into:
 *    close  — lips together (b/p/m): openness target 0, snapped to.
 *    narrow — fricative slit (s/z/f/v, sh/ch/th): openness capped low.
 *    open   — a vowel: openness is the letter's weight.
 *    glide  — a vowel pair whose openness MOVES inside the unit (ou, ai…).
 *    carry  — any other consonant: a neutral partly-open carrier. */
export type VisemeClass = 'close' | 'narrow' | 'open' | 'glide' | 'carry';

/** one classified span of a word, in word-local fractions [f0, f1] ⊂ [0, 1].
 *  `open` is the mouth-openness target (0..1, before gain/envelope). */
export interface VisemeSeg { f0: number; f1: number; cls: VisemeClass; open: number }

/** vowel openness weights — how wide each vowel class reads at cartoon
 *  scale: 'a' widest, 'i' narrowest of the true vowels. */
const VOWEL_OPEN: Record<string, number> = { a: 1.0, o: 0.85, u: 0.68, e: 0.62, i: 0.5 };
/** fricative openness cap (the narrow class's target). */
export const NARROW_OPEN = 0.3;
/** neutral carrier openness for consonants with no strong mouth shape. */
const CARRY_OPEN = 0.34;

interface Unit { opens: number[]; cls: VisemeClass; weight: number }

/** two-letter units checked before single letters. Glides carry TWO opens:
 *  the mouth moves from the first toward the second across the unit. */
const DIGRAPHS: Record<string, Unit> = {
  ou: { opens: [0.95, 0.68], cls: 'glide', weight: 1.7 },
  ow: { opens: [0.95, 0.68], cls: 'glide', weight: 1.7 },
  ai: { opens: [1.0, 0.5], cls: 'glide', weight: 1.7 },
  ay: { opens: [1.0, 0.5], cls: 'glide', weight: 1.7 },
  au: { opens: [1.0, 0.85], cls: 'glide', weight: 1.7 },
  aw: { opens: [1.0, 0.85], cls: 'glide', weight: 1.7 },
  oi: { opens: [0.85, 0.5], cls: 'glide', weight: 1.7 },
  oy: { opens: [0.85, 0.5], cls: 'glide', weight: 1.7 },
  oo: { opens: [0.68], cls: 'open', weight: 1.6 },
  ee: { opens: [0.5], cls: 'open', weight: 1.6 },
  ea: { opens: [0.62], cls: 'open', weight: 1.6 },
  sh: { opens: [0.28], cls: 'narrow', weight: 1.0 },
  ch: { opens: [0.28], cls: 'narrow', weight: 1.0 },
  th: { opens: [0.28], cls: 'narrow', weight: 1.0 },
};

function letterUnit(ch: string, idx: number): Unit {
  const v = VOWEL_OPEN[ch];
  if (v !== undefined) return { opens: [v], cls: 'open', weight: 1.6 };
  if (ch === 'b' || ch === 'p' || ch === 'm') return { opens: [0], cls: 'close', weight: 0.7 };
  if (ch === 's' || ch === 'z' || ch === 'f' || ch === 'v') return { opens: [NARROW_OPEN], cls: 'narrow', weight: 1.0 };
  if (ch === 'j') return { opens: [0.35], cls: 'narrow', weight: 1.0 };
  if (ch === 'y') return idx > 0 ? { opens: [0.55], cls: 'open', weight: 1.3 } : { opens: [CARRY_OPEN], cls: 'carry', weight: 1.0 };
  if (ch === 'w') return { opens: [0.55], cls: 'carry', weight: 0.9 };
  if (ch === 'r') return { opens: [0.42], cls: 'carry', weight: 1.0 };
  if (ch === 'l') return { opens: [0.4], cls: 'carry', weight: 1.0 };
  return { opens: [CARRY_OPEN], cls: 'carry', weight: 1.0 };
}

/**
 * analyzeWord(w) — classify a word's letters into viseme-class segments.
 * APPROXIMATION (see the header): classes are GUESSED from spelling. The
 * input string is not modified; classification reads a lowercased,
 * letters-only copy. Returns [] when the word has no a–z letters at all
 * (digits, punctuation) — callers fall back to the timing pulse rather than
 * inventing a shape. Segment fractions come from per-unit weights (vowels
 * linger, closures are brief) — a timing heuristic, stated as one.
 */
export function analyzeWord(w: string): VisemeSeg[] {
  const letters = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!letters) return [];
  const units: Unit[] = [];
  for (let i = 0; i < letters.length;) {
    const two = letters.slice(i, i + 2);
    if (two.length === 2 && DIGRAPHS[two]) { units.push(DIGRAPHS[two]); i += 2; continue; }
    units.push(letterUnit(letters[i], i)); i += 1;
  }
  const total = units.reduce((a, u) => a + u.weight, 0) || 1;
  const segs: VisemeSeg[] = [];
  let f = 0;
  for (const u of units) {
    const span = u.weight / total, each = span / u.opens.length;
    for (const open of u.opens) {
      segs.push({ f0: f, f1: f + each, cls: u.cls, open });
      f += each;
    }
  }
  if (segs.length) segs[segs.length - 1].f1 = 1; // float dust: the word ends at 1
  return segs;
}

// ═══════════════════════════════════════════════════════════════════════════
// 1 · VISEME TRACK — the speaker's mouth, shaped by letter classes
// ═══════════════════════════════════════════════════════════════════════════

export interface VisemeOpts {
  /** restrict to one line's words (words.json `line`), as talkTrack does. */
  line?: number;
  /** peak openness scale. Default 0.85 (talkTrack's gain). */
  gain?: number;
  /** syllable-pulse period (s) — the rhythm carrier inherited from
   *  talkTrack. Default 0.14. */
  rate?: number;
  /** quantise output to 0.05 steps (talkTrack parity: fewer repaint keys,
   *  same read). Default true. Closures stay exactly 0 either way. */
  quantise?: boolean;
}

interface ShapeKey { t: number; v: number; cls: VisemeClass }
interface ShapedWord { s: number; e: number; keys: ShapeKey[]; beats: number }

/** segment shaping between two keys: plunges INTO a closure (late, steep —
 *  the lips snap shut at the end of the approach), releases OUT of one
 *  fast, holds a closure shut for the first 60% of its span, and eases
 *  smootherstep everywhere else. */
function shapeBetween(a: ShapeKey, b: ShapeKey, u: number): number {
  if (a.cls === 'close') {
    if (u < 0.6) return 0;
    const r = (u - 0.6) / 0.4;
    return b.v * (1 - Math.pow(1 - r, 2));
  }
  if (b.cls === 'close') return a.v * (1 - u * u * u);
  return a.v + (b.v - a.v) * smootherstep(u);
}

/**
 * visemeTrack(words, opts) — a talk-channel ClipFn: mouth openness shaped
 * by each word's letter classes, on top of talkTrack's envelope + pulse.
 *
 * Inside a word: openness interpolates between the segments analyzeWord
 * produced (scaled by gain) — vowels open to their weight, the mouth SNAPS
 * to exactly 0 across b/p/m spans, fricative spans stay at or under the
 * narrow cap, glides sweep. The whole word is then shaped by talkTrack's
 * own grammar: a sin(πu)^0.35 attack/decay envelope (mouth settles at word
 * boundaries) and the syllable pulse at `rate`. Outside every word: 0 —
 * the mouth rests shut in the gaps, like talkTrack. Words with no letters
 * defer to talkTrack itself for their span (the timing pulse is the honest
 * fallback for "1914").
 *
 * Usage: `p.set({ mood: 'happy', ...viseme(lt) })` with
 * `const viseme = visemeTrack(T.words, { line: 7 })` — or spread it through
 * face.combineFace with blink/gaze clips (talk is its own channel; nothing
 * else in the face stack writes it).
 */
export function visemeTrack(words: ReadonlyArray<DialogueWord>, opts: VisemeOpts = {}): ClipFn {
  const gain = opts.gain ?? 0.85, rate = opts.rate || 0.14, quantise = opts.quantise !== false;
  const shaped: ShapedWord[] = [];
  const pulse: DialogueWord[] = [];
  const sorted = [...words].sort((a, b) => a.s - b.s);
  for (const w of sorted) {
    if (opts.line != null && w.line !== opts.line) continue;
    if (!(w.e > w.s)) continue;
    const segs = analyzeWord(w.w);
    if (!segs.length) { pulse.push(w); continue; }
    const keys: ShapeKey[] = segs.map((sg) => ({ t: w.s + sg.f0 * (w.e - w.s), v: sg.open * gain, cls: sg.cls }));
    const last = segs[segs.length - 1];
    keys.push({ t: w.e, v: last.open * gain, cls: 'carry' });
    shaped.push({ s: w.s, e: w.e, keys, beats: Math.max(1, Math.round((w.e - w.s) / rate)) });
  }
  return (t: number): Partial<ToonState> => {
    for (const w of pulse) {
      if (t >= w.s && t <= w.e) return { talk: talkTrack([w], t, { gain }) };
    }
    for (const w of shaped) {
      if (t < w.s || t > w.e) continue;
      const u = (t - w.s) / (w.e - w.s);
      let v = w.keys[w.keys.length - 1].v;
      for (let i = 0; i + 1 < w.keys.length; i++) {
        const a = w.keys[i], b = w.keys[i + 1];
        if (t >= a.t && t <= b.t) {
          const lu = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
          v = shapeBetween(a, b, clamp(lu));
          break;
        }
      }
      const env = Math.pow(Math.sin(Math.PI * clamp(u)), 0.35);
      const pulseF = 0.8 + 0.2 * Math.abs(Math.sin(Math.PI * u * w.beats));
      const out = v * env * pulseF;
      return { talk: quantise ? Math.round(out * 20) / 20 : out };
    }
    return { talk: 0 };
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2 · PHRASES + BREATHS — the gaps are dialogue too
// ═══════════════════════════════════════════════════════════════════════════

/**
 * phraseEnds(words, gapSecs = 0.35) — indices (into the array AS GIVEN)
 * of the words that END a phrase: the last word, a word followed by a gap
 * of at least gapSecs, or a word whose successor belongs to another line.
 * Shared by listenerTrack (nods/blinks land on phrase ends) and mirrored by
 * dialogue_plan.py (same rule, same default — the fixture tests pin both).
 */
export function phraseEnds(words: ReadonlyArray<DialogueWord>, gapSecs = 0.35): number[] {
  const out: number[] = [];
  for (let i = 0; i < words.length; i++) {
    const n = words[i + 1];
    if (!n || n.s - words[i].e >= gapSecs || (n.line !== undefined && words[i].line !== undefined && n.line !== words[i].line)) out.push(i);
  }
  return out;
}

export interface BreathEvent {
  /** when the breath starts (just after the previous word ends). */
  t: number;
  /** breath duration — the gap minus a settle beat before the next word. */
  dur: number;
  /** the silent gap the breath lives in: [gapStart, gapEnd]. */
  gapStart: number; gapEnd: number;
  /** index (into the array as given) of the word BEFORE the gap; −1 for a
   *  leading breath before the first word. */
  after: number;
  kind: 'breath';
}

export interface PauseOpts {
  /** gap (s) that earns a breath after an unpunctuated word. Default 0.45. */
  minGap?: number;
  /** gap (s) that earns a breath after a word ending in , . ? ! … —
   *  punctuation marks a planned breath, so the bar is lower. Default 0.3. */
  punctGap?: number;
}

const PUNCT_END = /[,.?!…]$/;

/**
 * pauseBeats(words, opts) — breath/inhale EVENTS in the silences: one per
 * inter-word gap at or over the threshold (punctuation-aware, see
 * PauseOpts), plus a leading breath when the first word starts late. Pure
 * data — shots decide what a breath DOES (breathTrack below is the stock
 * consumer; dialogue_plan.py emits the same events with an `inhale` SFX
 * suggestion attached). The breather is whoever speaks NEXT; attribution
 * lives in the plan, not here.
 */
export function pauseBeats(words: ReadonlyArray<DialogueWord>, opts: PauseOpts = {}): BreathEvent[] {
  const minGap = opts.minGap ?? 0.45, punctGap = opts.punctGap ?? 0.3;
  const out: BreathEvent[] = [];
  const mk = (gapStart: number, gapEnd: number, after: number) => {
    const gap = gapEnd - gapStart;
    const t = gapStart + Math.min(0.12, gap * 0.25);
    const dur = gapEnd - t - 0.05;
    if (dur >= 0.08) out.push({ t, dur, gapStart, gapEnd, after, kind: 'breath' });
  };
  if (words.length && words[0].s >= minGap) mk(0, words[0].s, -1);
  for (let i = 0; i + 1 < words.length; i++) {
    const gap = words[i + 1].s - words[i].e;
    const need = PUNCT_END.test(words[i].w.trim()) ? punctGap : minGap;
    if (gap >= need) mk(words[i].e, words[i + 1].s, i);
  }
  return out.sort((a, b) => a.t - b.t);
}

export interface BreathOpts {
  /** head-lift at the breath's peak, degrees of headTilt (negative = the
   *  head rises against the tilt axis — an inhale lifts). Default 1.1. */
  rise?: number;
  /** chest-swell squash at the peak. Default 0.008 — a breath is small. */
  swell?: number;
}

/**
 * breathTrack(events, opts) — the stock breath consumer: during each event
 * the head lifts a touch and the figure swells a touch, on a sin(πu)^1.5
 * bump (in over the first half, out over the second). Sparse: returns {}
 * outside events, so it layers over anything without zeroing channels.
 */
export function breathTrack(events: ReadonlyArray<BreathEvent>, opts: BreathOpts = {}): ClipFn {
  const rise = opts.rise ?? 1.1, swell = opts.swell ?? 0.008;
  const evs = [...events].sort((a, b) => a.t - b.t);
  return (t: number): Partial<ToonState> => {
    for (const ev of evs) {
      if (t < ev.t || t > ev.t + ev.dur) continue;
      const u = (t - ev.t) / ev.dur;
      const bump = Math.pow(Math.sin(Math.PI * clamp(u)), 1.5);
      return { headTilt: -rise * bump, squash: swell * bump };
    }
    return {};
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 3 · EMPHASIS — stressed words land on the face and head
// ═══════════════════════════════════════════════════════════════════════════

export interface EmphasisOpts {
  /** the speaker's held mood — REQUIRED for the brow punch (the brow is
   *  mood-derived; face.browEmphasis re-asserts this mood on each stressed
   *  word). Omit it and emphasis is head/squash only, no mood writes. */
  mood?: Mood;
  /** brow-punch intensity for face.browEmphasis (0..1). Default 0.8. */
  intensity?: number;
  /** head-beat size, degrees of headTilt at the peak. Default 2.6. */
  headDip?: number;
  /** set false to keep the head beat but skip the brow punch. */
  brow?: boolean;
}

/**
 * emphasisTrack(words, stressedIdx, opts) — head/brow beats on stressed
 * words. stressedIdx are indices into the words array AS GIVEN (the plan
 * tool emits exactly these). Per stressed word: a beat that lands ON the
 * word's onset — headTilt pulses to headDip peaking 0.07 s in, squash dips
 * −0.022 with it (moodCue's accent vocabulary), both gone by word end +
 * 0.12 s. With opts.mood, face.browEmphasis ALSO re-asserts the mood's
 * brow on each onset; the two accents SUM (clamped) — layered beats are
 * how hand animation stacks emphasis, and the clamp keeps the sum sane.
 * Sparse outside beats ({}), so it layers over a base pose safely; with
 * the brow enabled the brow clip's own channels (mood/blink) pass through
 * everywhere, as browEmphasis holds the mood.
 */
export function emphasisTrack(words: ReadonlyArray<DialogueWord>, stressedIdx: ReadonlyArray<number>, opts: EmphasisOpts = {}): ClipFn {
  const headDip = opts.headDip ?? 2.6;
  const beats = stressedIdx
    .filter((i) => i >= 0 && i < words.length)
    .map((i) => words[i])
    .sort((a, b) => a.s - b.s);
  const brow = opts.mood && opts.brow !== false
    ? browEmphasis(opts.mood, beats.map((w) => w.s), { intensity: opts.intensity ?? 0.8 })
    : null;
  const beatAt = (t: number): { headTilt: number; squash: number } | null => {
    let best: { headTilt: number; squash: number } | null = null;
    for (const w of beats) {
      const from = w.s - 0.05, peak = w.s + 0.07, to = Math.min(w.e + 0.12, w.s + 0.36);
      if (t < from || t > to) continue;
      const u = t < peak ? smootherstep((t - from) / (peak - from)) : 1 - smootherstep((t - peak) / ((to - peak) || 1e-6));
      const cand = { headTilt: headDip * u, squash: -0.022 * u };
      if (!best || cand.headTilt > best.headTilt) best = cand;
    }
    return best;
  };
  return (t: number): Partial<ToonState> => {
    const beat = beatAt(t);
    if (!brow) return beat ?? {};
    const base = brow(t);
    if (!beat) return base;
    return {
      ...base,
      headTilt: clamp((base.headTilt ?? 0) + beat.headTilt, -6, 9),
      squash: clamp((base.squash ?? 0) + beat.squash, -0.09, 0.03),
    };
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 4 · LISTENER — dialogue is two characters
// ═══════════════════════════════════════════════════════════════════════════

export interface ListenerOpts {
  /** the side the SPEAKER stands on, reactCue's convention (1 = screen
   *  right of the listener). Default 1. Ignored when `look` is given. */
  dir?: 1 | -1;
  /** pupil target toward the speaker. Default [0.55·dir, 0.04]. */
  look?: [number, number];
  /** gap (s) that ends a phrase (the nod/blink anchor rule). Default 0.35. */
  phraseGap?: number;
  /** seconds after a phrase end when the micro-nod PEAKS. Default 0.1 —
   *  inside the ~0.15 s window in which a listener's nod reads as a
   *  response to THAT phrase, not the next one. */
  nodDelay?: number;
  /** micro-nod size, degrees of headTilt. (There is no head-pitch channel;
   *  a small tilt pulse is this engine's acknowledgement beat — the same
   *  accent vocabulary as moodCue's +2°.) Default 1.6. */
  nodDeg?: number;
  /** micro-nod width (s). Default 0.24. */
  nodSecs?: number;
  /** blink cadence seed for face.blinkTrack. Default 7. */
  seed?: number;
  /** blink-rate multiplier. Default 0.9 (listeners blink a touch slower). */
  blinkRate?: number;
  /** seeded gaze drift between phrases, ± pupil units — the eyes wander a
   *  little, then re-fixate on the speaker at each phrase start (via
   *  face.gazeTrack keys). Default 0.06. 0 = a locked stare. */
  drift?: number;
}

/**
 * listenerTrack(words, opts) — the NON-speaker's half of a dialogue: the
 * words are the SPEAKER's (the line being listened to). Composed entirely
 * from face.ts (combineFace over blinkTrack + gazeTrack + a nod clip):
 *   · GAZE held on the speaker (gazeTrack keys at each phrase start, with
 *     a small seeded drift between phrases — eyes wander, then return);
 *   · BLINKS on phrase ends (blinkTrack anchors — listeners blink at
 *     clause boundaries) over a slow ambient cadence;
 *   · MICRO-NODS peaking nodDelay after each phrase end — the listener's
 *     "mm-hm" that tells the speaker (and the audience) the line landed.
 * Writes look/headTurn (gaze), blink, headTilt (nods) — never talk: the
 * listener's mouth stays shut, which is half of what makes the speaker
 * read as speaking. Layer it UNDER the listener's expression clip with
 * face.combineFace (expression last, per face.ts's ordering rule).
 */
export function listenerTrack(words: ReadonlyArray<DialogueWord>, opts: ListenerOpts = {}): ClipFn {
  const dir = opts.dir ?? 1;
  const baseLook: [number, number] = opts.look ?? [0.55 * dir, 0.04];
  const gap = opts.phraseGap ?? 0.35;
  const nodDelay = opts.nodDelay ?? 0.1, nodDeg = opts.nodDeg ?? 1.6, nodSecs = opts.nodSecs ?? 0.24;
  const drift = opts.drift ?? 0.06;
  const ends = phraseEnds(words, gap);
  const endTimes = ends.map((i) => words[i].e);
  const startTimes = [0, ...ends.slice(0, -1).map((i) => words[i + 1].s)];
  // seeded drift: a lib.rnd hash walk by phrase index — stable under any
  // evaluation order, unrelated patterns per phrase.
  const seed = opts.seed ?? 7;
  const gaze = gazeTrack(startTimes.map((t, k) => ({
    t,
    look: [clamp(baseLook[0] + (rnd(seed * 31 + k) - 0.5) * 2 * drift, -1, 1),
           clamp(baseLook[1] + (rnd(seed * 57 + k) - 0.5) * drift, -1, 1)] as [number, number],
  })));
  const blink = blinkTrack({ seed: opts.seed ?? 7, rate: opts.blinkRate ?? 0.9, anchors: endTimes });
  const nod: ClipFn = (t: number): Partial<ToonState> => {
    let v = 0;
    for (const te of endTimes) {
      const c = te + nodDelay, half = nodSecs / 2;
      const dt = Math.abs(t - c);
      if (dt < half) v = Math.max(v, nodDeg * (1 - smootherstep(dt / half)));
    }
    return v > 0 ? { headTilt: v } : {};
  };
  return combineFace(blink, gaze, nod);
}
