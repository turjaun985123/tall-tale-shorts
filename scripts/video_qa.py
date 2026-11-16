#!/usr/bin/env python3
"""Gate V — every-frame scan of a MASTER MP4 (P1a, Seat 2).

Detects black / white / frozen / pop frames and reports held-% over the
master MP4 only. Streaming decode: frames are yielded one at a time and
only per-frame scalar statistics are retained — a film is never loaded
into memory whole.

Decode interface (shared, P1a board): the canonical decoder is
``scripts/frame_decode.py`` exposing ``iter_frames(path)`` ->
``(frame_index, seconds, numpy RGB array)``, owned by Seat 1. This tool
imports it when present; until it lands, a private fallback with the
identical signature is used (see ``_fallback_iter_frames``). There is
exactly one swappable import point: ``iter_frames`` below.

Planned exemptions are NEVER hand-written. ``--generate-planned PROJECT``
derives ``planned.json`` from staged project data only:

  * shot ranges / authored cuts  <- native/film.json ``segments``
    (fallback: data/lines.json line starts at the project cut rule)
  * fades                        <- native/scenes/film/*.scene.json
    ``shot.fades`` {in,out}; the pair is a film-global fade, so ``in``
    applies at the first segment's start and ``out`` at the last
    segment's end (the same pair is transcribed into both boundary
    scenes of the Onoda project; src/main.ts applies it on film time)
  * flashes / crossfades / kicks <- scene ``shot.flash`` / ``shot.xfade``
    / ``shot.crossfade`` / ``shot.kicks`` fields IF a project declares
    them. A feature that cannot be derived is not exempted.

If no planned.json exists (or generation fails) the scan still runs with
exemptions ABSENT — stricter, never a silent pass (b2-18 fail posture).

Verdict contract (b2-18 V1 / b4-36 T-29-1): prints exactly one line
``VIDEO QA: PASS`` or ``VIDEO QA: FAIL`` plus detector counts and the
exempted-frame count. Exit 0 = PASS, 1 = FAIL, 3 = could-not-run.

Detector thresholds are named constants below. They are the reference
starting values of b2-18 §2 / the reference short_qa.py, tagged
REF-PROVISIONAL: uncalibrated on our films, frozen for this phase —
a PASS against thresholds tuned after seeing a film is not a pass.

Usage:
  python3 scripts/video_qa.py MASTER.mp4 [--planned planned.json]
                               [--out report.json]
  python3 scripts/video_qa.py --generate-planned PROJECT_DIR
                               [--planned-out planned.json]
"""
import argparse
import json
import math
import os
import sys
import time

import numpy as np

# --- Detector thresholds (REF-PROVISIONAL, b2-18 starting values) -----------
BLACK_LUMA_MAX = 0.04    # luma mean (0..1, Rec.709) below this -> black frame
WHITE_LUMA_MIN = 0.93    # luma mean (0..1, Rec.709) above this -> white frame
FROZEN_DIFF_MAX = 0.02   # mean abs frame diff (0..255 scale) below -> no motion
FROZEN_MIN_RUN = 12      # consecutive low diffs (>=0.4 s @30fps) -> frozen span
POP_FACTOR = 3.0         # pop: diff > POP_FACTOR * local median + POP_OFFSET
POP_OFFSET = 1.0         # (0..255 scale), local median over +/- POP_WINDOW diffs
POP_WINDOW = 8
HELD_DIFF_MAX = 0.3      # diff below this counts toward held-% (report only)
LUMA_WEIGHTS = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)

EXIT_PASS, EXIT_FAIL, EXIT_BLOCKED = 0, 1, 3


# --- Shared decode: the phase's ONE decoder ---------------------------------
# Exactly one decoder exists in this phase: Seat 1's scripts/frame_decode.py.
# Coordinator integration (2026-11-16, per audit p1a-07 disposition (ii)):
# the former private fallback was REMOVED — it was signature-identical but
# not behaviour-identical (it downscaled to 180px, which moved detector
# counts: pop 36 vs 34 in Seat 2's own cross-check). If the shared module
# is ever missing, Gate V now fails loudly instead of silently emitting
# different-resolution numbers under the same verdict contract.
try:
    from frame_decode import iter_frames as _shared_iter_frames  # noqa: E402

    def iter_frames(path):
        yield from _shared_iter_frames(path)

    DECODE_SOURCE = "scripts/frame_decode.py (Seat 1, shared)"
except Exception as _decode_exc:  # canonical decoder absent — never substitute
    _DECODE_ERROR = _decode_exc

    def iter_frames(path):
        raise RuntimeError(
            "Gate V requires the shared decoder scripts/frame_decode.py; "
            f"its import failed: {_DECODE_ERROR}") from _DECODE_ERROR

    DECODE_SOURCE = "UNAVAILABLE (shared frame_decode.py import failed)"


# --- planned.json generation (staged data only, no hand-written allowlist) ---
def _frames(seconds, fps):
    return int(round(seconds * fps))


def generate_planned(project):
    """Derive planned exemptions from a project's staged data.

    Returns (planned_dict, notes). Exemption sets are per-detector lists
    of [start_frame, end_frame] inclusive ranges with a reason each.
    """
    notes, ranges = [], []  # (detectors, a, b, reason)

    def add(detectors, a, b, reason):
        if b >= a:
            ranges.append({"detectors": detectors, "from": int(a),
                           "to": int(b), "reason": reason})

    script_path = os.path.join(project, "script.json")
    script = {}
    if os.path.exists(script_path):
        script = json.load(open(script_path))

    film_path = os.path.join(project, "native", "film.json")
    segments, fps = [], None
    if os.path.exists(film_path):
        film = json.load(open(film_path))
        segments = film.get("segments", [])
        fps = film.get("fps")
        notes.append(f"shot ranges from native/film.json "
                     f"({len(segments)} segments)")
    if not segments:
        lines_path = os.path.join(project, "data", "lines.json")
        if os.path.exists(lines_path):
            lines = json.load(open(lines_path))
            fps = fps or 30
            starts = [ln["start"] - 0.06 for ln in lines["lines"]]
            dur = lines["duration"]
            for i, s in enumerate(starts):
                e = starts[i + 1] if i + 1 < len(starts) else dur
                segments.append({"id": f"line{i}", "startFrame": _frames(s, fps),
                                 "endFrame": _frames(e, fps)})
            notes.append(f"shot ranges FALLBACK from data/lines.json cut rule "
                         f"({len(segments)} lines); no native/film.json")
    if not segments:
        raise RuntimeError("no staged shot data found "
                           "(native/film.json segments / data/lines.json)")

    # Authored cuts: a pop on the first frame of a shot is the cut itself.
    for seg in segments:
        a = int(seg["startFrame"])
        if a > 0:
            add(["pop"], a, a, f"authored cut at shot {seg['id']}")

    # Scene-declared features: fades / flashes / crossfades / kicks.
    scene_glob = os.path.join(project, "native", "scenes", "film",
                              "*.scene.json")
    import glob as _glob
    scene_files = sorted(_glob.glob(scene_glob))
    declared = {"flash": 0, "xfade": 0, "crossfade": 0, "kicks": 0}
    fades_seen = []
    for path in scene_files:
        scene = json.load(open(path))
        shot = scene.get("shot", {})
        seg = next((s for s in segments
                    if s["id"].lower() == str(shot.get("id", "")).lower()),
                   None)
        if seg is None:
            continue
        a0, b0 = int(seg["startFrame"]), int(seg["endFrame"]) - 1
        if shot.get("fades"):
            fades_seen.append((seg, shot["fades"]))
        for key, dets in (("flash", ["white", "pop"]),
                          ("xfade", ["pop", "black", "white"]),
                          ("crossfade", ["pop", "black", "white"])):
            if shot.get(key):
                declared[key] += 1
                for rng in (shot[key] if isinstance(shot[key], list)
                            else [shot[key]]):
                    fa, fb = (rng if isinstance(rng, (list, tuple))
                              else (a0 + _frames(rng.get("at", 0), fps),
                                    a0 + _frames(rng.get("at", 0)
                                                 + rng.get("dur", 0.1), fps)))
                    add(dets, fa, fb, f"scene-declared {key} in {shot['id']}")
        if shot.get("kicks"):
            declared["kicks"] += 1
            for k in shot["kicks"]:
                fk = a0 + _frames(k if isinstance(k, (int, float))
                                  else k.get("at", 0), fps)
                add(["pop"], fk - 1, fk + 1,
                    f"scene-declared kick in {shot['id']}")
    # Fades are film-global (see module docstring): in -> film start,
    # out -> film end. Identical pairs on interior scenes are the same
    # film fade transcribed, not per-shot fades, and are NOT applied.
    if fades_seen:
        pair = fades_seen[0][1]
        if all(f == pair for _, f in fades_seen):
            first, last = segments[0], segments[-1]
            add(["black", "white", "pop"], int(first["startFrame"]),
                int(first["startFrame"]) + _frames(pair["in"], fps) - 1,
                f"staged fade-in {pair['in']}s (scene shot.fades)")
            add(["black", "white", "pop"],
                int(last["endFrame"]) - _frames(pair["out"], fps),
                int(last["endFrame"]) - 1,
                f"staged fade-out {pair['out']}s (scene shot.fades)")
            notes.append(f"fades: film-global pair {pair} declared in "
                         f"{len(fades_seen)} boundary scene(s); applied at "
                         f"film start/end only")
        else:
            for seg, f in fades_seen:
                add(["black", "white", "pop"], int(seg["startFrame"]),
                    int(seg["startFrame"]) + _frames(f["in"], fps) - 1,
                    f"staged fade-in {f['in']}s in {seg['id']}")
                add(["black", "white", "pop"],
                    int(seg["endFrame"]) - _frames(f["out"], fps),
                    int(seg["endFrame"]) - 1,
                    f"staged fade-out {f['out']}s in {seg['id']}")
            notes.append(f"fades: per-shot pairs in {len(fades_seen)} scene(s)")
    for key, count in declared.items():
        notes.append(f"scene-declared {key}: {count} "
                     f"({'exempted' if count else 'none staged — not exempted'})")
    if script:
        notes.append(f"script.json lead={script.get('lead')} outro="
                     f"{script.get('outro')}: timing only, declares no fade "
                     f"— generates no exemption on its own")

    planned = {
        "generated_by": "scripts/video_qa.py --generate-planned",
        "project": os.path.abspath(project),
        "fps": fps,
        "shots": [{"id": s["id"], "from": int(s["startFrame"]),
                   "to": int(s["endFrame"]) - 1} for s in segments],
        "ranges": ranges,
        "notes": notes,
    }
    return planned


def load_exemptions(planned):
    """planned dict -> {detector: set(frames)}, plus union set."""
    per = {"black": set(), "white": set(), "frozen": set(), "pop": set()}
    for r in planned.get("ranges", []):
        for det in r["detectors"]:
            per[det].update(range(int(r["from"]), int(r["to"]) + 1))
    union = set().union(*per.values()) if per else set()
    return per, union


# --- The scan -----------------------------------------------------------------
def scan(path, planned=None):
    per_ex, union_ex = (load_exemptions(planned) if planned
                        else ({k: set() for k in
                               ("black", "white", "frozen", "pop")}, set()))
    luma_means, diffs = [], []          # scalars only — never frames
    prev = None
    n = 0
    frame_shape = None
    t0 = time.time()
    for idx, _sec, frame in iter_frames(path):
        if frame_shape is None:
            frame_shape = list(frame.shape)
        f32 = frame.astype(np.float32)
        luma_means.append(float((f32 @ LUMA_WEIGHTS).mean() / 255.0))
        if prev is not None:
            diffs.append(float(np.abs(
                frame.astype(np.int16) - prev.astype(np.int16)).mean()))
        prev = frame.copy()  # one frame retained, overwritten each step
        n = idx + 1
    elapsed = time.time() - t0
    if n == 0:
        raise RuntimeError(f"decoded 0 frames from {path}")

    black_all = [i for i, m in enumerate(luma_means) if m < BLACK_LUMA_MAX]
    white_all = [i for i, m in enumerate(luma_means) if m > WHITE_LUMA_MIN]
    black = [i for i in black_all if i not in per_ex["black"]]
    white = [i for i in white_all if i not in per_ex["white"]]

    # Frozen: runs of >= FROZEN_MIN_RUN consecutive low diffs. A run over
    # diffs [s, e) covers frames s..e; exempt only if EVERY frame of the
    # span is exempt for frozen (generator emits none today — declared
    # holds are not derivable from Onoda staged data, see finding).
    frozen_spans, run_start = [], None
    for i, d in enumerate(diffs):
        if d < FROZEN_DIFF_MAX:
            run_start = i if run_start is None else run_start
        else:
            if run_start is not None and i - run_start >= FROZEN_MIN_RUN:
                frozen_spans.append([run_start, i])
            run_start = None
    if run_start is not None and len(diffs) - run_start >= FROZEN_MIN_RUN:
        frozen_spans.append([run_start, len(diffs)])
    frozen = [s for s in frozen_spans
              if not all(f in per_ex["frozen"] for f in range(s[0], s[1] + 1))]
    frozen_frames = sum(b - a + 1 for a, b in frozen)

    # Pops: diff[i] is the transition INTO frame i+1.
    pops = []
    for i, d in enumerate(diffs):
        lo, hi = max(0, i - POP_WINDOW), min(len(diffs), i + POP_WINDOW + 1)
        med = float(np.median(diffs[lo:hi]))
        if d > POP_FACTOR * med + POP_OFFSET and (i + 1) not in per_ex["pop"]:
            pops.append(i + 1)

    held = int(sum(1 for d in diffs if d < HELD_DIFF_MAX))
    exempt_hits = {
        "black": sum(1 for i in black_all if i in per_ex["black"]),
        "white": sum(1 for i in white_all if i in per_ex["white"]),
        "pop": sum(1 for i in range(len(diffs))
                   if diffs[i] > POP_FACTOR * float(np.median(
                       diffs[max(0, i - POP_WINDOW):
                             min(len(diffs), i + POP_WINDOW + 1)]))
                   + POP_OFFSET and (i + 1) in per_ex["pop"]),
    }
    counts = {"black": len(black), "white": len(white),
              "frozen_spans": len(frozen), "frozen_frames": frozen_frames,
              "pop": len(pops)}
    verdict = "FAIL" if any((black, white, frozen, pops)) else "PASS"
    return {
        "file": os.path.abspath(path), "n_frames": n,
        "n_films": 1, "n_shots": (len(planned["shots"]) if planned else None),
        "decode": DECODE_SOURCE, "frame_shape_hwc": frame_shape,
        "seconds_scanned": None, "elapsed_s": round(elapsed, 2),
        "thresholds": {
            "BLACK_LUMA_MAX": BLACK_LUMA_MAX, "WHITE_LUMA_MIN": WHITE_LUMA_MIN,
            "FROZEN_DIFF_MAX": FROZEN_DIFF_MAX,
            "FROZEN_MIN_RUN": FROZEN_MIN_RUN, "POP_FACTOR": POP_FACTOR,
            "POP_OFFSET": POP_OFFSET, "POP_WINDOW": POP_WINDOW,
            "HELD_DIFF_MAX": HELD_DIFF_MAX,
            "provenance": "REF-PROVISIONAL (b2-18 starting values)"},
        "counts": counts,
        "held_frames": held,
        "held_pct": round(100.0 * held / max(1, len(diffs)), 2),
        "exempted_frames": len(union_ex),
        "exempted_hits": exempt_hits,
        "exemptions": ("generated planned.json" if planned else
                       "ABSENT — scan ran stricter (no planned.json)"),
        "defects": {"black": black[:50], "white": white[:50],
                    "frozen_spans": frozen[:20], "pop": pops[:50]},
        "verdict": verdict,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="Gate V — master MP4 scan")
    ap.add_argument("video", nargs="?", help="master MP4 to scan")
    ap.add_argument("--planned", help="generated planned.json to consume")
    ap.add_argument("--out", help="write the full report JSON here")
    ap.add_argument("--generate-planned", metavar="PROJECT",
                    help="generate planned.json from a project's staged data")
    ap.add_argument("--planned-out", help="planned.json output path "
                    "(default: PROJECT/planned.json)")
    args = ap.parse_args(argv)

    if args.generate_planned:
        try:
            planned = generate_planned(args.generate_planned)
        except Exception as e:
            print(f"VIDEO QA: could not generate planned.json: {e}",
                  file=sys.stderr)
            return EXIT_BLOCKED
        out = args.planned_out or os.path.join(args.generate_planned,
                                               "planned.json")
        with open(out, "w") as fh:
            json.dump(planned, fh, indent=1)
        print(f"planned.json written: {out} "
              f"({len(planned['ranges'])} ranges, "
              f"{len(planned['shots'])} shots)")
        for note in planned["notes"]:
            print(f"  note: {note}")
        return EXIT_PASS

    if not args.video:
        ap.print_usage(sys.stderr)
        return EXIT_BLOCKED
    planned = None
    if args.planned:
        try:
            planned = json.load(open(args.planned))
        except Exception as e:
            print(f"VIDEO QA: planned.json unreadable ({e}); "
                  f"running with exemptions ABSENT", file=sys.stderr)
    try:
        rep = scan(args.video, planned)
    except Exception as e:
        print(f"VIDEO QA: could not run: {e}", file=sys.stderr)
        return EXIT_BLOCKED

    c = rep["counts"]
    print(f"frames scanned: n={rep['n_frames']} "
          f"(n_films=1, n_shots={rep['n_shots']}) in {rep['elapsed_s']}s "
          f"via {rep['decode']}; exemptions: {rep['exemptions']}")
    print(f"detectors: black={c['black']} white={c['white']} "
          f"frozen_spans={c['frozen_spans']} "
          f"(frozen_frames={c['frozen_frames']}) pop={c['pop']} "
          f"held={rep['held_frames']} ({rep['held_pct']}%)")
    print(f"exempted frames: {rep['exempted_frames']} "
          f"(hits suppressed: black={rep['exempted_hits']['black']} "
          f"white={rep['exempted_hits']['white']} "
          f"pop={rep['exempted_hits']['pop']})")
    if rep["defects"]["black"]:
        print(f"  black frames: {rep['defects']['black']}")
    if rep["defects"]["white"]:
        print(f"  white frames: {rep['defects']['white']}")
    if rep["defects"]["frozen_spans"]:
        print(f"  frozen spans: {rep['defects']['frozen_spans']}")
    if rep["defects"]["pop"]:
        print(f"  pop frames: {rep['defects']['pop']}")
    print(f"VIDEO QA: {rep['verdict']}")
    if args.out:
        with open(args.out, "w") as fh:
            json.dump(rep, fh, indent=1)
    return EXIT_PASS if rep["verdict"] == "PASS" else EXIT_FAIL


if __name__ == "__main__":
    sys.exit(main())
