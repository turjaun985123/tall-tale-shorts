---
name: tall-tale-shorts
version: 7.0
description: Tall Tale Shorts — make a finished faceless vertical short (1080×1920, 30 fps, ~30–60 s): real recorded-style AI narration (Kokoro), word-level timing (Whisper), expressive 2D cartoon characters inside real-time 3D scenes, aimed 3D cameras, word-captions, procedural sound — rendered locally by the native TaleRender renderer (Rust + wgpu, no browser), free, no API keys. Use for any request to make a narrated vertical story video, a "faceless short", a Tall Tale episode, or to continue/extend one.
---

# Tall Tale Shorts

**Version 7.0** — `CHANGELOG.md` has what changed; `README.md` keeps the
pre-v5 history.

A complete, local, free pipeline for faceless vertical shorts. You write a
~30–60-second narrated story; the skill voices it, times every word,
stages it with expressive 2D cartoon characters inside 3D scenes,
cuts and captions on the spoken words, adds procedural music/SFX, and
renders the master with the native TaleRender renderer (Rust + wgpu
over Vulkan — no step of making a film launches a browser). Since v6
the characters are data and the animation is a library — clips,
controllers, locomotion, IK, secondary motion — catalogued like
everything else. (Versions up to 6.0 captured through headless Chrome —
**retired / legacy history**: that backend is no longer part of the
pipeline and is never a fallback; see §0.)

**Identity (the charter).** This is a **2D character animation + 3D
environment production engine**: expressive, camera-facing 2D characters
inside fully dimensional 3D environments with cinematic 3D cameras. Never
turn it into a generic 3D engine; never replace the 2D characters with
modelled 3D characters. Read `CHARTER.md` before any engine work.

**Format:** 1080×1920 · 30 fps · vertical · one idea per video · narration
drives everything (cuts, captions, reactions all anchor to spoken words).

**This file is the router.** It is the operating core — read it fully,
every time. The deep material lives in the skill library; follow the
pointers when your task touches that area:

| When you are… | Read |
|---|---|
| writing or fixing the story, beats, hooks, loops | `library/story.md` |
| choosing sets, sky, props, atmospheres | `library/worlds.md` · full catalog: `library/index.json` |
| casting, posing, faces, crowd behaviour | `library/acting.md` |
| animating: characters, clips, controllers, locomotion, acting | §5 · `library/LIBRARY.md` · `library/index.json` |
| planning shots, named camera moves | `library/cameras.md` |
| writing or fixing captions | `library/captions.md` |
| picking an operating mode (draft / quick / high-quality / …) | §3 · `library/modes.md` |
| capturing natively: bridge, binary, era pairing, mode contract | §0 · §1 · `tools/CAPTURE-NATIVE.md` (project copy) |
| mixing, music, SFX, tone defaults | `STYLE.md` §1 (sound) · `library/story.md` §5 · `library/qa-gates.md` Gate 4 |
| finishing: title, description, hashtags, thumbnail | `library/publishing.md` |
| reading results back (views → what to fix) | `library/analytics.md` |
| running the pre-publish gates | `library/qa-gates.md` |
| needing any format / caption / frame rule in depth | `STYLE.md` (the craft spec) |
| wondering whether an item exists at all | `library/index.json` (machine catalog) · `scripts/library_check.py` validates it |

---

## 0. Environment (once per machine)

```bash
bash SKILL/scripts/setup.sh        # once: venv (kokoro+whisper+scipy), node deps, fonts
```

`SKILL` = this skill's folder. The script prints `All set` when ready —
trust that line only when it prints (setup fails loudly otherwise).
setup drives everything through `scripts/py` (the skill venv's python);
never call the system python for skill tools.

**Bun.** The recommended builder (fast, strict TypeScript), *not*
required to run the pipeline: without it, `new_video.sh` scaffolds but
cannot build edited sources (it prints the `bun run build` command to
run once Bun exists), and `selftest.sh` falls back to the template's
shipped prebuilt bundle — which covers only the *unedited* template.
Edited `src/` needs Bun (or npm) — that is the honest limit.

**Native renderer (once per machine).** Every capture goes through
`tools/capture_native.mjs`, the adapter for the **talerender binary**
(native Rust + wgpu). Three prerequisites, all checked up front by the
adapter on every run, every miss named:

1. **The `talerender` binary.** There is no local build — it is the
   `talerender-binary` artifact from a green CI run of
   `turjaun985123/talerender`. Provision it explicitly, at a stable
   path outside any project, and point `TALERENDER_BIN` at it:

   ```bash
   gh run list --repo turjaun985123/talerender --workflow CI --limit 5
   gh run download <run-id> --repo turjaun985123/talerender \
       -n talerender-binary -D ~/talerender-bin
   chmod +x ~/talerender-bin/talerender
   export TALERENDER_BIN=~/talerender-bin/talerender
   ```

   Discovery order when `TALERENDER_BIN` is unset:
   `<project>/native/talerender` → `~/workspace/talerender/talerender`
   (repo checkout) → `PATH`. An explicit `TALERENDER_BIN` is never
   second-guessed — a bad path is a hard error. Do **not** rely on the
   repo-checkout slot: it holds whatever build happens to sit in the
   checkout and has silently been a stale build before. Every run
   prints the binary path and how it was found — believe that line.
2. **A Vulkan driver** for the render modes (`frames` / `sheet` /
   `video` / `castsheet`). RADV on the user's PC is the production
   driver. Software Vulkan (lavapipe/llvmpipe) proves correctness
   only — **no speed claim is ever made from it**. `check` needs no
   GPU at all: the telemetry audit is CPU-only.
3. **ffmpeg** on `PATH` (finishing + sheet assembly).

**Era pairing — the binary and the skill are era-paired.** The binary
and a project's bridged film data (§1, §5 step 4) are two halves of one
bridge and must come from compatible repo states: provision the binary
from a CI run at or after the repo state the bridge data was generated
and validated against. A stale or missing binary **fails closed** — it
renders nothing rather than rendering wrong frames. The exact symptom
of a stale binary: the gate's telemetry call answers
`unknown argument: --film-telemetry` (exit 2), **no verdict line is
printed, and a missing verdict is a failed gate** — `frames`/`video`
refuse before a single frame is rendered. The adapter prints the
symptom **and the remedy inline** (the `TALERENDER_BIN` provisioning
commands above, via `tools/native_modes/era_hint.mjs`, classified from
positive evidence only: exit 2, or the binary's own
`unknown argument: --film-telemetry` text). Remedy: re-provision the
binary as above and re-run the same command. There is no flag to
render past a failed gate.

**Symptom list — the no-verdict family (all fail closed; the adapter
classifies each from positive evidence only, via
`tools/native_modes/era_hint.mjs`, and prints the remedy inline):**

| Symptom (telemetry call prints no verdict line) | Named class | Remedy |
|---|---|---|
| exit 2, or the text `unknown argument: --film-telemetry` | stale binary — era mismatch (above) | re-provision the binary from CI; re-run |
| exit 3 with `film telemetry failed: …` naming the data (missing fields, malformed bridge) | data refusal — bridge data stale/malformed for a current binary | re-bridge (`scripts/retrofit.py` or `tools/bridge/build_bridge.py`); provisioning a different binary does not fix refused data |
| exit 3 with `film data is not staged by the legacy driver (missing anchors: …); bridge it with driver: scene-sequence` | legacy-guard refusal — the film's manifest selects no generic driver, so it was routed to the legacy staging driver, whose fixed anchor set its data does not carry (REMEDIATION-CONTRACTS §1.4) | re-bridge so the film manifest (`film.json`) carries `"driver": "scene-sequence"` (`build_bridge.py` emits it); provisioning a different binary does not fix it |
| **exit 101 (a Rust panic) from a current binary** | **current-binary panic — engine defect, not an era problem** | **report the defect** (full panic line with its file:line, the exact command, the film directory, the binary path) against the talerender repo and stop. Do **not** re-provision the binary, do not re-bridge as a fix, and do not fall back to another renderer — there is none. Before remediation, unstageable film data panicked with exit 101 (`no entry found for key`); post-remediation that same data must fail with the exit-3 legacy-guard message above, so a remaining 101 is by definition a defect in the binary, never an era mismatch |
| any other exit 3, or death by signal | data unreadable, or the binary itself failed | read the binary's stderr first; verify currency with the one-line check below before re-running |

One-line currency check before a capture:

```bash
"$TALERENDER_BIN" --film-telemetry 2>&1 | grep -q 'unknown argument: --film-telemetry' \
  && echo 'STALE — predates the film gate; re-provision from CI' \
  || echo 'OK — the film-telemetry mode is recognised'
```

**Retired (legacy history).** The Chrome/Chromium capture backend —
`tools/capture.mjs` and its Bun port `tools/capture.ts`, the `CHROME`,
`CHROME_FLAGS` and `SOFTWARE_GL` variables, the GPU ANGLE flags, and
the `preview` mode — is **retired**: none of it has any effect on the
native adapter, and no step of the pipeline uses it. (The perf probe
`tools/perf_probe.mjs` retired with it; native performance tooling is
the TaleRender repo's bench lab.) What replaced each piece is §1.

---

## 1. Project layout & tools

A project is a folder made by `scripts/new_video.sh`:

```
myshort/
  script.json        YOU write this: title, voice, music, lines[{who, text, caps?}]
  src/shots.ts       YOU write this: the shots (copied from the template)
  src/core/          the engine (copied; read-only in a project)
  tools/             capture_native.mjs (+ native_modes/, CAPTURE-NATIVE.md),
                     cues_native.py, castsheet_native.py, mix.py, measure.py,
                     script_lint.py, chunk_caps.py
                     (project copies; voice.py/words.py stay skill-level, SKILL/scripts/)
  native/            the bridged film data the native renderer reads (§5 step 4):
                     film.json (manifest), scenes/film/*.scene.json,
                     film/ (timing/anchors/captions + assets/)
  data/              generated: narration.wav, lines.json, words.json, cues.json, mix.wav
  review/            contact sheets for your own QA
  renders/           final MP4s (+ <mp4>.render.json provenance sidecars,
                     native-frames/ clean-PNG frame cache)
```

Run tools from inside the project folder:

```bash
SKILL/scripts/py SKILL/scripts/voice.py .  # script.json → data/narration.wav + data/lines.json
SKILL/scripts/py SKILL/scripts/words.py .  # → data/words.json (word timings; --audio file.mp3 = your own VO)
python3 tools/cues_native.py               # → data/cues.json (SFX cues from the bridged scene data; §5 step 7)
SKILL/scripts/py tools/mix.py .            # → data/mix.wav (voice + music + SFX; prints the loudness verdict)
node tools/capture_native.mjs check        # the QA gate: CHECK OK/FAILED + overflow + continuity + caption audit
node tools/capture_native.mjs sheet review/all.jpg 0.5 9   # native contact sheet (step/cols; --guides adds the grid + caption zone)
node tools/capture_native.mjs frames review/full "1.2,8.4" # full-size clean PNGs of those times, auto-named t<time>.png
node tools/capture_native.mjs castsheet review/cast        # one staged frame per pose/mood/look/held prop + castsheet.jpg
node tools/capture_native.mjs video renders/x.mp4 # full master: CRF 18, faststart; kill-safe (.part.mp4 renamed on success) + renders/x.mp4.render.json sidecar
```

**Native capture — how it works.** `capture_native.mjs` is the only
capture tool. There is **no renderer selection to make**: invoking the
adapter *is* the native path. (Its one guard: under an explicit
`RENDERER=<anything-but-native>` it refuses, exit 2, so a render's
provenance is never ambiguous; leave `RENDERER` unset.) The modes:

- `check` — the film telemetry audit over the whole film, printed as
  the full parity report (duration, renderer provenance, shot list,
  captions, CAST, audit lines, the caption audit corrected from
  `script.json`) and ending `CHECK OK` / `CHECK FAILED`. Exits 0 on
  OK, 1 on FAILED, **3 when telemetry could not run at all** (no
  verdict line — stale binary or unreadable data; §0 era pairing).
  Caption width/fit violations are WARN by default and fold into the
  verdict only under `CAP_CHECK=strict` (§5 step 8) — the adapter
  re-derives that verdict skill-side, exactly as the gates expect.
- `frames` / `video` — gated: both run the telemetry audit first and
  refuse on a failed or missing verdict. Frames are **clean PNGs**
  (no q0.93 JPEG generation — contract decision (B)); requested times
  snap to the 1/30 s frame grid and the mapping prints when a time
  moves. Rendered frames cache in `renders/native-frames/`,
  integrity-checked (signature, dimensions, closing IEND) — a
  truncated cached frame is deleted and re-rendered, never trusted
  by existence alone, and interrupted runs resume from the cache.
- `sheet` — tiles sampled native frames into the review contact
  sheet, then prints the telemetry audit lines after tiling
  (report-only). An audit that cannot run prints
  `CANVAS OVERFLOW: audit unavailable (<reason>)` and exits 1 — a
  sheet never certifies an audit it did not run. The sheet is a
  review deliverable, **not a golden**: the native reference set is
  the TaleRender native golden pack (local-only images, hashes as
  text), never a sheet.
- `castsheet` — stages one frame per pose/mood/look/held prop
  natively (scene data generated by `tools/castsheet_native.py`,
  rendered per item by the binary) and tiles the labelled
  `castsheet.jpg`. A held item whose prop has **no native plate yet
  is skipped by name** in the output — never faked, never silently
  dropped; read the skip list (§6).
- `cues` — **routing only**: cues are authored data, not a render.
  The adapter prints the emitter route (`python3
  tools/cues_native.py`) plus the freshness of any existing
  `data/cues.json`, and exits 1 — it never produces `cues.json`
  itself, so a scripted `… cues && mix.py` cannot proceed on a file
  this run did not produce. Run the emitter (§5 step 7).
- `preview` — **retired** (legacy history: it only ever served the
  project page for a browser to open; it was never a production
  step). The adapter answers with the native review deliverables —
  `sheet` / `frames` / `video` — and exits 1.

**No film data, no capture.** The native renderer does not read
`src/shots.ts`; a project must be bridged to film data first (§5
step 4). An unbridged project fails loudly in every mode, naming the
bridge step — the adapter never improvises film data at capture time
and never falls back to another backend. Film data is validated up
front (manifest `talerender-film` v1: fps, exact segment tiling of
`[0, totalFrames)`, `totalFrames = ceil(durationS × fps)`, every
scene file and every asset the binary's loaders read, derived from
the data itself) — a broken bridge fails there with the full missing
list, not as a panic mid-capture. Environment that matters:
`TALERENDER_BIN`, `NATIVE_DIR`, `NATIVE_FILM_DIR`,
`NATIVE_FRAMES_DIR`, `FPS` (must equal the manifest's fps),
`CAP_CHECK`. The adapter's full contract — inputs, outputs, exit
codes — is the project's `tools/CAPTURE-NATIVE.md`.

More tools (skill-level): `SKILL/scripts/selftest.sh` (whole pipeline
on the template — must print `SELFTEST PASSED`),
`SKILL/scripts/py SKILL/scripts/metadata_check.py <project>`,
`SKILL/scripts/py SKILL/scripts/library_check.py` (catalog valid),
`tools/measure.py` per project (loudness re-check of `data/mix.wav`).

Engine facts worth knowing before you write shots:

- Stage: 1280×1408 units in front of a 1080×1920 canvas; faces live at
  y≈100–520, captions at y≈1340–1550 — never compete with them.
- **Prop-reach guarantee:** a held prop within ~200 units of the grip is
  always fully drawn, at any arm angle.
- Everything reusable — sets, props, poses, moods, and now characters,
  clips and controllers — is catalogued in `library/index.json` with
  snippets and (schema v2) real parameter lists: browse before building.

---

## 2. Intake — topic, facts, voice (the funnel)

New video request? Do NOT start building. Walk the user down this funnel
(one question at a time is fine; sensible defaults stated):

1. **Topic.** One sentence: who/what, where, and the twist. If they gave
   only a theme ("something amazing"), propose 3 topics and let them pick.
2. **Facts.** Real story? Verify the load-bearing facts on the web;
   sources go in `script.json` `sources`. Invented? Say so — mark
   `"fiction": true`.
3. **Tone.** funny / amazing / serious — picks the default voice, music
   and shot grammar (table below); recorded as `"tone"` in script.json
   (the lint checks against it).
4. **Voice.** Offer the tone's default; alternatives: `am_michael`
   (US male), `bm_george` (UK male), `af_heart` (US female), `bf_emma`
   (UK female). Speed ~1.0–1.1 (`"speed"`).
5. **Length.** Count with the estimate tool (§4) — never guess. Measured
   (voice @1.05): ~60 s ≈ 160–176 words in `am_michael`, ≈ 138–152 in
   `bm_george`; ~30 s ≈ 80–88 / 68–76.
6. **Handle.** Folder name = slug of the title. Default:
   description-only handle (no on-screen text) unless they ask.

**Tone defaults** (any field can be overridden in script.json):

| tone | voice · speed | music | shot grammar |
|---|---|---|---|
| funny | am_michael · 1.05 | bounce | bounce grammar, wide-gags, double-takes |
| amazing | am_michael · 1.05 | tension | reveal grammar, crane/orbit scale |
| serious | bm_george · 1.05 | bed | slowPush default, reaction cut-ins, restraint |

**Requirements snapshot.** Close the funnel with one line in your plan:
what the story needs from the catalog, how many genuinely new items must
be built (the story gate budgets at most one new set piece per episode —
`library/story.md` §1), and the expected render cost.

### Autonomous mode

When the standing instruction is **"make it and report"** (a one-line
topic plus a standing instruction to proceed without asking), the funnel
and the §4 "Build it?" gate **collapse into a reported plan**: run the
funnel silently on the defaults, **state the plan in your report**
(topic, facts + sources, tone, voice, length, handle), then build. A
correction after that report counts as **one correction loop**; the
target is a finished short in **≤ 2 correction loops**. Tone is
*reported, never blocking*: pick by the table, say so, proceed.

---

## 3. Operating modes

Declare `"mode"` in `script.json`; absent means `standard`. A mode
changes **review depth, deliverables and defaults — never a gate
threshold, the resolution, the fps or the CRF** (Rule 9). Modes compose
with tone (§2) and `"loop": true`. No tool reads `mode` yet — it is a
contract between the user and you; the gates are run by you, not by an
engine switch. Full spec: `library/modes.md`.

| mode | what changes |
|---|---|
| `draft` | exploration: lint + voice + check + sheet; no master/metadata; labelled DRAFT |
| `standard` | the default path — all Gates 0–7 |
| `high-quality` | standard + `CAP_CHECK=strict` from the first check, frames at every beat, castsheet read |
| `quick` | autonomous funnel (§2); Gates 0, 1, 2, 4, 7 mandatory, Gate 3 = sheet + 3 spot frames, Gate 6 deferred to the handoff note |
| `educational` | serious-tone defaults, recap beats as lines; pacing-band changes need explicit user approval (Rule 9) |
| `client-review` | deliverable = review package (native sheet + frames + video); master only after approval |
| `experimental` | opt-in items / new engine paths allowed, each named in NOTES; never a client deliverable unless asked |

---

## 4. Plan — script, discover, estimate, get the nod

1. Scaffold: `bash SKILL/scripts/new_video.sh myshort` (copies the
   template). **If you copy an existing project instead, delete its
   `data/` and `build/` first** — stale timings and bundles silently
   outvote your edits.
2. Write `script.json`: `title`, `voice`, `speed`, `music`, `tone`,
   `mode` (§3), `sources`, and `lines`: `[{ "who": "narrator", "text":
   "...", "caps": "authored | caption | chunks" }]`. Author `caps` on
   every line (chunking contract: `library/captions.md`). Set `"gap"`
   (pause between lines; template 0.18, voice.py fallback 0.30 — always
   set it explicitly) and `"lead"` (silence before line 1; template
   0.3, keep ≤ 0.5 — Gate 0 checks it). Beat-map on paper first: hook
   (line 1) → escalate → turn → button/loop (`library/story.md`).
   **Template honesty:** the shipped template example passes Gate 0
   (0 FAIL; two advisory WARNs) — it is the format reference as well as
   a passing script. Yours must pass on its own merits too.
3. **Discover before you write shots.** Search `library/index.json` by
   kind/category for every set, character, clip and prop the beat map
   needs, in library-first order: **reuse → parameterize → extend →
   create**. A created item is registered in the same patch
   (`library/LIBRARY.md`).
4. Estimate before voicing: `SKILL/scripts/py
   SKILL/scripts/estimate.py myshort` prints the per-line and total
   duration from the voice's measured words-per-second. `--plan
   SECONDS` is the inverse question — how many words/lines fit SECONDS
   in the chosen voice. Target the requested length ±10%.
5. Lint: from inside the project folder, `SKILL/scripts/py
   tools/script_lint.py .` — gates hook, chunk shape, loop and tone
   *before* you spend a render. Fix FAILs now; they're 10× cheaper here.
6. **"Build it?"** Show the user: the script, the estimate, the shot
   plan (one line per shot: framing + camera move + the word it lands
   on). Wait for the nod. *(Autonomous mode — §2: report and proceed.)*

---

## 5. Build

1. **Voice:** `SKILL/scripts/py SKILL/scripts/voice.py .` →
   `data/narration.wav` + `data/lines.json`. Own recording instead?
   `SKILL/scripts/py SKILL/scripts/words.py . --audio your-vo.mp3`.
2. **Words:** `SKILL/scripts/py SKILL/scripts/words.py .` →
   `data/words.json`. If it prints the **WORDS FALLBACK banner**,
   Whisper failed and the timings are *estimates* (a
   `data/words.fallback` marker is written) — say so in your report;
   never present estimates as measured. (`FS_WORDS_STRICT=1` makes the
   fallback a hard failure.)
3. **Check the duration now:** read `data/lines.json`'s total against
   the target. More than ~15% off? Fix the script (add/cut lines) and
   re-voice *before* writing shots — shots anchor to word times that a
   re-voice invalidates.
4. **Shots:** write `src/shots.ts`. Rules that keep you out of trouble:
   - Anchor cuts and captions to words: `cut(i)` = just before line i;
     `Wd('word', i)` = the start of the first word in line *i* starting
     with that prefix (`Wd('word', i, 'e')` = its end; it throws when
     nothing matches — lengthen the prefix for repeated words).
     `L(i)`/`Le(i)` = line start/end.
   - One named move per shot, from the catalog (`library/cameras.md`):
     hook-smash-in on line 1, dolly-reveal on the reveal word, final
     shot returns to the first shot's framing (the loop).
   - **Camera-distance rule:** at fov 36 a 10 m object read whole
     needs the camera **25–30 m** away (`distForHeight`; derivation
     in `library/cameras.md`). The framing linter (§6) warns on
     frame-overflow or a subject under 15% of frame height.
   - Cast once, in `registerCast`, one look per character (channel
     rule: same face, proportions and signature items in every scene —
     ageing is posture and clothing, never a new face). Presets:
     `core/looks.ts`; characters-as-data register the same way.
   - Build after every meaningful edit: `bun run build` (or the npm
     equivalent setup printed). A stale bundle is the #1 silent bug.

   **Bridge — shots are not capturable until they are film data.**
   The native renderer does not read `src/shots.ts`: the staging is
   transcribed **once, upstream of capture**, into the project's
   `native/` film data (§1) by the bridge procedure below. It is
   followable end-to-end from this section; every command named
   exists in the TaleRender repo (`TR` = the repo checkout,
   e.g. `~/workspace/talerender`). Audio needs no bridge — the
   native finish muxes the project's `data/mix.wav` unchanged.

   *Bridge inputs — assemble all four before running the builder:*

   1. **The project's timing data** (steps 1–2 done): `script.json`
      plus `data/lines.json` and `data/words.json`. The builder
      reads all three and refuses by name when one is unusable.
   2. **Transcribed segment scenes**: a directory of
      `*.scene.json` files, one per segment, each carrying its
      `shot` block (`shot.at`, `shot.duration`, `shot.cues[]`).
      This transcription is authored bridge work — the builder
      assembles scenes, it does not transcribe `shots.ts` itself,
      and it fails loudly when the directory holds no scene files.
      Held-prop plates a scene declares must carry their `x0`/`y0`
      origin in the scene data (or in the assets `plates.json`) —
      there is no default origin. Cue types in `shot.cues[]` must
      come from mix.py's closed FX vocabulary; clip *event* names
      belong in `shot.events[]`, never in cues.
   3. **Rasterised assets** (`--assets-dir`): one PNG per held-prop
      plate, one caption strip per chunk (`cap_000.png`,
      `cap_001.png`, … in caption order), and a PNG for every
      calendar/sign item the film actually declares (below). The
      builder **copies** rasterisations; it cannot create them —
      rasterising plates/strips from drawing recipes is the PIL
      job whose reference implementation is the repo's
      `film/gen_assets.py`. A missing rasterisation fails the
      build with the full missing list.
   4. **(Optional) a skeleton report**: `node
      $TR/tools/export/export_project_v2.mjs <project-dir>
      <out.json>` writes `<out.json>` plus a
      `talerender-skeleton/1` report (default `<out
      basename>.skeleton.json` beside it). Where the skeleton
      covers a need it is the builder's *primary* input — shot
      times, frame tiling, segment→lines, set identity, atmosphere
      presets — cross-checked against the scene files, with any
      disagreement printed; its `owes` list (the named manual
      remainder: draw-body animation, 3D geometry, package
      authoring) is carried into the manifest's bridge block.
      Cues are never taken from the skeleton; the scene files'
      `shot.cues[]` stay the cue source of truth.

   *Word anchors.* Declare them with `--anchors <file>`: either a
   JSON object `{"<name>": <seconds>}` used verbatim, or a list
   `[["<word>", <line>], …]` resolved against `data/words.json`
   with the `Wd()` rule (the anchor's key becomes `<word><line>`).
   Anchors also carry over from a `--film-data` prior and from
   `anchors{}` objects inside the scene files (an explicit
   `--anchors` entry wins over both). With no anchors from any
   source the builder prints a warning — staging that reads
   anchors will fail by name in the binary.

   *Calendar/sign declarations — declare only what the film has.*
   The film-data keys `calendarYears` / `calendarDark` / `sign`
   are **optional declarations**, not requirements: pass
   `--calendar-year <YYYY>` (repeatable), `--calendar-dark
   <file.png>` and `--sign <file.png>` only when this film's
   scenes actually use a calendar sequence or a sign, or let a
   `--film-data` prior that itself declares them carry them over.
   **Never invent values for a film that has none** — a bridge
   without the keys loads as an empty calendar / no sign, while a
   present-but-wrong-typed key still fails by name.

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
   PIL/FreeType measures each chunk's text at 88 px against the
   caption font (`--caption-font`, else the project's
   `fonts/Inter-Black.otf`, else `$TALERENDER_CAPTION_FONT`) and
   writes `fit = min(1, 960 / rawW)` per chunk; a `--film-data`
   fit survives only as a cross-check (a disagreement > 0.005
   prints a warning and the measured value wins). If fit cannot
   be measured (no Pillow, no font) the build **fails closed**
   with a named error; `--allow-assumed-fit` is the explicit,
   loudly-recorded escape (the manifest records
   `bridge.captionFit.mode = "assumed-1.0"`) — do not use it for
   a master without reporting it. Pillow must be importable by
   the python that runs the builder.

   *Outputs* (under `native/`): `film.json` — the
   `talerender-film` v1 manifest, carrying `"driver":
   "scene-sequence"` (this field is what routes the binary to
   the generic scene-sequence driver and generic telemetry; a
   manifest without it stays on the legacy staging — see
   `tools/CAPTURE-NATIVE.md`) and a `bridge` block recording the
   caption-fit provenance (`bridge.captionFit`: mode, measurer,
   font, font MD5, `chunksRevisedVsFilmData`); `MANIFEST-SHA` —
   sha256 of every built file; `scenes/film/*.scene.json` — the
   segment scenes with cues normalised and `shot.events[]`
   ensured; `film/onoda.json` — duration/fps/frames, lines,
   anchors, caption chunks (measured `fit` + `strip` names), and
   the calendar/sign keys **only when declared**; `film/` +
   `film/assets/` — `plates.json` (talerender-plates manifest
   shape) and every PNG the data names.

   *Verification — the builder self-verifies in three legs and
   prints each verdict:* (a) its own adapter-semantics check
   (assets derived from the data itself); (b) the repo validator
   (next paragraph) — run only when `--out` is the project's own
   `native/`, otherwise printed SKIPPED; (c) the binary's own
   verdict: `talerender --film-telemetry <native>/film` must
   print `FILM TELEMETRY: CHECK OK` (skipped only with
   `--no-telemetry`, which prints that it skipped — a bridge
   whose telemetry leg never ran is not verified). Exit codes:
   0 = built and every non-skipped leg passed; 1 = build or a
   verification leg failed, named; 2 = usage error / refusal
   (e.g. `native/` already populated without `--force`; `--force`
   rebuilds only the managed paths `film.json`, `MANIFEST-SHA`,
   `scenes/`, `film/`). Then validate standalone, any time:

   ```bash
   python3 $TR/tools/integration/validate_native_project.py .
   # → RESULT: OK (exit 0) / RESULT: FAILED (exit 2)
   ```

   **A fresh bridge is not STALE.** A bridge whose film data
   declares no calendar/sign is current-generation and must pass
   with no `STALE` in the output. `STALE BRIDGE` means exactly
   two things now: the bridge files drifted from `MANIFEST-SHA`
   (edited or partially regenerated after building — remedy:
   re-bridge with `--force`, never hand-edit `native/`), or
   `assets/plates.json` is the legacy flat shape. A *missing*
   `MANIFEST-SHA` is only FLAGGED (integrity not verifiable).

   *Failure remedies (each names its cause in the output):*
   `rasterised assets not found` → rasterise the named plates/
   strips into `--assets-dir` (input 3) and re-run; `caption fit
   cannot be MEASURED` → make Pillow importable or supply the
   font (above); a plate `has no origin` → add `x0`/`y0` in the
   scene data or the assets `plates.json`; a cue type outside
   the FX vocabulary → fix `shot.cues[]` in the transcription
   (event names go to `shot.events[]`); telemetry leg `no
   talerender binary found` → provision the binary (§0) or pass
   `--talerender-bin`; the binary's guard `film data is not
   staged by the legacy driver (missing anchors: …)` → the
   manifest the binary discovered carries no `driver` field, so
   the film took the legacy path — re-bridge so the manifest
   carries `"driver": "scene-sequence"`; a caption WIDTH failure
   in the audit (strip ink > 850 px) → re-chunk the line in
   `script.json` `caps` and re-bridge — a fit correction cannot
   fix width. (`package_bridge.py` is the other route: it
   packages film data the repo already holds into a project
   layout and self-verifies it; it creates no new film data.)

   **Re-bridge after any staging change**: check, cues, frames
   and video all read the film data, so a stale bridge silently
   outvotes your `shots.ts` edits exactly like a stale bundle
   does. The bridge is done when the builder exits 0, the
   standalone validator prints `RESULT: OK`, and `node
   tools/capture_native.mjs check` prints `CHECK OK`.
5. **Animate with the v6 layer.** Compose `mergePartials`
   (`LAYER_ORDER`: base → locomotion → action → acting → face);
   everything is a pure function of (t, params, anchors). **This
   step's full text lives in `library/intelligence-layer.md`** — the
   map: characters `core/characters.ts` (`defineCharacter`,
   `instantiate`; `finn_fox`, `pip_bird`) · clips `core/clips.ts` +
   `core/cliplib.ts` (`ClipDef`, `CLIP_LIBRARY`) · controllers
   `core/controller.ts` + `core/control.ts` (`locomotionController`)
   · locomotion `core/locomotion.ts` (`walkCycle`, `runCycle`,
   `locomotion` driver) · actions `core/actions.ts` (`jump`,
   `tripFall`) · mechanics `core/mechanics.ts` (`squashStretch`) ·
   IK `core/ik.ts` (`twoBoneIK`) · secondary `core/secondary.ts`
   (`tailChain`, `earFlick`) · faces `core/face.ts` (`gazeTrack`) ·
   acting `core/acting.ts` (`ACTING_LIBRARY`) · moves
   `core/moves.ts` (`sitDownClip`, `kneelClip`) · dialogue
   `core/dialogue.ts` (`visemeTrack` — item 6) · physics
   `core/physics.ts` (`ballisticArc` — events via item 7). One law
   worth repeating here: locomotion phase comes from DISTANCE via
   `walkPhase` (corrected sign — phase decreases as distance grows),
   never from t; prefer the `locomotion` driver, which emits facing
   + the `strideU` foot-lock for you.
6. **Dialogue plan (dialogue episodes only).** The dialogue script is
   a separate `dialogue.json` — `{lines:[{speaker, text?}]}`, line
   index = the words' line id. After words.py, run
   `SKILL/scripts/py tools/dialogue_plan.py data/words.json dialogue.json -o data/dialogue-plan.json`.
   In shots, feed `plan.emphasis[].word` to `emphasisTrack` as its
   stressed-word indices; `visemeTrack` needs no plan; `cueSuggestions`
   may be pasted into the shot's cues (accept or drop them). The
   module's honesty statement, verbatim:

   > words.json carries WORD timings only — no phonemes, no audio energy. Everything in this module is an APPROXIMATION layered on word spans: mouth openness is shaped by viseme CLASSES guessed from a word's letters (vowels open, b/p/m close, s/f narrow), never by measured phonetics. It reads as speech rhythm at cartoon scale. It is NOT phonetic truth, and no tool in the skill may claim otherwise. Dialogue TEXT is never altered by this module or by dialogue_plan.py — letters are read from a normalised COPY for classification; the original strings pass through untouched.
7. **Cues & mix:** SFX cues are declared in `src/shots.ts`, anchored to
   words — `cue(Wd('1914', 0), 'ding', { gain: 0.7 })` (the helper
   writes `{ t, type, gain?, dur? }`; the 21 cue types are catalogued
   in `library/index.json`, kind `sfx`); extract them with
   `python3 tools/cues_native.py` → `data/cues.json`, then
   `SKILL/scripts/py tools/mix.py .`. The emitter reads the cues the
   bridge transcribed into the scene data (`shot.cues`) and writes
   exactly the shape `mix.py` consumes; an unbridged project fails
   there, naming the bridge step. (`node tools/capture_native.mjs
   cues` is routing only — §1.) **Clip events are not cues:**
   clips and actions emit semantic event names (`takeoff`, `land`,
   `fall-impact`, …) outside the 21 FX types — the emitter routes
   them to a `data/clip-events.json` sidecar, never into cues.json,
   because mix.py skips each event name and that beat would get no
   sound. The standard path is `build_cues` (`tools/audio_recipes.py`): it
   compiles recipe + events (+ the existing cues.json as base) into a
   mix-ready cues.json and *fails loudly* on any event it cannot map.
   Optionally `tools/music_plan.py` proposes music sections first —
   confirm or edit the proposal before building. Loop episodes also
   set `"loop": true` in script.json (no terminal music fade — the
   join must be seamless) and keep the outro ≤ 0.3 s. The mix prints
   `loudness: PASS/FAIL` and exits non-zero on FAIL — a failed mix is
   not a finished mix. Target −14 LUFS, true peak ≤ −1.
8. **Captions:** authored `caps` per line (§4). The floors
   (as measured by the native caption audit): **rendered width ≤ 850 px and fit ≥ 0.68 are
   HARD** (WARN by default; `CAP_CHECK=strict` makes them fail the
   check). The ≥ 0.33 s/word display-time floor is **advisory only** —
   at natural speech rates it conflicts with the width floor, and
   **width wins** (ruling R5). Never fix a width/fit failure by
   shrinking below the floors; re-chunk the line.
9. **Check:** `node tools/capture_native.mjs check` must print `CHECK OK`
   (it exits 0 on OK, 1 on FAILED, and 3 when telemetry could not run
   at all — believe the exit code too). Read *every*
   line it prints: canvas overflow (a hard fail), continuity, the
   caption audit, composition/framing warnings. Fix warnings that are
   real; the rest of the gates are in §6/§7.

---

## 6. Review — look at the frames

Never describe a frame you haven't opened. Never ship on the check
alone.

1. Sheet: `node tools/capture_native.mjs sheet review/all.jpg 0.5 9` — read
   the whole sheet. Frame 0 **is** the hook: subject + situation legible
   with the sound off, in under a second. On character-heavy episodes,
   first run `node tools/capture_native.mjs castsheet review/cast` and read
   it — every pose/mood/look/held prop staged once; a broken look shows
   there before it costs a film sheet. **Read the castsheet's skip
   list**: a held item with no native plate yet is skipped *by name* —
   a skipped item is not a reviewed look, and it is reported as
   skipped, never as passed.
2. Full-size frames at every story beat (`capture_native.mjs frames
   review/full "<t,t,…>"` — clean PNGs, `t<time>.png`): faces clear of the caption zone (y
   1340–1550) and the right rail; held props in frame at gesture peaks;
   no clipping through faces/bodies; captions legible on the
   **brightest and darkest** frames (open both).
3. The composition warnings from `check` are your second pair of eyes —
   reconcile each one against the sheet (real problem vs known
   advisory) and say which in your report.
4. Loop test (stills judgement): put the first frame and the last frame
   side by side — same framing family, the button line lands, nothing
   in the last 0.3 s fights the restart. (The play-through loop test is
   §7, on the master.)
5. Fix → rebuild → **re-bridge** → re-check → new sheet. One fix round per report.

The full gate list (Gates 0–7, in order, with the exact pass lines) is
`library/qa-gates.md`. The quality bar for story + craft is the mission
rubric; `STYLE.md` holds the detailed rules behind every gate.

---

## 7. Finish — master, metadata, handoff

1. **Master:** `node tools/capture_native.mjs video renders/<slug>.mp4` —
   1080×1920, 30 fps, CRF 18, faststart, with the provenance sidecar
   `renders/<slug>.mp4.render.json` written beside it (backend, binary
   path/via/version, manifest hash, frame range, encode settings,
   gate verdict — fields a run did not supply are `null`, never
   invented). A `--draft` encode exists (veryfast, CRF 23) for clips
   and tests; it is never a master. (On this class of VM the render
   is slow and proves correctness only; the user's own GPU machine
   renders the same command in minutes — same file, same quality.)
2. **Loop test on the master:** play the last 3 s + first 3 s three
   times back-to-back. Any hitch, fade or level jump = fix the mix
   (`"loop": true`, outro ≤ 0.3 s) and re-render.
3. **Loudness re-check:** `SKILL/scripts/py tools/measure.py .` on the
   shipped mix — must read −14 LUFS ± 0.5, peak ≤ −1 dBTP.
4. **Metadata:** title/description/hashtags/hashtag-count and the
   thumbnail text come from `library/publishing.md`; validate with
   `SKILL/scripts/py SKILL/scripts/metadata_check.py .` Fix FAILs
   before handoff.
5. **Report** (the delivery is the report): what the video is, duration,
   every gate's verdict line (CHECK / OVERFLOW / CONTINUITY / CAPTION
   AUDIT / loudness / loop), the sheet path, the master path and its
   render sidecar, and the
   honest list of what's imperfect. If a gate didn't run, say so —
   never claim a test passed that didn't run.

---

## Hard rules (never break)

- **Never lower resolution, fps or CRF for speed.** Speed comes from
  the GPU (Vulkan/RADV on the user's machine), never from quality. A mode (§3) changes review
  depth and deliverables only — never a gate threshold.
- **Native only.** No step of making a film launches a browser, and
  there is no other renderer to select. If a project is unbridged,
  the next step is the bridge (§5 step 4) — never a retired backend
  (the retired Chrome backend is **legacy history**, not a fallback).
- **Era pairing fails closed.** A missing or stale `talerender`
  binary stops capture with the remedy printed (§0). Never work
  around a failed or missing telemetry verdict — there is no flag
  to render past it, and a partial frame directory is never a
  finished capture.
- **No AI-generated images or video** in a production. Everything on
  screen is engine code. (AI *voice* is the product; AI *pictures* are
  not.)
- **No API keys, no spending, no uploads.** Rendering and publishing
  are the user's steps unless they explicitly hand them over.
- **Never overwrite a user's project.** New work = new folder.
- **Original writing only.** Facts verified + sources in script.json;
  fiction marked as fiction.
- **A gate you didn't run is a gate you report as not run.**
