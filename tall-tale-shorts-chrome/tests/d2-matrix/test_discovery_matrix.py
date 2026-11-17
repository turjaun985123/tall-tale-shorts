#!/usr/bin/env python3
"""D2 regression matrix — discovery must answer identically from
every seat a project copy of discover.py is ever run from (v7 P2;
roadmap §4.6, finding b2-14 P3).

The shared skill-root resolver (template/tools/skill_root.py, v7 P0)
is what makes this true; this test is its acceptance matrix:

  (a) the skill dir itself (skill-tree tool copy),
  (b) a fresh scaffold (project tool copy, run from the project dir —
      the seat that failed pre-v7 with the project's PARENT as root),
  (c) an unrelated cwd (skill-tree tool copy by absolute path),
  (d) a renamed skill copy: the skill tree copied under a new name,
      a scaffold made FROM the renamed tree (its stamp points at the
      renamed root), the project tool copy run from the project dir,
  (e) removed root: an isolated tool copy with no skill markers, no
      stamp and a clean env must fail exit 2 with an error naming
      EVERY location tried.

In (a)-(d) the catalog header AND the top hit of `need "walk"` must
be identical; this test also asserts the full stdout is identical.
Scaffolds are made with the real scripts/new_video.sh (incl. its bun
build) so the stamp under test is the shipped one.

Stdlib unittest only; every run is a subprocess with a scrubbed env
(no $TALL_TALE_SKILL / $SKILL / $TALL_TALE_REG_DIR leaking in).
Run:  python3 tests/d2-matrix/test_discovery_matrix.py
      (selftest leg: see scripts/selftest.sh — D2 matrix entry)
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

# Vendored home (same pattern as tests/05): parents[2] IS the skill
# root for a test living at <skill>/tests/d2-matrix/.
SKILL = Path(__file__).resolve().parents[2]
TOOL_REL = Path("template") / "tools" / "discover.py"
NEED = "walk"
HIT_RE = re.compile(r"^\s+\d+\s+(\S+:\S+)\s")


def clean_env():
    env = dict(os.environ)
    for var in ("TALL_TALE_SKILL", "SKILL", "TALL_TALE_REG_DIR",
                "TEXT_PLATES_FONT_DIR"):
        env.pop(var, None)
    return env


def run_discover(tool, cwd):
    r = subprocess.run([sys.executable, str(tool), "need", NEED],
                       capture_output=True, text=True, cwd=str(cwd),
                       env=clean_env(), timeout=120)
    return r.returncode, r.stdout, r.stderr


def header_of(out):
    for line in out.splitlines():
        if line.startswith("catalog:"):
            return line
    return None


def top_hit_of(out):
    for line in out.splitlines():
        m = HIT_RE.match(line)
        if m:
            return m.group(1)
    return None


def scaffold(skill_root, parent, name):
    """Real scaffold via the skill's own scripts/new_video.sh."""
    r = subprocess.run(
        ["bash", str(skill_root / "scripts" / "new_video.sh"), name,
         "--dir", str(parent)],
        capture_output=True, text=True, env=clean_env(), timeout=900)
    if r.returncode != 0:
        raise AssertionError(
            "new_video.sh failed for %s:\n%s\n%s"
            % (name, r.stdout[-2000:], r.stderr[-2000:]))
    return Path(parent) / name


class DiscoveryMatrix(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="d2-matrix-"))
        cls.results = {}

        # (a) skill dir
        cls.results["a-skill-dir"] = run_discover(
            SKILL / TOOL_REL, SKILL)

        # (b) fresh scaffold from the real skill, run from the project
        proj_b = scaffold(SKILL, cls.tmp / "scaffolds-b", "proj-b")
        cls.results["b-fresh-scaffold"] = run_discover(
            proj_b / "tools" / "discover.py", proj_b)

        # (c) unrelated cwd, skill-tree tool by absolute path
        unrelated = cls.tmp / "unrelated"
        unrelated.mkdir(parents=True)
        cls.results["c-unrelated-cwd"] = run_discover(
            SKILL / TOOL_REL, unrelated)

        # (d) renamed skill copy + scaffold made from it
        renamed = cls.tmp / "renamed-skill-xyz"
        shutil.copytree(
            SKILL, renamed, symlinks=True,
            ignore=shutil.ignore_patterns(
                "node_modules", "previews", ".git", "__pycache__"))
        proj_d = scaffold(renamed, cls.tmp / "scaffolds-d", "proj-d")
        cls.results["d-renamed-skill"] = run_discover(
            proj_d / "tools" / "discover.py", proj_d)

        # (e) removed root: isolated tool copies, nothing to find
        iso_tools = cls.tmp / "isolated" / "tools"
        iso_tools.mkdir(parents=True)
        for f in ("discover.py", "skill_root.py"):
            shutil.copy2(SKILL / "template" / "tools" / f,
                         iso_tools / f)
        elsewhere = cls.tmp / "elsewhere"
        elsewhere.mkdir()
        cls.results["e-removed-root"] = run_discover(
            iso_tools / "discover.py", elsewhere)
        cls.iso_tools = iso_tools

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_all_contexts_exit_0(self):
        for ctx in ("a-skill-dir", "b-fresh-scaffold",
                    "c-unrelated-cwd", "d-renamed-skill"):
            rc, _out, err = self.results[ctx]
            self.assertEqual(rc, 0, "%s: %s" % (ctx, err))

    def test_headers_identical(self):
        headers = {ctx: header_of(self.results[ctx][1])
                   for ctx in ("a-skill-dir", "b-fresh-scaffold",
                               "c-unrelated-cwd", "d-renamed-skill")}
        self.assertNotIn(None, headers.values(), headers)
        self.assertEqual(len(set(headers.values())), 1, headers)

    def test_top_hits_identical(self):
        hits = {ctx: top_hit_of(self.results[ctx][1])
                for ctx in ("a-skill-dir", "b-fresh-scaffold",
                            "c-unrelated-cwd", "d-renamed-skill")}
        self.assertNotIn(None, hits.values(), hits)
        self.assertEqual(len(set(hits.values())), 1, hits)

    def test_full_output_identical(self):
        outs = {ctx: self.results[ctx][1]
                for ctx in ("a-skill-dir", "b-fresh-scaffold",
                            "c-unrelated-cwd", "d-renamed-skill")}
        self.assertEqual(len(set(outs.values())), 1,
                         {k: v[:120] for k, v in outs.items()})

    def test_removed_root_names_every_tried_path(self):
        rc, _out, err = self.results["e-removed-root"]
        self.assertEqual(rc, 2, err)
        self.assertIn("could not resolve the Tall Tale skill root", err)
        self.assertIn("locations tried", err)
        # the isolated tool location itself is named among the tried
        self.assertIn(str(self.iso_tools), err)
        # and the remedies are named
        self.assertIn("--skill", err)
        self.assertIn("TALL_TALE_SKILL", err)


if __name__ == "__main__":
    unittest.main(verbosity=2)
