# CI example smoke gate — release-time specification (v7 P2, b2-19 P10)

**Status: SPEC ONLY.** Phase 2 writes this specification; it does NOT
create a GitHub workflow, push anything, or change any release
machinery. The workflow is created at release time (with the version
bump it guards), by whoever owns that release, following this spec.

## Purpose

Gate L (`scripts/examples_gate.py`) is D4's recurrence prevention,
but a gate nobody runs is prose. The selftest wires it as a journaled
leg (P2 Seat 4); this spec adds the release-time CI leg so a shipped
example can never again carry an unexecuted CHECKS.md claim into a
release: every shipped example is scaffolded, overlaid, bridged and
strict-checked on the release candidate, on CI, before the bump is
tagged.

## The gate (exact)

- **Trigger:** the release PR / tag candidate for any version bump of
  this skill (and, cheap enough to also run, any PR touching
  `library/examples/**`, `template/src/**`, or
  `scripts/examples_gate.py`).
- **Runner:** GitHub-hosted Linux, software GL (lavapipe) — this is a
  CORRECTNESS gate (telemetry/check verdicts), never a speed or
  look gate; no GPU is required or claimed (board law: CI numbers
  never substitute for the PC/RADV record).
- **Provisioning:** download the `talerender-binary` artifact from a
  green CI run of the talerender repo at the release's pinned HEAD —
  the same provisioning as the flip checklist — and export
  `TALERENDER_BIN` pointing at it. A missing or stale binary is an
  ENV-BLOCKED failure of the job setup, reported as such, never a
  silent skip: the old `~/talerender-bin` v1.0.1-era binary cannot
  telemetry scene-sequence films (it exits 3 with no verdict line),
  so binary provenance is part of the gate.
- **Command (the whole gate):**
  `TALERENDER_BIN=<provisioned> python3 scripts/examples_gate.py`
  run from the skill root of the release candidate tree.
- **Verdict contract:** the job passes iff the gate prints
  `EXAMPLES GATE: PASS` and exits 0. The per-example lines (legs +
  census counts) are the job's evidence and are preserved in the job
  log. Any `UNEXECUTED` strict leg is a FAIL by the gate's own census
  law — there is no CI-level exemption list, and adding one requires
  the same coordinator ruling that created CD-1/CD-2/CD-3.
- **Cost (measured, v7 P2 on this VM class, 1.5 shared vCPU):** the
  dominant cost is the binary's film-telemetry, run twice per example
  (bridge verification leg (c) + the strict check): ex06 (673 frames)
  ≈ 405 s for the bridge leg alone; the seven shipped examples
  (ex01–ex07, ≈ 2,900 frames total) budget ≈ 45–60 CI-minutes
  wall-clock. That is the price of executing the claims; the
  alternative priced itself in the v6 DoD. If the budget must shrink,
  the honest lever is fewer frames (shorter examples), never an
  unexecuted leg.
- **TMPDIR:** point `TMPDIR` at a disk-backed workspace directory —
  each scaffold is ≈ 42 MB and the gate holds all of them until the
  run ends (≈ 300 MB for seven examples); a small tmpfs `/tmp`
  fills and turns into scaffold failures (observed in P2).
- **Failure handling:** a red gate blocks the release. The fix lands
  in the example, the engine, or the gate — in that order of
  suspicion — and the gate is re-run in full. Marking a
  machine-checkable CHECKS.md line `<!-- gate: human-only -->` to
  turn the gate green is the D4 escape rebuilt and is prohibited
  (Gate L census law: classification runs before the marker is
  honoured, so it would not work anyway).

## What this spec is not

- Not a render/look gate: no frames are rendered, no golden is
  consulted; look verification stays with Gate V + the PC session.
- Not a replacement for the selftest leg: selftest keeps the gate
  visible during development; CI makes it unreleasable-around.
- Not yet a workflow file: creating `.github/workflows/*` is a
  release-time action under the standing GitHub sync rules, out of
  P2 scope by the board's no-GitHub-writes rule.
