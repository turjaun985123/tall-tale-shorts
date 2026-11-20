import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("storyboard_compile", ROOT / "template/tools/storyboard_compile.py")
compiler = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(compiler)


class StoryboardCompiler(unittest.TestCase):
    def test_two_shot_compile_and_safe_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp)
            (project / "src").mkdir()
            (project / "script.json").write_text(json.dumps({"lines": [{}, {}]}))
            storyboard = {
                "cast": [{"id": "Alice", "preset": "adult"}],
                "sets": [{"id": "Meadow", "type": "meadow", "atmosphere": "golden"}],
                "shots": [
                    {"id": "s01", "at": {"line": 0}, "note": "wide", "set": "Meadow", "show": ["Alice"],
                     "camera": {"helper": "slow-push", "from": [0, 3, 8], "to": [0, 2, 5], "look": [0, 1, 0]},
                     "actors": [{"cast": "Alice", "position": [0, 0, 0], "pose": "wave", "mood": "happy"}]},
                    {"id": "s02", "at": {"line": 1}, "note": "reaction", "set": "Meadow", "show": ["Alice"],
                     "camera": {"helper": "reaction-cut-in", "from": [0, 2, 5], "to": [0, 2, 4], "look": [0, 1, 0]},
                     "actors": [{"cast": "Alice", "position": [0, 0, 0], "mood": "shock"}]},
                ],
            }
            (project / "storyboard.json").write_text(json.dumps(storyboard))
            out = compiler.compile_project(project)
            text = out.read_text()
            self.assertIn("active: { scene: set.scene, show: activeShow }", text)
            with self.assertRaisesRegex(compiler.StoryboardError, "hand-edited"):
                out.write_text("hand edit")
                compiler.compile_project(project)
            compiler.compile_project(project, force=True)
            self.assertIn("STORYBOARD_BODY_SHA256", out.read_text())


if __name__ == "__main__":
    unittest.main()
