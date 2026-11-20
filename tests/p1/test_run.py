import contextlib
import importlib.util
import io
import json
import tempfile
import unittest
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("tall_tale_run", ROOT / "scripts" / "run.py")
run = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(run)


class RunnerContracts(unittest.TestCase):
    def project(self, mode):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        p = Path(tmp.name)
        (p / "script.json").write_text(json.dumps({"mode": mode, "lines": []}))
        (p / "tools").mkdir()
        (p / "tools" / "capture.mjs").write_text("// capture stub for orchestration tests\n")
        return p

    def test_mode_rules_and_strict_default(self):
        p = self.project("draft")
        _, mode = run.load_project(p)
        args = run.build_parser().parse_args(["master", str(p)])
        with self.assertRaisesRegex(run.RunFailure, "draft mode refuses master"):
            run.ensure_mode_contract(p, mode, "master", args)
        self.assertTrue(run.strict_for("high-quality"))
        self.assertFalse(run.strict_for("draft"))
        args = run.build_parser().parse_args(["check", str(self.project("high-quality"))])
        with mock.patch.object(run, "run_child") as child:
            run.capture_check(args.project, "high-quality", args, capture=True, logs=[])
            self.assertEqual(child.call_args.kwargs["env"]["CAP_CHECK"], "strict")

    def test_client_review_requires_approval(self):
        p = self.project("client-review")
        _, mode = run.load_project(p)
        args = run.build_parser().parse_args(["master", str(p)])
        with self.assertRaisesRegex(run.RunFailure, "--approved"):
            run.ensure_mode_contract(p, mode, "master", args)

    def test_invalid_mode_json_fail_path(self):
        p = self.project("latest")
        stdout = io.StringIO()
        with contextlib.redirect_stdout(stdout):
            code = run.main(["check", str(p), "--json"])
        payload = json.loads(stdout.getvalue())
        self.assertNotEqual(code, 0)
        self.assertEqual(payload["errors"][0]["code"], "MODE_INVALID")

    def test_json_pass_path(self):
        p = self.project("standard")
        stdout = io.StringIO()
        with mock.patch.object(run, "plan"), contextlib.redirect_stdout(stdout):
            code = run.main(["plan", str(p), "--json"])
        payload = json.loads(stdout.getvalue())
        self.assertEqual(code, 0)
        self.assertTrue(payload["ok"])
        self.assertEqual(payload["status"], "PASS")

    def test_framing_warning_has_fix_hint(self):
        _, warnings, _ = run.parse_diagnostics([
            "FRAMING (warning): s01 Alice subject under 15% of frame height → hint: move camera to about 2.9 m"
        ])
        self.assertEqual(warnings[0]["code"], "FRAMING_ADVISORY")
        self.assertEqual(warnings[0]["fixHint"], "move camera to about 2.9 m")


if __name__ == "__main__":
    unittest.main()
