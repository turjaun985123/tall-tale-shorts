#!/bin/bash
# Start a new Tall Tale video from this skill's template (engine + shots + script), so it renders straight away.
#   bash new_video.sh <short-name> [--dir <parent>]     → ~/faceless-shorts/<short-name>/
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
# v5 P-05: remove the template film's FULL timing set, not just its audio — a fresh
# project must not be checkable against the mailed-grandma timings before voice.py runs.
rm -f "$DST/data/narration.wav" "$DST/data/mix.wav" "$DST/data/lines.json" "$DST/data/words.json" "$DST/data/words.txt" "$DST/data/cues.json"
BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
if [ -n "$BUN" ]; then (cd "$DST" && "$BUN" run build) || { echo "build failed — fix the error, delete $DST, and re-run" >&2; exit 1; }; else echo "Bun not found: before the first capture, install Bun (see setup.sh) and run this in the project:  cd $DST && bun run build"; fi
echo "$DST"
echo "style: tall-tale. Read $SKILL/STYLE.md, then rewrite script.json + src/shots.ts — and re-run the build after editing shots.ts (or any src/*.ts):  cd $DST && bun run build"
