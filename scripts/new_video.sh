#!/bin/bash
# Start a new Tall Tale video from this skill's template — NATIVE-FIRST edition
# (native-replacement wave, Batch 2, seat B2-01).
#   bash new_video.sh <short-name> [--dir <parent>]     → ~/faceless-shorts/<short-name>/
#
# The scaffold this script produces is native-only:
#   * capture is tools/capture_native.mjs (TaleRender, native Rust + wgpu)
#     with tools/native_modes/, tools/cues_native.py and
#     tools/castsheet_native.py — all asserted present below;
#   * the legacy browser capture files (see the batch REMOVALS.md) are
#     stripped from the copy if a stale template still carries them, and
#     the script fails if any of them survives;
#   * an empty native/ bridge skeleton is created (native/README.md in the
#     project explains the layout). The project is UNBRIDGED until the
#     bridge step runs — the native adapter fails closed, naming the
#     missing film data, rather than falling back to anything.
# No step of this script starts a browser, and no environment variable it
# reads or prints selects one.
set -eu
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
USAGE="usage: new_video.sh <short-name> [--dir <parent>]"
NAME="${1:?$USAGE}"; shift
PARENT="$HOME/faceless-shorts"
while [ $# -gt 0 ]; do case "$1" in --dir) PARENT="${2:?}"; shift 2 ;; *) echo "unknown option $1" >&2; exit 2 ;; esac; done
SRC="$SKILL/template"
DST="$PARENT/$NAME"
[ -e "$DST" ] && { echo "$DST already exists: pick another name" >&2; exit 2; }
mkdir -p "$PARENT"; cp -R "$SRC" "$DST"; mkdir -p "$DST/renders" "$DST/review"

# Skill-root stamp (v7 P0, D2-core): record the resolved skill root in the
# project so the project's own tool copies (tools/discover.py et al.) can
# find the catalog through the shared resolver (template/tools/skill_root.py,
# step 5) even if the project is later moved or the skill tree renamed.
# $SKILL above is already the resolved absolute skill root.
mkdir -p "$DST/.tall-tale"; printf '%s\n' "$SKILL" > "$DST/.tall-tale/skill-root"

# Quarantine enforcement: the legacy browser capture files and the browser
# pages that only existed to be served to one must never reach a fresh
# project, even if the template copy on disk predates their removal.
for legacy in \
  "$DST/tools/capture.mjs" \
  "$DST/tools/capture.ts" \
  "$DST/tools/perf_probe.mjs" \
  "$DST/index.html" \
  "$DST/sheet.html" \
  "$DST/castsheet.html" ; do
  rm -f "$legacy"
done
for legacy in tools/capture.mjs tools/capture.ts tools/perf_probe.mjs index.html sheet.html castsheet.html; do
  [ ! -e "$DST/$legacy" ] || { echo "new_video: quarantine failed — $DST/$legacy still present" >&2; exit 1; }
done

# Native tooling assertion: a template without the full native set is
# broken — fail here, at scaffold time, not at first capture.
for need in \
  tools/capture_native.mjs \
  tools/CAPTURE-NATIVE.md \
  tools/cues_native.py \
  tools/castsheet_native.py \
  tools/native_modes/mode_dispatch.mjs \
  tools/native_modes/check_mode.mjs \
  tools/native_modes/sheet_mode.mjs \
  tools/native_modes/castsheet_mode.mjs \
  tools/native_modes/filmdata_validate.mjs \
  tools/native_modes/era_hint.mjs \
  tools/native_modes/render_meta.mjs ; do
  [ -f "$DST/$need" ] || { echo "new_video: native tooling missing from template copy: $need — the template is not native-complete; fix the skill template, delete $DST, and re-run" >&2; exit 1; }
done

# v5 P-05 (carried over): remove the template film's FULL timing set, not
# just its audio — a fresh project must not be checkable against the
# mailed-grandma timings before voice.py runs.
rm -f "$DST/data/narration.wav" "$DST/data/mix.wav" "$DST/data/lines.json" "$DST/data/words.json" "$DST/data/words.txt" "$DST/data/cues.json"

# Native bridge skeleton: the exact layout tools/capture_native.mjs
# discovers (NATIVE_DIR default <project>/native — see
# tools/CAPTURE-NATIVE.md "Film data layout"). Directories only, plus the
# status marker: film data itself is produced by the bridge step after
# voice + words exist, never scaffolded as a fake.
mkdir -p "$DST/native/scenes/film" "$DST/native/film/assets" "$DST/renders/native-frames"
cat > "$DST/native/BRIDGE-STATUS.txt" <<'EOF'
UNBRIDGED
This project has no native film data yet. Capture (check / frames /
sheet / video) refuses, naming the missing manifest, until the bridge
step builds native/ from this project's own data — see native/README.md
in this project for the layout and the bridge commands.
EOF

# Authoring build (TypeScript compilation only — no browser is involved;
# contracts row 19: the build never needed a browser). The bridge/export tooling and the
# typecheck consume src/*.ts; editing shots.ts (or any src/*.ts) still
# needs a re-run of this build.
BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
if [ -n "$BUN" ]; then (cd "$DST" && "$BUN" run build) || { echo "build failed — fix the error, delete $DST, and re-run" >&2; exit 1; }; else echo "Bun not found: before the bridge step, install Bun (see setup.sh) and run this in the project:  cd $DST && bun run build"; fi

echo "$DST"
echo "style: tall-tale. Read $SKILL/STYLE.md, then rewrite script.json + src/shots.ts — and re-run the build after editing shots.ts (or any src/*.ts):  cd $DST && bun run build"
echo "native flow (no browser at any step):"
echo "  1. voice + words:  the skill's scripts/voice.py + scripts/words.py (Kokoro / Whisper)"
echo "  2. bridge:         build this project's native/ film data (talerender repo tools/bridge/build_bridge.py; layout in $DST/native/README.md) — until then the project is UNBRIDGED and capture refuses, naming what is missing"
echo "  3. cues:           python3 tools/cues_native.py .   (writes data/cues.json from the bridged scene data), then tools/mix.py as before"
echo "  4. check:          node tools/capture_native.mjs check"
echo "  5. review:         node tools/capture_native.mjs sheet review/all.jpg   ·   node tools/capture_native.mjs castsheet"
echo "  6. film:           node tools/capture_native.mjs video renders/$NAME.mp4   (master: x264 CRF 18, as before)"
echo "binary: set TALERENDER_BIN=/path/to/talerender (CI artifact \"talerender-binary\"), or drop the binary at $DST/native/talerender"
