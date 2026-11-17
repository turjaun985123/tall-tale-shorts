#!/bin/bash
# Agent 05 staged example (COMMON RULES section 8): the project_state
# lifecycle on a throwaway fake project -- init, simulate + stamp every
# stage, prove FRESH, edit script.json, watch the staleness propagate,
# and print the minimal resume plan. QA can run this as-is; it needs no
# captures and touches nothing outside its mktemp dir.
#   bash tests/05/example_walkthrough.sh
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
TOOL="$HERE/../../template/tools/project_state.py"
D="$(mktemp -d)"; trap 'rm -rf "$D"' EXIT
P="$D/proj"; S="$D/skill"
mkdir -p "$P/src" "$P/tools" "$P/data" "$P/build" "$P/review" "$P/renders" "$S/scripts"
printf -- '---\nversion: 9.9\n---\n' > "$S/SKILL.md"
echo '# voice' > "$S/scripts/voice.py"; echo '# words' > "$S/scripts/words.py"
echo '{"lines":[{"text":"hi"}]}' > "$P/script.json"
echo '{"scripts":{"build":"bun build"}}' > "$P/package.json"
echo '// shots' > "$P/src/shots.ts"
echo '// capture' > "$P/tools/capture.mjs"
echo '# mix' > "$P/tools/mix.py"; echo '# lint' > "$P/tools/script_lint.py"
PS="python3 $TOOL --project $P --skill $S"

$PS init
$PS stamp script
echo '// bundle' > "$P/build/main.js";            $PS stamp build
echo WAV > "$P/data/narration.wav"; echo '{}' > "$P/data/lines.json"; $PS stamp voice
echo '[]' > "$P/data/words.json"; echo '' > "$P/data/words.txt";      $PS stamp words
echo '{"duration":1,"cues":[]}' > "$P/data/cues.json";                $PS stamp cues
echo MIX > "$P/data/mix.wav";                     $PS stamp mix
$PS stamp check
echo JPG > "$P/review/all.jpg";                   $PS stamp sheet
echo MP4 > "$P/renders/film.mp4";                 $PS stamp video
echo "--- status after the full chain:"; $PS status
$PS verify
echo "--- now the author edits script.json (one line changed):"
echo '{"lines":[{"text":"EDITED"}]}' > "$P/script.json"
$PS status
echo "--- minimal resume plan to reach the master:"
$PS resume --to video
echo "--- and the gate verdict now:"
$PS verify || echo "verify exit $? (expected 1: chain no longer fresh)"
