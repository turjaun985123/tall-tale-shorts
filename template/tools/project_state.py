#!/usr/bin/env python3
"""Project state ledger for a Tall Tale project: data/project.json.

The pipeline's stages (SKILL.md sections 3-6) leave artifacts on disk, but
until v6 nothing recorded WHICH inputs and WHICH tool versions produced
them -- a killed or interrupted run could only be recovered by re-deriving
state from the artifacts at full re-inspection cost (v5 incidents: the
Onoda coordinator, seat 3C, seat B3). This helper is that record. It never
runs a stage itself; the workflow stamps a stage right after running it,
and any later agent asks the ledger what is still true.

  python3 tools/project_state.py [--project DIR] [--skill DIR] init
  python3 tools/project_state.py [--project DIR] [--skill DIR] stamp <stage>
  python3 tools/project_state.py [--project DIR] [--skill DIR] status
  python3 tools/project_state.py [--project DIR] [--skill DIR] resume [--to <stage>]
  python3 tools/project_state.py [--project DIR] [--skill DIR] verify

Freshness is DERIVED, never trusted: `status` re-hashes every recorded
input/output (sha256 of file bytes; directories as a sha256 over the
sorted (path, hash) manifest of their files) and compares against the
ledger. mtimes are never read. A stage is:

  FRESH         inputs, outputs and tool stamps all match the ledger
  STALE         an input/output changed (the file is named), an input or
                output is missing-but-expected, or an upstream stage is
                not FRESH
  TOOL-CHANGED  a STALE flavour, flagged distinctly: the stage's tool
                file hash or the skill version moved since the stamp
  MISSING       never stamped, or a stamped output file is gone

`resume --to <stage>` prints the minimal ordered list of stages to re-run
to reach that stage: the not-FRESH stages among its ancestors, plus any
FRESH ancestor downstream of one of them (its inputs are about to change),
in pipeline order, each with the real command from SKILL.md.

`verify` is the gate form of `status`: exit 0 iff the whole chain is
FRESH, 1 otherwise. `status` is the report form: exit 0 unless the ledger
itself is unusable. A missing or corrupt ledger is a LOUD error (exit 2)
on every command -- the ledger is never silently reset or rewritten.

Stage table = the pipeline as SKILL.md actually invokes it (voice/words
live in the skill's scripts/, addressed via the SKILL path exactly as
SKILL.md addresses them; build/cues/mix/check/sheet/video use the
project's own copies). The page-boot input set (build/ + script.json +
data/lines.json + data/words.json) is what template/src/main.ts and
core/timing.ts actually fetch.

CR-B2-06 AMENDMENT (Chrome replacement, native era): the stage table
below is the NATIVE pipeline. cues is emitted from the bridged scene
data by tools/cues_native.py (never by evaluating a page); check /
sheet / video run through tools/capture_native.mjs with
RENDERER=native; a new `bridge` stage (the TaleRender repo's
tools/bridge/build_bridge.py, run from the repo checkout — it is not
a project file, so it carries no project tool stamp) produces
native/ from the timing data + transcribed scenes, and every native
stage depends on it. No stage's run command names capture.mjs or
any Chrome step; the old `build` stage remains only because the
transcription/skeleton export still reads src/, and no native stage
depends on it.
"""
import argparse, hashlib, json, os, sys
from datetime import datetime, timezone
from pathlib import Path

try:
    from skill_root import SkillRootError, resolve_skill_root
except ImportError:  # invoked in a way that lost this file's directory
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from skill_root import SkillRootError, resolve_skill_root

FORMAT = "tall-tale-project-state"
LEDGER_VERSION = 1
LEDGER_REL = "data/project.json"

# Pipeline order. deps = real data flow (a stage's inputs already name the
# upstream outputs; deps drive downstream-staleness propagation + resume).
# Note build has NO dep on script: `bun run build` bundles src/ only --
# script.json is fetched by the page at run time, so a script edit must
# not force a rebuild.
STAGES = [
    {"name": "script",
     "run": "python3 tools/script_lint.py .",
     "tools": ["tools/script_lint.py"],
     "inputs": [], "outputs": ["script.json"], "deps": []},
    {"name": "build",
     "run": "bun run build",
     "tools": ["package.json"],
     "inputs": ["src/", "package.json"], "outputs": ["build/"], "deps": []},
    {"name": "voice",
     "run": "SKILL/scripts/py SKILL/scripts/voice.py .",
     "tools": ["skill:scripts/voice.py"],
     "inputs": ["script.json"],
     "outputs": ["data/narration.wav", "data/lines.json"], "deps": ["script"]},
    {"name": "words",
     "run": "SKILL/scripts/py SKILL/scripts/words.py .",
     "tools": ["skill:scripts/words.py"],
     "inputs": ["script.json", "data/narration.wav", "data/lines.json"],
     "outputs": ["data/words.json", "data/words.txt"], "deps": ["voice"]},
    {"name": "bridge",
     "run": "python3 <talerender-repo>/tools/bridge/build_bridge.py "
            "--project . --scenes <transcribed *.scene.json dir>",
     "tools": [],
     "inputs": ["script.json", "data/lines.json", "data/words.json"],
     "outputs": ["native/"], "deps": ["words"]},
    {"name": "cues",
     "run": "python3 tools/cues_native.py .",
     "tools": ["tools/cues_native.py"],
     "inputs": ["native/", "script.json", "data/lines.json",
                "data/words.json"],
     "outputs": ["data/cues.json"], "deps": ["bridge", "words"]},
    {"name": "mix",
     "run": "SKILL/scripts/py tools/mix.py .",
     "tools": ["tools/mix.py"],
     "inputs": ["script.json", "data/cues.json", "data/narration.wav"],
     "outputs": ["data/mix.wav"], "deps": ["cues", "voice"]},
    {"name": "check",
     "run": "RENDERER=native node tools/capture_native.mjs check",
     "tools": ["tools/capture_native.mjs"],
     "inputs": ["native/", "script.json", "data/lines.json",
                "data/words.json"],
     "outputs": [], "deps": ["bridge", "words"]},
    {"name": "sheet",
     "run": "RENDERER=native node tools/capture_native.mjs sheet "
            "review/all.jpg 0.5 9",
     "tools": ["tools/capture_native.mjs"],
     "inputs": ["native/", "script.json", "data/lines.json",
                "data/words.json"],
     "outputs": ["review/all.jpg"], "deps": ["bridge", "words"]},
    {"name": "video",
     "run": "RENDERER=native node tools/capture_native.mjs video "
            "renders/<slug>.mp4",
     "tools": ["tools/capture_native.mjs"],
     "inputs": ["native/", "script.json", "data/lines.json",
                "data/words.json", "data/mix.wav"],
     "outputs": ["renders/"], "deps": ["bridge", "words", "mix"]},
]
STAGE = {s["name"]: s for s in STAGES}
ORDER = [s["name"] for s in STAGES]


def die(msg, code=2):
    print(f"project_state: {msg}", file=sys.stderr)
    sys.exit(code)


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def hash_path(root, rel):
    """Ledger entry for one declared path: file hash, directory manifest
    hash, or a missing marker. Never raises on absence -- stamp records
    reality, status interprets it."""
    p = root / rel
    if not p.exists() and not p.is_symlink():
        return {"path": rel, "missing": True}
    if p.is_dir():
        entries = []
        for f in sorted(p.rglob("*")):
            if f.is_symlink():
                entries.append([f.relative_to(p).as_posix(),
                                "link:" + os.readlink(f)])
            elif f.is_file():
                entries.append([f.relative_to(p).as_posix(), sha256_file(f)])
        manifest = json.dumps(entries, separators=(",", ":"))
        return {"path": rel, "kind": "dir",
                "sha256": hashlib.sha256(manifest.encode()).hexdigest(),
                "files": len(entries)}
    return {"path": rel, "kind": "file", "sha256": sha256_file(p)}


def resolve_skill(args):
    """Skill root for the skill-side tool stamps (voice.py / words.py).

    RECONCILED onto the shared resolver (v7 P2; this function used to
    be a second, parallel implementation — a guarded parents[2]
    guess). Two deliberate adapter semantics are preserved, because
    this tool's contract differs from a catalog lookup's:

    * An explicit value (--skill, $SKILL, $TALL_TALE_SKILL) is trusted
      AS GIVEN, unvalidated. project_state is a ledger: stamp records
      reality (a path, a hash, a missing marker) and status interprets
      it, so a not-quite-skill directory is still meaningful input to
      record — the shared resolver's hard fail on an invalid explicit
      value would make stamp/status raise where they must record.
    * Absence yields None, never an exception (callers turn None into
      missing tool stamps, not a crash).

    Everything else — discovery when nothing explicit is given — is
    the ONE shared chain (skill_root.resolve_skill_root: marker
    walk-up from this file / cwd, then the scaffold stamp), so a
    project copy of this tool now finds the skill through the
    project's .tall-tale/skill-root stamp, which the old parents[2]
    guess never could."""
    for cand in (args.skill, os.environ.get("SKILL"),
                 os.environ.get("TALL_TALE_SKILL")):
        if cand:
            return Path(cand)
    try:
        return resolve_skill_root(tool_file=__file__)
    except SkillRootError:
        return None


def skill_version(root):
    if root is None:
        return None
    try:
        for line in (root / "SKILL.md").read_text().splitlines()[:20]:
            if line.startswith("version:"):
                return line.split(":", 1)[1].strip()
    except OSError:
        pass
    return None


class Ctx:
    def __init__(self, args):
        self.proj = Path(args.project)
        self.skill = resolve_skill(args)
        self.skill_ver = skill_version(self.skill)
        self.ledger_path = self.proj / LEDGER_REL

    def tool_hash(self, key):
        """Current hash of a stage's tool file, or None when the file
        cannot be resolved (skill-side tool with no skill path known)."""
        if key.startswith("skill:"):
            if self.skill is None:
                return None
            p = self.skill / key[len("skill:"):]
        else:
            p = self.proj / key
        return sha256_file(p) if p.is_file() else None

    def hash(self, rel):
        return hash_path(self.proj, rel)


def load_ledger(ctx, must_exist=True):
    if not ctx.ledger_path.exists():
        if must_exist:
            die(f"no ledger at {LEDGER_REL} -- run: "
                f"project_state.py init")
        return None
    try:
        led = json.loads(ctx.ledger_path.read_text())
    except (OSError, ValueError) as e:
        die(f"CORRUPT LEDGER: {LEDGER_REL} is not readable JSON "
            f"({type(e).__name__}: {e}) -- refusing to continue; "
            f"the file was NOT modified. Fix it by hand or delete it "
            f"and re-run init (all stage state will read MISSING).")
    if not isinstance(led, dict) or led.get("format") != FORMAT:
        die(f"CORRUPT LEDGER: {LEDGER_REL} has no \"{FORMAT}\" format "
            f"tag -- refusing to continue; the file was NOT modified.")
    if led.get("version") != LEDGER_VERSION:
        die(f"UNSUPPORTED LEDGER: {LEDGER_REL} is format version "
            f"{led.get('version')!r}, this tool speaks "
            f"{LEDGER_VERSION} -- refusing to continue; "
            f"the file was NOT modified.")
    if not isinstance(led.get("stages"), dict):
        die(f"CORRUPT LEDGER: {LEDGER_REL} has no stages object -- "
            f"refusing to continue; the file was NOT modified.")
    return led


def save_ledger(ctx, led):
    led["updated"] = now()
    tmp = ctx.ledger_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(led, indent=1, sort_keys=True) + "\n")
    os.replace(tmp, ctx.ledger_path)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def stage_record(ctx, name):
    s = STAGE[name]
    return {
        "inputs": [ctx.hash(r) for r in s["inputs"]],
        "outputs": [ctx.hash(r) for r in s["outputs"]],
        "tools": {k: ctx.tool_hash(k) for k in s["tools"]},
        "skill_version": ctx.skill_ver,
        "stamped_at": now(),
    }


def compute_status(ctx, led):
    """{stage: (status, [reasons])} in pipeline order. Status is one of
    FRESH / STALE / TOOL-CHANGED / MISSING; only FRESH counts as fresh."""
    out = {}
    for name in ORDER:
        s = STAGE[name]
        rec = led["stages"].get(name)
        if rec is None:
            out[name] = ("MISSING", ["never stamped"])
            continue
        reasons, missing, stale, toolchg = [], False, False, False
        for key, old in rec.get("tools", {}).items():
            new = ctx.tool_hash(key)
            if new != old:
                toolchg = True
                reasons.append(f"TOOL-CHANGED: tool {key} "
                               f"hash differs from stamp")
        old_sv, new_sv = rec.get("skill_version"), ctx.skill_ver
        if old_sv is not None and new_sv is not None and old_sv != new_sv:
            toolchg = True
            reasons.append(f"TOOL-CHANGED: skill version "
                           f"{old_sv} -> {new_sv} since stamp")
        for e in rec.get("inputs", []):
            cur = ctx.hash(e["path"])
            if cur.get("missing") and not e.get("missing"):
                stale = True
                reasons.append(f"input missing: {e['path']}")
            elif e.get("missing") and not cur.get("missing"):
                stale = True
                reasons.append(f"input appeared: {e['path']}")
            elif not e.get("missing") and not cur.get("missing") \
                    and cur["sha256"] != e["sha256"]:
                stale = True
                reasons.append(f"input changed: {e['path']}")
        for e in rec.get("outputs", []):
            cur = ctx.hash(e["path"])
            if cur.get("missing") and not e.get("missing"):
                missing = True
                reasons.append(f"output missing: {e['path']}")
            elif e.get("missing") and not cur.get("missing"):
                stale = True
                reasons.append(f"output appeared: {e['path']}")
            elif not e.get("missing") and not cur.get("missing") \
                    and cur["sha256"] != e["sha256"]:
                stale = True
                reasons.append(f"output changed: {e['path']}")
        for dep in s["deps"]:
            if out[dep][0] != "FRESH":
                stale = True
                reasons.append(f"upstream {dep} is {out[dep][0]}")
        status = ("MISSING" if missing else
                  "TOOL-CHANGED" if toolchg else
                  "STALE" if stale else "FRESH")
        out[name] = (status, reasons)
    return out


def print_status(st):
    for name in ORDER:
        status, reasons = st[name]
        print(f"{name:<7} {status}")
        for r in reasons:
            print(f"        - {r}")


def ancestors(target):
    seen, stack = set(), [target]
    while stack:
        n = stack.pop()
        if n not in seen:
            seen.add(n)
            stack.extend(STAGE[n]["deps"])
    return seen


def cmd_init(ctx):
    led = load_ledger(ctx, must_exist=False)
    if led is not None:
        print(f"project_state: ledger already initialized at "
              f"{LEDGER_REL} ({len(led['stages'])} stage(s) stamped)")
        return 0
    ctx.ledger_path.parent.mkdir(parents=True, exist_ok=True)
    save_ledger(ctx, {"format": FORMAT, "version": LEDGER_VERSION,
                      "skill_version": ctx.skill_ver,
                      "created": now(), "stages": {}})
    print(f"project_state: created {LEDGER_REL} "
          f"(skill version: {ctx.skill_ver or 'unknown'})")
    return 0


def cmd_stamp(ctx, name):
    if name not in STAGE:
        die(f"unknown stage {name!r} -- stages: {', '.join(ORDER)}")
    led = load_ledger(ctx)
    rec = stage_record(ctx, name)
    old = led["stages"].get(name)
    if old is not None and \
            {k: v for k, v in old.items() if k != "stamped_at"} == \
            {k: v for k, v in rec.items() if k != "stamped_at"}:
        print(f"stamp {name}: unchanged (idempotent no-op)")
        return 0
    led["stages"][name] = rec
    save_ledger(ctx, led)
    print(f"stamp {name}: recorded "
          f"{len(rec['inputs'])} input(s), {len(rec['outputs'])} "
          f"output(s), tools: {', '.join(rec['tools'])}")
    return 0


def cmd_status(ctx):
    led = load_ledger(ctx)
    print_status(compute_status(ctx, led))
    return 0


def cmd_verify(ctx):
    led = load_ledger(ctx)
    st = compute_status(ctx, led)
    print_status(st)
    bad = [n for n in ORDER if st[n][0] != "FRESH"]
    if bad:
        print(f"VERIFY: FAILED -- not fresh: {', '.join(bad)}")
        return 1
    print("VERIFY: OK -- whole chain FRESH")
    return 0


def cmd_resume(ctx, target):
    if target not in STAGE:
        die(f"unknown stage {target!r} -- stages: {', '.join(ORDER)}")
    led = load_ledger(ctx)
    st = compute_status(ctx, led)
    anc = ancestors(target)
    todo, in_todo = [], set()
    for name in ORDER:  # pipeline order; deps always precede dependents
        if name not in anc:
            continue
        if st[name][0] != "FRESH" or \
                any(d in in_todo for d in STAGE[name]["deps"]):
            todo.append(name)
            in_todo.add(name)
    if not todo:
        print(f"resume: nothing to do -- chain to {target} is FRESH")
        return 0
    print(f"resume: {len(todo)} stage(s) to re-run to reach {target}:")
    for i, name in enumerate(todo, 1):
        why = st[name][0] if st[name][0] != "FRESH" \
            else "downstream of a re-run"
        print(f"  {i}. {name} ({why}) -- {STAGE[name]['run']}")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(
        prog="project_state.py",
        description="Tall Tale project state ledger (data/project.json): "
                    "derived freshness, tool-change detection, resume.")
    ap.add_argument("--project", default=".",
                    help="project directory (default: .)")
    ap.add_argument("--skill", default=None,
                    help="skill root (for voice.py/words.py tool stamps; "
                         "default: $SKILL, else this file's skill tree)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init", help="create data/project.json")
    sp = sub.add_parser("stamp", help="record a stage's hashes after it ran")
    sp.add_argument("stage")
    sub.add_parser("status", help="per-stage FRESH/STALE/TOOL-CHANGED/MISSING")
    rp = sub.add_parser("resume", help="minimal ordered re-run list")
    rp.add_argument("--to", default="video",
                    help="target stage (default: video)")
    sub.add_parser("verify", help="exit 0 iff the whole chain is FRESH")
    args = ap.parse_args(argv)
    ctx = Ctx(args)
    if args.cmd == "init":
        return cmd_init(ctx)
    if args.cmd == "stamp":
        return cmd_stamp(ctx, args.stage)
    if args.cmd == "status":
        return cmd_status(ctx)
    if args.cmd == "verify":
        return cmd_verify(ctx)
    if args.cmd == "resume":
        return cmd_resume(ctx, args.to)
    return 2


if __name__ == "__main__":
    sys.exit(main())
