// Agent 06 contract tests — core/characters.ts (pure registry logic, no captures).
// Run: cd tests/06 && NODE_PATH="$PWD/nm" bun characters.test.mjs
// (nm/three is a one-line re-export of the skill's VENDORED three — the
// pipeline has no node_modules three anywhere; 'three' is a browser external.)
// instantiate() is exercised through its documented makeToon seam: the stub
// records exactly what the registry would hand `new Toon(look, opts)`, which
// is the identity-critical surface (the real Toon needs a DOM).
import {
  CHARACTERS, CHARACTER_DEFS, ADULT_DEF, KID_DEF, FINN_DEF, BIRD_DEF,
  defineCharacter, getCharacter, hasCharacter, listCharacters,
  validateCharacterDef, CharacterDefError, capabilitiesOf, hasCapability,
  charactersWith, instantiate, variantOf,
} from '../../template/src/core/characters.ts';
import { castLook, lookSignature } from '../../template/src/core/cast.ts';
import { DEFAULT_RIG } from '../../template/src/core/rig.ts';

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log(`FAIL: ${name}`); } }
function eq(name, a, b) { ok(`${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b)); }
function throws(name, fn, needle) {
  try { fn(); } catch (e) {
    if (needle && !String(e.message).includes(needle)) { fail++; console.log(`FAIL: ${name} — threw, but message lacks "${needle}": ${e.message}`); return; }
    pass++; return;
  }
  fail++; console.log(`FAIL: ${name} — did not throw`);
}

// a makeToon stub: records calls, returns a stand-in carrying its inputs
function stubFactory() {
  const calls = [];
  const make = (look, opts) => { calls.push({ look, opts }); return { stubToon: true, look, opts }; };
  return { calls, make };
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---- the shipped catalog is registered, valid, and frozen ----
eq('catalog ids in order', listCharacters().map((d) => d.id), ['adult', 'kid', 'finn_fox', 'pip_bird']);
eq('CHARACTER_DEFS matches the registry', CHARACTER_DEFS.map((d) => d.id), ['adult', 'kid', 'finn_fox', 'pip_bird']);
for (const d of CHARACTER_DEFS) eq(`validate(${d.id}) is clean`, validateCharacterDef(d), []);
ok('registry stores frozen defs', Object.isFrozen(getCharacter('finn_fox')) && Object.isFrozen(getCharacter('finn_fox').look));
ok('hasCharacter', hasCharacter('pip_bird') && !hasCharacter('nobody'));
eq('finn capabilities verbatim', capabilitiesOf('finn_fox'), ['ears:fox', 'tail']);
eq('bird capabilities verbatim', capabilitiesOf('pip_bird'), ['wing', 'flight']);

// ---- identity stability: two instantiations, deep-equal looks ----
{
  const s1 = stubFactory(), s2 = stubFactory();
  const a = instantiate('finn_fox', { makeToon: s1.make });
  const b = instantiate('finn_fox', { makeToon: s2.make });
  eq('two instantiations: looks deep-equal', a.look, b.look);
  eq('lookSignature stable across instantiations', lookSignature(a.look), lookSignature(b.look));
  eq('look is the cast registry clone', a.look, castLook('finn_fox'));
  eq('factory received the same look both times', s1.calls[0].look, s2.calls[0].look);
  eq('factory received finn height (undefined -> Toon default)', s1.calls[0].opts.height, undefined);
  ok('instance carries the stored def', a.def === getCharacter('finn_fox'));
  // mutating one instance's look must not leak into the registry or the next instance
  a.look.body = '#000000';
  const c = instantiate('finn_fox', { makeToon: stubFactory().make });
  eq('registry look survives instance mutation', c.look.body, '#DE7A35');
}

// ---- heights flow from def data ----
{
  const sk = stubFactory(); instantiate('kid', { makeToon: sk.make });
  eq('kid height from def', sk.calls[0].opts.height, 1.35);
  eq('kid look carries the name from cast', sk.calls[0].look.name, 'kid');
  const sb = stubFactory(); instantiate('pip_bird', { makeToon: sb.make });
  eq('bird height from def', sb.calls[0].opts.height, 0.5);
}

// ---- capability queries ----
ok("hasCapability finn 'tail'", hasCapability('finn_fox', 'tail'));
ok("hasCapability finn 'ears' (base matches variant token)", hasCapability('finn_fox', 'ears'));
ok("hasCapability finn 'ears:fox' (exact)", hasCapability('finn_fox', 'ears:fox'));
ok("hasCapability finn 'ears:polar' is false", !hasCapability('finn_fox', 'ears:polar'));
ok("hasCapability adult 'tail' is false", !hasCapability('adult', 'tail'));
ok("hasCapability bird 'flight'", hasCapability('pip_bird', 'flight'));
ok("hasCapability bird 'wing'", hasCapability('pip_bird', 'wing'));
eq("charactersWith('tail')", charactersWith('tail').map((d) => d.id), ['finn_fox']);
eq("charactersWith('flight')", charactersWith('flight').map((d) => d.id), ['pip_bird']);
eq("charactersWith('speech')", charactersWith('speech').map((d) => d.id), []);
ok('capability query on a def object', hasCapability(FINN_DEF, 'tail'));

// ---- invalid defs are rejected ----
const base = { name: 'Test', look: {}, capabilities: [], since: '6.0' };
throws('missing capability target: tail claimed, default rig has none',
  () => defineCharacter({ ...base, id: 't_tail', capabilities: ['tail'] }), "no 'tail' appendage");
throws("flight without a wing appendage",
  () => defineCharacter({ ...base, id: 't_fly', capabilities: ['flight'] }), "'flight' requires a 'wing' appendage");
throws('unknown capability base',
  () => defineCharacter({ ...base, id: 't_cap', capabilities: ['laser-eyes'] }), 'not in the capability vocabulary');
throws('bad rig ref: appendage attaches to a nonexistent joint',
  () => defineCharacter({ ...base, id: 't_rig', capabilities: ['tail'], rig: { id: 'r', proportions: clone(DEFAULT_RIG.proportions), joints: clone(DEFAULT_RIG.joints), appendages: [{ id: 'tail', kind: 'tail', attach: 'nose', segments: 3, segLen: 50, stiffness: 0.5, damping: 0.3 }] } }), 'missing target');
throws('bad rig ref: joint parent does not exist',
  () => defineCharacter({ ...base, id: 't_par', rig: { id: 'r', proportions: clone(DEFAULT_RIG.proportions), joints: [{ id: 'torso', len: 0, minDeg: -30, maxDeg: 30, restDeg: 0 }, { id: 'head', parent: 'neck', len: 140, minDeg: -25, maxDeg: 25, restDeg: 0 }] } }), 'bad rig ref');
throws('unclaimed appendage is rejected (discovery cannot see it)',
  () => defineCharacter({ ...base, id: 't_unclaimed', rig: clone(FINN_DEF.rig) }), 'not claimed by any capability');
throws('look integrity: unknown hat',
  () => defineCharacter({ ...base, id: 't_hat', look: { hat: 'sombrero' } }), 'not a HatKind');
throws('look integrity: unknown look field (typo guard)',
  () => defineCharacter({ ...base, id: 't_typo', look: { erars: 'fox' } }), 'not a ToonLook field');
throws('look integrity: unknown extra',
  () => defineCharacter({ ...base, id: 't_extra', look: { extra: ['halo'] } }), 'not a drawFace extra');
throws('bad id pattern',
  () => defineCharacter({ ...base, id: 'Finn Fox' }), 'does not match');
throws('bad since pattern',
  () => defineCharacter({ ...base, id: 't_since', since: '6' }), 'since');
throws('unknown preset',
  () => defineCharacter({ ...base, id: 't_preset', preset: 'giant' }), 'not a LOOK_PRESETS key');
ok('validateCharacterDef reports instead of throwing', validateCharacterDef({ ...base, id: 't_x', capabilities: ['tail'] }).length > 0);
ok('CharacterDefError carries the problem list', (() => { try { defineCharacter({ ...base, id: 't_e', capabilities: ['tail'] }); } catch (e) { return e instanceof CharacterDefError && e.problems.length >= 1; } return false; })());

// ---- redefinition: identical is idempotent, different throws ----
{
  const again = defineCharacter(clone(FINN_DEF));
  ok('identical redefinition returns the stored def', again === getCharacter('finn_fox'));
  throws('conflicting redefinition throws and names the field',
    () => defineCharacter({ ...clone(FINN_DEF), name: 'Not Finn' }), 'differing fields: name');
  // caller-side mutation after define must not reach the registry
  const mine = { ...base, id: 't_mut', look: { body: '#123456' } };
  defineCharacter(mine);
  mine.look.body = '#654321';
  eq('registry holds a clone, not the caller object', getCharacter('t_mut').look.body, '#123456');
}

// ---- variants: identity fields immutable, surface + height free ----
{
  const elder = variantOf('finn_fox', { id: 'finn_elder', heightM: 1.68, look: { shade: '#A8541F', stamps: 2 } });
  eq('variant keeps the identity signature', lookSignature(elder.look), lookSignature(getCharacter('finn_fox').look));
  eq('variant height applied', elder.heightM, 1.68);
  eq('variant surface applied', elder.look.shade, '#A8541F');
  eq('variant carries capabilities', elder.capabilities, ['ears:fox', 'tail']);
  eq('variant carries the rig', elder.rig.id, 'finn_fox');
  const adopted = defineCharacter(elder);
  ok('variant adopts cleanly into the registry', adopted.id === 'finn_elder' && hasCharacter('finn_elder'));
  const s = stubFactory(); instantiate('finn_elder', { makeToon: s.make });
  eq('variant instantiates at its own height', s.calls[0].opts.height, 1.68);
  eq('variant instantiates with the base identity look', lookSignature(s.calls[0].look), lookSignature(getCharacter('finn_fox').look));

  throws('variant may not recolour the body (identity)',
    () => variantOf('finn_fox', { id: 'v_bad1', look: { body: '#000000' } }), 'identity fields: body');
  throws('variant may not change kid (identity)',
    () => variantOf('adult', { id: 'v_bad2', look: { kid: true } }), 'identity fields: kid');
  throws('variant may not add a hat (identity)',
    () => variantOf('finn_fox', { id: 'v_bad3', look: { hat: 'cap' } }), 'identity fields: hat');
  const noop = variantOf('finn_fox', { id: 'finn_same', look: { body: '#DE7A35' } });
  eq('setting an identity field to its current value is a no-op', noop.look.body, '#DE7A35');
}

// ---- per-set ToonOptions pass through; height always stays the def's ----
{
  const s = stubFactory();
  instantiate('kid', { makeToon: s.make, toon: { envMatch: true, castShadow: false, height: 9.9 } });
  eq('toon options pass through (envMatch)', s.calls[0].opts.envMatch, true);
  eq('toon options pass through (castShadow)', s.calls[0].opts.castShadow, false);
  eq('height cannot be overridden by toon options', s.calls[0].opts.height, 1.35);
}

// ---- instantiate by def object defines + builds in one call ----
{
  const s = stubFactory();
  const inst = instantiate({ ...base, id: 'walk_on', look: { body: '#336699' } }, { makeToon: s.make });
  ok('instantiate(defObject) registered the def', hasCharacter('walk_on'));
  eq('instantiate(defObject) built from the def look', inst.look.body, '#336699');
  throws('instantiate of an unknown id throws', () => instantiate('ghost', { makeToon: s.make }), 'unknown character');
}

console.log(`characters.test: ${pass} passed, ${fail} failed (${pass + fail} assertions)`);
process.exit(fail ? 1 : 0);
