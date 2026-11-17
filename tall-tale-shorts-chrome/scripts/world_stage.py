#!/usr/bin/env python3
"""world_stage.py — native world staging for the Tall Tale library (R1-07).

CHROME-REPLACEMENT REMEDIATION WAVE, Batch 1, Seat R1-07. NEW file;
stdlib only. Production version of the B3-07 prototype
(~/workspace/chrome-replacement/batch3/B3-07/world_stage.py), with
the B3-07 staging rulings as APPROVED by the user 2026-11-16
(REMEDIATION-CONTRACTS.md section 6):

  R-W1  Sets are staged by the builder's DEFAULT call. The index
        snippet's variant call (e.g. meadow(E, {sunset: true})) is
        illustrative only and never re-stages a catalog preview.
        See DEFAULT_CALLS: the exact default call per set, with the
        dressing the default itself carries (fieldCamp's dawn=true
        default, interior's 'shop' preset sign, ...) recorded.
  R-W2  SET-CAM: eye [0, 2.6, 10.5] -> target [0, 1.2, -1.5],
        fovY 44. PROP-CAM: fovY 42, distance from the prop's bbox
        (max half-extent / tan(21 deg) x 1.25), azimuth 35 deg,
        elevation 20 deg, target = bbox centre. See SET_CAM /
        PROP_FOV / PROP_MARGIN / PROP_AZIMUTH / PROP_ELEVATION and
        prop_cam() — every value is a named constant below.
  R-W3  A prop3d stands ALONE at the origin on the REF ground disc
        (sky dome + ground disc + noon rig; no hills, no tree, no
        clouds, no set dressing). See prop_stage_nodes().
  R-W4  Scale figure: OFF for prop3d and atmosphere, ON for sets.
        The set figure is the castsheet BASE_LOOK figure (body
        #7A5FBF, hat 'none', height 1.75) standing at the origin.
        See scale_figure_node() and its call sites.

What it emits (one scene-format v2 document per world item):

  GENERATED    a faithful stage scene: all 10 atmospheres (a preset
               IS sky+fog+rig+grade on the REF-STAGE) and every
               prop3d builder transcribed in PROP_BUILDERS
               (closed geometry vocabulary, registry painters only,
               literal colours only — see the transcription policy).
  SHELL-ONLY   sets: the REF-STAGE signature (sky / ground / hills /
               tree / clouds) + the R-W4 scale figure + SET-CAM,
               labelled SHELL-ONLY in the scene's staging block and
               in the manifest. A shell proves the pipeline (format,
               camera, rig, grade); it is NOT a preview of the set
               and must never be installed as one. The per-set named
               dependencies that block full transcription are in
               SET_DEPENDENCIES.
  BLOCKED      no scene is emitted. The manifest names the item and
               its dependency (R-W6-TEXT, R-W5-PAINTER, GEOMETRY,
               MATERIAL, TRANSCRIPTION) — never silently substituted,
               never faked (the B3-07 / B2-05 honesty rules).

Transcription policy (why a builder is or is not in PROP_BUILDERS):
a builder is transcribed only when every node is expressible in the
scene format's closed geometry vocabulary, every texture is a
registry painter, and every colour is a source LITERAL. Builders
whose colours pass through world.ts/world2.ts shade()/aerial()
(THREE.Color sRGB<->linear conversions) are NOT transcribed: a
hand-computed shade hex could be off in ways this seat cannot
verify on CPU, and a wrong colour under the right name is the
faking this wave exists to stop. They are BLOCKED-TRANSCRIPTION
with the reason named, and stay T2 in the B3-07 accounting sense.

The atmosphere table below is template/src/core/env.ts transcribed
verbatim (all ten presets), exactly as the B3-07 prototype did; it
was re-verified against env.ts for this production version. The
presets' `tint` field is not carried: it is a character env-match
concern, the scene format has no tint field, and the driver
resolves the preset by name from the scene's `atmosphere` field.

Skill landing (lead wiring, see NOTE.md): this file ships beside
scripts/generate_previews_native.py as
scripts/world_stage.py + scripts/validate_stage.py in the skill;
generate_previews_native.py gains a world dispatch that runs it
for kinds set / atmosphere / prop3d.

Usage:
  python3 world_stage.py --out DIR [--skill SKILL_ROOT]
                         [--accounting ACCOUNTING.json] [--only kind-id]
  # full catalog run (this seat's delivered run):
  python3 world_stage.py --skill <skill root> \
      --accounting <ACCOUNTING.json> \
      --out run
The skill root defaults to the ONE shared resolver
(template/tools/skill_root.py: --skill flag, else $TALL_TALE_SKILL,
else $SKILL, else marker walk-up, else scaffold stamp, else fail
naming every location tried) — v7 P2 deleted the hard-coded
home-directory DEFAULT_SKILL this file used to carry.
Exit: 0 = run completed (blocked items are the report, not a
failure); 2 = bad arguments / missing inputs.
"""
import argparse
import json
import math
import struct
import sys
from collections import Counter
from pathlib import Path

CONVENTION = "R1-07 world staging v1 (APPROVED R-W1..R-W4, 2026-11-16) + R2-09 unblocking pass (R-W5 five painters resolved, talerender 67fd9ef)"

# The shared skill-root resolver lives in template/tools/ (it is the
# one module every scaffold copies); scripts/ is its sibling in the
# skill tree, so locating the MODULE relative to this file is stable.
# This finds the resolver only — the skill root itself is resolved by
# skill_root.resolve_skill_root, never derived here.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent
                       / "template" / "tools"))
from skill_root import SkillRootError, resolve_skill_root  # noqa: E402


def f32(x):
    """Round a number to the exact f32 the engine computes with."""
    return struct.unpack("f", struct.pack("f", float(x)))[0]


def rnd(i):
    """The engine's only randomness (scene-format section 6 / lib.ts;
    props.ts rnd, verbatim formula)."""
    x = math.sin(i * 127.1 + 311.7) * 43758.5453
    return x - math.floor(x)


def seed_rnd(seed, i):
    """world2.ts seedRnd, verbatim formula (seeded variation for the
    world2 builders; used here by bookshelfWall's book placement)."""
    x = math.sin((seed * 977 + i) * 127.1 + 311.7) * 43758.5453
    return x - math.floor(x)


# ---------------------------------------------------------------------------
# Atmospheres — transcribed verbatim from template/src/core/env.ts
# ATMOSPHERES (all ten presets). keyPos absent in the source means
# applyAtmosphere leaves the set rig's key position in place; the
# REF-STAGE base rig is world.ts sunlight() defaults (pos [6,10,6],
# target [0,0,0], shadowBox 12, far 80, bias -0.0006, env 0.25).
# ---------------------------------------------------------------------------
ATMOSPHERES = {
    "dawn":       dict(skyTop="#4A5AA8", skyHor="#F9C0A8", skyGnd="#F9C0A8", cloudTint="#FFD9C8",
                       fog=("#F9C0A8", 24, 115), keyCol="#FFB49A", keyI=1.9, keyPos=[-9, 3.5, 4],
                       rimI=0.55, hemiSky="#C9B8E8", hemiGround="#8A5A48", hemiI=0.85,
                       grade=dict(sat=1.05, warm=0.06, exposure=0.98)),
    "noon":       dict(skyTop="#3D8EE0", skyHor="#BFE4F7", skyGnd="#BFE4F7", cloudTint="#FFFFFF",
                       fog=None, keyCol="#FFF0D6", keyI=2.6, keyPos=None,
                       rimI=0.4, hemiSky="#CFE6FF", hemiGround="#C48A5A", hemiI=1.25,
                       grade=dict(sat=1.12, warm=0.02, exposure=1)),
    "golden":     dict(skyTop="#4A90D9", skyHor="#FFD98A", skyGnd="#FFD98A", cloudTint="#FFE3B0",
                       fog=("#FFD98A", 30, 140), keyCol="#FFB35C", keyI=2.3, keyPos=[-8, 4.5, 5],
                       rimI=0.6, hemiSky="#FFE0B0", hemiGround="#B07A48", hemiI=1.0,
                       grade=dict(sat=1.15, warm=0.08, exposure=1.02)),
    "dusk":       dict(skyTop="#3B3F8F", skyHor="#F59C6B", skyGnd="#F59C6B", cloudTint="#FFC9B0",
                       fog=("#F59C6B", 28, 120), keyCol="#FFB27A", keyI=2.0, keyPos=[-8, 5, -14],
                       rimI=0.5, hemiSky="#B9A2D8", hemiGround="#7A4A3A", hemiI=0.9,
                       grade=dict(sat=1.08, warm=0.06, exposure=0.97)),
    "night":      dict(skyTop="#0E1838", skyHor="#3A4F6B", skyGnd="#232F45", cloudTint="#6A7F9E",
                       fog=("#3A4F6B", 18, 90), keyCol="#9AB8FF", keyI=0.55, keyPos=[-5, 10, 4],
                       rimI=0.35, hemiSky="#4A5F8A", hemiGround="#1E2430", hemiI=0.25,
                       grade=dict(sat=0.8, warm=-0.02, exposure=0.85)),
    "storm":      dict(skyTop="#5E6A72", skyHor="#9AA3A8", skyGnd="#7A848A", cloudTint="#8A959C",
                       fog=("#9AA3A8", 12, 65), keyCol="#C8D2D8", keyI=1.1, keyPos=None,
                       rimI=0.2, hemiSky="#B8C2C8", hemiGround="#5E6A62", hemiI=1.1,
                       grade=dict(sat=0.85, warm=-0.01, exposure=0.94)),
    "fog":        dict(skyTop="#C8CDD0", skyHor="#E6E9EA", skyGnd="#D8DCDE", cloudTint="#EDEFEF",
                       fog=("#E6E9EA", 3, 38), keyCol="#EAF0F2", keyI=0.7, keyPos=None,
                       rimI=0.15, hemiSky="#E6E9EA", hemiGround="#B8BCBE", hemiI=0.9,
                       grade=dict(sat=0.82, warm=0, exposure=0.96)),
    "snow":       dict(skyTop="#7FA8D8", skyHor="#EAF2FA", skyGnd="#EAF2FA", cloudTint="#FFFFFF",
                       fog=("#EAF2FA", 20, 95), keyCol="#FFF4E0", keyI=2.4, keyPos=[5, 8, 4],
                       rimI=0.5, hemiSky="#DCE9F7", hemiGround="#B9C4CE", hemiI=1.35,
                       grade=dict(sat=0.92, warm=0, exposure=1.05)),
    "underwater": dict(skyTop="#0B3B5C", skyHor="#2E7FA8", skyGnd="#0E2E44", cloudTint="#7FB8D4",
                       fog=("#2E7FA8", 4, 42), keyCol="#9ADBE8", keyI=1.6, keyPos=[0, 10, 2],
                       rimI=0.3, hemiSky="#3E7CA6", hemiGround="#12303F", hemiI=0.8,
                       grade=dict(sat=0.95, warm=-0.06, exposure=0.95)),
    "dust":       dict(skyTop="#B98A5A", skyHor="#E8C79A", skyGnd="#E8C79A", cloudTint="#EFD3AC",
                       fog=("#E8C79A", 10, 60), keyCol="#FFD9A3", keyI=1.8, keyPos=[-7, 6, 3],
                       rimI=0.25, hemiSky="#E8C79A", hemiGround="#8A6A4A", hemiI=1.05,
                       grade=dict(sat=0.9, warm=0.07, exposure=0.97)),
}
BASE_KEY_POS = [6, 10, 6]  # world.ts sunlight() default


def rig_for(preset_name):
    """Post-atmosphere lights block (scene-format R1: files carry
    POST-atmosphere values) for a preset on the REF-STAGE."""
    p = ATMOSPHERES[preset_name]
    return {
        "key": {"color": p["keyCol"], "intensity": f32(p["keyI"]),
                "position": [f32(v) for v in (p["keyPos"] or BASE_KEY_POS)],
                "target": [0, 0, 0], "shadow": True, "shadowBox": f32(12),
                "far": f32(80), "near": f32(0.5), "bias": f32(-0.0006),
                "normalBias": f32(0.02)},
        "rim": {"color": "#FFFFFF", "intensity": f32(p["rimI"]),
                "position": [-3, 3, -3]},
        "hemisphere": {"sky": p["hemiSky"], "ground": p["hemiGround"],
                       "intensity": f32(p["hemiI"])},
        "points": [],
        "envIntensity": f32(0.25),
    }


def post_for(preset_name):
    """Composer block: engine bokeh defaults + the preset's own grade.
    grade.time is pinned 0 (scene-format R3) and is never a channel."""
    p = ATMOSPHERES[preset_name]
    g = p["grade"]
    return {"bokeh": {"focus": f32(3), "aperture": f32(0.0015),
                      "maxblur": f32(0.006)},
            "grade": {"sat": f32(g["sat"]), "warm": f32(g["warm"]),
                      "exposure": f32(g["exposure"]), "time": 0}}


# ---------------------------------------------------------------------------
# R-W2 — the approved cameras. Every value below is the ruling's text.
# ---------------------------------------------------------------------------
# SET-CAM (sets, atmospheres): eye [0, 2.6, 10.5], target
# [0, 1.2, -1.5], fovY 44 (the format's film standard).
SET_CAM = {"eye": [f32(0), f32(2.6), f32(10.5)],
           "target": [f32(0), f32(1.2), f32(-1.5)], "fovY": 44}
# PROP-CAM (prop3d): fovY 42 (the castsheet lens — one catalog, one
# lens family); distance = (max(W,H,D)/2) / tan(fovY/2) x 1.25;
# azimuth 35 deg, elevation 20 deg; target = bbox centre [0, H/2, 0].
PROP_FOV = 42
PROP_MARGIN = 1.25
PROP_AZIMUTH_DEG = 35
PROP_ELEVATION_DEG = 20


def prop_cam(w, h, d):
    """PROP-CAM (R-W2, exact): deterministic in the prop's bbox —
    two implementers get the same frame."""
    half = max(w, h, d) / 2.0
    dist = half / math.tan(math.radians(PROP_FOV / 2.0)) * PROP_MARGIN
    az, el = math.radians(PROP_AZIMUTH_DEG), math.radians(PROP_ELEVATION_DEG)
    eye = [dist * math.sin(az) * math.cos(el),
           h / 2.0 + dist * math.sin(el),
           dist * math.cos(az) * math.cos(el)]
    return {"eye": [f32(v) for v in eye],
            "target": [0, f32(h / 2.0), 0], "fovY": PROP_FOV}


# ---------------------------------------------------------------------------
# REF-STAGE — the neutral world stage (film-corpus vocabulary only:
# sky-sphere r380, ground-disc r80 with grass, scaled-sphere hills
# with shadeHash, one round tree, billboard clouds — cf.
# talerender/scenes/film/s01.scene.json; DESIGN.md section 2.2).
# ---------------------------------------------------------------------------
def ref_stage_nodes(grass_base="#5B9A48", hill_col="#79C25A",
                    cloud_tint="#FFFFFF", ground=True):
    nodes = [{"type": "mesh", "name": "sky dome",
              "geometry": {"kind": "sky-sphere", "radius": 380,
                           "widthSegments": 32, "heightSegments": 16},
              "texture": "sky"}]
    if ground:
        nodes.append({"type": "mesh", "name": "ground",
                      "geometry": {"kind": "ground-disc", "radius": 80,
                                   "segments": 48, "uvRepeat": 48},
                      "texture": {"id": "grass", "wrap": "repeat"}})
    # world.ts hills() default list: [x, z, r, h], sphere scaled
    # (r, h, r*0.6), sunk by h*0.25, shadeHash variation per index.
    for i, (x, z, r, h) in enumerate([[-40, -90, 34, 12], [10, -100, 46, 16],
                                      [60, -86, 36, 11], [-90, -80, 40, 10]]):
        nodes.append({
            "type": "mesh", "name": "hill %d" % i,
            "geometry": {"kind": "sphere", "radius": 1,
                         "widthSegments": 32, "heightSegments": 16},
            "material": {"color": {"hex": hill_col,
                                   "shadeHash": {"index": i, "base": 0.92,
                                                 "span": 0.16}}},
            "transform": [{"translate": [f32(x), f32(-h * 0.25), f32(z)]},
                          {"scale": [f32(r), f32(h), f32(r * 0.6)]}]})
    # One round tree (world.ts tree(1.1, '#4E9A3C', 'round') shape:
    # trunk cylinder + canopy sphere — film s01 tree proportions).
    nodes.append({
        "type": "group", "name": "reference tree",
        "transform": [{"translate": [f32(-6), 0, f32(-6)]}],
        "children": [
            {"type": "mesh", "name": "trunk",
             "geometry": {"kind": "cylinder", "radiusTop": 0.15,
                          "radiusBottom": 0.24, "height": 2.6, "segments": 10},
             "material": {"color": "#7A6248"},
             "transform": [{"translate": [0, f32(1.3), 0]}]},
            {"type": "mesh", "name": "canopy",
             "geometry": {"kind": "sphere", "radius": 1.6,
                          "widthSegments": 16, "heightSegments": 12},
             "material": {"color": "#4E9A3C"},
             "transform": [{"translate": [0, f32(3.4), 0]}]},
        ]})
    for i, (cx, cy, cz, w, h) in enumerate(
            [[-28, 23, -85, 26, 13], [26, 29, -95, 32, 16], [58, 19, -75, 20, 10]]):
        nodes.append({"type": "mesh", "name": "cloud sprite",
                      "geometry": {"kind": "billboard",
                                   "center": [f32(cx), f32(cy), f32(cz)],
                                   "width": f32(w), "height": f32(h)},
                      "texture": "cloud"})
    return nodes


def prop_stage_nodes():
    """R-W3 — the prop3d stage: sky dome + REF ground disc ONLY.
    No hills, no tree, no clouds, no set dressing: the prop is the
    only subject, but it stands in a world (light, shadow, ground
    contact), not on the castsheet's paper backdrop."""
    return [n for n in ref_stage_nodes() if n["name"] in ("sky dome", "ground")]


def scale_figure_node():
    """R-W4 (sets branch) — the scale figure: the castsheet
    BASE_LOOK figure (castsheet.ts / castsheet_native.py BASE_LOOK:
    body #7A5FBF, hat 'none') at height 1.75, standing at the
    origin in the rest state. Emitted for SET scenes only; the
    prop3d and atmosphere builders never call this (R-W4 OFF)."""
    return {"type": "character", "name": "scale figure (R-W4)",
            "position": [0, 0, 0], "height": f32(1.75),
            "perspective": False,
            "look": {"body": "#7A5FBF", "hat": "none"}, "state": {}}


def sky_texture(preset_name):
    p = ATMOSPHERES[preset_name]
    return {"id": "sky", "generator": "sky-gradient", "top": p["skyTop"],
            "horizon": p["skyHor"], "ground": p["skyGnd"]}


def base_textures(preset_name, extra=()):
    return [sky_texture(preset_name),
            {"id": "grass", "generator": "grass", "base": "#5B9A48"},
            {"id": "cloud", "generator": "cloud"}] + list(extra)


def world_scene(name, kind, item_id, preset, camera, nodes, textures,
                status, note, extra_staging=None, lights=None, post=None,
                background=None):
    """Assemble one scene-format v2 stage scene. `preset` may be
    None for the two sets whose default call applies NO atmosphere
    preset (interior, spaceLite): the scene then carries the
    builder's own transcribed rig/sky instead of a preset's."""
    doc = {"format": "talerender-scene", "version": 2, "name": name,
           "time": 0, "camera": camera,
           "lights": lights if lights is not None else rig_for(preset),
           "textures": textures, "nodes": nodes,
           "post": post if post is not None else post_for(preset),
           "staging": {"convention": CONVENTION,
                       "rulings": ["R-W1", "R-W2", "R-W3", "R-W4"],
                       "kind": kind, "id": item_id,
                       "transcription": status, "note": note,
                       "env": "UNVERIFIED-ENV (not rendered in this seat)"}}
    if preset is not None:
        doc["atmosphere"] = preset
        if ATMOSPHERES[preset]["fog"]:
            c, n, fa = ATMOSPHERES[preset]["fog"]
            doc["fog"] = {"color": c, "near": f32(n), "far": f32(fa)}
    if background is not None:
        doc["background"] = background
    if extra_staging:
        doc["staging"].update(extra_staging)
    return doc


# ---------------------------------------------------------------------------
# Node helpers — every number passes through f32() (scene-format
# section 11 data law), as in the prototype.
# ---------------------------------------------------------------------------
def _tf(x, y, z, rot=None):
    t = [{"translate": [f32(x), f32(y), f32(z)]}]
    if rot:
        t.append(rot)
    return t


def _box(sx, sy, sz, surf, x, y, z, name="box", rot=None):
    n = {"type": "mesh", "name": name,
         "geometry": {"kind": "box", "size": [f32(sx), f32(sy), f32(sz)]},
         "transform": _tf(x, y, z, rot)}
    if isinstance(surf, dict):
        n["material"] = surf
    else:
        n["texture"] = surf
    return n


def _cyl(rt, rb, h, seg, surf, x, y, z, name="cylinder", rot=None):
    n = {"type": "mesh", "name": name,
         "geometry": {"kind": "cylinder", "radiusTop": f32(rt),
                      "radiusBottom": f32(rb), "height": f32(h),
                      "segments": seg},
         "transform": _tf(x, y, z, rot)}
    if isinstance(surf, dict):
        n["material"] = surf
    else:
        n["texture"] = surf
    return n


def _sphere(r, surf, x, y, z, name="sphere", wseg=16, hseg=12, scale=None):
    n = {"type": "mesh", "name": name,
         "geometry": {"kind": "sphere", "radius": f32(r),
                      "widthSegments": wseg, "heightSegments": hseg},
         "transform": _tf(x, y, z)}
    if scale:
        n["transform"].append({"scale": [f32(v) for v in scale]})
    if isinstance(surf, dict):
        n["material"] = surf
    else:
        n["texture"] = surf
    return n


def _cone(r, h, seg, surf, x, y, z, name="cone", rot=None):
    n = {"type": "mesh", "name": name,
         "geometry": {"kind": "cone", "radius": f32(r), "height": f32(h),
                      "segments": seg},
         "transform": _tf(x, y, z, rot)}
    if isinstance(surf, dict):
        n["material"] = surf
    else:
        n["texture"] = surf
    return n


def _col(hex_, **kw):
    m = {"color": hex_}
    m.update(kw)
    return m


# ---------------------------------------------------------------------------
# Prop transcriptions — faithful, from template/src/core/props.ts,
# template/src/core/world.ts (cactus / peak) and
# template/src/core/world2.ts (bookshelfWall). Only builders passing
# the transcription policy in the header are here. Each returns
# (nodes, extra_textures, (w, h, d)) with the bbox the PROP-CAM
# rule (R-W2) consumes. chair / table / parcel / sandbags are the
# B3-07 prototype's transcriptions, carried over unchanged.
# ---------------------------------------------------------------------------
def prop_chair():
    # props.ts chair(): seat 0.46x0.05x0.44 @y .45; legs .05^2x.45 at
    # (+/-.19, .225, +/-.18); back posts .05x.55x.05 @(+/-.19, .72, -.20);
    # top rail .46x.09x.04 @(0, .95, -.20); planks '#7A4A2E'.
    nodes = [_box(0.46, 0.05, 0.44, "wood", 0, 0.45, 0, "seat")]
    for sx in (-1, 1):
        for sz in (-1, 1):
            nodes.append(_box(0.05, 0.45, 0.05, "wood",
                              sx * 0.19, 0.225, sz * 0.18, "leg"))
    for x in (-0.19, 0.19):
        nodes.append(_box(0.05, 0.55, 0.05, "wood", x, 0.72, -0.20, "back post"))
    nodes.append(_box(0.46, 0.09, 0.04, "wood", 0, 0.95, -0.20, "top rail"))
    return nodes, [{"id": "wood", "generator": "planks", "base": "#7A4A2E"}], (0.46, 1.0, 0.44)


def prop_table():
    # props.ts table({w=1.6}): top 1.6x.06x.85 @y .74; legs .07x.72x.07
    # at (+/-(w/2-.08), .36, +/-.34); planks '#8A5A36'.
    nodes = [_box(1.6, 0.06, 0.85, "wood", 0, 0.74, 0, "top")]
    for sx in (-1, 1):
        for sz in (-1, 1):
            nodes.append(_box(0.07, 0.72, 0.07, "wood",
                              sx * 0.72, 0.36, sz * 0.34, "leg"))
    return nodes, [{"id": "wood", "generator": "planks", "base": "#8A5A36"}], (1.6, 0.77, 0.85)


def prop_parcel():
    # props.ts parcel(.5,.35,.4,label=true): one box, native 'parcel'
    # texture painter is the registry port of this canvas painter.
    nodes = [_box(0.5, 0.35, 0.4, "parcel-tex", 0, 0.175, 0, "parcel")]
    return nodes, [{"id": "parcel-tex", "generator": "parcel", "label": True}], (0.5, 0.35, 0.4)


def prop_sandbags():
    # props.ts sandbags(12): sphere r .30 scaled (1.25,.5,.8), two rows
    # of 6; x = -(per-1)*.34 + k*.68 (+.3 top row); y .14 / .42;
    # rotation.y = rnd(i*3)*.5 (section 6 hash, f64 -> f32).
    nodes, per = [], 6
    for i in range(12):
        top, k = i >= per, (i - per if i >= per else i)
        x = -(per - 1) * 0.34 + k * 0.68 + (0.3 if top else 0)
        n = _sphere(0.30, _col("#9A8A68", roughness=1), x,
                    0.42 if top else 0.14, 0, "sandbag %d" % i,
                    wseg=10, hseg=8, scale=(1.25, 0.5, 0.8))
        n["transform"].insert(1, {"rotate_y": f32(rnd(i * 3) * 0.5)})
        nodes.append(n)
    return nodes, [], (4.1, 0.57, 0.48)


def prop_cubbies():
    # props.ts cubbies(w=3, h=1.8): back box 3x1.8x0.4 '#4A2E1E';
    # nx=round(3/0.32)=9 verticals, ny=round(1.8/0.26)=7 horizontals
    # (planks '#8A5A36', 0.42 deep at z .01); letters in cells where
    # rnd(i*17+j) > 0.35: box sized/placed/rotated by the section 6
    # hash exactly as the source, colours lm[(i+j)%3].
    w, h = 3.0, 1.8
    nx, ny = round(w / 0.32), round(h / 0.26)
    nodes = [_box(w, h, 0.4, _col("#4A2E1E"), 0, h / 2, 0, "back")]
    for i in range(nx + 1):
        nodes.append(_box(0.03, h, 0.42, "wood",
                          -w / 2 + i * w / nx, h / 2, 0.01, "divider"))
    for j in range(ny + 1):
        nodes.append(_box(w, 0.03, 0.42, "wood",
                          0, j * h / ny, 0.01, "shelf"))
    lm = ["#FFFDF4", "#F2E6CF", "#E9D7A5"]
    for i in range(nx):
        for j in range(ny):
            if rnd(i * 17 + j) > 0.35:
                bw, bh = w / nx * 0.7, h / ny * (0.4 + rnd(i + j * 3) * 0.4)
                nodes.append(_box(
                    bw, bh, 0.02, _col(lm[(i + j) % 3]),
                    -w / 2 + (i + 0.5) * w / nx,
                    j * h / ny + 0.03 + h / ny * 0.25, 0.12, "letter",
                    rot={"rotate_z": f32((rnd(i * j) - 0.5) * 0.2)}))
    return nodes, [{"id": "wood", "generator": "planks", "base": "#8A5A36"}], (3.0, 1.8, 0.42)


def prop_desk():
    # props.ts desk(w=2.2): felt top 2.2x.08x1.0 @y .84 ('felt'
    # '#2E5A44' — registry painter, cf. bookshop felt-desk); wood
    # under-top (w+.1)x.06x1.1 @y .78; two pedestals .5x.76x.95 at
    # x +/-(w/2-.3); back panel (w-1)x.6x.06 @y .45, z -.45;
    # planks '#6B3E26'.
    w = 2.2
    nodes = [
        _box(w, 0.08, 1.0, "felt-top", 0, 0.84, 0, "top"),
        _box(w + 0.1, 0.06, 1.1, "wood", 0, 0.78, 0, "under-top"),
        _box(0.5, 0.76, 0.95, "wood", -w / 2 + 0.3, 0.38, 0, "pedestal"),
        _box(0.5, 0.76, 0.95, "wood", w / 2 - 0.3, 0.38, 0, "pedestal"),
        _box(w - 1, 0.6, 0.06, "wood", 0, 0.45, -0.45, "back panel"),
    ]
    tex = [{"id": "wood", "generator": "planks", "base": "#6B3E26"},
           {"id": "felt-top", "generator": "felt", "base": "#2E5A44"}]
    return nodes, tex, (2.3, 0.88, 1.1)


def prop_shelf():
    # props.ts shelf({w=1.6}): sides .05x1.8x.3 at x +/-(w/2-.03);
    # boards (w-.06)x.05x.3 at y .35/.95/1.55 and top y 1.8; books
    # per level from the section 6 hash (bw/bh formulas verbatim),
    # colours cols[(i+lvl*3)%6]; planks '#6B3E26'.
    w = 1.6
    nodes = []
    for s in (-1, 1):
        nodes.append(_box(0.05, 1.8, 0.3, "wood", s * (w / 2 - 0.03), 0.9, 0, "side"))
    cols = ["#B5372E", "#3C6FB6", "#5DA83E", "#E2B33C", "#8C6FC9", "#D8584A"]
    for lvl, y in enumerate((0.35, 0.95, 1.55)):
        nodes.append(_box(w - 0.06, 0.05, 0.3, "wood", 0, y, 0, "board"))
        x = -w / 2 + 0.14
        i = 0
        while x < w / 2 - 0.2 and i < 9:
            bw = 0.07 + rnd(lvl * 13 + i * 7) * 0.05
            bh = 0.26 + rnd(lvl * 7 + i * 3) * 0.1
            nodes.append(_box(bw, bh, 0.2, _col(cols[(i + lvl * 3) % 6]),
                              x + bw / 2, y + 0.03 + bh / 2, 0, "book"))
            x += bw + 0.015
            i += 1
    nodes.append(_box(w - 0.06, 0.05, 0.3, "wood", 0, 1.8, 0, "board"))
    return nodes, [{"id": "wood", "generator": "planks", "base": "#6B3E26"}], (1.6, 1.825, 0.3)


def prop_toolbox():
    # props.ts toolbox(): ATTACH-FIRST — the origin is the handle
    # grip and the box hangs BELOW it (body centre y -.22, bottom
    # -.32). All boxes, literal colours, no texture. The catalog
    # staging (R-W3: on the REF ground disc) therefore lifts the
    # group by +0.32 so the body rests on the ground; the lift is a
    # staging placement, recorded here and in the scene's staging
    # block — the builder geometry is untouched inside the group.
    inner = [
        _box(0.36, 0.045, 0.06, _col("#2A2A33"), 0, -0.02, 0, "handle"),
        _box(0.04, 0.09, 0.05, _col("#3C6FB6"), -0.14, -0.075, 0, "post"),
        _box(0.04, 0.09, 0.05, _col("#3C6FB6"), 0.14, -0.075, 0, "post"),
        _box(0.46, 0.2, 0.2, _col("#3C6FB6"), 0, -0.22, 0, "body"),
        _box(0.48, 0.035, 0.21, _col("#2A2A33"), 0, -0.135, 0, "lid strip"),
        _box(0.07, 0.09, 0.02, _col("#E2B33C"), 0, -0.2, 0.11, "latch"),
    ]
    group = {"type": "group", "name": "toolbox (staging lift +0.32)",
             "transform": [{"translate": [0, f32(0.32), 0]}],
             "children": inner}
    return [group], [], (0.48, 0.3225, 0.21)


def prop_cactus():
    # world.ts cactus(s=1, '#4E7A3A'): column cyl(.26,.30,2.2,seg12)
    # @y 1.1 + sphere cap r .26 @y 2.2; arms [sd, ay, ah]: horizontal
    # cyl(.09,.09,.42) rotate_z 90deg at (sd*.42, ay); vertical
    # cyl(.09,.10,ah) at (sd*.63, ay+ah/2); tip sphere r .09.
    m = _col("#4E7A3A", roughness=0.7)
    nodes = [_cyl(0.26, 0.30, 2.2, 12, m, 0, 1.1, 0, "column"),
             _sphere(0.26, m, 0, 2.2, 0, "cap")]
    for sd, ay, ah in ((-1, 0.95, 0.55), (1, 1.35, 0.7)):
        nodes.append(_cyl(0.09, 0.09, 0.42, 8, m, sd * 0.42, ay, 0,
                          "arm out", rot={"rotate_z": f32(math.pi / 2)}))
        nodes.append(_cyl(0.09, 0.10, ah, 8, m, sd * 0.63, ay + ah / 2, 0, "arm up"))
        nodes.append(_sphere(0.09, m, sd * 0.63, ay + ah, 0, "arm tip",
                             wseg=10, hseg=8))
    return nodes, [], (1.44, 2.46, 0.6)


def prop_peak():
    # world.ts peak(w=18, h=14, snow=true): cone(r 9, h 14, seg 5)
    # '#7A7D84' @y 7 rotate_y .4; snow cap cone(r 3.6, h 5.6, seg 5)
    # '#F4F8FC' @y h*.8 rotate_y .4. A backdrop prop — staged on the
    # REF ground like every prop3d (R-W3); its scale is the item.
    nodes = [
        _cone(9, 14, 5, _col("#7A7D84", roughness=1), 0, 7, 0, "rock",
              rot={"rotate_y": f32(0.4)}),
        _cone(3.6, 5.6, 5, _col("#F4F8FC", roughness=0.9), 0, 11.2, 0,
              "snow cap", rot={"rotate_y": f32(0.4)}),
    ]
    return nodes, [], (18, 14, 18)


def prop_bookshelf_wall():
    # world2.ts bookshelfWall({w=3.2, h=2.6, seed=9, col '#8A5A36'}):
    # sides/cornice/plinth + 4 shelf levels; book placement, gaps and
    # leans from seedRnd(seed, ...) verbatim; spine colours are the
    # literal spines list; leaning ladder group rotate_x -0.16.
    # BBox depth is approximate (ladder tilt): PROP-CAM distance is
    # driven by max(W,H,D) = W here, so the approximation cannot
    # change the frame's distance, only its recorded depth.
    w, h, seed = 3.2, 2.6, 9
    nodes = []
    for s in (-1, 1):
        nodes.append(_box(0.07, h, 0.34, "wood", s * (w / 2 - 0.035), h / 2, 0, "side"))
    nodes.append(_box(w, 0.09, 0.38, "wood", 0, h - 0.045, 0, "cornice"))
    nodes.append(_box(w, 0.14, 0.36, "wood", 0, 0.07, 0, "plinth"))
    spines = ["#B5372E", "#3C6FB6", "#5DA83E", "#E2B33C", "#8C6FC9", "#D8584A"]
    for lvl, y in enumerate((0.62, 1.22, 1.82, 2.38)):
        nodes.append(_box(w - 0.1, 0.05, 0.32, "wood", 0, y, 0, "board"))
        x = -w / 2 + 0.16
        i = 0
        while x < w / 2 - 0.24 and i < 16:
            if seed_rnd(seed, lvl * 41 + i * 3) > 0.86:
                x += 0.09
                i += 1
                continue
            bw = 0.055 + seed_rnd(seed, lvl * 13 + i * 7) * 0.045
            bh = 0.3 + seed_rnd(seed, lvl * 7 + i * 3) * 0.14
            col = spines[int(seed_rnd(seed, lvl * 91 + i) * len(spines))]
            rot = {"rotate_z": f32(0.1)} if seed_rnd(seed, lvl * 31 + i) > 0.82 else None
            nodes.append(_box(bw, bh, 0.22, _col(col),
                              x + bw / 2, y + 0.03 + bh / 2, 0, "book", rot=rot))
            x += bw + 0.014
            i += 1
    ladder_children = []
    for x in (-0.16, 0.16):
        ladder_children.append(_box(0.05, h * 0.94, 0.04, "wood",
                                    x, h * 0.47, 0, "ladder rail"))
    y = 0.3
    while y < h * 0.9:
        ladder_children.append(_box(0.36, 0.04, 0.04, "wood", 0, y, 0, "rung"))
        y += 0.34
    nodes.append({"type": "group", "name": "ladder",
                  "transform": [{"translate": [f32(w / 2 - 0.55), 0, f32(0.32)]},
                                {"rotate_x": f32(-0.16)}],
                  "children": ladder_children})
    return nodes, [{"id": "wood", "generator": "planks", "base": "#8A5A36"}], (3.2, 2.6, 0.51)


PROP_BUILDERS = {
    "chair": prop_chair, "table": prop_table, "parcel": prop_parcel,
    "sandbags": prop_sandbags, "cubbies": prop_cubbies, "desk": prop_desk,
    "shelf": prop_shelf, "toolbox": prop_toolbox, "cactus": prop_cactus,
    "peak": prop_peak, "bookshelfWall": prop_bookshelf_wall,
}
PROP_SOURCES = {
    "chair": "props.ts chair()", "table": "props.ts table({w=1.6})",
    "parcel": "props.ts parcel(0.5,0.35,0.4,label=true)",
    "sandbags": "props.ts sandbags(12)", "cubbies": "props.ts cubbies(3,1.8)",
    "desk": "props.ts desk(2.2)", "shelf": "props.ts shelf({w=1.6})",
    "toolbox": "props.ts toolbox() (attach-first; staging lift +0.32)",
    "cactus": "world.ts cactus(1)", "peak": "world.ts peak(18,14,snow=true)",
    "bookshelfWall": "world2.ts bookshelfWall({w=3.2,h=2.6,seed=9})",
}


# ---------------------------------------------------------------------------
# R-W1 — set staging calls. The catalog staging is the builder's
# DEFAULT call, verbatim (DESIGN.md R-W1, approved). DEFAULT_CALLS
# records the call and the dressing the default itself carries, so
# a reader can see that e.g. fieldCamp's dawn look is the builder's
# own default (dawn=true), not a staging variant chosen here.
# ---------------------------------------------------------------------------
DEFAULT_CALLS = {
    "mainStreet": "mainStreet(E, {}) — len 70, people=true, cars=true, dusk=false",
    "interior": "interior(E, {}) — preset 'shop' (v4 defaults): signText 'NO CREDIT · CASH ONLY', counterOn=true, picture=true, bulbs=true, litter=true",
    "meadow": "meadow(E, {}) — sunset=false, flowers=true, fenceOn=true, treesOn=true",
    "openSky": "openSky(E, {}) — deckY=-55, deckOn=true, cloudCol '#FFFFFF'",
    "farm": "farm(E, {}) — sunset=false, crops=true, houseOn=true",
    "desert": "desert(E, {}) — oasis=false, bones=false, sunset=false; own sky horizon '#F2DFB8' and sun (col '#FFF3D0', i 3.0) are the builder's defaults",
    "snowfield": "snowfield(E, {}) — blizzard=false, cabin=false, pond=false; builder's sky/sun match the 'snow' preset values",
    "beach": "beach(E, {}) — sunset=false, palms=true, boatOn=true",
    "cityStreet": "cityStreet(E, {}) — len 70, night=false, blocks unbounded",
    "mountain": "mountain(E, {}) — sunset=false, snowline=true, cabin=false",
    "fieldCamp": "fieldCamp(E, {}) — dawn=TRUE by default (the builder's own dawn dressing: dawn sky/sun values), tents=3, tower=true",
    "spaceLite": "spaceLite(E, {}) — earth=true, landerOn=true; the builder applies NO atmosphere preset (vacuum rig, its own doc rule)",
    "forest": "forest(E, {}) — seed=1, sunset=false, logOn=true, brushOn=true",
    "pondBank": "pondBank(E, {}) — seed=1, sunset=false",
}

# Per-set named dependencies blocking full transcription (source
# audit 2026-11-16 of world.ts / world2.ts at the default call).
# The shell is emitted regardless; these names are why the set's
# own geometry is not in it. Dependency codes: R-W5-PAINTER (a
# canvas painter with no registry equivalent — R-W5 ports siding,
# brick, dirt, sand, facade; further painters are named in the
# reason), R-W6-TEXT (canvas text at the default call), GEOMETRY
# (a geometry form the scene format does not have), FORMAT
# (InstancedMesh / vertex displacement — no scene-format form),
# TRANSCRIPTION (closed-vocabulary port not yet done).
SET_DEPENDENCIES = {
    "mainStreet": ("R-W5-PAINTER + R-W6-TEXT + GEOMETRY",
                   "R2-09: facade/brick/siding/dirt painters RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; facade() fronts paint the shop NAMES as canvas text (R-W6); dirt road (R-W5: dirt); wire() catenary tubes and bunting triangle buffers have no format geometry; default call also stages people (extras Toons) and cars"),
    "interior": ("R-W6-TEXT + FORMAT + TRANSCRIPTION",
                 "the default 'shop' preset carries signText 'NO CREDIT · CASH ONLY' via signBoard (R-W6 text); litter=true is a 140-instance InstancedMesh (no format form); point-light fills are not carried by this generator's rig; the room geometry itself is a closed-vocabulary port with a proven precedent (talerender/scenes/sets/bookshop.scene.json is this builder transcribed for one project)"),
    "meadow": ("FORMAT",
               "flowers (1600) and grass tufts (4000) are InstancedMesh populations — the format's scatter is annulus-only and colour-only; the ground plane is vertex-displaced; trees/fence are a further transcription"),
    "openSky": ("R-W5-PAINTER",
                "the cloud deck is a painted canvas texture (clouddeck painter, no registry equivalent); near clouds are sprites. No-floor variant shell (the set's falling contract: no ground, deck at deckY=-55)"),
    "farm": ("R-W5-PAINTER + GEOMETRY + FORMAT",
               "R2-09: dirt + siding painters RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; dirt yard and field soil; barn() and house() both use siding and an ExtrudeGeometry gable (GEOMETRY); crops are a 120-instance InstancedMesh"),
    "desert": ("R-W5-PAINTER + GEOMETRY",
               "R2-09: sand painter RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; sand ground and dunes; rocks are DodecahedronGeometry (no format kind); cacti are transcribed as prop3d-cactus but their set placement/rotation is set geometry"),
    "snowfield": ("R-W5-PAINTER",
                "the ground is T.snow — a canvas painter with no registry equivalent and NOT one of the five R-W5 named painters (siding/brick/dirt/sand/facade): an additional named painter gap; pine trees are a further transcription"),
    "beach": ("R-W5-PAINTER + GEOMETRY",
               "R2-09: sand painter RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; sand shore; foam strips are a painted canvas texture; boatOn=true by default and boat() is ExtrudeGeometry (GEOMETRY); palms need the palm-frond canvas painter"),
    "cityStreet": ("R-W5-PAINTER + R-W6-TEXT",
                   "R2-09: facade/brick/dirt painters RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; facade() blocks paint building names as canvas text (R-W6); dirt road; lamps/cars are a further transcription"),
    "mountain": ("GEOMETRY + R-W5-PAINTER",
                 "R2-09: dirt painter RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; the valley ground is a vertex-displaced PlaneGeometry (no format form); dirt texture; peak() backdrop is transcribed as prop3d-peak but its set placement is set geometry"),
    "fieldCamp": ("R-W5-PAINTER + GEOMETRY",
                  "R2-09: dirt painter RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; dirt ground; tent() ends are ShapeGeometry and watchtower() is strut-built, wire() is a catenary tube (GEOMETRY). NOTE the R-W1 record: dawn=true is this builder's DEFAULT, so the set's own dressing is dawn — the shell is still staged under the convention's noon REF-STAGE (DESIGN 2.4); the dawn dressing is part of the untranscribed set geometry"),
    "spaceLite": ("GEOMETRY + R-W5-PAINTER",
                  "stars() is THREE.Points and crater rims are TorusGeometry (GEOMETRY); the Earth sprite and flag are painted canvas textures; lander() has a partial-sphere dish. The builder applies NO atmosphere preset — this shell carries its transcribed vacuum rig and #05070F sky instead of a preset (see build_set_shell)"),
    "forest": ("FORMAT + R-W5-PAINTER",
               "ground is vertex-displaced outside the stage disc; underbrush is InstancedMesh; ferns need the fern-card painter and fallenLog its log-end painter (R-W5 family); treeLine composition is a further transcription"),
    "pondBank": ("FORMAT + R-W5-PAINTER + GEOMETRY",
                 "R2-09: sand painter RESOLVED (talerender 67fd9ef) — the painter leg no longer blocks; pond() bank ring is T.sand; underbrush is InstancedMesh; mushroomCluster caps are partial spheres (GEOMETRY); treeLine/reeds/stones are a further transcription"),
}

# Sets whose REF shell signature substitutes the set's own grass
# ground colour (the same registry 'grass' painter with the
# builder's own base — not a substitution of painter or surface).
SET_GRASS_BASE = {"meadow": "#6DBB4A", "farm": "#6DBB4A",
                  "forest": "#6DBB4A", "pondBank": "#6DBB4A"}

# ---------------------------------------------------------------------------
# BLOCKED prop3d — named, by dependency. Every entry was audited
# against props.ts / world.ts / world2.ts source at the builder's
# default call (2026-11-16). No scene is emitted for these items.
# ---------------------------------------------------------------------------
PROP_BLOCKED = {
    # R-W6-TEXT — the item's identity is canvas text; the approved
    # path is the generalised held-plate pipeline (seat R1-06).
    "signpost": ("R-W6-TEXT", "arm lettering is canvas text at the default call (arms 'LEWISTON  73 MI' / 'GRANGEVILLE') — waits on the R-W6 plate path"),
    "platformScale": ("R-W6-TEXT", "the dial face (numerals, 'LIMIT'/'POUNDS', needle) is canvas text drawn by .set(lbs)"),
    "train": ("R-W6-TEXT", "the mail car carries signBoard('U.S. MAIL') canvas text, plus smoke sprites"),
    "mailSack": ("R-W6-TEXT", "the 'U.S. MAIL' label is a canvas-text texture"),
    "poster": ("R-W6-TEXT", "the item IS its lines of text (canvasTex poster, default lines ['NOTICE'])"),
    "chickCrate": ("R-W6-TEXT", "crate lettering ('LIVE CHICKS' / 'THIS SIDE UP') and the chick cards are painted canvas art with text"),
    # GEOMETRY — a geometry form the scene format does not have.
    "house": ("GEOMETRY", "the gable is ExtrudeGeometry (no extrude kind in the format) — the SOLE remaining blocker: the siding/brick painters it also uses are RESOLVED (registry 'siding'/'brick', talerender 67fd9ef; R2-09 unblocking pass)"),
    "boat": ("GEOMETRY", "the hull is ExtrudeGeometry (no extrude kind in the format)"),
    "stars": ("GEOMETRY", "THREE.Points starfield; the format has no points geometry"),
    "parachute": ("GEOMETRY", "the canopy is a partial sphere (SphereGeometry thetaLength 0.45pi; the format's sphere is whole) plus 8 strut lines; the builder's origin is the HARNESS, not a ground base — its catalog staging needs a harness-origin rule on top of R-W3"),
    "balloon": ("GEOMETRY", "the envelope band is a partial sphere (phi/theta ranges the format's sphere cannot express); basket rigging is struts"),
    "lander": ("GEOMETRY", "the dish is a partial sphere (thetaLength 0.42pi); legs are struts"),
    "lantern3D": ("GEOMETRY", "the handle ring is TorusGeometry (no torus kind in the format)"),
    "bucket": ("GEOMETRY", "the handle arc is TorusGeometry (half torus; no torus kind in the format)"),
    "tent": ("GEOMETRY", "the end panels are ShapeGeometry triangles (no shape kind in the format); slope skins and guy-line struts are otherwise closed"),
    "mushroomCluster": ("GEOMETRY", "caps are partial spheres (thetaLength 0.52pi) with disc spots placed on the cap surface"),
    "fgLeaves": ("GEOMETRY", "leaf blobs are IcosahedronGeometry (no icosahedron kind in the format)"),
    "underbrush": ("GEOMETRY", "both populations (leaf blobs, grass tufts) are InstancedMesh — the format's scatter is annulus-only and colour-only"),
    # R-W5-PAINTER — a canvas painter with no registry equivalent.
    # R-W5's approved port list is siding/brick/dirt/sand/facade;
    # painters beyond the five are named individually.
    "rails": ("TRANSCRIPTION (R-W5 dirt RESOLVED)", "R2-09 unblocking pass: the track bed's T.dirt painter is RESOLVED — registry 'dirt' exists in the binary (talerender 67fd9ef, scenefile.rs resolve_texture; the bed call is T.dirt('#9C8A78', [len/4, 1], tracks=false)). Still blocked, on transcription grounds the painter was masking: (1) rails(len=200) is a run-length builder spanning the origin (like railFence/fenceRun) — no centring rule under R-W3/R-W2 has been ruled, and at the default length the PROP-CAM distance would be ~130 m; (2) the ties are one InstancedMesh of floor(200/0.7)=285 instances — a per-instance port is mechanical but meaningless until (1) is ruled"),
    "barn": ("GEOMETRY + PAINTER-BEYOND-FIVE (R-W5 siding RESOLVED)", "R2-09 unblocking pass: the walls' T.siding painter is RESOLVED — registry 'siding' exists in the binary (talerender 67fd9ef). Still blocked: the gambrel gable is ExtrudeGeometry (GEOMETRY, no extrude kind in the format) and the door is its own canvasTex 'barndoor' painter — beyond the R-W5 five, no registry equivalent"),
    "palm": ("R-W5-PAINTER", "fronds are a painted alpha canvas card (palmfrond painter, no registry equivalent — beyond the R-W5 five; R2-09 verified: NOT resolved by talerender 67fd9ef, whose ports are exactly brick/siding/dirt/sand/facade); trunk segments are closed"),
    "fern": ("R-W5-PAINTER", "the item is three crossed cards of the painted fern-card texture (alpha fronds; no registry equivalent — beyond the R-W5 five; R2-09 verified NOT resolved by 67fd9ef)"),
    "ferns": ("R-W5-PAINTER", "a patch of fern() cards — same fern-card painter gap as fern (beyond the R-W5 five; R2-09 verified NOT resolved by 67fd9ef)"),
    "pond": ("GEOMETRY + TRANSCRIPTION + MATERIAL (R-W5 sand RESOLVED)", "R2-09 unblocking pass: the bank ring's T.sand painter is RESOLVED — registry 'sand' exists in the binary (talerender 67fd9ef). Still blocked: the bank is RingGeometry and the sparkle is a partial RingGeometry (thetaStart/length) — the format has no ring kind (GEOMETRY); the water disc is translucent (opacity 0.88) and the deep/pad colours pass through shade() (MATERIAL / TRANSCRIPTION per the header policy); the lily-pad flower is IcosahedronGeometry"),
    "fallenLog": ("R-W5-PAINTER", "the end caps are a painted log-end canvas texture (rings; no registry equivalent — beyond the R-W5 five; R2-09 verified NOT resolved by 67fd9ef); the log body is planks (registry); moss/stub colours also pass through shade() (header policy)"),
    "rug": ("R-W5-PAINTER", "the rug's border + diamond motif is a painted canvas texture (no registry equivalent — beyond the R-W5 five; R2-09 verified NOT resolved by 67fd9ef)"),
    "trailMarker": ("R-W5-PAINTER", "the chevron plaque is a painted canvas texture (no registry equivalent — beyond the R-W5 five; R2-09 verified NOT resolved by 67fd9ef); post and blaze band are closed"),
    "cloudDeck": ("R-W5-PAINTER", "the deck is one plane of the painted clouddeck canvas texture (soft alpha puffs; the registry 'cloud' painter is the billboard sprite painter, not this 1024px deck painting — substituting it would fake the surface). R2-09 verified: NOT resolved by talerender 67fd9ef (ports are exactly brick/siding/dirt/sand/facade)"),
    "fireplace": ("R-W5-PAINTER-BEYOND-FIVE (R-W5 brick RESOLVED)", "R2-09 unblocking pass: the pillars'/lintel's T.brick painter is RESOLVED — registry 'brick' exists in the binary (talerender 67fd9ef). Still blocked: the flames are a painted flame-card canvas texture (beyond the R-W5 five, no registry equivalent) and the item carries a PointLight the staging rig does not place; the firebox back colour is shade(col, 0.4)"),
    # MATERIAL — no texture, but a material form not proven in the
    # scene format from this generator.
    "windowShaft": ("MATERIAL", "ACCOUNTING records a 'gradient light-shaft card' texture gap; source audit corrects that: the shaft and glass are PLAIN-COLOUR translucent planes (MeshBasicMaterial opacity 0.07-0.28) — no texture exists. What the format lacks a proven form for is the translucency itself, so the item is blocked on MATERIAL, not painter"),
    # TRANSCRIPTION — no new machinery gap is claimed; the port is
    # not done in this generator, for the stated per-item reason.
    # These items stay T2-TRANSCRIBE in the accounting sense.
    "aircraft": ("TRANSCRIPTION", "closed vocabulary except the strut() helper (quaternion-aimed cylinders for wheel struts): a strut-to-transform-op conversion is unverified in this generator, so the port is deferred rather than approximated; poster frame is the t=0 state (.update(0) applied by the builder itself)"),
    "windsock": ("TRANSCRIPTION", "the sock and band are OPEN-ENDED cylinders (CylinderGeometry openEnded) — the format's cylinder is the capped form; the port is deferred until the open variant is proven, not capped over"),
    "watchtower": ("TRANSCRIPTION", "legs and braces are strut() quaternion-aimed cylinders (see aircraft); the cab/roof/ladder are closed boxes and a cone"),
    "treeLine": ("TRANSCRIPTION", "composes tree() groups with seedRnd placement, but canopy colours pass through shade()/aerial() THREE.Color conversions — colour transcription unverified (see header policy)"),
    "steppingStones": ("TRANSCRIPTION", "stone colours are shade() variants of the palette (colour transcription unverified, header policy); placement is seedRnd-exact"),
    "pathStones": ("TRANSCRIPTION", "steppingStones() at dry defaults — same shade() colour-transcription gap"),
    "reeds": ("TRANSCRIPTION", "stem/blade colours are shade() variants (colour transcription unverified, header policy); placement is seedRnd-exact"),
    "railFence": ("TRANSCRIPTION", "closed vocabulary (planks boxes, seedRnd micro-rotations), but the builder spans +x FROM the origin (x 0..len) — a centring rule for run-length props under R-W3/R-W2 has not been ruled, and PROP-CAM targets the origin"),
    "fenceRun": ("TRANSCRIPTION", "composes world.ts fence() segments along +x from the origin — same unruled run-centring question as railFence"),
    "gate": ("TRANSCRIPTION", "closed vocabulary and centred, but the post material is planks over shade(col, 0.85) — a shade()-derived texture base (colour transcription unverified, header policy)"),
}


# ---------------------------------------------------------------------------
# Scene builders per kind.
# ---------------------------------------------------------------------------
def build_atmosphere(preset):
    """GENERATED — an atmosphere IS sky+fog+rig+grade; the REF-STAGE
    is the constant that makes the ten previews comparable (the
    noon frame is the control). R-W4: scale figure OFF."""
    return world_scene(
        "atmosphere preview — %s (R1-07)" % preset,
        "atmosphere", preset, preset, dict(SET_CAM),
        ref_stage_nodes(cloud_tint=ATMOSPHERES[preset]["cloudTint"]),
        base_textures(preset),
        "GENERATED (preset = sky+fog+rig+grade on REF-STAGE)",
        "Atmosphere items carry no geometry of their own. "
        "R-W2 SET-CAM; R-W4 scale figure OFF.")


def build_prop(item_id):
    """GENERATED — the transcribed builder at the origin on the
    R-W3 REF ground disc, noon rig, R-W2 PROP-CAM. R-W4: OFF."""
    nodes, extra_tex, (w, h, d) = PROP_BUILDERS[item_id]()
    note = ("Prop at origin on REF ground disc (R-W3), noon rig, "
            "PROP-CAM (R-W2). R-W4 scale figure OFF. Source: %s."
            % PROP_SOURCES[item_id])
    if item_id == "toolbox":
        note += (" Attach-first builder: staging lift +0.32 applied "
                 "so the hanging body rests on the ground (see "
                 "prop_toolbox).")
    if item_id == "bookshelfWall":
        note += " BBox depth 0.51 is approximate (ladder tilt); the PROP-CAM distance is driven by width 3.2."
    return world_scene(
        "prop3d preview — %s (R1-07)" % item_id,
        "prop3d", item_id, "noon", prop_cam(w, h, d),
        prop_stage_nodes() + nodes,
        base_textures("noon", extra_tex),
        "GENERATED (transcribed: %s)" % PROP_SOURCES[item_id], note,
        extra_staging={"bbox": [w, h, d]})


def _noon_post():
    # The engine-default grade == the noon preset's grade (env.ts:
    # adopting noon changes no pixel); used where no preset applies.
    return post_for("noon")


def build_set_shell(item_id):
    """SHELL-ONLY — REF-STAGE signature + R-W4 scale figure +
    R-W2 SET-CAM, staged under the convention's noon (DESIGN 2.4)
    at the builder's R-W1 default call. The set's own geometry is
    NOT in the scene; SET_DEPENDENCIES names why. A shell must
    never be installed as a preview."""
    dep_code, dep_reason = SET_DEPENDENCIES[item_id]
    extra = {"defaultCall": DEFAULT_CALLS[item_id],
             "blockedBy": dep_code}
    note = ("SHELL-ONLY: REF-STAGE signature + scale figure only; "
            "the set's own geometry is NOT transcribed. "
            "Dependencies: %s — %s" % (dep_code, dep_reason))
    if item_id == "openSky":
        # No-floor variant (DESIGN 2.2): no ground node; cloud deck
        # billboard at deckY=-55 (the set's falling contract). The
        # R-W4 figure stands at the origin — in openSky staging the
        # character stays at the origin and the world moves.
        nodes = [n for n in ref_stage_nodes(ground=False)
                 if n["name"] != "ground"]
        nodes.append({"type": "mesh", "name": "cloud deck",
                      "geometry": {"kind": "billboard",
                                   "center": [0, -55, -40],
                                   "width": 220, "height": 60},
                      "texture": "cloud"})
        nodes.append(scale_figure_node())
        return world_scene(
            "set preview SHELL — openSky (R1-07)", "set", "openSky",
            "noon", dict(SET_CAM), nodes, base_textures("noon"),
            "SHELL-ONLY (set geometry NOT transcribed)", note,
            extra_staging=extra)
    if item_id == "interior":
        # DESIGN 2.2 interior variant: no sky/ground — walls come
        # from the set transcription, which does not exist yet, so
        # the shell is the figure + the room's own background and a
        # noon-equivalent grade. (The bookshop precedent scene is
        # this builder transcribed for one project, not the catalog
        # default call, so it is not reused here.)
        return world_scene(
            "set preview SHELL — interior (R1-07)", "set", "interior",
            None, dict(SET_CAM), [scale_figure_node()], [],
            "SHELL-ONLY (set geometry NOT transcribed)", note,
            extra_staging=extra, lights=rig_for("noon"), post=_noon_post(),
            background="#1A1418")
    if item_id == "spaceLite":
        # The builder applies NO atmosphere preset (its own doc
        # rule): the shell carries its transcribed vacuum sky
        # (#05070F on all bands) and rig (key #FFFFFF x3.0 at
        # [7,11,5], hemisphere #2A3040/#101216 x0.15, env 0.25;
        # rim is sunlight()'s default, as in rig_for).
        lights = {
            "key": {"color": "#FFFFFF", "intensity": f32(3.0),
                    "position": [f32(7), f32(11), f32(5)],
                    "target": [0, 0, 0], "shadow": True,
                    "shadowBox": f32(10), "far": f32(80), "near": f32(0.5),
                    "bias": f32(-0.0006), "normalBias": f32(0.02)},
            "rim": {"color": "#FFFFFF", "intensity": f32(0.4),
                    "position": [-3, 3, -3]},
            "hemisphere": {"sky": "#2A3040", "ground": "#101216",
                           "intensity": f32(0.15)},
            "points": [], "envIntensity": f32(0.25)}
        tex = [{"id": "sky", "generator": "sky-gradient",
                "top": "#05070F", "horizon": "#05070F", "ground": "#05070F"},
               {"id": "grass", "generator": "grass", "base": "#5B9A48"},
               {"id": "cloud", "generator": "cloud"}]
        nodes = ref_stage_nodes() + [scale_figure_node()]
        return world_scene(
            "set preview SHELL — spaceLite (R1-07)", "set", "spaceLite",
            None, dict(SET_CAM), nodes, tex,
            "SHELL-ONLY (set geometry NOT transcribed)", note,
            extra_staging=extra, lights=lights, post=_noon_post())
    nodes = ref_stage_nodes()
    if item_id in SET_GRASS_BASE:
        base = SET_GRASS_BASE[item_id]
        nodes = ref_stage_nodes(grass_base=base)
        tex = base_textures("noon")
        tex[1] = {"id": "grass", "generator": "grass", "base": base}
    else:
        tex = base_textures("noon")
    nodes = nodes + [scale_figure_node()]
    return world_scene(
        "set preview SHELL — %s (R1-07)" % item_id, "set", item_id,
        "noon", dict(SET_CAM), nodes, tex,
        "SHELL-ONLY (set geometry NOT transcribed)", note,
        extra_staging=extra)


# ---------------------------------------------------------------------------
# Classification + full-catalog run.
# ---------------------------------------------------------------------------
WORLD_KINDS = ("set", "atmosphere", "prop3d")


def classify(item):
    """-> (status, dependency, reason, scene_builder_or_None).
    status in GENERATED / SHELL-ONLY / BLOCKED."""
    kind, iid = item["kind"], item["id"]
    if kind == "atmosphere":
        return ("GENERATED", "",
                "preset is sky+fog+rig+grade data; REF-STAGE + the "
                "env.ts preset table (R-W2 SET-CAM, R-W4 figure OFF)",
                lambda: build_atmosphere(iid))
    if kind == "set":
        code, reason = SET_DEPENDENCIES[iid]
        return ("SHELL-ONLY", code,
                "REF-STAGE signature + R-W4 scale figure at the R-W1 "
                "default call; set geometry not transcribed: " + reason,
                lambda: build_set_shell(iid))
    if kind == "prop3d":
        if iid in PROP_BUILDERS:
            return ("GENERATED", "",
                    "builder transcribed faithfully (%s); closed "
                    "vocabulary, registry painters, literal colours; "
                    "R-W3 ground disc, R-W2 PROP-CAM, R-W4 figure OFF"
                    % PROP_SOURCES[iid],
                    lambda: build_prop(iid))
        code, reason = PROP_BLOCKED[iid]
        return ("BLOCKED", code, reason, None)
    raise ValueError("not a world kind: %s" % kind)


def reconcile(acc_items, rows):
    """Cross-tab this run against B3-07 ACCOUNTING.json (world
    items only) + the per-item explanations for every status that
    differs from a naive read of the B3-07 tier. Honest counts:
    T2-TRANSCRIBE means 'generatable AFTER a mechanical port' —
    this run reports which ports exist, not which could."""
    by_key = {(r["kind"], r["id"]): r for r in rows}
    cross = {}
    changes = []
    for a in acc_items:
        if a["kind"] not in WORLD_KINDS:
            continue
        r = by_key[(a["kind"], a["id"])]
        k = "%s -> %s" % (a["tier"], r["status"])
        cross[k] = cross.get(k, 0) + 1
        if a["tier"] in ("T1-CONVENTION", "T3-BLOCKED"):
            expect = "GENERATED" if a["tier"] == "T1-CONVENTION" else "BLOCKED"
            if r["status"] != expect:
                changes.append({"item": a["item"], "b3Tier": a["tier"],
                                "r1Status": r["status"],
                                "explanation": "UNEXPECTED — investigate"})
        elif r["status"] != "GENERATED":
            changes.append({
                "item": a["item"], "b3Tier": a["tier"],
                "r1Status": r["status"],
                "dependency": r["dependency"],
                "explanation": r["reason"]})
    return cross, changes


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--skill", default=None,
                    help="skill root holding library/index.json "
                         "(default: shared resolver — see module docstring)")
    ap.add_argument("--out", required=True,
                    help="run dir: scenes under <out>/world, manifest at <out>/manifest.json")
    ap.add_argument("--accounting", default="",
                    help="B3-07 ACCOUNTING.json for reconciliation (optional)")
    ap.add_argument("--only", default="",
                    help="emit a single item, '<kind>-<id>'")
    a = ap.parse_args(argv)

    try:
        skill = resolve_skill_root(explicit=a.skill, tool_file=__file__)
    except SkillRootError as exc:
        print("world_stage: %s" % exc, file=sys.stderr)
        return 2
    index_path = skill / "library" / "index.json"
    if not index_path.is_file():
        print("world_stage: no library index at %s" % index_path,
              file=sys.stderr)
        return 2
    index = json.loads(index_path.read_text())
    items = [i for i in index["items"] if i["kind"] in WORLD_KINDS]
    if a.only:
        kind, _, iid = a.only.partition("-")
        items = [i for i in items if i["kind"] == kind and i["id"] == iid]
        if not items:
            print("world_stage: --only %s matched no world item" % a.only,
                  file=sys.stderr)
            return 2

    out = Path(a.out)
    wdir = out / "world"
    wdir.mkdir(parents=True, exist_ok=True)

    rows = []
    for it in items:
        status, dep, reason, build = classify(it)
        row = {"item": "%s-%s" % (it["kind"], it["id"]),
               "kind": it["kind"], "id": it["id"],
               "status": status, "dependency": dep, "reason": reason,
               "scene": None}
        if build is not None:
            doc = build()
            fname = "%s-%s.scene.json" % (it["kind"], it["id"])
            (wdir / fname).write_text(json.dumps(doc, indent=1) + "\n")
            row["scene"] = "world/" + fname
        rows.append(row)

    counts = dict(Counter(r["status"] for r in rows))
    by_kind = {k: dict(Counter(r["status"] for r in rows if r["kind"] == k))
               for k in WORLD_KINDS if any(r["kind"] == k for r in rows)}

    manifest = {
        "format": "tall-tale-world-staging-manifest", "version": 1,
        "seat": "R1-07",
        "convention": CONVENTION,
        "rulings": {
            "R-W1": "sets staged by the builder's DEFAULT call (see per-set defaultCall in scenes / SET_DEPENDENCIES notes)",
            "R-W2": "SET-CAM eye [0,2.6,10.5] target [0,1.2,-1.5] fovY 44; PROP-CAM fovY 42, dist = (max(W,H,D)/2)/tan(21deg) x1.25, azimuth 35deg, elevation 20deg",
            "R-W3": "prop3d alone at the origin on the REF ground disc (sky dome + ground disc only)",
            "R-W4": "scale figure OFF for prop3d/atmosphere, ON for sets (BASE_LOOK, 1.75 m, at origin)",
        },
        "skill": str(skill),
        "environment": "UNVERIFIED-ENV (CPU generation + validation only; no render attempted or claimed)",
        "note": "Library previews are a LOCAL functional catalog only. SHELL-ONLY scenes must never be installed as previews. BLOCKED items are named with their dependency — never substituted, never faked.",
        "counts": {"total": len(rows), "byStatus": counts, "byKind": by_kind},
        "items": rows,
    }

    if a.accounting:
        acc = json.loads(Path(a.accounting).read_text())
        cross, changes = reconcile(acc["items"], rows)
        manifest["reconciliation"] = {
            "against": "B3-07 ACCOUNTING.json (world items: 75 = 14 set + 10 atmosphere + 51 prop3d)",
            "b3WorldTiers": {"T1-CONVENTION": 10, "T2-TRANSCRIBE": 56,
                             "T3-BLOCKED": 9},
            "crossTab": cross,
            "statusChangesVsNaiveTierRead": changes,
            "reading": "T1 items are GENERATED (10/10) and T3 items are "
                       "BLOCKED (9/9) exactly. T2-TRANSCRIBE (56) means "
                       "generatable AFTER a mechanical port: this run "
                       "GENERATES the 11 ports that exist in "
                       "PROP_BUILDERS, emits labelled SHELL-ONLY scenes "
                       "for the 14 sets (their ports are per-set work), "
                       "and names the remaining 31 prop ports by the "
                       "dependency the source audit actually found "
                       "(painter / geometry / material / transcription). "
                       "Generatable-under-the-conventions stays 242/318 "
                       "wave-wide; generated-here is reported, not "
                       "inflated.",
        }

    mp = out / "manifest.json"
    mp.write_text(json.dumps(manifest, indent=1) + "\n")
    print("world_stage: %d world items | %s" % (len(rows), counts))
    print("world_stage: by kind %s" % by_kind)
    print("world_stage: scenes -> %s ; manifest -> %s" % (wdir, mp))
    for r in rows:
        if r["status"] != "GENERATED":
            print("  %s %s [%s] %s" % (r["status"], r["item"],
                                       r["dependency"] or "-", r["reason"][:96]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
