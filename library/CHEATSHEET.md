# Tall Tale v7.1 — production cheatsheet

## Episode pipeline

```sh
scripts/py scripts/run.py plan PROJECT
scripts/py scripts/run.py audio PROJECT
scripts/py scripts/run.py check PROJECT --json
scripts/py scripts/run.py review PROJECT --guides
scripts/py scripts/run.py master PROJECT
```

Mode lives in `script.json`; omitted means `standard`. Modes adjust review depth
and deliverables, never resolution (1080×1920), frame rate (30 fps), CRF 18,
caption floors, or pass thresholds. `run.py` enforces `draft`, `standard`,
`high-quality`, `quick`, `educational`, `client-review`, and `experimental`.

## Shots and staging

- Build a `Shot[]` from named shots and `cut(i)` / `Wd(word, line)` anchors.
- Each shot can opt into `active: { scene, show }`. `show` lists the Toon groups
  and registered props visible for that shot; unlisted managed objects hide and
  Toon pivots reset before drawing.
- Register cutouts once with `registerCast(name, look)`; create instances using
  `castLook(name)`. One Toon instance belongs to one scene.
- Register scene props with `registerStageProps(scene, props)` before using
  `active`; this enables hide/show isolation for them too.
- `transitionIn` connects the previous camera state to the next shot. Define a
  route path, duration, and connector scene; check travel spans in `capture check`.
- Use named `SHOT_CATALOG` moves and their curve/`camK` rules before custom rigs.

## Performance and environment

- `moodCue` masks expression changes with a small anticipation accent.
- `reactCue` creates a word-anchored reaction; `locomotion` couples stride,
  translation, facing, and foot timing. Use deterministic time functions.
- Apply an `ATMOSPHERES` preset to a set through `applyAtmosphere(scene, name)`.
- Built-in `PROPS` document measured pixel reach in `library/index.json`.
  Keep large held props inside the documented framing envelope; check the sheet.

## Gate summary

- **Gate 0:** `script_lint.py` PASS; captions authored, anchored, and within width.
- **Gate 1:** narration and word timings measured; target duration within policy.
- **Gate 2:** Chrome `capture check` prints `CHECK OK`; no overflow, leaks,
  stale audio, or caption-anchor fallback.
- **Gate 3:** inspect `sheet` and any flagged full-size frames.
- **Gate 4:** mix and `measure.py` meet −14 LUFS ±0.5 and ≤−1 dBTP.
- **Gate 5:** verify loop contract when `loop: true`.
- **Gate 6:** metadata and deliverables pass `metadata_check.py`.
- **Gate 7:** record every gate as PASS, FAIL, or NOT RUN in review notes.

See `SKILL.md` for the router and `library/qa-gates.md` for full verdict rules.
