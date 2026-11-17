// example.ts — Agent 15's staged example scene (shots.ts style): ONE
// character crossing a clearing, told entirely with the advanced
// movement set. QA renders this later; moves.test.mjs executes the
// timeline headlessly today and asserts every sampled state is finite.
//
// Story: Finn hears something behind him (TURN 180), crawls under a
// fallen branch (CRAWL), climbs onto a stump to look around — staged
// here as SIT DOWN on the stump to rest, STAND UP, PUSH the branch
// aside, then cross the stream on a log (BALANCE).
//
// Staging notes for the rendering seat:
//   - Shoot at fov 36 from ~7 m, Finn at [0, g, 2], stump prop at his
//     right; branch = PROPS.log across the path at the crawl beat; the
//     stream log is a second PROPS.log under the balance beat.
//   - After the turn beat, the BASE layer holds pivotTurnEndState() — that
//     is the flip:true you see in every later beat's base below. The
//     clip asserts facing only while it runs; holding it is the shot's
//     job (controller BASE layer, seam S1).
//   - The sit seat (0.45 m) must match the stump prop's height; the
//     push heave and the branch prop's slide share heavePulse's
//     (rate 0.5, sync 0) — Agent 20 drives the prop from the same wave.

import { mergePartials } from '../../template/src/core/clips';
import type { ClipFn } from '../../template/src/core/clips';
import {
  balanceClip, crawlClip, pushClip, sitDownClip, sitEndState, standUpClip,
  pivotTurnClip, pivotTurnEndState,
} from '../../template/src/core/moves';
import type { ToonState } from '../../template/src/core/toon';

export const EXAMPLE_SPAN = 16; // seconds

interface Beat { from: number; clip: ClipFn; base: Partial<ToonState> }

const turned: Partial<ToonState> = { mood: 'neutral', ...pivotTurnEndState({ angle: 180 }) };
const BEATS: Beat[] = [
  { from: 0.0, clip: pivotTurnClip({ angle: 180, dur: 1.0 }), base: { mood: 'surprise' } },
  { from: 1.2, clip: crawlClip({ rate: 0.7, effort: 0.5 }), base: turned },
  { from: 4.4, clip: sitDownClip({ seat: 0.45, dur: 1.15 }), base: turned },
  { from: 5.55, clip: () => ({}), base: { ...turned, ...sitEndState({ seat: 0.45 }) } },
  { from: 10.0, clip: standUpClip({ seat: 0.45, dur: 1.15 }), base: turned },
  { from: 11.4, clip: pushClip({ rate: 0.5, load: 0.7, reach: 0.8 }), base: turned },
  { from: 14.2, clip: balanceClip({ wobble: 0.7, seed: 3 }), base: turned },
];

/** The merged ToonState for Finn at local time lt (pure; seek-safe). */
export function exampleTimeline(lt: number): Partial<ToonState> {
  let beat = BEATS[0];
  for (const b of BEATS) if (lt >= b.from) beat = b;
  return mergePartials(beat.base, beat.clip(lt - beat.from));
}
