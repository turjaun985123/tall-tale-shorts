#!/usr/bin/env python3
"""v7.3 Python tests: dramatic foley cues, metadata_check hardening, and new_video skill-root stamp."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
TOOLS = SKILL / 'template' / 'tools'
MIX = TOOLS / 'mix.py'
META = SKILL / 'scripts' / 'metadata_check.py'
NEW_VIDEO = SKILL / 'scripts' / 'new_video.sh'


class V73Tests(unittest.TestCase):
    def test_dramatic_foley_cues_mix_and_pass_loudness(self):
        with tempfile.TemporaryDirectory(prefix='v73-foley-') as td:
            p = Path(td)
            (p / 'data').mkdir()
            (p / 'script.json').write_text(json.dumps({
                'title': 'Test Foley Drama',
                'tone': 'serious',
                'voice': 'bm_george',
                'speed': 1.0,
                'music': 'piano',
                'target': 10,
                'loop': False,
                'fiction': True,
                'sources': ['Original fiction test fixture'],
                'lines': [
                    {'text': 'Outside in the rain he kept every drawing.', 'caps': 'Outside in | the rain he | kept every | drawing.'},
                    {'text': 'When she opened his coat everything changed.', 'beat': 'open', 'caps': 'When she | opened his | coat everything | changed.'},
                ],
            }))
            (p / 'data' / 'cues.json').write_text(json.dumps({
                'duration': 10.0,
                'cues': [
                    {'t': 0.5, 'type': 'rain_window', 'gain': 0.4, 'dur': 2.2},
                    {'t': 1.2, 'type': 'pencil_draw', 'gain': 0.35, 'dur': 1.5},
                    {'t': 3.2, 'type': 'paper_soft', 'gain': 0.4},
                    {'t': 4.5, 'type': 'cloth_rustle', 'gain': 0.4},
                    {'t': 5.8, 'type': 'door_latch', 'gain': 0.45},
                    {'t': 7.0, 'type': 'clock_tick', 'gain': 0.35, 'dur': 2.0},
                ],
            }))
            r = subprocess.run([sys.executable, str(MIX), str(p)], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, msg=r.stdout + r.stderr)
            self.assertIn('loudness: PASS', r.stdout)
            self.assertTrue((p / 'data' / 'mix.wav').is_file())

    def test_metadata_check_supports_quotes_yaml_list_and_sibling_cover(self):
        with tempfile.TemporaryDirectory(prefix='v73-meta-') as td:
            p = Path(td)
            renders = p / 'renders'
            renders.mkdir()
            cover = renders / 'Demo-cover.jpg'
            ff = subprocess.run([
                'ffmpeg', '-y', '-v', 'error',
                '-f', 'lavfi', '-i', 'color=c=#182436:s=1080x1920:d=1',
                '-frames:v', '1', str(cover),
            ], capture_output=True, text=True)
            self.assertEqual(ff.returncode, 0, msg=ff.stderr)
            desc_body = (
                'Every evening a quiet worker leaves for his late shift while his young '
                'daughter pushes another pencil drawing into his coat pocket hoping he '
                'will look inside before morning returns when a loose pocket seam '
                'drops every folded paper note onto the hallway floor at last.\n\n'
                '#shorts #storytime #animation\n'
            )
            word_count = len(desc_body.split())
            md = renders / 'Demo-metadata.md'
            md.write_text(
                'title: "When the Father Carried Every Drawing Home"\n'
                'pattern: P1\n'
                "act: 'Carried'\n"
                'title-is-act-outcome: no\n'
                f'description-words: {word_count}\n'
                'hashtags: 3\n'
                'tags:\n'
                '  - family drama\n'
                '  - short film\n'
                '  - fatherhood\n'
                '  - emotional story\n'
                '  - 2d animation\n'
                'cover: "Demo-cover.jpg"\n'
                'shelf: pass\n\n'
                f'```text\n{desc_body}```\n'
            )
            r = subprocess.run([sys.executable, str(META), str(p)], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, msg=r.stdout + r.stderr)
            self.assertIn('METADATA: PASS', r.stdout)
            self.assertTrue((renders / 'Demo-cover-shelf.jpg').is_file())

    def test_new_video_stamps_skill_root_and_poster_studio_renders(self):
        with tempfile.TemporaryDirectory(prefix='v73-new-') as td:
            r = subprocess.run(['bash', str(NEW_VIDEO), 'sample-proj', '--dir', td], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, msg=r.stdout + r.stderr)
            proj = Path(td) / 'sample-proj'
            stamp = proj / '.tall-tale' / 'skill-root'
            self.assertTrue(stamp.is_file())
            self.assertEqual(Path(stamp.read_text().strip()).resolve(), SKILL.resolve())
            self.assertTrue((proj / 'thumb.html').is_file())
            self.assertTrue((proj / 'src' / 'thumb.ts').is_file())
            self.assertTrue((proj / 'tools' / 'render_thumbs.mjs').is_file())
            self.assertTrue((proj / 'build' / 'thumb.js').is_file())
            rt = subprocess.run(['node', 'tools/render_thumbs.mjs', 'Demo'], cwd=str(proj), capture_output=True, text=True)
            self.assertEqual(rt.returncode, 0, msg=rt.stdout + rt.stderr)
            self.assertTrue((proj / 'renders' / 'Demo-cover.jpg').is_file())
            self.assertTrue((proj / 'renders' / 'Demo-thumb.jpg').is_file())
            self.assertTrue((proj / 'renders' / 'Demo-thumb-16x9.jpg').is_file())
            sys.path.insert(0, str(SKILL / 'scripts'))
            from metadata_check import jpeg_size
            self.assertEqual(jpeg_size(proj / 'renders' / 'Demo-cover.jpg'), (1080, 1920))
            self.assertEqual(jpeg_size(proj / 'renders' / 'Demo-thumb.jpg'), (1080, 1920))
            self.assertEqual(jpeg_size(proj / 'renders' / 'Demo-thumb-16x9.jpg'), (1280, 721))


if __name__ == '__main__':
    unittest.main()
