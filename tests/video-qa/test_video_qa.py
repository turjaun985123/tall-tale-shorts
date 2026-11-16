#!/usr/bin/env python3
"""Gate V tests (Seat 2, P1a): synthetic damaged clip must FAIL with every
detector firing; a clean moving clip must PASS; verdict-line format and
exit codes are asserted exactly. Run: python3 tests/video-qa/test_video_qa.py
"""
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..",
                                "scripts"))
import video_qa  # noqa: E402


def make_clip(path, segments):
    """segments: list of lavfi source strings, concatenated at 30 fps."""
    args = ["ffmpeg", "-v", "error", "-y"]
    for src in segments:
        args += ["-f", "lavfi", "-i", src]
    filt = "".join(f"[{i}:v]" for i in range(len(segments))) + \
        f"concat=n={len(segments)}:v=1:a=0,format=yuv420p[v]"
    args += ["-filter_complex", filt, "-map", "[v]", "-r", "30",
             "-c:v", "libx264", "-crf", "18", path]
    subprocess.run(args, check=True, capture_output=True)


def main():
    tmp = tempfile.mkdtemp(prefix="gatev-test-")
    moving = "testsrc2=size=96x160:rate=30:duration=2"
    damaged = os.path.join(tmp, "damaged.mp4")
    # moving 1s | black 1s | solid red 1s (frozen span) | white 0.5s | moving 1s
    make_clip(damaged, [
        moving.replace("duration=2", "duration=1"),
        "color=c=black:size=96x160:rate=30:duration=1",
        "color=c=red:size=96x160:rate=30:duration=1",
        "color=c=white:size=96x160:rate=30:duration=0.5",
        moving.replace("duration=2", "duration=1"),
    ])
    rep = video_qa.scan(damaged, None)
    assert rep["n_frames"] > 100, rep["n_frames"]
    assert rep["counts"]["black"] >= 25, rep["counts"]
    assert rep["counts"]["white"] >= 10, rep["counts"]
    assert rep["counts"]["frozen_spans"] >= 1, rep["counts"]
    assert rep["counts"]["pop"] >= 1, rep["counts"]
    assert rep["verdict"] == "FAIL", rep["verdict"]

    clean = os.path.join(tmp, "clean.mp4")
    make_clip(clean, [moving])
    rep2 = video_qa.scan(clean, None)
    assert rep2["counts"]["black"] == 0 and rep2["counts"]["white"] == 0, \
        rep2["counts"]
    assert rep2["counts"]["frozen_spans"] == 0, rep2["counts"]
    assert rep2["verdict"] == "PASS", rep2

    # Verdict line + exit code through the CLI entry point.
    out = subprocess.run(
        [sys.executable,
         os.path.join(os.path.dirname(__file__), "..", "..", "scripts",
                      "video_qa.py"), damaged],
        capture_output=True, text=True)
    assert out.returncode == 1, out
    assert "\nVIDEO QA: FAIL" in "\n" + out.stdout, out.stdout
    print("video-qa tests: PASS "
          f"(damaged counts={rep['counts']}, clean verdict=PASS)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
