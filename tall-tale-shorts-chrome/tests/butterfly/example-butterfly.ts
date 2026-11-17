// example-butterfly.ts — the BUTTERFLY seat's staged example: ONE discovery
// beat (~18 s) composed the way a project's shots.ts will compose
// butterfly.ts inside its draw(t) — Finn in a meadow notices a butterfly,
// it leads him a few steps, circles his head, then leaves for a tree.
//
//   lt 0–3    PERCH    butterfly on a foreground flower, wings slow-folding
//   lt 3–7    LEAD     followPath: flower → over the grass → the wander start
//   lt 7–11   CIRCLE   wanderPath around a point above Finn's head
//   lt 11–15  DEPART   followPath: wander end → off to the tree
//   lt 15+    PERCH    landed on the tree, folding again
//
// This file stays engine-free (no three import) so the unit test can
// smoke-run it and a later QA seat can render it as-is inside a real
// shots.ts: discoveryAt(lt) returns exactly the pose the shot would apply,
// drawDiscovery(g, lt) paints it onto the shot's 2D canvas.
//
// SEAMS: positions are continuous by construction — each flight path is
// built to start/end exactly on its neighbours' anchor poses (the wander
// segment's own at(0)/at(4) poses become the flight paths' endpoints),
// and every flight beat carries flapT0 so ONE wing clock runs across the
// whole beat (flap phase and bob agree at every seam). The perch↔flight
// seams are exact in x and within one bob amplitude (≤7 units on a
// 1408-tall frame) in y — the wing pose changes at the same instant,
// which is precisely the takeoff/landing read. Speeds are fitted after
// measuring path length (probe build → rebuild at length/seconds), the
// deterministic way to time-box an arc-length path.
import {
  drawButterflyPose, followPath, wanderPath, perchAt,
} from '../../template/src/core/butterfly.ts';
import type { ButterflyPose, Pt } from '../../template/src/core/butterfly.ts';

/** Stage plane (1280 × 1408 toon canvas, y down). */
export const FLOWER: Pt = { x: 300, y: 1080 };
export const FINN_ORBIT: Pt = { x: 660, y: 600 };
export const TREE: Pt = { x: 1060, y: 430 };

const wander = wanderPath({ anchor: FINN_ORBIT, radius: 120, flapT0: 7 });
const W0 = wander.at(0);   // where the circle beat starts (lt 7)
const W4 = wander.at(4);   // where the circle beat ends (lt 11)

/** Build a follow path time-boxed to `secs`: probe for length, rebuild. */
function timedPath(points: Pt[], secs: number, flapT0: number) {
  const probe = followPath(points, { flapT0 });
  return followPath(points, { speed: probe.length / secs, flapT0 });
}
const leadIn = timedPath([FLOWER, { x: 470, y: 830 }, { x: W0.x, y: W0.y }], 4, 3);
const depart = timedPath([{ x: W4.x, y: W4.y }, { x: 880, y: 470 }, TREE], 4, 11);

export type DiscoveryBeat = 'perch-flower' | 'lead' | 'circle' | 'depart' | 'perch-tree';

export function discoveryAt(lt: number): { pose: ButterflyPose; beat: DiscoveryBeat } {
  if (lt < 3) return { pose: perchAt(FLOWER, lt, { foldPeriod: 7 }), beat: 'perch-flower' };
  if (lt < 7) return { pose: leadIn.at(lt - 3), beat: 'lead' };
  if (lt < 11) return { pose: wander.at(lt - 7), beat: 'circle' };
  if (lt < 15) return { pose: depart.at(lt - 11), beat: 'depart' };
  return { pose: perchAt(TREE, lt - 15, { foldPeriod: 7, dir: -1 }), beat: 'perch-tree' };
}

/** Paint the beat's butterfly onto the shot canvas (monarch, story size). */
export function drawDiscovery(g: CanvasRenderingContext2D, lt: number): void {
  drawButterflyPose(g, discoveryAt(lt).pose, { palette: 'monarch', size: 1.15 });
}
