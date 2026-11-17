#!/usr/bin/env python3
"""validate_posters.py — CPU validation for R1-08 poster output.

Two gates, both parse-level (the prototype's validate pattern;
renders remain UNVERIFIED-ENV):

  scenes   every emitted .scene.json through the skill's own
           production validator, scripts/validate_stage.py
           validate() (format/version,
           camera, closed geometry/transform/texture vocabulary,
           character-node shape, §11 f32 law). (v7 P2: this is the
           productionised B3-07 validator — same checks, plus the
           R2-09 registry painters; the wave-directory copy this
           tool used to import at runtime is no longer referenced.)
  records  every emitted .poster.json structurally: required
           fields present, tau == D/2 wherever D is numeric and
           the item is not a state/static/k-normalised case,
           previewSheet frame list == [0,.2,.4,.6,.8,1] x D,
           clipTime loop mode consistent with timing.mode, and
           every T2-PROBE record carrying its R-A5 fixture group.

Usage: python3 validate_posters.py <out-dir> [--skill DIR]
Exit: 0 = all valid, 1 = any failure, 2 = bad usage / no skill root.
"""
import importlib.util
import json
import struct
import sys
from pathlib import Path

try:
    from skill_root import SkillRootError, resolve_skill_root
except ImportError:  # invoked in a way that lost this file's directory
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from skill_root import SkillRootError, resolve_skill_root

FRACTIONS = [0, 0.2, 0.4, 0.6, 0.8, 1.0]


def f32(x):
    return struct.unpack("f", struct.pack("f", float(x)))[0]


def load_validator(skill_flag=None):
    """The skill's own scripts/validate_stage.py validate(), located
    through the ONE shared resolver (tools/skill_root.py)."""
    root = resolve_skill_root(explicit=skill_flag, tool_file=__file__)
    spec = importlib.util.spec_from_file_location(
        "skill_validate_stage", root / "scripts" / "validate_stage.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.validate


def check_record(path):
    fails = []
    try:
        rec = json.loads(Path(path).read_text())
    except Exception as e:  # noqa: BLE001
        return ["unreadable JSON: %s" % e]
    for k in ("format", "item", "kind", "id", "tier", "params",
              "durationSource", "posterRule", "host", "previewSheet",
              "status", "ruleCitations"):
        if k not in rec:
            fails.append("missing field %r" % k)
    if fails:
        return fails
    if rec["format"] != "tall-tale-poster-record":
        fails.append("format must be tall-tale-poster-record")
    D, tau = rec.get("duration"), rec.get("posterTime")
    src = rec.get("durationSource") or ""
    if D is not None and tau is not None:
        if "k-normalised" in src:
            if not (D == 1 and tau == 0.5):
                fails.append("k-normalised must be D=1, tau=0.5")
        elif "state" in src or "static-frame" in src:
            if tau != 0:
                fails.append("state/static tau must be 0")
        elif abs(tau - D / 2.0) > 1e-6 and f32(tau) != f32(D / 2.0):
            fails.append("tau %r != D/2 %r (R-A1)" % (tau, D / 2.0))
    sheet = (rec.get("previewSheet") or {}).get("frameTimes")
    if D:
        expect = [f32(fr * D) for fr in FRACTIONS]
        if sheet != expect:
            fails.append("previewSheet %r != [0,.2,.4,.6,.8,1]xD %r (R-A4)"
                         % (sheet, expect))
        if (rec.get("previewSheet") or {}).get("gating") is not False:
            fails.append("previewSheet.gating must be false (R-A4)")
    mode = (rec.get("timing") or {}).get("mode")
    loop = (rec.get("clipTime") or {}).get("loop")
    if loop != ("loop" if mode == "loop" else "clamp"):
        fails.append("clipTime.loop %r inconsistent with timing.mode %r"
                     % (loop, mode))
    if rec["tier"] == "T2-PROBE" and "fixture" not in rec:
        fails.append("T2-PROBE record without R-A5 fixture (R-A5)")
    if rec["status"] == "GENERATED" and not rec.get("sceneFile"):
        fails.append("GENERATED record without sceneFile")
    if rec["status"] == "RECORD-ONLY" and not rec.get("missingInput"):
        fails.append("RECORD-ONLY record without missingInput")
    return fails


def main(argv):
    args = list(argv[1:])
    skill_flag = None
    if "--skill" in args:
        i = args.index("--skill")
        skill_flag = args[i + 1] if i + 1 < len(args) else None
        del args[i:i + 2]
    if len(args) != 1:
        print(__doc__)
        return 2
    out = Path(args[0])
    try:
        validate_scene = load_validator(skill_flag)
    except SkillRootError as exc:
        print("validate_posters: %s" % exc, file=sys.stderr)
        return 2
    bad = total = 0
    scenes = sorted((out / "scenes").glob("*.scene.json")) \
        if (out / "scenes").exists() else []
    for f in scenes:
        total += 1
        fails, unverified = validate_scene(str(f))
        if fails:
            bad += 1
        print("%s %s (%d fail, %d unverified-f32)"
              % ("FAIL" if fails else "OK", f, len(fails), len(unverified)))
        for x in fails:
            print("   FAIL:", x)
    records = sorted((out / "records").glob("*.poster.json")) \
        if (out / "records").exists() else []
    rbad = 0
    for f in records:
        fails = check_record(f)
        if fails:
            rbad += 1
            print("FAIL %s" % f)
            for x in fails:
                print("   FAIL:", x)
    print("validate_posters: scenes %d/%d structurally valid; "
          "records %d/%d structurally valid "
          "(parse-level only; renders UNVERIFIED-ENV)"
          % (len(scenes) - bad, len(scenes),
             len(records) - rbad, len(records)))
    return 1 if (bad or rbad) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
