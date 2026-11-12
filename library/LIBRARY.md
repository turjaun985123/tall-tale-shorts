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
- Area docs: `story.md` (writing), `worlds.md` (sets, sky, 3D props,
  atmospheres), `acting.md` (poses, moods, look presets, motion tracks),
  `cameras.md` (shots + transitions), `captions.md` (the caption
  contract), `publishing.md` (title / cover / description),
  `analytics.md` (post-publish template), `qa-gates.md` (the pre-release
  gate sequence).
- `library/previews/` — preview images, always named **`<kind>-<id>.jpg`**
  (the exact name `capture castsheet` writes; there is no other convention).
  A preview is REQUIRED for every **visual** kind — `set`, `atmosphere`,
  `pose`, `mood`, `look`, `held`, `prop3d`, `shot`, `motion` — and is always
  an engine render (a castsheet frame, or a starring frame from a probe /
  test film), never generated art. **Non-visual kinds are EXEMPT:** `sfx`,
  `music` and `tool` items have no picture to show — their `preview` field
  still names the conventional path, but no file is owed and the check
  reports them as exempt, not pending. A visual item whose preview has not
  been rendered yet is PENDING: `library_check.py` lists it by name in the
  census (rendered / exempt / pending) — pending is a reported state,
  never a silent pass.

## index.json — schema (v1)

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
| `kind` | `set` · `atmosphere` · `pose` · `mood` · `held` · `prop3d` · `sfx` · `music` · `tool` · `shot` · `look` · `motion` |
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

## Adding an item (the same patch does all three)

1. The code (export / key / cue / tool), following the area's existing idiom.
2. An `index.json` entry — all fields, `snippet` copied from real usage.
3. A doc entry in the item's area doc, in the fixed shape below.
Then run `scripts/py scripts/library_check.py` — it must print
`LIBRARY OK` before the patch is done.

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

`scripts/py scripts/library_check.py` (stdlib-only, no captures) validates:
index.json parses · ids unique within their kind · every entry has all 8 required fields ·
every `snippet` is non-empty · every `id` actually exists in its `file`
(export / record-key / PROPS-key / FX-cue scan) · every `preview` path follows
the `<kind>-<id>.jpg` convention. It then prints the preview census —
**rendered / exempt / pending** — where visual kinds owe a file (missing =
pending, listed), exempt kinds (`sfx`/`music`/`tool`) owe none, and a
zero-byte preview file is a failure (a claimed render that is not one).
Exit 0 = catalog in sync with an honest census, 1 = drift.
