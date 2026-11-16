#!/usr/bin/env python3
"""qa_visual.py — v6 visual QA, render side (Agent 27, Phase 6).

Companion to src/core/qaframes.ts (the state side). The house tools keep
their jobs — capture check audits pixels, capture sheet makes the plain
contact sheet, check.py / the caption audit keep their verdicts. This
tool adds the three things the v6 clip-era pipeline needs around them:

  sheet+        CONTACT-SHEET+: a contact sheet with per-frame state
                annotations BURNED IN from a qaframes state trace
                (review/qa-trace.json style file): shot id, active clip
                names, controller state, gaze residual, wind/env values.
                A reviewer sees the film AND the state that produced it.
                  qa_visual.py sheet+ --frames review/frames \
                      --trace review/trace.json --out review/sheet-plus.jpg

  determinism   THE DETERMINISM GATE: run capture `frames` TWICE as two
                independent processes at sparse timestamps and md5-compare
                every frame. The engine's determinism law (same project +
                params + t = same frame) as a runnable check.
                  qa_visual.py determinism --project ~/proj \
                      --times 2.0,6.5,10.3,10.6
                Exit 0 iff every frame is byte-identical across runs.

  pack-verify   REGRESSION PACK: a manifest (see tools/qa-pack.json)
                listing projects + expected sheet md5s — the golden
                template first. Integration runs it after every merge.
                  qa_visual.py pack-verify --pack tools/qa-pack.json
                  qa_visual.py pack-verify --pack tools/qa-pack.json --update
                An entry with "expectMd5": null is record-only: the run
                reports the observed md5 without a verdict (use --update
                to pin it once a human has blessed the sheet).

LOCK: determinism and pack-verify run captures. The CALLER holds the
render lock (v5-wave/RENDER-QUEUE.md protocol) — this tool never claims
it, and only one of its capture runs executes at a time by construction.
sheet+ runs no capture: it annotates frames that already exist.

Exit codes: 0 = pass / done, 1 = a gate failed, 2 = usage/tool error.
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys

FRAME_RE = re.compile(r"^t(\d+(?:\.\d+)?)\.(?:jpg|png)$")


# ---------------------------------------------------------------------------
# Pure helpers (unit-tested in tests/27/qa_visual.test.py)
# ---------------------------------------------------------------------------

def frame_time(filename):
    """'t6.50.jpg' -> 6.5; anything else -> None."""
    m = FRAME_RE.match(os.path.basename(filename))
    return float(m.group(1)) if m else None


def md5_file(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def nearest_sample(trace, t, tol=None):
    """The trace sample closest to t (within tol if given, else the
    trace's own half-step cadence), or None."""
    samples = trace.get("samples") or []
    if not samples:
        return None
    if tol is None:
        tol = float(trace.get("step", 0.25)) / 2 + 1e-6
    best = min(samples, key=lambda s: abs(float(s["t"]) - t))
    return best if abs(float(best["t"]) - t) <= tol else None


def _fmt(x, nd=2):
    try:
        return f"{float(x):.{nd}f}"
    except (TypeError, ValueError):
        return str(x)


def annotation_lines(sample, t):
    """The burned-in annotation block for one frame, from its trace
    sample. Pure formatting — the trace is the data source (qaframes.ts).
    A missing sample annotates as such: the sheet never invents state."""
    head = f"t={t:.2f}"
    if sample is None:
        return [head + "  (no trace sample)"]
    if sample.get("shot"):
        head += f"  {sample['shot']}"
    lines = [head]
    for c in sample.get("chars", [])[:3]:
        parts = [f"{c.get('id', '?')}:"]
        clips = c.get("clips") or []
        parts.append("+".join(clips) if clips else "(no clips)")
        if c.get("controller"):
            parts.append(f"ctrl {c['controller']}")
        gz = c.get("gaze")
        if gz and gz.get("residualDeg"):
            rx, ry = gz["residualDeg"]
            parts.append(f"gaze Δ{_fmt(rx, 0)}°/{_fmt(ry, 0)}°")
        lines.append(" ".join(parts))
    env = sample.get("env") or {}
    if env:
        lines.append(
            f"env wind {_fmt(env.get('wind'))} gust {_fmt(env.get('gust'))} "
            f"flicker {_fmt(env.get('lightFlicker'))} sun {_fmt(env.get('sunElev'))}"
        )
    return lines


def compare_runs(runs):
    """runs: list of {t: md5}. Returns (ok, rows) where rows are
    (t, [md5 per run], match). A timestamp missing from any run fails."""
    times = sorted({t for r in runs for t in r})
    rows = []
    ok = True
    for t in times:
        md5s = [r.get(t) for r in runs]
        match = all(m == md5s[0] and m is not None for m in md5s)
        ok = ok and match
        rows.append((t, md5s, match))
    return ok, rows


def verify_pack(pack, runner, update=False):
    """runner(project, sheet_cfg) -> observed md5 (may raise).
    Returns (ok, results, new_pack). Pure apart from the runner calls:
    results are dicts {name, status, expected, observed, detail} with
    status PASS / FAIL / OBSERVED (record-only) / ERROR."""
    results = []
    ok = True
    new_pack = json.loads(json.dumps(pack))
    for i, entry in enumerate(pack.get("entries", [])):
        name = entry.get("name", f"entry-{i}")
        expected = entry.get("expectMd5")
        try:
            observed = runner(entry["project"], entry["sheet"])
        except Exception as e:  # capture failed: a result, not a crash
            results.append({"name": name, "status": "ERROR", "expected": expected,
                            "observed": None, "detail": str(e)[:300]})
            ok = False
            continue
        if expected is None:
            status = "OBSERVED"
        elif observed == expected:
            status = "PASS"
        else:
            status = "FAIL"
            ok = False
        results.append({"name": name, "status": status, "expected": expected,
                        "observed": observed, "detail": ""})
        if update:
            new_pack["entries"][i]["expectMd5"] = observed
    return ok, results, new_pack


def load_pack(path):
    with open(path) as f:
        pack = json.load(f)
    if pack.get("format") != "tt-qa-pack":
        raise ValueError(f"{path}: not a tt-qa-pack manifest (format={pack.get('format')!r})")
    for entry in pack.get("entries", []):
        for key in ("name", "project", "sheet"):
            if key not in entry:
                raise ValueError(f"{path}: entry {entry.get('name', '?')!r} missing {key!r}")
        for key in ("out", "step", "cols"):
            if key not in entry["sheet"]:
                raise ValueError(f"{path}: entry {entry['name']!r} sheet missing {key!r}")
    return pack


# ---------------------------------------------------------------------------
# Capture runners (the only impure parts — one capture at a time, always
# through the project's OWN tools/capture_native.mjs, exactly as a human
# runs it — Chrome-replacement wave: the native adapter is the only
# capture backend; its frames/sheet modes take the same positional args)
# ---------------------------------------------------------------------------

def _run_capture(project, args, timeout=1800, env_extra=None):
    env = os.environ.copy()
    env["RENDERER"] = "native"
    if env_extra:
        env.update(env_extra)
    proc = subprocess.run(
        ["node", "tools/capture_native.mjs", *args],
        cwd=project, capture_output=True, text=True, timeout=timeout,
        env=env,
    )
    if proc.returncode != 0:
        tail = (proc.stdout + proc.stderr).strip().splitlines()[-3:]
        raise RuntimeError(f"capture {' '.join(args[:1])} exit {proc.returncode}: {' | '.join(tail)}")
    return proc.stdout


def capture_frames(project, outdir, times, frames_dir=None):
    os.makedirs(outdir, exist_ok=True)
    # D3 (CR-B3-08): never let stale frames from an earlier capture pose
    # as this run's output — clear prior t* frames (jpg and png) first.
    for name in os.listdir(outdir):
        if frame_time(name) is not None:
            os.unlink(os.path.join(outdir, name))
    csv = ",".join(f"{t:.2f}" for t in times)
    # D2 (CR-B3-08): an explicit per-call frames cache keeps independent
    # runs independent — the shared project cache would let run 2 copy
    # run 1's frames and pass the determinism gate by construction.
    extra = {"NATIVE_FRAMES_DIR": frames_dir} if frames_dir else None
    _run_capture(project, ["frames", outdir, csv], env_extra=extra)
    out = {}
    for name in os.listdir(outdir):
        t = frame_time(name)
        if t is not None:
            out[t] = md5_file(os.path.join(outdir, name))
    return out


def _sheet_stamp(path):
    try:
        st = os.stat(path)
        return (st.st_mtime_ns, st.st_size)
    except OSError:
        return None


def run_sheet_md5(project, sheet_cfg):
    out = sheet_cfg["out"]
    if not os.path.isabs(out):
        out = os.path.join(project, out)
    # F-B1 (CR-R2-08): snapshot the target BEFORE capture. The D4
    # handler below may only hash a sheet THIS capture (re)wrote —
    # without the freshness check, a pre-existing sheet (e.g. a
    # Chrome-era review/all.jpg in an unbridged project) was hashed
    # as this run's evidence after the capture failed, and
    # pack-verify reported a false PASS.
    pre = _sheet_stamp(out)
    try:
        _run_capture(project, ["sheet", out, str(sheet_cfg["step"]), str(sheet_cfg["cols"])])
    except RuntimeError:
        # D4 (CR-B3-08): the native sheet mode exits 1 when its telemetry
        # audit is unavailable although the sheet WAS written (the audit
        # is report-only by design). The sheet bytes are this leg's
        # evidence — a missing audit must not swallow the observed MD5.
        now = _sheet_stamp(out)
        if now is None or now == pre or now[1] == 0:
            raise
        print(f"sheet+: note — capture exited non-zero (audit unavailable) but the sheet was written by this capture at {out}; hashing it")
    if not os.path.exists(out):
        raise RuntimeError(f"sheet capture produced no file at {out}")
    return md5_file(out)


# ---------------------------------------------------------------------------
# sheet+ — burn the annotations in with PIL and tile the grid
# ---------------------------------------------------------------------------

def cmd_sheet_plus(args):
    from PIL import Image, ImageDraw, ImageFont

    with open(args.trace) as f:
        trace = json.load(f)
    names = sorted(
        (n for n in os.listdir(args.frames) if frame_time(n) is not None),
        key=frame_time,
    )
    if not names:
        print(f"sheet+: no t<time>.(jpg|png) frames in {args.frames}", file=sys.stderr)
        return 2
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 17)
    except OSError:
        font = ImageFont.load_default()
    tiles = []
    for name in names:
        t = frame_time(name)
        lines = annotation_lines(nearest_sample(trace, t), t)
        im = Image.open(os.path.join(args.frames, name)).convert("RGB")
        w, h = im.size
        scale = args.width / w
        im = im.resize((args.width, max(1, round(h * scale))))
        band = int(17 * 1.45 * len(lines)) + 12
        canvas = Image.new("RGB", (args.width, im.height + band), (0, 0, 0))
        canvas.paste(im, (0, 0))
        d = ImageDraw.Draw(canvas)
        for i, line in enumerate(lines):
            d.text((8, im.height + 6 + i * 24), line, fill=(255, 255, 120) if i == 0 else (235, 235, 235), font=font)
        tiles.append(canvas)
    cols = args.cols
    rows = (len(tiles) + cols - 1) // cols
    tw, th = tiles[0].size
    sheet = Image.new("RGB", (cols * tw + (cols + 1) * 4, rows * th + (rows + 1) * 4), (0, 0, 0))
    for i, tile in enumerate(tiles):
        x = 4 + (i % cols) * (tw + 4)
        y = 4 + (i // cols) * (th + 4)
        sheet.paste(tile, (x, y))
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    sheet.save(args.out, quality=88)
    print(f"{args.out} ({len(tiles)} frames annotated, {cols} cols)")
    return 0


# ---------------------------------------------------------------------------
# determinism + pack-verify commands
# ---------------------------------------------------------------------------

def cmd_determinism(args):
    project = os.path.expanduser(args.project)
    times = [float(x) for x in args.times.split(",") if x.strip()]
    out_root = args.out or os.path.join(project, "review", "qa-determinism")
    runs = []
    for i in range(args.runs):
        run_dir = os.path.join(out_root, f"run{i + 1}")
        runs.append(capture_frames(project, run_dir, times,
                                   frames_dir=os.path.join(run_dir, ".frames-cache")))
        print(f"run {i + 1}: {len(runs[-1])} frames -> {run_dir}")
    ok, rows = compare_runs(runs)
    for t, md5s, match in rows:
        cells = "  ".join((m or "MISSING")[:12] for m in md5s)
        print(f"  t={t:<7.2f} {cells}  {'OK' if match else 'MISMATCH'}")
    n_ok = sum(1 for _, _, m in rows if m)
    print(f"DETERMINISM: {'PASS' if ok else 'FAIL'} ({n_ok}/{len(rows)} frames identical across {args.runs} independent runs)")
    return 0 if ok else 1


def cmd_pack_verify(args):
    pack_path = os.path.expanduser(args.pack)
    pack = load_pack(pack_path)
    base = os.path.dirname(os.path.abspath(pack_path))

    def runner(project, sheet_cfg):
        p = os.path.expanduser(project)
        if not os.path.isabs(p):
            p = os.path.join(base, p)
        return run_sheet_md5(p, sheet_cfg)

    ok, results, new_pack = verify_pack(pack, runner, update=args.update)
    for r in results:
        exp = (r["expected"] or "—")[:12]
        obs = (r["observed"] or "—")[:12]
        print(f"  {r['name']:<22} {r['status']:<9} expected {exp}  observed {obs}  {r['detail']}")
    if args.update:
        with open(pack_path, "w") as f:
            json.dump(new_pack, f, indent=2)
            f.write("\n")
        print(f"pack updated: {pack_path}")
    print(f"REGRESSION PACK: {'PASS' if ok else 'FAIL'} ({len(results)} entries)")
    return 0 if ok else 1


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)

    sp = sub.add_parser("sheet+", help="annotated contact sheet from frames + a state trace")
    sp.add_argument("--frames", required=True, help="dir of t<time>.png frames (native capture frames mode)")
    sp.add_argument("--trace", required=True, help="state trace JSON from qaframes.ts (encodeTrace)")
    sp.add_argument("--out", required=True, help="output sheet JPEG")
    sp.add_argument("--cols", type=int, default=5)
    sp.add_argument("--width", type=int, default=360, help="tile width in px (frames are 1080 wide)")
    sp.set_defaults(fn=cmd_sheet_plus)

    dp = sub.add_parser("determinism", help="two independent frame captures, md5-compared")
    dp.add_argument("--project", required=True)
    dp.add_argument("--times", required=True, help="comma-separated film times, e.g. 2.0,6.5,10.3")
    dp.add_argument("--runs", type=int, default=2)
    dp.add_argument("--out", default=None, help="frames root (default <project>/review/qa-determinism)")
    dp.set_defaults(fn=cmd_determinism)

    pp = sub.add_parser("pack-verify", help="run a regression pack manifest")
    pp.add_argument("--pack", required=True)
    pp.add_argument("--update", action="store_true", help="pin observed md5s into the manifest")
    pp.set_defaults(fn=cmd_pack_verify)

    args = ap.parse_args(argv)
    try:
        return args.fn(args)
    except (ValueError, RuntimeError, subprocess.TimeoutExpired) as e:
        print(f"qa_visual: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
