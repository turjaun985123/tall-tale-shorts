# Preview convention — stills, sheets, the frozen denominator (P2, Seat 9)

> **Status: NORMATIVE from v7 P2 onward.** Authority: ROADMAP-V7 §4.6
> ("Preview convention + denominator (moved here from P6 by b4-37 V-7):
> M-A — the T4-test audit of the 62 pending motion items, the
> `previewSheet` convention … and the preview manifest live, with the
> 166-vs-186 denominator reconciled and frozen"), §11 item 1 (the open
> reconciliation this document closes), b3-24 §2 (M-A / P-A0 / P-A1 /
> P-C), b2-14 P6/P7/P8. Machine artefact: `library/preview-manifest.json`
> — the manifest carries the frozen counts and the per-item state;
> this document carries the rules. `scripts/library_check.py` recomputes
> the owed set from §3's definition on every run and **fails** if the
> manifest disagrees, so neither artefact can drift alone.
>
> **Scope:** every preview artefact of the catalog — the still
> (`library/previews/<kind>-<id>.jpg`), the sheet
> (`library/previews/<kind>-<id>-sheet.jpg`, recorded in the index
> item's `previewSheet` field), and the two zips of §6. Generation
> itself is P6 scope; this document is written so that P6 generation
> is mechanical: no per-item judgement calls remain.

> **v7.5 status (2026-12-06).** `library/previews/` is no longer
> gitignored — generated previews are committed like any other asset.
> The workflow-dispatch **Generate library previews** workflow
> (`.github/workflows/previews.yml`) renders cast references in CI and
> uploads them as an artifact for a maintainer to commit.
> `scripts/preview_audit.py` is the owed-vs-present counter for the
> catalog. Open debt, named not assumed: the sheet debt stands at
> 0/183 rendered, and `template/tools/poster_stage.py` — referenced by
> the manifest's duration order in §2 — is not shipped in the template.

---

## 1. The two artefacts an item can owe

| Artefact | Owed by | State at freeze (2026-11-16) |
|---|---|---|
| Still preview `<kind>-<id>.jpg` | every visual kind (479 − 74 kind-exempt − 60 T4-exempt = **345**) | 114 rendered / 231 pending |
| Sheet preview `<kind>-<id>-sheet.jpg` | sheet-owed items only (§3) = **183** | 0 / 183 carry `previewSheet` |

A still and a sheet are different artefacts: an item can hold a still
and still owe a sheet (4 such items at freeze, named in the manifest:
`motion:moodCue`, `motion:reactCue`, `motion:crowdReact`,
`motion:talkTrack` — castsheet stills of time-varying cue functions).

**`previewClip` is out of v7 scope** (b2-14 P6 judgement, concurred by
b3-24 P-A1): animated items get sheets, not video clips. `previewClip`
stays 0/479 **by decision, not by omission**; do not "fix" it.

## 2. The sheet convention (frozen)

One sheet per sheet-owed item, generated in one staging pass per item.

**Duration.** `D` is resolved by `template/tools/poster_stage.py`'s
fixed D-order, steps (a)–(h), verbatim — index `timing.seconds` →
`duration`/`dur` param default → source default duration →
k-normalised `D := 1` → static/state `tau := 0` → the R-A5 canonical
probe fixture (`template/tools/fixtures/canonical-probe-fixtures.json`)
→ T2-HARVEST items stay BLOCKED (their `D` is computed by the
ActionClip builder at build time; never guessed). No per-item `D`
may be invented outside this order.

**Tiles.** The tile set is, in chronological order:

1. **START** — the staged state at `t = 0`.
2. **ANTICIPATION** — the last keyed state change strictly before the
   item's main action onset; if the item declares no keys, `t = 0.2·D`.
3. **The item's own key poses** — every key time of the item's
   ClipDef / fixture keys strictly between ANTICIPATION and FINAL,
   excluding any key within `0.05·D` of a fixed tile (the fixed tile
   takes the key's label in the sheet record instead of duplicating).
4. **PEAK** — the time of maximum deviation from the START state,
   measured by the generator over the R-A4 sample grid
   `[0, .2, .4, .6, .8, 1]·D` (state-distance over the staged
   FullState / camera state / env state, as applicable to the staging
   family); ties resolve to the earliest sample. For `loop` items the
   grid wraps one period.
5. **FINAL** — the staged state at `t = D`; for `loop` items, rendered
   at phase `0.999·D` (the last distinct frame before wrap) and
   labelled `FINAL (loop)`.

Tile labels (`START` / `ANTICIPATION` / key name or `KEY <t>s` /
`PEAK` / `FINAL`) are burned into the sheet's label strip by the
assembly step, with the item's `kind:id` and `D` — a sheet that cannot
be read back to its item and duration is a failed sheet.

**Staging (neutral set).** Exactly the stages already shipped — no new
stage may be introduced by a generation batch:

- **Figure items** (clip, figure-state motion): **CHAR-STAGE** —
  castsheet staging verbatim (`template/tools/castsheet_native.py`):
  backdrop `#EFE7D6`, floor `#DCCBA6`, camera eye `[0, 0.78, 3.2]`,
  target `[0, 0.78, 0]`, `fovY 42`.
- **Shot items and world/env/prop-motion items**: **REF-STAGE**
  (DESIGN.md §2.2): sky dome (sky-gradient) + ground disc r80 (grass)
  + 4 hills + 1 round tree + 3 cloud billboards, noon rig unless the
  item's own atmosphere says otherwise; shot items carry the base
  figure (R-A3); prop-motion items stage the canonical ball/prop
  subject of the B3-07 WORLD-STAGE probe; env items stage no figure.

**Default character.** The castsheet base figure, everywhere a figure
appears: look preset **adult**, height **1.75 m**, `baseLook` body
`#7A5FBF`, hat `none`, mood `neutral`, no held prop, standing at the
origin; root-motion items staged **in place** at the origin (R-A2).
An item whose motion lives on a channel this figure does not have
(appendages, butterfly) is BLOCKED (§4), never staged on a substitute
figure and never faked.

**Sheet geometry and budget.** Each tile is rendered at the preview
convention size **1080×1920**; assembly downscales tiles to 360×640
in a 3-column grid (≤6 tiles: 1080×1280 canvas; 7–9 tiles: 1080×1920)
plus the label strip. Per-sheet byte budget: **339,450 B**
(= 3 × the measured mean still size 113,150 B; n = 115 files,
13,012,257 B total in `library/previews/` at freeze) — **provisional**:
P6 ratifies or replaces it from its first prototype batch and records
the change here and in the manifest in the same change. A sheet over
budget fails its generation batch, not the census.

**Recording.** A sheet exists for census purposes only when (a) the
file `library/previews/<kind>-<id>-sheet.jpg` is on disk and non-zero,
and (b) the index item's `previewSheet` field names exactly that path
(LIBRARY.md: "recorded only when the file exists"). The manifest's
per-item `sheet.state` is updated in the same batch that installs the
sheet; `library_check.py` counts from the index field + the frozen
definition, and fails if the manifest's owed set disagrees.

## 3. The frozen denominator (the M-A decision)

**Definition (FROZEN, v7 P2, 2026-11-16).** An item is
**sheet-owed** iff

> `kind ∈ {clip, motion, shot}` **and** the item is not
> `previewExempt` (per-item T4-NO-FRAME exemption in
> `library/preview-exemptions.json`).

`timing.mode` plays **no part** in the definition. The definition
changes only by a recorded amendment to `library/preview-manifest.json`
and this section in the same change.

**Frozen counts** (recomputed from `library/index.json` +
`library/preview-exemptions.json` at freeze; arithmetic shown):

| Class | Count | Arithmetic |
|---|---|---|
| Sheet-owed total | **183** | clip 98 + motion 59 + shot 26 |
| — motion owed | 59 | 117 total − 51 T4 (original) − 7 T4 (p2-09 audit) |
| — shot owed | 26 | 28 total − 2 T4 |
| — clip owed | 98 | 98 total − 0 T4 |
| Generatable now | **171** | 183 − 12 blocked |
| BLOCKED-with-reason | **12** | all motion: 9 appendage-channel + 3 butterfly-painter (§4) |
| With sheet at freeze | **0** | `previewSheet` 0/479 in the index |

**Why not 166, why not 186** (the §11 reconciliation, closed). The old
checker line counted items of *any* kind whose `timing.mode ∈
{track, loop}`: 166 = clip 69 + motion 74 + shot 14 + example 6 +
prop3d 2 + tool 1. The pending animated *kinds* sum to 186 = clip 98 +
motion 62 + shot 26. The sets overlap in only 126 items:

- the 166-set holds **40** items the 186-set does not: 31 T4-exempt
  motion substrate items whose timing says `track` (they owe nothing —
  a sheet for an easing curve is a category error), 6 `example` + 1
  `tool` (kind-exempt non-visual kinds), and 2 `prop3d`
  (`windowShaft`, `fireplace` — visual, but they owe a *still*, not a
  sheet);
- the 186-set holds **60** items the 166-set does not: clip
  `oneshot` 28 + clip `state` 1, motion `state` 14 + motion
  `oneshot` 4 + motion with no timing object 1, shot with no timing
  object 12 — genuinely animated items (a `jump` clip is `oneshot`;
  it does not stop being animated for that);
- net: 186 − 166 = 60 − 40 = **20**, the whole discrepancy.

And 183 = 186 − 7 (the p2-09 T4 audit's reclassifications among the
62 pending motions, §4) + 4 (the still-rendered motions of §1, which
owe a sheet though not a still).

**The 318-vs-352 reconciliation** (same record, per §11). The staging
programme's universe (B3-07 `ACCOUNTING.json`) is **318** = the six
kinds the castsheet family does not cover — atmosphere 10 + clip 98 +
motion 117 + prop3d 51 + set 14 + shot 28 — counted regardless of
exemption or render state. The catalog's preview-owed baseline at the
time was **352** = 479 − 74 kind-exempt − 53 T4. The two universes
relate exactly: 352 = **265** owed-inside-318 + **87** owed-outside
(the castsheet kinds: held 42 + mood 19 + pose 17 + look 5 +
character 4), and 318 = 265 + 53 T4. Inside ACCOUNTING itself, the
summary tiers print generatable **242** (T1 10 + T2-TRANSCRIBE 145 +
T2-PROBE 77 + T2-HARVEST 10) while its items list recounts to **243**
generatable / 22 T3 / 53 T4: the 1-item difference is `shot:dutch`,
re-tiered T3→T2 by the remediation lead on 2026-11-16 (its reason
field in ACCOUNTING.json records the re-tier) after the summary was
written; the board's "73 blocked = 20 T3 + 53 T4" is the pre-re-tier
summary's *pending* T3 count (23 total − 3 rendered: `prop3d:house`,
`prop3d:platformScale`, `prop3d:stars`). The manifest records the
items-list recount (243/22) as the staging baseline. After the p2-09
audit, the still-owed total is **345** (479 − 74 − 60 T4); the 318
universe is a staging-programme artefact and does not move.

**Census contract.** `library_check.py` prints exactly one sheet
line, against the frozen denominator:

```
PREVIEW SHEETS: 0/183 sheet-owed items carry previewSheet (FROZEN denominator - library/preview-manifest.json; generatable 171, blocked 12)
```

No tool may print a sheet count against any other denominator. If the
catalog gains or loses a clip/motion/shot item, or an exemption is
added or removed, the owed set moves *by the definition* — the
checker recomputes it, the manifest is amended in the same change,
and the frozen *definition* (not the count) is what does not change
without a recorded amendment.

## 4. The T4 test and the 62-item audit (summary; full table in the finding)

**T4 test (operational form of the R-A6 rule).** An item is
T4-NO-FRAME iff **all three** hold: (1) its own return type is a
scalar / boolean / plain data record / look definition — not a
`Partial<ToonState>`, a `ClipFn`, a staged env state, or a position
function for a staged subject; (2) applying it at index-default
params to the canonical figure/world produces no staged state
attributable to *this item alone* (a direct state-channel producer —
e.g. the `blink` channel — fails this clause and stays generatable);
(3) any staged frame of its effect is a frame of a named consumer
item that owns that frame. Exemptions are per-item, reasoned, and
checker-enforced (`library/preview-exemptions.json`); the class may
not be grown by analogy without the same source-level evidence.

**Audit result on the 62 pending `motion` items** (n = 62; every item
classified in finding `p2-09-preview-denominator.md` §2 with its
tier, test coverage, frame source and verdict):

| Verdict | n | Meaning |
|---|---|---|
| GENERATABLE | 43 | a frame source exists: CHAR-STAGE 23 (21 T2-PROBE + 2 T2-TRANSCRIBE figure producers), WORLD-STAGE-ENV 12, WORLD-STAGE-PROP 8 (all T2-PROBE) |
| BLOCKED-T3 | 12 | frame source exists in principle, no stage today: appendage channel 9 (`springFromAppendage`, `appendageSpring`, `tailChain`, `tailPose`, `earFlick`, `earFlicks`, `hairSway`, `scarfWave`, `accessorySettle`), butterfly painter 3 (`butterflyFollow`, `butterflyWander`, `butterflyPerch`). Stay sheet-owed as BLOCKED-with-reason — **not** exemptions |
| T4-RECLASSIFY | 7 | pass the T4 test above; exempted with source-cited reasons in `library/preview-exemptions.json`: `speakingAt`, `heavePulse`, `gaitSweep`, `sitBodyDrop`, `kneelBodyDrop`, `blendEnvStates`, `appendageLook` |

Borderline items retained as generatable, with the distinguishing
rule stated in the finding: the complete-figure solvers
(`solveSitBody`, `solveSitLegs`, `solveKneelBody` — their staged
probe is the whole seated/kneeling figure, not a limb in isolation)
and the direct channel producers (`blinkAt`, `blinkDirector`,
`handTarget`, `headLookAt`, `solveHand`).

## 5. The manifest (live artefact)

`library/preview-manifest.json` (format
`tall-tale-preview-manifest`, version 1) is the artefact every future
census reads. Per-item entry schema (one entry per catalog item, all
479 at freeze):

```json
{ "kind": "motion", "id": "tailChain",
  "preview": "library/previews/motion-tailChain.jpg",
  "previewState": "rendered | pending | exempt-kind | exempt-T4 | exempt-T4-reclassified-p2-09",
  "hasTest": false, "tests": [],
  "timingMode": "track | loop | oneshot | state | null",
  "sheet": { "owed": true,
             "state": "not-owed | exempt-T4 | exempt-T4-reclassified-p2-09 | pending-generatable | blocked | has-sheet",
             "reason": "<required when state is blocked or exempt>",
             "stagingFamily": "CHAR-STAGE | WORLD-STAGE-PROP | WORLD-STAGE-ENV | APPENDAGE | PAINTER | …",
             "tier": "B3-07 accounting tier or null" } }
```

Top-level blocks: `convention` (the §2 constants in machine form),
`denominator` (the §3 definition, frozen counts, both
reconciliations), `zipDecision` (§6), `items`. P6 batches update
per-item states as they install artefacts; a batch that changes a
count without updating the manifest fails the checker (§3 census
contract).

## 6. Zip decision — Option B (recorded at P2, executed at P6)

**Decision: Option B** (ROADMAP-V7 §4.11: "Zip policy (decided in P2,
executed here): Option B"; b3-24 P-C Option 2; b3-30 §3). Recorded
here, before M-C, as §4.6 requires.

- The **skill zip is lean**: exactly the sync tree — code, docs,
  catalog index, staging definitions, and this convention's manifest
  (`library/preview-manifest.json`) — with **no preview JPGs and no
  sheets**.
- **Previews + sheets ship as a separate previews zip**
  (`tall-tale-previews-<version>.zip`), each release announced with
  filename, exact byte size and full sha256.
- **Bootstrap**: a GitHub clone starts with zero previews. `SKILL.md`
  and `QUICKSTART.md` now explain how to verify and unzip the separately
  supplied preview archive into `library/previews/`. `capture castsheet`
  can render cast-level references from a project; full manifest-wide
  animated preview generation remains a maintainer PC/CI task and is
  not shipped as a one-command tool in the lean clone.
- **Standing-rule check**: the user's standing rule (2026-11-15) —
  no rendered previews/frames to GitHub, previews delivered to the
  user as zips in chat — **does not conflict** with Option B: neither
  zip goes to GitHub; the sync tree excludes `library/previews/` by
  `.gitignore` + sync exclusions, and the previews zip is a local/chat
  artefact. One superseded judgement is flagged rather than silently
  resolved: b2-14 P8 judged "keep previews in the user zip" — the
  roadmap (§4.11) already records that judgement as overridden by
  b3-30 §3, on the ground that previews are a regenerable cache, not
  source. The v6 user zip *did* ship previews inside the main zip
  (116 entries; 13,012,257 of 19,616,489 uncompressed bytes, measured
  in b2-14) — Option B changes that shape at v7; it does not describe
  v6.

## 7. What this convention does not do

- No preview or sheet is generated by the seat that froze this
  convention (VM rule: generation is a PC/CI batch, P6 scope).
- No item is exempted beyond the 7 source-proven T4 cases of §4;
  BLOCKED items stay owed and named.
- The still census (rendered/exempt/pending) is unchanged in
  definition; its numbers move only by the 7 exemptions of §4
  (pending 238 → 231, exempt-with-reason 53 → 60).
