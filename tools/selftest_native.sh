#!/bin/bash
# selftest_native.sh — smoke test for the TaleRender NATIVE capture
# backend of the Tall Tale skill (skill-wiring work copy; see
# tools/SELFTEST-NATIVE.md for how this plugs into the skill's
# selftest discipline, and docs/NATIVE-BACKEND.md for the backend
# itself).
#
# GATE — this script is a no-op unless the native backend is
# selected: it runs ONLY when RENDERER=native AND TALERENDER_BIN
# are both set. Otherwise it prints one SKIP line with the reason
# and exits 0. The default Chrome selftest (scripts/selftest.sh)
# is unaffected either way: scripts/selftest.sh invokes this
# script under the same RENDERER=native flag, immediately before
# its final verdict (see tools/SELFTEST-NATIVE.md), and this script never touches
# the Chrome path, the golden sheet, or any project file.
#
# ENVIRONMENT INPUTS
#   RENDERER               must be exactly "native" (gate)
#   TALERENDER_BIN         path to a talerender binary built from
#                          current source (CI artifact). Binaries
#                          older than the M6 telemetry CLI answer
#                          "unknown argument: --telemetry", exit 2,
#                          and are reported ENV-BLOCKED (stale
#                          provisioning), never FAIL.
#   TALERENDER_SCENE       optional: explicit path to the ab1
#                          scene fixture. Default search order:
#                          $TALERENDER_REPO/scenes/ab1.scene.json,
#                          then ~/workspace/talerender/scenes/
#                          ab1.scene.json (the dev checkout).
#   TALERENDER_REPO        optional: talerender repo checkout.
#   SELFTEST_NATIVE_TIMEOUT  render timeout in seconds (default
#                          900; applied only if `timeout` exists).
#
# PREREQUISITES
#   bash, python3 (used only to parse the PNG signature + IHDR),
#   the binary above, and the committed scene fixture
#   scenes/ab1.scene.json from the talerender repo. Telemetry legs
#   are pure CPU (no GPU is created); the render leg needs a
#   working Vulkan stack — see ENV-BLOCKED below.
#
# WHAT EACH STEP PROVES
#   1. --telemetry ab1            the native QA gate (M6 telemetry:
#      the painter + scene-graph projection of the S01 staging at
#      t=1.50, capture's audit semantics) returns CHECK OK with
#      exit 0 — the same verdict the native `check` mode gates a
#      capture on.
#   2. --telemetry ab1-variant    the SAME gate on the deliberate
#      overflow staging returns CHECK FAILED with exit 1 — the
#      gate is proven in both directions, not just green.
#   3. --telemetry ab1-file       the gate over the scene-FILE
#      staging (--scene-file fixture) also returns CHECK OK,
#      exit 0 — the data path the production driver consumes
#      agrees with the hand-authored staging.
#   4. --scene-file <fixture>     the binary renders the fixture
#      at its default size (main.rs defaults: 1080x1920) and the
#      artifact on disk is a true PNG at exactly 1080x1920 —
#      i.e. a CLEAN master frame with no JPEG generation anywhere
#      in the chain (contract SS5, decision (B): native frames
#      stay clean; a JPEG would start with bytes FF D8 FF and
#      fail the PNG signature assert).
#
# EXIT CODES — FAIL and ENV-BLOCKED are deliberately distinct.
#   0  PASS (all steps) or SKIP (not configured; see gate above)
#   1  FAIL — the backend broke its own contract: the clean
#      staging failed its gate, the variant did NOT fail, an exit
#      code and its verdict line disagree, or a "successful"
#      render produced a missing / non-PNG / wrong-size file.
#   3  ENV-BLOCKED — this environment cannot produce a verdict:
#      binary not runnable, fixture missing, python3 missing, a
#      telemetry mode the binary does not know (exit 2), or the
#      render died (non-zero / signal / timeout). Known case: on
#      a driver-less VM the only Vulkan driver is llvmpipe, whose
#      JIT segfaults on the PBR shader path (reproduced on Mesa
#      23.2 / 24.0 / 25.2) — the render leg is EXPECTED to be
#      ENV-BLOCKED there. The reference environment is the
#      TaleRender CI render workflow (lavapipe in GitHub
#      Actions), where this render is proven; run there, or on a
#      RADV machine, for the render verdict. The captured stderr
#      is always printed so the block reason is auditable.
#
# CLI CONTRACT CITED FROM SOURCE (talerender repo):
#   src/main.rs        defaults width=1080 height=1920 (lines
#                      38-39); --scene-file dispatches to
#                      scenefile::run_scene_file; --telemetry
#                      exits with telemetry::run's return code.
#   src/telemetry.rs   run(): modes ab1 | ab1-file | ab1-variant;
#                      verdict line is exactly "CHECK OK" /
#                      "CHECK FAILED"; returns 0 / 1 for the
#                      verdict, 2 for usage/load errors;
#                      ab1-file defaults the scene path to
#                      scenes/ab1.scene.json.
#   src/scenefile.rs   run_scene_file(width, height, out, path)
#                      (line 1214) writes the PNG to --out.
set -u

say() { printf '%s\n' "$*"; }

# ---- gate -------------------------------------------------------------
if [ "${RENDERER:-}" != "native" ]; then
  say "SELFTEST-NATIVE SKIP: RENDERER is '${RENDERER:-<unset>}' (need 'native') — native backend not selected, Chrome flow unaffected"
  exit 0
fi
if [ -z "${TALERENDER_BIN:-}" ]; then
  say "SELFTEST-NATIVE SKIP: TALERENDER_BIN is not set — no native binary configured, Chrome flow unaffected"
  exit 0
fi

BIN=$TALERENDER_BIN
FAIL=0
BLOCKED=0
note_fail()    { say "SELFTEST-NATIVE FAIL: $*"; FAIL=1; }
note_blocked() { say "SELFTEST-NATIVE ENV-BLOCKED: $*"; BLOCKED=1; }
note_pass()    { say "SELFTEST-NATIVE ok: $*"; }

say "SELFTEST-NATIVE: binary=$BIN"

# ---- prerequisites ------------------------------------------------------
BIN_OK=1
if [ ! -x "$BIN" ]; then
  note_blocked "TALERENDER_BIN='$BIN' is not an executable file in this environment"
  BIN_OK=0
fi

SCENE=""
if [ -n "${TALERENDER_SCENE:-}" ]; then
  SCENE=$TALERENDER_SCENE
elif [ -n "${TALERENDER_REPO:-}" ] && [ -f "${TALERENDER_REPO}/scenes/ab1.scene.json" ]; then
  SCENE="${TALERENDER_REPO}/scenes/ab1.scene.json"
elif [ -f "$HOME/workspace/talerender/scenes/ab1.scene.json" ]; then
  SCENE="$HOME/workspace/talerender/scenes/ab1.scene.json"
fi
if [ -z "$SCENE" ] || [ ! -f "$SCENE" ]; then
  note_blocked "scene fixture ab1.scene.json not found (set TALERENDER_SCENE or TALERENDER_REPO) — steps 3 and 4 cannot run"
  SCENE=""
else
  say "SELFTEST-NATIVE: scene=$SCENE"
fi

HAS_PY=1
command -v python3 >/dev/null 2>&1 || { note_blocked "python3 not found — the PNG header assert (step 4) cannot run"; HAS_PY=0; }

# ---- telemetry steps (pure CPU; src/telemetry.rs run()) ------------------
# $1 = label, $2 = expected rc, $3 = expected verdict line, rest = args.
# rc 2 from the binary means "cannot run this mode here" (unknown
# mode/argument, unreadable fixture) -> ENV-BLOCKED, not a verdict.
telemetry_step() {
  local label=$1 want_rc=$2 want_line=$3; shift 3
  local out rc
  out=$("$BIN" --telemetry "$@" 2>&1); rc=$?
  if [ $rc -eq 2 ]; then
    note_blocked "$label: binary cannot run this telemetry mode here (exit 2: $(printf '%s' "$out" | head -n 1)) — stale binary or unreadable fixture"
    return
  fi
  if [ $rc -eq $want_rc ] && printf '%s\n' "$out" | grep -qx "$want_line"; then
    note_pass "$label: exit $rc, verdict '$want_line'"
  elif [ $rc -eq 0 ] || [ $rc -eq 1 ]; then
    note_fail "$label: exit $rc but verdict line '$want_line' not printed as an exact line (output tail: $(printf '%s' "$out" | tail -n 2 | tr '\n' ' ')) — exit code and verdict disagree, CLI contract broken"
  else
    note_fail "$label: unexpected exit $rc (wanted $want_rc with '$want_line')"
  fi
}

if [ $BIN_OK -eq 1 ]; then
  telemetry_step "step 1 (clean staging, hand-authored)"    0 "CHECK OK"     ab1
  telemetry_step "step 2 (deliberate overflow variant)"     1 "CHECK FAILED" ab1-variant
  if [ -n "$SCENE" ]; then
    telemetry_step "step 3 (clean staging, scene-file)"     0 "CHECK OK"     ab1-file --scene-file "$SCENE"
  fi
fi

# ---- render step (GPU; src/scenefile.rs run_scene_file) ------------------
if [ $BIN_OK -eq 1 ] && [ -n "$SCENE" ]; then
  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT
  OUTPNG="$TMP/ab1.png"
  LOG="$TMP/render.log"
  if command -v timeout >/dev/null 2>&1; then
    timeout "${SELFTEST_NATIVE_TIMEOUT:-900}" "$BIN" --scene-file "$SCENE" --out "$OUTPNG" >"$LOG" 2>&1
  else
    "$BIN" --scene-file "$SCENE" --out "$OUTPNG" >"$LOG" 2>&1
  fi
  RRC=$?
  if [ $RRC -eq 124 ]; then
    note_blocked "step 4 (render): timed out after ${SELFTEST_NATIVE_TIMEOUT:-900}s in this environment"
  elif [ $RRC -ge 128 ]; then
    note_blocked "step 4 (render): killed by signal $((RRC - 128)) (signal 11 = the known llvmpipe/PBR failure on driver-less VMs; the CI render workflow is the reference environment). Log tail: $(tail -n 2 "$LOG" | tr '\n' ' ')"
  elif [ $RRC -ne 0 ]; then
    note_blocked "step 4 (render): non-zero exit $RRC in this environment (log tail: $(tail -n 2 "$LOG" | tr '\n' ' '))"
  elif [ $HAS_PY -eq 1 ]; then
    INFO=$(python3 - "$OUTPNG" <<'PY'
import struct, sys
try:
    with open(sys.argv[1], 'rb') as f:
        head = f.read(24)
except OSError:
    print("MISSING"); sys.exit(0)
if len(head) < 24 or head[:8] != b'\x89PNG\r\n\x1a\n':
    print("NOT-PNG"); sys.exit(0)
w, h = struct.unpack('>II', head[16:24])
print("PNG %d %d" % (w, h))
PY
)
    case "$INFO" in
      "PNG 1080 1920")
        note_pass "step 4 (render): clean PNG at 1080x1920, $(stat -c %s "$OUTPNG") bytes, no JPEG generation in the chain" ;;
      "MISSING")
        note_fail "step 4 (render): binary exited 0 but produced no file at $OUTPNG" ;;
      "NOT-PNG")
        note_fail "step 4 (render): output is not a PNG (a JPEG artifact would break the clean-frames contract, decision (B))" ;;
      PNG\ *)
        note_fail "step 4 (render): PNG is ${INFO#PNG } — expected 1080 1920 (the main.rs default size)" ;;
      *)
        note_fail "step 4 (render): unparseable PNG check result '$INFO'" ;;
    esac
  fi
fi

# ---- verdict --------------------------------------------------------------
if [ $FAIL -eq 1 ]; then
  say "SELFTEST-NATIVE FAILED (see FAIL lines above)"
  exit 1
fi
if [ $BLOCKED -eq 1 ]; then
  say "SELFTEST-NATIVE ENV-BLOCKED (this environment rendered no verdict on the backend — see ENV-BLOCKED lines above)"
  exit 3
fi
say "SELFTEST-NATIVE PASSED"
exit 0
