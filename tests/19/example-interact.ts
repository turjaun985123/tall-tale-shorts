// Agent 19 — staged example scene for interact.ts (NOT rendered; QA renders
// this beat structure at integration). It is written the way a project's
// src/shots.ts would consume the pairs:
//
//   const pair = handshake({ a: placeA, b: placeB });
//   // per frame t (pair-local):
//   finn.at(originX + (pair.posA(t).x - originPairX) * PAIR_UNIT_M, 0, z);
//   mira.at(originX + (pair.posB(t).x - originPairX) * PAIR_UNIT_M, 0, z);
//   finn.set({ ...pair.a(lt) });
//   mira.set({ ...pair.b(lt) });
//
// Placements are built with placeMetres() from the same numbers the shot
// passes to toon.at() / the Toon constructor, so pair frame and world
// can never drift apart. Staging distances are interaction distances
// (feet centres ≈ 340 pair units ≈ 0.60 m): hand contact across a
// 650-unit gap is out of both partners' 230-unit reach, and the solver
// says so instead of stretching. Run: bun tests/19/example-interact.ts
import {
  PAIR_UNIT_M, placeMetres, handshake, handoff, carryTogether, pointTogether,
} from '../../template/src/core/interact';
import { walkPhase } from '../../template/src/core/motion';

// ---- cast -----------------------------------------------------------------
// Finn: kid-height fox, 1.35 m (look.kid raises `by` by 190, exactly like
// handTarget documents). Mira + Piotr: adults, 1.75 m.
const finnPlace = { ...placeMetres(-0.31, 0, 1.35), by: 190 };
const miraPlace = placeMetres(0.29, 0, 1.75);
const piotrPlace = placeMetres(0.90, 0, 1.75);
// for the handoff Mira CROUCHES toward Finn (by +130 drops her upper
// body): the double-grip point has to sit inside BOTH reaches, and a
// standing adult's shoulder is too high above a kid's for that lens.
const miraCrouch = { ...miraPlace, by: 130 };

// ---- beat 0 (cold open): they meet (handshake, mixed heights) -------------
// contactHeight 430: the grip rides low enough for Finn's reach.
const meet = handshake({ a: finnPlace, b: miraPlace, contactHeight: 430, duration: 3 });

// ---- beat 1: they spot the injured bird (pointTogether, moving target) ----
const birdAt = (t: number) => ({ x: 1150 - t * 90, y: 240 + t * 26 }); // pair frame: gliding down-left
const spot = pointTogether({ a: finnPlace, b: miraPlace, target: birdAt(0), targetAt: birdAt, duration: 3 });

// ---- beat 2: Mira hands Finn the berry basket (handoff, a = giver) --------
// the basket's painter reaches 80 stage units from its grip — inside the
// 200-unit reach contract, so handoff accepts it.
const basket = handoff({ a: miraCrouch, b: finnPlace, duration: 3.6, objectReach: 80 });

// ---- beat 3: Mira + Piotr carry the bird's crate (carryTogether) ----------
// the shot advances both toons by `dist` metres and feeds the SAME
// distance-derived phase in — the locomotion contract (walkPhase).
const crate = carryTogether({ a: miraPlace, b: piotrPlace, duration: 4, stride: 0.35 * 1.75 });

const fmt = (v: unknown) => JSON.stringify(v);
function frame(label: string, whoA: string, stA: unknown, whoB: string, stB: unknown, extra = '') {
  console.log(`${label}\n  ${whoA} set(): ${fmt(stA)}\n  ${whoB} set(): ${fmt(stB)}${extra}`);
}

console.log('== beat 0: meet (handshake, mixed heights — contactHeight lowered for Finn) ==');
frame('t=contact', 'finn', meet.a(meet.contactAt + 0.4), 'mira', meet.b(meet.contactAt + 0.4),
  `\n  contact point: ${fmt(meet.contactPoint(meet.contactAt + 0.4))}`);

console.log('== beat 1: spot the bird (pointTogether) ==');
frame('t=raise done', 'finn', spot.a(spot.contactAt + 0.2), 'mira', spot.b(spot.contactAt + 0.2),
  `\n  bird at: ${fmt(birdAt(spot.contactAt + 0.2))}`);

console.log('== beat 2: the basket changes hands (handoff; mira crouched, a = giver) ==');
for (const t of [0.4, basket.contactAt, basket.duration - 0.2]) {
  frame(`t=${t.toFixed(1)} holder=${basket.holderAt(t)}`, 'mira', basket.a(t), 'finn', basket.b(t),
    `\n  object at: ${fmt(basket.objectAt(t))}  gripA(mira) ${fmt(basket.gripA(t))}  gripB(finn) ${fmt(basket.gripB(t))}`);
}

console.log('== beat 3: carry the crate (carryTogether, phase from distance) ==');
for (const dist of [0, 0.7, 1.4]) {
  const phase = walkPhase(dist, 0.35 * 1.75);
  const t = dist / 1.0; // pair-local time at speed 1.0 m/s
  frame(`dist=${dist.toFixed(1)}m phase=${phase.toFixed(2)}`, 'mira', crate.a(t, { phase }), 'piotr', crate.b(t, { phase }),
    `\n  shot at(): mira x += ${dist.toFixed(2)}m, piotr x += ${dist.toFixed(2)}m (same dist — placements stay paired)` +
    `\n  crate ends: mira ${fmt(crate.gripA(t, { phase }))}  piotr ${fmt(crate.gripB(t, { phase }))}  tilt ${crate.objectAt(t, { phase }).angleDeg.toFixed(2)}°`);
}

console.log(`\nPAIR_UNIT_M = ${PAIR_UNIT_M} — posA/posB pair offsets × this = metres for toon.at().`);
