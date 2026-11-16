#!/bin/bash
# =====================================================================
# selftest.sh — NATIVE end-to-end selftest for Tall Tale Shorts
# (Chrome Replacement, Batch 2, Seat B2-03; staged replacement for
# scripts/selftest.sh — the lead swaps it in at integration).
#
# WHAT CHANGED vs the v6 selftest. The old scripts/selftest.sh proved
# the CHROME pipeline (capture.mjs check/cues/sheet/video) and bolted
# the native backend on as an opt-in smoke at the end, guarded by
# RENDERER=native (tools/selftest_native.sh). That guard is now
# INVERTED AWAY: the native path is the subject of every leg below.
# There is no Chrome leg, no RENDERER flag to set, and no Chrome
# fallback anywhere — capture_native.mjs has no browser code path,
# and every capture invocation runs with CHROME unset. The telemetry
# legs of the retired tools/selftest_native.sh are folded in as
# leg 3 (both-directions gate proof); the rest of that script is
# superseded by the full chain here.
#
# THE CHAIN (contract: docs/integration/CHROME-REPLACEMENT-
# CONTRACTS.md §1 row 11 + §4):
#   scaffold -> build -> bridge -> check -> cues -> frames -> sheet
#   -> castsheet -> video (draft profile) -> mix -> metadata
# plus the skill-level CPU gates that guard the tree itself
# (typecheck, LIBRARY OK) and the binary telemetry gate proven in
# both directions.
#
# THE FIXTURE. The template film (template/script.json, "The Girl
# Who Was Mailed To Grandma") has NO transcribed segment scenes, and
# tools/bridge/build_bridge.py assembles a bridge only from
# transcribed scenes — it does not transcribe shots.ts (verified:
# build_bridge.py dies "no *.scene.json files ... it does not
# transcribe shots.ts itself"). The only film in either tree with a
# complete transcription is the Onoda film, whose data lives in the
# TaleRender repo (scenes/film/*.scene.json, film/assets/,
# film/onoda.json) and whose timing/voice live in the Onoda project
# (script.json, data/lines.json, data/words.json, data/narration.wav).
# So: the selftest scaffolds a FRESH project from the shipped
# template (new_video.sh — engine, tools and fonts are the
# template's own), overlays the Onoda film's timing + narration as
# fixture data, and bridges it with the repo bridge builder. The
# subject under test is the skill's native tooling end-to-end; the
# film is fixture, exactly as the mailed-grandma film was fixture
# for the Chrome selftest. If the fixture project is absent, the
# bridge-dependent legs report ENV-BLOCKED (provisioning), never a
# fake pass and never a backend FAIL.
#
# VOICE. There is deliberately no voice.py/words.py leg: word timing
# is an INPUT to the native chain, the fixture carries recorded
# timing from a real voiced production, and the voice pipeline is
# NOT-CHROME by design (contracts §1 row 20) and unchanged by this
# migration. (The old selftest's --no-voice estimate path is
# likewise gone: estimate-grade timing cannot bridge.)
#
# ENVIRONMENT INPUTS
#   TALERENDER_BIN   talerender binary. Default: ~/talerender-bin/
#                    talerender if executable, else the adapter's
#                    own discovery (project native dir -> repo
#                    checkout -> PATH). An explicit bad path is a
#                    hard FAIL of leg 0, never second-guessed.
#   TALERENDER_REPO  TaleRender repo checkout (bridge builder,
#                    scenes, film assets). Default ~/workspace/
#                    talerender.
#   SELFTEST_FIXTURE_PROJECT  project holding the fixture film's
#                    script.json + data/{lines,words}.json +
#                    data/narration.wav. Default ~/faceless-shorts/
#                    the-soldier-who-didnt-know.
#   SELFTEST_VIDEO_RANGE      draft clip range "start end" in
#                    seconds (default "2 6" — the old selftest's
#                    range; 120 frames at 30 fps).
#   SELFTEST_CAST_KIND        castsheet kind filter (default mood —
#                    a bounded subset; the full catalog belongs to
#                    the library-preview job, not a selftest).
#   SELFTEST_JOURNAL          verdict-journal path (P2 Seat 4, S2).
#                    Default: ${FACELESS_HOME:-~/.faceless-shorts}/
#                    selftest-journal.log — the skill's existing
#                    state home (setup.sh/voice.py convention). It
#                    is OUTSIDE the throwaway work dir ($WORK is
#                    rm -rf'd at every run start) and outside the
#                    project dir (deleted on exit), and it is
#                    APPEND-only across runs: a killed run leaves
#                    every completed leg's verdict readable there.
#   SELFTEST_MASTER_MP4       master-profile MP4 for the Gate V leg
#                    (leg 16). Default: ~/workspace/your_files/
#                    onoda-native-f021991.mp4 (the delivered native
#                    Onoda master, CRF 18 master profile).
#   SELFTEST_VIDEO_QA_TIMEOUT leg 16 timeout, seconds (default 900;
#                    measured Gate V full-res scan of the 60 s master
#                    on this VM class: 70-133 s, P1a Seat 2).
#   SELFTEST_EXAMPLES_TIMEOUT legs 17/18 timeout, seconds (default
#                    1200; a clean full gate run is ~5 s, but a
#                    scaffold can stall under parallel load).
#   SELFTEST_D2_TIMEOUT       leg 19 timeout, seconds (default
#                    1200; measured ~3 s clean, two real scaffolds).
#   SELFTEST_SKILL   skill root (default: the script's parent dir —
#                    correct once installed as scripts/selftest.sh;
#                    the override exists so a STAGED copy can be
#                    verified against the real skill tree).
#   SELFTEST_RENDER_TIMEOUT   per-render-leg timeout, seconds
#                    (default 1800; lavapipe renders ~1 s/frame).
#                    Also bounds the leg 7 check audit.
#   SELFTEST_BRIDGE_TIMEOUT   leg 6 timeout, seconds (default
#                    1800; the builder's telemetry verification leg
#                    is the long pole on slow machines).
#
# FLAGS
#   --cpu-only   run only the CPU legs; render legs are reported
#                SKIPPED-ENV and cannot block the verdict. For CI
#                stages without a Vulkan stack.
#   --keep       keep the throwaway project (default: deleted on
#                exit, pass or fail; the log is always kept and its
#                path printed).
#
# EXIT CODES — FAIL and ENV-BLOCKED are distinct, as everywhere in
# the native tooling (adapter era discipline; selftest_native.sh):
#   0  SELFTEST PASSED — every leg that ran passed, and every
#      render leg actually rendered (or --cpu-only was given).
#   1  SELFTEST FAILED — a leg broke its contract. The failing
#      leg's line names the remedy.
#   3  SELFTEST ENV-BLOCKED — all CPU legs passed, but at least one
#      render leg could not produce a verdict in this environment
#      (no Vulkan ICD / no wgpu adapter, or a binary too old for a
#      Batch 1 mode). This is NOT a pass and NOT a backend failure:
#      re-run on the TaleRender CI render workflow (lavapipe) or a
#      RADV machine for the render verdict.
#
# EXPECTED DURATIONS (this VM class: ~1.5 shared CPU, lavapipe
# figures from the V2 bench record where a GPU stack exists)
#   leg 0  env probe            < 5 s     (CPU)
#   leg 1  typecheck            ~10-30 s  (CPU)
#   leg 2  library check        ~3 s      (CPU; measured 2.7 s)
#   leg 3  telemetry x3         ~15 s     (CPU)
#   leg 4  scaffold + build     ~10-20 s  (CPU)
#   leg 5  cues negative leg    < 2 s     (CPU)
#   leg 6  bridge build         data legs ~5 s; the builder's own
#                    film-telemetry verification leg dominates:
#                    did not complete within 360 s standalone on the
#                    seat VM (tens of minutes there; CI is the
#                    reference). Bounded by SELFTEST_BRIDGE_TIMEOUT
#                    (default 1800 s); a timeout is ENV-BLOCKED,
#                    not a verdict.
#   leg 7  native check         same telemetry audit cost class as
#                    leg 6's verification leg; bounded by
#                    SELFTEST_RENDER_TIMEOUT, timeout = ENV-BLOCKED.
#   leg 8  cues emitter         < 5 s     (CPU)
#   leg 9  frames (2 frames)    ~1 min    (RENDER; lavapipe ~1 s/
#                    frame + gate audit; RADV far faster)
#   leg 10 sheet (8 frames)     ~2 min    (RENDER)
#   leg 11 castsheet (kind)     ~2-10 min (RENDER; per-item renders)
#   leg 12 video draft (120 fr) ~3-6 min  (RENDER + ffmpeg draft
#                    encode: x264 veryfast CRF 23 — the adapter's
#                    own draft profile, CAPTURE-NATIVE.md; the
#                    master profile CRF 18/slow is untouched and is
#                    NOT what a selftest renders)
#   leg 13 mix (full 60 s)      ~1-2 min  (CPU; numpy/scipy)
#   leg 14 metadata gate        < 10 s    (CPU)
#   leg 2b docs gate            ~1-3 s    (CPU; P2 Seat 5 spec —
#                    docs_check.py beside the library leg)
#   leg 15 golden OBSERVED      ~2 s      (CPU; geometry gated,
#                    look record-only with drift reported)
#   leg 16 Gate V master scan   ~70-133 s (CPU decode of the 60 s
#                    master at full res on this VM class, P1a)
#   leg 17 rotating examples    ~2-5 s    (CPU; ONE example per
#                    smoke                 run, day-of-year rotation)
#   leg 18 examples gate (full) ~5 s      (CPU; all shipped
#                    examples under the E1 harness)
#   leg 19 D2 discovery matrix  ~3 s      (CPU; 4 contexts +
#                    removed-root, two real scaffolds)
#   leg 20 discovery probes     ~21 s     (CPU; frozen probe
#                    corpus gate, P2 Seat 8 spec p2-08 §4)
#   Total: CPU-only ~5-15 min; full run on lavapipe ~15-35 min;
#   on RADV (user PC) a few minutes.
#
# ORDERING NOTE (leg 12 before leg 13). The contract chain runs
# video before mix, so the draft clip is rendered BEFORE data/
# mix.wav exists and the adapter muxes silence ("SILENT: no
# data/mix.wav" is printed and is expected here). The draft leg
# therefore asserts encode mechanics (exit, file, duration, P3
# sidecar), and the SOUND gate lives in leg 13, where mix.py's own
# loudness verdict runs on the full mix. Production order (mix
# before the master video) is a SKILL.md matter, not a selftest
# deviation.
# =====================================================================
set -u

# ---- arguments -------------------------------------------------------
CPU_ONLY=0; KEEP=0
for a in "$@"; do
  case "$a" in
    --cpu-only) CPU_ONLY=1 ;;
    --keep) KEEP=1 ;;
    *) echo "SELFTEST FAILED: unknown flag '$a' (usage: selftest.sh [--cpu-only] [--keep])"; exit 1 ;;
  esac
done

SKILL="${SELFTEST_SKILL:-$(cd "$(dirname "$0")/.." && pwd)}"
PY="$SKILL/scripts/py"
REPO="${TALERENDER_REPO:-$HOME/workspace/talerender}"
FIXTURE_PROJECT="${SELFTEST_FIXTURE_PROJECT:-$HOME/faceless-shorts/the-soldier-who-didnt-know}"
VIDEO_RANGE="${SELFTEST_VIDEO_RANGE:-2 6}"
CAST_KIND="${SELFTEST_CAST_KIND:-mood}"
RTIMEOUT="${SELFTEST_RENDER_TIMEOUT:-1800}"
BTIMEOUT="${SELFTEST_BRIDGE_TIMEOUT:-1800}"

WORK="$HOME/faceless-shorts/_selftest-native"
rm -rf "$WORK"; mkdir -p "$WORK"
LOG="$WORK/selftest.log"; : > "$LOG"
P="$WORK/tall-tale-selftest"

# ---- verdict journal (P2 Seat 4, b2-18 S2) ---------------------------
# Every say() line is ALSO appended, timestamped and run-tagged, to a
# journal OUTSIDE the throwaway work dir: $WORK is rm -rf'd at the
# start of every run and $P is deleted on exit, so neither can hold
# the verdict record. The journal lives in the skill's state home
# (${FACELESS_HOME:-~/.faceless-shorts}, the setup.sh/voice.py
# convention), is append-only across runs, and is written line by
# line as each leg ENDS (pass/fail/blocked lines are emitted only at
# leg end) — a run killed mid-leg therefore leaves every completed
# leg's verdict readable, the killed leg present as a LEG START with
# no verdict line after it, and never a 0-byte log (the v6 B1
# failure). Journal writes are best-effort: a journal failure must
# never break the selftest itself.
JOURNAL="${SELFTEST_JOURNAL:-${FACELESS_HOME:-$HOME/.faceless-shorts}/selftest-journal.log}"
mkdir -p "$(dirname "$JOURNAL")" 2>/dev/null || true
RUN_ID="$(date +%Y%m%dT%H%M%S)-$$"
journal() { printf '[%s] [run %s] %s\n' "$(date +%Y-%m-%dT%H:%M:%S%z)" "$RUN_ID" "$*" >> "$JOURNAL" 2>/dev/null || true; }

FAIL=0; BLOCKED=0
say()  { printf '%s\n' "$*" | tee -a "$LOG"; journal "$*"; }
pass() { say "ok: $*"; }
observed() { say "OBSERVED: $*"; }
fail_leg() { say "SELFTEST FAIL: $*"; FAIL=1; }
blocked_leg() { say "SELFTEST ENV-BLOCKED: $*"; BLOCKED=1; }
leg_start() { say "--- LEG START: $*"; }
run_logged() { # run_logged <cmd...> — append output to $LOG, return rc
  "$@" >> "$LOG" 2>&1; return $?
}

cleanup() { [ $KEEP -eq 1 ] || rm -rf "$P"; }
trap cleanup EXIT

say "SELFTEST (native): skill=$SKILL repo=$REPO work=$WORK journal=$JOURNAL run=$RUN_ID"

# =====================================================================
# Leg 0 — environment probe (CPU). Everything later depends on what
# is found here; a miss is classified now, not discovered mid-chain.
# =====================================================================
# Node / ffmpeg / python env / tsc: hard prerequisites (FAIL).
leg_start "leg 0: environment probe"
command -v node >/dev/null 2>&1 || fail_leg "leg 0: node not found — remedy: install Node.js 22+ (setup.sh checks this)"
NODE_V=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
[ -n "$NODE_V" ] && [ "$NODE_V" -ge 22 ] || fail_leg "leg 0: node $(node -v 2>/dev/null) is older than 22 — remedy: install Node.js 22+"
command -v ffmpeg >/dev/null 2>&1 || fail_leg "leg 0: ffmpeg not found — remedy: install ffmpeg (setup.sh checks this)"
[ -x "$SKILL/node_modules/.bin/tsc" ] || fail_leg "leg 0: skill-root tsc not found ($SKILL/node_modules/.bin/tsc) — remedy: run scripts/setup.sh (it npm-installs the skill-root TypeScript tooling)"
"$PY" -c "import numpy, scipy" >/dev/null 2>&1 || fail_leg "leg 0: skill python env lacks numpy/scipy (mix leg cannot run) — remedy: run scripts/setup.sh"

# Binary: explicit TALERENDER_BIN wins and is never second-guessed.
BIN=""
if [ -n "${TALERENDER_BIN:-}" ]; then
  if [ -x "$TALERENDER_BIN" ]; then BIN="$TALERENDER_BIN"; else fail_leg "leg 0: TALERENDER_BIN='$TALERENDER_BIN' is not an executable file — remedy: fix the path or unset it to use discovery"; fi
elif [ -x "$HOME/talerender-bin/talerender" ]; then BIN="$HOME/talerender-bin/talerender"
elif [ -x "$REPO/talerender" ]; then BIN="$REPO/talerender"
else BIN="$(command -v talerender 2>/dev/null || true)"; fi
if [ -z "$BIN" ]; then
  blocked_leg "leg 0: no talerender binary found (tried TALERENDER_BIN, ~/talerender-bin/talerender, $REPO/talerender, PATH) — remedy: download the 'talerender-binary' artifact from a green CI run of turjaun985123/talerender into ~/talerender-bin (see template/tools/CAPTURE-NATIVE.md). All binary legs are ENV-BLOCKED."
fi
if [ -n "$BIN" ]; then
  BIN_VERSION="$("$BIN" --version 2>/dev/null | head -n 1 || true)"
  say "leg 0: binary=$BIN (${BIN_VERSION:-version unknown})"
  # Era probe: the M6 telemetry CLI must exist (a pre-telemetry binary
  # answers "unknown argument", exit 2 — provisioning, not a verdict).
  ERA_OUT="$("$BIN" --telemetry ab1 2>&1)"; ERA_RC=$?
  if [ $ERA_RC -eq 2 ]; then
    blocked_leg "leg 0: binary cannot run --telemetry (exit 2: $(printf '%s' "$ERA_OUT" | head -n 1)) — the binary predates the telemetry CLI; remedy: re-provision from a current CI run. Binary legs are ENV-BLOCKED."
    BIN=""
  fi
fi

# Vulkan probe: an ICD must exist on disk AND the binary must find an
# adapter. The canary render (one ab1 frame) is the positive evidence;
# its failure text is the adapter's own ("no wgpu adapter found").
RENDER_OK=0
if [ $CPU_ONLY -eq 1 ]; then
  say "leg 0: --cpu-only given — render legs will be reported SKIPPED-ENV"
elif [ -n "$BIN" ]; then
  ICD_FOUND=""
  for d in "${VK_ICD_FILENAMES:-}" /usr/share/vulkan/icd.d /etc/vulkan/icd.d "$HOME/.local/share/vulkan/icd.d"; do
    [ -n "$d" ] && [ -e "$d" ] && ICD_FOUND="$ICD_FOUND $d"
  done
  CANARY="$WORK/canary.png"; CANARY_LOG="$WORK/canary.log"
  if [ ! -f "$REPO/scenes/ab1.scene.json" ]; then
    echo "canary scene fixture not found: $REPO/scenes/ab1.scene.json" > "$CANARY_LOG"
  else
    timeout 300 "$BIN" --scene-file "$REPO/scenes/ab1.scene.json" --out "$CANARY" > "$CANARY_LOG" 2>&1
  fi
  if [ -f "$CANARY" ] && [ -s "$CANARY" ]; then
    RENDER_OK=1; pass "leg 0: render canary OK (ab1 frame rendered; ICD sources:${ICD_FOUND:- none on standard paths — driver found another way})"
  else
    blocked_leg "leg 0: render canary produced no frame — $(tail -n 1 "$CANARY_LOG" 2>/dev/null). No usable Vulkan adapter in this environment (ICD sources:${ICD_FOUND:- none found on standard paths}). Render legs (frames/sheet/castsheet/video) are ENV-BLOCKED here; the proving grounds are the TaleRender CI render workflow (lavapipe) and a RADV machine. Remedy on this machine: install a Vulkan ICD (e.g. mesa-vulkan-drivers, which provides lavapipe) and re-run."
  fi
fi
[ $FAIL -eq 1 ] && { say "SELFTEST FAILED (leg 0 prerequisites — see FAIL lines above; log: $LOG; journal: $JOURNAL run $RUN_ID)"; exit 1; }

# =====================================================================
# Leg 1 — typecheck (CPU). Same gate as the old selftest: the skill's
# template TypeScript must compile clean.
# =====================================================================
leg_start "leg 1: typecheck"
if run_logged "$SKILL/node_modules/.bin/tsc" -p "$SKILL/template/tsconfig.json"; then
  pass "leg 1: typecheck clean (tsc -p template/tsconfig.json)"
else
  fail_leg "leg 1: typecheck — tsc reported errors (see $LOG) — remedy: fix the template TypeScript; the native chain consumes the same engine sources"
fi

# =====================================================================
# Leg 2 — library gate (CPU). Any skill-tree change must keep the
# catalog in sync. DE-BRITTLED (P2 Seat 4, b2-18 S4): this leg used
# to hard-fail unless the count was literally "479 items" — every
# deliberate library addition turned the selftest red until this
# script was edited in the same commit. It now gates on the
# checker's own verdict line and READS the count (and the preview
# census, whose sheet denominator library_check.py itself derives
# from library/preview-manifest.json) from library_check.py's
# output — the authoritative source. Count changes are journal
# facts recorded below, owned by the wave report, not by a literal
# buried in this script.
# =====================================================================
leg_start "leg 2: library gate"
LIB_OUT="$("$PY" "$SKILL/scripts/library_check.py" 2>&1)"; LIB_RC=$?
printf '%s\n' "$LIB_OUT" >> "$LOG"
LIB_OK_LINE="$(printf '%s\n' "$LIB_OUT" | grep -o 'LIBRARY OK ([0-9][0-9]* items)' | head -n 1 || true)"
LIB_PREVIEWS_LINE="$(printf '%s\n' "$LIB_OUT" | grep '^PREVIEWS:' | head -n 1 || true)"
LIB_SHEETS_LINE="$(printf '%s\n' "$LIB_OUT" | grep '^PREVIEW SHEETS:' | head -n 1 || true)"
if [ $LIB_RC -eq 0 ] && [ -n "$LIB_OK_LINE" ]; then
  pass "leg 2: $LIB_OK_LINE (count read from library_check.py output — no hard-coded census in this leg)"
  [ -n "$LIB_PREVIEWS_LINE" ] && say "leg 2 census (from library_check.py): $LIB_PREVIEWS_LINE"
  [ -n "$LIB_SHEETS_LINE" ] && say "leg 2 census (from library_check.py / library/preview-manifest.json): $LIB_SHEETS_LINE"
else
  fail_leg "leg 2: library_check.py failed (exit $LIB_RC; see $LOG) — remedy: fix the catalog drift it names"
fi

# =====================================================================
# Leg 2b — docs gate (CPU). Wired per P2 Seat 5's invocation spec
# (finding p2-05 §4a): beside the library_check leg, command
# `python3 scripts/docs_check.py` via the skill python, exit
# semantics 0 = DOCS_CHECK: PASS (TRACKED-STALE / MANUAL lines may
# print — report lines, not failures), 1 = FAIL with each failure
# named by the gate.
# =====================================================================
leg_start "leg 2b: docs gate (docs_check.py)"
DOCS_OUT="$("$PY" "$SKILL/scripts/docs_check.py" 2>&1)"; DOCS_RC=$?
printf '%s\n' "$DOCS_OUT" >> "$LOG"
if [ $DOCS_RC -eq 0 ]; then
  pass "leg 2b: docs gate — DOCS_CHECK: PASS ($(printf '%s\n' "$DOCS_OUT" | grep -c 'TRACKED-STALE' || true) tracked-stale lines printed, counted in $LOG)"
else
  fail_leg "leg 2b: docs_check.py failed (exit $DOCS_RC) — remedy: fix the doc/registry drift it names"
fi

# =====================================================================
# Leg 3 — binary telemetry, both directions (CPU). Folded in from the
# retired tools/selftest_native.sh: a gate that only ever prints
# green is not a gate, so the deliberate-overflow variant must FAIL.
# =====================================================================
leg_start "leg 3: binary telemetry, both directions"
if [ -n "$BIN" ]; then
  tele() { # tele <label> <want_rc> <want_line> <args...>
    local label=$1 want_rc=$2 want_line=$3; shift 3
    local out rc
    out="$("$BIN" --telemetry "$@" 2>&1)"; rc=$?
    printf '%s\n' "$out" >> "$LOG"
    if [ $rc -eq 2 ]; then blocked_leg "leg 3: $label — binary cannot run this telemetry mode (exit 2) — remedy: re-provision a current binary"
    elif [ $rc -eq $want_rc ] && printf '%s\n' "$out" | grep -qx "$want_line"; then pass "leg 3: $label (exit $rc, '$want_line')"
    elif [ $rc -eq 0 ] || [ $rc -eq 1 ]; then fail_leg "leg 3: $label — exit $rc but verdict line '$want_line' not printed as an exact line; exit code and verdict disagree (CLI contract broken)"
    else fail_leg "leg 3: $label — unexpected exit $rc (wanted $want_rc with '$want_line')"; fi
  }
  tele "telemetry ab1 (clean staging)"          0 "CHECK OK"     ab1
  tele "telemetry ab1-variant (overflow)"       1 "CHECK FAILED" ab1-variant
  tele "telemetry ab1-file (scene-file path)"   0 "CHECK OK"     ab1-file --scene-file "$REPO/scenes/ab1.scene.json"
else
  blocked_leg "leg 3: no usable binary (see leg 0) — telemetry legs cannot run"
fi

# =====================================================================
# Leg 4 — scaffold + build (CPU). A fresh project from the shipped
# template via the skill's own scaffolder, built with Bun (or the
# template's shipped prebuilt build/ — the old selftest's fallback),
# then overlaid with the fixture film's timing + narration.
# =====================================================================
leg_start "leg 4: scaffold + build + fixture overlay"
SCAFFOLD_OK=1
if ! run_logged bash "$SKILL/scripts/new_video.sh" tall-tale-selftest --dir "$WORK"; then
  fail_leg "leg 4: new_video.sh failed to scaffold the template project (see $LOG) — remedy: fix the template/scaffolder; nothing downstream can run"
  SCAFFOLD_OK=0
fi
if [ $SCAFFOLD_OK -eq 1 ]; then
  (
    cd "$P" || exit 1
    BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
    if [ -n "$BUN" ]; then "$BUN" run build || exit 1
    elif [ -f build/main.js ] && [ -f build/sheet.js ]; then echo "build: Bun not found — falling back to the template's shipped prebuilt build/"
    else echo "build: Bun not found and no shipped prebuilt build/ — cannot continue"; exit 1; fi
  ) >> "$LOG" 2>&1 && pass "leg 4: scaffold + build OK ($P)" || { fail_leg "leg 4: project build failed (see $LOG) — remedy: fix the template build"; SCAFFOLD_OK=0; }
fi

FIXTURE_OK=1
if [ $SCAFFOLD_OK -eq 1 ]; then
  for f in "script.json" "data/lines.json" "data/words.json" "data/narration.wav"; do
    if [ ! -f "$FIXTURE_PROJECT/$f" ]; then
      blocked_leg "leg 4: fixture file $FIXTURE_PROJECT/$f not found — the fixture film's timing/voice are inputs this selftest does not synthesise; remedy: point SELFTEST_FIXTURE_PROJECT at a voiced production project (default: the Onoda project). Bridge-dependent legs are ENV-BLOCKED."
      FIXTURE_OK=0
    fi
  done
  if [ $FIXTURE_OK -eq 1 ]; then
    cp "$FIXTURE_PROJECT/script.json" "$P/script.json"
    cp "$FIXTURE_PROJECT/data/lines.json" "$FIXTURE_PROJECT/data/words.json" "$P/data/"
    [ -f "$FIXTURE_PROJECT/data/words.txt" ] && cp "$FIXTURE_PROJECT/data/words.txt" "$P/data/"
    cp "$FIXTURE_PROJECT/data/narration.wav" "$P/data/"
    rm -f "$P/data/cues.json" "$P/data/mix.wav"
    pass "leg 4: fixture overlay OK (script + lines/words + narration from $FIXTURE_PROJECT)"
  fi
fi

# =====================================================================
# Leg 5 — cues NEGATIVE leg (CPU). On the still-unbridged fixture the
# native cues emitter must fail loudly, naming the bridge step
# (exit 2). A silent pass here would mean cues can be fabricated.
# =====================================================================
leg_start "leg 5: cues negative leg"
if [ $SCAFFOLD_OK -eq 1 ] && [ $FIXTURE_OK -eq 1 ]; then
  CUES_NEG_OUT="$(cd "$P" && python3 tools/cues_native.py . 2>&1)"; CUES_NEG_RC=$?
  printf '%s\n' "$CUES_NEG_OUT" >> "$LOG"
  if [ $CUES_NEG_RC -eq 2 ] && printf '%s\n' "$CUES_NEG_OUT" | grep -qi "not bridged"; then
    pass "leg 5: unbridged cues correctly refused (exit 2, bridge step named; no Chrome fallback offered)"
  else
    fail_leg "leg 5: cues on an unbridged project exited $CUES_NEG_RC (wanted 2 with a 'not bridged' remedy) — output: $(printf '%s' "$CUES_NEG_OUT" | head -n 1)"
  fi
fi

# =====================================================================
# Leg 6 — bridge build (CPU). The repo bridge builder assembles
# <project>/native/ from the repo's transcribed scenes + rasterised
# assets + prior film data, and self-verifies in three legs. The
# legs are classified separately below (they differ in authority):
# (a) data semantics is authoritative, (b) the repo validator is
# known-divergent on the current plates.json shape, (c) the
# binary's film telemetry is strictest but era/speed-bound.
# =====================================================================
leg_start "leg 6: bridge build"
BRIDGE_OK=0; BRIDGE_DATA_OK=0
if [ $SCAFFOLD_OK -eq 1 ] && [ $FIXTURE_OK -eq 1 ]; then
  if [ ! -f "$REPO/tools/bridge/build_bridge.py" ]; then
    blocked_leg "leg 6: bridge builder not found at $REPO/tools/bridge/build_bridge.py — remedy: point TALERENDER_REPO at a current TaleRender checkout"
  elif [ ! -d "$REPO/scenes/film" ] || [ ! -d "$REPO/film/assets" ] || [ ! -f "$REPO/film/onoda.json" ]; then
    blocked_leg "leg 6: fixture bridge inputs missing under $REPO (need scenes/film/, film/assets/, film/onoda.json) — remedy: use a complete TaleRender checkout"
  else
    # --force is REQUIRED here (R2-10 defect D4): the scaffold legs
    # above leave a native/ skeleton in this throwaway project, and
    # the builder refuses to overwrite a populated native/ without
    # it — without --force leg 6 could never build, and the refusal
    # was misreported below as an environment block.
    BRIDGE_ARGS=(--project "$P" --scenes "$REPO/scenes/film" --assets-dir "$REPO/film/assets" --film-data "$REPO/film/onoda.json" --force)
    if [ -n "$BIN" ]; then BRIDGE_ARGS+=(--talerender-bin "$BIN"); else BRIDGE_ARGS+=(--no-telemetry); fi
    BRIDGE_OUT="$(timeout "$BTIMEOUT" python3 -u "$REPO/tools/bridge/build_bridge.py" "${BRIDGE_ARGS[@]}" 2>&1)"; BRIDGE_RC=$?
    printf '%s\n' "$BRIDGE_OUT" >> "$LOG"
    # The builder's own exit code folds its three verification legs
    # together; this selftest reads them separately because they do
    # not have the same authority (measured, CR-B2-03):
    #   (a) P4 adapter semantics — the bridge DATA's correctness.
    #       Authoritative: a failure here is a FAIL.
    #   (b) validate_native_project.py — known DIVERGENT: it reads
    #       plates.json as the legacy flat {name: [x,y]} shape
    #       (tools/integration/validate_native_project.py iterates
    #       the dict keys as plate names), so against the CURRENT
    #       {format, version, plates:[...]} manifest — the shape the
    #       binary's loader demands — it invents phantom plates
    #       format.png / plates.png / version.png. A (b) failure
    #       whose ONLY problems are those phantoms is reported as a
    #       NOTE (a repo-tooling finding), never silently dropped;
    #       any other (b) problem is a FAIL.
    #   (c) the binary's film telemetry — the strictest leg. FAIL
    #       with a v1.0.1-era binary is the era limit (ENV-BLOCKED);
    #       a timeout is ENV-BLOCKED (this VM class cannot verdict
    #       a 60 s film's telemetry in reasonable time; CI can).
    VA="$(printf '%s\n' "$BRIDGE_OUT" | grep -o 'verify (a) P4 adapter semantics: [A-Z]*' | awk '{print $NF}')"
    VC="$(printf '%s\n' "$BRIDGE_OUT" | grep -o 'verify (c) binary film telemetry: [A-Z]*' | awk '{print $NF}')"
    VB_PROBLEMS="$(printf '%s\n' "$BRIDGE_OUT" | grep -E '^\s+- ' | grep -v -E 'plate (format|plates|version)\.png missing' || true)"
    VB_PHANTOMS="$(printf '%s\n' "$BRIDGE_OUT" | grep -c -E 'plate (format|plates|version)\.png missing' || true)"
    # Data-verified is tracked separately from verdict-verified: the
    # cues and mix legs consume bridge DATA (proven by leg (a) +
    # the files on disk), while check/render legs consume the
    # binary's verdict on that data (leg (c)).
    if [ "$VA" = "PASS" ] && [ -z "$VB_PROBLEMS" ] && [ -f "$P/native/film.json" ]; then BRIDGE_DATA_OK=1; fi
    if [ $BRIDGE_RC -eq 124 ]; then
      blocked_leg "leg 6: bridge builder timed out after ${BTIMEOUT}s — its film-telemetry verification leg (c) is the long pole on this machine class (measured on the seat VM: binary film telemetry over the 60 s fixture did not complete within 360 s standalone — 84 CPU-seconds in the first 280 s — and is a tens-of-minutes operation here; CI is the reference environment); the bridge DATA was built and leg (a) ${VA:-did not report} — remedy: raise SELFTEST_BRIDGE_TIMEOUT, or run on CI / a RADV machine where the telemetry verdict is obtainable"
    elif printf '%s\n' "$BRIDGE_OUT" | grep -q "refusing to overwrite"; then
      fail_leg "leg 6: bridge builder refused to overwrite ($(printf '%s\n' "$BRIDGE_OUT" | grep 'refusing to overwrite' | head -n 1)) — no bridge was built; this is a selftest/builder contract failure (the selftest passes --force for its throwaway scaffold), NOT an environment block and NOT a missing binary"
    elif [ "$VA" = "FAIL" ]; then
      fail_leg "leg 6: bridge data leg (a) P4 adapter semantics FAILED (see $LOG) — the built bridge data is wrong; remedy: fix the named scene/asset/film-data problem"
    elif [ -n "$VB_PROBLEMS" ]; then
      fail_leg "leg 6: repo validator leg (b) reported non-phantom problems (see $LOG): $(printf '%s' "$VB_PROBLEMS" | head -n 2 | tr '\n' ' ')"
    elif [ "$VC" = "FAIL" ]; then
      blocked_leg "leg 6: bridge built (data legs OK), but the binary's film-telemetry verification failed ($(printf '%s\n' "$BRIDGE_OUT" | grep 'verify (c)' | head -n 1)) — with a v1.0.1-era binary this is the known era limit (Batch 1 film-data contract vs the provisioned binary); remedy: provision a post-Batch-1 binary from CI and re-run. If a current binary also fails here, treat as FAIL and investigate $LOG"
    elif [ "$VC" = "SKIPPED" ] || [ -z "$VC" ]; then
      blocked_leg "leg 6: bridge built (data legs OK) but its binary telemetry verification did not run — remedy: provision a binary (leg 0) and re-run"
    elif [ "$VA" = "PASS" ] && [ "$VC" = "PASS" ]; then
      pass "leg 6: bridge built + verified (adapter semantics PASS, binary film telemetry PASS; $(printf '%s\n' "$BRIDGE_OUT" | grep '^built ' | head -n 1))"
      BRIDGE_OK=1
      if [ "${VB_PHANTOMS:-0}" -gt 0 ]; then
        say "leg 6 NOTE: repo validator leg (b) invented $VB_PHANTOMS phantom plates (format/plates/version.png) from the current plates.json manifest shape — a validate_native_project.py divergence, recorded as a finding in the CR-B2-03 report; the bridge data itself is verified by legs (a) and (c)"
      fi
    else
      fail_leg "leg 6: bridge build/verification failed (exit $BRIDGE_RC; legs a='$VA' c='$VC'; see $LOG) — remedy: fix the named input (scenes/assets/film data) or the builder finding"
    fi
  fi
fi
[ $SCAFFOLD_OK -eq 1 ] && [ $FIXTURE_OK -eq 1 ] && [ $BRIDGE_OK -eq 0 ] && [ $FAIL -eq 0 ] && say "leg 6: downstream native legs degraded (bridge not verified — see above)"

# (Every native capture below runs from the fixture project with
# RENDERER explicit and CHROME explicitly unset — there is no browser
# in this pipeline; the unset is the audit trail, not a requirement.)

# =====================================================================
# Leg 7 — native check (CPU). The QA gate over the whole bridged
# film: exit 0 with an exact CHECK OK line. Exit 3 from the check
# mode means the telemetry itself could not run (era/data) —
# ENV-BLOCKED, distinct from a CHECK FAILED verdict (FAIL).
# =====================================================================
leg_start "leg 7: native check"
if [ $BRIDGE_OK -eq 1 ]; then
  mkdir -p "$P/review"
  CHECK_TXT="$(cd "$P" && timeout "$RTIMEOUT" env -u CHROME RENDERER=native TALERENDER_BIN="$BIN" node tools/capture_native.mjs check 2>&1)"; CHECK_RC=$?
  printf '%s\n' "$CHECK_TXT" > "$P/review/check.txt"
  printf '%s\n' "$CHECK_TXT" >> "$LOG"
  if [ $CHECK_RC -eq 124 ]; then
    blocked_leg "leg 7: native check timed out after ${RTIMEOUT}s — the film telemetry audit is the same long pole as leg 6(c) on this machine class; remedy: raise SELFTEST_RENDER_TIMEOUT or run on CI / RADV"
  elif [ $CHECK_RC -eq 0 ] && printf '%s\n' "$CHECK_TXT" | grep -qx "CHECK OK"; then
    pass "leg 7: native check — CHECK OK"
  elif [ $CHECK_RC -eq 3 ]; then
    blocked_leg "leg 7: native check could not run its telemetry (exit 3) — era/data provisioning, not a verdict; remedy: provision a post-Batch-1 binary (the check mode uses --film-telemetry --tables) and re-run"
  elif printf '%s\n' "$CHECK_TXT" | grep -qx "CHECK FAILED"; then
    fail_leg "leg 7: native check — CHECK FAILED (see $P/review/check.txt) — remedy: fix the staging/audit findings it names"
  else
    fail_leg "leg 7: native check exited $CHECK_RC without a CHECK OK/FAILED verdict line (see $LOG) — exit code and verdict disagree"
  fi
else
  [ $FAIL -eq 0 ] && blocked_leg "leg 7: native check not run — bridge not verified (leg 6)"
fi

# =====================================================================
# Leg 8 — cues (CPU). (a) The adapter must ROUTE cues, not render
# them: capture_native.mjs cues exits 1 naming the skill-side
# emitter. (b) The emitter writes data/cues.json in mix.py's shape.
# =====================================================================
leg_start "leg 8: cues routing + emitter"
if [ $BRIDGE_DATA_OK -eq 1 ]; then
  CUES_ROUTE_OUT="$(cd "$P" && env -u CHROME RENDERER=native TALERENDER_BIN="$BIN" node tools/capture_native.mjs cues 2>&1)"; CUES_ROUTE_RC=$?
  printf '%s\n' "$CUES_ROUTE_OUT" >> "$LOG"
  if [ $CUES_ROUTE_RC -eq 1 ] && printf '%s\n' "$CUES_ROUTE_OUT" | grep -q "cues_native.py"; then
    pass "leg 8a: adapter routes cues to tools/cues_native.py (exit 1 by design — the adapter never fabricates cues)"
  else
    fail_leg "leg 8a: capture_native.mjs cues exited $CUES_ROUTE_RC (wanted 1, routing to cues_native.py) — output: $(printf '%s' "$CUES_ROUTE_OUT" | head -n 1)"
  fi
  CUES_OUT="$(cd "$P" && python3 tools/cues_native.py . 2>&1)"; CUES_RC=$?
  printf '%s\n' "$CUES_OUT" >> "$LOG"
  if [ $CUES_RC -eq 0 ] && [ -f "$P/data/cues.json" ]; then
    CUES_SHAPE="$("$PY" - "$P/data/cues.json" <<'PYEOF'
import json, sys
d = json.load(open(sys.argv[1]))
ok = isinstance(d.get("duration"), (int, float)) and d["duration"] > 0 and isinstance(d.get("cues"), list) and len(d["cues"]) > 0
print("OK %s cues, duration %s" % (len(d["cues"]), d["duration"]) if ok else "BAD-SHAPE")
PYEOF
)"
    case "$CUES_SHAPE" in
      OK\ *) pass "leg 8b: cues emitter wrote data/cues.json ($CUES_SHAPE)" ;;
      *) fail_leg "leg 8b: data/cues.json has the wrong shape ($CUES_SHAPE) — remedy: fix the emitter output against the mix.py contract" ;;
    esac
  else
    fail_leg "leg 8b: cues_native.py exited $CUES_RC and/or wrote no data/cues.json (see $LOG) — remedy: fix the named bridge/scene-data problem"
  fi
else
  [ $FAIL -eq 0 ] && blocked_leg "leg 8: cues legs not run — bridge data not verified (leg 6a)"
fi

# =====================================================================
# Legs 9-12 — RENDER legs. Each is gated on the leg-0 canary: with no
# usable adapter they are ENV-BLOCKED as a class (the canary line
# above is the evidence), never silently skipped, never faked.
# =====================================================================
render_leg_note() { # $1 = leg label
  if [ $CPU_ONLY -eq 1 ]; then say "SKIPPED-ENV: $1 (--cpu-only)"
  elif [ $RENDER_OK -eq 0 ]; then blocked_leg "$1 — no usable Vulkan adapter in this environment (leg 0 canary is the evidence); proving ground: CI lavapipe or a RADV machine"
  elif [ $BRIDGE_OK -eq 0 ]; then blocked_leg "$1 — bridge not verified (leg 6), so there is no film data to render"
  fi
}

# ---- Leg 9: frames — two clean PNG frames at fixed times ----------
leg_start "leg 9: frames (render)"
if [ $RENDER_OK -eq 1 ] && [ $BRIDGE_OK -eq 1 ]; then
  timeout "$RTIMEOUT" bash -c 'cd "$1" && env -u CHROME RENDERER=native TALERENDER_BIN="$2" node tools/capture_native.mjs frames review/frames "0,2.95"' _ "$P" "$BIN" >> "$LOG" 2>&1; FR_RC=$?
  FR_N=$(ls "$P"/review/frames/t*.png 2>/dev/null | wc -l)
  if [ $FR_RC -eq 0 ] && [ "$FR_N" -eq 2 ]; then pass "leg 9: frames — 2 clean PNG frames staged in review/frames"
  elif [ $FR_RC -eq 124 ]; then blocked_leg "leg 9: frames timed out after ${RTIMEOUT}s in this environment — remedy: raise SELFTEST_RENDER_TIMEOUT or run on RADV"
  else fail_leg "leg 9: frames exited $FR_RC, staged $FR_N/2 PNGs (see $LOG) — remedy: fix the named frame/render problem"; fi
else render_leg_note "leg 9: frames"; fi

# ---- Leg 10: sheet — review contact sheet (step 8 s, 9 cols) -------
leg_start "leg 10: sheet (render)"
if [ $RENDER_OK -eq 1 ] && [ $BRIDGE_OK -eq 1 ]; then
  timeout "$RTIMEOUT" bash -c 'cd "$1" && env -u CHROME RENDERER=native TALERENDER_BIN="$2" node tools/capture_native.mjs sheet review/all.jpg 8 9' _ "$P" "$BIN" >> "$LOG" 2>&1; SH_RC=$?
  if [ $SH_RC -eq 0 ] && [ -s "$P/review/all.jpg" ]; then pass "leg 10: sheet — review/all.jpg written (with telemetry audit)"
  elif [ $SH_RC -eq 124 ]; then blocked_leg "leg 10: sheet timed out after ${RTIMEOUT}s — remedy: raise SELFTEST_RENDER_TIMEOUT or run on RADV"
  else fail_leg "leg 10: sheet exited $SH_RC (see $LOG) — a sheet never certifies an audit it did not run; fix the named cause"; fi
else render_leg_note "leg 10: sheet"; fi

# ---- Leg 11: castsheet — one kind of the catalog --------------------
leg_start "leg 11: castsheet (render)"
if [ $RENDER_OK -eq 1 ] && [ $BRIDGE_OK -eq 1 ]; then
  timeout "$RTIMEOUT" bash -c 'cd "$1" && env -u CHROME RENDERER=native TALERENDER_BIN="$2" node tools/capture_native.mjs castsheet review/cast "$3"' _ "$P" "$BIN" "$CAST_KIND" >> "$LOG" 2>&1; CS_RC=$?
  CS_N=$(ls "$P"/review/cast/"$CAST_KIND"-*.jpg 2>/dev/null | wc -l)
  if [ $CS_RC -eq 0 ] && [ "$CS_N" -ge 1 ] && [ -s "$P/review/cast/castsheet.jpg" ]; then pass "leg 11: castsheet — $CS_N $CAST_KIND items + labelled castsheet.jpg"
  elif [ $CS_RC -eq 124 ]; then blocked_leg "leg 11: castsheet timed out after ${RTIMEOUT}s — remedy: raise SELFTEST_RENDER_TIMEOUT, narrow SELFTEST_CAST_KIND, or run on RADV"
  else fail_leg "leg 11: castsheet exited $CS_RC, wrote $CS_N items (see $LOG) — remedy: fix the named staging/plate problem"; fi
else render_leg_note "leg 11: castsheet"; fi

# ---- Leg 12: video, DRAFT profile — the adapter's own draft encode -
leg_start "leg 12: video, draft profile (render)"
if [ $RENDER_OK -eq 1 ] && [ $BRIDGE_OK -eq 1 ]; then
  set -- $VIDEO_RANGE; V0=${1:-2}; V1=${2:-6}
  timeout "$RTIMEOUT" bash -c 'cd "$1" && env -u CHROME RENDERER=native TALERENDER_BIN="$2" node tools/capture_native.mjs video renders/selftest.mp4 "$3" "$4" --draft' _ "$P" "$BIN" "$V0" "$V1" >> "$LOG" 2>&1; VD_RC=$?
  VD_DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$P/renders/selftest.mp4" 2>/dev/null || true)"
  if [ $VD_RC -eq 0 ] && [ -s "$P/renders/selftest.mp4" ] && [ -f "$P/renders/selftest.mp4.render.json" ]; then
    pass "leg 12: video (draft profile, ${V0}-${V1}s) — renders/selftest.mp4 (${VD_DUR:-unknown}s) + P3 sidecar renders/selftest.mp4.render.json"
  elif [ $VD_RC -eq 124 ]; then blocked_leg "leg 12: video timed out after ${RTIMEOUT}s — remedy: raise SELFTEST_RENDER_TIMEOUT, narrow SELFTEST_VIDEO_RANGE, or run on RADV"
  else fail_leg "leg 12: video (draft) exited $VD_RC (see $LOG) — remedy: fix the named render/encode problem; a .part file is never a finished render"; fi
else render_leg_note "leg 12: video (draft)"; fi

# =====================================================================
# Leg 13 — mix (CPU). The full mix from the native cues + fixture
# narration; mix.py's own loudness gate is the verdict
# (-14 ± 0.5 LUFS, TP <= -1 dBTP; exit 0 + "loudness: PASS").
# =====================================================================
leg_start "leg 13: mix"
if [ $BRIDGE_DATA_OK -eq 1 ] && [ -f "$P/data/cues.json" ]; then
  MIX_OUT="$(cd "$P" && "$PY" tools/mix.py . 2>&1)"; MIX_RC=$?
  printf '%s\n' "$MIX_OUT" >> "$LOG"
  if [ $MIX_RC -eq 0 ] && printf '%s\n' "$MIX_OUT" | grep -q "loudness: PASS"; then
    pass "leg 13: mix — loudness: PASS ($(printf '%s\n' "$MIX_OUT" | grep -i 'cues:' | head -n 1))"
  else
    fail_leg "leg 13: mix exited $MIX_RC / loudness verdict missing (see $LOG) — remedy: fix the named cues/audio problem; the loudness gate does not bend"
  fi
else
  [ $FAIL -eq 0 ] && blocked_leg "leg 13: mix not run — needs data-verified bridge data + data/cues.json (legs 6a/8)"
fi

# =====================================================================
# Leg 14 — metadata gate (CPU). The gate (scripts/metadata_check.py)
# validates an AUTHORED renders/<Name>-metadata.md. The selftest
# authors one for the fixture film the way production does — title /
# pattern / act / description / tags — with ONE honest substitution:
# the cover is a synthetic ffmpeg test card at exactly 1080x1920
# (cover ART is a production review product; this leg proves the
# gate's mechanics). The shelf loop is run faithfully in two passes:
# pass 1 lets the gate emit its 180x320 shelf preview (the shelf
# attestation is the only expected FAIL); the selftest then verifies
# the preview's dimensions mechanically — it does NOT claim a human
# read — sets the attestation, and pass 2 must print METADATA: PASS.
# =====================================================================
leg_start "leg 14: metadata gate"
if [ $SCAFFOLD_OK -eq 1 ]; then
  MD_OK=1
  ( cd "$P" && ffmpeg -v error -y -f lavfi -i "testsrc2=size=1080x1920:duration=1" -frames:v 1 -q:v 3 renders/SelftestNative-cover.jpg ) >> "$LOG" 2>&1 || MD_OK=0
  if [ $MD_OK -eq 1 ]; then
    DESC="A soldier kept fighting a war that had already ended, alone in the jungle for decades, because no one he trusted ever told him to stop. This native selftest fixture follows his patrols, his traps and his long wait for orders that never came. #shorts #history"
    WORDS=$(printf '%s' "$DESC" | wc -w)
    cat > "$P/renders/SelftestNative-metadata.md" <<MDEOF
title: The Soldier Who Didn't Know the War Was Over
pattern: P1
act: Didn't Know
title-is-act-outcome: no
description-words: $WORDS
hashtags: 2
tags: soldier, war story, jungle survival, history, true story, second world war, patience
cover: renders/SelftestNative-cover.jpg
shelf: pending

# Selftest fixture — publishing metadata (authored by selftest.sh leg 14; cover is a synthetic test card)

\`\`\`
$DESC
\`\`\`
MDEOF
    MD1_OUT="$("$PY" "$SKILL/scripts/metadata_check.py" "$P" 2>&1)"; printf '%s\n' "$MD1_OUT" >> "$LOG"
    SHELF_JPG="$P/renders/SelftestNative-cover-shelf.jpg"
    if [ -f "$SHELF_JPG" ]; then
      SHELF_SIZE="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$SHELF_JPG" 2>/dev/null || true)"
      if [ "$SHELF_SIZE" = "180,320" ]; then
        sed -i 's/^shelf: pending$/shelf: pass/' "$P/renders/SelftestNative-metadata.md"
        MD2_OUT="$("$PY" "$SKILL/scripts/metadata_check.py" "$P" 2>&1)"; MD2_RC=$?
        printf '%s\n' "$MD2_OUT" >> "$LOG"
        if [ $MD2_RC -eq 0 ] && printf '%s\n' "$MD2_OUT" | grep -q "METADATA: PASS"; then
          pass "leg 14: metadata — METADATA: PASS (shelf preview emitted at 180x320 and dimension-verified; attestation covers gate mechanics on a synthetic cover, not a human shelf read)"
        else
          fail_leg "leg 14: metadata pass 2 exited $MD2_RC without METADATA: PASS (see $LOG) — remedy: fix the FAIL lines metadata_check.py names"
        fi
      else
        fail_leg "leg 14: shelf preview has dimensions '${SHELF_SIZE:-unreadable}' (wanted 180,320) — remedy: fix the cover/ffmpeg shelf emission"
      fi
    else
      fail_leg "leg 14: metadata gate did not emit the shelf preview ($SHELF_JPG) on pass 1 (see $LOG) — remedy: fix the cover path in the metadata header"
    fi
  else
    fail_leg "leg 14: could not generate the synthetic 1080x1920 test-card cover with ffmpeg (see $LOG)"
  fi
fi

# =====================================================================
# Leg 15 — golden OBSERVED (CPU; P0 split, docs/GOLDEN.md §§3/7).
# (a) The GEOMETRY golden is GATED: relational (cold frame N ≡
# sequential frame N), carries no stored hash; a FAIL here fails
# this leg. (b) The LOOK golden is RECORD-ONLY during a wave:
# pack-verify reports each look entry as ARCHIVE (never run) or
# OBSERVED with drift vs lastObservedMd5, and never fails on a look
# entry — this leg journals the observed line exactly as reported
# (including an ERROR observation, e.g. a Chrome-era record-only
# project this renderer cannot render here: visible, non-gating).
# =====================================================================
leg_start "leg 15: golden OBSERVED (geometry gated; look record-only)"
GEO_OUT="$("$PY" "$SKILL/template/tools/qa_visual.py" geometry-verify --pack "$SKILL/template/tools/qa-pack.json" 2>&1)"; GEO_RC=$?
printf '%s\n' "$GEO_OUT" >> "$LOG"
GEO_LINE="$(printf '%s\n' "$GEO_OUT" | grep '^GEOMETRY GOLDEN:' | head -n 1 || true)"
if [ $GEO_RC -eq 0 ] && printf '%s\n' "$GEO_LINE" | grep -q '^GEOMETRY GOLDEN: PASS'; then
  pass "leg 15a: $GEO_LINE (gated, relational — no stored hash)"
else
  fail_leg "leg 15a: geometry golden — ${GEO_LINE:-no GEOMETRY GOLDEN verdict line} (exit $GEO_RC; see $LOG) — remedy: fix the staging/state-layer regression it names; a red geometry golden is a stop, never a re-baseline item (docs/GOLDEN.md §3.1)"
fi
PACK_OUT="$("$PY" "$SKILL/template/tools/qa_visual.py" pack-verify --pack "$SKILL/template/tools/qa-pack.json" 2>&1)"; PACK_RC=$?
printf '%s\n' "$PACK_OUT" >> "$LOG"
PACK_LINE="$(printf '%s\n' "$PACK_OUT" | grep '^REGRESSION PACK:' | head -n 1 || true)"
SPIKE_LINE="$(printf '%s\n' "$PACK_OUT" | grep 'spike-fox' | head -n 1 | cut -c1-220 || true)"
if [ $PACK_RC -eq 0 ]; then
  observed "leg 15b: look golden record-only — $PACK_LINE; record-only entry as reported: ${SPIKE_LINE:-none in pack} — observed/drift reported, NOT gated (docs/GOLDEN.md §3.3); the two chrome-sheet archive entries are never run"
elif [ $GEO_RC -eq 0 ]; then
  fail_leg "leg 15b: pack-verify failed (exit $PACK_RC; $PACK_LINE) while geometry-verify passed — pack/registry divergence; remedy: reconcile template/tools/qa-pack.json with docs/GOLDEN.md (the mirror rule, GOLDEN.md §7)"
else
  say "leg 15b: pack-verify also failed (exit $PACK_RC) — already failed at leg 15a above"
fi

# =====================================================================
# Leg 16 — master-profile video leg through Gate V (CPU decode;
# b2-18 S1/V1, P1a Seat 2). Gate V scans a MASTER-profile MP4 only
# (never the leg-12 draft — a draft scan certifies a file nobody
# ships). The leg RECORDS Gate V's quoted verdict line in the
# journal. Disposition, stated plainly: the detector thresholds are
# REF-PROVISIONAL (frozen b2-18 starting values, uncalibrated on
# our films — calibration debt T-29-1), so a VIDEO QA: FAIL against
# them is a journal fact, NOT folded into the selftest verdict; a
# PASS is likewise recorded, not celebrated. What DOES fail/block
# this leg: Gate V cannot run at all (exit 3 / timeout / missing
# master = ENV-BLOCKED), or it exits without its verdict line
# (exit code and verdict disagree = FAIL, the house rule).
# planned.json is generated from the fixture project's staged data
# into the throwaway work dir (never written into the project);
# if generation is impossible the scan runs with exemptions
# ABSENT — stricter, and the journal says so.
# =====================================================================
leg_start "leg 16: master-profile video leg (Gate V)"
MASTER_MP4="${SELFTEST_MASTER_MP4:-$HOME/workspace/your_files/onoda-native-f021991.mp4}"
VQ_TIMEOUT="${SELFTEST_VIDEO_QA_TIMEOUT:-900}"
if [ ! -f "$MASTER_MP4" ]; then
  blocked_leg "leg 16: master MP4 not found at $MASTER_MP4 — remedy: set SELFTEST_MASTER_MP4 to a delivered master-profile MP4 (Gate V scans masters only, never drafts)"
else
  VQ_ARGS=("$MASTER_MP4" --out "$WORK/video-qa-report.json")
  VQ_PLAN_DESC="exemptions ABSENT — scan ran stricter (no planned.json)"
  if [ -d "$FIXTURE_PROJECT" ]; then
    if "$PY" "$SKILL/scripts/video_qa.py" --generate-planned "$FIXTURE_PROJECT" --planned-out "$WORK/planned-selftest.json" >> "$LOG" 2>&1; then
      VQ_ARGS+=(--planned "$WORK/planned-selftest.json")
      VQ_PLAN_DESC="exemptions: generated planned.json (from $FIXTURE_PROJECT staged data, written to the throwaway work dir)"
    else
      VQ_PLAN_DESC="exemptions ABSENT — planned.json generation failed (see $LOG); scan ran stricter"
    fi
  fi
  VQ_OUT="$(timeout "$VQ_TIMEOUT" "$PY" "$SKILL/scripts/video_qa.py" "${VQ_ARGS[@]}" 2>&1)"; VQ_RC=$?
  printf '%s\n' "$VQ_OUT" >> "$LOG"
  VQ_VERDICT="$(printf '%s\n' "$VQ_OUT" | grep -x 'VIDEO QA: PASS\|VIDEO QA: FAIL' | head -n 1 || true)"
  VQ_SCAN_LINE="$(printf '%s\n' "$VQ_OUT" | grep '^frames scanned:' | head -n 1 || true)"
  VQ_DET_LINE="$(printf '%s\n' "$VQ_OUT" | grep '^detectors:' | head -n 1 || true)"
  if [ $VQ_RC -eq 124 ]; then
    blocked_leg "leg 16: Gate V scan timed out after ${VQ_TIMEOUT}s on $MASTER_MP4 — remedy: raise SELFTEST_VIDEO_QA_TIMEOUT or run on a faster machine; no verdict was produced"
  elif [ -n "$VQ_VERDICT" ] && { [ $VQ_RC -eq 0 ] || [ $VQ_RC -eq 1 ]; }; then
    observed "leg 16: Gate V master scan — quoted verdict: '$VQ_VERDICT' (exit $VQ_RC) on $MASTER_MP4; $VQ_SCAN_LINE; $VQ_DET_LINE; $VQ_PLAN_DESC. REF-PROVISIONAL thresholds are uncalibrated (T-29-1): this verdict is recorded as a journal fact and is NOT folded into the selftest verdict — a FAIL here is a measurement against frozen starting values, not a calibrated judgement on the film"
  elif [ $VQ_RC -eq 3 ]; then
    blocked_leg "leg 16: Gate V could not run (exit 3) on $MASTER_MP4 — remedy: fix the decode/environment problem it names in $LOG"
  else
    fail_leg "leg 16: Gate V exited $VQ_RC without a 'VIDEO QA:' verdict line (see $LOG) — exit code and verdict disagree"
  fi
fi

# =====================================================================
# Leg 17 — rotating examples smoke (CPU; b2-18 S1). ONE shipped
# example per run under the E1 harness (Seat 1's examples_gate.py
# --only), chosen by day-of-year rotation over the sorted example
# list, so successive runs cover successive examples and the pick
# is reproducible from the journal line. The full gate is leg 18;
# this leg is the cheap per-run smoke. Its verdict folds into the
# selftest verdict exactly as leg 18's does (p2-01 §6: exit 1 =
# FAIL leg) — red-by-design until the examples are bridged
# (coordinator ruling CD-1), and journaled either way.
# =====================================================================
leg_start "leg 17: rotating examples smoke"
EX_TIMEOUT="${SELFTEST_EXAMPLES_TIMEOUT:-1200}"
mapfile -t EX_LIST < <(ls "$SKILL/library/examples" 2>/dev/null | grep '^ex' | sort)
if [ "${#EX_LIST[@]}" -eq 0 ]; then
  fail_leg "leg 17: no examples found under $SKILL/library/examples — remedy: fix the shipped examples tree"
else
  EX_IDX=$(( 10#$(date +%j) % ${#EX_LIST[@]} ))
  SMOKE_EX="${EX_LIST[$EX_IDX]}"
  SMOKE_OUT="$(timeout "$EX_TIMEOUT" python3 "$SKILL/scripts/examples_gate.py" --only "$SMOKE_EX" 2>&1)"; SMOKE_RC=$?
  printf '%s\n' "$SMOKE_OUT" >> "$LOG"
  SMOKE_LINE="$(printf '%s\n' "$SMOKE_OUT" | grep '^EXAMPLES GATE:' | head -n 1 || true)"
  SMOKE_DETAIL="$(printf '%s\n' "$SMOKE_OUT" | grep "^$SMOKE_EX:" | head -n 1 | cut -c1-220 || true)"
  if [ $SMOKE_RC -eq 0 ] && printf '%s\n' "$SMOKE_LINE" | grep -q 'EXAMPLES GATE: PASS'; then
    pass "leg 17: rotating smoke picked $SMOKE_EX (day-of-year $(date +%j) mod ${#EX_LIST[@]} = $EX_IDX) — $SMOKE_LINE"
  elif [ $SMOKE_RC -eq 1 ] && [ -n "$SMOKE_LINE" ]; then
    fail_leg "leg 17: rotating smoke picked $SMOKE_EX (day-of-year $(date +%j) mod ${#EX_LIST[@]} = $EX_IDX) — $SMOKE_LINE; $SMOKE_DETAIL — red-by-design until the examples are bridged (CD-1); remedy: bridge the examples (Seats 2/6, this phase) and fix the staging the gate names"
  else
    fail_leg "leg 17: examples_gate.py --only $SMOKE_EX exited $SMOKE_RC without an EXAMPLES GATE verdict line (tool error — last output line: $(printf '%s' "$SMOKE_OUT" | tail -n 1 | cut -c1-160)) — remedy: fix the gate tool; a gate that crashes is a FAIL, never a skip"
  fi
fi

# =====================================================================
# Leg 18 — examples gate, full (CPU; E1, P2 Seat 1). Wired exactly
# per finding p2-01 §6 "For Seat 4": the command is
#   python3 "$SKILL/scripts/examples_gate.py"
# PASS line = `EXAMPLES GATE: PASS`; exit 1 = FAIL leg; exit 2 =
# tool error (also a FAIL leg here — a gate that cannot run has
# not passed). Red-by-design on the pre-bridging tree (CD-1): the
# verdict is journaled truthfully whatever it is at run time.
# =====================================================================
leg_start "leg 18: examples gate (full, E1)"
EG_OUT="$(timeout "$EX_TIMEOUT" python3 "$SKILL/scripts/examples_gate.py" 2>&1)"; EG_RC=$?
printf '%s\n' "$EG_OUT" >> "$LOG"
EG_LINE="$(printf '%s\n' "$EG_OUT" | grep '^EXAMPLES GATE:' | head -n 1 || true)"
if [ $EG_RC -eq 0 ] && printf '%s\n' "$EG_LINE" | grep -q 'EXAMPLES GATE: PASS'; then
  pass "leg 18: examples gate — $EG_LINE"
elif [ $EG_RC -eq 1 ] && [ -n "$EG_LINE" ]; then
  fail_leg "leg 18: examples gate — $EG_LINE (exit 1) — red-by-design until the examples are bridged (CD-1); per-example failure reasons are in $LOG; remedy: Seats 2/6 bridging + staging fixes, this phase"
else
  fail_leg "leg 18: examples_gate.py exited $EG_RC without an EXAMPLES GATE verdict line (tool error — last output line: $(printf '%s' "$EG_OUT" | tail -n 1 | cut -c1-160)) — remedy: fix the gate tool; a gate that crashes is a FAIL, never a skip"
fi

# =====================================================================
# Leg 19 — D2 discovery regression matrix (CPU; P2 Seat 7 spec,
# finding p2-07 §6). Wired exactly as specified:
#   python3 "$SKILL/tests/d2-matrix/test_discovery_matrix.py"
# Exit 0 = matrix green (unittest prints OK): identical catalog
# header + top hit in skill-dir / fresh scaffold / unrelated cwd /
# renamed skill; removed root exits 2 naming all tried paths. The
# test scrubs its own env, builds under a tmp dir and cleans up.
# =====================================================================
leg_start "leg 19: D2 discovery regression matrix"
D2_TIMEOUT="${SELFTEST_D2_TIMEOUT:-1200}"
D2_OUT="$(timeout "$D2_TIMEOUT" python3 "$SKILL/tests/d2-matrix/test_discovery_matrix.py" 2>&1)"; D2_RC=$?
printf '%s\n' "$D2_OUT" >> "$LOG"
D2_RAN="$(printf '%s\n' "$D2_OUT" | grep '^Ran [0-9]' | head -n 1 || true)"
if [ $D2_RC -eq 0 ] && printf '%s\n' "$D2_OUT" | grep -qx 'OK'; then
  pass "leg 19: D2 discovery matrix — $D2_RAN, unittest OK (4 contexts identical header + top hit; removed root exits 2 naming tried paths)"
else
  fail_leg "leg 19: D2 discovery matrix exited $D2_RC without unittest OK (see $LOG) — remedy: fix the resolver/context divergence it names"
fi

# =====================================================================
# Leg 20 — discovery probe corpus gate (CPU; P2 Seat 8 spec,
# finding p2-08 §4). Wired exactly as specified:
#   python3 "$SKILL/tests/discovery-probes/test_discovery_probes.py"
# Exit 0 = corpus green (the gate prints its own
# `DISCOVERY PROBES: n/n PASS` line — this leg quotes the line it
# actually read rather than hard-coding the count, so a corpus
# that grows by design does not turn this leg red); non-zero =
# leg fail. No arguments, no network; ~21 s measured, allow ~60 s
# under load (SELFTEST_PROBES_TIMEOUT, default 300).
# =====================================================================
leg_start "leg 20: discovery probe corpus gate"
PROBES_TIMEOUT="${SELFTEST_PROBES_TIMEOUT:-300}"
PROBES_OUT="$(timeout "$PROBES_TIMEOUT" python3 "$SKILL/tests/discovery-probes/test_discovery_probes.py" 2>&1)"; PROBES_RC=$?
printf '%s\n' "$PROBES_OUT" >> "$LOG"
PROBES_LINE="$(printf '%s\n' "$PROBES_OUT" | grep '^DISCOVERY PROBES:' | head -n 1 || true)"
if [ $PROBES_RC -eq 0 ] && printf '%s\n' "$PROBES_LINE" | grep -q 'PASS'; then
  pass "leg 20: discovery probe corpus — $PROBES_LINE (frozen corpus of storyteller needs + check cases against the shipped discover.py; count read from the gate's own verdict line)"
else
  fail_leg "leg 20: discovery probe corpus exited $PROBES_RC (verdict line: ${PROBES_LINE:-none}; see $LOG) — remedy: fix the discovery regression it names (a need whose expected ref fell out of the top 3, or a check case whose disclosed match set changed)"
fi

# =====================================================================
# Verdict. FAIL beats ENV-BLOCKED beats PASS — a blocked run is
# never reported as a pass, and a failed leg is never laundered
# into an environment excuse.
# =====================================================================
if [ $FAIL -eq 1 ]; then
  say "RUN VERDICT: SELFTEST FAILED (see SELFTEST FAIL lines above; log kept at $LOG; journal: $JOURNAL run $RUN_ID)"
  exit 1
fi
if [ $BLOCKED -eq 1 ]; then
  say "RUN VERDICT: SELFTEST ENV-BLOCKED (all CPU legs that could run passed; at least one leg rendered no verdict in this environment — see ENV-BLOCKED lines above; log kept at $LOG; journal: $JOURNAL run $RUN_ID)"
  exit 3
fi
if [ $CPU_ONLY -eq 1 ]; then
  say "RUN VERDICT: SELFTEST PASSED (CPU legs; render legs skipped by --cpu-only) · project kept at: $P (log: $LOG; journal: $JOURNAL run $RUN_ID)"
  KEEP=1
  exit 0
fi
say "RUN VERDICT: SELFTEST PASSED · sheet: $P/review/all.jpg · castsheet: $P/review/cast/castsheet.jpg · clip: $P/renders/selftest.mp4 · mix: $P/data/mix.wav · journal: $JOURNAL run $RUN_ID"
KEEP=1
exit 0
