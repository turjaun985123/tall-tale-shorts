"""P3 Seat 9 — audio_dsp.py (Slice 1 substrate) + mix.py Slice-1 wiring tests.

Run:  python3 -m unittest discover -s tests/29 -v
  or: python3 tests/29/test_audio_dsp.py

The fast tests run always. The FX-solo hash test is slow (renders all 21 FX
through mix.py, ~5 min) and runs only with TTS_FX_SOLO=1; it checks the
render against the pinned manifest template/tools/fx-solo-hashes.json.
"""
import ast
import importlib.util
import os
import sys
import unittest
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parents[1] / 'template' / 'tools'
sys.path.insert(0, str(TOOLS))


def _load(name):
    spec = importlib.util.spec_from_file_location(name, TOOLS / f'{name}.py')
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


dsp = _load('audio_dsp')
SR = dsp.SR


def _mix_source():
    return (TOOLS / 'mix.py').read_text()


def _literal_assigns(src, names):
    out = {}
    for node in ast.parse(src).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 \
                and isinstance(node.targets[0], ast.Name) and node.targets[0].id in names:
            v = node.value
            if isinstance(v, ast.Call) and isinstance(v.func, ast.Name) and v.func.id == 'dict':
                out[node.targets[0].id] = {kw.arg: ast.literal_eval(kw.value) for kw in v.keywords}
            else:
                out[node.targets[0].id] = ast.literal_eval(v)
    return out


class ModalTest(unittest.TestCase):
    def test_single_mode_matches_analytic_exactly(self):
        t = np.arange(int(0.5 * SR)) / SR
        x = dsp.modal(0.5, [(1000, 1.0, 0.1)], attack=0)
        ref = np.sin(2 * np.pi * 1000 * t) * np.exp(-t / 0.1)
        self.assertEqual(float(np.abs(x - ref).max()), 0.0)

    def test_decay_envelope_within_tolerance(self):
        x = dsp.modal(1.0, [(440, 1.0, 0.2)], attack=0)
        early = np.abs(x[:2400]).max()
        late = np.abs(x[int(0.6 * SR):int(0.6 * SR) + 2400]).max()
        expected = np.exp(-0.6 / 0.2)
        self.assertLess(abs(late / early - expected) / expected, 0.05)

    def test_glide_moves_toward_end_freq(self):
        g = dsp.modal(0.35, [(110, 0.9, 0.055, 70)], attack=0)

        def zcf(seg):
            return np.sum(np.diff(np.sign(seg)) != 0) / 2 / (len(seg) / SR)
        self.assertGreater(zcf(g[:1440]), 95)
        self.assertLess(zcf(g[-1440:]), 85)

    def test_deterministic(self):
        a = dsp.modal(0.3, [(220, 1.0, 0.1), (441, 0.5, 0.05)])
        b = dsp.modal(0.3, [(220, 1.0, 0.1), (441, 0.5, 0.05)])
        self.assertTrue(np.array_equal(a, b))


class ResbankTest(unittest.TestCase):
    def test_impulse_resonates_at_mode_freq_and_decays(self):
        imp = np.zeros(SR // 2); imp[0] = 1.0
        y = dsp.resbank(imp, [(1000, 1.0, 0.05)])
        self.assertEqual(len(y), len(imp))
        sp = np.abs(np.fft.rfft(y)); fr = np.fft.rfftfreq(len(y), 1 / SR)
        self.assertLess(abs(fr[np.argmax(sp)] - 1000), 25)
        self.assertLess(np.sqrt(np.mean(y[-2400:] ** 2)), np.sqrt(np.mean(y[:2400] ** 2)) * 0.01)


class ColouredNoiseTest(unittest.TestCase):
    def _slope(self, alpha):
        rng = np.random.default_rng(7)
        n = dsp.coloured_noise(2.0, alpha, rng)
        P = np.abs(np.fft.rfft(n * np.hanning(len(n)))) ** 2
        f = np.fft.rfftfreq(len(n), 1 / SR)
        m = (f > 100) & (f < 10000)
        return np.polyfit(np.log10(f[m]), np.log10(P[m] + 1e-20), 1)[0]

    def test_slopes_within_band(self):
        self.assertLess(abs(self._slope(0.0) - 0.0), 0.35)
        self.assertLess(abs(self._slope(1.0) + 1.0), 0.35)
        self.assertLess(abs(self._slope(2.0) + 2.0), 0.5)

    def test_unit_rms_and_determinism(self):
        a = dsp.coloured_noise(0.5, 1.0, np.random.default_rng(11))
        b = dsp.coloured_noise(0.5, 1.0, np.random.default_rng(11))
        self.assertTrue(np.array_equal(a, b))
        self.assertLess(abs(np.sqrt(np.mean(a ** 2)) - 1.0), 0.02)

    def test_draw_count_matches_white_noise(self):
        r1 = np.random.default_rng(11); dsp.coloured_noise(0.35, 1.0, r1)
        after = r1.standard_normal(3)
        r2 = np.random.default_rng(11); r2.standard_normal(int(0.35 * SR))
        self.assertTrue(np.array_equal(after, r2.standard_normal(3)))

    def test_rng_required(self):
        with self.assertRaises(ValueError):
            dsp.coloured_noise(0.1, 1.0, None)


class PanTest(unittest.TestCase):
    def test_centre_is_exactly_unity(self):
        self.assertEqual(dsp.pan_gains(0), (1.0, 1.0))
        self.assertEqual(dsp.pan_gains(0.0), (1.0, 1.0))

    def test_constant_power_across_range(self):
        for p in np.linspace(-1, 1, 21):
            gl, gr = dsp.pan_gains(float(p))
            self.assertLess(abs(gl * gl + gr * gr - 2.0), 1e-12, f'p={p}')

    def test_extremes(self):
        gl, gr = dsp.pan_gains(-1)
        self.assertLess(abs(gl - np.sqrt(2)), 1e-12); self.assertLess(abs(gr), 1e-15)
        gl, gr = dsp.pan_gains(1)
        self.assertLess(abs(gr - np.sqrt(2)), 1e-12); self.assertLess(abs(gl), 1e-15)

    def test_clamps_and_stereo_shape(self):
        self.assertEqual(dsp.pan_gains(5), dsp.pan_gains(1))
        s = dsp.pan(np.ones(100), 0)
        self.assertEqual(s.shape, (100, 2))
        self.assertTrue(np.array_equal(s[:, 0], np.ones(100)))


class MixWiringTest(unittest.TestCase):
    def test_mode_data_pinned(self):
        got = _literal_assigns(_mix_source(), {'DING_MODES', 'TOCK_MODES', 'THUD_MODES', 'LEVEL'})
        self.assertEqual(got['DING_MODES'], [(1318, 1.0, 0.42), (2637, 0.35, 0.28), (3951, 0.12, 0.18)])
        self.assertEqual(got['TOCK_MODES'], [(420, 1.0, 0.012), (840, 0.3, 0.008)])
        self.assertEqual(got['THUD_MODES'], [(110, 0.9, 0.055, 70)])
        # re-voicing changed construction only — LEVEL entries untouched
        self.assertEqual((got['LEVEL']['ding'], got['LEVEL']['tock'], got['LEVEL']['thud']), (-17, -18, -11))

    def test_mix_imports_audio_dsp_and_nothing_else_new(self):
        src = _mix_source()
        self.assertIn('from audio_dsp import coloured_noise, modal, pan_gains', src)
        self.assertIn('pan_gains(pan)', src)

    def test_stdlib_only_files_have_no_numpy(self):
        for name in ('audio_recipes', 'music_plan', 'cues_native', 'dialogue_plan'):
            src = (TOOLS / f'{name}.py').read_text()
            self.assertNotIn('numpy', src, name)
            self.assertNotIn('audio_dsp', src, name)


@unittest.skipUnless(os.environ.get('TTS_FX_SOLO'), 'slow: set TTS_FX_SOLO=1 to render all 21 solos (~5 min)')
class FxSoloHashTest(unittest.TestCase):
    def test_solo_hashes_match_pinned_manifest(self):
        fx_solo = _load('fx_solo')
        import json
        ref = json.loads((TOOLS / 'fx-solo-hashes.json').read_text())['fx']
        results = fx_solo.render_all(TOOLS / 'mix.py')
        got = {k: v['sha256'] for k, v in results.items()}
        self.assertEqual(got, ref)


if __name__ == '__main__':
    unittest.main()
