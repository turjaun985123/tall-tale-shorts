# CHANGELOG — Tall Tale Shorts skill

## v5.0 — the ULTIMATE SKILL + built-in SKILL LIBRARY

v5 turns the skill from a pipeline an expert drives into a library a fresh
agent can work from: a machine-readable catalog of everything the kit
contains, named shots, story/audio/caption tooling with honest failure
modes, and docs that agree with the code. **Backward compatibility is a
law:** every v5 feature is opt-in or additive — a v4 project renders
pixel-identically with default settings (verified against the v4 golden
sheet, byte-for-byte, after every engine change).

### By squad

- **Honesty pack (capture + scripts).** `capture check` now **exits
  non-zero on CHECK FAILED** (it printed the failure and exited 0 in v4);
  sheet mode can no longer print a false `CANVAS OVERFLOW: none` when its
  audit is incomplete; every capture mode probes and prints the actual
  renderer (GPU vs software) and the flags in use; Brave and the bundled
  Chrome are auto-discovered. Video renders are kill-safe (`.part.mp4`
  renamed on success). `setup.sh` can no longer print "All set" over a
  broken toolchain; Kokoro model/voices downloads are pinned by exact
  size + SHA-256 with a real load test; `words.py` prints a **WORDS
  FALLBACK banner** (+ `data/words.fallback` marker, `FS_WORDS_STRICT=1`
  hard-fails) instead of silently substituting estimated timings;
  `script.json` is validated at entry with one-line errors; `new_video.sh`
  strips the full stale-timing set when scaffolding.
- **GPU by default.** On Linux, capture enables the GPU ANGLE flags
  automatically when a GPU is present; `CHROME_FLAGS` is now only an
  override and `SOFTWARE_GL=1` the explicit opt-out. Same resolution,
  fps and CRF — speed never trades against quality.
- **Audio.** `"loop": true` in script.json makes the music loop-safe
  (no terminal fade, seamless join) — opt-in; the default mix is
  byte-identical to v4. The loudness gate is a real gate: mix prints
  `loudness: PASS/FAIL` and exits 0/3 (2 = bad input); new standalone
  `tools/measure.py` re-checks a shipped mix. Music resolves by tone
  when unset (funny→bounce, amazing→tension, serious→bed); an unknown
  music string exits 2 with a friendly message instead of silently
  falling back. New `sting` SFX cue (21 cue types total).
- **Story tools.** `tools/script_lint.py` — 23 pre-render checks (hook,
  chunk shape, caps↔speech match, re-hooks, loop forms, tone) so script
  failures cost seconds, not renders. `tools/chunk_caps.py` — a chunker
  that agrees with hand-authored caps on shipped episodes (93.5% /
  86.4%) at 100% rule compliance. `scripts/estimate.py` gained a
  per-voice measured words-per-second table + `--plan` mode.
  `scripts/metadata_check.py` validates publishing metadata.
- **Acting.** Two new moods (`puzzled`, `deadpan` — 19 total); nine new
  poses (`react, facepalm, sneak, exhausted, dazed, boast, salute,
  read, elderStoop` — 17 total); masked mood tracks (`moodCue`),
  word-anchored double-takes (`reactCue`, `crowdReact`), lip-sync-lite
  from word timings (`talkTrack`, `speakingAt`); `core/looks.ts` look
  presets (`kid / adult / tall / elder / stocky`) + seeded `crowdLook`
  that cannot touch identity fields.
- **Worlds.** First altitude set `openSky` (no ground, no stage — the
  world moves, the character stays) + `farm, desert, snowfield, beach,
  cityStreet, mountain, fieldCamp` (no-weapons rule), `spaceLite`;
  interior presets (`shop / home / office / classroom`, explicit options
  always win); 16 new 3D prop builders (aircraft with a spinning prop,
  parachute with its origin at the harness, attach-first
  lantern/bucket/toolbox with origins at the handle, table/chair at
  true sit heights…); **21 new held canvas props, axe first**, all
  measured inside the 200-unit prop-reach guarantee (max 186); three
  new atmospheres (`snow, underwater, dust` — 10 total).
- **Camera.** `core/shots.ts`: the shot engine factored into core +
  **12 named shots** (`smashIn, slowPush, whipPan, reveal, punchIn,
  overShoulder, dutch, orbitShot, craneDown, craneUp, cutIn, wideGag`)
  with catalogued distance/fov ranges; word-anchored moves via
  `anchored()`; **dutch roll** via `ShotLook.roll`. Capture check gained
  a **composition checker + framing linter** (drawn-figure boxes
  projected to screen space: caption-zone, safe-area, thirds, framing,
  edge-touch — WARN/ADVISORY, never in the verdict) and a **caption
  audit** (rendered width ≤ 850 px, fit ≥ 0.68 — WARN by default, FAIL
  under `CAP_CHECK=strict`; the 0.33 s/word time floor is advisory —
  width wins, ruling R5).
- **Library.** `library/` — the built-in skill library: `index.json`
  machine catalog (190 items at release; `scripts/library_check.py`
  proves every id exists in its file), area docs (`story, worlds,
  acting, cameras, captions, publishing, analytics, qa-gates`), the
  gate sequence, and `SKILL.md` rewritten as a router over it —
  including **autonomous mode**: a one-line topic + a standing
  "make it and report" instruction collapses the intake/plan gates
  into a reported plan. Font license texts (Inter + Caladea, SIL OFL
  1.1) now ship in `template/fonts/`; the skill's own code is MIT
  (`LICENSE`).

### Migration note — v3 → v4 → v5 (for project authors)

- **v3 (JavaScript) → v4 (TypeScript):** project sources are `.ts` now
  (`src/shots.ts`, `src/core/*.ts`); build with `bun run build` (npm
  works too) — the browser still loads the plain JS bundle in `build/`.
  Imports inside `core/` are extensionless (`'./core/motion'`, not
  `'./core/motion.js'`). The core API moved with the names: shot
  construction lives in `core/shots.ts` (`cut`, `createShoot`), timing
  in `core/timing.ts` (`L, Le, Wd, T`), characters in `core/toon.ts`.
- **The visibility rule (unchanged since v3, still the #1 trap):**
  `group.visible` persists across shots and nothing resets it — set it
  explicitly for every person and prop in every shot. There is no
  `hide()` helper; do not call one.
- **Captions:** chunked `caps` authored per line in `script.json` are
  the contract (2–3 word chunks at grammatical boundaries; one-word pop
  only for the hook and the punchline). The chunk's first word must
  match a spoken word exactly or the chunk silently shifts one word
  late; a chunk holds 0.25 s past its line's end when the next line
  starts > 0.6 s later. v3-era unauthored captions still render, but
  the v5 lint flags them (CAPS-MISSING) and the check audits their
  width/fit.
- **v4 → v5:** nothing to change. Defaults are behaviour-identical
  (golden-verified); adopt v5 pieces by name — `"loop": true`,
  `CAP_CHECK=strict`, the named shots, the new sets/props — when a
  project wants them.

## Pre-v5 history

v4.0 (the charter wave), v3.x, v2 and v1 entries live in `README.md`'s
CHANGELOG section, kept verbatim.
