#!/usr/bin/env python3
"""Unit tests for template/tools/project_state.py (Agent 05, v6 batch 4).

Stdlib unittest only. Every test drives the REAL CLI as a subprocess
against a fake project + fake skill built in a tmp dir -- no pipeline
stage ever runs; "running a stage" is simulated by writing its declared
outputs, then stamping, which is exactly the contract the workflow will
use. Run:  python3 -m unittest discover -s tests/05 -v
       or: python3 tests/05/test_project_state.py
"""
import json, subprocess, sys, tempfile, unittest
from pathlib import Path

# Vendored home (v6 integration): parents[2] IS the skill root here
# (in the work area it was the work root, hence the extra "skill" hop).
TOOL = (Path(__file__).resolve().parents[2]
        / "template" / "tools" / "project_state.py")


def write(p, text):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)


class FakeProject(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="ps05-"))
        self.proj = self.tmp / "proj"
        self.skill = self.tmp / "skill"
        # fake skill: SKILL.md frontmatter version + the two skill-side tools
        write(self.skill / "SKILL.md", "---\nversion: 9.9\n---\n# fake\n")
        write(self.skill / "scripts" / "voice.py", "# voice v1\n")
        write(self.skill / "scripts" / "words.py", "# words v1\n")
        # fake project, scaffold-shaped (new_video.sh layout)
        write(self.proj / "script.json", '{"lines": [{"text": "hi"}]}\n')
        write(self.proj / "package.json", '{"scripts": {"build": "bun build"}}\n')
        write(self.proj / "src" / "shots.ts", "// shots v1\n")
        write(self.proj / "src" / "main.ts", "// main\n")
        write(self.proj / "tools" / "capture.mjs", "// capture v1\n")
        write(self.proj / "tools" / "mix.py", "# mix v1\n")
        write(self.proj / "tools" / "script_lint.py", "# lint v1\n")
        for d in ("data", "build", "review", "renders"):
            (self.proj / d).mkdir(parents=True, exist_ok=True)

    def cli(self, *argv):
        r = subprocess.run(
            [sys.executable, str(TOOL), "--project", str(self.proj),
             "--skill", str(self.skill), *argv],
            capture_output=True, text=True)
        return r.returncode, r.stdout, r.stderr

    def stamp(self, stage):
        rc, out, err = self.cli("stamp", stage)
        self.assertEqual(rc, 0, f"stamp {stage}: {err}")
        return out

    def status_map(self):
        rc, out, err = self.cli("status")
        self.assertEqual(rc, 0, err)
        m = {}
        for line in out.splitlines():
            if line and not line.startswith(" "):
                name, status = line.split()
                m[name] = status
        return m, out

    def resume_list(self, target):
        rc, out, err = self.cli("resume", "--to", target)
        self.assertEqual(rc, 0, err)
        names = []
        for line in out.splitlines():
            line = line.strip()
            if line and line[0].isdigit() and ". " in line:
                names.append(line.split(". ", 1)[1].split(" (", 1)[0])
        return names, out

    # -- simulated stage runs: write the declared outputs, then stamp ----
    def run_script(self):
        self.stamp("script")

    def run_build(self):
        write(self.proj / "build" / "main.js", "// bundle\n")
        write(self.proj / "build" / "sheet.js", "// sheet bundle\n")
        self.stamp("build")

    def run_voice(self):
        write(self.proj / "data" / "narration.wav", "WAVBYTES")
        write(self.proj / "data" / "lines.json", '{"lines": []}')
        self.stamp("voice")

    def run_words(self):
        write(self.proj / "data" / "words.json", "[]")
        write(self.proj / "data" / "words.txt", "")
        self.stamp("words")

    def run_cues(self):
        write(self.proj / "data" / "cues.json", '{"duration": 1, "cues": []}')
        self.stamp("cues")

    def run_mix(self):
        write(self.proj / "data" / "mix.wav", "MIXBYTES")
        self.stamp("mix")

    def run_check(self):
        self.stamp("check")

    def run_sheet(self):
        write(self.proj / "review" / "all.jpg", "JPGBYTES")
        self.stamp("sheet")

    def run_video(self):
        write(self.proj / "renders" / "film.mp4", "MP4BYTES")
        self.stamp("video")

    def run_all(self):
        self.cli("init")
        self.run_script(); self.run_build(); self.run_voice()
        self.run_words(); self.run_cues(); self.run_mix()
        self.run_check(); self.run_sheet(); self.run_video()

    # -- tests ------------------------------------------------------------
    def test_init_then_everything_missing(self):
        rc, out, err = self.cli("init")
        self.assertEqual(rc, 0, err)
        led = json.loads((self.proj / "data" / "project.json").read_text())
        self.assertEqual(led["format"], "tall-tale-project-state")
        m, _ = self.status_map()
        self.assertEqual(set(m.values()), {"MISSING"})
        self.assertEqual(len(m), 9)

    def test_full_lifecycle_all_fresh_verify_ok(self):
        self.run_all()
        m, _ = self.status_map()
        self.assertEqual(set(m.values()), {"FRESH"}, m)
        rc, out, err = self.cli("verify")
        self.assertEqual(rc, 0, err)
        self.assertIn("VERIFY: OK", out)

    def test_input_edit_stale_names_the_file(self):
        self.run_all()
        write(self.proj / "script.json", '{"lines": [{"text": "EDITED"}]}\n')
        m, out = self.status_map()
        self.assertEqual(m["voice"], "STALE")
        self.assertIn("input changed: script.json", out)
        # downstream propagation, and build correctly NOT stale:
        # build does not consume script.json (page fetches it at runtime)
        self.assertEqual(m["words"], "STALE")
        self.assertEqual(m["mix"], "STALE")
        self.assertEqual(m["build"], "FRESH")
        rc, out, _ = self.cli("verify")
        self.assertEqual(rc, 1)
        self.assertIn("VERIFY: FAILED", out)

    def test_stage_skipped_no_outputs(self):
        self.cli("init")
        self.run_script()
        self.run_words()  # words stamped although voice never ran
        m, _ = self.status_map()
        self.assertEqual(m["voice"], "MISSING")       # never stamped
        self.assertNotEqual(m["words"], "FRESH")      # inputs were missing
        self.assertEqual(m["video"], "MISSING")

    def test_tool_upgrade_is_tool_changed_not_plain_stale(self):
        self.run_all()
        write(self.proj / "tools" / "capture.mjs", "// capture v2 UPGRADED\n")
        m, out = self.status_map()
        self.assertEqual(m["cues"], "TOOL-CHANGED")
        self.assertEqual(m["check"], "TOOL-CHANGED")
        self.assertIn("TOOL-CHANGED: tool tools/capture.mjs", out)
        self.assertEqual(m["mix"], "STALE")           # downstream of cues
        self.assertEqual(m["voice"], "FRESH")         # unrelated stage

    def test_skill_version_bump_is_tool_changed(self):
        self.run_all()
        write(self.skill / "SKILL.md", "---\nversion: 10.0\n---\n# fake\n")
        m, _ = self.status_map()
        # the version stamp is recorded per stage, so a skill upgrade
        # flags EVERY stamped stage TOOL-CHANGED until it is re-stamped
        self.assertEqual(set(m.values()), {"TOOL-CHANGED"}, m)
        # re-stamping a stage under the new version clears that stage
        # (once its own upstream is cleared); un-stamped stages keep
        # the TOOL-CHANGED flag
        self.stamp("script")
        self.stamp("voice")
        m, _ = self.status_map()
        self.assertEqual(m["script"], "FRESH")
        self.assertEqual(m["voice"], "FRESH")
        self.assertEqual(m["words"], "TOOL-CHANGED")

    def test_skill_tool_file_edit_is_tool_changed(self):
        self.run_all()
        write(self.skill / "scripts" / "voice.py", "# voice v2\n")
        m, _ = self.status_map()
        self.assertEqual(m["voice"], "TOOL-CHANGED")
        self.assertEqual(m["words"], "STALE")  # downstream, own tool intact

    def test_resume_minimal_after_script_edit(self):
        self.run_all()
        write(self.proj / "script.json", '{"lines": [{"text": "EDITED"}]}\n')
        names, _ = self.resume_list("mix")
        self.assertEqual(names, ["script", "voice", "words", "cues", "mix"])
        names, _ = self.resume_list("video")
        self.assertEqual(names,
                         ["script", "voice", "words", "cues", "mix", "video"])

    def test_resume_minimal_after_src_edit(self):
        self.run_all()
        write(self.proj / "src" / "shots.ts", "// shots v2 EDITED\n")
        names, _ = self.resume_list("video")
        # words/voice untouched; check/sheet are not ancestors of video
        self.assertEqual(names, ["build", "cues", "mix", "video"])

    def test_resume_nothing_when_fresh(self):
        self.run_all()
        names, out = self.resume_list("video")
        self.assertEqual(names, [])
        self.assertIn("nothing to do", out)

    def test_stamp_idempotent(self):
        self.cli("init")
        self.run_voice()
        before = (self.proj / "data" / "project.json").read_bytes()
        out = self.stamp("voice")
        self.assertIn("idempotent", out)
        after = (self.proj / "data" / "project.json").read_bytes()
        self.assertEqual(before, after)

    def test_corrupt_ledger_loud_and_untouched(self):
        self.cli("init")
        led = self.proj / "data" / "project.json"
        led.write_bytes(b"{ this is not json !!!")
        before = led.read_bytes()
        for argv in (("status",), ("verify",), ("stamp", "voice"),
                     ("resume",), ("init",)):
            rc, out, err = self.cli(*argv)
            self.assertEqual(rc, 2, f"{argv}: rc={rc}")
            self.assertIn("CORRUPT LEDGER", err)
            self.assertEqual(led.read_bytes(), before,
                             f"{argv} modified a corrupt ledger")

    def test_wrong_format_tag_is_corrupt(self):
        self.cli("init")
        led = self.proj / "data" / "project.json"
        led.write_text('{"format": "something-else", "version": 1, '
                       '"stages": {}}')
        rc, out, err = self.cli("status")
        self.assertEqual(rc, 2)
        self.assertIn("CORRUPT LEDGER", err)

    def test_output_deleted_is_missing_and_names_file(self):
        self.run_all()
        (self.proj / "data" / "mix.wav").unlink()
        m, out = self.status_map()
        self.assertEqual(m["mix"], "MISSING")
        self.assertIn("output missing: data/mix.wav", out)
        self.assertEqual(m["video"], "STALE")  # input gone + upstream

    def test_directory_input_change_detected(self):
        self.run_all()
        write(self.proj / "src" / "extra.ts", "// new module\n")
        m, out = self.status_map()
        self.assertEqual(m["build"], "STALE")
        self.assertIn("input changed: src/", out)

    def test_output_tampered_is_stale(self):
        self.run_all()
        write(self.proj / "data" / "mix.wav", "DIFFERENTBYTES")
        m, out = self.status_map()
        self.assertEqual(m["mix"], "STALE")
        self.assertIn("output changed: data/mix.wav", out)

    def test_missing_ledger_and_unknown_stage_are_loud(self):
        rc, out, err = self.cli("status")
        self.assertEqual(rc, 2)
        self.assertIn("no ledger", err)
        self.cli("init")
        rc, out, err = self.cli("stamp", "nope")
        self.assertEqual(rc, 2)
        self.assertIn("unknown stage", err)
        rc, out, err = self.cli("resume", "--to", "nope")
        self.assertEqual(rc, 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
