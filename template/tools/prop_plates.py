#!/usr/bin/env python3
"""prop_plates.py — G1 held-prop plate generator (Chrome-replacement
Batch 2, Seat B2-10).

Ports the 36 held-prop PropFn recipes of template/src/core/toon.ts
(`PROPS`, the exact set castsheet.ts enumerates — castsheet defaults:
book('RULES',0) closed, cash(1), paper('NEWS'), sign('SALE'), map(''))
to transparent RGBA plate PNGs in the format the native castsheet
path consumes (CR-B1-03 §2; src/toonfull.rs `Plate`; film/gen_assets.py
precedent):

  * pixels are stage units at RES = 2 (plate pixel = 2 per unit);
  * the plate's top-left corner sits at (x0, y0) in the HAND frame —
    the frame of the point the PropFn receives (x, y) — so a plate
    pixel (px, py) is hand-frame ((px / RES) + x0, (py / RES) + y0);
  * the PropFn's own internal translate/rotate is baked into the
    plate (the native compositor translates plates to the hand
    point only — toonfull.rs composite_plate — and every PropFn
    here either ignores its `angle` argument or rotates by a fixed
    authored amount, exactly as film/gen_assets.py established for
    paper/book/coconut);
  * canvas semantics are transcribed op by op: INK #1F1C33, centred
    strokes (a canvas stroke of width w covers path ± w/2 — PIL
    outlines grow inward, so outline shapes are drawn on a bbox
    expanded by w/2 with width w, which lands the ring exactly on
    path ± w/2), fillText with the skill's own Inter-Black.otf
    (canvas '900 …px Inter'; alphabetic baseline unless the recipe
    sets textBaseline='middle').

Outputs (all under the chosen --out dir):
  plates/<id>.png          one plate per prop (tight-cropped)
  plates-manifest.json     talerender-plates manifest (film format)
  plate_origins.json       {id: [x0, y0]} for the castsheet path
  PLATE_ORIGINS_B2_10.py   drop-in PLATE_ORIGINS entries for
                           castsheet_native.py (lead wiring)
  audit.json               the recipe-level audit (below)

Audit (`--audit`, run by default after generation): for every prop,
hand-derived expectations from the TS recipe — the alpha bounding
box in hand-frame units (geometry extremes incl. stroke half-widths)
and colour probes at hand-frame points safely inside authored fills
(plus alpha==0 probes where the recipe leaves a hole) and, for the
four text-bearing defaults, ink-pixel counts of the authored colour
inside the authored text region. A prop is PORTED-PROVEN only when
every check passes and the recipe carries no approximation flag;
otherwise PORTED-UNVERIFIED (flagged reason) or NOT-PORTED.
Rendered comparison against Chrome is NOT claimed: this VM has no
Vulkan ICD; the audit is recipe-level (numbers), and pixel A/B
rides the PC/CI session (see CR-B2-10-PLATES.md).

Usage: python3 prop_plates.py [--out DIR] [--audit-only] [--skill DIR]
Requires: Pillow, numpy (audit winding fill), and the skill's
template/fonts/Inter-Black.otf (skill root via tools/skill_root.py).
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

try:
    from skill_root import SkillRootError, resolve_skill_root
except ImportError:  # invoked in a way that lost this file's directory
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from skill_root import SkillRootError, resolve_skill_root

RES = 2.0
INK_HEX = "#1F1C33"
# The font is the resolved skill root's template/fonts/Inter-Black.otf,
# found through the ONE shared resolver (tools/skill_root.py) — v7 P2
# deleted the hard-coded home-directory FONT_CANDIDATES list this tool
# used to carry. _SKILL_FLAG is main()'s --skill value (resolver step 1).
_SKILL_FLAG = None
_FONT_PATH = None


def _font_path():
    global _FONT_PATH
    if _FONT_PATH is None:
        root = resolve_skill_root(explicit=_SKILL_FLAG, tool_file=__file__)
        _FONT_PATH = root / "template" / "fonts" / "Inter-Black.otf"
    return _FONT_PATH
CANVAS_UNITS = 720.0  # working canvas, hand at centre; every recipe's
# authored reach (<= 253 units: sign board top) fits with margin.


def hx(s, a=255):
    n = int(s[1:], 16)
    return ((n >> 16) & 255, (n >> 8) & 255, n & 255, a)


INK = hx(INK_HEX)


def _font(size_units):
    try:
        p = _font_path()
    except SkillRootError as exc:
        raise FileNotFoundError(
            "Inter-Black.otf: could not resolve the skill root — %s" % exc)
    if p.exists():
        return ImageFont.truetype(str(p), int(round(size_units * RES)))
    raise FileNotFoundError("Inter-Black.otf not found at %s" % p)


def quad(p0, p1, p2, n=24):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1]
        pts.append((x, y))
    return pts


def cubic(p0, p1, p2, p3, n=28):
    pts = []
    for i in range(n + 1):
        t = i / n
        x = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] \
            + 3 * (1 - t) * t ** 2 * p2[0] + t ** 3 * p3[0]
        y = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] \
            + 3 * (1 - t) * t ** 2 * p2[1] + t ** 3 * p3[1]
        pts.append((x, y))
    return pts


def arc_pts(cx, cy, r, a0, a1, step_deg=2.0):
    steps = max(4, int(abs(math.degrees(a1 - a0)) / step_deg) + 1)
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / steps),
             cy + r * math.sin(a0 + (a1 - a0) * i / steps))
            for i in range(steps + 1)]


class Surf:
    """An RGBA surface whose coordinate system is the hand frame
    (units, +x right, +y down, origin at `origin` units from the
    top-left). Every primitive is drawn on its own layer and
    alpha-composited, so semi-transparent fills blend source-over
    exactly as canvas does."""

    def __init__(self, units=CANVAS_UNITS):
        self.units = units
        self.px = int(round(units * RES))
        self.origin = units / 2.0
        self.img = Image.new("RGBA", (self.px, self.px), (0, 0, 0, 0))

    # coordinate helpers -------------------------------------------------
    def X(self, u):
        return (u + self.origin) * RES

    def _layer(self):
        lay = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        return lay, ImageDraw.Draw(lay)

    def _put(self, lay):
        self.img.alpha_composite(lay)

    # primitives ---------------------------------------------------------
    def _shape(self, kind, x, y, w, h, r=0.0, fill=None, stroke=None, lw=0.0):
        """rect / roundRect / ellipse (bbox form) with canvas stroke
        placement: fill to the path edge, stroke ring on path ± lw/2."""
        if fill is not None:
            lay, d = self._layer()
            box = [self.X(x), self.X(y), self.X(x + w), self.X(y + h)]
            if kind == "ellipse":
                d.ellipse(box, fill=fill)
            elif kind == "round":
                d.rounded_rectangle(box, radius=r * RES, fill=fill)
            else:
                d.rectangle(box, fill=fill)
            self._put(lay)
        if stroke is not None and lw > 0:
            lay, d = self._layer()
            e = lw / 2.0
            box = [self.X(x - e), self.X(y - e), self.X(x + w + e), self.X(y + h + e)]
            if kind == "ellipse":
                d.ellipse(box, outline=stroke, width=int(round(lw * RES)))
            elif kind == "round":
                d.rounded_rectangle(box, radius=(r + e) * RES,
                                    outline=stroke, width=int(round(lw * RES)))
            else:
                d.rectangle(box, outline=stroke, width=int(round(lw * RES)))
            self._put(lay)

    def rect(self, x, y, w, h, fill=None, stroke=None, lw=0.0):
        self._shape("rect", x, y, w, h, 0.0, fill, stroke, lw)

    def roundrect(self, x, y, w, h, r, fill=None, stroke=None, lw=0.0):
        self._shape("round", x, y, w, h, r, fill, stroke, lw)

    def ellipse(self, cx, cy, rx, ry, rot=0.0, fill=None, stroke=None, lw=0.0):
        if rot == 0.0:
            self._shape("ellipse", cx - rx, cy - ry, 2 * rx, 2 * ry,
                        0.0, fill, stroke, lw)
            return
        # rotated: draw axis-aligned on a centred sub-layer, rotate
        # (PIL rotate is counter-clockwise on screen; canvas rotate(a)
        # is clockwise on screen -> rotate by -a, as gen_assets.py).
        pad = lw + 3.0
        wu, hu = 2 * (rx + pad), 2 * (ry + pad)
        sub = Surf.__new__(Surf)
        sub.units = max(wu, hu)
        sub.px = int(round(sub.units * RES))
        sub.origin = sub.units / 2.0
        sub.img = Image.new("RGBA", (sub.px, sub.px), (0, 0, 0, 0))
        # draw directly in sub pixel space
        lay, d = sub._layer()
        ccx, ccy = sub.px / 2.0, sub.px / 2.0
        if fill is not None:
            d.ellipse([ccx - rx * RES, ccy - ry * RES, ccx + rx * RES, ccy + ry * RES],
                      fill=fill)
        sub._put(lay)
        if stroke is not None and lw > 0:
            lay, d = sub._layer()
            e = lw / 2.0 * RES
            d.ellipse([ccx - rx * RES - e, ccy - ry * RES - e,
                       ccx + rx * RES + e, ccy + ry * RES + e],
                      outline=stroke, width=int(round(lw * RES)))
            sub._put(lay)
        rot_img = sub.img.rotate(-math.degrees(rot), resample=Image.BILINEAR,
                                 expand=False)
        lay = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        dx = int(round(self.X(cx) - sub.px / 2.0))
        dy = int(round(self.X(cy) - sub.px / 2.0))
        lay.alpha_composite(rot_img, (dx, dy))
        # alpha_composite with dest on a fresh layer pastes exactly;
        # the layer itself is transparent elsewhere.
        self._put(lay)

    def polygon(self, pts, fill=None, stroke=None, lw=0.0):
        if fill is not None:
            lay, d = self._layer()
            d.polygon([(self.X(px), self.X(py)) for px, py in pts], fill=fill)
            self._put(lay)
        if stroke is not None and lw > 0:
            self.polyline(pts + [pts[0]], stroke, lw)

    def polyline(self, pts, col, lw):
        lay, d = self._layer()
        d.line([(self.X(px), self.X(py)) for px, py in pts],
               fill=col, width=int(round(lw * RES)), joint="curve")
        # canvas lineCap is 'round' in drawToon (g.lineCap set at
        # entry): each open end extends lw/2 as a disc.
        r = lw / 2.0 * RES
        for px, py in (pts[0], pts[-1]):
            cx, cy = self.X(px), self.X(py)
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
        self._put(lay)

    def line(self, p0, p1, col, lw):
        self.polyline([p0, p1], col, lw)

    def arc_stroke(self, cx, cy, r, a0, a1, col, lw):
        self.polyline(arc_pts(cx, cy, r, a0, a1), col, lw)

    def pieslice(self, cx, cy, r, a0, a1, fill):
        # canvas arc angles: radians from +x, sweeping toward +y
        # (clockwise on screen); PIL pieslice: degrees, same sense.
        # Work in degrees and split at every 360 boundary: PIL
        # pieslice with end > 360 paints (almost) a full disc
        # instead of the wrapped span (found by the ball audit).
        d0, d1 = math.degrees(a0), math.degrees(a1)
        while d0 < 0:
            d0 += 360.0
            d1 += 360.0
        spans = []
        cur = d0
        while cur < d1 - 1e-9:
            nxt = min(d1, (math.floor(cur / 360.0) + 1) * 360.0)
            spans.append((cur % 360.0, nxt % 360.0 if nxt % 360.0 != 0 else 360.0))
            cur = nxt
        lay, d = self._layer()
        box = [self.X(cx - r), self.X(cy - r), self.X(cx + r), self.X(cy + r)]
        for s0, s1 in spans:
            d.pieslice(box, start=s0, end=s1, fill=fill)
        self._put(lay)

    def text(self, txt, x, y, size, col, baseline="alphabetic"):
        """canvas fillText, textAlign center. PIL anchor 'ms' =
        centred on the alphabetic baseline (canvas default);
        'mm' = centred on the middle (textBaseline='middle')."""
        lay, d = self._layer()
        anchor = "ms" if baseline == "alphabetic" else "mm"
        d.text((self.X(x), self.X(y)), txt, font=_font(size), fill=col,
               anchor=anchor)
        self._put(lay)

    def dashed_polyline(self, pts, dash, gap, col, lw):
        """canvas setLineDash along a flattened curve, by arc length."""
        segs, total = [], 0.0
        for a, b in zip(pts, pts[1:]):
            ln = math.hypot(b[0] - a[0], b[1] - a[1])
            segs.append((a, b, ln))
            total += ln
        on, pos, acc = True, 0.0, 0.0
        run = []
        for a, b, ln in segs:
            done = 0.0
            while done < ln - 1e-9:
                period = dash if on else gap
                step = min(period - acc, ln - done)
                t0, t1 = done / ln, (done + step) / ln
                p0 = (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0)
                p1 = (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
                if on:
                    run.append((p0, p1))
                done += step
                acc += step
                if acc >= period - 1e-9:
                    on, acc = not on, 0.0
        for p0, p1 in run:
            self.line(p0, p1, col, lw)

    def fill_winding(self, pts, col):
        """Fill a self-intersecting polygon by the NON-ZERO winding
        rule (canvas default) — the medal star is a pentagram path,
        whose centre PIL's polygon fill would leave unfilled."""
        import numpy as np
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        x0, x1 = math.floor(min(xs)) - 1, math.ceil(max(xs)) + 1
        y0, y1 = math.floor(min(ys)) - 1, math.ceil(max(ys)) + 1
        gx, gy = np.meshgrid(
            np.arange(x0, x1, 1.0 / RES) + 0.5 / RES,
            np.arange(y0, y1, 1.0 / RES) + 0.5 / RES)
        wind = np.zeros(gx.shape, dtype=np.int32)
        n = len(pts)
        for i in range(n):
            ax, ay = pts[i]
            bx, by = pts[(i + 1) % n]
            # winding contribution of edge a->b for points (gx, gy)
            cross = (bx - ax) * (gy - ay) - (gx - ax) * (by - ay)
            up = (ay <= gy) & (by > gy) & (cross > 0)
            dn = (ay > gy) & (by <= gy) & (cross < 0)
            wind += up.astype(np.int32) - dn.astype(np.int32)
        mask = Image.new("L", (int((x1 - x0) * RES), int((y1 - y0) * RES)), 0)
        marr = np.where(wind != 0, 255, 0).astype("uint8")
        mask = Image.fromarray(marr, "L")
        lay = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        solid = Image.new("RGBA", mask.size, col)
        lay.paste(solid, (int(round(self.X(x0))), int(round(self.X(y0)))), mask)
        self._put(lay)

    # groups ---------------------------------------------------------------
    def group(self, dx, dy, angle, units=360.0):
        """A sub-surface for a PropFn translate/rotate block. Draw in
        LOCAL coordinates on the returned Surf, then absorb() it."""
        sub = Surf(units)
        sub._dest = (dx, dy, angle)
        return sub

    def absorb(self, sub):
        dx, dy, angle = sub._dest
        img = sub.img
        if angle:
            img = img.rotate(-math.degrees(angle), resample=Image.BILINEAR,
                             expand=False)
        lay = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        ox = int(round(self.X(dx) - img.width / 2.0))
        oy = int(round(self.X(dy) - img.height / 2.0))
        tmp = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        tmp.paste(img, (ox, oy))
        # paste onto a full-size transparent canvas then composite:
        # exact where the plate is empty (everywhere the group lands
        # first), source-over elsewhere.
        self.img.alpha_composite(tmp)

    def crop(self, pad_px=4):
        bbox = self.img.getbbox()
        if bbox is None:
            raise ValueError("empty plate")
        x0 = max(0, bbox[0] - pad_px)
        y0 = max(0, bbox[1] - pad_px)
        x1 = min(self.px, bbox[2] + pad_px)
        y1 = min(self.px, bbox[3] + pad_px)
        img = self.img.crop((x0, y0, x1, y1))
        ox = x0 / RES - self.origin
        oy = y0 / RES - self.origin
        return img, ox, oy


# ===========================================================================
# The 36 PropFn recipes, transcribed op by op from
# template/src/core/toon.ts PROPS (line refs to the v6 skill source).
# Coordinates are hand-frame (the PropFn's (x, y) is (0, 0) here).
# ===========================================================================

def r_parcels(s):
    # toon.ts parcels: 3 stacked boxes, tape strip, red stamp.
    boxes = [(0, 0, 150, 90), (10, -88, 120, 80), (-6, -160, 96, 64)]
    cols = ["#C8935A", "#B9844E", "#D3A26A"]
    for i, (dx, dy, w, h) in enumerate(boxes):
        s.rect(-w / 2 + dx - 40, -h + dy, w, h, fill=hx(cols[i]), stroke=INK, lw=6)
        s.rect(dx - 46, -h + dy, 12, h, fill=hx("#E9D7A5"))
        s.rect(dx + w / 2 - 70, -h + dy + 10, 18, 22, fill=hx("#D8343F"))


def r_book(s):
    # book('RULES', 0) closed: translate(0,-70); roundRect(-80,-100,
    # 160,200,8) #8A2E2E; title 900 30px #E2B33C at (0,-20); rule.
    sub = s.group(0, -70, 0.0)
    sub.roundrect(-80, -100, 160, 200, 8, fill=hx("#8A2E2E"), stroke=INK, lw=6)
    sub.text("RULES", 0, -20, 30, hx("#E2B33C"))
    sub.rect(-50, 10, 100, 6, fill=hx("#E2B33C"))
    s.absorb(sub)


def r_ticket(s):
    # translate(10,-40) rotate(-0.2); roundRect(-70,-40,140,80,6).
    sub = s.group(10, -40, -0.2)
    sub.roundrect(-70, -40, 140, 80, 6, fill=hx("#F2D37A"), stroke=INK, lw=5)
    sub.text("TICKET", 0, -4, 24, INK)
    sub.text("$$$", 0, 30, 30, hx("#B5372E"))
    s.absorb(sub)


def r_purse(s):
    s.ellipse(0, -30, 44, 34, fill=hx("#7A5236"), stroke=INK, lw=5)
    s.line((-30, -56), (30, -56), hx("#C9A13B"), 5)
    s.ellipse(30, -6, 4, 4, fill=hx("#C9C2B5"))


def r_letters(s):
    for i in range(3):
        sub = s.group(-10 + i * 10, -40 - i * 8, -0.3 + i * 0.2)
        sub.rect(-50, -30, 100, 60,
                 fill=hx("#F2E6CF" if i == 1 else "#FFFDF4"), stroke=INK, lw=4)
        sub.polyline([(-50, -30), (0, 6), (50, -30)], INK, 4)
        sub.rect(28, -24, 14, 16, fill=hx("#D8343F"))
        s.absorb(sub)


def r_rubberStamp(s):
    s.roundrect(-14, -90, 28, 60, 8, fill=hx("#7A5236"), stroke=INK, lw=5)
    s.roundrect(-40, -34, 80, 28, 4, fill=hx("#B5372E"), stroke=INK, lw=5)
    s.ellipse(0, -100, 20, 20, fill=hx("#7A5236"), stroke=INK, lw=5)


def r_stamp(s):
    sub = s.group(0, -40, 0.0)
    sub.rect(-24, -30, 48, 60, fill=hx("#FFFDF4"), stroke=INK, lw=4)
    sub.rect(-16, -22, 32, 36, fill=hx("#D8343F"))
    s.absorb(sub)


def _bill(sub, rot):
    # shared bill() helper: translate/rotate; roundRect(-10,-26,
    # 100,52,6) #9ED39A; inner stroke roundRect(-2,-18,84,36,4)
    # #4F8F55 lw3; centre disc r11 #4F8F55.
    g = sub.group(0, 0, rot)
    g.roundrect(-10, -26, 100, 52, 6, fill=hx("#9ED39A"), stroke=INK, lw=5)
    g.roundrect(-2, -18, 84, 36, 4, stroke=hx("#4F8F55"), lw=3)
    g.ellipse(40, 0, 11, 11, fill=hx("#4F8F55"))
    sub.absorb(g)


def r_cash(s):
    # cash(1): one bill at (-30,-34), rot +0.06.
    sub = s.group(-30, -34, 0.0)
    _bill(sub, 0.06)
    s.absorb(sub)


def r_bill(s):
    sub = s.group(-10, -50, 0.0)
    _bill(sub, -0.5)
    s.absorb(sub)


def r_stack(s):
    for i in range(5):
        s.roundrect(-60, -40 - i * 16, 120, 18, 4,
                    fill=hx("#7FBF7A" if i % 2 else "#8FD08A"), stroke=INK, lw=5)
    s.rect(-12, -120, 24, 82, fill=hx("#E9D7A5"), stroke=INK, lw=5)


def r_paper(s):
    # paper('NEWS'): translate(0,-70) rotate(-0.08); rect(-70,-90,
    # 140,180) #F2EDE0; headline 900 30px at (0,-50); 6 grey lines.
    sub = s.group(0, -70, -0.08)
    sub.rect(-70, -90, 140, 180, fill=hx("#F2EDE0"), stroke=INK, lw=5)
    sub.text("NEWS", 0, -50, 30, INK)
    for i in range(6):
        sub.rect(-56, -26 + i * 18, 60 if i == 2 else 112, 7, fill=hx("#9B958A"))
    s.absorb(sub)


def r_mirror(s):
    s.line((0, 0), (0, -60), hx("#B8862F"), 12)
    s.ellipse(0, -110, 54, 54, fill=hx("#E6B850"), stroke=INK, lw=6)
    s.ellipse(0, -110, 40, 40, fill=hx("#BFE6F5"))
    s.ellipse(-14, -124, 9, 18, rot=0.6, fill=hx("#FFFFFF", 204))


def r_cup(s):
    # roundRect(-30,-70,60,70,[4,4,14,14]): per-corner radii — drawn
    # as an arc-flattened path so the radii are EXACT (PIL's
    # rounded_rectangle takes one radius).
    pts = []
    pts += [(x, -70) for x in (-26,)]                     # top-left start
    pts += [(-26 + t * (52), -70) for t in (1.0,)]         # to top-right arc
    pts += arc_pts(26, -66, 4, -math.pi / 2, 0, 15)       # TR r4
    pts += [(30, -14)]                                    # right edge
    pts += arc_pts(16, -14, 14, 0, math.pi / 2, 6)        # BR r14
    pts += [(-16, 0)]                                     # bottom edge
    pts += arc_pts(-16, -14, 14, math.pi / 2, math.pi, 6)  # BL r14
    pts += [(-30, -66)]                                   # left edge
    pts += arc_pts(-26, -66, 4, math.pi, math.pi * 1.5, 15)  # TL r4
    s.polygon(pts, fill=hx("#F4EFE4"), stroke=INK, lw=6)
    s.arc_stroke(34, -36, 16, -1.4, 1.4, INK, 6)
    s.rect(-24, -64, 48, 10, fill=hx("#7A4A2A"))


def r_key(s):
    s.ellipse(0, -60, 22, 22, fill=hx("#E6B850"), stroke=INK, lw=5)
    s.rect(-5, -40, 10, 50, fill=hx("#E6B850"), stroke=INK, lw=5)


def r_sign(s):
    # sign('SALE'): pole fillRect(-6,-150,12,160) + stroke; board
    # roundRect(-100,-250,200,110,10); text 900 44px, baseline middle.
    s.rect(-6, -150, 12, 160, fill=hx("#9A6A43"), stroke=INK, lw=6)
    s.roundrect(-100, -250, 200, 110, 10, fill=hx("#F2EDE0"), stroke=INK, lw=6)
    s.text("SALE", 0, -194, 44, INK, baseline="middle")


def r_axe(s):
    s.roundrect(-8, -135, 16, 150, 7, fill=hx("#9A6A43"), stroke=INK, lw=6)
    pts = [(4, -138), (18, -95), (2, -88)]
    pts += quad((2, -88), (-30, -104), (-45, -150))
    pts += quad((-45, -150), (-22, -140), (4, -138))
    s.polygon(pts, fill=hx("#C9CDD4"), stroke=INK, lw=6)
    s.rect(-4, -140, 12, 46, fill=hx("#8A8D91"))


def r_hammer(s):
    s.roundrect(-7, -100, 14, 120, 6, fill=hx("#9A6A43"), stroke=INK, lw=6)
    s.roundrect(-52, -128, 104, 32, 6, fill=hx("#B9BEC7"), stroke=INK, lw=6)
    s.rect(-52, -118, 14, 12, fill=hx("#8A8D91"))
    s.rect(38, -118, 14, 12, fill=hx("#8A8D91"))


def r_wrench(s):
    s.roundrect(-9, -95, 18, 113, 8, fill=hx("#B9BEC7"), stroke=INK, lw=6)
    s.ellipse(0, -104, 19, 19, fill=hx("#B9BEC7"), stroke=INK, lw=6)
    # the notch is an OPAQUE white fill in the source (it erases the
    # jaw's top-right) — transcribed as authored.
    s.polygon([(0, -104), (20, -122), (22, -96)], fill=hx("#FFFFFF"))


def r_shovel(s):
    s.rect(-7, -140, 14, 200, fill=hx("#9A6A43"), stroke=INK, lw=6)
    s.roundrect(-20, -168, 40, 34, 10, stroke=INK, lw=7)
    pts = [(-13, 52), (13, 52), (26, 128)]
    pts += quad((26, 128), (24, 168), (0, 186))
    pts += quad((0, 186), (-24, 168), (-26, 128))
    s.polygon(pts, fill=hx("#8A8D91"), stroke=INK, lw=6)


def r_apple(s):
    s.ellipse(0, -26, 24, 24, fill=hx("#D8343F"), stroke=INK, lw=6)
    s.polyline(quad((0, -44), (4, -54), (8, -56)), hx("#6B4A3A"), 5)
    s.ellipse(14, -50, 11, 6, rot=-0.5, fill=hx("#5DA83E"), stroke=INK, lw=4)
    s.ellipse(-9, -34, 6, 10, rot=0.4, fill=hx("#FFFFFF", 140))


def r_bottle(s):
    s.roundrect(-17, -80, 34, 80, 8, fill=hx("#3E7C59"), stroke=INK, lw=6)
    pts = [(-17, -80)]
    pts += quad((-17, -80), (-8, -92), (-7, -100))
    pts += [(7, -100)]
    pts += quad((7, -100), (8, -92), (17, -80))
    s.polygon(pts, fill=hx("#3E7C59"))
    s.rect(-7, -104, 14, 8, fill=hx("#3E7C59"))
    s.rect(-9, -112, 18, 9, fill=hx("#C9A13B"), stroke=INK, lw=6)
    s.rect(-12, -62, 24, 30, fill=hx("#F2E6CF"))


def r_sandwich(s):
    s.polygon([(-40, -40), (40, -40), (0, 6)], fill=hx("#EFBE7D"), stroke=INK, lw=6)
    pts = [(-30, -26)]
    for i in range(4):
        pts += quad(pts[-1], (-22 + i * 16, -34), (-14 + i * 16, -26))[1:]
    s.polyline(pts, hx("#5DA83E"), 5)
    s.ellipse(-8, -18, 7, 7, fill=hx("#D8343F"))
    s.polygon([(-24, -12), (16, -12), (-4, 2)], fill=hx("#F6C945"))


def r_fish(s):
    sub = s.group(22, -38, -0.6)
    sub.ellipse(0, 0, 55, 24, fill=hx("#E8873A"), stroke=INK, lw=6)
    sub.polygon([(-50, 0), (-78, -20), (-78, 20)], fill=hx("#E8873A"), stroke=INK, lw=6)
    sub.ellipse(34, -6, 8, 8, fill=hx("#FFFFFF"), stroke=INK, lw=6)
    sub.ellipse(36, -6, 4, 4, fill=INK)
    for dx in (-16, 0, 16):
        sub.arc_stroke(dx, 0, 12, -0.9, 0.9, hx("#C25E1E"), 4)
    s.absorb(sub)


def r_flower(s):
    s.polyline(quad((0, 10), (-4, -30), (0, -70)), hx("#3E7C43"), 6)
    s.ellipse(-13, -38, 12, 6, rot=-0.6, fill=hx("#5DA83E"), stroke=INK, lw=4)
    for i in range(6):
        a = i / 6 * math.pi * 2
        s.ellipse(math.cos(a) * 15, -86 + math.sin(a) * 15, 12, 12,
                  fill=hx("#F29BB5"), stroke=INK, lw=4)
    s.ellipse(0, -86, 10, 10, fill=hx("#F6C945"), stroke=INK, lw=4)


def r_egg(s):
    s.ellipse(0, -28, 21, 27, fill=hx("#F7F1E3"), stroke=INK, lw=6)
    s.polyline([(-20, -30), (-8, -22), (2, -31), (12, -23), (20, -29)],
               hx("#C9BFA8"), 4)


def r_feather(s):
    sub = s.group(0, 0, 0.3)
    pts = [(0, 10)]
    pts += cubic((0, 10), (-24, -20), (-20, -70), (6, -104))[1:]
    pts += cubic((6, -104), (26, -66), (22, -18), (0, 10))[1:]
    sub.polygon(pts, fill=hx("#BFD9EA"), stroke=INK, lw=5)
    sub.polyline(quad((0, 10), (2, -50), (6, -102)), hx("#7FA3BC"), 3)
    s.absorb(sub)


def r_ball(s):
    s.ellipse(0, -36, 34, 34, fill=hx("#F4EFE4"), stroke=INK, lw=6)
    s.pieslice(0, -36, 34, 0.9, 2.2, hx("#D8343F"))
    s.pieslice(0, -36, 34, 3.6, 4.9, hx("#D8343F"))
    s.pieslice(0, -36, 34, 5.6, 6.9, hx("#3C6FB6"))


def r_trophy(s):
    pts = [(-30, -95), (30, -95)]
    pts += quad((30, -95), (28, -48), (8, -40))
    pts += [(-8, -40)]
    pts += quad((-8, -40), (-28, -48), (-30, -95))
    s.polygon(pts, fill=hx("#E6B850"), stroke=INK, lw=6)
    s.arc_stroke(-32, -72, 13, math.pi * 0.5, math.pi * 1.6, INK, 6)
    s.arc_stroke(32, -72, 13, -math.pi * 0.6, math.pi * 0.5, INK, 6)
    s.rect(-6, -40, 12, 20, fill=hx("#E6B850"), stroke=INK, lw=6)
    s.rect(-22, -20, 44, 14, fill=hx("#E6B850"), stroke=INK, lw=6)
    s.ellipse(0, -72, 9, 9, fill=hx("#FFF3C4"))


def r_phone(s):
    s.roundrect(-21, -78, 42, 76, 8, fill=hx("#2A2A33"), stroke=INK, lw=6)
    s.rect(-15, -64, 30, 48, fill=hx("#BFE6F5"))
    s.ellipse(0, -70, 3, 3, fill=hx("#8A8D91"))
    s.ellipse(0, -9, 4, 4, fill=hx("#F4EFE4"))


def r_camera(s):
    s.roundrect(-46, -78, 92, 72, 8, fill=hx("#4A4A52"), stroke=INK, lw=6)
    s.rect(-14, -92, 24, 14, fill=hx("#6E6A6A"), stroke=INK, lw=6)
    s.ellipse(0, -42, 20, 20, fill=hx("#B9BEC7"), stroke=INK, lw=6)
    s.ellipse(0, -42, 12, 12, fill=hx("#2B4A70"))
    s.ellipse(-4, -46, 4, 4, fill=hx("#FFFFFF", 179))
    s.ellipse(36, -68, 5, 5, fill=hx("#D8343F"))


def r_radio(s):
    s.line((26, -90), (64, -140), INK, 6)
    s.ellipse(64, -140, 5, 5, fill=hx("#D8343F"), stroke=INK, lw=6)
    s.roundrect(-52, -96, 82, 100, 8, fill=hx("#7A5236"), stroke=INK, lw=6)
    for r in range(3):
        for c in range(3):
            s.ellipse(-34 + c * 13, -62 + r * 15, 4, 4, fill=hx("#3A2A22"))
    s.ellipse(8, -52, 13, 13, fill=hx("#F2D37A"), stroke=INK, lw=6)
    s.rect(-44, -88, 66, 14, fill=hx("#F4EFE4"))


def r_umbrella(s):
    s.line((0, -100), (0, 4), INK, 6)
    s.arc_stroke(8, 6, 8, 0, math.pi, INK, 6)
    pts = [(-100, -56)]
    pts += quad((-100, -56), (0, -128), (100, -56))
    pts += quad((100, -56), (66, -42), (33, -56))
    pts += quad((33, -56), (0, -42), (-33, -56))
    pts += quad((-33, -56), (-66, -42), (-100, -56))
    s.polygon(pts, fill=hx("#3C6FB6"), stroke=INK, lw=6)
    s.rect(-3, -116, 6, 14, fill=hx("#2A2A33"))


def r_lantern(s):
    s.arc_stroke(0, -96, 16, math.pi, 2 * math.pi, INK, 6)
    s.rect(-20, -96, 40, 12, fill=hx("#3A3A3F"), stroke=INK, lw=6)
    s.roundrect(-22, -84, 44, 60, 6, fill=hx("#FFDF8A"), stroke=INK, lw=6)
    s.ellipse(0, -52, 8, 13, fill=hx("#FFB84D"))
    s.rect(-24, -24, 48, 12, fill=hx("#3A3A3F"), stroke=INK, lw=6)


def r_map(s):
    # map(''): translate(0,-58) rotate(-0.05); sheet, fold lines,
    # dashed route (dash [8,6], lw4), red X.
    sub = s.group(0, -58, -0.05)
    sub.rect(-75, -55, 150, 110, fill=hx("#F2E6CF"), stroke=INK, lw=5)
    sub.line((-25, -55), (-25, 55), hx("#C9BFA8"), 3)
    sub.line((25, -55), (25, 55), hx("#C9BFA8"), 3)
    sub.dashed_polyline(quad((-58, 34), (-10, -6), (30, -18)), 8, 6,
                        hx("#D8343F"), 4)
    sub.line((38, -34), (56, -16), hx("#D8343F"), 6)
    sub.line((56, -34), (38, -16), hx("#D8343F"), 6)
    s.absorb(sub)


def r_rope(s):
    for cy in (-16, -34, -52):
        s.ellipse(0, cy, 40, 15, stroke=hx("#9A6A43"), lw=9)
    for cy in (-16, -34, -52):
        s.ellipse(0, cy, 40, 15, stroke=INK, lw=3)
    s.polyline(quad((34, -20), (48, 6), (30, 26)), hx("#9A6A43"), 8)


def r_medal(s):
    s.polygon([(-4, 0), (-18, 36), (-6, 40), (0, 10)], fill=hx("#3C6FB6"),
              stroke=INK, lw=5)
    s.polygon([(4, 0), (0, 10), (6, 40), (18, 36)], fill=hx("#D8343F"),
              stroke=INK, lw=5)
    s.ellipse(0, 58, 23, 23, fill=hx("#E6B850"), stroke=INK, lw=5)
    star = []
    for i in range(5):
        a = -math.pi / 2 + i * (math.pi * 4 / 5)
        star.append((math.cos(a) * 12, 58 + math.sin(a) * 12))
    s.fill_winding(star, hx("#FFF3C4"))


RECIPES = {
    "parcels": r_parcels, "book": r_book, "ticket": r_ticket,
    "purse": r_purse, "letters": r_letters, "rubberStamp": r_rubberStamp,
    "stamp": r_stamp, "cash": r_cash, "bill": r_bill, "stack": r_stack,
    "paper": r_paper, "mirror": r_mirror, "cup": r_cup, "key": r_key,
    "sign": r_sign, "axe": r_axe, "hammer": r_hammer, "wrench": r_wrench,
    "shovel": r_shovel, "apple": r_apple, "bottle": r_bottle,
    "sandwich": r_sandwich, "fish": r_fish, "flower": r_flower,
    "egg": r_egg, "feather": r_feather, "ball": r_ball, "trophy": r_trophy,
    "phone": r_phone, "camera": r_camera, "radio": r_radio,
    "umbrella": r_umbrella, "lantern": r_lantern, "map": r_map,
    "rope": r_rope, "medal": r_medal,
}
# castsheet enumeration order (castsheet_native.py PROP_IDS).
PROP_ORDER = ["parcels", "book", "ticket", "purse", "letters", "rubberStamp",
              "stamp", "cash", "bill", "stack", "paper", "mirror", "cup",
              "key", "sign", "axe", "hammer", "wrench", "shovel", "apple",
              "bottle", "sandwich", "fish", "flower", "egg", "feather",
              "ball", "trophy", "phone", "camera", "radio", "umbrella",
              "lantern", "map", "rope", "medal"]
# Recipes carrying a known, named approximation ("" = none). Anything
# listed here can be at most PORTED-UNVERIFIED.
APPROX_FLAGS = {}


# ===========================================================================
# AUDIT — expectations derived BY HAND from the TS recipes (geometry
# extremes incl. stroke half-widths; probe points inside authored
# fills). bbox = (x0, y0, x1, y1) hand-frame units, tol in units.
# probes: (x, y, '#RRGGBB') or (x, y, None) for authored transparency.
# text: (region (x0,y0,x1,y1), '#RRGGBB', min matching pixels).
# ===========================================================================
AUDIT = {
    "parcels": {"bbox": (-118, -227, 38, 3), "tol": 4, "probes": [
        (-80, -45, "#C8935A"), (14, -69, "#D8343F"), (-80, -192, "#D3A26A"),
        (-40, -45, "#E9D7A5")]},
    "book": {"bbox": (-83, -173, 83, 33), "tol": 4, "probes": [
        (-40, -140, "#8A2E2E"), (0, -57, "#E2B33C")],
        "text": ((-55, -115, 55, -88), "#E2B33C", 60)},
    "ticket": {"bbox": (-69, -96, 89, 16), "tol": 5, "probes": [
        (-40, 3, "#F2D37A")],
        "text": ((-35, -75, 55, -35), "#1F1C33", 40)},
    "purse": {"bbox": (-47, -67, 47, 7), "tol": 3, "probes": [
        (0, -30, "#7A5236"), (0, -56, "#C9A13B"), (30, -6, "#C9C2B5")]},
    "letters": {"bbox": (-69, -93, 66, 6), "tol": 4, "probes": [
        (-55, -25, "#FFFDF4"), (46, -68, "#D8343F")]},
    "rubberStamp": {"bbox": (-43, -123, 43, -3), "tol": 3, "probes": [
        (0, -60, "#7A5236"), (0, -20, "#B5372E"), (0, -100, "#7A5236")]},
    "stamp": {"bbox": (-26, -72, 26, -8), "tol": 3, "probes": [
        (0, -40, "#D8343F"), (20, -16, "#FFFDF4")]},
    "cash": {"bbox": (-44, -63, 64, 0), "tol": 4, "probes": [
        (10, -32, "#4F8F55"), (-35, -34, "#9ED39A")]},
    "bill": {"bbox": (-34, -118, 84, -20), "tol": 5, "probes": [
        (25, -69, "#4F8F55"), (-14, -48, "#9ED39A")]},
    "stack": {"bbox": (-63, -123, 63, -19), "tol": 3, "probes": [
        (-40, -31, "#8FD08A"), (0, -110, "#E9D7A5"), (40, -49, "#7FBF7A")]},
    "paper": {"bbox": (-80, -168, 80, 28), "tol": 5, "probes": [
        (6, 10, "#F2EDE0"), (-27, -37, "#9B958A")],
        "text": ((-50, -145, 50, -118), "#1F1C33", 40)},
    "mirror": {"bbox": (-57, -167, 57, 7), "tol": 3, "probes": [
        (0, -110, "#BFE6F5"), (30, -140, "#E6B850")]},
    "cup": {"bbox": (-33, -73, 53, 3), "tol": 3, "probes": [
        (0, -30, "#F4EFE4"), (0, -59, "#7A4A2A")]},
    "key": {"bbox": (-25, -85, 25, 13), "tol": 3, "probes": [
        (0, -60, "#E6B850"), (0, -10, "#E6B850")]},
    "sign": {"bbox": (-103, -253, 103, 13), "tol": 3, "probes": [
        (0, -100, "#9A6A43"), (-80, -160, "#F2EDE0")],
        "text": ((-75, -218, 75, -170), "#1F1C33", 80)},
    "axe": {"bbox": (-48, -153, 21, 18), "tol": 4, "probes": [
        (0, -60, "#9A6A43"), (-16, -128, "#C9CDD4")]},
    "hammer": {"bbox": (-55, -131, 55, 23), "tol": 3, "probes": [
        (0, -60, "#9A6A43"), (0, -112, "#B9BEC7"), (-45, -112, "#8A8D91")]},
    "wrench": {"bbox": (-22, -126, 22, 21), "tol": 4, "probes": [
        (0, -40, "#B9BEC7"), (13, -107, "#FFFFFF"), (-12, -104, "#B9BEC7")]},
    "shovel": {"bbox": (-30, -172, 30, 189), "tol": 4, "probes": [
        (0, -100, "#9A6A43"), (0, 100, "#8A8D91"), (0, -151, None)]},
    "apple": {"bbox": (-28, -59, 28, 1), "tol": 3, "probes": [
        (5, -20, "#D8343F"), (14, -50, "#5DA83E")]},
    "bottle": {"bbox": (-20, -115, 20, 3), "tol": 3, "probes": [
        (0, -40, "#F2E6CF"), (0, -20, "#3E7C59"), (0, -107, "#C9A13B")]},
    "sandwich": {"bbox": (-43, -43, 43, 9), "tol": 3, "probes": [
        (0, -36, "#EFBE7D"), (-8, -18, "#D8343F"), (-14, -8, "#F6C945")]},
    "fish": {"bbox": (-57, -78, 73, 26), "tol": 4, "probes": [
        (22, -38, "#E8873A"), (-32, -1, "#E8873A"), (48, -63, "#1F1C33")]},
    "flower": {"bbox": (-29, -115, 29, 13), "tol": 3, "probes": [
        (0, -86, "#F6C945"), (0, -71, "#F29BB5"), (-13, -38, "#5DA83E")]},
    "egg": {"bbox": (-24, -58, 24, 2), "tol": 3, "probes": [
        (0, -45, "#F7F1E3"), (0, -10, "#F7F1E3")]},
    "feather": {"bbox": (-6, -100, 40, 14), "tol": 6, "probes": [
        (7, -50, "#BFD9EA")]},
    "ball": {"bbox": (-37, -73, 37, -1), "tol": 3, "probes": [
        (0, -19, "#D8343F"), (-17, -34, "#F4EFE4"), (17, -36, "#3C6FB6")]},
    "trophy": {"bbox": (-48, -98, 48, -3), "tol": 3, "probes": [
        (0, -90, "#E6B850"), (0, -72, "#FFF3C4"), (0, -30, "#E6B850"),
        (0, -13, "#E6B850")]},
    "phone": {"bbox": (-24, -81, 24, 1), "tol": 3, "probes": [
        (0, -40, "#BFE6F5"), (0, -9, "#F4EFE4"), (-17, -20, "#2A2A33")]},
    "camera": {"bbox": (-49, -95, 49, -3), "tol": 3, "probes": [
        (0, -42, "#2B4A70"), (14, -42, "#B9BEC7"), (36, -68, "#D8343F"),
        (-40, -20, "#4A4A52")]},
    "radio": {"bbox": (-55, -148, 72, 7), "tol": 4, "probes": [
        (-34, -62, "#3A2A22"), (8, -52, "#F2D37A"), (-11, -81, "#F4EFE4"),
        (20, -10, "#7A5236")]},
    "umbrella": {"bbox": (-103, -119, 103, 17), "tol": 4, "probes": [
        (0, -70, "#3C6FB6"), (0, -109, "#2A2A33"), (24, -20, None)]},
    "lantern": {"bbox": (-27, -115, 27, -9), "tol": 3, "probes": [
        (0, -52, "#FFB84D"), (14, -45, "#FFDF8A"), (0, -90, "#3A3A3F"),
        (0, -18, "#3A3A3F")]},
    "map": {"bbox": (-80, -119, 80, 3), "tol": 5, "probes": [
        (-52, -95, "#F2E6CF"), (46, -85, "#D8343F")]},
    "rope": {"bbox": (-45, -72, 45, 30), "tol": 4, "probes": [
        (40, 4, "#9A6A43")]},
    "medal": {"bbox": (-26, -3, 26, 84), "tol": 3, "probes": [
        (0, 58, "#FFF3C4"), (-7, 20, "#3C6FB6"), (7, 20, "#D8343F"),
        (0, 40, "#E6B850")]},
}


def _close(px, want_hex, tol=6):
    if want_hex is None:
        return px[3] <= 8
    w = hx(want_hex)
    return all(abs(int(px[i]) - w[i]) <= tol for i in range(3)) and px[3] >= 250


def audit_plate(pid, img, ox, oy):
    """img: cropped plate; (ox, oy): its top-left in hand frame."""
    spec = AUDIT[pid]
    checks = []
    alpha = img.split()[3]
    bb = alpha.getbbox()
    meas = (bb[0] / RES + ox, bb[1] / RES + oy,
            bb[2] / RES + ox, bb[3] / RES + oy)
    exp, tol = spec["bbox"], spec["tol"]
    ok = all(exp[i] - tol <= meas[i] <= exp[i] + tol for i in range(4)) \
        and meas[2] - meas[0] >= 0.55 * (exp[2] - exp[0]) \
        and meas[3] - meas[1] >= 0.55 * (exp[3] - exp[1])
    checks.append({"check": "alpha-bbox", "expected": exp, "tol": tol,
                   "measured": [round(v, 1) for v in meas], "pass": bool(ok)})
    px = img.load()
    for (qx, qy, want) in spec["probes"]:
        cx, cy = int(round((qx - ox) * RES)), int(round((qy - oy) * RES))
        got, hit = None, False
        for ddx in (-1, 0, 1):
            for ddy in (-1, 0, 1):
                xx, yy = cx + ddx, cy + ddy
                if 0 <= xx < img.width and 0 <= yy < img.height:
                    p = px[xx, yy]
                    if _close(p, want):
                        hit, got = True, p
                        break
            if hit:
                break
        if got is None and 0 <= cx < img.width and 0 <= cy < img.height:
            got = px[cx, cy]
        checks.append({"check": "probe", "at": [qx, qy], "expected": want,
                       "measured": list(got) if got else None, "pass": bool(hit)})
    if "text" in spec:
        (rx0, ry0, rx1, ry1), col, minimum = spec["text"]
        w = hx(col)
        cnt = 0
        for yy in range(max(0, int((ry0 - oy) * RES)),
                        min(img.height, int((ry1 - oy) * RES))):
            for xx in range(max(0, int((rx0 - ox) * RES)),
                            min(img.width, int((rx1 - ox) * RES))):
                p = px[xx, yy]
                if p[3] >= 250 and all(abs(int(p[i]) - w[i]) <= 10
                                       for i in range(3)):
                    cnt += 1
        checks.append({"check": "text-ink", "region": [rx0, ry0, rx1, ry1],
                       "colour": col, "minPixels": minimum,
                       "measured": cnt, "pass": cnt >= minimum})
    return checks


def main(argv=None):
    global _SKILL_FLAG
    argv = list(sys.argv[1:] if argv is None else argv)
    out = Path(__file__).parent
    if "--out" in argv:
        out = Path(argv[argv.index("--out") + 1])
    if "--skill" in argv:
        _SKILL_FLAG = argv[argv.index("--skill") + 1]
    plates_dir = out / "plates"
    plates_dir.mkdir(parents=True, exist_ok=True)
    audit_only = "--audit-only" in argv

    results = {}
    manifest = {"format": "talerender-plates", "version": 1,
                "source": "toon.ts PROPS via prop_plates.py (B2-10)",
                "res": RES, "plates": []}
    origins = {}
    for pid in PROP_ORDER:
        path = plates_dir / (pid + ".png")
        if not audit_only:
            s = Surf()
            RECIPES[pid](s)
            img, ox, oy = s.crop()
            img.save(path)
        else:
            img = Image.open(path).convert("RGBA")
            # origins are re-read from plate_origins.json in audit-only
            prev = json.loads((out / "plate_origins.json").read_text())
            ox, oy = prev[pid]
        checks = audit_plate(pid, img, ox, oy)
        passed = all(c["pass"] for c in checks)
        flag = APPROX_FLAGS.get(pid, "")
        if not passed:
            verdict = "PORTED-UNVERIFIED"
            reason = "audit check failed (see audit.json)"
        elif flag:
            verdict, reason = "PORTED-UNVERIFIED", flag
        else:
            verdict, reason = "PORTED-PROVEN", ""
        results[pid] = {"verdict": verdict, "reason": reason,
                        "origin": [ox, oy],
                        "sizePx": [img.width, img.height],
                        "sizeUnits": [img.width / RES, img.height / RES],
                        "checks": checks}
        origins[pid] = [ox, oy]
        manifest["plates"].append({"name": pid, "file": pid + ".png",
                                   "origin": [ox, oy]})
        print("%-12s %-18s origin (%g, %g) %dx%d px%s"
              % (pid, verdict, ox, oy, img.width, img.height,
                 (" — " + reason) if reason else ""))

    (out / "audit.json").write_text(json.dumps(
        {"format": "prop-plates-audit", "version": 1,
         "res": RES, "ink": INK_HEX, "results": results}, indent=1) + "\n")
    (out / "plates-manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    (out / "plate_origins.json").write_text(json.dumps(origins, indent=1) + "\n")
    lines = ["# PLATE_ORIGINS entries for castsheet_native.py — generated",
             "# by prop_plates.py (B2-10); merge into PLATE_ORIGINS.",
             "PLATE_ORIGINS_B2_10 = {"]
    for pid in PROP_ORDER:
        lines.append("    %r: (%g, %g)," % (pid, origins[pid][0], origins[pid][1]))
    lines.append("}")
    (out / "PLATE_ORIGINS_B2_10.py").write_text("\n".join(lines) + "\n")

    n_proven = sum(1 for r in results.values() if r["verdict"] == "PORTED-PROVEN")
    n_unv = sum(1 for r in results.values() if r["verdict"] == "PORTED-UNVERIFIED")
    print("prop_plates: %d/%d PORTED-PROVEN, %d PORTED-UNVERIFIED, %d NOT-PORTED"
          % (n_proven, len(results), n_unv, len(results) - n_proven - n_unv))
    return 0 if n_unv == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
