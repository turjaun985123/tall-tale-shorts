// Agent 08 — ik.ts unit tests (pure, no captures).
// Run: bun tests/08/ik.test.mjs
// Every expected value is hand-computed from drawToon's arm() formula
// (toon.ts): elbow = root + lenA*(side*sin(a1), cos(a1)),
// hand = elbow + lenB*(side*sin(a1+a2), cos(a1+a2)), degrees, y down.
import { fkChain, fkArm, twoBoneIK, legIK, shoulderRoot, hipRoot, handTarget, footTarget, headLookAt, HEAD_LOOK } from '../../template/src/core/ik.ts';

let pass = 0, fail = 0;
const near = (a, b, eps = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= eps;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log(`FAIL: ${name}`); } }
function nearPt(name, p, x, y, eps = 1e-6) { ok(`${name} (got ${p.x.toFixed(4)},${p.y.toFixed(4)} want ${x},${y})`, near(p.x, x, eps) && near(p.y, y, eps)); }

// ---- FK ground truth: rest pose [8, 6] on the right shoulder (322, 376) ----
// elbow = (322 + 118*sin8°, 376 + 118*cos8°); hand = elbow + 112*(sin14°, cos14°)
{
  const { elbow, hand } = fkArm({ x: 322, y: 376 }, 118, 112, [8, 6], 1);
  nearPt('fk rest elbow', elbow, 322 + 118 * Math.sin(8 * Math.PI / 180), 376 + 118 * Math.cos(8 * Math.PI / 180), 1e-9);
  nearPt('fk rest hand', hand, 322 + 118 * Math.sin(8 * Math.PI / 180) + 112 * Math.sin(14 * Math.PI / 180),
    376 + 118 * Math.cos(8 * Math.PI / 180) + 112 * Math.cos(14 * Math.PI / 180), 1e-9);
  const L = fkArm({ x: 190, y: 376 }, 118, 112, [8, 6], -1);
  ok('fk left mirrors x', near(L.elbow.x, 190 - 118 * Math.sin(8 * Math.PI / 180), 1e-9) && near(L.elbow.y, elbow.y, 1e-9));
  const viaChain = fkChain({ x: 322, y: 376 }, 118, 112, 8, 6, 1);
  ok('fkChain == fkArm', viaChain.hand.x === hand.x && viaChain.hand.y === hand.y);
}

// ---- 3-4-5 triangle: lenA 3, lenB 4, target straight down at distance 5 ----
// cos α = (9+25−16)/(2*3*5) = 0.6 → α = 53.1301024°; pole tie -> a2 >= 0 branch:
// a1 = −α, elbow (−2.4, 1.8), forearm absolute atan2(2.4, 3.2) = 36.86989765°, a2 = 90 exactly.
{
  const r = twoBoneIK({ x: 0, y: 0 }, 3, 4, { x: 0, y: 5 });
  ok('3-4-5 a1', near(r.a1, -53.13010235415598, 1e-9));
  ok('3-4-5 a2 = 90', near(r.a2, 90, 1e-9));
  nearPt('3-4-5 elbow', r.elbow, -2.4, 1.8, 1e-9);
  nearPt('3-4-5 hand', r.hand, 0, 5, 1e-9);
  ok('3-4-5 reached/none', r.reached && r.clamped === 'none' && r.error <= 0.5);
  // scaled x50 through legIK-length numbers (150/200, target (0,250)): identical angles
  const s = twoBoneIK({ x: 0, y: 0 }, 150, 200, { x: 0, y: 250 });
  ok('3-4-5 scaled angles', near(s.a1, r.a1, 1e-9) && near(s.a2, 90, 1e-9));
}

// ---- full extension + beyond reach ----
{
  const ext = twoBoneIK({ x: 0, y: 0 }, 3, 4, { x: 0, y: 7 });
  ok('extension a1/a2 zero', ext.a1 === 0 && ext.a2 === 0 && ext.reached && ext.clamped === 'none');
  const far = twoBoneIK({ x: 0, y: 0 }, 3, 4, { x: 0, y: 9 });
  ok('far flag', far.clamped === 'far' && !far.reached);
  nearPt('far hand at max reach', far.hand, 0, 7, 1e-9);
  ok('far error = 2', near(far.error, 2, 1e-9));
}

// ---- too close: fold to min reach |lenA − lenB| ----
// lenA 4, lenB 3, target (0, 0.5): clamps to (0, 1); a1 = 0, |a2| = 180, hand (0, 1), error 0.5
{
  const r = twoBoneIK({ x: 0, y: 0 }, 4, 3, { x: 0, y: 0.5 });
  ok('near flag (error exactly 0.5 = reached boundary)', r.clamped === 'near' && r.reached);
  nearPt('near hand', r.hand, 0, 1, 1e-6);
  ok('near error 0.5', near(r.error, 0.5, 1e-6));
  ok('near fully folded', near(Math.abs(r.a2), 180, 1e-6) && near(r.a1, 0, 1e-9));
  // degenerate: target == root with equal lengths -> exact full fold, reached
  const eq = twoBoneIK({ x: 10, y: 10 }, 50, 50, { x: 10, y: 10 });
  ok('equal-length fold reaches root', eq.reached && eq.error <= 0.5);
  nearPt('eq hand', eq.hand, 10, 10, 1e-6);
}

// ---- advisory limit clamps ----
// (a) shoulder clamp: pole UP picks a1 = θ − α ≈ −121.02 for target (−150, 40);
//     limits a1 [−30, 175] clamp it to exactly −30; forearm re-aims: a2 ≈ −94.36.
{
  const r = twoBoneIK({ x: 0, y: 0 }, 118, 112, { x: -150, y: 40 }, { x: 0, y: -1 }, { limits: { a1: [-30, 175], a2: [-135, 120] } });
  ok('shoulder clamped to −30', r.a1 === -30);
  ok('shoulder clamp flag', r.clamped === 'limits' && !r.reached);
  ok('re-aimed a2 ≈ −94.36', near(r.a2, -94.36, 1.0));
  ok('a2 inside envelope', r.a2 >= -135 && r.a2 <= 120);
}
// (b) elbow clamp: target (30, 30) solves a2 ≈ +158.92 unclamped; limit ±120 bites.
{
  const free = twoBoneIK({ x: 0, y: 0 }, 118, 112, { x: 30, y: 30 });
  ok('unclamped a2 ≈ 158.92', near(free.a2, 158.92, 0.25) && free.reached);
  const r = twoBoneIK({ x: 0, y: 0 }, 118, 112, { x: 30, y: 30 }, undefined, { limits: { a2: [-120, 120] } });
  ok('elbow clamped to 120', r.a2 === 120 && r.clamped === 'limits' && !r.reached);
  ok('elbow clamp keeps a1', near(r.a1, free.a1, 1e-9));
}

// ---- pole convention: mirror elbows, deterministic tie-break ----
{
  const root = { x: 322, y: 376 }, tgt = { x: 470, y: 500 };
  const down = twoBoneIK(root, 118, 112, tgt);
  const up = twoBoneIK(root, 118, 112, tgt, { x: 0, y: -1 });
  ok('pole down elbow below pole up elbow', down.elbow.y > up.elbow.y);
  ok('pole branches bend opposite ways', Math.sign(down.a2) !== Math.sign(up.a2));
  ok('both branches reach', down.reached && up.reached);
}

// ---- round-trip grid: FK(IK(T)) == T within 0.5, both sides, both poles ----
{
  let cases = 0, worst = 0;
  for (const side of [1, -1]) for (const pole of [undefined, { x: 0, y: -1 }]) {
    const root = { x: 256 + side * 66, y: 376 };
    for (const ang of [-60, -30, 0, 30, 60, 90, 120, 150]) for (const rad of [60, 120, 180, 220]) {
      const t = { x: root.x + rad * side * Math.sin(ang * Math.PI / 180), y: root.y + rad * Math.cos(ang * Math.PI / 180) };
      const r = twoBoneIK(root, 118, 112, t, pole, { side });
      cases++;
      worst = Math.max(worst, r.error);
      if (!(r.error <= 0.5 && r.reached && r.clamped === 'none')) { ok(`grid side=${side} pole=${pole ? 'up' : 'down'} ang=${ang} rad=${rad}`, false); }
    }
  }
  ok(`grid round-trip: ${cases} cases, worst error ${worst.toExponential(2)} <= 0.5`, cases === 128 && worst <= 0.5);
}

// ---- determinism: same inputs, shuffled order, bit-identical outputs ----
{
  const calls = [
    [{ x: 0, y: 0 }, 118, 112, { x: 100, y: 150 }, 1],
    [{ x: 322, y: 376 }, 118, 112, { x: 503.09, y: 504.71 }, 1],
    [{ x: 298, y: 574 }, 210, 216, { x: 330, y: 990 }, 1],
    [{ x: 0, y: 0 }, 3, 4, { x: 0, y: 9 }, -1],
    [{ x: 0, y: 0 }, 118, 112, { x: -150, y: 40 }, -1],
    [{ x: 190, y: 376 }, 118, 112, { x: 40, y: 500 }, -1],
  ];
  const run = (list) => list.map(([rt, a, b, t, sd]) => JSON.stringify(twoBoneIK(rt, a, b, t, undefined, { side: sd })));
  const fwd = run(calls), rev = run([...calls].reverse()).reverse();
  ok('order-independent, bit-identical', JSON.stringify(fwd) === JSON.stringify(rev));
}

// ---- roots: drawToon's own numbers ----
ok('shoulderRoot R', JSON.stringify(shoulderRoot('R')) === JSON.stringify({ x: 322, y: 376 }));
ok('shoulderRoot L by=190 (kid)', JSON.stringify(shoulderRoot('L', 190)) === JSON.stringify({ x: 190, y: 566 }));
ok('hipRoot R', JSON.stringify(hipRoot('R')) === JSON.stringify({ x: 298, y: 574 }));
ok('hipRoot L by=100 rides 0.98', JSON.stringify(hipRoot('L', 100)) === JSON.stringify({ x: 214, y: 672 }));

// ---- handTarget: angle round-trip through FK, rest + reach poses ----
{
  const root = shoulderRoot('R');
  for (const pair of [[40, 30], [8, 6]]) {
    const hand = fkArm(root, 118, 112, pair, 1).hand;
    const ht = handTarget({ side: 'R', target: hand });
    ok(`handTarget recovers [${pair}]`, !!ht.state.armR && near(ht.state.armR[0], pair[0], 0.3) && near(ht.state.armR[1], pair[1], 0.3) && ht.result.reached);
    ok(`handTarget root is shoulderRoot`, ht.root.x === root.x && ht.root.y === root.y);
  }
  // [120, −40] is an elbow-UP pose (elbow above the shoulder line): the default
  // down pole still lands the hand exactly, on the mirror branch; recovering
  // the original angles takes the matching pole.
  {
    const hand = fkArm(root, 118, 112, [120, -40], 1).hand;
    const mirror = handTarget({ side: 'R', target: hand });
    ok('elbow-up pose: position round-trips on the default pole', mirror.result.reached && mirror.result.error <= 0.5);
    ok('elbow-up pose: mirror branch differs', !!mirror.state.armR && Math.abs(mirror.state.armR[0] - 120) > 1);
    const up = handTarget({ side: 'R', target: hand, poleDir: { x: 0, y: -1 } });
    ok('elbow-up pose: pole up recovers [120, −40]', !!up.state.armR && near(up.state.armR[0], 120, 0.3) && near(up.state.armR[1], -40, 0.3));
  }
  const hl = handTarget({ side: 'L', target: fkArm(shoulderRoot('L'), 118, 112, [40, 30], -1).hand });
  ok('handTarget L fills armL only', !!hl.state.armL && !hl.state.armR && hl.result.reached);
  // unreachable target: state still returned, honestly flagged
  const far = handTarget({ side: 'R', target: { x: 322, y: 900 } });
  ok('handTarget far target extends + flags', far.result.clamped === 'far' && !far.result.reached && !!far.state.armR);
}

// ---- handTarget lean: a hand drawn under lean=10 is recovered ----
{
  const root = shoulderRoot('R');
  const handState = fkArm(root, 118, 112, [40, 30], 1).hand;
  // canvas rotate(+10°) about the feet pivot (256, 1000) — drawToon's lean transform
  const th = 10 * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const rel = { x: handState.x - 256, y: handState.y - 1000 };
  const drawn = { x: 256 + rel.x * c - rel.y * s, y: 1000 + rel.x * s + rel.y * c };
  const ht = handTarget({ side: 'R', target: drawn, lean: 10 });
  ok('lean un-rotation recovers [40, 30]', !!ht.state.armR && near(ht.state.armR[0], 40, 0.3) && near(ht.state.armR[1], 30, 0.3));
}

// ---- footTarget / legIK: planted foot, step, beyond reach ----
{
  const plant = footTarget({ side: 'R', target: { x: 298, y: 1000 } });
  ok('planted foot: full extension, a2 = 0', near(plant.result.a2, 0, 1e-9) && plant.result.reached);
  nearPt('planted ankle on the ground line', plant.ankle, 298, 1000, 1e-6);
  const step = footTarget({ side: 'R', target: { x: 330, y: 990 } });
  ok('step reached', step.result.reached && step.result.error <= 0.5);
  ok('step knee bows outward (default leg pole)', step.knee.x > step.root.x);
  ok('step hip angle ≈ 16.23', near(step.result.a1, 16.23, 0.3));
  const far = footTarget({ side: 'R', target: { x: 298, y: 1100 } });
  ok('far step clamps + ankle at full extension', far.result.clamped === 'far' && !far.result.reached);
  nearPt('far ankle', far.ankle, 298, 1000, 1e-6);
  const lk = legIK(hipRoot('L'), { x: 214, y: 1000 }, { side: -1 });
  ok('legIK L planted', lk.reached && near(lk.a2, 0, 1e-9));
}

// ---- headLookAt: centre, saturation order, bounds, tilt cap ----
{
  const head = { x: 256, y: 178 };
  const c = headLookAt(head, head);
  ok('look at self = neutral', c.headTurn === 0 && c.headTilt === 0 && c.look[0] === 0 && c.look[1] === 0);
  const r = headLookAt(head, { x: 496, y: 178 }); // +240 = gazeRange
  ok('gaze saturates first', r.look[0] === 1 && r.look[1] === 0);
  ok('head follows at 240/640', near(r.headTurn, 0.375, 1e-12));
  ok('tilt trails at (240/900)*12 = 3.2', near(r.headTilt, 3.2, 1e-9));
  const down = headLookAt(head, { x: 256, y: 658 }); // the bird at the feet: look[1] carries it
  ok('down gaze = look[1] only', down.look[1] === 1 && down.headTurn === 0 && down.headTilt === 0);
  const far = headLookAt(head, { x: -5000, y: 178 });
  ok('far left saturates all bounds', far.look[0] === -1 && far.headTurn === -1 && far.headTilt === -HEAD_LOOK.tiltMax);
  const diag = headLookAt(head, { x: 136, y: 58 });
  ok('diagonal halves', near(diag.look[0], -0.5, 1e-12) && near(diag.look[1], -0.5, 1e-12) && near(diag.headTurn, -0.1875, 1e-12) && near(diag.headTilt, -1.6, 1e-9));
  const raised = headLookAt(head, { x: 2000, y: 178 }, { maxTilt: 40 });
  ok('maxTilt hard-capped at the ±25 advisory envelope', raised.headTilt === 25);
}

// ---- programmer errors are loud ----
{
  let threw = false;
  try { twoBoneIK({ x: 0, y: 0 }, 0, 112, { x: 0, y: 100 }); } catch (e) { threw = e instanceof RangeError; }
  ok('zero-length segment throws RangeError', threw);
}

console.log(`ik.test: ${pass} passed, ${fail} failed (${pass + fail} assertions)`);
process.exit(fail ? 1 : 0);
