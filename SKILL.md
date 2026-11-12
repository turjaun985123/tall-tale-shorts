---
name: tall-tale-shorts
version: 5.0
description: Tall Tale Shorts — make a finished faceless vertical short (1080×1920, 30 fps, ~30–60 s): real recorded-style AI narration (Kokoro), word-level timing (Whisper), expressive 2D cartoon characters inside real-time 3D scenes (three.js), aimed 3D cameras, word-captions, procedural sound — rendered locally, free, no API keys. Use for any request to make a narrated vertical story video, a "faceless short", a Tall Tale episode, or to continue/extend one.
---

# Tall Tale Shorts

**Version 5.0** — `CHANGELOG.md` has what changed; `README.md` keeps the
pre-v5 history.

A complete, local, free pipeline for faceless vertical shorts. You write a
~40–60-second narrated story; the skill voices it with a real TTS voice,
times every word, stages it with expressive 2D cartoon characters inside
3D scenes (three.js, headless Chrome), cuts and captions on the spoken
words, adds procedural music/SFX, and renders the master.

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
| planning shots, named camera moves | `library/cameras.md` |
| writing or fixing captions | `library/captions.md` |
| mixing, music, SFX, tone defaults | `STYLE.md` §5 (sound rules) · `library/qa-gates.md` Gate 4 |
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

**Bun.** Bun is the recommended builder (fast, strict TypeScript). It is
*not* required to run the pipeline — without it, `new_video.sh` scaffolds
the project but cannot build edited sources: it prints the `bun run
build` command to run once Bun is installed, and `selftest.sh` falls back
to the template's shipped prebuilt bundle (which only covers the
*unedited* template). If you edited `src/`, you need Bun (or npm) to
rebuild — that is the honest limit.

**GPU capture.** On Linux, capture turns on the GPU ANGLE flags by
default when a GPU is present (`--use-gl=angle --use-angle=gl`): ~0.15 s
per frame instead of ~3 s of software rendering, at **identical quality**
(same resolution, fps and CRF). Set `CHROME_FLAGS` only to *override*
the default; set `SOFTWARE_GL=1` to force the software path (machines
with no GPU, or debugging a driver issue). `capture` prints the flags it
used at startup — believe that line, not this doc.

---

## 1. Project layout & tools

A project is a folder made by `scripts/new_video.sh`:

```
myshort/
  script.json        YOU write this: title, voice, music, lines[{who, text, caps?}]
  src/shots.ts       YOU write this: the shots (copied from the template)
  src/core/          the engine (copied; treat as read-only in a project)
  tools/             capture.mjs (render+check), mix.py, measure.py, script_lint.py,
                     chunk_caps.py (the project's own copies; voice.py/words.py stay
                     skill-level, in SKILL/scripts/)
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
node tools/capture.mjs frames 12.5 out.jpg # one full-size frame (JPEG or PNG) at t seconds
node tools/capture.mjs video renders/x.mp4 # full master: CRF 18, faststart; kill-safe (.part.mp4 renamed on success)
```

More tools (skill-level): `SKILL/scripts/selftest.sh` (the whole
pipeline on the template — must print `SELFTEST PASSED`),
`SKILL/scripts/py SKILL/scripts/metadata_check.py <project>`
(publishing metadata), `SKILL/scripts/py
SKILL/scripts/library_check.py` (the catalog is valid),
`tools/measure.py` in each project (standalone loudness re-check of
`data/mix.wav`).

Engine facts worth knowing before you write shots:

- Stage: 1280×1408 units in front of a 1080×1920 canvas; faces live at
  y≈100–520, captions at y≈1340–1550 — never compete with them.
- **Prop-reach guarantee:** a held prop within ~200 units of the grip is
  always fully drawn, at any arm angle.
- Sets/props/atmospheres/shots/poses/moods are catalogued in
  `library/index.json` with copy-paste snippets — browse it before
  building anything from scratch.

---

## 2. Intake — topic, facts, voice (the funnel)

New video request? Do NOT start building. Walk the user down this funnel
(one question at a time is fine; sensible defaults stated):

1. **Topic.** One sentence: who/what, where, and the twist. ("A girl
   survives a plane crash alone in the jungle.") If they gave only a
   theme ("something amazing"), propose 3 topics and let them pick.
2. **Facts.** Real story? Verify the load-bearing facts on the web and
   put sources in `script.json` `sources`. Invented story? Say so — and
   mark `"fiction": true`.
3. **Tone.** funny / amazing / serious — it picks the default voice,
   music and shot grammar (table below) and is recorded as `"tone"` in
   script.json (the lint checks the script against it).
4. **Voice.** Offer the default for the tone; alternatives: `am_michael`
   (US male), `bm_george` (UK male), `af_heart` (US female), `bf_emma`
   (UK female). Speed ~1.0–1.1 (`"speed"` in script.json).
5. **Length.** ~60 s ≈ 140–150 words; ~30 s ≈ 75–80 words. Count with
   the estimate tool (§3) — never guess.
6. **Handle.** How they'll find it later: folder name = slug of the
   title. Default: description-only handle (no on-screen text) unless
   they ask for one.

**Tone defaults** (any field can be overridden in script.json):

| tone | voice · speed | music | shot grammar |
|---|---|---|---|
| funny | am_michael · 1.05 | bounce | bounce grammar, wide-gags, double-takes |
| amazing | am_michael · 1.05 | tension | reveal grammar, crane/orbit scale |
| serious | bm_george · 1.05 | bed | slowPush default, reaction cut-ins, restraint |

### Autonomous mode

When the standing instruction is **"make it and report"** (a one-line
topic plus a standing instruction to proceed without asking), the funnel
above and the §3 "Build it?" gate **collapse into a reported plan**: run
the funnel silently with the defaults above, **state the plan in your
report** (topic as chosen, facts + sources, tone, voice, length,
handle), then build. A correction the user gives after that report
counts as **one correction loop**; the mission target is a finished
short in **≤ 2 correction loops**. Tone is *reported, never blocking*:
pick by the table, say what you picked, proceed.

---

## 3. Plan — script first, estimate, get the nod

1. Scaffold: `bash SKILL/scripts/new_video.sh myshort` (copies the
   template). **If you copy an existing project instead, delete its
   `data/` and `build/` first** — stale timings and bundles silently
   outvote your edits.
2. Write `script.json`: `title`, `voice`, `speed`, `music`, `tone`,
   `sources`, and `lines`: `[{ "who": "narrator", "text": "...", "caps":
   "authored | caption | chunks" }]`. Author `caps` on every line
   (chunking contract: `library/captions.md`). Set `"gap"` — the pause
   in seconds between spoken lines (template default 0.18; voice.py's
   built-in fallback is 0.30 — always set it explicitly).
   Beat-map the story on paper first: hook (line 1) → escalate → turn →
   button/loop. Story shapes, hooks and loop rules: `library/story.md`.
3. Estimate before voicing: `SKILL/scripts/py
   SKILL/scripts/estimate.py myshort` prints the per-line and total
   duration from the voice's
   measured words-per-second (`--plan` prints the line-by-line plan).
   Target the requested length ±10%.
4. Lint: from inside the project folder, `SKILL/scripts/py
   tools/script_lint.py .` — gates the hook, chunk shape, loop and tone
   rules *before* you spend a render. Fix FAILs now; they're 10×
   cheaper here.
5. **"Build it?"** Show the user: the script, the estimate, the shot
   plan (one line per shot: framing + camera move + the word it lands
   on). Wait for the nod. *(Autonomous mode — §2: report the plan and
   proceed instead of waiting.)*

---

## 4. Build

1. **Voice:** `SKILL/scripts/py SKILL/scripts/voice.py .` →
   `data/narration.wav` + `data/lines.json`. Own recording instead?
   `SKILL/scripts/py SKILL/scripts/words.py . --audio your-vo.mp3`.
2. **Words:** `SKILL/scripts/py SKILL/scripts/words.py .` →
   `data/words.json`.
   If it prints the **WORDS FALLBACK banner**, Whisper failed and the
   timings are *estimates* (a `data/words.fallback` marker is written) —
   say so in your report; don't present estimate timings as measured.
   (`FS_WORDS_STRICT=1` turns the fallback into a hard failure.)
3. **Check the duration now:** read `data/lines.json`'s total against
   the target. More than ~15% off? Fix the script (add/cut lines) and
   re-voice *before* writing shots — shots anchor to word times that a
   re-voice invalidates.
4. **Shots:** write `src/shots.ts`. Rules that keep you out of trouble:
   - Anchor cuts and captions to words: `cut(i)` = just before line i;
     `Wd('word', i)` = the start time of the first word in line *i*
     whose text starts with that prefix (`Wd('word', i, 'e')` = its
     end; it throws when nothing matches — lengthen the prefix for
     repeated words). `L(i)`/`Le(i)` = line start/end.
   - One named move per shot, from the catalog (`library/cameras.md`):
     hook-smash-in on line 1, a dolly-reveal on the reveal word, the
     final shot returns to the first shot's framing (the loop).
   - **Camera-distance rule (fov 36 ≈ 20.7° horizontal):** to read a
     10 m object whole, the camera sits **25–30 m** away. Wider fov or
     a bigger subject ⇒ farther. The framing linter (§5) warns when a
     subject exceeds the frame or shrinks under 15% of frame height.
   - Cast once, in `registerCast`, with one look per character (the
     channel rule: the same face, proportions and signature items in
     every scene — ageing is posture and clothing, never a new face).
     Look presets (kid/adult/tall/elder/stocky): `core/looks.ts`.
   - Build after every meaningful edit: `bun run build` (or the npm
     equivalent setup printed). A stale bundle is the #1 silent bug.
5. **Cues & mix:** SFX cues are declared in `src/shots.ts`, anchored to
   words (`{ at: Wd('stamp', i), fx: 'stamp' }` — the 21 cue types are
   catalogued in `library/index.json`, kind `sfx`); extract them with
   `node tools/capture.mjs cues` → `data/cues.json`, then
   `SKILL/scripts/py tools/mix.py .`. Loop episodes
   additionally set `"loop": true` in script.json (no terminal music
   fade — the join must be seamless) and keep the outro ≤ 0.3 s. The
   mix prints `loudness: PASS/FAIL` and exits non-zero on FAIL — a
   failed mix is not a finished mix. Target −14 LUFS, true peak ≤ −1.
6. **Captions:** authored `caps` per line (§3). The floors, from the
   renderer's own measurements in the §5 audit: **rendered width ≤ 850
   px and fit ≥ 0.68 are HARD** (WARN by default; `CAP_CHECK=strict`
   makes them fail the check — v5 test shorts must pass strict). The
   ≥ 0.33 s/word display-time floor is **advisory only** — at natural
   speech rates it conflicts with the width floor, and **width wins**
   (ruling R5). Never fix a width/fit failure by shrinking below the
   floors; re-chunk the line.
7. **Check:** `node tools/capture.mjs check` must print `CHECK OK` (it
   exits non-zero on failure — believe the exit code too). Read *every*
   line it prints: canvas overflow (a hard fail), continuity, the
   caption audit, composition/framing warnings. Fix warnings that are
   real; the rest of the gates are in §5/§6.

---

## 5. Review — look at the frames

Never describe a frame you haven't opened. Never ship on the check
alone.

1. Sheet: `node tools/capture.mjs sheet review/all.jpg 0.5 9` — read
   the whole sheet. Frame 0 **is** the hook: subject + situation legible
   with the sound off, in under a second.
2. Full-size frames at every story beat (`capture.mjs frames <t>`):
   faces clear of the caption zone (y 1340–1550) and the right rail;
   held props inside the frame at gesture peaks; no prop clipping
   through faces/bodies; captions legible on the **brightest and
   darkest** frames (open both).
3. The composition warnings from `check` are your second pair of eyes —
   reconcile each one against the sheet (real problem vs known
   advisory) and say which in your report.
4. Loop test (stills judgement): put the first frame and the last frame
   side by side — same framing family, the button line lands, nothing
   in the last 0.3 s fights the restart. (The play-through loop test is
   §6, on the master.)
5. Fix → rebuild → re-check → new sheet. One fix round per report.

The full gate list (Gates 0–5, in order, with the exact pass lines) is
`library/qa-gates.md`. The quality bar for story + craft is the mission
rubric; `STYLE.md` holds the detailed rules behind every gate.

---

## 6. Finish — master, metadata, handoff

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
  the GPU flags (§0), never from quality.
- **No AI-generated images or video** in a production. Everything on
  screen is engine code. (AI *voice* is the product; AI *pictures* are
  not.)
- **No API keys, no spending, no uploads.** Rendering and publishing
  are the user's steps unless they explicitly hand them over.
- **Never overwrite a user's project.** New work = new folder.
- **Original writing only.** Facts verified + sources in script.json;
  fiction marked as fiction.
- **A gate you didn't run is a gate you report as not run.**
