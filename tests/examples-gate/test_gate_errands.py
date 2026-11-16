#!/usr/bin/env python3
"""Examples-gate errand regression tests (P2 Seat 6: CD-2 + CD-3).

CD-3 / G-1: the gate must invoke build_bridge.py WITH --force. The
scaffold always contains the template's native/ skeleton, and the
builder refuses to overwrite it without --force, so without the flag
the strict leg is UNEXECUTED for every bridged example. This test
stubs the builder with one that reproduces the refusal and asserts
the gate still executes the strict leg end-to-end.

CD-2 / G-2: every failure mode must emit a verdict line. A scaffold
failure (the early-return path that used to leave `legs` without an
'overlay' key and crash main() with KeyError) and an outright
exception inside an example's legs must both still print the
per-example FAIL line AND the final EXAMPLES GATE line.

Run: python3 tests/examples-gate/test_gate_errands.py
"""
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..",
                                "scripts"))
import examples_gate as g  # noqa: E402


def make_fake_tree(root):
    """A minimal skill-shaped tree with one bridged fake example."""
    skill = os.path.join(root, "skill")
    ex = os.path.join(skill, "library", "examples", "ex99-fake")
    os.makedirs(os.path.join(ex, "src"))
    os.makedirs(os.path.join(ex, "data"))
    os.makedirs(os.path.join(ex, "scenes"))
    os.makedirs(os.path.join(skill, "scripts"))
    with open(os.path.join(ex, "script.json"), "w") as f:
        json.dump({"lines": [{"text": "Hi."}]}, f)
    with open(os.path.join(ex, "data", "lines.json"), "w") as f:
        json.dump({"duration": 1.0,
                   "lines": [{"i": 0, "start": 0.3, "end": 0.9}]}, f)
    with open(os.path.join(ex, "data", "words.json"), "w") as f:
        json.dump([], f)
    with open(os.path.join(ex, "src", "shots.ts"), "w") as f:
        f.write("// fakeSymbol lives here\n")
    with open(os.path.join(ex, "CHECKS.md"), "w") as f:
        f.write("# EX99 — CHECKS\n\n"
                "Duration (estimate): **1.00 s**, 1 lines.\n\n"
                "## Engine features exercised\n"
                "- `fakeSymbol`\n\n"
                "## QA pass criteria\n"
                "- Canvas overflow: none.\n")
    with open(os.path.join(ex, "scenes", "s01.scene.json"), "w") as f:
        json.dump({"shot": {"at": 0.0, "duration": 1.0}}, f)
    repo = os.path.join(root, "talerender")
    os.makedirs(os.path.join(repo, "tools", "bridge"))
    with open(os.path.join(repo, "tools", "bridge",
                           "build_bridge.py"), "w") as f:
        f.write("# stub builder (existence only; run() is stubbed)\n")
    return skill, repo


def main():
    root = tempfile.mkdtemp(prefix="eg-errands-")
    saved = (g.SKILL, g.EXAMPLES_DIR, g.run, g.find_bun,
             os.environ.get("TALERENDER_REPO"))
    try:
        skill, repo = make_fake_tree(root)
        g.SKILL = skill
        g.EXAMPLES_DIR = os.path.join(skill, "library", "examples")
        g.find_bun = lambda: "/bin/true"  # noqa: E731
        os.environ["TALERENDER_REPO"] = repo
        builder_calls = []
        scaffold_ok = {"v": True}

        def fake_run(cmd, cwd=None, env=None, timeout=None):
            if any("new_video.sh" in str(c) for c in cmd):
                if not scaffold_ok["v"]:
                    return 1, "stub scaffold kaboom"
                proj = os.path.join(cmd[-1], cmd[2])
                os.makedirs(os.path.join(proj, "native", "scenes",
                                         "film"), exist_ok=True)
                os.makedirs(os.path.join(proj, "src"), exist_ok=True)
                os.makedirs(os.path.join(proj, "data"), exist_ok=True)
                return 0, ""
            if any("build_bridge.py" in str(c) for c in cmd):
                builder_calls.append(list(cmd))
                if "--force" not in cmd:
                    return 2, ("build-bridge: native already contains "
                               "scenes, film — refusing to overwrite")
                proj = cmd[cmd.index("--project") + 1]
                with open(os.path.join(proj, "native", "film.json"),
                          "w") as f:
                    f.write("{}")
                return 0, "VERIFICATION PASSED"
            if any("capture_native" in str(c) for c in cmd):
                return 0, "CHECK OK"
            return 0, ""  # bun build

        g.run = fake_run

        # --- CD-3 / G-1: bridged strict leg EXECUTES ---------------
        name, legs, failures, _ = g.gate_example(
            os.path.join(g.EXAMPLES_DIR, "ex99-fake"),
            os.path.join(root, "work"), "/bin/true")
        os.makedirs(os.path.join(root, "work"), exist_ok=True)
        assert failures == [], f"bridged fake should pass, got {failures}"
        assert legs["strict"] == "OK", legs
        assert builder_calls and "--force" in builder_calls[0], \
            f"builder not called with --force: {builder_calls}"

        # --- CD-2 / G-2a: scaffold failure still prints verdicts ---
        scaffold_ok["v"] = False
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = g.main(["--only", "ex99-fake"])
        out = buf.getvalue()
        assert rc == 1, (rc, out)
        assert "ex99-fake: FAIL" in out, out
        assert "EXAMPLES GATE: FAIL" in out, out

        # --- CD-2 / G-2b: an exception in the legs still prints ----
        real_gate_example = g.gate_example

        def boom(*a, **k):
            raise RuntimeError("stub leg explosion")

        g.gate_example = boom
        try:
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                rc = g.main(["--only", "ex99-fake"])
            out = buf.getvalue()
        finally:
            g.gate_example = real_gate_example
        assert rc == 1, (rc, out)
        assert "ex99-fake: FAIL" in out, out
        assert "stub leg explosion" in out, out
        assert "EXAMPLES GATE: FAIL" in out, out

        print("gate-errands tests: PASS (G-1: builder called with "
              "--force, bridged strict leg executes; G-2: scaffold "
              "failure and leg exception both still emit the "
              "per-example FAIL line and the EXAMPLES GATE verdict)")
        return 0
    finally:
        (g.SKILL, g.EXAMPLES_DIR, g.run, g.find_bun) = saved[:4]
        if saved[4] is None:
            os.environ.pop("TALERENDER_REPO", None)
        else:
            os.environ["TALERENDER_REPO"] = saved[4]
        shutil.rmtree(root, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
