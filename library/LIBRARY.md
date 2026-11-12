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
- Area docs: `story.md` (writing), `cameras.md` (shots + transitions),
  `captions.md` (the caption contract), `publishing.md` (title / cover /
  description), `analytics.md` (post-publish template), `qa-gates.md` (the
  pre-release gate sequence).
- `library/previews/` — one preview image per item. **Status in v5.0-dev:
  planned, not yet rendered.** Previews are generated in Phase 3 (castsheet /
  catalog renders through the render lock); until a preview file exists, the
  index entry's `preview` field is its planned path and `library_check.py`
  reports it as PENDING, never as a pass. Audio items (sfx, music) get
  waveform renders; tools get a captured usage-output image.

## index.json — schema (v1)

```json
{ "version": 1,
  "items": [
    { "id": "mainStreet", "kind": "set", "name": "Main Street",
      "snippet": "const ST = mainStreet(E, {});",
      "captionSafe": "Flat acting area at y 0 around the origin; ...",
      "preview": "library/previews/set-mainStreet.png",
      "optIn": false, "since": "4.0",
      "file": "template/src/core/world.ts", "call": "mainStreet(E, opts)" }
  ] }
```

Required fields — **every entry carries all 8**, plus `file` and `call`:

| field | meaning |
|---|---|
| `id` | the exact code name (export, record key, PROPS key, cue name or tool stem). The check greps for it — invent nothing. Ids are unique **within a kind** (the held prop `stamp` and the sfx cue `stamp` are different items in different files; the kind disambiguates). |
| `kind` | `set` · `atmosphere` · `pose` · `mood` · `held` · `prop3d` · `sfx` · `music` · `tool` |
| `name` | human display name |
| `snippet` | a copy-pasteable usage line, in the idiom the template itself uses |
| `captionSafe` | what this item means for the caption zone (y 1340–1550) and caption legibility — the honest constraint, not marketing |
| `preview` | planned or actual path under `library/previews/` |
| `optIn` | `true` = an extra you switch on deliberately (advisory v5 tools); `false` = standard kit, used by name |
| `since` | skill version that first shipped the item. The catalog's record starts at the v4.0 baseline: items present in v4.0 are marked `4.0` even when they predate it; v5 additions are `5.0` |
| `file` | where the item lives (the check verifies `id` exists there) |
| `call` | the signature / invocation shape |

Kind conventions: `held` = canvas hand props (`PROPS` in toon.ts, drawn at the
grip, bound by the 200-unit prop-reach contract); `prop3d` = three.js builders
(props.ts, placed in the scene, handed to a character only via `attach3D`);
`pose` entries spread into `p.set({ ...POSES.x })`; `mood` entries are
`drawFace` expressions set via `p.set({ mood: 'x' })`.

**Not yet recorded:** per-prop measured `reach` for the 15 legacy held props.
Reach must be measured from the draw code / stress reel, never guessed; the
Phase 3 catalog pass fills it in. Two known exceptions are already flagged in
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
- **Preview:** previews/set-openSky.png
- **Watch out:** the falling staging contract — the world moves, never the character.
```

An entry missing a field is unfinished. (Per-item entries for the existing
catalog land in the area docs at Phase 3 integration; `index.json` is the
complete machine catalog from day one.)

## The check

`scripts/py scripts/library_check.py` (stdlib-only, no captures) validates:
index.json parses · ids unique within their kind · every entry has all 8 required fields ·
every `snippet` is non-empty · every `id` actually exists in its `file`
(export / record-key / PROPS-key / FX-cue scan). Missing preview files are
reported as PENDING warnings. Exit 0 = catalog in sync, 1 = drift.
