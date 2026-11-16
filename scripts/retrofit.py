#!/usr/bin/env python3
# =====================================================================
# DELIVERY NOTE — Chrome Replacement, Batch 2, Seat 08 (CR-B2-08)
#
# File created (this seat, NEW files only; nothing committed):
#   retrofit.py  (this file, staged in the seat folder; the lead
#                 installs it into the skill at integration)
#
# Charter: WP9 proposal P1 (CHROME-REPLACEMENT-CONTRACTS.md §1 row
# 17) — a retrofit path for PRE-ADOPTION projects: projects whose
# tools/ still carry the Chrome-era capture pair, whose native/
# bridge is missing or a stale generation, and which lack the
# shipped native tooling (capture_native.mjs + native_modes/).
#
# What it does, in three verbs:
#   audit   DETECT only. Read-only. Names every staleness by id.
#   apply   ACT on the project dir it is GIVEN (pass a copy for
#           rehearsal; the tool refuses the canonical Onoda
#           fixture path unless --allow-original is passed):
#             1. re-bridge into staging via the repo's
#                tools/bridge/build_bridge.py (the project's own
#                script.json + data/lines.json + data/words.json
#                are the timing source; the scene/asset donor is
#                the TaleRender repo when it provably holds THIS
#                film's current generation, else the project's
#                own packaged scenes), cross-checked against a
#                tools/bridge/package_bridge.py staging package;
#             2. carry the prior manifest's underivable provenance
#                (display title, boundaryRule, per-segment
#                filmLook, audio loudnessLUFS) into the built
#                manifest — recorded field by field, never silent;
#             3. swap the bridge into <project>/native/ (the old
#                bridge is backed up OUTSIDE the project);
#             4. install the shipped native tool set byte-for-byte
#                and QUARANTINE (move, never delete) the Chrome-era
#                capture pair under tools/legacy-chrome/.
#           Story/media assets are never written: apply hashes the
#           protected trees before and after and FAILS if any byte
#           moved (script.json, data/, src/, fonts/, vendor/,
#           build/, index.html, sheet.html, package.json,
#           tsconfig.json, review/, renders/).
#   verify  PROVE: P4 filmdata_validate + binary era + the binary's
#           own --film-telemetry verdict on the retrofitted bridge
#           (CPU-only; slow — the verdict LINE is authoritative).
#
# Laws honoured: stdlib only; no fabricated results (every claim in
# the report is a command output or a hash); era pairing fails
# closed (a stale binary — e.g. the repo-root build that answers
# "unknown argument: --film-telemetry" — is named, never used);
# no quality change to any project asset (the bridge is DATA the
# binary consumes; assets are copied, never re-encoded).
# =====================================================================
"""Retrofit a pre-adoption Tall Tale project to the native backend.

Usage:
    retrofit.py audit  <project> [--skill DIR] [--repo DIR]
                       [--talerender-bin PATH] [--telemetry-probe S]
                       [--report-md F] [--report-json F]
    retrofit.py apply  <project> [--skill DIR] [--repo DIR]
                       [--talerender-bin PATH] [--bridge auto|build|package]
                       [--backup-dir DIR] [--allow-original]
                       [--report-md F] [--report-json F]
    retrofit.py verify <project> [--skill DIR] [--talerender-bin PATH]
                       [--telemetry-timeout S]
                       [--report-md F] [--report-json F]

Defaults: --skill via the ONE shared resolver
(template/tools/skill_root.py: flag, else $TALL_TALE_SKILL, else
$SKILL, else marker walk-up, else scaffold stamp, else fail naming
every location tried); --repo has NO default (v7 P2 deleted the
hard-coded home-directory defaults) — pass --repo or set
$TALERENDER_REPO; audit/verify run without it with the repo legs
skipped and named on stderr, apply refuses without it;
--talerender-bin $TALERENDER_BIN or ~/talerender-bin/talerender.

Exit codes: audit 0 = native-ready, 3 = retrofit needed, 2 = usage;
apply 0 = retrofitted + fast verifies pass, 1 = failed (blockers
named in the report); verify 0 = all legs pass, 1 = a leg failed.
"""

import argparse
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

# The shared skill-root resolver lives in template/tools/ (the one
# module every scaffold copies); scripts/ is its sibling in the skill
# tree, so locating the MODULE relative to this file is stable. This
# finds the resolver only — the skill root itself is resolved by
# skill_root.resolve_skill_root, never derived here.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent
                       / "template" / "tools"))
from skill_root import SkillRootError, resolve_skill_root  # noqa: E402

# The canonical pre-adoption fixture. apply() refuses this exact
# path without --allow-original so a rehearsal can never mutate
# the original by accident (the seat's proof runs on a copy).
FIXTURE_ORIGINAL = Path.home() / "faceless-shorts" / "the-soldier-who-didnt-know"

NATIVE_FILES = ["capture_native.mjs", "CAPTURE-NATIVE.md",
                "cues_native.py", "castsheet_native.py"]
LEGACY_FILES = ["capture.mjs", "capture.ts", "perf_probe.mjs"]
PROTECTED = ["script.json", "data", "src", "fonts", "vendor", "build",
             "index.html", "sheet.html", "package.json", "tsconfig.json",
             "review", "renders"]
F2_FIELDS = ["calendarYears", "calendarDark", "sign"]


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def hash_tree(project, names):
    """{relpath: sha256} for the named files/dirs under project."""
    out = {}
    for name in names:
        p = project / name
        if p.is_file():
            out[name] = sha256_of(p)
        elif p.is_dir():
            for f in sorted(p.rglob("*")):
                if f.is_file():
                    out[f.relative_to(project).as_posix()] = sha256_of(f)
    return out


def load_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except Exception:
        return None


def run(cmd, timeout=300, env_extra=None, cwd=None):
    env = dict(os.environ)
    if env_extra:
        env.update(env_extra)
    try:
        r = subprocess.run(cmd, capture_output=True, text=True,
                           timeout=timeout, env=env, cwd=cwd)
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except subprocess.TimeoutExpired as e:
        out = (e.stdout or b"").decode("utf-8", "replace") if isinstance(e.stdout, bytes) else (e.stdout or "")
        err = (e.stderr or b"").decode("utf-8", "replace") if isinstance(e.stderr, bytes) else (e.stderr or "")
        return None, out + err  # None == timed out


def resolve_binary(cli_bin):
    for cand in [cli_bin, os.environ.get("TALERENDER_BIN"),
                 str(Path.home() / "talerender-bin" / "talerender")]:
        if cand and Path(cand).is_file() and os.access(cand, os.X_OK):
            return cand
    return None


def era_check(bin_path, tmp):
    """A current binary recognises --film-telemetry (and fails on an
    empty dir by naming film data); a stale one answers
    'unknown argument: --film-telemetry'. Fast, CPU-only."""
    empty = Path(tmp) / "era-probe-film"
    empty.mkdir(parents=True, exist_ok=True)
    code, out = run([bin_path, "--film-telemetry", str(empty)], timeout=60)
    if "unknown argument" in out:
        line = next((ln.strip() for ln in out.splitlines() if "unknown argument" in ln), out.strip()[:160])
        return False, f"STALE binary: {line}"
    return True, f"binary recognises --film-telemetry (probe exit {code})"


def filmdata_validate(skill, film_dir, manifest_path, tmp):
    """Run the shipped P4 validator (template/tools/native_modes/
    filmdata_validate.mjs) against a bridge, via a temp harness that
    imports it by file URL — the same function the adapter calls."""
    mod = Path(skill) / "template" / "tools" / "native_modes" / "filmdata_validate.mjs"
    if not mod.is_file():
        return None, f"validator module not found: {mod}"
    harness = Path(tmp) / "fdv-harness.mjs"
    harness.write_text(
        "import { validateFilmData } from " + json.dumps(mod.as_uri()) + ";\n"
        "import fs from 'node:fs';\n"
        "const [filmDir, manifestPath] = process.argv.slice(2);\n"
        "const manifest = manifestPath && fs.existsSync(manifestPath)\n"
        "  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;\n"
        "try { const d = validateFilmData(filmDir, manifest);\n"
        "  console.log(`FILMDATA_VALIDATE: PASS (${(d.captions||[]).length} captions, "
        "${Object.keys(d.anchors||{}).length} anchors)`); }\n"
        "catch (e) { console.log('FILMDATA_VALIDATE: FAIL'); console.log(e.message); process.exit(1); }\n",
        encoding="utf-8")
    code, out = run(["node", str(harness), str(film_dir), str(manifest_path or "")], timeout=120)
    return code == 0, out.strip()


def telemetry(bin_path, film_dir, timeout):
    """The binary's verdict. Returns (status, evidence) where status
    is PASS / FAIL / NO-VERDICT-IN-WINDOW / ERROR. The verdict LINE
    is authoritative (adapter contract)."""
    code, out = run([bin_path, "--film-telemetry", str(film_dir)], timeout=timeout)
    lines = [ln.strip() for ln in out.splitlines()]
    verdict = next((ln for ln in lines if ln.startswith("FILM TELEMETRY")), None)
    fail_line = next((ln.strip() for ln in out.splitlines() if "film telemetry failed" in ln), None)
    if code is None:
        return "NO-VERDICT-IN-WINDOW", (f"no verdict within {timeout}s "
                                        f"(telemetry is a full-film CPU audit; "
                                        f"run `verify` for the full verdict)")
    if verdict == "FILM TELEMETRY: CHECK OK" and code == 0:
        return "PASS", f"exit 0, verdict: {verdict}"
    if verdict:
        return "FAIL", f"exit {code}, verdict: {verdict}"
    if fail_line:
        return "FAIL", f"exit {code}, {fail_line}"
    return "ERROR", f"exit {code}, no verdict line; output tail: {out.strip()[-300:]}"


# ---------------------------------------------------------------------
# DETECT
# ---------------------------------------------------------------------

def detect(project, skill, repo, bin_path, tmp, telemetry_probe_s=0):
    F = []

    def add(fid, sev, name, detail):
        F.append({"id": fid, "severity": sev, "name": name, "detail": detail})

    tpl_tools = Path(skill) / "template" / "tools"
    ptools = project / "tools"

    # --- tooling generation -------------------------------------
    for legacy in LEGACY_FILES:
        p = ptools / legacy
        if p.is_file():
            tpl = tpl_tools / legacy
            same = tpl.is_file() and sha256_of(p) == sha256_of(tpl)
            add("D-TOOL-LEGACY", "FAIL" if legacy != "perf_probe.mjs" else "WARN",
                f"tools/{legacy} present (Chrome-era)",
                f"sha256 {sha256_of(p)[:12]}… "
                + ("identical to the skill template's legacy copy"
                   if same else "DIFFERS from the skill template's copy "
                                 f"({sha256_of(tpl)[:12] if tpl.is_file() else 'absent'}…) — an older generation")
                + ("; perf_probe is a Chrome-page probe, retired by the matrix"
                   if legacy == "perf_probe.mjs" else "; the native set replaces it"))
        elif (ptools / "legacy-chrome" / legacy).is_file():
            add("D-TOOL-LEGACY", "PASS", f"tools/{legacy} quarantined",
                "present under tools/legacy-chrome/ (already retrofitted)")
    native_names = list(NATIVE_FILES)
    nm_dir = tpl_tools / "native_modes"
    if nm_dir.is_dir():
        native_names += [f"native_modes/{p.name}" for p in sorted(nm_dir.glob("*.mjs"))]
    for rel in native_names:
        p = ptools / rel
        tpl = tpl_tools / rel
        if not p.is_file():
            add("D-TOOL-NATIVE", "FAIL", f"tools/{rel} missing",
                "part of the shipped native set (template/tools/)")
        elif tpl.is_file() and sha256_of(p) != sha256_of(tpl):
            add("D-TOOL-NATIVE", "WARN", f"tools/{rel} stale",
                f"project {sha256_of(p)[:12]}… != template {sha256_of(tpl)[:12]}…")
        else:
            add("D-TOOL-NATIVE", "PASS", f"tools/{rel} current",
                f"sha256 {sha256_of(p)[:12]}… matches the shipped template")
    mix = ptools / "mix.py"
    if mix.is_file() and (tpl_tools / "mix.py").is_file() \
            and sha256_of(mix) != sha256_of(tpl_tools / "mix.py"):
        add("D-TOOL-DRIFT", "WARN", "tools/mix.py differs from template",
            "mix.py is NOT-CHROME (audio pipeline) — retrofit does NOT "
            "overwrite it (it may carry project tuning); flagged for a "
            "manual, diffed sync by the operator")

    # --- bridge presence -----------------------------------------
    native = project / "native"
    manifest_path = native / "film.json"
    film_dir = native / "film"
    onoda_path = film_dir / "onoda.json"
    manifest = load_json(manifest_path) if manifest_path.is_file() else None
    if not native.is_dir() or manifest is None:
        add("D-BRIDGE-MISSING", "FAIL", "native bridge missing",
            f"no readable manifest at {manifest_path} — the native "
            "backend captures only bridged projects")
    if not onoda_path.is_file():
        add("D-BRIDGE-MISSING", "FAIL", "native/film/onoda.json missing",
            "the binary's film data file is absent")
    scenes = sorted((native / "scenes" / "film").glob("*.scene.json")) \
        if (native / "scenes" / "film").is_dir() else []
    if manifest is not None and not scenes:
        add("D-BRIDGE-MISSING", "FAIL", "no segment scene files",
            "native/scenes/film/*.scene.json absent")
    if not (native / "MANIFEST-SHA").is_file():
        add("D-BRIDGE-SHA", "WARN", "native/MANIFEST-SHA missing",
            "packaged bridges carry a sha256 inventory; its absence "
            "marks a hand-assembled or older-generation bridge")
    else:
        bad = []
        recorded = {}
        for line in (native / "MANIFEST-SHA").read_text(encoding="utf-8").splitlines():
            if line.strip():
                digest, _, rel = line.partition("  ")
                recorded[rel] = digest
        for rel, digest in recorded.items():
            p = native / rel
            if not p.is_file() or sha256_of(p) != digest:
                bad.append(rel)
        add("D-BRIDGE-SHA", "PASS" if not bad else "FAIL", "MANIFEST-SHA integrity",
            f"{len(recorded)} files recorded" + (f"; MISMATCH: {', '.join(bad[:5])}" if bad else "; all hashes match"))

    # --- bridge generation (the stale-bridge core) ----------------
    data = load_json(onoda_path) if onoda_path.is_file() else None
    if data is not None:
        for field in F2_FIELDS:
            if field not in data:
                add("D-BRIDGE-F2", "FAIL", f"onoda.json lacks F2 field '{field}'",
                    "the current binary's load_film_data demands this key "
                    "by name (film.rs); the bridge is a pre-F2 generation")
            else:
                add("D-BRIDGE-F2", "PASS", f"onoda.json declares '{field}'",
                    f"value: {data[field]!r}"[:120])
        extra_top = [k for k in ("film", "project") if k in data]
        if extra_top:
            add("D-BRIDGE-SHAPE", "WARN", "onoda.json carries legacy top-level keys",
                f"{extra_top} — bookkeeping the current generator does not emit")
        caps = data.get("captions") or []
        legacy_caps = sum(1 for c in caps if isinstance(c, dict) and ("line" in c or "width" in c))
        if legacy_caps:
            add("D-BRIDGE-SHAPE", "WARN", "caption chunks carry legacy keys",
                f"{legacy_caps}/{len(caps)} chunks carry 'line'/'width' "
                "bookkeeping (pre-cleanup generation; s/e/text/fit/strip "
                "are unaffected)")
        lines = data.get("lines") or []
        legacy_lines = sum(1 for ln in lines if isinstance(ln, dict) and ("i" in ln or "text" in ln))
        if legacy_lines:
            add("D-BRIDGE-SHAPE", "WARN", "film-data lines carry legacy keys",
                f"{legacy_lines}/{len(lines)} lines carry 'i'/'text'; the "
                "current shape is {start, end} per line")
        plates_path = film_dir / "assets" / "plates.json"
        plates = load_json(plates_path) if plates_path.is_file() else None
        if plates is not None:
            if isinstance(plates, dict) and isinstance(plates.get("plates"), list):
                add("D-BRIDGE-PLATES", "PASS", "plates.json is the current manifest shape",
                    "{format: talerender-plates, plates: [{name, file, origin}]}")
            else:
                add("D-BRIDGE-PLATES", "FAIL", "plates.json is the legacy flat shape",
                    "flat {name: [x, y]} map — film.rs load_assets requires "
                    "the manifest shape and rejects the flat one by name")

    # --- scene drift vs the repo's current generation -------------
    # (repo is optional since v7 P2: None skips the two repo legs —
    # main() names the skip on stderr, never silently.)
    repo_scenes = Path(repo) / "scenes" / "film" if repo else None
    if repo_scenes is not None and repo_scenes.is_dir() and scenes:
        differing, missing_repo = [], []
        for sf in scenes:
            rp = repo_scenes / sf.name
            if not rp.is_file():
                missing_repo.append(sf.name)
            elif sha256_of(sf) != sha256_of(rp):
                differing.append(sf.name)
        if differing:
            add("D-SCENE-DRIFT", "WARN", "packaged scenes differ from the repo generation",
                f"differing: {', '.join(differing)}"
                + (f"; not in repo: {', '.join(missing_repo)}" if missing_repo else ""))
        elif not missing_repo:
            add("D-SCENE-DRIFT", "PASS", "packaged scenes match the repo generation",
                f"all {len(scenes)} scene files byte-identical")

    # --- validators ------------------------------------------------
    if bin_path:
        ok, ev = era_check(bin_path, tmp)
        add("D-BINARY-ERA", "PASS" if ok else "FAIL", "talerender binary era", ev)
    else:
        add("D-BINARY-ERA", "FAIL", "talerender binary not found",
            "tried --talerender-bin, TALERENDER_BIN, ~/talerender-bin/talerender")
    repo_root_bin = Path(repo) / "talerender" if repo else None
    if repo_root_bin is not None and repo_root_bin.is_file() \
            and bin_path and Path(bin_path) != repo_root_bin:
        ok, ev = era_check(str(repo_root_bin), tmp)
        if not ok:
            add("D-BINARY-TRAP", "WARN", "repo-checkout binary is stale (discovery trap)",
                f"{repo_root_bin}: {ev} — adapter discovery would find it "
                "if TALERENDER_BIN were unset; retrofit pins the "
                "provisioned binary explicitly")
    if film_dir.is_dir() and onoda_path.is_file():
        ok, out = filmdata_validate(skill, film_dir, manifest_path, tmp)
        if ok is None:
            add("D-FILMDATA", "WARN", "filmdata_validate not run", out)
        else:
            first = out.splitlines()[0] if out else ""
            add("D-FILMDATA", "PASS" if ok else "WARN", "P4 filmdata_validate (adapter semantics)",
                first + ("" if ok else " — NOTE: the P4 validator is "
                         "data-driven and does NOT demand the F2 fields; "
                         "the binary does (see D-BRIDGE-F2 / D-TELEMETRY). "
                         "Full output in the JSON report."))
            F[-1]["validator_output"] = out
    if telemetry_probe_s and bin_path and film_dir.is_dir():
        status, ev = telemetry(bin_path, film_dir, telemetry_probe_s)
        sev = {"PASS": "PASS", "FAIL": "FAIL"}.get(status, "WARN")
        add("D-TELEMETRY", sev, "binary --film-telemetry (probe)", f"{status}: {ev}")

    return F


def needs_retrofit(findings):
    return any(f["severity"] == "FAIL" for f in findings)


def donor_for(project, repo):
    """Decide the scene/asset/film-data donor for build_bridge.
    The repo is the donor ONLY when it provably holds this film's
    current generation: display title matches (case/punct-folded)
    AND the film durations agree exactly. Otherwise the project's
    own packaged scenes are the donor (a true pre-bridge project
    with no scenes at all is a named blocker, not a guess)."""
    repo_manifest = load_json(Path(repo) / "scenes" / "film" / "film.json")
    repo_data = load_json(Path(repo) / "film" / "onoda.json")
    lines = load_json(project / "data" / "lines.json")
    script = load_json(project / "script.json")
    proj_manifest = load_json(project / "native" / "film.json")

    def fold(s):
        return re.sub(r"[^a-z0-9]+", "", str(s or "").lower())
    titles = {fold((proj_manifest or {}).get("title")), fold((script or {}).get("title"))}
    if repo_manifest and repo_data and lines:
        if fold(repo_manifest.get("title")) in titles \
                and repo_data.get("duration") == lines.get("duration"):
            return {"kind": "repo",
                    "scenes": str(Path(repo) / "scenes" / "film"),
                    "assets": str(Path(repo) / "film" / "assets"),
                    "film_data": str(Path(repo) / "film" / "onoda.json"),
                    "why": (f"repo manifest title matches the project and "
                            f"durations agree exactly ({lines.get('duration')}s) — "
                            "the repo holds this film's current generation")}
    own_scenes = project / "native" / "scenes" / "film"
    if own_scenes.is_dir() and list(own_scenes.glob("*.scene.json")):
        return {"kind": "project", "scenes": str(own_scenes),
                "assets": str(project / "native" / "film" / "assets"),
                "film_data": str(project / "native" / "film" / "onoda.json")
                if (project / "native" / "film" / "onoda.json").is_file() else None,
                "why": "no repo donor match; the project's own packaged "
                       "scenes/assets are the transcription source"}
    return None


# ---------------------------------------------------------------------
# ACT
# ---------------------------------------------------------------------

def apply_retrofit(project, skill, repo, bin_path, bridge_mode, backup_dir, tmp):
    actions, blockers = [], []

    def act(name, detail):
        actions.append({"action": name, "detail": detail})

    protected_before = hash_tree(project, PROTECTED)
    act("snapshot protected assets",
        f"{len(protected_before)} files hashed under {', '.join(PROTECTED)}")

    donor = donor_for(project, repo)
    if donor is None:
        blockers.append("no bridge donor: the repo does not provably hold "
                        "this film and the project carries no packaged "
                        "segment scenes — transcription (shots.ts -> "
                        "*.scene.json) is the manual step that must "
                        "happen first (see build_bridge.py's contract)")
        return actions, blockers, protected_before, protected_before
    act("bridge donor selected", f"{donor['kind']}: {donor['why']}")

    staging = Path(tmp) / "staging"
    staging.mkdir(parents=True, exist_ok=True)

    # Skeleton (CR-B1-07 exporter) — primary timing/set input where
    # it covers a need; its failure is a warning, never a blocker.
    skeleton = None
    exporter = Path(repo) / "tools" / "export" / "export_project_v2.mjs"
    if exporter.is_file():
        skel_path = staging / "skeleton.json"
        code, out = run(["node", str(exporter), str(project), str(skel_path)], timeout=300)
        # The exporter writes TWO reports: <out> is talerender-project/1
        # and <stem>.skeleton.json is the talerender-skeleton/1 report
        # build_bridge.py consumes. Pick by the format field, never
        # by filename assumption (verified against a real run).
        candidates = [skel_path, skel_path.with_name(skel_path.stem + ".skeleton.json")]
        picked = next((c for c in candidates
                       if c.is_file() and (load_json(c) or {}).get("format") == "talerender-skeleton/1"),
                      None)
        if code == 0 and picked is not None:
            skeleton = str(picked)
            act("skeleton generated", f"export_project_v2.mjs -> {picked} "
                                      f"(talerender-skeleton/1 sidecar of {skel_path.name}; "
                                      f"{out.strip().splitlines()[-1] if out.strip() else 'ok'})")
        else:
            act("skeleton skipped", f"export_project_v2.mjs exit {code}: "
                                    f"{out.strip()[-200:]} — building without it "
                                    "(scene shot.at + line overlap are the fallback)")

    built_native = staging / "built-native"
    build_ok = False
    if bridge_mode in ("auto", "build"):
        cmd = [sys.executable, str(Path(repo) / "tools" / "bridge" / "build_bridge.py"),
               "--project", str(project), "--scenes", donor["scenes"],
               "--assets-dir", donor["assets"], "--out", str(built_native),
               "--force", "--no-telemetry", "--talerender-bin", bin_path]
        if donor.get("film_data"):
            cmd += ["--film-data", donor["film_data"]]
        if skeleton:
            cmd += ["--skeleton", skeleton]
        code, out = run(cmd, timeout=900)
        (staging / "build_bridge.log").write_text(
            "$ " + " ".join(cmd) + f"\n\n[exit {code}]\n" + out, encoding="utf-8")
        if code == 0 and (built_native / "film.json").is_file():
            build_ok = True
            act("re-bridge via build_bridge.py",
                f"exit 0; built into staging (log: staging/build_bridge.log). "
                f"Tail: {out.strip().splitlines()[-1] if out.strip() else ''}")
        else:
            act("build_bridge.py FAILED", f"exit {code}: {out.strip()[-400:]}")

    # Package step: an independent staging package of the repo's
    # current generation, used as the cross-check (and as the
    # fallback artifact for repo-held films if the build failed).
    pkg_native = None
    pkg_project = staging / "pkg-project"
    pkg_project.mkdir(parents=True, exist_ok=True)
    code, out = run([sys.executable, str(Path(repo) / "tools" / "bridge" / "package_bridge.py"),
                     "--repo", str(repo), "--project", str(pkg_project), "--force"],
                    timeout=600)
    (staging / "package_bridge.log").write_text(
        f"[exit {code}]\n" + out, encoding="utf-8")
    if code == 0 and (pkg_project / "native" / "film.json").is_file():
        pkg_native = pkg_project / "native"
        act("package step (package_bridge.py)",
            f"exit 0 into staging (log: staging/package_bridge.log). "
            f"Tail: {out.strip().splitlines()[-1] if out.strip() else ''}")
    else:
        act("package step unavailable/failed", f"exit {code}: {out.strip()[-300:]}")

    if build_ok and pkg_native is not None:
        b_data = load_json(built_native / "film" / "onoda.json") or {}
        p_data = load_json(pkg_native / "film" / "onoda.json") or {}
        same = all(b_data.get(k) == p_data.get(k)
                   for k in ("duration", "fps", "frames", "lines", "anchors",
                             "captions", "calendarYears", "calendarDark", "sign"))
        act("build vs package film-data cross-check",
            "SEMANTICALLY IDENTICAL on duration/fps/frames/lines/anchors/"
            "captions/F2" if same else
            "DIFFERS — fields: " + ", ".join(
                k for k in ("duration", "fps", "frames", "lines", "anchors",
                            "captions", "calendarYears", "calendarDark", "sign")
                if b_data.get(k) != p_data.get(k)))
        if not same:
            blockers.append("build_bridge output's film data differs from "
                            "the package step's current-generation data on "
                            "the fields named in the cross-check action — "
                            "the built bridge was NOT installed")
            return actions, blockers, protected_before, hash_tree(project, PROTECTED)

    chosen = None
    if build_ok and bridge_mode in ("auto", "build"):
        chosen, how = built_native, "build_bridge.py output"
    elif pkg_native is not None and bridge_mode in ("auto", "package"):
        chosen, how = pkg_native, "package_bridge.py output (fallback)"
    if chosen is None:
        blockers.append("neither build_bridge.py nor package_bridge.py "
                        "produced a bridge — see the staging logs")
        return actions, blockers, protected_before, hash_tree(project, PROTECTED)

    # Manifest provenance carry-over (built bridges only): fields
    # the builder cannot derive (CR-B1-06 §6/§7) are carried from
    # the project's OWN prior manifest, per segment id, and every
    # carried field is recorded. Package output already carries
    # them verbatim and skips this step.
    if chosen == built_native:
        prior = load_json(project / "native" / "film.json")
        built_manifest_path = built_native / "film.json"
        built = load_json(built_manifest_path)
        if prior and built:
            carried = []
            if prior.get("title") and built.get("title") != prior["title"]:
                carried.append(f"title: {built.get('title')!r} -> {prior['title']!r}")
                built["title"] = prior["title"]
            if prior.get("boundaryRule") and not built.get("boundaryRule"):
                built["boundaryRule"] = prior["boundaryRule"]
                carried.append("boundaryRule (authored provenance prose)")
            prior_segs = {s.get("id"): s for s in prior.get("segments") or []}
            for seg in built.get("segments") or []:
                pseg = prior_segs.get(seg.get("id")) or {}
                if pseg.get("filmLook") and not seg.get("filmLook"):
                    seg["filmLook"] = pseg["filmLook"]
                    carried.append(f"filmLook[{seg['id']}]={pseg['filmLook']}")
                # atmosphere/set: the builder reads them only from the
                # skeleton or shot.atmosphere; segments whose staging
                # declares atmosphere at scene top level (not in the
                # shot block) lose it (Onoda s04/s05a/s05b/s08/s09).
                # The prior manifest's per-segment values are the
                # project's own and match the repo generation.
                for field in ("atmosphere", "set"):
                    if pseg.get(field) and not seg.get(field):
                        seg[field] = pseg[field]
                        carried.append(f"{field}[{seg['id']}]={pseg[field]}")
            p_lufs = (prior.get("audio") or {}).get("loudnessLUFS")
            if p_lufs is not None and isinstance(built.get("audio"), dict) \
                    and "loudnessLUFS" not in built["audio"]:
                built["audio"]["loudnessLUFS"] = p_lufs
                carried.append(f"audio.loudnessLUFS={p_lufs} (prior manifest; "
                               "not measurable by the stdlib builder)")
            if carried:
                built_manifest_path.write_text(
                    json.dumps(built, indent=1, ensure_ascii=False), encoding="utf-8")
                # MANIFEST-SHA regenerated over the final bytes.
                files = [p for p in sorted(built_native.rglob("*"))
                         if p.is_file() and p.name != "MANIFEST-SHA"]
                (built_native / "MANIFEST-SHA").write_text(
                    "\n".join(f"{sha256_of(p)}  {p.relative_to(built_native).as_posix()}"
                              for p in files) + "\n", encoding="utf-8")
                act("manifest provenance carry-over",
                    "from the project's prior manifest: " + "; ".join(carried))
            else:
                act("manifest provenance carry-over", "nothing to carry")

    # Swap the bridge in (old bridge backed up OUTSIDE the project).
    native = project / "native"
    backup_dir = Path(backup_dir)
    backup_dir.mkdir(parents=True, exist_ok=True)
    if native.is_dir():
        dst = backup_dir / "native-pre-retrofit"
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(native, dst)
        act("old bridge backed up", f"{native} -> {dst} (outside the project)")
        shutil.rmtree(native)
    shutil.copytree(chosen, native)
    act("bridge installed", f"{how} -> {native} "
                            f"({sum(1 for p in native.rglob('*') if p.is_file())} files)")

    # Tool swap: install the shipped native set byte-for-byte;
    # quarantine (move, never delete) the Chrome-era pair.
    tpl_tools = Path(skill) / "template" / "tools"
    ptools = project / "tools"
    ptools.mkdir(parents=True, exist_ok=True)
    installed = []
    for rel in NATIVE_FILES + [f"native_modes/{p.name}"
                               for p in sorted((tpl_tools / "native_modes").glob("*.mjs"))]:
        src, dst = tpl_tools / rel, ptools / rel
        if not src.is_file():
            blockers.append(f"shipped template is missing tools/{rel} — "
                            "the skill tree itself is incomplete")
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        ok = sha256_of(dst) == sha256_of(src)
        installed.append(f"{rel} ({'hash OK' if ok else 'HASH MISMATCH'})")
    act("native tool set installed", "; ".join(installed))
    legacy_dir = ptools / "legacy-chrome"
    for legacy in LEGACY_FILES:
        p = ptools / legacy
        if p.is_file():
            legacy_dir.mkdir(parents=True, exist_ok=True)
            before = sha256_of(p)
            shutil.move(str(p), str(legacy_dir / legacy))
            after = sha256_of(legacy_dir / legacy)
            act(f"quarantined tools/{legacy}",
                f"moved to tools/legacy-chrome/{legacy}; content unchanged "
                f"(sha256 {before[:12]}… == {after[:12]}…: {before == after})")

    protected_after = hash_tree(project, PROTECTED)
    if protected_after != protected_before:
        changed = [k for k in set(protected_before) | set(protected_after)
                   if protected_before.get(k) != protected_after.get(k)]
        blockers.append(f"PROTECTED ASSETS CHANGED (must never happen): "
                        f"{', '.join(changed[:10])}")
    else:
        act("protected assets verified untouched",
            f"all {len(protected_before)} protected files byte-identical "
            "before/after apply")
    return actions, blockers, protected_before, protected_after


# ---------------------------------------------------------------------
# Reporting / CLI
# ---------------------------------------------------------------------

def write_reports(report, md_path, json_path):
    if json_path:
        Path(json_path).parent.mkdir(parents=True, exist_ok=True)
        Path(json_path).write_text(json.dumps(report, indent=1, ensure_ascii=False) + "\n",
                                   encoding="utf-8")
    if md_path:
        lines = [f"# Retrofit report — {report['project']}", "",
                 f"- Mode: `{report['mode']}` · Tool: `retrofit.py` (CR-B2-08)",
                 f"- Skill: `{report['skill']}` · Repo: `{report['repo']}`",
                 f"- Binary: `{report.get('binary')}`", ""]
        if report.get("findings"):
            lines += ["## Findings (DETECT)", "",
                      "| ID | Severity | Check | Detail |", "|---|---|---|---|"]
            for f in report["findings"]:
                lines.append(f"| {f['id']} | {f['severity']} | {f['name']} | {f['detail']} |")
            lines.append("")
        if report.get("actions"):
            lines += ["## Actions (ACT)", ""]
            for a in report["actions"]:
                lines.append(f"- **{a['action']}** — {a['detail']}")
            lines.append("")
        if report.get("verify"):
            lines += ["## Verify (PROVE)", ""]
            for v in report["verify"]:
                lines.append(f"- **{v['leg']}**: {v['status']} — {v['evidence']}")
            lines.append("")
        if report.get("blockers"):
            lines += ["## Blockers / remainders", ""]
            for b in report["blockers"]:
                lines.append(f"- {b}")
            lines.append("")
        Path(md_path).parent.mkdir(parents=True, exist_ok=True)
        Path(md_path).write_text("\n".join(lines), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description="Retrofit a pre-adoption "
                                                 "Tall Tale project (CR-B2-08).")
    ap.add_argument("mode", choices=["audit", "apply", "verify"])
    ap.add_argument("project")
    ap.add_argument("--skill", default=None,
                    help="skill root (default: shared resolver — "
                         "template/tools/skill_root.py)")
    ap.add_argument("--repo", default=None,
                    help="TaleRender repo checkout (no default; or "
                         "set $TALERENDER_REPO)")
    ap.add_argument("--talerender-bin")
    ap.add_argument("--bridge", choices=["auto", "build", "package"], default="auto")
    ap.add_argument("--backup-dir")
    ap.add_argument("--allow-original", action="store_true")
    ap.add_argument("--telemetry-probe", type=int, default=0,
                    help="audit only: seconds to probe for a telemetry verdict (0 = skip)")
    ap.add_argument("--telemetry-timeout", type=int, default=2400,
                    help="verify only: telemetry timeout in seconds")
    ap.add_argument("--report-md")
    ap.add_argument("--report-json")
    args = ap.parse_args()

    project = Path(args.project).expanduser().resolve()
    try:
        skill = resolve_skill_root(explicit=args.skill, tool_file=__file__)
    except SkillRootError as exc:
        print(f"retrofit: {exc}", file=sys.stderr)
        sys.exit(2)
    repo = None
    if args.repo:
        repo = Path(args.repo)
    elif os.environ.get("TALERENDER_REPO"):
        repo = Path(os.environ["TALERENDER_REPO"])
    if repo is None:
        if args.mode == "apply":
            print("retrofit: apply needs the TaleRender repo (its "
                  "tools/bridge/build_bridge.py builds the bridge) — "
                  "pass --repo or set $TALERENDER_REPO", file=sys.stderr)
            sys.exit(2)
        print("retrofit: no --repo / $TALERENDER_REPO — repo legs "
              "(scene drift, repo-binary trap) skipped", file=sys.stderr)
    if not project.is_dir():
        print(f"retrofit: project dir not found: {project}", file=sys.stderr)
        sys.exit(2)
    if args.mode == "apply" and project == FIXTURE_ORIGINAL.resolve() \
            and not args.allow_original:
        print("retrofit: REFUSING to apply to the canonical fixture "
              f"original ({project}). Copy it first and apply to the "
              "copy, or pass --allow-original if this is truly intended.",
              file=sys.stderr)
        sys.exit(2)
    bin_path = resolve_binary(args.talerender_bin)
    tmp = tempfile.mkdtemp(prefix="retrofit-")
    report = {"tool": "retrofit.py (CR-B2-08)", "mode": args.mode,
              "project": str(project), "skill": str(skill),
              "repo": str(repo) if repo else None,
              "binary": bin_path, "staging_tmp": tmp}

    if args.mode == "audit":
        report["findings"] = detect(project, skill, repo, bin_path, tmp,
                                    telemetry_probe_s=args.telemetry_probe)
        write_reports(report, args.report_md, args.report_json)
        for f in report["findings"]:
            print(f"[{f['severity']}] {f['id']} {f['name']} — {f['detail']}")
        ready = not needs_retrofit(report["findings"])
        print(f"retrofit audit: {'NATIVE-READY' if ready else 'RETROFIT NEEDED'} "
              f"({sum(1 for f in report['findings'] if f['severity'] == 'FAIL')} FAIL, "
              f"{sum(1 for f in report['findings'] if f['severity'] == 'WARN')} WARN)")
        sys.exit(0 if ready else 3)

    if args.mode == "apply":
        if not bin_path:
            print("retrofit: no talerender binary — apply needs it for the "
                  "bridge build's era pairing", file=sys.stderr)
            sys.exit(2)
        report["findings"] = detect(project, skill, repo, bin_path, tmp)
        backup_dir = args.backup_dir or str(Path(tmp) / "backup")
        actions, blockers, _b, _a = apply_retrofit(
            project, skill, repo, bin_path, args.bridge, backup_dir, tmp)
        report["actions"] = actions
        report["blockers"] = blockers
        report["backup_dir"] = backup_dir
        report["staging_kept"] = tmp
        # Fast post-verifies (telemetry is verify's leg, by design).
        post = detect(project, skill, repo, bin_path, tmp)
        report["findings_after"] = post
        fails = [f for f in post if f["severity"] == "FAIL"]
        report["verify"] = [{
            "leg": "post-apply DETECT",
            "status": "PASS" if not fails else "FAIL",
            "evidence": ("no FAIL findings after apply" if not fails else
                         "; ".join(f"{f['id']} {f['name']}" for f in fails))}]
        write_reports(report, args.report_md, args.report_json)
        for a in actions:
            print(f"ACT  {a['action']} — {a['detail']}")
        for b in blockers:
            print(f"BLOCKER {b}")
        ok = not blockers and not fails
        print(f"retrofit apply: {'DONE' if ok else 'FAILED'} "
              f"(staging + logs kept at {tmp})")
        sys.exit(0 if ok else 1)

    # verify
    legs = []
    ok_all = True
    if bin_path:
        ok, ev = era_check(bin_path, tmp)
        legs.append({"leg": "binary era", "status": "PASS" if ok else "FAIL", "evidence": ev})
        ok_all &= ok
    else:
        legs.append({"leg": "binary era", "status": "FAIL", "evidence": "no binary found"})
        ok_all = False
    film_dir = project / "native" / "film"
    ok, out = filmdata_validate(skill, film_dir, project / "native" / "film.json", tmp)
    legs.append({"leg": "P4 filmdata_validate",
                 "status": "PASS" if ok else ("SKIPPED" if ok is None else "FAIL"),
                 "evidence": out})
    ok_all &= bool(ok)
    if bin_path and film_dir.is_dir():
        t0 = time.time()
        status, ev = telemetry(bin_path, film_dir, args.telemetry_timeout)
        legs.append({"leg": "binary --film-telemetry",
                     "status": status,
                     "evidence": f"{ev} (wall {time.time() - t0:.0f}s)"})
        ok_all &= status == "PASS"
    report["verify"] = legs
    write_reports(report, args.report_md, args.report_json)
    for v in legs:
        print(f"[{v['status']}] {v['leg']} — {v['evidence']}")
    print(f"retrofit verify: {'PASS' if ok_all else 'FAIL'}")
    sys.exit(0 if ok_all else 1)


if __name__ == "__main__":
    main()
