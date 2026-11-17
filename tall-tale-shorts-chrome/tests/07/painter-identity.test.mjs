// tests/07 — Agent 07: DEFAULT-PATH IDENTITY battery for seams (a)+(b)+(c).
// VENDORED NOTE (v6 integration): WORK-AREA-ONLY. This suite A/B-compares
// the painter against Agent 07's per-seam core snapshots (../../a07/snaps/
// in the v6 work area), which are deliberately NOT vendored into the skill.
// It runs from the work-area copy (tests6/07) where ../../a07 exists;
// Agent 07's recorded result: 806 passed. The other tests/07 suites run
// from here unchanged.
// Run (work area): cd tests6/07 && NODE_PATH="$PWD/nm" bun painter-identity.test.mjs
//
// Method (FIX-SIT precedent): a Proxy recording 2D context captures the
// FULL op stream of drawToon (every call + property set, in order, plus
// every Path2D's ops). Two painters emitting the identical stream paint
// the identical figure. Here the CURRENT tree's drawToon is compared
// against the snap1 tree (Step 1 rig consumption landed, NO painter
// seams yet) over a battery of looks × states that use NO new channel
// (no strideU / appendages / brow offsets / squash — squash is seam
// (d)'s deliberate change and has its own comparison in squash.test).
// Any diff = a seam moved pixels it was not designed to move.
import { drawToon as drawNow, PROPS as propsNow } from '../../template/src/core/toon.ts';
import { drawToon as drawSnap1, PROPS as propsSnap1 } from '../../a07/snaps/snap1-step1/core/toon.ts';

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
  const g = new Proxy(store, {
    get(t, prop) {
      if (prop === '__calls') return calls;
      if (prop in t) return t[prop];
      return (...a) => { calls.push([String(prop), ...a]); };
    },
    set(t, prop, v) { calls.push(['@' + String(prop), v]); t[prop] = v; return true; },
  });
  return g;
}
function stream(draw, props, look, st) {
  pathInstances.length = 0;
  const g = recordingCtx();
  const stc = { ...st };
  if (stc.holdR === 'AXE') stc.holdR = props.axe;
  if (stc.holdL === 'BOOK') stc.holdL = props.book('RULES', 1);
  draw(g, look, stc);
  const paths = pathInstances.map((p) => p.ops);
  return JSON.stringify({ calls: g.__calls, paths }, (k, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v));
}

const LOOKS = [
  {}, { kid: true }, { body: '#DE7A35', head: '#FBF3E4' },
  { hat: 'cap', neck: 'tie', pattern: 'check', patCol: '#3C6FB6' },
  { hat: 'tophat', band: '#B5372E', extra: ['mustache', 'glasses'] },
  { hat: 'bowler', pattern: 'overalls' }, { hat: 'boater', pattern: 'vest' },
  { hat: 'beanie', neck: 'scarf', pattern: 'apron' }, { hat: 'visor', neck: 'bowtie', dots: 3 },
  { hat: 'mailcap', pattern: 'stamps', stamps: 4 }, { hat: 'flower', extra: ['freckles', 'blush', 'pencil'] },
  { hat: 'bow', neck: 'collar', extra: ['monocle'] }, { pattern: 'stripes', shade: '#884422' },
];
const MOODS = ['neutral', 'smug', 'happy', 'laugh', 'shock', 'worried', 'angry', 'sad', 'sly', 'proud',
  'tired', 'dizzy', 'determined', 'embarrassed', 'awe', 'suspicious', 'relieved', 'puzzled', 'deadpan'];
const STATES = [
  {}, { blink: 0.7 }, { blink: 1 }, { talk: 0.6 }, { look: [0.8, -0.4] }, { sweat: 1 }, { tears: true },
  { armL: [120, -40], armR: [30, 60] }, { armL: [158, 78], armR: [-20, -118] },
  { legs: 'walk', phase: 0.7 }, { legs: 'walk', phase: 2.9 }, { legs: 'run', phase: 4.2 },
  { legs: 'jump' }, { legs: 'sit' }, { legs: 'sit', sitDrop: 120 }, { legs: 'sit', sitDrop: 292.6 }, { legs: 'sit', sitDrop: 480 },
  { lean: -5, bob: 14 }, { lean: 9 }, { flip: true }, { headTilt: 7, headTurn: 0.6 }, { headTilt: -6, headTurn: -0.9, camPitch: 0.5 },
  { holdR: 'AXE' }, { holdL: 'BOOK', armL: [60, -20] },
  ...MOODS.map((mood) => ({ mood })),
  ...MOODS.map((mood) => ({ mood, blink: 0.85, look: [-0.5, 0.3], headTurn: 0.4 })),
];

let pass = 0, fail = 0, diffs = 0;
for (const look of LOOKS) for (const st of STATES) {
  const a = stream(drawNow, propsNow, look, st);
  const b = stream(drawSnap1, propsSnap1, look, st);
  if (a === b) pass++;
  else { fail++; diffs++; if (diffs <= 3) console.log('  DIFF for look', JSON.stringify(look), 'state', JSON.stringify(st)); }
}
console.log(`painter-identity.test.mjs: ${pass} passed, ${fail} failed (${LOOKS.length} looks × ${STATES.length} states)`);
process.exit(fail ? 1 : 0);
