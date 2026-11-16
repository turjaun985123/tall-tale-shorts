#!/usr/bin/env python3
"""P1a Seat 6 Depth start: B-S edge-spread measurement (paired Onoda frames).

Method (protocol v0.1, as defined in STUDY-DEPTH.md):
- Luma Y' Rec.709 gamma-encoded, 0..1. Caption zone masked (rows y>=1340 of 1920).
- Tiles 135x160 px (1080p) over the visible picture (y<1340): 8 cols x 8 rows = 64 tiles.
- Per tile: strongest-gradient pixel (Sobel magnitude) with local contrast >=0.15;
  profile of 25 samples at 1px steps along the gradient direction (bilinear);
  fit a + b*Phi((t-t0)/sigma) + c*t by least squares; keep iff relRMS<=0.07,
  0.3<=sigma<=16 px@1080p, |b|>=0.15. Tile sigma = best (lowest relRMS) kept fit.
- Regions (proxy v0.1, stated as proxy): B (background proxy) = tiles whose centre
  lies in the top 30% of the visible picture; S (subject proxy) = tiles whose centre
  lies in the central band (x 25-75% of width, y 35-70% of visible height).
- Per frame: B = p30 of B-tile sigmas, S = p30 of S-tile sigmas (p30 follows the
  reference depth report's per-box p30 convention); excess = sqrt(max(B^2-S^2,0)).
- Units: sigma in px at native 1080p; sigma720-equivalent = sigma1080 / 1.5.
"""
import json, math, sys
import numpy as np
from PIL import Image
from scipy.optimize import least_squares
from scipy.special import erf
from scipy.ndimage import map_coordinates, sobel

CAP_Y = 1340
TILE_W, TILE_H = 135, 160

def load_luma(path):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(np.float64) / 255.0
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]

def fit_profile(t, y):
    b0 = y[-1] - y[0]
    p0 = [y[0], b0, 0.0, 1.0, 0.0]
    def resid(p):
        a, b, t0, s, c = p
        s = max(abs(s), 0.05)
        m = a + b * 0.5 * (1 + erf((t - t0) / (s * math.sqrt(2)))) + c * t
        return m - y
    try:
        r = least_squares(resid, p0, bounds=([-0.2, -1.2, -6, 0.1, -0.05], [1.2, 1.2, 6, 20, 0.05]), max_nfev=200)
    except Exception:
        return None
    a, b, t0, s, c = r.x
    s = abs(s)
    pred = y + r.fun
    rms = float(np.sqrt(np.mean(r.fun ** 2)))
    rel = rms / max(abs(b), 1e-6)
    if rel <= 0.07 and 0.3 <= s <= 16.0 and abs(b) >= 0.15:
        return float(s), rel
    return None

def frame_sigmas(luma):
    vis = luma[:CAP_Y, :]
    gx = sobel(vis, axis=1) / 8.0
    gy = sobel(vis, axis=0) / 8.0
    mag = np.hypot(gx, gy)
    H, W = vis.shape
    tiles = []  # (cx_frac, cy_frac, sigma)
    t = np.arange(-12, 13, dtype=np.float64)
    for ty in range(0, H - TILE_H + 1, TILE_H):
        for tx in range(0, W - TILE_W + 1, TILE_W):
            sub = mag[ty:ty + TILE_H, tx:tx + TILE_W]
            # candidate pixels: top gradient locations, try up to 5
            flat = np.argsort(sub, axis=None)[::-1][:40]
            best = None
            tried = 0
            for f in flat:
                if tried >= 5:
                    break
                y, x = divmod(int(f), TILE_W)
                gyv, gxv = gy[ty + y, tx + x], gx[ty + y, tx + x]
                m = math.hypot(gxv, gyv)
                if m < 0.02:
                    break
                ux, uy = gxv / m, gyv / m
                xs = tx + x + ux * t
                ys = ty + y + uy * t
                if xs.min() < 2 or xs.max() > W - 3 or ys.min() < 2 or ys.max() > H - 3:
                    continue
                prof = map_coordinates(vis, [ys, xs], order=1, mode='nearest')
                if prof.max() - prof.min() < 0.15:
                    continue
                tried += 1
                got = fit_profile(t, prof)
                if got and (best is None or got[1] < best[1]):
                    best = (got[0], got[1])
            if best:
                tiles.append(((tx + TILE_W / 2) / W, (ty + TILE_H / 2) / CAP_Y, best[0]))
    return tiles

def p30(vals):
    return float(np.percentile(vals, 30)) if vals else None

def summarise(tiles):
    B = [s for (cx, cy, s) in tiles if cy < 0.30]
    S = [s for (cx, cy, s) in tiles if 0.25 <= cx <= 0.75 and 0.35 <= cy <= 0.70]
    b, s = p30(B), p30(S)
    exc = math.sqrt(max(b * b - s * s, 0.0)) if (b is not None and s is not None) else None
    return {'n_tiles_kept': len(tiles), 'n_B': len(B), 'n_S': len(S),
            'B_sigma1080': b, 'S_sigma1080': s, 'excess_sigma1080': exc,
            'B_sigma720': b / 1.5 if b else None, 'S_sigma720': s / 1.5 if s else None,
            'excess_sigma720': exc / 1.5 if exc is not None else None}

def main():
    import glob, os
    out = {}
    pairs = []
    for k in range(60):
        tt = k + 0.5
        nat = f'/tmp/p1a06/frames/native_t{tt:05.2f}.png'
        chr_ = f'/home/hatch/faceless-shorts/the-soldier-who-didnt-know/review/frames/t{tt:.2f}.jpg'
        if not (os.path.exists(nat) and os.path.exists(chr_)):
            print('missing pair', tt, os.path.exists(nat), os.path.exists(chr_)); continue
        rn = summarise(frame_sigmas(load_luma(nat)))
        rc = summarise(frame_sigmas(load_luma(chr_)))
        pairs.append({'t': tt, 'native': rn, 'chrome': rc})
        print(f"t={tt:5.1f} NAT B={rn['B_sigma720']} S={rn['S_sigma720']} exc={rn['excess_sigma720']} (tiles {rn['n_tiles_kept']}) | CHR B={rc['B_sigma720']} S={rc['S_sigma720']} exc={rc['excess_sigma720']} (tiles {rc['n_tiles_kept']})", flush=True)
    json.dump(pairs, open('/tmp/p1a06/edge_results.json', 'w'), indent=1)
    for rend in ('native', 'chrome'):
        ex = [p[rend]['excess_sigma720'] for p in pairs if p[rend]['excess_sigma720'] is not None]
        bs = [p[rend]['B_sigma720'] for p in pairs if p[rend]['B_sigma720'] is not None]
        ss = [p[rend]['S_sigma720'] for p in pairs if p[rend]['S_sigma720'] is not None]
        print(rend, 'n_frames=', len(ex), 'excess median', float(np.median(ex)), 'p90', float(np.percentile(ex, 90)),
              'B median', float(np.median(bs)), 'S median', float(np.median(ss)))

if __name__ == '__main__':
    main()
