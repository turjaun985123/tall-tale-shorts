"""Agent 25 — audio_recipes.py tests (stdlib unittest only).

Run:  python3 -m unittest discover -s tests/25 -v
  or: python3 tests/25/test_audio_recipes.py
"""
import importlib.util
import json
import re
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


ar = _load('audio_recipes')

FIXTURE = json.loads((HERE / 'example_events.json').read_text())
EVENTS = FIXTURE['events']


def peak_sum_at(cues, t):
    """Recompute the SFX bus peak at time t from EMITTED cues only."""
    tot = 0.0
    for c in cues:
        d = c.get('dur') or ar.FX_DURATION[c['type']]
        if c['t'] <= t < c['t'] + d:
            tot += 0.9 * 10 ** (ar.FX_LEVEL_DB[c['type']] / 20) \
                * c.get('gain', 1.0)
    return tot


def worst_peak(cues):
    edges = sorted({c['t'] for c in cues}
                   | {c['t'] + (c.get('dur') or ar.FX_DURATION[c['type']])
                      for c in cues})
    return max((peak_sum_at(cues, (a + b) / 2)
                for a, b in zip(edges, edges[1:])), default=0.0)


class VocabularyDriftTest(unittest.TestCase):
    """audio_recipes' tables must mirror mix.py — mix.py is the truth."""

    @classmethod
    def setUpClass(cls):
        cls.src = (TOOLS / 'mix.py').read_text()

    def _dict_keys(self, name):
        m = re.search(name + r' = dict\(([^)]*)\)', self.src)
        self.assertIsNotNone(m, f'{name} dict not found in mix.py')
        return dict(re.findall(r'(\w+)=(-?\d+|[\w.]+)', m.group(1)))

    def test_fx_names_match_mix_py(self):
        fx = self._dict_keys('FX')
        self.assertEqual(sorted(fx), ar.FX_NAMES)
        self.assertEqual(len(fx), 27)

    def test_levels_match_mix_py(self):
        lvl = {k: int(v) for k, v in self._dict_keys('LEVEL').items()}
        self.assertEqual(lvl, ar.FX_LEVEL_DB)

    def test_music_styles_exist_in_mix_py(self):
        for style in ('bed', 'bounce', 'tension'):
            self.assertIn(f'def music_{style}(', self.src)


class ValidationTest(unittest.TestCase):
    """Unknown names are hard errors listing the valid set — never skips."""

    def test_unknown_event_is_loud(self):
        with self.assertRaises(ar.RecipeError) as cm:
            ar.build_cues('forest_calm', [{'t': 1.0, 'cue': 'explode'}],
                          duration=10)
        msg = str(cm.exception)
        self.assertIn('explode', msg)
        self.assertIn('whoosh', msg)          # valid FX are listed
        self.assertIn('takeoff', msg)         # mapped events are listed

    def test_unknown_recipe_id_is_loud(self):
        with self.assertRaises(ar.RecipeError) as cm:
            ar.build_cues('silent_movie', [], duration=10)
        self.assertIn('forest_calm', str(cm.exception))

    def test_bad_fx_in_rule_is_loud(self):
        bad = {'music': {'style': 'bed'},
               'rules': {'land': {'fx': 'kazoo', 'gain': 1.0}}}
        with self.assertRaises(ar.RecipeError) as cm:
            ar.build_cues(bad, [{'t': 1.0, 'cue': 'land'}], duration=10)
        self.assertIn('kazoo', str(cm.exception))
        self.assertIn('valid FX', str(cm.exception))

    def test_bad_music_style_is_loud(self):
        bad = {'music': {'style': 'orchestra'},
               'rules': {'land': {'fx': 'thud', 'gain': 1.0}}}
        with self.assertRaises(ar.RecipeError) as cm:
            ar.build_cues(bad, [], duration=10)
        self.assertIn('valid music styles', str(cm.exception))

    def test_unknown_base_cue_type_is_loud(self):
        base = {'duration': 10, 'cues': [{'t': 1.0, 'type': 'laser'}]}
        with self.assertRaises(ar.RecipeError) as cm:
            ar.build_cues('forest_calm', [], base_cues=base)
        self.assertIn('laser', str(cm.exception))

    def test_envelope_on_fixed_length_synth_is_loud(self):
        bad = {'music': {'style': 'bed'},
               'rules': {'land': {'fx': 'thud', 'gain': 1.0,
                                  'envelope': {'attack': 0.2}}}}
        with self.assertRaises(ar.RecipeError):
            ar.build_cues(bad, [{'t': 1.0, 'cue': 'land'}], duration=10)

    def test_all_shipped_recipes_validate(self):
        self.assertEqual(ar.validate_all(), sorted(ar.RECIPES))
        self.assertEqual(len(ar.RECIPES), 7)


class PlacementTest(unittest.TestCase):
    """Every recipe places a cue on every real clip event, on the anchor."""

    def test_placement_lands_on_anchor_events(self):
        for rid, rec in sorted(ar.RECIPES.items()):
            events = [{'t': 20.0, 'cue': name}
                      for name in ar.EVENT_VOCABULARY]
            out = ar.build_cues(rid, events, duration=30)
            for name in ar.EVENT_VOCABULARY:
                fx = rec['rules'][name]['fx']
                off = rec['rules'][name].get('offset', 0.0)
                want = max(0.0, 20.0 + off)
                hits = [c for c in out['cues']
                        if c['type'] == fx and abs(c['t'] - want) <= 0.05]
                self.assertTrue(
                    hits, f'{rid}: no {fx} cue within 0.05 s of {want} '
                          f'for event {name}')

    def test_event_gain_multiplies_rule_gain(self):
        out = ar.build_cues('comedy_light',
                            [{'t': 5.0, 'cue': 'pop', 'gain': 0.5}],
                            duration=10)
        cue = [c for c in out['cues'] if c['type'] == 'pop'][0]
        self.assertAlmostEqual(cue['gain'], 0.5)   # rule 1.0 x event 0.5

    def test_fx_named_event_passes_through_without_rule(self):
        rec = {'music': {'style': 'bed'},
               'rules': {'land': {'fx': 'thud', 'gain': 1.0}}}
        out = ar.build_cues(rec, [{'t': 3.0, 'cue': 'whoosh'}],
                            duration=10)
        self.assertEqual([(c['t'], c['type']) for c in out['cues']],
                         [(3.0, 'whoosh')])

    def test_negative_offset_clamps_to_zero(self):
        out = ar.build_cues('forest_calm',
                            [{'t': 0.02, 'cue': 'takeoff'}], duration=10)
        whoosh = [c for c in out['cues'] if c['type'] == 'whoosh'][0]
        self.assertEqual(whoosh['t'], 0.0)

    def test_pulse_grid_is_deterministic(self):
        out = ar.build_cues('forest_calm', [], duration=30)
        chirps = [c['t'] for c in out['cues'] if c['type'] == 'chirp']
        self.assertEqual(chirps, [2.0, 8.5, 15.0, 21.5, 28.0])


class DeterminismTest(unittest.TestCase):
    def test_same_inputs_same_output(self):
        base = {'duration': 40, 'cues': [{'t': 1.0, 'type': 'ding',
                                          'gain': 0.5}]}
        a = ar.build_cues('tension_rise', EVENTS, base_cues=base)
        b = ar.build_cues('tension_rise', EVENTS, base_cues=base)
        self.assertEqual(a, b)
        self.assertEqual(json.dumps(a), json.dumps(b))

    def test_input_order_does_not_matter(self):
        a = ar.build_cues('chase_pulse', EVENTS, duration=40)
        b = ar.build_cues('chase_pulse', list(reversed(EVENTS)),
                          duration=40)
        self.assertEqual(a, b)

    def test_recipes_json_round_trip(self):
        rt = json.loads(json.dumps(ar.RECIPES))
        self.assertEqual(rt, ar.RECIPES)          # recipes are pure data
        base = {'duration': 40, 'cues': []}
        a = ar.build_cues('forest_calm', EVENTS, base_cues=base)
        b = ar.build_cues(rt['forest_calm'], EVENTS, base_cues=base)
        self.assertEqual(a['cues'], b['cues'])    # -> same cues
        self.assertEqual(a['duration'], b['duration'])


class DuckingMathTest(unittest.TestCase):
    def test_voice_window_scales_placed_gain(self):
        ev = [{'t': 5.0, 'cue': 'takeoff'}]
        free = ar.build_cues('forest_calm', ev, duration=20)
        ducked = ar.build_cues('forest_calm', ev, duration=20,
                               voice_windows=[[4.0, 6.0]])
        g_free = [c for c in free['cues'] if c['type'] == 'whoosh'][0]['gain']
        g_duck = [c for c in ducked['cues']
                  if c['type'] == 'whoosh'][0]['gain']
        self.assertAlmostEqual(g_duck / g_free, 0.75)   # forest voiceDuck

    def test_windows_from_words_merges_line_spans(self):
        words = [{'w': 'a', 'line': 0, 's': 1.0, 'e': 1.3},
                 {'w': 'b', 'line': 0, 's': 1.35, 'e': 1.8},
                 {'w': 'c', 'line': 1, 's': 2.5, 'e': 2.9}]
        self.assertEqual(ar.windows_from_words(words),
                         [[1.0, 1.8], [2.5, 2.9]])

    def test_overlap_stack_is_trimmed_to_ceiling(self):
        events = [{'t': 5.0, 'cue': 'fall-impact'} for _ in range(10)]
        out = ar.build_cues('comedy_light', events, duration=20)
        self.assertLess(out['report']['busTrim'], 1.0)
        self.assertGreater(out['report']['busPeakBeforeTrim'], 1.0)
        self.assertLessEqual(worst_peak(out['cues']), 1.0 + 1e-3)

    def test_no_trim_when_under_ceiling(self):
        out = ar.build_cues('comedy_light',
                            [{'t': 5.0, 'cue': 'fall-impact'}], duration=20)
        self.assertEqual(out['report']['busTrim'], 1.0)
        self.assertLessEqual(worst_peak(out['cues']), 1.0)

    def test_base_cues_over_ceiling_is_an_error_not_a_trim(self):
        base = {'duration': 20,
                'cues': [{'t': 5.0, 'type': 'slam'} for _ in range(8)]}
        with self.assertRaises(ar.RecipeError):
            ar.build_cues('forest_calm', [], base_cues=base)

    def test_base_cues_pass_through_untouched(self):
        base = {'duration': 40,
                'cues': [{'t': 1.0, 'type': 'ding', 'gain': 0.5}]}
        out = ar.build_cues('forest_calm', EVENTS, base_cues=base)
        ding = [c for c in out['cues'] if c['type'] == 'ding'][0]
        self.assertEqual(ding, {'t': 1.0, 'type': 'ding', 'gain': 0.5})

    def test_envelope_staircase_traces_the_shape(self):
        out = ar.build_cues('tension_rise',
                            [{'t': 10.0, 'cue': 'inhale'}], duration=30)
        subs = [c for c in out['cues'] if c['type'] == 'inhale']
        self.assertEqual(len(subs), 7)                    # 1.4 s / 0.2 s
        gains = [c['gain'] for c in subs]
        # attack is 0.9 of the 1.4 s swell, so the ramp climbs through
        # index 4 before the short release — monotonic up, then down.
        self.assertEqual(gains, sorted(gains[:5]) + [gains[5], gains[6]])
        self.assertLess(gains[0], gains[4])
        self.assertEqual(gains[4], max(gains))            # plateau peak
        self.assertEqual(gains[5], max(gains))
        self.assertLess(gains[-1], gains[4])              # release falls
        self.assertAlmostEqual(subs[0]['t'], 9.9)         # offset -0.1
        self.assertAlmostEqual(sum(c['dur'] for c in subs), 1.4)

    def test_plan_intensity_scales_gains(self):
        plan = {'duration': 20, 'sections': [
            {'name': 'intro', 'from': 0.0, 'to': 20.0,
             'intensityFrom': 0.5, 'intensityTo': 0.5, 'curve': 'linear'}]}
        ev = [{'t': 5.0, 'cue': 'pop'}]
        plain = ar.build_cues('comedy_light', ev, duration=20)
        scaled = ar.build_cues('comedy_light', ev, duration=20, plan=plan)
        g0 = [c for c in plain['cues'] if c['type'] == 'pop'][0]['gain']
        g1 = [c for c in scaled['cues'] if c['type'] == 'pop'][0]['gain']
        self.assertAlmostEqual(g1 / g0, 0.5)

    def test_output_is_mix_py_shaped(self):
        out = ar.build_cues('forest_calm', EVENTS,
                            base_cues={'duration': 40, 'cues': []})
        self.assertEqual(out['duration'], 40)
        for c in out['cues']:
            self.assertIn(c['type'], ar.FX_LEVEL_DB)
            self.assertIsInstance(c['t'], float)
            self.assertLessEqual(set(c), {'t', 'type', 'gain', 'dur', 'pan'})
        ts = [c['t'] for c in out['cues']]
        self.assertEqual(ts, sorted(ts))
        self.assertEqual(out['music']['scriptValue'], 'bed')


if __name__ == '__main__':
    unittest.main(verbosity=2)
