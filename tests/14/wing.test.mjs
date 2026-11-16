// wing.test.mjs — v7 P3 Seat 5 (wing channel + Pip fix, D6 third / R12).
// Run: bun tests/14/wing.test.mjs   (from the skill root)
// Proofs: (1) the secondary.ts wing evaluator (fold/spread/flap semantics
// on the house spring model), (2) the toon.ts wing painter honouring the
// declared segment count (near chain + far wing behind the body), (3) the
// characters.ts rig→look bridge for wing defs. The wingless byte-identical
// A/B against the pre-change painter is a harness proof recorded in
// findings/p3-05-wing-channel.md (it needs the pre-change snapshot, which
// is deliberately not vendored into the skill — same rule as tests/07's
// painter-identity battery).
import { wingChain, wingPose, wingFlap, springFromAppendage } from '../../template/src/core/secondary.ts';
import { drawToon, wingChainGeom } from '../../template/src/core/toon.ts';
import { appendageLook, instantiate, BIRD_DEF, BIRD_RIG } from '../../template/src/core/characters.ts';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };
const near = (name, a, b, tol) => ok(`${name} (got ${a}, want ${b} ±${tol})`, Math.abs(a - b) <= tol);

// ------------------------------------------------------- evaluator: rest
{
  const folded = wingChain({}, 2, { idleAmp: 0 }, 3.7);
  ok('folded rest exact: [foldBase, foldBase − foldBend] = [1.25, −0.75]',
    folded[0] === 1.25 && folded[1] === 1.25 - 2.0);
  const spread = wingChain({}, 2, { idleAmp: 0, fold: 0 }, 3.7);
  near('spread rest: [spreadBase, spreadBase + spreadBend] = [1.5, 1.68]', spread[0], 1.5, 1e-12);
  near('spread rest seg1', spread[1], 1.5 + 0.18, 1e-12);
  const mid = wingChain({}, 2, { idleAmp: 0, fold: 0.5 }, 3.7);
  near('half-fold base = midpoint of fold/spread bases', mid[0], 1.375, 1e-12);
  near('half-fold bend = midpoint of bends', mid[1] - mid[0], -0.91, 1e-12);
  // Folded and spread are DIFFERENT silhouettes, not one shape rotated:
  // tip reach from the root (unit segment lengths) differs by > 40%.
  const reach = (segs) => {
    let x = 0, y = 0;
    for (const a of segs) { x += Math.sin(a); y += Math.cos(a); }
    return Math.hypot(x, y);
  };
  ok('folded reach < 60% of spread reach (different silhouette)',
    reach(folded) < 0.6 * reach(spread));
  ok('fold is not a rotation: bend changes with fold',
    Math.abs((folded[1] - folded[0]) - (spread[1] - spread[0])) > 1.5);
}

// ------------------------------------------------------ evaluator: flap
{
  const motion = { phase: (tt) => tt * 4.0 };
  near('wingFlap at spread = flapAmp·sin(phase)',
    wingFlap(motion, { fold: 0 }, 0.3), 0.5 * Math.sin(1.2), 1e-12);
  ok('wingFlap at full fold = 0 (a folded wing does not flap)',
    wingFlap(motion, { fold: 1 }, 0.3) === 0);
  ok('wingFlap with no phase driver = 0', wingFlap({}, { fold: 0 }, 0.3) === 0);
  const pose = wingPose(motion, 2, { fold: 0, idleAmp: 0 }, 0.3);
  near('wingPose.flap === wingFlap', pose.flap, wingFlap(motion, { fold: 0 }, 0.3), 1e-12);
  // Per-segment flap lag: at spread the tip's flap term trails the base's.
  const segs = wingChain(motion, 2, { fold: 0, idleAmp: 0 }, 0.3);
  near('seg0 carries the full flap', segs[0], 1.5 + 0.5 * Math.sin(1.2), 1e-12);
  near('seg1 flap lags by flapLag', segs[1], 1.5 + 0.18 + 0.5 * Math.sin(1.2 - 0.6), 1e-12);
}

// ------------------------------------------- evaluator: springs + drivers
{
  // Constant full speed settles the speed response to exactly 1, so an
  // authored fold of 1 opens to fold·(1 − speedSpread) = 0.35.
  const pose = wingPose({ speed: () => 1.6 }, 2, { idleAmp: 0 }, 30);
  near('speed spreads an authored fold: effFold = 0.35 at speedRef', pose.fold, 0.35, 1e-9);
  near('pose.spread = 1 − fold', pose.spread, 1 - pose.fold, 1e-12);
  // A fold FUNCTION is spring-tracked: a 1→0 step at t=1 is mid-flight
  // shortly after, settled long after — never a snap.
  const step = (tt) => (tt < 1 ? 1 : 0);
  const midPose = wingPose({}, 2, { fold: step, idleAmp: 0 }, 1.1);
  ok('fold function spring-tracked (0 < fold < 1 just after the step)',
    midPose.fold > 0.05 && midPose.fold < 0.95);
  near('fold function settled by t=30', wingPose({}, 2, { fold: step, idleAmp: 0 }, 30).fold, 0, 1e-6);
  // The AppendageDef spring (BIRD_RIG's wing: stiffness 0.6, damping 0.35)
  // drives the same channel via springFromAppendage.
  const def = BIRD_RIG.appendages[0];
  const viaDef = wingPose({ speed: () => 1.6 }, 2, { def, idleAmp: 0 }, 60);
  near('def-supplied spring settles to the same effFold', viaDef.fold, 0.35, 1e-6);
  const sp = springFromAppendage(def);
  ok('BIRD wing def spring is finite + underdamped-usable', Number.isFinite(sp.freq) && sp.freq > 0 && Number.isFinite(sp.decay));
}

// --------------------------------------------- evaluator: universal counts
{
  for (const n of [1, 2, 3, 5]) {
    const segs = wingChain({}, n, { idleAmp: 0, fold: 0.4 }, 2.0);
    ok(`wingChain honours segments=${n}`, segs.length === n && segs.every(Number.isFinite));
  }
  const folded3 = wingChain({}, 3, { idleAmp: 0 }, 1.0);
  near('3-seg folded seg2 = foldBase − 2·foldBend (inside the clamps)', folded3[2], 1.25 - 4.0, 1e-12);
}

// ------------------------------------------ evaluator: bounded/deterministic
{
  const wild = { speed: (tt) => 40 * Math.sin(tt * 1.7), turn: (tt) => 3 * Math.sin(tt), phase: (tt) => tt * 5.1 };
  let bounded = true;
  for (const tt of [-10, 0, 0.37, 5, 100, 10000]) {
    for (const a of wingChain(wild, 4, {}, tt)) if (!Number.isFinite(a) || Math.abs(a) > 2.8) bounded = false;
    if (!Number.isFinite(wingFlap(wild, {}, tt))) bounded = false;
  }
  ok('bounded: finite + |a| ≤ 2.8 for wild drivers, t ∈ {−10..10000}', bounded);
  const motion = { speed: (tt) => (tt < 2 ? 0 : 1.2), phase: (tt) => tt * 3.3 };
  const times = [7.3, 0.2, 100, 3.3, 1.05];
  const evalAt = (tt) => JSON.stringify(wingPose(motion, 3, { fold: (x) => (x < 4 ? 1 : 0.2) }, tt));
  const inOrder = times.map(evalAt);
  const shuffled = new Array(times.length);
  for (const i of [3, 0, 4, 1, 2]) shuffled[i] = evalAt(times[i]);
  ok('determinism: shuffled evaluation identical', JSON.stringify(inOrder) === JSON.stringify(shuffled));
}

// ---------------------------------------------------------------- painter
const pathInstances = [];
globalThis.Path2D = class {
  constructor() { this.ops = []; pathInstances.push(this); }
  moveTo(...a) { this.ops.push(['moveTo', ...a]); }
  lineTo(...a) { this.ops.push(['lineTo', ...a]); }
  quadraticCurveTo(...a) { this.ops.push(['quadraticCurveTo', ...a]); }
  bezierCurveTo(...a) { this.ops.push(['bezierCurveTo', ...a]); }
  ellipse(...a) { this.ops.push(['ellipse', ...a]); }
  arc(...a) { this.ops.push(['arc', ...a]); }
  rect(...a) { this.ops.push(['rect', ...a]); }
  roundRect(...a) { this.ops.push(['roundRect', ...a]); }
  closePath() { this.ops.push(['closePath']); }
};
function recordingCtx() {
  const calls = [];
  const store = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans', textAlign: 'start', textBaseline: 'alphabetic' };
  return new Proxy(store, {
    get(t, prop) {
      if (prop === '__calls') return calls;
      if (prop in t) return t[prop];
      return (...a) => { calls.push([String(prop), ...a]); };
    },
    set(t, prop, v) { calls.push(['@' + String(prop), v]); t[prop] = v; return true; },
  });
}
function draw(look, st) {
  pathInstances.length = 0;
  const g = recordingCtx();
  drawToon(g, look, st);
  return g.__calls;
}
/** wing panel ellipses: direct ellipse() calls whose radii match a wing
 *  segment panel (rx = segLen/2 + 7) — returns [rx, ry] pairs in order */
function panels(calls) {
  return calls.filter((c) => c[0] === 'ellipse').map((c) => [c[3], c[4]]);
}
const PIP = { body: '#7FB6D9', head: '#FDF6E3', kid: true, wing: true };
{
  const p = panels(draw(PIP, {}));
  ok('PIP near wing: 2 panels [36,23] + [30,17] (BIRD_RIG 2 segments honoured)',
    p.some(([rx, ry]) => rx === 36 && ry === 23) && p.some(([rx, ry]) => rx === 30 && ry === 17));
  ok('PIP far wing: 2 shade panels behind (lens ×0.88)',
    p.some(([rx]) => Math.abs(rx - (58 * 0.88 / 2 + 7)) < 1e-9) && p.some(([rx]) => Math.abs(rx - (46 * 0.88 / 2 + 7)) < 1e-9));
  // Far wing paints BEFORE the body: its first panel precedes the first
  // clip() (the body bean's pattern clip) in the op stream; the near
  // wing's first panel follows it.
  const calls = draw(PIP, {});
  const firstClip = calls.findIndex((c) => c[0] === 'clip');
  const panelIdx = calls.map((c, i) => (c[0] === 'ellipse' ? i : -1)).filter((i) => i >= 0);
  const farIdx = calls.findIndex((c) => c[0] === 'ellipse' && Math.abs(c[3] - (58 * 0.88 / 2 + 7)) < 1e-9);
  const nearIdx = calls.findIndex((c) => c[0] === 'ellipse' && c[3] === 36 && c[4] === 23);
  ok('far wing before body clip, near wing after', farIdx >= 0 && farIdx < firstClip && nearIdx > firstClip && panelIdx.length > 0);
  // wingSegs drives the segment count: 3 segments -> 3 near + 3 far panels.
  const p3 = panels(draw(PIP, { wingSegs: [1.5, 1.68, 1.8] }));
  ok('wingSegs length 3 -> 3 near panels', p3.filter(([rx]) => rx === 36 || rx === 30 || rx === 24).length === 3);
  // wingSegs wins over wingA (the tailSegs idiom).
  const s1 = JSON.stringify(draw(PIP, { wingSegs: [0.7, -1.3], wingA: 0 }));
  const s2 = JSON.stringify(draw(PIP, { wingSegs: [0.7, -1.3], wingA: 0.9 }));
  ok('wingSegs wins over wingA when both are set', s1 === s2);
  // The scalar fallback still rotates on wingA.
  ok('wingA fallback moves the wing', JSON.stringify(draw(PIP, { wingA: 0 })) !== JSON.stringify(draw(PIP, { wingA: 0.8 })));
  // Wingless characters get NO wing panels at all.
  const finn = panels(draw({ body: '#DE7A35', head: '#FBF3E4', ears: 'fox', tail: true }, {}));
  ok('wingless Finn: no wing panels', !finn.some(([rx, ry]) => (rx === 36 && ry === 23) || Math.abs(rx - (58 * 0.88 / 2 + 7)) < 1e-9));
  // wingChainGeom: fallback is the folded 2-segment family at BIRD lengths.
  const geom = wingChainGeom({}, {}, 256, 520, false);
  ok('fallback geom: root (bx+46, top+96), 2 segments', geom.pts.length === 3 && geom.pts[0][0] === 302 && geom.pts[0][1] === 616);
  ok('fallback geom lens = [58, 46]', geom.lens[0] === 58 && geom.lens[1] === 46);
}

// ----------------------------------------------------------------- bridge
{
  const look = appendageLook(BIRD_DEF);
  ok('appendageLook(pip_bird): wing + palette + declared lens',
    look.wing === true && look.wingCol === '#7FB6D9' && JSON.stringify(look.wingLens) === '[58,46]');
  const custom = appendageLook({
    ...BIRD_DEF, id: 'test_wing3',
    rig: { ...BIRD_RIG, appendages: [{ id: 'wing', kind: 'wing', attach: 'torso', segments: 3, segLen: 70, stiffness: 0.6, damping: 0.35, palette: '#8E6FB8' }] },
  });
  ok('appendageLook(custom 3-seg def): wingLens scales pattern ×(70/58), 3 entries',
    JSON.stringify(custom.wingLens) === '[70,55.5,41]' && custom.wingCol === '#8E6FB8');
  const stub = () => ({ make: (look2, opts) => ({ look: look2, opts }) });
  const pip = instantiate('pip_bird', { makeToon: stub().make });
  ok('instantiate(pip_bird) look carries wingLens + wingCol',
    JSON.stringify(pip.look.wingLens) === '[58,46]' && pip.look.wingCol === '#7FB6D9');
}

console.log(`wing.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
