// example-scene.ts — Agent 09's staged example: ONE shot composed the way a
// project's shots.ts will compose cliplib entries inside OP.draw (v6 wave,
// seam S1). Two characters, one beat:
//
//   lt 0.0–2.0   HERO idles (breath + wandering gaze), FRIEND idles off-beat.
//   lt 2.0–3.35  a shout off-screen: HERO startles (startle_clip, hit 2.45).
//   lt 3.4–5.6   HERO points at FRIEND and delivers the line (point_clip +
//                talk_loop on the shot's real word timings).
//   lt 3.6–4.95  FRIEND cracks up (laugh_clip) while HERO is still pointing.
//   lt 5.6–6.5   both settle back to idle.
//
// Layering follows the frozen LAYER_ORDER (clips.ts): base/idle first, then
// the acting clip, then the face/talk channel — mergePartials, later wins
// per field, and the channels here are disjoint by design. In a real
// shots.ts each returned partial lands in p.set({ ...state }) exactly once
// per character per frame; this file stays engine-free (no three import) so
// the unit test can smoke-run it and a later QA seat can render it as-is.
import { mergePartials } from '../../template/src/core/clips.ts';
import {
  idleBreatheClip, idleLookAroundClip, laughClip, makeTalkLoop,
  pointClip, startleClip,
} from '../../template/src/core/cliplib.ts';
import type { TalkWord } from '../../template/src/core/motion.ts';
import type { ToonState } from '../../template/src/core/toon.ts';

/** The hero's line, word-timed (in a project these come from words.json). */
export const WORDS: TalkWord[] = [
  { s: 3.6, e: 4.0, line: 0 },
  { s: 4.15, e: 4.6, line: 0 },
  { s: 4.75, e: 5.3, line: 0 },
];
const talk = makeTalkLoop(WORDS);

export const EXAMPLE_DURATION = 6.5;

/** The hero's full ToonState contribution at shot-local time lt. */
export function heroStateAt(lt: number): Partial<ToonState> {
  const idle = mergePartials(idleBreatheClip(lt), idleLookAroundClip(lt));
  if (lt < 2.0) return idle;
  if (lt < 3.35) return mergePartials(idle, startleClip(lt - 2.0)); // hit lands at 2.45
  if (lt < 5.6) {
    // points screen-left at the friend while the line plays
    return mergePartials(idle, pointClip(lt - 3.4, { dir: -1 }), talk.fn(lt));
  }
  return idle;
}

/** The friend: phase-offset idle so the two breaths never sync; one laugh. */
export function friendStateAt(lt: number): Partial<ToonState> {
  const idle = idleBreatheClip(lt + 1.1);
  if (lt >= 3.6 && lt < 4.95) return mergePartials(idle, laughClip(lt - 3.6));
  return idle;
}
