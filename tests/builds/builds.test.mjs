// P3-03 — builds as RigDef ratio sets (v7 P3, charter R5).
// Run: cd tests/builds && NODE_PATH="$PWD/nm" bun builds.test.mjs
// Covers: named ratio sets + envelope, resolution into RigDef.proportions,
// the kid-sugar deep-equal snapshot (before-rigs.json, dumped from the
// pre-change tree), the build-field schema lock (planted non-length
// fields must fail), the variantOf build lever under the signature gate,
// and the IK / sit / kneel proof suites re-run against the non-default
// rigs (kid / elder / tall / stout) beside the adult default.
import { readFileSync } from 'node:fs';
import {
  BUILDS, BUILD_ENVELOPE, BUILD_FIELDS, BuildError, buildProblems,
  resolveBuildRatios, resolveBuildRig, DEFAULT_RIG, DEFAULT_RIG_GEOMETRY as GEO,
} from '../../template/src/core/rig.ts';
import {
  CHARACTER_DEFS, KID_DEF, defineCharacter, getCharacter, variantOf,
  validateCharacterDef, instantiate, CharacterDefError,
} from '../../template/src/core/characters.ts';
import { lookSignature } from '../../template/src/core/cast.ts';
import { handTarget, footTarget, fkArm, shoulderRoot, hipRoot } from '../../template/src/core/ik.ts';
import { solveSitBody, solveSitLegs, solveKneelBody } from '../../template/src/core/toon.ts';

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log(`FAIL: ${name}`); } }
function eq(name, a, b) { ok(`${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b)); }
function throws(name, fn, cls, needle) {
  try { fn(); } catch (e) {
    if (cls && !(e instanceof cls)) { fail++; console.log(`FAIL: ${name} — threw ${e.name}, want ${cls.name}: ${e.message}`); return; }
    if (needle && !String(e.message).includes(needle)) { fail++; console.log(`FAIL: ${name} — message lacks "${needle}": ${e.message}`); return; }
    pass++; return;
  }
  fail++; console.log(`FAIL: ${name} — did not throw`);
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
function deepDiffs(a, b, path = '', out = []) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) deepDiffs(a[k], b[k], path ? `${path}.${k}` : k, out);
    return out;
  }
  out.push(`${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  return out;
}

// ---------- A. the named ratio sets + envelope ----------
eq('BUILD_FIELDS is exactly the length list', [...BUILD_FIELDS], ['head', 'torso', 'legs']);
eq('adult ratios', BUILDS.adult, { head: 1, torso: 1, legs: 1 });
eq('elder ratios', BUILDS.elder, { head: 1, torso: 0.96, legs: 0.94 });
eq('tall ratios', BUILDS.tall, { head: 1, torso: 1.08, legs: 1.12 });
eq('stout ratios (longer torso / shorter legs, length terms only)', BUILDS.stout, { head: 1, torso: 1.1, legs: 0.9 });
// kid legs derived from the solvers' own kid leg total, not tuned:
const KID_LEG_TOTAL = GEO.feetY - (GEO.hipY + 0.98 * GEO.kidDrop);
ok('kid legs == KID_LEG_TOTAL/(thigh+shin) exactly', BUILDS.kid.legs === KID_LEG_TOTAL / (210 + 216));
eq('kid head/torso are the adult lengths', [BUILDS.kid.head, BUILDS.kid.torso], [1, 1]);
for (const [name, r] of Object.entries(BUILDS)) {
  eq(`named build '${name}' passes its own validation`, buildProblems(name), []);
  for (const f of BUILD_FIELDS) {
    const env = BUILD_ENVELOPE[f];
    ok(`'${name}'.${f}=${r[f]} inside envelope [${env.min}, ${env.max}]`, r[f] >= env.min && r[f] <= env.max);
  }
}
// stout stands at a similar total axis length to adult (torso+legs):
{
  const tot = (r) => 270 * r.torso + 426 * r.legs;
  ok(`stout total ${tot(BUILDS.stout).toFixed(1)} within 5% of adult ${tot(BUILDS.adult)}`, Math.abs(tot(BUILDS.stout) - tot(BUILDS.adult)) / tot(BUILDS.adult) < 0.05);
  ok('tall total exceeds adult', tot(BUILDS.tall) > tot(BUILDS.adult));
  ok('kid total is the adult total minus the leg difference only', near(tot(BUILDS.kid), 270 + KID_LEG_TOTAL, 1e-9));
}

// ---------- B. resolution into RigDef.proportions ----------
const D = DEFAULT_RIG.proportions;
function expectedProps(r) {
  return {
    upperArm: D.upperArm * r.torso, foreArm: D.foreArm * r.torso,
    thigh: D.thigh * r.legs, shin: D.shin * r.legs,
    neck: D.neck * r.head, torso: D.torso * r.torso,
  };
}
for (const name of Object.keys(BUILDS)) {
  const rig = resolveBuildRig(DEFAULT_RIG, name);
  eq(`resolve '${name}': proportions`, rig.proportions, expectedProps(BUILDS[name]));
  eq(`resolve '${name}': id records provenance`, rig.id, `default+${name}`);
  const byId = Object.fromEntries(rig.joints.map((j) => [j.id, j]));
  const defById = Object.fromEntries(DEFAULT_RIG.joints.map((j) => [j.id, j]));
  ok(`resolve '${name}': mirroring joint lens follow proportions`,
    byId.head.len === rig.proportions.neck && byId.elbowL.len === rig.proportions.upperArm &&
    byId.wristR.len === rig.proportions.foreArm && byId.kneeL.len === rig.proportions.thigh &&
    byId.ankleR.len === rig.proportions.shin && near(byId.neck.len, 256 * BUILDS[name].torso, 1e-9));
  ok(`resolve '${name}': joint anchors untouched (placement offsets, not lengths)`,
    rig.joints.every((j) => JSON.stringify(j.anchor ?? null) === JSON.stringify(defById[j.id].anchor ?? null)));
  const again = resolveBuildRig(rig, name);
  eq(`resolve '${name}' is idempotent`, clone(again), clone(rig));
}
{
  const adult = resolveBuildRig(DEFAULT_RIG, 'adult');
  eq('adult resolution: proportions deep-equal DEFAULT', adult.proportions, clone(D));
  eq('adult resolution: joints deep-equal DEFAULT', adult.joints, clone(DEFAULT_RIG.joints));
  const custom = resolveBuildRig(DEFAULT_RIG, { head: 1.05, torso: 0.9, legs: 1.2 });
  eq('custom resolution: proportions', custom.proportions, expectedProps({ head: 1.05, torso: 0.9, legs: 1.2 }));
  eq('custom resolution: id', custom.id, 'default+custom');
}

// ---------- C. the envelope binds custom builds (named error) ----------
for (const f of BUILD_FIELDS) {
  const env = BUILD_ENVELOPE[f];
  for (const v of [env.min - 0.01, env.max + 0.01]) {
    const spec = { head: 1, torso: 1, legs: 1, [f]: v };
    ok(`envelope: ${f}=${v} reported`, buildProblems(spec).some((s) => s.includes(`build.${f}`) && s.includes('envelope')));
    throws(`envelope: ${f}=${v} throws BuildError`, () => resolveBuildRatios(spec), BuildError, 'envelope');
  }
  const edge = { head: 1, torso: 1, legs: 1, [f]: env.min };
  eq(`envelope: ${f}=min is admitted`, buildProblems(edge), []);
  const edge2 = { head: 1, torso: 1, legs: 1, [f]: env.max };
  eq(`envelope: ${f}=max is admitted`, buildProblems(edge2), []);
}
for (const bad of [0, -1, NaN, Infinity, '1', null]) {
  ok(`non-ratio legs=${String(bad)} reported`, buildProblems({ head: 1, torso: 1, legs: bad }).length > 0);
}
throws('unknown build name throws BuildError', () => resolveBuildRatios('giant'), BuildError, 'not a named build');
{
  let named = false;
  try { resolveBuildRatios({ head: 1, torso: 1, legs: 2 }); } catch (e) { named = e.name === 'BuildError' && e instanceof BuildError; }
  ok('the rejection error is named BuildError', named);
}

// ---------- D. schema lock: any field outside the length list fails ----------
const PLANTED = ['width', 'spacing', 'tw', 'shoulderWidth', 'girth', 'hipSpacing'];
for (const k of PLANTED) {
  const spec = { head: 1, torso: 1, legs: 1, [k]: 1 };
  ok(`planted '${k}' flagged by buildProblems`, buildProblems(spec).some((s) => s.includes(`build.${k}`) && s.includes('not a length ratio')));
  throws(`planted '${k}' throws in resolveBuildRig`, () => resolveBuildRig(DEFAULT_RIG, spec), BuildError, `build.${k}`);
  const def = { id: `t_plant_${k}`, name: 'T', look: {}, capabilities: [], since: '6.0', build: spec };
  ok(`planted '${k}' reported by validateCharacterDef`, validateCharacterDef(def).some((s) => s.includes(`build.${k}`)));
  throws(`planted '${k}' rejected by defineCharacter`, () => defineCharacter(def), CharacterDefError, `build.${k}`);
}
ok('missing ratio reported', buildProblems({ head: 1, torso: 1 }).some((s) => s.includes('build.legs is missing')));
throws('missing ratio throws', () => resolveBuildRatios({ head: 1, torso: 1 }), BuildError, 'missing');
{
  // the JSON schema carries the same lock (additionalProperties:false,
  // required == properties == the length list, envelope as min/max)
  const schema = JSON.parse(readFileSync(new URL('../../library/schemas/character.schema.json', import.meta.url), 'utf8'));
  const br = schema.definitions.BuildRatios;
  ok('schema BuildRatios additionalProperties:false', br.additionalProperties === false);
  eq('schema BuildRatios properties == length list', Object.keys(br.properties).sort(), ['head', 'legs', 'torso']);
  eq('schema BuildRatios required == length list', [...br.required].sort(), ['head', 'legs', 'torso']);
  for (const f of BUILD_FIELDS) {
    ok(`schema envelope for ${f}`, br.properties[f].minimum === BUILD_ENVELOPE[f].min && br.properties[f].maximum === BUILD_ENVELOPE[f].max);
  }
  ok('schema CharacterDef.build present (name enum + BuildRatios)', !!schema.properties.build &&
    JSON.stringify(schema.properties.build).includes('BuildRatios'));
}

// ---------- E. kid sugar: deep-equal snapshot vs the pre-change tree ----------
{
  const before = JSON.parse(readFileSync(new URL('./before-rigs.json', import.meta.url), 'utf8'));
  eq('snapshot cast size', before.castSize, 4);
  eq('registry cast size (shipped defs)', CHARACTER_DEFS.length, 4);
  let totalDiffs = 0;
  for (const def of CHARACTER_DEFS) {
    const stored = getCharacter(def.id);
    const afterRig = clone(stored.rig ?? DEFAULT_RIG);
    const beforeRig = clone(before.defs[def.id].effectiveRig);
    delete beforeRig.__kidLegScale;
    const diffs = [
      ...deepDiffs(afterRig.proportions, beforeRig.proportions, `${def.id}.proportions`),
      ...deepDiffs(afterRig.joints, beforeRig.joints, `${def.id}.joints`),
      ...deepDiffs(afterRig.appendages ?? [], beforeRig.appendages ?? [], `${def.id}.appendages`),
      ...deepDiffs(stored.look, before.defs[def.id].look, `${def.id}.look`),
    ];
    totalDiffs += diffs.length;
    if (diffs.length) console.log(`  diffs for ${def.id}:`, diffs.slice(0, 5));
    ok(`snapshot deep-equal: ${def.id} (rig id ${beforeRig.id} -> ${afterRig.id})`, diffs.length === 0);
  }
  eq('snapshot: total diffs across the shipped cast', totalDiffs, 0);
  // the sugar is visible in the stored data; non-kid defs are untouched
  eq("kid def stores build:'kid'", getCharacter('kid').build, 'kid');
  eq("pip def stores build:'kid'", getCharacter('pip_bird').build, 'kid');
  eq("kid def rig id", getCharacter('kid').rig.id, 'default+kid');
  eq("pip def rig id", getCharacter('pip_bird').rig.id, 'pip_bird+kid');
  ok('adult def untouched (no build, no rig)', getCharacter('adult').build === undefined && getCharacter('adult').rig === undefined);
  ok('finn def untouched (no build)', getCharacter('finn_fox').build === undefined);
  eq('finn rig is the authored rig', getCharacter('finn_fox').rig.id, 'finn_fox');
  // redefinition with the authored def stays idempotent after resolution
  ok('redefining authored KID_DEF returns the stored def', defineCharacter(clone(KID_DEF)) === getCharacter('kid'));
  ok('redefining the stored kid def returns it', defineCharacter(clone(getCharacter('kid'))) === getCharacter('kid'));
  // explicit build beats the kid sugar; appendages survive resolution
  const fox = defineCharacter({
    id: 't_fox_elder', name: 'Elder Fox', look: { body: '#DE7A35', head: '#FBF3E4', kid: true },
    capabilities: ['ears:fox', 'tail'], rig: clone(getCharacter('finn_fox').rig), build: 'elder', since: '6.0',
  });
  eq('explicit build wins over kid sugar', fox.build, 'elder');
  eq('explicit build proportions', fox.rig.proportions, expectedProps(BUILDS.elder));
  eq('appendages survive build resolution', fox.rig.appendages.map((a) => a.kind), ['ears', 'tail']);
}

// ---------- F. variantOf build lever, still signature-checked ----------
{
  const adultSig = lookSignature(getCharacter('adult').look);
  const tall = variantOf('adult', { id: 't_tall', build: 'tall' });
  eq('variant build:tall proportions', tall.rig.proportions, expectedProps(BUILDS.tall));
  eq('variant build:tall keeps the signature', lookSignature(tall.look), adultSig);
  ok('variant build:tall does not touch look.kid', !tall.look.kid);
  const adopted = defineCharacter(tall);
  ok('variant build:tall adopts', adopted.id === 't_tall' && hasRig(adopted));
  function hasRig(d) { return !!d.rig; }
  const kidV = variantOf('adult', { id: 't_kidbuild', build: 'kid' });
  eq("variant build:'kid' proportions are the kid rig", kidV.rig.proportions, expectedProps(BUILDS.kid));
  eq("variant build:'kid' keeps the adult signature (kid stays a look fact)", lookSignature(kidV.look), adultSig);
  const custom = variantOf('finn_fox', { id: 't_fox_stout', build: { head: 1, torso: 1.1, legs: 0.9 } });
  eq('variant custom build proportions', custom.rig.proportions, expectedProps(BUILDS.stout));
  eq('variant custom build keeps finn appendages', custom.rig.appendages.map((a) => a.kind), ['ears', 'tail']);
  throws('variant out-of-envelope build throws BuildError',
    () => variantOf('adult', { id: 't_bad_env', build: { head: 1, torso: 1, legs: 1.9 } }), BuildError, 'envelope');
  throws('variant planted-field build throws BuildError',
    () => variantOf('adult', { id: 't_bad_field', build: { head: 1, torso: 1, legs: 1, width: 2 } }), BuildError, 'build.width');
  throws('variant build + kid look flip still fails the signature gate',
    () => variantOf('adult', { id: 't_bad_sig', build: 'kid', look: { kid: true } }), CharacterDefError, 'identity fields: kid');
  throws('variant build + body recolour still fails the signature gate',
    () => variantOf('adult', { id: 't_bad_sig2', build: 'tall', look: { body: '#000000' } }), CharacterDefError, 'identity fields: body');
  // a build variant instantiates through the registry like any def
  const calls = [];
  instantiate('t_tall', { makeToon: (look, opts) => { calls.push({ look, opts }); return { stub: true }; } });
  eq('build variant instantiates at the base height', calls[0].opts.height, 1.75);
}

// ---------- G. breadth: IK / sit / kneel against every build rig ----------
const RIGS = {
  adult: DEFAULT_RIG,
  kid: resolveBuildRig(DEFAULT_RIG, 'kid'),
  elder: resolveBuildRig(DEFAULT_RIG, 'elder'),
  tall: resolveBuildRig(DEFAULT_RIG, 'tall'),
  stout: resolveBuildRig(DEFAULT_RIG, 'stout'),
};
const table = {};
for (const [label, rig] of Object.entries(RIGS)) {
  const row = { ikArm: [0, 0], ikLeg: [0, 0], sit: [0, 0], kneel: [0, 0] };
  const T = (suite, name, cond) => { row[suite][1]++; if (cond) row[suite][0]++; else console.log(`FAIL: [${label}] ${name}`); };
  const P = rig.proportions;
  // IK arm: FK-generate targets from known pairs, solve back with this rig
  for (const side of ['L', 'R']) {
    const root = shoulderRoot(side);
    const s = side === 'L' ? -1 : 1;
    for (const pair of [[8, 6], [40, 30], [90, 20], [120, -40], [20, 80]]) {
      const hand = fkArm(root, P.upperArm, P.foreArm, pair, s).hand;
      const ht = handTarget({ side, target: hand, rig });
      T('ikArm', `hand round-trip ${side} [${pair}] err=${ht.result.error.toFixed(3)}`, ht.result.error <= 0.5 && ht.result.reached);
    }
    const far = handTarget({ side, target: { x: root.x, y: root.y + P.upperArm + P.foreArm + 200 }, rig });
    T('ikArm', `far target flagged ${side}`, far.result.clamped === 'far' && !far.result.reached && near(far.result.error, 200, 1));
  }
  // IK leg: polar targets inside reach solve exactly; beyond reach flags far
  for (const side of ['L', 'R']) {
    const root = hipRoot(side);
    const s = side === 'L' ? -1 : 1;
    const reach = P.thigh + P.shin;
    for (const frac of [0.5, 0.85, 1.0]) for (const ang of [-20, 0, 25]) {
      const t = { x: root.x + s * reach * frac * Math.sin(ang * Math.PI / 180), y: root.y + reach * frac * Math.cos(ang * Math.PI / 180) };
      const ft = footTarget({ side, target: t, rig });
      T('ikLeg', `foot round-trip ${side} frac=${frac} ang=${ang} err=${ft.result.error.toFixed(3)}`, ft.result.error <= 0.5 && ft.result.reached);
    }
    const far = footTarget({ side, target: { x: root.x, y: root.y + reach * 1.3 }, rig });
    T('ikLeg', `far step flagged ${side}`, far.result.clamped === 'far' && !far.result.reached);
  }
  // Sit: seat contact exact at sampled drops; legs plant across the band; continuity sweep
  for (const s of [150, 292.6, 450, 700]) {
    const B = solveSitBody(s, false, rig);
    T('sit', `contact sitDrop=${s}`, near(B.botY - B.seatY, 0, 1e-9) && B.thigh === P.thigh && B.shin === P.shin);
    const L = solveSitLegs(B.hipY, B.thigh, B.shin);
    T('sit', `finite legs sitDrop=${s}`, Number.isFinite(L.footY) && Number.isFinite(L.kneeDy));
  }
  {
    const reach = P.thigh + P.shin;
    let plantedN = 0, plantedOk = 0;
    for (let hh = 40; hh < reach; hh += Math.max(5, Math.floor(reach / 14))) {
      plantedN++;
      const L = solveSitLegs(1000 - hh, P.thigh, P.shin);
      if (near(L.footY, 1000, 0.6) && L.planted) plantedOk++;
    }
    T('sit', `planted band ${plantedOk}/${plantedN} hip heights`, plantedOk === plantedN);
    let prev = null, maxStep = 0, finite = true, noPen = true;
    for (let hh = 0; hh <= reach + 80; hh += 2) {
      const L = solveSitLegs(1000 - hh, P.thigh, P.shin);
      if (!Number.isFinite(L.footY)) finite = false;
      if (L.footY > 1000.6) noPen = false;
      if (prev !== null) maxStep = Math.max(maxStep, Math.abs(L.footY - prev));
      prev = L.footY;
    }
    T('sit', `sweep finite + no penetration (n=${Math.floor((reach + 80) / 2) + 1})`, finite && noPen);
    T('sit', `sweep continuity maxStep=${maxStep.toFixed(3)} < 7 per 2 units`, maxStep < 7);
    const dangle = solveSitLegs(1000 - (reach + 80), P.thigh, P.shin);
    T('sit', 'past reach: dangling with pointed foot', !dangle.planted && dangle.footTiltDeg >= 55);
  }
  // Kneel: hip fixed one thigh above the floor; the planted leg plants
  {
    const K = solveKneelBody(false, rig);
    T('kneel', 'hipY == feetY - thigh', near(K.hipY, 1000 - P.thigh, 1e-9));
    T('kneel', 'by == (426 - thigh)/0.98', near(K.by, (426 - P.thigh) / 0.98, 1e-9));
    T('kneel', 'lengths are the rig lengths', K.thigh === P.thigh && K.shin === P.shin);
    const L = solveSitLegs(K.hipY, K.thigh, K.shin);
    T('kneel', `planted leg plants (footY=${L.footY.toFixed(2)})`, near(L.footY, 1000, 0.6) && L.planted);
  }
  table[label] = row;
}
console.log('\nper-suite per-rig results (passed/total):');
console.log('rig     ikArm     ikLeg     sit       kneel');
for (const [label, row] of Object.entries(table)) {
  const f = (c) => `${c[0]}/${c[1]}`.padEnd(10);
  console.log(`${label.padEnd(8)}${f(row.ikArm)}${f(row.ikLeg)}${f(row.sit)}${f(row.kneel)}`);
  for (const [suite, [p, t]] of Object.entries(row)) ok(`breadth ${label}/${suite}: ${p}/${t}`, p === t);
}

// ---------- H. default paths unchanged (byte-identical-at-defaults) ----------
{
  const b = solveSitBody(292.6, false);
  ok('legacy solveSitBody adult lengths', b.thigh === 210 && b.shin === 216);
  const bk = solveSitBody(418.9, true);
  ok('legacy solveSitBody kid lengths == kid build rig lengths',
    near(bk.thigh, RIGS.kid.proportions.thigh, 1e-9) && near(bk.shin, RIGS.kid.proportions.shin, 1e-9));
  const kn = solveKneelBody(false);
  ok('legacy solveKneelBody adult', kn.thigh === 210 && near(kn.by, (426 - 210) / 0.98, 1e-12));
  const knRig = solveKneelBody(false, RIGS.kid);
  const knLegacyKid = solveKneelBody(true);
  ok('kneel: kid-rig path == legacy kid path',
    near(knRig.thigh, knLegacyKid.thigh, 1e-6) && near(knRig.hipY, knLegacyKid.hipY, 1e-6) && near(knRig.by, knLegacyKid.by, 1e-6));
  const sitRigKid = solveSitBody(418.9, false, RIGS.kid);
  ok('sit: kid-rig path == legacy kid path (lengths)',
    near(sitRigKid.thigh, bk.thigh, 1e-9) && near(sitRigKid.shin, bk.shin, 1e-9));
}

console.log(`\nbuilds.test: ${pass} passed, ${fail} failed (${pass + fail} assertions)`);
process.exit(fail ? 1 : 0);
