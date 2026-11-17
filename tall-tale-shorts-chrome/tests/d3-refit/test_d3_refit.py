#!/usr/bin/env python3
"""Tests for the D3 refit (v7 P3, b2-15 M1/M2/M4 + L1).

Run: python3 -m unittest discover -s tests/d3-refit -v   (from the skill root)
Stdlib only.

Coverage:
  M1  spoken-form pricing — digit tokens weigh as their number phrase
      (unit-level, via script_lint's importable copy of the shared routine);
      the three pricing consumers agree on the same project total.
  M1/L1 acceptance — the calibration corpus on disk (~/faceless-shorts):
      counts verified first-hand (8 projects / 94 sentence groups / 1,137
      words / 2 voices), M1's digit-register residual exceeds ±7% (L1
      triggered), and the final model's LOPO residual is ≤ ±7% for EVERY
      held-out project. Skipped (not failed) when the corpus is absent.
  M2  estimate.py --plan prints unmeasured voices as ESTIMATES with wider
      bands (±10% corpus voices, ±15% family-only voices).
  M4  words.py align() tags heard vs interpolated; the fallback path tags
      every word 'fallback' and prints aligned/interpolated/clamped counts;
      estimate.py's words carry 'fallback' tags + the counts line.
"""
import importlib.util, json, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent.parent
ESTIMATE = SKILL / 'scripts' / 'estimate.py'
LINT = SKILL / 'template' / 'tools' / 'script_lint.py'
BEATS = SKILL / 'template' / 'tools' / 'story_beats.py'
CORPUS = Path.home() / 'faceless-shorts'


def load_module(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


lint = load_module(LINT, 'script_lint')
words_mod = load_module(SKILL / 'scripts' / 'words.py', 'words_tool')
cal = load_module(SKILL / 'scripts' / 'calibrate_d3.py', 'calibrate_d3')


class M1SpokenForm(unittest.TestCase):
    def test_digit_token_weighs_as_its_number_phrase(self):
        want = sum(len(w) + lint.WORD_OVERHEAD
                   for w in ['six', 'hundred', 'sixty', 'nine'])
        self.assertEqual(lint.token_spoken_weight('669'), want)
        want_year = sum(len(w) + lint.WORD_OVERHEAD
                        for w in ['nineteen', 'thirty', 'nine'])
        self.assertEqual(lint.token_spoken_weight('1939,'), want_year)

    def test_unspoken_token_weighs_zero(self):
        self.assertEqual(lint.token_spoken_weight('—'), 0.0)

    def test_digit_sentence_costs_the_register_factor_more(self):
        # Same spoken stream, written two ways: the digit-written sentence
        # group carries DIGIT_REGISTER_FACTOR, the spelled-out one does not.
        base = {'voice': 'bm_george', 'speed': 1.0, 'lead': 0.0, 'gap': 0.0}
        a = dict(base, lines=[{'text': 'In 1939 he rescued 669 children.'}])
        b = dict(base, lines=[{'text': 'In nineteen thirty-nine he rescued '
                                     'six hundred sixty-nine children.'}])
        la, _ = lint.estimate_timeline(a)
        lb, _ = lint.estimate_timeline(b)
        ratio = (la[0]['end'] - la[0]['start']) / (lb[0]['end'] - lb[0]['start'])
        self.assertAlmostEqual(ratio, lint.DIGIT_REGISTER_FACTOR, places=6)

    def test_register_factor_applies_to_whole_sentence_group(self):
        # The digit token sits in line 2; line 1 (same sentence) is factored too.
        S = {'voice': 'bm_george', 'speed': 1.0, 'lead': 0.0, 'gap': 0.0,
             'lines': [{'text': 'He counted the coins,'},
                       {'text': 'all 250 of them, twice.'},
                       {'text': 'Then he slept.'}]}
        flags = lint.sentence_digit_flags(S)
        self.assertEqual(flags, [True, True, False])

    def test_three_consumers_agree_on_total(self):
        script = {'title': 'probe', 'voice': 'bm_george', 'speed': 1.05,
                  'lead': 0.3, 'outro': 1.2, 'gap': 0.18, 'target': 60,
                  'lines': [{'text': 'In 1939, a fox rescued 669 children.'},
                            {'text': 'Nobody believed him at first,'},
                            {'text': 'until the children told the story.'}]}
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / 'proj'
            proj.mkdir()
            (proj / 'script.json').write_text(json.dumps(script))
            p = subprocess.run([sys.executable, str(ESTIMATE), str(proj)],
                               capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
            est = json.loads((proj / 'data' / 'lines.json').read_text())['duration']
            p = subprocess.run([sys.executable, str(LINT), str(proj), '--json'],
                               capture_output=True, text=True)
            lint_exp = json.loads(p.stdout)['expectedSeconds']
            p = subprocess.run([sys.executable, str(BEATS), str(proj), '--json'],
                               capture_output=True, text=True)
            beats_est = json.loads(p.stdout)['estimatedSeconds']
        self.assertAlmostEqual(est, lint_exp, delta=0.02)
        self.assertAlmostEqual(est, beats_est, delta=0.02)


@unittest.skipUnless(CORPUS.is_dir(), 'calibration corpus not on disk')
class M1L1Acceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.projects, cls.skipped = cal.load_corpus(CORPUS)

    def test_corpus_counts_verified_first_hand(self):
        self.assertEqual(len(self.projects), 8)
        self.assertEqual(sum(len(d['sents']) for d in self.projects), 94)
        self.assertEqual(sum(s['n_words'] for d in self.projects
                             for s in d['sents']), 1137)
        self.assertEqual(len({d['voice'] for d in self.projects}), 2)

    def test_l1_triggered_by_digit_register_residual(self):
        _, c, _, ks = cal.fit(self.projects, with_l1=False)
        reg = cal.register_residuals(self.projects, c, 1.0, ks)
        self.assertGreater(abs(reg['digit']['residual_pct']), 7.0)
        self.assertLessEqual(abs(reg['plain']['residual_pct']), 7.0)

    def test_final_lopo_bar_every_project(self):
        rows = cal.lopo(self.projects, with_l1=True)
        self.assertEqual(len(rows), 8)
        for r in rows:
            self.assertLessEqual(abs(r['residual_pct']), 7.0,
                                 f"{r['project']}: {r['residual_pct']:+.2f}%")


class M2PrintBands(unittest.TestCase):
    def plan(self, voice):
        p = subprocess.run([sys.executable, str(ESTIMATE), '--plan', '60',
                            '--voice', voice], capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stderr)
        return p.stdout

    def test_corpus_voice_prints_estimate_at_10pct(self):
        out = self.plan('bm_george')
        self.assertIn('ESTIMATE grade', out)
        self.assertIn('band ±10%', out)
        self.assertIn('155–189 words', out)   # ±10% around midpoint 172

    def test_family_voice_prints_estimate_at_15pct(self):
        out = self.plan('af_heart')
        self.assertIn('ESTIMATE grade', out)
        self.assertIn('band ±15%', out)


class M4Provenance(unittest.TestCase):
    def test_align_tags_heard_vs_interpolated(self):
        times, srcs = words_mod.align(
            ['alpha', 'bravo', 'charlie'],
            [('alpha', 0.0, 0.3), ('charlie', 0.6, 0.9)], 0.0, 1.0)
        self.assertEqual(srcs, ['heard', 'interpolated', 'heard'])
        self.assertEqual(times[0], (0.0, 0.3))
        self.assertTrue(0.3 <= times[1][0] < times[1][1] <= 0.6)

    def test_estimate_words_carry_fallback_tags_and_counts(self):
        script = {'voice': 'bm_george', 'speed': 1.0,
                  'lines': [{'text': 'A fox found a bird.'},
                            {'text': 'The bird flew home.'}]}
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / 'proj'
            proj.mkdir()
            (proj / 'script.json').write_text(json.dumps(script))
            p = subprocess.run([sys.executable, str(ESTIMATE), str(proj)],
                               capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
            self.assertIn('aligned 0, interpolated 0, clamped 0, fallback 9',
                          p.stdout)
            words = json.loads((proj / 'data' / 'words.json').read_text())
            self.assertIsInstance(words, list)   # renderer contract: bare list
            self.assertTrue(all(w.get('src') == 'fallback' for w in words))

    def test_words_fallback_path_tags_and_counts(self):
        # No narration.wav on a fresh project: Whisper either is absent or
        # cannot transcribe — both routes land in the loud fallback, which
        # must tag every word 'fallback' and print the M4 counts.
        script = {'voice': 'am_michael', 'speed': 1.0, 'lead': 0.3,
                  'lines': [{'text': 'A fox found a bird.'},
                            {'text': 'The bird flew home.'}]}
        lines = {'duration': 3.0, 'lines': [
            {'i': 0, 'text': script['lines'][0]['text'], 'start': 0.3, 'end': 1.5},
            {'i': 1, 'text': script['lines'][1]['text'], 'start': 1.8, 'end': 3.0}]}
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / 'proj'
            (proj / 'data').mkdir(parents=True)
            (proj / 'script.json').write_text(json.dumps(script))
            (proj / 'data' / 'lines.json').write_text(json.dumps(lines))
            p = subprocess.run([sys.executable,
                                str(SKILL / 'scripts' / 'words.py'), str(proj)],
                               capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
            self.assertIn('aligned 0, interpolated 0, clamped 0, fallback 9',
                          p.stdout)
            words = json.loads((proj / 'data' / 'words.json').read_text())
            self.assertTrue(all(w.get('src') == 'fallback' for w in words))


if __name__ == '__main__':
    unittest.main()
