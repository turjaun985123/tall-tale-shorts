// tests/07 — Agent 07 seam (c) BROW CHANNELS.
// Run: cd tests/07 && NODE_PATH="$PWD/nm" bun face.test.mjs
//
// Proofs:
//  (1) browLift shifts ONLY the brow strokes, by exactly −lift in y.
//  (2) browTilt rotates both brows mirrored (inner ends ∓/± tilt/2).
//  (3) Asymmetric mood brows (puzzled) keep their asymmetry under offsets.
//  (4) browTrack's series semantics (hold, eased lerp, present-only fields).
//  (5) THE WORKAROUND RETIRES: browEmphasis's mechanism (a mood dip) moves
//      eyes + mouth; a browTrack-style offset on a HELD mood moves only
//      brow ops — the emphasis no longer needs the swap.
import { drawToon } from '../../template/src/core/toon.ts';
import { browTrack, browEmphasis } from '../../template/src/core/face.ts';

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
function draw(st) {
  pathInstances.length = 0;
  const g = recordingCtx();
  drawToon(g, {}, st);
  return g.__calls;
}
/** indices of the brow strokes: beginPath→moveTo→quadraticCurveTo→stroke with lineWidth 12 */
function browOps(calls) {
  const out = [];
  let lw = 1;
  for (let i = 0; i < calls.length; i++) {
    const c = calls[i];
    if (c[0] === '@lineWidth') lw = c[1];
    if (c[0] === 'beginPath' && calls[i + 1]?.[0] === 'moveTo' && calls[i + 2]?.[0] === 'quadraticCurveTo' && lw === 12) {
      out.push({ move: i + 1, quad: i + 2 });
    }
  }
  return out;
}
const norm = (calls) => calls.map((c) => c.map((v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v)));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);

// (1) browLift: only brow ops change; y shifts by exactly −lift
{
  const A = norm(draw({ mood: 'neutral' })), B = norm(draw({ mood: 'neutral', browLift: 14 }));
  ok(A.length === B.length, 'browLift adds no ops');
  const brows = new Set(browOps(A).flatMap((b) => [b.move, b.quad]));
  ok(brows.size === 4, 'two brow strokes found (move+quad each)');
  let confined = true, yShift = true, xSame = true;
  for (let i = 0; i < A.length; i++) {
    if (JSON.stringify(A[i]) === JSON.stringify(B[i])) continue;
    if (!brows.has(i)) { confined = false; continue; }
    // moveTo(x, y) / quadraticCurveTo(cx, cy, x, y): every y arg −14, x args equal
    for (let j = 1; j < A[i].length; j++) {
      if (j % 2 === 0) { if (Math.abs((B[i][j] - A[i][j]) + 14) > 1e-9) yShift = false; }
      else if (B[i][j] !== A[i][j]) xSame = false;
    }
  }
  ok(confined, 'browLift diff is confined to the brow strokes');
  ok(yShift, 'every brow y moves by exactly −14 (lift raises)');
  ok(xSame, 'brow x coordinates unchanged');
}
// (2) browTilt: inner ends move mirrored, outer ends opposite
{
  const A = norm(draw({ mood: 'neutral' })), B = norm(draw({ mood: 'neutral', browTilt: 10 }));
  const [L, R] = browOps(A), [L2, R2] = browOps(B);
  const mv = (calls, b) => calls[b.move], qd = (calls, b) => calls[b.quad];
  near(mv(B, L2)[2] - mv(A, L)[2], -5, 1e-9, 'left brow inner end: Δy = −tilt/2 (s=−1)');
  near(mv(B, R2)[2] - mv(A, R)[2], 5, 1e-9, 'right brow inner end: Δy = +tilt/2 (s=+1)');
  near(qd(B, L2)[4] - qd(A, L)[4], 5, 1e-9, 'left brow outer end moves opposite');
  near(qd(B, R2)[4] - qd(A, R)[4], -5, 1e-9, 'right brow outer end moves opposite');
}
// (3) puzzled asymmetry preserved under a lift offset
{
  const A = norm(draw({ mood: 'puzzled' })), B = norm(draw({ mood: 'puzzled', browLift: 8 }));
  const [L, R] = browOps(A), [L2, R2] = browOps(B);
  const gapA = A[L.move][2] - A[R.move][2], gapB = B[L2.move][2] - B[R2.move][2];
  near(gapB, gapA, 1e-9, 'puzzled inter-brow gap identical under browLift (asymmetry preserved)');
  near(B[L2.move][2] - A[L.move][2], -8, 1e-9, 'both brows still gain the offset');
}
// (4) browTrack semantics
{
  const tr = browTrack([{ t: 0, lift: 0 }, { t: 1, lift: 10, tilt: 4 }, { t: 2, tilt: -2 }]);
  near(tr(0).browLift, 0, 1e-9, 'track at first key');
  near(tr(0.5).browLift, 5, 1e-9, 'smootherstep midpoint of lift segment');
  near(tr(1).browLift, 10, 1e-9, 'lift at its last key');
  near(tr(2).browLift, 10, 1e-9, 'lift holds after its last key (tilt keys do not touch it)');
  near(tr(1).browTilt, 4, 1e-9, 'tilt at first tilt key');
  near(tr(2).browTilt, -2, 1e-9, 'tilt at last key');
  const only = browTrack([{ t: 0, lift: 3 }]);
  ok(!('browTilt' in only(0)), 'a lift-only track emits no browTilt (never clobbers)');
  let threw = false; try { browTrack([]); } catch { threw = true; }
  ok(threw, 'empty keys throw');
}
// (5) the workaround retires: mood dip moves the whole face; channel does not
{
  const held = norm(draw({ mood: 'angry' }));
  const viaChannel = norm(draw({ mood: 'angry', browLift: -8, browTilt: 6 }));
  const viaSwap = norm(draw({ mood: 'neutral' })); // browEmphasis's relax dip state
  const brows = new Set(browOps(held).flatMap((b) => [b.move, b.quad]));
  const diffIdx = (X) => {
    const out = [];
    for (let i = 0; i < held.length; i++) if (JSON.stringify(held[i]) !== JSON.stringify(X[i])) out.push(i);
    return out;
  };
  const dCh = diffIdx(viaChannel), dSw = diffIdx(viaSwap);
  ok(dCh.length > 0 && dCh.every((i) => brows.has(i)), 'channel emphasis on a held mood: diff confined to brow ops');
  ok(dSw.length > dCh.length && dSw.some((i) => !brows.has(i)), 'mood-dip emphasis: diff spills into eyes/mouth (the old cost)');
  // and browEmphasis itself still evaluates (unchanged behaviour, back-compat)
  const emph = browEmphasis('angry', [1.0]);
  ok(typeof emph(0.5).mood === 'string', 'browEmphasis still produces mood beats');
}

console.log(`face.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
