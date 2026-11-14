// tests/07 — Agent 07 seam (d) EXACT SQUASH.
// VENDORED NOTE (v6 integration): WORK-AREA-ONLY. This suite A/B-compares
// the painter against Agent 07's per-seam core snapshots (../../a07/snaps/
// in the v6 work area), which are deliberately NOT vendored into the skill.
// It runs from the work-area copy (tests6/07) where ../../a07 exists;
// Agent 07's recorded result: 62 passed. The other tests/07 suites run
// from here unchanged.
// Run (work area): cd tests6/07 && NODE_PATH="$PWD/nm" bun squash.test.mjs
//
// The painter's head scale is now mechanics.squashStretchFactors(1+squash):
// scaleX = 1/scaleY exactly. Proofs:
//  (1) op-stream vs the snap3 tree (seams a–c, approximate squash): states
//      WITHOUT squash are byte-identical; states WITH squash differ in
//      EXACTLY ONE op — the drawHeadPart scale() call — whose new args
//      are the exact factors.
//  (2) the factors' own law: scaleX·scaleY == 1 across the envelope, and
//      the clamp at the envelope edges is mechanics' (documented).
import { drawToon as drawNow } from '../../template/src/core/toon.ts';
import { drawToon as drawSnap3 } from '../../a07/snaps/snap3-seam-bc/core/toon.ts';
import { squashStretchFactors } from '../../template/src/core/mechanics.ts';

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
const norm = (calls) => calls.map((c) => c.map((v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v)));
function stream(draw, look, st) {
  pathInstances.length = 0;
  const g = recordingCtx();
  draw(g, look, st);
  return norm(g.__calls);
}

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);

// (2) the factors' law
for (const v of [0.55, 0.65, 0.8, 0.92, 1, 1.08, 1.25, 1.5, 1.65]) {
  const f = squashStretchFactors(v);
  near(f.scaleX * f.scaleY, 1, 1e-12, `factors(${v}): scaleX·scaleY == 1`);
  near(f.scaleY, v, 1e-12, `factors(${v}): scaleY passes through in-envelope`);
}
near(squashStretchFactors(2.4).scaleY, 1.65, 1e-12, 'factors clamp scaleY at 1.65 (mechanics envelope)');
near(squashStretchFactors(0.2).scaleY, 0.55, 1e-12, 'factors clamp scaleY at 0.55 (mechanics envelope)');
near(squashStretchFactors(0.65).scaleX, 1 / 0.65, 1e-12, 'deep squash widens exactly (1.538 at −0.35)');
near(1 + (-0.35) * -0.3, 1.105, 1e-9, 'the retired approximation at −0.35 was 1.105 (area leak, for the record)');

// (1) op-stream confinement
const LOOKS = [{}, { kid: true }, { hat: 'cap', pattern: 'check' }, { hat: 'tophat', extra: ['mustache'] }];
const PLAIN = [{}, { mood: 'laugh', blink: 0.4 }, { legs: 'sit', sitDrop: 300 }, { legs: 'walk', phase: 1.3 }, { lean: 6, headTilt: 4 }];
for (const look of LOOKS) for (const st of PLAIN) {
  const a = JSON.stringify(stream(drawNow, look, st));
  const b = JSON.stringify(stream(drawSnap3, look, st));
  ok(a === b, `no-squash state identical: ${JSON.stringify(look)} ${JSON.stringify(st)}`);
}
for (const s of [-0.35, -0.12, 0.08, 0.2]) {
  const A = stream(drawSnap3, {}, { mood: 'shock', squash: s });
  const B = stream(drawNow, {}, { mood: 'shock', squash: s });
  ok(A.length === B.length, `squash ${s}: same op count`);
  const diffs = [];
  for (let i = 0; i < A.length; i++) if (JSON.stringify(A[i]) !== JSON.stringify(B[i])) diffs.push(i);
  ok(diffs.length === 1 && B[diffs[0]][0] === 'scale', `squash ${s}: exactly one differing op, the head scale (got ${diffs.length})`);
  if (diffs.length === 1) {
    const f = squashStretchFactors(1 + s);
    near(B[diffs[0]][1], f.scaleX, 1e-9, `squash ${s}: new scaleX is the exact factor`);
    near(B[diffs[0]][2], f.scaleY, 1e-9, `squash ${s}: new scaleY is the exact factor`);
    near(A[diffs[0]][1], 1 - 0.3 * s, 1e-9, `squash ${s}: old scaleX was the approximation (attribution)`);
  }
}

console.log(`squash.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
