#!/bin/bash
# Start a new Tall Tale video from this skill's template — CHROME edition
# (two-editions packaging).
#   bash new_video.sh <short-name> [--dir <parent>]     → ~/faceless-shorts/<short-name>/
#
# The scaffold this script produces is Chrome-wired:
#   * capture is tools/capture.mjs (headless Chrome + GPU ANGLE) with
#     tools/capture.ts (its Bun port), tools/perf_probe.mjs,
#     tools/CAPTURE-CHROME.md and the browser pages index.html /
#     sheet.html / castsheet.html — all asserted present below;
#   * capture reads the project's built page directly in Chrome.
set -eu
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
USAGE="usage: new_video.sh <short-name> [--dir <parent>]"
NAME="${1:?$USAGE}"; shift
PARENT="$HOME/faceless-shorts"
while [ $# -gt 0 ]; do case "$1" in --dir) PARENT="${2:?}"; shift 2 ;; *) echo "unknown option $1" >&2; exit 2 ;; esac; done
SRC="$SKILL/template"
DST="$PARENT/$NAME"
[ -e "$DST" ] && { echo "$DST already exists: pick another name" >&2; exit 2; }
mkdir -p "$PARENT"; cp -R "$SRC" "$DST"; mkdir -p "$DST/renders" "$DST/review" "$DST/.tall-tale"
printf '%s\n' "$SKILL" > "$DST/.tall-tale/skill-root"
# Keep the opt-in storyboard compiler self-contained in the generated project.
cp "$SKILL/library/schemas/storyboard.schema.json" "$DST/tools/storyboard.schema.json"

# Chrome tooling assertion: a template without the full Chrome capture
# set is broken — fail here, at scaffold time, not at first capture.
# The template must contain the complete Chrome capture toolchain.
for need in \
  tools/capture.mjs \
  tools/capture.ts \
  tools/perf_probe.mjs \
  tools/render_thumbs.mjs \
  tools/CAPTURE-CHROME.md \
  .github/workflows/short.yml \
  requirements-ci.txt \
  index.html \
  sheet.html \
  castsheet.html \
  thumb.html \
  src/thumb.ts ; do
  [ -f "$DST/$need" ] || { echo "new_video: Chrome tooling missing from template copy: $need — the template is not Chrome-complete; fix the skill template, delete $DST, and re-run" >&2; exit 1; }
done

# Keep the generated public project self-contained for its Actions review
# and render workflow; the skill itself remains the canonical script source.
cp "$SKILL/scripts/voice.py" "$DST/tools/voice.py"
cp "$SKILL/scripts/words.py" "$DST/tools/words.py"
[ -s "$DST/tools/voice.py" ] && [ -s "$DST/tools/words.py" ] || { echo "new_video: voice/word tools missing from generated project" >&2; exit 1; }
cp "$SKILL/docs/PROJECT-CI.md" "$DST/CI.md"

# v5 P-05 (carried over): remove the template film's FULL timing set, not
# just its audio — a fresh project must not be checkable against the
# mailed-grandma timings before voice.py runs.
rm -f "$DST/data/narration.wav" "$DST/data/mix.wav" "$DST/data/lines.json" "$DST/data/words.json" "$DST/data/words.txt" "$DST/data/cues.json"

# Authoring build (TypeScript compilation — this produces build/main.js,
# build/sheet.js AND build/castsheet.js; the castsheet bundle is generated,
# never shipped, and capture.mjs castsheet pre-flights on its existence).
BUN=""; if command -v bun >/dev/null 2>&1; then BUN="$(command -v bun)"; elif [ -x "$HOME/.bun/bin/bun" ]; then BUN="$HOME/.bun/bin/bun"; elif [ -x /opt/hatch-image/bin/bun ]; then BUN=/opt/hatch-image/bin/bun; fi
if [ -n "$BUN" ]; then (cd "$DST" && "$BUN" run build) || { echo "build failed — fix the error, delete $DST, and re-run" >&2; exit 1; }; else echo "Bun not found: before the first capture, install Bun (see setup.sh) and run this in the project:  cd $DST && bun run build"; fi

echo "$DST"
echo "style: tall-tale. Read $SKILL/STYLE.md, then rewrite script.json + src/shots.ts — capture rebuilds edited TypeScript before Chrome starts (or run: cd $DST && bun run build)"
echo "chrome flow (headless Chrome + GPU ANGLE; no bridge at any step):"
echo "  1. voice + words:  python tools/voice.py . && python tools/words.py . (Kokoro / Whisper)"
echo "  2. cues:           node tools/capture.mjs cues   (writes data/cues.json from the page), then tools/mix.py as before"
echo "  3. check:          node tools/capture.mjs check   (read its 'capture: gl_renderer=' line — gpu=yes is the GPU proof)"
echo "  4. local review:   node tools/capture.mjs sheet review/all.jpg · castsheet review/cast · node tools/render_thumbs.mjs"
echo "  5. CI review:      git push runs strict scene/audio review and uploads the review artifact (no MP4 yet)"
echo "  6. final video:    after user approval, Actions -> Tall Tale short review and render -> Run workflow -> render_video=true"
echo "public repo: cd $DST && git init -b main && git add . && git commit -m 'Start $NAME Tall Tale short'"
echo "             gh repo create codevideccooddee/$NAME --public --source=. --remote=origin --push"
echo "browser: set CHROME=/path/to/chrome to override discovery; CHROME_FLAGS overrides the GPU default flags (see tools/CAPTURE-CHROME.md)"
