#!/usr/bin/env python3
"""Agent-facing, stdlib-only orchestration for Tall Tale Shorts.

Examples:
  scripts/py scripts/run.py plan ./myshort
  scripts/py scripts/run.py check ./myshort --json
  scripts/py scripts/run.py review ./myshort --guides

This coordinates the existing gates; it does not change their thresholds or
the Chrome renderer's output quality settings.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
VALID_MODES = {"draft", "standard", "high-quality", "quick", "educational", "client-review", "experimental"}
STRICT_MODES = VALID_MODES - {"draft"}
# Modes that may ship a deliverable master, and therefore must pass the
# Gate 8 independent critic (see run_critic_gate) before one is rendered.
# "draft" never ships; "quick" is review-only and is blocked from the
# master stage outright in ensure_mode_contract.
CRITIC_MODES = {"standard", "high-quality", "educational", "client-review", "experimental"}


class RunFailure(RuntimeError):
    def __init__(self, message: str, code: str = "PIPELINE_ERROR"):
        super().__init__(message)
        self.code = code


def load_project(project: Path) -> tuple[dict[str, Any], str]:
    project = project.resolve()
    path = project / "script.json"
    if not project.is_dir() or not path.is_file():
        raise RunFailure(f"project must be a folder containing script.json: {project}", "PROJECT_NOT_FOUND")
    try:
        script = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise RunFailure(f"cannot read {path}: {exc}", "SCRIPT_INVALID") from exc
    mode = script.get("mode", "standard")
    if mode not in VALID_MODES:
        raise RunFailure(f"invalid script.json mode {mode!r}; choose one of {', '.join(sorted(VALID_MODES))}", "MODE_INVALID")
    if mode in {"educational", "experimental"}:
        note = script.get("mode_note") or script.get("mode_notes")
        if not note or (isinstance(note, list) and not any(str(x).strip() for x in note)):
            raise RunFailure(f'mode {mode!r} requires a non-empty script.json "mode_note" to record in review/NOTES.md', "MODE_NOTE_REQUIRED")
        write_mode_note(project, mode, note)
    return script, mode


def write_mode_note(project: Path, mode: str, note: Any) -> None:
    notes = project / "review" / "NOTES.md"
    notes.parent.mkdir(parents=True, exist_ok=True)
    marker = f"<!-- run-mode:{mode} -->"
    current = notes.read_text(encoding="utf-8") if notes.exists() else ""
    if marker in current:
        return
    values = note if isinstance(note, list) else [note]
    block = "\n".join(f"- {str(item).strip()}" for item in values if str(item).strip())
    with notes.open("a", encoding="utf-8") as out:
        out.write(f"\n## Mode opt-in: {mode}\n{marker}\n{block}\n")


def run_child(cmd: list[str], cwd: Path, *, env: dict[str, str] | None = None,
              capture: bool = False, logs: list[str] | None = None) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(cmd, cwd=cwd, env=env, text=True,
                            stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.STDOUT if capture else None,
                            check=False)
    if capture:
        output = result.stdout or ""
        if logs is not None and output.strip():
            logs.extend(output.rstrip().splitlines())
    else:
        output = ""
    if result.returncode:
        last = output.strip().splitlines()[-1] if output.strip() else f"exit {result.returncode}: {' '.join(cmd)}"
        raise RunFailure(last, "SUBPROCESS_FAILED")
    return subprocess.CompletedProcess(cmd, result.returncode, output, None)


def pytool(path: Path, *args: str) -> list[str]:
    return [sys.executable, str(path), *(str(x) for x in args)]


def cap(project: Path, mode: str, *args: str) -> list[str]:
    capture = project / "tools" / "capture.mjs"
    if not capture.is_file():
        raise RunFailure(f"project capture tool missing: {capture}", "CAPTURE_TOOL_MISSING")
    return [os.environ.get("NODE", "node"), str(capture), mode, *(str(x) for x in args)]


def ensure_mode_contract(project: Path, mode: str, stage: str, args: argparse.Namespace) -> None:
    if stage == "master":
        if mode == "draft" and not args.force_master:
            raise RunFailure("draft mode refuses master; use --force-master to emit an explicitly labelled DRAFT file", "MODE_BLOCKED")
        if mode == "quick" and not getattr(args, "draft", False):
            # No --force-master escape for quick (unlike draft): quick is a
            # review-only turnaround mode, never a deliverable path.
            raise RunFailure("quick mode is review-only and cannot produce a deliverable master; a deliverable master requires standard/high-quality mode plus a Gate 8 critic pass — use --draft for a labelled draft render, or re-run the episode in standard/high-quality mode", "MODE_BLOCKED")
        if mode == "client-review" and not args.approved and not args.draft:
            raise RunFailure("client-review master is blocked until --approved; use --draft for the review preview", "APPROVAL_REQUIRED")
    if stage == "check" and getattr(args, "strict", False):
        return


def project_duration(project: Path) -> float | None:
    try:
        data = json.loads((project / "data" / "lines.json").read_text(encoding="utf-8"))
        return float(data["duration"])
    except Exception:
        return None


def plan(project: Path, script: dict[str, Any], *, capture: bool, logs: list[str]) -> None:
    run_child(pytool(ROOT / "scripts" / "estimate.py", str(project)), project, capture=capture, logs=logs)
    run_child(pytool(project / "tools" / "script_lint.py", str(project)), project, capture=capture, logs=logs)


def audio(project: Path, script: dict[str, Any], audio_file: str | None, *, capture: bool, logs: list[str], warnings: list[dict[str, Any]]) -> None:
    if audio_file:
        run_child(pytool(ROOT / "scripts" / "words.py", str(project), "--audio", str(Path(audio_file).resolve())), project, capture=capture, logs=logs)
    else:
        run_child(pytool(ROOT / "scripts" / "voice.py", str(project)), project, capture=capture, logs=logs)
        run_child(pytool(ROOT / "scripts" / "words.py", str(project)), project, capture=capture, logs=logs)
    marker = project / "data" / "words.fallback"
    if marker.exists():
        detail = marker.read_text(encoding="utf-8").strip() or "word timings are estimate-grade"
        warnings.append({"code": "WORDS_FALLBACK", "detail": detail, "fixHint": "Install/repair Whisper and rerun scripts/words.py for measured word timings."})
    target = script.get("target")
    measured = project_duration(project)
    if target and measured and abs(measured - float(target)) / float(target) > 0.15:
        raise RunFailure(f"measured narration {measured:.2f}s is more than 15% from target {float(target):.2f}s; revise script and re-voice before shots", "DURATION_DRIFT")
    dialogue = project / "dialogue.json"
    if dialogue.exists():
        run_child(pytool(project / "tools" / "dialogue_plan.py", str(project / "data" / "words.json"), str(dialogue), "-o", str(project / "data" / "dialogue-plan.json")), project, capture=capture, logs=logs)


def recipe_compile(project: Path, script: dict[str, Any], *, capture: bool, logs: list[str]) -> None:
    events = next((p for p in (project / "data" / "events.json", project / "data" / "clip-events.json") if p.exists()), None)
    recipe = script.get("audio_recipe", script.get("recipe"))
    if isinstance(recipe, dict):
        recipe = recipe.get("id")
    if events and not recipe:
        raise RunFailure(f"{events.name} exists but script.json has no recipe/audio_recipe id; refusing to drop clip events", "RECIPE_UNMAPPED")
    if recipe:
        events = events or (project / "data" / "events.json")
        if not events.exists():
            events.parent.mkdir(parents=True, exist_ok=True)
            events.write_text('{"events": []}\n', encoding="utf-8")
        args = ["build", str(recipe), str(events), "--cues", str(project / "data" / "cues.json"), "-o", str(project / "data" / "cues.json")]
        words = project / "data" / "words.json"
        if words.exists(): args.extend(["--words", str(words)])
        run_child(pytool(project / "tools" / "audio_recipes.py", *args), project, capture=capture, logs=logs)


def strict_for(mode: str, explicit: bool = False) -> bool:
    return explicit or mode in STRICT_MODES


def capture_check(project: Path, mode: str, args: argparse.Namespace, *, capture: bool, logs: list[str], strict_override: bool | None = None) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    strict = strict_for(mode, getattr(args, "strict", False)) if strict_override is None else strict_override
    if strict: env["CAP_CHECK"] = "strict"
    if getattr(args, "no_autobuild", False): env["AUTO_BUILD"] = "0"
    return run_child(cap(project, "check"), project, env=env, capture=capture, logs=logs)


def run_critic_gate(project: Path, *, capture: bool, logs: list[str]) -> None:
    """Gate 8 — the independent critic must PASS before a deliverable master.

    Timing note (why a PASS can exist before the master does):
    quality_critic.py checks review/CRITIC.json, which attests that an
    independent critic watched a rendered video — the file it watched is
    named in CRITIC.json's "master" field. For the FIRST deliverable master
    there is no master yet, so the critic watches the client-review/preview
    render (or the review-stage draft video) instead; a preview render is
    an acceptable Gate 8 input at the master stage. run.py therefore only
    requires the critic tool's PASS verdict (exit 0) here — it does not
    require CRITIC.json to name the not-yet-rendered master file.
    """
    tool = project / "tools" / "quality_critic.py"
    if not tool.is_file():
        tool = ROOT / "template" / "tools" / "quality_critic.py"
    if not tool.is_file():
        raise RunFailure("Gate 8 critic tool missing (looked for tools/quality_critic.py in the project and in the skill template); a deliverable master cannot render without an independent critic pass", "CRITIC_GATE_FAILED")
    result = subprocess.run([sys.executable, str(tool), str(project)], cwd=project, text=True,
                            stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.STDOUT if capture else None,
                            check=False)
    if capture and result.stdout and result.stdout.strip():
        logs.extend(result.stdout.rstrip().splitlines())
    if result.returncode != 0:
        raise RunFailure(f"Gate 8 critic did not PASS (quality_critic.py exited {result.returncode}); master render blocked — see the project's review/CRITIC.json", "CRITIC_GATE_FAILED")


def do_check(project: Path, script: dict[str, Any], mode: str, args: argparse.Namespace, *, capture: bool, logs: list[str], warnings: list[dict[str, Any]]) -> None:
    storyboard = project / "storyboard.json"
    if storyboard.exists() and (args.storyboard or not (project / "src" / "shots.ts").exists() or storyboard.stat().st_mtime_ns > (project / "src" / "shots.ts").stat().st_mtime_ns):
        compiler = project / "tools" / "storyboard_compile.py"
        run_child(pytool(compiler, str(project), *( ["--force"] if args.force_storyboard else [])), project, capture=capture, logs=logs)
        if not args.no_autobuild:
            run_child(["bun", "run", "build"], project, capture=capture, logs=logs)
    run_child(cap(project, "cues"), project, env={**os.environ, **({"AUTO_BUILD": "0"} if args.no_autobuild else {})}, capture=capture, logs=logs)
    recipe_compile(project, script, capture=capture, logs=logs)
    mix_logs: list[str] = []
    mix_result = run_child(pytool(project / "tools" / "mix.py", str(project)), project, capture=True, logs=mix_logs)
    logs.extend(mix_logs)
    if not any(line.startswith("loudness: PASS") for line in mix_logs):
        raise RunFailure("mix.py completed without loudness: PASS", "LOUDNESS_FAILED")
    check_logs: list[str] = []
    result = capture_check(project, mode, args, capture=True, logs=check_logs)
    logs.extend(check_logs)
    verdicts = parse_verdicts(check_logs)
    if result.returncode != 0 or "CHECK FAILED" in "\n".join(check_logs):
        raise RunFailure("capture check failed", "CAPTURE_CHECK_FAILED")
    if verdicts.get("loudness") == "FAIL":
        raise RunFailure("mix loudness gate failed", "LOUDNESS_FAILED")


def parse_verdicts(lines: list[str]) -> dict[str, str]:
    joined = "\n".join(lines)
    pairs = {
        "check": ("CHECK OK", "CHECK FAILED"),
        "overflow": ("CANVAS OVERFLOW: none", "CANVAS OVERFLOW:"),
        "continuity": ("CONTINUITY: clean", "CONTINUITY VIOLATION:"),
        "captions": ("CAPTION AUDIT: PASS", "CAPTION AUDIT: FAIL"),
        "loudness": ("loudness: PASS", "loudness: FAIL"),
    }
    out: dict[str, str] = {}
    for key, (good, bad) in pairs.items():
        if good in joined: out[key] = "PASS" if key not in {"overflow", "continuity"} else ("none" if key == "overflow" else "clean")
        elif bad in joined: out[key] = "FAIL"
    return out


def transition_times(lines: list[str]) -> list[float]:
    out: list[float] = []
    pattern = re.compile(r"CAMERA TRAVEL\s+→\s+\S+\s+([\d.]+)–([\d.]+) s")
    for line in lines:
        match = pattern.search(line)
        if match:
            start, end = map(float, match.groups())
            out.extend((start, (start + end) / 2.0, end))
    return out


def beat_times(project: Path, check_lines: list[str], *, quick: bool = False) -> list[float]:
    try:
        timing = json.loads((project / "data" / "lines.json").read_text(encoding="utf-8"))
        rows = timing.get("lines", [])
        duration = float(timing.get("duration", 0))
    except Exception:
        rows, duration = [], 0.0
    times = [float(row["start"]) for row in rows if isinstance(row, dict) and "start" in row]
    times.extend(transition_times(check_lines))
    if quick and duration:
        center = duration / 2
        climax_re = re.compile(r"\b(but|then|until|suddenly|finally|discovered|realized|banned|revealed)\b", re.I)
        candidates = [float(row["start"]) for row in rows if isinstance(row, dict) and "start" in row and climax_re.search(str(row.get("text", "")))]
        climax = candidates[-1] if candidates else center
        times = [0.05, center, climax]
    return sorted({round(t, 2) for t in times if 0 <= t < max(duration, 0.01)})


def replace_gate_summary(project: Path, entries: dict[str, str]) -> None:
    notes = project / "review" / "NOTES.md"
    notes.parent.mkdir(parents=True, exist_ok=True)
    old = notes.read_text(encoding="utf-8") if notes.exists() else ""
    lines = ["## Automated Gate Summary", ""]
    for key in ("Gate 0 — plan", "Gate 1 — audio", "CHECK", "OVERFLOW", "CONTINUITY", "CAPTION AUDIT", "Gate 3 — review", "LOUDNESS", "Gate 5 — loop", "Gate 8 — critic", "METADATA", "Renderer"):
        lines.append(f"- {key}: {entries.get(key, 'NOT RUN')}")
    block = "\n".join(lines) + "\n"
    pattern = re.compile(r"(?ms)^## Automated Gate Summary\s*\n.*?(?=^## |\Z)")
    if pattern.search(old): old = pattern.sub(block, old, count=1)
    else: old = old.rstrip() + "\n\n" + block
    notes.write_text(old, encoding="utf-8")


def parse_diagnostics(logs: list[str]) -> tuple[dict[str, str], list[dict[str, str]], dict[str, Any]]:
    joined = "\n".join(logs)
    verdicts = parse_verdicts(logs)
    warnings: list[dict[str, str]] = []
    errors: list[dict[str, str]] = []
    renderer: dict[str, Any] = {"gl_renderer": None, "gpu": "unknown"}
    r = re.search(r'capture: gl_renderer="([^"]*)" gpu=(yes|no|unknown)', joined)
    if r: renderer = {"gl_renderer": r.group(1), "gpu": r.group(2)}
    for line in logs:
        if line.startswith("FRAMING (warning):") or line.startswith("CAPTION ZONE (warning):") or line.startswith("SAFE AREA (warning):"):
            hint = line.split("→ hint:", 1)[1].strip() if "→ hint:" in line else "Review the framing advisory in the contact sheet."
            warnings.append({"code": "FRAMING_ADVISORY", "detail": line.split("→ hint:", 1)[0].strip(), "fixHint": hint})
        if line.startswith(("CANVAS OVERFLOW:", "STATE LEAK:", "CAPTION ANCHOR FALLBACK:", "CONTINUITY VIOLATION:")):
            errors.append({"shotId": "", "code": line.split(":", 1)[0].replace(" ", "_"), "detail": line, "fixHint": "Fix the named source or shot, then rerun check."})
    return verdicts, warnings, {"renderer": renderer, "errors": errors}


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Run the Tall Tale Shorts project pipeline.")
    sub = p.add_subparsers(dest="stage", required=True)
    init = sub.add_parser("init", help="scaffold a project from the Chrome template")
    init.add_argument("slug"); init.add_argument("--dir", default=None); init.add_argument("--json", action="store_true")
    for name in ("plan", "audio", "check", "review", "master"):
        q = sub.add_parser(name)
        q.add_argument("project", type=Path)
        q.add_argument("--json", action="store_true")
        if name == "audio": q.add_argument("--audio", help="user narration file for words.py")
        if name == "check":
            q.add_argument("--strict", action="store_true"); q.add_argument("--no-autobuild", action="store_true")
            q.add_argument("--storyboard", action="store_true", help="compile storyboard.json when present")
            q.add_argument("--force-storyboard", action="store_true", help="allow replacing hand-edited src/shots.ts")
        if name == "review":
            q.add_argument("--step", type=float, default=0.5); q.add_argument("--cols", type=int, default=9)
            q.add_argument("--guides", action="store_true"); q.add_argument("--castsheet", action="store_true")
        if name == "master":
            q.add_argument("--draft", action="store_true"); q.add_argument("--approved", action="store_true")
            q.add_argument("--force-master", action="store_true")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    capture = bool(args.json)
    logs: list[str] = []
    warnings: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    verdicts: dict[str, str] = {}
    artifacts: dict[str, Any] = {"sheet": None, "frames": [], "master": None}
    renderer: dict[str, Any] = {"gl_renderer": None, "gpu": "unknown"}
    mode = "standard"
    project = None
    ok = False
    try:
        if args.stage == "init":
            cmd = ["bash", str(ROOT / "scripts" / "new_video.sh"), args.slug]
            if args.dir: cmd.extend(["--dir", args.dir])
            result = run_child(cmd, ROOT, capture=capture, logs=logs)
            output_lines = (result.stdout or "").splitlines()
            created = next((Path(line) for line in output_lines if Path(line).is_dir()), None)
            project = created.resolve() if created else Path(args.dir or Path.home() / "faceless-shorts") / args.slug
            ok = True
        else:
            project = args.project.resolve()
            script, mode = load_project(project)
            ensure_mode_contract(project, mode, args.stage, args)
            if args.stage == "plan":
                plan(project, script, capture=capture, logs=logs)
                verdicts["plan"] = "PASS"
            elif args.stage == "audio":
                audio(project, script, args.audio, capture=capture, logs=logs, warnings=warnings)
                verdicts["audio"] = "PASS"
                if (project / "data" / "words.fallback").exists(): verdicts["timing"] = "ESTIMATE"
                else: verdicts["timing"] = "PASS"
            elif args.stage == "check":
                do_check(project, script, mode, args, capture=capture, logs=logs, warnings=warnings)
                verdicts, parsed_warnings, parsed = parse_diagnostics(logs)
                warnings.extend(parsed_warnings); errors.extend(parsed["errors"]); renderer = parsed["renderer"]
                verdicts["loudness"] = "PASS"
            elif args.stage == "review":
                strict = mode != "draft"
                check_logs: list[str] = []
                capture_check(project, mode, args, capture=True, logs=check_logs, strict_override=strict)
                logs.extend(check_logs)
                parsed_verdicts, parsed_warnings, parsed = parse_diagnostics(check_logs)
                warnings.extend(parsed_warnings); errors.extend(parsed["errors"]); renderer = parsed["renderer"]
                if "CHECK FAILED" in "\n".join(check_logs): raise RunFailure("capture check failed; review stopped before rendering", "CAPTURE_CHECK_FAILED")
                if mode in {"high-quality", "client-review"} or args.castsheet:
                    run_child(cap(project, "castsheet", "review/cast"), project, capture=capture, logs=logs)
                    artifacts["castsheet"] = str(project / "review" / "cast")
                sheet_args = ["review/all.jpg", str(args.step), str(args.cols)] + (["--guides"] if args.guides or mode in {"high-quality", "quick", "client-review"} else [])
                run_child(cap(project, "sheet", *sheet_args), project, capture=capture, logs=logs)
                artifacts["sheet"] = str(project / "review" / "all.jpg")
                # No reduced frame set for quick (or any mode): review always
                # reads the full beat list, same as standard.
                frames = beat_times(project, check_logs)
                if mode == "draft": frames = []
                if frames:
                    run_child(cap(project, "frames", "review/full", ",".join(f"{t:.2f}" for t in frames)), project, capture=capture, logs=logs)
                    artifacts["frames"] = [str(project / "review" / "full" / f"t{t:.2f}.jpg") for t in frames]
                if mode == "client-review":
                    preview = "renders/client-review-preview.mp4"
                    run_child(cap(project, "video", preview), project, capture=capture, logs=logs)
                    artifacts["preview"] = str(project / preview)
                verdicts = parsed_verdicts | {"review": "PASS"}
                if mode == "draft": warnings.append({"code": "DRAFT", "detail": "Deliverables are exploratory and labelled DRAFT.", "fixHint": "Run standard mode before handoff."})
            elif args.stage == "master":
                if mode == "educational" or mode == "experimental":
                    note = script.get("mode_note") or script.get("mode_notes")
                    if not note: raise RunFailure(f"mode {mode} needs an opt-in note in script.json", "MODE_NOTE_REQUIRED")
                if mode not in {"draft", "quick"} and not (project / "review" / "all.jpg").is_file():
                    raise RunFailure("Gate 3 review sheet is missing; run scripts/run.py review first", "REVIEW_REQUIRED")
                if mode == "high-quality" and (not (project / "review" / "cast" / "castsheet.jpg").is_file() or not list((project / "review" / "full").glob("*.jpg"))):
                    raise RunFailure("high-quality requires castsheet and beat frames from scripts/run.py review", "REVIEW_REQUIRED")
                run_child(pytool(project / "tools" / "script_lint.py", str(project)), project, capture=capture, logs=logs)
                verdicts["gate0"] = "PASS"
                lines_file, words_file, narration = project / "data" / "lines.json", project / "data" / "words.json", project / "data" / "narration.wav"
                if not (lines_file.is_file() and words_file.is_file() and narration.is_file()):
                    raise RunFailure("Gate 1 requires narration.wav, lines.json, and words.json", "AUDIO_ARTIFACTS_MISSING")
                measured_duration = project_duration(project)
                target_duration = script.get("target")
                if target_duration and measured_duration and abs(measured_duration - float(target_duration)) / float(target_duration) > 0.15:
                    raise RunFailure("measured narration duration is more than 15% from script target", "DURATION_DRIFT")
                verdicts["gate1"] = "PASS"
                check_logs: list[str] = []
                capture_check(project, mode, args, capture=True, logs=check_logs, strict_override=(mode != "draft"))
                logs.extend(check_logs)
                check_verdicts, check_warnings, parsed = parse_diagnostics(check_logs)
                verdicts.update(check_verdicts); warnings.extend(check_warnings); errors.extend(parsed["errors"])
                renderer = parsed["renderer"]
                if "CHECK FAILED" in "\n".join(check_logs): raise RunFailure("capture check failed; master render stopped", "CAPTURE_CHECK_FAILED")
                if (project / "review" / "all.jpg").is_file(): verdicts["gate3"] = "PASS"
                if mode in CRITIC_MODES and not args.draft:
                    run_critic_gate(project, capture=capture, logs=logs)
                    verdicts["critic"] = "PASS"
                slug = project.name + ("-DRAFT" if mode == "draft" or args.draft else "")
                out = f"renders/{slug}.mp4"
                run_child(cap(project, "video", out), project, capture=capture, logs=logs)
                artifacts["master"] = str(project / out)
                entries: dict[str, str] = {
                    "Gate 0 — plan": verdicts.get("gate0", "NOT RUN"),
                    "Gate 1 — audio": verdicts.get("gate1", "NOT RUN"),
                    "CHECK": verdicts.get("check", "NOT RUN"),
                    "OVERFLOW": verdicts.get("overflow", "NOT RUN"),
                    "CONTINUITY": verdicts.get("continuity", "NOT RUN"),
                    "CAPTION AUDIT": verdicts.get("captions", "NOT RUN"),
                    "Gate 8 — critic": verdicts.get("critic", "NOT RUN"),
                    "LOUDNESS": "NOT RUN", "METADATA": "NOT RUN", "Renderer": "NOT RUN"
                }
                measure = run_child(pytool(project / "tools" / "measure.py", str(project), "--json"), project, capture=True, logs=logs)
                try:
                    measured = json.loads((measure.stdout or "{}").splitlines()[-1])
                    verdicts["loudness"] = "PASS" if measured.get("pass") else "FAIL"
                    entries["LOUDNESS"] = f"{verdicts['loudness']} ({measured.get('integrated_lufs')} LUFS, TP {measured.get('true_peak_dbtp')} dBTP)"
                except Exception: entries["LOUDNESS"] = "NOT RUN (measurement output unreadable)"
                if mode != "draft" and not args.draft:
                    metadata = run_child(pytool(ROOT / "scripts" / "metadata_check.py", str(project)), project, capture=True, logs=logs)
                    entries["METADATA"] = "PASS" if "METADATA: PASS" in (metadata.stdout or "") else "FAIL"
                    verdicts["metadata"] = entries["METADATA"]
                else:
                    entries["METADATA"] = "NOT RUN (deferred by mode/draft render)"
                gl = re.search(r'capture: gl_renderer="([^"]*)" gpu=(yes|no|unknown)', "\n".join(logs))
                if gl:
                    renderer = {"gl_renderer": gl.group(1), "gpu": gl.group(2)}
                    entries["Renderer"] = f"{gl.group(1)} (gpu={gl.group(2)})"
                if "gate3" not in verdicts: entries["Gate 3 — review"] = "NOT RUN (no review sheet found)"
                else: entries["Gate 3 — review"] = "PASS (review sheet found)"
                entries["Gate 5 — loop"] = "NOT RUN (loop check deferred)" if script.get("loop") else "N/A (not a loop episode)"
                replace_gate_summary(project, entries)
                if verdicts.get("loudness") != "PASS" or verdicts.get("metadata") == "FAIL":
                    raise RunFailure("master measurement or metadata gate failed", "MASTER_GATE_FAILED")
            ok = True
    except RunFailure as exc:
        errors.append({"shotId": "", "code": exc.code, "detail": str(exc), "fixHint": "Resolve the named issue and rerun this stage."})
    except Exception as exc:
        errors.append({"shotId": "", "code": "UNEXPECTED_ERROR", "detail": f"{type(exc).__name__}: {exc}", "fixHint": "Inspect the project paths and stage logs."})
    if capture:
        payload = {"stage": args.stage, "status": "PASS" if ok else "FAIL", "ok": ok, "mode": mode,
                   "project": str(project) if project else getattr(args, "slug", None), "renderer": renderer,
                   "verdicts": verdicts, "warnings": warnings, "errors": errors,
                   "artifacts": artifacts, "logs": logs[-250:]}
        print(json.dumps(payload, ensure_ascii=False))
    else:
        if logs:
            print("\n".join(logs))
        if errors:
            for error in errors: print(f"ERROR {error['code']}: {error['detail']}", file=sys.stderr)
        for warning in warnings: print(f"WARN {warning['code']}: {warning['detail']}")
        if not ok and not errors: print("stage failed", file=sys.stderr)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
