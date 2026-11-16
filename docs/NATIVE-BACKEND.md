# Native capture backend (TaleRender) — the production renderer

> **STAGED — B2-07 (Chrome-replacement wave, Batch 2).** Replacement
> for `docs/NATIVE-BACKEND.md`, staged at
> `~/workspace/chrome-replacement/batch2/B2-07/docs/NATIVE-BACKEND.md`
> for the lead to land with the Batch 3 default-flip. It describes
> the pipeline **as built in Batch 1** (contracts:
> `docs/integration/CHROME-REPLACEMENT-CONTRACTS.md` in the
> TaleRender repo; adapter wiring at integration L6, talerender
> `172052d`). The shipped v6.0 copy of this document describes the
> opt-in era — Chrome as renderer of record, `cues`/`castsheet`
> Chrome-only, the golden-sheet procedure on Chrome — and is
> superseded by this rewrite in exactly those places. Behavioural
> claims trace to `template/tools/capture_native.mjs`,
> `template/tools/native_modes/`, `template/tools/cues_native.py`
> and `template/tools/castsheet_native.py` as wired.

The skill's renderer is **TaleRender**, a native Rust + wgpu
renderer that draws the staging with **no browser in the loop** —
no Chrome, no CDP, no SwiftShader/ANGLE. It implements the
engine's pipeline natively: the scene and character painters, the
composer chain (render → bokeh → bloom → output → GRADE), shadow
mapping, and the QA gate itself (the telemetry audit), then
finishes with the pipeline's own encode settings.

By the user's order of 2026-11-15, the native renderer is the
**default and only production renderer**. There is no per-invocation
backend selection to make: `tools/capture_native.mjs` is the
capture tool, invoked directly:

```bash
node tools/capture_native.mjs check
node tools/capture_native.mjs video renders/x.mp4
```

- Invoked directly, the adapter runs whenever `RENDERER` is
  **unset** or `native`. Under an explicit
  `RENDERER=<anything else>` it **refuses, exit 2** — a render's
  provenance is never ambiguous (the `RENDERER_SEL` guard in
  `capture_native.mjs`).
- The adapter **never falls back silently** — and for the modes
  Batch 1 changed there is no fallback to offer: `castsheet` is
  native, `cues` routes to a skill-side emitter, `preview` is
  retired (see Modes).

See `tools/CAPTURE-NATIVE.md` for the adapter's own reference.

## Status — read this first

**Native is the renderer of record.** The Chrome-replacement
wave's Batch 1 closed the native pipeline end to end: the
adapter dispatches `check` / `frames` / `video` / `sheet` /
`castsheet` natively, `cues` routes skill-side, and `preview` is
retired (contracts §1, rows 1–7). What the proof rests on,
stated with its evidence class:

- The data bridge for one complete short ("THE SOLDIER WHO
  DIDN'T KNOW THE WAR WAS OVER", 60.357 s, 1,811 frames) is
  complete; a bridge **rebuilt from current data** with
  `tools/bridge/build_bridge.py` passes the binary's own
  telemetry verdict (`FILM TELEMETRY: CHECK OK`, CR-B1-06) and is
  semantically identical to the repo's current film data. The
  Onoda **project's packaged bridge is stale** (pre-F2 film data;
  the binary refuses it by name) — re-bridging it is a Batch 3
  precondition, not a defect in the pipeline.
- The full 1,811-frame native render (CI lavapipe) was measured
  against the retired renderer's reference stills in a per-shot
  A/B over 60/60 pairs: PSNR min 19.36 / mean 23.02 dB (final
  render f021991), reported, never gated as equality (the
  references carry a q0.93 JPEG generation — see the clean-frames
  note below). A finished MP4 technical proof exists from the
  native frames (1,811 frames, 1080×1920, mux loudness
  −14.00 LUFS).
- `check` parity (CR-B1-04): the native report reproduces the
  retired check's line classes — shots 11/14 byte-identical,
  captions 71/73, 0 text diffs against the retired run — with the
  remaining deltas named in the seat record (the shot-line
  trailing field is a labelled substitution; see
  `tools/CAPTURE-NATIVE.md`). `sheet` geometry is identical
  (1316×1936; cross-renderer PSNR 22.47 dB). No EXCEPTION was
  proposed for either row.
- `cues` parity (CR-B1-05): `tools/cues_native.py` output is
  **byte-identical** to the retired page-produced `data/cues.json`
  on the Onoda fixture (629 B, 9/9 cues exact, with the two
  documented normalisations).
- `castsheet` (CR-B1-03) works on lavapipe (fixture 3/3, Onoda
  cast 5/5, catalog look 5/5) with three named gaps carried into
  Batch 2 (held-prop plates, two moods, look completeness — see
  Known limits).

Still open, stated plainly: **no PC RADV evidence yet** — every
native number above is CI lavapipe or this VM's software Vulkan,
and no performance claim exists. Determinism is proven on CI
lavapipe (repeated byte-identical probes); the RADV determinism
leg on the user's PC is still owed, and the first RADV
confirmation of the Chrome-free skill rides the user's PC
session. The independent Chrome-free production proof (a fresh
agent, Chrome unreachable, a complete NEW short) is Batch 3's
acceptance gate: **the default-flip commit lands only if it
passes** (contracts §4).

**Native frames are CLEAN.** By the user's recorded decision
(TaleRender compatibility contract §5, resolved (B)), native
masters carry **no deliberate q0.93 JPEG generation**. The
retired page capture transported every frame as a JPEG, so its
masters each carry one such generation; native frames go from
the renderer to the encoder as clean PNG. Consequences:

- A native-vs-retired A/B comparison carries a known,
  one-directional bias: the reference's JPEG generation counts
  as native "error", so the native side can only ever look
  *worse* than it is. The measured floor is content-dependent
  (≈51–58 dB on flat content, ≈42 dB on a detailed frame) — A/B
  numbers are reported with that floor stated, never gated as
  pixel equality.
- **The native golden is the native golden pack** (TaleRender
  repo, `docs/golden/NATIVE-GOLDEN.md`): clean-PNG references
  with recorded hashes, re-baselined deliberately and with the
  diff measured. The review sheet is a review deliverable, not a
  golden — there is no golden-sheet procedure on this path.
  "Golden" in every sense — definitions, baselines, ceremonies —
  is owned by `docs/GOLDEN.md`, which see.

## Requirements

- **The `talerender` binary.** Built only in GitHub Actions CI
  (repo `turjaun985123/talerender`); download the
  `talerender-binary` artifact from a green CI run. There is no
  local build step. **Era pairing:** the binary and a project's
  bridge data must come from compatible repo states — provision
  the binary from a CI run at or after the state the data was
  bridged and validated against, and set `TALERENDER_BIN`
  explicitly: the adapter's repo-checkout discovery fallback can
  silently select a stale build (in every local run of the
  integration wave, it did). A stale binary is safe but blocked —
  it answers the gate's telemetry call with
  `unknown argument: --film-telemetry`, no verdict line is
  printed, the capture refuses before rendering, and since
  Batch 1 the refusal prints the symptom and the
  `TALERENDER_BIN` provisioning remedy inline
  (`tools/native_modes/era_hint.mjs`). Exact provisioning
  commands and a one-line currency check live in
  `tools/CAPTURE-NATIVE.md` (prerequisite 1 and "Era pairing").
- **A Vulkan driver.** On the user's PC that is RADV (Radeon
  Vega 7) — the intended production driver. lavapipe/llvmpipe
  (software Vulkan) also works and is what CI and this VM use:
  it proves correctness, and **no speed claim is ever made from
  it**.
- **The project's film data** (below). No film data, no capture —
  the adapter refuses rather than guessing, and its refusal
  names the bridge step as the remedy.
- ffmpeg for finishing, as always. The finishing step is the
  pipeline's standing video encode (see Modes, `video`): x264
  slow CRF 18, `-threads 4`, BT.709 tags plus the `x264-params`
  triple, AAC 256k master (192k on `--draft`), faststart,
  `.part` discipline. (Not the TaleRender repo's standalone
  `film/finish.sh` — where its flags differ in detail, the
  adapter's set is the contract.)

## Film data — the bridge

The native renderer does not read `src/shots.ts`. A project is
bridged once, by transcribing its staging into film data:

- A **manifest** — `film.json` at the film-data root (or
  `scenes/film/film.json` in the repo layout), format
  `talerender-film` v1, naming every segment and its
  scene-format file. The adapter **requires** it and validates
  the whole bridge against it before anything runs: `fps` must
  equal the run's `FPS`; segment frame ranges must tile
  `[0, totalFrames)` exactly; `totalFrames` must equal
  `ceil(durationS × fps)`; every segment's scene file must
  exist; and every asset the binary's loaders read must be
  present — derived **from the data itself** by
  `tools/native_modes/filmdata_validate.mjs` (plates declared in
  `assets/plates.json`, the data's calendar/sign declarations,
  every caption strip named in the data; no film's asset names
  are hardcoded). A broken bridge fails up front with the full
  missing list — never as a panic mid-capture — and the manifest
  and the timing data must agree on the frame count, so the two
  halves of a bridge can't drift apart.
- `film/onoda.json` — timing, word anchors, caption chunks. (The
  filename is the binary's current one.)
- `film/assets/` — held-prop plates, caption strips, calendar
  plates, sign art, rasterised once (PIL) from the staging's own
  drawing recipes and the project's own fonts.
- The segment scene files carry the staging itself, transcribed
  under the f32 data law (every staged number round-trips as the
  exact f32 the source computed). The §15 evaluator in the
  binary consumes the scene format's clips/prefabs at load time
  (Batch 1, CR-B1-01).

Audio needs no bridge — the native finish muxes the project's
existing `data/mix.wav` unchanged.

### The two bridge routes

**Building a bridge for a project (the general route).**
`tools/bridge/build_bridge.py` in the TaleRender repo
(stdlib-only Python 3) assembles `<project>/native/` completely
from a project's own timing data plus a directory of transcribed
segment scene files:

```bash
python3 tools/bridge/build_bridge.py \
    --project <skill-project> --scenes <transcribed-scenes-dir> \
    [--skeleton <skeleton.json>] [--assets-dir <rasterised-pngs>] \
    [--film-data <prior-film-data.json>] [--anchors <anchors.json>]
```

It derives the manifest (segments, tiling, duration from
`data/lines.json` — never the mix duration), the film data
(lines, anchors resolved at bridge time from `data/words.json`,
caption chunks from `script.json` caps), the plates manifest and
`MANIFEST-SHA`, then **self-verifies three ways**: the P4
data-driven adapter semantics, the repo validator as a
subprocess, and the binary's own `FILM TELEMETRY: CHECK OK`
verdict (skippable only with `--no-telemetry`, which prints the
skip). It refuses to overwrite a populated bridge without
`--force` and never touches an operator-dropped
`native/talerender` binary. A `talerender-skeleton/1` report
(from `tools/export/export_project_v2.mjs`) is accepted as a
primary input where it covers a need; its `owes` list is carried
into the manifest's bridge block as the named manual remainder.

**Packaging film data the repo already holds.**
`tools/bridge/package_bridge.py` (stdlib-only Python 3) packages
the repo's authored film data into a project's `native/` layout
and self-verifies check-for-check against the adapter's
pre-validation:

```bash
python3 tools/bridge/package_bridge.py \
    --repo ~/workspace/talerender --project /path/to/project
```

It assembles the `film.json` manifest (converted from the repo's
`scenes/film/film.json`, every adapter-read field carried
verbatim), the segment scene files at the paths the manifest
names, `film/onoda.json` and the whole `film/assets/` tree copied
byte-for-byte, and a `MANIFEST-SHA` recording the sha256 of every
packaged file. It refuses to overwrite a populated `native/`
without `--force`, and never touches an operator-dropped
`native/talerender` binary.

**Honest scope — the manual remainder (CR-B1-06 §7).** Neither
tool creates a transcription: the segment scene files (§15
staging, draw-body animation, 3D geometry, camera motion,
grades) remain per-film authored work — the builder assembles a
bridge *from* a transcription. Rasterisation (plates, caption
strips, calendar/sign PNGs) is PIL work upstream of the builder,
which copies rasterisations and fails loudly naming any it
cannot find. Caption `fit` for brand-new chunks is carried from
prior data or assumed 1.0 **with a printed count** until a
measuring pass runs. Anchor *names*, `filmLook` and LUFS are
authored/measured elsewhere. Clip events (`shot.events[]`) are
emitted empty unless the transcription carries clip-instance
data — never fabricated. The prerequisites land in this order:

1. **Binary first.** Get the `talerender-binary` artifact from
   a green CI run (see Requirements) and make it discoverable —
   `TALERENDER_BIN`, or the binary dropped at
   `<project>/native/talerender`. A bridge with no current
   binary to read it captures nothing.
2. **Bridge second.** Build or package it; its self-verification
   must pass before the adapter is pointed at the project.
3. **Capture last.** Run `check` first, so the telemetry gate is
   the first thing the new path meets.

An existing project created before the native pipeline — old
tool copies, a stale packaged bridge — takes the retrofit route
(Batch 2, B2-08): re-bridge via `build_bridge.py` + package,
swap the tools, report. Until a project's staging has been
bridged, the adapter refuses it **by name, with the bridge step
as the remedy** — there is no other capture route to suggest.

### The bridge procedure — operator detail (moved from SKILL.md §5 step 4, 2026-11-16)

The summary above is the route; this is the full procedure the router
used to carry. It is followable end-to-end from here; every command
named exists in the TaleRender repo (`TR` = the repo checkout, e.g.
`~/workspace/talerender`). Audio needs no bridge — the native finish
muxes the project's `data/mix.wav` unchanged.

*Bridge inputs — assemble all four before running the builder:*

1. **The project's timing data** (SKILL.md §5 steps 1–2 done):
   `script.json` plus `data/lines.json` and `data/words.json`. The
   builder reads all three and refuses by name when one is unusable.
2. **Transcribed segment scenes**: a directory of `*.scene.json`
   files, one per segment, each carrying its `shot` block (`shot.at`,
   `shot.duration`, `shot.cues[]`). This transcription is authored
   bridge work — the builder assembles scenes, it does not transcribe
   `shots.ts` itself, and it fails loudly when the directory holds no
   scene files. Held-prop plates a scene declares must carry their
   `x0`/`y0` origin in the scene data (or in the assets `plates.json`)
   — there is no default origin. Cue types in `shot.cues[]` must come
   from mix.py's closed FX vocabulary; clip *event* names belong in
   `shot.events[]`, never in cues.
3. **Rasterised assets** (`--assets-dir`): one PNG per held-prop
   plate, one caption strip per chunk (`cap_000.png`, `cap_001.png`, …
   in caption order), and a PNG for every calendar/sign item the film
   actually declares (below). The builder **copies** rasterisations;
   it cannot create them — rasterising plates/strips from drawing
   recipes is the PIL job whose reference implementation is the repo's
   `film/gen_assets.py`. A missing rasterisation fails the build with
   the full missing list.
4. **(Optional) a skeleton report**: `node
   $TR/tools/export/export_project_v2.mjs <project-dir> <out.json>`
   writes `<out.json>` plus a `talerender-skeleton/1` report (default
   `<out basename>.skeleton.json` beside it). Where the skeleton covers
   a need it is the builder's *primary* input — shot times, frame
   tiling, segment→lines, set identity, atmosphere presets —
   cross-checked against the scene files, with any disagreement
   printed; its `owes` list (the named manual remainder: draw-body
   animation, 3D geometry, package authoring) is carried into the
   manifest's bridge block. Cues are never taken from the skeleton;
   the scene files' `shot.cues[]` stay the cue source of truth.

*Word anchors.* Declare them with `--anchors <file>`: either a JSON
object `{"<name>": <seconds>}` used verbatim, or a list
`[["<word>", <line>], …]` resolved against `data/words.json` with the
`Wd()` rule (the anchor's key becomes `<word><line>`). Anchors also
carry over from a `--film-data` prior and from `anchors{}` objects
inside the scene files (an explicit `--anchors` entry wins over both).
With no anchors from any source the builder prints a warning — staging
that reads anchors will fail by name in the binary.

*Calendar/sign declarations — declare only what the film has.* The
film-data keys `calendarYears` / `calendarDark` / `sign` are
**optional declarations**, not requirements: pass `--calendar-year
<YYYY>` (repeatable), `--calendar-dark <file.png>` and `--sign
<file.png>` only when this film's scenes actually use a calendar
sequence or a sign, or let a `--film-data` prior that itself declares
them carry them over. **Never invent values for a film that has
none** — a bridge without the keys loads as an empty calendar / no
sign, while a present-but-wrong-typed key still fails by name.

*Build command* (from the project folder; `--out` defaults to
`<project>/native`):

```bash
TR=~/workspace/talerender
python3 $TR/tools/bridge/build_bridge.py \
    --project . --scenes <transcribed-scenes-dir> \
    --assets-dir <rasterised-assets-dir> \
    [--skeleton <skeleton.json>] [--anchors <anchors.json>] \
    [--film-data <prior-film-data.json>] \
    [--calendar-year <YYYY> ...] [--calendar-dark <file.png>] \
    [--sign <file.png>] [--force]
```

Caption `fit` is **measured** by the builder, never assumed:
PIL/FreeType measures each chunk's text at 88 px against the caption
font (`--caption-font`, else the project's `fonts/Inter-Black.otf`,
else `$TALERENDER_CAPTION_FONT`) and writes `fit = min(1, 960 / rawW)`
per chunk; a `--film-data` fit survives only as a cross-check (a
disagreement > 0.005 prints a warning and the measured value wins). If
fit cannot be measured (no Pillow, no font) the build **fails closed**
with a named error; `--allow-assumed-fit` is the explicit,
loudly-recorded escape (the manifest records `bridge.captionFit.mode =
"assumed-1.0"`) — do not use it for a master without reporting it.
Pillow must be importable by the python that runs the builder. (The
adapter-side statement of the same measurement is in
`tools/CAPTURE-NATIVE.md`, "Film data layout".)

*Outputs* (under `native/`): `film.json` — the `talerender-film` v1
manifest, carrying `"driver": "scene-sequence"` (this field is what
routes the binary to the generic scene-sequence driver and generic
telemetry; a manifest without it stays on the legacy staging — see
`tools/CAPTURE-NATIVE.md`) and a `bridge` block recording the
caption-fit provenance (`bridge.captionFit`: mode, measurer, font,
font MD5, `chunksRevisedVsFilmData`); `MANIFEST-SHA` — sha256 of every
built file; `scenes/film/*.scene.json` — the segment scenes with cues
normalised and `shot.events[]` ensured; `film/onoda.json` —
duration/fps/frames, lines, anchors, caption chunks (measured `fit` +
`strip` names), and the calendar/sign keys **only when declared**;
`film/` + `film/assets/` — `plates.json` (talerender-plates manifest
shape) and every PNG the data names.

*Verification — the builder self-verifies in three legs and prints
each verdict:* (a) its own adapter-semantics check (assets derived
from the data itself); (b) the repo validator (next paragraph) — run
only when `--out` is the project's own `native/`, otherwise printed
SKIPPED; (c) the binary's own verdict: `talerender --film-telemetry
<native>/film` must print `FILM TELEMETRY: CHECK OK` (skipped only
with `--no-telemetry`, which prints that it skipped — a bridge whose
telemetry leg never ran is not verified). Exit codes: 0 = built and
every non-skipped leg passed; 1 = build or a verification leg failed,
named; 2 = usage error / refusal (e.g. `native/` already populated
without `--force`; `--force` rebuilds only the managed paths
`film.json`, `MANIFEST-SHA`, `scenes/`, `film/`). Then validate
standalone, any time:

```bash
python3 $TR/tools/integration/validate_native_project.py .
# → RESULT: OK (exit 0) / RESULT: FAILED (exit 2)
```

**A fresh bridge is not STALE.** A bridge whose film data declares no
calendar/sign is current-generation and must pass with no `STALE` in
the output. `STALE BRIDGE` means exactly two things now: the bridge
files drifted from `MANIFEST-SHA` (edited or partially regenerated
after building — remedy: re-bridge with `--force`, never hand-edit
`native/`), or `assets/plates.json` is the legacy flat shape. A
*missing* `MANIFEST-SHA` is only FLAGGED (integrity not verifiable).
(The adapter's statement of these validator semantics is in
`tools/CAPTURE-NATIVE.md`, "Film data layout".)

*Failure remedies (each names its cause in the output):*
`rasterised assets not found` → rasterise the named plates/strips into
`--assets-dir` (input 3) and re-run; `caption fit cannot be MEASURED` →
make Pillow importable or supply the font (above); a plate `has no
origin` → add `x0`/`y0` in the scene data or the assets `plates.json`;
a cue type outside the FX vocabulary → fix `shot.cues[]` in the
transcription (event names go to `shot.events[]`); telemetry leg `no
talerender binary found` → provision the binary (SKILL.md §0) or pass
`--talerender-bin`; the binary's guard `film data is not staged by the
legacy driver (missing anchors: …)` → the manifest the binary
discovered carries no `driver` field, so the film took the legacy path
— re-bridge so the manifest carries `"driver": "scene-sequence"`; a
caption WIDTH failure in the audit (strip ink > 850 px) → re-chunk the
line in `script.json` `caps` and re-bridge — a fit correction cannot
fix width. (`package_bridge.py` is the other route: it packages film
data the repo already holds into a project layout and self-verifies it;
it creates no new film data.)

**Re-bridge after any staging change**: check, cues, frames and video
all read the film data, so a stale bridge silently outvotes your
`shots.ts` edits exactly like a stale bundle does. The bridge is done
when the builder exits 0, the standalone validator prints `RESULT:
OK`, and `node tools/capture_native.mjs check` prints `CHECK OK`.

## Modes

Same command words as always, through
`tools/capture_native.mjs`:

| Mode | Native behaviour |
|---|---|
| `check` | **✓ — the gate.** Runs the film telemetry audit (`talerender --film-telemetry … --tables`) and prints the full parity report (`tools/native_modes/check_mode.mjs`): duration, renderer provenance, shot list, captions, CAST, the audit lines, and the script.json-corrected caption audit, then `CHECK OK` / `CHECK FAILED`. Caption WIDTH/FIT count toward the verdict only under `CAP_CHECK=strict`. Exits 0/1, or 3 when telemetry could not run at all. **The verdict gates capture** (see Failure behaviour). No GPU needed for the audit itself. |
| `frames` | **✓** Renders frames from the film data (`talerender --film … --from/--to`) after the telemetry gate. Output is clean PNG, named `t<time>.png` (e.g. `t1.20.png`). Requested times snap to the 1/fps frame grid; when a time moves, the adapter prints the mapping. Frame(t) is a pure function: chunked/interrupted runs resume by skipping frames already present (after an integrity check), and chunking never changes a frame. |
| `video` | **✓** Telemetry gate, full frame render, then finishing: x264 slow CRF 18, `-threads 4`, BT.709 tags plus the `x264-params` triple, the project's `data/mix.wav` muxed as AAC 256k (draft: veryfast CRF 23, AAC 192k), faststart, `.part.mp4` renamed on success — the pipeline's standing master contract; the frame source is an image2 sequence of clean PNGs. A `<out>.render.json` provenance sidecar is written after a successful rename. |
| `sheet` | **✓** A review contact sheet assembled from native frames (per-sample JPEG at ffmpeg `-q:v 2`, the tiled sheet at `-q:v 3`, fixed 250×86 label box, sans-first label font), with the film-telemetry audit printed after tiling, report-only (`tools/native_modes/sheet_mode.mjs`). An audit that cannot run fails the sheet (exit 1) — a sheet never certifies an audit it did not run. The sheet is a review deliverable; the native reference set is the native golden pack, not a sheet. |
| `castsheet` | **✓** Native staging as scene data, rendered per item by the binary (`tools/native_modes/castsheet_mode.mjs` + `tools/castsheet_native.py`): one `<kind>-<id>.jpg` per pose/mood/look/held prop (77 catalog items) or per project-cast character (kind `cast`), plus the labelled `castsheet.jpg`. It doubles as the library-preview generator — `library/previews/<kind>-<id>.jpg` is "the name castsheet writes" (`scripts/library_check.py`). Held items with no native plate are skipped **by name**, never faked. |
| `cues` | **Routing (not a render).** Cues are authored data: the adapter prints the route to the skill-side emitter `tools/cues_native.py` — which writes `data/cues.json` from the project's bridge/scene data in the exact shape `mix.py` / `build_cues` consume — plus the freshness state of any existing `data/cues.json`, and exits 1. Clip events go to a `clip-events.json` sidecar, never into `cues.json`. An unbridged project fails in the emitter, naming the bridge step. |
| `preview` | **Retired.** It only ever served the project page for a browser; it was never a production step. The native review deliverables are `sheet` / `frames` / `video`. The mode answers with that explanation and exit 1. |

The non-capture pipeline steps never involved a renderer and are
unchanged: project build (`bun run build` — TypeScript
compilation), `voice.py` / `words.py` / `mix.py` / metadata
(Kokoro / Whisper / numpy).

## Failure behaviour

The native backend fails **closed and out loud**:

- **Telemetry failure fails the capture.** The verdict is the
  stdout line `FILM TELEMETRY: CHECK OK` / `CHECK FAILED (…)`.
  Old binaries exit 0 on pass, fail and error alike; new binaries
  agree with the line (0/1, 3 = could not run — spec
  `EXIT-CODES-W02` in the TaleRender repo). The adapter accepts
  both generations, passes only on an OK line with exit 0, tests
  FAILED before OK, and treats a `CHECK FAILED` line, a
  line/exit-code disagreement, an error, or no verdict line at
  all as a failed gate: it stops `frames`/`video`, prints the
  itemised failures, and exits non-zero. There is no flag to
  render past a failed gate, and a partial frame directory is
  never presented as a finished capture. A missing verdict line
  additionally prints the era-pairing diagnosis and the
  `TALERENDER_BIN` provisioning remedy
  (`tools/native_modes/era_hint.mjs`).
- **Changed modes answer, never reroute.** `cues` prints its
  emitter route and exits 1; `preview` prints its retirement and
  the replacement deliverables and exits 1; `castsheet` failures
  name the missing prerequisite (binary, generator, plates) and
  exit 1. None of them suggests another backend — there isn't
  one.
- **Missing prerequisites refuse, named.** No binary, no Vulkan
  device, or no film data for the project → the adapter says
  which one is missing and stops. An unbridged project's remedy
  is the bridge step (build or package), named in the error. It
  does not improvise film data from `shots.ts` at capture time.
- Finishing keeps the `.part` discipline: a killed or failed
  encode leaves a `.part.mp4`, never a truncated master under
  the final name; a failed encode writes no provenance sidecar.

## Known limits (native path)

- **Held-prop plates (castsheet gap G1).** The native painter
  takes held props only as pre-rendered plates; the retired
  page's 36 procedural prop painters are not ported. Of the
  catalog's 36 held items, only the props the film bridge
  already proved as plates (paper/leaflet/book/coconut class)
  render today; the rest are skipped **by name** in the mode's
  summary. Closing this is the Batch 2 plate-generator seat
  (B2-10); until then it is a named gap, not a silent one.
- **Two moods missing (gap G2).** `puzzled` and `deadpan` have
  no variant in the native painter's mood set (17 vs the
  staging's 19) and would render neutral; the castsheet
  generator flags them `nativeMoodFallback` in its manifest so
  no consumer mistakes the frame for the named mood. The port
  is Batch 2 seat B2-09, byte-probe gated.
- **Look completeness (gaps G3/G4).** The native character node
  consumes a subset of look fields; the rest (e.g. `patCol2`,
  dots/stamps, hair colour, freckles/blush-class extras, v6
  appendage fields; only some hat/neck/pattern families) are
  dropped at staging and **recorded per item** in the cast
  manifest (`droppedLookFields`). B2-10 assesses port-vs-exception
  per feature.
- **Caption measurement enters as data.** Chunk widths (and
  therefore `fit`) are measured with PIL against the project's
  own font file, not Skia's metrics. On the bridged film the two
  measurers differed by at most 0.15 px and no caption-audit
  verdict flipped — but the limit is structural: only an
  over-wide chunk's fit factor can differ. What is measured is
  what is shown: the film's caption strips are the PIL assets
  themselves. A bridge built without a prior fit source assumes
  `fit` 1.0 for new chunks and prints the count (CR-B1-06).
- **Captions, the calendar overlay and the film fades are
  CPU-composited** after readback — they are 2D canvas overlays
  in the staging too, and are composited with the staging's own
  transforms.
- **The bokeh depth path defaults to lossless `Rgba8Unorm`
  storage**; HalfFloat packed-depth storage is driver-sensitive
  (llvmpipe truncates ~1 ulp; RADV fp16 rounding is unverified).
  `TALERENDER_DOF_DEPTH_FORMAT=halffloat` restores the exact
  BokehPass configuration on a driver that has been proven.
- **One bridged film so far.** Every limit of the bridged film's
  transcription (declared in the TaleRender repo's integration
  record) is a limit of the native path until a second film
  exercises more of the engine. The Batch 3 proof film is that
  second exercise.
- **Shot notes are staging-side only.** The native `check`
  report's shot lines carry the tables' set/atmosphere where the
  retired report carried the authored free-text note; closing
  that fully means carrying shot notes in bridge data
  (CR-B1-04 residual).
