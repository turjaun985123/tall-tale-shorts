// character.ts — the v6 CharacterDef contract (Phase 1, Agents 06+03): TYPES ONLY.
//
// Fixes p0-01 W6: in v5 a character is a ToonLook literal inside one project's
// shots.ts, registered at runtime into core/cast.ts — identity cannot travel
// between projects as data, which the v6 DoD (Finn the Fox as a reusable
// identity) requires. This file freezes the field names (p0-01 §4.1 draft);
// the data + the characters.ts registry module are Phase 2 (Agent 06).
//
// FIELD-NAME COORDINATION (Phase 1): seat P1-A's
// library/schemas/character.schema.json landed DURING this seat and was
// diffed against this file property by property (findings6/p1-B.md §11).
// CharacterDef field names agree exactly. Two outcomes of that diff are
// recorded in this file: `palette` was REMOVED (the schema is
// additionalProperties:false and palette is derivable from `look`), and the
// schema EMBEDS RigDef for `rig` (see that field's note). The remaining
// cross-seat deltas live on the rig side (core/rig.ts: JointDef.anchor and
// the 'wing' appendage kind are pending schema amendments by P1-A/03).
//
// INVARIANT (p0-01 §4.1): `new Toon(def.look, { height: def.heightM })` +
// `registerCast(def.id, def.look)` reproduces the character in any project,
// and cast.ts lookSignature continuity keeps working because `look` is the
// untouched ToonLook type — identity still lives there, nowhere else.

import type { ToonLook } from './toon';
import type { RigDef, BuildSpec } from './rig';

/** The documented capability vocabulary for CharacterDef.capabilities.
 *  The field itself stays `string[]` (p0-01 §4.1) so projects can coin
 *  tokens before the catalog ratifies them; discovery (Agent 04) and recipe
 *  capability checks (`if: 'has:tail'`, p0-01 §4.5) match on these strings.
 *  Per P1-A's schema, a token is a vocabulary BASE optionally carrying a
 *  ':variant' suffix ('ears:fox' is p0-01's own example); bases are
 *  validated against the capability vocabulary in library/LIBRARY.md.
 *  Ratified bases so far: 'tail' and 'ears' (rig appendages, core/rig.ts),
 *  'flight' (pairs with a 'wing' appendage), 'quadruped-stance' (p0-01),
 *  'speech' (a talkTrack-driven talker), 'swimming'. A capability claims a
 *  RIG/ENGINE ability, never a story role. */
export type CharacterCapability =
  | 'tail'
  | 'ears'
  | 'flight'
  | 'quadruped-stance'
  | 'speech'
  | 'swimming';

export interface CharacterDef {
  /** stable, library-unique id: 'finn'. Also the registerCast key. */
  id: string;
  /** display name: 'Finn the Fox'. Not required to contain the species —
   *  species/identity read comes from look + appendages (conflict F1:
   *  a fox is a stickman with ear/tail appendages, palette and name). */
  name: string;
  /** the identity, as the existing ToonLook type (toon.ts:59). If `preset`
   *  named a base, this look holds the preset's fields WITH the character's
   *  overrides already applied — consumers never re-resolve the preset. */
  look: ToonLook;
  /** LOOK_PRESETS key (core/looks.ts) this character was based on, if any:
   *  provenance/documentation only — `look` above wins, always. */
  preset?: string;
  /** character height in metres (Toon constructor's `height`, default
   *  1.75 — toon.ts:558). Preset heights today: kid 1.35, adult 1.75,
   *  tall 1.95, elder 1.68, stocky 1.66 (looks.ts LOOK_PRESETS). */
  heightM?: number;
  /** the character's body build (v7 P3): a named build ('adult' | 'kid' |
   *  'elder' | 'tall' | 'stout') or a custom { head, torso, legs } ratio
   *  set — segment LENGTH ratios along the body axis only (core/rig.ts
   *  BUILDS / BUILD_ENVELOPE; any other field is rejected). Resolved into
   *  `rig` proportions by defineCharacter (characters.ts); when `build`
   *  is present the rig's proportions come from the build, and the rig
   *  supplies the joint graph + appendages. Absent = no build resolution
   *  — EXCEPT that a look with `kid: true` and no build selects the 'kid'
   *  build as sugar, so an existing kid def's resolved rig carries the
   *  leg lengths the sit/kneel solvers have always used for it. */
  build?: BuildSpec;
  /** the character's rig; absent = DEFAULT_RIG (core/rig.ts).
   *  SERIALIZATION: P1-A's character.schema.json EMBEDS the full RigDef
   *  object for this field ($ref), matching this type as written. */
  rig?: RigDef;
  /** capability tokens (see CharacterCapability); [] = a plain v5 stickman. */
  capabilities: string[];
  /** NOTE — no `palette` field: a character's colours ARE look's colour
   *  fields (body/head/shade/hatCol/band/neckCol/patCol/patCol2/hairCol/
   *  mustacheCol). An earlier draft of this contract carried a separate
   *  palette summary; it was removed in the P1-A coordination diff —
   *  P1-A's schema is additionalProperties:false, and a stored summary
   *  would be a second source of truth for data `look` already holds
   *  (the D8 failure mode). Discovery projects colours FROM look. */
  /** skill version that added the character: '6.0'. */
  since: string;
}
