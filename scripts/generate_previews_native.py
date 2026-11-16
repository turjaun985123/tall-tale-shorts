#!/usr/bin/env python3
"""generate_previews_native.py — native library-preview pipeline (B2-05).

CHROME-REPLACEMENT WAVE, Batch 2, Seat 5. NEW file; stdlib only.

Purpose: regenerate the Tall Tale Shorts library previews
(`library/previews/<kind>-<id>.jpg`, the functional LOCAL catalog —
never committed, never uploaded; the GitHub sync excludes them)
with the Batch 1 native castsheet machinery instead of Chrome:

    template/tools/castsheet_native.py   (scene generator, CPU-only)
    template/tools/native_modes/castsheet_mode.mjs
        (renders each scene with the talerender binary, tiles the
         labelled contact sheet `castsheet.jpg`)

STRICT-PREVIEWS SEMANTICS (the whole point of this script): an item
that cannot be rendered natively today is reported BY NAME with its
named reason in the manifest — never faked (no prop-less figure under
a prop name, no neutral face under a puzzled/deadpan label), never
silently skipped. Exit code is 0 only when every *dispatched* item
was dispatched cleanly; blocked items do not fail the run, they are
the report — `--strict` turns any blocked PENDING item into exit 1
(mirroring `library_check.py --strict-previews`).

Classification (verified against the Batch 1 sources, imported —
not re-transcribed — from the skill's own castsheet_native.py):

  READY             pose (17) + mood minus G2 (17) + look (5):
                    the castsheet catalog stages them today.
  READY-BY-PROXY    character adult / kid: their CharacterDefs are
                    exactly LOOK_PRESETS adult ({} @ 1.75 m) / kid
                    ({kid:true} @ 1.35 m) — staged via the look
                    scene, written to the character-<id>.jpg name.
                    The mapping is recorded per item in the manifest.
  BLOCKED-G1        held items in PROPS (36): the native painter
                    takes a held prop ONLY as a pre-rendered RGBA
                    plate (CR-B1-03 gap G1); no plate PNG exists in
                    the skill today, so every one is plate-missing.
                    Waits on the B2-10 plate generator.
  BLOCKED-G1+G6     held items NOT in castsheet's PROPS enumeration
                    (nest, bandage, dropper, splint, berrySprig,
                    butterfly — props2.ts / butterfly.ts): no
                    castsheet staging exists at all (true in Chrome
                    too — CR-B1-03 G6) AND no plate. Waits on B2-10
                    plus a staging definition.
  BLOCKED-G2        mood puzzled / deadpan: toonfull.rs Mood has 17
                    of the 19 TS moods; both fall back to neutral.
                    EXCLUDED from native generation until the B2-09
                    port lands. (Their Chrome-era previews exist on
                    disk; this pipeline will not refresh them.)
  BLOCKED-G3G4      character finn_fox / pip_bird: their defining
                    look fields (ears / tail / wing) are dropped by
                    the native scene loader — FullLook has no
                    appendage fields (CR-B1-03 G3/G4). A native frame
                    would be a plain stickman under a fox/bird name.
  BLOCKED-NO-STAGING  set / atmosphere / prop3d (75 items) and
                    shot / motion / clip (243 items): the castsheet
                    machinery stages CHARACTERS only. World items
                    need a world-scene staging convention; shot /
                    motion / clip items are camera moves, animation
                    clips and evaluator functions — a single still
                    is undefined without a staging convention
                    (library previewSheet census: 0/183 sheet-owed
                    items carry one - FROZEN denominator, v7 P2:
                    library/preview-manifest.json +
                    docs/PREVIEW-CONVENTION.md). No such convention
                    existed in Batch 1 machinery, so this script
                    names them instead of inventing frames.
  EXEMPT            sfx / music / tool / doc / recipe / example
                    (74): non-visual per library_check.py; no
                    preview file is owed, ever.

Environment honesty: scene generation + census + dispatch planning
are CPU-only and run anywhere. The RENDER leg needs a Vulkan ICD
(lavapipe acceptable, labelled software) + the talerender binary.
On a host with no ICD every render output is labelled
UNVERIFIED-ENV and --render refuses to run (fail closed, like the
Batch 1 adapter smokes on this VM).

Usage:
  # census + manifest + dry-run dispatch plan (any host):
  python3 generate_previews_native.py --skill ~/workspace/custom-skills/tall-tale-shorts \
      --out ~/workspace/chrome-replacement/batch2/B2-05/run
  # on the PC / CI (lavapipe or RADV), after B2-09/B2-10 land:
  python3 generate_previews_native.py --skill <skill> --out <run> --render
  # copy verified renders into the catalog (LOCAL only):
  python3 generate_previews_native.py --skill <skill> --out <run> --render --install
"""
import argparse
import hashlib
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path

VISUAL_KINDS = {"set", "atmosphere", "pose", "mood", "look", "held",
                "prop3d", "shot", "motion", "clip", "character"}
EXEMPT_KINDS = {"sfx", "music", "tool", "doc", "recipe", "example"}
G2_MOODS = ("puzzled", "deadpan")
# character id -> castsheet look preset that stages it exactly
CHARACTER_PROXY = {"adult": "adult", "kid": "kid"}
APPENDAGE_CHARACTERS = {"finn_fox": "ears:fox + tail (dropped: G3/G4)",
                        "pip_bird": "wing + flight (dropped: G3/G4)"}


def load_castsheet_tables(skill):
    """Import POSES/MOODS/LOOK_PRESETS/PROP_IDS from the skill's own
    generator so this script can never drift from Batch 1 staging."""
    gen = skill / "template" / "tools" / "castsheet_native.py"
    spec = importlib.util.spec_from_file_location("castsheet_native", gen)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def sha256(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def classify(item, tables, plates_dir):
    """-> (nativeClass, reason). Reason is '' for READY classes."""
    kind, i = item["kind"], item["id"]
    if kind in EXEMPT_KINDS:
        return "EXEMPT", "non-visual kind; no preview owed (library_check.py)"
    if kind == "pose":
        if i in tables.POSES:
            return "READY", ""
        return "BLOCKED-NO-STAGING", "pose id not in castsheet POSES table"
    if kind == "mood":
        if i in G2_MOODS:
            return ("BLOCKED-G2",
                    "mood '%s' has no native variant in toonfull.rs "
                    "(17 of 19); renders neutral — EXCLUDED until the "
                    "B2-09 port lands" % i)
        if i in tables.MOODS:
            return "READY", ""
        return "BLOCKED-NO-STAGING", "mood id not in castsheet MOODS table"
    if kind == "look":
        if i in tables.LOOK_PRESETS:
            return "READY", ""
        return "BLOCKED-NO-STAGING", "look id not in LOOK_PRESETS"
    if kind == "character":
        if i in CHARACTER_PROXY:
            return ("READY-BY-PROXY",
                    "staged via castsheet look preset '%s' (identical "
                    "look + height in characters.ts)" % CHARACTER_PROXY[i])
        if i in APPENDAGE_CHARACTERS:
            return ("BLOCKED-G3G4",
                    "defining look fields %s are dropped by the native "
                    "scene loader (no appendage fields in FullLook)"
                    % APPENDAGE_CHARACTERS[i])
        return "BLOCKED-NO-STAGING", "no castsheet staging for this character"
    if kind == "held":
        plate = plates_dir / (i + ".png")
        if i in tables.PROP_IDS:
            if plate.exists():
                return "READY", ""
            return ("BLOCKED-G1",
                    "held-prop plate missing: native painter takes held "
                    "props only as RGBA plates (scene-format 14.3); no "
                    "plate at %s — waits on the B2-10 plate generator" % plate)
        return ("BLOCKED-G1+G6",
                "not in castsheet PROPS enumeration (props2.ts / "
                "butterfly.ts item — never castsheet-staged, Chrome "
                "included) and no plate exists — waits on B2-10 plus a "
                "staging definition")
    if kind in ("set", "atmosphere", "prop3d"):
        return ("BLOCKED-NO-STAGING",
                "castsheet machinery stages characters only; no native "
                "world-scene preview staging exists for kind '%s' yet" % kind)
    if kind in ("shot", "motion", "clip"):
        return ("BLOCKED-NO-STAGING",
                "kind '%s' is a camera move / animation / evaluator "
                "function; a single-still preview needs the staging "
                "convention frozen at v7 P2 (docs/PREVIEW-CONVENTION.md; "
                "previewSheet census 0/183 sheet-owed, FROZEN - "
                "library/preview-manifest.json)" % kind)
    return "BLOCKED-NO-STAGING", "unclassified kind '%s'" % kind


def census(skill, items):
    """Preview-file state per item, replicating library_check.py's
    census semantics, plus two staleness heuristics (labelled as
    heuristics in the manifest — mtime and shared-frame hashes are
    suspicion, not proof)."""
    previews = skill / "library" / "previews"
    by_hash = {}
    for f in previews.glob("*.jpg"):
        if f.name != "castsheet.jpg":
            by_hash.setdefault(sha256(f), []).append(f.name)
    shared = {n for names in by_hash.values() if len(names) > 1 for n in names}
    rows = []
    for it in items:
        p = skill / it["preview"]
        src = skill / it["file"]
        if it["kind"] in EXEMPT_KINDS:
            state = "exempt"
        elif p.is_file() and p.stat().st_size > 0:
            state = "rendered"
        elif p.is_file():
            state = "zero-byte"
        else:
            state = "pending"
        stale_mtime = bool(state == "rendered" and src.is_file()
                           and p.stat().st_mtime < src.stat().st_mtime)
        rows.append({
            "kind": it["kind"], "id": it["id"], "name": it["name"],
            "preview": it["preview"], "file": it["file"],
            "since": it["since"], "previewState": state,
            "staleByMtimeHeuristic": stale_mtime,
            "sharedFrame": p.name in shared,
        })
    orphans = sorted(f.name for f in previews.glob("*.jpg")
                     if f.name not in {Path(r["preview"]).name for r in rows})
    return rows, orphans


def find_icd():
    for d in ("/usr/share/vulkan/icd.d", "/etc/vulkan/icd.d"):
        try:
            if any(str(f).endswith(".json") for f in Path(d).iterdir()):
                return d
        except OSError:
            pass
    return None


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--skill", required=True, help="skill root (library/index.json)")
    ap.add_argument("--out", required=True, help="run dir: manifest + staging + renders")
    ap.add_argument("--plates-dir", default="",
                    help="held-prop plates (default <out>/plates)")
    ap.add_argument("--render", action="store_true",
                    help="actually render READY items via castsheet_mode "
                         "(needs talerender binary + Vulkan ICD)")
    ap.add_argument("--install", action="store_true",
                    help="with --render: copy rendered JPGs into "
                         "<skill>/library/previews (LOCAL catalog only)")
    ap.add_argument("--strict", action="store_true",
                    help="exit 1 if any PENDING visual item is blocked")
    a = ap.parse_args(argv)
    if a.install and not a.render:
        print("generate_previews: --install requires --render", file=sys.stderr)
        return 2

    skill, out = Path(a.skill).resolve(), Path(a.out).resolve()
    plates_dir = Path(a.plates_dir) if a.plates_dir else out / "plates"
    index = json.loads((skill / "library" / "index.json").read_text())
    items = index["items"]
    tables = load_castsheet_tables(skill)
    rows, orphans = census(skill, items)
    by_key = {(r["kind"], r["id"]): r for r in rows}
    for it in items:
        cls, reason = classify(it, tables, plates_dir)
        row = by_key[(it["kind"], it["id"])]
        row["nativeClass"] = cls
        row["reason"] = reason

    icd = find_icd()
    env_label = "icd:%s" % icd if icd else "UNVERIFIED-ENV (no Vulkan ICD found)"
    ready = [r for r in rows if r["nativeClass"].startswith("READY")]
    blocked = [r for r in rows if r["nativeClass"].startswith("BLOCKED")]
    summary = {
        "items": len(rows),
        "previewState": dict(Counter(r["previewState"] for r in rows)),
        "nativeClass": dict(Counter(r["nativeClass"] for r in rows)),
        "pendingByClass": dict(Counter(r["nativeClass"] for r in rows
                                       if r["previewState"] == "pending")),
        "staleByMtimeHeuristic": sum(1 for r in rows if r["staleByMtimeHeuristic"]),
        "sharedFrameFiles": sum(1 for r in rows if r["sharedFrame"]),
        "orphanFilesInPreviewsDir": orphans,
        "environment": env_label,
    }

    # ---- Stage 2 (CPU leg): generate castsheet scenes for every kind
    # the Batch 1 generator covers, into the run dir. This proves the
    # dispatch data exists; rendering those scenes is the PC/CI leg.
    out.mkdir(parents=True, exist_ok=True)
    gen = skill / "template" / "tools" / "castsheet_native.py"
    dispatch = []
    for kind in ("pose", "mood", "look", "held"):
        work = out / "staging" / kind
        cmd = ["python3", str(gen), "--out", str(work), "--kind", kind,
               "--plates-dir", str(plates_dir)]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            print("generate_previews: generator failed for kind %s:\n%s"
                  % (kind, r.stderr.strip()), file=sys.stderr)
            return 1
        dispatch.append({"kind": kind, "generatorCmd": cmd,
                         "generatorStdout": r.stdout.strip(),
                         "workdir": str(work)})
    # Stage 2b (CPU leg, remediation R1-07): world staging for
    # kinds set/atmosphere/prop3d under the approved B3-07
    # conventions (R-W1..R-W4). The world manifest classifies
    # every item GENERATED / SHELL-ONLY / BLOCKED by name;
    # SHELL-ONLY scenes are staged for pipeline proof ONLY and
    # are excluded from any render/install plan by status.
    wgen = skill / "scripts" / "world_stage.py"
    wwork = out / "staging" / "world"
    wcmd = ["python3", str(wgen), "--skill", str(skill), "--out", str(wwork)]
    wr = subprocess.run(wcmd, capture_output=True, text=True)
    if wr.returncode != 0:
        print("generate_previews: world staging failed:\n%s"
              % wr.stderr.strip(), file=sys.stderr)
        return 1
    dispatch.append({"kind": "world", "generatorCmd": wcmd,
                     "generatorStdout": wr.stdout.strip(),
                     "workdir": str(wwork),
                     "manifest": str(wwork / "manifest.json")})
    # Dispatch plan for the render leg (executed only with --render).
    plan = []
    for r in ready:
        via = ("castsheet kind=%s" % CHARACTER_PROXY[r["id"]]
               if r["nativeClass"] == "READY-BY-PROXY"
               else "castsheet kind=%s" % r["kind"])
        plan.append({"item": "%s-%s" % (r["kind"], r["id"]), "via": via,
                     "output": r["preview"], "env": env_label})

    rendered, render_log = [], []
    if a.render:
        if not icd:
            print("generate_previews: --render refused: no Vulkan ICD on "
                  "this host (UNVERIFIED-ENV). Run on the PC/CI leg of "
                  "the runbook in CR-B2-05-PREVIEWS.md.", file=sys.stderr)
            return 3
        # The mode renders a whole kind per invocation into an outdir;
        # run it once per covered kind into the run dir, then (with
        # --install) copy only READY items' files to the catalog.
        tools = skill / "template" / "tools"
        driver = out / "render_kinds.mjs"
        driver.write_text(
            "import { castsheetMode } from %s;\n"
            "for (const kind of ['pose','mood','look','held']) {\n"
            "  try { const r = await castsheetMode({ projectRoot: %s,"
            " outdir: %s, kind });\n"
            "    console.log(kind + ': rendered=' + r.rendered.length"
            " + ' skipped=' + r.skipped.length); }\n"
            "  catch (e) { console.log(kind + ': FAILED ' + e.message); }\n"
            "}\n" % (json.dumps(str(tools / "native_modes" / "castsheet_mode.mjs")),
                     json.dumps(str(skill / "template")),
                     json.dumps(str(out / "renders"))))
        r = subprocess.run(["node", str(driver)], capture_output=True, text=True)
        render_log = (r.stdout + r.stderr).splitlines()
        src_dir = out / "renders"
        for item in ready:
            if item["nativeClass"] == "READY-BY-PROXY":
                srcf = src_dir / ("look-%s.jpg" % CHARACTER_PROXY[item["id"]])
            else:
                srcf = src_dir / ("%s-%s.jpg" % (item["kind"], item["id"]))
            if srcf.is_file() and srcf.stat().st_size > 0:
                rendered.append(item["preview"])
                if a.install:
                    shutil.copyfile(srcf, skill / item["preview"])
            else:
                render_log.append("MISSING RENDER: %s (via %s)"
                                  % (item["preview"], srcf.name))
        # G2 items are EXCLUDED even if a kind run produced files for
        # them (the mode renders the whole mood kind): never install.
        for g2 in ("mood-puzzled.jpg", "mood-deadpan.jpg"):
            p = skill / "library" / "previews" / g2
            if a.install and (out / "renders" / g2).exists():
                render_log.append("G2 EXCLUDED from install: %s" % g2)

    manifest = {
        "format": "tall-tale-native-previews-manifest", "version": 1,
        "seat": "B2-05", "skill": str(skill),
        "note": "Library previews are a LOCAL functional catalog only. "
                "Never commit, never upload (GitHub sync excludes "
                "library/previews/ by standing user rule).",
        "environment": env_label,
        "renderAttempted": bool(a.render), "installed": bool(a.install),
        "summary": summary,
        "dispatch": dispatch, "renderPlan": plan,
        "renderedThisRun": rendered, "renderLog": render_log,
        "items": rows,
        "pendingBlockedByName": [
            {"item": "%s-%s" % (r["kind"], r["id"]), "class": r["nativeClass"],
             "reason": r["reason"]}
            for r in rows if r["previewState"] == "pending"
            and r["nativeClass"].startswith("BLOCKED")],
    }
    mp = out / "pending-items-manifest.json"
    mp.write_text(json.dumps(manifest, indent=1) + "\n")
    print("generate_previews: %d items | states %s | native %s"
          % (summary["items"], summary["previewState"], summary["nativeClass"]))
    print("generate_previews: pending-by-class %s" % summary["pendingByClass"])
    print("generate_previews: manifest -> %s (env: %s)" % (mp, env_label))
    if a.strict and manifest["pendingBlockedByName"]:
        print("generate_previews: --strict: %d pending item(s) blocked"
              % len(manifest["pendingBlockedByName"]), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
