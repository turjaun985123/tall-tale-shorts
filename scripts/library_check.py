#!/usr/bin/env python3
"""Validate library/index.json against the code on disk.

Every registered item must (a) carry all 8 required fields (id, kind, name,
snippet, captionSafe, preview, optIn, since) plus file + call, (b) have a
non-empty snippet, and (c) actually EXIST in the file it names - an export,
a record key, a PROPS key, an FX cue, a music generator, or a tool file.
Preview images are Phase 3 renders: missing files are reported as PENDING
warnings, never as passes and never as failures.

  scripts/py scripts/library_check.py [--verbose]

Exit 0 = catalog in sync (LIBRARY OK), 1 = drift or malformed catalog.
Standard library only; reads only; no captures.
"""
import ast
import json
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
INDEX = SKILL / "library" / "index.json"
REQUIRED = ["id", "kind", "name", "snippet", "captionSafe", "preview", "optIn", "since"]
KINDS = {"set", "atmosphere", "pose", "mood", "held", "prop3d", "sfx", "music", "tool"}


def type_line(src, type_name):
    m = re.search(rf"export type {type_name}\s*=([^;]+);", src)
    return m.group(1) if m else ""


def fx_cues(mix_path):
    tree = ast.parse(mix_path.read_text())
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "FX":
            return {kw.arg for kw in node.value.keywords}
    return set()


def exists(item, cache):
    """Does item['id'] exist in item['file'], per its kind's idiom?"""
    kind, i, rel = item["kind"], item["id"], item.get("file", "")
    path = SKILL / rel
    if kind == "tool":
        return path.is_file() and path.stat().st_size > 0
    if not path.is_file():
        return False
    if rel not in cache:
        cache[rel] = path.read_text()
    src = cache[rel]
    if kind in ("set", "prop3d"):
        return re.search(rf"export function {re.escape(i)}\s*\(", src) is not None
    if kind == "atmosphere":
        return f"'{i}'" in type_line(src, "AtmosphereName")
    if kind == "pose":
        return re.search(rf"^  {re.escape(i)}:", src, re.M) is not None
    if kind == "mood":
        return f"'{i}'" in type_line(src, "Mood")
    if kind == "held":
        j = src.find("export const PROPS")
        block = src[j:src.find("\n};", j)] if j >= 0 else ""
        return re.search(rf"^  {re.escape(i)}:", block, re.M) is not None
    if kind == "sfx":
        if "fx" not in cache:
            cache["fx"] = fx_cues(path)
        return i in cache["fx"]
    if kind == "music":
        return re.search(rf"def music_{re.escape(i)}\s*\(", src) is not None
    return False


def main():
    verbose = "--verbose" in sys.argv
    try:
        data = json.loads(INDEX.read_text())
        items = data["items"]
    except Exception as e:
        print(f"LIBRARY FAIL: cannot read {INDEX}: {e}")
        return 1
    fails, pending, seen, cache = [], [], set(), {}
    for n, item in enumerate(items):
        tag = item.get("id", f"<entry {n}>")
        for f in REQUIRED + ["file", "call"]:
            if f not in item:
                fails.append(f"{tag}: missing field '{f}'")
        if item.get("kind") not in KINDS:
            fails.append(f"{tag}: unknown kind '{item.get('kind')}'")
            continue
        if (item.get("kind"), tag) in seen:
            fails.append(f"{tag}: duplicate id within kind '{item.get('kind')}'")
        seen.add((item.get("kind"), tag))
        for f in ("name", "snippet", "captionSafe", "preview", "since", "call"):
            if f in item and (not isinstance(item[f], str) or not item[f].strip()):
                fails.append(f"{tag}: field '{f}' is empty")
        if not isinstance(item.get("optIn"), bool):
            fails.append(f"{tag}: 'optIn' is not a boolean")
        if not all(f in item for f in REQUIRED + ["file", "call"]):
            continue
        if not exists(item, cache):
            fails.append(f"{tag}: id not found in {item['file']} (kind {item['kind']})")
        prev = SKILL / item.get("preview", "")
        if not prev.is_file():
            pending.append(item["preview"])
    for f in fails:
        print("FAIL", f)
    if pending:
        print(f"PENDING: {len(pending)}/{len(items)} previews not yet rendered (Phase 3)")
        if verbose:
            for p in pending:
                print("  pending preview:", p)
    if fails:
        print(f"LIBRARY FAIL ({len(fails)} problems, {len(items)} items)")
        return 1
    print(f"LIBRARY OK ({len(items)} items)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
