#!/usr/bin/env python3
"""Unit tests for template/tools/story_beats.py (Agent 26, v6 Batch 3).

Run: python3 -m unittest discover -s tests/26 -v   (from the work copy root)
Stdlib only. Covers: per-duration beat assignments on good fixtures,
each structural risk firing on its crafted bad fixture and staying
silent on the good ones, annotation override, the shopping list citing
only registered ids, and byte-exact text preservation (the planner
labels and flags only — it never rewrites a line).

FIXTURE NOTE (v7 P3, D3 refit): the fixture scripts' line texts were
re-timed (clauses lengthened) when the duration model was refit to
spoken-form pricing (b2-15 M1+L1) — plain bm_george prose prices ~16%
faster under the refit, so the original texts no longer filled their
targets and every line landed a band early. EXPECTED assignments and
the BAD risk codes are UNCHANGED; only the synthetic line texts grew.
"""
import hashlib, json, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent.parent
TOOL = SKILL / 'template' / 'tools' / 'story_beats.py'
FIX = HERE / 'fixtures'
REG_DIR = Path.home() / 'workspace' / 'tall-tale-upgrade' / 'v6-wave' / 'findings6' / 'reg'

EXPECTED = {
    'good30': ['hook', 'setup', 'setup', 'rising', 'rising', 'reveal',
               'turn', 'payoff', 'echo'],
    'good45': ['hook', 'setup', 'setup', 'setup', 'rising', 'rising',
               'rising', 'rising', 'rising', 'reveal', 'reveal', 'turn',
               'payoff', 'echo'],
    'good60': ['hook', 'setup', 'setup', 'setup', 'rising', 'rising',
               'rising', 'rising', 'rising', 'rising', 'rising', 'reveal',
               'reveal', 'turn', 'payoff', 'payoff', 'echo', 'echo', 'echo'],
}
BAD = {
    'bad_hook': 'NO-HOOK-EARLY',
    'bad_reveal': 'REVEAL-NO-SETUP',
    'bad_echo': 'PAYOFF-NO-ECHO',
    'bad_turns': 'DOUBLE-TURN',
}
RISK_CODES = set(BAD.values())

def run_planner(project, *extra):
    p = subprocess.run([sys.executable, str(TOOL), str(project), '--json', *extra],
                       capture_output=True, text=True)
    sheet = json.loads(p.stdout) if p.stdout.strip() else None
    return p.returncode, sheet

def registered_ids():
    ids = set()
    idx = json.loads((SKILL / 'library' / 'index.json').read_text())
    for it in idx['items']:
        ids.add(f"{it['kind']}:{it['id']}")
    for f in REG_DIR.glob('reg-*.json'):
        data = json.loads(f.read_text())
        for it in (data if isinstance(data, list) else data.get('items', [])):
            if isinstance(it, dict) and 'kind' in it and 'id' in it:
                ids.add(f"{it['kind']}:{it['id']}")
    return ids

class GoodFixtures(unittest.TestCase):
    def test_beat_assignments_and_silence(self):
        for name, expected in EXPECTED.items():
            with self.subTest(fixture=name):
                rc, sheet = run_planner(FIX / name)
                self.assertEqual(rc, 0)
                self.assertEqual([a['beat'] for a in sheet['assignments']], expected)
                self.assertEqual(sheet['template'], int(name[4:]))
                # every risk flag stays silent on a good script
                self.assertEqual(sheet['risks'], [])

    def test_shopping_list_ids_are_registered(self):
        valid = registered_ids()
        for name in EXPECTED:
            with self.subTest(fixture=name):
                _, sheet = run_planner(FIX / name)
                self.assertTrue(sheet['shoppingList'])
                for entry in sheet['shoppingList']:
                    self.assertTrue(entry['needs'])
                    for ref in entry['library']:
                        self.assertIn(ref, valid)

class BadFixtures(unittest.TestCase):
    def test_each_risk_fires(self):
        for name, code in BAD.items():
            with self.subTest(fixture=name):
                rc, sheet = run_planner(FIX / name)
                self.assertEqual(rc, 1)
                codes = {r['code'] for r in sheet['risks'] if r['level'] == 'RISK'}
                self.assertIn(code, codes)

    def test_risk_codes_absent_from_good(self):
        for name in EXPECTED:
            _, sheet = run_planner(FIX / name)
            codes = {r['code'] for r in sheet['risks']}
            self.assertFalse(codes & RISK_CODES, f'{name}: {codes & RISK_CODES}')

class TextPreservation(unittest.TestCase):
    def test_text_byte_exact_and_input_untouched(self):
        for name in list(EXPECTED) + list(BAD):
            with self.subTest(fixture=name):
                sp = FIX / name / 'script.json'
                before = hashlib.sha256(sp.read_bytes()).hexdigest()
                original = json.loads(sp.read_text())
                _, sheet = run_planner(FIX / name)
                after = hashlib.sha256(sp.read_bytes()).hexdigest()
                self.assertEqual(before, after, 'planner modified its input')
                got = [a['text'] for a in sheet['assignments']]
                want = [ln['text'] for ln in original['lines']]
                self.assertEqual(got, want, 'line text not carried byte-exact')

    def test_out_writes_sheet_not_project(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / 'sheet.json'
            rc, _ = run_planner(FIX / 'good30', '--out', str(out))
            self.assertEqual(rc, 0)
            sheet = json.loads(out.read_text())
            self.assertEqual(sheet['template'], 30)
            self.assertFalse((FIX / 'good30' / 'beat-sheet.json').exists())

class Annotation(unittest.TestCase):
    def test_punch_annotation_maps_to_payoff(self):
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td)
            script = {
                'title': 'annotation probe', 'voice': 'bm_george', 'speed': 1.05,
                'lead': 0.3, 'gap': 0.18,
                'lines': [
                    {'text': 'A fox found a bird that could not fly.'},
                    {'text': 'And the bird who could not fly flew.',
                     'beat': 'punch'},
                ],
            }
            (proj / 'script.json').write_text(json.dumps(script))
            _, sheet = run_planner(proj)
            last = sheet['assignments'][-1]
            self.assertEqual(last['beat'], 'payoff')
            self.assertEqual(last['beatSource'], 'annotation')

    def test_input_error_exit_2(self):
        p = subprocess.run([sys.executable, str(TOOL), '/nonexistent-xyz'],
                           capture_output=True, text=True)
        self.assertEqual(p.returncode, 2)

if __name__ == '__main__':
    unittest.main()
