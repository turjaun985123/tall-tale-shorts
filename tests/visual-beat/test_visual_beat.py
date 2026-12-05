#!/usr/bin/env python3
"""v7.5 visual-beat tests: the "show, don't narrate" script_lint checks.

VISUAL-MISSING (FAIL) — every script.json line must carry a "visual"
string of at least 4 words naming the on-screen EVENT for that line.
VISUAL-STATIC (FAIL) — a "visual" with no action verb (only static
posing/talking, e.g. "he stands and talks to camera") is not an event.

Plain stdlib unittest (no pytest), in the tests/v73 style. The lint
module is imported from template/tools and driven in-process via
run_lint in script mode; assertions filter the result list to the two
VISUAL-* codes, so unrelated checks cannot leak into these verdicts.

Run: python3 -m unittest discover -s tests/visual-beat -v  (skill root)
"""
import importlib.util
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
LINT = SKILL / 'template' / 'tools' / 'script_lint.py'

_spec = importlib.util.spec_from_file_location('script_lint', LINT)
lint = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(lint)


def make_script(visuals):
    """A minimal template-like script. `visuals` is one entry per line:
    a string for the line's "visual" field, or None to omit the field."""
    texts = [
        'In 1914, a girl crossed the whole town alone',
        'She reached the office before the morning rush',
        'And the whole room stopped to stare at her',
    ]
    lines = []
    for text, visual in zip(texts, visuals):
        ln = {'text': text, 'caps': text}
        if visual is not None:
            ln['visual'] = visual
        lines.append(ln)
    return {
        'title': 'Visual Beat Fixture',
        'voice': 'am_michael',
        'speed': 1.05,
        'tone': 'funny',
        'music': 'bounce',
        'sources': ["Fixture Press, 'Visual Beat Fixture' (synthetic test data)"],
        'lines': lines,
    }


def run(S):
    tl_lines, tl_words = lint.estimate_timeline(S)
    R, _meta = lint.run_lint(S, 'script', tl_lines, tl_words, None, None, False)
    return R


def by_code(R, code):
    return [r for r in R if r['code'] == code]


# Action visuals exercising the normalisation: plain -s (walks),
# -ies -> -y (carries), -s (swings), irregular past (froze) and
# doubled-consonant -ed (popped -> pop).
ACTION_VISUALS = [
    'The family walks down the street toward the post office',
    'The clerk carries a parcel and the scale needle swings',
    'The boss froze as the big stamp popped down hard',
]


class VisualMissingTests(unittest.TestCase):
    def test_missing_visual_fails_visual_missing(self):
        visuals = list(ACTION_VISUALS)
        visuals[1] = None  # line 2 carries no "visual" field at all
        R = run(make_script(visuals))
        missing = by_code(R, 'VISUAL-MISSING')
        self.assertEqual(len(missing), 1)
        self.assertEqual(missing[0]['level'], 'FAIL')
        self.assertEqual(missing[0]['line'], 2)
        # a missing visual is reported once, not again as static
        self.assertEqual(by_code(R, 'VISUAL-STATIC'), [])

    def test_short_visual_fails_visual_missing(self):
        visuals = list(ACTION_VISUALS)
        visuals[0] = 'She runs'  # an action, but under the 4-word floor
        R = run(make_script(visuals))
        missing = by_code(R, 'VISUAL-MISSING')
        self.assertEqual(len(missing), 1)
        self.assertEqual(missing[0]['level'], 'FAIL')
        self.assertEqual(missing[0]['line'], 1)


class VisualStaticTests(unittest.TestCase):
    def test_static_visual_fails_visual_static(self):
        visuals = list(ACTION_VISUALS)
        visuals[1] = 'He stands and talks to the camera'
        R = run(make_script(visuals))
        static = by_code(R, 'VISUAL-STATIC')
        self.assertEqual(len(static), 1)
        self.assertEqual(static[0]['level'], 'FAIL')
        self.assertEqual(static[0]['line'], 2)
        # it IS present and long enough — missing must stay silent
        self.assertEqual(by_code(R, 'VISUAL-MISSING'), [])

    def test_has_action_verb_rejects_stand_and_talk(self):
        self.assertFalse(lint.has_action_verb('he stands and talks'))
        self.assertFalse(lint.has_action_verb('she narrates the pose'))

    def test_has_action_verb_accepts_inflections(self):
        for text in ('she walks', 'he carries it', 'it swings',
                     'the boss froze', 'the stamp popped', 'they ran'):
            self.assertTrue(lint.has_action_verb(text), text)


class VisualPassTests(unittest.TestCase):
    def test_template_like_script_passes_both_checks(self):
        R = run(make_script(ACTION_VISUALS))
        self.assertEqual(by_code(R, 'VISUAL-MISSING'), [])
        self.assertEqual(by_code(R, 'VISUAL-STATIC'), [])

    def test_action_visual_passes(self):
        visuals = list(ACTION_VISUALS)
        visuals[2] = 'May jumps onto the scale and gasps at the needle'
        R = run(make_script(visuals))
        self.assertEqual(by_code(R, 'VISUAL-MISSING'), [])
        self.assertEqual(by_code(R, 'VISUAL-STATIC'), [])


if __name__ == '__main__':
    unittest.main()
