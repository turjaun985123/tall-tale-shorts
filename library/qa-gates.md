# QA GATES — the sequence before an episode is called done

Run in order; write the **measured numbers** beside each gate in the
episode's `review/NOTES.md` (not "ok" — the numbers). Ordering rationale:
Gates 0–1 are free and catch the retention killers (hook, pacing,
chunking) before any capture; Gates 2–3 are the only render-lock
consumers; Gates 4–7 are measurement, paperwork and the verdict record.

- [ ] **Gate 0 — Script lint (pre-voice).** `scripts/py tools/script_lint.py
  <project>` + `scripts/py scripts/estimate.py <project>`.
  PASS: exit 0. The substance behind it — H2: line 1 has an
  absolute/number/impossibility marker in its first 6 words, claim
  unresolved; H3: lines 2–3 both advance, one escalates; C1: `caps`
  authored on 100 % of lines, 0 chunks > 3 words, 1-word chunks only on
  line 1 / punchline / emphasis; P2: a `↪` re-hook marked every 4–5 lines,
  no two consecutive closing lines; loop pair: final line reuses 2–3 exact
  words from line 1 (or the callback form, story.md §4); `lead` ≤ 0.5;
  `outro` ≤ 0.3 if a loop episode. **Fix → script.json** (free — nothing
  rendered yet).

- [ ] **Gate 1 — Timing audit (post voice+words).** `data/lines.json` +
  `data/words.json`, lint in full mode.
  PASS: H1 hook payoff word ends ≤ 3.5 s, line 1 ≤ 11 words; P3 median
  line 2–3.5 s, ≤15 % of lines > 4 s, max inter-line gap ≤ 0.6 s, rate
  2.3–3.4 wps; C2 simulation (the engine's own chunk-end rule, captions.md
  §2): median display ≥ 0.65 s, ≤20 % of chunks < 0.45 s, ≤1 chunk > 2.2 s.
  The enforcing computation is the capture check's `CAPTION DISPLAY
  (C2)` line, aggregated from the caption audit's per-chunk windows;
  under `CAP_CHECK=strict` (Gate 2) a C2 violation FAILs the check.
  **Fix →** line splits in script.json, then re-run voice/words/mix
  (expensive — Gate 0 exists to catch these first); C2-only failures →
  re-chunk `caps` (no re-voice needed — caps are read at build time).

- [ ] **Gate 2 — Capture check (strict).** Render lock.
  `CAP_CHECK=strict node tools/capture.mjs check`.
  PASS: `CHECK OK` + `CANVAS OVERFLOW: none` + `CONTINUITY: clean` +
  `WORLD CONTINUITY: clean` (v7.6: shots tagged via `core/worlds.ts`; an undeclared
  set/atmosphere change for one location is a violation) + `INTEGRATION PROBE: PASS`
  from `node tools/capture.mjs probe` (occlusion ≥ 95% hidden, contact-shadow delta
  ≥ 0.04, scale ratio 1.0 ± 0.05 — measured on the probe scene, not eyeballed) +
  caption audit with zero FAIL lines (min fit ≥ 0.75, max rendered width
  ≤ 850 px, 100 % lines authored, no display-time outliers).
  **Two bars, stated once:** the code's strict check FAILs below fit
  **0.68** — the hard floor (captions.md §3 states the same number).
  This gate's release bar is **0.75**, deliberately stricter: an episode
  at fit 0.70 passes `CAP_CHECK=strict` yet FAILs Gate 2. The gap is a
  decision, not drift.
  The caption audit prints as part of the check (`CAPTION AUDIT: …`
  line); under `CAP_CHECK=strict` its width/fit violations fold into the
  verdict. (The looser WARN-only form — audit printed, verdict unaffected
  — is what a plain `check` runs; Gate 2 requires the strict form.)
  The same strict fold covers the caption-zone collision gate (v7 P3,
  b2-15 M3): the check's `CAPTION ZONE GATE (M3)` line FAILs the check
  under strict when a telemetry caption-zone entry's first sampled
  frame is caption-visible (zone y 1340–1550; telemetry sampling is
  0.25 s, not every frame; plaques/held props are not box-tracked by
  any painter yet and remain Gate 3 sheet-review items).
  **Fix →** caps / shots.ts, `bun run build`, re-check.

- [ ] **Gate 3 — Sheet review.** Render lock. `capture sheet --guides`;
  read the whole sheet + key frames full-size.
  PASS: P1 mean shot ≤ 3.0 s, ≤15 % of shots > 3.5 s, no shot > 5 s
  without a word-anchored internal event, first shot ≤ 4 s (from the shot
  table the check prints); frame 0 = hook (subject mid-action, non-neutral
  face, caption chunk 1 visible); muted hook: seconds 0–2 read with sound
  off; caption zone (y 1340–1550) clear of faces/plaques/props on every
  tile; captions readable on the brightest AND darkest tiles; the STYLE
  §6 slop checklist walked. **Fix →** shots.ts / grade per shot (never the
  caption style), re-sheet.

- [ ] **Gate 4 — Sound.** `tools/mix.py` printout + `tools/measure.py`
  on the shipped `data/mix.wav`.
  PASS: mix prints `loudness: PASS` (exit 0; a FAIL exits 3 and blocks the
  pipeline) at −14.0 ± 0.5 LUFS integrated, TP ≤ −1.0 dBTP; voice/music
  match the declared tone mapping (story.md §5); speed 1.0–1.10 or
  disclosed in NOTES. **Fix →** mix inputs / script.json voice fields.

- [ ] **Gate 5 — Loop test** (loop episodes only; a non-loop episode must
  be declared in the plan BEFORE the build via `"loop": false` in
  `script.json`, which ends the final caption cleanly at `lineEnd + 0.35 s`
  over a closing quote card / fade and skips Gate 5 as N/A). Five sub-tests:
  word join (≥2 shared content words, hyphen-normalised) · frame join
  (same set; 54×96 downscale mean abs diff ≤ 0.18; final-frame luminance
  ≥ 60 % of frame-0) · time join (`outro` ≤ 0.3; final line end within
  0.35 s of narration end) · sound join (music RMS in the final 0.5 s
  ≥ 50 % of median — score it on a *voiced* loop episode or at stem
  level; on captions-only fixtures the metric false-fails) · human
  confirm (last 3 s + first 3 s, ×3, no "restart" call).
  Loop-safe music is opt-in: `"loop": true` in script.json makes mix.py
  end the music seamlessly. PASS: all five. **Fix →** final line / final
  shot framing / outro — in that order.

- [ ] **Gate 6 — Metadata & master render.** In `client-review` mode
  (or whenever the user asks to inspect frames before rendering), complete
  `sheet`, `castsheet`, and every scene beat `frames` inspection first, get
  user photo confirmation, then run `node tools/capture.mjs video` (passing
  `FPS=24` only when a project explicitly requires 24 fps cadence) and verify
  streams with `ffprobe`. Compose purpose-built vertical (`-cover.jpg`,
  `-thumb.jpg`) and native `1280×721` (`-thumb-16x9.jpg`) thumbnails per
  `library/publishing.md` §5 (never settle for a dull distant video
  screenshot or clipped vertical crop), then run `scripts/py
  scripts/metadata_check.py <project>` + a human shelf read of `-cover-shelf.jpg`.
  PASS: `ffprobe` matches target resolution/fps/frame count/duration,
  tool PASS on title/description/tags/cover arithmetic;
  `shelf: pass` attested after the 180×320 read; the analytics template
  (analytics.md) stubbed into the metadata file. **Fix →** metadata /
  thumbnail composition.

- [ ] **Gate 7 — Verdict record.** The episode's `review/NOTES.md`.
  PASS: every gate above recorded with its measured numbers, plus what
  was caught and fixed; anything not run is listed as NOT RUN.
  This is the honesty gate: an episode with an unrecorded gate is not
  done.


- [ ] **Gate 8 — Independent quality critic (v7.5).** The maker never grades its own
  episode. A **different agent/run** watches the actual rendered video (master, or the
  preview/draft render that precedes it) **at full speed, in motion** — never the sheet,
  never stills — and writes `review/CRITIC.json` per `library/critic.md`: critic and maker
  identities, watch segments covering ≥95 % of the runtime, a timestamped note for every
  story beat, scores for story / acting / visual-event / camera / pacing /
  sound-performance / hook+button, and any fatal flaws.
  PASS: `scripts/py tools/quality_critic.py <project>` prints `QUALITY CRITIC: PASS` —
  every dimension ≥ 3, mean ≥ 4.0, `fatal` empty, critic ≠ maker. `scripts/run.py master`
  enforces this for every deliverable mode (`CRITIC_GATE_FAILED` blocks the render).
  **Fix →** the maker's shots/script, then a fresh critic pass. The maker never edits
  CRITIC.json.

---

## Gate L — Examples gate (skill-release time, not per episode)

Gates 0–7 are per-episode. Gate L guards the **shipped examples**
(`library/examples/ex01…ex07`): every example is scaffolded, overlaid
and strict-checked with Chrome by `scripts/examples_gate.py`, and every
machine-checkable line of its `CHECKS.md` is **asserted by the gate**
(duration/line-count header vs `data/lines.json` + `script.json`;
"Engine features exercised" symbols vs `src/shots.ts`; "Canvas
overflow: none" and "Continuity: …" vs the strict check's verdict).
This gate exists because D4 escaped exactly here: ex06 shipped with
canvas-overflow staging while its CHECKS.md asserted "Canvas overflow:
none" and no gate ever ran the example.

- PASS: `EXAMPLES GATE: PASS` (exit 0) — every example green on every
  leg (scaffold · overlay · build · strict · census).
- A machine-checkable claim whose check did not execute is a FAIL,
  never a skip.
- CHECKS.md lines that are human judgement only (visual/render reads
  no shipped tool can decide) must carry the marker
  `<!-- gate: human-only -->` on the line. An **unmarked** human-only
  line is a census FAIL. The marker never excuses a machine-checkable
  claim — classification runs first.
- Lines opening "Seat-verified numerics" are records of a past
  verification, counted as evidence, not pass criteria.
- Run: `python3 scripts/examples_gate.py` (CPU only, no render).
  Release cannot pass with a red example.

## Render-lock claim protocol (v7 P2, b2-19 P9)

Gates 2–3 (and any `frames` / `sheet` / `video` run) are the only
render-lock consumers: **one render-class run at a time per machine**,
above all on the user's PC. Finn's DoD sheet run was killed by a
collision with a parallel capture; he improvised "a logged claim".
This section makes that improvisation the protocol — a claim is a
file, not a courtesy.

- **Claim file:** `~/.faceless-shorts/render-lock.claim` (JSON, one
  object): `{"holder": "<agent/run id>", "what": "<gate or mode>",
  "project": "<path>", "claimedAt": "<ISO time>", "host": "<name>"}`.
  Create it BEFORE starting any render-class leg; if it already
  exists and is fresh, DO NOT start — run CPU-only legs (check,
  lint, census) or wait.
- **Log:** every claim and release appends one line to
  `~/.faceless-shorts/render-lock.log`:
  `<ISO time> CLAIM|RELEASE <holder> <what> <project>`.
  The log is the audit trail Finn's run lacked; never truncate it.
- **Release:** delete the claim file and log the RELEASE as the
  render leg ends — including when it FAILS or is killed (a killed
  holder's claim is released by the next agent only via the stale
  rule below, and that release is logged as `RELEASE (stale)`).
- **Stale rule:** a claim older than 2 hours with no matching
  RELEASE may be broken: log `RELEASE (stale)` naming the original
  holder, then claim normally. Never break a fresher claim.
- **Scope:** the lock covers render-class work only (Gate 2/3 legs,
  `capture frames|sheet|video|castsheet`). Strict `check`,
  the examples gate, and all CPU gates run lock-free — they are
  telemetry/CPU, and serialising them would buy nothing.
