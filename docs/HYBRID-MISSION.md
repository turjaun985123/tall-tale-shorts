# HYBRID-MISSION.md — the hybrid 2D + 3D mission, mapped honestly

The standing mission: a professional hybrid animation production system —
expressive **2D characters** inside **fully 3D cinematic environments** with
**3D cameras**, believable movement, and complete scene-to-scene continuity.
This document maps every mission section to what the engine actually ships,
what is partial, and what is a declared non-goal. It is refreshed every wave;
a claim here that the code contradicts is a bug in this document.

## Shipped and measured

| Mission | Where | Proof |
|---|---|---|
| 2D character identity (face, proportions, palette, clothing) | `core/cast.ts` registerCast + lookSignature; `core/looks.ts` presets | capture check CONTINUITY line; signature change fails the check |
| Design sheets: turnaround, expression, pose, proportion | castsheet (moods/poses/looks/props + v7.6 turn sweep ±60° + proportion frame) | castsheet render; `library/acting.md` identity-lock rule |
| Animation: cutout, FK/IK, walk/run, jump/fall, secondary, cloth/hair springs | v6 layer: clips, controllers, `core/ik.ts`, `core/secondary.ts`, `core/physics.ts` | geometry golden + unit suites in CI |
| 3D environments (terrain, buildings, interiors, weather, water) | `core/world.ts`/`world2.ts` set builders, atmospheres `core/env.ts` | template + examples render in CI |
| Hybrid integration: ground placement, occlusion, contact shadow, env tint, scale | Toon planes in real 3D scenes; `envMatch`; blob shadow + cast shadows | **v7.6 `capture probe`**: occlusion ≥95% hidden, shadow delta ≥0.04, scale 1.0±0.05 — measured per project |
| 2.5D cinematic camera: dolly/track/orbit/crane, DOF, rack focus, transitions | `core/cinema.ts`, camera rigs, BokehPass in `core/engine.ts`, `transitionIn` travel | camera-path validation in check |
| Lighting integration: directional/point/spot/ambient, day/night, weather | light rigs + atmosphere presets + grade | atmosphere previews; per-shot grade in shots |
| Physics & interaction: doors, sitting, holding, attach3D, stairs/slopes (v7.6) | `attach()`, `sitOn`, `core/physics.ts`, `core/terrain.ts` ground samplers + locomotion `ground` hook | terrain/locomotion bun suites in CI |
| Persistent world continuity | **v7.6 `core/worlds.ts`** location registry | capture check `WORLD CONTINUITY` line; violations fail |
| Production workflow 1–15 (story → render) | SKILL.md §§2–7 + Gates 0–8 | Gate 7 NOTES record; Gate 8 independent critic |
| Visual QC: identity, scale, perspective, occlusion, shadows, continuity, artifacts | Gates 2/3/8 + probe + video_qa | CI + critic rubric (`library/critic.md`) |

## Partial — named, not hidden

- **Lip-sync** is a spelling-based viseme approximation (no phonemes exist in
  the pipeline). It reads as speech rhythm at cartoon scale; it is not
  phonetic truth, and no doc may claim otherwise.
- **Sitting / ground contact** is sprite-space: feet can dangle on high
  seats; `groundY` keeps the shadow honest. Terrain following (v7.6) covers
  slopes, steps and hills for locomotion, not furniture.
- **Lighting on characters** is a tint/exposure approximation (`envMatch`
  multiply), not per-pixel relighting. Characters never become 3D-looking —
  that is the charter, not a gap.
- **Facing** is honest to ±75°; at 90° a flat cut-out is an edge-on sliver.
  Turnarounds on screen use the flip-swap move; design sheets show ±60°.
- **Render passes**: the composer runs one integrated pass (with bokeh);
  there are no separate depth/shadow/mask pass exports or partial
  re-renders. Unchanged-asset caching exists at the bundle/build layer only.

## Declared non-goals

- Drawn frame-by-frame animation (the engine is procedural cutout; a
  hand-drawn frame pipeline is a different product).
- True global illumination / volumetrics (faked with light pools, fog and
  grade where the style allows).
- 3D-modelled characters in place of the 2D ones (charter violation).
- AI-generated images or video anywhere in a production (hard rule).

## Next gaps in line

1. Commit the CI-generated cast previews into `library/previews/` with the
   census/manifest refresh done in the same change (the previews workflow
   already generates them; the 115-file live-skill set is the other source).
2. Animation sheets for the owed catalog (0/183) and the missing
   `template/tools/poster_stage.py` the preview manifest references.
3. `capture.ts` (Bun port) parity for the `probe` mode and the
   WORLD CONTINUITY check lines (v7.6 wired `capture.mjs` only).
