#!/bin/bash
# =====================================================================
# selftest.sh — CHROME end-to-end selftest for Tall Tale Shorts
# (two-editions packaging; Chrome-GPU edition).
#
# THE CHAIN (Census B §1.4 — the v6 shape, modernised only where the
# live tree has moved since v6):
#   env probe -> typecheck -> library gate -> scaffold + build ->
#   voice (or --no-voice estimate) -> capture.mjs check ->
#   capture.mjs cues + mix -> capture.mjs sheet ->
#   capture.mjs video --draft -> volumedetect sound assertion ->
#   metadata gate.
# The native chain's telemetry / bridge / cues-negative legs do not
# exist here: there is no binary, no bridge and no film data in this
# edition — capture reads the project's built page directly, so the
# selftest voices the template film itself and needs no external
# fixture project and no TaleRender repo.
#
# GPU CLASSIFICATION. The check leg's output carries capture's
# capability line:
#   capture: gl_renderer="<string>" gpu=<yes|no|unknown>
# This script classifies it as GPU-CONFIRMED (gpu=yes),
# SOFTWARE-FALLBACK (gpu=no) or UNVERIFIED (gpu=unknown / no line)
# and prints the classification. A software renderer is NEVER a
# correctness failure and NEVER a speed claim: SwiftShader renders
# the same frames correctly, only slowly (~3 s/frame), and this
# selftest passes on it by design. The classification is a report,
# not a gate.
#
# ENVIRONMENT INPUTS
#   CHROME / CHROME_FLAGS / SOFTWARE_GL   passed through to every
#                    capture invocation explicitly and echoed first
#                    (the v6 P-09 pattern).
#   SELFTEST_SKILL   skill root (default: the script's parent dir;
#                    the override exists so a STAGED copy can be
#                    verified against the real skill tree).
#
# FLAGS
#   --no-voice   skip Kokoro/Whisper (estimate-grade timing via
#                estimate.py). Restored from v6: the native chain
#                removed it because estimate timing cannot bridge —
#                this edition bridges nothing, so the rationale does
#                not apply. For CI stages without the voice models.
#   --keep       keep the throwaway project (default: deleted on
#                exit, pass or fail; the log is always kept).
#
# EXIT CODES (v6 semantics — the native 0/1/3 ENV-BLOCKED taxonomy
# is not carried over):
#   0  SELFTEST PASSED
#   1  SELFTEST FAILED — the failing leg's line names the remedy.
# =====================================================================
set -u

# ---- arguments -------------------------------------------------------
VOICE=1; KEEP=0
for a in "$@"; do
  case "$a" in
    --no-voice) VOICE=0 ;;
    --keep) KEEP=1 ;;
    *) echo "SELFTEST FAILED: unknown flag '$a' (usage: selftest.sh [--no-voice] [--keep])"; exit 1 ;;
  esac
done

SKILL="${SELFTEST_SKILL:-$(cd "$(dirname "$0")/.." && pwd)}"
PY="$SKILL/scripts/py"
FH="${FACELESS_HOME:-$HOME/.faceless-shorts}"

WORK="$HOME/faceless-shorts/_selftest-tall-tale"
rm -rf "$WORK"; mkdir -p "$WORK"
LOG="$WORK/selftest.log"; : > "$LOG"
P="$WORK/tall-tale-selftest"

FAIL=0
say()  { printf '%s\n' "$*" | tee -a "$LOG"; }
pass() { say "ok: $*"; }
fail_leg() { say "SELFTEST FAIL: $*"; FAIL=1; }
run_logged() { "$@" >> "$LOG" 2>&1; return $?; }

cleanup() { [ $KEEP -eq 1 ] || rm -rf "$P"; }
trap cleanup EXIT

say "SELFTEST (chrome): skill=$SKILL work=$WORK voice=$([ $VOICE = 1 ] && echo on || echo off-estimate)"

# =====================================================================
# Leg 0 — environment probe. Node / ffmpeg / tsc / python are hard
# prerequisites; a missing browser is a plain FAIL (mirroring setup:
# the browser IS the renderer in this edition). Discovery mirrors
# capture.mjs / setup.sh exactly — same list, same order.
# =====================================================================
command -v node >/dev/null 2>&1 || fail_leg "leg 0: node not found — remedy: install Node.js 22+ (setup.sh checks this)"
NODE_V=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
[ -n "$NODE_V" ] && [ "$NODE_V" -ge 22 ] || fail_leg "leg 0: node $(node -v 2>/dev/null) is older than 22 — remedy: install Node.js 22+"
command -v ffmpeg >/dev/null 2>&1 || fail_leg "leg 0: ffmpeg not found — remedy: install ffmpeg (setup.sh checks this)"
[ -x "$SKILL/node_modules/.bin/tsc" ] || fail_leg "leg 0: skill-root tsc not found ($SKILL/node_modules/.bin/tsc) — remedy: run scripts/setup.sh (it npm-installs the skill-root TypeScript tooling)"
"$PY" -c "import numpy, scipy" >/dev/null 2>&1 || fail_leg "leg 0: skill python env lacks numpy/scipy (mix leg cannot run) — remedy: run scripts/setup.sh"

CH=""; for p in "${CHROME:-}" \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/Applications/Chromium.app/Contents/MacOS/Chromium" \
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
  /usr/bin/google-chrome /usr/bin/google-chrome-stable \
  /usr/bin/chromium /usr/bin/chromium-browser /snap/bin/chromium \
  "C:/Program Files/Google/Chrome/Application/chrome.exe" \
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "$FH/chrome/chrome" \
  /usr/bin/brave-browser /usr/bin/brave /usr/bin/brave-browser-stable \
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"; do
  [ -n "$p" ] && [ -e "$p" ] && CH="$p" && break
done
if [ -n "$CH" ]; then pass "leg 0: chrome found: $CH ($("$CH" --version 2>/dev/null | head -n 1); advisory only)"
else fail_leg "leg 0: no Chrome/Chromium/Brave found (discovery list mirrors capture.mjs) — remedy: install Google Chrome or set CHROME=/path/to/chrome, then re-run"; fi
[ $FAIL -eq 1 ] && { say "SELFTEST FAILED (leg 0 prerequisites — see FAIL lines above; log: $LOG)"; exit 1; }

# =====================================================================
# Leg 1 — typecheck. Same gate as v6 and the native chain: the
# skill's template TypeScript must compile clean.
# =====================================================================
if run_logged "$SKILL/node_modules/.bin/tsc" -p "$SKILL/template/tsconfig.json"; then
  pass "leg 1: typecheck clean (tsc -p template/tsconfig.json)"
else
  fail_leg "leg 1: typecheck — tsc reported errors (see $LOG) — remedy: fix the template TypeScript"
fi

# =====================================================================
# Leg 2 — library gate. Any skill-tree change must keep the catalog
# in sync: LIBRARY OK (502 items) at the shared v6/v7 baseline. A
# deliberate count change must be recorded in BOTH editions'
# selftests together.
# =====================================================================
LIB_OUT="$("$PY" "$SKILL/scripts/library_check.py" 2>&1)"; LIB_RC=$?
printf '%s\n' "$LIB_OUT" >> "$LOG"
if [ $LIB_RC -eq 0 ] && printf '%s\n' "$LIB_OUT" | grep -q "LIBRARY OK (502 items)"; then
  pass "leg 2: LIBRARY OK (502 items)"
elif [ $LIB_RC -eq 0 ] && printf '%s\n' "$LIB_OUT" | grep -q "LIBRARY OK"; then
  fail_leg "leg 2: library item count changed ($(printf '%s\n' "$LIB_OUT" | grep 'LIBRARY OK')) — expected 502 at the shared baseline; remedy: if deliberate, record the new count in both editions' selftests together"
else
  fail_leg "leg 2: library_check.py failed (exit $LIB_RC; see $LOG) — remedy: fix the catalog drift it names"
fi
[ $FAIL -eq 1 ] && { say "SELFTEST FAILED (see SELFTEST FAIL lines above; log: $LOG)"; exit 1; }

# =====================================================================
# Leg 3 — scaffold + build. A fresh project from the shipped
# template via the skill's own scaffolder, built with Bun (or the
# template's shipped prebuilt build/ — the v6 fallback). No fixture
# overlay, no bridge: the template film itself is the subject.
# =====================================================================
SCAFFOLD_OK=1
if ! run_logged bash "$SKILL/scripts/new_video.sh" tall-tale-selftest --dir "$WORK"; then
  fail_leg "leg 3: new_video.sh failed to scaffold the template project (see $LOG) — remedy: fix the template/scaffolder; nothing downstream can run"
  SCAFFOLD_OK=0
fi
if [ $SCAFFOLD_OK -eq 1 ]; then
  (
    cd "$P" || exit 1
    BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
    if [ -n "$BUN" ]; then "$BUN" run build || exit 1
    elif [ -f build/main.js ] && [ -f build/sheet.js ]; then echo "build: Bun not found — falling back to the template's shipped prebuilt build/"
    else echo "build: Bun not found and no shipped prebuilt build/ — cannot continue"; exit 1; fi
  ) >> "$LOG" 2>&1 && pass "leg 3: scaffold + build OK ($P)" || { fail_leg "leg 3: project build failed (see $LOG) — remedy: fix the template build"; SCAFFOLD_OK=0; }
fi
[ $SCAFFOLD_OK -eq 0 ] && { say "SELFTEST FAILED (leg 3 — see above; log: $LOG)"; exit 1; }

# =====================================================================
# Legs 4-8 run inside the project. Every capture invocation passes
# the caller's CHROME / CHROME_FLAGS / SOFTWARE_GL through explicitly
# (v6 P-09 pattern) and the selection is echoed first.
# =====================================================================
say "selftest capture env: CHROME=${CHROME:-<capture auto-discovery>} CHROME_FLAGS=${CHROME_FLAGS:-<unset>} SOFTWARE_GL=${SOFTWARE_GL:-<unset>}"
(
  cd "$P" || exit 1
  # Leg 4 — voice + words (or estimate-grade timing under --no-voice).
  if [ $VOICE = 1 ]; then "$PY" "$SKILL/scripts/voice.py" . && "$PY" "$SKILL/scripts/words.py" . || exit 1
  else "$PY" "$SKILL/scripts/estimate.py" . || exit 1; fi
) >> "$LOG" 2>&1 && pass "leg 4: $([ $VOICE = 1 ] && echo 'voice + words OK' || echo 'estimate timing OK (--no-voice)')" || fail_leg "leg 4: voice/words failed (see $LOG) — remedy: run scripts/setup.sh for the models, or use --no-voice"

GPU_CLASS="UNVERIFIED"
if [ $FAIL -eq 0 ]; then
  # Leg 5 — check (the QA gate) + GPU classification from its
  # capability line. Software is reported, never failed.
  ( cd "$P" && CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs check ) > "$P/review/check.txt" 2>&1; CHECK_RC=$?
  cat "$P/review/check.txt" >> "$LOG"
  CAP_LINE="$(grep -m 1 '^capture: gl_renderer=' "$P/review/check.txt" || true)"
  case "$CAP_LINE" in
    *'gpu=yes'*)     GPU_CLASS="GPU-CONFIRMED" ;;
    *'gpu=no'*)      GPU_CLASS="SOFTWARE-FALLBACK" ;;
    *)               GPU_CLASS="UNVERIFIED" ;;
  esac
  case "$GPU_CLASS" in
    GPU-CONFIRMED)   say "gpu: GPU-CONFIRMED — $CAP_LINE" ;;
    SOFTWARE-FALLBACK) say "gpu: SOFTWARE-FALLBACK (correct output, CPU speed — expect ~3 s/frame and a hot machine; not a failure) — $CAP_LINE" ;;
    *)               say "gpu: UNVERIFIED (no usable capability line in the check output — renderer state not proven either way; not a failure)" ;;
  esac
  if [ $CHECK_RC -eq 0 ] && grep -q "CHECK OK" "$P/review/check.txt"; then
    pass "leg 5: capture check — CHECK OK (gpu: $GPU_CLASS)"
  else
    fail_leg "leg 5: capture check exited $CHECK_RC without CHECK OK (see $P/review/check.txt) — remedy: fix the staging/audit findings it names"
  fi
fi

if [ $FAIL -eq 0 ]; then
  # Leg 6 — cues + mix. capture.mjs cues writes data/cues.json
  # directly from the page (OP.cues()); mix.py's loudness verdict
  # (-14 ± 0.5 LUFS, TP <= -1 dBTP) is the gate.
  MIX_OUT="$(cd "$P" && CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs cues >> "$LOG" 2>&1 && "$PY" tools/mix.py . 2>&1)"; MIX_RC=$?
  printf '%s\n' "$MIX_OUT" >> "$LOG"
  if [ $MIX_RC -eq 0 ] && printf '%s\n' "$MIX_OUT" | grep -q "loudness: PASS"; then
    pass "leg 6: cues + mix — loudness: PASS"
  else
    fail_leg "leg 6: cues/mix exited $MIX_RC / loudness verdict missing (see $LOG) — remedy: fix the named cues/audio problem; the loudness gate does not bend"
  fi
fi

if [ $FAIL -eq 0 ]; then
  # Leg 7 — sheet (v6 parameters: step 1, 8 cols).
  if ( cd "$P" && CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs sheet review/all.jpg 1 8 ) >> "$LOG" 2>&1 && [ -s "$P/review/all.jpg" ]; then
    pass "leg 7: sheet — review/all.jpg written (step 1, 8 cols)"
  else
    fail_leg "leg 7: sheet failed (see $LOG) — remedy: fix the named cause; a sheet never certifies an audit it did not run"
  fi
  # Leg 8 — video, DRAFT profile (v6 range 2-6 s; the master profile
  # CRF 18/slow is untouched and is NOT what a selftest renders).
  # No .render.json sidecar is asserted: Chrome capture writes none.
  if ( cd "$P" && CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs video renders/selftest.mp4 2 6 --draft ) >> "$LOG" 2>&1 && [ -s "$P/renders/selftest.mp4" ]; then
    VD_DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$P/renders/selftest.mp4" 2>/dev/null || true)"
    pass "leg 8: video (draft profile, 2-6s) — renders/selftest.mp4 (${VD_DUR:-unknown}s)"
  else
    fail_leg "leg 8: video (draft) failed (see $LOG) — remedy: fix the named render/encode problem; a .part file is never a finished render"
  fi
fi

# =====================================================================
# Leg 9 — end-to-end sound assertion (v6): the finished draft clip
# must not be silent. This is the only leg that proves
# voice -> cues -> mix -> mux together.
# =====================================================================
if [ $FAIL -eq 0 ]; then
  M="$P/renders/selftest.mp4"
  A="$(ffmpeg -v info -i "$M" -af volumedetect -vn -f null - 2>&1 | awk '/mean_volume/ {printf "%d", $5}')"
  if [ "${A:--99}" -gt -50 ]; then
    pass "leg 9: sound — draft clip mean volume ${A} dB (> -50)"
  else
    fail_leg "leg 9: draft clip is silent (${A:-unknown} dB) — the voice->cues->mix->mux chain produced no audible track"
  fi
fi

# =====================================================================
# Leg 10 — metadata gate. Renderer-independent mechanics
# (scripts/metadata_check.py), kept from the native chain (a genuine
# improvement over v6, which had no metadata leg). The selftest
# authors metadata for the template film ("The Girl Who Was Mailed
# To Grandma") the way production does, with ONE honest substitution:
# the cover is a synthetic ffmpeg test card at exactly 1080x1920
# (cover ART is a production review product; this leg proves the
# gate's mechanics). The shelf loop runs faithfully in two passes:
# pass 1 emits the 180x320 shelf preview; the selftest verifies its
# dimensions mechanically — it does NOT claim a human read — sets
# the attestation, and pass 2 must print METADATA: PASS.
# =====================================================================
if [ $FAIL -eq 0 ]; then
  MD_OK=1
  ( cd "$P" && ffmpeg -v error -y -f lavfi -i "testsrc2=size=1080x1920:duration=1" -frames:v 1 -q:v 3 renders/SelftestChrome-cover.jpg ) >> "$LOG" 2>&1 || MD_OK=0
  if [ $MD_OK -eq 1 ]; then
    DESC="In 1914 a five year old girl was mailed to her grandma with stamps stuck on her coat, riding the mail train across Idaho for fifty three cents. This Chrome selftest fixture tells how parcel post briefly let families ship children, and why the post office banned it. #shorts #history"
    WORDS=$(printf '%s' "$DESC" | wc -w)
    cat > "$P/renders/SelftestChrome-metadata.md" <<MDEOF
title: The Girl Who Was Mailed To Grandma
pattern: P1
act: Mailed
title-is-act-outcome: no
description-words: $WORDS
hashtags: 2
tags: mailed child, parcel post, grandma, history, true story, idaho, stamps
cover: renders/SelftestChrome-cover.jpg
shelf: pending

# Selftest fixture — publishing metadata (authored by selftest.sh leg 10; cover is a synthetic test card)

\`\`\`
$DESC
\`\`\`
MDEOF
    MD1_OUT="$("$PY" "$SKILL/scripts/metadata_check.py" "$P" 2>&1)"; printf '%s\n' "$MD1_OUT" >> "$LOG"
    SHELF_JPG="$P/renders/SelftestChrome-cover-shelf.jpg"
    if [ -f "$SHELF_JPG" ]; then
      SHELF_SIZE="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "$SHELF_JPG" 2>/dev/null || true)"
      if [ "$SHELF_SIZE" = "180,320" ]; then
        sed -i 's/^shelf: pending$/shelf: pass/' "$P/renders/SelftestChrome-metadata.md"
        MD2_OUT="$("$PY" "$SKILL/scripts/metadata_check.py" "$P" 2>&1)"; MD2_RC=$?
        printf '%s\n' "$MD2_OUT" >> "$LOG"
        if [ $MD2_RC -eq 0 ] && printf '%s\n' "$MD2_OUT" | grep -q "METADATA: PASS"; then
          pass "leg 10: metadata — METADATA: PASS (shelf preview emitted at 180x320 and dimension-verified; attestation covers gate mechanics on a synthetic cover, not a human shelf read)"
        else
          fail_leg "leg 10: metadata pass 2 exited $MD2_RC without METADATA: PASS (see $LOG) — remedy: fix the FAIL lines metadata_check.py names"
        fi
      else
        fail_leg "leg 10: shelf preview has dimensions '${SHELF_SIZE:-unreadable}' (wanted 180,320) — remedy: fix the cover/ffmpeg shelf emission"
      fi
    else
      fail_leg "leg 10: metadata gate did not emit the shelf preview ($SHELF_JPG) on pass 1 (see $LOG) — remedy: fix the cover path in the metadata header"
    fi
  else
    fail_leg "leg 10: could not generate the synthetic 1080x1920 test-card cover with ffmpeg (see $LOG)"
  fi
fi

# =====================================================================
# Verdict.
# =====================================================================
if [ $FAIL -eq 1 ]; then
  say "SELFTEST FAILED (see SELFTEST FAIL lines above; log kept at $LOG)"
  exit 1
fi
say "SELFTEST PASSED · gpu: $GPU_CLASS · sheet: $P/review/all.jpg · clip: $P/renders/selftest.mp4 · mix: $P/data/mix.wav"
KEEP=1
exit 0
