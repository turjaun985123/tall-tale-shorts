// butterfly.test.mjs — BUTTERFLY seat unit proofs.
// Run: bun tests/butterfly/butterfly.test.mjs   (from the skill root)
// Idiom follows tests/22/envanim.test.mjs: pass/fail counters, ok/near.
import {
  BUTTERFLY_PALETTES, BUTTERFLY_PAINTERS, drawButterfly, drawButterflyPose,
  flapPhaseAt, wingFoldAt, bobOffsetAt, followPath, wanderPath,
  perchState, perchAt,
} from '../../template/src/core/butterfly.ts';
import { discoveryAt, FLOWER, TREE } from './example-butterfly.ts';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };
const near = (name, a, b, tol) => ok(`${name} (got ${a}, want ${b} ±${tol})`, Math.abs(a - b) <= tol);
const TAU = Math.PI * 2;
const finiteDeep = (v) => {
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(finiteDeep);
  if (v && typeof v === 'object') return Object.values(v).every(finiteDeep);
  return true;
};
const SAMPLE_T = [0, 0.37, 1.5, 4.2, 9.99, 33.3, 61.7, 250.5];

// ------------------------------------------------------- THE PHASE LOCK
// bob(φ) = −bobAmp·(1−cos φ)/2 exactly; bob minima (fully risen) sit at
// φ = π, the wing-fold minima (wings fully down/open) — one clock, proven
// on a phase grid, not eyeballed.
{
  let exact = true, minAt = -1, minVal = Infinity;
  for (let i = 0; i <= 720; i++) {
    const ph = (i / 720) * TAU;
    const b = bobOffsetAt(ph, 9);
    if (Math.abs(b - (-9 * (1 - Math.cos(ph)) / 2)) > 1e-12) exact = false;
    if (b < minVal) { minVal = b; minAt = ph; }
    // bob is minimal exactly where the fold is minimal (wings down/open)
    if (Math.abs((b + 9) - 4.5 * (wingFoldAt(ph) + 1)) > 1e-9) exact = false;
  }
  ok('phase lock: bob == −amp·(1−cos φ)/2 on a 720-grid, locked to fold', exact);
  near('phase lock: bob minimum at φ = π (downstroke end)', minAt, Math.PI, TAU / 720);
  near('phase lock: bob minimum value == −bobAmp', minVal, -9, 1e-9);
  ok('phase lock: bob == 0 with wings up (φ = 0, body sunk)', bobOffsetAt(0, 9) === 0);
  // and through a real sampler: pose.bobY is the lock's own reading
  const w = wanderPath({ anchor: { x: 0, y: 0 }, radius: 500 });
  let lockHolds = true;
  for (const t of SAMPLE_T) {
    const p = w.at(t);
    if (Math.abs(p.bobY - bobOffsetAt(p.flapPhase, 7)) > 1e-12) lockHolds = false;
    if (Math.abs(p.fold - wingFoldAt(p.flapPhase)) > 1e-12) lockHolds = false;
  }
  ok('phase lock: sampler poses carry bob/fold of their own flapPhase', lockHolds);
  // bob is the ONLY difference between bobAmp 9 and bobAmp 0 on the same
  // path (followPath: the spline underneath is identical by construction)
  const lockPts = [{ x: 0, y: 0 }, { x: 300, y: -120 }, { x: 640, y: 40 }];
  const fpA = followPath(lockPts, { gust: 0, bobAmp: 9, easeEnds: false });
  const fpB = followPath(lockPts, { gust: 0, bobAmp: 0, easeEnds: false });
  let bobOnly = true;
  for (const t of [0, 0.4, 1.1, 2.3, fpA.duration - 0.01]) {
    const a = fpA.at(t), b = fpB.at(t);
    if (Math.abs(a.x - b.x) > 1e-9) bobOnly = false;
    if (Math.abs((a.y - b.y) - a.bobY) > 1e-9) bobOnly = false;
  }
  ok('phase lock: bobAmp changes y by exactly bobY and nothing else', bobOnly);
}

// ------------------------------------------------------------- FOLLOWPATH
{
  const pts = [{ x: 100, y: 900 }, { x: 420, y: 640 }, { x: 700, y: 760 }, { x: 1010, y: 430 }];
  const path = followPath(pts, { speed: 160, gust: 0 }); // gust 0: pure spline claims
  const p0 = path.at(0), pEnd = path.at(path.duration);
  near('follow: starts on waypoint 0 (x)', p0.x, pts[0].x, 1e-9);
  near('follow: starts on waypoint 0 (y, bob removed)', p0.y - p0.bobY, pts[0].y, 1e-9);
  near('follow: ends on last waypoint (x)', pEnd.x, pts[3].x, 1e-9);
  near('follow: ends on last waypoint (y, bob removed)', pEnd.y - pEnd.bobY, pts[3].y, 1e-9);
  // every waypoint lies ON the flown curve (Catmull-Rom interpolates)
  let worst = 0;
  for (const wp of pts) {
    let best = Infinity;
    for (let i = 0; i <= 4000; i++) {
      const p = path.at((i / 4000) * path.duration);
      best = Math.min(best, Math.hypot(p.x - wp.x, (p.y - p.bobY) - wp.y));
    }
    worst = Math.max(worst, best);
  }
  ok(`follow: all waypoints on the curve (worst miss ${worst.toFixed(3)} units)`, worst < 1.5);
  // constant speed with easeEnds off
  const straight = followPath(pts, { speed: 160, gust: 0, easeEnds: false });
  let speedOk = true;
  for (const t of [0, 0.5, 1.3, 2.9, straight.duration - 0.01]) {
    if (Math.abs(straight.at(t).speed - 160) > 1e-6) speedOk = false;
  }
  ok('follow: easeEnds off → speed is exactly the param everywhere', speedOk);
  // eased: speed integrates back to the path length, ends at rest
  let integ = 0; const N = 4000;
  for (let i = 0; i < N; i++) integ += path.at(((i + 0.5) / N) * path.duration).speed * (path.duration / N);
  near('follow: ∫speed dt == length (eased profile)', integ, path.length, path.length * 0.02);
  near('follow: eased start speed ≈ 0', path.at(0).speed, 0, 1e-6);
  near('follow: eased end speed ≈ 0', path.at(path.duration).speed, 0, 1e-6);
  // bank: zero on a straight line, real on a curve
  const line = followPath([{ x: 0, y: 0 }, { x: 800, y: 0 }], { gust: 0 });
  near('follow: straight line banks exactly 0', line.at(line.duration / 2).bank, 0, 1e-12);
  let maxBank = 0;
  for (let i = 0; i <= 200; i++) maxBank = Math.max(maxBank, Math.abs(path.at((i / 200) * path.duration).bank));
  ok(`follow: curved path banks (max |bank| ${maxBank.toFixed(3)})`, maxBank > 0.05 && maxBank <= 0.6);
  // determinism under shuffled evaluation + across identical builds
  const path2 = followPath(pts, { speed: 160, gust: 0 });
  const order = [2.2, 0.1, 4.4, 1.0, 3.3];
  const run = (p) => order.map((t) => JSON.stringify(p.at(t))).join('|');
  ok('follow: deterministic, shuffled order, rebuilt instance', run(path) === run(path2) && run(path) === run(path));
  // clamping beyond the ends holds the final point, no NaN
  const beyond = path.at(path.duration + 100);
  near('follow: t > duration holds the end point', beyond.x, pEnd.x, 1e-9);
  ok('follow: finite at far seeks', finiteDeep(path.at(1e6)) && finiteDeep(path.at(-50)));
}

// -------------------------------------------------------------- WANDERPATH
{
  const anchor = { x: 640, y: 700 }, radius = 180;
  const w = wanderPath({ anchor, radius });
  let bounded = true, finite = true;
  for (let t = 0; t <= 900; t += 0.37) {
    const p = w.at(t);
    if (Math.hypot(p.x - anchor.x, p.y - anchor.y) > radius + 1e-9) bounded = false;
    if (!finiteDeep(p)) finite = false;
  }
  for (const t of [1e4, 1e5, 1e6, -50]) {
    const p = w.at(t);
    if (Math.hypot(p.x - anchor.x, p.y - anchor.y) > radius + 1e-9) bounded = false;
    if (!finiteDeep(p)) finite = false;
  }
  ok('wander: |pos − anchor| ≤ radius over 900 s sweep + far seeks', bounded);
  ok('wander: finite everywhere incl. t = 1e6 and negative t', finite);
  const w2 = wanderPath({ anchor, radius });
  const seq = [5, 1, 9, 3, 7.5];
  const runW = (ww) => seq.map((t) => JSON.stringify(ww.at(t))).join('|');
  ok('wander: deterministic, shuffled order, rebuilt instance', runW(w) === runW(w2) && runW(w) === runW(w));
  const wOther = wanderPath({ anchor, radius, seed: 42 });
  ok('wander: a different seed is a different path', runW(wOther) !== runW(w));
  ok('wander: poses are airborne (never perched)', seq.every((t) => w.at(t).perched === false));
}

// ------------------------------------------------------------------- PERCH
{
  let inRange = true, continuous = true, periodic = true;
  for (let t = 0; t <= 60; t += 0.05) {
    const s = perchState(t, { foldPeriod: 6 });
    if (s.fold01 < 0 || s.fold01 > 1) inRange = false;
    if (Math.abs(perchState(t + 1e-4, { foldPeriod: 6 }).fold01 - s.fold01) > 1e-3) continuous = false;
    if (Math.abs(perchState(t + 6, { foldPeriod: 6 }).fold01 - s.fold01) > 1e-9) periodic = false;
  }
  ok('perch: fold01 stays in [0, 1]', inRange);
  ok('perch: fold cycle is continuous (no pops at 1e-4 sampling)', continuous);
  ok('perch: fold cycle is exactly periodic at foldPeriod', periodic);
  const calm = perchState(2.3, {});
  ok('perch: calm perch — rock exactly 0, fold == fold01', calm.rock === 0 && calm.fold === calm.fold01 && calm.gust === 0);
  let rocks = false, presses = true;
  for (let t = 0; t <= 120; t += 0.4) {
    const s = perchState(t, { wind: { wind: 0.9, seed: 3 } });
    if (Math.abs(s.rock) > 0.001) rocks = true;
    if (s.fold > s.fold01 + 1e-12) presses = false;
  }
  ok('perch: wind makes it rock (windField seam live)', rocks);
  ok('perch: wind only ever presses wings toward closed', presses);
  const pp = perchAt({ x: 300, y: 1080 }, 1.25, {});
  ok('perch: perchAt sits exactly on the point, still, perched',
    pp.x === 300 && pp.y === 1080 && pp.speed === 0 && pp.perched && pp.bobY === 0);
  near('perch: perchAt fold is perchState fold mapped', pp.fold, 1 - 2 * pp.perchFold, 1e-12);
}

// ------------------------------------------------------------- THE PAINTER
// A recording 2D context: captures every call + property set so the draw
// is unit-provable (determinism, bounds, flap response) without a canvas.
class RecCtx {
  constructor() { this.ops = []; this._p = {}; }
  save() { this.ops.push(['save']); } restore() { this.ops.push(['restore']); }
  translate(x, y) { this.ops.push(['translate', x, y]); }
  rotate(a) { this.ops.push(['rotate', a]); }
  scale(a, b) { this.ops.push(['scale', a, b]); }
  beginPath() { this.ops.push(['beginPath']); }
  ellipse(x, y, rx, ry, r, a, b) { this.ops.push(['ellipse', x, y, rx, ry, r, a, b]); }
  arc(x, y, r, a, b) { this.ops.push(['arc', x, y, r, a, b]); }
  moveTo(x, y) { this.ops.push(['moveTo', x, y]); }
  lineTo(x, y) { this.ops.push(['lineTo', x, y]); }
  quadraticCurveTo(a, b, c, d) { this.ops.push(['quadraticCurveTo', a, b, c, d]); }
  closePath() { this.ops.push(['closePath']); }
  fill() { this.ops.push(['fill']); } stroke() { this.ops.push(['stroke']); }
}
for (const prop of ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'globalAlpha']) {
  Object.defineProperty(RecCtx.prototype, prop, {
    get() { return this._p[prop]; },
    set(v) { this._p[prop] = v; this.ops.push(['set', prop, v]); },
  });
}
const drawOps = (opts) => { const c = new RecCtx(); drawButterfly(c, 0, 0, opts); return c.ops; };
const bbox = (ops) => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const eat = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const op of ops) {
    if (op[0] === 'ellipse') {
      // exact axis-aligned half-extents of a rotated ellipse
      const [, cx, cy, rx, ry, rot] = op;
      const ex = Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot));
      const ey = Math.hypot(rx * Math.sin(rot), ry * Math.cos(rot));
      eat(cx - ex, cy - ey); eat(cx + ex, cy + ey);
    }
    if (op[0] === 'arc') { eat(op[1] - op[3], op[2] - op[3]); eat(op[1] + op[3], op[2] + op[3]); }
    if (op[0] === 'moveTo' || op[0] === 'lineTo') eat(op[1], op[2]);
    if (op[0] === 'quadraticCurveTo') { eat(op[1], op[2]); eat(op[3], op[4]); }
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};
{
  const a = JSON.stringify(drawOps({ flapPhase: 1.1, palette: 'monarch' }));
  const b = JSON.stringify(drawOps({ flapPhase: 1.1, palette: 'monarch' }));
  ok('draw: byte-identical op stream across runs', a === b);
  ok('draw: actually paints (ops > 60)', drawOps({}).length > 60);
  ok('draw: op stream is finite', finiteDeep(drawOps({ flapPhase: 2.2 })));
  const bb = bbox(drawOps({ flapPhase: 0.6 }));
  ok(`draw: bounded (bbox ${bb.w.toFixed(0)}×${bb.h.toFixed(0)} inside a ±62 box at size 1)`,
    bb.x0 > -62 && bb.y0 > -62 && bb.x1 < 62 && bb.y1 < 62);
  const up = bbox(drawOps({ flapPhase: 0 }));        // wings up
  const down = bbox(drawOps({ flapPhase: Math.PI })); // wings down
  ok(`draw: flap moves the wings (bbox bottom ${up.y1.toFixed(1)} up vs ${down.y1.toFixed(1)} down)`, down.y1 - up.y1 > 12);
  const closed = bbox(drawOps({ perchFold: 0 }));
  const open = bbox(drawOps({ perchFold: 1 }));
  ok(`draw: perch fold opens the wings (height ${closed.h.toFixed(0)} closed-upright vs ${open.h.toFixed(0)} open-flat)`, closed.h - open.h > 8);
  ok('draw: palettes differ', JSON.stringify(drawOps({ palette: 'blue' })) !== a);
  ok('draw: BUTTERFLY_PAINTERS.butterfly IS drawButterfly', BUTTERFLY_PAINTERS.butterfly === drawButterfly);
  ok('draw: palettes are flat+shade pairs with ink', Object.values(BUTTERFLY_PALETTES).every((p) => p.fore && p.foreShade && p.hind && p.hindShade && p.ink === '#1F1C33'));
  // pose-driven drawing smoke run
  const c = new RecCtx();
  drawButterflyPose(c, wanderPath({ anchor: { x: 500, y: 500 }, radius: 200 }).at(2.5), {});
  ok('draw: drawButterflyPose paints a flight pose', c.ops.length > 60 && finiteDeep(c.ops));
}

// -------------------------------------------------------- EXAMPLE (SMOKE)
{
  const beats = [];
  let finite = true, last = null, maxJump = 0;
  for (let lt = 0; lt <= 18; lt += 0.11) {
    const { pose, beat } = discoveryAt(lt);
    if (!finiteDeep(pose)) finite = false;
    if (!beats.length || beats[beats.length - 1] !== beat) beats.push(beat);
    if (last) maxJump = Math.max(maxJump, Math.hypot(pose.x - last.x, pose.y - last.y));
    last = pose;
  }
  ok('example: finite across the whole 18 s beat', finite);
  ok('example: beat order perch→lead→circle→depart→perch',
    JSON.stringify(beats) === JSON.stringify(['perch-flower', 'lead', 'circle', 'depart', 'perch-tree']));
  // per-step travel at 0.11 s sampling: flight is ≤ ~350 u/s ⇒ ≤ ~40/step;
  // a seam TELEPORT would show up as hundreds. (Perch↔flight y may differ
  // by ≤ one bob amplitude — inside this bound by construction.)
  ok(`example: no teleport at any seam (max step ${maxJump.toFixed(1)} units)`, maxJump < 60);
  const p0 = discoveryAt(0).pose, pEnd = discoveryAt(17).pose;
  ok('example: starts perched on the flower, ends perched on the tree',
    p0.perched && p0.x === FLOWER.x && p0.y === FLOWER.y && pEnd.perched && pEnd.x === TREE.x && pEnd.y === TREE.y);
}

// ------------------------------------------- REGISTRATION CHECKS
// Vendored home (v6 integration): the reg-butterfly fragment is merged
// into library/index.json now, so the same checks run against the merged
// catalog items (identical fields - the merge carried them unchanged).
{
  const frags = JSON.parse(readFileSync(new URL('../../library/index.json', import.meta.url), 'utf8')).items
    .filter((f) => ['butterfly', 'butterflyFollow', 'butterflyWander', 'butterflyPerch'].includes(f.id));
  const exportsById = { butterfly: 'drawButterfly', butterflyFollow: 'followPath', butterflyWander: 'wanderPath', butterflyPerch: 'perchState' };
  let fragOk = true;
  for (const f of frags) {
    for (const p of f.params ?? []) if (!f.call.includes(p.name)) { fragOk = false; console.log('param not in call:', f.id, p.name); }
    if (f.since !== '6.0' || !f.file.endsWith('butterfly.ts')) fragOk = false;
  }
  ok(`fragments: ${frags.length} items, every param name appears in its call string`, fragOk && frags.length === 4);
  ok('fragments: ids map to real exports', Object.keys(exportsById).every((id) => frags.some((f) => f.id === id)));
}

console.log(`\nbutterfly.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
