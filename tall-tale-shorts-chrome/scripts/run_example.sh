#!/bin/bash
# run_example.sh — take a shipped library example to a runnable,
# checked project in ONE command (v7 P2 Seat 6; b2-19 P3/F2).
#
# Every example README used to prescribe the overlay in prose ("Copy
# script.json, src/shots.ts and data/ into a fresh template copy,
# then the usual pipeline") — the overlay Finn's DoD agent had to
# infer by hand, and the step whose absence let D4 ship. This script
# performs exactly those legs, in the gate's order, and fails loudly
# at the first leg that fails:
#
#   1. SCAFFOLD  scripts/new_video.sh <name> --dir <parent>
#   2. OVERLAY   the example's script.json + src/shots.ts + data/
#   3. BUILD     bun run build
#   4. BRIDGE    if the example ships scenes/*.scene.json: the
#                TaleRender bridge builder (--force: the scaffold
#                always contains the template's native/ skeleton —
#                the G-1 lesson) into the project's native/
#   5. STRICT    CAP_CHECK=strict RENDERER=native
#                node tools/capture_native.mjs check
#
# An example with no scenes/ is NOT bridged: legs 1–3 run, then the
# script stops with a named refusal (exit 1) instead of letting the
# strict check fail opaquely — an unbridged example is a known state,
# not a surprise.
#
# Usage: bash scripts/run_example.sh <example> [--dir <parent>]
#   <example>  directory name (ex06-finn-pip) or prefix (ex06)
#   --dir      parent for the scaffold (default: ~/faceless-shorts,
#              new_video.sh's own default)
# Env: TALERENDER_BIN, TALERENDER_REPO — as in scripts/selftest.sh.
# Exit: 0 = all legs pass (project left in place, path printed);
#       1 = a leg failed (named); 2 = usage error.
set -u
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
EXAMPLES_DIR="$SKILL/library/examples"
USAGE="usage: bash scripts/run_example.sh <example> [--dir <parent>]"

ARG="${1:?$USAGE}"; shift
PARENT="$HOME/faceless-shorts"
while [ $# -gt 0 ]; do case "$1" in
  --dir) PARENT="${2:?$USAGE}"; shift 2 ;;
  *) echo "run_example: unknown option $1" >&2; exit 2 ;;
esac; done

# Resolve the example: exact directory name, or unique exNN prefix.
EX_DIR=""
if [ -d "$EXAMPLES_DIR/$ARG" ]; then
  EX_DIR="$EXAMPLES_DIR/$ARG"
else
  for d in "$EXAMPLES_DIR"/"$ARG"*/; do
    [ -d "$d" ] || continue
    if [ -n "$EX_DIR" ]; then
      echo "run_example: prefix '$ARG' is ambiguous" >&2; exit 2
    fi
    EX_DIR="${d%/}"
  done
fi
[ -n "$EX_DIR" ] || { echo "run_example: no shipped example matches '$ARG' (looked in $EXAMPLES_DIR)" >&2; exit 2; }
NAME="$(basename "$EX_DIR")"
PROJ="$PARENT/$NAME"

fail() { echo "RUN_EXAMPLE: FAIL ($NAME) — leg $1: $2" >&2; exit 1; }

# 1 · scaffold
bash "$SKILL/scripts/new_video.sh" "$NAME" --dir "$PARENT" \
  || fail scaffold "new_video.sh failed (does $PROJ already exist?)"
echo "run_example: scaffold OK -> $PROJ"

# 2 · overlay (the README-prescribed copy)
cp "$EX_DIR/script.json" "$PROJ/script.json" \
  && cp "$EX_DIR/src/shots.ts" "$PROJ/src/shots.ts" \
  && cp "$EX_DIR"/data/* "$PROJ/data/" \
  || fail overlay "copying script.json / src/shots.ts / data/ failed"
echo "run_example: overlay OK"

# 3 · build
BUN="$(command -v bun || true)"
if [ -z "$BUN" ] && [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; fi
if [ -z "$BUN" ]; then BUN="$HOME/.bun/bin/bun"; fi
(cd "$PROJ" && "$BUN" run build) || fail build "bun run build failed"
echo "run_example: build OK"

# 4 · bridge (only when the example ships a transcription)
REPO="${TALERENDER_REPO:-$HOME/workspace/talerender}"
BUILDER="$REPO/tools/bridge/build_bridge.py"
if ls "$EX_DIR"/scenes/*.scene.json >/dev/null 2>&1; then
  [ -f "$BUILDER" ] || fail bridge "bridge builder not found at $BUILDER (set TALERENDER_REPO)"
  python3 "$BUILDER" --project "$PROJ" --scenes "$EX_DIR/scenes" --force \
    || fail bridge "build_bridge.py failed (see its output above)"
  echo "run_example: bridge OK"
else
  echo "run_example: $NAME ships no scenes/*.scene.json — it is not bridged," >&2
  echo "run_example: so the strict check cannot execute on it (D4 class)." >&2
  fail bridge "example not bridged (no transcription shipped)"
fi

# 5 · strict check
(cd "$PROJ" && CAP_CHECK=strict RENDERER=native node tools/capture_native.mjs check) \
  || fail strict "capture_native.mjs check failed (see its output above)"
echo "run_example: strict check OK"
echo "RUN_EXAMPLE: PASS ($NAME) -> $PROJ"
exit 0
