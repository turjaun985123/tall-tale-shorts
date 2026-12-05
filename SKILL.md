---
name: tall-tale-shorts
version: 7.5
renderer: chrome-gpu
description: Tall Tale Shorts — make a finished faceless vertical short (1080×1920, 30 fps, ~30–60 s): recorded-style AI narration (Kokoro), word-level timing (Whisper), expressive 2D cartoon characters inside real-time 3D scenes (three.js), aimed 3D cameras, word-captions, procedural sound — rendered locally through headless Chrome with GPU ANGLE acceleration, free, no API keys. Use for any request to make a narrated vertical story video, a "faceless short", or a Tall Tale episode.
---

# Tall Tale Shorts

**Version:** the frontmatter `version:` field above is the single
stamp — the only place the version is written by hand
(`scripts/docs_check.py` checks every other declared surface against
it).

A complete, local, free pipeline for faceless vertical shorts: you
write a ~30–60-second narrated story; the skill voices it, times every
word, stages expressive 2D cartoon characters in 3D scenes,
cuts/captions on the spoken words, adds music/SFX, and renders the
master through headless Chrome (three.js / WebGL), GPU-accelerated
via ANGLE on Linux. Headless Chrome is the skill's renderer.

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
| capturing with Chrome: browser discovery, GPU flags, renderer string, mode contract | §0 · §1 · `tools/CAPTURE-CHROME.md` (project copy) |
| mixing, music, SFX, tone defaults | `STYLE.md` §1 · `library/qa-gates.md` |
| title, description, hashtags, thumbnail | `library/publishing.md` |
| results back (views → what to fix) | `library/analytics.md` |
| pre-publish gates | `library/qa-gates.md` |
| the independent quality critic (Gate 8) | `library/critic.md` |
| format / caption / frame rules in depth | `STYLE.md` (the craft spec) |
| repo-based project review and render loop | `docs/PROJECT-CI.md` |
| current v7.5 APIs and gates at a glance | `library/CHEATSHEET.md` |
| whether an item exists at all | `library/index.json` · `scripts/library_check.py` validates it |

---

## 0. Environment (once per machine)

```bash
bash SKILL/scripts/setup.sh        # once: venv, node deps, fonts, Chrome check
```

`SKILL` = this skill's folder. It prints `All set` when ready. Run skill tools through `scripts/py`
(venv Python).

**Bun.** Bun builds TypeScript and auto-rebuilds stale sources; without it,
capture requires a fresh prebuilt bundle. `selftest.sh` supports the unedited template.

**Chrome renderer.** Every capture goes through
`tools/capture.mjs`, which drives **headless Chrome** (three.js /
WebGL) — no npm packages, Node 22+ builtins only. Prerequisites, checked up front by `setup.sh`:

1. **A Chrome / Chromium / Brave binary** — discovered, never
   downloaded (`CHROME=/path` overrides; full 9-step order:
   `tools/CAPTURE-CHROME.md` §Prerequisites). Setup prints the found
   `--version` advisory-only; no floor.
2. **The GPU route.** On Linux, with `CHROME_FLAGS` unset and
   `SOFTWARE_GL` off, capture applies the GPU default
   `--no-sandbox --use-gl=angle --use-angle=gl` itself: ~0.15 s/frame
   on a real GPU vs ~3 s/frame on SwiftShader, at **identical
   quality** (same resolution, fps, CRF). An explicit `CHROME_FLAGS`
   always wins; `SOFTWARE_GL=1` forces software — never combine the
   two (capture warns). A documented Vulkan preset exists for
   Vulkan-healthier machines; never implicit (see the contract doc).
3. **ffmpeg** on `PATH`.

**The renderer string is the proof.** Setup reports GPU
*preconditions* only (`/dev/dri`, flag state) — its wording is
`PRECONDITIONS MET — not proven`: `/dev/dri` existing does not prove
ANGLE got the GPU. Proof is the capability line every page-opening
mode prints:
`capture: gl_renderer="<string>" gpu=<yes|no|unknown>`. Believe
that line: a SwiftShader / llvmpipe
string means `gpu=no` plus an explicit `SOFTWARE RENDERING` warning
— **correct output at CPU speed** (~3 s/frame), not a failure;
`gpu=unknown` means no usable renderer string was obtained.

---

## 1. Project layout & tools

**Visual references:** Previews live in the repo at `library/previews/` (no longer gitignored, no
separate archive). Run `scripts/py scripts/preview_audit.py` to see what is present vs owed; the
dispatch-only `previews.yml` workflow generates cast references in CI. From a project,
`node tools/capture.mjs castsheet "$SKILL/library/previews"` renders cast references. **Look at the
preview of anything you cast or stage before you use it** — choosing from catalogue names alone is
how blind, generic staging happens.

A project is a folder made by `scripts/new_video.sh`:

```
myshort/
  script.json        YOU write: title, voice, music, lines[{who, text, caps?}]
  src/shots.ts       YOU write: the shots (from the template)
  src/core/          the engine (copied; read-only in a project)
  index.html         the film page capture serves (window.OP — the capture API)
  sheet.html         the style-sheet page (regenerates the skill style sheet)
  castsheet.html     the cast page (window.CAST)
  build/             the built bundles (main.js, sheet.js, castsheet.js — bun run build)
  tools/             capture.mjs (capture.ts = its Bun port), perf_probe.mjs,
                     CAPTURE-CHROME.md, mix.py, measure.py,
                     script_lint.py, chunk_caps.py  (project copies)
  data/              generated: narration.wav, lines.json, words.json, cues.json, mix.wav
  review/            your QA sheets
  renders/           final MP4s
```

Run tools from inside the project folder. Every command appears in
context at its step (§§5–7).

**Chrome capture — the modes in one view.** `capture.mjs` is the
only capture tool; invoking it *is* the Chrome path (there is no
`RENDERER` variable in this edition). It serves the built page
(`index.html`, `window.OP`) over its own ephemeral server and drives
it over the DevTools protocol. Full contract:
`tools/CAPTURE-CHROME.md` §Modes:

| mode | verdict behaviour |
|---|---|
| `check` | boots the page; renderer + capability lines (§0), shots, captions, forward/reverse actor-state audit for opted-in shots, and a 0.25 s grid merged with shot, word, cue, and transition beats; `CHECK OK` / `CHECK FAILED`, exits 0 / non-zero. Caption width/fit = WARN unless `CAP_CHECK=strict` (§5 step 8) |
| `cues` | evaluates `OP.cues()` in the page and **writes** `data/cues.json` (a real mode, not routing — §5 step 7) |
| `frames` | full-size JPEGs (`t<time>.jpg`, q0.92) of the named times; no pre-render gate distinct from `check` itself |
| `sheet` | tiles sampled page frames (JPEG q0.8, timestamp labels) + audit lines report-only; a lost sample prints `unknown` and exits non-zero. Review deliverable, **not a golden**: `docs/GOLDEN.md` owns "Golden" |
| `castsheet` | one frame per pose/mood/look/held prop from `castsheet.html`; pre-flights on `castsheet.html` + `build/castsheet.js` (§6) |
| `video` | per-frame JPEGs to ffmpeg, standing encode contract; kill-safe (`.part.mp4` renamed on success). Chrome capture writes **no** provenance sidecar |
| `preview` | **live mode**: serves the project on `http://127.0.0.1:8765/` for a human to watch; launches no Chrome, never a production step |

**The built page is the capturable artefact.** Capture reads the
project directly — `src/shots.ts` via the built bundle — so there
is no bridge, no film data, and no transcription stage in this
edition. Environment that matters: `CHROME`, `CHROME_FLAGS`,
`SOFTWARE_GL`, `FPS`, `CAP_CHECK`, `QS`, `FRAME_TRANSPORT`
(experimental raw transport, `video` only).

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
| serious | bm_george · 1.05 | bed / piano | slowPush, restraint |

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
build. The funnel collapses **questions, never gates**: every gate
(Gates 0–8) runs in full, and there is **no correction-loop cap** —
an episode is done when the gates pass, not when a loop budget runs
out. Tone is *reported, never blocking*.

---

## 3. Operating modes

Declare `"mode"` in `script.json`; absent means `standard`. A mode
changes **review depth, deliverables and defaults — never a gate
threshold, the resolution, the fps or the CRF** (Rule 9). Modes compose
with tone (§2) and `"loop": true`. `scripts/run.py` validates `mode` and enforces its master-stage blocks. Full spec: `library/modes.md`.

| mode | what changes |
|---|---|
| `draft` | exploration: lint + voice + check + sheet; no master/metadata; labelled DRAFT |
| `standard` | default — all Gates 0–8 |
| `high-quality` | standard + `CAP_CHECK=strict` from the first check, frames at every beat, castsheet read |
| `quick` | autonomous funnel (§2); **review-only** — full Gate 3 (sheet + frames at every beat), no deliverable master; deliverables re-run in `standard`/`high-quality` |
| `educational` | serious defaults, recap beats as lines; pacing-band changes need user approval (Rule 9) |
| `client-review` | deliverable = review package (sheet + frames + video); master only after approval |
| `experimental` | opt-in items / new paths, each named in NOTES; never a client deliverable unless asked |

---

## 4. Plan — script, discover, estimate, get the nod

1. Scaffold: `bash SKILL/scripts/new_video.sh myshort`. Public repo/CI flow:
   `docs/PROJECT-CI.md`. When adapting an
   existing project, capture auto-rebuilds stale source bundles and refuses
   capture when `script.json` no longer matches `data/lines.json`; rerun
   `voice.py` and `words.py` after changing narration text.
2. Write `script.json`: `title`, `voice`, `speed`, `music`, `tone`,
   `mode` (§3), `sources`, and `lines`: `[{ "who": "narrator", "text":
   "...", "caps": "authored | caption | chunks", "visual": "..." }]` — every line also carries
   `visual`: the on-screen EVENT that line is showing (something moves, changes, lands or is
   revealed). Gate 0 FAILs a missing or static `visual` ("show, don't narrate": a character
   standing while the narrator explains is the banned pattern). Author `caps` on
   every line (chunking contract: `library/captions.md`). Set `"gap"`
   (pause between lines; template 0.18, voice.py fallback 0.30 — always
   explicitly) and `"lead"` (silence before line 1; template 0.3, keep
   ≤ 0.5 — Gate 0 checks it). Beat-map on paper first: hook (line 1) →
   escalate → turn → button/loop (`library/story.md`). **Template Gate 0:
   PASS** (0 FAIL, 3 advisory WARNs).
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
   tools/script_lint.py .` — gates story structure, caption anchors and
   exact font width, loop and tone *before* TTS or render. Fix FAILs now.
6. **"Build it?"** Show the user the script, the estimate, the shot
   plan (one line per shot: framing + camera move + the word it lands
   on). Wait for the nod. *(Autonomous mode — §2: report and proceed.)*

---

## 5. Build

1. **Voice:** `SKILL/scripts/py SKILL/scripts/voice.py .` →
   `data/narration.wav` + `data/lines.json` (supports optional `"voices"` cast map,
   `pitch`/`soft`, `preGap`, and `padTo` scene alignment). Own audio?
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
   - **Transitions:** use `transitionIn` camera travel when the story's
     geography supports a continuous path; author the connector world and
     align its endpoint with the incoming shot. Direct cuts remain right for
     new places and time jumps. See `library/cameras.md` and review the route
     start, midpoint, and end frames.
   - Prefer `active: { scene, show: [toon.group, ...] }` for declarative
     visibility; it hides managed Toons and resets their pivots before either
     the shot or its incoming transition. Register authored props with
     `registerStageProps(scene, props)` when they need the same isolation.
     `capture check` fails if visibility or pivot state changes with draw order in opted-in shots.
   - **Camera-distance rule:** at fov 36 a 10 m object read whole needs
     the camera **25–30 m** away (`distForHeight`; derivation in
     `library/cameras.md`). The framing linter (§6) warns on overflow
     or subjects under 15% of frame height.
   - Cast once, in `registerCast`, one look per character (channel
     rule: same face/proportions/signature items every scene; ageing =
     posture and clothing, never a new face). Presets: `core/looks.ts`.
   - Capture verifies `src/**/*.ts`, the project pages, and target
     bundle before Chrome starts. Stale sources auto-build with Bun;
     `--no-autobuild` / `AUTO_BUILD=0` fails closed.

   **No bridge.** Capture reads the built page directly (§1), without
   transcription or re-bridging. It rebuilds stale TypeScript and refuses
   a stale bundle.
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
   to words — `cue(Wd('1914', 0), 'ding', { gain: 0.7 })` (27 types:
   `library/index.json`, kind `sfx`); extract with `node
   tools/capture.mjs cues` → `data/cues.json`, then
   `SKILL/scripts/py tools/mix.py .`. Capture evaluates the page's
   `OP.cues()` — the authored `cue()` literals in `shots.ts` are the
   source — and writes exactly the shape `mix.py` consumes.
   **Clip events are not cues:** clips/actions emit semantic event names
   (`takeoff`, `land`, `fall-impact`, …) outside the 27 FX types —
   they are handled as events, never merged into cues.json, because
   mix.py skips each event name and that beat would get no sound. Standard
   path: `build_cues` (`tools/audio_recipes.py`) compiles recipe +
   events into mix-ready cues.json, *failing loudly* on unmappable
   events. Loop episodes set `"loop": true`, outro ≤ 0.3 s;
   non-looping endings set `"loop": false` so final captions clear at
   `lineEnd + 0.35 s`. Mix prints `loudness: PASS/FAIL`. Target −14 LUFS, peak ≤ −1.
8. **Captions:** authored `caps` per line (§4). Gate 0 checks width
   ≤ 850 px and fit ≥ 0.68 with the shipped Inter font before TTS. Chrome's
   `measureText()` audit is the final pixel check (WARN by default;
   `CAP_CHECK=strict` makes it fail the check). The ≥ 0.33 s/word
   floor is **advisory only** — **width wins** (ruling R5). Never fix
   a width/fit failure by shrinking below the floors; re-chunk the
   line.
9. **Check:** `node tools/capture.mjs check` must print `CHECK OK`
   (exits 0 on OK and non-zero on FAILED; there is no exit-3 class
   in this edition). Read *every*
   line: canvas overflow (hard fail), continuity, caption audit,
   framing warnings. Fix real warnings; rest of the gates: §6/§7.

---

## 6. Review — look at the frames

Never describe a frame you haven't opened. Never ship on the check
alone.

1. Sheet: `node tools/capture.mjs sheet review/all.jpg 0.5 9` —
   read the whole sheet. Frame 0 **is** the hook: subject + situation
   legible with the sound off. On character-heavy
   episodes, first run `node tools/capture.mjs castsheet
   review/cast` and read it — a broken look shows there before it
   costs a film sheet. Held props are drawn by the painter directly
   in this edition — there is no plate skip list; read the castsheet
   itself for broken looks.
2. Full-size frames at every story beat (`capture.mjs frames
   review/full "<t,t,…>"` — full-size JPEGs, `t<time>.jpg`): faces clear of
   the caption zone and the right rail; held props in frame at gesture
   peaks; no clipping; captions legible on the **brightest and
   darkest** frames (open both).
3. The composition warnings from `check` are your second pair of eyes
   — reconcile each against the sheet (real vs known advisory) and say
   which in your report.
4. Loop test (stills judgement): first and last frame side by side —
   same framing family, the button line lands, nothing in the last
   0.3 s fights the restart.
5. Fix → rebuild → re-check → new sheet. One fix round
   per report.

The full gate list (Gates 0–7, with exact pass lines) is
`library/qa-gates.md`. The quality bar is the mission rubric;
`STYLE.md` holds the rules.

---

## 7. Finish — master, metadata, handoff

1. **Master:** `node tools/capture.mjs video renders/<slug>.mp4` —
   1080×1920, 30 fps (`FPS=24` if 24 fps specified), CRF 18, faststart (`client-review`
   waits for frame approval first). `--draft` (veryfast, CRF 23) is for
   tests only. GPU ANGLE renders in minutes; software renders identically at CPU speed.
2. **Loop test on the master:** play the last 3 s + first 3 s three
   times back-to-back. Any hitch, fade or level jump = fix the mix
   (`"loop": true`, outro ≤ 0.3 s) and re-render.
3. **Loudness re-check:** `SKILL/scripts/py tools/measure.py .` on the
   shipped mix — must read −14 LUFS ± 0.5, peak ≤ −1 dBTP.
4. **Metadata & thumbnails:** compose close-up posters via
   `node tools/render_thumbs.mjs` (`src/thumb.ts`, rules in
   `library/publishing.md`); validate with `SKILL/scripts/py
   SKILL/scripts/metadata_check.py .` Fix FAILs before handoff.
5. **Report** (the delivery is the report): what the video is,
   duration, every gate's verdict line (CHECK / OVERFLOW / CONTINUITY
   / CAPTION AUDIT / loudness / loop), the sheet path, the master path,
   and the honest list of what's imperfect. The report must include the **Gate 8 line**:
   `QUALITY CRITIC: PASS` with the critic's identity and mean score — a deliverable master
   cannot be rendered by `run.py` without it. If a gate didn't run, say so — never claim a
   test passed that didn't run.

---

## Hard rules (never break)

- **Never lower resolution, fps or CRF for speed.** Speed comes from
  the GPU (ANGLE over the machine's GL/Vulkan driver via Chrome on
  the user's machine), never from quality. A mode (§3) changes review
  depth and
  deliverables only — never a gate threshold.
- **Chrome only (this edition).** Every capture goes through
  `tools/capture.mjs`; there is no other renderer to select within
  this edition. It auto-builds stale sources with Bun and fails closed
  when Bun is missing or the build fails — never render stale bundles.
- **No AI-generated images or video** in a production. Everything on
  screen is engine code. (AI *voice* is the product; AI *pictures* are
  not.)
- **No API keys, no spending, no uploads.** Rendering and publishing
  are the user's steps unless they explicitly hand them over.
- **Never overwrite a user's project.** New work = new folder.
- **Original writing only.** Facts verified + sources in script.json;
  fiction marked as fiction.
- **A gate you didn't run is a gate you report as not run.**
- **The maker never grades its own episode.** Gate 8 is an independent critic (a different
  agent/run) who watches the actual video at full speed and scores it (`library/critic.md`).
  No critic PASS, no deliverable. The maker never edits `review/CRITIC.json`.
