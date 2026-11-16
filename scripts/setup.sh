#!/bin/bash
# Tall Tale Shorts — NATIVE setup (Chrome-replacement wave, seat CR-B2-04).
# One-time setup for the NATIVE pipeline only. Safe to re-run (idempotent).
# Prints "All set" only when every hard check passed.
#
# What this provisions / verifies — and what it deliberately does NOT:
#   · Node.js 22+ (the native adapter, template/tools/capture_native.mjs,
#     is Node-builtins-only) · Bun (recommended builder, as before)
#   · the shared TypeScript hub (selftest typecheck gate — authoring
#     tooling, NOT a capture dependency)
#   · the TaleRender binary: an existing TALERENDER_BIN / installed
#     copy, or the pinned GitHub Release asset (see TALERENDER_VERSION)
#   · a Vulkan probe that SMOKES the binary — "no adapter" is reported
#     as its own state, never lumped in with other failures
#   · an era-pairing gate: the binary's --film-telemetry against the
#     known-good repo film fixture must print CHECK OK; a stale binary
#     fails loudly with the provisioning remedy
#   · ffmpeg/ffprobe (finishing, sheet tiling, loudness)
#   · the private Python env (numpy, scipy, kokoro-onnx,
#     faster-whisper) for voice / words / cues / mix tooling, plus the
#     Kokoro voice (~340 MB) and Whisper small.en (~0.5 GB) models
#   · fonts are NOT downloaded: they ship in template/fonts/ and are
#     copied into every project by new_video.sh; setup only verifies
#     they are present.
#   · NO Chrome/Chromium/Brave is downloaded, installed, configured,
#     or even checked for. There is no browser in the native pipeline.
#
# Target honesty: the production machine is the user's Linux PC
# (AMD Ryzen 5 PRO 5650G, Vega 7 iGPU, RADV Vulkan). Software Vulkan
# (lavapipe) is accepted and LABELLED as software — correctness yes,
# speed no. No CUDA is used or assumed anywhere.
#
# Standalone forms of the three native checks live alongside this
# file in the staged seat dir (helpers/fetch_talerender.sh,
# helpers/vulkan_probe.sh, helpers/era_check.sh); this script inlines
# the same logic so it works wherever the lead installs it alone.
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
if [ -n "$NODE_V" ] && [ "$NODE_V" -ge 22 ]; then say node "ok ($(node -v)) — runs the native adapter (Node builtins only, no npm capture deps)"; else say node "MISSING or too old: need Node.js 22+ (nodejs.org, or your distro packages)"; ok=0; fi
BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
if [ -n "$BUN" ]; then say bun "ok ($("$BUN" --version 2>/dev/null)) — recommended builder for project sources"; else warnsay bun "not found — recommended, not required for native capture; needed to build edited project sources. Install via the bun.sh installer."; fi

# ------------------------------------------------- TypeScript hub (kept)
# Unchanged from the Chrome-era setup, because its consumer was never
# Chrome: selftest's typecheck gate hard-requires the skill-root tsc,
# and project authoring typechecks against three's types.
# The native ADAPTER needs none of this (verified: capture_native.mjs
# and native_modes/*.mjs import only node: builtins + relative files).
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

# ------------------------------------------- talerender binary (native)
# Pin: the lead sets the release at integration. v1.0.1 is the current
# release; its asset digest below was verified 2026-11-15 against the
# release's published asset digest AND against the provisioned
# binary's sha256sum (identical). For any other version, set
# TALERENDER_SHA256 — an unverified binary is never installed.
TR_VERSION="${TALERENDER_VERSION:-v1.0.1}"
TR_REPO="${TALERENDER_REPO:-turjaun985123/talerender}"
TR_DIR="${TALERENDER_DEST:-$HOME/talerender-bin}"
case "$TR_VERSION" in
  v1.0.1) TR_PINNED_SHA="b331f6704ebc8836057aa0e1b0f97421cb638c41ce9757abf0da230846903128" ;;
  *)      TR_PINNED_SHA="" ;;
esac
TR_WANT_SHA="${TALERENDER_SHA256:-$TR_PINNED_SHA}"
sha_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'; elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'; else echo ""; fi; }

TR_BIN=""
# Discovery mirrors the adapter's order (capture_native.mjs findBinary):
# explicit TALERENDER_BIN (never second-guessed) -> the setup install
# dir -> repo checkout -> PATH. (A project's own native/ dir is
# project-scoped, not setup's concern.)
if [ -n "${TALERENDER_BIN:-}" ]; then
  if [ -x "$TALERENDER_BIN" ]; then TR_BIN="$TALERENDER_BIN"; say talerender "ok (TALERENDER_BIN=$TR_BIN, $("$TR_BIN" --version 2>/dev/null))";
  else say talerender "BROKEN: TALERENDER_BIN=\"$TALERENDER_BIN\" is not an executable file — an explicit TALERENDER_BIN is never second-guessed; fix the path or unset it and re-run"; ok=0; fi
elif [ -x "$TR_DIR/talerender" ]; then TR_BIN="$TR_DIR/talerender"; say talerender "ok ($TR_BIN, $("$TR_BIN" --version 2>/dev/null), already installed)";
elif [ -x "$HOME/workspace/talerender/talerender" ]; then TR_BIN="$HOME/workspace/talerender/talerender"; warnsay talerender "using the repo-checkout binary ($TR_BIN) — that slot held a stale pre-gate build in every integration-wave run; the era gate below decides, and the remedy there provisions the release binary instead";
elif command -v talerender >/dev/null 2>&1; then TR_BIN="$(command -v talerender)"; say talerender "ok (on PATH: $TR_BIN, $("$TR_BIN" --version 2>/dev/null))";
fi
if [ -z "$TR_BIN" ]; then
  if [ -z "$TR_WANT_SHA" ]; then
    say talerender "MISSING and cannot auto-fetch: no sha256 is pinned for $TR_VERSION. Set TALERENDER_SHA256 to the digest published with the release assets, or set TALERENDER_VERSION=v1.0.1 (pinned), then re-run"; ok=0
  else
    echo "fetching the TaleRender $TR_VERSION release binary (~20 MB)..."
    mkdir -p "$TR_DIR"; PART="$TR_DIR/talerender.part"
    DL=0
    if command -v curl >/dev/null 2>&1; then curl -fL --retry 2 -o "$PART" "https://github.com/${TR_REPO}/releases/download/${TR_VERSION}/talerender" >/dev/null 2>&1 && DL=1
    elif command -v wget >/dev/null 2>&1; then wget -q -O "$PART" "https://github.com/${TR_REPO}/releases/download/${TR_VERSION}/talerender" && DL=1; fi
    if [ $DL = 1 ] && [ "$(sha_of "$PART")" = "$TR_WANT_SHA" ]; then
      chmod +x "$PART"; mv "$PART" "$TR_DIR/talerender"; TR_BIN="$TR_DIR/talerender"
      say talerender "ok (installed $TR_BIN from the $TR_VERSION release asset, sha256 verified)"
    else
      rm -f "$PART"
      say talerender "DOWNLOAD FAILED or sha256 mismatch — nothing installed. Fallback (CI artifact, needs gh auth): gh run list --repo $TR_REPO --workflow CI --limit 5; gh run download RUN-ID --repo $TR_REPO -n talerender-binary -D $TR_DIR; chmod +x $TR_DIR/talerender; export TALERENDER_BIN=$TR_DIR/talerender — then re-run setup.sh"; ok=0
    fi
  fi
fi
if [ -n "$TR_BIN" ] && [ -z "${TALERENDER_BIN:-}" ]; then
  export TALERENDER_BIN="$TR_BIN"
  say talerender-env "export TALERENDER_BIN=$TR_BIN  (add this to your shell profile — the adapter honours it first)"
fi

# ------------------------------------------------- Vulkan probe (native)
# Layered: ICD inventory (advisory) -> binary smoke (authoritative).
# NO-ADAPTER is a distinct outcome from OTHER-FAILURE; software
# (lavapipe) passes but is labelled. Full logic: helpers/vulkan_probe.sh.
if [ -n "$TR_BIN" ]; then
  ICDS=""; for d in /usr/share/vulkan/icd.d /etc/vulkan/icd.d "$HOME/.local/share/vulkan/icd.d"; do [ -d "$d" ] && ICDS="$ICDS $(ls "$d"/*.json 2>/dev/null)"; done
  say vulkan-icd "manifests found:${ICDS:- <none in the standard loader dirs>}"
  command -v vulkaninfo >/dev/null 2>&1 || warnsay vulkaninfo "not installed (package: vulkan-tools) — advisory only; the binary smoke below is authoritative"
  SCENE=""; for c in "${TALERENDER_SCENE:-}" "$HOME/workspace/talerender/scenes/ab1.scene.json"; do [ -n "$c" ] && [ -f "$c" ] && SCENE="$c" && break; done
  if [ -z "$SCENE" ]; then
    warnsay vulkan "smoke scene fixture not found (set TALERENDER_SCENE to a scene-format JSON, e.g. the repo's scenes/ab1.scene.json) — adapter state NOT probed; ICD presence alone is not a verdict"
  else
    VTMP="$(mktemp -d)"; VLOG="$VTMP/smoke.log"
    if command -v timeout >/dev/null 2>&1; then timeout "${VULKAN_PROBE_TIMEOUT:-180}" "$TR_BIN" --scene-file "$SCENE" --out "$VTMP/smoke.png" >"$VLOG" 2>&1; VRC=$?; else "$TR_BIN" --scene-file "$SCENE" --out "$VTMP/smoke.png" >"$VLOG" 2>&1; VRC=$?; fi
    ADAPTER_LINE="$(grep -iE "^(adapter|renderer):" "$VLOG" | head -n 1)"
    if grep -qi "no wgpu adapter found" "$VLOG"; then
      say vulkan "NO-ADAPTER: the binary found no usable Vulkan adapter (driver state, not a binary failure). Remedy (Ubuntu/Debian): sudo apt install mesa-vulkan-drivers vulkan-tools — on the target PC RADV ships in mesa-vulkan-drivers. Rendering cannot work until this passes."; ok=0
    elif [ $VRC -eq 124 ]; then
      warnsay vulkan "smoke timed out after ${VULKAN_PROBE_TIMEOUT:-180}s — adapter state unverified (log tail: $(tail -n 2 "$VLOG" | tr '\n' ' '))"
    elif [ $VRC -ne 0 ]; then
      say vulkan "SMOKE FAILED (exit $VRC, not the no-adapter signature): $(tail -n 3 "$VLOG" | tr '\n' ' ')"; ok=0
    elif [ ! -f "$VTMP/smoke.png" ] || [ "$(head -c 4 "$VTMP/smoke.png" 2>/dev/null | od -An -tx1 | tr -d ' \n')" != "89504e47" ]; then
      say vulkan "SMOKE FAILED: binary exited 0 but produced no valid PNG"; ok=0
    else
      case "$ADAPTER_LINE" in
        *[Ll]avapipe*|*llvmpipe*|*[Ss]oftware*|*LVP*) warnsay vulkan "SOFTWARE (lavapipe/llvmpipe): renders correctly on CPU — no speed claim. Production renders belong on the RADV PC." ;;
        "") warnsay vulkan "smoke rendered a valid PNG but printed no adapter line — adapter identity unverified" ;;
        *) say vulkan "ok (hardware: $ADAPTER_LINE)" ;;
      esac
    fi
    rm -rf "$VTMP"
  fi
else
  say vulkan "SKIPPED: no talerender binary to probe with (fix the talerender step first)"; ok=0
fi

# ------------------------------------------------ era pairing (native)
# --film-telemetry against the known-good repo film fixture must
# print CHECK OK. CPU-only. No verdict line + stale signature fails
# loudly with the remedy (mirrors native_modes/era_hint.mjs).
# Full logic: helpers/era_check.sh.
if [ -n "$TR_BIN" ]; then
  FIXTURE="${TALERENDER_FILM_FIXTURE:-}"
  if [ -z "$FIXTURE" ] && [ -f "$HOME/workspace/talerender/film/onoda.json" ]; then FIXTURE="$HOME/workspace/talerender/film"; fi
  if [ -z "$FIXTURE" ] || [ ! -f "$FIXTURE/onoda.json" ]; then
    # Era-probe only: a stale binary betrays itself without a fixture.
    POUT="$("$TR_BIN" --film-telemetry /nonexistent-era-probe 2>&1)"; PRC=$?
    if [ $PRC -eq 2 ] || printf '%s' "$POUT" | grep -q "unknown argument: --film-telemetry"; then
      say era-check "STALE BINARY: it does not recognise --film-telemetry (exit $PRC). Remedy: gh release download $TR_VERSION --repo $TR_REPO -p talerender -D ~/talerender-bin; chmod +x ~/talerender-bin/talerender; export TALERENDER_BIN=~/talerender-bin/talerender — then re-run setup.sh. There is no flag to render past a failed gate."; ok=0
    else
      warnsay era-check "binary is current-era (answers --film-telemetry with a data error, not 'unknown argument'), but no known-good film fixture exists on this machine (looked for ~/workspace/talerender/film; set TALERENDER_FILM_FIXTURE) — the full CHECK OK gate was NOT run. Run helpers/era_check.sh with a fixture for the full verdict."
    fi
  else
    echo "era check: running the film-telemetry gate against $FIXTURE (CPU-only; minutes on a slow machine)..."
    ELOG="$(mktemp)"
    "$TR_BIN" --film-telemetry "$FIXTURE" >"$ELOG" 2>&1; ERC=$?
    if grep -qx "FILM TELEMETRY: CHECK OK" "$ELOG" && [ $ERC -eq 0 ]; then
      say era-check "ok (FILM TELEMETRY: CHECK OK against $FIXTURE — binary and film-data era are paired)"
    elif grep -q "^FILM TELEMETRY: CHECK FAILED" "$ELOG"; then
      say era-check "CHECK FAILED against the known-good fixture (exit $ERC) — binary/data mismatch; re-provision the binary (remedy in the talerender step) and re-run. Gate output:"; cat "$ELOG"; ok=0
    elif [ $ERC -eq 2 ] || grep -q "unknown argument: --film-telemetry" "$ELOG"; then
      say era-check "STALE BINARY: film telemetry produced no verdict line (exit $ERC) — the binary predates --film-telemetry. Remedy: gh release download $TR_VERSION --repo $TR_REPO -p talerender -D ~/talerender-bin; chmod +x ~/talerender-bin/talerender; export TALERENDER_BIN=~/talerender-bin/talerender — then re-run setup.sh. Do not rely on the repo-checkout slot (~/workspace/talerender/talerender): it held a stale pre-gate build in every integration-wave run."; ok=0
    else
      say era-check "FAILED: no verdict line (exit $ERC) and no stale signature — data unreadable or binary crash. Gate output:"; cat "$ELOG"; ok=0
    fi
    rm -f "$ELOG"
  fi
else
  say era-check "SKIPPED: no talerender binary (fix the talerender step first)"; ok=0
fi

# ------------------------------------------------------------- python env
# Kept whole from the Chrome-era setup: its consumers (voice.py,
# words.py, template tools/mix.py + cues_native.py) never used Chrome.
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
if [ $ok = 1 ] && [ $warn = 1 ]; then echo "All set (with warnings above — read them: a WARNING on vulkan/era-check means a verdict was not obtained, not that it passed)"
elif [ $ok = 1 ]; then echo "All set"
else echo "Fix the MISSING/BROKEN items above, then run setup.sh again."; exit 1; fi
