import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class PackageSkill(unittest.TestCase):
    def test_lean_archive_excludes_runtime_junk_and_rnd(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp) / "skill.zip"
            subprocess.run(["bash", str(ROOT / "scripts/package_skill.sh"), str(archive)], cwd=ROOT, check=True, capture_output=True, text=True)
            with zipfile.ZipFile(archive) as z:
                names = z.namelist()
            self.assertFalse(any("__pycache__" in n or n.endswith(".pyc") for n in names))
            self.assertFalse(any(n.startswith("library/previews/") or n.startswith("legacy/") for n in names))
            self.assertFalse(any(n.startswith("docs/studies/") for n in names))
            self.assertIn("docs/README.md", names)
            self.assertIn("scripts/run.py", names)


if __name__ == "__main__":
    unittest.main()
