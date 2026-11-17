#!/usr/bin/env python3
"""text_plates.py — generalised text-plate generator (R-W6, seat R1-06).

Generalises the held-plate path (template/tools/prop_plates.py +
talerender/film/gen_assets.py) from hand-held props to WORLD items:
the text-bearing surfaces of prop3d builders (signpost, poster,
platformScale, mailSack, train, chickCrate in template/src/core/
props.ts) are canvas textures in the TS engine (canvasTex /
signBoard / a raw CanvasTexture). Under R-W6 the same surfaces
enter a native scene as DATA: a pre-rendered plate PNG per text
surface, generated at build time by this tool from a small JSON
spec per item. No text painter lives in the binary; the scene
format's plate law (docs/scene-format.md §8 file textures +
§14.3's "prop text enters as data, as captions do") is the only
consumption path.

Spec (one JSON file per item):
  {"format": "talerender-text-plate-spec", "version": 1,
   "item": "<prop3d id>", "kind": "prop3d",
   "source": {...provenance, ignored by the painter...},
   "dynamic": {...optional, ignored by the painter...},
   "surfaces": [ Surface, ... ]}
Surface:
  {"id": "<surface id>", "plate": "<plate name>",
   "widthPx": int, "heightPx": int, "mode": "RGB"|"RGBA",
   "origin": [x0, y0],          # plate top-left in the ITEM's local
                                # frame (metres, x right, y up from
                                # the item origin) — the
                                # talerender-plates manifest field;
                                # the scene loader does not read it
                                # (quad geometry carries placement),
                                # it exists so the same manifest
                                # shape feeds generator/driver code.
   "surface": {"widthM": m, "heightM": m, "center": [x,y,z],
               "rotationY": rad (optional), ...documentary...},
   "draw": [ Op, ... ]}         # painted in order, canvas-style
Ops (all coordinates are plate pixels, +x right, +y down, exactly
the canvas frame of the TS recipes):
  fill    {color}
  rect    {rect:[x,y,w,h], fill?, stroke?, strokeWidthPx?, radiusPx?}
  polygon {points:[[x,y],...], fill?, stroke?, strokeWidthPx?}
  circle  {center:[x,y], radiusPx, fill?, stroke?, strokeWidthPx?}
  line    {points:[[x,y],[x,y]], color, widthPx}
  arc     {center:[x,y], radiusPx, startDeg, endDeg, color, widthPx}
          (canvas arc convention: degrees from +x, toward +y)
  text    {text, fontFamily, weight, sizePx, color, at:[x,y],
           baseline:"middle"|"alphabetic", align:"center",
           fitToWidthPx?: shrink by 2px steps until the rendered
           width fits (the poster/signBoard measure loop)}
  dialTicks {center, min, max, step, bigStep, angleAtMinDeg,
           angleAtMaxDeg, outerR, innerBigR, innerSmallR, numeralR,
           color, widthBigPx, widthSmallPx, fontFamily, weight,
           sizePx}   # platformScale .set() tick+ numeral ring
  needle  {center, value, min, max, angleAtMinDeg, angleAtMaxDeg,
           lengthPx, tailPx, color, widthPx}  # round-capped line
Stroke semantics follow prop_plates.py: a canvas stroke of width w
covers path +/- w/2, so stroked rects are drawn on a bbox expanded
by w/2 with PIL outline width w; polygon/line strokes are centred
by construction (PIL line is centred on its path).

Fonts (the skill's own, template/fonts/): Inter weight 900 ->
Inter-Black.otf, Inter 800 -> Inter-ExtraBold.otf, Caladea 700 ->
Caladea-Bold.ttf — the same files gen_assets.py / prop_plates.py
typeset with. Resolution order: --font-dir, $TEXT_PLATES_FONT_DIR,
then <skill root>/template/fonts with the skill root found by the
ONE shared resolver (tools/skill_root.py: --skill flag, else
$TALL_TALE_SKILL, else $SKILL, else marker walk-up, else scaffold
stamp, else fail naming every location tried). (v7 P2: the dead
<skill>/fonts candidate and the hard-coded home-directory fallback
this used to carry are gone — see find_font_dir.)

Determinism: fixed op order, no timestamps (PIL writes no tIME
chunk), manifest plates sorted by name, JSON written with
indent=1 + trailing newline (the repo film-data spelling).
Same spec + same font files -> same bytes; the build report
records sha256 of every plate, spec and font file so a double
run is a hash comparison (see determinism-proof.txt).

Outputs (under --out):
  plates/<plate>.png        one PNG per surface
  plates-manifest.json      {"format":"talerender-plates",
                             "version":1, "source":..., "plates":
                             [{"name","file","origin"}...]}
                            — the exact shape prop_plates.py and
                            film/gen_assets.py emit, and the shape
                            scene-format.md's appendix defines for
                            assets/plates.json.
  build-report.json         per-plate size/sha256, per-text-op
                            final font size (fit-loop outcome),
                            font + spec hashes.

Usage: python3 text_plates.py SPEC.json|DIR [...] --out DIR
Requires: Pillow only (stdlib otherwise).
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SPEC_FORMAT = "talerender-text-plate-spec"
FONT_FILES = {
    ("Inter", 900): "Inter-Black.otf",
    ("Inter", 800): "Inter-ExtraBold.otf",
    ("Caladea", 700): "Caladea-Bold.ttf",
}


def die(msg):
    print("text_plates: %s" % msg, file=sys.stderr)
    sys.exit(1)


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def hx(s):
    if not (isinstance(s, str) and len(s) == 7 and s[0] == "#"):
        die("bad colour %r (want #RRGGBB)" % (s,))
    n = int(s[1:], 16)
    return ((n >> 16) & 255, (n >> 8) & 255, n & 255, 255)


class Fonts:
    def __init__(self, font_dir):
        self.dir = font_dir
        self.cache = {}
        self.used = {}  # filename -> path

    def get(self, family, weight, size_px):
        key = (family, int(weight), int(size_px))
        if key in self.cache:
            return self.cache[key]
        fname = FONT_FILES.get((family, int(weight)))
        if fname is None:
            die("no font file mapped for family=%r weight=%r "
                "(mapped: %s)" % (family, weight, sorted(FONT_FILES)))
        path = self.dir / fname
        if not path.exists():
            die("font file not found: %s" % path)
        self.used[fname] = path
        f = ImageFont.truetype(str(path), int(size_px))
        self.cache[key] = f
        return f


try:
    from skill_root import SkillRootError, resolve_skill_root
except ImportError:  # invoked in a way that lost this file's directory
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from skill_root import SkillRootError, resolve_skill_root


def find_font_dir(cli_dir, skill_flag=None):
    """Font dir: an explicit font dir (--font-dir / $TEXT_PLATES_FONT_DIR)
    names the directory itself and wins; otherwise the fonts are the
    resolved skill root's template/fonts (shared resolver, skill_root.py).
    Pre-v7 this tried Path(__file__).parents[3]/"fonts" — <skill>/fonts,
    a directory that has never existed (fonts live in template/fonts) —
    and fell back to a hard-coded home-directory path; both are deleted."""
    cands = []
    if cli_dir:
        cands.append(Path(cli_dir))
    import os
    if os.environ.get("TEXT_PLATES_FONT_DIR"):
        cands.append(Path(os.environ["TEXT_PLATES_FONT_DIR"]))
    for c in cands:
        if (c / "Inter-Black.otf").exists():
            return c
    try:
        root = resolve_skill_root(explicit=skill_flag, tool_file=__file__)
    except SkillRootError as exc:
        die("no font dir found (explicit candidates tried %s); %s; "
            "or pass --font-dir" % (cands, exc))
    font_dir = root / "template" / "fonts"
    if (font_dir / "Inter-Black.otf").exists():
        return font_dir
    die("no font dir found: resolved skill root %s has no %s; "
        "pass --font-dir" % (root, font_dir))


# ---------------------------------------------------------------------
# Ops. Each returns nothing; `text` records its final size in report.
# ---------------------------------------------------------------------

def _stroke_rect(d, rect, stroke, w):
    x, y, rw, rh = rect
    e = w / 2.0
    d.rectangle([x - e, y - e, x + rw + e, y + rh + e],
                outline=stroke, width=int(round(w)))


def op_fill(img, d, op, fonts, report):
    d.rectangle([0, 0, img.width, img.height], fill=hx(op["color"]))


def op_rect(img, d, op, fonts, report):
    x, y, w, h = [float(v) for v in op["rect"]]
    r = float(op.get("radiusPx", 0))
    if op.get("fill") is not None:
        box = [x, y, x + w, y + h]
        if r:
            d.rounded_rectangle(box, radius=r, fill=hx(op["fill"]))
        else:
            d.rectangle(box, fill=hx(op["fill"]))
    if op.get("stroke") is not None:
        sw = float(op["strokeWidthPx"])
        e = sw / 2.0
        box = [x - e, y - e, x + w + e, y + h + e]
        if r:
            d.rounded_rectangle(box, radius=r + e, outline=hx(op["stroke"]),
                                width=int(round(sw)))
        else:
            d.rectangle(box, outline=hx(op["stroke"]),
                        width=int(round(sw)))


def op_polygon(img, d, op, fonts, report):
    pts = [(float(x), float(y)) for x, y in op["points"]]
    if op.get("fill") is not None:
        d.polygon(pts, fill=hx(op["fill"]))
    if op.get("stroke") is not None:
        d.line(pts + [pts[0]], fill=hx(op["stroke"]),
               width=int(round(float(op["strokeWidthPx"]))), joint="curve")


def op_circle(img, d, op, fonts, report):
    cx, cy = [float(v) for v in op["center"]]
    r = float(op["radiusPx"])
    box = [cx - r, cy - r, cx + r, cy + r]
    if op.get("fill") is not None:
        d.ellipse(box, fill=hx(op["fill"]))
    if op.get("stroke") is not None:
        sw = float(op["strokeWidthPx"])
        e = sw / 2.0
        d.ellipse([box[0] - e, box[1] - e, box[2] + e, box[3] + e],
                  outline=hx(op["stroke"]), width=int(round(sw)))


def op_line(img, d, op, fonts, report):
    pts = [(float(x), float(y)) for x, y in op["points"]]
    col = hx(op["color"])
    w = int(round(float(op["widthPx"])))
    d.line(pts, fill=col, width=w, joint="curve")
    r = w / 2.0
    for (px, py) in (pts[0], pts[-1]):  # canvas round caps
        d.ellipse([px - r, py - r, px + r, py + r], fill=col)


def op_arc(img, d, op, fonts, report):
    cx, cy = [float(v) for v in op["center"]]
    r = float(op["radiusPx"])
    d.arc([cx - r, cy - r, cx + r, cy + r], start=float(op["startDeg"]),
          end=float(op["endDeg"]), fill=hx(op["color"]),
          width=int(round(float(op["widthPx"]))))


def op_text(img, d, op, fonts, report):
    size = int(op["sizePx"])
    fit = op.get("fitToWidthPx")
    while True:
        f = fonts.get(op["fontFamily"], op["weight"], size)
        if fit is None or d.textlength(op["text"], font=f) <= float(fit) \
                or size <= 8:
            break
        size -= 2
    anchor = "mm" if op.get("baseline", "middle") == "middle" else "ms"
    d.text((float(op["at"][0]), float(op["at"][1])), op["text"], font=f,
           fill=hx(op["color"]), anchor=anchor)
    report.append({"op": "text", "text": op["text"], "sizePx": size})


def _angle(op, v):
    lo, hi = float(op["min"]), float(op["max"])
    a0, a1 = float(op["angleAtMinDeg"]), float(op["angleAtMaxDeg"])
    return math.radians(a0 + (float(v) - lo) / (hi - lo) * (a1 - a0))


def op_dial_ticks(img, d, op, fonts, report):
    cx, cy = [float(v) for v in op["center"]]
    col = hx(op["color"])
    f = fonts.get(op["fontFamily"], op["weight"], int(op["sizePx"]))
    v = float(op["min"])
    while v <= float(op["max"]) + 1e-9:
        big = (v % float(op["bigStep"])) == 0
        a = _angle(op, v)
        r_out = float(op["outerR"])
        r_in = float(op["innerBigR"] if big else op["innerSmallR"])
        w = int(round(float(op["widthBigPx"] if big else op["widthSmallPx"])))
        d.line([(cx + math.cos(a) * r_out, cy + math.sin(a) * r_out),
                (cx + math.cos(a) * r_in, cy + math.sin(a) * r_in)],
               fill=col, width=w)
        if big:
            nr = float(op["numeralR"])
            txt = str(int(v)) if v == int(v) else str(v)
            d.text((cx + math.cos(a) * nr, cy + math.sin(a) * nr), txt,
                   font=f, fill=col, anchor="mm")
        v += float(op["step"])


def op_needle(img, d, op, fonts, report):
    cx, cy = [float(v) for v in op["center"]]
    a = _angle(op, float(op["value"]))
    col = hx(op["color"])
    w = int(round(float(op["widthPx"])))
    p0 = (cx - math.cos(a) * float(op["tailPx"]),
          cy - math.sin(a) * float(op["tailPx"]))
    p1 = (cx + math.cos(a) * float(op["lengthPx"]),
          cy + math.sin(a) * float(op["lengthPx"]))
    d.line([p0, p1], fill=col, width=w)
    r = w / 2.0
    for (px, py) in (p0, p1):
        d.ellipse([px - r, py - r, px + r, py + r], fill=col)


OPS = {"fill": op_fill, "rect": op_rect, "polygon": op_polygon,
       "circle": op_circle, "line": op_line, "arc": op_arc,
       "text": op_text, "dialTicks": op_dial_ticks, "needle": op_needle}


# ---------------------------------------------------------------------

def load_specs(paths):
    files = []
    for p in paths:
        p = Path(p)
        if p.is_dir():
            files += sorted(p.glob("*.json"))
        else:
            files.append(p)
    if not files:
        die("no spec files given")
    specs = []
    for f in files:
        try:
            spec = json.loads(f.read_text())
        except Exception as e:
            die("%s: unreadable spec: %s" % (f, e))
        if spec.get("format") != SPEC_FORMAT or spec.get("version") != 1:
            die("%s: format/version must be %r/1" % (f, SPEC_FORMAT))
        if not spec.get("item") or not isinstance(spec.get("surfaces"), list) \
                or not spec["surfaces"]:
            die("%s: spec needs 'item' and a non-empty 'surfaces' list" % f)
        specs.append((f, spec))
    return specs


def build(specs, out, fonts):
    plates_dir = out / "plates"
    plates_dir.mkdir(parents=True, exist_ok=True)
    manifest_plates = []
    report = {"format": "talerender-text-plates-report", "version": 1,
              "plates": []}
    seen = set()
    for spec_path, spec in specs:
        for surf in spec["surfaces"]:
            name = surf["plate"]
            if name in seen:
                die("duplicate plate name %r" % name)
            seen.add(name)
            for k in ("widthPx", "heightPx", "mode", "origin", "draw"):
                if k not in surf:
                    die("%s surface %s: missing %r"
                        % (spec["item"], surf.get("id"), k))
            if surf["mode"] not in ("RGB", "RGBA"):
                die("%s: mode must be RGB or RGBA" % name)
            origin = surf["origin"]
            if not (isinstance(origin, list) and len(origin) == 2):
                die("%s: origin must be [x0, y0]" % name)
            img = Image.new(surf["mode"], (int(surf["widthPx"]),
                                           int(surf["heightPx"])),
                            (0, 0, 0, 0) if surf["mode"] == "RGBA"
                            else (0, 0, 0))
            d = ImageDraw.Draw(img)
            text_report = []
            for op in surf["draw"]:
                fn = OPS.get(op.get("op"))
                if fn is None:
                    die("%s: unknown draw op %r" % (name, op.get("op")))
                fn(img, d, op, fonts, text_report)
            fname = name + ".png"
            img.save(plates_dir / fname)
            data = (plates_dir / fname).read_bytes()
            manifest_plates.append({"name": name, "file": fname,
                                    "origin": origin})
            report["plates"].append({
                "name": name, "item": spec["item"],
                "surface": surf.get("id"), "file": fname,
                "sizePx": [img.width, img.height], "mode": surf["mode"],
                "origin": origin, "sha256": sha256_bytes(data),
                "spec": str(spec_path), "textOps": text_report})
            print("%-24s %s %dx%d %s sha256 %s"
                  % (name, surf["mode"], img.width, img.height,
                     spec["item"], sha256_bytes(data)[:16]))
    manifest_plates.sort(key=lambda e: e["name"])
    manifest = {"format": "talerender-plates", "version": 1,
                "source": "props.ts canvasTex recipes via text_plates.py "
                          "(R1-06, R-W6)",
                "plates": manifest_plates}
    (out / "plates-manifest.json").write_text(
        json.dumps(manifest, indent=1) + "\n")
    report["fonts"] = {
        fname: {"path": str(p), "sha256": sha256_bytes(p.read_bytes())}
        for fname, p in sorted(fonts.used.items())}
    report["specSha256"] = {
        str(p): sha256_bytes(p.read_bytes()) for p, _ in specs}
    (out / "build-report.json").write_text(
        json.dumps(report, indent=1) + "\n")
    print("text_plates: %d plates -> %s" % (len(manifest_plates), out))
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("specs", nargs="+", help="spec JSON files or dirs")
    ap.add_argument("--out", required=True)
    ap.add_argument("--font-dir", default="")
    ap.add_argument("--skill", default=None,
                    help="explicit skill root (shared resolver step 1)")
    a = ap.parse_args(argv)
    fonts = Fonts(find_font_dir(a.font_dir, skill_flag=a.skill))
    return build(load_specs(a.specs), Path(a.out), fonts)


if __name__ == "__main__":
    sys.exit(main())
