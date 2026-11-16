#!/bin/bash
# era_check.sh — era-pairing gate for the native pipeline. CR-B2-04
# helper; setup.sh inlines the same logic (setup.sh is self-contained).
#
#   bash era_check.sh [TALERENDER_BIN] [FILM_DIR]
#
# Runs the binary's --film-telemetry against a known-good fixture —
# the TaleRender repo's film data (default search:
# $TALERENDER_FILM_FIXTURE, then ~/workspace/talerender/film) — and
# requires the verdict line "FILM TELEMETRY: CHECK OK".
#
# Telemetry is CPU-only (no GPU is created), so this check runs on
# any machine, including driver-less VMs. The verdict LINE is
# authoritative and the exit code is cross-checked, exactly as the
# adapter's gate does (capture_native.mjs runTelemetry):
#   OK line + exit 0          -> PASS
#   FAILED line (exit 0 or 1) -> FAIL (data/binary verdict, not era)
#   NO verdict line           -> classified by positive evidence,
#     mirroring native_modes/era_hint.mjs: the legacy guard
#     ("not staged by the legacy driver") fails with the re-bridge
#     remedy and a panic (exit 101) fails as a named engine defect —
#     neither is stale; stale iff exit 2 or the output contains
#     "unknown argument: --film-telemetry".
#     STALE fails setup LOUDLY with the provisioning remedy below.
#
# If no fixture exists on this machine, the era half is still probed:
# a telemetry call against a nonexistent dir must NOT answer
# "unknown argument" — if it does, the binary is stale and this
# fails; if it answers with a data error, the binary is current-era
# and the result is SKIP-FIXTURE (exit 4) so setup can warn without
# claiming a CHECK OK it never saw.
#
# Exit codes: 0 PASS · 1 FAIL (verdict FAILED, line/exit disagreement,
#             or binary crash) · 2 STALE binary · 4 SKIP-FIXTURE
set -u

BIN="${1:-${TALERENDER_BIN:-}}"
if [ -z "$BIN" ]; then
  for c in "$HOME/talerender-bin/talerender" "$HOME/workspace/talerender/talerender"; do
    [ -x "$c" ] && BIN="$c" && break
  done
fi
if [ -z "$BIN" ] && command -v talerender >/dev/null 2>&1; then BIN="$(command -v talerender)"; fi
if [ -z "$BIN" ] || [ ! -x "$BIN" ]; then
  echo "era-check: FAIL — no executable talerender binary (set TALERENDER_BIN); nothing can be era-checked"
  exit 1
fi

FILM_DIR="${2:-${TALERENDER_FILM_FIXTURE:-}}"
if [ -z "$FILM_DIR" ]; then
  for c in "$HOME/workspace/talerender/film"; do
    [ -f "$c/onoda.json" ] && FILM_DIR="$c" && break
  done
fi

remedy() {
  echo "  Remedy: provision a current binary and point TALERENDER_BIN at it:"
  echo "    gh release download v1.0.1 --repo turjaun985123/talerender -p talerender -D ~/talerender-bin"
  echo "    (or the CI route: gh run download <run-id> --repo turjaun985123/talerender -n talerender-binary -D ~/talerender-bin)"
  echo "    chmod +x ~/talerender-bin/talerender"
  echo "    export TALERENDER_BIN=~/talerender-bin/talerender"
  echo "  Do not rely on the repo-checkout discovery slot (~/workspace/talerender/talerender): it holds whatever build happens to sit in the checkout and was a stale pre-gate build in every local run of the integration wave."
  echo "  Binary used for this check: $BIN"
}

# No fixture: era-probe only (see header).
if [ -z "$FILM_DIR" ] || [ ! -f "$FILM_DIR/onoda.json" ]; then
  OUT="$("$BIN" --film-telemetry /nonexistent-era-probe 2>&1)"; RC=$?
  if [ $RC -eq 2 ] || printf '%s' "$OUT" | grep -q "unknown argument: --film-telemetry"; then
    echo "era-check: STALE — the binary does not recognise --film-telemetry (no fixture needed to prove era: exit $RC)."
    remedy
    exit 2
  fi
  echo "era-check: SKIP-FIXTURE — binary answers --film-telemetry with a data error (current era), but no known-good film fixture was found on this machine (looked for ~/workspace/talerender/film; set TALERENDER_FILM_FIXTURE), so no CHECK OK verdict was obtained. Run this script again with a fixture to get the full gate."
  exit 4
fi

echo "era-check: running: $BIN --film-telemetry $FILM_DIR (CPU-only; a full film audit can take minutes on a slow machine)"
OUT_FILE="$(mktemp)"; trap 'rm -f "$OUT_FILE"' EXIT
"$BIN" --film-telemetry "$FILM_DIR" >"$OUT_FILE" 2>&1; RC=$?
cat "$OUT_FILE"

if grep -q "^FILM TELEMETRY: CHECK FAILED" "$OUT_FILE"; then
  if [ $RC -eq 0 ] || [ $RC -eq 1 ]; then
    echo "era-check: FAIL — telemetry verdict is CHECK FAILED against the known-good fixture $FILM_DIR (exit $RC). The fixture is the repo's proven film data, so treat this as a binary/data mismatch: re-provision the binary (below) and, if it persists, report it — do not render."
    remedy
    exit 1
  fi
  echo "era-check: FAIL — CHECK FAILED line but exit $RC; line and exit code disagree, failing closed."
  exit 1
fi
if grep -qx "FILM TELEMETRY: CHECK OK" "$OUT_FILE"; then
  if [ $RC -eq 0 ]; then
    echo "era-check: PASS — FILM TELEMETRY: CHECK OK (fixture $FILM_DIR, exit 0). Binary and film-data era are paired."
    exit 0
  fi
  echo "era-check: FAIL — CHECK OK line but exit $RC; line and exit code disagree, failing closed."
  exit 1
fi
# No verdict line: classify from positive evidence, mirroring the
# current era_hint.mjs taxonomy (remediation R2-02): the legacy
# guard and a current-binary panic are named classes with their
# own remedies — neither is an era problem, and neither may be
# answered with provisioning.
if grep -q "not staged by the legacy driver" "$OUT_FILE"; then
  echo "era-check: FAIL — the fixture's film data is not staged by the legacy driver (named guard, exit $RC): the fixture bridge routes legacy but its data is not the legacy-staged film. Remedy: re-bridge the fixture with \"driver\": \"scene-sequence\" (TaleRender repo tools/bridge/build_bridge.py) — do NOT re-provision the binary; it answered correctly."
  exit 1
fi
if [ $RC -eq 101 ]; then
  echo "era-check: FAIL — the CURRENT binary panicked (exit 101) on the fixture: an engine defect, not an era problem. Preserve the panic output above (file:line, command, fixture) and report it against talerender. Do NOT re-provision, re-bridge, or fall back."
  exit 1
fi
if [ $RC -eq 2 ] || grep -q "unknown argument: --film-telemetry" "$OUT_FILE"; then
  echo "era-check: STALE — film telemetry produced no verdict line (binary exit $RC): era mismatch — the binary predates --film-telemetry. A stale binary renders nothing rather than rendering wrong frames."
  remedy
  exit 2
fi
echo "era-check: FAIL — film telemetry produced no verdict line (binary exit $RC) and the stale signature is absent: the film data could not be read or the binary crashed — see the output above."
exit 1
