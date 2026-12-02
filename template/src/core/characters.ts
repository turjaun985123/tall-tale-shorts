// characters.ts — the v6 CharacterRegistry (Phase 2, Agent 06): CharacterDef
// DATA in, runtime characters out.
//
// In v5 a character was a ToonLook literal typed inside one project's
// shots.ts and registered into core/cast.ts at runtime — the identity died
// with the project (p0-01 W6). The Phase 1 contract (core/character.ts)
// froze CharacterDef so identity travels as DATA; this module is the bridge
// that consumes it:
//
//   defineCharacter(def)  — validate (contract + look integrity + capability
//                           coherence) and register the def, frozen. A second
//                           definition under the same id must be data-equal
//                           or it throws: identity is immutable.
//   instantiate(idOrDef)  — the contract invariant, verbatim:
//                           registerCast(def.id, def.look) into the EXISTING
//                           cast system, then a Toon built from the registry's
//                           own clone: new Toon(castLook(def.id),
//                           { height: def.heightM }). This module never edits
//                           cast.ts — registerCast/castLook stay the sink.
//   variantOf(base, spec) — age/scale variants as def TRANSFORMS: height and
//                           the non-identity surface fields (exactly the ones
//                           cast.ts lookSignature excludes) may change; the
//                           identity fields lookSignature signs may not.
//   hasCapability / charactersWith — discovery + recipe capability checks
//                           over the registered defs (Agent 04/05 consumers).
//
// WHAT THIS MODULE DOES NOT DO (honesty, Rule 8): it does not draw
// appendages. A def's `rig` DECLARES ears/tail/wing (core/rig.ts) and its
// `capabilities` claim them; validation proves the two agree. The painter
// for appendages is Agent 07's rig seam + Agent 14's secondary motion —
// until those land, instantiate() builds the character with the current
// engine (a v5 stickman in the def's palette). The returned instance
// carries the def, so downstream consumers read the rig from data.
import { Toon, HATS, NECKS, EXTRAS, validateHeadContour, validateOutlineWidths, resolveHeadContour, resolveOutlineWidths, OUTLINE_WIDTHS, type HeadContour, type PartialOutlineWidths, type ToonLook, type ToonOptions, type PatternKind } from './toon';
import { registerCast, castLook, lookSignature } from './cast';
import { LOOK_PRESETS } from './looks';
import { DEFAULT_RIG, buildProblems, resolveBuildRig, BuildError, type RigDef, type AppendageDef, type BuildSpec } from './rig';
import type { CharacterDef } from './character';

export type { CharacterDef, CharacterCapability } from './character';
export type { RigDef, AppendageDef, BuildSpec, BuildRatios, BuildName } from './rig';
export { BUILDS, BUILD_ENVELOPE, BUILD_FIELDS, buildProblems, resolveBuildRatios, resolveBuildRig, BuildError } from './rig';

// ---------------------------------------------------------------------------
// vocabularies (each mirrors its source of truth; drift is a test failure)

const ID_RE = /^[a-z][a-z0-9_-]*$/;              // character.schema.json: id pattern
const SINCE_RE = /^\d+\.\d+$/;                   // character.schema.json: since pattern
const TOKEN_RE = /^[a-z][a-z-]*(:[a-z0-9_-]+)?$/; // base + optional ':variant'

/** PatternKind has a type in toon.ts but (unlike MOODS/HATS/NECKS/EXTRAS) no
 *  runtime list — this mirror exists so untrusted defs can be validated.
 *  INTEGRATION NOTE (findings6/p2-06.md): toon.ts should grow a PATTERNS
 *  list beside HATS/NECKS so this mirror can be deleted. */
const PATTERNS: readonly PatternKind[] = ['plain', 'check', 'stripes', 'overalls', 'vest', 'apron', 'stamps'];

/** The ToonLook key set (toon.ts ToonLook + character.schema.json's ToonLook
 *  definition, additionalProperties: false) — an unknown key in a def's look
 *  is a typo that would otherwise restyle silently, so it is rejected. */
const LOOK_KEYS: ReadonlySet<string> = new Set([
  'name', 'body', 'shade', 'pattern', 'patCol', 'patCol2', 'hat', 'hatCol',
  'band', 'neck', 'neckCol', 'dots', 'extra', 'head', 'kid', 'stamps',
  'mustacheCol', 'hairCol', 'eyeCol', 'eyeStyle', 'hairStyle',
  'shorts', 'shortsCol', 'dress', 'dressCol', 'trousers', 'trousersCol',
  'shoeCol', 'softTired', 'stubble', 'hairClipCol', 'workJacket', 'jacketCol',
  'stripeCol', 'gloveCol', 'headContour', 'outline',
]);

/** The identity fields — cast.ts lookSignature's signed set, verbatim.
 *  variantOf() judges identity changes by lookSignature itself, so this list
 *  is used only to NAME differing fields in error messages. */
const IDENTITY_FIELDS = [
  'body', 'pattern', 'patCol', 'hat', 'hatCol', 'band', 'neck', 'neckCol',
  'head', 'kid', 'extra', 'headContour', 'outline',
] as const;

/** Appendage kinds a capability token can claim (rig.ts AppendageDef kinds
 *  minus 'custom', the painter escape hatch — not a claimable ability). */
const APPENDAGE_CAP_BASES: readonly string[] = ['tail', 'ears', 'hair', 'scarf', 'wing'];

/** The capability vocabulary for CharacterDef.capabilities: the ratified
 *  bases of core/character.ts CharacterCapability ('tail', 'ears', 'flight',
 *  'quadruped-stance', 'speech', 'swimming') UNION the AppendageDef kinds
 *  above ('hair', 'scarf', 'wing' join here) — a capability claims a
 *  rig/engine ability, and an appendage kind IS an ability claim.
 *  NOTE: LIBRARY.md's requires/provides vocabulary does not yet list 'wing'
 *  or 'flight' — flagged for P1-A/03 in findings6/p2-06.md; this module
 *  follows the frozen TS contract (character.ts), which ratifies 'flight'
 *  and (via rig.ts) 'wing'. */
const CAPABILITY_BASES: ReadonlySet<string> = new Set([
  'tail', 'ears', 'flight', 'quadruped-stance', 'speech', 'swimming',
  'hair', 'scarf', 'wing',
]);

const APPENDAGE_KINDS: ReadonlySet<string> = new Set(['tail', 'ears', 'hair', 'scarf', 'wing', 'custom']);

// ---------------------------------------------------------------------------
// small data helpers — defs are pure JSON data by contract (the schema proves
// it: no functions, no class instances), so JSON clone/canonicalise is exact.

function cloneData<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v as Record<string, unknown>)) {
      deepFreeze((v as Record<string, unknown>)[k]);
    }
    Object.freeze(v);
  }
  return v;
}

/** Key-sorted canonical stringify — the deep-equality oracle for defs. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const keys = Object.keys(v as Record<string, unknown>).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'undefined';
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const capBase = (token: string): string => token.split(':')[0];

// ---------------------------------------------------------------------------

/** Validation failure for a CharacterDef: carries EVERY problem found, so a
 *  def author fixes the whole list in one pass instead of one throw at a time. */
export class CharacterDefError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`CharacterDef invalid: ${problems.join('; ')}`);
    this.name = 'CharacterDefError';
    this.problems = problems;
  }
}

/**
 * validateCharacterDef(def) → the list of problems (empty = valid).
 * Checks, in order: the schema's shape rules (id/since patterns, required
 * fields), look integrity (known keys only; hat/neck/pattern/extra values
 * inside the engine's runtime vocabularies), preset existence, capability
 * token shape + vocabulary, rig integrity (proportions, joint graph —
 * unique ids, parents resolve and terminate, anchors numeric; appendages —
 * kinds known, attach targets exist), and capability↔rig coherence against
 * the EFFECTIVE rig (def.rig ?? DEFAULT_RIG): every appendage capability
 * claimed must have its appendage declared, 'flight' needs a 'wing'
 * appendage, and every declared non-'custom' appendage must be claimed —
 * an unclaimed appendage is an ability discovery cannot see.
 */
export function validateCharacterDef(def: unknown): string[] {
  const p: string[] = [];
  if (!isObj(def)) return ['def is not an object'];
  const at = (s: string) => p.push(s);

  if (typeof def.id !== 'string' || !ID_RE.test(def.id)) at(`id ${JSON.stringify(def.id)} does not match ${ID_RE} (schema)`);
  if (typeof def.name !== 'string' || def.name.length === 0) at('name must be a non-empty string');
  if (typeof def.since !== 'string' || !SINCE_RE.test(def.since)) at(`since ${JSON.stringify(def.since)} does not match ${SINCE_RE} (schema)`);
  if (def.heightM !== undefined && !(isNum(def.heightM) && def.heightM > 0)) at(`heightM must be a number > 0, got ${JSON.stringify(def.heightM)}`);
  if (def.preset !== undefined && !(typeof def.preset === 'string' && def.preset in LOOK_PRESETS)) {
    at(`preset ${JSON.stringify(def.preset)} is not a LOOK_PRESETS key (${Object.keys(LOOK_PRESETS).join(', ')})`);
  }
  // ---- build: named or custom length-ratio set (rig.ts buildProblems is
  // the R5 lock: only head/torso/legs fields, all inside the envelope) ----
  if (def.build !== undefined) for (const bp of buildProblems(def.build)) at(bp);

  // ---- look integrity ----
  const look = def.look;
  if (!isObj(look)) {
    at('look must be an object (a ToonLook)');
  } else {
    for (const k of Object.keys(look)) if (!LOOK_KEYS.has(k)) at(`look.${k} is not a ToonLook field (typo? unknown fields restyle silently)`);
    if (look.hat !== undefined && !(HATS as readonly string[]).includes(look.hat as string)) at(`look.hat ${JSON.stringify(look.hat)} is not a HatKind (${HATS.join(', ')})`);
    if (look.neck !== undefined && !(NECKS as readonly string[]).includes(look.neck as string)) at(`look.neck ${JSON.stringify(look.neck)} is not a NeckKind (${NECKS.join(', ')})`);
    if (look.pattern !== undefined && !(PATTERNS as readonly string[]).includes(look.pattern as string)) at(`look.pattern ${JSON.stringify(look.pattern)} is not a PatternKind (${PATTERNS.join(', ')})`);
    if (look.extra !== undefined) {
      if (!Array.isArray(look.extra) || look.extra.some((e) => typeof e !== 'string')) at('look.extra must be an array of strings');
      else for (const e of look.extra) if (!(EXTRAS as readonly string[]).includes(e)) at(`look.extra '${e}' is not a drawFace extra (${EXTRAS.join(', ')})`);
    }
    if (look.kid !== undefined && typeof look.kid !== 'boolean') at('look.kid must be a boolean');
    // v7 P3 (Seat 2): head contour + outline widths validate with the look —
    // per-parameter clamps AND the R1 joint deviation budget (toon.ts).
    if (look.headContour !== undefined) for (const s of validateHeadContour(look.headContour)) at(`look.headContour: ${s}`);
    if (look.outline !== undefined) for (const s of validateOutlineWidths(look.outline)) at(`look.${s}`);
    for (const k of ['body', 'shade', 'patCol', 'patCol2', 'hatCol', 'band', 'neckCol', 'head', 'mustacheCol', 'hairCol', 'eyeCol', 'shortsCol', 'name'] as const) {
      if (look[k] !== undefined && typeof look[k] !== 'string') at(`look.${k} must be a string`);
    }
    for (const k of ['shorts', 'dress', 'softTired'] as const) {
      if (look[k] !== undefined && typeof look[k] !== 'boolean') at(`look.${k} must be a boolean`);
    }
    if (look.eyeStyle !== undefined && !['dot', 'expressive', 'large'].includes(look.eyeStyle as string)) {
      at(`look.eyeStyle ${JSON.stringify(look.eyeStyle)} must be 'dot' | 'expressive' | 'large'`);
    }
    if (look.hairStyle !== undefined && !['none', 'messy', 'tiedBack', 'shoulder', 'crop'].includes(look.hairStyle as string)) {
      at(`look.hairStyle ${JSON.stringify(look.hairStyle)} must be 'none' | 'messy' | 'tiedBack' | 'shoulder' | 'crop'`);
    }
    for (const k of ['dots', 'stamps'] as const) {
      if (look[k] !== undefined && !isNum(look[k])) at(`look.${k} must be a number`);
    }
  }

  // ---- capabilities: shape + vocabulary ----
  const caps: string[] = [];
  if (!Array.isArray(def.capabilities) || def.capabilities.some((c) => typeof c !== 'string')) {
    at('capabilities must be an array of strings (use [] for a plain v5 stickman)');
  } else {
    for (const c of def.capabilities as string[]) {
      if (!TOKEN_RE.test(c)) { at(`capability '${c}' is not a 'base' or 'base:variant' token`); continue; }
      if (!CAPABILITY_BASES.has(capBase(c))) { at(`capability '${c}': base '${capBase(c)}' is not in the capability vocabulary (${[...CAPABILITY_BASES].join(', ')})`); continue; }
      caps.push(c);
    }
  }

  // ---- rig integrity ----
  let rig: RigDef = DEFAULT_RIG;
  if (def.rig !== undefined) {
    if (!isObj(def.rig)) {
      at('rig must be a RigDef object (or absent for DEFAULT_RIG)');
    } else {
      rig = def.rig as unknown as RigDef;
      validateRig(def.rig, at);
    }
  }

  // ---- capability ↔ rig coherence (against the effective rig) ----
  const appKinds = new Set<string>((rig.appendages ?? []).map((a) => a.kind));
  for (const c of caps) {
    const b = capBase(c);
    if (APPENDAGE_CAP_BASES.includes(b) && !appKinds.has(b)) {
      at(`capability '${c}' has no target: the effective rig declares no '${b}' appendage`);
    }
    if (b === 'flight' && !appKinds.has('wing')) {
      at(`capability '${c}' has no target: 'flight' requires a 'wing' appendage in the rig`);
    }
  }
  for (const a of rig.appendages ?? []) {
    if (a.kind !== 'custom' && !caps.some((c) => capBase(c) === a.kind)) {
      at(`rig appendage '${a.id}' (kind '${a.kind}') is not claimed by any capability — discovery cannot see unclaimed abilities; add '${a.kind}' to capabilities`);
    }
  }
  return p;
}

function validateRig(rig: Record<string, unknown>, at: (s: string) => void): void {
  if (typeof rig.id !== 'string' || rig.id.length === 0) at('rig.id must be a non-empty string');
  const props = rig.proportions;
  if (!isObj(props)) {
    at('rig.proportions must be an object');
  } else {
    for (const k of ['upperArm', 'foreArm', 'thigh', 'shin', 'torso'] as const) {
      if (!(isNum(props[k]) && (props[k] as number) > 0)) at(`rig.proportions.${k} must be a number > 0`);
    }
    if (!(isNum(props.neck) && (props.neck as number) >= 0)) at('rig.proportions.neck must be a number >= 0');
  }
  const joints = rig.joints;
  const jointIds = new Set<string>();
  if (!Array.isArray(joints) || joints.length === 0) {
    at('rig.joints must be a non-empty array');
  } else {
    for (const j of joints) {
      if (!isObj(j) || typeof j.id !== 'string') { at('every rig joint needs a string id'); continue; }
      if (jointIds.has(j.id)) at(`rig joint id '${j.id}' is duplicated`);
      jointIds.add(j.id);
      if (!(isNum(j.len) && (j.len as number) >= 0)) at(`joint '${j.id}': len must be a number >= 0`);
      if (!isNum(j.minDeg) || !isNum(j.maxDeg) || !isNum(j.restDeg)) at(`joint '${j.id}': minDeg/maxDeg/restDeg must be numbers`);
      else if ((j.minDeg as number) > (j.maxDeg as number)) at(`joint '${j.id}': minDeg > maxDeg`);
      else if ((j.restDeg as number) < (j.minDeg as number) || (j.restDeg as number) > (j.maxDeg as number)) at(`joint '${j.id}': restDeg lies outside [minDeg, maxDeg]`);
      if (j.anchor !== undefined && !(isObj(j.anchor) && isNum(j.anchor.dx) && isNum(j.anchor.dy))) at(`joint '${j.id}': anchor must be { dx, dy } numbers`);
    }
    // parent refs resolve, never self-parent, and every chain terminates
    const byId = new Map<string, Record<string, unknown>>();
    for (const j of joints) if (isObj(j) && typeof j.id === 'string') byId.set(j.id, j);
    for (const j of joints) {
      if (!isObj(j) || typeof j.id !== 'string' || j.parent === undefined) continue;
      if (typeof j.parent !== 'string' || !byId.has(j.parent)) { at(`joint '${j.id}': parent ${JSON.stringify(j.parent)} is not a joint in this rig (bad rig ref)`); continue; }
      if (j.parent === j.id) { at(`joint '${j.id}': a joint cannot be its own parent`); continue; }
      const seen = new Set<string>([j.id]);
      let cur = byId.get(j.id);
      while (cur && typeof cur.parent === 'string') {
        if (seen.has(cur.parent)) { at(`joint '${j.id}': parent chain cycles at '${cur.parent}'`); break; }
        seen.add(cur.parent);
        cur = byId.get(cur.parent);
      }
    }
  }
  const apps = rig.appendages;
  if (apps !== undefined) {
    if (!Array.isArray(apps)) {
      at('rig.appendages must be an array');
    } else {
      const appIds = new Set<string>();
      for (const a of apps) {
        if (!isObj(a) || typeof a.id !== 'string') { at('every rig appendage needs a string id'); continue; }
        if (appIds.has(a.id)) at(`rig appendage id '${a.id}' is duplicated`);
        appIds.add(a.id);
        if (!APPENDAGE_KINDS.has(a.kind as string)) at(`appendage '${a.id}': kind ${JSON.stringify(a.kind)} is not one of ${[...APPENDAGE_KINDS].join(', ')}`);
        if (typeof a.attach !== 'string' || !jointIds.has(a.attach)) at(`appendage '${a.id}': attach ${JSON.stringify(a.attach)} is not a joint in this rig (missing target)`);
        if (!(Number.isInteger(a.segments) && (a.segments as number) >= 1)) at(`appendage '${a.id}': segments must be an integer >= 1`);
        if (!(isNum(a.segLen) && (a.segLen as number) > 0)) at(`appendage '${a.id}': segLen must be a number > 0`);
        if (!isNum(a.stiffness) || !isNum(a.damping)) at(`appendage '${a.id}': stiffness/damping must be numbers`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// the registry

/** The character registry: def id -> the frozen, validated def. */
export const CHARACTERS = new Map<string, CharacterDef>();

/**
 * defineCharacter(def) — validate and register a CharacterDef. The registry
 * stores a DEEP-FROZEN CLONE: later mutation of the caller's object cannot
 * restyle a registered character, and the stored def itself is immutable.
 * Re-defining the same id with data-equal content is idempotent (returns
 * the stored def); re-defining it with DIFFERENT data throws — take a
 * variant under a new id instead (see variantOf).
 */
/**
 * resolveDefBuild(def) — the defineCharacter-time build resolution
 * (v7 P3): the def's `build` — or, as sugar, the 'kid' build selected by
 * a `look.kid` def that states no build — is resolved into the stored
 * def's `rig` proportions via rig.ts resolveBuildRig (ratios applied to
 * DEFAULT_RIG's proportions; the def's own rig supplies id, joints and
 * appendages). The stored def records the build it was resolved from.
 * A def with neither a build nor the kid flag is returned untouched, so
 * the shipped adult/Finn defs store byte-identically to before. Because
 * resolution always derives from DEFAULT_RIG, resolving an
 * already-resolved def reproduces it exactly (idempotent).
 */
function resolveDefBuild(def: CharacterDef): CharacterDef {
  const spec: BuildSpec | undefined = def.build ?? (def.look?.kid ? 'kid' : undefined);
  if (spec === undefined) return def;
  const template = def.rig ?? rigFromDefault(DEFAULT_RIG.id, []);
  return { ...def, build: spec, rig: resolveBuildRig(template, spec) };
}

export function defineCharacter(def: CharacterDef): CharacterDef {
  const problems = validateCharacterDef(def);
  if (problems.length) throw new CharacterDefError(problems);
  const frozen = deepFreeze(cloneData(resolveDefBuild(def)));
  const existing = CHARACTERS.get(def.id);
  if (existing) {
    if (canonical(existing) === canonical(frozen)) return existing;
    const fields = (Object.keys(frozen) as Array<keyof CharacterDef>)
      .filter((k) => canonical(existing[k]) !== canonical(frozen[k]));
    throw new CharacterDefError([
      `character "${def.id}" is already defined with different data — differing fields: ${fields.join(', ')}; identity is immutable, register a variant under a new id (variantOf)`,
    ]);
  }
  CHARACTERS.set(def.id, frozen);
  return frozen;
}

/** The stored (frozen) def for `id`, or undefined. */
export function getCharacter(id: string): CharacterDef | undefined {
  return CHARACTERS.get(id);
}

export function hasCharacter(id: string): boolean {
  return CHARACTERS.has(id);
}

/** Every registered def, in registration order. */
export function listCharacters(): CharacterDef[] {
  return [...CHARACTERS.values()];
}

function mustGet(id: string): CharacterDef {
  const def = CHARACTERS.get(id);
  if (!def) throw new Error(`characters: unknown character "${id}" — defineCharacter() it first (registered: ${[...CHARACTERS.keys()].join(', ')})`);
  return def;
}

/** Read-side resolution for queries/variants: a string looks the registry
 *  up; a def object is read as-is (queries never register as a side effect). */
function readDef(idOrDef: string | CharacterDef): CharacterDef {
  return typeof idOrDef === 'string' ? mustGet(idOrDef) : idOrDef;
}

// ---------------------------------------------------------------------------
// capability queries (discovery / recipe checks)

/** The def's capability tokens, verbatim (e.g. ['ears:fox', 'tail']). */
export function capabilitiesOf(idOrDef: string | CharacterDef): string[] {
  return [...readDef(idOrDef).capabilities];
}

/**
 * hasCapability(def, query) — query semantics: a bare base ('ears') matches
 * any token with that base ('ears', 'ears:fox'); a variant query
 * ('ears:fox') matches only that exact token (a character with generic ears
 * does not satisfy a call for fox ears).
 */
export function hasCapability(idOrDef: string | CharacterDef, query: string): boolean {
  const tokens = readDef(idOrDef).capabilities;
  if (tokens.includes(query)) return true;
  if (!query.includes(':')) return tokens.some((t) => capBase(t) === query);
  return false;
}

/** Every registered character providing `query` (same matching as hasCapability). */
export function charactersWith(query: string): CharacterDef[] {
  return listCharacters().filter((d) => hasCapability(d, query));
}

// ---------------------------------------------------------------------------
// instantiation — CharacterDef data -> the existing cast system

export interface CharacterInstance {
  /** the frozen registered def this instance was built from */
  def: CharacterDef;
  /** the exact look the Toon was built from — castLook(def.id) with the
   *  rig's appendage fields derived in (appendageLook; identity-audited
   *  by lookSignature continuity, which excludes appendage fields) */
  look: ToonLook;
  toon: Toon;
}

export interface InstantiateOptions {
  /** Per-set Toon options (envMatch, castShadow, perspective, ...) exactly
   *  as a v5 project passes them to `new Toon(castLook(name), opts)`.
   *  `height` is NOT taken from here — it always comes from the def. */
  toon?: Omit<ToonOptions, 'height'>;
  /** Test/dry-run seam: replaces `new Toon(look, opts)`. Production code
   *  never passes this — it exists so unit tests and tooling can verify
   *  WHAT the registry would build (look + height) without a DOM. */
  makeToon?: (look: ToonLook, opts: ToonOptions) => Toon;
}

/**
 * instantiate(idOrDef) — the CharacterDef invariant made executable:
 *   registerCast(def.id, def.look)  →  new Toon(castLook(def.id), { height: def.heightM })
 * A def OBJECT is defined (validated + registered) first; a string id must
 * already be registered. Each set/scene calls this for its own copy of the
 * character, exactly as v5 projects call `new Toon(castLook(name))` per set —
 * identity is one def, instances are many.
 */
/**
 * appendageLook(def) — the look fields a def's RIG appendages imply
 * (Agent 07 seam b): the rig DECLARES appendages (core/rig.ts
 * AppendageDef) but the painter reads the LOOK, so this is the bridge
 * that makes instantiate('finn_fox') actually grow ears and a tail.
 * Derived fields only FILL gaps — a field the authored look sets
 * explicitly (including `tail: false`) always wins. Tail segment lengths
 * scale the spike's proven [54, 50, 44] pattern to the def's segLen
 * (pattern reference 50: FINN_RIG's value, which reproduces the spike
 * geometry exactly); wing segment lengths do the same for the wing
 * pattern [58, 46, 34, …] (reference 58: BIRD_RIG's value). Appendage fields are NOT in cast.ts's
 * lookSignature, so deriving them cannot trip the continuity gate.
 */
export function appendageLook(def: CharacterDef): Partial<ToonLook> {
  const out: Partial<ToonLook> = {};
  for (const a of def.rig?.appendages ?? []) {
    if (a.kind === 'ears' && out.ears === undefined) out.ears = 'fox';
    else if (a.kind === 'tail' && out.tail === undefined) {
      out.tail = true;
      if (a.palette) out.tailCol = a.palette;
      const k = a.segLen / 50;
      out.tailLens = [54, 50, 44].map((v) => Math.round(v * k * 10) / 10);
    }
    else if (a.kind === 'wing' && out.wing === undefined) {
      out.wing = true;
      if (a.palette) out.wingCol = a.palette;
      // Wing segment lengths scale the BIRD_RIG pattern [58, 46, 34, …]
      // (−12/segment, floor 24) to the def's segLen (pattern reference 58:
      // BIRD_RIG's value, which reproduces the pattern exactly), one entry
      // per DECLARED segment — the v7 P3 wing channel's painter consumes
      // wingLens + the wingSegs channel the evaluator fills at the def's
      // own segment count.
      const k = a.segLen / 58;
      out.wingLens = Array.from({ length: Math.max(1, a.segments) }, (_, i) => Math.round(Math.max(24, 58 - 12 * i) * k * 10) / 10);
    }
    else if (a.kind === 'hair' && out.hair === undefined) out.hair = true;
    else if (a.kind === 'scarf' && out.scarf === undefined) out.scarf = true;
  }
  return out;
}

export function instantiate(idOrDef: string | CharacterDef, opts: InstantiateOptions = {}): CharacterInstance {
  const def = typeof idOrDef === 'string' ? mustGet(idOrDef) : defineCharacter(idOrDef);
  const derived = appendageLook(def);
  registerCast(def.id, { ...derived, ...def.look });
  const look: ToonLook = { ...derived, ...castLook(def.id) };
  const make = opts.makeToon ?? ((l: ToonLook, o: ToonOptions) => new Toon(l, o));
  const toon = make(look, { ...(opts.toon ?? {}), height: def.heightM });
  return { def, look, toon };
}

// ---------------------------------------------------------------------------
// variants — age/scale as def transforms, identity immutable

export interface VariantSpec {
  /** the variant's own id (required — a variant is a new registry entry) */
  id: string;
  name?: string;
  /** scale/age lever #1: overall height in metres */
  heightM?: number;
  /** scale/age lever #2 (v7 P3): the variant's body build — a named build
   *  or a custom length-ratio set, resolved into the variant's rig
   *  proportions (rig.ts resolveBuildRig). An out-of-envelope or
   *  otherwise invalid build throws BuildError, and the variant still
   *  passes the lookSignature identity check below: a build changes the
   *  rig's segment lengths, never the signed look — in particular it
   *  never flips `look.kid`, which is an identity field. */
  build?: BuildSpec;
  /** surface-only look overrides: any field cast.ts lookSignature EXCLUDES
   *  (shade, patCol2, hairCol, mustacheCol, dots, stamps). Setting an
   *  identity field to a DIFFERENT value throws; to its current value is a
   *  no-op. (Age itself is posture — LOOK_PRESETS elder + POSES.elderStoop
   *  at the shot level — never a new face; channel identity rule.) */
  look?: Partial<ToonLook>;
  since?: string;
}

/**
 * variantOf(base, spec) → a NEW validated CharacterDef (NOT registered —
 * pass it to defineCharacter to adopt it). capabilities and preset are
 * carried over untouched, and the rig too unless spec.build re-proportions
 * it: a variant is the same character at another age or scale, so it keeps
 * its abilities and skeleton. Identity preservation is
 * judged by cast.ts's own lookSignature: if the merged look's signature
 * differs from the base's, the differing identity fields are named and the
 * transform throws.
 */
export function variantOf(base: string | CharacterDef, spec: VariantSpec): CharacterDef {
  const b = readDef(base);
  const look: ToonLook = { ...cloneData(b.look), ...(spec.look ? cloneData(spec.look) : {}) };
  if (lookSignature(look) !== lookSignature(b.look)) {
    const norm = (l: ToonLook, k: (typeof IDENTITY_FIELDS)[number]): unknown => {
      const v = (l as Record<string, unknown>)[k];
      if (k === 'kid') return Boolean(v);
      if (k === 'extra') return [...((v as string[] | undefined) ?? [])].sort();
      // v7 P3 (Seat 2): judge contour/outline by their RESOLVED canonical
      // forms, exactly as lookSignature does — { seed: 3 } and
      // { seed: 3, egg: 0 } are the same identity and must not be named.
      if (k === 'headContour') return v ? resolveHeadContour(v as HeadContour) : null;
      if (k === 'outline') {
        if (!v) return null;
        const r = resolveOutlineWidths(v as PartialOutlineWidths);
        return JSON.stringify(r) === JSON.stringify(OUTLINE_WIDTHS) ? null : r;
      }
      return v ?? null;
    };
    const fields = IDENTITY_FIELDS.filter((k) => JSON.stringify(norm(look, k)) !== JSON.stringify(norm(b.look, k)));
    throw new CharacterDefError([
      `variant "${spec.id}" of "${b.id}" changes identity fields: ${fields.join(', ')} — variants may change height and surface fields only (identity is who the character IS; see cast.ts lookSignature)`,
    ]);
  }
  const def = cloneData(b);
  def.id = spec.id;
  if (spec.name !== undefined) def.name = spec.name;
  if (spec.heightM !== undefined) def.heightM = spec.heightM;
  if (spec.build !== undefined) {
    const bp = buildProblems(spec.build);
    if (bp.length) throw new BuildError(bp);
    def.build = spec.build;
    def.rig = resolveBuildRig(def.rig ?? rigFromDefault(DEFAULT_RIG.id, []), spec.build);
  }
  if (spec.since !== undefined) def.since = spec.since;
  def.look = look;
  const problems = validateCharacterDef(def);
  if (problems.length) throw new CharacterDefError(problems);
  return def;
}

// ---------------------------------------------------------------------------
// the shipped catalog — authored CharacterDefs, as data (Phase 1 ruling F1:
// Finn is a stickman whose fox identity is ear/tail appendages + palette +
// name; the bird is the same system at small scale with a wing).

function rigFromDefault(id: string, appendages: AppendageDef[]): RigDef {
  return {
    id,
    proportions: { ...DEFAULT_RIG.proportions },
    joints: DEFAULT_RIG.joints.map((j) => ({ ...j, ...(j.anchor ? { anchor: { ...j.anchor } } : {}) })),
    appendages,
  };
}

/** Finn's rig: DEFAULT_RIG + the fox appendages. segLen values follow the
 *  Phase 1 spike's drawn geometry (tail segments 54/50/44 ≈ 50; ear
 *  triangles ≈ 52 tall against the 138-radius head). stiffness/damping are
 *  CONTRACT SURFACE only — Agent 14 fixes their mapping to motion.ts's
 *  (freq, decay) springs in core/secondary.ts; treat these as provisional. */
export const FINN_RIG: RigDef = rigFromDefault('finn_fox', [
  { id: 'ears', kind: 'ears', attach: 'head', segments: 1, segLen: 52, stiffness: 0.7, damping: 0.4, palette: '#FBF3E4' },
  { id: 'tail', kind: 'tail', attach: 'torso', segments: 3, segLen: 50, stiffness: 0.45, damping: 0.3, palette: '#DE7A35' },
]);

/** The bird's rig: DEFAULT_RIG proportions (the Toon plane scales by
 *  heightM — proportions are figure-local) + one wing on the torso. */
export const BIRD_RIG: RigDef = rigFromDefault('pip_bird', [
  { id: 'wing', kind: 'wing', attach: 'torso', segments: 2, segLen: 58, stiffness: 0.6, damping: 0.35, palette: '#7FB6D9' },
]);

/** A generic adult: the v5 default character, as data. */
export const ADULT_DEF: CharacterDef = {
  id: 'adult',
  name: 'Generic Adult',
  look: {},
  preset: 'adult',
  heightM: 1.75,
  capabilities: [],
  since: '6.0',
};

/** A generic kid: LOOK_PRESETS.kid as data (kid proportions + 1.35 m). */
export const KID_DEF: CharacterDef = {
  id: 'kid',
  name: 'Generic Kid',
  look: { kid: true },
  preset: 'kid',
  heightM: 1.35,
  capabilities: [],
  since: '6.0',
};

/** FINN THE FOX — the v6 DoD protagonist. Palette is the Phase 1 spike's
 *  proven pair (body #DE7A35, cream head #FBF3E4, spike-fox/src/shots.ts). */
export const FINN_DEF: CharacterDef = {
  id: 'finn_fox',
  name: 'Finn the Fox',
  look: { body: '#DE7A35', head: '#FBF3E4' },
  capabilities: ['ears:fox', 'tail'],
  rig: FINN_RIG,
  since: '6.0',
};

/** PIP THE BIRD — Finn's DoD companion: the spike's bird (sky-blue body,
 *  cream head, kid proportions) at 0.5 m, with the wing that 'flight' needs. */
export const BIRD_DEF: CharacterDef = {
  id: 'pip_bird',
  name: 'Pip the Bird',
  look: { body: '#7FB6D9', head: '#FDF6E3', kid: true },
  heightM: 0.5,
  capabilities: ['wing', 'flight'],
  rig: BIRD_RIG,
  since: '6.0',
};

/** The shipped catalog, in registration order. Registered at module load
 *  THROUGH defineCharacter — a built-in that fails validation breaks the
 *  import loudly instead of shipping bad data quietly. */
export const CHARACTER_DEFS: CharacterDef[] = [ADULT_DEF, KID_DEF, FINN_DEF, BIRD_DEF];
for (const def of CHARACTER_DEFS) defineCharacter(def);
