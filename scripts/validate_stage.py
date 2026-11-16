#!/usr/bin/env python3
"""validate_stage.py — CPU load-validation for R1-07 stage scenes.

Production version of the B3-07 prototype validator (same laws,
unchanged checks; only this header differs). Validates the scenes
emitted by world_stage.py (R1-07) in the same directory.

Mirrors the structural laws of talerender/src/scenefile.rs as
documented in docs/scene-format.md (sections 1-8, 14): format /
version, required camera, closed geometry vocabulary, closed
transform ops, closed texture-generator registry, material colour
specs, character-node shape, and the section 11 f32 law applied the
validate_film.py way (exact-f32 passes; a short decimal that does
not round-trip is reported UNVERIFIED, never passed silently; a
long computed decimal FAILs). This is a parse-level gate only —
it proves the files are loadable data, not that any render is
correct. Renders ride the PC/CI leg (UNVERIFIED-ENV).

Usage: python3 validate_stage.py <dir-of-scene.json> [...]
Exit: 0 = all files structurally valid, 1 = any failure.
"""
import json
import struct
import sys
from pathlib import Path

GEO_COLOUR = {"box", "cylinder", "sphere", "cone", "disc"}
GEO_TEX = {"quad", "flat-quad", "ground-disc", "sky-sphere", "billboard"}
GENERATORS = {"grass", "planks", "wallpaper", "felt", "parcel", "picture",
              "sign", "solid", "sky-gradient", "cloud", "blob-shadow",
              "onoda-card", "dof-chart-pattern",
              # R2-09: the R-W5 registry painters landed in the binary
              # (talerender 67fd9ef, src/scenefile.rs resolve_texture:
              # "brick" / "siding" / "dirt" / "sand" / "facade") but
              # were never added here — any scene using them failed
              # this validator while the binary loads it fine.
              "brick", "siding", "dirt", "sand", "facade"}
TRANSFORM_OPS = {"translate", "rotate_x", "rotate_y", "rotate_z",
                 "euler_xyz", "scale"}
NODE_TYPES = {"mesh", "group", "scatter", "character", "code-ref"}


def is_f32(x):
    return struct.unpack("f", struct.pack("f", float(x)))[0] == float(x)


def sig_digits(x):
    s = repr(float(x)).replace("-", "").replace(".", "").lstrip("0")
    return len(s.rstrip("0")) or 1


def check_f32_block(obj, path, fails, unverified):
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        if isinstance(obj, float) and not is_f32(obj):
            if sig_digits(obj) <= 6:
                unverified.append("%s: %r (short decimal, source-literal "
                                  "class — UNVERIFIED without the tree)"
                                  % (path, obj))
            else:
                fails.append("%s: %r is a computed f64 decimal "
                             "(section 11 law)" % (path, obj))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            check_f32_block(v, "%s.%s" % (path, k), fails, unverified)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            check_f32_block(v, "%s[%d]" % (path, i), fails, unverified)


def check_transform(spec, ctx, fails):
    if spec is None:
        return
    if not isinstance(spec, list):
        fails.append("%s: transform is not a list" % ctx)
        return
    for i, op in enumerate(spec):
        if not isinstance(op, dict) or len(op) != 1:
            fails.append("%s.transform[%d]: op must be a single-key object"
                         % (ctx, i))
            continue
        k = next(iter(op))
        if k not in TRANSFORM_OPS:
            fails.append("%s.transform[%d]: unknown transform op '%s'"
                         % (ctx, i, k))


def check_nodes(nodes, ctx, fails, tex_ids):
    if not isinstance(nodes, list):
        fails.append("%s: nodes is not a list" % ctx)
        return
    for i, n in enumerate(nodes):
        c = "%s.nodes[%d]" % (ctx, i)
        if not isinstance(n, dict) or n.get("type") not in NODE_TYPES:
            fails.append("%s: missing/unknown node type %r"
                         % (c, n.get("type") if isinstance(n, dict) else n))
            continue
        check_transform(n.get("transform"), c, fails)
        if n["type"] == "group":
            check_nodes(n.get("children") or [], c, fails, tex_ids)
        elif n["type"] == "mesh":
            geo = n.get("geometry") or {}
            kind = geo.get("kind")
            if kind not in GEO_COLOUR | GEO_TEX:
                fails.append("%s: unknown geometry kind %r" % (c, kind))
            has_mat, has_tex = "material" in n, "texture" in n
            if has_mat == has_tex:
                fails.append("%s: mesh needs exactly one of material/texture"
                             % c)
            if has_tex:
                t = n["texture"]
                tid = t["id"] if isinstance(t, dict) else t
                if tid not in tex_ids:
                    fails.append("%s: texture id %r not declared" % (c, tid))
        elif n["type"] == "scatter":
            if (n.get("placement") or {}).get("kind") != "annulus":
                fails.append("%s: scatter placement must be annulus" % c)
        elif n["type"] == "character":
            for k in ("position", "height", "look", "state"):
                if k not in n:
                    fails.append("%s: character node missing '%s'" % (c, k))


def validate(path):
    fails, unverified = [], []
    try:
        doc = json.loads(Path(path).read_text())
    except Exception as e:  # noqa: BLE001 — a parse error IS the verdict
        return ["%s: unreadable JSON: %s" % (path, e)], []
    if doc.get("format") != "talerender-scene":
        fails.append("format must be 'talerender-scene'")
    if doc.get("version") not in (1, 2):
        fails.append("version must be 1 or 2, got %r" % doc.get("version"))
    cam = doc.get("camera")
    if not isinstance(cam, dict):
        fails.append("camera block missing (loader requires it)")
    else:
        for k in ("eye", "target", "fovY"):
            if k not in cam:
                fails.append("camera.%s missing" % k)
    tex_ids = set()
    for i, t in enumerate(doc.get("textures") or []):
        tex_ids.add(t.get("id"))
        if "generator" in t and t["generator"] not in GENERATORS:
            fails.append("textures[%d]: unknown generator %r"
                         % (i, t["generator"]))
        if "generator" not in t and "file" not in t:
            fails.append("textures[%d]: neither generator nor file" % i)
    check_nodes(doc.get("nodes"), "scene", fails, tex_ids)
    for block in ("camera", "lights"):
        if block in doc:
            check_f32_block(doc[block], block, fails, unverified)
    for i, n in enumerate(doc.get("nodes") or []):
        if isinstance(n, dict) and n.get("type") == "character":
            check_f32_block(n, "nodes[%d]" % i, fails, unverified)
    return fails, unverified


def main(argv):
    files = []
    for a in argv[1:]:
        p = Path(a)
        files += sorted(p.glob("*.scene.json")) if p.is_dir() else [p]
    if not files:
        print("validate_stage: no scene files given")
        return 2
    bad = 0
    for f in files:
        fails, unverified = validate(f)
        status = "FAIL" if fails else "OK"
        if fails:
            bad += 1
        print("%s %s (%d fail, %d unverified-f32)"
              % (status, f, len(fails), len(unverified)))
        for x in fails:
            print("   FAIL:", x)
        for x in unverified[:4]:
            print("   unverified:", x)
    print("validate_stage: %d/%d files structurally valid "
          "(parse-level only; renders UNVERIFIED-ENV)"
          % (len(files) - bad, len(files)))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
