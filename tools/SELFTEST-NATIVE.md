# SELFTEST-NATIVE — the native backend smoke test

`tools/selftest_native.sh` is the smoke test for the TaleRender
native capture backend (`docs/NATIVE-BACKEND.md`). It lives in
this wiring tree alongside the backend adapter work; nothing in
the shipped skill changes until the wiring is adopted. It is
additive-only: the Chrome selftest (`scripts/selftest.sh`) and
the Chrome capture path are byte-identical with or without it.

## The gate

The script runs **only** when both are set:

| variable | requirement |
|---|---|
| `RENDERER` | exactly `native` (the same selector the adapter uses) |
| `TALERENDER_BIN` | path to a talerender binary from current source (CI artifact) |

Otherwise it prints one `SELFTEST-NATIVE SKIP: <reason>` line
and exits 0. An operator who never selects the native backend
can never be failed — or slowed — by it.

Optional inputs: `TALERENDER_SCENE` (explicit ab1 fixture
path), `TALERENDER_REPO` (repo checkout; fixture defaults to
`~/workspace/talerender/scenes/ab1.scene.json`),
`SELFTEST_NATIVE_TIMEOUT` (render timeout, default 900 s).

## What it asserts

| # | invocation | pass condition | what it proves |
|---|---|---|---|
| 1 | `talerender --telemetry ab1` | exit 0 and an exact line `CHECK OK` | The native QA gate (M6 telemetry: painter canvas + scene-graph projection of the S01 staging at t=1.50, under capture's own audit semantics) passes the clean staging — the same verdict native `check` mode gates a capture on. |
| 2 | `talerender --telemetry ab1-variant` | exit 1 and an exact line `CHECK FAILED` | The gate also fires: the deliberate overflow staging (lean 42°, group pushed off-canvas) is caught. A gate that only ever prints green is not a gate; this leg proves it in the failing direction. |
| 3 | `talerender --telemetry ab1-file --scene-file <fixture>` | exit 0 and an exact line `CHECK OK` | The scene-file data path — the one the production film driver consumes — produces the same verdict as the hand-authored staging. |
| 4 | `talerender --scene-file <fixture> --out <tmp>/ab1.png` | exit 0, and the file is a true PNG at exactly 1080×1920 | The render leg works end to end at the binary's default size, and the master frame is **clean**: PNG signature + IHDR are checked byte-for-byte, so no JPEG generation (decision (B), contract §5) can hide anywhere in the chain — a JPEG starts `FF D8 FF` and fails the assert. |

Exit code and verdict line must *agree*: exit 0 without
`CHECK OK` (or 1 without `CHECK FAILED`) is a FAIL — the CLI
contract is broken, which is exactly what a smoke test exists
to catch.

## Exit codes

| code | meaning | how `selftest.sh` should treat it |
|---|---|---|
| 0 | PASS, or SKIP (not configured) | proceed |
| 1 | FAIL — a real verdict against the backend (clean staging failed its gate, the variant passed, exit/verdict mismatch, or a "successful" render produced a missing / non-PNG / wrong-size file) | fail the selftest |
| 3 | ENV-BLOCKED — this environment rendered no verdict (binary unrunnable or stale, fixture missing, telemetry exit 2, render killed / non-zero / timed out) | print and continue; **never** report as a backend failure |

FAIL and ENV-BLOCKED are separate because the commonest local
outcome is environmental: on a driver-less VM the only Vulkan
driver is llvmpipe, whose JIT segfaults on the PBR shader path
(reproduced on Mesa 23.2 / 24.0 / 25.2). The reference
environment for the render leg is the TaleRender CI render
workflow (lavapipe in GitHub Actions), where the render is
proven; the telemetry legs are pure CPU and run anywhere. The
script always prints the binary's stderr, so a block reason is
auditable rather than a bare code.

## Invocation point in `scripts/selftest.sh` (adopted 2026-11-15)

The skill's selftest is a sequence of hard gates ending in the
`SELFTEST PASSED` verdict (the loudness check on the 4 s clip).
Adopted: the native smoke is invoked **once, immediately before
that final verdict block**, so it runs only after the whole
Chrome pipeline has already passed, guarded by the same flag
the script itself checks (belt and braces — the script
self-skips safely if called unguarded):

```sh
# Native backend smoke (opt-in; no-op unless RENDERER=native).
if [ "${RENDERER:-}" = "native" ]; then
  bash "$SKILL/tools/selftest_native.sh"; NRC=$?
  if [ $NRC -eq 1 ]; then
    echo "SELFTEST FAILED: native gate (see SELFTEST-NATIVE FAIL lines above)"; exit 1
  fi
  if [ $NRC -eq 3 ]; then
    echo "native smoke: ENV-BLOCKED in this environment — not a verdict (see tools/SELFTEST-NATIVE.md)"
  fi
fi
```

Not proposed: putting it next to the `capture.mjs check` gate
mid-script. That gate runs inside the throwaway project
directory; the native smoke is project-independent (it tests a
committed fixture from the talerender repo), so the end of the
run is its natural home. On adoption, the script's final home
in the skill tree is an adoption-time decision; the wiring
contract fixed here is the env gate + the exit-code table
above.

## Binary contract, as read from the talerender source

No guessing was needed — but one fact had to be settled by
reading the code, because the whole of step 2 depends on it:
**the broken-variant staging is a first-class telemetry
mode**, not a test-only fixture.

- `src/main.rs` — defaults `width = 1080`, `height = 1920`
  (lines 38–39); `--scene-file` dispatches to
  `scenefile::run_scene_file(width, height, out, path)`;
  `--telemetry` exits the process with `telemetry::run`'s
  return code.
- `src/telemetry.rs` — `run()` modes `ab1`, `ab1-file`
  (scene path from `--scene-file`, defaulting to
  `scenes/ab1.scene.json`), `ab1-variant` ("deliberate
  overflow staging"); the verdict line is exactly `CHECK OK`
  / `CHECK FAILED` (`audit_lines`); returns 0 / 1 for the
  verdict and 2 for usage/load errors. Its own unit tests
  (`audit_verdict_clean_and_overflowing`) pin both directions.
- `src/scenefile.rs` — `run_scene_file` (line 1214) writes
  the PNG to `--out`.

## Honest limits

- **Smoke scope.** One staging, one fixture, one frame. It
  proves the gate fires both ways and the render chain
  produces a clean master — not film coverage (the film has
  its own gate, `--film-telemetry`) and not pixel agreement
  (that belongs to the `docs/ab/` A/B packages and the native
  golden pack; step 4 deliberately asserts format, not
  content — a clean but wrongly staged frame passes it, and
  steps 1–3 plus the A/B packages are what catch staging
  errors).
- **The telemetry PASS path has not been executed on this
  VM.** No current binary exists here: the repo-root binary
  (13 Nov) predates the telemetry CLI. The PASS conditions
  are asserted against the source contract above and the
  binary's own unit tests; the first full PASS run belongs
  in CI, with the binary and this script from the same era.
- **Exit 2 → ENV-BLOCKED is a classification choice.** It
  trusts the binary's "I cannot run this" as provisioning,
  not verdict. A CLI regression that *removed* a mode would
  present identically to a stale binary; the mitigation is
  procedural — CI builds the binary and runs this script
  together — and the printed stderr line keeps any single
  occurrence auditable by a human.
- **The render ENV-BLOCKED class is broad by design.** Any
  non-zero render is ENV-BLOCKED, because on an unproven GPU
  stack a renderer bug and a driver failure are
  indistinguishable from outside the process. On a proven
  stack (CI lavapipe, user-PC RADV) a non-zero render should
  be investigated as a bug first — the log tail the script
  prints is the starting point.
- **Local verification record (2026-11-14, this VM).** All
  three SKIP paths verified (no env; `RENDERER=native`
  without the binary; `RENDERER=chrome` with one). A
  configured run against the repo's stale binary produced:
  steps 1–3 ENV-BLOCKED (`unknown argument: --telemetry`,
  exit 2, correctly not a FAIL), step 4 **PASS** (that binary
  does know `--scene-file`; it rendered the fixture under
  llvmpipe to a clean 1080×1920 PNG of 1,178,864 bytes), and
  overall ENV-BLOCKED with exit 3 — partial evidence shown,
  no verdict claimed.
- **Blast radius.** The script writes only into a `mktemp`
  directory (removed on exit). It never writes into the
  skill, a project, or the talerender repo.
