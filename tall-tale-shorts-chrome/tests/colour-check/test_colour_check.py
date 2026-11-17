#!/usr/bin/env python3
"""Tests for scripts/colour_check.py + scripts/frame_decode.py.

Synthetic-artefact tests (no corpus files needed): build tiny videos/stills
with ffmpeg, then assert the instruments measure what was put in.

Run:  python3 tests/colour-check/test_colour_check.py
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = os.path.join(HERE, "..", "..", "scripts")
sys.path.insert(0, SCRIPTS)

import numpy as np  # noqa: E402
from frame_decode import iter_frames, probe  # noqa: E402
import colour_check as cc  # noqa: E402

FAIL = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f"  {detail}" if detail else ""))
    if not cond:
        FAIL.append(name)


def _write(td, name, obj):
    p = os.path.join(td, name)
    json.dump(obj, open(p, "w"))
    return p


def make_video(path, colour, seconds=1.0, size="64x96", fps=10):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi",
                    "-i", f"color=c={colour}:s={size}:r={fps}:d={seconds}",
                    "-pix_fmt", "yuv420p", path], check=True)


with tempfile.TemporaryDirectory() as td:
    # 1. decoder: frame count, shape, seconds, streaming order
    v = os.path.join(td, "red.mp4")
    make_video(v, "0xC81E1E", seconds=1.0)
    info = probe(v)
    frames = list(iter_frames(v))
    check("decode count", len(frames) == 10, f"n={len(frames)} probe={info}")
    check("decode shape", frames[0][2].shape == (96, 64, 3))
    check("decode seconds", abs(frames[-1][1] - 0.9) < 1e-6)
    check("decode stride", len(list(iter_frames(v, stride=5))) == 2)

    # 2. frame stats on a known solid colour (caption mask 0: full frame)
    fr = np.zeros((96, 64, 3), dtype=np.uint8)
    fr[..., 0], fr[..., 1], fr[..., 2] = 200, 30, 30
    st = cc.frame_stats(fr, 1, 0.0, None)
    y_expect = 0.2126 * 200 + 0.7152 * 30 + 0.0722 * 30
    check("Y' solid", abs(st["y_p50"] - y_expect) < 1.5,
          f"got {st['y_p50']:.1f} want {y_expect:.1f}")
    check("black==white on solid",
          np.allclose(st["black_point"], [200, 30, 30], atol=2)
          and np.allclose(st["white_point"], [200, 30, 30], atol=2))
    grey = np.full((96, 64, 3), 128, dtype=np.uint8)
    stg = cc.frame_stats(grey, 1, 0.0, None)
    check("grey colourfulness ~0", stg["colourfulness"] < 1.0,
          f"CF={stg['colourfulness']:.2f}")
    check("grey sat ~0", stg["sat_p50"] < 0.01)

    # 3. ink exclusion: a frame half ink / half dark brown — black point
    #    must come from the brown, not the ink (M2)
    mix = np.zeros((96, 64, 3), dtype=np.uint8)
    mix[:48] = (31, 28, 51)      # ink #1F1C33
    mix[48:] = (40, 26, 14)      # dark brown, darker in Y' than ink? no:
    st2 = cc.frame_stats(mix, 1, 0.0, None)
    bp = np.array(st2["black_point"])
    check("black point excludes ink",
          np.sqrt(((bp - np.array([40, 26, 14.])) ** 2).sum()) < 12,
          f"black_point={st2['black_point']}")

    # 4. signature mask: solid body-colour frame detects with dE ~ 0
    cast_lab, _ = cc.load_cast(_write(td, "cast.json", {
        "characters": [{"name": "t", "colours": {"body": "#C81E1E"}}]}))
    body = np.zeros((96, 64, 3), dtype=np.uint8)
    body[..., 0], body[..., 1], body[..., 2] = 0xC8, 0x1E, 0x1E
    st3 = cc.frame_stats(body, 1, 0.0, cast_lab)
    sig = st3["_sig"]["t:body"]
    check("signature self-detect", sig["deltaE"] is not None and sig["deltaE"] < 3.0,
          f"dE={sig['deltaE']}")

    # 5. bands credibility: stills-only corpus can never be NORMATIVE (A3)
    scan_res = {"film": "f1", "renderer": "chrome", "shots_verified": False,
                "sampling": {"mode": "stills"},
                "shots": [{"id": f"s{i}", "atmosphere": None, "n_frames": 1,
                           "y_p50": 100.0, "y_p5": 10.0, "y_p99": 200.0,
                           "sat_p50": 0.4, "colourfulness": 50.0,
                           "lit_c_p50": 20.0, "lit_c_p90": 30.0,
                           "vignette": 0.9} for i in range(6)]}
    p = _write(td, "s1.json", scan_res)
    bands = cc.build_bands([p, p, p])  # 3 'films' (same file x3 counts once per load)
    allband = bands["bands"]["ALL"]
    check("stills band sparse", allband["status"] == "UNCALIBRATED-SPARSE",
          allband.get("sparse_reason") or "")

    # 6. end-to-end CLI scan of the synthetic video writes JSON
    out = os.path.join(td, "res.json")
    r = subprocess.run([sys.executable, os.path.join(SCRIPTS, "colour_check.py"),
                        "scan", v, "--every", "1", "--caption-mask", "0",
                        "--film", "synthetic", "--renderer", "test",
                        "--out", out], capture_output=True, text=True)
    check("CLI scan exit 0", r.returncode == 0, r.stderr[-300:])
    if r.returncode == 0:
        res = json.load(open(out))
        check("CLI n frames", res["film_stats"]["n_frames"] == 10)
        check("CLI Y' sane", 55 < res["film_stats"]["y_p50"] < 85,
              f"Y'50={res['film_stats']['y_p50']}")

print("RESULT:", "ALL PASS" if not FAIL else f"{len(FAIL)} FAIL: {FAIL}")
sys.exit(1 if FAIL else 0)
