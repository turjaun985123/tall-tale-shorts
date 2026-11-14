"""Agent 25 — music_plan.py tests (stdlib unittest only), incl. the
end-to-end: script + words -> plan -> audio_recipes.build_cues(plan=...).

Run:  python3 tests/25/test_music_plan.py
"""
import importlib.util
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parents[1] / 'template' / 'tools'


def _load(name):
    spec = importlib.util.spec_from_file_location(name, TOOLS / f'{name}.py')
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


mp = _load('music_plan')
ar = _load('audio_recipes')


def make_project(n_lines, tone=None, music=None):
    """Deterministic fixture: line i runs [i*5 + 0.4, i*5 + 3.9], 3 words."""
    script = {'lines': [{'text': f'Line number {i} here.'}
                        for i in range(n_lines)]}
    if tone:
        script['tone'] = tone
    if music:
        script['music'] = music
    words = []
    for i in range(n_lines):
        s0 = i * 5.0 + 0.4
        for k in range(3):
            words.append({'w': f'w{i}{k}', 'line': i,
                          's': s0 + k * 1.1, 'e': s0 + k * 1.1 + 0.9})
    return script, words


class BoundaryTest(unittest.TestCase):
    def test_boundaries_are_line_boundaries(self):
        script, words = make_project(8)
        plan = mp.plan_music(script, words)
        allowed = set()
        for b in mp.line_boundaries(script, words):
            allowed.add(round(b['start'], 4))
            allowed.add(round(b['end'], 4))
        for sec in plan['sections']:
            self.assertIn(sec['from'], allowed)
            self.assertIn(sec['to'], allowed)

    def test_sections_tile_without_gaps(self):
        script, words = make_project(8)
        plan = mp.plan_music(script, words)
        bounds = mp.line_boundaries(script, words)
        secs = plan['sections']
        self.assertEqual([s['name'] for s in secs],
                         ['intro', 'build', 'release', 'outro'])
        self.assertEqual(secs[0]['from'], round(bounds[0]['start'], 4))
        for a, b in zip(secs, secs[1:]):
            self.assertEqual(a['to'], b['from'])
        self.assertEqual(secs[-1]['to'], plan['duration'])
        self.assertEqual(plan['duration'], round(bounds[-1]['end'], 4))
        # line spans: 8 lines -> intro 2, build up to line 6 (exclusive), release 1, outro 1
        self.assertEqual([(s['fromLine'], s['toLine']) for s in secs],
                         [(0, 2), (2, 6), (6, 7), (7, 8)])

    def test_small_line_counts_degrade(self):
        for n, names in ((1, ['full']), (2, ['intro', 'outro']),
                         (3, ['intro', 'build', 'outro'])):
            script, words = make_project(n)
            plan = mp.plan_music(script, words)
            self.assertEqual([s['name'] for s in plan['sections']], names)

    def test_intensity_endpoints_and_midpoint(self):
        script, words = make_project(8)
        plan = mp.plan_music(script, words)
        intro = plan['sections'][0]
        self.assertEqual(mp.intensity_at(plan, intro['from']),
                         intro['intensityFrom'])
        mid = (intro['from'] + intro['to']) / 2
        self.assertAlmostEqual(
            mp.intensity_at(plan, mid),
            (intro['intensityFrom'] + intro['intensityTo']) / 2)
        self.assertEqual(mp.intensity_at(plan, plan['duration']),
                         plan['sections'][-1]['intensityTo'])
        self.assertEqual(mp.intensity_at(None, 3.0), 1.0)

    def test_recipe_suggestion_hints(self):
        script, words = make_project(4, tone='funny')
        self.assertEqual(mp.plan_music(script, words)['suggestedRecipe'],
                         'comedy_light')
        script, words = make_project(4, music='tension')
        self.assertEqual(mp.plan_music(script, words)['suggestedRecipe'],
                         'night_unease')
        script, words = make_project(4)
        self.assertIsNone(mp.plan_music(script, words)['suggestedRecipe'])


class StalenessTest(unittest.TestCase):
    def test_missing_line_words_is_loud(self):
        script, words = make_project(4)
        words = [w for w in words if w['line'] != 2]
        with self.assertRaises(mp.PlanError):
            mp.plan_music(script, words)

    def test_extra_line_words_is_loud(self):
        script, words = make_project(3)
        words.append({'w': 'ghost', 'line': 7, 's': 99.0, 'e': 99.4})
        with self.assertRaises(mp.PlanError):
            mp.plan_music(script, words)

    def test_empty_script_is_loud(self):
        with self.assertRaises(mp.PlanError):
            mp.plan_music({'lines': []}, [])


class EndToEndTest(unittest.TestCase):
    def test_plan_feeds_the_builder(self):
        script, words = make_project(8, tone='funny')
        plan = mp.plan_music(script, words)
        self.assertEqual(plan['suggestedRecipe'], 'comedy_light')
        windows = ar.windows_from_words(words)
        events = [{'t': 12.0, 'cue': 'pop'},      # inside build (lines 2-5)
                  {'t': 37.0, 'cue': 'pop'}]      # inside outro (line 7)
        out = ar.build_cues(plan['suggestedRecipe'], events,
                            voice_windows=windows, plan=plan,
                            duration=plan['duration'])
        pops = [c for c in out['cues'] if c['type'] == 'pop']
        self.assertEqual(len(pops), 2)
        # both pops sit inside narration windows (equal ducking), so the
        # section intensity decides: build at t=12 (~0.53) beats outro at
        # t=37 (~0.41)
        self.assertGreater(pops[0]['gain'], pops[1]['gain'])
        # every emitted cue is still a legal mix.py cue
        for c in out['cues']:
            self.assertIn(c['type'], ar.FX_LEVEL_DB)


if __name__ == '__main__':
    unittest.main(verbosity=2)
