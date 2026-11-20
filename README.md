# Tall Tale Shorts: a standalone Chrome-rendered skill

**Current version: 7.1 (Chrome edition)** — `renderer: chrome-gpu` (see `CHANGELOG.md`; the pre-v5 history is in the CHANGELOG section below).

One style from the faceless-shorts family, packaged on its own: funny (or amazing) **true stories** told with flat 2D
cartoon people acting in a sunny 3D world — script, local AI voice, chunked word-synced captions, procedural music
and sound, rendered to MP4 fully in code. No AI video, no API keys, no credits.

**Bun + TypeScript (since v4.0).** The template sources are now TypeScript, and **Bun is the recommended runtime**.
What Bun replaces: it runs the **build step** that bundles the TypeScript sources (`src/main.ts` + `src/sheet.ts` + `src/castsheet.ts`)
into plain JavaScript (`build/main.js` + `build/sheet.js` + `build/castsheet.js`), and it is a faster runtime for the capture tooling
(`bun run tools/capture.mjs …`). **Node remains a supported fallback for running captures** on the built output.
The browser still loads a plain JS bundle — projects stay dependency-free at render time.

Extracted from the `faceless-shorts` skill (which also has Deep Dive, Night File, Inside Out, Stick Story and
Paper Atlas). This standalone version adds two things the original stock skill does not have:

1. **GPU-first rendering at full quality.** On Linux, the template's `tools/capture.mjs` turns the GPU ANGLE
   flags on by default whenever `CHROME_FLAGS` is unset (an explicit `CHROME_FLAGS` only overrides;
   `SOFTWARE_GL=1` forces software rendering; on a GPU-less machine the flags are harmless — capture falls
   back to software rendering and says so in its `capture: gl_renderer=… gpu=…` line); on a machine with a real GPU
   (e.g. an AMD Ryzen iGPU) renders run at ~0.15 s/frame on the GPU instead of ~3 s/frame in CPU software
   rendering — same resolution, same CRF, no quality trade. See `SKILL.md` section 0.
2. **Field lessons** from the real Tall Tale projects (emu-war, two-bombs, 127 Hours, The Girl Who Fell From The Sky,
   The Human Lightning Rod) in `STYLE.md` section 5: the visibility trap (set `group.visible` explicitly in every
   shot — the state persists across shots, and there is no `hide()` helper), the narrow-FOV two-shot rule,
   sight-line props, caption-safe heights, per-shot grading.

**Example project** (`template/`): *The Girl Who Was Mailed To Grandma* (1914) — renders as-is and is what
`new_video.sh` copies for every new video.

**Needs:** Node.js 22+, ffmpeg, Chrome/Chromium/Brave, Python 3.10+, ~1 GB for the voice and Whisper models
(downloaded by `scripts/setup.sh`). **Bun is recommended** (the build step for the TypeScript sources, and the
faster capture runtime) but not required — Node runs captures on the built output. A GPU is not required but is strongly recommended for the 3D render.

**Install:** put this folder at `~/workspace/custom-skills/tall-tale-shorts-chrome/` (Muse) or
`~/.claude/skills/tall-tale-shorts-chrome/` (Claude Code), run `bash scripts/setup.sh` (prints "All set"), then
`bash scripts/selftest.sh` (prints "SELFTEST PASSED"). Then ask: "Make a Tall Tale short about …".
Install this skill in `~/.agents/skills/tall-tale-shorts/`, run
`bash scripts/setup.sh` (prints "All set"), then `bash scripts/selftest.sh`
(prints "SELFTEST PASSED"). All project captures run through headless
Chrome.

**Layout:** `SKILL.md` (what the agent follows) · `STYLE.md` (look rules + engine manual + field lessons) ·
`library/` (the built-in skill library: machine catalog + area docs) · `CHANGELOG.md` (v5.0 and later) ·
`style-sheet.png` (the look in one image) · `scripts/` (setup, selftest, new_video, voice, words, estimate, library_check, metadata_check) ·
`template/` (a complete project that renders as-is).

**Licenses:** the skill's own code is MIT (`LICENSE`); stories, drawings and sound are original and free to use
in your videos. Inter and Caladea fonts: SIL Open Font License 1.1 (full texts in `template/fonts/`). Installed
on first use: Kokoro-82M (Apache-2.0) via kokoro-onnx (MIT), faster-whisper + Whisper small.en (MIT), numpy,
scipy. three.js: MIT (license in `template/vendor/`).

## CHANGELOG

*(v5.0 and later live in `CHANGELOG.md`. The entries below are the pre-v5 history, kept verbatim.)*

### v4.0 — 2026-11-11

The v4 charter wave: every work package serves the priorities in `CHARTER.md` — the product-identity
law that this engine is a 2D character animation + 3D environment production engine (expressive 2D
characters inside fully dimensional 3D environments with cinematic 3D cameras), never a generic 3D
engine. **Backward-compat law: everything below is opt-in, and with every new option/state at its
default a v3 project renders identically.**

- **WP1 — poses, expressions & head control** (Charter #1 anatomy/poses/expressions, #11 emotional
  acting): `core/poses.ts` adds `POSES` — eight curated starting bundles (`point`, `wave`, `shrug`,
  `think`, `celebrate`, `mourn`, `explain`, `listen`) spread into `set()` then overridden. Five new
  moods join the twelve: `determined`, `embarrassed`, `awe`, `suspicious`, `relieved`. New head
  state: `headTilt` (degrees about the neck pivot) and `headTurn` (−1..1, features shift with
  parallax lag on the hat). STYLE.md §8.
- **WP2 — perspective & multi-plane** (Charter #3 perspective & environment scale): opt-in
  `perspective: true` pitches the cut-out plane in `face()` (pitch damped 0.45), compensated in the
  drawing by `camPitch: camPitchOf(toon, camPos)`. Facing honesty, documented in STYLE.md §9:
  characters read to ~±75°; at 90° the plane is an invisible edge-on sliver (physical limit).
  **Multi-plane verdict: SHIPPED (opt-in)** — `multiPlane: true` puts the head on its own plane
  0.055 m forward of the body plane; the charter reel's prototype stills at a fixed ~30° azimuth
  with `headTurn` sweeping −0.8 → +0.8 show a single clean head disc, no neck seam, no doubling.
  Parallax is gentle at that offset — a seasoning on a turn, not a 3D head. Default off.
- **WP3 — ground contact & sitting** (Charter #4 ground contact/foot positioning, #5 shadows &
  environmental integration): `toon.groundY` separates the blob shadow's surface from the feet line,
  so a character on a platform keeps its shadow — the blob stays on `groundY`, shrinking and fading
  with height above it and landing tight at contact. `sitOn` (metres) sets the seat height for
  `legs: 'sit'`; STYLE.md §10 states the honest limits (sprite-space seat: feet dangle on high
  seats, plant on low ones; group origin stays at the ground under the seat).
- **WP4 — atmospheres & environment matching** (Charter #5 shadows & environmental integration,
  #9 environment-specific lighting/atmosphere): `core/env.ts` adds seven atmosphere presets
  (`dawn`, `noon`, `golden`, `dusk`, `night`, `storm`, `fog`) applied by
  `applyAtmosphere(scene, name, { rig, sky })` — scene fog, sky dome + clouds, the light rig, and an
  advisory `grade` the shot feeds into its `E.render` look (`noon` is neutral: the values the sets
  already ship). Opt-in `envMatch: true` tints each Toon toward its scene from the preset's tint
  (warm / sat / exposure / fogMix). Fog now reaches characters two ways: `MeshBasicMaterial`
  scene-fog support for distance, plus the `envMatch` fogMix tint. STYLE.md §11. The template
  example adopts the neutral `'noon'` call on every set, exercising the path with zero visual change.
- **WP5 — attach3D & camera rigs** (Charter #6 interaction with 3D props, #7 cinematic cameras):
  `toon.attach(obj, 'L' | 'R', { offset, rot })` poses a real 3D object (added to the scene by the
  shot) at a drawn hand inside `face()` — it occludes, is occluded, casts real shadows, and hides
  with the Toon; `detach()` releases it. `core/motion.ts` gains four THREE-free camera rigs
  returning a `RigFrame { pos, look, fov? }`, each driven by a `camK`-eased progress: `dollyZoom`,
  `orbit`, `crane` (the template's S01 now flies its opening move on `MO.crane`), `trackAhead`.
- **WP6 — cast, continuity & composition QA** (Charter #10 scene composition, #14 automated
  continuity, #15 rendering & visual QA): `core/cast.ts` adds the cast registry —
  `registerCast(name, look)` defines each character once, `castLook(name)` hands each set a fresh
  clone, `lookSignature(look)` signs a look's identity fields only (mood/arms/props are state, never
  identity). `main.ts` cutouts carry that signature (`sig`) and `OP.cast()` returns the cast names;
  capture check (both runtimes) prints `CAST: …` and `CONTINUITY: clean (N named characters tracked)`
  — a signature change is a `CONTINUITY VIOLATION` and **fails the check**. Sheet mode gains
  `--guides` (rule-of-thirds grid + caption-zone overlay) in both capture runtimes. The template
  example registers its whole LOOK table and builds every person via `castLook`. STYLE.md §12,
  including two charter-reel field notes (the fixed-facing trap and attach origin semantics).
- **Gate evidence:** TypeScript strict typecheck clean across the template; the charter reel — a
  scratch project exercising every v4 feature — passes every gate: `CHECK OK`,
  `CANVAS OVERFLOW: none`, `CONTINUITY: clean (6 named characters tracked)`.
- **Golden A/B (v3.1 vs v4.0 cores, non-feature frames):**

Golden A/B vs v3.1 (SwiftShader QA settings on the build VM; the renderer is deterministic — repeat captures are byte-identical): the template example renders **6 of 12 sampled frames byte-identical** and the rest at **46.8–69.6 dB PSNR** (long-edge AA shimmer only). The delivered chicken project was re-run as a scratch copy with only its `toon` core swapped to v4: **CHECK OK, CANVAS OVERFLOW: none**; non-feature control frames measure 48.4–48.8 dB, and the only content change anywhere is the two axe beats, whose shots already passed `mood: 'determined'` — an inert string under v3 (it fell back to the default face) that WP1 now draws as a real mood. Charter reel: CHECK OK · CANVAS OVERFLOW: none · CONTINUITY: clean (6 named characters). Universal stress reel re-run on the v4 core: OVERFLOW none · CHECK OK. Regression scaffold (fresh selftest project): voice 51.72 s, Whisper 151/151 words, 57 cues, mix −14.00 LUFS / −1.00 dB TP — identical to v3. `scripts/selftest.sh` completed end-to-end: **SELFTEST PASSED**.

### v3.1 — 2026-11-11

- **TypeScript conversion** (`template/src/`): the template sources are now TypeScript (`.ts`, strict
  `template/tsconfig.json`), with extensionless relative imports. The skill root carries the TypeScript 7
  tooling (plus `@types/three`) used by the typecheck gate; the sources themselves stay dependency-free.
- **Build step** (`template/package.json` `build` script): a Bun build bundles `src/main.ts` + `src/sheet.ts` + `src/castsheet.ts`
  into `build/main.js` + `build/sheet.js` + `build/castsheet.js`, with `three` and `three/addons/` kept external (the vendor copies
  still load via the import map). `index.html` / `sheet.html` load the bundles in `build/` — after editing any
  `src/*.ts`, re-run `bun run build` before capturing. `new_video.sh` scaffolds + builds a new project when Bun
  is available, and prints the exact build command to run first when it is not.
- **Bun recommended** (`setup.sh`, capture tooling): Bun is the recommended runtime — for the build step and
  as a faster runtime for the capture tooling (`bun run tools/capture.mjs …`, same commands as Node).
  `setup.sh` checks for Bun (PATH, `/opt/hatch-image/bin/bun`, `~/.bun/bin/bun`) and warns — without failing —
  when it is missing, pointing at the official Bun install script. Node remains a supported fallback for
  running captures on the built output; the browser still loads a plain JS bundle, so projects stay
  dependency-free at render time.
- **Typecheck gate** (`selftest.sh`): the selftest now runs the skill-root `tsc` against the template's
  tsconfig before anything else, and inside the scaffolded project runs the Bun build before the capture
  steps (falling back to the template's shipped prebuilt `build/`, and saying so in the log, when Bun is
  missing). `SELFTEST PASSED` prints only when the typecheck was clean.
- **Universality pass** (standing principle: this skill is not fitted to any single video). The
  canvas-overflow detector now covers ANY canvas-drawn character, not just the built-in Toon:
  `registerOverflowCanvas(canvas, label, { res, pose })` in `core/toon` (also exposed as
  `window.__registerOverflowCanvas`) registers a project-local canvas character for the same
  check/sheet audit; built-in Toons register automatically. The canvas margin was also completed
  after a universal stress reel exposed two gaps in the v3.0 geometry (below): the canvas is now
  **1280×1408 logical** (margins 384 side / 256 top / 128 below the feet; texture 2560×2816 at
  res 2), because leaning figures dip a foot a few units below the stage floor and lean shifts a
  raised hand sideways into the margin. STYLE.md §7 states the Universality contract, and a
  leakage audit scrubbed every test-case reference from code comments and docs: the skill ships
  no project names, character names or story content outside the generic template example.
  **Verified:** TS 7.0.2 strict typecheck clean; capture `CHECK OK` executed under Bun
  (`bun run tools/capture.mjs check`) and the TypeScript capture port proven under Bun
  (`bun run tools/capture.ts frames`); golden A/B — a rest-pose frame from the TypeScript build
  is byte-identical to the JavaScript build's, and the completed margin geometry changes no
  placement (60–62 dB, the identical band); the universal stress reel (the entire PROPS library
  at pose extremes, every hat style, both arms, kid proportions, leans to ±15°, sit + jump,
  two-shots at fov 36 and 55, plus a registered project-local canvas character) reports
  `CANVAS OVERFLOW: none` + `CHECK OK`; and a deliberately undersized registered canvas is
  caught by name (21 overflow lines, `CHECK FAILED`) while the built-in Toon beside it stays
  clean — the gate works for characters the skill has never seen.

### v3.0 — 2026-11-11

The v3 upgrade wave, driven by the user's own frame-by-frame review of a delivered episode
(their findings are items 1–3 of the wave's USER-REVIEW log). Every claim below was verified on this
wave's test scenes and projects (SwiftShader QA renders on a GPU-less VM; renderer probe output is
expected to say SwiftShader there).

- **Canvas safety margin — clipped arms, hats and props are gone** (`toon.js`; USER-REVIEW items 1 + 3).
  The character canvas is now 1024×1280 logical units with the unchanged 512×1024 drawing stage anchored
  centre-x / bottom-aligned (offset 256, 256); the plane geometry grew proportionally (H wide × 1.25H,
  same H/1024 unit scale, feet still at y 0), so a character's on-screen size and position at rest are
  identical — only the transparent margin is new. `drawToon` itself is byte-unchanged. What this fixes,
  with proof: raised arms and wide hats no longer hit the paper's edge (the template boss's tophat crown,
  clipped flat in v2, renders in full — golden A/B frame pair, t = 44 s), and held props have room through
  their full swing (a ~198-unit-reach held prop that v2 clipped to a nub at its raise peak renders
  complete at the same timestamps, and at its big swing, on a scratch copy of that episode with the
  v3 core). Golden A/B (v2 core vs v3 core, identical shots): PSNR 52.5 / 56.8 / 60.8 dB on placement frames —
  position and size unchanged. Cost: the per-character texture is 2.5× the pixels (2048×2560 at the
  default res 2) — worth it; watch crowd scenes on small-memory machines.
- **Canvas-overflow detector + edge-touch report** (`capture.mjs`, `main.js`, `toon.js`; item 1 + 3).
  `capture check` (and `sheet`) now audits every character: after each sampled draw it scans each Toon
  canvas's outermost border strip for painted pixels (`CANVAS OVERFLOW: <name> (<look>) <side>=<count> —
  pose <pose>`) and projects each visible plane to screen space for an `EDGE TOUCH (warning)` summary per
  shot. **An overflow fails the check** (it means drawing is being lost); edge touch is warning-only
  (composition is a human call — background extras and close-ups cross legitimately). The scan strip is
  the outermost 1 logical unit: a wider strip false-positived on the seated knee's stroke, which legally
  reaches stage y ≈ 1021.5/1024. STYLE.md §2 states the **prop-reach contract**: a held prop is guaranteed
  fully drawn if no part extends more than **200 logical units from the grip** (a long-handled tool prop at full raise, ~198, is
  the reference case); every built-in hat fits. Verified: template check, a dedicated swing-test scene
  (boater + tophat + a long held prop swung to 168–170°, two-shots at fov 36 and 55) and the episode
  itself all report `CANVAS OVERFLOW: none` + `CHECK OK`.
- **Motion system** (`core/motion.js` new, template `shots.js`, STYLE.md §6; item 2). Proven shots-local
  helpers from a production episode, promoted and generalised into a pure-function-of-t library
  (draw(t) must stay pure — capture seeks): `camK` (camera holds at both ends), `anticipate`,
  `overshoot`, `snap`, `softLand`, `settle` + `springStep` (analytic follow-through), `arc`/`arcV`
  (quadratic-bézier hand/prop paths), `poseTrack` (hold-move-hold), `beatStart` (start 3–5 frames early
  so the peak lands on the word), `walkPhase`/`walkBob` (phase from distance travelled — feet can't
  slide), `blinkDirector`/`blinkAt` (irregular per-character blinks, blink on thought beats). The
  template example now uses `camK` (S01), `poseTrack` (S12 shrug) and `overshoot` (S13 needle). STYLE.md
  §6 documents the beat rule, the per-shot motion budget, and a slop checklist for QA. Honest limit,
  unchanged: squash exists in the draw state (±0.06 recommended) but painted-in parts (hats, feathers,
  props) still can't lag independently — follow-through is applied to whole-body values.
- **Loudness normaliser actually reaches −14 LUFS** (`mix.py`; found by a delivered episode shipping at
  −15.3). v2's linear gain was capped at ~0 dB because the pre-normalised file already sat at −1 dBFS
  sample peak with a hotter true peak. v3 masters in two passes: measure (integrated LUFS + true peak),
  apply the exact linear gain the true-peak ceiling allows, and only if that can't reach −14, a two-pass
  loudnorm limiter stage finishes the job; the final file is re-measured and the before/after printed.
  Verified: that episode's mix inputs −15.3 → **−14.0 LUFS**; template mix (voice) −15.2 → **−14.0**; template
  (music only) −20.1 → −14.2. Note: ffmpeg's limiter lands the true peak at −0.97…−0.99 dBTP against the
  −1 target (its own tolerance, ~0.03 dB — reported here rather than rounded away).

### v2.0 — 2026-11-11

The v2 upgrade wave. Every item below cites the finding it came from (findings are kept with the wave's working
papers, not in this folder). Quality never drops: masters stay 1080×1920, x264 CRF 18, full shadow/effect quality.

- **Engine — shadow-once + QS validation** (`engine.js`): shadow maps render once per frame
  (`shadowMap.autoUpdate = false` + `needsUpdate` per render, with `snapshot()` requesting its own update);
  dead `antialias: true` removed; `powerPreference: 'high-performance'` added; `QS` parsing (`res`/`aa`/`shadow`)
  clamped and validated so bad values can't produce NaN/0-width renders or huge allocations. *(a01, r03, r05)*
- **World / props — caches, shadow pruning, scale memo** (`world.js`, `props.js`): shared geometry cache in
  `box()`/`cyl()` and material cache in `mat()`; shadow-caster pruning where provably invisible (hills background
  trees outside the key light's frustum, pole insulators); `platformScale.set()` memoised on an unchanged
  displayed value (no more per-frame canvas repaint + re-upload); texture cache keys fixed to include the
  parameters they previously ignored (`housewin` trim, `arm` direction, `parcel` label, `poster` size/colours);
  missing `SRGBColorSpace` tag added in `smokeTex()`. *(a02, a04, r04, r12, a12)*
- **Toon / caption efficiency** (`toon.js`, `captions.js`): `set()`/`face()` work skipped for invisible Toons;
  scratch `Vector3` in `face()` (no per-call allocation); `blobTex()` given its missing `SRGBColorSpace` tag;
  caption `fit` measurement cached per caption text and the font constant hoisted. *(a03, a05, a06, r12)*
- **Capture — failure detection, encoder modernisation, experimental raw transport** (`capture.mjs`): ffmpeg's
  exit code is now checked in video mode (a failed/OOM-killed encode fails loudly instead of printing success);
  sheet mode's spawn-error check fixed; env validation (FPS must be positive/finite; `SOFTWARE_GL` parsed
  explicitly; warning when `SOFTWARE_GL` and `CHROME_FLAGS` are both set); `check` mode prints the WebGL renderer
  and warns loudly on a SwiftShader/llvmpipe fallback while `CHROME_FLAGS` is set; master encode modernised
  (preset `slow` at CRF 18, AAC 256k at 48 kHz, BT.709 colour tags, x264 `-threads 4`) and draft encode updated
  (`veryfast` CRF 23); experimental opt-in raw-frame transport (`FRAME_TRANSPORT=raw`) added alongside the default
  JPEG path, marked experimental until its on-PC verification protocol runs. *(a07, a12, r07, r08, r09)*
- **Voice / words / mix / setup**: `voice.py`'s **double synthesis removed** — per-line re-synthesis used only
  for cut estimation is replaced by a text-weighted prior feeding the unchanged silence snap, with a
  cut-monotonicity guard (narration audio is bit-identical; the voice stage runs ~1.8–2.4× faster);
  `words.py` passes `cpu_threads` to Whisper (`FS_WHISPER_THREADS`, default min(6, cpu_count)) and warns when
  Whisper returns suspiciously few words; `estimate.py` charges `gap` per sentence, matching `voice.py`;
  `mix.py` caps user-music decode length with `-t` before slicing, and normalises loudness with a linear gain
  to **−14 LUFS** integrated (sample peak ≤ −1 dBFS, achieved LUFS reported); `setup.sh` searches the Brave
  browser paths. *(a08, a09, a11, a12, r09, r10)*
- **Docs & craft** (`SKILL.md`, `STYLE.md`, this README): the phantom `hide()` lesson rewritten around the real
  pattern (set `p.group.visible` explicitly per shot — state persists across shots, so forgetting is the trap);
  `example/` paths corrected to `template/`; FOV corrected (fov 36 at 9:16 ≈ 20.7° horizontal); the §4
  `SOFTWARE_GL` recipe labelled GPU-less-machines only, resolving the §4/§5 contradiction; "~150 words ≈ 60 s"
  corrected to ~175 words at speed 1.05; Python 3.10+ requirement added to `SKILL.md` §0; QA commands carry the
  GPU env; §6 deliverables made honest (thumbnails/cover/metadata are agent-made from `capture.mjs frames` +
  ffmpeg — actual commands given); craft upgrades: body captions chunked 2–3 words via `caps` with one-word pop
  reserved for line 1 + the punchline, loopable-ending guidance (final line reuses 2–3 words from line 1,
  `outro` ≤ 0.3 s as a loop-optimised `script.json` choice), a re-hook every 10–15 s, a second surprise in
  lines 2–3, caption QA floors (fit ≥ ~0.68 / ~60 px effective, caption width ≤ 850 px), cover/title rules, and
  the negative rules (no posting-hour rule, ≤ 3 hashtags, never delete-and-repost); memory guardrails for
  ~6.7 GB machines (stages run sequentially, one capture at a time, close desktop apps before a master render,
  low-res `QS` is GPU-less QA only). *(a09, a10, a11, a12, r11)*

### v1.x — the standalone extraction

Extracted from the `faceless-shorts` skill as a single-style package (SKILL.md + STYLE.md + template + scripts),
with the `CHROME_FLAGS` GPU patch backported into the template's `capture.mjs` and the STYLE.md §5 field-lessons
appendix. No version number was carried by the v1 files; v2.0 is the first versioned release.
