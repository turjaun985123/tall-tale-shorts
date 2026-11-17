#!/bin/bash
# Tall Tale Shorts — CHROME setup (two-editions packaging; Chrome-GPU edition).
# One-time setup for the CHROME pipeline only. Safe to re-run (idempotent).
# Prints "All set" only when every hard check passed.
#
# What this provisions / verifies — and what it deliberately does NOT:
#   · Node.js 22+ (the capture tooling, template/tools/capture.mjs,
#     is Node-builtins-only) · Bun (recommended builder, as before)
#   · the shared TypeScript hub (selftest typecheck gate — authoring
#     tooling, NOT a capture dependency)
#   · a Chrome / Chromium / Brave binary: DISCOVERED, never downloaded
#     or installed by this script. Discovery mirrors capture.mjs's
#     list exactly (same order, same paths), CHROME env override
#     first, so setup's verdict and capture's behaviour cannot
#     diverge. The found browser's --version is printed ADVISORY
#     only — no version floor is enforced anywhere in this edition.
#   · a GPU-route PRECONDITIONS report (/dev/dri + effective flag
#     state). Preconditions are NOT proof: GPU acceleration is
#     proven only by the `capture: gl_renderer="..." gpu=...`
#     capability line of a real capture run (see the GPU section
#     below and template/tools/CAPTURE-CHROME.md).
#   · ffmpeg/ffprobe (finishing, sheet tiling, loudness)
#   · the private Python env (numpy, scipy, kokoro-onnx,
#     faster-whisper) for voice / words / mix tooling, plus the
#     Kokoro voice (~340 MB) and Whisper small.en (~0.5 GB) models
#   · fonts are NOT downloaded: they ship in template/fonts/ and are
#     copied into every project by new_video.sh; setup only verifies
#     they are present.
#   · NO talerender binary is required, fetched, or checked for, and
#     no Vulkan/ICD state is probed — that backend belongs to the
#     native edition of this skill, not this one.
#
# Target honesty: the production machine is the user's Linux PC
# (AMD Ryzen 5 PRO 5650G, Vega 7 iGPU, RADV). The GPU route is
# ANGLE over the machine's GL stack via Chrome. A software renderer
# (SwiftShader/llvmpipe) is accepted and LABELLED as software —
# correctness yes, speed no. No CUDA is used or assumed anywhere.
set -u
ok=1; warn=0
say()  { printf '%-12s %s\n' "$1" "$2"; }
warnsay() { say "$1" "WARNING: $2"; warn=1; }
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
# When staged outside the skill tree (the seat dir), SKILL resolves
# wrong; allow an explicit override and fall back to the known path.
if [ ! -f "$SKILL/scripts/voice.py" ] && [ -f "$HOME/workspace/custom-skills/tall-tale-shorts/scripts/voice.py" ]; then
  SKILL="${TALL_TALE_SKILL:-$HOME/workspace/custom-skills/tall-tale-shorts}"
fi
FH="${FACELESS_HOME:-$HOME/.faceless-shorts}"; VENV="$FH/venv"
mkdir -p "$FH"

# ---------------------------------------------------------------- node
NODE_V=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
if [ -n "$NODE_V" ] && [ "$NODE_V" -ge 22 ]; then say node "ok ($(node -v)) — runs the capture tooling (capture.mjs, Node builtins only, no npm capture deps)"; else say node "MISSING or too old: need Node.js 22+ (nodejs.org, or your distro packages)"; ok=0; fi
BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
if [ -n "$BUN" ]; then say bun "ok ($("$BUN" --version 2>/dev/null)) — recommended builder for project sources"; else warnsay bun "not found — recommended, not required (Node still runs capture on the built output); needed to build edited project sources. Install via the bun.sh installer."; fi

# ------------------------------------------------- TypeScript hub (kept)
# Unchanged from the Chrome-era setup, because its consumer was never
# Chrome: selftest's typecheck gate hard-requires the skill-root tsc,
# and project authoring typechecks against three's types.
# The capture tool needs none of this either (verified: capture.mjs
# imports only node: builtins).
NPMLOG="$(mktemp)"
HUB="$FH/node_modules"; NM="$SKILL/node_modules"
if [ -d "$NM" ] && [ ! -L "$NM" ] && [ ! -d "$HUB" ]; then mv "$NM" "$HUB"; fi
if [ ! -d "$HUB/typescript" ] && [ -f "$SKILL/package.json" ] && command -v npm >/dev/null 2>&1; then
  [ -f "$FH/package.json" ] || cp "$SKILL/package.json" "$FH/package.json"
  (cd "$FH" && npm install --quiet >"$NPMLOG" 2>&1)
fi
if [ -d "$HUB" ] && [ ! -e "$NM" ]; then ln -s "$HUB" "$NM"; fi
if [ -x "$SKILL/node_modules/.bin/tsc" ]; then say typescript "ok (tsc via the shared hub $HUB, for the selftest typecheck gate)"; else say typescript "MISSING: TypeScript tooling not installed in the shared hub ($HUB) — selftest's typecheck gate will fail; run: cd $FH && npm install, then re-run setup.sh"; ok=0; [ -s "$NPMLOG" ] && { echo "--- npm install log (tail) ---"; tail -n 20 "$NPMLOG"; }; fi

# ---------------------------------------------------------------- ffmpeg
if command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null; then say ffmpeg "ok (finishing x264 CRF 18, sheet tiling, loudness)"; else say ffmpeg "MISSING (sudo apt install ffmpeg · brew install ffmpeg)"; ok=0; fi

# ------------------------------------------------------- fonts (bundled)
if [ -f "$SKILL/template/fonts/Inter-ExtraBold.otf" ] && [ -f "$SKILL/template/fonts/Caladea-Bold.ttf" ]; then say fonts "ok (bundled in template/fonts/, copied per-project by new_video.sh — nothing to download)"; else say fonts "MISSING: template/fonts/ is incomplete (Inter/Caladea ship with the skill; the tree looks damaged — re-copy the skill)"; ok=0; fi

# --------------------------------------------- chrome binary (chrome)
# Discovery mirrors template/tools/capture.mjs EXACTLY — same order,
# same paths (CHROME env override first; the bundled-Chrome slot and
# Brave come last, appended in v5 P-09 so a machine-discovered browser
# always keeps winning). Do not "simplify" this list: if setup and
# capture ever disagree, a machine can pass setup and fail capture
# (or the reverse). Existence check only (capture uses existsSync);
# an explicit-but-nonexistent CHROME does not hard-fail here — the
# loop skips it and auto-discovery continues (v6 setup semantics;
# capture itself is the strict layer at run time).
FH_BIN="$FH/chrome/chrome"
CH=""; CH_VIA=""
for p in "${CHROME:-}" \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/Applications/Chromium.app/Contents/MacOS/Chromium" \
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
  /usr/bin/google-chrome /usr/bin/google-chrome-stable \
  /usr/bin/chromium /usr/bin/chromium-browser /snap/bin/chromium \
  "C:/Program Files/Google/Chrome/Application/chrome.exe" \
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe" \
  "$FH_BIN" \
  /usr/bin/brave-browser /usr/bin/brave /usr/bin/brave-browser-stable \
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"; do
  if [ -n "$p" ] && [ -e "$p" ]; then CH="$p"; break; fi
done
if [ -n "$CH" ]; then
  if [ -n "${CHROME:-}" ] && [ "$CH" = "${CHROME:-}" ]; then CH_VIA="CHROME env override"; else CH_VIA="auto-discovery"; fi
  CH_VER="$("$CH" --version 2>/dev/null | head -n 1)"
  say chrome "ok ($CH via $CH_VIA${CH_VER:+; version (advisory only, no floor enforced): $CH_VER})"
else
  say chrome "MISSING (install Google Chrome from google.com/chrome, or set CHROME=/path/to/chrome — capture discovers the same list this script checks)"; ok=0
fi

# ------------------------------------------------ GPU route (chrome)
# PRECONDITIONS ONLY — this section never prints "GPU ok". /dev/dri
# existing does not prove ANGLE got the GPU (capture's own warnings
# cover exactly that case). Proof is the capability line a real
# capture run prints:
#   capture: gl_renderer="<string>" gpu=<yes|no|unknown>
# classified GPU-CONFIRMED / SOFTWARE-FALLBACK / UNVERIFIED by
# scripts/selftest.sh from that line. A software renderer is a SPEED
# state, never a correctness failure — it must not fail setup.
if [ -n "${CHROME_FLAGS:-}" ] && [ -n "${SOFTWARE_GL:-}" ]; then
  case "${SOFTWARE_GL}" in 1|true|TRUE|True)
    warnsay gpu-route "CONFLICT: CHROME_FLAGS is set AND SOFTWARE_GL=$SOFTWARE_GL forces software — capture warns on this combination too; unset one of them" ;;
  esac
fi
FLAG_STATE=""
if [ -n "${CHROME_FLAGS:-}" ]; then FLAG_STATE="explicit CHROME_FLAGS wins: $CHROME_FLAGS"
elif [ "${SOFTWARE_GL:-}" = "1" ] || [ "${SOFTWARE_GL:-}" = "true" ]; then FLAG_STATE="SOFTWARE_GL forces the software path (--use-angle=swiftshader)"
elif [ "$(uname -s 2>/dev/null)" = "Linux" ]; then FLAG_STATE="GPU default will apply (--no-sandbox --use-gl=angle --use-angle=gl)"
else FLAG_STATE="no GPU default on this platform (CHROME_FLAGS unset)"; fi
if [ -e /dev/dri ]; then DRI_STATE="/dev/dri present"; else DRI_STATE="/dev/dri ABSENT (no GPU device node — expect software rendering)"; fi
warnsay gpu-route "PRECONDITIONS MET — not proven: $DRI_STATE; flag state: $FLAG_STATE. GPU acceleration is proven by the 'capture: gl_renderer=' line of a capture run, not by this script — run scripts/selftest.sh and read its GPU classification before a master render."

# ------------------------------------------------------------- python env
# Renderer-independent in both editions: its consumers (voice.py,
# words.py, template/tools/mix.py — fed by capture.mjs cues) never
# used a renderer directly.
# mix/cues need numpy+scipy; voice needs kokoro-onnx+numpy+scipy;
# words needs faster-whisper.
PYBIN=""; for p in python3.12 python3.11 python3.10 python3 python "py -3"; do $p -c "import sys; assert sys.version_info >= (3, 10)" >/dev/null 2>&1 && PYBIN=$p && break; done
FREE_KB="$(df -Pk "$FH" 2>/dev/null | awk 'NR==2 {print $4}')"
case "$FREE_KB" in ''|*[!0-9]*) : ;; *) if [ "$FREE_KB" -lt 1572864 ]; then say disk "LOW: only $((FREE_KB / 1048576)).$((FREE_KB % 1048576 * 10 / 1048576)) GB free under $FH — the model downloads need at least 1.5 GB free"; ok=0; fi ;; esac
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
if [ $ok = 1 ] && [ $warn = 1 ]; then echo "All set (with warnings above — read them: a WARNING on gpu-route means a GPU verdict was not obtained, not that it passed; GPU proof is the capture capability line in selftest)"
elif [ $ok = 1 ]; then echo "All set"
else echo "Fix the MISSING/BROKEN items above, then run setup.sh again."; exit 1; fi
