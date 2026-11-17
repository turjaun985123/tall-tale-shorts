#!/usr/bin/env python3
"""Discovery probe corpus — the frozen regression gate for discovery
(v7 P2 Seat 8; roadmap S4.6, finding b2-14 P11).

Runs the FROZEN corpus in probes.json (same directory) against the
shipped template/tools/discover.py:

  - 40 frozen `need` probes: a need passes iff at least one expected
    ref ('kind:*' = any item of that kind) appears in the top 3 of
    `discover.py need "<query>" --json`. The corpus includes every
    b2-14 S4 probe, the hat case and the storm case, and at least one
    probe per catalog kind (all 20 kinds at freeze time).
  - 4 frozen `check` probes: `check <bare-id> --json` must report
    found, detail the expected first ref, and disclose EXACTLY the
    expected match set (ambiguity disclosure, b2-14 P12) — a silent
    first hit, a missing match, or an extra match all FAIL.

Verdict line: `DISCOVERY PROBES: n/N PASS` (+ per-case FAIL lines).
Exit 0 = corpus green, 1 = at least one need regressed.

Stdlib unittest only; every run is a subprocess with a scrubbed env
(no $TALL_TALE_SKILL / $SKILL / $TALL_TALE_REG_DIR leaking in), so the
catalog under test is this skill tree's own library/index.json.
Run:  python3 tests/discovery-probes/test_discovery_probes.py
"""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2]
TOOL = SKILL / "template" / "tools" / "discover.py"
CORPUS = json.loads((Path(__file__).resolve().parent / "probes.json")
                    .read_text())


def clean_env():
    env = dict(os.environ)
    for var in ("TALL_TALE_SKILL", "SKILL", "TALL_TALE_REG_DIR"):
        env.pop(var, None)
    return env


def run_discover(*argv):
    r = subprocess.run([sys.executable, str(TOOL), *argv],
                       capture_output=True, text=True, cwd=str(SKILL),
                       env=clean_env(), timeout=120)
    if r.returncode != 0 and "--json" in argv and "check" not in argv:
        raise AssertionError(f"discover.py {argv} exited {r.returncode}: "
                             f"{r.stderr[-500:]}")
    return json.loads(r.stdout)


def matches_expect(ref, expect):
    if expect.endswith(":*"):
        return ref.split(":", 1)[0] == expect[:-2]
    return ref == expect


class DiscoveryProbes(unittest.TestCase):
    def test_needs(self):
        fails = []
        for case in CORPUS["needs"]:
            out = run_discover("need", case["query"], "--json")
            top3 = [x["ref"] for x in out["results"][:3]]
            if not any(matches_expect(r, e) for r in top3
                       for e in case["expect_any"]):
                fails.append(f"need {case['query']!r}: expected any of "
                             f"{case['expect_any']} in top 3, got {top3}")
        for f in fails:
            print("FAIL", f)
        self.assertEqual([], fails,
                         f"{len(fails)}/{len(CORPUS['needs'])} needs regressed")

    def test_checks(self):
        fails = []
        for case in CORPUS["checks"]:
            out = run_discover("check", case["item"], "--json")
            if not out.get("found"):
                fails.append(f"check {case['item']!r}: NOT FOUND "
                             f"(expected {case['expect_ref']})")
                continue
            if out.get("ref") != case["expect_ref"]:
                fails.append(f"check {case['item']!r}: detailed "
                             f"{out.get('ref')}, expected {case['expect_ref']}")
            if sorted(out.get("matches", [])) != sorted(case["expect_matches"]):
                fails.append(f"check {case['item']!r}: disclosed matches "
                             f"{out.get('matches')}, expected exactly "
                             f"{case['expect_matches']} (ambiguity disclosure)")
            want_amb = sorted(case["expect_matches"]) \
                if len(case["expect_matches"]) > 1 else []
            if sorted(out.get("ambiguous", [])) != want_amb:
                fails.append(f"check {case['item']!r}: ambiguous field "
                             f"{out.get('ambiguous')}, expected {want_amb}")
        for f in fails:
            print("FAIL", f)
        self.assertEqual([], fails,
                         f"{len(fails)} check-case assertion(s) failed")


if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(DiscoveryProbes)
    result = unittest.TextTestRunner(verbosity=1).run(suite)
    total = len(CORPUS["needs"]) + len(CORPUS["checks"])
    if result.wasSuccessful():
        print(f"DISCOVERY PROBES: {total}/{total} PASS "
              f"({len(CORPUS['needs'])} needs + {len(CORPUS['checks'])} checks)")
        sys.exit(0)
    print(f"DISCOVERY PROBES: FAIL (see per-case lines above; "
          f"corpus = {total} cases)")
    sys.exit(1)
