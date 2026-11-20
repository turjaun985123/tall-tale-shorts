#!/bin/bash
# Scaffold and strictly check a shipped Chrome-rendered example.
set -eu
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
EXAMPLES_DIR="$SKILL/library/examples"
USAGE="usage: bash scripts/run_example.sh <example> [--dir <parent>]"
ARG="${1:?$USAGE}"; shift
PARENT="$HOME/faceless-shorts"
while [ $# -gt 0 ]; do
  case "$1" in
    --dir) PARENT="${2:?$USAGE}"; shift 2 ;;
    *) echo "run_example: unknown option $1" >&2; exit 2 ;;
  esac
done
EX_DIR=""
if [ -d "$EXAMPLES_DIR/$ARG" ]; then
  EX_DIR="$EXAMPLES_DIR/$ARG"
else
  for d in "$EXAMPLES_DIR"/"$ARG"*/; do
    [ -d "$d" ] || continue
    if [ -n "$EX_DIR" ]; then echo "run_example: prefix '$ARG' is ambiguous" >&2; exit 2; fi
    EX_DIR="${d%/}"
  done
fi
[ -n "$EX_DIR" ] || { echo "run_example: no shipped example matches '$ARG'" >&2; exit 2; }
NAME="$(basename "$EX_DIR")"
PROJ="$PARENT/$NAME"
fail() { echo "RUN_EXAMPLE: FAIL ($NAME) — $1" >&2; exit 1; }

bash "$SKILL/scripts/new_video.sh" "$NAME" --dir "$PARENT" || fail "scaffold failed"
cp "$EX_DIR/script.json" "$PROJ/script.json" \
  && cp "$EX_DIR/src/shots.ts" "$PROJ/src/shots.ts" \
  && cp "$EX_DIR"/data/* "$PROJ/data/" || fail "example overlay failed"
BUN="$(command -v bun || true)"
if [ -z "$BUN" ] && [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; fi
[ -n "$BUN" ] || fail "Bun not found; install Bun to build the TypeScript project"
(cd "$PROJ" && "$BUN" run build) || fail "bun run build failed"
(cd "$PROJ" && CAP_CHECK=strict node tools/capture.mjs check) || fail "strict Chrome capture check failed"
echo "RUN_EXAMPLE: PASS ($NAME) -> $PROJ"
