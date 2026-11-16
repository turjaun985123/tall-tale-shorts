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

  pack-verify   REGRESSION PACK: a manifest (see tools/qa-pack.json).
                Pack format v2 splits the golden permanently (P0-01,
                identity law A-4; semantics owned by docs/GOLDEN.md):
                  * "geometry" entries are GATED and RELATIONAL — the
                    geometry golden (geometry_golden.ts over
                    fixtures/geometry-golden.ts) asserts cold frame N ≡
                    sequential frame N plus a zero-FAIL anomaly scan.
                    A geometry entry may NOT carry a stored hash; the
                    loader rejects one. Nothing is pinned, ever.
                  * "look" entries are sheet-md5 entries with a status:
                    "archive" (a retired baseline — cited, never run,
                    never gated), "record-only" (runs, reports the
                    observed md5 plus DRIFT vs the entry's
                    lastObservedMd5, never fails; --update refreshes
                    lastObservedMd5 once a human has LOOKED at the
                    sheet, Hard Law 7), or "gated" (the pre-split
                    behaviour, reserved for a baseline struck by a
                    freeze ceremony).
                v1 packs are read as archive-only: every entry is
                reported ARCHIVE and nothing gates.
                  qa_visual.py pack-verify --pack tools/qa-pack.json
                  qa_visual.py pack-verify --pack tools/qa-pack.json --update

  geometry-verify  THE GEOMETRY GOLDEN alone: run only the pack's
                geometry entries and print the GEOMETRY GOLDEN verdict.
                  qa_visual.py geometry-verify --pack tools/qa-pack.json
                Exit 0 iff every geometry entry's relation holds and
                its anomaly scan is FAIL-free. No captures, no renderer:
                the fixture evaluates through the pure state layer
                (core/qaframes.ts) under bun, so the gate is identical
                on every renderer branch.

LOCK: determinism and pack-verify's look entries run captures. The CALLER holds the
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
import shutil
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


def verify_pack(pack, runner, update=False, geometry_runner=None):
    """Verify a pack under the v2 split (see the module docstring).

    runner(project, sheet_cfg) -> observed md5 (may raise) — look entries.
    geometry_runner(entry) -> {"ok": bool, "detail": str} (may raise) —
    geometry entries; required iff the pack has any.
    Returns (ok, results, new_pack). Pure apart from the runner calls.
    Result statuses: geometry PASS / FAIL; look PASS / FAIL (gated),
    OBSERVED (record-only, with drift detail), ARCHIVE (never run),
    ERROR. Only gated failures (geometry FAIL/ERROR, look-gated
    FAIL/ERROR) make ok False: record-only entries never gate, by
    definition, and an archive entry is a citation, not a check."""
    results = []
    ok = True
    new_pack = json.loads(json.dumps(pack))
    for i, entry in enumerate(pack.get("entries", [])):
        name = entry.get("name", f"entry-{i}")
        if entry.get("kind", "look") == "geometry":
            if geometry_runner is None:
                results.append({"name": name, "kind": "geometry", "status": "ERROR",
                                "expected": None, "observed": None,
                                "detail": "no geometry runner supplied"})
                ok = False
                continue
            try:
                g = geometry_runner(entry)
            except Exception as e:  # harness failed: a result, not a crash
                results.append({"name": name, "kind": "geometry", "status": "ERROR",
                                "expected": None, "observed": None,
                                "detail": str(e)[:300]})
                ok = False
                continue
            results.append({"name": name, "kind": "geometry",
                            "status": "PASS" if g["ok"] else "FAIL",
                            "expected": None, "observed": None,
                            "detail": g.get("detail", "")})
            if not g["ok"]:
                ok = False
            continue
        # look entries
        status_field = entry.get("status") or (
            "record-only" if entry.get("expectMd5") is None else "gated")
        expected = entry.get("expectMd5")
        if status_field == "archive":
            results.append({"name": name, "kind": "look", "status": "ARCHIVE",
                            "expected": expected, "observed": None,
                            "detail": entry.get("detail", "archived baseline — cited, never gated")})
            continue
        try:
            observed = runner(entry["project"], entry["sheet"])
        except Exception as e:  # capture failed: a result, not a crash
            results.append({"name": name, "kind": "look", "status": "ERROR",
                            "expected": expected, "observed": None,
                            "detail": str(e)[:300]})
            if status_field == "gated":
                ok = False
            continue
        if status_field == "record-only":
            last = entry.get("lastObservedMd5")
            if last is None:
                drift = "first observation (no lastObservedMd5 recorded)"
            elif last == observed:
                drift = "UNCHANGED vs lastObservedMd5"
            else:
                drift = f"DRIFT vs lastObservedMd5 {last[:12]}…"
            results.append({"name": name, "kind": "look", "status": "OBSERVED",
                            "expected": None, "observed": observed, "detail": drift})
            if update:
                # Record-only entries pin their OBSERVATION, never an
                # expectation: --update refreshes lastObservedMd5 and
                # leaves expectMd5 null, so the entry can never quietly
                # become a gate.
                new_pack["entries"][i]["lastObservedMd5"] = observed
            continue
        # gated look (the pre-split behaviour; freeze-ceremony baselines)
        status = "PASS" if observed == expected else "FAIL"
        if status == "FAIL":
            ok = False
        results.append({"name": name, "kind": "look", "status": status,
                        "expected": expected, "observed": observed, "detail": ""})
        if update:
            new_pack["entries"][i]["expectMd5"] = observed
    return ok, results, new_pack


LOOK_STATUSES = ("archive", "record-only", "gated")


def load_pack(path):
    with open(path) as f:
        pack = json.load(f)
    if pack.get("format") != "tt-qa-pack":
        raise ValueError(f"{path}: not a tt-qa-pack manifest (format={pack.get('format')!r})")
    version = pack.get("version", 1)
    if version not in (1, 2):
        raise ValueError(f"{path}: unsupported tt-qa-pack version {version!r}")
    for entry in pack.get("entries", []):
        name = entry.get("name", "?")
        if "name" not in entry:
            raise ValueError(f"{path}: entry {name!r} missing 'name'")
        if version == 1:
            # v1 packs predate the split: read as archive-only (b3-22 §3.5).
            entry.setdefault("kind", "look")
            entry["status"] = "archive"
            continue
        kind = entry.get("kind")
        if kind == "geometry":
            # A-4 purge, made executable: a geometry entry carrying a
            # stored hash is a loader error, not a gate that can pass.
            for banned in ("expectMd5", "lastObservedMd5"):
                if banned in entry:
                    raise ValueError(
                        f"{path}: geometry entry {name!r} carries {banned!r} — "
                        "the geometry golden asserts a relation (cold frame N ≡ "
                        "sequential frame N), never a stored hash (identity law A-4)")
            if "fixture" not in entry:
                raise ValueError(f"{path}: geometry entry {name!r} missing 'fixture'")
        elif kind == "look":
            if entry.get("status") is not None and entry["status"] not in LOOK_STATUSES:
                raise ValueError(f"{path}: look entry {name!r} has unknown status {entry['status']!r}")
            for key in ("project", "sheet"):
                if key not in entry:
                    raise ValueError(f"{path}: look entry {name!r} missing {key!r}")
            for key in ("out", "step", "cols"):
                if key not in entry["sheet"]:
                    raise ValueError(f"{path}: look entry {name!r} sheet missing {key!r}")
        else:
            raise ValueError(f"{path}: entry {name!r} has unknown kind {kind!r} (want 'geometry' or 'look')")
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
# Geometry runner — the relational golden (no capture, no renderer)
# ---------------------------------------------------------------------------

def run_geometry_entry(entry, tools_dir):
    """Run one geometry entry: the harness (tools/geometry_golden.ts)
    evaluates the entry's fixture twice — an ascending sweep and a cold
    descending-seek pass, in separate bun processes — and this runner
    asserts the A-4 relation (every sample's live digest identical on
    both sides) plus zero FAIL anomalies in both scans. The digests are
    compared between the two runs of THIS invocation only; nothing is
    stored. Returns {"ok", "detail", "samples"}; raises on tooling
    failure (missing bun/harness/fixture, harness crash)."""
    harness = os.path.join(tools_dir, entry.get("harness", "geometry_golden.ts"))
    fixture = os.path.join(tools_dir, entry["fixture"])
    for p, what in ((harness, "geometry harness"), (fixture, "geometry fixture")):
        if not os.path.exists(p):
            raise RuntimeError(f"{what} not found: {p}")
    bun = shutil.which("bun")
    if not bun:
        raise RuntimeError("bun not found on PATH — the geometry golden evaluates "
                           "the TS state layer and needs the house TS runtime (bun)")
    step = str(entry.get("step", 0.25))
    # The harness's TS imports resolve 'three' from the vendored shim at
    # <skill>/tests/07/nm. Set NODE_PATH here so the plain invocation
    # (`qa_visual.py geometry-verify`, selftest leg 15a) works without the
    # caller exporting it — every other bun suite in the tree states its own.
    env = dict(os.environ)
    nm_dir = os.path.normpath(os.path.join(tools_dir, "..", "..", "tests", "07", "nm"))
    if os.path.isdir(nm_dir):
        env["NODE_PATH"] = nm_dir + (os.pathsep + env["NODE_PATH"] if env.get("NODE_PATH") else "")
    sides = {}
    for mode in ("sweep", "cold"):
        proc = subprocess.run([bun, harness, mode, "--step", step],
                              capture_output=True, text=True, timeout=600, env=env)
        if proc.returncode != 0:
            tail = (proc.stdout + proc.stderr).strip().splitlines()[-3:]
            raise RuntimeError(f"geometry harness ({mode}) exit {proc.returncode}: {' | '.join(tail)}")
        sides[mode] = json.loads(proc.stdout.strip().splitlines()[-1])
    sweep = {s["t"]: s["digest"] for s in sides["sweep"]["samples"]}
    cold = {s["t"]: s["digest"] for s in sides["cold"]["samples"]}
    mismatched = [t for t in sorted(set(sweep) | set(cold)) if sweep.get(t) != cold.get(t)]
    scan_fail = sides["sweep"]["scan"]["fail"] + sides["cold"]["scan"]["fail"]
    scan_warn = sides["sweep"]["scan"]["warn"] + sides["cold"]["scan"]["warn"]
    drift = ", ".join(f"{k} drift {v:.1f}u" for k, v in sorted(sides["sweep"]["drift"].items()))
    detail = (f"{len(sweep)} samples cold≡sequential"
              + (f"; MISMATCH at t={mismatched}" if mismatched else "")
              + f"; scan FAIL {scan_fail} WARN {scan_warn}; {drift}")
    if scan_fail:
        first = [a for side in ("sweep", "cold") for a in sides[side]["scan"]["anomalies"]
                 if a.startswith("FAIL")][:3]
        detail += "; " + " | ".join(first)
    return {"ok": not mismatched and scan_fail == 0, "detail": detail,
            "samples": len(sweep)}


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

    def geometry_runner(entry):
        return run_geometry_entry(entry, base)

    ok, results, new_pack = verify_pack(pack, runner, update=args.update,
                                        geometry_runner=geometry_runner)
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


def cmd_geometry_verify(args):
    pack_path = os.path.expanduser(args.pack)
    pack = load_pack(pack_path)
    base = os.path.dirname(os.path.abspath(pack_path))
    entries = [e for e in pack.get("entries", []) if e.get("kind") == "geometry"]
    if not entries:
        print("GEOMETRY GOLDEN: FAIL (0 geometry entries in pack — nothing is gated)")
        return 1
    ok = True
    total_samples = 0
    for entry in entries:
        try:
            g = run_geometry_entry(entry, base)
        except Exception as e:
            print(f"  {entry['name']:<22} ERROR     {str(e)[:300]}")
            ok = False
            continue
        total_samples += g["samples"]
        print(f"  {entry['name']:<22} {'PASS' if g['ok'] else 'FAIL':<9} {g['detail']}")
        ok = ok and g["ok"]
    print(f"GEOMETRY GOLDEN: {'PASS' if ok else 'FAIL'} "
          f"({len(entries)} entries, {total_samples} samples compared cold vs sequential)")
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

    gp = sub.add_parser("geometry-verify", help="run only the pack's geometry entries (the gated relational golden)")
    gp.add_argument("--pack", required=True)
    gp.set_defaults(fn=cmd_geometry_verify)

    args = ap.parse_args(argv)
    try:
        return args.fn(args)
    except (ValueError, RuntimeError, subprocess.TimeoutExpired) as e:
        print(f"qa_visual: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
