# GOLDEN.md — the one owner of the word "golden"

This document — and only this document — defines every meaning of
"golden" in this skill: the geometry golden, the extent class, the
look golden, every baseline and its namespace, and every ceremony
that strikes, moves or retires one. It is the single owner of the
word in the regression sense.

**Pointer rule.** Any other document in the skill may carry at most
a one-line summary of a golden plus a link to this file. No other
document may restate a baseline hash, define a golden, or prescribe
a golden procedure. If another document and this one ever disagree,
this one wins and the other is treated as broken until it is
corrected to a pointer. The executable mirror is
`template/tools/qa-pack.json` (§7): this document owns semantics
and the registry; the pack owns executable pins; the two must agree
— same baseline, same namespace, same fixture — and a release
whose pack and registry diverge is not a release.

A **sheet is never a golden.** A review sheet (or castsheet) is a
human review deliverable on every renderer path. There is no
golden-sheet procedure, and no sheet md5 is a live golden unit
from this document forward (the historical sheet baselines are
archive entries in §5, nothing more).

## Words that are not goldens

These uses of the word are unrelated homonyms and are not governed
by this document: the `golden` atmosphere preset (a light, in
`core/env.ts`); the `golden` framing rule in `frameSubject`
(golden-ratio composition points); "golden hour", "golden pops"
and narrative uses ("a golden, still afternoon") in examples,
recipes and prose. Renaming any of them is not a golden event.

## 1. The identity law, as amended

Byte-identity is the skill's back-compat currency, and it is
narrower than it sounds. Stated with its domain made explicit:

- **As a skill law**, identity-at-default binds the **golden
  fixture and the shipped definitions/examples only**: under the
  configuration in which a v7 feature is absent, unset, or set to
  its documented legacy opt-out, the fixture renders
  byte-identically to the previous release **on the same identity
  tuple (§2)**.
- **For user projects it is a porting law, not a property of the
  skill release.** A project renders from its own copied template,
  so an untouched project is identical trivially and proves
  nothing. A project earns an identity claim only by the porting
  procedure: strike its own pre-port baseline first
  (`migrate --baseline`: render and hash the project under its
  current template, file the ordered per-frame hash manifest and
  its identity tuple inside the project), then port, then compare.
  A port with no pre-port baseline has no identity claim to make.
- **A renderer flip is a disclosed non-identity event at project
  level.** A project rendered under one renderer has no
  same-renderer baseline under another, and nobody holds one for
  it. Its migration evidence is an **A/B-stats comparison** —
  per-shot colour/geometry statistics, disposed shot by shot,
  with a human look — never byte equality, and never a gate.
  Cross-tuple comparisons are meaningless and are never made
  (§2).
- Shared surfaces that are **not** copied into a project — the
  renderer binary, the catalog/index, the skill-level scripts —
  are inside this law, not outside it: a change to any of them is
  identity-neutral for existing projects only if it passes the
  same identity proof on the fixture.

## 2. The identity tuple — "machine class" is deleted

A hash, a baseline or an identity claim is meaningless without
the tuple it was struck under. The tuple is:

> **(renderer branch, binary build, bridge-data hash,
> rasteriser/driver, TTS/ASR model identity, transport, machine)**

- *Renderer branch* — which renderer produced the artefact.
- *Binary build* — the exact renderer binary build/hash, where
  the renderer is an external binary (era pairing exists because
  builds differ in behaviour).
- *Bridge-data hash* — the hash of the transcribed film/bridge
  data the binary actually rendered, where a bridge exists (the
  binary renders the transcription, not the staging source).
- *Rasteriser/driver* — the named rasteriser and driver version
  (a software rasteriser and a hardware driver are different
  tuple values, and numbers from one never stand in for the
  other).
- *TTS/ASR model identity* — for audio artefacts, the speech and
  recognition model identities (and the mixer version) that
  produced them.
- *Transport* — the encoder/transport the frames travelled
  (e.g. a JPEG generation vs clean PNG): transport is part of
  the artefact, and a change of transport is a change of tuple.
- *Machine* — the exact machine the artefact was struck on.

The vague term **"machine class" is deleted** from this law and
must not be used in any golden context: two machines of one
"class" can and do produce different bytes. Elements that do not
apply to an artefact (e.g. bridge-data hash for a non-bridged
render) are recorded as *absent*, never silently omitted.

## 3. The split — geometry, extent, look

The golden is split permanently into three classes. A look
re-baseline can never launder a regression in another class.

### 3.1 Geometry golden — always gated, asserts a relation

Contents: staging-space verdicts and relations — the telemetry
CHECK verdict lines that are computed from staging/cutout data
(see the sampling table, §4), the state-trace anomaly verdicts
(pure `(spec, t)` sampling of the staging state layer:
non-finite values, channel ranges, stance drift, gaze residual),
continuity of character identity signatures, the vendored unit
suites, and **determinism stated as a relation**:

> A frame rendered twice — cold, or after any shuffled seek
> order — is identical **to itself**, within the same build and
> tuple.

Determinism asserts **no stored hash**. Any comparison against a
stored hash is look-golden content, whatever it is called, and
the geometry golden carries no stored frame hash of any kind.
The geometry golden must stay green through every look change;
a red geometry golden during look work is a stop, not a ceremony
item, and no re-baseline of the geometry golden is permitted as
part of a look change.

Its baseline holder is this skill: this document holds the
verdict definitions and the fixture identity. There is no hash
to hold — that is the point of the class.

### 3.2 Extent — the painted-extent class

Painted-extent overflow (the canvas-overflow audit) is **not**
geometry and **not** look: it is its own class, **"extent"**.
Overflow is measured on the *painted* cutout, so painter-level
look changes (outline width, head contour, a larger folded
silhouette) **are** extent changes, because they move the painted
extent the audit measures.

An extent verdict may move under a look step **only** with a
per-item confinement statement filed in that step's drift report
(§6): which characters/items/scales gain extent, by how much,
with the scale-matrix overflow audit re-run. An unconfined extent
move is a regression, not a drift.

### 3.3 Look golden — record-only during a wave, gated at freeze

Contents: per-namespace reference artefacts (§5) plus per-shot
colour statistics (Rec.709 Y′ p5/p50/p99, black point, white
point, HSV saturation p50, colourfulness, lit-chroma C*) and one
rendered-caption legibility item (caption-zone contrast /
edge-spread on sampled frames — the lens can blur a caption the
measured audit passed, and this item is that coupling's owner).

Posture: during a look wave the look golden runs **record-only**
— observed values reported, never failing (the pack's OBSERVED
status, §7) — **plus a drift report per landing step** (§6). It
becomes a gate only at the freeze ceremony (§6.1), when a new
baseline is struck and pinned. Colour bands are WARN-first and
are calibrated from user-approved films of the same tuple —
never from a film that is itself the subject of an open colour
complaint; such a film is a test case, not a calibrator.

### 3.4 Caption-fit — a branch-relative measured status

Caption-fit is **not** a geometry-golden verdict and makes no
pixel-independent claim. It is a **branch-relative measured
status**: the fit number is produced by a named measurer (the
text-measurement stack of the branch that produced it), the
measurer is named in the record's tuple, verdict semantics are
per-branch (which failures fold into the check verdict, and
under what strictness setting, is a branch property and is
recorded with the status), and no fit number is compared across
branches until a measurer-agreement bound on a fixed caption
corpus has been measured and recorded here. Rendered caption
*legibility* is look-golden content (§3.3), not caption-fit.

## 4. Sampling table — every verdict names its artefact and stage

A verdict computed from post-chain pixels is look-golden content
regardless of its name. Every telemetry verdict below names the
input artefact and pipeline stage it is computed from; a future
verdict may not gate until its row exists here.

| Verdict | Input artefact | Pipeline stage |
|---|---|---|
| Determinism (relation) | Two independent renders of the same frame(s) under one tuple | Final frames, compared to each other only |
| State-trace anomalies | The staged state trace (pure `(spec, t)` samples of the staging state layer) | Staging state layer, pre-painter |
| Continuity | Character cutout identity signatures (`sig`) sampled by check/telemetry | Staging/cutout data, pre-post-chain |
| Telemetry CHECK (staging lines) | The film/staging data the telemetry audit reads | Staging data, pre-render |
| Canvas overflow → **extent** (§3.2) | Painted character cutout/canvas (opaque painted extent in the border strips) | Painted cutout, post-painter, pre-composite |
| Caption-fit (§3.4) | Caption chunk data + the branch's named text measurer | Pre-render measurement, branch-relative |
| Rendered caption legibility | Sampled final frames (caption zone) | Post-chain pixels — look golden (§3.3) |
| Colour statistics | Sampled final frames, caption rows masked | Post-chain pixels — look golden (§3.3) |

## 5. Baseline registry — holder named per namespace

A namespace with no holder is record-only by definition. Images
are local-only in every namespace (never in the git repo; hashes
and statistics travel as text). "Status at stand-up" records the
state verified when this document was created (v7 Phase 0); a
status changes only by a ceremony (§6) or a recorded repair.

| Namespace | Artefact | Baseline holder | Status at stand-up |
|---|---|---|---|
| `chrome-sheet` | Tiled review-sheet JPEG md5 of the golden template film | **This skill** (hash in this registry + CHANGELOG; sheet image local-only) | **Archive only.** v6 baseline `3e8d8da07aea459454943f4c65d1ea4d`; v5 baseline `c535024d05b0d268186af4a4f7103642`. Both citable forever for A/B stats; neither is on PASS/FAIL duty. The v5 hash's continued presence as a *live pin* in the shipped qa-pack at stand-up was the stale-pack defect (§7), not a status. |
| `native-frames` | Ordered per-frame clean-PNG hash manifest of the golden fixture (hash of the hash list) — never a tiled sheet | **This skill, when struck** (this registry + the qa-pack mirror) | **No live baseline struck yet.** Record-only until a ceremony (§6) strikes one. No hash is recorded here, because none has been struck — an unstruck baseline is stated, never invented. |
| `native-sheet` | — | — | **Never a golden.** Retired as a concept; do not create this namespace. |
| TaleRender native golden pack (external) | Clean-PNG reference frames with recorded hashes, in the TaleRender repo (`docs/golden/NATIVE-GOLDEN.md` there) | **The TaleRender repo.** This skill holds only an external reference — the pack identity and repo commit, recorded at a ceremony — and never duplicates its images or restates its hashes as its own | External reference set for the native renderer. The native review sheet is not this pack and is not a golden (§3, pointer rule). This registry row must be verified against that repo at any ceremony that cites it. |
| Record-only pack entries (e.g. `spike-fox`) | Observed sheet md5, `expectMd5: null` | **This skill** (the qa-pack) | Record-only observations. They are not baselines, not goldens, and never gate. |
| Finn (v6 proof film) frames | The v6 film's frames/stills | **This skill** (project archive) | Archive-namespace artefacts: citable for statistics, never for byte comparison against a render made under later defaults. |

The golden fixture is the template film the registry's baselines
were struck from. Fixture paths in any executable mirror must be
locations that exist in the shipped layout or in a named archive
location — never a per-checkout work tree.

## 6. Drift reporting

Every look landing step files a drift report against the previous
step: per-shot colour-statistics distance, a diff-confinement
statement, and any extent confinement statements (§3.2). Drift
reports are ceremony inputs (§6.1): a step with no drift report
blocks the freeze ceremony. Record-only runs and their observed
values stay in the record even when a step is rolled back.

### 6.1 Ceremonies — the ceremony rule

> **One *look* re-baseline per wave, plus at most one transition
> baseline per renderer flip.**

- **Look re-baseline ceremony** (at look freeze — decision point
  D-5, at the look phase's exit). Checklist, recorded as a signed
  section in this registry plus the release record:
  1. Freeze declared: the look feature set is final, each feature
     with its costing evidence on file.
  2. Geometry golden green on the frozen tree. No exceptions.
  3. Expectation stated **in advance**: a global diff is expected;
     the statement enumerates every pixel-moving source since
     the last baseline (in v7: the character, world and look
     phases' sources), and names the gates that must pass — the
     geometry golden and the colour-statistics bands. Per-phase
     drift reports (§6) are inputs, each with its own sign-off
     line; the human look reviews those reports and the flagged
     shots, not one undifferentiated global diff.
  4. Candidate rendered on the named reference environment, with
     the full identity tuple (§2) recorded — including which
     environment will *enforce* the pin (a pin is struck in the
     environment that will gate on it; a run on the user's
     hardware is filed in the same record as A/B-stats evidence).
  5. Human looks: a person views the full sheet and the flagged
     shots, and the release baseline is adopted only with the
     user's explicit sign-off (before/after sheets delivered to
     the user directly, never via the git repo). Pin with the
     pack's `--update` only after a human has LOOKED — never
     auto-`--update` mid-wave.
  6. Statistics published: before/after per-shot colour stats,
     stats distance vs the archived prior baseline, and every
     intermediate drift report, attached to the release record
     as text.
  7. Pin + registry update by the cross-citing protocol (§6.2)
     — not one commit.
  8. The selftest pinned leg is enabled against the new baseline
     in the same ceremony, so the baseline is a live gate from
     the day it exists.
- **Transition baseline** (at most one per renderer flip). When a
  flip lands, the live namespace changes and post-flip drift
  needs a same-tuple previous step. The flip-day strike is a
  transition baseline: record-only, human-looked, registry row —
  explicitly **not** a look re-baseline, because no look changed.
  Its sign-off may be delegated to a named second reviewer; user
  sign-off is reserved for the look freeze.
- **Rollback ceremony** (short form; the standing exception to
  the ceremony rule). After a freeze, rolling the look back is:
  restore the predecessor archive, re-strike nothing, and record
  the look golden as **suspended** until a full ceremony re-runs.

### 6.2 Branch-A two-repo cross-citing protocol

Where the look golden lives in two repositories (this skill's
`native-frames` manifest and the TaleRender native golden pack),
"pin + registry update in one commit" is impossible and is
replaced by this protocol:

1. The TaleRender pack re-pin is committed in that repo; its
   commit hash is recorded.
2. The skill-side commit then cites that hash in this registry,
   in the qa-pack mirror, and in the CHANGELOG.
3. The ceremony is **not complete** until both commits exist and
   cross-cite. The release gate checks the cross-citation, not a
   single commit id. A window where the two registries disagree
   is a ceremony in progress, never a completed ceremony.

### 6.3 The Branch-B question — assigned, not answered

Which renderer's baseline gates a dual-backend (native-opt-in)
release is **not answered in this document and is not settled**.
It is a named deliverable, due before the character phase opens
if a dual-backend branch is ever the declared branch, owned by
that phase's integrator. Until it is answered, no dual-backend
release may claim a look freeze. If a single-renderer branch is
declared instead, the record must say the question is moot.

## 7. The executable mirror — qa-pack

`qa_visual.py pack-verify` executes the pack in
`template/tools/qa-pack.json`, dispatching per entry kind
(below): a **look** entry with status `gated` PASSes/FAILs its
pinned expected md5 against the observed sheet md5; a look entry
with status `record-only` (`expectMd5: null`) reports
OBSERVED/DRIFT against its last observation and never fails;
`archive` entries are never run and never gate. The **geometry**
golden is a different subcommand — `qa_visual.py
geometry-verify` — and asserts a relation, not a hash: it
evaluates the geometry fixture
(`template/tools/fixtures/geometry-golden.ts`) through the
state layer (`core/qaframes.ts`, `traceScene`) twice under bun
— once as a sequential sweep, once as isolated cold samples in
descending order — and PASSes only if every sample's live digest
agrees cold≡sequential and the trace scan reports FAIL 0. No
capture runs and no stored value is involved. The `determinism`
subcommand (two independent *capture* runs, md5-compared) is a
renderer-coupled, render-level check: it is **not** the geometry
golden and is not cited as one — the geometry golden needs no
renderer at all.

**Pack format and entry kinds** (format `tt-qa-pack`,
**version 2**; a version-1 pack is read as archive-only). Every
entry carries a kind: **`geometry`** — gated, relational, and
never carrying a stored hash (its verdict line is
`GEOMETRY GOLDEN: PASS/FAIL`, from the pack tool's
geometry-verify) — or **`look`** — carrying a status of
`archive`, `record-only` or `gated` (§5). The pack-verify verdict
line remains `REGRESSION PACK: PASS/FAIL`, now split-aware:
archive entries are never run and never gate. The version-2
repair has landed (v7 Phase 0): the shipped pack is the
version-2 file whose entries mirror §5 — the v5/v6 sheet
baselines carried as `archive` citations in the `chrome-sheet`
namespace, `spike-fox` as `record-only`, and the gated
`geometry-core` entry carrying no hash field at all. This
section states the contract the landed pack mirrors.

**Mirror rule.** The pack is this registry's executable mirror,
not its rival. Every pinned pack entry must correspond to a
registry row — same baseline value, same namespace semantics,
same fixture — and the docs/release gate asserts that agreement.
An entry whose registry row says *archive* must not be left
pinned as a live gate. Correcting the pack (re-pinning,
re-pathing, format) is code/data work owned outside this
document; this document states the semantics that work must
mirror, and a pack that disagrees with this registry is broken —
never the reverse.
