#!/usr/bin/env python3
"""frame_decode.py — shared streaming frame decoder for the v7 instruments.

ONE decoder for the whole phase (BOARD-P1A shared interface): Seat 1's
colour_check.py and Seat 2's Gate V (video_qa.py) both decode through here.

    from frame_decode import iter_frames
    for frame_index, seconds, rgb in iter_frames(path):
        ...  # rgb: numpy uint8 array, shape (H, W, 3), sRGB

Frames are yielded ONE AT A TIME from an ffmpeg rawvideo pipe; a film is
never loaded into memory (this VM has ~6.7 GiB RAM; a 60 s 1080x1920 film
is ~11 GB decoded). The yielded array is a fresh copy per frame, so the
caller may keep or mutate it safely.

Optional keyword arguments (defaults preserve the bare interface):
  stride=N     yield every Nth frame (frame_index still counts source frames)
  max_frames=N stop after N yielded frames
  fps          override the probed frame rate (seconds = frame_index / fps)

Still images (jpg/png/...) are supported: ffprobe reports no video stream
duration and ffmpeg emits exactly one frame, yielded as frame 0 at 0.0 s.

Requires: ffmpeg + ffprobe on PATH, numpy.
"""
from __future__ import annotations

import json
import subprocess
import sys

import numpy as np

__all__ = ["probe", "iter_frames"]


def probe(path: str) -> dict:
    """Return {width, height, fps, duration_s, n_frames|None} for a video or still."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height,avg_frame_rate,r_frame_rate,nb_frames",
         "-show_entries", "format=duration", "-of", "json", path],
        capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(f"ffprobe failed for {path}: {out.stderr.strip()}")
    data = json.loads(out.stdout)
    if not data.get("streams"):
        raise RuntimeError(f"no video stream in {path}")
    st = data["streams"][0]
    fps = 0.0
    for key in ("avg_frame_rate", "r_frame_rate"):
        num, _, den = str(st.get(key, "0/1")).partition("/")
        try:
            if float(den or 1) > 0:
                fps = float(num) / float(den or 1)
        except ValueError:
            pass
        if fps > 0:
            break
    dur = float(data.get("format", {}).get("duration") or 0.0)
    nb = st.get("nb_frames")
    n_frames = int(nb) if nb and str(nb).isdigit() else None
    if n_frames is None and fps > 0 and dur > 0:
        n_frames = int(round(dur * fps))
    return {"width": int(st["width"]), "height": int(st["height"]),
            "fps": fps, "duration_s": dur, "n_frames": n_frames}


def iter_frames(path: str, *, stride: int = 1, max_frames: int | None = None,
                fps: float | None = None):
    """Yield (frame_index, seconds, rgb_uint8_HxWx3) one frame at a time."""
    if stride < 1:
        raise ValueError("stride must be >= 1")
    info = probe(path)
    w, h = info["width"], info["height"]
    rate = fps if fps else (info["fps"] or 30.0)
    frame_bytes = w * h * 3
    cmd = ["ffmpeg", "-v", "error", "-i", path]
    if stride > 1:
        cmd += ["-vf", f"select='not(mod(n\\,{stride}))'", "-vsync", "vfr"]
    cmd += ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    produced = 0
    try:
        while True:
            if max_frames is not None and produced >= max_frames:
                break
            buf = proc.stdout.read(frame_bytes)
            if len(buf) < frame_bytes:
                break
            idx = produced * stride
            frame = np.frombuffer(buf, dtype=np.uint8).reshape(h, w, 3).copy()
            yield idx, idx / rate, frame
            produced += 1
    finally:
        try:
            proc.stdout.close()
        except Exception:
            pass
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
    err = proc.stderr.read().decode("utf-8", "replace").strip() if proc.stderr else ""
    if produced == 0 and err:
        raise RuntimeError(f"ffmpeg decoded no frames from {path}: {err}")


if __name__ == "__main__":  # smoke: python3 frame_decode.py FILE [STRIDE]
    p = sys.argv[1]
    s = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    n = 0
    last = None
    for idx, sec, fr in iter_frames(p, stride=s):
        n += 1
        last = (idx, round(sec, 2), fr.shape, str(fr.dtype), int(fr.mean()))
    print(f"probe: {probe(p)}")
    print(f"yielded {n} frames at stride {s}; last: {last}")
