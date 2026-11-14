---
name: tall-tale-shorts
version: 6.0
description: Tall Tale Shorts — make a finished faceless vertical short (1080×1920, 30 fps, ~30–60 s): real recorded-style AI narration (Kokoro), word-level timing (Whisper), expressive 2D cartoon characters inside real-time 3D scenes (three.js), aimed 3D cameras, word-captions, procedural sound — rendered locally, free, no API keys. Use for any request to make a narrated vertical story video, a "faceless short", a Tall Tale episode, or to continue/extend one.
---

# Tall Tale Shorts

**Version 6.0** — `CHANGELOG.md` has what changed; `README.md` keeps the
pre-v5 history.

A complete, local, free pipeline for faceless vertical shorts. You write a
~30–60-second narrated story; the skill voices it, times every word,
stages it with expressive 2D cartoon characters inside 3D scenes
(three.js, headless Chrome), cuts and captions on the spoken words, adds
procedural music/SFX, and renders the master. Since v6 the characters
are data and the animation is a library — clips, controllers,
locomotion, IK, secondary motion — catalogued like everything else.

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
| mixing, music, SFX, tone defaults | `STYLE.md` §1 (sound) · `library/story.md` §5 · `library/qa-gates.md` Gate 4 |
| finishing: title, description, hashtags, thumbnail | `library/publishing.md` |
| reading results back (views → what to fix) | `library/analytics.md` |
| running the pre-publish gates | `library/qa-gates.md` |
| needing any format / caption / frame rule in depth | `STYLE.md` (the craft spec) |
| wondering whether an item exists at all | `library/index.json` (machine catalog) · `scripts/library_check.py` validates it |

---

## 0. Environment (once per machine)

```bash
bash SKILL/scripts/setup.sh        # once: venv (kokoro+whisper+scipy), node deps, fonts, Chrome check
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

**GPU capture.** On Linux, capture turns on the GPU ANGLE flags by
default when a GPU is present (`--use-gl=angle --use-angle=gl`): ~0.15 s
per frame instead of ~3 s software, at **identical quality** (same
resolution, fps, CRF). Set `CHROME_FLAGS` only to *override*; set
`SOFTWARE_GL=1` to force the software path (no GPU, driver debugging).
`capture` prints the flags it used — believe that line, not this doc.

---

## 1. Project layout & tools

A project is a folder made by `scripts/new_video.sh`:

```
myshort/
  script.json        YOU write this: title, voice, music, lines[{who, text, caps?}]
  src/shots.ts       YOU write this: the shots (copied from the template)
  src/core/          the engine (copied; read-only in a project)
  tools/             capture.mjs, mix.py, measure.py, script_lint.py, chunk_caps.py
                     (project copies; voice.py/words.py stay skill-level, SKILL/scripts/)
  data/              generated: narration.wav, lines.json, words.json, cues.json, mix.wav
  review/            contact sheets for your own QA
  renders/           final MP4s
```

Run tools from inside the project folder:

```bash
SKILL/scripts/py SKILL/scripts/voice.py .  # script.json → data/narration.wav + data/lines.json
SKILL/scripts/py SKILL/scripts/words.py .  # → data/words.json (word timings; --audio file.mp3 = your own VO)
node tools/capture.mjs cues                # → data/cues.json (SFX cues declared in src/shots.ts)
SKILL/scripts/py tools/mix.py .            # → data/mix.wav (voice + music + SFX; prints the loudness verdict)
node tools/capture.mjs check               # fast QA: CHECK OK/FAILED + overflow + composition + caption audit
node tools/capture.mjs sheet review/all.jpg 0.5 9   # contact sheet (this step/cols = the golden-sheet procedure)
node tools/capture.mjs frames review/full "1.2,8.4" # full-size JPEGs of those times, auto-named t<time>.jpg
node tools/capture.mjs castsheet review/cast        # one staged frame per pose/mood/look/held prop + castsheet.jpg
node tools/capture.mjs preview             # serve the project; prints a URL to watch it in a browser
node tools/capture.mjs video renders/x.mp4 # full master: CRF 18, faststart; kill-safe (.part.mp4 renamed on success)
```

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
| `client-review` | deliverable = review package (sheet + frames + preview URL); master only after approval |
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
   `node tools/capture.mjs cues` → `data/cues.json`, then
   `SKILL/scripts/py tools/mix.py .`. **Clip events are not cues:**
   clips and actions emit semantic event names (`takeoff`, `land`,
   `fall-impact`, …) outside the 21 FX types — written straight into
   cues.json, mix.py skips each one and that beat gets no sound. The
   standard path is `build_cues` (`tools/audio_recipes.py`): it
   compiles recipe + events (+ the existing cues.json as base) into a
   mix-ready cues.json and *fails loudly* on any event it cannot map.
   Optionally `tools/music_plan.py` proposes music sections first —
   confirm or edit the proposal before building. Loop episodes also
   set `"loop": true` in script.json (no terminal music fade — the
   join must be seamless) and keep the outro ≤ 0.3 s. The mix prints
   `loudness: PASS/FAIL` and exits non-zero on FAIL — a failed mix is
   not a finished mix. Target −14 LUFS, true peak ≤ −1.
8. **Captions:** authored `caps` per line (§4). The floors
   (renderer-measured): **rendered width ≤ 850 px and fit ≥ 0.68 are
   HARD** (WARN by default; `CAP_CHECK=strict` makes them fail the
   check). The ≥ 0.33 s/word display-time floor is **advisory only** —
   at natural speech rates it conflicts with the width floor, and
   **width wins** (ruling R5). Never fix a width/fit failure by
   shrinking below the floors; re-chunk the line.
9. **Check:** `node tools/capture.mjs check` must print `CHECK OK` (it
   exits non-zero on failure — believe the exit code too). Read *every*
   line it prints: canvas overflow (a hard fail), continuity, the
   caption audit, composition/framing warnings. Fix warnings that are
   real; the rest of the gates are in §6/§7.

---

## 6. Review — look at the frames

Never describe a frame you haven't opened. Never ship on the check
alone.

1. Sheet: `node tools/capture.mjs sheet review/all.jpg 0.5 9` — read
   the whole sheet. Frame 0 **is** the hook: subject + situation legible
   with the sound off, in under a second. On character-heavy episodes,
   first run `node tools/capture.mjs castsheet review/cast` and read
   it — every pose/mood/look/held prop staged once; a broken look shows
   there before it costs a film sheet.
2. Full-size frames at every story beat (`capture.mjs frames
   review/full "<t,t,…>"`): faces clear of the caption zone (y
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
5. Fix → rebuild → re-check → new sheet. One fix round per report.

The full gate list (Gates 0–7, in order, with the exact pass lines) is
`library/qa-gates.md`. The quality bar for story + craft is the mission
rubric; `STYLE.md` holds the detailed rules behind every gate.

---

## 7. Finish — master, metadata, handoff

1. **Master:** `node tools/capture.mjs video renders/<slug>.mp4` —
   1080×1920, 30 fps, CRF 18, faststart. (On this class of VM the encode
   is slow; the user's own GPU machine renders the same command in
   minutes — same file, same quality.)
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
   AUDIT / loudness / loop), the sheet path, the master path, and the
   honest list of what's imperfect. If a gate didn't run, say so —
   never claim a test passed that didn't run.

---

## Hard rules (never break)

- **Never lower resolution, fps or CRF for speed.** Speed comes from
  the GPU flags (§0), never from quality. A mode (§3) changes review
  depth and deliverables only — never a gate threshold.
- **No AI-generated images or video** in a production. Everything on
  screen is engine code. (AI *voice* is the product; AI *pictures* are
  not.)
- **No API keys, no spending, no uploads.** Rendering and publishing
  are the user's steps unless they explicitly hand them over.
- **Never overwrite a user's project.** New work = new folder.
- **Original writing only.** Facts verified + sources in script.json;
  fiction marked as fiction.
- **A gate you didn't run is a gate you report as not run.**
