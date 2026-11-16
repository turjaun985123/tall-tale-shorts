#!/bin/bash
# One-time setup. Safe to re-run. Prints "All set" when everything works (~0.9 GB of downloads, all free).
#   checks Node.js 22+, Bun (recommended, not required), ffmpeg, Chrome · builds the private Python env in ~/.faceless-shorts/venv
#   (numpy, scipy, kokoro-onnx, faster-whisper) · downloads the Kokoro voice (~340 MB) and Whisper small.en (~0.5 GB)
set -u
ok=1; say() { printf '%-12s %s\n' "$1" "$2"; }
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
SKILL="$(cd "$(dirname "$0")/.." && pwd)"; FH="${FACELESS_HOME:-$HOME/.faceless-shorts}"; VENV="$FH/venv"
NODE_V=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
if [ -n "$NODE_V" ] && [ "$NODE_V" -ge 22 ]; then say node "ok ($(node -v))"; else say node "MISSING or too old: need Node.js 22+ (nodejs.org, or: brew install node)"; ok=0; fi
BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
if [ -n "$BUN" ]; then say bun "ok ($("$BUN" --version 2>/dev/null)) — recommended runtime (build step + capture tooling)"; else say bun "WARNING: not found — recommended, not required (Node still runs capture on the built output); install: curl -fsSL https://bun.sh/install | bash"; fi
NPMLOG="$(mktemp)"
# v5 (Phase 3): ONE shared node_modules store in $FACELESS_HOME (the "hub"), symlinked
# into the skill root — every skill and scaffold on this machine shares it instead of
# carrying its own ~60 MB copy (upstream field report, item A). A legacy per-skill
# install is migrated into the hub on first sight, never re-downloaded.
HUB="$FH/node_modules"; NM="$SKILL/node_modules"
mkdir -p "$FH"
if [ -d "$NM" ] && [ ! -L "$NM" ] && [ ! -d "$HUB" ]; then mv "$NM" "$HUB"; fi
if [ ! -d "$HUB/typescript" ] && [ -f "$SKILL/package.json" ] && command -v npm >/dev/null 2>&1; then
  [ -f "$FH/package.json" ] || cp "$SKILL/package.json" "$FH/package.json"
  (cd "$FH" && npm install --quiet >"$NPMLOG" 2>&1)
fi
if [ -d "$HUB" ] && [ ! -e "$NM" ]; then ln -s "$HUB" "$NM"; fi
# v5 P-08: selftest HARD-requires this tsc (its typecheck gate exits 1 without it), so a
# missing one is a failure here too — setup must never print "All set" over a broken gate.
# The check resolves through the hub symlink exactly as selftest's $SKILL/node_modules/.bin/tsc does.
if [ -x "$SKILL/node_modules/.bin/tsc" ]; then say typescript "ok (tsc via the shared hub $HUB, for the selftest typecheck gate)"; else say typescript "MISSING: TypeScript tooling not installed in the shared hub ($HUB) — selftest's typecheck gate will fail; run: cd $FH && npm install, then re-run setup.sh"; ok=0; [ -s "$NPMLOG" ] && { echo "--- npm install log (tail) ---"; tail -n 20 "$NPMLOG"; }; fi
if command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null; then say ffmpeg ok; else say ffmpeg "MISSING (brew install ffmpeg · winget install ffmpeg · sudo apt install ffmpeg)"; ok=0; fi
CH=""; for p in "${CHROME:-}" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/Applications/Chromium.app/Contents/MacOS/Chromium" "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" /usr/bin/google-chrome /usr/bin/google-chrome-stable /usr/bin/chromium /usr/bin/chromium-browser /usr/bin/brave-browser /usr/bin/brave /snap/bin/chromium "/c/Program Files/Google/Chrome/Application/chrome.exe"; do [ -n "$p" ] && [ -x "$p" ] && CH="$p" && break; done
if [ -n "$CH" ]; then say chrome ok; else say chrome "MISSING (install Google Chrome from google.com/chrome, or set CHROME=/path/to/chrome)"; ok=0; fi
PYBIN=""; for p in python3.12 python3.11 python3.10 python3 python "py -3"; do $p -c "import sys; assert sys.version_info >= (3, 10)" >/dev/null 2>&1 && PYBIN=$p && break; done   # Windows: python / py -3
mkdir -p "$FH"
# v5 P-08: free-space pre-check — the downloads below need ~1.5 GB; say so up front
# instead of surfacing later as a generic "model download FAILED".
FREE_KB="$(df -Pk "$FH" 2>/dev/null | awk 'NR==2 {print $4}')"
case "$FREE_KB" in ''|*[!0-9]*) : ;; *) if [ "$FREE_KB" -lt 1572864 ]; then say disk "LOW: only $((FREE_KB / 1048576)).$((FREE_KB % 1048576 * 10 / 1048576)) GB free under $FH — the model downloads need ≥1.5 GB free"; ok=0; fi ;; esac
if [ ! -x "$VENV/bin/python" ] && [ ! -x "$VENV/Scripts/python.exe" ]; then
  echo "building the Python env in $VENV (a few minutes)..."
  if command -v uv >/dev/null; then uv venv --python 3.11 "$VENV" >/dev/null 2>&1 || uv venv "$VENV" >/dev/null 2>&1
  elif [ -n "$PYBIN" ]; then $PYBIN -m venv "$VENV"; fi
fi
PY="$VENV/bin/python"; [ -x "$PY" ] || PY="$VENV/Scripts/python.exe"
CHECK="import numpy, scipy, kokoro_onnx, faster_whisper"
if [ -x "$PY" ]; then
  if ! "$PY" -c "$CHECK" 2>/dev/null; then
    echo "installing the Python packages (numpy, scipy, kokoro-onnx, faster-whisper — a few minutes)..."
    PIPLOG="$FH/setup-pip.log"
    if command -v uv >/dev/null; then uv pip install --python "$PY" -q numpy scipy kokoro-onnx faster-whisper >"$PIPLOG" 2>&1
    else "$PY" -m pip install -q --upgrade pip >>"$PIPLOG" 2>&1; "$PY" -m pip install -q numpy scipy kokoro-onnx faster-whisper >>"$PIPLOG" 2>&1; fi
  fi
  if "$PY" -c "$CHECK" 2>/dev/null; then say python-env "ok ($VENV)"; else say python-env "BROKEN: run  $PY -m pip install numpy scipy kokoro-onnx faster-whisper"; ok=0; [ -f "$FH/setup-pip.log" ] && { echo "--- pip install log (tail) ---"; tail -n 20 "$FH/setup-pip.log"; }; fi
  echo "fetching/verifying the Kokoro voice model (~340 MB, first run)..."
  if "$PY" "$SKILL/scripts/voice.py" --download >"$FH/setup-voice.log" 2>&1; then say voice "ok (Kokoro, $FH/kokoro)"; else say voice "model download FAILED (check the internet connection, re-run)"; ok=0; echo "--- voice.py --download log (tail) ---"; tail -n 20 "$FH/setup-voice.log"; fi
  echo "downloading Whisper small.en (~0.5 GB, once)..."
  if "$PY" -c "from faster_whisper import WhisperModel; WhisperModel('small.en', device='cpu', compute_type='int8')" >"$FH/setup-whisper.log" 2>&1; then say whisper "ok (small.en)"; else say whisper "model download FAILED (re-run setup.sh)"; ok=0; echo "--- whisper load log (tail) ---"; tail -n 20 "$FH/setup-whisper.log"; fi
elif [ -n "$PYBIN" ]; then say python-env "venv failed — Python was found ($PYBIN) but the env could not be created; on Debian/Ubuntu run: sudo apt install python3-venv, then re-run setup.sh"; ok=0
else say python-env "MISSING: install Python 3.10+ (python.org) or uv (docs.astral.sh/uv)"; ok=0; fi
chmod +x "$SKILL"/scripts/*.sh "$SKILL"/scripts/py 2>/dev/null
[ $ok = 1 ] && echo "All set" || { echo "Fix the MISSING items above, then run setup.sh again."; exit 1; }
