# CHANGELOG — Tall Tale Shorts skill

## v7.1 — continuous camera travel (Chrome edition)

- Added reusable Hermite camera-path sampling and `Shot.transitionIn` for
  authored travel through a shared connector world. The incoming shot's
  transition callback owns the world render; the camera pose is sampled
  continuously, then control passes to the shot's normal draw.
- Added endpoint/timing validation and `OP.transitions()` metadata. Capture
  `check` now prints each route's span and number of path keys.
- Reworked the Chrome template example to demonstrate tracking through
  connected locations. Direct cuts remain the default for unrelated places
  and time jumps; the engine does not interpolate unrelated scene geometry.
- Root cause addressed: shot boundaries previously switched directly from
  one independently drawn shot to the next, with no shared camera route.

> **Edition note — Chrome edition (2026-11-17).** By the user's ruling of
> 2026-11-17, Tall Tale Shorts ships in two editions from one tree: the
> native TaleRender edition (`tall-tale-shorts`, `renderer:
> native-talerender`) and this Chrome edition (`tall-tale-shorts-chrome`,
> `renderer: chrome-gpu`). The editions differ only in renderer backend
> and edition text. This edition restores the Chrome capture backend
> (`tools/capture.mjs` with the GPU ANGLE route) that v7.0 retired from
> the native edition. The changelog below is the shared history of both
> editions through v7.1 and is unedited — in particular, the v7.0 entry's
> account of Chrome's removal describes the native edition's flip and
> stands as the historical record.

## v7.1 — the v7 programme lands on the native tree (P0–P3 + reconciliation)

The first v7 programme release: the P0–P3 work (built on the Chrome-era
lineage) reconciled onto the flipped v7.0 native tree and re-verified end
to end (reconciliation wave, 12 seats + audit; board
BOARD-RECONCILIATION.md in the programme records).

- **Golden law (P0):** no stored render hash is gated anywhere; the only
  golden is the relational geometry golden (cold frame ≡ sequential
  frame; the loader rejects stored hashes). `docs/GOLDEN.md` is the
  single owner of the law. D1 phase-sign fix (crawl/swim/dance/push/pull
  signed assertions), D2-core skill-root resolver, D3 narration-pricing
  contract (register-bound; L1 factor 1.15 landed in P3 after the refit
  formally triggered it — digit register −9.04% pre-correction, all
  leave-one-out residuals inside ±7% after).
- **QA (P1a):** `colour_check.py` + Gate V (`video_qa.py`) ship; the
  pale/faded investigation localised the drift to grade/atmosphere
  (top-end compression + scene midtone lift), not the renderer — the
  complaint stays open pending a second native film. Gate V's thresholds
  are REF-PROVISIONAL (calibration debt T-29-1): its FAIL on the Onoda
  master is a calibration statement, not a film verdict.
- **Library + examples (P2):** LIBRARY 479 → **502** (22 hat/neck/extra
  items indexed + ex07); the index is the single metadata truth.
  `solveCanvasAnchor` fixes the D4 canvas-overflow class at the engine.
  All 7 shipped examples carry executable scene files; the formal gate
  verdict on this tree is **EXAMPLES GATE: PASS (7/7)**.
- **Painter (P3):** FACE_TABLE migration (2,152 fixture cells,
  byte-identical at defaults), head contour + ink ring, builds as ratio
  sets, bodyPitch channel, the wing channel, opt-in blink layer, crawl
  re-authoring, root-motion census corrections — plus live defect F-1
  (repaint-key rounding skipped repaints) found and fixed. The M3
  caption-zone gate caught real staging in ex03/ex04/ex06/ex07; the
  examples were RE-STAGED (camera-only), never exempted.
- **Router (reconciliation):** SKILL.md restructured to ≈3,490 words as
  a pure router (era detail moved to the deep docs it points at);
  `docs_check` now gates version identity (frontmatter is the single
  stamp) and the word budget.
- **Selftest fix (audit):** `qa_visual.py` now sets NODE_PATH for its
  geometry-golden subprocesses, so a plain `bash scripts/selftest.sh`
  passes leg 15a on a clean machine (previously it failed
  deterministically on a healthy tree).
- **Open, honestly:** the Rust painter does not yet implement five
  TS-painter behaviours (wing painter, authored/ambient blink semantics,
  bodyPitch channel, shortest-arc blends, face channels incl. brow/ears/
  hair/flip/sweat gradation) — port specs are written
  (RUST-PARITY-SPECS.md, programme records) and the shipped binary's
  behaviour is unchanged from v7.0 in those areas; the dizzy-eye
  divergence (TS spiral glyph vs Rust fall-through) is an open decision
  item (D-5F). `legacy/chrome-capture/` is retained byte-for-byte — it
  is the backend source of the forthcoming Chrome-GPU edition (two
  editions, one tree).

## v7.0 — the native renderer (Chrome removed)

> **Release verification — remediation wave (filled by R2-06 from
> wave evidence; flip-time slots stay open until the lead flips).**
>
> **Why there was no v7.0 in the parent wave:** the Chrome-replacement
> wave (talerender HEAD `9743850`) proved the Onoda film Chrome-free
> (CI proof run 43750140530 PASS; 1,811/1,811 frames byte-identical;
> `CHROME-EXEC-LOG: EMPTY`) but its acceptance FAILED for new films —
> the film driver and telemetry were hardcoded to Onoda and a new
> short died at check (`film.rs:3726` panic, `no entry found for
> key`). No flip, no bump, no sync. The remediation wave (user
> approval 2026-11-16, contracts `REMEDIATION-CONTRACTS.md`) closed
> that blocker; this entry is its record.
>
> **Batch 1 evidence (landed, talerender commits):**
> - `093f40d` — generic scene-sequence film driver (`src/filmseq.rs`,
>   R1-01) + generic telemetry (`src/filmtelemetry.rs`, R1-02) +
>   loader decoupling (R1-03: `calendarYears`/`calendarDark`/`sign`
>   optional, never invented) + camera roll R-A7 (R1-04) + the §1.4
>   legacy-entry guard (a mis-bridged film now gets a NAMED error,
>   exit 3 — never the old exit-101 panic) + colour flat-quad loader
>   fix. Local gates at landing: build green; module tests 28/28;
>   Onoda `--film-telemetry` CHECK OK on the legacy path.
> - `5bc1b30` — bridge/validator tools (R1-03 + R1-10):
>   `build_bridge.py` stamps `"driver": "scene-sequence"` and writes
>   MEASURED caption fit (Pillow; LC: 1 of 43 fits changes, 0.9233;
>   Onoda control 73/73), never assumed 1.0 and never invented
>   calendar/sign; validator no longer mislabels a fresh bridge
>   STALE (self-test 9/9).
> - `9469b04` — seat notes CR-R1-01/02/03/04/10 (+ measurement report).
> - `67fd9ef` — R-W5 texture painters ported (R1-05): siding, brick,
>   dirt, sand, facade — all five, no substitutions; scene+scenefile
>   tests 73/73 incl. painter pins; golden verify 17 OK / 0 STALE.
> - `01a941a` — repo hygiene (Cargo.lock gitignored; repo law).
> - CI at `67fd9ef`: CI 43804026408 — Build/Test/Smoke SUCCESS at
>   step level (run conclusion failure = ONLY the quota-red
>   "Upload frame artifact" step, standing pattern); Tools CI
>   43804026272 SUCCESS (also 43803393927 SUCCESS at `9469b04`).
> - Skill-side Batch 1 landings (in the shipped v6.0 tree, pre-flip):
>   R1-09 checker exemptions — `library/preview-exemptions.json`
>   (53 T4 items, 53 distinct reasons, R-A6); post-landing census
>   114 rendered / 74 kind-exempt / 53 exempt-with-reason / 238
>   pending, `LIBRARY OK` (479). R1-06 `template/tools/text_plates.py`
>   + 6 specs (7 plates deterministic, R-W6). R1-07
>   `scripts/world_stage.py` + `validate_stage.py` (R-W1..W4;
>   35/35 valid, 0 f32 violations; GENERATED 21 / SHELL-ONLY 14 /
>   BLOCKED 40 at install). R1-08 `template/tools/poster_stage.py` +
>   `validate_posters.py` + probe fixtures (R-A1..A5; GENERATED 2 /
>   RECORD-ONLY 164 / BLOCKED 77 at install). `LIBRARY OK` (479)
>   after all landings.
>
> **Batch 2 evidence (landed):** talerender commits `e6ace6b`
> (filmtelemetry: pass the real scene path to `load_root` — R2-03
> finding), `b8541c4` (LC proof fixture: re-bridged Lighthouse Cat
> + proof-lc workflow, R2-05/R2-03), `661956a` (validator requires
> numeric startS/endS per segment, R2-10 D3), `47d9ca2` (seat notes
> CR-R2-01..10 + bridge README correction). Lead fixes at
> integration, each proven at landing: doctor D1/D3 (fresh-bridge
> STALE mislabel removed; R2-10 repro fixture DOCTOR OK exit 0),
> selftest D4 (leg-6 `--force` + refusal branch), qa_visual F-B1
> (sheet-md5 freshness guard), era_check taxonomy (exit 101 →
> named engine-defect FAIL). Skill-side: SKILL.md §0 symptom patch
> (R2-02) + §5 step-4 bridge procedure (R2-01); `era_hint.mjs`
> replaced (self-test PASS in place); CAPTURE-NATIVE.md B1–B3
> spliced, STAGED banner retired; `world_stage.py` +
> `validate_stage.py` replaced (35/35 world scenes valid);
> v6-legacy scripts moved into `legacy/chrome-capture/`. R2-03
> re-bridge: driver field in, invented calendar/sign data gone,
> plates declared (s03 lens-cloth, s08 oil-can), captions
> re-chunked 43→46 measured (max 809 px), validator RESULT OK;
> canonical `--film-telemetry` on the re-bridge: CHECK OK. R2-07
> failure modes: 28 PASS / 2 minor FAIL / 1 env-blocked; all six
> B3-04 FAILs verified FIXED; zero Chrome launches (shim log
> empty). R2-08 grep audit: production-surface Chrome references
> = 0 in both repos (2,011 hits, all quarantine/guard/historical).
> Post-integration: `LIBRARY OK` (479 items).
>
> **Acceptance gate (contracts §5 — BOTH legs, no partial credit):**
> (a) Onoda census: post-remediation census run **43808791603**
> at talerender HEAD `47d9ca2` (conclusion success) — hashes
> harvested from the run log and diffed against the pre-wave
> census (run 43797684898 at `9743850`): **IDENTICAL: 1811/1811,
> DIFFERING: 0, CENSUS DIFF: PASS** (`diff_census.py` exit 0; the
> post-census file is byte-identical to the pre-census file). The
> census run's own telemetry: `FILM TELEMETRY: CHECK OK`.
> (b) Lighthouse Cat proof: CI proof run **43808795644** at HEAD
> `47d9ca2` (conclusion success) — the run's own §5(b) summary:
> onoda_check success; lc_check / lc_frames / lc_sheet / lc_video
> success (adapter exits all 0); lc_castsheet success
> (informational); `FILM TELEMETRY: CHECK OK` from the GENERIC
> telemetry (header carries the film's own title, "The Lighthouse
> Cat's Last Shift"); `CHROME-EXEC-LOG: EMPTY`; draft MP4
> produced (h264 + aac, 39.040 s vs 39.05 s authored, ±0.60 s).
> Both legs verified first-hand from the runs' logs by the flip
> lead before this commit.
>
> **B-1 port + post-port gates (flip-time HEAD):** the v7
> programme's P2 audit found the TS painter's D4 canvas-anchor
> (`solveCanvasAnchor`) missing from the Rust painter — high-lean
> held states painted off-canvas natively (examples item ex07,
> held lie: `CANVAS OVERFLOW: Finn … right=681`,
> `FILM TELEMETRY: CHECK FAILED`; reproduced first-hand by the
> flip lead on the CI-built `47d9ca2` binary, exit 1). The flip
> was sequenced AFTER the port so the shipped binary contains
> the fix. Port: `c6db762` (envelope rebuilt from the Rust
> painter's own geometry; minimal in-canvas translation; card
> counter-offset at both placement sites; no paint-cache key
> change) + `2ef6f28` (the port's own unit-test premise
> corrected — the pose engages the anchor in both axes, as in
> TS; test-only). Post-port gates at the flip-time HEAD: CI run
> 43867324835 at `2ef6f28` SUCCESS (Build/Test/artifact uploads,
> zero failed steps); ex07 telemetry on the post-port binary —
> `CANVAS OVERFLOW: none`, `FILM TELEMETRY: CHECK OK`, exit 0,
> with ZERO example-side changes; Onoda census run 43867793062
> at `2ef6f28` — **IDENTICAL: 1811/1811, DIFFERING: 0,
> CENSUS DIFF: PASS** against the post-remediation census (run
> 43808791603), the census run's own telemetry CHECK OK;
> determinism run 43869944100 at `bc12a5c` —
> `DETERMINISM: PASS` (the pack's labeller first had to be
> repaired in `bc12a5c`: since V2 WP3 the film render prints
> the canonical `adapter:` line and the pack only accepted the
> legacy `renderer:` prefix — it had refused every run since
> V2, proven identical at `47d9ca2`; harness-only repair,
> mirroring bench_lab); golden verify 17 OK / 0 STALE /
> 0 MISSING (local).
>
> **Flip-time binary:** talerender HEAD `bc12a5c` — CI run
> 43869916066, `talerender-binary` artifact, sha256
> `244397864cb0f96e8d7d669bce851281fbb9f8eead70d3acdf2948a14467697f`,
> provisioned into `~/talerender-bin/talerender`. The `bc12a5c`
> CI binary is byte-identical to the `2ef6f28` CI binary (same
> sha256; `bc12a5c` is a tools-only harness commit), so the
> census and ex07 evidence above measures exactly this binary.
> Era checks re-run against it at the flip: `--version` runs;
> legacy-path `--film-telemetry` on the Onoda film →
> `FILM TELEMETRY: CHECK OK` (exit 0); generic-path telemetry
> on the re-bridged Lighthouse Cat → `FILM TELEMETRY: CHECK OK`;
> adapter currency probe → `OK — the film-telemetry mode is
> recognised`. NO earlier staged binary was used.
> **Default-flip commit:** `f4f26ec` on
> `turjaun985123/tall-tale-shorts` main ("Tall Tale Shorts
> skill v7.0") — one separate commit, landed LAST, carrying
> SKILL.md, CHANGELOG.md and
> template/tools/castsheet_native.py. The pre-flip landings
> (the native adoption layer + remediation Batch 1/2
> skill-side changes, 118 files) ride their own commit
> `7ba851b` ("Tall Tale Shorts skill v6.0") immediately
> before it, never inside it. The README stamp rides this
> completion commit instead of the flip commit: the shipped
> README had never been stamped past 5.0 (the v6.0 stamp
> existed only in the local tree and was never synced), so
> its 5.0 → 7.0 correction is recorded here, not smoothed
> over.
> **GitHub sync** (standing per-version script; `gh api user` =
> `turjaun985123` verified BEFORE the sync):
> `Pushed skill v7.0 to turjaun985123/tall-tale-shorts (main).`
> Remote verified after the push: SKILL.md reads
> `version: 7.0`; the mirror `.gitignore` still excludes
> `library/previews/` and `style-sheet.png`; the remote tree
> carries 0 `library/previews/` entries and no root
> `style-sheet.png`.
>
> All render proof in this wave is lavapipe/CI; the first RADV
> confirmation of the Chrome-free skill rides the user's PC
> session — stated here, not smoothed over.

v7 replaces the renderer. Tall Tale films are now captured by
**TaleRender** (native Rust + wgpu) through
`tools/capture_native.mjs` — the default and only production
renderer. **No step of making a film launches Chrome.** This is a
breaking release: the capture tool, the project layout, and the
binary-provisioning contract all change under existing projects.

### What the remediation wave added (the v7.0 blocker fix)

- **Generic film driver (`filmseq`).** `--film` / `--film-telemetry`
  fork on the project manifest BEFORE any film data loads: a
  manifest carrying `"driver": "scene-sequence"` takes the generic
  path — segments staged from the film's own scene files, captions
  overlaid by the film path's exact rule, the manifest's own title
  in the banner. A manifest with no driver field takes the legacy
  path, unchanged — Onoda's established references are protected by
  construction and still proven by census.
- **Generic telemetry (`filmtelemetry`).** The same verdict line
  (`FILM TELEMETRY: CHECK OK` / `CHECK FAILED`) and report shape
  from the film's own data: shot table from manifest segments,
  caption audit from the film's captions (width ≤ 850 px, fit ≥ 0.68
  floors), overflow/continuity from scene cutouts sampled at 0.25 s.
  No anchor names, no hardcoded shot ids.
- **Loader decoupling.** `calendarYears` / `calendarDark` / `sign`
  are optional and data-driven: absent means no calendar / no sign,
  never invented data; present-but-wrong-type still fails by name.
  `build_bridge.py` emits those keys only when a film actually
  declares them.
- **Legacy-entry guard.** Legacy staging meeting non-Onoda data
  returns a named error naming the scene-sequence bridge remedy —
  the parent wave's exit-101 panic class is closed.
- **Camera roll (R-A7).** Optional `roll` on camera + keys
  (Z-rotation after look-at); absent roll is byte-identical to the
  pre-amendment format (probe-gated).
- **Texture painters (R-W5).** siding, brick, dirt, sand, facade
  ported to the native texture registry — all five, no
  substitutions.
- **Caption fit is measured**, at bridge time, with the real font
  measurer — never assumed 1.0.
- **Preview rulings landed (R-W1..W6, R-A1..A7).** World staging
  generator, poster generator + one canonical probe-fixture set,
  generalised text-plate path, and the checker's per-item
  `previewExempt` mechanism (53 T4 items exempt WITH reasons).
  Generatable is not generated: the strict-previews census is
  reported as built, not rounded up.

### The capture pipeline, mode by mode

- **`check` — REPLACE-NATIVE, parity-verified (CR-B1-04).**
  `tools/native_modes/check_mode.mjs` runs
  `talerender --film-telemetry --tables` and prints the full
  report the gate has always printed (duration, provenance, shot
  list, captions, CAST, audit lines, corrected caption audit,
  `CHECK OK`/`CHECK FAILED`). Caption WIDTH/FIT count toward the
  verdict only under `CAP_CHECK=strict`. Exits 0/1, or 3 when
  telemetry could not run. Disclosed substitution: a shot line's
  trailing field is the tables' set/atmosphere — the authored
  free-text note is not in film data.
- **`frames` / `video` — native, finishing unchanged.** Both gate
  on the telemetry verdict first (no flag renders past a failed
  gate). Frames are clean PNG end to end (contract decision (B):
  no q0.93 JPEG generation). Finishing is the standing contract,
  argument for argument: x264 slow CRF 18, BT.709 tags +
  `x264-params` triple, AAC 256k (draft: veryfast CRF 23, AAC
  192k), `data/mix.wav` muxed unchanged, `.part.mp4` renamed on
  success. `video` also writes a `<out>.render.json` provenance
  sidecar (`talerender-render-meta` v1, CR-B1-10) after the
  rename — binary path/via/version, manifest sha256, frame
  range, encode settings, gate verdict; unsupplied fields are
  `null`, never invented.
- **`sheet` — REPLACE-NATIVE (CR-B1-04).** Native frames tiled
  with the retired mode's exact tile filter and `--guides`
  variant, fixed 250×86 label box, sans-first label font; the
  telemetry audit prints after tiling, report-only; an audit
  that cannot run fails the sheet (exit 1). The golden-sheet
  procedure is **retired**: the native reference set is the
  native golden pack (clean-PNG references, hashes as text),
  never a sheet.
- **`castsheet` — REPLACE-NATIVE (CR-B1-03).** Staging as
  scene-format data (`tools/castsheet_native.py`), rendered per
  item by the binary (`tools/native_modes/castsheet_mode.mjs`):
  `<kind>-<id>.jpg` per pose/mood/look/held prop (77 catalog
  items) or per project-cast character (kind `cast`), plus the
  labelled `castsheet.jpg`. Doubles as the library-preview
  generator. Named gaps at release: held props render only as
  pre-rendered plates (36 catalog held items plate-bound; skips
  are named, never faked — B2-10), and look fields the native
  character node does not consume are recorded per item as
  dropped (B2-10 assessment). **Moods `puzzled`/`deadpan` are NOT
  a gap any more:** they render natively since talerender
  `caf18c0` (CR-B2-09, gap G2 closed), and this release's flip
  clears their stale `nativeMoodFallback` manifest flag
  (era-gated: valid only against a binary of era ≥ `caf18c0` —
  see the flip checklist; the flip provisions the flip-time
  binary FIRST).
- **`cues` — NOT-CHROME, routed (CR-B1-05).** Cues are authored
  data. The adapter's `cues` mode prints the route + the
  freshness of any existing `data/cues.json` and exits 1; the
  emitter is `tools/cues_native.py`, reading the project's
  bridge/scene data and writing `data/cues.json` in the exact
  shape `mix.py`/`build_cues` consume (byte-identical to the
  retired page-produced file on the Onoda parity fixture, 9/9
  cues). Clip events are never merged into `cues.json` — they go
  to a `clip-events.json` sidecar in `build_cues`' input shape.
- **`preview` — retired.** It only ever served the project page;
  it was never a production step. The review deliverables are
  `sheet` / `frames` / `video`.

### The bridge — new project layout (breaking)

- A project captures only with a **native bridge** under
  `<project>/native/`: `film.json` (manifest `talerender-film`
  v1, carrying `"driver": "scene-sequence"` for generically
  bridged films) + `scenes/film/*.scene.json` + the film data
  file + `film/assets/`. The adapter validates the whole bridge
  before anything runs; the required-asset list is **derived
  from the data** (P4, CR-B1-06 —
  `tools/native_modes/filmdata_validate.mjs`), no film's asset
  names are hardcoded.
- **Building** a bridge from a project's own data:
  `tools/bridge/build_bridge.py` (TaleRender repo) — timing data
  + transcribed segment scenes in, verified bridge out
  (three-leg self-verification incl. the binary's telemetry
  verdict). **Packaging** film data the repo already holds:
  `tools/bridge/package_bridge.py`. The honest manual remainder
  (transcription, rasterisation, measured caption fit, clip
  events) is named in `docs/NATIVE-BACKEND.md` and in SKILL.md
  §5 step 4.
- **Retrofit** for pre-v7 projects (old tool copies, stale
  packaged bridges): the Batch 2 retrofit tooling (B2-08) —
  re-bridge, swap tools, report. An unbridged project fails
  loudly naming the bridge step; no error anywhere in the skill
  offers another renderer as the remedy.
- **Era pairing is mandatory.** The binary and a project's
  bridge data must come from compatible repo states. A stale
  binary fails closed (no verdict line → failed gate) and the
  failure now prints the symptom + the `TALERENDER_BIN`
  provisioning remedy inline (CR-B1-10,
  `tools/native_modes/era_hint.mjs`).

### Removed / retired

- `template/tools/capture.mjs` and `template/tools/capture.ts`
  (the Chrome capture and its Bun port) leave the template
  (contracts §1 rows 8; Batch 2, B2-01). They survive only in
  the wave's historical record.
- `template/tools/perf_probe.mjs` + its test retire with them;
  the native equivalent is the TaleRender repo's bench/perf
  tooling (row 9).
- `tools/selftest_native.sh` + its doc are absorbed into the
  native selftest (row 16; B2-03): the separate opt-in smoke is
  redundant once native is the only path. `scripts/setup.sh`
  requires the talerender binary + a Vulkan ICD + ffmpeg — no
  browser is required or checked (B2-04). `scripts/selftest.sh`
  tests the native path end to end (B2-03).
- The `RENDERER` selection story is gone: invoking
  `capture_native.mjs` is the selection; an explicit non-native
  `RENDERER` value refuses (exit 2). The retired renderer's env
  (`CHROME`, `CHROME_FLAGS`, `SOFTWARE_GL`, `QS`,
  `FRAME_TRANSPORT`) has no effect anywhere in the skill.

### Unchanged (never involved a renderer)

Project build (`bun run build`), `voice.py` / `words.py` /
`mix.py` / metadata, the library catalog (`LIBRARY OK`, 479
items at the v6 baseline), the loudness contract (−14 LUFS),
and the master encode contract (x264 CRF 18) are exactly as in
v6. No quality setting was reduced anywhere in this release.

### Migration note — v6 → v7 (for project authors)

1. Provision a current `talerender` binary and set
   `TALERENDER_BIN` (era pairing — see above).
2. Bridge the project (build or package; retrofit tooling for
   pre-adoption projects) and verify `node tools/capture_native.mjs
   check` prints `CHECK OK` before any render mode.
3. Replace `capture.mjs` invocations with `capture_native.mjs`;
   replace `capture.mjs cues` with `python3 tools/cues_native.py`;
   drop `preview` (use `sheet`/`frames`/`video` for review).

## v6.0 — the animation-intelligence layer

> **Release verification (2026-11-14).** Independent release audit
> (Agent 30): **PASS WITH LIMITATIONS** — the limitations are named in
> the "Known limitations" section below and ship as part of these
> release notes. Selftest (release seat, run 3, launched with `CHROME`
> set to the VM's bundled browser via the script's own passthrough —
> runs 1–2 had shown browser auto-discovery finds no Chrome on the QA
> VM, and run 2 was killed by a service restart in the final stage):
> **`SELFTEST PASSED`**, EXIT=0, ~86 min (20:38–22:04 UTC) — typecheck,
> voice, words, capture **CHECK OK** (renderer: ANGLE / SwiftShader on
> the GPU-less QA VM), cues 57, mix loudness PASS (−14.0 LUFS,
> TP −1.0 dBTP), review sheet complete (52 frames), draft clip
> rendered. Full record: `findings6/p8-RELEASE-SELFTEST.md` in the v6
> wave board.

v6 turns the v5 library into a modular, library-first animation
ecosystem: characters are data, motion is a catalogued clip library, and
a fresh agent can discover everything it needs from the catalog alone.
**Golden law:** the v5 template film renders byte-identically except for
one deliberate, disclosed re-baseline — the FIX-SIT seat-contact solver
changes the golden sheet's single sitting shot (S17 band only); the
golden baseline moves from `c535024d05b0d268186af4a4f7103642` (v5) to
`3e8d8da07aea459454943f4c65d1ea4d` (v6), adopted at integration on
FIX-SIT's + Agent 07's evidence and re-proven byte-exactly on the
merged tree. Everything else is additive or opt-in.

### The layer (all in `template/src/core/`, all catalogued)

- **Characters as data** (`characters.ts`, `character.ts`, `rig.ts`):
  `CharacterDef` + registry + `DEFAULT_RIG` consumed by the painter.
  Shipped cast: Finn the Fox (`finn_fox`, fox ears + 3-segment tail) and
  Pip the Bird (`pip_bird`, wing) — stickmen with appendages, per the
  Phase 1 ruling; appendage painters (tail/ears/wing/hair/scarf) and brow
  channels landed in the painter at integration.
- **Clips + controllers** (`clips.ts`, `cliplib.ts`, `controller.ts`,
  `control.ts`): ClipDef-as-data (13 library clips + every pose as a
  clip), a priority rig (react > interact > locomotion > idle) whose
  state is derived from (t, anchors) — nothing simulates frame-to-frame.
- **Locomotion** (`locomotion.ts`): 9 walks + 5 runs as one parameter
  block; the driver emits facing + `strideU`, and the painter foot-locks
  (measured stance drift 306 → 0 units).
- **FIX-WALK (user-reported):** the leg cycle was arithmetically
  REVERSED — the planted foot swept toward travel and the swing foot
  backward, arms in-phase, bob inverted. All fixed at library level
  (phase sign, arm/bob phase, driver facing). Golden unmoved by this
  fix. Hand-rolled `phase: t·k` staging stays reversed until it adopts
  the corrected sign — SKILL.md/STYLE.md now steer to the driver.
- **FIX-SIT (user-reported):** a seat-contact solver (`solveSitBody` /
  `solveSitLegs`) ends the 26-unit seat sink, the 12 cm chair foot-float
  and the catastrophic kid sit. This is the one deliberate golden move
  (S17 band only, re-baselined above).
- **Actions, mechanics, secondary** (`actions.ts`, `mechanics.ts`,
  `secondary.ts`): closed-form ballistic arcs fitted to the shipped
  films' gravity; the 12-principles layer with EXACT volume-preserving
  squash (`scaleX·scaleY = 1`); analytic springs for appendages.
- **Performance & interaction** (`acting.ts`, `gestures.ts`,
  `interact.ts`, `moves.ts`, `face.ts`): 10 acting performances, 18
  gestures, pair interactions on one shared pair frame (comfort, hug,
  carry, handoff…), kneel with exact floor contact, gaze/blink/brow
  tracks. Crawl remains a labelled approximation (no prone channel).
- **Cinema & environment** (`cinema.ts`, `envanim.ts`, `world2.ts`,
  `props2.ts`, `butterfly.ts`): CamClipDef camera clips (rack focus is
  the real BokehPass channel); EnvState with a closed-form wind field —
  v5's world animated nothing; forest/pondBank sets, the Finn/Pip care
  props, and a phase-locked butterfly.
- **Dialogue & audio** (`dialogue.ts`, `dialogue_plan.py`,
  `audio_recipes.py`, `music_plan.py`): word-span viseme APPROXIMATION
  (spelling-based — the honesty statement ships verbatim in SKILL.md
  §5.6); 7 audio recipes as data that fail loudly on unknown names.

### Catalog, tools, docs

- **Catalog merged: 190 → 479 items.** Five new kinds (clip, character,
  doc, recipe, example), seven new categories, capability vocabulary
  extended (wing/flight + env channels). `library_check.py` exit 0;
  discovery's acceptance query (the fox/butterfly request) reads
  **FOUND 10 / PARTIAL 0 / MISSING 0** against the merged index alone.
  Character/look id collisions (`adult`, `kid`) are namespaced by
  canonical `kind:id` refs in discovery.
- **Tools:** `discover.py` (need/plan/check/coverage), `project_state.py`
  (hash-ledger freshness), `qa_visual.py` + QA pack, `story_beats.py`,
  `perf_probe.mjs` (baselines recorded; optimizations are post-v6
  backlog).
- **Tests vendored** into `tests/` (30 suites; ~340k assertions green
  from the vendored home; two Agent 07 A/B suites are work-area-only by
  design — they compare against per-seam snapshots that stay out of the
  skill).
- **Docs:** SKILL.md is a router again (3,564 → 3,168 words; §5's v6
  detail moved verbatim to `library/intelligence-layer.md`, every
  identifier still verified by `tests/02/verify_docs.py`); the template
  example now passes its own Gate 0 lint (was 7 FAILs).
- **Previews:** honest census at integration — 114 rendered / 74 exempt
  / 291 pending (the new v6 items ship with conventional preview paths
  and pending renders, disclosed like v5.0's were).

### Known limitations (release notes — Agent 30, PASS WITH LIMITATIONS)

- **L1 — `moves.ts` cycle clips use the pre-FIX-WALK phase sign.** The
  cycle clips in `moves.ts` (crawl / swim / dance / push / pull /
  carry) compute phase internally with the sign FIX-WALK abolished, so
  a character root-moved forward under one of these clips gets the
  reversed leg cycle. Stage all travel with the `locomotion()` driver
  (corrected phase + foot-lock); this is the **first fix owed in
  v6.1**.
- **291 catalog previews pending** (114 rendered / 74 exempt) — every
  pending item carries its conventional preview path; the census above
  is the disclosure, as in v5.0.
- SKILL.md ships at 3,168 words (the ≤3,000 figure was a proposal, not
  a gate). `crawlClip` remains a labelled approximation (no prone /
  body-pitch channel; v6.1/v7 scope). Duplicate export names
  (`gazeAt` / `facingOf`) across modules are renamed in v6.1.

## v5.0 — the ULTIMATE SKILL + built-in SKILL LIBRARY

v5 turns the skill from a pipeline an expert drives into a library a fresh
agent can work from: a machine-readable catalog of everything the kit
contains, named shots, story/audio/caption tooling with honest failure
modes, and docs that agree with the code. **Backward compatibility is a
law:** every v5 feature is opt-in or additive — a v4 project renders
pixel-identically with default settings (verified against the v4 golden
sheet, byte-for-byte, after every engine change).

### By squad

- **Honesty pack (capture + scripts).** `capture check` now **exits
  non-zero on CHECK FAILED** (it printed the failure and exited 0 in v4);
  sheet mode can no longer print a false `CANVAS OVERFLOW: none` when its
  audit is incomplete; every capture mode probes and prints the actual
  renderer (GPU vs software) and the flags in use; Brave and the bundled
  Chrome are auto-discovered. Video renders are kill-safe (`.part.mp4`
  renamed on success). `setup.sh` can no longer print "All set" over a
  broken toolchain; Kokoro model/voices downloads are pinned by exact
  size + SHA-256 with a real load test; `words.py` prints a **WORDS
  FALLBACK banner** (+ `data/words.fallback` marker, `FS_WORDS_STRICT=1`
  hard-fails) instead of silently substituting estimated timings;
  `script.json` is validated at entry with one-line errors; `new_video.sh`
  strips the full stale-timing set when scaffolding.
- **GPU by default.** On Linux, capture enables the GPU ANGLE flags
  automatically when a GPU is present; `CHROME_FLAGS` is now only an
  override and `SOFTWARE_GL=1` the explicit opt-out. Same resolution,
  fps and CRF — speed never trades against quality.
- **Audio.** `"loop": true` in script.json makes the music loop-safe
  (no terminal fade, seamless join) — opt-in; the default mix is
  byte-identical to v4. The loudness gate is a real gate: mix prints
  `loudness: PASS/FAIL` and exits 0/3 (2 = bad input); new standalone
  `tools/measure.py` re-checks a shipped mix. Music resolves by tone
  when unset (funny→bounce, amazing→tension, serious→bed); an unknown
  music string exits 2 with a friendly message instead of silently
  falling back. New `sting` SFX cue (21 cue types total).
- **Story tools.** `tools/script_lint.py` — 23 pre-render checks (hook,
  chunk shape, caps↔speech match, re-hooks, loop forms, tone) so script
  failures cost seconds, not renders. `tools/chunk_caps.py` — a chunker
  that agrees with hand-authored caps on shipped episodes (93.5% /
  86.4%) at 100% rule compliance. `scripts/estimate.py` gained a
  per-voice measured words-per-second table + `--plan` mode.
  `scripts/metadata_check.py` validates publishing metadata.
- **Acting.** Two new moods (`puzzled`, `deadpan` — 19 total); nine new
  poses (`react, facepalm, sneak, exhausted, dazed, boast, salute,
  read, elderStoop` — 17 total); masked mood tracks (`moodCue`),
  word-anchored double-takes (`reactCue`, `crowdReact`), lip-sync-lite
  from word timings (`talkTrack`, `speakingAt`); `core/looks.ts` look
  presets (`kid / adult / tall / elder / stocky`) + seeded `crowdLook`
  that cannot touch identity fields.
- **Worlds.** First altitude set `openSky` (no ground, no stage — the
  world moves, the character stays) + `farm, desert, snowfield, beach,
  cityStreet, mountain, fieldCamp` (no-weapons rule), `spaceLite`;
  interior presets (`shop / home / office / classroom`, explicit options
  always win); 16 new 3D prop builders (aircraft with a spinning prop,
  parachute with its origin at the harness, attach-first
  lantern/bucket/toolbox with origins at the handle, table/chair at
  true sit heights…); **21 new held canvas props, axe first**, all
  measured inside the 200-unit prop-reach guarantee (max 186); three
  new atmospheres (`snow, underwater, dust` — 10 total).
- **Camera.** `core/shots.ts`: the shot engine factored into core +
  **12 named shots** (`smashIn, slowPush, whipPan, reveal, punchIn,
  overShoulder, dutch, orbitShot, craneDown, craneUp, cutIn, wideGag`)
  with catalogued distance/fov ranges; word-anchored moves via
  `anchored()`; **dutch roll** via `ShotLook.roll`. Capture check gained
  a **composition checker + framing linter** (drawn-figure boxes
  projected to screen space: caption-zone, safe-area, thirds, framing,
  edge-touch — WARN/ADVISORY, never in the verdict) and a **caption
  audit** (rendered width ≤ 850 px, fit ≥ 0.68 — WARN by default, FAIL
  under `CAP_CHECK=strict`; the 0.33 s/word time floor is advisory —
  width wins, ruling R5).
- **Library.** `library/` — the built-in skill library: `index.json`
  machine catalog (190 items at release; `scripts/library_check.py`
  proves every id exists in its file), area docs (`story, worlds,
  acting, cameras, captions, publishing, analytics, qa-gates`), the
  gate sequence, and `SKILL.md` rewritten as a router over it —
  including **autonomous mode**: a one-line topic + a standing
  "make it and report" instruction collapses the intake/plan gates
  into a reported plan. Font license texts (Inter + Caladea, SIL OFL
  1.1) now ship in `template/fonts/`; the skill's own code is MIT
  (`LICENSE`).

### Migration note — v3 → v4 → v5 (for project authors)

- **v3 (JavaScript) → v4 (TypeScript):** project sources are `.ts` now
  (`src/shots.ts`, `src/core/*.ts`); build with `bun run build` (npm
  works too) — the browser still loads the plain JS bundle in `build/`.
  Imports inside `core/` are extensionless (`'./core/motion'`, not
  `'./core/motion.js'`). The core API moved with the names: shot
  construction lives in `core/shots.ts` (`cut`, `createShoot`), timing
  in `core/timing.ts` (`L, Le, Wd, T`), characters in `core/toon.ts`.
- **The visibility rule (unchanged since v3, still the #1 trap):**
  `group.visible` persists across shots and nothing resets it — set it
  explicitly for every person and prop in every shot. There is no
  `hide()` helper; do not call one.
- **Captions:** chunked `caps` authored per line in `script.json` are
  the contract (2–3 word chunks at grammatical boundaries; one-word pop
  only for the hook and the punchline). The chunk's first word must
  match a spoken word exactly or the chunk silently shifts one word
  late; a chunk holds 0.25 s past its line's end when the next line
  starts > 0.6 s later. v3-era unauthored captions still render, but
  the v5 lint flags them (CAPS-MISSING) and the check audits their
  width/fit.
- **v4 → v5:** nothing to change. Defaults are behaviour-identical
  (golden-verified); adopt v5 pieces by name — `"loop": true`,
  `CAP_CHECK=strict`, the named shots, the new sets/props — when a
  project wants them.

## Pre-v5 history

v4.0 (the charter wave), v3.x, v2 and v1 entries live in `README.md`'s
CHANGELOG section, kept verbatim.
