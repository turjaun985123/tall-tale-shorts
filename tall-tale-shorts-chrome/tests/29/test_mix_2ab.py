"""P3 Seat 13 — mix.py 2a (word-keyed ducking) + 2b (SFX-bus split +
block-RMS section report) tests.

Run:  python3 -m unittest tests.29.test_mix_2ab  (from the skill root)
  or: python3 tests/29/test_mix_2ab.py

mix.py is a top-to-bottom script, so the pure pieces (_load_words,
_word_duck_gain, DUCK_* constants) are lifted out of its source by AST
and exec'd in a controlled namespace — the same source-parsing approach
as tests/25's drift guard. The rendered-audio proofs (FX-solo hashes,
fixture bit-identity, Gate 4 deltas) live in finding p3-13; the slow
solo-render test itself is Seat 9's (TTS_FX_SOLO-gated, tests/29
test_audio_dsp.py) and covers this mix.py unchanged.
"""
import ast
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parents[1] / 'template' / 'tools'
SR = 48000


def _mix_source():
    return (TOOLS / 'mix.py').read_text()


def _extract(names):
    """Exec the named top-level assignments/functions from mix.py into a
    namespace with np/SR/json preloaded. Returns the namespace."""
    tree = ast.parse(_mix_source())
    ns = {'np': np, 'SR': SR, 'json': json}
    for node in tree.body:
        name = None
        if isinstance(node, ast.FunctionDef):
            name = node.name
        elif isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
            name = node.targets[0].id
        if name in names:
            exec(compile(ast.Module(body=[node], type_ignores=[]), 'mix.py', 'exec'), ns)
    missing = [n for n in names if n not in ns]
    if missing:
        raise AssertionError(f'mix.py no longer defines {missing}')
    return ns


class WordDuckGainTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ns = _extract({'DUCK_DEPTH', 'DUCK_PAD', 'DUCK_TAU', 'DUCK_RATE', '_word_duck_gain'})
        cls.words = [{'w': 'a', 'line': 0, 's': 0.50, 'e': 2.00},
                     {'w': 'b', 'line': 0, 's': 2.10, 'e': 2.50},
                     {'w': 'c', 'line': 1, 's': 4.10, 'e': 4.50}]
        cls.n = 7 * SR
        cls.g = cls.ns['_word_duck_gain'](cls.words, cls.n)

    def at(self, t):
        return float(self.g[int(t * SR)])

    def test_bounds_and_floor(self):
        self.assertGreaterEqual(float(self.g.min()), 1 - self.ns['DUCK_DEPTH'] - 1e-12)
        self.assertLessEqual(float(self.g.max()), 1.0)
        # deep inside a long word the duck is fully engaged (gain = 1 - depth)
        self.assertAlmostEqual(self.at(1.50), 1 - self.ns['DUCK_DEPTH'], places=2)

    def test_silence_before_first_word_is_unducked(self):
        self.assertGreater(self.at(0.10), 0.99)

    def test_intra_line_gap_stays_ducked(self):
        # 0.10 s gap < total pad (0.08 + 0.12): the duck must not release
        self.assertLess(self.at(2.05), 0.52)

    def test_long_pause_releases_partway_and_recovers(self):
        mid_pause = self.at(3.30)          # 0.68 s into the release after line 0
        self.assertGreater(mid_pause, self.at(2.05))
        self.assertLess(mid_pause, 0.95)   # slow release (tau 0.45): not fully back
        self.assertGreater(self.at(6.90), 0.90)  # well after the last word

    def test_deterministic(self):
        again = self.ns['_word_duck_gain'](self.words, self.n)
        self.assertTrue(np.array_equal(self.g, again))


class LoadWordsDecisionTest(unittest.TestCase):
    """The 2a decision rule: measured-grade words.json or follower."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='mix-2ab-'))
        (self.tmp / 'data').mkdir()
        self.ns = _extract({'_load_words'})
        self.ns['P'] = self.tmp
        self.ns['DUR'] = 10.0
        self.ns['script'] = {'lines': [{'text': 'one two'}, {'text': 'three'}]}
        self.good = [{'w': 'one', 'line': 0, 's': 0.3, 'e': 0.6},
                     {'w': 'three', 'line': 1, 's': 1.0, 'e': 1.5}]

    def _write(self, words):
        (self.tmp / 'data' / 'words.json').write_text(json.dumps(words))

    def load(self):
        return self.ns['_load_words']()

    def test_absent_falls_back(self):
        words, why = self.load()
        self.assertIsNone(words); self.assertIn('absent', why)

    def test_legacy_no_src_is_measured_grade(self):
        self._write(self.good)
        words, why = self.load()
        self.assertEqual(words, self.good); self.assertIn('measured-grade', why)

    def test_heard_and_interpolated_tags_pass(self):
        w = [dict(x, src=s) for x, s in zip(self.good, ('heard', 'interpolated'))]
        self._write(w)
        words, _ = self.load()
        self.assertEqual(words, w)

    def test_marker_file_forces_fallback(self):
        self._write(self.good)
        (self.tmp / 'data' / 'words.fallback').write_text('estimate\n')
        words, why = self.load()
        self.assertIsNone(words); self.assertIn('marker', why)

    def test_all_fallback_src_is_estimate_grade(self):
        self._write([dict(x, src='fallback') for x in self.good])
        words, why = self.load()
        self.assertIsNone(words); self.assertIn("src='fallback'", why)

    def test_stale_line_index_falls_back(self):
        self._write([{'w': 'x', 'line': 7, 's': 0.3, 'e': 0.6}])
        words, why = self.load()
        self.assertIsNone(words); self.assertIn('stale', why)

    def test_span_beyond_duration_falls_back(self):
        self._write([{'w': 'x', 'line': 0, 's': 9.0, 'e': 12.0}])
        words, _ = self.load()
        self.assertIsNone(words)

    def test_empty_and_broken_fall_back(self):
        self._write([])
        self.assertIsNone(self.load()[0])
        (self.tmp / 'data' / 'words.json').write_text('{not json')
        self.assertIsNone(self.load()[0])


class SourceGuardTest(unittest.TestCase):
    def test_follower_kept_verbatim_as_fallback(self):
        src = _mix_source()
        self.assertIn('lev = np.abs(voice.mean(1)); lev = signal.lfilter([1 - 0.9995], [1, -0.9995], lev); lev /= lev.max() + 1e-9', src)
        self.assertIn('m *= (1 - 0.55 * np.clip(lev * 3, 0, 1))[:, None]', src)
        self.assertIn('ducking: follower fallback', src)
        self.assertIn('ducking: word-keyed', src)

    def test_sfx_bus_split_shape(self):
        src = _mix_source()
        self.assertIn('sfx = np.zeros((N, 2))', src)
        self.assertIn('sfx[i:i + n, 0] += x[:n] * _gl; sfx[i:i + n, 1] += x[:n] * _gr', src)
        self.assertIn('mix += sfx', src)
        # the old direct-to-mix accumulation must be gone
        self.assertNotIn('mix[i:i + n, 0] +=', src)

    def test_section_report_is_block_rms_labelled(self):
        src = _mix_source()
        self.assertIn('section report (block-RMS — not BS.1770 LU; the true meter lands in P3b)', src)
        self.assertIn('[block-RMS]', src)
        # per-section level lines carry dBFS, never LUFS (the word-window
        # margin line is a difference of two dBFS values, so plain dB)
        for line in src.splitlines():
            if '[block-RMS]' in line and 'print' in line:
                self.assertNotIn('LUFS', line)
                if 'voice' in line and 'margin' in line and 'windows' not in line:
                    self.assertIn('dBFS', line)

    def test_stdlib_only_files_stay_numpy_free(self):
        for name in ('audio_recipes', 'music_plan', 'cues_native', 'dialogue_plan'):
            src = (TOOLS / f'{name}.py').read_text()
            self.assertNotIn('numpy', src, name)
            self.assertNotIn('audio_dsp', src, name)


if __name__ == '__main__':
    unittest.main()
