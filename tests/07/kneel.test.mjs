// tests/07 — Agent 07 seam (e) KNEEL (the granted half of Agent 15's
// request; crawl's design is filed in p7-07 — it needs a body-pitch
// channel the segment model does not have).
// Run: cd tests/07 && NODE_PATH="$PWD/nm" bun kneel.test.mjs
import { drawToon, solveKneelBody } from '../../template/src/core/toon.ts';
import { kneelBodyDrop } from '../../template/src/core/lib.ts';
import { kneelClip, kneelEndState } from '../../template/src/core/moves.ts';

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
/** leg polylines: moveTo→lineTo→lineTo strokes, in order */
function legLines(calls) {
  const out = [];
  for (let i = 0; i < calls.length; i++) {
    if (calls[i][0] === 'moveTo' && calls[i + 1]?.[0] === 'lineTo' && calls[i + 2]?.[0] === 'lineTo') {
      out.push([[calls[i][1], calls[i][2]], [calls[i + 1][1], calls[i + 1][2]], [calls[i + 2][1], calls[i + 2][2]]]);
    }
  }
  return out;
}

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);

// ---- the solver ----
{
  const a = solveKneelBody(false);
  near(a.hipY, 790, 1e-9, 'adult kneel hipY = feetY − thigh = 790');
  near(a.by, 220.40816326530613, 1e-9, 'adult kneel by = 216/0.98');
  near(a.thigh, 210, 1e-9, 'adult thigh'); near(a.shin, 216, 1e-9, 'adult shin');
  near(a.by, kneelBodyDrop(false), 0, 'lib kneelBodyDrop == solver by (adult) — one shared value');
  const k = solveKneelBody(true);
  near(k.by, kneelBodyDrop(true), 0, 'lib kneelBodyDrop == solver by (kid)');
  near(k.thigh + k.shin, 239.8, 1e-6, 'kid leg total = the FIX-SIT ratio total');
  near(k.hipY, 1000 - k.thigh, 1e-9, 'kid hipY = feetY − kid thigh');
  near(574 + 0.98 * k.by, k.hipY, 1e-9, 'kid by reproduces kid hipY through the painter formula');
}
// ---- painter: knee contact is exact, both proportions ----
for (const [look, name] of [[{}, 'adult'], [{ kid: true }, 'kid']]) {
  const lines = legLines(draw(look, { legs: 'kneel' }));
  ok(lines.length >= 2, `${name}: kneel draws leg polylines`);
  const kneelLine = lines.find((L) => Math.abs(L[1][1] - 1000) < 1e-6);
  ok(!!kneelLine, `${name}: the kneeling knee lands ON the floor line (y = 1000)`);
  if (kneelLine) {
    ok(kneelLine[2][0] < kneelLine[1][0], `${name}: the kneeling shin trails BACKWARD from the knee`);
    near(kneelLine[2][1], kneelLine[1][1] - 4, 1e-6, `${name}: trailing foot rides at knee height`);
  }
  const plantLine = lines.find((L) => L !== kneelLine && Math.abs(L[1][1] - 1000) > 1);
  ok(!!plantLine, `${name}: the planted leg is the other polyline`);
  if (plantLine) {
    ok(Math.abs(plantLine[1][0] - plantLine[0][0]) >= 24, `${name}: planted knee splays from the hip (sit-solver drawing)`);
    near(plantLine[2][1], 1000, 1e-6, `${name}: planted foot reaches the floor`);
  }
}
// kneelSide flips which leg kneels
{
  const left = legLines(draw({}, { legs: 'kneel', kneelSide: -1 })).find((L) => Math.abs(L[1][1] - 1000) < 1e-6);
  const right = legLines(draw({}, { legs: 'kneel', kneelSide: 1 })).find((L) => Math.abs(L[1][1] - 1000) < 1e-6);
  ok(left[0][0] < 256 && right[0][0] > 256, 'kneelSide selects the kneeling hip (figure space)');
  ok(right[2][0] < right[1][0] && left[2][0] < left[1][0], 'both sides: the tucked shin trails backward (−x in figure space)');
}
// partial depth: the knee hovers (a dip, documented)
{
  const line = legLines(draw({}, { legs: 'kneel', kneelDepth: 0.5 }))[0];
  const kneeY = Math.max(...legLines(draw({}, { legs: 'kneel', kneelDepth: 0.5 })).map((L) => L[1][1]));
  ok(kneeY < 999, `depth 0.5: knee hovers above the floor (got ${kneeY})`);
  ok(line !== undefined, 'partial kneel still draws');
}
// ---- the clip contract (mirrors sitDescent) ----
{
  const KN = solveKneelBody(false).by;
  const clip = kneelClip(); // dur 1, side +1, depth 1
  const mid = clip(0.3);
  ok(mid.legs === 'stand' && mid.bob > 0, 'descent: standing legs, bob carries the drop');
  near(clip(0.619).bob, KN * 1 * 1, KN * 0.02, 'descent bob reaches the painter drop at the step');
  const end = clip(2);
  ok(end.legs === 'kneel' && end.kneelSide === 1 && end.kneelDepth === 1, 'held: kneel pose, side +1 → right knee down');
  ok(Math.abs(end.bob) < 0.5, 'held: bob is only the settle ring');
  const eff = (st) => (st.legs === 'kneel' ? KN * (st.kneelDepth ?? 1) + (st.bob || 0) : (st.bob || 0));
  const samples = [0, 0.25, 0.5, 0.75, 1.0, 2.0].map((t) => eff(clip(t)));
  ok(samples.every((v, i) => i === 0 || v >= samples[i - 1] - 3), `effective drop is monotonic across the step (${samples.map((v) => v.toFixed(1)).join(' → ')})`);
  const endL = kneelEndState({ side: -1, depth: 0.5 });
  ok(endL.legs === 'kneel' && endL.kneelSide === -1 && endL.kneelDepth === 0.5, 'kneelEndState mirrors the clip hold (side −1, depth 0.5)');
  const held = kneelClip({ side: -1 })(2);
  ok(held.kneelSide === -1, 'clip side −1 kneels the left knee');
}

console.log(`kneel.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
