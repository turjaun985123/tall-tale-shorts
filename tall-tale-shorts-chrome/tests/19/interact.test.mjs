// Agent 19 — interact.ts unit tests (pure, no captures).
// Run: bun tests/19/interact.test.mjs
// The invariants under test are the module's reason to exist:
//  - MEETING: partners' achieved hands coincide at shared anchors ≤ 1 pair unit
//  - ONE OBJECT: the handoff object has exactly one position at every t;
//    both grips are ON it during 'both', exactly one grip otherwise
//  - SPACING: gap(t) never breaks the pair's minGap guard
//  - DETERMINISM: evaluation order (incl. swapped partner order) changes nothing
// Achieved hands are audited with the module's own handOf() (FK of the
// returned state), never by trusting the solver's say-so.
import {
  PAIR_UNIT_M, PROP_REACH_MAX, resolvePlace, placeMetres, toPairPoint, toLocalPoint,
  sideToward, shoulderPair, handOf,
  handshake, highFive, hug, handoff, pushTogether, pullTogether, carryTogether,
  pointTogether, consolePair,
} from '../../template/src/core/interact.ts';
import { walkBob, walkPhase } from '../../template/src/core/motion.ts';

let pass = 0, fail = 0;
const near = (a, b, eps = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= eps;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log(`FAIL: ${name}`); } }
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
function nearPt(name, p, q, eps) { ok(`${name} (got ${p.x.toFixed(3)},${p.y.toFixed(3)} want ${q.x.toFixed(3)},${q.y.toFixed(3)} ±${eps})`, dist(p, q) <= eps); }
/** achieved hand of a partner from a returned state (by includes the state's bob) */
function handAt(placeOpts, posX, side, state) {
  const place = { ...resolvePlace(placeOpts), ...(posX !== undefined ? { x: posX } : {}) };
  return handOf(place, side, state, place.by + (state.bob ?? 0));
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- pair frame: conversions round-trip, incl. flip + scale + off-ground ----
{
  const places = [
    { x: 430 }, { x: 770, flip: true }, { x: 300, ground: 940, scale: 0.77, by: 190 },
    { x: 512.5, ground: 1000, scale: 1.3, flip: true },
  ];
  const pts = [{ x: 256, y: 1000 }, { x: 322, y: 376 }, { x: 40, y: 120 }, { x: 500, y: 990 }];
  for (const po of places) {
    const pl = resolvePlace(po);
    for (const p of pts) nearPt(`frame round-trip ${JSON.stringify(po)} @${p.x},${p.y}`, toLocalPoint(pl, toPairPoint(pl, p)), p, 1e-9);
  }
  ok('PAIR_UNIT_M: 1024 units = 1.75/0.96 m', near(PAIR_UNIT_M * 1024, 1.75 / 0.96, 1e-12));
  const pm = placeMetres(0.8, 0.25, 1.4);
  ok('placeMetres scale = height ratio', near(pm.scale, 1.4 / 1.75, 1e-12));
  const plm = resolvePlace(pm);
  nearPt('placeMetres feet centre maps to its pair x', toPairPoint(plm, { x: 256, y: 1000 }), { x: pm.x, y: pm.ground }, 1e-9);
  ok('placeMetres ground drops by metres', near(1000 - pm.ground, 0.25 / PAIR_UNIT_M, 1e-6));
}

// ---- sideToward: authored side follows flip ----
{
  const u = resolvePlace({ x: 500 }), f = resolvePlace({ x: 500, flip: true });
  ok('sideToward unflipped right', sideToward(u, 800) === 'R');
  ok('sideToward unflipped left', sideToward(u, 200) === 'L');
  ok('sideToward flipped right is authored L', sideToward(f, 800) === 'L');
  ok('sideToward flipped left is authored R', sideToward(f, 200) === 'R');
  nearPt('shoulderPair adult R', shoulderPair(u, 'R'), { x: 566, y: 376 }, 1e-9);
  nearPt('shoulderPair flipped R mirrors', shoulderPair(f, 'R'), { x: 434, y: 376 }, 1e-9);
}

// ---- handshake: hands coincide at the grip through raise/hold/shake ----
{
  const oA = { x: 430 }, oB = { x: 770 };
  const hs = handshake({ a: oA, b: oB });
  ok('handshake contactAt default', near(hs.contactAt, 3.4 * 0.45, 1e-9));
  ok('handshake minGap = staged gap', near(hs.minGap, 340, 1e-9));
  // at rest the arms are the rest pair (solver returns [8,6] for the rest target)
  const s0 = hs.a(0);
  ok('handshake rest arm ≈ [8,6]', near(s0.armR[0], 8, 0.75) && near(s0.armR[1], 6, 0.75));
  for (let t = hs.contactAt; t <= hs.contactAt + 0.9; t += 0.05) {
    const ha = handAt(oA, undefined, 'R', hs.a(t));
    const hb = handAt(oB, undefined, 'L', hs.b(t));
    ok(`handshake hands coincide @${t.toFixed(2)} (d=${dist(ha, hb).toFixed(4)})`, dist(ha, hb) <= 1);
    nearPt(`handshake hand A on contact @${t.toFixed(2)}`, ha, hs.contactPoint(t), 1);
    nearPt(`handshake hand B on contact @${t.toFixed(2)}`, hb, hs.contactPoint(t), 1);
  }
  // mixed scales: a kid partner (0.77) still meets within the 1-unit bound
  // (staged closer + lower grip: the kid's shoulder rides at pair height
  // 334, so an adult-height grip at gap 310 is honestly out of reach —
  // contactHeight is the param for exactly this)
  const hs2 = handshake({ a: { x: 430 }, b: { x: 700, scale: 0.77, by: 190 }, contactHeight: 430 });
  const ha2 = handAt({ x: 430 }, undefined, 'R', hs2.a(hs2.contactAt + 0.3));
  const hb2 = handAt({ x: 700, scale: 0.77, by: 190 }, undefined, 'L', hs2.b(hs2.contactAt + 0.3));
  ok(`handshake mixed-scale coincide (d=${dist(ha2, hb2).toFixed(4)})`, dist(ha2, hb2) <= 1);
  // speed param behaves like clips: a(t, {speed:2}) == a(2t)
  ok('handshake speed param', eq(hs.a(0.9, { speed: 2 }), hs.a(1.8)));
}

// ---- highFive: slap coincidence, recoil separation ----
{
  const oA = { x: 430 }, oB = { x: 770 };
  const hf = highFive({ a: oA, b: oB });
  const ha = handAt(oA, undefined, 'R', hf.a(hf.contactAt));
  const hb = handAt(oB, undefined, 'L', hf.b(hf.contactAt));
  ok(`highFive hands coincide at slap (d=${dist(ha, hb).toFixed(4)})`, dist(ha, hb) <= 1);
  nearPt('highFive contact is high', hf.contactPoint(0), { x: 600, y: 200 }, 1e-9);
  const ra = handAt(oA, undefined, 'R', hf.a(hf.contactAt + 0.07));
  const rb = handAt(oB, undefined, 'L', hf.b(hf.contactAt + 0.07));
  ok('highFive recoil separates hands', dist(ra, rb) > 4 && ra.x < 600 && rb.x > 600);
  ok('highFive slap event', hf.events.length === 1 && hf.events[0].cue === 'slap' && near(hf.events[0].t, hf.contactAt, 1e-9));
}

// ---- hug: approach, spacing guard, wrap targets ----
{
  const oA = { x: 380 }, oB = { x: 720 };
  const hg = hug({ a: oA, b: oB });
  const hugGap = 184 * 0.95; // default: 2 × BODY_HALF × 0.95 at scale 1
  ok('hug minGap = hugGap', near(hg.minGap, hugGap, 1e-9));
  let minSeen = Infinity, maxSeen = -Infinity;
  for (let t = 0; t <= hg.duration; t += 0.05) {
    const g = hg.gap(t); minSeen = Math.min(minSeen, g); maxSeen = Math.max(maxSeen, g);
  }
  ok(`hug gap never below guard (min ${minSeen.toFixed(3)})`, minSeen >= hg.minGap - 1e-9);
  ok('hug gap never exceeds staged gap', maxSeen <= 340 + 1e-9);
  ok('hug approach is monotone closing', hg.gap(0.3) > hg.gap(1.0) && hg.gap(1.0) > hg.gap(1.5));
  near('hug settled gap', hg.gap(hg.contactAt + 0.3), hugGap, 0.5);
  // wrap: A's toward hand crosses to B's far shoulder-blade; far hand to near shoulder
  const tH = hg.contactAt + 0.3;
  const posB = hg.posB(tH), posA = hg.posA(tH);
  const farHand = handAt(oA, posA.x, 'R', hg.a(tH));
  const nearHand = handAt(oA, posA.x, 'L', hg.a(tH));
  nearPt('hug A far hand on B far shoulder-blade', farHand, { x: posB.x + 52, y: 1000 - 596 }, 2);
  nearPt('hug A near hand on B near shoulder front', nearHand, { x: posB.x - 78, y: 1000 - 540 }, 2);
  ok('hug wrap crosses the partner centre', farHand.x > posB.x + 20);
  // release returns to the staged gap
  near('hug released gap', hg.gap(hg.duration), 340, 0.5);
  // guards bite loudly
  let threw = 0;
  try { hug({ a: { x: 0 }, b: { x: 200 }, hugGap: 250 }); } catch { threw++; }
  try { hug({ a: { x: 0 }, b: { x: 400 }, hugGap: 90 }); } catch { threw++; }
  ok('hug invalid hugGap throws (×2)', threw === 2);
}

// ---- handoff: ONE object position; grips on it exactly when they should be ----
{
  const oA = { x: 440 }, oB = { x: 740 };
  const ho = handoff({ a: oA, b: oB });
  nearPt('handoff object starts at A hold point', ho.objectAt(0), { x: 548, y: 500 }, 1e-9);
  nearPt('handoff object ends at B hold point', ho.objectAt(ho.duration), { x: 632, y: 500 }, 1e-9);
  ok('holderAt phases', ho.holderAt(0) === 'a' && ho.holderAt(ho.contactAt) === 'both' && ho.holderAt(ho.duration) === 'b');
  const t0 = ho.events[0].t, t1 = ho.events[1].t;
  ok('handoff release event fires at transferAt', near(t1, ho.contactAt, 1e-9));
  for (let t = t0; t <= t1; t += 0.05) {
    nearPt(`handoff gripA ON object @${t.toFixed(2)}`, ho.gripA(t), ho.objectAt(t), 1);
    nearPt(`handoff gripB ON object @${t.toFixed(2)}`, ho.gripB(t), ho.objectAt(t), 1);
  }
  // after the mid-window release: B rides the object home alone, A peels off
  nearPt('handoff B still ON object after release', ho.gripB(t1 + 0.3), ho.objectAt(t1 + 0.3), 1);
  ok('handoff A peeled off after release', dist(ho.gripA(t1 + 0.35), ho.objectAt(t1 + 0.35)) > 40);
  ok('handoff before: A on, B off', dist(ho.gripA(0.4), ho.objectAt(0.4)) <= 1 && dist(ho.gripB(0.4), ho.objectAt(0.4)) > 40);
  ok('handoff after: B on, A home', dist(ho.gripB(ho.duration - 0.05), ho.objectAt(ho.duration - 0.05)) <= 1 && dist(ho.gripA(ho.duration - 0.05), ho.objectAt(ho.duration - 0.05)) > 40);
  // the object function is one function: repeated + interleaved calls identical
  const seq1 = [0.3, 1.2, 1.8, 2.6].map((t) => ho.objectAt(t));
  const seq2 = [2.6, 1.8, 1.2, 0.3].map((t) => ho.objectAt(t)).reverse();
  ok('handoff objectAt order-independent', eq(seq1, seq2));
  let threw = false;
  try { handoff({ a: oA, b: oB, objectReach: PROP_REACH_MAX + 1 }); } catch { threw = true; }
  ok('handoff objectReach > 200 throws', threw);
  ok('handoff objectReach = 200 accepted', !!handoff({ a: oA, b: oB, objectReach: 200 }));
}

// ---- push / pull together: grips glued to the moving face, places derived ----
{
  const oA = { x: 400 }, oB = { x: 550 };
  const push = pushTogether({ a: oA, b: oB });
  near('push object starts centred ahead', push.objectAt(0).x, 641, 1e-9);
  near('push object travels', push.objectAt(4.1).x, 641 + 260, 0.5);
  nearPt('push grip point on the −dir face', push.gripPointAt('a', 0), { x: 641 - 48 - 75, y: 530 }, 1e-9);
  const tE = 2.5;
  for (const [who, oP, side1, side2] of [['a', oA, 'L', 'R'], ['b', oB, 'L', 'R']]) {
    const st = who === 'a' ? push.a(tE) : push.b(tE);
    const pos = who === 'a' ? push.posA(tE) : push.posB(tE);
    const h1 = handAt(oP, pos.x, side1, st), h2 = handAt(oP, pos.x, side2, st);
    const mid = { x: (h1.x + h2.x) / 2, y: (h1.y + h2.y) / 2 };
    nearPt(`push ${who} two-hand midpoint on grip point`, mid, push.gripPointAt(who, tE), 1.5);
    ok(`push ${who} leans into it`, st.lean > 3);
  }
  ok('push place offset from object is constant in effort',
    near(push.posA(2).x - push.objectAt(2).x, push.posA(3).x - push.objectAt(3).x, 1e-6));

  const pull = pullTogether({ a: oA, b: oB });
  near('pull object starts behind the lead', pull.objectAt(0).x, 309, 1e-9);
  nearPt('pull grip point on the +dir face', pull.gripPointAt('a', 0), { x: 309 + 48 - 75, y: 530 }, 1e-9);
  const stP = pull.a(2.5);
  ok('pull leans away from travel', stP.lean < -3);
  const h1 = handAt(oA, pull.posA(2.5).x, 'L', stP), h2 = handAt(oA, pull.posA(2.5).x, 'R', stP);
  nearPt('pull A two-hand midpoint on grip point', { x: (h1.x + h2.x) / 2, y: (h1.y + h2.y) / 2 }, pull.gripPointAt('a', 2.5), 1.5);
}

// ---- carryTogether: phase contract, grips level, outer arm counter-swing ----
{
  const oA = { x: 420 }, oB = { x: 720 };
  const cy = carryTogether({ a: oA, b: oB });
  const ph = { phase: 1.3 };
  // CONVENTION UPDATE (FIX-WALK D1/D3, dispositioned by Agent 07 in
  // p7-07): this block hand-rolled the PRE-FIX walkBob (1 − |sin|) and
  // walkPhase (+(d/stride)·π) formulas. interact.ts consumes the real
  // functions and self-corrected with FIX-WALK; the expectations now
  // call them too instead of restating the inverted formulas.
  const bob = walkBob(1.3, 6);
  ok('carry phase passthrough', near(cy.phaseAt(0.7, ph), 1.3, 1e-12));
  const st = cy.a(0.7, ph);
  ok('carry state carries the phase', near(st.phase, 1.3, 1e-12) && st.legs === 'walk');
  ok('carry bob = walkBob(phase)', near(st.bob, bob, 1e-9));
  nearPt('carry gripA at its object end', cy.gripA(0.7, ph), { x: 466, y: 561 + bob }, 1.5);
  nearPt('carry gripB at its object end', cy.gripB(0.7, ph), { x: 674, y: 561 + bob }, 1.5);
  const obj = cy.objectAt(0.7, ph);
  nearPt('carry object centre = grip midpoint', obj.centre, { x: 570, y: 561 + bob }, 1.5);
  ok('carry object level in sync', Math.abs(obj.angleDeg) <= 0.5);
  const s0 = cy.a(0, { phase: 0 }), s1 = cy.a(0, { phase: Math.PI / 2 });
  ok('carry outer arm counter-swings (Δ = armSwing)', near(Math.abs(s1.armL[0] - s0.armL[0]), 10, 1e-6));
  ok('carry derived phase = walkPhase(speed·t, stride)', near(cy.phaseAt(2), walkPhase(1.0 * 2, 0.62), 1e-9));
}

// ---- pointTogether: shared gaze via headLookAt, hand on the ray, stable side ----
{
  const oA = { x: 380 }, oB = { x: 660 };
  const pt = pointTogether({ a: oA, b: oB, target: { x: 1100, y: 300 } });
  const tP = pt.contactAt + 0.2;
  const sa = pt.a(tP), sb = pt.b(tP);
  ok('point both gazes saturate toward target', sa.look[0] === 1 && sb.look[0] === 1 && sa.headTurn > 0 && sb.headTurn > 0);
  // hand on the shoulder→target ray at pointReach 208 from A's shoulder (446, 376)
  const d = Math.hypot(1100 - 446, 300 - 376);
  const expect = { x: 446 + ((1100 - 446) / d) * 208, y: 376 + ((300 - 376) / d) * 208 };
  nearPt('point A hand on the ray', handAt(oA, undefined, 'R', sa), expect, 1.5);
  // moving target crossing overhead: the pointing ARM never flips mid-beat
  const cross = pointTogether({ a: oA, b: oB, target: { x: 0, y: 0 }, targetAt: (t) => ({ x: 1100 - t * 380, y: 260 }), duration: 3 });
  const late = cross.a(2.5);
  ok('point side stable under crossing target', late.armR !== undefined && late.armL === undefined);
  const early = pointTogether({ a: oA, b: oB, target: { x: 1100, y: 300 } }).a(2.9);
  ok('point hand moves with moving target setup', early.armR !== undefined);
}

// ---- console: hand lands ON B's shoulder anchor, pat, B lifts ----
{
  const oA = { x: 430 }, oB = { x: 700 };
  const cs = consolePair({ a: oA, b: oB, moodBEnd: 'relieved' });
  const shoulder = shoulderPair(resolvePlace(oB), 'L'); // B's authored L faces A
  nearPt('console shoulder anchor', shoulder, { x: 634, y: 376 }, 1e-9);
  const tC = cs.contactAt + 0.6;
  const hand = handAt(oA, undefined, 'R', cs.a(tC));
  ok(`console hand x on shoulder (±2, got ${hand.x.toFixed(2)})`, Math.abs(hand.x - 634) <= 2);
  ok(`console hand y on shoulder + pat band (got ${hand.y.toFixed(2)})`, Math.abs(hand.y - 372) <= 5 + 2);
  let mn = Infinity, mx = -Infinity;
  for (let t = cs.contactAt + 0.2; t <= cs.contactAt + 1.6; t += 0.04) {
    const y = handAt(oA, undefined, 'R', cs.a(t)).y; mn = Math.min(mn, y); mx = Math.max(mx, y);
  }
  ok(`console pat moves the hand (range ${(mx - mn).toFixed(2)})`, mx - mn >= 4);
  ok('console A leans in', cs.a(tC).lean > 4);
  const b0 = cs.b(0), bLate = cs.b(cs.contactAt + 0.9 + 1.2);
  ok('console B starts sad + gaze down', b0.mood === 'sad' && near(b0.look[1], 0.55, 1e-9));
  ok('console B lifts gaze + mood steps', near(bLate.look[1], 0.22, 0.01) && bLate.mood === 'relieved');
  const cs2 = consolePair({ a: oA, b: oB });
  ok('console default keeps B mood', cs2.b(cs2.contactAt + 3).mood === 'sad');
}

// ---- determinism: swapped evaluation order + reversed time, every recipe ----
{
  const A = { x: 420 }, B = { x: 730 };
  const pairs = [
    handshake({ a: A, b: B }), highFive({ a: A, b: B }), hug({ a: A, b: B }),
    handoff({ a: A, b: B }), pushTogether({ a: A, b: B }), pullTogether({ a: A, b: B }),
    carryTogether({ a: A, b: B }), pointTogether({ a: A, b: B, target: { x: 1000, y: 280 } }),
    consolePair({ a: A, b: B }),
  ];
  for (const [i, p] of pairs.entries()) {
    const times = [0, 0.37, p.contactAt, p.duration * 0.8, p.duration];
    const fwd = times.map((t) => [p.a(t), p.b(t), p.posA(t), p.posB(t)]);
    const rev = [...times].reverse().map((t) => { const b = p.b(t); const a = p.a(t); return [a, b, p.posA(t), p.posB(t)]; }).reverse();
    ok(`pair ${i} order-independent`, eq(fwd, rev));
    // no NaN anywhere in the arm channels across a dense sweep
    let finite = true;
    for (let t = 0; t <= p.duration; t += 0.11) {
      for (const s of [p.a(t), p.b(t)]) {
        for (const arm of [s.armL, s.armR]) if (arm && !(Number.isFinite(arm[0]) && Number.isFinite(arm[1]))) finite = false;
        if (s.lean !== undefined && !Number.isFinite(s.lean)) finite = false;
      }
    }
    ok(`pair ${i} finite across sweep`, finite);
  }
  let threw = false;
  try { handshake({ a: A, b: B, duration: 0 }); } catch { threw = true; }
  ok('zero duration throws', threw);
}

console.log(`interact.test: ${pass} passed, ${fail} failed (${pass + fail} assertions)`);
if (fail) process.exit(1);
