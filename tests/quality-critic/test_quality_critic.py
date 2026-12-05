#!/usr/bin/env python3
"""Gate 8 tests: the independent Quality Critic validator (template/tools/quality_critic.py).

Plain unittest, no pytest. Each test builds a temp fixture project
(data/lines.json + renders/<slug>.mp4 + review/CRITIC.json), runs the tool
as a subprocess, and asserts the exit code and verdict line.
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
CRITIC_TOOL = SKILL / 'template' / 'tools' / 'quality_critic.py'

DURATION = 20.0
LINE_STARTS = [0.3, 5.0, 10.0, 15.0]


def good_critic():
    """A CRITIC.json that passes every Gate 8 check for the fixture below."""
    return {
        'maker': 'maker-run-1',
        'critic': 'critic-run-9',
        'master': 'renders/demo.mp4',
        'watched_master': True,
        'watch': {'segments': [[0.0, 20.0]], 'full_speed': True},
        'scores': {
            'story': 5,
            'acting': 4,
            'visual_event': 4,
            'camera': 4,
            'pacing': 5,
            'sound_performance': 4,
            'hook_button': 5,
        },
        'beats': [
            {'t': start, 'note': f'Beat at {start:.1f}s lands with a clear visual event.'}
            for start in LINE_STARTS
        ],
        'fatal': [],
    }


def build_project(root, critic):
    """Write the fixture project under root; critic=None omits CRITIC.json."""
    p = Path(root)
    (p / 'data').mkdir(parents=True)
    (p / 'renders').mkdir(parents=True)
    (p / 'review').mkdir(parents=True)
    (p / 'data' / 'lines.json').write_text(json.dumps({
        'duration': DURATION,
        'voice': 'am_michael',
        'speed': 1.05,
        'lines': [
            {'i': i, 'text': f'Line {i}.', 'start': start, 'end': start + 4.0}
            for i, start in enumerate(LINE_STARTS)
        ],
    }))
    (p / 'renders' / 'demo.mp4').write_bytes(b'\x00\x00\x00\x18ftypmp42-fixture')
    if critic is not None:
        (p / 'review' / 'CRITIC.json').write_text(json.dumps(critic))
    return p


def run_tool(project, *extra):
    return subprocess.run(
        [sys.executable, str(CRITIC_TOOL), str(project), *extra],
        capture_output=True, text=True,
    )


class QualityCriticTests(unittest.TestCase):
    def run_case(self, critic):
        with tempfile.TemporaryDirectory(prefix='quality-critic-') as td:
            project = build_project(td, critic)
            return run_tool(project)

    def assert_fail_with(self, result, code):
        self.assertEqual(result.returncode, 1, msg=result.stdout + result.stderr)
        self.assertIn('QUALITY CRITIC: FAIL', result.stdout)
        self.assertIn(f'FAIL {code}:', result.stdout)

    def test_full_pass_fixture(self):
        r = self.run_case(good_critic())
        self.assertEqual(r.returncode, 0, msg=r.stdout + r.stderr)
        self.assertIn('QUALITY CRITIC: PASS', r.stdout)
        self.assertNotIn('FAIL ', r.stdout)

    def test_json_mode_reports_pass_object(self):
        with tempfile.TemporaryDirectory(prefix='quality-critic-') as td:
            project = build_project(td, good_critic())
            r = run_tool(project, '--json')
            self.assertEqual(r.returncode, 0, msg=r.stdout + r.stderr)
            payload = json.loads(r.stdout)
            self.assertEqual(payload['verdict'], 'PASS')
            self.assertEqual(payload['failures'], [])
            self.assertAlmostEqual(payload['score_mean'], 31 / 7)

    def test_same_author_fails(self):
        critic = good_critic()
        critic['critic'] = critic['maker']
        self.assert_fail_with(self.run_case(critic), 'CRITIC-SAME-AUTHOR')

    def test_empty_critic_id_fails(self):
        critic = good_critic()
        critic['critic'] = '  '
        self.assert_fail_with(self.run_case(critic), 'CRITIC-SAME-AUTHOR')

    def test_not_watched_fails(self):
        critic = good_critic()
        critic['watched_master'] = False
        self.assert_fail_with(self.run_case(critic), 'CRITIC-NOT-WATCHED')

    def test_scrubbed_watch_fails(self):
        critic = good_critic()
        critic['watch']['full_speed'] = False
        self.assert_fail_with(self.run_case(critic), 'CRITIC-NOT-WATCHED')

    def test_low_score_fails(self):
        critic = good_critic()
        critic['scores']['acting'] = 2
        self.assert_fail_with(self.run_case(critic), 'CRITIC-SCORE')

    def test_mean_below_four_fails(self):
        critic = good_critic()
        critic['scores'] = {key: 3.5 for key in critic['scores']}
        r = self.run_case(critic)
        self.assert_fail_with(r, 'CRITIC-SCORE')
        self.assertIn('mean', r.stdout)

    def test_missing_score_fails(self):
        critic = good_critic()
        del critic['scores']['camera']
        self.assert_fail_with(self.run_case(critic), 'CRITIC-SCORE')

    def test_coverage_below_95_percent_fails(self):
        critic = good_critic()
        critic['watch']['segments'] = [[0.0, 10.0]]  # 50% of the 20s master
        self.assert_fail_with(self.run_case(critic), 'CRITIC-COVERAGE')

    def test_overlapping_segments_merge_for_coverage(self):
        critic = good_critic()
        critic['watch']['segments'] = [[0.0, 12.0], [10.0, 20.0]]
        r = self.run_case(critic)
        self.assertEqual(r.returncode, 0, msg=r.stdout + r.stderr)
        self.assertIn('QUALITY CRITIC: PASS', r.stdout)

    def test_missing_beat_note_fails(self):
        critic = good_critic()
        critic['beats'] = critic['beats'][:3]  # 3 notes for 4 lines
        self.assert_fail_with(self.run_case(critic), 'CRITIC-BEATS')

    def test_short_beat_note_fails(self):
        critic = good_critic()
        critic['beats'][1]['note'] = 'fine'
        self.assert_fail_with(self.run_case(critic), 'CRITIC-BEATS')

    def test_beats_not_spanning_last_line_fails(self):
        critic = good_critic()
        critic['beats'] = [
            {'t': start, 'note': 'A real note about this beat on screen.'}
            for start in [0.3, 5.0, 10.0, 11.0]
        ]
        self.assert_fail_with(self.run_case(critic), 'CRITIC-BEATS')

    def test_fatal_flaw_fails(self):
        critic = good_critic()
        critic['fatal'] = ['Character stands talking for 6s with no visual event.']
        r = self.run_case(critic)
        self.assert_fail_with(r, 'CRITIC-FATAL')

    def test_missing_critic_file_fails(self):
        r = self.run_case(None)
        self.assert_fail_with(r, 'CRITIC-MISSING')

    def test_missing_master_file_fails(self):
        critic = good_critic()
        critic['master'] = 'renders/never-rendered.mp4'
        self.assert_fail_with(self.run_case(critic), 'CRITIC-MASTER')

    def test_missing_lines_json_is_input_error(self):
        with tempfile.TemporaryDirectory(prefix='quality-critic-') as td:
            project = build_project(td, good_critic())
            (project / 'data' / 'lines.json').unlink()
            r = run_tool(project)
            self.assertEqual(r.returncode, 2, msg=r.stdout + r.stderr)
            self.assertNotIn('QUALITY CRITIC: PASS', r.stdout)
            self.assertNotIn('QUALITY CRITIC: FAIL', r.stdout)


if __name__ == '__main__':
    unittest.main()
