"""Tall Tale v6 — music plan proposals (Agent 25).

Given a project's script.json lines + words.json word timings, propose
music SECTION boundaries for the score: intro / build / release / outro
as time ranges with intensity-curve parameters.

  python3 tools/music_plan.py [project=.] [-o data/music-plan.json]

PROPOSALS ONLY. A human or directing agent confirms (or edits) the plan;
nothing here touches script.json, cues.json or mix.py. The confirmed plan
is an input document for tools/audio_recipes.py: build_cues(plan=...)
scales recipe-placed SFX gains by the section intensity at each cue's
time, and the plan's "suggestedRecipe" names a starting recipe.

ANCHOR LAW. Every section boundary is a LINE boundary — a narration
line's start or end taken from words.json (the timing truth; words.py's
staleness gate is mirrored: words that do not cover exactly the script's
lines are a loud PlanError, never a silent estimate). The plan tiles
[line 0 start, last line end] with no gaps and no overlaps: each section
runs to the next section's first line start, so an inter-line pause
belongs to the section it follows.

Section split (n = line count), deterministic:
  n = 1   -> [full]
  n = 2   -> intro, outro
  n = 3   -> intro, build, outro
  n >= 4  -> intro = first max(1, round(n/4)) lines,
             build = up to line max(i1+1, round(0.7n)) (capped n-2),
             release = the rest except the last line, outro = last line.
Intensity endpoints are the house curve: intro 0.35->0.50, build
0.50->0.90, release 0.90->0.55, outro 0.55->0.25, full 0.50->0.40,
interpolated linearly inside each section (intensity_at).
"""
import json
import sys
from pathlib import Path

# Section intensity endpoints (from, to) — proposals, editable in the plan.
SECTION_INTENSITY = {
    'intro': (0.35, 0.50),
    'build': (0.50, 0.90),
    'release': (0.90, 0.55),
    'outro': (0.55, 0.25),
    'full': (0.50, 0.40),
}
# Suggestion hints (proposal only): script tone wins over script music.
TONE_RECIPE_HINTS = {'funny': 'comedy_light', 'amazing': 'triumph_soft',
                     'serious': 'tension_rise'}
MUSIC_RECIPE_HINTS = {'tension': 'night_unease', 'bounce': 'comedy_light',
                      'bed': 'forest_calm'}


class PlanError(ValueError):
    """The script/words pair cannot anchor a plan. Always loud."""


def line_boundaries(script, words):
    """[{i, text, start, end}] per script line, from words.json spans.

    words: [{w, line, s, e}] (words.py's shape, timing.ts TimingWord).
    Raises PlanError if any script line has no words, or words name a
    line the script does not have (stale words.json — regenerate it)."""
    lines = (script or {}).get('lines')
    if not lines:
        raise PlanError('script.json has no "lines" — nothing to anchor to')
    spans = {}
    for w in words or []:
        li = w['line']
        if li in spans:
            spans[li][0] = min(spans[li][0], float(w['s']))
            spans[li][1] = max(spans[li][1], float(w['e']))
        else:
            spans[li] = [float(w['s']), float(w['e'])]
    extra = sorted(set(spans) - set(range(len(lines))))
    if extra:
        raise PlanError(
            f'words.json names line(s) {extra} but script.json has '
            f'{len(lines)} lines — stale words.json; re-run words.py')
    missing = [i for i in range(len(lines)) if i not in spans]
    if missing:
        raise PlanError(
            f'no word timings for script line(s) {missing} — run '
            'words.py before planning music (no estimated anchors)')
    return [{'i': i, 'text': lines[i].get('text', ''),
             'start': spans[i][0], 'end': spans[i][1]}
            for i in range(len(lines))]


def _section_spans(n):
    """[(name, first_line, last_line_exclusive)] covering all n lines."""
    if n == 1:
        return [('full', 0, 1)]
    if n == 2:
        return [('intro', 0, 1), ('outro', 1, 2)]
    if n == 3:
        return [('intro', 0, 1), ('build', 1, 2), ('outro', 2, 3)]
    i1 = max(1, round(n * 0.25))
    i2 = min(n - 2, max(i1 + 1, round(n * 0.7)))
    return [('intro', 0, i1), ('build', i1, i2),
            ('release', i2, n - 1), ('outro', n - 1, n)]


def _suggest_recipe(script):
    tone = (script or {}).get('tone')
    if tone in TONE_RECIPE_HINTS:
        return TONE_RECIPE_HINTS[tone], f'script tone {tone!r}'
    music = (script or {}).get('music')
    if music in MUSIC_RECIPE_HINTS:
        return MUSIC_RECIPE_HINTS[music], f'script music {music!r}'
    return None, None


def plan_music(script, words):
    """Propose the music plan for a script + word timings. Pure.

    Returns {"kind": "music-plan", "version": 1, "duration",
             "suggestedRecipe", "suggestionBasis", "sections":
             [{name, from, to, fromLine, toLine (exclusive),
               intensityFrom, intensityTo, curve}]}.
    All from/to values are line boundaries (see module docstring)."""
    bounds = line_boundaries(script, words)
    n = len(bounds)
    sections = []
    for name, a, b in _section_spans(n):
        # A section runs from its first line's start to the NEXT
        # section's first line start (the last runs to the final line's
        # end): sections tile the film with no gaps, inter-line pauses
        # belong to the section they follow, and every boundary is
        # still a line boundary (a start, or the final end).
        end = bounds[b]['start'] if b < n else bounds[-1]['end']
        inten = SECTION_INTENSITY[name]
        sections.append({
            'name': name,
            'from': round(bounds[a]['start'], 4),
            'to': round(end, 4),
            'fromLine': a,
            'toLine': b,
            'intensityFrom': inten[0],
            'intensityTo': inten[1],
            'curve': 'linear',
        })
    recipe, basis = _suggest_recipe(script)
    return {
        'kind': 'music-plan',
        'version': 1,
        'duration': round(bounds[-1]['end'], 4),
        'suggestedRecipe': recipe,
        'suggestionBasis': basis,
        'sections': sections,
    }


def intensity_at(plan, t):
    """The plan's intensity at film time t (piecewise-linear across
    sections; clamped to the end sections outside their range)."""
    sections = (plan or {}).get('sections') or []
    if not sections:
        return 1.0
    for sec in sections:
        if sec['from'] <= t < sec['to'] or \
                (t == plan.get('duration') and t == sec['to']):
            a, b = float(sec['from']), float(sec['to'])
            u = 0.0 if b <= a else (t - a) / (b - a)
            return float(sec['intensityFrom']) + \
                (float(sec['intensityTo']) - float(sec['intensityFrom'])) * u
    if t < sections[0]['from']:
        return float(sections[0]['intensityFrom'])
    return float(sections[-1]['intensityTo'])


def main(argv):
    args = [a for a in argv[1:] if not a.startswith('-')]
    out_path = None
    for i, a in enumerate(argv):
        if a == '-o' and i + 1 < len(argv):
            out_path = argv[i + 1]
    proj = Path(args[0] if args else '.')
    try:
        script = json.loads((proj / 'script.json').read_text())
        words = json.loads((proj / 'data' / 'words.json').read_text())
    except Exception as e:
        print(f'music_plan.py: cannot read project files under {proj} '
              f'({type(e).__name__}: {e})')
        return 2
    try:
        plan = plan_music(script, words)
    except PlanError as e:
        print(f'music_plan.py: {e}')
        return 1
    text = json.dumps(plan, indent=1)
    if out_path:
        Path(out_path).write_text(text + '\n')
        print(f'music_plan: {len(plan["sections"])} sections over '
              f'{plan["duration"]:.2f} s -> {out_path} '
              f'(proposal — confirm before use)')
    else:
        print(text)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
