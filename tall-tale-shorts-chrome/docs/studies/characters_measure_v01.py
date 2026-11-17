#!/usr/bin/env python3
"""characters_measure_v01.py — STUDY-CHARACTERS measurement script (P3 Seat 10).

Study artefact, not a skill tool; registered nowhere. Preserved with
STUDY-CHARACTERS.md so every number in it is re-derivable (scripts-or-prose
rule, b3-25 §3).

Method (v0.1, declared in the study):
  * Corpus stills only, one frame in memory at a time (streaming).
  * Head detection: ink mask = RGB distance to ink #1F1C33 <= 38; caption
    zone (bottom 30.2%, manifest M1) cleared; binary_fill_holes(ink);
    a "head candidate" is a filled hole component with bbox W,H in
    50..600 px, W/H in 0.80..1.25, fill (area / bbox area) >= 0.60.
    The head is a closed ink ellipse in this painter, so its interior is
    a hole of the ink mask; body beans (taller), sky/world regions
    (not ink-closed) are excluded by the aspect/fill gates.
    FALSE-POSITIVE RISK is real (round props, wheels, plates) and is
    stated in the study; medians/IQRs are used throughout.
  * Per candidate: W, H, W/H, fill, head width as % of frame width,
    superellipse exponent fit per half (crown = top, jaw = bottom) from
    row-chord widths at |dy| in {0.25, 0.50, 0.75} (least squares over
    n in 1.2..6.0), facing asymmetry = (right-left)/(right+left) mean
    half-width over the middle band, principal-axis tilt (deg).
  * Face/thumbnail readability: face zone = head bbox x 18..82%,
    y 30..78%. Feature components = ink components of area >= 3 px
    inside the zone at full resolution. The whole frame is then
    downscaled (PIL LANCZOS) to widths 270 / 180 / 108 and the zone is
    re-cropped at the scaled bbox; dark pixels (luma < 100) and their
    components (area >= 2) are counted there.
Requires: numpy, Pillow, scipy. No renders; reads corpus stills only.
"""
import glob
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

INK = np.array([31, 28, 51], float)
CAP_FRAC = 0.302

SETS = {
    # role, glob
    "onoda": ("fitting", "/home/hatch/faceless-shorts/the-soldier-who-didnt-know/review/frames/*.jpg"),
    "chicken": ("fitting", "/home/hatch/faceless-shorts/headless-chicken-v4fixed/review/frames/*.jpg"),
    "127hours": ("fitting", "/home/hatch/faceless-shorts/127-hours-will-to-live/review/fix*/*.jpg"),
    "girl": ("fitting", "/home/hatch/faceless-shorts/girl-who-fell-from-the-sky/review/f*/*.jpg"),
    "lightning": ("fitting", "/home/hatch/faceless-shorts/human-lightning-rod/review/f*/*.jpg"),
    "finn": ("validation", "/home/hatch/faceless-shorts/finn-the-fox-dod/review/full/*.jpg"),
    "winton": ("validation", "/home/hatch/faceless-shorts/the-man-who-saved-669-children/review/frames/*.jpg"),
}

DYS = np.array([0.25, 0.50, 0.75])
NS = np.arange(1.2, 6.01, 0.05)


def fit_n(fracs):
    """fracs: chord-width fractions at DYS for one head half."""
    best, besterr = None, 1e9
    for n in NS:
        pred = (1 - DYS ** n) ** (1 / n)
        err = float(((pred - fracs) ** 2).sum())
        if err < besterr:
            best, besterr = n, err
    return float(best)


def head_stats(mask):
    """mask: boolean hole component (bbox-cropped). Returns dict or None."""
    rows = mask.sum(axis=1)
    cols = mask.sum(axis=0)
    H, W = mask.shape
    wmax = rows.max()
    if wmax < 20:
        return None
    cy = H / 2.0
    out = {}
    for half, sl in (("crown", slice(0, int(cy))), ("jaw", slice(int(cy), H))):
        fr = []
        for dy in DYS:
            if half == "crown":
                r = int(round(cy - dy * cy))
            else:
                r = int(round(cy + dy * (H - cy)))
            r = min(max(r, 0), H - 1)
            fr.append(rows[r] / wmax)
        out[half + "_n"] = fit_n(np.array(fr))
    # asymmetry: mean left/right chord halves over middle band
    mid = mask[int(H * 0.35):int(H * 0.65)]
    if mid.sum() > 0:
        yy, xx = np.nonzero(mid)
        cx = W / 2.0
        left = (xx < cx).sum()
        right = (xx >= cx).sum()
        out["asym"] = float((right - left) / max(right + left, 1))
    # tilt from second moments
    yy, xx = np.nonzero(mask)
    x = xx - xx.mean(); y = yy - yy.mean()
    cov = np.array([[np.mean(x * x), np.mean(x * y)], [np.mean(x * y), np.mean(y * y)]])
    vals, vecs = np.linalg.eigh(cov)
    v = vecs[:, np.argmax(vals)]
    out["tilt_deg"] = float(np.degrees(np.arctan2(v[1], v[0])))
    return out


def face_zone_stats(rgb, bbox):
    """rgb: float array; bbox (y0,y1,x0,x1). Returns (ink_frac, n_comp)."""
    y0, y1, x0, x1 = bbox
    H = y1 - y0; W = x1 - x0
    zy0, zy1 = y0 + int(0.30 * H), y0 + int(0.78 * H)
    zx0, zx1 = x0 + int(0.18 * W), x0 + int(0.82 * W)
    zone = rgb[zy0:zy1, zx0:zx1]
    d = np.sqrt(((zone - INK) ** 2).sum(2))
    ink = d <= 38
    lab, n = ndimage.label(ink)
    if n == 0:
        return 0.0, 0
    sizes = ndimage.sum(ink, lab, range(1, n + 1))
    return float(ink.mean()), int((sizes >= 3).sum())


def thumb_stats(rgb_img, bbox, target_w):
    """Downscale PIL image to target_w; dark components in scaled face zone."""
    w, h = rgb_img.size
    s = target_w / w
    small = rgb_img.resize((target_w, int(h * s)), Image.LANCZOS)
    a = np.asarray(small).astype(float)
    y0, y1, x0, x1 = [int(round(v * s)) for v in bbox]
    H = y1 - y0; W = x1 - x0
    if H < 4 or W < 4:
        return None
    zone = a[y0 + int(0.30 * H):y0 + int(0.78 * H), x0 + int(0.18 * W):x0 + int(0.82 * W)]
    if zone.size == 0:
        return None
    luma = 0.2126 * zone[..., 0] + 0.7152 * zone[..., 1] + 0.0722 * zone[..., 2]
    dark = luma < 100
    lab, n = ndimage.label(dark)
    if n == 0:
        return {"dark_frac": 0.0, "n_comp": 0, "head_w_px": W}
    sizes = ndimage.sum(dark, lab, range(1, n + 1))
    return {"dark_frac": float(dark.mean()), "n_comp": int((sizes >= 2).sum()), "head_w_px": W}


def main():
    results = {}
    for name, (role, pat) in SETS.items():
        files = sorted(glob.glob(pat, recursive=True))
        heads = []
        n_with = 0
        thumb = {270: [], 180: [], 108: []}
        face = []
        for path in files:
            img = Image.open(path).convert("RGB")
            im = np.asarray(img).astype(float)
            fh, fw, _ = im.shape
            d = np.sqrt(((im - INK) ** 2).sum(2))
            ink = d <= 38
            ink[int(fh * (1 - CAP_FRAC)): ] = False
            filled = ndimage.binary_fill_holes(ink)
            holes = filled & ~ink
            lab, n = ndimage.label(holes)
            objs = ndimage.find_objects(lab)
            found = []
            for i, o in enumerate(objs):
                if o is None:
                    continue
                hh = o[0].stop - o[0].start; ww = o[1].stop - o[1].start
                if not (50 <= ww <= 600 and 50 <= hh <= 600):
                    continue
                if not (0.80 <= ww / hh <= 1.25):
                    continue
                comp = lab[o] == (i + 1)
                area = comp.sum()
                if area / (ww * hh) < 0.60:
                    continue
                hs = head_stats(comp)
                rec = {"W": ww, "H": hh, "WH": ww / hh, "fill": float(area / (ww * hh)),
                       "W_pct_frame": ww / fw * 100.0, "bbox": (o[0].start, o[0].stop, o[1].start, o[1].stop)}
                if hs:
                    rec.update(hs)
                # face-verification: a true head carries feature ink
                # (eyes/brows/mouth) in its face zone; round world objects
                # (boulders, wheels, plates) do not.
                ff, nc = face_zone_stats(im, rec["bbox"])
                rec["face_ink_frac"] = ff
                rec["face_n_comp"] = nc
                rec["verified"] = bool(2 <= nc and 0.005 <= ff <= 0.20)
                found.append(rec)
            if found:
                n_with += 1
                heads.extend(found)
                # face/thumb on the largest VERIFIED head of the still
                ver = [r for r in found if r["verified"]]
                if not ver:
                    continue
                big = max(ver, key=lambda r: r["W"])
                if big["W"] >= 80:
                    ff, nc = face_zone_stats(im, big["bbox"])
                    face.append({"ink_frac": ff, "n_comp": nc, "W": big["W"]})
                    for tw in thumb:
                        ts = thumb_stats(img, big["bbox"], tw)
                        if ts:
                            thumb[tw].append(ts)
            img.close()
        results[name] = {"role": role, "n_stills": len(files), "n_stills_with_head": n_with,
                         "heads": heads, "face": face, "thumb": thumb}
        print(f"{name}: stills={len(files)} with_head={n_with} heads={len(heads)} face_n={len(face)}", flush=True)
    with open("/tmp/characters_measure_out.json", "w") as f:
        json.dump(results, f)
    print("WROTE /tmp/characters_measure_out.json")


if __name__ == "__main__":
    main()
