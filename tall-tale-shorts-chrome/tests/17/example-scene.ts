// example-scene.ts — Agent 17's staged example: ONE shot composed the way a
// project's shots.ts will compose acting.ts performances inside OP.draw
// (v6 wave, seam S1). Two characters, one small story:
//
//   lt 0.0–2.6   HERO hears something in the trees: suspicion_narrow.
//   lt 2.6–6.0   a shadow moves — fear_tremble_build, the scare at ~5.25.
//   lt 6.0–8.8   it was only FRIEND, lost and delighted: relief_exhale.
//   lt 6.2–9.4   FRIEND cracks up at the hero's face: laughing_fit,
//                over a phase-offset idle_breathe so the two bodies
//                never sync (cliplib idle, Agent 09).
//
// The hero's three performances are sequenced with chainActing (hard cuts
// at 2.6 / 6.0 — in a real film each cut gets a blink beat or a camera
// move; the beats line up here because the scare's shock hold ends the
// fear segment and relief opens on hiked shoulders). In a real shots.ts
// each returned partial lands in p.set({ ...state }) exactly once per
// character per frame; this file stays engine-free (no three import) so
// the unit test can smoke-run it and a later QA seat can render it as-is.
import { mergePartials } from '../../template/src/core/clips.ts';
import {
  chainActing, fearTrembleBuildClip, laughingFitClip, reliefExhaleClip,
  suspicionNarrowClip,
} from '../../template/src/core/acting.ts';
import { idleBreatheClip } from '../../template/src/core/cliplib.ts';
import type { ToonState } from '../../template/src/core/toon.ts';

const heroChain = chainActing([
  { fn: suspicionNarrowClip, duration: 2.6 },
  { fn: fearTrembleBuildClip, duration: 3.4 },
  { fn: reliefExhaleClip, duration: 2.8 },
]);

export const EXAMPLE_DURATION = 9.4;

/** The hero's full ToonState contribution at shot-local time lt. */
export function heroStateAt(lt: number): Partial<ToonState> {
  return heroChain.fn(lt);
}

/** The friend: off-beat idle throughout; one laughing fit as the hero
 *  realises. The fit is layered OVER the idle (mergePartials, disjoint
 *  channels win per field) exactly as a shots.ts acting layer would be. */
export function friendStateAt(lt: number): Partial<ToonState> {
  const idle = idleBreatheClip(lt + 1.1);
  if (lt >= 6.2 && lt < 9.4) return mergePartials(idle, laughingFitClip(lt - 6.2));
  return idle;
}
