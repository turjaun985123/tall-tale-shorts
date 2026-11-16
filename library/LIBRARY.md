# THE SKILL LIBRARY — conventions

The library is the skill's built-in catalog: every reusable set, atmosphere,
pose, mood, prop, sound and tool, registered once in a machine-readable index
and documented in area docs a fresh agent can work from without reading engine
source. It exists so the next person never has to rediscover what the kit
already contains (the v5 audit found beginners inventing from raw three.js
what the skill already shipped).

## Layout

- `library/index.json` — the machine catalog (the doctor/QA contract).
- `library/LIBRARY.md` — this file: the format rules.
- `library/schemas/` — JSON Schema (draft-07) contracts for the v6 data
  formats: `library-item.schema.json` (one index entry, schema v2 below),
  `character.schema.json` (CharacterDef), `clip.schema.json` (ClipDef +
  tracks), `recipe.schema.json` (RecipeDef + steps). These are the Phase 1
  shared contracts: code and catalog entries that claim these shapes are
  validated against them.
- Area docs: `story.md` (writing), `worlds.md` (sets, sky, 3D props,
  atmospheres), `acting.md` (poses, moods, look presets, motion tracks),
  `cameras.md` (shots + transitions), `captions.md` (the caption
  contract), `publishing.md` (title / cover / description),
  `analytics.md` (post-publish template), `qa-gates.md` (the pre-release
  gate sequence).
- `library/previews/` — preview images, always named **`<kind>-<id>.jpg`**
  (the exact name `capture castsheet` writes; there is no other convention).
  A preview is REQUIRED for every **visual** kind — `set`, `atmosphere`,
  `pose`, `mood`, `look`, `held`, `prop3d`, `shot`, `motion`, `hat`,
  `neck`, `extra` — and is always
  an engine render (a castsheet frame, or a starring frame from a probe /
  test film), never generated art. **Non-visual kinds are EXEMPT:** `sfx`,
  `music` and `tool` items have no picture to show — their `preview` field
  still names the conventional path, but no file is owed and the check
  reports them as exempt, not pending. A visual item whose preview has not
  been rendered yet is PENDING: `library_check.py` lists it by name in the
  census (rendered / exempt / pending) — pending is a reported state,
  never a silent pass.

## index.json — schema (v1)

(The entry shape below is unchanged in v2 — the file's `"version"` is now
2 and v2 adds optional fields; see the next section.)

```json
{ "version": 1,
  "items": [
    { "id": "mainStreet", "kind": "set", "name": "Main Street",
      "snippet": "const ST = mainStreet(E, {});",
      "captionSafe": "Flat acting area at y 0 around the origin; ...",
      "preview": "library/previews/set-mainStreet.jpg",
      "optIn": false, "since": "4.0",
      "file": "template/src/core/world.ts", "call": "mainStreet(E, opts)" }
  ] }
```

Required fields — **every entry carries all 8**, plus `file` and `call`:

| field | meaning |
|---|---|
| `id` | the exact code name (export, record key, PROPS key, cue name or tool stem). The check greps for it — invent nothing. Ids are unique **within a kind** (the held prop `stamp` and the sfx cue `stamp` are different items in different files; the kind disambiguates). |
| `kind` | `set` · `atmosphere` · `pose` · `mood` · `held` · `prop3d` · `sfx` · `music` · `tool` · `shot` · `look` · `motion` · `clip` · `character` · `recipe` · `doc` · `example` · `hat` · `neck` · `extra` |
| `name` | human display name |
| `snippet` | a copy-pasteable usage line, in the idiom the template itself uses |
| `captionSafe` | what this item means for the caption zone (y 1340–1550) and caption legibility — the honest constraint, not marketing |
| `preview` | path under `library/previews/`, always `<kind>-<id>.jpg`; a real file for visual kinds (see Layout), a conventional name only for the exempt kinds (`sfx`/`music`/`tool`) |
| `optIn` | `true` = an extra you switch on deliberately (advisory v5 tools); `false` = standard kit, used by name |
| `since` | skill version that first shipped the item. The catalog's record starts at the v4.0 baseline: items present in v4.0 are marked `4.0` even when they predate it; v5 additions are `5.0` |
| `file` | where the item lives (the check verifies `id` exists there) |
| `call` | the signature / invocation shape |

Kind conventions: `held` = canvas hand props (`PROPS` in toon.ts, drawn at the
grip, bound by the 200-unit prop-reach contract); `prop3d` = three.js builders
(props.ts, placed in the scene, handed to a character only via `attach3D`);
`pose` entries spread into `p.set({ ...POSES.x })`; `mood` entries are
`drawFace` expressions set via `p.set({ mood: 'x' })`; `shot` entries are the
named camera helpers in `core/shots.ts` (the check greps for the exported
function); `look` entries are `LOOK_PRESETS` keys in `core/looks.ts`; `motion`
entries are the acting-track helpers in `core/motion.ts`.

**Reach, measured:** the 21 v5 held props were measured from the draw code at
build time — all ≤ 190 units, inside the 200-unit guarantee; `shovel` is the
tightest at 186 (re-measure it if its drawing is ever redrawn). **Not yet
recorded:** per-prop measured `reach` for the 15 legacy held props — reach
must be measured, never guessed. Two known exceptions are already flagged in
their `captionSafe` text: `sign` (~250 units, outside the guarantee) and
`parcels` (~220 units).

## index.json — schema (v2)

The catalog file is now `"version": 2`. **The v1 → v2 conversion of the file
is exactly that version bump** — no entry rewrites, no id changes, no preview
renames. All v1 fields stay required and unchanged; v2 adds **optional**
fields that carry the metadata discovery, composition and the clip era need
(parameters, capabilities, dependencies, time semantics). The full machine
contract is `library/schemas/library-item.schema.json`.

**Migration rule:** a v2 catalog whose legacy entries carry **zero** v2
fields is valid. Requirements phase in by the item's own `since`:

- Items with `since` < "6.0": every v2 field is optional. `library_check.py`
  *reports* v2-field coverage as a census line; it never fails a legacy item
  for missing optional fields.
- Items with `since` ≥ "6.0": `category` and `timing` are **required**, and
  `params` is required whenever the item's signature has parameters.
- Whenever a v2 field **is** present, it is validated: enums are closed,
  references must resolve, invented parameters fail (see The check).

| field | type | required for since ≥ 6.0 | meaning |
|---|---|---|---|
| `category` | string (enum) | **yes** | the v6 logical taxonomy, as data: `character` · `rig` · `pose` · `clip` · `locomotion` · `transition` · `gesture` · `acting` · `facial` · `secondary` · `env-animation` · `prop` · `interaction` · `camera` · `lighting` · `atmosphere` · `set` · `sfx` · `music` · `recipe` · `tool` · `body-mechanics` · `action` · `movement` · `physics` · `dialogue` · `audio` · `qa` (the last seven added at v6 integration: the shelves the Phase 2–4 seats actually filed under, plus Agent 27's `qa`). `kind` stays the machine key the existence check greps by; `category` is discovery's axis — the two are deliberately separate |
| `tags` | string[] | no | semantic tags / synonyms for discovery (free-form in v2; a controlled vocabulary is later work) |
| `params` | object[] | **yes, if the signature has parameters** | one object per real parameter: `{name, type, default, unit?, range?, desc?}` with `type` ∈ `number` · `string` · `boolean` · `enum` · `vec3` · `object`. `name` must literally appear in the item's `call` string, in the signature of `id` (or of the call head) in `file`, in the Params interface that signature references (including its `extends` base), or in the item's own def literal (`params: {...}` records included) — an invented parameter fails the check |
| `rigs` | string[] | no | rig registry tokens this item works on (registry below) |
| `requires` | string[] | no | capability tokens the item needs (vocabulary below); a token is a vocabulary base, optionally with a `:variant` suffix (`ears:fox`) |
| `provides` | string[] | no | capability tokens this item gives its user (a character provides its appendages; a set provides its staging) — same vocabulary as `requires` |
| `depends` | string[] | no | hard dependencies, each a `"kind:id"` ref to another catalog item. Must resolve; self-dependency fails; the depends graph must be acyclic |
| `composesWith` | string[] | no | `"kind:id"` refs this item is designed to compose with. Must resolve (cycles are allowed — composition is mutual) |
| `timing` | object | **yes** | `{mode, seconds, loop}` — `mode` ∈ `state` (a held state; duration is the shot's choice) · `track` (a function of t) · `oneshot` (fixed-length behaviour) · `loop` (repeats). `seconds` = the fixed duration when the item has one, else `null`. `loop: true` requires mode `loop` or `track` |
| `rootMotion` | string (enum) | no | who supplies root displacement: `none` · `inplace` (cyclic in place; shot code moves the root) · `external` (the item generates root motion). Poses/moods/looks — static bundles — may not claim `external` |
| `transitions` | string[] | no | how other animation may join this item: subset of `cut` · `blend`. Poses must include `cut` when the field is present |
| `previewSheet` | path | no | keyframe contact-sheet preview for animated items (start / anticipation / action / contact / follow-through / final) — a real render, recorded only when the file exists. **Convention + FROZEN sheet denominator (183 sheet-owed items, v7 P2): `docs/PREVIEW-CONVENTION.md`; per-item state: `library/preview-manifest.json`** |
| `previewClip` | path | no | animated preview — a real video-mode render of the item, never placeholder art; recorded only when the file exists |
| `tests` | string[] | no | test references covering this item; each must resolve to an existing file/directory in the skill. **Never backfill plausible-looking refs** — an item gains a ref only when a test really covers it |
| `deprecated` | string \| null | no | `"<version> — use <kind:id>"`, e.g. `"6.0 — use motion:walkCycle"`; the named replacement must exist in the catalog |
| `optInSwitch` | string | no | the exact enabling switch/field, verbatim (e.g. `"mood: 'puzzled'"`) — the informative string form the in-code metadata carries, companion to the boolean `optIn` |

**Kind-level defaults** (a legacy item's *effective* metadata while its entry
carries no v2 fields): `rigs` = `["toon"]` for every current kind;
`rootMotion` = `none` for every current kind (no v5 item generates root
motion — shot code places the character); `timing.mode` by kind — `state`
for pose · mood · look · held · set · atmosphere · prop3d · shot · tool,
`track` for motion, `oneshot` for sfx, `loop` for music; `transitions` =
`["cut"]` for pose · mood · look, `["cut", "blend"]` for motion (keyframe
tracks blend by construction), unspecified (cut) otherwise.

**Capability vocabulary** (for `requires` / `provides`; extend only by
amending this list and the checker together): `grip` (a hand that can hold)
· `ground-plane` (flat acting ground) · `stage-3d` (a 3D set) ·
`words-timing` (needs word timings / `Wd()`) · `second-character` (needs a
partner character) · `sky-staging` (openSky falling staging) · `tail` ·
`ears` · `hair` · `scarf` · `wing` · `flight` (appendage family; use
`:variant` suffixes, e.g. `ears:fox`) · `legs` (a legged gait; variants
`legs:walk`, `legs:run`) · `standing` · `lying-state` · `side-lying-state`
(body states) · `stage` · `seat` · `water` · `crossing` (staging facts) ·
`wind` · `gust` · `waterLevel` · `wavePhase` · `cloudDrift` · `lightFlicker`
· `sunAngle` · `sunElev` · `rainAmt` · `snowAmt` (the env-anim channels
`envStateAt` provides) · `capture` · `qa` · `teaching` (tooling
capabilities). The channel/state/tooling tokens were added at v6
integration — they are the tokens the Phase 2–4 items genuinely
provide/require; the merge ledger records the extension.

**Rig registry** (for `rigs`): `toon` (the standard character rig) plus the
look-proportion variants `toon:kid` · `toon:adult` · `toon:tall` ·
`toon:elder` · `toon:stocky`. New rig tokens are registered here when real
rigs land.

**New kinds** are added to the checker's kind set only when the owning
agent's code lands — the checker's existence idiom for the kind ships in
the same patch. At v6 integration five kinds landed this way: `clip`
(exported function, exported record key, `id: '<id>'` def literal, or an
exported call head), `character` (a CharacterDef literal: `id: '<id>'` in
`core/characters.ts`), `recipe` (the clip idioms, plus Python record keys
in `RECIPES`), `doc` and `example` (the named file exists and is
non-empty — the file IS the item). `doc`/`recipe`/`example` are non-visual
and join the exempt preview set. At v7 P2 three more kinds landed the
same way: `hat`, `neck`, `extra` (existence = the `HatKind` / `NeckKind`
unions and the `EXTRAS` list in `core/toon.ts`; they are visual kinds —
identity fields drawn on the figure — and owe previews). Still unadded
(no catalog kind yet): `rig`, `transition`, `secondary`.

**One metadata system (v7 P2):** this index is the SINGLE source of
truth for catalog metadata. The former in-code meta rows (a separate
type with dotted ids, string `optIn` and its own kind vocabulary) are
RETIRED — removed, because no consumer read them (discovery, preview
generation and the check all read this index) and they covered only
63 of the catalog's items. What code still owns is existence: the
runtime registries (`POSES`, the `Mood` / `HatKind` / `NeckKind`
unions, `EXTRAS`, `LOOK_PRESETS`). The check GATES the six families'
id sets — index must equal registry, both directions — and fails if
the retired meta system reappears in `template/src`. To register an
item you edit this index (plus its area doc); there is no second
registration to keep in sync.

## Adding an item (the same patch does all three)

1. The code (export / key / cue / tool), following the area's existing idiom.
2. An `index.json` entry — all v1 fields, `snippet` copied from real usage.
   For a new item (`since` ≥ "6.0") also the v2 fields the schema requires:
   `category`, `timing`, and `params` when the signature has parameters —
   plus `requires` / `depends` whenever they are real (seed them from the
   "Pairs with" facts, never invent them).
3. A doc entry in the item's area doc, in the fixed shape below.
Then run `scripts/py scripts/library_check.py` — it must print
`LIBRARY OK` before the patch is done. (For the six registry families
— pose, mood, look, hat, neck, extra — the code registry entry IS
step 1's code; the gate fails until the index entry in step 2 names
the same id.)

## Area-doc entry shape (closed field set)

```md
## openSky — the altitude set: sky, sun and a cloud deck far below
- **Kind:** set
- **Call:** `const SK = openSky(E, {});`
- **Returns:** `{ scene, sun, deck, cloudsNear }`
- **Grip:** n/a (set)
- **Caption-safe:** action within ±3 m of origin; faces above y 1250
- **Pairs with:** aircraft, parachute · atmospheres: noon, golden
- **Preview:** previews/set-openSky.jpg
- **Watch out:** the falling staging contract — the world moves, never the character.
```

An entry missing a field is unfinished. (Area docs carry per-area catalog
tables — the shot catalog in `cameras.md`, sets/props in `worlds.md`, the
acting kit in `acting.md`; `index.json` is the complete machine catalog.
Where an area doc and the index disagree, the index + the code win.)

## The check

`scripts/py scripts/library_check.py [--verbose] [--strict-previews]`
(stdlib-only, no captures) validates:
index.json parses · **schema version gate** (top-level `"version"` must be
1 or 2) · ids unique within their kind · every entry has all 8 required fields ·
every `snippet` is non-empty · every `id` actually exists in its `file`
(export / record-key / PROPS-key / FX-cue scan) · every `preview` path follows
the `<kind>-<id>.jpg` convention · every item `id` appears in its kind's area
doc. It then prints the preview census —
**rendered / exempt / pending** — where visual kinds owe a file (missing =
pending, listed), exempt kinds (`sfx`/`music`/`tool`) owe none, and a
zero-byte preview file is a failure (a claimed render that is not one).

Schema v2 checks (each fires when the field is present; `category` +
`timing` + signature-`params` are additionally *required* for
`since` ≥ "6.0" items): category in the closed taxonomy · timing object
shape (`loop: true` only on `loop`/`track`) · params reality (names must
appear in the `call` string or the real signature; unique names; valid
types; sane ranges) · `depends` / `composesWith` refs resolve ·
**dependency cycles fail** · `requires` / `provides` tokens in the
capability vocabulary · `rigs` tokens in the rig registry · rootMotion
sanity (static bundles may not claim `external`) · transitions ⊆
{cut, blend} (poses must include `cut`) · `tests` refs resolve to real
files · `deprecated` carries a version and an existing replacement.

One report prints every run and is **never a failure**: the **v2
coverage census** (how many items carry each v2 field). The metadata
reconciliation (index ↔ code registries, six families) is a **gate**,
not a report — see "One metadata system" above.
`--strict-previews` turns pending *visual* previews into failures — the
release-gate form; default mode keeps them census-only so work in progress
stays committable.
Exit 0 = catalog in sync with an honest census, 1 = drift.
