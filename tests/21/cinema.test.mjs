// Agent 21 — cinema.ts (cinematic camera intelligence) unit suite.
// Run: bun cinema.test.mjs   (from this directory)
// Proves, per the seat brief: framing-solver geometry (subject lands at
// the requested frame fraction within epsilon, measured by the module's
// own projection), the v5 camera-distance rule DERIVED from geometry,
// handheld determinism + bounded amplitude, whip endpoints exact +
// mid-swing FOV punch, the matchCut shared-screen-position invariant,
// the CamClip evaluator's clips.ts-parallel semantics, and no-NaN sweeps
// over every move incl. degenerate parameters.
import {
  FRAME_ASPECT, SHOT_SCALES, aimForScreenPos, arcMove, attentionCue,
  blendCamStates, camClipFn, camForScale, distForHeight, distForWidth,
  evalCamClip, focusPullScale, frameHeightAt, frameSubject, frameWidthAt,
  handheld, mergeCamPartial, panFollow, planMatchCut, pullOut, pushIn,
  rackFocus, screenPosOf, shotScaleFrac, subjectPath, tiltReveal,
  toRigFrame, whipPanMove,
} from '../../template/src/core/cinema.ts';
import { EXAMPLE_DURATION, cameraAt } from './example-scene.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const near = (a, b, m, e = 1e-9) => ok(typeof a === 'number' && Math.abs(a - b) <= e, `${m} (got ${a}, want ${b})`);
const nearV = (a, b, m, e = 1e-9) => ok(Array.isArray(a) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= e), `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);
const finiteState = (s, m) => {
  for (const k of ['pos', 'look']) if (s[k] !== undefined) ok(s[k].every(Number.isFinite), `${m}: ${k} finite`);
  for (const k of ['fov', 'roll', 'focus', 'focusScale', 'lightBias']) if (s[k] !== undefined) ok(Number.isFinite(s[k]), `${m}: ${k} finite`);
};

// ── 1. Frame geometry + the v5 distance rule, derived ────────────────────
near(frameHeightAt(10, 36), 20 * Math.tan(Math.PI / 10), 'frameHeightAt = 2*d*tan(fov/2)', 1e-12);
near(distForHeight(2, 2 / frameHeightAt(7, 36), 36), 7, 'distForHeight inverts frameHeightAt', 1e-9);
{ // the roundtrip, stated plainly: a 2 m subject at distForHeight(2, .5) fills half the frame
  const d = distForHeight(2, 0.5, 36);
  near(2 / frameHeightAt(d, 36), 0.5, 'roundtrip: subject fills the requested fraction');
}
// THE v5 RULE: "10 m object needs 25–30 m at fov 36" == fraction 0.51–0.62.
{
  const d55 = distForHeight(10, 0.55, 36);
  ok(d55 >= 25 && d55 <= 30, `v5 rule derived: 10 m @ 0.55 fraction -> ${d55.toFixed(2)} m in [25, 30]`);
  near(distForHeight(10, 0.62, 36), 24.82, 'v5 rule bound: 0.62 -> ~24.8 m', 0.05);
  near(distForHeight(10, 0.51, 36), 30.18, 'v5 rule bound: 0.51 -> ~30.2 m', 0.05);
}
near(frameWidthAt(9, 36), frameHeightAt(9, 36) * FRAME_ASPECT, 'frameWidthAt = height * aspect');
near(distForWidth(3, 0.5, 36), 3 / (2 * 0.5 * Math.tan(Math.PI / 10) * FRAME_ASPECT), 'distForWidth formula', 1e-9);
ok(shotScaleFrac('medium') === SHOT_SCALES.medium && shotScaleFrac(0.4) === 0.4, 'shotScaleFrac resolves names and raw fractions');

// camForScale: the subject's projected HEIGHT fraction equals the scale.
{
  const base = [3, 0, -2], H = 1.8;
  for (const name of ['wide', 'medium', 'mediumClose', 'closeUp']) {
    const f = camForScale(base, H, name, { azimuth: 0.5 });
    const top = screenPosOf(f, f.fov, [base[0], base[1] + H, base[2]]);
    const bot = screenPosOf(f, f.fov, base);
    near(Math.abs(top.y - bot.y), SHOT_SCALES[name], `camForScale ${name}: projected height fraction == scale`, 2e-3);
    near(top.x, 0.5, `camForScale ${name}: subject centred horizontally`, 2e-3);
    ok(Math.abs(f.dist - distForHeight(H, SHOT_SCALES[name], 36)) / f.dist < 0.02, `camForScale ${name}: dist is the derived distance (refined <= 2%)`);
  }
}

// ── 2. Framing solver ────────────────────────────────────────────────────
{
  const box = { center: [0, 1.0, 0], size: [0.7, 2.0, 0.4] }; // a standing figure
  const c = frameSubject(box, { rule: 'center' });
  near(c.screen.x, 0.5, 'frameSubject center: x = 0.5', 0.01);
  near(c.screen.y, 0.5, 'frameSubject center: y = 0.5', 0.01);
  const t = frameSubject(box, { rule: 'thirds', side: -1 });
  near(t.screen.x, 1 / 3, 'frameSubject thirds: subject on the left third line', 0.01);
  near(t.screen.y, 0.58, 'frameSubject thirds: y = 0.58', 0.01);
  const g = frameSubject(box, { rule: 'golden', side: 1 });
  near(g.screen.x, 0.618, 'frameSubject golden: x = 0.618', 0.01);
  // headroom: the subject's TOP lands at 1 - headroom
  const hr = frameSubject(box, { rule: 'thirds', headroom: 0.2 });
  const topY = screenPosOf(hr, hr.fov, [box.center[0], box.center[1] + box.size[1] / 2, box.center[2]]).y;
  near(topY, 0.8, 'frameSubject headroom 0.2: top at 0.80 of frame', 0.015);
  // the whole subject is INSIDE the frame for every rule
  for (const [nm, f] of [['center', c], ['thirds', t], ['golden', g], ['headroom', hr]]) {
    const top = screenPosOf(f, f.fov, [0, 2.0, 0]), bot = screenPosOf(f, f.fov, [0, 0, 0]);
    ok(top.y <= 1.001 && bot.y >= -0.001, `frameSubject ${nm}: subject vertically inside frame (top ${top.y.toFixed(3)}, bottom ${bot.y.toFixed(3)})`);
  }
  // a WIDE subject is fit by width, not height
  const wideBox = { center: [0, 0.5, 0], size: [6, 1.0, 0.5] };
  const wf = frameSubject(wideBox, {});
  const left = screenPosOf(wf, wf.fov, [-3, 0.5, 0]), right = screenPosOf(wf, wf.fov, [3, 0.5, 0]);
  ok(left.x >= -0.001 && right.x <= 1.001, `frameSubject wide box: width fits (L ${left.x.toFixed(3)}, R ${right.x.toFixed(3)})`);
  // aimForScreenPos standalone: arbitrary fraction from an off-axis position
  const look = aimForScreenPos([4, 3, 6], [0, 1, 0], { x: 0.25, y: 0.7 }, 40);
  const sp = screenPosOf({ pos: [4, 3, 6], look }, 40, [0, 1, 0]);
  near(sp.x, 0.25, 'aimForScreenPos: x hits 0.25', 0.005);
  near(sp.y, 0.7, 'aimForScreenPos: y hits 0.7', 0.005);
}

// ── 3. Match cut — the shared screen position invariant ──────────────────
{
  const camA = camForScale([0, 0, 0], 1.8, 'medium', { azimuth: 0.3 });
  const a = { cam: camA, fov: camA.fov };
  const subjA = [0, 1.1, 0];
  const sA = screenPosOf(camA, camA.fov, subjA);
  const plan = planMatchCut(a, subjA, [30, 0.5, -12], { dir: [-0.4, 0.25, 1], dist: 6.5, fov: 44 });
  near(plan.screen.x, sA.x, 'matchCut: subject x identical across the cut', 0.01);
  near(plan.screen.y, sA.y, 'matchCut: subject y identical across the cut', 0.01);
  near(Math.hypot(plan.cam.pos[0] - 30, plan.cam.pos[1] - 0.5, plan.cam.pos[2] + 12), 6.5, 'matchCut: camera B at the requested distance', 1e-9);
  // keepScale: same screen HEIGHT fraction for a differently-sized
  // subject — B's shared point is the CORRESPONDING point (same relative
  // height 1.1/1.8 on a 0.9 m figure -> y = 0.55 over a base at y = 0)
  const subjB = [30, 0.55, -12];
  const plan2 = planMatchCut(a, subjA, subjB, { dir: [0, 0.2, 1], keepScale: { heightA: 1.8, heightB: 0.9 } });
  const topB = screenPosOf(plan2.cam, plan2.fov, [30, 0.9, -12]).y;
  const botB = screenPosOf(plan2.cam, plan2.fov, [30, 0, -12]).y;
  const topA = screenPosOf(camA, camA.fov, [0, 1.8, 0]).y;
  const botA = screenPosOf(camA, camA.fov, [0, 0, 0]).y;
  // keepScale preserves the NOMINAL fraction (height at shared-point
  // depth); the tilt-foreshortened readings differ by ~1.6% here because
  // the two cameras sit at different relative elevations — documented.
  near(Math.abs(topB - botB), Math.abs(topA - botA), 'matchCut keepScale: screen height fraction preserved', 0.02);
}

// ── 4. CamClip evaluator — clips.ts-parallel semantics ───────────────────
{
  const def = {
    id: 'test-cam', duration: 4, tracks: [
      { kind: 'cam', keys: [
        { t: 0, state: { pos: [0, 1.6, 8], look: [0, 1.2, 0], fov: 36 } },
        { t: 2, state: { pos: [0, 1.6, 4], look: [0, 1.2, 0], fov: 36 }, moveSecs: 1, ease: 'linear' },
      ] },
      { kind: 'channel', field: 'focus', keys: [[0, 8], [2, 4, 1, 'linear']] },
    ],
  };
  const mid = evalCamClip(def, 1.5); // halfway through the [1,2] move window, linear
  nearV(mid.pos, [0, 1.6, 6], 'evalCamClip: pos lerps inside the move window');
  near(mid.focus, 6, 'evalCamClip: channel track lerps (poseTrack semantics)');
  nearV(evalCamClip(def, 0).pos, [0, 1.6, 8], 'evalCamClip: first key holds at t=0');
  nearV(evalCamClip(def, 3).pos, [0, 1.6, 4], 'evalCamClip: end state holds after last key');
  nearV(evalCamClip(def, 0.5).pos, [0, 1.6, 8], 'evalCamClip: floor holds before the move window');
  // loop wrap + pingpong via clipLocalTime
  const wrap = { ...def, loop: 'wrap' };
  nearV(evalCamClip(wrap, 5.5).pos, evalCamClip(wrap, 1.5).pos, 'evalCamClip wrap: t=5.5 == t=1.5 (duration 4)');
  const pp = { ...def, loop: 'pingpong' };
  nearV(evalCamClip(pp, 6.5).pos, evalCamClip(pp, 1.5).pos, 'evalCamClip pingpong: t=6.5 mirrors to 1.5');
  // speed param
  nearV(evalCamClip(def, 0.75, { speed: 2 }).pos, evalCamClip(def, 1.5).pos, 'evalCamClip: speed param scales local time');
  // discrete atmosphere steps AT the key, never inside the window
  const atm = { id: 'atm', duration: 3, tracks: [{ kind: 'cam', keys: [
    { t: 0, state: { atmosphere: 'day' } },
    { t: 2, state: { atmosphere: 'dusk' }, moveSecs: 1 },
  ] }] };
  ok(evalCamClip(atm, 1.5).atmosphere === 'day', 'evalCamClip: atmosphere holds floor inside the move window');
  ok(evalCamClip(atm, 2).atmosphere === 'dusk', 'evalCamClip: atmosphere steps at the key time');
  // blendCamStates protocol: numeric lerp, discrete switch at w >= 0.5
  const bl = blendCamStates({ pos: [0, 0, 0], look: [0, 0, 0], fov: 30, atmosphere: 'day' }, { pos: [2, 0, 0], look: [0, 2, 0], fov: 50, atmosphere: 'night' }, 0.25);
  nearV(bl.pos, [0.5, 0, 0], 'blendCamStates: pos lerps at w=0.25');
  near(bl.fov, 35, 'blendCamStates: fov lerps at w=0.25');
  ok(bl.atmosphere === 'day', 'blendCamStates: atmosphere from-side below w=0.5');
  ok(blendCamStates({ atmosphere: 'day' }, { atmosphere: 'night' }, 0.5).atmosphere === 'night', 'blendCamStates: atmosphere switches at w=0.5');
  // mergeCamPartial: undefined never erases
  const mg = mergeCamPartial({ pos: [1, 2, 3], look: [0, 0, 0], fov: 40 }, { fov: undefined, focus: 5 });
  ok(mg.fov === 40 && mg.focus === 5, 'mergeCamPartial: undefined is absent, present fields win');
  // camClipFn adapter
  nearV(camClipFn(def)(1.5).pos, [0, 1.6, 6], 'camClipFn adapts a def to the currency');
}

// ── 5. The move library ──────────────────────────────────────────────────
{
  const A = { pos: [0, 1.6, 9], look: [0, 1.2, 0], fov: 36 };
  const B = { pos: [0, 1.6, 5], look: [0, 1.2, 0], fov: 36 };
  const push = pushIn(A, B, { dur: 2 });
  nearV(push(0).pos, A.pos, 'pushIn: starts exactly at from');
  nearV(push(2).pos, B.pos, 'pushIn: ends exactly at to');
  nearV(push(99).pos, B.pos, 'pushIn: holds the end pose');
  const d0 = Math.hypot(...push(0.6).pos.map((v, i) => v - A.look[i]));
  const d1 = Math.hypot(...push(1.2).pos.map((v, i) => v - A.look[i]));
  ok(d1 < d0, 'pushIn: distance to subject shrinks through the move');
  nearV(pullOut(B, A, { dur: 2 })(2).pos, A.pos, 'pullOut: ends at the wide pose');
  // tiltReveal: aim rises, camera (nearly) stays
  const tilt = tiltReveal([0, 1.2, 6], [0, 0.2, 0], [0, 1.6, 0], { dur: 1.5 });
  nearV(tilt(0).look, [0, 0.2, 0], 'tiltReveal: starts on the low detail');
  nearV(tilt(1.5).look, [0, 1.6, 0], 'tiltReveal: ends on the subject');
  nearV(tilt(0.7).pos, [0, 1.2, 6], 'tiltReveal: camera position fixed (rise 0)');
  // arcMove: stays on its circle, ends at a1
  const arc = arcMove([0, 0, 0], { radius: 6, height: 2, a0: -0.4, a1: 0.4, dur: 3 });
  for (const t of [0, 1, 2, 3]) {
    const p = arc(t).pos;
    near(Math.hypot(p[0], p[2]), 6, `arcMove t=${t}: on the circle`);
    near(p[1], 2, `arcMove t=${t}: height held`);
  }
  nearV(arc(3).pos, [Math.sin(0.4) * 6, 2, Math.cos(0.4) * 6], 'arcMove: ends at a1');
  nearV(arc(1).look, [0, 0, 0], 'arcMove: aims at the centre');
  // panFollow: rides the offset, leads the aim
  const subj = subjectPath([0, 0, 0], [10, 0, 0], 5);
  const follow = panFollow(subj, { offset: [0, 1.8, 5], lead: 0.3, lookLift: 1.2 });
  const f2 = follow(2);
  nearV(f2.pos, [subj(2)[0], 1.8, 5], 'panFollow: camera rides at subject + offset');
  near(f2.look[0], subj(2.3)[0], 'panFollow: aim leads the subject by `lead` seconds');
  near(f2.look[1], 1.2, 'panFollow: lookLift raises the aim');
  // rackFocus / focusPullScale / attentionCue channels
  near(rackFocus(8, 3, { dur: 1 })(1).focus, 3, 'rackFocus: ends on the near subject distance');
  near(rackFocus(8, 3, { dur: 1 })(0).focus, 8, 'rackFocus: starts on the far subject distance');
  near(focusPullScale(1, 1.06, { dur: 1 })(1).focusScale, 1.06, 'focusPullScale: ends at the emphasis scale');
  const cue = attentionCue({ bias: 0.8, atmosphere: 'dusk', dur: 1 });
  near(cue(1).lightBias, 0.8, 'attentionCue: lightBias ramps to the bias');
  ok(cue(0).atmosphere === 'dusk', 'attentionCue: atmosphere channel present as data from t=0');
}

// ── 6. Handheld — determinism, seed sensitivity, bounded amplitude ───────
{
  const base = { pos: [0, 1.6, 6], look: [0, 1.2, 0], fov: 36 };
  const h1 = handheld(base, { amp: 0.05, seed: 7 });
  const h2 = handheld(base, { amp: 0.05, seed: 7 });
  const h3 = handheld(base, { amp: 0.05, seed: 8 });
  let same = true, diff = false, bounded = true, lookBounded = true;
  for (let i = 0; i < 400; i++) {
    const t = i * 0.037;
    const a = h1(t), b = h2(t), c = h3(t);
    if (JSON.stringify(a) !== JSON.stringify(b)) same = false;
    if (JSON.stringify(a) !== JSON.stringify(c)) diff = true;
    for (let ax = 0; ax < 3; ax++) {
      const lim = ax === 1 ? 0.05 * 0.6 : 0.05;
      if (Math.abs(a.pos[ax] - base.pos[ax]) > lim + 1e-12) bounded = false;
      if (Math.abs(a.look[ax] - base.look[ax]) > 0.3 + 1e-12) lookBounded = false;
    }
  }
  ok(same, 'handheld: same seed -> identical offsets at 400 sampled times (seek-safe)');
  ok(diff, 'handheld: different seed -> different performance');
  ok(bounded, 'handheld: |pos offset| <= amp per axis (y <= 0.6*amp) at all samples');
  ok(lookBounded, 'handheld: |look offset| <= lookAmp (6*amp default) at all samples');
  const h0 = handheld(base, { amp: 0, seed: 3 });
  nearV(h0(1.7).pos, base.pos, 'handheld amp 0: exactly the base pose');
}

// ── 7. Whip pan — endpoints exact, punch only mid-swing ──────────────────
{
  const A = { pos: [-4, 2, 5], look: [0, 1, 0], fov: 48 };
  const B = { pos: [4, 2, 5], look: [0, 1, 0], fov: 48 };
  const whip = whipPanMove(A, B, { dur: 0.28, punch: 7 });
  nearV(whip(0).pos, A.pos, 'whip: t=0 is exactly the from pose');
  near(whip(0).fov, 48, 'whip: t=0 fov untouched (punch is 0 at the ends)');
  nearV(whip(0.28).pos, B.pos, 'whip: t=dur is exactly the to pose');
  near(whip(0.28).fov, 48, 'whip: t=dur fov untouched');
  nearV(whip(5).pos, B.pos, 'whip: holds the end pose after dur');
  const mid = whip(0.14);
  ok(mid.fov < 48 - 6, `whip: mid-swing fov punched in (got ${mid.fov.toFixed(2)} < 42)`);
  ok(mid.pos[0] > -4 && mid.pos[0] < 4, 'whip: mid-swing position is between the ends');
}

// ── 8. No-NaN sweeps — every move, degenerate params included ────────────
{
  const A = { pos: [0, 1.6, 9], look: [0, 1.2, 0], fov: 36 };
  const B = { pos: [1, 2, 4], look: [0.5, 1, 0], fov: 44 };
  const moves = [
    ['pushIn dur 0', pushIn(A, B, { dur: 0 })],
    ['pushIn dur -1', pushIn(A, B, { dur: -1 })],
    ['pullOut default', pullOut(A, B)],
    ['tiltReveal dur 0', tiltReveal([0, 0, 5], [0, 0, 0], [0, 2, 0], { dur: 0, rise: 1 })],
    ['arcMove radius 0', arcMove([0, 0, 0], { radius: 0, dur: 0 })],
    ['panFollow static', panFollow(subjectPath([1, 1, 1], [1, 1, 1], 0), { offset: [0, 0, 0] })],
    ['handheld amp 0 seed 0', handheld(A, { amp: 0, seed: 0 })],
    ['whip dur 0', whipPanMove(A, B, { dur: 0 })],
    ['rackFocus dur 0', rackFocus(0, 0, { dur: 0 })],
    ['focusPullScale default', focusPullScale()],
    ['attentionCue default', attentionCue()],
    ['evalCamClip empty tracks', (t) => evalCamClip({ id: 'e', duration: 0, tracks: [] }, t)],
    ['evalCamClip empty keys', (t) => evalCamClip({ id: 'e2', duration: 2, tracks: [{ kind: 'cam', keys: [] }, { kind: 'channel', field: 'fov', keys: [] }] }, t)],
  ];
  for (const [name, fn] of moves) {
    for (const t of [-1, 0, 0.13, 0.5, 1.7, 3.3, 10, 1e6]) finiteState(fn(t), `${name} @ t=${t}`);
  }
  // example scene composes real moves end-to-end without NaN
  for (let t = 0; t <= EXAMPLE_DURATION; t += 0.31) finiteState(cameraAt(t), `example scene @ t=${t.toFixed(2)}`);
  const rf = toRigFrame(cameraAt(1.2), 36);
  ok(Number.isFinite(rf.pos.x) && Number.isFinite(rf.look.y) && rf.fov === 36, 'toRigFrame: bridges a CamState to the v5 RigFrame idiom');
}

console.log(`\ncinema.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
