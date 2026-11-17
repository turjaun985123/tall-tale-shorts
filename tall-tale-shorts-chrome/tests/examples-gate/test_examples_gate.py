#!/usr/bin/env python3
"""Examples-gate tests (P2 Seat 1): census mechanics of scripts/
examples_gate.py, exercised against the REAL shipped CHECKS.md files
with stub strict-check verdicts, so the tests stay true whatever the
tree's staging state is:
  - with a stub strict PASS, ex06's census is clean (every claim either
    asserted or explicitly human-marked) — the gate's green condition;
  - with a stub strict UNEXECUTED, ex06's census fails with exactly the
    two D4-class unexecuted claims (overflow + continuity);
  - an unmarked human-only line is a census failure; the same line
    marked is not;
  - the duration/line-count header assertion actually compares numbers.
Run: python3 tests/examples-gate/test_examples_gate.py
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..",
                                "scripts"))
import examples_gate as g  # noqa: E402

SKILL = os.path.join(os.path.dirname(__file__), "..", "..")
EX06 = os.path.join(SKILL, "library", "examples", "ex06-finn-pip")


def main():
    ok = {"ran": True, "ok": True, "why": "", "output": "CHECK OK"}
    fails, counts = g.census(EX06, ok)
    assert fails == [], f"stub-PASS census should be clean, got {fails}"
    assert counts["asserted"] >= 25, counts
    assert counts["human_marked"] == 9, counts
    assert counts["records"] == 1, counts
    assert counts["unmarked_human"] == 0, counts

    un = {"ran": False, "ok": False, "why": "stub: not bridged",
          "output": ""}
    fails2, _ = g.census(EX06, un)
    unexec = [f for f in fails2 if "unexecuted claim" in f]
    assert len(unexec) == 2, fails2
    assert any("Canvas overflow" in f for f in unexec), fails2
    assert any("Continuity" in f for f in unexec), fails2

    bad = {"ran": True, "ok": False, "why": "", "output": "CHECK FAILED"}
    fails3, _ = g.census(EX06, bad)
    assert any("FAILED by the strict check" in f for f in fails3), fails3

    # Marker rule on a synthetic CHECKS.md: same human line, unmarked
    # fails, marked passes.
    import json
    import shutil
    import tempfile
    tmp = tempfile.mkdtemp(prefix="eg-test-")
    try:
        ex = os.path.join(tmp, "ex99-synthetic")
        shutil.copytree(EX06, ex)
        p = os.path.join(ex, "CHECKS.md")
        text = open(p).read()
        stripped = text.replace(" " + g.HUMAN_MARKER, "")
        assert g.HUMAN_MARKER not in stripped
        open(p, "w").write(stripped)
        f_unmarked, c_unmarked = g.census(ex, ok)
        assert c_unmarked["unmarked_human"] == 9, c_unmarked
        assert len(f_unmarked) == 9, f_unmarked
        open(p, "w").write(text)
        f_marked, _ = g.census(ex, ok)
        assert f_marked == [], f_marked
        # Duration assertion is real: corrupt the header number.
        open(p, "w").write(text.replace("22.42 s", "99.99 s"))
        f_dur, _ = g.census(ex, ok)
        assert any("duration claim" in f for f in f_dur), f_dur
        # Feature assertion is real: rename a symbol in shots.ts.
        sp = os.path.join(ex, "src", "shots.ts")
        open(sp, "w").write(open(sp).read().replace("chainActing",
                                                    "chainActingZZZ"))
        f_feat, _ = g.census(ex, ok)
        assert any("chainActing" in f for f in f_feat), f_feat
        _ = json  # silence linter; json used by gate module itself
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print("examples-gate tests: PASS (stub-PASS census clean: "
          f"asserted {counts['asserted']}, human-marked "
          f"{counts['human_marked']}, records {counts['records']}; "
          "unexecuted stub -> exactly 2 D4-class failures; marker, "
          "duration and feature assertions all bite)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
