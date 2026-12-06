# Changelog — Tall Tale Shorts

## v7.6 — the hybrid integration wave: persistent worlds, integration probes, terrain, design sheets

Phase 1 of the hybrid 2D + 3D cinematic mission (map: `docs/HYBRID-MISSION.md`).
The engine already had real 3D sets, BokehPass depth-of-field with rack focus, IK,
secondary motion and env-matching; this wave builds the verified gaps and — as in
v7.5 — makes them *measured* instead of claimed.

- **Persistent locations (mission §8).** `core/worlds.ts`: register each location
  once (set signature + atmosphere), tag every shot; capture `check` prints
  `WORLD CONTINUITY: clean` and FAILs on an undeclared set/atmosphere change for
  the same place (`worldChange` declares a story-driven change). Template example
  tagged (7 locations, 21 shots); rendering unchanged.
- **Integration probes (mission §4/§11).** New `capture.mjs probe` mode +
  `OP.integrationProbe()`: on a staged probe scene it measures occlusion (toon
  ≥ 95% hidden behind a 3D occluder), contact shadow (luminance delta ≥ 0.04
  under the feet) and scale (projected vs measured height, 1.0 ± 0.05). A probe
  that cannot measure reports UNKNOWN and fails — never a fabricated pass.
  Wired into skill CI (prepare job) and Gate 2.
- **Terrain locomotion (mission §7).** `core/terrain.ts`: flat/slope/steps/hills
  ground samplers, `terrainPose` (height + pitch/roll), `terrainWalker` whose
  distance accumulates along the path (walk phase from distance, never t).
  Opt-in `ground` on the locomotion driver feeds `LocoFrame.groundY` + slope
  lean; no `ground` = byte-identical behaviour.
- **Character design sheets (mission §1).** Castsheet gains a turnaround sweep
  (adult + kid at −60…+60°, the honest range of a flat cut-out — no fake back
  view) and a proportion frame (kid/adult/tall/elder at registered heights).
  A character is not "designed" until its sheets exist and match its cast
  registration (`library/acting.md`).


## v7.5 — the quality wave: independent critic, show-don't-narrate, no blind casting

Fixes the root causes of low-quality agent-made episodes: every old gate measured
technical legality (captions, loudness, overflow) and none measured whether a film is
good; the maker graded its own work from downscaled stills; `quick`/autonomous mode
traded review depth for speed under a ≤2-correction-loop target; and agents cast poses,
clips and props blind because the preview library was gitignored out of every clone.

- **Gate 8 — independent quality critic (new).** `template/tools/quality_critic.py` +
  `library/critic.md`: a different agent than the maker must watch the actual video at
  full speed, attest ≥95 % watch coverage with per-beat timestamped notes, and score 7
  dimensions; PASS requires every dimension ≥ 3, mean ≥ 4.0, no fatal flaws, critic ≠
  maker. `scripts/run.py master` blocks deliverable renders without it
  (`CRITIC_GATE_FAILED`).
- **Show, don't narrate (Gate 0).** `script_lint.py` gains VISUAL-MISSING / VISUAL-STATIC:
  every script line must declare a `visual` on-screen event with a real action verb;
  standing-and-talking lines FAIL before any rendering. Template script complies.
- **Speed incentives removed.** `quick` is review-only (no deliverable master, no
  `--force-master` escape), review frames are full beat lists in every mode, metadata is
  no longer deferred for quick, and the autonomous funnel collapses questions — never
  gates. There is no correction-loop cap.
- **Previews are repo assets.** `library/previews/` is no longer gitignored;
  `scripts/preview_audit.py` reports owed vs present; the dispatch-only
  `.github/workflows/previews.yml` generates cast references in CI. Open debt is named,
  not hidden: 0/183 animation sheets rendered, and the manifest's referenced
  `template/tools/poster_stage.py` is not shipped.


## v7.4 — project repositories with CI review and approval-gated render

- Added a project-local GitHub Actions workflow for public shorts repos: every push builds and lints, voices the script, requires Whisper word timings, divides the strict scene/caption audit across five concurrent workers, mixes and measures audio, and uploads a complete review package without rendering a video.
- Added a manual `render_video` dispatch that reruns the review gates, renders five non-overlapping video segments concurrently, joins them and muxes the full soundtrack in CI, checks the MP4 streams and frame count, and uploads the final video artifact.
- Updated the scaffold to include the workflow, Python dependency lock list, generated-output ignores, and standalone voice/word tools; documented the public `codevideccooddee/<slug>` repo review/fix/render loop.
- Added repository CI for the skill itself, including docs/catalog gates, focused regression tests, model-backed voice/Whisper validation, five-way scene audit, and an end-to-end Chrome review package with an approval-gated segmented render.

## v7.3 — theatrical poster studio, work/child wardrobe, feathered lighting, 2D isolation, and dramatic foley

- Added out-of-the-box close-up theatrical poster studio (`template/thumb.html`, `template/src/thumb.ts`, `template/tools/render_thumbs.mjs`, bundled via `bun run build` and tracked by `build_guard.mjs`) rendering native `1080×1920` `-cover.jpg` / `-thumb.jpg` and `1280×721` `-thumb-16x9.jpg` posters with `Inter-Black` typography and atmospheric depth.
- Extended opt-in `ToonLook` / `character.schema.json` styling with `dressCol`, `trousers` (`trousersCol`), `shoeCol`, `stubble`, `hairClipCol`, and `workJacket` (`jacketCol`, `stripeCol`, `gloveCol`), and fixed `tears: 0` / `tears: false` suppression under `mood: 'sad'`.
- Added `AtmosphereRig.hemi` sync and `softLightPool()` feathered light-shaft / ground-pool helper in `template/src/core/env.ts`, plus per-frame `OP._cam`/`OP._scene` isolation reset in `template/src/main.ts` so pure-2D inserts never inherit stale 3D cutout projections.
- Hardened `scripts/metadata_check.py` (balanced quote stripping, YAML multiline `tags` lists, sibling cover fallback) and fixed `scripts/new_video.sh` to stamp `.tall-tale/skill-root` cleanly for `tools/skill_root.py`.
- Added 6 dramatic foley cues (`pencil_draw`, `paper_soft`, `cloth_rustle`, `door_latch`, `rain_window`, `clock_tick`) across `template/tools/mix.py`, `audio_recipes.py`, `fx-solo-hashes.json`, and `library/index.json` (27 FX total).

## v7.2 — multi-voice casting, expressive cast styling, non-loop captions, and field-hardened QA

- Extended `scripts/voice.py` with backwards-compatible opt-in multi-voice casting (`script.voices`), pitch scaling (e.g. child cast), soft intimate EQ, per-line `preGap`, and exact scene-alignment `padTo`.
- Added opt-in `music: "piano"` (warm felt piano + legato strings) across `template/tools/mix.py`, `audio_recipes.py`, `script_lint.py`, and `library/index.json`.
- Updated `template/src/core/captions.ts` to honour `"loop": false` by ending the final caption cleanly after the last spoken line (`lineEnd + 0.35 s`) instead of holding over closing quote cards/fade-outs.
- Added opt-in `ToonLook` character styling (`eyeCol`, `eyeStyle`, `hairStyle`, `shorts`/`shortsCol` with seated/kneeling cuff suppression, adaptive `dress`, `softTired`) plus progressive continuous fractional `0 < tears < 1` rendering in `core/toon.ts`, `core/characters.ts`, `core/cast.ts`, and `character.schema.json`.
- Corrected `PR.table()` top surface documentation (`0.77 m`, not `0.74 m`) and documented production lessons across `library/*.md`: `registerStageProps` completeness, two-character `Δx >= 0.72 m` non-occlusion spacing, 2D insert stroke/alpha discipline, custom `FPS` (`FPS=24`), client-review photo verification before video encode, and `ffmpeg` cover/thumbnail packaging.

## v7.1 — continuous camera travel

- Added smooth camera-path sampling and `Shot.transitionIn` for travel through
  a shared connector world.
- Added route endpoint/timing validation and camera route reporting in capture
  `check`.
- Updated the example film with continuous moves through connected locations.
- Documented when to travel and when to use a direct cut.

## v7.1 — Chrome rendering pipeline

- Uses TypeScript sources, Bun builds, and headless Chrome capture with GPU
  acceleration through ANGLE when available.
- Includes local voice generation, word timing, sound mixing, review sheets,
  frame capture, and H.264 video output.
