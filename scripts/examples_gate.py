#!/usr/bin/env python3
"""examples_gate.py — Gate L: the examples gate (v7 P2, E1; roadmap §4.6/§5 D4).

WHY THIS GATE EXISTS. D4 was a gate escape, twice over: the strict check
works, but no gate ever executed the shipped examples, so ex06 shipped
green with canvas-overflow staging while its own CHECKS.md asserted
"Canvas overflow: none" as an unexecuted claim (b2-18 §1). This gate is
D4's recurrence prevention: a shipped example's CHECKS.md is a contract
that is EXECUTED here, not prose that is believed.

WHAT IT DOES, per shipped example (library/examples/ex*/):
  1. SCAFFOLD  a throwaway project with scripts/new_video.sh.
  2. OVERLAY   the example's script.json + src/shots.ts + data/ onto it
               (the overlay every example README prescribes).
  3. BUILD     `bun run build` in the overlaid project — the example's
               staging must compile against the CURRENT engine.
  4. STRICT    the production strict check (CAP_CHECK=strict,
               tools/capture_native.mjs check) over the overlaid
               project. If the example carries a transcription
               (library/examples/<ex>/scenes/*.scene.json) and the
               TaleRender bridge builder is present, the gate bridges
               first, then checks. If the project is not bridged, the
               strict leg is UNEXECUTED — and an unexecuted
               machine-checkable claim is a gate FAILURE, never a skip
               (that is the whole lesson of D4).
  5. CENSUS    every claim line of the example's CHECKS.md is
               classified and disposed:
               - machine-checkable lines are ASSERTED by this gate
                 (duration/line-count header vs data/lines.json +
                 script.json; "Engine features exercised" symbols vs
                 src/shots.ts; "Canvas overflow: none" and
                 "Continuity: ..." vs the strict check's verdict);
               - human-only lines (visual/render judgements no shipped
                 tool can decide) must carry the marker
                     <!-- gate: human-only -->
                 on the line itself. An UNMARKED human-only line is a
                 census FAILURE. A marker never excuses a
                 machine-checkable claim: classification runs first,
                 and a marked machine-checkable line is still asserted.
               - lines opening "Seat-verified numerics" are RECORDS
                 (a past verification, cited as evidence), not pass
                 criteria; they are counted, not asserted.

VERDICT CONTRACT (house style): one line per example, then
  EXAMPLES GATE: PASS|FAIL  (n/m examples pass; legs + census counts)
Exit 0 = PASS, 1 = FAIL, 2 = usage/tool error (gate itself broken).

Usage: python3 scripts/examples_gate.py [--keep] [--only ex06-finn-pip]
Env:   TALERENDER_BIN, TALERENDER_REPO — as in scripts/selftest.sh.
Cost:  CPU only, no render; ~1-2 s per example on this VM class.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXAMPLES_DIR = os.path.join(SKILL, "library", "examples")
HUMAN_MARKER = "<!-- gate: human-only -->"
TIMEOUT = 180


def run(cmd, cwd=None, env=None, timeout=TIMEOUT):
    e = dict(os.environ)
    if env:
        e.update(env)
    try:
        p = subprocess.run(cmd, cwd=cwd, env=e, capture_output=True,
                           text=True, timeout=timeout)
        return p.returncode, p.stdout + p.stderr
    except subprocess.TimeoutExpired:
        return 124, f"TIMEOUT after {timeout}s: {' '.join(cmd)}"


def find_bun():
    b = shutil.which("bun")
    if b:
        return b
    for cand in ("/opt/hatch-image/bin/bun",
                 os.path.expanduser("~/.bun/bin/bun")):
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return None


# ---------------------------------------------------------------- census
DUR_RE = re.compile(
    r"Duration \(estimate\): \*\*([\d.]+) s\*\*, (\d+) lines?")
TOKEN_RE = re.compile(r"`([^`]+)`")


def feature_tokens(checks_text):
    """Backticked symbols in the 'Engine features exercised' section."""
    if "## Engine features exercised" not in checks_text:
        return None  # section missing is itself a census failure
    sec = checks_text.split("## Engine features exercised", 1)[1]
    sec = sec.split("\n## ", 1)[0]
    # Tokens inside a parenthetical marked "seat-verified" are RECORDS
    # (a past verification cited as evidence), not exercised-symbol
    # claims — drop those spans before extracting (nesting-aware).
    out_chars, depth, span = [], 0, ""
    for ch in sec:
        if ch == "(":
            depth += 1
            if depth == 1:
                span = ""
                continue
        if depth > 0:
            span += ch
            if ch == ")":
                depth -= 1
                if depth == 0:
                    if "seat-verified" not in span:
                        out_chars.append("(" + span)
                    span = ""
            continue
        out_chars.append(ch)
    sec = "".join(out_chars)
    out = []
    for tok in TOKEN_RE.findall(sec):
        bare = re.sub(r"\([^)]*\)", "", tok)          # drop ('args')
        ids = re.findall(r"[A-Za-z_][A-Za-z0-9_]*", bare)
        if ids:
            out.append((tok, ids[-1]))
    return out


def claim_lines(checks_text):
    """Yield (kind, line) for every claim line in a CHECKS.md.
    kind: 'shot-row' | 'qa' | 'other-bullet'."""
    section = None
    for raw in checks_text.splitlines():
        line = raw.rstrip()
        if line.startswith("## "):
            section = line[3:].strip().lower()
            continue
        if re.match(r"\| S\d", line):
            yield ("shot-row", line)
        elif line.startswith("- ") and section and \
                "qa pass criteria" in section:
            yield ("qa", line)
        elif line.startswith("- ") and section and \
                "known limit" in line.lower():
            yield ("qa", line)


def census(ex_dir, strict):
    """Classify + assert every claim line. strict = dict with keys
    ran (bool), ok (bool), output (str). Returns (failures, counts)."""
    checks_path = os.path.join(ex_dir, "CHECKS.md")
    text = open(checks_path).read()
    shots = open(os.path.join(ex_dir, "src", "shots.ts")).read()
    failures = []
    counts = {"asserted": 0, "human_marked": 0, "records": 0,
              "unmarked_human": 0}

    # Header duration / line-count claim vs shipped data.
    m = DUR_RE.search(text)
    if not m:
        failures.append("census: no parseable 'Duration (estimate)' "
                        "header claim in CHECKS.md")
    else:
        want_dur, want_lines = float(m.group(1)), int(m.group(2))
        lines = json.load(open(os.path.join(ex_dir, "data",
                                            "lines.json")))
        script = json.load(open(os.path.join(ex_dir, "script.json")))
        got_dur = float(lines["duration"])
        got_lines = len(script["lines"])
        if abs(got_dur - want_dur) > 0.06:
            failures.append(
                f"census: duration claim {want_dur}s != data/lines.json "
                f"{got_dur}s")
        elif got_lines != want_lines:
            failures.append(
                f"census: line-count claim {want_lines} != script.json "
                f"{got_lines} lines")
        else:
            counts["asserted"] += 1

    # Engine-features symbols vs src/shots.ts.
    toks = feature_tokens(text)
    if toks is None:
        failures.append("census: no 'Engine features exercised' section")
    else:
        for tok, ident in toks:
            if ident in shots:
                counts["asserted"] += 1
            else:
                failures.append(
                    f"census: feature claim `{tok}` — symbol '{ident}' "
                    f"not found in src/shots.ts")

    # Shot rows + QA bullets.
    for kind, line in claim_lines(text):
        body = line[2:] if line.startswith("- ") else line
        if body.startswith("Seat-verified numerics"):
            counts["records"] += 1
            continue
        asserted_here = False
        if "Canvas overflow: none" in body:
            asserted_here = True
            if not strict["ran"]:
                failures.append(
                    "assert: 'Canvas overflow: none' is machine-"
                    "checkable but the strict check did not execute "
                    f"({strict['why']}) — unexecuted claim (D4 class)")
            elif not strict["ok"]:
                failures.append(
                    "assert: 'Canvas overflow: none' FAILED by the "
                    "strict check (no CHECK OK)")
            else:
                counts["asserted"] += 1
        if re.search(r"Continuity:", body):
            asserted_here = True
            if not strict["ran"]:
                failures.append(
                    "assert: 'Continuity: ...' is machine-checkable "
                    "but the strict check did not execute "
                    f"({strict['why']}) — unexecuted claim (D4 class)")
            elif not strict["ok"]:
                failures.append(
                    "assert: 'Continuity: ...' FAILED by the strict "
                    "check (no CHECK OK)")
            else:
                counts["asserted"] += 1
        # Any remaining (human) content needs the marker when the line
        # is not fully machine-asserted.
        remainder = body
        if asserted_here:
            remainder = remainder.replace("Canvas overflow: none", "")
            remainder = re.sub(r"Continuity:[^.]*\.?", "", remainder)
            remainder = re.sub(r"[|\s\-—·,;:]+", " ", remainder).strip()
        if not asserted_here or len(remainder) > 12:
            if HUMAN_MARKER in line:
                counts["human_marked"] += 1
            else:
                counts["unmarked_human"] += 1
                failures.append(
                    f"census: unmarked human-only {kind} line (no "
                    f"'{HUMAN_MARKER}'): {body[:110]}")
    return failures, counts


# ---------------------------------------------------------------- legs
def strict_check(proj, ex_dir):
    """Run (or attempt) the production strict check. Returns dict."""
    manifest = os.path.join(proj, "native", "film.json")
    if not os.path.isfile(manifest):
        scenes = os.path.join(ex_dir, "scenes")
        have_scenes = os.path.isdir(scenes) and any(
            f.endswith(".scene.json") for f in os.listdir(scenes))
        repo = os.environ.get(
            "TALERENDER_REPO",
            os.path.expanduser("~/workspace/talerender"))
        builder = os.path.join(repo, "tools", "bridge",
                               "build_bridge.py")
        if have_scenes and os.path.isfile(builder):
            # --force (CD-3/G-1): the scaffold always contains the
            # template's native/ skeleton (.gitkeep dirs), and the
            # builder refuses to overwrite any pre-existing managed
            # path without it — without --force the strict leg is
            # UNEXECUTED for every bridged example.
            rc, out = run(["python3", builder, "--project", proj,
                           "--scenes", scenes, "--force"], timeout=600)
            if rc != 0:
                tail = out.strip().splitlines()
                return {"ran": False, "ok": False,
                        "why": "bridge builder failed: " +
                               (tail[-1][:160] if tail
                                else f"exit {rc} (no output)"),
                        "output": out}
        else:
            # Capture the production check's own refusal as evidence,
            # then classify: not bridged -> strict leg unexecuted.
            rc, out = run(["node", "tools/capture_native.mjs", "check"],
                          cwd=proj,
                          env={"CAP_CHECK": "strict",
                               "RENDERER": "native"})
            first = out.strip().splitlines()[0][:160] if out.strip() \
                else f"exit {rc}"
            return {"ran": False, "ok": False,
                    "why": "project not bridged (no transcription: "
                           "0 *.scene.json shipped with the example); "
                           "production check refuses: " + first,
                    "output": out}
    rc, out = run(["node", "tools/capture_native.mjs", "check"],
                  cwd=proj,
                  env={"CAP_CHECK": "strict", "RENDERER": "native"},
                  timeout=900)
    return {"ran": True, "ok": rc == 0 and "CHECK OK" in out,
            "why": "", "output": out}


def gate_example(ex_dir, work_root, bun):
    name = os.path.basename(ex_dir.rstrip("/"))
    # CD-2/G-2: every leg key exists from the start, so an early
    # return (e.g. scaffold failure) can never leave the verdict
    # printer short of a key — every failure mode must still emit
    # its per-example verdict line.
    legs = {"scaffold": "-", "overlay": "-", "build": "-",
            "strict": "-", "census": "-"}
    failures = []
    rc, out = run(["bash", os.path.join(SKILL, "scripts",
                                        "new_video.sh"),
                   name, "--dir", work_root])
    proj = os.path.join(work_root, name)
    legs["scaffold"] = "OK" if rc == 0 and os.path.isdir(proj) \
        else f"FAIL rc={rc}"
    if legs["scaffold"] != "OK":
        return name, legs, [f"scaffold failed: {out[-300:]}"], None
    # Overlay (the README-prescribed copy).
    try:
        shutil.copy(os.path.join(ex_dir, "script.json"),
                    os.path.join(proj, "script.json"))
        shutil.copy(os.path.join(ex_dir, "src", "shots.ts"),
                    os.path.join(proj, "src", "shots.ts"))
        for f in os.listdir(os.path.join(ex_dir, "data")):
            shutil.copy(os.path.join(ex_dir, "data", f),
                        os.path.join(proj, "data", f))
        legs["overlay"] = "OK"
    except OSError as e:
        legs["overlay"] = f"FAIL {e}"
        return name, legs, [f"overlay failed: {e}"], None
    if bun:
        rc, out = run([bun, "run", "build"], cwd=proj)
        legs["build"] = "OK" if rc == 0 else f"FAIL rc={rc}"
        if rc != 0:
            failures.append("build failed: " + out.strip()[-300:])
    else:
        legs["build"] = "UNRUN (no bun)"
        failures.append("build leg could not run: bun not found")
    strict = strict_check(proj, ex_dir)
    legs["strict"] = "OK" if strict["ran"] and strict["ok"] else \
        ("FAILED" if strict["ran"] else "UNEXECUTED")
    cfail, counts = census(ex_dir, strict)
    failures.extend(cfail)
    legs["census"] = f"asserted {counts['asserted']}, human-marked " \
                     f"{counts['human_marked']}, records " \
                     f"{counts['records']}, unmarked " \
                     f"{counts['unmarked_human']}"
    return name, legs, failures, counts


def main(argv):
    only = None
    keep = "--keep" in argv
    if "--only" in argv:
        only = argv[argv.index("--only") + 1]
    bun = find_bun()
    examples = sorted(
        os.path.join(EXAMPLES_DIR, d) for d in os.listdir(EXAMPLES_DIR)
        if d.startswith("ex") and
        os.path.isdir(os.path.join(EXAMPLES_DIR, d)))
    if only:
        examples = [e for e in examples
                    if os.path.basename(e) == only]
        if not examples:
            print(f"examples_gate: no such example: {only}")
            return 2
    work_root = tempfile.mkdtemp(prefix="examples-gate-")
    n_pass = 0
    try:
        for ex_dir in examples:
            # CD-2/G-2: a crash inside one example's legs must still
            # emit that example's verdict line (FAIL naming the
            # error) and must never take the gate's own verdict line
            # down with it — a gate that dies silently is the v6 B1
            # failure in miniature.
            try:
                name, legs, failures, _ = gate_example(ex_dir,
                                                       work_root, bun)
            except Exception as e:  # noqa: BLE001 — verdict first
                name = os.path.basename(ex_dir.rstrip("/"))
                legs = {}
                failures = [f"gate error: {type(e).__name__}: {e}"]
            verdict = "PASS" if not failures else "FAIL"
            if not failures:
                n_pass += 1
            print(f"{name}: {verdict}  [scaffold "
                  f"{legs.get('scaffold', '-')} · "
                  f"overlay {legs.get('overlay', '-')} · build "
                  f"{legs.get('build', '-')} "
                  f"· strict {legs.get('strict', '-')} · census "
                  f"{legs.get('census', '-')}]")
            for f in failures:
                print(f"    FAIL: {f}")
            sys.stdout.flush()
    finally:
        if not keep:
            shutil.rmtree(work_root, ignore_errors=True)
        else:
            print(f"(kept work dir: {work_root})")
    total = len(examples)
    verdict = "PASS" if n_pass == total else "FAIL"
    print(f"EXAMPLES GATE: {verdict}  ({n_pass}/{total} examples pass)")
    return 0 if verdict == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
