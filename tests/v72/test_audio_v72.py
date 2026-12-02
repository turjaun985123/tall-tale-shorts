#!/usr/bin/env python3
"""v7.2 audio tests: mix.py 'piano' music style + script_lint serious piano + ffmpeg loudness."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
TOOLS = SKILL / 'template' / 'tools'
MIX = TOOLS / 'mix.py'
LINT = TOOLS / 'script_lint.py'


class V72AudioTests(unittest.TestCase):
    def test_music_piano_renders_and_passes_loudness_gate(self):
        with tempfile.TemporaryDirectory(prefix='v72-piano-') as td:
            p = Path(td)
            (p / 'data').mkdir()
            (p / 'script.json').write_text(json.dumps({
                'title': 'Test Piano',
                'tone': 'serious',
                'voice': 'bm_george',
                'speed': 1.0,
                'music': 'piano',
                'target': 8,
                'loop': False,
                'fiction': True,
                'sources': ['Original fiction test fixture'],
                'lines': [
                    {'text': 'Every quiet morning holds a secret.', 'caps': 'Every quiet | morning holds | a secret.'},
                    {'text': 'And sometimes love hides inside every quiet morning.', 'beat': 'open', 'caps': 'And sometimes | love hides | inside every | quiet morning.'},
                ],
            }))
            (p / 'data' / 'cues.json').write_text(json.dumps({
                'duration': 8.0,
                'cues': [{'t': 1.2, 'type': 'chirp', 'gain': 0.25, 'dur': 1.4}],
            }))
            r = subprocess.run([sys.executable, str(MIX), str(p)], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, msg=r.stdout + r.stderr)
            self.assertIn('loudness: PASS', r.stdout)
            self.assertTrue((p / 'data' / 'mix.wav').is_file())

            rl = subprocess.run([sys.executable, str(LINT), str(p), '--verbose'], capture_output=True, text=True)
            self.assertEqual(rl.returncode, 0, msg=rl.stdout + rl.stderr)
            self.assertIn('PASS TONE-MUSIC', rl.stdout)


if __name__ == '__main__':
    unittest.main(verbosity=2)
