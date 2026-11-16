#!/usr/bin/env python3
"""colour_check.py — per-shot / per-film colour telemetry for Tall Tale films.

The phase-P1a colour instrument (roadmap §4.4; b2-18 C1 = b2-17 M6 = b1-06 P1).
One tool, one owner. It turns "looks pale/faded" into numbers:

  per frame, pooled per shot and per film —
    Y' (Rec.709, gamma-encoded) p5 / p50 / p99
    black point  = mean RGB of the darkest 0.5% of pixels (by Y')
    white point  = mean RGB of the brightest 0.5% of pixels (by Y')
    HSV saturation p50
    colourfulness (Hasler–Süsstrunk, on 0..255 RGB)
    lit-chroma C* p50 / p90  (CIELAB chroma of pixels with Y' > 0.5)
    vignette ratio = mean Y' of the four corner blocks / centre block

  plus the character-masked signature-colour statistic (b4-31 R2/R7):
    per named character, pixels within DeltaE76 <= --sig-dE of any of the
    character's authored signature colours (body / hat / neck / pattern hexes
    from the project's cast data) are masked; the masked mean colour's
    DeltaE from the authored colour is reported per atmosphere.
    METHOD + FAILURE MODES: the mask is a colour-distance ball in CIELAB
    around the AUTHORED (unlit, ungraded) hex. It therefore (a) measures
    exactly the on-screen drift the charter cares about, but (b) cannot
    distinguish character pixels from world pixels of similar colour
    (e.g. an olive uniform against jungle foliage — expect false positives
    there; coverage % is printed so an implausible coverage exposes it),
    (c) mixes lit and shaded character pixels into one mean, (d) misses a
    character entirely when grade/lighting has already moved it outside
    the ball — a non-detection is reported, never silently zero, and a
    large true drift can paradoxically shrink detection coverage.
    Treat signature DeltaE as a localisation statistic, not a gate.

Method discipline (b1-06/b2-18 method + CORPUS-MANIFEST §6 M1/M2):
  * the caption zone is masked before every statistic. Every corpus
    project's captions module declares CAP = {y: 1340, size: 88} on a
    1920-tall frame, so the zone is the bottom (1920-1340)/1920 = 0.302
    of the frame — pass --caption-mask 0.302 for corpus work (the bare
    default 0.15 is only a generic fallback for unknown layouts).
  * character ink (#1F1C33 family) is excluded from the black-point
    pool and from signature masks (M2); it is NOT excluded from the
    Y'/saturation/colourfulness distributions, which describe the
    picture as delivered.
  * the signature statistic is per (character, colour-field); the
    headline field is the declared `body` colour (M3). Onoda's stat is
    valid only on shots without his olive companions on stage (M4).
  * statistics are computed on a pixel-strided view (--pixel-stride,
    default 2 => every 2nd pixel on both axes = 25% of pixels); percentile
    estimates are stable at that density and the regime is printed.

WARN bands: a bands JSON (built by the `bands` subcommand from scan
outputs of the approved corpus) maps a stratum (atmosphere label, or
"ALL") to per-metric [lo, hi] intervals with provenance: films
contributing, n_films, n_shots, n_frames, sampling regime, renderer.
A band is NORMATIVE only if it meets the §7 A3 credibility bar
(>= 3 films AND >= 5 distinct shots per contributing film in-stratum);
otherwise it is published as UNCALIBRATED-SPARSE and stays WARN-only.
Shots whose stratum has no band print UNBANDED, never PASS.
A band struck on Chrome carries renderer="chrome" and is UNVALIDATED
on native (§7.2 hygiene) — checking a native film against it prints
that status instead of a clean WARN verdict.

Usage:
  colour_check.py scan FILM.mp4 [--shots SHOTS.json] [--every 15]
                       [--cast CAST.json] [--bands BANDS.json]
                       [--film NAME] [--renderer chrome|native]
                       [--out RESULT.json]
  colour_check.py scan STILL.jpg [STILL2.jpg ...] --stills ...
  colour_check.py bands RESULT.json [RESULT2.json ...] --out BANDS.json

Shots JSON accepted shapes:
  native film.json   {"segments":[{"id","startS","endS","atmosphere"}]}
  generic list       [{"id","start","end","atmosphere"}]
  project lines.json {"lines":[{"start","end"}]}  -> shots L0..Ln
Cast JSON: {"characters":[{"name":"onoda",
             "colours":{"body":"#5C6644","hatCol":"#4C5638"}}]}

Decoding goes through scripts/frame_decode.py (the phase's one decoder).
Requires: ffmpeg/ffprobe, numpy. Streaming: one frame in memory at a time.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frame_decode import iter_frames, probe  # noqa: E402

METRICS = ["y_p5", "y_p50", "y_p99", "sat_p50", "colourfulness",
           "lit_c_p50", "lit_c_p90", "vignette"]
CRED_MIN_FILMS = 3        # §7 A3 credibility bar
CRED_MIN_SHOTS_PER_FILM = 5


# ── colour conversions ──────────────────────────────────────────────────────
def hex_to_rgb(h: str) -> np.ndarray:
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float64)


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """sRGB (0..255, any shape (...,3)) -> CIELAB D65."""
    c = rgb.astype(np.float64) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = c @ m.T
    xyz = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16,
                     500 * (f[..., 0] - f[..., 1]),
                     200 * (f[..., 1] - f[..., 2])], axis=-1)


# ── per-frame statistics ────────────────────────────────────────────────────
def frame_stats(frame: np.ndarray, pixel_stride: int, caption_mask: float,
                cast_lab: list | None) -> dict:
    """All statistics for one frame. cast_lab: [(name, authored_lab (k,3),
    authored_rgb_mean_lab)] precomputed per character, or None."""
    h = frame.shape[0]
    keep = max(1, int(h * (1.0 - caption_mask))) if caption_mask > 0 else h
    f = frame[:keep:pixel_stride, ::pixel_stride].astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    yf = y.ravel()
    out: dict = {"n_pixels": int(yf.size)}
    out["y_p5"], out["y_p50"], out["y_p99"] = (
        float(v) for v in np.percentile(yf, [5, 50, 99]))
    flat = f.reshape(-1, 3)
    # M2 (CORPUS-MANIFEST §6): character ink (#1F1C33 family) is excluded
    # from the black-point pool — it is outline, not picture darkness.
    ink = np.sqrt(((flat - INK_RGB) ** 2).sum(axis=1)) <= INK_DIST
    pool = np.where(ink, 1e9, yf)  # ink pixels sort last for the dark pool
    k = max(1, int(round(0.005 * yf.size)))
    order = np.argpartition(pool, k)
    darkest = flat[order[:k]]
    darkest = darkest[np.sqrt(((darkest - INK_RGB) ** 2).sum(axis=1)) > INK_DIST]
    if darkest.shape[0] == 0:
        darkest = flat[order[:k]]
    out["black_point"] = [float(v) for v in darkest.mean(axis=0)]
    order_hi = np.argpartition(yf, yf.size - k)
    out["white_point"] = [float(v) for v in flat[order_hi[-k:]].mean(axis=0)]
    mx = f.max(axis=2)
    sat = np.where(mx > 0, (mx - f.min(axis=2)) / np.maximum(mx, 1e-6), 0.0)
    out["sat_p50"] = float(np.percentile(sat, 50))
    rg = r - g
    yb = 0.5 * (r + g) - b
    out["colourfulness"] = float(
        math.sqrt(float(rg.var()) + float(yb.var()))
        + 0.3 * math.sqrt(float((rg ** 2).mean()) + float((yb ** 2).mean())))
    # vignette: corner blocks vs centre block (on the strided view)
    hh, ww = y.shape
    ch, cw = max(1, hh // 8), max(1, ww // 8)
    corners = np.concatenate([y[:ch, :cw].ravel(), y[:ch, -cw:].ravel(),
                              y[-ch:, :cw].ravel(), y[-ch:, -cw:].ravel()])
    centre = y[hh // 2 - ch:hh // 2 + ch, ww // 2 - cw:ww // 2 + cw]
    out["vignette"] = float(corners.mean() / centre.mean()) if centre.mean() > 0 else 1.0
    # lit chroma on a further 2x subsample (Lab is the expensive part)
    sub = f[::2, ::2].reshape(-1, 3)
    lab = rgb_to_lab(sub)
    ysub = (0.2126 * sub[:, 0] + 0.7152 * sub[:, 1] + 0.0722 * sub[:, 2])
    lit = lab[ysub > 127.5]
    if lit.shape[0] >= 10:
        cstar = np.sqrt(lit[:, 1] ** 2 + lit[:, 2] ** 2)
        out["lit_c_p50"], out["lit_c_p90"] = (
            float(v) for v in np.percentile(cstar, [50, 90]))
    else:
        out["lit_c_p50"] = out["lit_c_p90"] = None
    # histograms for pooled per-shot Y' / S percentiles (1-unit / 0.01 bins)
    out["_y_hist"] = np.histogram(yf, bins=256, range=(0, 256))[0]
    out["_s_hist"] = np.histogram(sat, bins=100, range=(0, 1))[0]
    # signature-colour masks
    if cast_lab:
        # Per (character, colour-field) masks (M3: the headline statistic is
        # the declared `body` colour; other fields are reported separately,
        # never merged into one ball scored against a single primary).
        sig = {}
        flatq = f.reshape(-1, 3)[::4]  # quarter of strided px
        not_ink = np.sqrt(((flatq - INK_RGB) ** 2).sum(axis=1)) > INK_DIST
        full_lab = rgb_to_lab(flatq)
        for key, authored_lab in cast_lab:
            d = np.sqrt(((full_lab - authored_lab) ** 2).sum(axis=1))
            mask = (d <= SIG_DE) & not_ink
            n = int(mask.sum())
            if n >= 25:  # >=25 sampled px ~ >=400 frame px at default strides
                mean_lab = full_lab[mask].mean(axis=0)
                sig[key] = {
                    "deltaE": float(np.sqrt(((mean_lab - authored_lab) ** 2).sum())),
                    "coverage": float(n / full_lab.shape[0]),
                    "mean_rgb": [float(v) for v in flatq[mask].mean(axis=0)],
                    "n_sampled_px": n}
            else:
                sig[key] = {"deltaE": None, "coverage": float(n / full_lab.shape[0]),
                            "mean_rgb": None, "n_sampled_px": n}
        out["_sig"] = sig
    return out


SIG_DE = 20.0  # DeltaE76 mask radius (module-level so --sig-dE can set it)
INK_RGB = np.array([31.0, 28.0, 51.0], dtype=np.float32)  # #1F1C33
INK_DIST = 22.0


def hist_percentile(hist: np.ndarray, edges_lo: float, width: float, q: float) -> float:
    total = hist.sum()
    if total == 0:
        return float("nan")
    cum = np.cumsum(hist)
    idx = int(np.searchsorted(cum, q / 100.0 * total))
    idx = min(idx, len(hist) - 1)
    return edges_lo + (idx + 0.5) * width


class ShotAcc:
    """Streaming accumulator for one shot: histograms + running means."""

    def __init__(self, meta: dict):
        self.meta = meta
        self.n_frames = 0
        self.y_hist = np.zeros(256, dtype=np.int64)
        self.s_hist = np.zeros(100, dtype=np.int64)
        self.sum: dict[str, float] = {}
        self.cnt: dict[str, int] = {}
        self.black: list[float] = [0.0, 0.0, 0.0]
        self.white: list[float] = [0.0, 0.0, 0.0]
        self.sig: dict[str, dict] = {}

    def add(self, st: dict):
        self.n_frames += 1
        self.y_hist += st.pop("_y_hist")
        self.s_hist += st.pop("_s_hist")
        sig = st.pop("_sig", None)
        for k, v in st.items():
            if k in ("n_pixels",) or v is None:
                continue
            if k in ("black_point", "white_point"):
                tgt = self.black if k == "black_point" else self.white
                for i in range(3):
                    tgt[i] += v[i]
                self.cnt[k] = self.cnt.get(k, 0) + 1
            else:
                self.sum[k] = self.sum.get(k, 0.0) + float(v)
                self.cnt[k] = self.cnt.get(k, 0) + 1
        if sig:
            for name, s in sig.items():
                acc = self.sig.setdefault(
                    name, {"frames_seen": 0, "frames_detected": 0, "dE": [],
                           "cov": [], "rgb": [], "npx": []})
                acc["frames_seen"] += 1
                acc["npx"].append(s.get("n_sampled_px", 0))
                if s["deltaE"] is not None:
                    acc["frames_detected"] += 1
                    acc["dE"].append(s["deltaE"])
                    acc["cov"].append(s["coverage"])
                    acc["rgb"].append(s["mean_rgb"])

    def result(self) -> dict:
        n = max(1, self.n_frames)
        r = dict(self.meta)
        r["n_frames"] = self.n_frames
        r["y_p5"] = hist_percentile(self.y_hist, 0, 1.0, 5)
        r["y_p50"] = hist_percentile(self.y_hist, 0, 1.0, 50)
        r["y_p99"] = hist_percentile(self.y_hist, 0, 1.0, 99)
        r["sat_p50"] = hist_percentile(self.s_hist, 0, 0.01, 50)
        for k in ("colourfulness", "lit_c_p50", "lit_c_p90", "vignette"):
            r[k] = (self.sum[k] / self.cnt[k]) if self.cnt.get(k) else None
        nb = max(1, self.cnt.get("black_point", 1))
        nw = max(1, self.cnt.get("white_point", 1))
        r["black_point"] = [round(v / nb, 1) for v in self.black]
        r["white_point"] = [round(v / nw, 1) for v in self.white]
        if self.sig:
            r["signature"] = {}
            for name, acc in self.sig.items():
                if acc["frames_detected"]:
                    r["signature"][name] = {
                        "deltaE_mean": round(float(np.mean(acc["dE"])), 2),
                        "deltaE_max": round(float(np.max(acc["dE"])), 2),
                        "coverage_mean": round(float(np.mean(acc["cov"])), 4),
                        "mean_rgb": [round(float(v), 1) for v in
                                     np.mean(acc["rgb"], axis=0)],
                        "frames_detected": acc["frames_detected"],
                        "frames_seen": acc["frames_seen"],
                        "masked_sampled_px_mean": round(float(np.mean(acc["npx"])), 1)}
                else:
                    r["signature"][name] = {
                        "deltaE_mean": None, "frames_detected": 0,
                        "frames_seen": acc["frames_seen"],
                        "note": "not detected inside DeltaE ball on any frame"}
        return r


# ── shots / cast loading ────────────────────────────────────────────────────
def load_shots(path: str | None, duration: float) -> list[dict]:
    if not path:
        return [{"id": "film", "start": 0.0, "end": duration or 1e9,
                 "atmosphere": None}]
    data = json.load(open(path))
    shots = []
    if isinstance(data, dict) and "segments" in data:
        for s in data["segments"]:
            shots.append({"id": s["id"], "start": float(s["startS"]),
                          "end": float(s["endS"]),
                          "atmosphere": s.get("atmosphere")})
    elif isinstance(data, dict) and "lines" in data:
        for ln in data["lines"]:
            shots.append({"id": f"L{ln.get('i', len(shots))}",
                          "start": float(ln["start"]), "end": float(ln["end"]),
                          "atmosphere": None})
    elif isinstance(data, list):
        for s in data:
            shots.append({"id": s["id"], "start": float(s["start"]),
                          "end": float(s["end"]),
                          "atmosphere": s.get("atmosphere")})
    else:
        raise ValueError(f"unrecognised shots file shape: {path}")
    return sorted(shots, key=lambda s: s["start"])


def load_cast(path: str | None):
    if not path:
        return None, None
    data = json.load(open(path))
    cast_lab, authored = [], {}
    for ch in data["characters"]:
        for field, hexv in ch["colours"].items():
            lab = rgb_to_lab(hex_to_rgb(hexv).reshape(1, 3))[0]
            cast_lab.append((f"{ch['name']}:{field}", lab))
        authored[ch["name"]] = {"colours": ch["colours"]}
    return cast_lab, authored


# ── scan ────────────────────────────────────────────────────────────────────
def scan(args) -> dict:
    global SIG_DE
    SIG_DE = args.sig_de
    cast_lab, authored = load_cast(args.cast)
    inputs = args.inputs
    is_stills = args.stills or all(
        os.path.splitext(p)[1].lower() in (".jpg", ".jpeg", ".png")
        for p in inputs)
    result: dict = {"film": args.film or (os.path.basename(inputs[0])
                                          if len(inputs) == 1 else "stills"),
                    "renderer": args.renderer, "inputs": inputs,
                    "sampling": {}, "shots": []}
    accs: dict[str, ShotAcc] = {}
    film_acc: ShotAcc | None = None
    total_frames = 0
    for path in inputs:
        info = probe(path)
        dur = info["duration_s"] or (1.0 / max(info["fps"], 1e-9)
                                     if is_stills else 0.0)
        shots = load_shots(args.shots if not is_stills else None,
                           dur if not is_stills else 1.0)
        if is_stills:
            # one still = one shot-sample; timestamp from t<sec> in the name
            base = os.path.basename(path)
            shots = [{"id": os.path.splitext(base)[0], "start": 0.0,
                      "end": 1e9, "atmosphere": args.atmosphere}]
        for meta in shots:
            key = meta["id"] if not is_stills else f"{path}"
            if key not in accs:
                m = dict(meta)
                if is_stills:
                    m["source_still"] = path
                accs[key] = ShotAcc(m)
        film_acc = film_acc or ShotAcc({"id": "film", "start": 0.0,
                                        "end": dur, "atmosphere": None})
        stride = 1 if is_stills else args.every
        for idx, sec, frame in iter_frames(path, stride=stride):
            total_frames += 1
            st = frame_stats(frame, args.pixel_stride, args.caption_mask,
                             cast_lab)
            if is_stills:
                accs[path].add(dict(st))
                film_acc.add({k: v for k, v in st.items()})
            else:
                owner = None
                for meta in shots:
                    if meta["start"] <= sec < meta["end"]:
                        owner = meta["id"]
                        break
                if owner is None and shots:
                    owner = shots[-1]["id"] if sec >= shots[-1]["start"] else shots[0]["id"]
                accs[owner].add(dict(st))
                film_acc.add({k: v for k, v in st.items()})
    result["shots"] = [a.result() for a in accs.values() if a.n_frames > 0]
    fr = film_acc.result()
    fr.pop("id", None)
    result["film_stats"] = fr
    result["shots_verified"] = bool(not is_stills and args.shots)
    result["sampling"] = {
        "mode": "stills" if is_stills else "video",
        "frame_stride": 1 if is_stills else args.every,
        "pixel_stride": args.pixel_stride,
        "caption_mask_fraction": args.caption_mask,
        "n_frames_scanned": total_frames,
        "signature_dE_radius": SIG_DE}
    if authored:
        result["cast_authored"] = authored
    if args.bands:
        result["band_verdicts"] = check_bands(result, json.load(open(args.bands)))
    return result


def check_bands(scan_result: dict, bands: dict) -> list[dict]:
    verdicts = []
    for shot in scan_result["shots"] + [dict(scan_result["film_stats"], id="film")]:
        stratum = shot.get("atmosphere") or "ALL"
        band = bands.get("bands", {}).get(stratum) or bands.get("bands", {}).get("ALL")
        used = stratum if stratum in bands.get("bands", {}) else "ALL"
        if band is None:
            verdicts.append({"shot": shot["id"], "stratum": stratum,
                             "verdict": "UNBANDED"})
            continue
        status = band["status"]
        renderer_note = ""
        if band.get("renderer") and scan_result.get("renderer") \
                and band["renderer"] != scan_result["renderer"]:
            renderer_note = (f"band renderer={band['renderer']} vs film "
                             f"renderer={scan_result['renderer']}: UNVALIDATED "
                             "on this renderer (§7.2)")
        out_metrics = []
        for m, (lo, hi) in band["intervals"].items():
            v = shot.get(m)
            if v is not None and (v < lo or v > hi):
                out_metrics.append(f"{m}={v:.2f} outside [{lo:.2f},{hi:.2f}]")
        verdicts.append({
            "shot": shot["id"], "stratum": used,
            "verdict": ("WARN-UNCALIBRATED-SPARSE" if status != "NORMATIVE"
                        else "WARN") if out_metrics else
                       ("IN-BAND (sparse, WARN-only)" if status != "NORMATIVE"
                        else "IN-BAND"),
            "out_of_band": out_metrics, "renderer_note": renderer_note})
    return verdicts


# ── bands builder ───────────────────────────────────────────────────────────
def build_bands(scan_files: list[str]) -> dict:
    """Aggregate scan results into per-stratum bands with A3 provenance."""
    strata: dict[str, dict] = {}
    for path in scan_files:
        res = json.load(open(path))
        film = res["film"]
        renderer = res.get("renderer")
        sampling = json.dumps(res.get("sampling", {}), sort_keys=True)
        verified = res.get("shots_verified", False)
        for shot in res["shots"]:
            stratum = shot.get("atmosphere") or "ALL"
            for key in {stratum, "ALL"}:
                s = strata.setdefault(key, {"films": {}, "renderer": renderer,
                                            "sampling": set(), "values": {},
                                            "verified": True})
                s["verified"] = s["verified"] and verified
                s["films"].setdefault(film, {"shots": 0, "frames": 0})
                s["films"][film]["shots"] += 1
                s["films"][film]["frames"] += shot.get("n_frames", 0)
                s["sampling"].add(sampling)
                if s["renderer"] != renderer:
                    s["renderer"] = "mixed"
                for m in METRICS:
                    if shot.get(m) is not None:
                        s["values"].setdefault(m, []).append(float(shot[m]))
    bands = {}
    for stratum, s in strata.items():
        films = s["films"]
        n_films = len(films)
        credible = n_films >= CRED_MIN_FILMS and all(
            f["shots"] >= CRED_MIN_SHOTS_PER_FILM for f in films.values()) \
            and s["verified"]
        sparse_reason = None
        if not credible:
            if not s["verified"]:
                sparse_reason = ("contributing scans are stills / unverified "
                                 "shot samples: distinct-shot counts per film "
                                 "cannot be certified (§7 A3)")
            elif n_films < CRED_MIN_FILMS:
                sparse_reason = f"only {n_films} film(s) in-stratum (< {CRED_MIN_FILMS})"
            else:
                sparse_reason = "some film contributes < 5 distinct shots in-stratum"
        intervals = {}
        for m, vals in s["values"].items():
            if len(vals) >= 2:
                lo, hi = np.percentile(vals, [10, 90])
                intervals[m] = [round(float(lo), 3), round(float(hi), 3)]
        bands[stratum] = {
            "status": "NORMATIVE" if credible else "UNCALIBRATED-SPARSE",
            "sparse_reason": sparse_reason,
            "posture": "WARN-only" if not credible else "WARN",
            "films_contributing": sorted(films),
            "n_films": n_films,
            "n_shots": sum(f["shots"] for f in films.values()),
            "shots_per_film": {k: v["shots"] for k, v in films.items()},
            "n_frames": sum(f["frames"] for f in films.values()),
            "sampling_regimes": sorted(s["sampling"]),
            "renderer": s["renderer"],
            "renderer_validation": ("UNVALIDATED on native"
                                    if s["renderer"] == "chrome" else "n/a"),
            "intervals_p10_p90_of_shot_values": intervals,
            "intervals": intervals}
    return {"bands": bands,
            "credibility_bar": f">= {CRED_MIN_FILMS} films AND >= "
                                f"{CRED_MIN_SHOTS_PER_FILM} distinct shots per "
                                "film in-stratum (§7 A3)"}


# ── printing ────────────────────────────────────────────────────────────────
def fmt_row(label: str, r: dict) -> str:
    def g(k, nd=1):
        v = r.get(k)
        return f"{v:.{nd}f}" if isinstance(v, (int, float)) else "  -  "
    return (f"{label:<10} n={r.get('n_frames', 0):>4}  Y' {g('y_p5')}/{g('y_p50')}/"
            f"{g('y_p99')}  blk {r.get('black_point')}  wht {r.get('white_point')}  "
            f"S50 {g('sat_p50', 3)}  CF {g('colourfulness')}  C* {g('lit_c_p50')}/"
            f"{g('lit_c_p90')}  vig {g('vignette', 2)}")


def print_scan(res: dict):
    s = res["sampling"]
    print(f"FILM {res['film']}  renderer={res['renderer']}  sampling={s}")
    print(fmt_row("FILM", res["film_stats"]))
    for shot in res["shots"]:
        atm = f" [{shot['atmosphere']}]" if shot.get("atmosphere") else ""
        print(fmt_row(shot["id"], shot) + atm)
        for name, sig in (shot.get("signature") or {}).items():
            print(f"    sig {name}: dE_mean={sig.get('deltaE_mean')} "
                  f"dE_max={sig.get('deltaE_max')} cov={sig.get('coverage_mean')} "
                  f"rgb={sig.get('mean_rgb')} det={sig.get('frames_detected')}/"
                  f"{sig.get('frames_seen')}")
    for v in res.get("band_verdicts", []):
        print(f"  BAND {v['shot']}: {v['verdict']} {v.get('out_of_band', '')} "
              f"{v.get('renderer_note', '')}")


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sc = sub.add_parser("scan")
    sc.add_argument("inputs", nargs="+")
    sc.add_argument("--shots")
    sc.add_argument("--cast")
    sc.add_argument("--bands")
    sc.add_argument("--film")
    sc.add_argument("--renderer", default="unknown")
    sc.add_argument("--atmosphere")
    sc.add_argument("--stills", action="store_true")
    sc.add_argument("--every", type=int, default=15,
                    help="video frame stride (default 15 = 2 fps at 30 fps)")
    sc.add_argument("--pixel-stride", type=int, default=2)
    sc.add_argument("--caption-mask", type=float, default=0.15)
    sc.add_argument("--sig-dE", type=float, default=20.0, dest="sig_de")
    sc.add_argument("--out")
    bd = sub.add_parser("bands")
    bd.add_argument("inputs", nargs="+")
    bd.add_argument("--out")
    args = ap.parse_args()
    if args.cmd == "scan":
        res = scan(args)
        print_scan(res)
        if args.out:
            json.dump(res, open(args.out, "w"), indent=1)
            print(f"wrote {args.out}")
    else:
        bands = build_bands(args.inputs)
        for stratum, b in bands["bands"].items():
            print(f"BAND {stratum}: {b['status']} films={b['films_contributing']} "
                  f"n_films={b['n_films']} n_shots={b['n_shots']} "
                  f"n_frames={b['n_frames']} renderer={b['renderer']} "
                  f"({b['renderer_validation']}) intervals={b['intervals']}")
        if args.out:
            json.dump(bands, open(args.out, "w"), indent=1)
            print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
