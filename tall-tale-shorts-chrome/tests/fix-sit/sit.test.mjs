// FIX-SIT unit + integration tests — seat-contact solver (toon.ts) and the
// moves.ts sitDown no-pop identity. Run:
//   cd tests/fix-sit && NODE_PATH="$PWD/nm" bun sit.test.mjs
// (nm/three re-exports the skill's vendored three, per the tests/06 pattern.)
import { solveSitBody, solveSitLegs, sitBodyDrop, drawToon } from '../../template/src/core/toon.ts';
import { sitDownClip } from '../../template/src/core/moves.ts';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL: ${name}`); } };
const near = (name, a, b, eps) => ok(`${name} (got ${+a.toFixed(3)}, want ${+b.toFixed(3)} ±${eps})`, Math.abs(a - b) <= eps);

// ---------- solver level ----------
for (const kid of [false, true]) {
  for (let s = 0; s <= 700; s += 25) {
    const B = solveSitBody(s, kid);
    near(`contact kid=${kid} sitS=${s}: botY == seatY`, B.botY - B.seatY, 0, 1e-9);
    near(`hip pivot kid=${kid} sitS=${s}: hipY == seatY - 26`, B.hipY - (B.seatY - 26), 0, 1e-9);
    ok(`by identity kid=${kid} sitS=${s}`, B.by === sitBodyDrop(s));
  }
}
const AD = solveSitBody(0, false);           // adult lengths
const sweep = (kid, thigh, shin) => {
  let prev = null, maxStep = 0;
  for (let hh = 0; hh <= 900; hh += 1) {
    const L = solveSitLegs(1000 - hh, thigh, shin);
    ok(`finite kid=${kid} hh=${hh}`, Number.isFinite(L.footY) && Number.isFinite(L.kneeDy));
    ok(`no penetration kid=${kid} hh=${hh} footY=${L.footY.toFixed(2)}`, L.footY <= 1000.6);
    ok(`knee range kid=${kid} hh=${hh}`, L.kneeDy >= -thigh - 0.1 && L.kneeDy <= thigh + 0.1);
    if (prev !== null) maxStep = Math.max(maxStep, Math.abs(L.footY - prev));
    prev = L.footY;
  }
  ok(`continuity kid=${kid}: max |dFootY| per 1-unit hh step = ${maxStep.toFixed(3)} < 3.5`, maxStep < 3.5);
};
sweep(false, AD.thigh, AD.shin);
const KD = solveSitBody(0, true);
sweep(true, KD.thigh, KD.shin);

// planted band: foot exactly on the floor
for (let hh = 217; hh <= 425; hh += 7) {
  const L = solveSitLegs(1000 - hh, AD.thigh, AD.shin);
  near(`planted hh=${hh}: footY == 1000`, L.footY, 1000, 0.6);
  ok(`planted hh=${hh}: flat foot`, L.planted && L.footTiltDeg === 0);
}
// low seat (hh < shin): shin slants / knees rise, foot still plants
for (let hh = 40; hh < 216; hh += 22) {
  const L = solveSitLegs(1000 - hh, AD.thigh, AD.shin);
  near(`low seat hh=${hh}: footY == 1000`, L.footY, 1000, 0.6);
  ok(`low seat hh=${hh}: shinDeg <= 58`, L.shinDeg <= 58.01);
}
// the brief's matrix cells (adult H=1.75)
const stool = solveSitLegs(solveSitBody(204.8).hipY, AD.thigh, AD.shin);
ok(`stool 0.35: thigh within 5 deg of horizontal (got ${stool.thighDeg.toFixed(2)})`, Math.abs(stool.thighDeg) <= 5);
near('stool 0.35: foot plants', stool.footY, 1000, 0.6);
const chair = solveSitLegs(solveSitBody(292.6).hipY, AD.thigh, AD.shin);
near('chair 0.50: foot plants', chair.footY, 1000, 0.6);
ok(`chair 0.50: thigh at documented minimum (got ${chair.thighDeg.toFixed(2)}, want ~29.3)`, chair.thighDeg >= 28 && chair.thighDeg <= 31);
const wall = solveSitLegs(solveSitBody(526.6).hipY, AD.thigh, AD.shin);
ok('wall 0.90: dangling (not planted)', !wall.planted);
ok(`wall 0.90: foot pointed (tilt ${wall.footTiltDeg.toFixed(1)} >= 55)`, wall.footTiltDeg >= 55);
ok(`wall 0.90: feet clearly off floor (clearance ${(1000 - wall.footY).toFixed(1)} >= 100)`, 1000 - wall.footY >= 100);
// default seat (no sitOn anywhere — the golden film's mcMay beat)
const dflt = solveSitLegs(solveSitBody(220.2).hipY, AD.thigh, AD.shin);
near('default 220.2: foot plants', dflt.footY, 1000, 0.6);
// kid cells
const kidChairBody = solveSitBody(418.9, true);
const kidChair = solveSitLegs(kidChairBody.hipY, kidChairBody.thigh, kidChairBody.shin);
ok('kid 0.45 chair: dangling (legs cannot reach)', !kidChair.planted && kidChair.footTiltDeg >= 55);
const kidStoolBody = solveSitBody(186.2, true);
const kidStool = solveSitLegs(kidStoolBody.hipY, kidStoolBody.thigh, kidStoolBody.shin);
near('kid 0.20 stool: foot plants', kidStool.footY, 1000, 0.6);

// moves.ts continuity: the crouch just before the legs-cut must equal toon's seated body drop
{
  const seat = 0.5, heightM = 1.75, sitS = seat * 1024 / (heightM / 0.96); // Toon#set's REAL conversion (H = heightM/0.96) — v7 P3 p3-12: this test previously transcribed the clip's own wrong divisor (1024/heightM) and so certified a ~10.9u step at the cut
  const fn = sitDownClip({ seat, heightM, dur: 1.15 });
  const stepT = 0.62 * 1.15;
  const before = fn(stepT - 1e-4);
  ok('sitDown pre-step: legs stand', before.legs === 'stand');
  near('sitDown crouch == sitBodyDrop(sitS)', before.bob, sitBodyDrop(sitS), 0.5);
  const after = fn(stepT + 1e-4);
  ok('sitDown post-step: legs sit + sitOn', after.legs === 'sit' && after.sitOn === seat);
}

// ---------- painter integration (recording 2D context) ----------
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
  const g = new Proxy({}, {
    get(_t, prop) {
      if (prop === '__calls') return calls;
      return (...a) => { calls.push([prop, ...a]); };
    },
    set(_t, prop, v) { calls.push(['@' + String(prop), v]); return true; },
  });
  return g;
}
// extract the two sit legs (drawn first, lineWidth 15, straight lineTo segments) + foot ellipses
function sitLegsDrawn(g) {
  const calls = g.__calls;
  const legs = [];
  for (let i = 0; i < calls.length; i++) {
    if (calls[i][0] === 'moveTo') {
      const [, mx, my] = calls[i];
      const l1 = calls[i + 1], l2 = calls[i + 2];
      if (l1 && l1[0] === 'lineTo' && l2 && l2[0] === 'lineTo') legs.push({ hip: [mx, my], knee: [l1[1], l1[2]], foot: [l2[1], l2[2]] });
    }
  }
  const ell = calls.filter((c) => c[0] === 'ellipse');
  const rots = calls.filter((c) => c[0] === 'rotate').map((c) => c[1]);
  return { legs, ell, rots };
}
const ADULT = { body: '#3C6FB6', head: '#F7F7FA' };
const KID = { body: '#E8734A', head: '#F7F7FA', kid: true };
function checkCell(name, look, sitDrop, kid) {
  pathInstances.length = 0;
  const g = recordingCtx();
  drawToon(g, look, { legs: 'sit', sitDrop });
  const { legs, ell, rots } = sitLegsDrawn(g);
  ok(`${name}: two legs drawn`, legs.length === 2);
  if (legs.length !== 2) return;
  const B = solveSitBody(sitDrop, kid);
  const L = solveSitLegs(B.hipY, B.thigh, B.shin);
  near(`${name}: painter hip + 26 == seat surface (contact)`, legs[0].hip[1] + 26, 1000 - sitDrop, 0.6);
  near(`${name}: painter knee == solver`, legs[0].knee[1], B.hipY + L.kneeDy, 0.6);
  near(`${name}: painter foot == solver`, legs[0].foot[1], L.footY, 0.6);
  return { legs, ell, rots, L };
}
checkCell('A1 stool', ADULT, 204.8, false);
const a2 = checkCell('A2 chair', ADULT, 292.6, false);
const a3 = checkCell('A3 wall', ADULT, 526.6, false);
checkCell('K1 kid chair', KID, 418.9, true);
if (a3) ok(`A3 wall: a foot is drawn POINTED (ctx rotate ${a3.rots.map((r) => r.toFixed(2)).join('/')})`, a3.rots.some((r) => Math.abs(r) > 0.9));
if (a2) ok('A2 chair: no pointed foot (all ctx rotates ~0)', a2.rots.every((r) => Math.abs(r) < 0.1));
// non-sit regression at the painter level: standing legs keep the legacy endpoints
{
  const g = recordingCtx();
  drawToon(g, ADULT, { legs: 'stand' });
  const quads = g.__calls.filter((c) => c[0] === 'quadraticCurveTo');
  ok('stand: two leg curves', quads.length >= 2);
  if (quads.length >= 2) {
    near('stand: knee control y == hipY + 210 (legacy)', quads[0][2], 574 + 210, 0.6);
    near('stand: foot y == 1000 (legacy)', quads[0][4], 1000, 0.6);
  }
}
// eye-line vs hip drop consistency between stand and a seated state (pre-existing 0.99/0.98 factor)
{
  const headCy = () => {
    pathInstances.length = 0;
    const g = recordingCtx();
    return g;
  };
  const gStand = headCy(); drawToon(gStand, ADULT, { legs: 'stand' });
  const headStand = pathInstances.flatMap((p) => p.ops).find((o) => o[0] === 'ellipse');
  const hipStand = sitLegsDrawn(gStand);
  pathInstances.length = 0;
  const gSit = recordingCtx(); drawToon(gSit, ADULT, { legs: 'sit', sitDrop: 292.6 });
  const headSit = pathInstances.flatMap((p) => p.ops).find((o) => o[0] === 'ellipse');
  const hipSit = sitLegsDrawn(gSit).legs[0].hip[1];
  const hipStandY = 574; // standing hip pivot (drawToon constant: bot 600 - 26, by 0)
  const ratio = (headSit[2] - headStand[2]) / (hipSit - hipStandY);
  ok(`eye-line/hip drop ratio ${ratio.toFixed(4)} within [0.99, 1.03]`, ratio >= 0.99 && ratio <= 1.03);
}

console.log(`sit.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
