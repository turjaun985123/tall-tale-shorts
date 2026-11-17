// moves.test.mjs — Agent 15 (v6 Phase 2) unit tests for core/moves.ts.
// Run:  bun tests/15/moves.test.mjs        (from the skill root)
// No captures, no DOM: every move is a pure (t, params) -> Partial<ToonState>
// function, so the tests evaluate states directly.
//
// How expectations were derived: from the frozen contracts, by hand —
// clips.ts (ClipFn shape, param clamping), toon.ts (channel semantics:
// arm angles from downward vertical, bob adds body drop, sitOn in metres
// converted by Toon#set as sitOn * 1024 / H), motion.ts (walkPhase's
// distance law, walkBob, settle). Wrap tests compare the DRAWN state:
// the `phase` channel is an angle, so it is checked separately as an
// exact 2PI-multiple advance per period while every other channel must
// match to 1e-9. Empirical observations are marked OBSERVED with the
// measured value next to the asserted bound.

import {
  MOVE_CLIP_FACTORIES, MOVE_DEFS, MOVE_LOOPS, MOVE_PARAMS, STRIDE_U_PER_METRE,
  balanceClip, carryClip,
  climbClip, crawlBodyDrop, crawlClip, danceClip, heavePulse, kneelClip, moveDuration, sitSeatCeilingM,
  pullClip, pushClip, sitDownClip, sitEndState, standUpClip, swimClip,
  pivotTurnClip, pivotTurnEndState,
} from '../../template/src/core/moves.ts';
import { sitBodyDrop } from '../../template/src/core/lib.ts';
import { walkClip, runClip, LocomotionDriver } from './locomotion.stub.ts';
import { EXAMPLE_SPAN, exampleTimeline } from './example.ts';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };
const eq = (a, b, msg) => ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const near = (a, b, eps, msg) => ok(typeof a === 'number' && Math.abs(a - b) <= eps, `${msg} (got ${a}, want ${b}±${eps})`);
const TAU = Math.PI * 2;
const NUM = ['blink', 'talk', 'sweat', 'phase', 'lean', 'bob', 'squash', 'headTilt', 'headTurn', 'camPitch', 'sitOn', 'sitDrop', 'bodyPitch', 'bodyPitchCounter'];
const TUP = ['look', 'armL', 'armR'];

// drawn-state comparison; phase compared mod 2PI (it is an angle)
function stateNear(a, b, eps, msg) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === 'phase') continue;
    const x = a[k], y = b[k];
    if (typeof x === 'number' && typeof y === 'number') near(x, y, eps, `${msg} .${k}`);
    else if (Array.isArray(x) && Array.isArray(y)) { near(x[0], y[0], eps, `${msg} .${k}[0]`); near(x[1], y[1], eps, `${msg} .${k}[1]`); }
    else eq(x, y, `${msg} .${k}`);
  }
}
function finite(st, msg) {
  for (const k of NUM) if (st[k] !== undefined) ok(Number.isFinite(st[k]), `${msg} .${k} finite`);
  for (const k of TUP) if (st[k] !== undefined) ok(st[k].every(Number.isFinite), `${msg} .${k} finite`);
}
const det = (fn, t, msg) => eq(JSON.stringify(fn(t)), JSON.stringify(fn(t)), `${msg} deterministic`);
const range = (fn, t0, t1, n = 200) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i <= n; i++) { const v = fn(t0 + (t1 - t0) * i / n); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; };

// ============================== TURN ==============================
{
  const clip = pivotTurnClip(); // angle 180, dur 0.9
  det(clip, 0.37, 'turn');
  eq(clip(0).legs, 'stand', 'turn starts standing');
  near(clip(0).headTurn, 0, 1e-12, 'turn starts facing front');
  // visual face offset (flip ? -headTurn : headTurn) must be CONTINUOUS
  // through the midpoint flip swap — the turnaround's whole trick
  let prev = 0, maxJump = 0;
  for (let i = 1; i <= 300; i++) {
    const st = clip(0.9 * i / 300);
    const vis = (st.flip ? -1 : 1) * (st.headTurn ?? 0);
    maxJump = Math.max(maxJump, Math.abs(vis - prev)); prev = vis;
  }
  ok(maxJump < 0.09, `turn visual offset continuous through flip (max jump ${maxJump.toFixed(4)})`);
  const end = clip(0.9);
  eq(end.flip, true, 'turn 180 ends flipped');
  near(end.headTurn, 0, 1e-9, 'turn 180 ends facing front (new direction)');
  eq(clip(0.45).legs, 'walk', 'turn steps mid-pivot');
  eq(clip(5).legs, 'stand', 'turn holds standing after end');
  const es = pivotTurnEndState({ angle: 180 });
  eq(es.flip, true, 'pivotTurnEndState 180 flip'); ok(!('headTurn' in es), 'pivotTurnEndState 180 no headTurn residue');

  const c90 = pivotTurnClip({ angle: 90, dur: 0.8 });
  near(c90(0.8).headTurn, 0.92, 1e-9, 'turn 90 ends at profile headTurn 0.92');
  eq(c90(0.8).flip, undefined, 'turn 90 never flips');
  near(pivotTurnEndState({ angle: 90 }).headTurn, 0.92, 1e-9, 'pivotTurnEndState 90 matches clip end');
  near(pivotTurnClip({ angle: 90, dir: -1, dur: 0.8 })(0.8).headTurn, -0.92, 1e-9, 'turn 90 dir -1 mirrors');
  // 150 deg: flip regime, ends 30 deg short of front -> -((180-150)/90)*0.92
  near(pivotTurnClip({ angle: 150, dur: 1 })(1).headTurn, -0.306667, 1e-5, 'turn 150 end headTurn');
}

// ============================== CRAWL ==============================
{
  const clip = crawlClip(); const P = 1 / 0.7;
  det(clip, 0.77, 'crawl');
  stateNear(clip(0.31), clip(0.31 + P), 1e-9, 'crawl wraps at period');
  stateNear(clip(1.7), clip(1.7 + P), 1e-9, 'crawl wraps at period (late)');
  near((clip(0.31 + P).phase - clip(0.31).phase) % TAU, 0, 1e-9, 'crawl phase advances exactly 2PI per period');
  const [, hiFull] = range(t => crawlClip({ reach: 1 })(t).armR[0], 0, P);
  const [, hiLow] = range(t => crawlClip({ reach: 0.2 })(t).armR[0], 0, P);
  const [loFull] = range(t => crawlClip({ reach: 1 })(t).armR[0], 0, P);
  const [loLow] = range(t => crawlClip({ reach: 0.2 })(t).armR[0], 0, P);
  ok((hiFull - loFull) > (hiLow - loLow) * 1.8, `crawl reach scales arm swing (full ${Math.round(hiFull - loFull)} vs low ${Math.round(hiLow - loLow)})`);
  eq(crawlClip({ effort: 0.8 })(0.5).sweat, 1, 'crawl effort >= 0.65 sweats');
  eq(clip(0.5).sweat, undefined, 'crawl default effort no sweat');
  ok(clip(0.5).bob > 30, 'crawl rides low (bob carries the pitch-derived drop)');
  // v7 P3 re-author (p3-12): bodyPitch channel + derived drop + rename
  near(clip(0.5).bodyPitch, 62, 1e-12, 'crawl default posture pitches the torso 62deg (bodyPitch)');
  eq(clip(0.5).lean, undefined, 'crawl no longer leans the whole figure (pitch replaces lean)');
  near(crawlBodyDrop(62), 138.6, 0.1, 'crawlBodyDrop(62) = 256*(1-cos62)/0.98');
  near(crawlBodyDrop(55), 111.4, 0.1, 'crawlBodyDrop(55) derived');
  near(crawlBodyDrop(70), 171.9, 0.1, 'crawlBodyDrop(70) derived');
  near(crawlClip({ posture: 55 })(0.5).bodyPitch, 55, 1e-12, 'crawl posture param sets the pitch');
  near(crawlClip({ posture: 90 })(0.5).bodyPitch, 70, 1e-12, 'crawl posture clamps to the declared 70 max');
  near(crawlClip({ posture: 10 })(0.5).bodyPitch, 55, 1e-12, 'crawl posture clamps to the declared 55 min');
  eq(JSON.stringify(crawlClip({ stride: 1 })(0.5)), JSON.stringify(clip(0.5)), 'crawl: the old stride param is NOT an alias (unknown params are ignored, reach default rules)');
}

// ============================== CLIMB ==============================
{
  const clip = climbClip(); const P = 1 / 0.55;
  det(clip, 1.01, 'climb');
  stateNear(clip(0.43), clip(0.43 + P), 1e-9, 'climb wraps at period');
  const maxShoulder = (params) => Math.max(...range(t => Math.max(climbClip(params)(t).armL[0], climbClip(params)(t).armR[0]), 0, 1 / (params.rate ?? 0.55)));
  ok(maxShoulder({ surface: 2.4 }) - maxShoulder({ surface: 0.8 }) > 30,
    `climb surface raises the reach (2.4m ${Math.round(maxShoulder({ surface: 2.4 }))} vs 0.8m ${Math.round(maxShoulder({ surface: 0.8 }))})`);
  ok(maxShoulder({ surface: 1.6, grip: 1 }) - maxShoulder({ surface: 1.6, grip: 0 }) > 10, 'climb grip raises the reach');
  ok(Math.min(...range(t => climbClip()(t).bob, 0, P)) < 0, 'climb body rides UP on the pull (negative bob)');
}

// ============================== SWIM ==============================
{
  const clip = swimClip(); const P = 1 / 0.8;
  det(clip, 0.61, 'swim');
  stateNear(clip(0.21), clip(0.21 + P), 1e-9, 'swim wraps at period');
  near((clip(0.21 + P).phase - clip(0.21).phase) % TAU, 0, 1e-9, 'swim kick phase advances 4PI per stroke (2x harmonic)');
  const minTilt = (breath) => Math.min(...range(t => swimClip({ breath })(t).headTilt, 0, P));
  ok(minTilt(1) < minTilt(0) - 5, `swim breath lifts the head (min tilt ${minTilt(1).toFixed(1)} vs ${minTilt(0).toFixed(1)})`);
  const meanBob = (depth) => { let s = 0; for (let i = 0; i <= 100; i++) s += swimClip({ depth })(P * i / 100).bob; return s / 101; };
  ok(meanBob(1) - meanBob(0) > 12, 'swim depth lowers the body in the water');
}

// ============================== DANCE ==============================
{
  const clip = danceClip(); const P = 240 / 112;
  det(clip, 0.9, 'dance');
  stateNear(clip(0.13), clip(0.13 + P), 1e-9, 'dance wraps at the 4-beat phrase');
  stateNear(clip(1.3), clip(1.3 + P), 1e-9, 'dance wraps at the 4-beat phrase (late)');
  const c120 = danceClip({ bpm: 120 }); // beat = 0.5 s
  near(c120(0.5).bob, 4.8, 1e-9, 'dance lands ON the beat (bob peak = 1.5 + 5.5*0.6)');
  near(c120(0.25).bob, 0, 1e-9, 'dance is airborne between beats (bob 0)');
  const maxBob = (energy) => Math.max(...range(t => danceClip({ energy })(t).bob, 0, P));
  ok(maxBob(1) - maxBob(0) > 4, 'dance energy scales the bounce');
  stateNear(danceClip({ bpm: 60 })(0.7), danceClip({ bpm: 60 })(4.7), 1e-9, 'dance phrase follows bpm (60bpm -> 4 s)');
}

// ============================== SIT DOWN / STAND UP ==============================
{
  const sd = sitDownClip(); const DUR = 1.15;
  det(sd, 0.5, 'sitDown');
  eq(sd(0).legs, 'stand', 'sitDown starts standing');
  near(sd(0).bob, 0, 1e-12, 'sitDown starts at zero drop');
  const end = sd(DUR);
  eq(end.legs, 'sit', 'sitDown ends seated');
  near(end.sitOn, 0.45, 1e-12, 'sitDown ends at the seat height (sitOn, metres)');
  ok(Math.abs(end.bob) < 0.5, `sitDown landing ring settled by the end (bob ${end.bob.toFixed(3)})`);
  eq(sd(10).legs, 'sit', 'sitDown holds the seat');
  // body-drop continuity across the legs step: drop = bob while standing,
  // sitBodyDrop(sitDrop) + bob once seated (drawToon's seat-contact solver
  // value, lib.ts — updated by FIX-SIT from the pre-v6 (426 - sitDrop)/0.98,
  // which placed the hip pivot at seat height and sank the body 26 units
  // into the seat; the painter and this model now share the one function)
  // v7 P3 (p3-12): the model conversion is Toon#set's REAL one —
  // sitDrop = sitOn * 1024 / H with H = heightM/0.96 (toon.ts). The
  // pre-v7 test (and clip) divided by heightM directly and both agreed
  // with each other while the PAINTER stepped ~10.9 units at the cut.
  const dropOf = (st) => st.legs === 'sit' ? sitBodyDrop(st.sitOn * 1024 / (1.75 / 0.96)) + (st.bob ?? 0) : (st.bob ?? 0);
  let maxStep = 0, prevD = dropOf(sd(0));
  for (let i = 1; i <= 400; i++) { const d = dropOf(sd(DUR * i / 400)); maxStep = Math.max(maxStep, Math.abs(d - prevD)); prevD = d; }
  ok(maxStep < 3, `sitDown body drop is continuous across the sit step (max step ${maxStep.toFixed(2)} px)`);
  // v7 P3 (p3-12): the 0.5 m contract — heightM 0.5 is INSIDE the
  // declared envelope (SIT_PARAMS min was 1; resolveClipParams clamped
  // a correct 0.5 caller to 1.0) and the descent identity re-proves at
  // 0.5 m under the real conversion (p2-03 V4's filing).
  const maxCrouchH = (h, seat) => Math.max(...range(t => { const s = sitDownClip({ heightM: h, seat })(t); return s.legs === 'stand' ? s.bob : 0; }, 0, DUR));
  near(maxCrouchH(0.5, 0.15), sitBodyDrop(0.15 * 1024 / (0.5 / 0.96)), 1, 'sitDown 0.5m: crouch computed at the TRUE 0.5 height (not clamped to 1.0)');
  const dropOfH = (st, h) => st.legs === 'sit' ? sitBodyDrop(st.sitOn * 1024 / (h / 0.96)) + (st.bob ?? 0) : (st.bob ?? 0);
  for (const seat of [0.15, 0.3, 0.45]) {
    const c = sitDownClip({ heightM: 0.5, seat });
    let ms = 0, pv = dropOfH(c(0), 0.5);
    // 4000 samples: at 400 the steep mid-descent slope of a deep
    // (negative) crouch alone steps ~3.7/sample; the IDENTITY under
    // test is the discontinuity at the legs cut, measured here at
    // 0.37 max (the landing ring's first rise).
    for (let i = 1; i <= 4000; i++) { const d = dropOfH(c(DUR * i / 4000), 0.5); ms = Math.max(ms, Math.abs(d - pv)); pv = d; }
    ok(ms < 3, `sitDown 0.5m seat ${seat}: body drop continuous across the sit step (max step ${ms.toFixed(2)} px)`);
  }
  near(sitSeatCeilingM(0.5), 0.352, 0.002, 'sit seat ceiling at 0.5m (p2-03 measured 0.35)');
  near(sitSeatCeilingM(1.35), 0.950, 0.002, 'sit seat ceiling at 1.35m (p2-03 measured 0.95)');
  near(sitSeatCeilingM(1.75), 1.232, 0.002, 'sit seat ceiling at 1.75m (p2-03 measured 1.23)');
  // seat height drives the crouch depth: a lower chair = a deeper crouch
  const maxCrouch = (seat) => Math.max(...range(t => { const s = sitDownClip({ seat })(t); return s.legs === 'stand' ? s.bob : 0; }, 0, DUR));
  ok(maxCrouch(0.3) - maxCrouch(0.7) > 150, `lower seat crouches deeper (${Math.round(maxCrouch(0.3))} vs ${Math.round(maxCrouch(0.7))})`);
  eq(sitEndState({ seat: 0.6 }).legs, 'sit', 'sitEndState legs');
  near(sitEndState({ seat: 0.6 }).sitOn, 0.6, 1e-12, 'sitEndState carries the seat');
  // standUp is the descent in EXACT reverse
  const sd2 = sitDownClip({ seat: 0.5, dur: 1.3 });
  const su2 = standUpClip({ seat: 0.5, dur: 1.3 });
  for (let i = 0; i <= 20; i++) {
    const t = 1.3 * i / 20;
    stateNear(su2(t), sd2(1.3 - t), 1e-9, `standUp mirrors sitDown @${t.toFixed(2)}`);
  }
  eq(su2(0).legs, 'sit', 'standUp starts seated');
  eq(su2(1.3).legs, 'stand', 'standUp ends standing');
  // hands: 0 = no brace, 1 = one brace arm, 2 = both
  const mid = (hands) => sitDownClip({ hands })(0.35);
  near(mid(0).armR[0], 12, 1e-9, 'sitDown hands 0 keeps arms gentle');
  near(mid(1).armL[0], 12, 1e-9, 'sitDown hands 1 leaves the left arm gentle');
  ok(mid(1).armR[0] > 20, 'sitDown hands 1 braces with the right arm');
  eq(JSON.stringify(mid(2).armL), JSON.stringify(mid(2).armR), 'sitDown hands 2 braces symmetrically');
}

// ============================== KNEEL ==============================
// CONVENTION UPDATE (v6 Agent 07, seam e — logged in p7-07): the 'kneel'
// LegPose landed, so the clip no longer fakes the drop with bob 150·depth.
// The painter owns the settled drop (solveKneelBody); the clip carries the
// descent as a crouch-bob, steps legs at u=0.62 (SIT_STEP_U parity), and
// holds { legs:'kneel', kneelSide, kneelDepth } with a settle-ring bob.
// The arm choreography assertions below are UNCHANGED from Agent 15's.
{
  const clip = kneelClip(); // dur 1, side +1, depth 1
  det(clip, 0.5, 'kneel');
  const end = clip(2);
  eq(end.legs, 'kneel', 'kneel end state is the kneel LegPose (painter owns the drop)');
  eq(end.kneelSide, 1, 'kneel side +1: the RIGHT knee kneels (left hand to the raised knee)');
  eq(end.kneelDepth, 1, 'kneel end depth passes through');
  ok(Math.abs(end.bob) < 0.5, 'kneel end bob is only the settle ring');
  near(end.armR[0], 26, 1e-9, 'kneel side +1: right arm is the support');
  near(end.armL[0], 48, 1e-9, 'kneel side +1: left hand to the raised knee');
  const endL = kneelClip({ side: -1 })(2);
  eq(endL.kneelSide, -1, 'kneel side -1 kneels the left knee');
  near(endL.armL[0], 26, 1e-9, 'kneel side -1 swaps the support arm');
  near(endL.armR[0], 48, 1e-9, 'kneel side -1 swaps the knee hand');
  eq(kneelClip({ depth: 0.5 })(2).kneelDepth, 0.5, 'kneel depth scales the held pose');
  near(kneelClip({ depth: 0.5 })(0.3).bob * 2, kneelClip()(0.3).bob, 1e-6, 'kneel depth scales the descent bob');
  const eff = (st) => (st.legs === 'kneel' ? 220.40816326530613 * (st.kneelDepth ?? 1) + (st.bob || 0) : (st.bob || 0));
  const samples = [0, 0.25, 0.5, 0.75, 1.0, 2.0].map((t) => eff(clip(t)));
  ok(samples.every((v, i) => i === 0 || v >= samples[i - 1] - 3), 'kneel effective drop descends monotonically across the legs step');
}

// ============================== PUSH / PULL ==============================
{
  near(heavePulse(0.5, { rate: 0.5 }), 1, 1e-12, 'heavePulse peaks at the quarter cycle');
  near(heavePulse(0, {}), 0, 1e-12, 'heavePulse rests at cycle start');
  const push = pushClip(); const pull = pullClip(); const P = 2;
  det(push, 0.71, 'push'); det(pull, 0.71, 'pull');
  stateNear(push(0.33), push(0.33 + P), 1e-9, 'push wraps at period');
  stateNear(pull(0.33), pull(0.33 + P), 1e-9, 'pull wraps at period');
  near(push(0.33 + P).phase - push(0.33).phase, -Math.PI, 1e-9, 'D1: push legs advance -PI per heave (SIGNED — the pre-D1 % TAU assertion was sign-blind and passed for +PI too)');
  const maxLean = (clip, params) => Math.max(...range(t => clip(params)(t).lean, 0, P));
  const minLean = (clip, params) => Math.min(...range(t => clip(params)(t).lean, 0, P));
  ok(maxLean(pushClip, { load: 1 }) - maxLean(pushClip, { load: 0 }) > 10, 'push load deepens the lean-in');
  ok(minLean(pullClip, { load: 0 }) - minLean(pullClip, { load: 1 }) > 8, 'pull load deepens the counterweight lean');
  ok(push(0.5).lean > 20, 'push leans INTO the load at the heave peak');
  ok(pull(0.5).lean < -15, 'pull leans AWAY at the heave peak');
  // sync shifts the whole effort wave rigidly (lean is a pure pulse read)
  near(pushClip({ sync: Math.PI })(1.5).lean, push(0.5).lean, 1e-9, 'push sync phase-shifts the heave');
  eq(pushClip({ load: 0.9 })(0.5).sweat, 1, 'push heavy load sweats');
}

// ============================== CARRY (Agent 11 gait, stub) ==============================
{
  // stub contract sanity first: phase from distance, driver picks gait by speed
  near(walkClip({ speed: 1.24, stride: 0.62 })(1).phase % TAU, 0, 1e-9, 'stub walk: phase = walkPhase(distance)');
  eq(new LocomotionDriver({ speed: 1 }).clip()(0.1).legs, 'walk', 'stub driver walks at low speed');
  eq(new LocomotionDriver({ speed: 3 }).clip()(0.1).legs, 'run', 'stub driver runs at high speed');

  const gait = walkClip({ speed: 1.2 });
  const carry = carryClip(gait, { hold: 'front', load: 0.5, sway: 0.6 });
  det(carry, 0.9, 'carry');
  for (const t of [0, 0.37, 1.1, 2.9]) {
    const cs = carry(t), gs = gait(t);
    eq(cs.legs, gs.legs, `carry passes legs through @${t}`);
    eq(cs.phase, gs.phase, `carry passes phase through @${t}`);
    eq(cs.armL[0], 54, `carry front: left shoulder locked @${t}`);
    eq(cs.armR[0], 54, `carry front: right shoulder locked @${t}`);
    ok(Math.abs(cs.armL[1] + 92) <= 1.3, `carry front: elbow sway bounded @${t}`);
    near(cs.bob, gs.bob + 4, 1e-9, `carry adds load drop over the gait bob @${t}`);
    near(cs.lean, gs.lean + 2.75, 1e-9, `carry adds load tip over the gait lean @${t}`);
  }
  const sh = carryClip(gait, { hold: 'shoulder' })(0.83);
  eq(sh.armR[0], 166, 'carry shoulder: right arm up at the shoulder');
  eq(JSON.stringify(sh.armL), JSON.stringify(gait(0.83).armL), 'carry shoulder: free arm keeps the gait swing');
  eq(JSON.stringify(carryClip(gait, { hold: 'side' })(0.5).armR), JSON.stringify([15, -5]), 'carry side: arm hangs with the load');
  eq(carryClip(runClip({ speed: 3 })) (0.4).legs, 'run', 'carry composes with the run gait too');
}

// ============================== BALANCE ==============================
{
  const still = balanceClip({ wobble: 0 });
  for (const t of [0, 1.3, 5.7, 20]) {
    near(still(t).lean, 0, 1e-12, `balance wobble 0: body level @${t}`);
    near(still(t).armL[0], 101, 1e-9, `balance wobble 0: arms still out @${t}`);
  }
  const b1 = balanceClip({ seed: 7 });
  det(b1, 3.33, 'balance'); det(b1, 11.11, 'balance (late)');
  eq(JSON.stringify(balanceClip({ seed: 7 })(8.8)), JSON.stringify(b1(8.8)), 'balance same seed, same wobble (fresh instance)');
  const seedDiff = Math.max(...range(t => Math.abs(balanceClip({ seed: 1 })(t).lean - balanceClip({ seed: 2 })(t).lean), 0, 30, 300));
  ok(seedDiff > 0.5, `balance seed changes the corrections (max lean diff ${seedDiff.toFixed(2)})`);
  const [lo, hi] = range(t => balanceClip({ wobble: 1, seed: 1 })(t).lean, 0, 30, 1500);
  ok(Math.max(-lo, hi) > 9.5, `balance corrections exceed the base sway (lean range ${lo.toFixed(1)}..${hi.toFixed(1)})`);
  ok(hi <= 24 && lo >= -24, 'balance lean is clamped to +-24');
  det(balanceClip({ wobble: 0.9, seed: 42 }), 123.4, 'balance (far seek)');
}

// ================= CARRY vs AGENT 11's REAL GAITS =================
// locomotion.ts landed during this seat's run: the same carry
// assertions, now against the REAL walkCycle/runCycle ClipFns (the
// stub tests above pin the contract; these pin the integration).
import { walkCycle, runCycle } from '../../template/src/core/locomotion.ts';
{
  const gait = walkCycle('normal', { speed: 1.2 });
  const carry = carryClip(gait, { hold: 'front', load: 0.5, sway: 0.6 });
  det(carry, 0.9, 'carry (real gait)');
  for (const t of [0, 0.37, 1.1, 2.9]) {
    const cs = carry(t), gs = gait(t);
    eq(cs.legs, 'walk', `carry(real): legs from the real walk @${t}`);
    eq(cs.phase, gs.phase, `carry(real): phase passes through @${t}`);
    eq(cs.armL[0], 54, `carry(real): hold locks the shoulder @${t}`);
    near(cs.bob, gs.bob + 4, 1e-9, `carry(real): load drop over real bob @${t}`);
    near(cs.lean, gs.lean + 2.75, 1e-9, `carry(real): load tip over real lean @${t}`);
    near(cs.headTilt, gs.headTilt + 0.75, 1e-9, `carry(real): load adds to real headTilt @${t}`);
    near(cs.squash, gs.squash, 1e-12, `carry(real): gait squash untouched @${t}`);
  }
  eq(carryClip(runCycle('jog', { speed: 3 }))(0.4).legs, 'run', 'carry composes with the real run gait');
}

// ============================== D1 SIGNED PHASE (v7 P0) ==============================
// Roadmap §5 D1 / finding b2-12 §2: the moves.ts cycle clips carried the
// pre-FIX-WALK phase sign (phase INCREASED as the cycle advanced), so a
// character root-moved forward under one of these clips walked BACKWARD.
// The wrap assertions above are sign-blind (delta % TAU == 0 passes for
// either direction) — that blindness is exactly how D1 shipped. Every
// assertion below is SIGNED: raw unwrapped phase deltas, never mod TAU.
import { footLift, footOffsetX, stanceSide, turnClip } from '../../template/src/core/locomotion.ts';
{
  // --- signed phase advance per clip (roadmap §5 proof spec) ---
  const crawl = crawlClip(); const Pc = 1 / 0.7;
  near(crawl(0.31 + Pc).phase - crawl(0.31).phase, -TAU, 1e-9, 'D1 crawl: phase advances -2PI per period (signed)');
  near(crawl(1.7 + Pc).phase - crawl(1.7).phase, -TAU, 1e-9, 'D1 crawl: -2PI per period (late, signed)');
  const swim = swimClip(); const Ps = 1 / 0.8;
  near(swim(0.21 + Ps).phase - swim(0.21).phase, -2 * TAU, 1e-9, 'D1 swim: phase advances -4PI per stroke (signed)');
  const dance = danceClip({ bpm: 120 }); // beat = 0.5 s
  near(dance(0.5).phase - dance(0).phase, -Math.PI, 1e-9, 'D1 dance: phase advances -PI per beat (signed)');
  near(dance(2).phase - dance(0).phase, -2 * TAU, 1e-9, 'D1 dance: -4PI per 4-beat phrase (signed)');
  const push = pushClip(); const pull = pullClip(); const Ph = 2; // heave period 1/0.5
  near(push(0.33 + Ph).phase - push(0.33).phase, -Math.PI, 1e-9, 'D1 push: phase advances -PI per heave (signed)');
  near(pull(0.33 + Ph).phase - pull(0.33).phase, -Math.PI, 1e-9, 'D1 pull: phase advances -PI per heave (signed)');
  near(pushClip({ sync: 1.3 })(0.33 + Ph).phase - pushClip({ sync: 1.3 })(0.33).phase, -Math.PI, 1e-9, 'D1 push: sync offset keeps the -PI advance');

  // --- sign-only clips: every non-phase channel stays BIT-IDENTICAL ---
  // dance's beat landing is a contract with the music clock; push/pull's
  // heave clock is a contract with the object's motion (heavePulse lock).
  near(dance(0.5).bob, 4.8, 1e-9, 'D1 dance: beat landing unchanged (bob peak ON the beat)');
  near(dance(0.25).bob, 0, 1e-9, 'D1 dance: airborne between beats unchanged');
  near(dance(0.25).lean, 0.6 * 7 * Math.sin(Math.PI / 4), 1e-9, 'D1 dance: sway still on the beat clock (phB/4 at beat 0.5)');
  for (const t of [0, 0.23, 0.5, 0.71, 1.3, 1.87]) {
    const pulse = heavePulse(t, { rate: 0.5, sync: 0 });
    near(push(t).lean, 7 + (9 + 15 * 0.5) * pulse, 1e-9, `D1 push: lean still heavePulse-locked @${t}`);
    near(push(t).bob, 3 + 5 * pulse, 1e-9, `D1 push: bob still heavePulse-locked @${t}`);
    near(pull(t).lean, -(5 + (7 + 13 * 0.5) * pulse), 1e-9, `D1 pull: lean still heavePulse-locked @${t}`);
    near(pull(t).bob, 2.5 + 3.5 * pulse, 1e-9, `D1 pull: bob still heavePulse-locked @${t}`);
  }

  // --- source-negated clips: arms stay locked to the (negated) leg phase ---
  // Had crawl/swim negated only the emitted phase field, the diagonal /
  // windmill arms would desync from the legs and these identities break.
  const ampC = 0.35 + 0.65 * 0.8; // crawl reach def 0.8
  for (const t of [0.13, 0.57, 1.02, 2.44]) {
    const st = crawl(t);
    near(st.armR[0], 112 + 30 * ampC * Math.sin(st.phase), 1e-9, `D1 crawl: armR locked to the emitted phase (legL diagonal) @${t}`);
    near(st.armL[0], 112 - 30 * ampC * Math.sin(st.phase), 1e-9, `D1 crawl: armL locked to the emitted phase (legR diagonal) @${t}`);
    near(st.bob, crawlBodyDrop(62) + 4 * Math.abs(Math.sin(st.phase)), 1e-9, `D1 crawl: bob = pitch-derived drop + walkBob(phase) @${t}`);
  }
  const ampS = 30 + 30 * 0.7; // swim stroke def 0.7
  for (const t of [0.11, 0.46, 0.9, 1.77]) {
    const st = swim(t);
    near(st.armL[0], 122 + ampS * Math.sin(st.phase / 2), 1e-9, `D1 swim: windmill armL locked to half the emitted kick phase @${t}`);
    near(st.armR[0], 122 - ampS * Math.sin(st.phase / 2), 1e-9, `D1 swim: windmill armR counter-locked @${t}`);
  }

  // --- FIX-WALK-style contact velocity: under forward root motion the
  // CONTACT foot must sweep BACKWARD relative to the body (mean <= 0).
  // Measured through locomotion.ts's painter-exact foot helpers on the
  // states the clips emit (moves clips emit no strideU, so the legacy
  // sinusoidal painter path is the one that draws them). Pre-D1 sign
  // gives a POSITIVE mean — the +0.147 m/s-style forward sweep of
  // tests/fix-walk's header, in stage units.
  const contactVelMean = (clip, t0, t1) => {
    const dt = 1 / 480; const vs = [];
    for (let t = t0; t < t1; t += dt) {
      const a = clip(t), b = clip(t + dt);
      if (a.phase === undefined || b.phase === undefined) continue;
      const side = stanceSide(a.phase);
      if (footLift(a.phase, a.legs, side) === 0 && footLift(b.phase, b.legs, side) === 0)
        vs.push((footOffsetX(b.phase, b.legs, side) - footOffsetX(a.phase, a.legs, side)) / dt);
    }
    return { mean: vs.reduce((p, c) => p + c, 0) / vs.length, n: vs.length };
  };
  for (const [name, clip, span] of [
    ['crawl', crawlClip(), 3 / 0.7], ['swim', swimClip(), 3 / 0.8],
    ['dance', danceClip(), 3 * 240 / 112], ['push', pushClip(), 6], ['pull', pullClip(), 6],
  ]) {
    const { mean, n } = contactVelMean(clip, 0.05, span);
    ok(n > 50, `D1 ${name}: contact-velocity sample exists (n=${n})`);
    ok(mean <= 0, `D1 ${name}: contact foot body-relative velocity <= 0 under forward root motion (mean ${mean.toFixed(2)} units/s)`);
    ok(mean < -5, `D1 ${name}: contact sweep is decisively backward (mean ${mean.toFixed(2)} units/s)`);
  }

  // --- pivotTurnClip sign UNIFIED with locomotion.ts turnClip ---
  // Both pivots now advance phase by -steps*PI on smootherstep. Safe by
  // construction here: pivot's ph feeds ONLY `phase` and walkBob(ph, 3),
  // and walkBob is even in phase — every other channel is a function of
  // u, not ph, so it stays bit-identical (bob assertion below).
  const piv = pivotTurnClip(); // angle 180, dur 0.9, steps 3
  near(piv(0.45).phase, -1.5 * Math.PI, 1e-9, 'D1 pivot: mid-turn phase == -steps*PI/2 (sign unified)');
  near(turnClip({ steps: 3 }).fn(0.33).phase, piv(0.45).phase, 1e-9, 'D1 pivot: mid-turn phase equals locomotion turnClip at u=0.5');
  let prevPh = 0, mono = true;
  for (let i = 1; i <= 100; i++) {
    const st = piv(0.9 * (0.07 + 0.86 * i / 100));
    if (st.phase !== undefined) { if (st.phase > prevPh + 1e-12) mono = false; prevPh = st.phase; }
  }
  ok(mono, 'D1 pivot: stepping phase decreases monotonically through the turn');
  near(piv(0.45).bob, 3, 1e-9, 'D1 pivot: bob unchanged by the sign flip (walkBob is even)');

  // --- carry: NOT an offender (b2-12 §2) — signed pass-through proof ---
  // carryClip computes no phase; it transmits its wrapped gait's phase
  // (and therefore its FIX-WALK sign) unchanged. D1 makes NO code change
  // to carry; this regression test is the deliverable, with the doc line
  // in moves.ts's CARRY header.
  const decGait = (t) => ({ legs: 'walk', phase: -2.2 * t, bob: 5, lean: 1, armL: [10, -10], armR: [10, -10] });
  const carried = carryClip(decGait, { hold: 'front', load: 0.5, sway: 0.6 });
  for (const t of [0, 0.4, 1.3, 2.75]) eq(carried(t).phase, decGait(t).phase, `D1 carry: decreasing gait phase passes through exactly @${t}`);
  near(carried(1).phase - carried(0).phase, -2.2, 1e-12, 'D1 carry: transmitted phase advance stays negative (signed)');
  const realGait = walkCycle('normal', { speed: 1.2 });
  const realCarry = carryClip(realGait, { hold: 'front' });
  ok(realGait(1).phase - realGait(0).phase < 0, 'D1 carry: the real walk gait phase decreases (FIX-WALK sign)');
  eq(realCarry(1).phase - realCarry(0).phase, realGait(1).phase - realGait(0).phase, 'D1 carry: real gait signed advance transmitted unchanged');

  // --- climb: deliberately UNTOUCHED (staged in place against a
  // surface; no travel direction to reverse against, b2-12 §2). This
  // assertion pins the exclusion so nobody "fixes" it blind later.
  const climb = climbClip(); const Pcl = 1 / 0.55;
  near(climb(0.43 + Pcl).phase - climb(0.43).phase, TAU, 1e-9, 'D1 climb: phase still advances +2PI per period (excluded by design)');
}

// ============================== TABLES + SWEEPS ==============================
{
  const ids = ['pivot', 'crawl', 'climb', 'swim', 'dance', 'sitDown', 'standUp', 'kneel', 'push', 'pull', 'balance'];
  eq(JSON.stringify(Object.keys(MOVE_CLIP_FACTORIES).sort()), JSON.stringify([...ids].sort()), 'factory table covers the 11 moves');
  eq(JSON.stringify(Object.keys(MOVE_PARAMS).sort()), JSON.stringify([...ids].sort()), 'param table covers the 11 moves');
  eq(MOVE_LOOPS.crawl, 'wrap', 'crawl is a wrap loop');
  eq(MOVE_LOOPS.pivot, 'none', 'pivot is a oneshot');
  near(moveDuration('crawl', { rate: 0.5 }), 2, 1e-12, 'moveDuration crawl = period');
  near(moveDuration('dance', { bpm: 120 }), 2, 1e-12, 'moveDuration dance = 4 beats');
  near(moveDuration('sitDown', { dur: 2 }), 2, 1e-12, 'moveDuration sitDown = dur');
  near(moveDuration('pivot', { dur: 1.4 }), 1.4, 1e-12, 'moveDuration turn = dur');

  // extreme-param finite sweeps: defaults, each param at min and at max,
  // all-min, all-max — across t in [-0.5, 20]
  for (const id of ids) {
    const defs = MOVE_PARAMS[id];
    const sets = [{}];
    const allMin = {}, allMax = {};
    for (const [k, d] of Object.entries(defs)) {
      if (d.min !== undefined) { sets.push({ [k]: d.min }); allMin[k] = d.min; }
      if (d.max !== undefined) { sets.push({ [k]: d.max }); allMax[k] = d.max; }
    }
    sets.push(allMin, allMax);
    for (const ps of sets) {
      const clip = MOVE_CLIP_FACTORIES[id](ps);
      for (let t = -0.5; t <= 20; t += 0.31) finite(clip(t), `${id} ${JSON.stringify(ps)} @${t.toFixed(2)}`);
    }
  }
  // long-horizon finite sweep for the open-ended track + the beat clock
  const bal = balanceClip({ wobble: 1, seed: 99 });
  for (let t = 0; t <= 300; t += 0.77) finite(bal(t), `balance long @${t.toFixed(1)}`);
  const dan = danceClip({ bpm: 200, energy: 1 });
  for (let t = 0; t <= 120; t += 0.53) finite(dan(t), `dance long @${t.toFixed(1)}`);
}

// ==================== P3-14 ROOT MOTION + COUPLING + PERIOD ====================
// v7 P3 Seat 14 (finding p3-14; b2-12 P5): rootMotion metadata measured,
// speed/stride distance coupling, push/pull full-gait-cycle period.
import { walkPhase } from '../../template/src/core/motion.ts';
import { stageUnitsPerMetre } from '../../template/src/core/locomotion.ts';
{
  // --- rootMotion on EVERY MOVE_* def, values per the measured rule ---
  // (emitted-key census, n=201/clip at defaults: no clip emits any
  // position/root channel; 'forward' iff a gait phase is emitted).
  eq(JSON.stringify(Object.keys(MOVE_DEFS).sort()), JSON.stringify(Object.keys(MOVE_CLIP_FACTORIES).sort()), 'P3-14 MOVE_DEFS covers the 11 moves');
  const wantKind = { pivot: 'none', crawl: 'forward', climb: 'none', swim: 'forward', dance: 'forward', sitDown: 'none', standUp: 'none', kneel: 'none', push: 'forward', pull: 'forward', balance: 'none' };
  for (const [id, d] of Object.entries(MOVE_DEFS)) {
    ok(d.rootMotion && typeof d.rootMotion.kind === 'string', `P3-14 ${id}: rootMotion present`);
    eq(d.rootMotion.kind, wantKind[id], `P3-14 ${id}: rootMotion kind is the measured value`);
  }
  for (const id of ['swim', 'dance', 'push', 'pull']) near(MOVE_DEFS[id].rootMotion.stride, 0.62, 1e-12, `P3-14 ${id}: rootMotion stride = declared stride param default`);
  eq(MOVE_DEFS.crawl.rootMotion.stride, undefined, 'P3-14 crawl: no metre stride declared (t-driven; Seat 12 re-author owns its coupling)');

  // --- defaults are byte-identical to the pre-coupling clips ---
  // Closed-form legacy phase laws + NO strideU key at defaults, sampled
  // n=41 per clip on an incommensurate grid (the full-state pre/post
  // trace diff, 656 states 0 diffs, is recorded in finding p3-14).
  const grid = []; for (let i = 0; i <= 40; i++) grid.push(i * 0.173);
  for (const t of grid) {
    near(swimClip()(t).phase, -2 * TAU * 0.8 * t, 1e-9, `P3-14 swim default phase = legacy kick @${t}`);
    near(danceClip()(t).phase, -Math.PI * t * 112 / 60, 1e-9, `P3-14 dance default phase = legacy beat steps @${t}`);
    near(pushClip()(t).phase, -TAU * 0.5 * t * 0.5, 1e-9, `P3-14 push default phase = legacy heave steps @${t}`);
    near(pullClip()(t).phase, -TAU * 0.5 * t * 0.5 + Math.PI, 1e-9, `P3-14 pull default phase = legacy heave steps + PI @${t}`);
    for (const c of [swimClip(), danceClip(), pushClip(), pullClip()]) eq(c(t).strideU, undefined, `P3-14 defaults emit no strideU @${t}`);
  }

  // --- speed mode: phase derives via walkPhase, strideU emitted ---
  near(STRIDE_U_PER_METRE, stageUnitsPerMetre(1.75), 1e-9, 'P3-14 STRIDE_U_PER_METRE == locomotion stageUnitsPerMetre(1.75)');
  const SP = { speed: 1.2, stride: 0.5 };
  for (const t of [0, 0.31, 0.77, 1.93, 4.2]) {
    near(swimClip(SP)(t).phase, walkPhase(1.2 * t, 0.5), 1e-9, `P3-14 swim speed-mode kick phase == walkPhase @${t}`);
    near(danceClip(SP)(t).phase, walkPhase(1.2 * t, 0.5), 1e-9, `P3-14 dance speed-mode phase == walkPhase @${t}`);
    near(pushClip(SP)(t).phase, walkPhase(1.2 * t, 0.5), 1e-9, `P3-14 push speed-mode phase == walkPhase (sync 0) @${t}`);
    near(pullClip(SP)(t).phase, walkPhase(1.2 * t, 0.5) + Math.PI, 1e-9, `P3-14 pull speed-mode phase == walkPhase + PI @${t}`);
    for (const c of [swimClip(SP), danceClip(SP), pushClip(SP), pullClip(SP)])
      near(c(t).strideU, 0.5 * STRIDE_U_PER_METRE, 1e-9, `P3-14 speed mode emits strideU = stride x STRIDE_U_PER_METRE @${t}`);
  }
  // swim arms stay locked to the distance-derived kick (source derivation)
  for (const t of [0.13, 0.57, 1.02]) {
    const st = swimClip(SP)(t);
    near(st.armL[0], 122 + 51 * Math.sin(st.phase / 2), 1e-9, `P3-14 swim speed-mode armL locked to kick/2 @${t}`);
  }
  // dance/push/pull: every NON-phase channel is unchanged vs defaults in
  // speed mode (field-only derivation — beat/heave clocks are contracts)
  for (const t of grid) {
    const a = danceClip()(t), b = danceClip(SP)(t);
    for (const k of Object.keys(a)) if (k !== 'phase') eq(JSON.stringify(b[k]), JSON.stringify(a[k]), `P3-14 dance speed mode: .${k} unchanged @${t}`);
    const c = pushClip()(t), d = pushClip(SP)(t);
    for (const k of Object.keys(c)) if (k !== 'phase') eq(JSON.stringify(d[k]), JSON.stringify(c[k]), `P3-14 push speed mode: .${k} unchanged @${t}`);
  }
  // matched-speed identities: at speed = stride*rate (push) / stride*bpm/60
  // (dance) the distance phase coincides with the legacy clock exactly
  for (const t of [0.2, 0.9, 1.7]) {
    near(pushClip({ speed: 0.62 * 0.5, stride: 0.62 })(t).phase, pushClip()(t).phase, 1e-9, `P3-14 push matched-speed phase == legacy @${t}`);
    near(danceClip({ speed: 0.62 * 112 / 60, stride: 0.62 })(t).phase, danceClip()(t).phase, 1e-9, `P3-14 dance matched-speed phase == legacy @${t}`);
  }

  // --- push/pull loop period = FULL gait cycle (2/rate) ---
  near(moveDuration('push'), 4, 1e-12, 'P3-14 moveDuration push = 2/rate at defaults (was 1/rate = 2)');
  near(moveDuration('pull'), 4, 1e-12, 'P3-14 moveDuration pull = 2/rate at defaults (was 1/rate = 2)');
  near(moveDuration('push', { rate: 0.25 }), 8, 1e-12, 'P3-14 moveDuration push scales as 2/rate');
  near(MOVE_DEFS.push.duration, 4, 1e-12, 'P3-14 PUSH_DEF nominal duration = full gait cycle at default rate');
  near(MOVE_DEFS.pull.duration, 4, 1e-12, 'P3-14 PULL_DEF nominal duration = full gait cycle at default rate');
  for (const [nm, clip] of [['push', pushClip()], ['pull', pullClip()]]) {
    // the OLD declared period (1/rate = 2 s) advances the legs only -PI:
    // that was the seam error (drawn feet swap at the loop point)
    near(clip(0.33 + 2).phase - clip(0.33).phase, -Math.PI, 1e-9, `P3-14 ${nm}: phase advance over the OLD period is -PI (the corrected error)`);
    // the NEW period advances exactly -2PI and the drawn state wraps
    near(clip(0.33 + 4).phase - clip(0.33).phase, -TAU, 1e-9, `P3-14 ${nm}: phase advance over the full gait cycle is -2PI (signed)`);
    stateNear(clip(0.33), clip(0.33 + 4), 1e-9, `P3-14 ${nm}: drawn state wraps at 2/rate`);
    // the heave itself is untouched: non-phase channels still period 1/rate
    stateNear(clip(0.33), clip(0.33 + 2), 1e-9, `P3-14 ${nm}: heave channels still wrap at 1/rate (pulse clock unchanged)`);
  }
}

// ============================== EXAMPLE SCENE ==============================
{
  for (let lt = 0; lt <= EXAMPLE_SPAN; lt += 0.05) finite(exampleTimeline(lt), `example @${lt.toFixed(2)}`);
  det(exampleTimeline, 3.21, 'example timeline');
  near(exampleTimeline(0.25).headTurn, 0.46, 1e-9, 'example: mid-turn profile at 0.25 s');
  eq(exampleTimeline(1.3).flip, true, 'example: base layer holds the turn flip into the crawl');
  ok(exampleTimeline(1.3).bob > 30, 'example: crawl rides low');
  eq(exampleTimeline(5.3).legs, 'sit', 'example: seated on the stump at 5.3 s');
  near(exampleTimeline(5.3).sitOn, 0.45, 1e-12, 'example: seat height honoured');
  eq(exampleTimeline(7).legs, 'sit', 'example: rest hold stays seated');
  ok(exampleTimeline(12).lean > 15, 'example: pushing leans in');
  ok(exampleTimeline(15).armL[0] > 85, 'example: balance arms out on the log');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
