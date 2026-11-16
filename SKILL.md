---
name: tall-tale-shorts
version: 7.1
description: Tall Tale Shorts — make a finished faceless vertical short (1080×1920, 30 fps, ~30–60 s): recorded-style AI narration (Kokoro), word-level timing (Whisper), expressive 2D cartoon characters inside real-time 3D scenes, aimed 3D cameras, word-captions, procedural sound — rendered locally by the native TaleRender renderer (Rust + wgpu, no browser), free, no API keys. Use for any request to make a narrated vertical story video, a "faceless short", or a Tall Tale episode.
---

# Tall Tale Shorts

**Version:** the frontmatter `version:` field above is the single
stamp — the only place the version is written by hand
(`scripts/docs_check.py` checks every other declared surface against
it). New here? `QUICKSTART.md` runs the pipeline end-to-end.

A complete, local, free pipeline for faceless vertical shorts: you
write a ~30–60-second narrated story; the skill voices it, times every
word, stages expressive 2D cartoon characters in 3D scenes,
cuts/captions on the spoken words, adds music/SFX, and renders the
master with the native TaleRender renderer (Rust + wgpu; no browser
anywhere). (Pre-7.0 Chrome capture: **retired / legacy history**,
never a fallback; see §0.)

**Identity (the charter).** A **2D character animation + 3D
environment production engine**: expressive, camera-facing 2D
characters inside fully dimensional 3D environments with cinematic 3D
cameras. Never a generic 3D engine; never modelled 3D characters in
place of the 2D ones. Read `CHARTER.md` before any engine work.

**Format:** 1080×1920 · 30 fps · vertical · one idea per video ·
narration drives everything.

**This file is the router** — read it fully, every time. Deep material
lives in the library; follow the pointers:

| When you are… | Read |
|---|---|
| story, beats, hooks, loops | `library/story.md` |
| arcs, pacing, retention | `library/storytelling.md` |
| sets, sky, props, atmospheres | `library/worlds.md` |
| casting, posing, faces, crowds | `library/acting.md` |
| animating: characters, clips, controllers | §5 · `library/LIBRARY.md` |
| shots, named camera moves | `library/cameras.md` |
| captions | `library/captions.md` |
| picking an operating mode | §3 · `library/modes.md` |
| capturing natively: bridge, binary, era, modes | §0 · §1 · `tools/CAPTURE-NATIVE.md` |
| the native backend: film data, bridge, failures | `docs/NATIVE-BACKEND.md` |
| mixing, music, SFX, tone defaults | `STYLE.md` §1 · `library/qa-gates.md` |
| title, description, hashtags, thumbnail | `library/publishing.md` |
| results back (views → what to fix) | `library/analytics.md` |
| pre-publish gates | `library/qa-gates.md` |
| format / caption / frame rules in depth | `STYLE.md` (the craft spec) |
| whether an item exists at all | `library/index.json` · `scripts/library_check.py` validates it |

---

## 0. Environment (once per machine)

```bash
bash SKILL/scripts/setup.sh        # once: venv, node deps, fonts
```

`SKILL` = this skill's folder. It prints `All set` when ready — trust
that line only when it prints (setup fails loudly otherwise). Skill
tools run through `scripts/py` (venv python), never system python.

**Bun.** Recommended builder, *not* required: without it,
`new_video.sh` scaffolds but cannot build edited sources (it prints
the `bun run build` command for when Bun exists), and `selftest.sh`
falls back to the prebuilt bundle (unedited template only). Edited
`src/` needs Bun (or npm).

**Native renderer.** Every capture goes through
`tools/capture_native.mjs`, the adapter for the **talerender binary**
(Rust + wgpu). Three prerequisites, checked up front:

1. **The `talerender` binary** — the `talerender-binary` CI artifact
   (`turjaun985123/talerender`); no local build. Provision it at a
   stable path, point `TALERENDER_BIN` at it (commands + discovery:
   `tools/CAPTURE-NATIVE.md` §Prerequisites). An explicit
   `TALERENDER_BIN` is never second-guessed (bad path = hard error);
   the repo-checkout discovery slot has silently held a stale build
   before — do not rely on it.
2. **A Vulkan driver** for the render modes (`frames` / `sheet` /
   `video` / `castsheet`); RADV on the user's PC is production.
   Software Vulkan: correctness only, **no speed claim**. `check`
   needs no GPU.
3. **ffmpeg** on `PATH`.

**Era pairing fails closed.** Binary and bridged film data (§1, §5
step 4) are two halves of one bridge. A stale or missing binary
renders nothing rather than wrong frames: the telemetry call answers
`unknown argument: --film-telemetry` (exit 2), **no verdict line is
printed, and a missing verdict is a failed gate**. Remedy:
re-provision (CAPTURE-NATIVE §Prerequisites) and re-run; no flag
renders past a failed gate. Full symptom table + currency check:
CAPTURE-NATIVE §"Era pairing" + §"Symptom list" (exit-101 from a
current binary = engine defect, never an era problem).

**Retired (legacy history).** The Chrome/Chromium backend —
`tools/capture.mjs`, `tools/capture.ts`, `CHROME`, `CHROME_FLAGS`,
`SOFTWARE_GL`, the `preview` mode, `tools/perf_probe.mjs` — is
**retired**: no effect on the native adapter.

---

## 1. Project layout & tools

A project is a folder made by `scripts/new_video.sh`:

```
myshort/
  script.json        YOU write: title, voice, music, lines[{who, text, caps?}]
  src/shots.ts       YOU write: the shots (from the template)
  src/core/          the engine (copied; read-only in a project)
  tools/             capture_native.mjs (+ native_modes/, CAPTURE-NATIVE.md),
                     cues_native.py, castsheet_native.py, mix.py, measure.py,
                     script_lint.py, chunk_caps.py  (project copies)
  native/            bridged film data (§5 step 4): film.json, scenes/film/*.scene.json,
                     film/ (timing/anchors/captions + assets/)
  data/              generated: narration.wav, lines.json, words.json, cues.json, mix.wav
  review/            your QA sheets
  renders/           final MP4s (+ <mp4>.render.json sidecars, native-frames/ cache)
```

Run tools from inside the project folder. Every command appears in
context at its step (§§5–7) and end-to-end in `QUICKSTART.md`.

**Native capture — the modes in one view.** `capture_native.mjs` is
the only capture tool; invoking it *is* the native path (one guard: an
explicit non-native `RENDERER` refuses, exit 2 — leave it unset). Full
contract: `tools/CAPTURE-NATIVE.md` §Modes:

| mode | verdict behaviour |
|---|---|
| `check` | telemetry audit, `CHECK OK` / `CHECK FAILED`; exits 0 / 1, **3 = telemetry could not run**. Caption width/fit = WARN unless `CAP_CHECK=strict` (§5 step 8) |
| `frames` / `video` | gated: telemetry first; refuse on failed/missing verdict. Clean PNGs, integrity-checked cache |
| `sheet` | tiles frames + audit lines report-only; audit unrunnable → `CANVAS OVERFLOW: audit unavailable`, exit 1. Review deliverable, **not a golden**: `docs/GOLDEN.md` owns "Golden" |
| `castsheet` | one frame per pose/mood/look/held prop; no-plate props **skipped by name**, never faked (§6) |
| `cues` | **routing only**: prints the emitter route, exit 1; never writes `data/cues.json` (§5 step 7) |
| `preview` | **retired**; answers with sheet/frames/video, exit 1 |

**No film data, no capture.** The renderer does not read
`src/shots.ts`; a project must be bridged first (§5 step 4). An
unbridged project fails loudly in every mode, naming the bridge step —
the adapter never improvises film data or falls back to another
backend. Film data is validated up front against the manifest
(`talerender-film` v1; full validation list: CAPTURE-NATIVE §"Film
data layout") — a broken bridge fails there with the full missing
list. Environment: `TALERENDER_BIN`, `NATIVE_DIR`, `NATIVE_FILM_DIR`,
`NATIVE_FRAMES_DIR`, `FPS` (= the manifest's fps), `CAP_CHECK`.

More tools (skill-level): `SKILL/scripts/selftest.sh` (whole pipeline
on the template — must print `SELFTEST PASSED`) and
`SKILL/scripts/py SKILL/scripts/library_check.py` (catalog valid).

Engine facts: stage 1280×1408 units before a 1080×1920 canvas; faces
at y≈100–520, captions at y≈1340–1550 — never compete with them.
**Prop-reach guarantee:** a held prop within ~200 units of the grip is
always fully drawn, at any arm angle. Everything reusable is
catalogued in `library/index.json` with snippets and parameter lists:
browse before building.

---

## 2. Intake — topic, facts, voice (the funnel)

New video request? Do NOT start building. Walk the user down this
funnel (one question at a time is fine; sensible defaults stated):

1. **Topic.** One sentence: who/what, where, and the twist. Only a
   theme? Propose 3 topics, let them pick.
2. **Facts.** Real story? Verify the load-bearing facts on the web;
   sources go in `script.json` `sources`. Invented? Say so — mark
   `"fiction": true`.
3. **Tone.** funny / amazing / serious — picks the default voice,
   music and shot grammar; recorded as `"tone"`.
4. **Voice.** The tone's default, or: `am_michael` (US male),
   `bm_george` (UK male), `af_heart` (US female), `bf_emma` (UK
   female). Speed ~1.0–1.1.
5. **Length.** Count with the estimate tool (§4) — never guess.
   Measured @1.05: ~60 s ≈ 160–176 words in `am_michael`, ≈ 138–152
   in `bm_george`.
6. **Handle.** Folder name = slug of the title. Default:
   description-only unless they ask.

**Tone defaults** (any field can be overridden in script.json; the
full selector — gap, grade, register, arbitration — is
`library/story.md` §5):

| tone | voice · speed | music | shot grammar |
|---|---|---|---|
| funny | am_michael · 1.05 | bounce | gags, double-takes |
| amazing | am_michael · 1.05 | tension | reveal, crane/orbit |
| serious | bm_george · 1.05 | bed | slowPush, restraint |

**Requirements snapshot.** Close with one line in your plan: catalog
needs, how many new items must be built (the story gate budgets at
most one new set piece per episode — `library/story.md` §1), the
expected render cost.

### Autonomous mode

When the standing instruction is **"make it and report"** (one-line
topic + standing instruction), the funnel and the §4 "Build it?" gate
**collapse into a reported plan**:
run the funnel silently on the defaults, **state the plan in your
report** (topic, facts + sources, tone, voice, length, handle), then
build. A correction after that report counts as **one correction
loop**; target: a finished short in **≤ 2 correction loops**. Tone is
*reported, never blocking*.

---

## 3. Operating modes

Declare `"mode"` in `script.json`; absent means `standard`. A mode
changes **review depth, deliverables and defaults — never a gate
threshold, the resolution, the fps or the CRF** (Rule 9). Modes compose
with tone (§2) and `"loop": true`. No tool reads `mode` yet — a
contract between the user and you. Full spec: `library/modes.md`.

| mode | what changes |
|---|---|
| `draft` | exploration: lint + voice + check + sheet; no master/metadata; labelled DRAFT |
| `standard` | default — all Gates 0–7 |
| `high-quality` | standard + `CAP_CHECK=strict` from the first check, frames at every beat, castsheet read |
| `quick` | autonomous funnel (§2); Gates 0, 1, 2, 4, 7 mandatory, Gate 3 = sheet + 3 spot frames, Gate 6 deferred |
| `educational` | serious defaults, recap beats as lines; pacing-band changes need user approval (Rule 9) |
| `client-review` | deliverable = review package (sheet + frames + video); master only after approval |
| `experimental` | opt-in items / new paths, each named in NOTES; never a client deliverable unless asked |

---

## 4. Plan — script, discover, estimate, get the nod

1. Scaffold: `bash SKILL/scripts/new_video.sh myshort`. **If you copy
   an existing project instead, delete its `data/` and `build/` first**
   — stale timings and bundles silently outvote your edits.
2. Write `script.json`: `title`, `voice`, `speed`, `music`, `tone`,
   `mode` (§3), `sources`, and `lines`: `[{ "who": "narrator", "text":
   "...", "caps": "authored | caption | chunks" }]`. Author `caps` on
   every line (chunking contract: `library/captions.md`). Set `"gap"`
   (pause between lines; template 0.18, voice.py fallback 0.30 — always
   explicitly) and `"lead"` (silence before line 1; template 0.3, keep
   ≤ 0.5 — Gate 0 checks it). Beat-map on paper first: hook (line 1) →
   escalate → turn → button/loop (`library/story.md`). **Template
   honesty:** the shipped template example passes Gate 0 (0 FAIL; two
   advisory WARNs) — the format reference as well as a passing script.
3. **Discover before you write shots.** Search `library/index.json` by
   kind/category for every set, character, clip and prop the beat map
   needs, library-first: **reuse → parameterize → extend → create**.
   A created item is registered in the same patch
   (`library/LIBRARY.md`).
4. Estimate before voicing: `SKILL/scripts/py
   SKILL/scripts/estimate.py myshort` prints per-line and total
   duration from the voice's measured words-per-second. `--plan
   SECONDS` is the inverse — words/lines that fit SECONDS. Target the
   requested length ±10%.
5. Lint: from inside the project folder, `SKILL/scripts/py
   tools/script_lint.py .` — gates hook, chunk shape, loop and tone
   *before* you spend a render. Fix FAILs now.
6. **"Build it?"** Show the user the script, the estimate, the shot
   plan (one line per shot: framing + camera move + the word it lands
   on). Wait for the nod. *(Autonomous mode — §2: report and proceed.)*

---

## 5. Build

1. **Voice:** `SKILL/scripts/py SKILL/scripts/voice.py .` →
   `data/narration.wav` + `data/lines.json`. Own recording instead?
   `words.py . --audio your-vo.mp3` (via `SKILL/scripts/py`).
2. **Words:** `SKILL/scripts/py SKILL/scripts/words.py .` →
   `data/words.json`. If it prints the **WORDS FALLBACK banner**,
   Whisper failed and the timings are *estimates* (`words.fallback`
   marker written) — say so in your report; never present estimates as
   measured.
3. **Check the duration now:** compare `data/lines.json`'s total to
   the target: >~15% off → fix the script and re-voice *before*
   writing shots (shots anchor to word times a re-voice invalidates).
4. **Shots:** write `src/shots.ts`. Rules:
   - Anchor cuts and captions to words: `cut(i)` = just before line i;
     `Wd('word', i)` = start of first matching word in line *i*
     (`Wd('word', i, 'e')` = its end; throws on no match — lengthen
     the prefix). `L(i)`/`Le(i)` = line start/end.
   - One named move per shot (`library/cameras.md`):
     hook-smash-in on line 1, dolly-reveal on the reveal word, final
     shot = first shot's framing (the loop).
   - **Camera-distance rule:** at fov 36 a 10 m object read whole needs
     the camera **25–30 m** away (`distForHeight`; derivation in
     `library/cameras.md`). The framing linter (§6) warns on overflow
     or subjects under 15% of frame height.
   - Cast once, in `registerCast`, one look per character (channel
     rule: same face/proportions/signature items every scene; ageing =
     posture and clothing, never a new face). Presets: `core/looks.ts`.
   - Build after every meaningful edit (`bun run build` or npm) — a
     stale bundle is the #1 silent bug.

   **Bridge — shots are not capturable until they are film data.**
   The renderer does not read `src/shots.ts`: staging is transcribed
   **once, upstream of capture**, into the project's `native/` film
   data (§1). Assemble four inputs first: (1) timing data;
   (2) transcribed segment scenes (`*.scene.json` with `shot` blocks);
   (3) rasterised assets (a PNG per plate and caption strip, plus
   calendar/sign PNGs **only for what the film declares — never invent
   calendar/sign values**); (4) optional skeleton report. Then:

   ```bash
   TR=~/workspace/talerender
   python3 $TR/tools/bridge/build_bridge.py \
       --project . --scenes <transcribed-scenes-dir> \
       --assets-dir <rasterised-assets-dir>
   ```

   Caption `fit` is **measured** by the builder, never assumed
   (`--allow-assumed-fit` escape: explicit, manifest-recorded, never
   for a master unreported). Done when: builder exits
   0, the standalone validator prints `RESULT: OK`, and `node
   tools/capture_native.mjs check` prints `CHECK OK`. **A fresh bridge
   is not STALE**: STALE = drift from `MANIFEST-SHA` or the legacy flat
   plates shape. **Re-bridge after any staging change**: a stale bridge
   silently outvotes your `shots.ts` edits like a stale bundle. Full
   procedure: `docs/NATIVE-BACKEND.md`.
5. **Animate with the v6 layer.** Compose `mergePartials`
   (`LAYER_ORDER`: base → locomotion → action → acting → face).
   **This step's full text lives in `library/intelligence-layer.md`** —
   the map: characters `core/characters.ts` (`defineCharacter`,
   `instantiate`) · clips `core/clips.ts` +
   `core/cliplib.ts` (`ClipDef`, `CLIP_LIBRARY`) · controllers
   `core/controller.ts` + `core/control.ts` (`locomotionController`)
   · locomotion `core/locomotion.ts` (`walkCycle`, `runCycle`,
   `locomotion` driver) · actions `core/actions.ts` (`jump`,
   `tripFall`) · mechanics `core/mechanics.ts` (`squashStretch`) ·
   IK `core/ik.ts` (`twoBoneIK`) · secondary `core/secondary.ts`
   (`tailChain`, `earFlick`) · faces `core/face.ts` (`gazeTrack`) ·
   acting `core/acting.ts` (`ACTING_LIBRARY`) · moves
   `core/moves.ts` (`sitDownClip`, `kneelClip`) · dialogue
   `core/dialogue.ts` (`visemeTrack`) · physics
   `core/physics.ts` (`ballisticArc`). One law:
   locomotion phase comes from DISTANCE via `walkPhase` (corrected
   sign), never from t.
6. **Dialogue plan (dialogue episodes only).** `dialogue.json` —
   `{lines:[{speaker, text?}]}` (line index = words' line id).
   After words.py, run
   `SKILL/scripts/py tools/dialogue_plan.py data/words.json dialogue.json -o data/dialogue-plan.json`.
   In shots: feed `plan.emphasis[].word` to `emphasisTrack`;
   `visemeTrack` needs no plan; `cueSuggestions` may be pasted into
   cues. The module's honesty statement, verbatim:

   > words.json carries WORD timings only — no phonemes, no audio energy. Everything in this module is an APPROXIMATION layered on word spans: mouth openness is shaped by viseme CLASSES guessed from a word's letters (vowels open, b/p/m close, s/f narrow), never by measured phonetics. It reads as speech rhythm at cartoon scale. It is NOT phonetic truth, and no tool in the skill may claim otherwise. Dialogue TEXT is never altered by this module or by dialogue_plan.py — letters are read from a normalised COPY for classification; the original strings pass through untouched.
7. **Cues & mix:** SFX cues are declared in `src/shots.ts`, anchored
   to words — `cue(Wd('1914', 0), 'ding', { gain: 0.7 })` (21 types:
   `library/index.json`, kind `sfx`); extract with `python3
   tools/cues_native.py` → `data/cues.json`, then `SKILL/scripts/py
   tools/mix.py .`. The emitter reads the bridged cues (`shot.cues`);
   an unbridged project fails there, naming the bridge step. **Clip
   events are not cues:** clips/actions emit semantic event names
   (`takeoff`, `land`, `fall-impact`, …) outside the 21 FX types —
   routed to a `data/clip-events.json` sidecar, never into cues.json
   (mix.py skips event names; that beat would get no sound). Standard
   path: `build_cues` (`tools/audio_recipes.py`) compiles recipe +
   events into mix-ready cues.json, *failing loudly* on unmappable
   events. Loop episodes: `"loop": true`, outro ≤ 0.3 s
   (seamless join, no terminal fade). The mix prints `loudness:
   PASS/FAIL` (non-zero exit on FAIL). Target −14 LUFS, peak ≤ −1.
8. **Captions:** authored `caps` per line (§4). Floors: **width
   ≤ 850 px and fit ≥ 0.68 are HARD** (WARN by default;
   `CAP_CHECK=strict` makes them fail the check). The ≥ 0.33 s/word
   floor is **advisory only** — **width wins** (ruling R5). Never fix
   a width/fit failure by shrinking below the floors; re-chunk the
   line.
9. **Check:** `node tools/capture_native.mjs check` must print `CHECK
   OK` (exits 0 / 1 / 3 when telemetry could not run). Read *every*
   line: canvas overflow (hard fail), continuity, caption audit,
   framing warnings. Fix real warnings; rest of the gates: §6/§7.

---

## 6. Review — look at the frames

Never describe a frame you haven't opened. Never ship on the check
alone.

1. Sheet: `node tools/capture_native.mjs sheet review/all.jpg 0.5 9` —
   read the whole sheet. Frame 0 **is** the hook: subject + situation
   legible with the sound off. On character-heavy
   episodes, first run `node tools/capture_native.mjs castsheet
   review/cast` and read it — a broken look shows there before it
   costs a film sheet. **Read the castsheet's skip list**: a skipped
   held item is not a reviewed look; report it as skipped, never as
   passed.
2. Full-size frames at every story beat (`capture_native.mjs frames
   review/full "<t,t,…>"` — clean PNGs, `t<time>.png`): faces clear of
   the caption zone and the right rail; held props in frame at gesture
   peaks; no clipping; captions legible on the **brightest and
   darkest** frames (open both).
3. The composition warnings from `check` are your second pair of eyes
   — reconcile each against the sheet (real vs known advisory) and say
   which in your report.
4. Loop test (stills judgement): first and last frame side by side —
   same framing family, the button line lands, nothing in the last
   0.3 s fights the restart.
5. Fix → rebuild → **re-bridge** → re-check → new sheet. One fix round
   per report.

The full gate list (Gates 0–7, with exact pass lines) is
`library/qa-gates.md`. The quality bar is the mission rubric;
`STYLE.md` holds the rules.

---

## 7. Finish — master, metadata, handoff

1. **Master:** `node tools/capture_native.mjs video renders/<slug>.mp4`
   — 1080×1920, 30 fps, CRF 18, faststart, with the provenance sidecar
   `renders/<slug>.mp4.render.json` beside it (fields: CAPTURE-NATIVE
   §video; unsupplied fields are `null`, never invented). A `--draft`
   encode exists (veryfast, CRF 23) for
   clips and tests; never a master. (On this class of VM the render is
   slow and proves correctness only; the user's GPU machine renders
   the same command in minutes — same file, same quality.)
2. **Loop test on the master:** play the last 3 s + first 3 s three
   times back-to-back. Any hitch, fade or level jump = fix the mix
   (`"loop": true`, outro ≤ 0.3 s) and re-render.
3. **Loudness re-check:** `SKILL/scripts/py tools/measure.py .` on the
   shipped mix — must read −14 LUFS ± 0.5, peak ≤ −1 dBTP.
4. **Metadata:** title/description/hashtags/thumbnail text come from
   `library/publishing.md`; validate with `SKILL/scripts/py
   SKILL/scripts/metadata_check.py .` Fix FAILs before handoff.
5. **Report** (the delivery is the report): what the video is,
   duration, every gate's verdict line (CHECK / OVERFLOW / CONTINUITY
   / CAPTION AUDIT / loudness / loop), the sheet path, the master path
   and its sidecar, and the honest list of what's imperfect. If a gate
   didn't run, say so — never claim a test passed that didn't run.

---

## Hard rules (never break)

- **Never lower resolution, fps or CRF for speed.** Speed comes from
  the GPU, never from quality. A mode (§3) changes review depth and
  deliverables only — never a gate threshold.
- **Native only.** No step of making a film launches a browser; there
  is no other renderer to select. An unbridged project's next step is
  the bridge (§5 step 4) — never a retired backend (**legacy
  history**, not a fallback).
- **Era pairing fails closed.** A missing or stale `talerender` binary
  stops capture with the remedy printed (§0). Never work around a
  failed or missing telemetry verdict — no flag renders past it, and a
  partial frame directory is never a finished capture.
- **No AI-generated images or video** in a production. Everything on
  screen is engine code. (AI *voice* is the product; AI *pictures* are
  not.)
- **No API keys, no spending, no uploads.** Rendering and publishing
  are the user's steps unless they explicitly hand them over.
- **Never overwrite a user's project.** New work = new folder.
- **Original writing only.** Facts verified + sources in script.json;
  fiction marked as fiction.
- **A gate you didn't run is a gate you report as not run.**
