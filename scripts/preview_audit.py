#!/usr/bin/env python3
"""Preview audit — owed vs present library previews (v7.5).

Reads the catalog (``library/index.json``), the frozen preview
manifest (``library/preview-manifest.json``) and the files actually
present under ``library/previews/``, and reports how much of the
visual reference library really exists on disk. Until v7.5 the
previews folder was gitignored, so a fresh clone carried none of the
previews the catalog declares — agents chose poses, clips and props
from names alone. This audit is the counter that keeps that debt
visible.

Counting rules
--------------
- Total catalog items: ``len(index["items"])``.
- Items with a preview: items whose ``preview`` field is a non-empty
  string. Each such item declares exactly one preview path, relative
  to the skill root (e.g. ``library/previews/set-mainStreet.jpg``).
- Preview files present on disk: every regular file found under
  ``library/previews/`` (walked recursively; a missing folder counts
  as 0). This counts files whether or not the catalog declares them.
- Declared previews present / missing: a declared preview counts as
  present iff its path is an existing file under the skill root.
- Owed stills: from the manifest's per-item records — items whose
  ``previewState`` is ``"pending"`` still owe a still. If the
  manifest (or its item records) is unavailable, owed stills falls
  back to the number of declared previews missing on disk.
- Owed sheets: from the manifest denominator —
  ``sheetOwedTotal - withSheet``. If the denominator is unavailable,
  owed sheets falls back to manifest items whose ``sheet.owed`` is
  true and which declare no ``previewSheet`` in the index; if the
  manifest is missing entirely, owed sheets is reported as unknown.

Verdict
-------
Exit 0 and ``PREVIEW AUDIT: PASS`` (last line) iff every item that
declares a ``preview`` in ``index.json`` has that file on disk.
Otherwise exit 1 and ``PREVIEW AUDIT: FAIL`` (last line), listing up
to 50 missing preview paths. A catalog that cannot be read at all is
a FAIL, never a silent pass.

Usage:
  scripts/py scripts/preview_audit.py [SKILL_ROOT]

SKILL_ROOT defaults to the parent folder of this script.
"""

import json
import os
import sys

MAX_MISSING_LISTED = 50


def load_json(path):
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def count_files_on_disk(previews_dir):
    """Every regular file under library/previews/ (0 if absent)."""
    count = 0
    if os.path.isdir(previews_dir):
        for _dirpath, _dirnames, filenames in os.walk(previews_dir):
            count += len(filenames)
    return count


def manifest_counts(manifest, index_items):
    """Return (owed_stills, owed_sheets) from the manifest.

    Either value is None when the manifest cannot supply it; the
    caller applies the documented fallbacks.
    """
    owed_stills = None
    owed_sheets = None
    if not isinstance(manifest, dict):
        return owed_stills, owed_sheets

    manifest_items = manifest.get("items")
    if isinstance(manifest_items, list):
        pending = [it for it in manifest_items
                   if isinstance(it, dict)
                   and it.get("previewState") == "pending"]
        if pending or manifest_items:
            owed_stills = len(pending)

    denominator = manifest.get("denominator")
    if isinstance(denominator, dict):
        owed_total = denominator.get("sheetOwedTotal")
        with_sheet = denominator.get("withSheet")
        if isinstance(owed_total, int) and isinstance(with_sheet, int):
            owed_sheets = owed_total - with_sheet
    if owed_sheets is None and isinstance(manifest_items, list) and manifest_items:
        sheet_fields = {(it.get("kind"), it.get("id"))
                        for it in index_items
                        if isinstance(it, dict) and it.get("previewSheet")}
        owed_sheets = sum(
            1 for it in manifest_items
            if isinstance(it, dict)
            and isinstance(it.get("sheet"), dict)
            and it["sheet"].get("owed")
            and (it.get("kind"), it.get("id")) not in sheet_fields)
    return owed_stills, owed_sheets


def main(argv):
    if len(argv) > 2:
        print("usage: preview_audit.py [SKILL_ROOT]")
        print("PREVIEW AUDIT: FAIL")
        return 1
    if len(argv) == 2:
        root = os.path.abspath(argv[1])
    else:
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    index_path = os.path.join(root, "library", "index.json")
    manifest_path = os.path.join(root, "library", "preview-manifest.json")
    previews_dir = os.path.join(root, "library", "previews")

    try:
        index = load_json(index_path)
    except (OSError, ValueError) as exc:
        print(f"preview audit: cannot read catalog {index_path}: {exc}")
        print("PREVIEW AUDIT: FAIL")
        return 1

    items = index.get("items") if isinstance(index, dict) else None
    if not isinstance(items, list):
        print(f"preview audit: {index_path} has no \"items\" list")
        print("PREVIEW AUDIT: FAIL")
        return 1

    declared = []
    for item in items:
        if isinstance(item, dict):
            preview = item.get("preview")
            if isinstance(preview, str) and preview:
                declared.append(preview)

    missing = [rel for rel in declared
               if not os.path.isfile(os.path.join(root, rel))]
    present_declared = len(declared) - len(missing)
    files_on_disk = count_files_on_disk(previews_dir)

    manifest = None
    manifest_note = "not read"
    if os.path.isfile(manifest_path):
        try:
            manifest = load_json(manifest_path)
            manifest_note = "read"
        except (OSError, ValueError) as exc:
            manifest_note = f"unreadable ({exc})"
    else:
        manifest_note = "absent"

    owed_stills, owed_sheets = manifest_counts(manifest, items)
    if owed_stills is None:
        owed_stills = len(missing)
        owed_stills_source = "fallback: declared previews missing on disk"
    else:
        owed_stills_source = "manifest previewState == \"pending\""
    if owed_sheets is None:
        owed_sheets_text = "unknown (no manifest denominator)"
    else:
        owed_sheets_text = f"{owed_sheets} (manifest denominator: sheetOwedTotal - withSheet)"

    print("Preview audit")
    print(f"  skill root:                {root}")
    print(f"  total catalog items:       {len(items)}")
    print(f"  items with a preview:      {len(declared)}")
    print(f"  preview files on disk:     {files_on_disk} (under library/previews/)")
    print(f"  declared previews present: {present_declared}")
    print(f"  declared previews missing: {len(missing)}")
    print(f"  manifest:                  {manifest_note}")
    print(f"  owed stills:               {owed_stills} ({owed_stills_source})")
    print(f"  owed sheets:               {owed_sheets_text}")

    if missing:
        print(f"  missing preview paths (showing up to {MAX_MISSING_LISTED}):")
        for rel in missing[:MAX_MISSING_LISTED]:
            print(f"    - {rel}")
        if len(missing) > MAX_MISSING_LISTED:
            print(f"    ... and {len(missing) - MAX_MISSING_LISTED} more")

    if missing:
        print("PREVIEW AUDIT: FAIL")
        return 1
    print("PREVIEW AUDIT: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
