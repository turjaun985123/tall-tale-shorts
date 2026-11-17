#!/usr/bin/env python3
"""tests/27 — Agent 27 unit proofs for template/tools/qa_visual.py.
Run: python3 qa_visual.test.py — no captures (Batch rule 8): the pack
verifier is exercised through a stub runner, sheet+ through synthetic
PIL frames + a synthetic trace."""
import importlib.util
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = os.path.join(HERE, "..", "..", "template", "tools", "qa_visual.py")
spec = importlib.util.spec_from_file_location("qa_visual", TOOL)
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)

passed = failed = 0


def ok(cond, msg):
    global passed, failed
    if cond:
        passed += 1
    else:
        failed += 1
        print("  FAIL:", msg)


# --- frame_time -------------------------------------------------------------
ok(qa.frame_time("t6.50.jpg") == 6.5, "frame_time t6.50.jpg")
ok(qa.frame_time("t2.00.jpg") == 2.0, "frame_time t2.00.jpg")
ok(qa.frame_time("/x/y/t10.30.jpg") == 10.3, "frame_time with dir")
ok(qa.frame_time("all.jpg") is None, "frame_time rejects all.jpg")
ok(qa.frame_time("t6.5.png") == 6.5, "frame_time accepts png (native frames are PNG)")

# --- nearest_sample -----------------------------------------------------------
TRACE = {"step": 0.25, "samples": [
    {"t": 1.0, "shot": "S01", "chars": [], "env": {}},
    {"t": 1.25, "shot": "S01", "chars": [], "env": {}},
    {"t": 2.0, "shot": "S02", "chars": [], "env": {}},
]}
ok(qa.nearest_sample(TRACE, 1.1)["t"] == 1.0, "nearest 1.1 -> 1.0")
ok(qa.nearest_sample(TRACE, 1.9)["t"] == 2.0, "nearest 1.9 -> 2.0")
ok(qa.nearest_sample(TRACE, 5.0) is None, "nearest far -> None")
ok(qa.nearest_sample({"samples": []}, 1.0) is None, "nearest empty -> None")

# --- annotation_lines ---------------------------------------------------------
SAMPLE = {
    "t": 6.5, "shot": "S02",
    "chars": [
        {"id": "finn", "clips": ["walk", "gasp"], "controller": "walk→idle",
         "gaze": {"residualDeg": [3.2, -1.1]}},
        {"id": "bird", "clips": ["bird-flutter"]},
    ],
    "env": {"wind": 0.55, "gust": 0.21, "lightFlicker": 1.0, "sunElev": 0.98},
}
lines = qa.annotation_lines(SAMPLE, 6.5)
ok(lines[0].startswith("t=6.50") and "S02" in lines[0], f"anno head: {lines[0]}")
ok("finn:" in lines[1] and "walk+gasp" in lines[1] and "ctrl walk→idle" in lines[1], f"anno finn: {lines[1]}")
ok("gaze Δ3°/-1°" in lines[1], f"anno gaze: {lines[1]}")
ok("bird:" in lines[2] and "bird-flutter" in lines[2], f"anno bird: {lines[2]}")
ok(lines[3].startswith("env wind 0.55 gust 0.21"), f"anno env: {lines[3]}")
ok(qa.annotation_lines(None, 3.0) == ["t=3.00  (no trace sample)"], "anno missing sample is honest")

# --- compare_runs ---------------------------------------------------------------
ok1, rows1 = qa.compare_runs([{2.0: "aaa", 6.5: "bbb"}, {2.0: "aaa", 6.5: "bbb"}])
ok(ok1 and all(m for _, _, m in rows1), "compare identical runs PASS")
ok2, _ = qa.compare_runs([{2.0: "aaa"}, {2.0: "ccc"}])
ok(not ok2, "compare differing md5 FAIL")
ok3, _ = qa.compare_runs([{2.0: "aaa", 6.5: "bbb"}, {2.0: "aaa"}])
ok(not ok3, "compare missing frame FAIL")

# --- verify_pack with a stub runner --------------------------------------------
PACK = {"format": "tt-qa-pack", "version": 1, "entries": [
    {"name": "golden", "project": "/p/gold", "sheet": {"out": "review/all.jpg", "step": 0.5, "cols": 9}, "expectMd5": "abc"},
    {"name": "fresh", "project": "/p/new", "sheet": {"out": "review/all.jpg", "step": 0.5, "cols": 9}, "expectMd5": None},
    {"name": "stale", "project": "/p/old", "sheet": {"out": "review/all.jpg", "step": 0.5, "cols": 9}, "expectMd5": "zzz"},
]}
MD5S = {"/p/gold": "abc", "/p/new": "def", "/p/old": "yyy"}
okv, res, _ = qa.verify_pack(PACK, lambda p, s: MD5S[p])
st = {r["name"]: r["status"] for r in res}
ok(st == {"golden": "PASS", "fresh": "OBSERVED", "stale": "FAIL"}, f"pack statuses: {st}")
ok(not okv, "pack with a FAIL is not ok")
okv2, _, new_pack = qa.verify_pack(PACK, lambda p, s: MD5S[p], update=True)
# v2 split (P0-01): --update on a record-only entry records the OBSERVATION
# (lastObservedMd5) and never an expectation — it cannot become a gate.
ok(new_pack["entries"][1].get("lastObservedMd5") == "def" and new_pack["entries"][1]["expectMd5"] is None,
   "update records the record-only observation without pinning an expectation")
ok(new_pack["entries"][2]["expectMd5"] == "yyy", "update re-pins the gated entry")


def boom(p, s):
    raise RuntimeError("capture exploded")
okv3, res3, _ = qa.verify_pack(PACK, boom)
ok(not okv3 and all(r["status"] == "ERROR" for r in res3), "runner errors become ERROR results, not crashes")

# --- load_pack validation -------------------------------------------------------
with tempfile.TemporaryDirectory() as td:
    bad = os.path.join(td, "bad.json")
    with open(bad, "w") as f:
        json.dump({"format": "nope", "entries": []}, f)
    try:
        qa.load_pack(bad)
        ok(False, "load_pack rejects wrong format")
    except ValueError:
        ok(True, "load_pack rejects wrong format")
    good = os.path.join(td, "good.json")
    with open(good, "w") as f:
        json.dump(PACK, f)
    ok(qa.load_pack(good)["entries"][0]["name"] == "golden", "load_pack accepts the starter shape")

# --- v2 split: geometry gated-relational, look archive/record-only ------------
V2PACK = {"format": "tt-qa-pack", "version": 2, "entries": [
    {"name": "geo", "kind": "geometry", "status": "gated", "fixture": "fixtures/geometry-golden.ts"},
    {"name": "old", "kind": "look", "status": "archive", "expectMd5": "aaa",
     "project": "/p/arch", "sheet": {"out": "review/all.jpg", "step": 0.5, "cols": 9}},
    {"name": "watch", "kind": "look", "status": "record-only", "expectMd5": None,
     "lastObservedMd5": "111", "project": "/p/watch", "sheet": {"out": "review/all.jpg", "step": 0.5, "cols": 9}},
]}
geo_ok = lambda e: {"ok": True, "detail": "25 samples cold≡sequential"}
okv4, res4, _ = qa.verify_pack(V2PACK, lambda p, s: "222", geometry_runner=geo_ok)
st4 = {r["name"]: r["status"] for r in res4}
ok(st4 == {"geo": "PASS", "old": "ARCHIVE", "watch": "OBSERVED"}, f"v2 statuses: {st4}")
ok(okv4, "v2 pack with geometry PASS + record-only drift is ok (record-only never gates)")
ok("DRIFT" in {r["name"]: r for r in res4}["watch"]["detail"], "record-only reports DRIFT vs lastObservedMd5")
okv5, _, _ = qa.verify_pack(V2PACK, lambda p, s: "222",
                            geometry_runner=lambda e: {"ok": False, "detail": "MISMATCH at t=[1.0]"})
ok(not okv5, "geometry FAIL gates the pack")
okv6, res6, _ = qa.verify_pack(V2PACK, boom, geometry_runner=geo_ok)
ok(okv6 and {r["name"]: r["status"] for r in res6}["watch"] == "ERROR",
   "record-only capture ERROR is reported but does not gate")
with tempfile.TemporaryDirectory() as td:
    hashed_geo = os.path.join(td, "hashed-geo.json")
    with open(hashed_geo, "w") as f:
        json.dump({"format": "tt-qa-pack", "version": 2, "entries": [
            {"name": "g", "kind": "geometry", "fixture": "f.ts", "expectMd5": "abc"}]}, f)
    try:
        qa.load_pack(hashed_geo)
        ok(False, "load_pack rejects a geometry entry carrying a stored hash (A-4)")
    except ValueError:
        ok(True, "load_pack rejects a geometry entry carrying a stored hash (A-4)")
    v1 = os.path.join(td, "v1.json")
    with open(v1, "w") as f:
        json.dump(PACK, f)
    loaded_v1 = qa.load_pack(v1)
    ok(all(e["status"] == "archive" for e in loaded_v1["entries"]), "v1 pack loads as archive-only")
    okv7, res7, _ = qa.verify_pack(loaded_v1, boom, geometry_runner=geo_ok)
    ok(okv7 and all(r["status"] == "ARCHIVE" for r in res7), "v1 entries verify as ARCHIVE and never run")

# --- sheet+ end-to-end on synthetic frames (PIL, no capture) -------------------
with tempfile.TemporaryDirectory() as td:
    from PIL import Image
    fdir = os.path.join(td, "frames")
    os.makedirs(fdir)
    for t in (2.0, 6.5):
        Image.new("RGB", (216, 384), (40, 60, 90)).save(os.path.join(fdir, f"t{t:.2f}.jpg"))
    trace = {"step": 0.25, "samples": [
        {"t": 2.0, "shot": "S01", "chars": SAMPLE["chars"], "env": SAMPLE["env"]},
        {"t": 6.5, "shot": "S02", "chars": SAMPLE["chars"], "env": SAMPLE["env"]},
    ]}
    tpath = os.path.join(td, "trace.json")
    with open(tpath, "w") as f:
        json.dump(trace, f)
    out = os.path.join(td, "sheet-plus.jpg")
    import argparse
    rc = qa.cmd_sheet_plus(argparse.Namespace(frames=fdir, trace=tpath, out=out, cols=2, width=216))
    ok(rc == 0 and os.path.exists(out), "sheet+ writes a sheet")
    im = Image.open(out)
    ok(im.width >= 216 * 2 and im.height > 384, f"sheet+ geometry sane: {im.size}")
    rc2 = qa.cmd_sheet_plus(argparse.Namespace(frames=td, trace=tpath, out=out, cols=2, width=216))
    ok(rc2 == 2, "sheet+ with no frames -> exit 2")

print(f"\nqa_visual.test: {passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
