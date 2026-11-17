#!/usr/bin/env python3
"""Regression tests for the D3 contract (v7 P0, b2-15 S1/S2/S3).

Run: python3 -m unittest discover -s tests/d3-contract -v   (from the skill root)
Stdlib only. Every test drives the REAL CLIs as subprocesses.

The Finn-class fixture (fixtures/finn-class/) is the delivered DoD project
"Finn the Fox and the Bird Who Couldn't Fly" verbatim: script.json (173 words,
bm_george x1.05, target 60 s) + the MEASURED data pair from its real Kokoro
take (actual 58.368 s, no `estimated` flag). The v6.0 model priced that
script at ~70.7 s (+21% over the take). Pre-fix, script_lint FAILed this
on-target project on WORDS-TARGET ("cut ~26 words"); S1 makes that outcome
impossible, S2 keeps estimate.py output from ever posing as a measured take,
and S3 keeps the three VOICE_WPS/REF_W copies checked against their canonical
home (scripts/voice_rates.json). The fixture is a regression fixture for the
CONTRACT — the fixed logic is register-agnostic and contains no Finn numbers.

P3 UPDATE (D3 refit, b2-15 M1+L1): the model itself has since been refit —
the fixture now prices at ~58.4 s (in-sample; LOPO +0.7%), so the two tests
that leaned on the stale model's overshoot were re-aimed at the CONTRACT
(they force a FAIL with an off-target copy instead of relying on model
error). The contract assertions are unchanged. See tests/d3-refit/ and
scripts/d3_calibration_report.md.
"""
import json, re, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent.parent
LINT = SKILL / 'template' / 'tools' / 'script_lint.py'
BEATS = SKILL / 'template' / 'tools' / 'story_beats.py'
ESTIMATE = SKILL / 'scripts' / 'estimate.py'
CHECKER = SKILL / 'scripts' / 'check_voice_rates.py'
CANON = SKILL / 'scripts' / 'voice_rates.json'
FIX = HERE / 'fixtures' / 'finn-class'


def lint_json(project):
    p = subprocess.run([sys.executable, str(LINT), str(project), '--json'],
                       capture_output=True, text=True)
    return p.returncode, json.loads(p.stdout)


def by_code(report, code):
    return [c for c in report['checks'] if c['code'] == code]


class S1FinnClass(unittest.TestCase):
    def test_ontarget_measured_take_cannot_fail_words_target(self):
        rc, rep = lint_json(FIX)
        self.assertEqual(rep['mode'], 'full')
        self.assertAlmostEqual(rep['actualSeconds'], 58.37, places=1)
        # P3 refit: the model is no longer stale — its estimate for this
        # fixture lands inside the ±7% refit bar of the measured take.
        self.assertLessEqual(
            abs(rep['expectedSeconds'] - rep['actualSeconds'])
            / rep['actualSeconds'], 0.07)
        # the regression: no WORDS-TARGET FAIL (pre-fix this was THE failure)
        self.assertEqual([c for c in by_code(rep, 'WORDS-TARGET')
                          if c['level'] == 'FAIL'], [])
        # the take is on target, so the sole full-mode verdict stays silent too
        self.assertEqual(by_code(rep, 'DUR-TARGET'), [])
        self.assertEqual(rep['verdict'], 'PASS')
        self.assertEqual(rc, 0)

    def test_comparison_line_reports_model_error_pct(self):
        _, rep = lint_json(FIX)
        info = by_code(rep, 'WORDS-MODEL')
        self.assertEqual(len(info), 1)
        self.assertEqual(info[0]['level'], 'INFO')
        want = (rep['expectedSeconds'] - rep['actualSeconds']) \
            / rep['actualSeconds'] * 100.0
        self.assertIn(f'model error {want:+.1f}%', info[0]['msg'])
        self.assertIn('comparison only', info[0]['msg'])

    def test_script_mode_keeps_words_target_fail_authority(self):
        # estimate-only project (no data files): the estimate is the only
        # evidence that exists pre-voice, so WORDS-TARGET must still FAIL.
        # P3: the refit model prices the Finn script ON target (60 s), so
        # the authority probe now uses an off-target copy (target 30 s) —
        # what is tested is the FAIL authority, not the old model's error.
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / 'proj'
            proj.mkdir()
            shutil.copy(FIX / 'script.json', proj / 'script.json')
            s = json.loads((proj / 'script.json').read_text())
            s['target'] = 30
            (proj / 'script.json').write_text(json.dumps(s))
            _, rep = lint_json(proj)
            self.assertEqual(rep['mode'], 'script')
            fails = [c for c in by_code(rep, 'WORDS-TARGET')
                     if c['level'] == 'FAIL']
            self.assertEqual(len(fails), 1)
            self.assertIn('(EST)', fails[0]['msg'])
            self.assertEqual(by_code(rep, 'WORDS-MODEL'), [])


class S2EstimatedFlag(unittest.TestCase):
    def _estimated_copy(self, td):
        proj = Path(td) / 'proj'
        shutil.copytree(FIX, proj)
        p = subprocess.run([sys.executable, str(ESTIMATE), str(proj)],
                           capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stderr)
        return proj

    def test_estimate_after_voice_no_longer_demotes(self):
        with tempfile.TemporaryDirectory() as td:
            proj = self._estimated_copy(td)
            lines = json.loads((proj / 'data' / 'lines.json').read_text())
            self.assertIs(lines['estimated'], True)
            # P3: with the refit model the estimate lands on the fixture's
            # 60 s target, so point the copy's target at 30 s to keep the
            # WORDS-TARGET-authority assertion below meaningful.
            s = json.loads((proj / 'script.json').read_text())
            s['target'] = 30
            (proj / 'script.json').write_text(json.dumps(s))
            _, rep = lint_json(proj)
            # judged as script mode: no fake "actual", no DUR-TARGET, and the
            # demotion is disclosed instead of silent
            self.assertEqual(rep['mode'], 'script')
            self.assertIsNone(rep['actualSeconds'])
            self.assertEqual(by_code(rep, 'DUR-TARGET'), [])
            self.assertEqual(len(by_code(rep, 'TIMING-EST')), 1)
            # WORDS-TARGET authority returns with script mode (estimate is
            # the only evidence again) — the opposite of the pre-fix bug,
            # where the estimate posed as a measured actual AND failed.
            self.assertEqual(len([c for c in by_code(rep, 'WORDS-TARGET')
                                  if c['level'] == 'FAIL']), 1)

    def test_estimate_writes_flag_and_words_stays_a_bare_list(self):
        # words.json's shape is a renderer contract (timing.ts reads an
        # array); provenance for the pair lives in lines.json's flag.
        with tempfile.TemporaryDirectory() as td:
            proj = self._estimated_copy(td)
            words = json.loads((proj / 'data' / 'words.json').read_text())
            self.assertIsInstance(words, list)
            self.assertTrue(all(isinstance(w, dict) and 'w' in w
                                for w in words))

    def test_story_beats_ignores_estimate_grade_rows(self):
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / 'proj'
            proj.mkdir()
            (proj / 'data').mkdir()
            script = {'title': 'est probe', 'voice': 'bm_george',
                      'speed': 1.05, 'lead': 0.3, 'gap': 0.18,
                      'lines': [{'text': 'A fox found a bird.'},
                                {'text': 'The bird flew home at last.'}]}
            (proj / 'script.json').write_text(json.dumps(script))
            bogus = [{'i': i, 'text': ln['text'], 'start': 999.0,
                      'end': 1000.0} for i, ln in enumerate(script['lines'])]
            (proj / 'data' / 'lines.json').write_text(json.dumps(
                {'duration': 1000.0, 'estimated': True, 'lines': bogus}))
            p = subprocess.run([sys.executable, str(BEATS), str(proj), '--json'],
                               capture_output=True, text=True)
            sheet = json.loads(p.stdout)
            self.assertNotEqual(sheet['assignments'][0]['start'], 999.0)
            # the same rows WITHOUT the flag are measured and do win
            (proj / 'data' / 'lines.json').write_text(json.dumps(
                {'duration': 1000.0, 'lines': bogus}))
            p = subprocess.run([sys.executable, str(BEATS), str(proj), '--json'],
                               capture_output=True, text=True)
            sheet = json.loads(p.stdout)
            self.assertEqual(sheet['assignments'][0]['start'], 999.0)


class S3CheckedHome(unittest.TestCase):
    def test_checker_passes_on_the_real_tree(self):
        p = subprocess.run([sys.executable, str(CHECKER)],
                           capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        self.assertIn('VOICE RATES OK', p.stdout)

    def test_divergence_fires_on_a_doctored_copy(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td) / 'skill'
            (root / 'scripts').mkdir(parents=True)
            (root / 'template' / 'tools').mkdir(parents=True)
            for src in (CANON, CHECKER, ESTIMATE):
                shutil.copy(src, root / 'scripts' / src.name)
            for name in ('script_lint.py', 'story_beats.py'):
                shutil.copy(SKILL / 'template' / 'tools' / name,
                            root / 'template' / 'tools' / name)
            beats = root / 'template' / 'tools' / 'story_beats.py'
            # doctor whatever value the canonical table currently carries
            # (P3 refit moved bm_george off 2.30 — never pin a rate here)
            beats.write_text(re.sub(r"'bm_george': [0-9.]+",
                                    "'bm_george': 9.99",
                                    beats.read_text()))
            p = subprocess.run([sys.executable,
                                str(root / 'scripts' / 'check_voice_rates.py')],
                               capture_output=True, text=True)
            self.assertEqual(p.returncode, 1, p.stdout + p.stderr)
            self.assertIn('story_beats', p.stdout)
            self.assertIn('bm_george', p.stdout)


if __name__ == '__main__':
    unittest.main()
