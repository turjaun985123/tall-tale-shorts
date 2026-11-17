// Agent 10 — control.ts (controller RUNTIME) unit suite.
// Run: bun control.test.mjs   (from this directory)
// All expectations are hand-computed from the frozen contracts:
//   smootherstep(u) = 6u^5 - 15u^4 + 10u^3 (motion.ts) — s(1/3)=17/81,
//   s(0.2)=0.05792, s(0.4)=0.31744, s(0.5)=0.5, s(0.6)=0.68256.
//   poseTrack move window for key [at, v, move] is [at-move, at].
//   blendPartials: numeric lerp, discrete switch at w>=0.5, endpoint-exact.
import {
  evaluateController, evaluatePriorityRig, resolvePriority,
  locomotionController, locomotionAnchors, gaitForSpeed,
  validateControllerDef, validatePriorityRig,
} from '../../template/src/core/control.ts';
import { evalClip, clipFn, blendPartials } from '../../template/src/core/clips.ts';
import { resolveState } from '../../template/src/core/controller.ts';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } };
const near = (a, b, msg, eps = 1e-9) => ok(typeof a === 'number' && Math.abs(a - b) < eps, `${msg} (got ${a}, want ${b})`);
const eq = (a, b, msg) => ok(a === b, `${msg} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

// ── shared clip fixtures ─────────────────────────────────────────────────
const constLean = (id, v) => ({ id, duration: 100, tracks: [{ kind: 'scalar', field: 'lean', keys: [[0, v]] }] });
// lean ramps 0 -> 8 linearly over local [0,2], then holds 8
const walkC = { id: 'walkClip', duration: 100, tracks: [{ kind: 'scalar', field: 'lean', keys: [[0, 0], [2, 8, 2, 'linear']] }] };
// lean 40 + a face track holding mood 'shock'
const reactC = { id: 'reactClip', duration: 100, tracks: [
  { kind: 'scalar', field: 'lean', keys: [[0, 40]] },
  { kind: 'face', keys: [{ t: 0, mood: 'shock' }] },
] };

// ── 1. P1-C's controller cases, reused through the runtime ───────────────
// (same def + anchors P1-C froze: walk --word butterfly@5, blend .3-->
//  react --time '9', blend 0--> walk)
const cdef = { states: [
  { id: 'walk', clip: 'walkClip', transitions: [{ to: 'react', at: 'word', anchor: 'butterfly', blend: 0.3 }] },
  { id: 'react', clip: 'reactClip', transitions: [{ to: 'walk', at: 'time', anchor: '9', blend: 0 }] },
] };
const cAnchors = { butterfly: 5.0 };
const cClips = { walkClip: walkC, reactClip: reactC };
const ev = (t) => evaluateController(cdef, cClips, cAnchors, t);

near(ev(3).lean, 8, 'P1C t=3: walk localT 3, lean held at 8');
{ const v = ev(5.0); near(v.lean, 8, 'P1C t=5.0: w=0 endpoint -> pure from-clip (walk@5)'); eq(v.mood, undefined, 'P1C t=5.0: one-sided mood omitted at w=0'); }
near(ev(5.0).lean, evalClip(walkC, 5).lean, 'P1C t=5.0 equals direct from-clip eval');
{ const v = ev(5.1); near(v.lean, 8 + 32 * (17 / 81), 'P1C t=5.1: w=smootherstep(1/3)=17/81 -> lean 8+32*17/81'); eq(v.mood, undefined, 'P1C t=5.1: discrete mood still from-side below w=0.5'); }
{ const v = ev(5.15); near(v.lean, 24, 'P1C t=5.15: w=0.5 -> lean midpoint 24'); eq(v.mood, 'shock', 'P1C t=5.15: discrete mood switches at w>=0.5'); }
{ const v = ev(6); near(v.lean, 40, 'P1C t=6: pure react'); eq(v.mood, 'shock', 'P1C t=6: mood shock'); }
near(ev(9.5).lean, 2, 'P1C t=9.5: hard cut at 9 -> walk localT 0.5 -> lean 2 (localT restarted)');
near(ev(5.3).lean, 40, 'P1C t=5.3: window closed -> pure react (w=1 side)');

// ClipSet accepts ClipFn entries identically (clipFn-wrapped defs)
const fnClips = { walkClip: clipFn(walkC), reactClip: clipFn(reactC) };
for (const t of [3, 5.0, 5.1, 5.15, 6, 9.5]) {
  eq(JSON.stringify(evaluateController(cdef, fnClips, cAnchors, t)), JSON.stringify(ev(t)), `ClipFn set == ClipDef set at t=${t}`);
}

// missing anchor never fires (through the runtime); zero-time cycle is safe
near(evaluateController(cdef, cClips, {}, 20).lean, 8, 'missing anchor: still walking at t=20');
const cyc = { states: [
  { id: 'A', clip: 'cA', transitions: [{ to: 'B', at: 'time', anchor: '1', blend: 0 }] },
  { id: 'B', clip: 'cB', transitions: [{ to: 'A', at: 'time', anchor: '1', blend: 0 }] },
] };
near(evaluateController(cyc, { cA: constLean('cA', 1), cB: constLean('cB', 2) }, {}, 2).lean, 1, 'zero-time A<->B cycle resolves to A (P1-C case)');
// a missing clip id degrades to the empty partial, never a throw
eq(JSON.stringify(evaluateController(cdef, {}, cAnchors, 6)), '{}', 'missing clips -> {} (totality)');

// blend endpoints, directly (the protocol property the runtime relies on)
eq(JSON.stringify(blendPartials({ lean: 3, mood: 'calm' }, { lean: 9, mood: 'shock' }, 0)), JSON.stringify({ lean: 3, mood: 'calm' }), 'blendPartials w=0 is pure from');
eq(JSON.stringify(blendPartials({ lean: 3, mood: 'calm' }, { lean: 9, mood: 'shock' }, 1)), JSON.stringify({ lean: 9, mood: 'shock' }), 'blendPartials w=1 is pure to');

// ── 1b. P3-14: phase blends along the SHORTEST ARC (b2-12 G4/P6) ────────
// Wrap-boundary case: from phase 0.1 to phase 2PI-0.1 (the same drawn
// phase as -0.1). A plain lerp sweeps 6.083 rad the long way round and
// its midpoint is PI (feet exactly swapped, legs spun backwards through
// the crossfade); the shortest arc is -0.2 rad and its midpoint is 0.
{
  const TAU = Math.PI * 2;
  const from = { phase: 0.1 }, to = { phase: TAU - 0.1 };
  near(blendPartials(from, to, 0).phase, 0.1, 'P3-14 blend phase w=0: pure from');
  near(blendPartials(from, to, 0.5).phase, 0.0, 'P3-14 blend phase wrap midpoint = 0 (short arc), NOT PI (long-way lerp)');
  const end = blendPartials(from, to, 1).phase;
  near(Math.atan2(Math.sin(end - to.phase), Math.cos(end - to.phase)), 0, 'P3-14 blend phase w=1: equals to (mod 2PI, the drawn state)');
  // total sweep across the blend is the short arc (0.2), never the long (6.083)
  let sweep = 0, prev = blendPartials(from, to, 0).phase;
  for (let i = 1; i <= 100; i++) { const v = blendPartials(from, to, i / 100).phase; sweep += Math.abs(v - prev); prev = v; }
  near(sweep, 0.2, 'P3-14 blend phase total sweep across wrap = 0.2 rad (short arc)', 1e-9);
  ok(sweep < Math.PI, 'P3-14 blend phase sweep is bounded by PI (never the long way round)');
  // forward wrap crossing (the walk->run case): from 5.9 to 0.35.
  // Shortest arc delta = -5.55 + 2PI = +0.73319 rad; midpoint =
  // 5.9 + 0.36659 = 6.26659 (=-0.01659 mod 2PI). Plain lerp midpoint
  // would be 3.125 — half a cycle away from both endpoints.
  const f2 = { phase: 5.9 }, t2 = { phase: 0.35 };
  const mid2 = blendPartials(f2, t2, 0.5).phase;
  near(mid2, 6.26659, 'P3-14 blend phase forward-wrap midpoint = 6.26659 (short arc)', 1e-4);
  near(Math.atan2(Math.sin(mid2 - -0.01659), Math.cos(mid2 - -0.01659)), 0, 'P3-14 blend phase forward-wrap midpoint = -0.01659 (mod 2PI)', 1e-4);
  ok(Math.abs(mid2 - 3.125) > 3, 'P3-14 blend phase forward-wrap midpoint is NOT the long-way lerp (3.125)');
  // non-phase numerics still lerp plainly, and one-sided phase steps as before
  near(blendPartials({ phase: 0.1, lean: 0 }, { phase: TAU - 0.1, lean: 10 }, 0.5).lean, 5, 'P3-14 blend: lean still lerps linearly beside phase');
  eq(blendPartials({ phase: 1 }, {}, 0.7).phase, undefined, 'P3-14 blend: one-sided phase follows the discrete switch (absent at w>=0.5)');
  eq(blendPartials({ phase: 1 }, {}, 0.3).phase, 1, 'P3-14 blend: one-sided phase holds from-side below w=0.5');
}

// ── 2. Interrupt: a transition firing DURING an open blend ───────────────
// A --word go@2.0, blend 1.0--> B --word stop@2.4, blend 0.4--> C
// constant leans 0 / 100 / 200 make the composition arithmetic exact.
const idef = { states: [
  { id: 'A', clip: 'cA0', transitions: [{ to: 'B', at: 'word', anchor: 'go', blend: 1.0 }] },
  { id: 'B', clip: 'cB100', transitions: [{ to: 'C', at: 'word', anchor: 'stop', blend: 0.4 }] },
  { id: 'C', clip: 'cC200', transitions: [] },
] };
const iClips = { cA0: constLean('cA0', 0), cB100: constLean('cB100', 100), cC200: constLean('cC200', 200) };
const iAnchors = { go: 2.0, stop: 2.4 };
const iev = (t) => evaluateController(idef, iClips, iAnchors, t).lean;

near(iev(2.2), 5.792, 'interrupt t=2.2: first blend w=s(0.2)=0.05792 -> 5.792');
near(iev(2.4), 31.744, 'interrupt t=2.4: at the interrupt instant value = interrupted prefix s(0.4)=0.31744 -> 31.744 (continuity)');
near(iev(2.399), 31.571, 'interrupt t=2.399: left approach follows the prefix (s(0.399)=0.31571)', 1e-3);
ok(Math.abs(iev(2.4) - 100) > 10, 'interrupt: NO pop to the bare intermediate clip (the naive protocol would jump 31.6 -> 100 at this instant)');
ok(Math.abs(iev(2.4 + 1e-6) - 31.744) < 0.01, 'interrupt: right side leaves the instant continuously');
near(iev(2.6), 134.128, 'interrupt t=2.6: live prefix s(0.6)=68.256 lerped to C at w=0.5 -> 134.128');
ok(Math.abs(iev(2.6) - 150) > 1, 'interrupt t=2.6: NOT the naive bare-B composition (150) — the from-side is the interrupted blend');
ok(Math.abs(iev(2.6) - 115.872) > 1, 'interrupt t=2.6: NOT freeze-frame either (115.872) — the from-side keeps animating');
near(iev(2.8), 200, 'interrupt t=2.8: second window closed -> pure C');
near(iev(3.5), 200, 'interrupt t=3.5: pure C');
// resolveState agrees the last transition is the reported blend (runtime never re-derives)
{ const r = resolveState(idef, iAnchors, 2.6); eq(r.stateId, 'C', 'resolveState: state C at 2.6'); eq(r.blendFrom, 'B', 'resolveState: blendFrom B'); near(r.blendWeight, 0.5, 'resolveState: weight 0.5'); }

// triple chain: A->B (go@2, blend 2.0) -> C (stop@2.5, blend 1.0) -> D (end@2.8, blend 0.5)
const tdef = { states: [
  { id: 'A', clip: 'cA0', transitions: [{ to: 'B', at: 'word', anchor: 'go', blend: 2.0 }] },
  { id: 'B', clip: 'cB100', transitions: [{ to: 'C', at: 'word', anchor: 'stop', blend: 1.0 }] },
  { id: 'C', clip: 'cC200', transitions: [{ to: 'D', at: 'word', anchor: 'end', blend: 0.5 }] },
  { id: 'D', clip: 'cD300', transitions: [] },
] };
const tClips = { ...iClips, cD300: constLean('cD300', 300) };
const tAnchors = { go: 2.0, stop: 2.5, end: 2.8 };
// at t=3.0: outer w = s((3.0-2.8)/0.5)=s(0.4)=0.31744;
// prefix (no 'end'): w2 = s((3.0-2.5)/1.0)=s(0.5)=0.5 over prefix1: w1 = s((3.0-2.0)/2.0)=s(0.5)=0.5 -> 50; -> lerp(50,200,0.5)=125;
// result = lerp(125, 300, 0.31744) = 125 + 175*0.31744 = 180.552
near(evaluateController(tdef, tClips, tAnchors, 3.0).lean, 180.552, 'triple interrupt chain composes recursively -> 180.552', 1e-6);

// ── 3. Priorities + recovery ──────────────────────────────────────────────
// base: a lone walking state (lean 4). carry (interact) ramps 80->88 over
// its local [0,4]; gasp/gasp2 (react) are constants 160/200.
const baseDef = { states: [{ id: 'walk', clip: 'baseWalk', transitions: [] }] };
const carryC = { id: 'carryC', duration: 100, tracks: [{ kind: 'scalar', field: 'lean', keys: [[0, 80], [4, 88, 4, 'linear']] }] };
const pClips = { baseWalk: constLean('baseWalk', 4), carryC, gaspC: constLean('gaspC', 160), gasp2C: constLean('gasp2C', 200) };
const rig = { base: baseDef, states: [
  { id: 'carry', clip: 'carryC', band: 'interact', at: 'word', anchor: 'pickup', hold: 4, blendIn: 0.2, blendOut: 0.2 },
  { id: 'gasp', clip: 'gaspC', band: 'react', at: 'word', anchor: 'snake', hold: 1.5 },
  { id: 'gasp2', clip: 'gasp2C', band: 'react', at: 'word', anchor: 'snake2', hold: 0.5 },
] };
const pAnchors = { pickup: 3.0, snake: 5.0, snake2: 5.2 };
const pev = (t) => evaluatePriorityRig(rig, pClips, pAnchors, t).lean;

near(pev(2), 4, 'priority t=2: base only');
near(pev(3.0), 4, 'priority t=3.0: carry entry instant, envelope 0 -> still base (continuous entry)');
near(pev(3.1), 42.1, 'priority t=3.1: envelope s(0.5)=0.5, carry@0.1=80.2 -> blend(4, 80.2, .5)=42.1');
near(pev(4), 82, 'priority t=4: carry full weight @local 1 -> 82');
near(pev(5.1), 160, 'priority t=5.1: react gasp preempts interact');
near(pev(5.3), 200, 'priority t=5.3: later same-band gasp2 wins the react band');
near(pev(5.9), 160, 'priority t=5.9: gasp2 window closed -> gasp RECOVERS within the band');
near(pev(6.8), 87.6, 'priority t=6.8: react done -> carry recovered, RESUMED at local 3.8 -> 87.6 (not restarted: restart would read 80.6)');
near(pev(7.1), 46, 'priority t=7.1: carry fading out, envelope 0.5, carry@4.1=88 -> blend(4, 88, .5)=46');
near(pev(7.5), 4, 'priority t=7.5: all windows closed -> base');
{ const w = resolvePriority(rig, pAnchors, 5.3);
  eq(w.length, 2, 'resolvePriority t=5.3: two band winners');
  eq(w[0].id, 'carry', 'resolvePriority: ascending order, interact first'); eq(w[1].id, 'gasp2', 'resolvePriority: react last');
  near(w[1].localT, 0.1, 'resolvePriority: winner localT = t - tau'); near(w[0].weight, 1, 'resolvePriority: carry at full weight'); }
{ const w = resolvePriority(rig, pAnchors, 6.8);
  eq(w.length === 1 && w[0].id, 'carry', 'resolvePriority t=6.8: only carry remains'); }

// ── 4. Locomotion factory (the worked example) ────────────────────────────
const lDef = locomotionController();
const lClips = { idle: constLean('idle', 0), walk: constLean('walk', 10), run: constLean('run', 20) };
const lAnchors = locomotionAnchors({ walkAt: 2, runAt: 5, walkDownAt: 9, idleAt: 12 });
eq(JSON.stringify(lAnchors), JSON.stringify({ 'loco:walk': 2, 'loco:run': 5, 'loco:walk:down': 9, 'loco:idle': 12 }), 'locomotionAnchors compiles the default names');
const lev = (t) => evaluateController(lDef, lClips, lAnchors, t).lean;
near(lev(1), 0, 'loco t=1: idle');
near(lev(2.09), 5, 'loco t=2.09: mid-crossfade w=s(0.5) -> 5');
near(lev(3), 10, 'loco t=3: walk');
near(lev(6), 20, 'loco t=6: run');
near(lev(10), 10, 'loco t=10: walked down');
near(lev(13), 0, 'loco t=13: idle again');
eq(gaitForSpeed(0), 'idle', 'gait 0 -> idle'); eq(gaitForSpeed(-2), 'idle', 'gait negative -> idle');
eq(gaitForSpeed(0.8), 'walk', 'gait 0.8 -> walk'); eq(gaitForSpeed(2.59), 'walk', 'gait 2.59 -> walk');
eq(gaitForSpeed(2.6), 'run', 'gait 2.6 -> run'); eq(gaitForSpeed(3, { walkAt: 1, runAt: 4 }), 'walk', 'gait custom thresholds respected');
{ const custom = locomotionController({ blend: 0, clips: { walk: 'trot' } });
  eq(custom.states[1].clip, 'trot', 'factory: custom walk clip id'); eq(custom.states[0].transitions[0].blend, 0, 'factory: custom blend 0'); }

// ── 5. Validators (the loud half) ─────────────────────────────────────────
eq(validateControllerDef(cdef, cClips).length, 0, 'validator: P1-C def is clean');
eq(validateControllerDef(lDef, lClips).length, 0, 'validator: locomotion def is clean');
eq(validatePriorityRig(rig, pClips).length, 0, 'validator: priority rig is clean');
const bad = { states: [
  { id: 'x', clip: 'ghostClip', transitions: [{ to: 'nowhere', at: 'word', anchor: 'w', blend: -1 }] },
  { id: 'x', clip: 'walkClip', transitions: [{ to: 'x', at: 'time', anchor: 'abc', blend: 0 }, { to: 'x', at: 'word', blend: 0 }] },
] };
{ const probs = validateControllerDef(bad, cClips);
  ok(probs.length >= 5, `validator: bad def reports >=5 problems (got ${probs.length})`);
  ok(probs.some((p) => p.includes("missing clip 'ghostClip'")), 'validator: flags missing clip');
  ok(probs.some((p) => p.includes("unknown state 'nowhere'")), 'validator: flags dangling target');
  ok(probs.some((p) => p.includes('duplicate state id')), 'validator: flags duplicate id');
  ok(probs.some((p) => p.includes('negative blend')), 'validator: flags negative blend');
  ok(probs.some((p) => p.includes('can never fire')), 'validator: flags unparseable time anchor / missing anchor name'); }
{ const probs = validatePriorityRig({ base: baseDef, states: [{ id: 'p', clip: 'nope', band: 'react', at: 'word', hold: -2 }] }, pClips);
  ok(probs.some((p) => p.includes('negative hold')), 'validator: flags negative hold');
  ok(probs.some((p) => p.includes("missing clip 'nope'")), 'validator: flags priority missing clip'); }
ok(validateControllerDef({ states: [] }).length === 1, 'validator: empty def reported (not thrown)');

// ── 6. Determinism under shuffled evaluation order ────────────────────────
const probes = [
  ...[0.5, 2.2, 2.4, 2.6, 2.8, 3.5].map((t) => ['int', t, () => iev(t)]),
  ...[2, 3.1, 4, 5.1, 5.3, 5.9, 6.8, 7.1, 7.5].map((t) => ['pri', t, () => pev(t)]),
  ...[3, 5.0, 5.1, 5.15, 6, 9.5].map((t) => ['p1c', t, () => ev(t)]),
  ...[1, 2.09, 3, 6, 10, 13].map((t) => ['loco', t, () => lev(t)]),
];
const inOrder = probes.map(([k, t, f]) => `${k}@${t}=${JSON.stringify(f())}`);
const shuffledIdx = probes.map((_, i) => (i * 7 + 3) % probes.length); // a fixed derangement-ish order
const shuffled = new Array(probes.length);
for (const i of shuffledIdx) { const [k, t, f] = probes[i]; shuffled[i] = `${k}@${t}=${JSON.stringify(f())}`; }
eq(JSON.stringify(shuffled), JSON.stringify(inOrder), 'determinism: shuffled eval order gives identical results at every probe');
const again = probes.map(([k, t, f]) => `${k}@${t}=${JSON.stringify(f())}`);
eq(JSON.stringify(again), JSON.stringify(inOrder), 'determinism: repeated evaluation is identical (no accumulated state)');

// ── 7. The staged example scene actually runs ─────────────────────────────
const { poseKit } = await import('./example-scene.ts');
near(poseKit(0.5).bob, 1.5, 'example t=0.5: idle breathing bob at smootherstep(0.5)');
eq(poseKit(0.5).mood, 'calm', 'example t=0.5: idle mood');
eq(JSON.stringify(poseKit(3).armL), JSON.stringify([40, -30]), 'example t=3: carry arms up (first state key)');
eq(poseKit(3).mood, 'content', 'example t=3: carry mood over walk');
eq(poseKit(5.1).mood, 'shock', 'example t=5.1: gasp preempts at full weight');
eq(poseKit(5.1).armL, undefined, 'example t=5.1: at w=1 the gasp replaces unspecified channels (arms leave the partial)');
eq(JSON.stringify(poseKit(6.9).armL), JSON.stringify([46, -34]), 'example t=6.9: carry recovered mid-action (re-grip key, not a restart)');
eq(poseKit(6.9).mood, 'content', 'example t=6.9: carry mood back after recovery');

console.log(`control.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
