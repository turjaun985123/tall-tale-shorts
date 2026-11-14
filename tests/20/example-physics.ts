// Agent 20 — staged example scene (NOT rendered; QA renders it at
// integration). A shots.ts-style scene: Finn's grip carries a berry
// basket, he tosses a berry to the bird, it bounces and settles; a
// dropped acorn rolls away; a hanging lantern swings as a pendulum.
// Every position below is a pure function of shot-local time lt —
// the prop draws are illustrative PropFn-style calls showing where
// physics samples plug into hold()/at() staging.
//
// Run the numeric trace:  bun tests/20/example-physics.ts
import { ballisticArc, dropAndSettle, rollCircle, pendulum, propCarry, throwRelease } from '../../template/src/core/physics';

const FLOOR = 1000;

// --- Beat 1 (lt 0–1.2): Finn carries a berry in his right grip -------
// Grip path authored as closed forms (a gentle swing while walking):
//   pos(t) = (430 + 30 sin(2π t / 0.8), 560 + 12 sin(4π t / 0.8))
//   vel(t) = the analytic derivative — never finite differences.
const gripPos = (t: number) => ({ x: 430 + 30 * Math.sin((2 * Math.PI * t) / 0.8), y: 560 + 12 * Math.sin((4 * Math.PI * t) / 0.8) });
const gripVel = (t: number) => ({ x: 30 * ((2 * Math.PI) / 0.8) * Math.cos((2 * Math.PI * t) / 0.8), y: 12 * ((4 * Math.PI) / 0.8) * Math.cos((4 * Math.PI * t) / 0.8) });
const carry = propCarry(gripPos, { velFn: gripVel, offset: { x: 0, y: 18 } });

// --- Beat 2 (lt 1.2–~4.4): the toss — released, bounces, settles -----
const toss = throwRelease(carry, 1.2, { floorY: FLOOR, e: 0.45, g: 2400 });

// --- Beat 3: an acorn knocked off the branch drops and rolls ---------
const acornDrop = dropAndSettle({ x: 700, y: 300 }, { vel0: { x: 60, y: 0 }, floorY: FLOOR, e: 0.3, g: 2400 });
const acornRoll = rollCircle({ x0: acornDrop.restPos.x, floorY: FLOOR, radius: 22, v0: 260, decel: 180 });

// --- Beat 4: the lantern on the branch swings, damped ----------------
const lantern = pendulum({ anchor: { x: 180, y: 210 }, length: 150, theta0: 0.28, damping: 0.12, g: 2400 });

// A shot's draw step would sample exactly like this (lt = shot-local t):
export function sampleScene(lt: number) {
  const berry = toss.at(lt); // phase: carry → fall → bounce → rest
  const acorn = lt < acornDrop.restT ? acornDrop.at(lt) : acornRoll.at(lt - acornDrop.restT);
  const lamp = lantern.at(lt);
  return { berry, acorn, lamp };
}

// Numeric trace (proof the scene evaluates; not a render).
for (const lt of [0, 0.6, 1.2, 1.6, 2.2, 3.0, 4.4, 8.0]) {
  const s = sampleScene(lt);
  const f = (v: { x: number; y: number }) => `(${v.x.toFixed(1)}, ${v.y.toFixed(1)})`;
  console.log(`lt=${lt.toFixed(1)} berry ${s.berry.phase} ${f(s.berry.pos)} | acorn ${f(s.acorn.pos)} | lantern bob ${f(s.lamp.bob)}`);
}
console.log('toss events:', toss.events.map((e) => `${e.type}@${e.t.toFixed(2)}`).join(' '));
console.log('toss rest:', `t=${toss.restT.toFixed(2)}`, toss.restPos);
console.log('acorn: drop rest t=', acornDrop.restT.toFixed(2), 'then rolls', acornRoll.distance.toFixed(1), 'units, stops at roll t=', acornRoll.stopT.toFixed(2));
