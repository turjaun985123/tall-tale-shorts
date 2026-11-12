---
name: tall-tale-shorts
description: Make Tall Tale faceless YouTube Shorts / TikToks / Reels fully in code: funny (or amazing) true stories told with flat 2D cartoon people acting in a sunny 3D small-town world, a free local AI voice, chunked word-synced captions (one-word pop only for the hook and the punchline), procedural music and sound, rendered to MP4 at full quality on the GPU. Use whenever someone wants a Tall Tale short, a funny true story video, a storytime cartoon short, a "this guy actually did X" story, or a new episode in the Tall Tale series (127 Hours, The Girl Who Fell From The Sky, The Human Lightning Rod were made this way). One style only — for other faceless styles (Deep Dive, Night File, Inside Out, Stick Story, Paper Atlas) use the faceless-shorts skill instead.
version: 4.0
---

# Tall Tale Shorts

**Version 4.0** — see the CHANGELOG in `README.md` for what changed in v4 (the charter wave: poses/expressions
and head control, perspective-aware characters with an opt-in multi-plane head, ground contact and `sitOn`,
atmosphere presets with `envMatch`, attach3D and camera rigs, and cast continuity — all opt-in, v3-identical
by default) and in v3.1 (the TypeScript conversion of the
template sources, the Bun build step, and the selftest typecheck gate) and in v3 (the canvas safety margin that ends
clipped arms/hats/props, the canvas-overflow gate in capture check, the core motion library, and the loudness
fix — driven by the user's own frame review) and in v2 (engine, capture, voice and craft changes, each with
its finding ID).

You make a finished vertical short from a true story: script, voice, word-synced captions, animated shots, sound and
music, rendered to MP4. **Everything is code**: three.js scenes in headless Chrome, a local Kokoro voice, local Whisper
word timings, numpy sound. No AI images or video, no API keys, no credits.
`SKILL` = the folder this file is in. Projects live in `~/faceless-shorts/<short-name>/`.
The look and engine rules are in `STYLE.md` — **read it in full before planning**, including the field-lessons appendix. STYLE.md §7 is the **Universality contract**: what any project, on any topic, can rely on from this skill (canvas margin + prop-reach guarantees, the overflow gate, motion rules, runtime support) without re-testing. **`CHARTER.md` is the product-identity law** — this engine is a 2D character animation + 3D environment hybrid (expressive 2D characters inside fully dimensional 3D environments with cinematic 3D cameras), never a generic 3D engine and never 3D-modeled characters; **read it before planning any engine change**.

**The style in one line:** flat 2D cartoon people (big round heads, ink outlines, one hat + one neck thing each) acting
in a sunny, saturated 3D world; the camera moves in every shot; faces react on every beat; captions are chunked
2–3 words at a time (one-word pop is reserved for line 1 and the punchline); 40-60 s, 1080x1920, 30 fps (serious
survival stories may run 24 fps if the project already does).

## 0. First use on a computer
`bash SKILL/scripts/setup.sh` until it prints **All set** (checks Node 22+, **Python 3.10+**, ffmpeg/ffprobe, Chrome;
builds `~/.faceless-shorts/venv`; downloads the Kokoro voice ~340 MB and Whisper small.en ~0.5 GB). Setup also
checks for **Bun — the recommended runtime** (on PATH, `/opt/hatch-image/bin/bun`, or `~/.bun/bin/bun`): if it is
missing, setup prints a warning with the install one-liner (curl -fsSL https://bun.sh/install | bash) and still passes — Bun is recommended,
not required (Node still runs capture on the built output). Setup also installs the skill-root TypeScript tooling
(TypeScript 7, for the selftest typecheck gate) with npm when it is missing. **The template sources are TypeScript:
after editing any `src/*.ts` in a project, re-run the build (`bun run build` in the project) before capturing** —
the browser loads the bundled `build/main.js` / `build/sheet.js`, not the `.ts` sources. Then
`bash SKILL/scripts/selftest.sh` must print **SELFTEST PASSED**: open the contact sheet and clip it names and look
at them. (The selftest clip is a short draft excerpt, not a master — judge the pipeline from it, not final quality.)

## 1. GPU rendering — read this before any render (quality never drops)
Rendering is GPU-first at identical quality settings (1080x1920, same fps, x264 CRF 18 final):

- **On a machine with a real GPU** (e.g. an AMD Ryzen APU / Vega iGPU on Linux), ALWAYS run capture with:
  `CHROME=<chrome path> CHROME_FLAGS="--no-sandbox --use-gl=angle --use-angle=gl" node tools/capture.mjs ...`
  The template's `capture.mjs` supports `CHROME_FLAGS` (patched in this skill — the stock faceless-shorts one does not).
  Without the flags, headless Chrome silently falls back to SwiftShader: ~3 s/frame on all CPU cores and a hot machine.
  With them: ~0.15 s/frame on the iGPU. Same pixels, same shaders — the GPU just executes them.
  `--no-sandbox` is needed when using a bundled Chrome whose sandbox helper is not setuid.
  A Brave/Chromium binary also works as `CHROME=` — it is the same engine (setup now searches the Brave paths too).
  In v2, `capture.mjs check` prints the WebGL renderer string: if it reports SwiftShader/llvmpipe while
  `CHROME_FLAGS` is set, stop and fix the env before rendering anything.
- **Never use `SOFTWARE_GL=1` on a GPU machine.** Reserve it for GPU-less machines / cloud VMs, with
  `QS='&res=0.6&aa=0&shadow=1024' FPS=24`, and warn the user the render will be slow (software 3D is ~2 s/frame or worse).
- Final encode stays **x264 CRF 18** (in capture.mjs; v2 master preset is `slow`, with AAC 256k at 48 kHz and BT.709
  colour tags; draft is `veryfast` CRF 23). If the machine's GPU encoder (VAAPI on AMD) is verified working,
  it may be used for draft previews only, never the master. An experimental opt-in raw-frame transport
  (`FRAME_TRANSPORT=raw`) exists in v2 capture — leave it off unless you are testing it on purpose.
  In v2, capture checks ffmpeg's exit code and fails loudly on a failed/OOM-killed encode — a printed output
  path is no longer the only sign of success; still verify the master (section 6).
- **Memory guardrails on small machines (~6.7 GB RAM, e.g. the user's PC):** run the stages **sequentially** —
  voice, words, check/cues, mix and capture one at a time, and **never run two captures at once** (there is no
  lock; two captures together will swap/OOM the machine). **Close desktop apps / heavy browser sessions before a
  master render.** Low-res `QS` (`'&res=0.6&aa=0&shadow=1024'`) is for **GPU-less QA only** (check/sheet on a
  machine with no GPU) — never as a speed fix on a GPU machine, and never for a master.

## 2. Intake (ONE message, defaults filled in)
Ask only what's unknown, all at once: the story (or "you pick an interesting true story"), length (default ~60 s;
30 s also works), voice (default `am_michael` x1.05, music `bounce`; serious subject → `bm_george`, music `bed` or
`tension` — see the tone rule below), their own recording instead of AI voice (optional; `words.py --audio`),
end line / handle. "Just go" = the defaults.

## 3. The plan (ONE screen, then wait)
Show: title · the full narration, one line per cut · the shot list, one line each (what we see, what moves, which word
it lands on) · new components you'll add to the kit, if any · facts and their sources. Ask **"Build it?"** and wait.

**Script rules.** Write it the way a person talks to a friend: flowing sentences with connecting words, not caption
fragments. **~175 words ≈ 60 s at speed 1.05** (the template's 151 words run 51.7 s — check `lines.json` duration
before writing shots; adding a line later means re-running voice + words + mix and every `Wd()` anchor moves).
**A line is a CUT, not a sentence**: split sentences into lines at natural pauses so the picture changes every
1.5-3.5 s while the voice flows (voice.py speaks each whole sentence in one pass).

**Hook, re-hooks and the loopable ending.**
- **Write line 1 and the final line first, as a pair.** Line 1: one sentence, one promise only, present tense /
  active verb, names the person and the surprising act (no pronoun-only open). Its first word must start ≤ 0.5 s
  in (`lead` ≤ 0.5; the template's 0.3 is correct — never raise it). Frame 0 is already the most surprising image
  of the story, mid-action: no fade-in, no establishing shot, no title card, no music-only bar before the voice.
  The hook must also work muted: in seconds 0–2 the spoken fact, the on-screen caption and the picture all carry
  the same surprising fact.
- **Shape:** open on the most surprising fact, then "See, …" rewind and explain step by step — but **lines 2–3
  must carry a second surprise, a stake, or a proof of the hook** (a number, a danger, a rule about to be bent),
  not background alone. Pure context may not occupy both lines 2 and 3.
- **Re-hook every 10–15 s** (≈ every 4–5 lines): end that stretch on an open loop — an unanswered question, a
  "but…" turn, or the next step teased before it is shown. No two consecutive lines may both *close* a beat.
  Mark each re-hook in the plan with `↪`.
- **Ending = punchline *and* loop.** The final line **reuses 2–3 exact words from line 1** so a restart sounds
  like a continuation; the final shot returns to the opening shot's set, camera position and character placement;
  no end card, no fade to black, no "thanks / follow" line in the video (handles/CTAs go in the description only);
  the music must not cadence or stop at the end. `outro` is a `script.json` choice: the template default is 1.2 s,
  but **for a loop-optimised episode set `outro` ≤ 0.3 s** (keep a longer outro only when a held reaction frame
  *is* the joke).
- **Captions are planned in `script.json`:** set the per-line `caps` field in **2–3 word chunks broken at
  grammatical boundaries** (never split article+noun, preposition+phrase, or a name) for every body line.
  One-word pop is reserved for line 1 and the punchline's key word. Note: the shipped template example predates
  this chunked default — do not copy its one-word-everywhere captioning as the pattern for a new episode.
- Keep the story at 40–60 s: length is set by the story's beats. Do not cut a Tall Tale toward 15–30 s to chase
  generic Shorts advice (a 30 s cut is fine only when the story genuinely has ~12 beats).
Numbers as they're said ("seven"). Original writing only — never another creator's script. Every fact checked
against reliable sources (museums, encyclopaedias, major outlets, Guinness) and listed in `script.json` "sources".
If sources disagree on a number, use the majority one.

**Tone rule.** Tall Tale is written for funny true stories, but the look travels: on a grave or serious subject keep
the look (2D cut-outs in 3D, chunked captions, moving camera) and drop the comedy register — muted grade
(`sat 0.45-0.9, warm 0.02-0.06`), documentary voice, `bed` music, no gore, no jokes. Say what you changed and why.

## 4. Build
1. `bash SKILL/scripts/new_video.sh <short-name>` copies the template into `~/faceless-shorts/<short-name>/`
   **and scaffolds + builds it**: when Bun is available it runs the project build step (`bun run build`, bundling
   `src/main.ts` + `src/sheet.ts` into `build/main.js` + `build/sheet.js`); when Bun is missing it prints the exact
   `bun run build` command to run in the project before the first capture.
   Copying the closest FINISHED project instead is often better — it already carries that project's fixes and kit
   (re-run `bun run build` in the copy after editing its sources).
2. Write `script.json` (lines + `caps` chunks + voice/speed/lead/outro/gap/music/sources; see STYLE.md).
3. Timing: `SKILL/scripts/py SKILL/scripts/voice.py <proj>` then `SKILL/scripts/py SKILL/scripts/words.py <proj>`
   (own recording: `words.py <proj> --audio their.m4a`; captions-only estimate: `estimate.py <proj>`).
   Run them sequentially, never in parallel (section 1 guardrails).
4. Rewrite `src/shots.ts`: one shot per line (or two for long lines), placed with `cut(i)`, key moments on words with
   `Wd('word', line)`. Reuse the kit (`src/core/world.ts`, `toon.ts`, `props.ts`); reusable new components go in the
   core files, one-off set pieces may live in `shots.ts`. One `Toon` instance per set — a cut-out cannot live in two scenes.
   **Re-run `bun run build` after editing any `src/*.ts`** — capture loads the bundle in `build/`, not the sources.
5. In the project (with the GPU env from section 1 on GPU machines):
   `node tools/capture.mjs check` — **capture may equally run under Bun: `bun run tools/capture.mjs check` (the same
   commands work with Bun or Node; Bun is the recommended runtime, Node the supported fallback)** — (must say CHECK OK **and** `CANVAS OVERFLOW: none` — since v3 the check fails
   if any character's drawing is clipped by its own canvas; see the prop-reach contract in STYLE.md §2) →
   `node tools/capture.mjs cues` →
   `SKILL/scripts/py tools/mix.py .` → QA (section 5) → `node tools/capture.mjs video renders/<name>.mp4`.
   (v3 mix normalises loudness in two passes — linear gain to −14 LUFS integrated against the true-peak
   ceiling, with a loudnorm limiter stage when the ceiling alone can't reach −14 — and prints the measured
   before/after LUFS and true peak.) Regenerate cues + mix after ANY timing change.
   Iterating on one shot: `node tools/capture.mjs frames review/f "4.2,4.6"` and look. One capture at a time.

## 5. QA: never show a frame you haven't looked at
On a GPU machine every capture command in QA carries the GPU env from section 1, exactly like the render commands —
a bare copy-paste runs on SwiftShader. Example:
`CHROME=<chrome path> CHROME_FLAGS="--no-sandbox --use-gl=angle --use-angle=gl" node tools/capture.mjs sheet review/all.jpg 1 10`
(a frame every 1 s) and read the whole sheet, then key frames full size. For every frame ask:
- **Does it make sense and match the narration at that moment?** Reveals land on their word; nothing appears before its cause.
- **Frame 0 and the muted hook:** frame 0 is the most striking frame, voice has started by t = 0.5 s, caption
  word 1 is on screen, and seconds 0–2 read with the sound off still say what is surprising.
- **Is anyone invisible or a sliver?** Visibility is set explicitly per shot — set `p.group.visible` for everyone
  in or out of the shot (see the visibility trap in STYLE.md; there is no `hide()` helper); keep the camera within
  ~60° of facing the people.
- **Canvas overflow + edge touch (v3):** the check must print `CANVAS OVERFLOW: none` — an overflow line means a
  hat, raised arm or held prop is being *clipped by the character's own canvas* (keep held props within the
  200-unit reach contract, STYLE.md §2). Then read the `EDGE TOUCH` warnings: a named character's plane crossing
  the frame edge in a shot where they should be fully framed means the composition, not the canvas — pull the
  camera back, widen the fov, or re-aim (background extras and deliberate close-ups crossing is expected noise).
- **Is anything colliding or blocked?** Props on the sight line (lamp posts, poles, a parked tram) ruin shots — move
  the camera or the prop. Faces, plaques and props stay above the caption zone (captions at y 1340, max y 1550; keep
  important things above ~1250).
- **Captions:** chunked 2–3 words (one-word pop only on line 1 + the punchline), spelled right, on the word being
  said, readable on a phone. Floors: the longest chunk must still render at **fit ≥ ~0.68 (≈ 60 px effective size)** —
  if it doesn't, split the chunk, don't accept the shrink; rendered caption **width ≤ 850 px** (the Shorts button
  rail eats the right edge); no chunk displays < 0.33 s per word it contains (merge it with a neighbour if it does);
  check the caption over the brightest *and* the darkest frame on the sheet — white text with the black stroke must
  read instantly on both (fix the shot's grade/lighting, not the caption style, if either fails).
- **Loop test (loop-optimised episodes):** play the last 3 s + first 3 s back-to-back 3 times; if any join feels
  like a restart rather than a continuation, rewrite the last line or re-match the frame before the master.
- **Sound:** voice clear over the music; effects soft; check the mix printout's achieved LUFS.
Fix, re-render the sheet, re-check. Tell the user what you caught and fixed.

## 6. Deliver
Give the user: `renders/<Name>.mp4` (1080x1920, H.264 + AAC; verify with ffprobe: duration, fps, audio) ·
a share copy only if the master is > 35 MB, made with
`ffmpeg -y -i renders/<Name>.mp4 -c:v libx264 -crf 21 -preset slow -c:a aac -b:a 160k -movflags +faststart renders/<Name>-share.mp4`.

**Thumbnails, cover and metadata are produced by you, the agent — no tool in the skill generates them.** Make them
from a captured frame + ffmpeg, and write the metadata file yourself:
1. Pick the hero time, then capture it full-size (GPU env from section 1 on GPU machines):
   `node tools/capture.mjs frames review/cover "<t>"` → writes `review/cover/t<t>.jpg` (1080x1920, e.g. `t12.40.jpg`).
2. Cover (primary): `ffmpeg -y -i review/cover/t<t>.jpg renders/<Name>-cover.jpg` — then, if the cover needs its
   3–4 topic words burned in, overlay them with ffmpeg `drawtext` (white, black border, inside y 420–1500) or pick
   a frame whose caption already carries them. A 2160x3840 upload copy: add `-vf scale=2160:3840`.
   9:16 thumb: `ffmpeg -y -i review/cover/t<t>.jpg -vf scale=720:1280 renders/<Name>-thumb.jpg`.
   16:9 thumb (secondary only): `ffmpeg -y -i review/cover/t<t>.jpg -vf "crop=1080:608:0:656,scale=1280:720" renders/<Name>-thumb-16x9.jpg`.
3. Write `renders/<Name>-metadata.md` yourself (title, description, tags, file list) following the rules below.

**Cover / title / metadata rules.**
- **Frame 0 outranks the cover file:** ~⅔ of Shorts views come from the feed, where no thumbnail is shown and
  frame 0 *is* the cover. Never insert a title-card frame at the start to serve as a thumbnail. The cover file is
  for search / channel surfaces only.
- **Cover:** hero character + the story's object, plus **3–4 words naming the topic in search language**
  (e.g. `MAILED TO GRANDMA`, not `YOU WON'T BELIEVE THIS`), everything important inside **y 420–1500** (the middle
  square that survives every crop). Use the same cover template (background, font, layout) for every episode —
  Tall Tale is a series.
- **Title:** `[Person] + [surprising act]`, with the surprising act inside the **first 40 characters** (feed
  truncation), whole title ≤ 100 characters, no hashtag in the title. Title, cover words and line 1 must promise
  the same fact in near-identical words — three surfaces, one promise.
- **Metadata:** description 40–60 words with the story's key names/facts in the first two lines, ending in
  **at most 3 hashtags total** — `#shorts` plus 1–2 topic hashtags (e.g. `#truestory #history`). Keep 5–8 *tags*
  in the separate tags field (tags ≠ hashtags). Hashtags are labels, not reach: never add more to chase the
  algorithm, and never exceed 60 anywhere (YouTube then ignores all of them).
- **Posting (negative rules):** post when the workflow finishes — **there is no evidenced best posting hour for
  Shorts** (YouTube: posting time is not a factor, news excepted), so do not delay a finished episode for a slot,
  and do not add a posting-hour rule. **Never delete and re-upload a flop** (YouTube flags it as possible spam, and
  one flop does not hurt the channel): leave it, read its numbers, fix the next episode. Procedural music stays —
  trending audio is not essential.
- **After posting (at ~48 h):** record in the metadata file: Stayed-to-watch %, Average Percentage Viewed, and
  the second of the steepest mid-video retention drop. Judge the episode on **engaged views**, never the public
  view count (loops and swipe-pasts inflate it). Bands for Stayed-to-watch (creator data, not a YouTube
  guarantee): ≥ 70% = hook worked, reuse its structure; 60–70% = note it; < 60% = the *hook* failed — next
  episode changes line 1 / frame 0 only. Map a mid-video drop to the beat that lacked a re-hook and write the
  fix into the next episode's plan.

If the user renders on their own machine, deliver the project as a zip with the exact GPU render command from section 1
instead of a local render. Upload anywhere only when the user asks, and confirm title/visibility/category first.

## Never
Generate images or video with AI; spend the user's money or credits; upload without the user asking and confirming;
copy another creator's script, shots or frames; overwrite a user's project without asking; ship a frame you haven't
looked at; lower resolution, fps or CRF to gain speed — use the GPU instead; run two captures at once.
