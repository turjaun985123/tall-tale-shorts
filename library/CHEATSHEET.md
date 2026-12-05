# Tall Tale v7.6 — production cheatsheet

## Episode pipeline

```sh
scripts/py scripts/run.py plan PROJECT
scripts/py scripts/run.py audio PROJECT
scripts/py scripts/run.py check PROJECT --json
scripts/py scripts/run.py review PROJECT --guides
scripts/py scripts/run.py master PROJECT
```

Mode lives in `script.json`; omitted means `standard`. Modes adjust review depth
and deliverables, never resolution (1080×1920), default CRF 18, caption floors,
or pass thresholds. Use `FPS=24 node tools/capture.mjs video ...` only when a
project specifies 24 fps cinema cadence (`1,680` frames for `70 s`). `run.py`
enforces `draft`, `standard`, `high-quality`, `quick`, `educational`,
`client-review`, and `experimental`.

- **Dialogue & non-loop pacing (`scripts/voice.py`):** declare `"voices": { "<who>": { "voice", "speed", "pitch?", "soft?" } }` plus optional line `preGap` / `padTo` to cast multiple speakers and hit exact scene timestamps; set `"loop": false` when a non-looping film ends on a closing quote card (`captions.ts` clears the final caption after `lineEnd + 0.35 s`).

## Shots and staging

- Build a `Shot[]` from named shots and `cut(i)` / `Wd(word, line)` anchors.
- Each shot can opt into `active: { scene, show }`. `show` lists the Toon groups
  and registered props visible for that shot; unlisted managed objects hide and
  Toon pivots reset before drawing.
- Register cutouts once with `registerCast(name, look)`; create instances using
  `castLook(name)`. One Toon instance belongs to one scene.
- Register EVERY authored set prop with `registerStageProps(scene, props)` before
  using `active`; any unregistered visible prop leaks permanently across later shots.
- `PR.table()` has center `y = 0.74`, thickness `0.06` → **top surface `0.77 m`**
  (place plates at `y = 0.772`, props on plates at `y = 0.790`).
- `transitionIn` connects the previous camera state to the next shot. Define a
  route path, duration, and connector scene; check travel spans in `capture check`.
- Use named `SHOT_CATALOG` moves and their curve/`camK` rules before custom rigs.

## Performance and environment

- `moodCue` masks expression changes with a small anticipation accent.
- `reactCue` creates a word-anchored reaction; `locomotion` couples stride,
  translation, facing, and foot timing. Use deterministic time functions.
- Apply an `ATMOSPHERES` preset to a set through `applyAtmosphere(scene, name)`.
- Use `softLightPool({ color, radius, height })` (`core/env.ts`) for soft streetlight / doorway light cones without hard polygon edges.
- Use `music: "piano"` plus dramatic foley cues (`pencil_draw`, `paper_soft`, `cloth_rustle`, `door_latch`, `rain_window`, `clock_tick`) in `mix.py` for intimate stories.
- Built-in `PROPS` document measured pixel reach in `library/index.json`.
  Keep large held props inside the documented framing envelope; check the sheet.

## Gate summary

- **Gate 0:** `script_lint.py` PASS; captions authored, anchored, and within width; every line carries a non-static `visual` event (VISUAL-MISSING / VISUAL-STATIC).
- **Gate 1:** narration and word timings measured; target duration within policy.
- **Gate 2:** Chrome `capture check` prints `CHECK OK`; no overflow, leaks,
  stale audio, or caption-anchor fallback; `WORLD CONTINUITY: clean` for tagged
  locations; `capture.mjs probe` prints `INTEGRATION PROBE: PASS` (occlusion /
  contact shadow / scale measured on a staged probe scene).
- **Gate 3:** inspect `sheet` and any flagged full-size frames.
- **Gate 4:** mix and `measure.py` meet −14 LUFS ±0.5 and ≤−1 dBTP.
- **Gate 5:** verify loop contract when `loop: true`.
- **Gate 6:** generate close-up posters with `node tools/render_thumbs.mjs`, then validate metadata and deliverables with `metadata_check.py`.
- **Gate 7:** record every gate as PASS, FAIL, or NOT RUN in review notes.
- **Gate 8:** independent critic (never the maker) watches the actual video at full speed and scores `review/CRITIC.json`; `tools/quality_critic.py` must print `QUALITY CRITIC: PASS` (every dimension ≥3, mean ≥4.0, no fatal flaws) or `run.py master` refuses to render a deliverable.

See `SKILL.md` for the router and `library/qa-gates.md` for full verdict rules.
