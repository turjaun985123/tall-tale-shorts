# CHANGELOG — Tall Tale Shorts skill

## v6.0 — the animation-intelligence layer

> **Release verification (2026-11-14).** Independent release audit
> (Agent 30): **PASS WITH LIMITATIONS** — the limitations are named in
> the "Known limitations" section below and ship as part of these
> release notes. Selftest (release seat, run 3, launched with `CHROME`
> set to the VM's bundled browser via the script's own passthrough —
> runs 1–2 had shown browser auto-discovery finds no Chrome on the QA
> VM, and run 2 was killed by a service restart in the final stage):
> **`SELFTEST PASSED`**, EXIT=0, ~86 min (20:38–22:04 UTC) — typecheck,
> voice, words, capture **CHECK OK** (renderer: ANGLE / SwiftShader on
> the GPU-less QA VM), cues 57, mix loudness PASS (−14.0 LUFS,
> TP −1.0 dBTP), review sheet complete (52 frames), draft clip
> rendered. Full record: `findings6/p8-RELEASE-SELFTEST.md` in the v6
> wave board.

v6 turns the v5 library into a modular, library-first animation
ecosystem: characters are data, motion is a catalogued clip library, and
a fresh agent can discover everything it needs from the catalog alone.
**Golden law:** the v5 template film renders byte-identically except for
one deliberate, disclosed re-baseline — the FIX-SIT seat-contact solver
changes the golden sheet's single sitting shot (S17 band only); the
golden baseline moves from `c535024d05b0d268186af4a4f7103642` (v5) to
`3e8d8da07aea459454943f4c65d1ea4d` (v6), adopted at integration on
FIX-SIT's + Agent 07's evidence and re-proven byte-exactly on the
merged tree. Everything else is additive or opt-in.

### The layer (all in `template/src/core/`, all catalogued)

- **Characters as data** (`characters.ts`, `character.ts`, `rig.ts`):
  `CharacterDef` + registry + `DEFAULT_RIG` consumed by the painter.
  Shipped cast: Finn the Fox (`finn_fox`, fox ears + 3-segment tail) and
  Pip the Bird (`pip_bird`, wing) — stickmen with appendages, per the
  Phase 1 ruling; appendage painters (tail/ears/wing/hair/scarf) and brow
  channels landed in the painter at integration.
- **Clips + controllers** (`clips.ts`, `cliplib.ts`, `controller.ts`,
  `control.ts`): ClipDef-as-data (13 library clips + every pose as a
  clip), a priority rig (react > interact > locomotion > idle) whose
  state is derived from (t, anchors) — nothing simulates frame-to-frame.
- **Locomotion** (`locomotion.ts`): 9 walks + 5 runs as one parameter
  block; the driver emits facing + `strideU`, and the painter foot-locks
  (measured stance drift 306 → 0 units).
- **FIX-WALK (user-reported):** the leg cycle was arithmetically
  REVERSED — the planted foot swept toward travel and the swing foot
  backward, arms in-phase, bob inverted. All fixed at library level
  (phase sign, arm/bob phase, driver facing). Golden unmoved by this
  fix. Hand-rolled `phase: t·k` staging stays reversed until it adopts
  the corrected sign — SKILL.md/STYLE.md now steer to the driver.
- **FIX-SIT (user-reported):** a seat-contact solver (`solveSitBody` /
  `solveSitLegs`) ends the 26-unit seat sink, the 12 cm chair foot-float
  and the catastrophic kid sit. This is the one deliberate golden move
  (S17 band only, re-baselined above).
- **Actions, mechanics, secondary** (`actions.ts`, `mechanics.ts`,
  `secondary.ts`): closed-form ballistic arcs fitted to the shipped
  films' gravity; the 12-principles layer with EXACT volume-preserving
  squash (`scaleX·scaleY = 1`); analytic springs for appendages.
- **Performance & interaction** (`acting.ts`, `gestures.ts`,
  `interact.ts`, `moves.ts`, `face.ts`): 10 acting performances, 18
  gestures, pair interactions on one shared pair frame (comfort, hug,
  carry, handoff…), kneel with exact floor contact, gaze/blink/brow
  tracks. Crawl remains a labelled approximation (no prone channel).
- **Cinema & environment** (`cinema.ts`, `envanim.ts`, `world2.ts`,
  `props2.ts`, `butterfly.ts`): CamClipDef camera clips (rack focus is
  the real BokehPass channel); EnvState with a closed-form wind field —
  v5's world animated nothing; forest/pondBank sets, the Finn/Pip care
  props, and a phase-locked butterfly.
- **Dialogue & audio** (`dialogue.ts`, `dialogue_plan.py`,
  `audio_recipes.py`, `music_plan.py`): word-span viseme APPROXIMATION
  (spelling-based — the honesty statement ships verbatim in SKILL.md
  §5.6); 7 audio recipes as data that fail loudly on unknown names.

### Catalog, tools, docs

- **Catalog merged: 190 → 479 items.** Five new kinds (clip, character,
  doc, recipe, example), seven new categories, capability vocabulary
  extended (wing/flight + env channels). `library_check.py` exit 0;
  discovery's acceptance query (the fox/butterfly request) reads
  **FOUND 10 / PARTIAL 0 / MISSING 0** against the merged index alone.
  Character/look id collisions (`adult`, `kid`) are namespaced by
  canonical `kind:id` refs in discovery.
- **Tools:** `discover.py` (need/plan/check/coverage), `project_state.py`
  (hash-ledger freshness), `qa_visual.py` + QA pack, `story_beats.py`,
  `perf_probe.mjs` (baselines recorded; optimizations are post-v6
  backlog).
- **Tests vendored** into `tests/` (30 suites; ~340k assertions green
  from the vendored home; two Agent 07 A/B suites are work-area-only by
  design — they compare against per-seam snapshots that stay out of the
  skill).
- **Docs:** SKILL.md is a router again (3,564 → 3,168 words; §5's v6
  detail moved verbatim to `library/intelligence-layer.md`, every
  identifier still verified by `tests/02/verify_docs.py`); the template
  example now passes its own Gate 0 lint (was 7 FAILs).
- **Previews:** honest census at integration — 114 rendered / 74 exempt
  / 291 pending (the new v6 items ship with conventional preview paths
  and pending renders, disclosed like v5.0's were).

### Known limitations (release notes — Agent 30, PASS WITH LIMITATIONS)

- **L1 — `moves.ts` cycle clips use the pre-FIX-WALK phase sign.** The
  cycle clips in `moves.ts` (crawl / swim / dance / push / pull /
  carry) compute phase internally with the sign FIX-WALK abolished, so
  a character root-moved forward under one of these clips gets the
  reversed leg cycle. Stage all travel with the `locomotion()` driver
  (corrected phase + foot-lock); this is the **first fix owed in
  v6.1**.
- **291 catalog previews pending** (114 rendered / 74 exempt) — every
  pending item carries its conventional preview path; the census above
  is the disclosure, as in v5.0.
- SKILL.md ships at 3,168 words (the ≤3,000 figure was a proposal, not
  a gate). `crawlClip` remains a labelled approximation (no prone /
  body-pitch channel; v6.1/v7 scope). Duplicate export names
  (`gazeAt` / `facingOf`) across modules are renamed in v6.1.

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
