#!/bin/bash
# Proves the Tall Tale pipeline on this computer: typecheck (skill tsc -p template/tsconfig.json) -> template
# -> build (Bun, or the template's shipped prebuilt build/ if Bun is missing) -> voice -> words -> check
# -> cues -> mix -> contact sheet -> a 4 s clip with sound. Prints SELFTEST PASSED only if the typecheck was clean.
#   bash selftest.sh              with voice (needs setup.sh done first)
#   bash selftest.sh --no-voice   skip Kokoro/Whisper (estimated timing)
set -u
SKILL="$(cd "$(dirname "$0")/.." && pwd)"; PY="$SKILL/scripts/py"
T="$HOME/faceless-shorts/_selftest-tall-tale"; rm -rf "$T"; mkdir -p "$T"; LOG="$T/selftest.log"; : > "$LOG"
VOICE=1; [ "${1:-}" = "--no-voice" ] && VOICE=0
TSC="$SKILL/node_modules/.bin/tsc"
if [ ! -x "$TSC" ]; then echo "SELFTEST FAILED: typecheck gate — skill-root tsc not found ($TSC); run setup.sh (it npm-installs the skill-root TypeScript tooling)"; exit 1; fi
if "$TSC" -p "$SKILL/template/tsconfig.json" >> "$LOG" 2>&1; then echo "typecheck: clean (tsc -p template/tsconfig.json)" >> "$LOG"; else echo "SELFTEST FAILED: typecheck gate — tsc reported errors (see $LOG)"; exit 1; fi
bash "$SKILL/scripts/new_video.sh" tall-tale-selftest --dir "$T" >> "$LOG" 2>&1 || { echo "FAILED to create project (see $LOG)"; exit 1; }
P="$T/tall-tale-selftest"
(
  cd "$P" || exit 1
  BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
  if [ -n "$BUN" ]; then "$BUN" run build || exit 1
  elif [ -f build/main.js ] && [ -f build/sheet.js ]; then echo "build: Bun not found — falling back to the template's shipped prebuilt build/ (build/main.js + build/sheet.js)"
  else echo "build: Bun not found and no shipped prebuilt build/ in this project — cannot continue"; exit 1; fi
  if [ $VOICE = 1 ]; then "$PY" "$SKILL/scripts/voice.py" . && "$PY" "$SKILL/scripts/words.py" . || exit 1
  else "$PY" "$SKILL/scripts/estimate.py" . || exit 1; fi
  # v5 (P-09): pass the caller's browser env through to capture explicitly (CHROME /
  # CHROME_FLAGS / SOFTWARE_GL; an unset value passes as empty, which capture treats as
  # unset) and state which browser selection this run uses — capture's own 'renderer:'
  # line in the output below states the GPU/software path it actually got.
  echo "selftest capture env: CHROME=${CHROME:-<capture auto-discovery>} CHROME_FLAGS=${CHROME_FLAGS:-<unset>} SOFTWARE_GL=${SOFTWARE_GL:-<unset>}"
  CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs check | tee review/check.txt; grep -q "CHECK OK" review/check.txt || exit 1
  CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs cues && "$PY" tools/mix.py . || exit 1
  CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs sheet review/all.jpg 1 8 || exit 1
  CHROME="${CHROME:-}" CHROME_FLAGS="${CHROME_FLAGS:-}" SOFTWARE_GL="${SOFTWARE_GL:-}" node tools/capture.mjs video renders/selftest.mp4 2 6 --draft || exit 1
) >> "$LOG" 2>&1
M="$P/renders/selftest.mp4"
if [ -f "$M" ]; then
  A=$(ffmpeg -v info -i "$M" -af volumedetect -vn -f null - 2>&1 | awk '/mean_volume/ {printf "%d", $5}')
  if [ "${A:--99}" -gt -50 ]; then echo "SELFTEST PASSED · sheet: $P/review/all.jpg · clip: $M"; else echo "SELFTEST FAILED: clip is silent ($A dB)"; exit 1; fi
else echo "SELFTEST FAILED (see $LOG)"; exit 1; fi
