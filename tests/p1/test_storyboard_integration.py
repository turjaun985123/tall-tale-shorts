import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "template"
SHARED_NODE_MODULES = Path.home() / ".faceless-shorts" / "node_modules"


@unittest.skipUnless(shutil.which("bun") and SHARED_NODE_MODULES.is_dir(), "Bun and shared node modules are required")
class StoryboardIntegration(unittest.TestCase):
    def test_compile_build_and_chrome_check(self):
        with tempfile.TemporaryDirectory(prefix="storyboard-integration-") as tmp:
            project = Path(tmp) / "film"
            shutil.copytree(TEMPLATE, project, ignore=shutil.ignore_patterns("node_modules", "castsheets", "*.mp4"))
            (project / "node_modules").symlink_to(SHARED_NODE_MODULES, target_is_directory=True)
            (project / "tools" / "storyboard.schema.json").write_bytes((ROOT / "library/schemas/storyboard.schema.json").read_bytes())
            lines = [
                {"i": 0, "text": "A happy fox waves.", "start": 0.2, "end": 1.4},
                {"i": 1, "text": "The fox looks surprised.", "start": 1.6, "end": 3.0},
            ]
            script = {"title": "Storyboard fixture", "voice": "am_michael", "speed": 1, "tone": "funny", "lines": [
                {"text": lines[0]["text"], "caps": "A happy fox | waves."},
                {"text": lines[1]["text"], "caps": "The fox | looks surprised."},
            ]}
            (project / "script.json").write_text(json.dumps(script))
            (project / "data" / "lines.json").write_text(json.dumps({"duration": 3.2, "lines": lines}))
            words = []
            for i, tokens in enumerate((["A", "happy", "fox", "waves."], ["The", "fox", "looks", "surprised."])):
                for j, word in enumerate(tokens):
                    words.append({"w": word, "line": i, "s": 0.2 + i * 1.4 + j * 0.25, "e": 0.4 + i * 1.4 + j * 0.25})
            (project / "data" / "words.json").write_text(json.dumps(words))
            storyboard = {"cast": [{"id": "Alice", "preset": "adult"}],
                "sets": [{"id": "Meadow", "type": "meadow", "atmosphere": "golden"}],
                "shots": [
                    {"id": "s01", "at": {"line": 0}, "note": "opening", "set": "Meadow", "show": ["Alice"], "camera": {"helper": "slow-push", "from": [0, 3, 8], "to": [0, 2, 5], "look": [0, 1, 0]}, "actors": [{"cast": "Alice", "position": [0, 0, 0], "pose": "wave", "mood": "happy"}]},
                    {"id": "s02", "at": {"line": 1}, "note": "reaction", "set": "Meadow", "show": ["Alice"], "camera": {"helper": "reaction-cut-in", "from": [0, 2, 5], "to": [0, 2, 4], "look": [0, 1, 0]}, "actors": [{"cast": "Alice", "position": [0, 0, 0], "mood": "shock"}]},
                ]}
            (project / "storyboard.json").write_text(json.dumps(storyboard))
            subprocess.run(["python3", "tools/storyboard_compile.py", str(project), "--force"], cwd=project, check=True, capture_output=True, text=True)
            subprocess.run([str(SHARED_NODE_MODULES / ".bin/tsc"), "--noEmit", "-p", "tsconfig.json"], cwd=project, check=True, capture_output=True, text=True)
            subprocess.run(["bun", "run", "build"], cwd=project, check=True, capture_output=True, text=True)
            check = subprocess.run(["node", "tools/capture.mjs", "check"], cwd=project, check=True, capture_output=True, text=True, timeout=120)
            self.assertIn("CHECK OK", check.stdout)
            self.assertIn("CONTINUITY: clean", check.stdout)
            self.assertNotIn("STATE LEAK:", check.stdout)


if __name__ == "__main__":
    unittest.main()
