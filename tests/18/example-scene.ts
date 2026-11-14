// example-scene.ts — Agent 18's staged example: ONE shot composed the way a
// project's shots.ts will compose gestures.ts entries inside OP.draw (v6
// wave, seam S1). Two characters, a greeting that goes wrong:
//
//   lt 0.0–2.2   HERO waves hello; FRIEND idles.
//   lt 2.4–4.4   FRIEND beckons HERO over.
//   lt 4.6–7.7   FRIEND counts on fingers (the plan!); HERO strokes chin.
//   lt 7.9–10.4  BOTH applaud the plan (5 beats).
//   lt 10.6–12.9 HERO facepalms (…the plan is terrible); FRIEND shrugs,
//                then folds arms and waits, unimpressed.
//
// Layering follows the frozen LAYER_ORDER (clips.ts): idle base first, the
// gesture above it — mergePartials, later wins per field; the gestures'
// channels are disjoint from the idle's by design. In a real shots.ts each
// returned partial lands in p.set({ ...state }) exactly once per character
// per frame; this file stays engine-free (no three import) so the unit
// test can smoke-run it and a later QA seat can render it as-is.
import { mergePartials } from '../../template/src/core/clips.ts';
import { idleBreatheClip } from '../../template/src/core/cliplib.ts';
import {
  applaudClip, armsCrossedClip, beckonClip, chinStrokeClip, countClip,
  facepalmGestureClip, shrugGestureClip, waveHelloClip,
} from '../../template/src/core/gestures.ts';
import type { ToonState } from '../../template/src/core/toon.ts';

export const EXAMPLE_DURATION = 13.2;

/** The hero's full ToonState contribution at shot-local time lt. */
export function heroStateAt(lt: number): Partial<ToonState> {
  const idle = idleBreatheClip(lt);
  if (lt < 2.2) return mergePartials(idle, waveHelloClip(lt, { wags: 3 }));
  if (lt < 4.6) return idle;
  if (lt < 7.7) return mergePartials(idle, chinStrokeClip(lt - 4.6, { strokes: 3 }));
  if (lt < 10.4) return mergePartials(idle, applaudClip(lt - 7.9, { beats: 5 }));
  if (lt < 12.9) return mergePartials(idle, facepalmGestureClip(lt - 10.6));
  return idle;
}

/** The friend: phase-offset idle; beckons, counts, applauds, shrugs. */
export function friendStateAt(lt: number): Partial<ToonState> {
  const idle = idleBreatheClip(lt + 1.7);
  if (lt < 2.4) return idle;
  if (lt < 4.4) return mergePartials(idle, beckonClip(lt - 2.4, { side: -1, curls: 3 }));
  if (lt < 7.7) return mergePartials(idle, countClip(lt - 4.6, { side: -1 }));
  if (lt < 10.4) return mergePartials(idle, applaudClip(lt - 7.9, { beats: 5 }));
  if (lt < 12.6) return mergePartials(idle, shrugGestureClip(lt - 10.9));
  return mergePartials(idle, armsCrossedClip(lt - 11.3));
}
