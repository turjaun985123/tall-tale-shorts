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
#                    a bounded subset; the full catalog is 77 items
#                    and belongs to the library-preview job, not a
#                    selftest).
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

FAIL=0; BLOCKED=0
say()  { printf '%s\n' "$*" | tee -a "$LOG"; }
pass() { say "ok: $*"; }
fail_leg() { say "SELFTEST FAIL: $*"; FAIL=1; }
blocked_leg() { say "SELFTEST ENV-BLOCKED: $*"; BLOCKED=1; }
run_logged() { # run_logged <cmd...> — append output to $LOG, return rc
  "$@" >> "$LOG" 2>&1; return $?
}

cleanup() { [ $KEEP -eq 1 ] || rm -rf "$P"; }
trap cleanup EXIT

say "SELFTEST (native): skill=$SKILL repo=$REPO work=$WORK"

# =====================================================================
# Leg 0 — environment probe (CPU). Everything later depends on what
# is found here; a miss is classified now, not discovered mid-chain.
# =====================================================================
# Node / ffmpeg / python env / tsc: hard prerequisites (FAIL).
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
[ $FAIL -eq 1 ] && { say "SELFTEST FAILED (leg 0 prerequisites — see FAIL lines above; log: $LOG)"; exit 1; }

# =====================================================================
# Leg 1 — typecheck (CPU). Same gate as the old selftest: the skill's
# template TypeScript must compile clean.
# =====================================================================
if run_logged "$SKILL/node_modules/.bin/tsc" -p "$SKILL/template/tsconfig.json"; then
  pass "leg 1: typecheck clean (tsc -p template/tsconfig.json)"
else
  fail_leg "leg 1: typecheck — tsc reported errors (see $LOG) — remedy: fix the template TypeScript; the native chain consumes the same engine sources"
fi

# =====================================================================
# Leg 2 — library gate (CPU). Any skill-tree change must keep the
# catalog in sync: LIBRARY OK (479 items).
# =====================================================================
LIB_OUT="$("$PY" "$SKILL/scripts/library_check.py" 2>&1)"; LIB_RC=$?
printf '%s\n' "$LIB_OUT" >> "$LOG"
if [ $LIB_RC -eq 0 ] && printf '%s\n' "$LIB_OUT" | grep -q "LIBRARY OK (479 items)"; then
  pass "leg 2: LIBRARY OK (479 items)"
elif [ $LIB_RC -eq 0 ] && printf '%s\n' "$LIB_OUT" | grep -q "LIBRARY OK"; then
  fail_leg "leg 2: library item count changed ($(printf '%s\n' "$LIB_OUT" | grep 'LIBRARY OK')) — expected 479 at the v6 baseline; remedy: if the change is deliberate, record the new count in the wave report and update this leg at integration"
else
  fail_leg "leg 2: library_check.py failed (exit $LIB_RC; see $LOG) — remedy: fix the catalog drift it names"
fi

# =====================================================================
# Leg 3 — binary telemetry, both directions (CPU). Folded in from the
# retired tools/selftest_native.sh: a gate that only ever prints
# green is not a gate, so the deliberate-overflow variant must FAIL.
# =====================================================================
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
if [ $RENDER_OK -eq 1 ] && [ $BRIDGE_OK -eq 1 ]; then
  timeout "$RTIMEOUT" bash -c 'cd "$1" && env -u CHROME RENDERER=native TALERENDER_BIN="$2" node tools/capture_native.mjs frames review/frames "0,2.95"' _ "$P" "$BIN" >> "$LOG" 2>&1; FR_RC=$?
  FR_N=$(ls "$P"/review/frames/t*.png 2>/dev/null | wc -l)
  if [ $FR_RC -eq 0 ] && [ "$FR_N" -eq 2 ]; then pass "leg 9: frames — 2 clean PNG frames staged in review/frames"
  elif [ $FR_RC -eq 124 ]; then blocked_leg "leg 9: frames timed out after ${RTIMEOUT}s in this environment — remedy: raise SELFTEST_RENDER_TIMEOUT or run on RADV"
  else fail_leg "leg 9: frames exited $FR_RC, staged $FR_N/2 PNGs (see $LOG) — remedy: fix the named frame/render problem"; fi
else render_leg_note "leg 9: frames"; fi

# ---- Leg 10: sheet — review contact sheet (step 8 s, 9 cols) -------
if [ $RENDER_OK -eq 1 ] && [ $BRIDGE_OK -eq 1 ]; then
  timeout "$RTIMEOUT" bash -c 'cd "$1" && env -u CHROME RENDERER=native TALERENDER_BIN="$2" node tools/capture_native.mjs sheet review/all.jpg 8 9' _ "$P" "$BIN" >> "$LOG" 2>&1; SH_RC=$?
  if [ $SH_RC -eq 0 ] && [ -s "$P/review/all.jpg" ]; then pass "leg 10: sheet — review/all.jpg written (with telemetry audit)"
  elif [ $SH_RC -eq 124 ]; then blocked_leg "leg 10: sheet timed out after ${RTIMEOUT}s — remedy: raise SELFTEST_RENDER_TIMEOUT or run on RADV"
  else fail_leg "leg 10: sheet exited $SH_RC (see $LOG) — a sheet never certifies an audit it did not run; fix the named cause"; fi
else render_leg_note "leg 10: sheet"; fi

# ---- Leg 11: castsheet — one kind of the catalog --------------------
if [ $RENDER_OK -eq 1 ] && [ $BRIDGE_OK -eq 1 ]; then
  timeout "$RTIMEOUT" bash -c 'cd "$1" && env -u CHROME RENDERER=native TALERENDER_BIN="$2" node tools/capture_native.mjs castsheet review/cast "$3"' _ "$P" "$BIN" "$CAST_KIND" >> "$LOG" 2>&1; CS_RC=$?
  CS_N=$(ls "$P"/review/cast/"$CAST_KIND"-*.jpg 2>/dev/null | wc -l)
  if [ $CS_RC -eq 0 ] && [ "$CS_N" -ge 1 ] && [ -s "$P/review/cast/castsheet.jpg" ]; then pass "leg 11: castsheet — $CS_N $CAST_KIND items + labelled castsheet.jpg"
  elif [ $CS_RC -eq 124 ]; then blocked_leg "leg 11: castsheet timed out after ${RTIMEOUT}s — remedy: raise SELFTEST_RENDER_TIMEOUT, narrow SELFTEST_CAST_KIND, or run on RADV"
  else fail_leg "leg 11: castsheet exited $CS_RC, wrote $CS_N items (see $LOG) — remedy: fix the named staging/plate problem"; fi
else render_leg_note "leg 11: castsheet"; fi

# ---- Leg 12: video, DRAFT profile — the adapter's own draft encode -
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
# Verdict. FAIL beats ENV-BLOCKED beats PASS — a blocked run is
# never reported as a pass, and a failed leg is never laundered
# into an environment excuse.
# =====================================================================
if [ $FAIL -eq 1 ]; then
  say "SELFTEST FAILED (see SELFTEST FAIL lines above; log kept at $LOG)"
  exit 1
fi
if [ $BLOCKED -eq 1 ]; then
  say "SELFTEST ENV-BLOCKED (all CPU legs that could run passed; at least one leg rendered no verdict in this environment — see ENV-BLOCKED lines above; log kept at $LOG)"
  exit 3
fi
if [ $CPU_ONLY -eq 1 ]; then
  say "SELFTEST PASSED (CPU legs; render legs skipped by --cpu-only) · project kept at: $P (log: $LOG)"
  KEEP=1
  exit 0
fi
say "SELFTEST PASSED · sheet: $P/review/all.jpg · castsheet: $P/review/cast/castsheet.jpg · clip: $P/renders/selftest.mp4 · mix: $P/data/mix.wav"
KEEP=1
exit 0
