#!/usr/bin/env python3
"""Gate 8 — the independent Quality Critic gate for a finished Tall Tale episode.

This tool does NOT judge the film itself. It validates the critic's record:
``PROJECT/review/CRITIC.json``, written by a critic agent/run that is
DIFFERENT from the maker, after watching the actual rendered master MP4 at
full speed (never the contact sheet, never stills). The rubric the critic
scores against lives in ``library/critic.md`` (skill root).

Why this gate exists: Gates 0-7 prove a file is technically legal (caption
widths, loudness, no canvas overflow). None of them can tell a boring,
badly acted, visually dead film from a good one. Gate 8 makes an
independent, full-watch, scored review a delivery requirement — and this
tool makes that review auditable instead of a claim in a report.

Contract:
  python3 quality_critic.py PROJECT [--json]
  exit 0 = PASS, exit 1 = FAIL, exit 2 = input error.
  Text mode prints one line per failed check (``FAIL <CODE>: <detail>``)
  followed by exactly one verdict line:
      QUALITY CRITIC: PASS
      QUALITY CRITIC: FAIL
  --json mode prints a single JSON object instead of the text lines.
  Input errors (no project, missing/unreadable data/lines.json, malformed
  CRITIC.json) print an error and exit 2 with NO verdict line — a gate that
  could not run is never dressed up as a verdict.

CRITIC.json shape (see library/critic.md):
  {"maker": "<agent/run id>", "critic": "<agent/run id>",
   "master": "renders/<slug>.mp4",
   "watched_master": true,
   "watch": {"segments": [[start, end], ...], "full_speed": true},
   "scores": {"story": 0-5, "acting": 0-5, "visual_event": 0-5,
              "camera": 0-5, "pacing": 0-5, "sound_performance": 0-5,
              "hook_button": 0-5},
   "beats": [{"t": <seconds>, "note": "..."} ...],
   "fatal": ["..."]}

The maker may never write or edit CRITIC.json; only the critic does.
Stdlib only, Python 3.10+.
"""
import argparse
import json
import sys
from pathlib import Path

EXIT_PASS, EXIT_FAIL, EXIT_INPUT = 0, 1, 2

SCORE_KEYS = (
    "story",
    "acting",
    "visual_event",
    "camera",
    "pacing",
    "sound_performance",
    "hook_button",
)
SCORE_MIN_EACH = 3.0      # any single dimension below this fails
SCORE_MIN_MEAN = 4.0      # ...and the mean must reach this
COVERAGE_MIN = 0.95       # critic must have watched >= 95% of the master
BEAT_NOTE_MIN_CHARS = 12  # a beat note shorter than this is not a review
BEAT_TIME_TOLERANCE = 1.0  # beats must land within this of first/last line


def _is_number(value):
    """True for real JSON numbers (bools are not numbers here)."""
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _merged_coverage(segments, duration):
    """Seconds of [0, duration] covered by merged [start, end] segments.

    Returns None when the segment list is malformed (not a list of numeric
    [start, end] pairs) so the caller can fail CRITIC-COVERAGE.
    """
    if not isinstance(segments, list):
        return None
    spans = []
    for seg in segments:
        if (
            not isinstance(seg, (list, tuple))
            or len(seg) != 2
            or not _is_number(seg[0])
            or not _is_number(seg[1])
        ):
            return None
        start = max(0.0, min(float(seg[0]), duration))
        end = max(0.0, min(float(seg[1]), duration))
        if end > start:
            spans.append((start, end))
    spans.sort()
    covered = 0.0
    cur_start = None
    cur_end = None
    for start, end in spans:
        if cur_start is None:
            cur_start, cur_end = start, end
        elif start <= cur_end:
            cur_end = max(cur_end, end)
        else:
            covered += cur_end - cur_start
            cur_start, cur_end = start, end
    if cur_start is not None:
        covered += cur_end - cur_start
    return covered


def evaluate(project):
    """Run Gate 8 against a project folder.

    Returns (failures, info): failures is a list of (code, detail) in check
    order; info carries the measured values for the report. Raises
    InputError for exit-2 conditions.
    """
    project = Path(project)
    if not project.is_dir():
        raise InputError(f"project folder not found: {project}")

    lines_path = project / "data" / "lines.json"
    if not lines_path.is_file():
        raise InputError(
            f"missing data/lines.json in {project} — run voice.py/words.py first"
        )
    try:
        lines_data = json.loads(lines_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise InputError(f"data/lines.json is unreadable: {exc}") from exc
    if not isinstance(lines_data, dict):
        raise InputError("data/lines.json is not a JSON object")
    duration = lines_data.get("duration")
    lines = lines_data.get("lines")
    if not _is_number(duration) or float(duration) <= 0:
        raise InputError("data/lines.json has no positive numeric 'duration'")
    duration = float(duration)
    if not isinstance(lines, list) or not lines:
        raise InputError("data/lines.json has no 'lines'")
    line_starts = []
    for line in lines:
        if not isinstance(line, dict) or not _is_number(line.get("start")):
            raise InputError("data/lines.json line without a numeric 'start'")
        line_starts.append(float(line["start"]))

    info = {"duration": duration, "line_count": len(lines)}

    critic_path = project / "review" / "CRITIC.json"
    if not critic_path.is_file():
        return [("CRITIC-MISSING",
                 f"no review/CRITIC.json in {project} — Gate 8 has not run")], info
    try:
        critic = json.loads(critic_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise InputError(f"review/CRITIC.json is unreadable: {exc}") from exc
    if not isinstance(critic, dict):
        raise InputError("review/CRITIC.json is not a JSON object")

    failures = []

    # CRITIC-SAME-AUTHOR — the critic must be a different agent/run.
    maker = critic.get("maker")
    critic_id = critic.get("critic")
    maker = maker.strip() if isinstance(maker, str) else ""
    critic_id = critic_id.strip() if isinstance(critic_id, str) else ""
    if not critic_id:
        failures.append(("CRITIC-SAME-AUTHOR", "critic id is empty"))
    elif not maker:
        failures.append(("CRITIC-SAME-AUTHOR", "maker id is empty"))
    elif critic_id == maker:
        failures.append((
            "CRITIC-SAME-AUTHOR",
            f"critic and maker are the same run ({critic_id!r}) — "
            "the maker may never grade its own film",
        ))
    info["maker"] = maker
    info["critic"] = critic_id

    # CRITIC-NOT-WATCHED — the actual master, at full speed.
    watch = critic.get("watch")
    watch = watch if isinstance(watch, dict) else {}
    if critic.get("watched_master") is not True:
        failures.append((
            "CRITIC-NOT-WATCHED",
            "watched_master is not true — the critic must watch the rendered master",
        ))
    elif watch.get("full_speed") is not True:
        failures.append((
            "CRITIC-NOT-WATCHED",
            "watch.full_speed is not true — scrubbing stills is not a review",
        ))

    # CRITIC-COVERAGE — watched segments must cover >= 95% of the master.
    covered = _merged_coverage(watch.get("segments"), duration)
    if covered is None:
        failures.append((
            "CRITIC-COVERAGE",
            "watch.segments is missing or malformed (want [[start, end], ...])",
        ))
        info["coverage"] = 0.0
    else:
        info["coverage"] = covered / duration if duration else 0.0
        if covered + 1e-9 < COVERAGE_MIN * duration:
            failures.append((
                "CRITIC-COVERAGE",
                f"critic watched {covered:.2f}s of {duration:.2f}s "
                f"({info['coverage']:.1%}) — Gate 8 requires >= {COVERAGE_MIN:.0%}",
            ))

    # CRITIC-SCORE — every dimension >= 3 and the mean >= 4.0.
    scores = critic.get("scores")
    scores = scores if isinstance(scores, dict) else {}
    problems = []
    values = []
    for key in SCORE_KEYS:
        value = scores.get(key)
        if not _is_number(value):
            problems.append(f"{key} missing or not a number")
            continue
        value = float(value)
        values.append(value)
        if value < 0 or value > 5:
            problems.append(f"{key}={value:g} is outside the 0-5 rubric range")
        elif value < SCORE_MIN_EACH:
            problems.append(f"{key}={value:g} is below the {SCORE_MIN_EACH:g} floor")
    mean = sum(values) / len(values) if values else 0.0
    info["score_mean"] = mean
    if values and mean < SCORE_MIN_MEAN:
        problems.append(f"mean score {mean:.2f} is below {SCORE_MIN_MEAN:.1f}")
    if problems:
        failures.append(("CRITIC-SCORE", "; ".join(problems)))

    # CRITIC-BEATS — one real note per script line, spanning first to last.
    beats = critic.get("beats")
    beats = beats if isinstance(beats, list) else []
    problems = []
    if len(beats) < len(lines):
        problems.append(
            f"{len(beats)} beat note(s) for {len(lines)} script line(s) — "
            "every line needs a beat note"
        )
    beat_times = []
    for idx, beat in enumerate(beats):
        if not isinstance(beat, dict):
            problems.append(f"beat {idx} is not an object")
            continue
        note = beat.get("note")
        if not isinstance(note, str) or len(note.strip()) < BEAT_NOTE_MIN_CHARS:
            problems.append(
                f"beat {idx} note is under {BEAT_NOTE_MIN_CHARS} characters"
            )
        if _is_number(beat.get("t")):
            beat_times.append(float(beat["t"]))
        else:
            problems.append(f"beat {idx} has no numeric 't'")
    if beat_times:
        if not any(abs(t - line_starts[0]) <= BEAT_TIME_TOLERANCE for t in beat_times):
            problems.append(
                f"no beat note within {BEAT_TIME_TOLERANCE:.1f}s of the first "
                f"line start ({line_starts[0]:.2f}s)"
            )
        if not any(abs(t - line_starts[-1]) <= BEAT_TIME_TOLERANCE for t in beat_times):
            problems.append(
                f"no beat note within {BEAT_TIME_TOLERANCE:.1f}s of the last "
                f"line start ({line_starts[-1]:.2f}s)"
            )
    if problems:
        failures.append(("CRITIC-BEATS", "; ".join(problems)))

    # CRITIC-FATAL — any fatal flaw the critic recorded blocks delivery.
    fatal = critic.get("fatal")
    if isinstance(fatal, list) and fatal:
        failures.append((
            "CRITIC-FATAL",
            f"{len(fatal)} fatal flaw(s) recorded: "
            + "; ".join(str(item) for item in fatal),
        ))
    elif fatal is not None and not isinstance(fatal, list):
        failures.append((
            "CRITIC-FATAL",
            "'fatal' is not a list — the critic record is malformed",
        ))

    # CRITIC-MASTER — the named master must exist inside the project.
    master = critic.get("master")
    if not isinstance(master, str) or not master.strip():
        failures.append(("CRITIC-MASTER", "no master path recorded in CRITIC.json"))
    else:
        master_path = (project / master).resolve()
        if not master_path.is_relative_to(project.resolve()):
            failures.append((
                "CRITIC-MASTER",
                f"master path {master!r} escapes the project folder",
            ))
        elif not master_path.is_file():
            failures.append((
                "CRITIC-MASTER",
                f"master file not found: {master} — the critic cannot have "
                "watched a master that does not exist",
            ))
        info["master"] = master

    return failures, info


class InputError(Exception):
    """Exit-2 condition: the gate could not run on these inputs."""


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Gate 8 — validate review/CRITIC.json (independent critic record)."
    )
    parser.add_argument("project", help="project folder (contains data/lines.json)")
    parser.add_argument(
        "--json",
        action="store_true",
        help="print a single JSON result object instead of text lines",
    )
    args = parser.parse_args(argv)

    try:
        failures, info = evaluate(args.project)
    except InputError as exc:
        if args.json:
            print(json.dumps({"verdict": "INPUT_ERROR", "error": str(exc)}))
        else:
            print(f"QUALITY CRITIC: INPUT ERROR — {exc}", file=sys.stderr)
        return EXIT_INPUT

    passed = not failures
    if args.json:
        print(json.dumps({
            "verdict": "PASS" if passed else "FAIL",
            "failures": [
                {"code": code, "detail": detail} for code, detail in failures
            ],
            "duration": info.get("duration"),
            "line_count": info.get("line_count"),
            "coverage": info.get("coverage"),
            "score_mean": info.get("score_mean"),
            "maker": info.get("maker"),
            "critic": info.get("critic"),
            "master": info.get("master"),
        }))
    else:
        for code, detail in failures:
            print(f"FAIL {code}: {detail}")
        print("QUALITY CRITIC: PASS" if passed else "QUALITY CRITIC: FAIL")
    return EXIT_PASS if passed else EXIT_FAIL


if __name__ == "__main__":
    sys.exit(main())
