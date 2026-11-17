#!/usr/bin/env python3
"""skill_root.py — the ONE shared Tall Tale skill-root resolver (v7 P0, D2-core).

Every tool that needs a skill-side resource (the catalog index, fonts,
plates, …) must find the skill root the same way. Before this module each
tool invented its own derivation, and the shipped failure was
``discover.py``'s ``Path(__file__).parents[2]``: that assumes the tool
lives at ``<skill>/template/tools/``, but ``scripts/new_video.sh`` copies
the whole template into every project, where the copy lives at
``<project>/tools/`` and ``parents[2]`` is the project's *parent*
directory — so the project copy failed with
``catalog index not found: …/faceless-shorts/library/index.json``.
No tool in the tree resolves anything from cwd, so "run it from the
right folder" could never fix that; the defect is copy-location depth.

This module lives in ``template/tools/`` alongside the tools that use
it, so the scaffold copy of a project carries it next to its consumers.

WHAT COUNTS AS A SKILL ROOT
  A directory holding BOTH markers:
    * ``SKILL.md``            (file)
    * ``library/index.json``  (file)
  A candidate missing either marker is not a skill root.

RESOLUTION ORDER (exactly this; first valid candidate wins)
  1. Explicit flag — the caller's ``--skill`` value (``explicit=`` here).
     An explicit value that is not a skill root is a HARD failure: the
     caller named a location on purpose, so silently falling through
     would hide their mistake.
  2. ``$TALL_TALE_SKILL``
  3. ``$SKILL``
     (An env value that is set but not a skill root is recorded as
     tried/rejected and resolution continues — env vars go stale on
     shared machines; the final failure, if any, still names it.)
  4. Marker walk-up: ancestors of the tool's own file first
     (``tool_file`` — for a skill-tree tool this reaches the skill root
     in two steps; for a project copy it correctly finds nothing), then
     ancestors of the current working directory. Each ancestor is
     tested for the marker pair.
  5. Scaffold stamp: ``scripts/new_video.sh`` writes the resolved skill
     root into every project it scaffolds, at
     ``<project>/.tall-tale/skill-root`` (plain text; first non-blank,
     non-``#`` line is the path; a relative path is read relative to
     the project directory holding the stamp). Stamps are searched
     walking up from the tool's own file, then from cwd — the same
     ancestor chains as step 4, so a tool anywhere inside a scaffolded
     project finds its project's stamp. A stamp whose target is no
     longer a skill root is recorded as tried/rejected.
  6. FAIL: raise :class:`SkillRootError` naming EVERY location tried,
     in order, with the source that produced it and why it was
     rejected — plus the remedies (``--skill``, ``$TALL_TALE_SKILL``).

Stdlib only. Prior art: ``project_state.py``'s ``resolve_skill()``
guarded the same ``parents[2]`` guess with a marker check; this module
generalises that pattern into the single shared chain (P2 migrates the
remaining sibling tools onto it).

CLI (for shell callers and tests):
  python3 skill_root.py [--skill DIR] [--tool-file FILE]
  prints the resolved root, or the tried-everything error (exit 2).
"""

import argparse
import os
import sys
from pathlib import Path

MARKER_FILE = "SKILL.md"
MARKER_INDEX = Path("library") / "index.json"
STAMP_REL = Path(".tall-tale") / "skill-root"
ENV_VARS = ("TALL_TALE_SKILL", "SKILL")  # checked in this order


def is_skill_root(path):
    """True iff `path` is a directory holding both skill markers."""
    try:
        p = Path(path)
        return p.is_dir() and (p / MARKER_FILE).is_file() and (p / MARKER_INDEX).is_file()
    except (OSError, ValueError):
        return False


class SkillRootError(Exception):
    """No skill root resolved. `.tried` = [(source, location, verdict)]."""

    def __init__(self, tried):
        self.tried = list(tried)
        lines = ["could not resolve the Tall Tale skill root; locations tried:"]
        for source, location, verdict in self.tried:
            lines.append(f"  - [{source}] {location} — {verdict}")
        lines.append(
            "remedies: pass --skill <skill root>, or set $TALL_TALE_SKILL, "
            "or run from inside the skill tree or a project scaffolded by "
            "scripts/new_video.sh (which stamps .tall-tale/skill-root)")
        super().__init__("\n".join(lines))


def _ancestors(start):
    """Yield `start` (resolved) and each parent, up to the filesystem root."""
    p = Path(start).resolve()
    while True:
        yield p
        if p.parent == p:
            return
        p = p.parent


def _read_stamp(project_dir):
    """Skill-root path recorded in <project_dir>/.tall-tale/skill-root,
    or None when there is no readable stamp line."""
    try:
        text = (Path(project_dir) / STAMP_REL).read_text(encoding="utf-8")
    except OSError:
        return None
    for line in text.splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            p = Path(line)
            return p if p.is_absolute() else (Path(project_dir) / p)
    return None


def resolve_skill_root(explicit=None, tool_file=None, cwd=None, environ=None):
    """Resolve the skill root per the order in this module's docstring.

    explicit:  the caller's --skill value (step 1), or None.
    tool_file: the calling tool's __file__ (step 4/5 anchor), or None.
    cwd:       working-directory anchor; defaults to Path.cwd().
    environ:   mapping for env lookup; defaults to os.environ.
    Returns a resolved Path. Raises SkillRootError naming every
    location tried when nothing resolves.
    """
    env = os.environ if environ is None else environ
    tried = []

    # 1 — explicit flag (hard fail when set but invalid)
    if explicit:
        cand = Path(explicit)
        if is_skill_root(cand):
            return cand.resolve()
        tried.append(("flag --skill", str(cand), "not a skill root "
                      f"(needs {MARKER_FILE} + {MARKER_INDEX})"))
        raise SkillRootError(tried)

    # 2–3 — environment, in ENV_VARS order
    for var in ENV_VARS:
        val = env.get(var)
        if val:
            cand = Path(val)
            if is_skill_root(cand):
                return cand.resolve()
            tried.append((f"env ${var}", str(cand), "not a skill root "
                          f"(needs {MARKER_FILE} + {MARKER_INDEX})"))

    # Anchor chains for steps 4–5: tool file first, then cwd.
    # Materialised as lists — both steps iterate them, and a generator
    # would be exhausted by step 4 (that bug shipped in the first draft
    # of this module and was caught by the scaffold proof).
    chains = []
    if tool_file is not None:
        chains.append(("tool location", list(_ancestors(Path(tool_file).parent))))
    chains.append(("cwd", list(_ancestors(Path.cwd() if cwd is None else cwd))))

    # 4 — marker walk-up
    for source, chain in chains:
        for anc in chain:
            if is_skill_root(anc):
                return anc
            tried.append((f"walk-up from {source}", str(anc),
                          "no skill markers"))

    # 5 — scaffold stamp, same ancestor chains
    for source, chain in chains:
        for anc in chain:
            stamp = anc / STAMP_REL
            if stamp.is_file():
                target = _read_stamp(anc)
                if target is not None and is_skill_root(target):
                    return Path(target).resolve()
                tried.append((f"scaffold stamp from {source}",
                              f"{stamp} -> {target}",
                              "stamped path is not a skill root"))
    tried.append(("scaffold stamp", f"any {STAMP_REL} above the tool "
                  "location or cwd", "none found"))

    # 6 — fail, naming everything tried
    raise SkillRootError(tried)


def main(argv=None):
    ap = argparse.ArgumentParser(
        prog="skill_root.py",
        description="Resolve the Tall Tale skill root (see module docstring)")
    ap.add_argument("--skill", help="explicit skill root (step 1)")
    ap.add_argument("--tool-file",
                    help="anchor file for the walk-up (default: this file)")
    args = ap.parse_args(argv)
    try:
        root = resolve_skill_root(
            explicit=args.skill,
            tool_file=args.tool_file or __file__)
    except SkillRootError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    print(root)
    return 0


if __name__ == "__main__":
    sys.exit(main())
