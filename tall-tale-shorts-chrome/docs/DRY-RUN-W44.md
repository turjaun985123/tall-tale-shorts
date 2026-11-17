> **STAGED CLASSIFICATION — B2-07 (Chrome-replacement wave, Batch 2): HISTORICAL RECORD.**
> This dry run records the pre-Batch-1 adapter: its Runs 4–5 transcripts (cues/castsheets
> refusing as "Chrome-only" with a `capture.mjs` fallback command) and its §3 findings describe
> behaviour Batch 1 **replaced** — cues now route to `tools/cues_native.py`, castsheet is a
> native mode, preview is retired, and no adapter error offers another backend (contracts §1
> rows 5–7; CR-B1-03/05/10). The W65 status header directly below remains part of the record.
> Preserved **verbatim** below (this banner excepted) as the historical record. Current
> operator docs: `docs/NATIVE-BACKEND.md`, `template/tools/CAPTURE-NATIVE.md`.
>
# W44 — Native capture adapter: dry run + static review

> **Status header — added by W65, 2026-11-14. Read this before
> the findings.** This document's §3 predates the W54 hardening
> fixes: four of its ten findings are **fixed** and must not be
> read as current. The fixes are verified in the "Fix
> verification — W54" addendum at the end of this document.
>
> | Finding | Subject | Status |
> |---|---|---|
> | F1 | Verdict order: an OK line outranked a FAILED line | **FIXED (W54)** — FAILED is tested before OK; see the addendum |
> | F2 | `sheet` renders with no telemetry gate | OPEN — deliberate and disclosed by design |
> | F3 | Cached frames trusted by existence, never integrity | **FIXED (W54)** — PNG integrity check (signature + IHDR + closing IEND); corrupt frames deleted and re-rendered |
> | F4 | `frames` had no post-render completeness check | **FIXED (W54)** — `frames` gained `video`'s curated completeness check |
> | F5 | Verdict matching is exact-line; leading whitespace defeats an OK | OPEN — low; fails in the closed direction |
> | F6 | No timeout on either binary spawn | OPEN — a hung binary hangs the adapter |
> | F7 | `check` failure surface inconsistent (no `CHECK FAILED` line on the stale-binary path) | OPEN — both paths exit 1 and fail closed; message shape only |
> | F8 | Header's `sheet` syntax `[step=0.5]` vs the positional parser | OPEN — informational; fails safe (exit 2) |
> | F9 | Manifest scene paths can escape `NATIVE_DIR` if absolute | OPEN — informational; the manifest is trusted project data |
> | F10 | Pre-validation first-failure across stages masked later faults | **FIXED (W54)** — manifest problems collected; the data stage runs behind a failed manifest |
>
> Still-open set: F2, F5, F6, F7, F8, F9. The standing limit
> also stands: with no current CI-artifact binary on this VM,
> the real telemetry PASS and a real render remain unexercised
> (the addendum's stub proofs cover the adapter's logic only).

Seat W44, 2026-11-14. Subject: `template/tools/capture_native.mjs` (345 lines) in this
work copy. Nothing was modified — this document is the only file written. The adapter,
the shipped skill (`~/workspace/custom-skills/`), and `talerender/src` are untouched;
nothing is committed.

**Environment.** Node v24.22.1. `TALERENDER_BIN` pointed at the only binary on this
VM, `~/workspace/talerender/talerender` — the known-stale 13 Nov repo-root build that
predates the telemetry CLI. Run directly, it answers `--film-telemetry <dir>` with
stderr `unknown argument: --film-telemetry`, empty stdout, exit 2. Consequence, stated
plainly: **the telemetry PASS path cannot be exercised on this VM** (no current
CI-artifact binary exists here — the same constraint W33/W35 recorded). This dry run
proves the fail-closed half against the stale binary, plus every refusal and
pre-validation path. The pass half remains asserted against the binary's source
contract only.

**Fail-open headline: NONE FOUND.** No path was found where a failed or absent
telemetry verdict still renders. `frames`/`video` both pass through `gateOrStop`
before any render call, and the verdict parser accepts only an exact full-line
`FILM TELEMETRY: CHECK OK`. Nine lesser findings are listed in §3 (one conditional
robustness surface, the rest low/informational).

---

## 1. Dry run — intact bridge, stale binary

### Setup

A throwaway project shell at `/tmp/w44-proj` (deleted after the wave; recreate from
the commands below). The adapter was copied into the shell so its `ROOT` resolves to
the shell, and the bridge data was **copied from the TaleRender repo** — the manifest
+ segment scenes from `~/workspace/talerender/scenes/film/`, the binary's data dir
from `~/workspace/talerender/film/`:

```
/tmp/w44-proj/
  tools/capture_native.mjs            (copy of the adapter under test)
  native/
    scenes/film/film.json             manifest: format "talerender-film" v1, 30 fps,
    scenes/film/s01…s12.scene.json    1080x1920, 1811 frames, 60.357 s, 14 segments
    film/onoda.json                   duration 60.357, 12 lines, 66 captions
    film/assets/                      plates.json, plates/calendar/sign PNGs,
                                      cap_000…cap_065 strips (78 files)
```

Every run: `RENDERER=native TALERENDER_BIN=/home/hatch/workspace/talerender/talerender
node tools/capture_native.mjs <mode>` from `/tmp/w44-proj`, stdout/stderr/exit
captured separately.

**How pre-validation success is evidenced:** the adapter prints its two banner lines
only *after* `findBinary → findManifest → loadManifest → findFilmDir →
validateFilmData` have all passed (adapter `main()`, lines 332–339), and the binary's
own stderr echo proves execution reached the telemetry step. So in runs 1–3 below,
pre-validation **passed on the real bridge data** — manifest format/version/fps,
segment tiling over [0, 1811), all 14 scene files, duration consistency, and every
asset the binary's loaders read, caption strips included.

### Run 1 — `check` → exit 1

stdout:

```
capture-native: backend=native (TaleRender) · binary /home/hatch/workspace/talerender/talerender (via TALERENDER_BIN) · manifest /tmp/w44-proj/native/scenes/film/film.json
film: THE SOLDIER WHO DIDN'T KNOW THE WAR WAS OVER — duration 60.36 s · 1811 frames @ 30 fps · 1080x1920 · film data /tmp/w44-proj/native/film
```

stderr:

```
unknown argument: --film-telemetry
capture-native: film telemetry produced no verdict line (binary exit 2) — treated as a FAILED gate. If the binary predates --film-telemetry, use a current CI artifact.
```

Verdict: pre-validation PASS; gate **failed closed** — the stale binary prints no
verdict line, and "no verdict" is treated as a failed gate with the remedy named.
Note the adapter's own `CHECK FAILED` line is *not* printed on this path (see F7).

### Run 2 — `frames review/frames "1.2,8.4"` → exit 1

stdout and stderr **byte-identical to Run 1** (verified with `diff`). The gate threw
before `renderRanges` was reached. Post-run filesystem check: **no
`renders/native-frames/` directory and no `review/` directory were created** — the
mode stopped before rendering or copying anything, as designed.

### Run 3 — `video renders/out.mp4` → exit 1

stdout and stderr **byte-identical to Run 1** (verified with `diff`). Gate threw
before the gate/render/finish sequence; **no `.mp4` or `.part.mp4` exists** anywhere
in the shell afterwards.

### Run 4 — `cues` → exit 1

stdout: *(empty)*

stderr:

```
capture-native: mode "cues" is Chrome-only — cues are extracted from the project page (OP.cues() reads the SFX cues declared in src/shots.ts); there is no native equivalent — and the native path does not need one, since the cues are already baked into data/mix.wav, which the native finish muxes unchanged. Run: node tools/capture.mjs cues.
This refusal is deliberate: the adapter never falls back to Chrome silently. Falling back is an operator decision: re-run via capture.mjs (without RENDERER=native).
```

Verdict: refused before any binary discovery or validation (no banner printed), and
the refusal **names the Chrome command** (`node tools/capture.mjs cues`).

### Run 5 — `castsheet` → exit 1

stdout: *(empty)*

stderr:

```
capture-native: mode "castsheet" is Chrome-only — library previews are staged through the template castsheet.html / CAST page in the browser; there is no native castsheet mode and no native preview census. Run: node tools/capture.mjs castsheet.
This refusal is deliberate: the adapter never falls back to Chrome silently. Falling back is an operator decision: re-run via capture.mjs (without RENDERER=native).
```

Verdict: same shape as Run 4; names `node tools/capture.mjs castsheet`.

### Run 6 — `RENDERER=chrome … check` → exit 2

stdout: *(empty)*

stderr:

```
capture-native: RENDERER="chrome" does not select the native backend, and this adapter is the native backend only.
  Chrome (the default): node tools/capture.mjs <mode>
  Native:               RENDERER=native node tools/capture_native.mjs <mode>
Selection is explicit; the adapter never falls back silently.
```

Verdict: selection refusal fires before discovery, validation, or the mode table —
no banner, no telemetry attempt. Exit 2 (usage/selection class), distinct from the
exit-1 refusals above.

### Dry-run summary

| Run | Mode | Exit | Pre-validation | Gate / refusal |
|---|---|---|---|---|
| 1 | `check` | 1 | PASS (real bridge data) | fail-closed: no verdict line from stale binary |
| 2 | `frames` | 1 | PASS | fail-closed; zero artifacts created |
| 3 | `video` | 1 | PASS | fail-closed; zero artifacts created |
| 4 | `cues` | 1 | not reached (refused first) | refusal names `node tools/capture.mjs cues` |
| 5 | `castsheet` | 1 | not reached (refused first) | refusal names `node tools/capture.mjs castsheet` |
| 6 | `check`, `RENDERER=chrome` | 2 | not reached | selection refusal, both correct commands shown |

---

## 2. Broken bridge — pre-validation refusals

Two copies of the same shell, same stale binary, mode `check`.

### 2a. Both faults: `cap_005.png` deleted + manifest tiling broken → exit 1

Fault injected: segment `s02`'s `endFrame` changed 392 → 390 in
`native/scenes/film/film.json` (so s03's startFrame 392 no longer follows), and
`native/film/assets/cap_005.png` deleted.

stdout: *(empty)*

stderr:

```
capture-native: film manifest: segment s03 frame range 392..479 does not tile [0, 1811) (expected start 390)
```

**The caption deletion is not mentioned.** `main()` runs `loadManifest` (line 334)
before `validateFilmData` (line 336), and manifest checks throw on the *first*
problem — so a structural manifest fault masks every film-data fault behind it.
Pre-validation is accumulative only inside `validateFilmData`; across the two stages
it is first-failure. Recorded as finding F10 below (the brief's expectation of one
combined "full list" holds only within the data stage).

### 2b. Caption fault only: `cap_005.png` deleted → exit 1

stdout: *(empty)*

stderr:

```
capture-native: film data in /tmp/w44-broken-cap/native/film is incomplete — the binary would fail on:
  assets/cap_005.png
Regenerate the bridge data; the adapter does not improvise it.
```

Verdict: with the manifest intact, the data stage refuses with its missing-item list
(one item here — the mechanism is the accumulative list in `validateFilmData`,
adapter lines 125–147; W33's run against a fuller broken bridge is the multi-item
evidence). The refusal happens before the banner and before any telemetry attempt —
a broken bridge can never reach the binary and die as a Rust panic mid-capture.

---

## 3. Static review — `template/tools/capture_native.mjs`

All citations are to that file. No fixes were made (the integrator owns fixes).

**F1 — LOW (conditional fail-open surface): an OK line outranks a FAILED line.**
Lines 161–162: the parser returns `true` if *any* line equals
`FILM TELEMETRY: CHECK OK`, and only then tests for a `CHECK FAILED` line. If a
binary ever emitted both (e.g. a per-section OK followed by an overall FAILED), the
gate would pass. The current binary contract is a single verdict line, so this is
not live today; testing FAILED first, or taking the *last* verdict line, would
remove the surface.

**F2 — LOW (disclosed by design): `sheet` renders with no telemetry gate.**
Line 265: `sheetMode` calls `renderRanges` directly — no `gateOrStop`. This is
deliberate and disclosed in the mode's own closing output ("the gate is
capture_native.mjs check") and in CAPTURE-NATIVE.md, so it is not a *silent*
bypass; but an operator who runs only `sheet` obtains rendered frames with no
telemetry verdict at all. Listed so the adoption decision is made with it visible.

**F3 — MEDIUM-LOW: cached frames are trusted by existence, never by integrity.**
`renderRanges` (lines 169–184) leans on the driver's resume — frames already in
`renders/native-frames/` are skipped; `videoMode`'s post-render check (lines
290–292) tests existence only; `framesMode` (line 225) copies without any check. A
truncated/corrupt PNG left by a hard-killed earlier run is therefore never
re-rendered: `video` would at least fail inside ffmpeg, but `frames` would copy the
corrupt file into `review/frames` silently. The adapter adds no integrity check of
its own (a PNG signature/IHDR sniff would be cheap). This is the same caveat the
USER-PC runbook records for the binary's resume; the adapter inherits it unmitigated.

**F4 — LOW: `frames` has no post-render completeness check of its own.**
Lines 222–225: unlike `videoMode`'s explicit per-frame loop with a curated remedy
message (lines 290–292), `framesMode` goes straight to `copyFileSync`; a missing
frame surfaces as a raw Node `ENOENT: no such file or directory, copyfile '…'`
behind the `capture-native: ` prefix — the frame number and the remedy ("delete the
frames dir and re-run") are absent. Fails closed; message quality only.

**F5 — LOW: verdict matching is exact-line; leading whitespace defeats it (closed
direction).** Lines 160–161: lines are `trimEnd()`ed, so CRLF endings and trailing
spaces are handled, and the FAILED test uses `startsWith` to absorb the `(…)`
suffix. But the OK test is strict equality — a leading space or BOM on the verdict
line would make a genuine OK unreadable and fail the gate. The failure direction is
safe (an OK can be missed; a FAILED cannot be accepted), hence low.

**F6 — LOW: no timeout on either binary spawn.** Line 156 (`spawnSync`, telemetry)
sets `maxBuffer` but no `timeout`; the async render spawn (lines ~173–178) likewise.
A hung binary hangs the adapter — and any wrapper or CI step around it — forever.

**F7 — LOW: `check`'s failure surface is inconsistent between the two failure
kinds.** Lines 198–202 with 163: on an explicit FAILED verdict, `check` prints
`CHECK FAILED` and exits 1; on a missing verdict line (stale binary), `runTelemetry`
throws before `checkMode` can print anything, so the operator sees only the
"no verdict line" error (Run 1 above). Both paths exit 1 and fail closed, but a
wrapper grepping for `CHECK FAILED` would miss the stale-binary case.

**F8 — INFORMATIONAL: header's sheet syntax vs the parser.** Line 5 shows
`sheet review/all.jpg [step=0.5] [cols=9]`, but `sheetMode` (line 260) parses plain
positionals (`+rest[1]`, `+rest[2]`); passing the literal string `step=0.5` yields
NaN → exit 2 with the usage error. CAPTURE-NATIVE.md's table shows `[step] [cols]`,
so the contract doc is right and the header comment is the odd one out. Fails safe.

**F9 — INFORMATIONAL: manifest scene paths can escape `NATIVE_DIR`.**
`loadManifest` (lines 102–123) resolves each segment's `scene` with
`path.resolve(NATIVE_DIR, s.scene)`; an absolute path in the manifest would be
honored as-is. The manifest is trusted project data and existence is still required
— noted, not a defect.

**F10 — LOW: pre-validation is first-failure across stages, accumulative only
within the data stage.** `main()` lines 332–336 + `loadManifest` lines 102–123 vs
`validateFilmData` lines 125–147. Demonstrated live in §2a: a tiling fault hides a
missing caption strip that the operator then discovers only on the next run. The
adapter's header promises "every missing item named" — true of the data stage, not
of the manifest stage. One combined report (collect manifest errors, then still run
the data stage) would match the promise.

### What is sound (checked, not assumed)

- **Gate wiring.** `framesMode` line 221 and `videoMode` (via `gateOrStop`, lines
  203–210) both gate before `renderRanges`; there is no flag, env var, or code path
  that skips the gate in those modes, and a failed gate sets exit 1.
- **Verdict parsing discipline.** Only stdout is parsed (a verdict printed to stderr
  would fail closed); binary exit codes are ignored entirely, per the binary's
  exit-0-always contract; spawn errors and signal deaths produce no verdict line and
  therefore fail (lines 156–163).
- **Paths with spaces are safe.** Every subprocess call uses an argv array — no
  shell anywhere (lines 156, ~173, 248, 255, 307). The one string-interpolated
  path, the drawtext `fontfile=`, is escaped by `drawEsc` (line 242).
- **Explicit config is never second-guessed.** A bad `TALERENDER_BIN` is a hard
  error rather than a fall-through to discovery (lines 64–70); same for an explicit
  `NATIVE_FILM_DIR` without `onoda.json` (findFilmDir). Discovery order itself is
  project dir → repo checkout → PATH.
- **No silent fallbacks found.** The two degradations that exist are announced:
  sheet's unlabelled-tiles fallback warns once (lines 250/253), and video's
  silent-audio substitution (line 308) mirrors capture.mjs and is declared in the
  mode's final log line (`SILENT: no data/mix.wav`).

### Finding count

10 findings: F1–F10 — 0 definite fail-open; severity tally: medium-low ×1 (F3),
low ×7 (F1, F2, F4, F5, F6, F7, F10), informational ×2 (F8, F9).

---

## Fix verification — W54

Seat W54, 2026-11-14. The four findings in the brief — **F1, F3, F4, F10** — are
fixed in `template/tools/capture_native.mjs` (345 → 434 lines) and verified below.
F2, F5–F9 were out of scope and are untouched. Exit codes, refusal texts, the CLI
surface, and the finishing argument sets are unchanged — the intact-bridge matrix
reproduces W44's §1 transcripts exactly (see A). Nothing is committed; the shipped
skill and `talerender/src` are untouched. The throwaway shells (`/tmp/w54-proj`,
`/tmp/w54-broken-both`, `/tmp/w54-broken-cap`, `/tmp/w54-stub`) were built exactly
as in W44 §1 (adapter copied into the shell, bridge data copied from the repo) and
deleted after the run.

### The fixes

- **F1 — verdict order.** `runTelemetry` (line 172): the `CHECK FAILED` test now
  runs **before** the `CHECK OK` test. A binary emitting both lines fails the gate.
- **F3 — cache integrity.** New `pngCheck(p, W, H)` (line 185): a frame passes
  only if it is a regular file of ≥ 45 bytes with a PNG signature, an IHDR first
  chunk carrying the manifest's dimensions, **and a closing IEND chunk** — the
  tail test is what catches a hard-kill truncation (its header survives; its tail
  does not; signature+IHDR alone would have passed it). `renderRanges` (line 215)
  now scans every cached frame in the requested ranges before rendering: an
  unusable one is deleted with a log line naming the frame and the reason, so the
  driver re-renders it instead of skipping past it. After rendering, all frames
  in the ranges are re-verified; a missing/invalid frame fails the capture with
  the remedy named. `videoMode`'s own loop also checks validity, not existence
  only.
- **F4 — `frames` completeness.** `framesMode` (line 274) now runs the curated
  check `video` has always had: every picked frame is verified present and valid
  *before* copying (a miss names the frame and "delete … and re-run", not a raw
  `ENOENT`), the staged count is checked against the request, and every staged
  copy in the output dir is verified to exist afterwards.
- **F10 — accumulated pre-validation.** `loadManifest` (line 104) collects *all*
  manifest problems (format/version/fps/resolution, every tiling break, every
  missing scene file, the totals checks) into one report. `main` (line 414) runs
  each pre-validation stage under its own guard and reports every stage's
  problems together: `findFilmDir` + `validateFilmData` now run even when the
  manifest stage failed (`validateFilmData` line 136 takes a nullable manifest —
  the duration cross-check is skipped without one and folded into the missing
  list with one, instead of throwing ahead of the asset checks). Binary
  discovery stays first-failure; nothing can run without it.

### A. Re-run matrix (stale binary, as in W44)

Intact bridge (`/tmp/w54-proj`, `TALERENDER_BIN` = the stale 13 Nov build):

| Run | Mode | Exit | Result vs W44 §1 |
|---|---|---|---|
| 1 | `check` | 1 | identical — banner after pre-validation PASS; fail-closed, no verdict line |
| 2 | `frames review/frames "1.2,8.4"` | 1 | identical — gate stopped it; **no `renders/` or `review/` created** |
| 3 | `video renders/out.mp4` | 1 | identical — no `.mp4`/`.part.mp4` anywhere |
| 4 | `cues` | 1 | identical refusal, names `node tools/capture.mjs cues` |
| 5 | `castsheet` | 1 | identical refusal, names `node tools/capture.mjs castsheet` |
| 6 | `check`, `RENDERER=chrome` | 2 | identical selection refusal |
| — | unknown mode / `preview` | 2 / 1 | unchanged (modes line; Chrome-only refusal) |

Broken bridges (`check`):

| Shell | Exit | Result |
|---|---|---|
| broken-cap (cap_005 only) | 1 | byte-identical to W44 §2b — the accumulative missing list names `assets/cap_005.png` |
| broken-both (cap_005 + s02 endFrame 392→390) | 1 | **changed — F10 proven.** W44 §2a reported only the tiling fault; the fixed adapter reports both in one run: `film manifest: segment s03 frame range 392..479 does not tile [0, 1811) (expected start 390)` **and** the film-data list naming `assets/cap_005.png` |

### B. NEW test — truncated PNG planted in the frame cache (stale binary)

A real 1080×1920 PNG (10,389 bytes) was truncated to 4,155 bytes — signature and
IHDR intact, no IEND — and planted as `renders/native-frames/frame_00008.png` in
the intact shell (frame 8 is `sheet`'s first sample at step 0.5).

1. **`frames` mode first:** exit 1 at the telemetry gate; the planted file was
   **untouched**. Recorded plainly: the gate precedes the cache scan, so on the
   gated modes a stale binary stops the run before F3's check can fire — the
   scan is exercised via `sheet` (no gate, F2) below and via the stub in C.
2. **`sheet review/all.jpg`:** exit 1, and stdout carried the detection line
   verbatim: `capture-native: cached frame 8 is unusable (no closing IEND chunk
   — truncated) — deleted; it will be re-rendered`. The re-render was then
   attempted: the stale binary answered `unknown argument: --film` (stderr) and
   the adapter failed with `talerender exited 2 rendering frames 8..9 — …
   holds a partial render (re-run to resume; existing frames are skipped)`.
   Afterwards `frame_00008.png` was **gone** from the cache — detected, deleted,
   re-render attempted, exactly what the test was required to prove with this
   binary.

### C. Stub-binary proofs (adapter logic the stale binary cannot reach)

Two throwaway stub "binaries" (shell scripts via `TALERENDER_BIN`) exercise the
paths the real binary's absence blocks. They prove the *adapter's* logic only —
the real binary's pass/render behaviour remains unverified on this VM, as in W44.

- **F1, both lines:** the stub prints `FILM TELEMETRY: CHECK OK` *and*
  `FILM TELEMETRY: CHECK FAILED (…)` and exits 0. `check` printed both lines,
  then **`CHECK FAILED`, exit 1**. (The pre-fix order would have printed
  `CHECK OK`, exit 0.)
- **PASS path (first end-to-end exercise):** an OK-only stub → `check` prints
  `CHECK OK`, **exit 0**.
- **F3/F4 happy path:** the OK stub also "renders" `--film` by copying a valid
  1080×1920 PNG into the `--out` dir for the requested range. A truncated
  `frame_00036.png` was planted; `frames review/frames "1.2"` (frame 36) echoed
  the gate OK, logged `cached frame 36 is unusable (no closing IEND chunk —
  truncated) — deleted; it will be re-rendered`, re-rendered via the stub,
  passed the post-render and F4 checks, and staged `review/frames/t1.20.png`
  at the full 10,389 bytes. **Exit 0.**
- **F4 negative:** a stub whose `--film` exits 0 but writes nothing →
  `frames … "8.4"` failed with the curated message `frame 252 is missing after
  a successful render — … is inconsistent; delete it and re-run`, **exit 1**
  (pre-fix, this surfaced as a raw Node `ENOENT` from `copyFileSync`).

### D. CAPTURE-NATIVE.md lines the fixes contradicted (corrected in place)

- Was: "They are shared by all modes and never deleted by the adapter." — now:
  valid frames are never deleted; the exception (integrity-check failure →
  deleted and re-rendered) is stated.
- Was: "then a completeness check that every frame of the range exists" (video)
  — now "exists and is a valid PNG at the manifest's dimensions", with the
  cached-frame integrity check noted in both the frames and video sections.
- The manifest bullet now states that manifest problems are collected and
  reported together and the data validation still runs behind a failed
  manifest — the F10 behaviour.

### Still open (unchanged by this seat)

F2 (sheet renders ungated — deliberate, disclosed), F5, F6 (no spawn timeouts),
F7, F8, F9. And the standing W44 limit stands: with no current CI-artifact
binary on this VM, the real telemetry PASS and a real render are still
unexercised — §C proves the adapter's handling of those paths against stubs,
not the binary's behaviour on them.

---

## W65 note

Seat W65, 2026-11-14. Changes to this document:

- A **status header** was added at the top: a table of F1–F10
  with current status — F1, F3, F4, F10 marked FIXED by W54
  (with a pointer to the "Fix verification — W54" addendum
  above), F2, F5–F9 marked OPEN with a one-line statement
  each — so no reader takes the pre-fix §3 findings as the
  adapter's current state (adoption-review gap G5). Nothing in
  the W44 body or the W54 addendum was altered.
