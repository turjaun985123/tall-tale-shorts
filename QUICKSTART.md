# QUICKSTART — zero to a finished film (Chrome edition)

One page. This is the shortest proven path through the skill: the reading
order and build sequence an independent agent actually used to ship a
complete film with only this skill (the v6.0 Definition-of-Done proof,
"Finn the Fox and the Bird Who Couldn't Fly"). `SKILL.md` is the router
and the authority — this page only orders it. `SKILL` below = this
skill's folder. Format: 1080×1920 · 30 fps · ~30–60 s · narration drives
everything. Identity: 2D stickman characters in 3D environments —
`CHARTER.md` is law.

| Stage | Command |
|---|---|
| Plan | `scripts/py scripts/run.py plan PROJECT` |
| Audio | `scripts/py scripts/run.py audio PROJECT` |
| Check | `scripts/py scripts/run.py check PROJECT --json` |
| Review | `scripts/py scripts/run.py review PROJECT --guides` |
| Master | `scripts/py scripts/run.py master PROJECT` |

For new project repositories and the push → downloadable review artifact →
approval-gated full render loop, follow [`docs/PROJECT-CI.md`](docs/PROJECT-CI.md).


## 1. Read, in this order (do not skip ahead)

**Visual references:** Git clones omit `library/previews/`. If you received the separate
`tall-tale-previews-<version>.zip`, verify its supplied SHA-256 and unzip it into
`library/previews/`; otherwise render available cast references with `node tools/capture.mjs castsheet "$SKILL/library/previews"` from a project. Full manifest-wide animated previews remain a maintainer PC/CI generation task.

1. `SKILL.md` — full. Environment (§0), layout (§1), the pipeline (§§4–7).
2. `library/intelligence-layer.md` — how characters, clips, controllers
   and locomotion compose; you write shots with this layer.
3. `library/qa-gates.md` — Gates 0–7 and their exact pass lines; know the
   finish line before you start.
4. `library/cameras.md` — the named camera moves; one per shot, by name.
5. `library/captions.md` — the `caps` chunking contract for `script.json`.
6. `library/publishing.md` — title / cover / metadata rules (Gate 6).
7. `library/examples/ex06-finn-pip/` — `README.md` + `CHECKS.md` +
   `src/shots.ts`: the closest shipped example to a full film.
8. `library/examples/ex04-weather-mood/src/shots.ts` — the
   environment-animation pattern (`treeSway` / `cloudDrift`).

Go deeper only when a step demands it: story → `library/story.md`;
sets/props → `library/worlds.md`; casting/faces → `library/acting.md`;
modes → `library/modes.md`; craft rules → `STYLE.md`.

## 2. Build, in this order

0. **Once per machine:** `bash SKILL/scripts/setup.sh` (prints `All set`),
   then provision the renderer exactly as `SKILL.md` §0 says. Setup
   discovers a Chrome / Chromium / Brave binary (never downloads one)
   and reports the GPU-route preconditions; there is no binary to
   provision and no workaround flag. The GPU route itself is proven
   only by the `capture: gl_renderer="..." gpu=...` capability line
   of a real capture run — believe that line, not the preconditions
   report.
1. **Scaffold:** `bash SKILL/scripts/new_video.sh myshort`. When adapting an
   existing project, capture auto-rebuilds stale bundles and fails with
   `STALE AUDIO` if narration text no longer matches timing data.
2. **Write `script.json`** (title, voice, speed, music, tone, `gap`,
   `lead`, `lines[]` with authored `caps` on every line). Beat-map first:
   hook → escalate → turn → button (`library/story.md`).
3. **Discover before writing shots:** from the project folder,
   `python3 tools/discover.py --index SKILL/library/index.json need "<need in plain words>"`
   (also `plan "<story sentence>"`). Reuse → parameterise → extend →
   create; register anything created (`library/LIBRARY.md`).
   > ℹ **Was a trap (hit by the DoD agent; fixed in v7 P0):** a project's
   > own `tools/discover.py` used to fail with `catalog index not found`
   > when run without `--index`. The project copy now resolves the skill
   > root itself (scaffold stamp / shared resolver), so `--index` is an
   > explicit override, not a requirement.
4. **Estimate, then lint (Gate 0):**
   `SKILL/scripts/py SKILL/scripts/estimate.py myshort`, then from the
   project folder `SKILL/scripts/py tools/script_lint.py .` — fix FAILs
   now, before any render.
   > The estimator uses the spoken-form D3 refit, including digit expansion,
   > voice rate, speed, lead/outro, and sentence gaps. It prints a voice-grade
   > estimate band; the measured `data/lines.json` duration remains the final
   > timing authority after voice generation.
5. **Get the nod** (script + estimate + one-line-per-shot plan), unless
   autonomous mode applies (`SKILL.md` §2).
6. **Voice + words (Gate 1):**
   `SKILL/scripts/py SKILL/scripts/voice.py .` →
   `data/narration.wav` + `data/lines.json`;
   `SKILL/scripts/py SKILL/scripts/words.py .` → `data/words.json`.
   A `WORDS FALLBACK` banner means timings are estimates — say so, never
   present them as measured. Check the real duration against target now;
   >15% off → fix the script and re-voice *before* writing shots.
7. **Write `src/shots.ts`** (anchors: `cut(i)`, `Wd('word', i)`, `L(i)`;
   cast once in `registerCast`, one look per character for the whole
   film). Capture checks source/page/bundle hashes before Chrome starts
   and auto-builds stale sources. `--no-autobuild` or `AUTO_BUILD=0`
   makes staleness fail closed instead.
   For connected locations, use a `transitionIn` camera route through a
   shared connector set; `node tools/capture.mjs check` reports its span.
   Review the route's start, midpoint, and endpoint frames. See
   `library/cameras.md`; cuts remain appropriate for time/place changes.
   > Small-character guardrails: `capture check` reports `SEAT_HEIGHT_RISK`
   > when `sitOn / heightM > 0.65`. For `tripFall`, pass `heightM`; below
   > 0.9 m it defaults to a seated safe recovery, or set `safeRecovery: true`.
   > The ex06 prose was corrected: the shipped engine paints Pip's `wingA` and it flaps; use the current README/CHECKS with the source.
8. **No bridge in this edition.** Capture reads the project directly —
   `src/shots.ts` via the built bundle, served as the film page
   (`index.html`, `window.OP`) — so there is no bridge step, no film
   data to assemble, and no transcription stage. After any staging
   change, re-check; capture rebuilds stale sources automatically.
   Project contract: `tools/CAPTURE-CHROME.md`.
9. **Cues + mix (Gate 4):** `node tools/capture.mjs cues` →
   `data/cues.json`, then `SKILL/scripts/py tools/mix.py .` →
   `data/mix.wav`. The mix must print `loudness: PASS` (−14 LUFS,
   peak ≤ −1 dBTP); re-check with `SKILL/scripts/py tools/measure.py .`.
10. **Check (Gate 2):** `CAP_CHECK=strict node tools/capture.mjs check`
    must print `CHECK OK` (believe the exit code too: 0 OK, non-zero
    FAILED — there is no exit-3 class in this edition). Read every
    line — overflow, continuity, caption audit, composition warnings —
    and fix at staging level, then go back to step 7.
11. **Look (Gate 3):** `node tools/capture.mjs castsheet review/cast`
    (held props are drawn by the painter directly — there is no plate
    skip list to read), then `node tools/capture.mjs sheet review/all.jpg 0.5 9` and
    **open and read the whole sheet**, plus full frames at every beat:
    `node tools/capture.mjs frames review/full "<t,t,…>"`.
    Never describe a frame you haven't opened. Declare loop vs non-loop
    before the build; Gate 5 applies to loop episodes only.
12. **Finish (Gates 6–7):** master —
    `node tools/capture.mjs video renders/myshort.mp4`
    (CRF 18; never lower resolution, fps or CRF for speed). Metadata —
    `SKILL/scripts/py SKILL/scripts/metadata_check.py .` must print
    `METADATA: PASS`. Record every gate verdict, fix and reconciled
    warning in the project's `review/NOTES.md`. A gate you didn't run
    is a gate you report as not run.
