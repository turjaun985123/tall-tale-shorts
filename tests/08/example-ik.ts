// EXAMPLE (staged, NOT rendered — no captures in Phase 2): the four ways a
// shot consumes core/ik.ts. In a shipped project this file lives in the
// project's src/ and imports './core/ik'; staged here it imports the
// work-copy path so it runs as-is:
//   bun tests/08/example-ik.ts
//
// Staging note: every target below is a point on the ACTING character's
// own 512×1024 toon plane. In a real film the shot projects the prop /
// partner / bird position onto that plane first (the same discipline as
// cutouts()); ik.ts then turns the point into set() state.
import { handTarget, footTarget, headLookAt } from '../../template/src/core/ik.ts';

// --- Beat 1 — Finn reaches for the cup on the stump -------------------------
// The cup sits at stage (430, 470) on Finn's plane. No hand-rolled angles:
// the solver returns a fragment for his ONE set() call (seam S1).
const reach = handTarget({ side: 'R', target: { x: 430, y: 470 } });
console.log('reach cup  set():', JSON.stringify(reach.state),
  '| reached:', reach.result.reached, '| clamped:', reach.result.clamped);

// --- Beat 2 — Finn and Mira hold hands (the Agent 19 pattern) ---------------
// Both characters aim one hand at the SAME grip point; the shot aligns
// their planes so the point is shared stage space. Each solves on its own
// rig, from its own shoulder. Close-in two-hand targets pass an
// OUT-AND-DOWN pole: with the default straight-down pole the solver picks
// the lowest elbow, which for a near target is the across-the-body branch.
const grip = { x: 256, y: 500 };
const finnHand = handTarget({ side: 'L', target: grip, poleDir: { x: -1, y: 0.35 } });
const miraHand = handTarget({ side: 'R', target: grip, poleDir: { x: 1, y: 0.35 } });
console.log('hold hands finn set():', JSON.stringify(finnHand.state), '| reached:', finnHand.result.reached);
console.log('hold hands mira set():', JSON.stringify(miraHand.state), '| reached:', miraHand.result.reached);

// --- Beat 3 — Finn spots the bird -------------------------------------------
// headLookAt's result IS ToonState fields — it spreads straight into the
// same set() call as the reach, so one pose carries body + gaze.
const gaze = headLookAt({ x: 256, y: 178 }, { x: 90, y: 120 });
console.log('look at bird, composed set():', JSON.stringify({ ...reach.state, ...gaze }));

// --- Beat 4 — a step up onto the platform ------------------------------------
// footTarget returns ankle MATH only (conflict F2: drawn legs stay v5's
// footless procedural lines). The ankle/knee positions + flags are what a
// step planner (Agents 11/15) consumes to place the stride.
const step = footTarget({ side: 'R', target: { x: 352, y: 962 } });
console.log('step up    ankle:', JSON.stringify(step.ankle), '| knee:', JSON.stringify(step.knee),
  '| reached:', step.result.reached, '| hip/knee angles:', step.result.a1.toFixed(2), step.result.a2.toFixed(2));
