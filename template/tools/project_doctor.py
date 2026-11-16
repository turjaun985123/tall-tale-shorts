#!/usr/bin/env python3
# =====================================================================
# project_doctor.py — native-truthful project doctor for Tall Tale
# Shorts (Chrome Replacement, Batch 2, Seat 6 — CR-B2-06).
#
# NEW skill-side file, staged for template/tools/project_doctor.py.
# It answers the three questions an operator actually hits on the
# native path, each with the remedy that is TRUE in the native era:
#
#   1. Is there a usable talerender binary?
#      missing  -> the era-hint provisioning remedy (provision from
#                  a green CI run, point TALERENDER_BIN at it) —
#                  verbatim in shape from CAPTURE-NATIVE.md
#                  Prerequisite 1 / native_modes/era_hint.mjs.
#      stale    -> detected from POSITIVE evidence only: the binary
#                  answers the --film-telemetry probe with exit 2 or
#                  its own "unknown argument: --film-telemetry"
#                  complaint, or prints no verdict line (the
#                  era_hint.mjs classification). Same remedy.
#   2. Is the project bridged?
#      unbridged -> the named bridge step: the TaleRender repo's
#                  tools/bridge/build_bridge.py. NEVER a Chrome
#                  suggestion — there is no Chrome fallback.
#   3. Is the bridge the CURRENT generation?
#      stale    -> flat (legacy) plates.json, a PRESENT-but-malformed
#                  F2 declaration, or a MANIFEST-SHA that no longer
#                  matches the files: each named, with the
#                  re-bridge remedy. ABSENT F2 keys (calendarYears /
#                  calendarDark / sign) are NOT stale: the decoupled
#                  loader treats them as optional (REMEDIATION-
#                  CONTRACTS §4; mirrors the repo validator). The
#                  manifest's driver field is reported as routing
#                  info, never as a generation marker.
#
# The structural bridge checks mirror the fixed repo validator
# (tools/integration/validate_native_project.py, CR-B2-06) and the
# data-driven filmdata_validate.mjs; the binary probe mirrors the
# adapter's telemetry gate semantics (a verdict line is required;
# exit code alone is never trusted — old binaries exit 0 on error).
#
# Usage:
#   python3 tools/project_doctor.py [PROJECT] [--no-probe]
#                                   [--probe-timeout SECONDS]
#                                   [--talerender-bin PATH]
# Exit: 0 = DOCTOR OK · 2 = a diagnosis failed (all printed) ·
#       1 = the doctor itself could not run (usage).
# Stdlib only. Read-only.
# =====================================================================
"""Native project doctor: binary era, bridge presence, bridge
generation — each diagnosis with its native remedy."""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys

BRIDGE_REMEDY = (
    "bridge it with the TaleRender repo's bridge builder:\n"
    "    python3 <talerender-repo>/tools/bridge/build_bridge.py \\\n"
    "        --project . --scenes <transcribed *.scene.json dir> \\\n"
    "        [--film-data <prior film data>] [--force]\n"
    "  (layout + inputs: docs/integration/CR-B1-06-BRIDGE.md in the "
    "TaleRender repo)")

F2_KEYS = ("calendarYears", "calendarDark", "sign")
STALE_MARKER = "unknown argument: --film-telemetry"
VERDICT_PREFIX = "FILM TELEMETRY:"


def provisioning_remedy(bin_path=None):
    """The era-hint remedy (era_hint.mjs provisioningRemedy shape)."""
    lines = [
        "Provision a current binary from a green CI run of "
        "turjaun985123/talerender and point TALERENDER_BIN at it:",
        "  gh run list --repo turjaun985123/talerender "
        "--workflow CI --limit 5",
        "  gh run download <run-id> --repo turjaun985123/talerender "
        "-n talerender-binary -D ~/talerender-bin",
        "  chmod +x ~/talerender-bin/talerender",
        "  export TALERENDER_BIN=~/talerender-bin/talerender",
        "Do not rely on the repo-checkout discovery slot "
        "(~/workspace/talerender/talerender): it holds whatever "
        "build happens to sit in the checkout and was a stale "
        "pre-gate build in every local run of the integration wave.",
    ]
    if bin_path:
        lines.append("Binary examined: %s" % bin_path)
    return "\n".join(lines)


def discover_binary(explicit=None):
    """Adapter discovery order: TALERENDER_BIN -> provisioned ->
    repo checkout -> PATH. Returns (path, via) or (None, tried)."""
    tried = []
    if explicit:
        return (explicit, "--talerender-bin") \
            if os.path.isfile(explicit) and os.access(explicit, os.X_OK) \
            else (None, [explicit])
    env = os.environ.get("TALERENDER_BIN")
    if env:
        tried.append(env)
        if os.path.isfile(env) and os.access(env, os.X_OK):
            return env, "TALERENDER_BIN"
        return None, tried  # explicit env is never second-guessed
    for cand, via in (
            (os.path.expanduser("~/talerender-bin/talerender"),
             "provisioned ~/talerender-bin"),
            (os.path.expanduser("~/workspace/talerender/talerender"),
             "repo checkout (stale-prone slot)")):
        tried.append(cand)
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand, via
    found = shutil.which("talerender")
    if found:
        return found, "PATH"
    tried.append("PATH")
    return None, tried


def probe_binary(bin_path, film_dir, timeout):
    """Run the telemetry probe the adapter's gate runs. Returns
    (state, detail): state in ok / stale / data-refused / inconclusive.
    A verdict line is required evidence; exit code alone proves
    nothing (old binaries exit 0 on error)."""
    try:
        proc = subprocess.run(
            [bin_path, "--film-telemetry", film_dir],
            capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return "inconclusive", \
            "probe timed out after %ds (telemetry is CPU-only but " \
            "not instant on a loaded VM) — era not determined; " \
            "re-run with --probe-timeout raised" % timeout
    except OSError as exc:
        return "inconclusive", "probe could not execute: %s" % exc
    out = (proc.stdout or "") + "\n" + (proc.stderr or "")
    verdicts = [ln.strip() for ln in out.splitlines()
                if ln.strip().startswith(VERDICT_PREFIX)]
    if any(v == "FILM TELEMETRY: CHECK OK" for v in verdicts):
        return "ok", "FILM TELEMETRY: CHECK OK"
    if verdicts:
        return "data-refused", verdicts[0]
    # The binary's data-refusal surface (verified 2026-11-15 against
    # the stale packaged Onoda data): a "film telemetry failed: ..."
    # line, exit 0 under the old exit-code generation — a DATA
    # problem, never evidence about the binary's era.
    failed = [ln.strip() for ln in out.splitlines()
              if ln.strip().startswith("film telemetry failed:")]
    if failed:
        return "data-refused", failed[0]
    if proc.returncode == 2 or STALE_MARKER in out:
        return "stale", "no verdict line; %s (exit %s)" % (
            "binary answered %r" % STALE_MARKER
            if STALE_MARKER in out else "exit 2", proc.returncode)
    # Any other no-verdict run is NOT labelled stale (era_hint.mjs:
    # stale is asserted only on positive evidence).
    tail = [ln.strip() for ln in out.splitlines() if ln.strip()]
    return "inconclusive", "no verdict line (exit %s)%s — a stale " \
        "binary is one named possibility, not asserted; if the " \
        "binary predates --film-telemetry the remedy is: %s" % (
            proc.returncode,
            ": " + tail[-1] if tail else "",
            "provision a current binary (see BINARY remedy)")


def manifest_driver(native):
    """The manifest's driver field (REMEDIATION-CONTRACTS §1):
    "scene-sequence" routes to the generic driver + generic
    telemetry; absent routes to the legacy driver (whose named
    guard refuses films it did not stage). Routing is reported,
    never judged — a legacy-routed bridge is the correct shape
    for the legacy-staged film itself."""
    for cand in (os.path.join(native, "film.json"),
                 os.path.join(native, "scenes", "film", "film.json")):
        if os.path.isfile(cand):
            try:
                doc = json.load(open(cand, encoding="utf-8"))
            except (OSError, ValueError):
                return None
            if isinstance(doc, dict):
                return doc.get("driver")
            return None
    return None


def bridge_state(project):
    """(state, details): unbridged / stale / current + named reasons."""
    native = os.path.join(project, "native")
    manifest = None
    for cand in (os.path.join(native, "film.json"),
                 os.path.join(native, "scenes", "film", "film.json")):
        if os.path.isfile(cand):
            manifest = cand
            break
    if manifest is None:
        return "unbridged", []
    film_dir = None
    for cand in (os.path.join(native, "film"), native):
        if os.path.isfile(os.path.join(cand, "onoda.json")):
            film_dir = cand
            break
    if film_dir is None:
        return "stale", ["film data onoda.json missing under "
                         "native/ — the bridge is incomplete"]
    reasons = []
    try:
        data = json.load(open(os.path.join(film_dir, "onoda.json"),
                              encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return "stale", ["onoda.json unparseable: %s" % exc]
    if isinstance(data, dict):
        # Loader decoupling (REMEDIATION-CONTRACTS §4): the F2 keys
        # are OPTIONAL declarations — absence is a current-
        # generation bridge (empty calendar / no sign), never a
        # stale marker. A PRESENT key with the wrong shape is
        # refused by the loader, so it is named here.
        for key in F2_KEYS:
            if key in data and not isinstance(data[key], dict):
                reasons.append(
                    "film data declares %r with the wrong shape "
                    "(expected an object) — the current binary's "
                    "loader refuses this data" % key)
    plates_path = os.path.join(film_dir, "assets", "plates.json")
    if os.path.isfile(plates_path):
        try:
            plates = json.load(open(plates_path, encoding="utf-8"))
            if isinstance(plates, dict) \
                    and not isinstance(plates.get("plates"), list):
                reasons.append(
                    "assets/plates.json is the legacy flat shape — "
                    "the current binary's load_assets requires the "
                    "talerender-plates manifest shape")
        except (OSError, ValueError) as exc:
            reasons.append("assets/plates.json unparseable: %s" % exc)
    else:
        reasons.append("assets/plates.json missing")
    sha_path = os.path.join(native, "MANIFEST-SHA")
    if os.path.isfile(sha_path):
        drift = []
        try:
            for raw in open(sha_path, encoding="utf-8"):
                raw = raw.strip()
                if not raw:
                    continue
                digest, _, relpath = raw.partition("  ")
                p = os.path.join(native, relpath.strip())
                if not os.path.isfile(p):
                    drift.append("%s (missing)" % relpath.strip())
                    continue
                h = hashlib.sha256()
                with open(p, "rb") as fh:
                    for chunk in iter(lambda: fh.read(1 << 20), b""):
                        h.update(chunk)
                if h.hexdigest() != digest.strip():
                    drift.append("%s (hash differs)" % relpath.strip())
        except OSError:
            drift = []
        if drift:
            reasons.append("MANIFEST-SHA no longer matches the "
                           "bridge files: %s" % "; ".join(drift[:8]))
    return ("stale", reasons) if reasons else ("current", [])


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Native project doctor (binary era / bridge "
                    "presence / bridge generation).")
    ap.add_argument("project", nargs="?", default=".")
    ap.add_argument("--no-probe", action="store_true",
                    help="structural checks only; do not run the "
                         "binary telemetry probe")
    ap.add_argument("--probe-timeout", type=int, default=120)
    ap.add_argument("--talerender-bin")
    args = ap.parse_args(argv)
    project = os.path.abspath(args.project)
    if not os.path.isdir(project):
        print("doctor: project dir not found: %s" % project,
              file=sys.stderr)
        return 1

    failures = 0
    inconclusive = False
    print("doctor: project %s" % project)

    # 1. Bridge presence + generation (structural, always run).
    state, reasons = bridge_state(project)
    film_dir = None
    for cand in (os.path.join(project, "native", "film"),
                 os.path.join(project, "native")):
        if os.path.isfile(os.path.join(cand, "onoda.json")):
            film_dir = cand
            break
    if state == "unbridged":
        failures += 1
        print("  BRIDGE: UNBRIDGED — no native film manifest "
              "(native/film.json). The native backend refuses "
              "unbridged projects.")
        print("  REMEDY: " + BRIDGE_REMEDY)
    elif state == "stale":
        failures += 1
        print("  BRIDGE: STALE — a previous bridge generation; the "
              "current binary refuses it:")
        for r in reasons:
            print("    - %s" % r)
        print("  REMEDY: re-bridge — " + BRIDGE_REMEDY)
    else:
        driver = manifest_driver(os.path.join(project, "native"))
        if driver:
            routing = "routing: %s (generic driver)" % driver
        else:
            routing = ("routing: legacy (no driver field — the "
                       "legacy driver stages this film; any other "
                       "film hits its named guard)")
        print("  BRIDGE: current generation (manifest-shape "
              "plates + MANIFEST-SHA match) — %s" % routing)

    # 2. Binary presence + era.
    bin_path, via = discover_binary(args.talerender_bin)
    if bin_path is None:
        failures += 1
        print("  BINARY: MISSING — no talerender binary found "
              "(tried: %s)." % ", ".join(via if isinstance(via, list)
                                         else [via]))
        print("  REMEDY: " + provisioning_remedy())
    else:
        print("  BINARY: %s (via %s)" % (bin_path, via))
        if not args.no_probe and film_dir is not None:
            pstate, detail = probe_binary(bin_path, film_dir,
                                          args.probe_timeout)
            if pstate == "ok":
                print("  PROBE: %s" % detail)
            elif pstate == "stale":
                failures += 1
                print("  PROBE: STALE BINARY — %s" % detail)
                print("  REMEDY: " + provisioning_remedy(bin_path))
            elif pstate == "data-refused":
                failures += 1
                print("  PROBE: binary refused the film data — %s"
                      % detail)
                print("  REMEDY: the data, not the binary, is the "
                      "problem: re-bridge — " + BRIDGE_REMEDY)
            else:
                inconclusive = True
                print("  PROBE: INCONCLUSIVE — %s" % detail)
        elif not args.no_probe:
            print("  PROBE: skipped (no film data to probe against)")

    if failures:
        print("DOCTOR: FAILED (%d diagnosis/diagnoses)" % failures)
        return 2
    if inconclusive:
        # CR-B3-04: an inconclusive probe must not certify the project.
        # Exit 3 = could not run to a verdict (the EXIT-CODES convention):
        # distinct from OK (0) and FAILED (2). The usual cause is a slow
        # machine hitting --probe-timeout on a full-film telemetry run.
        print("DOCTOR: INCONCLUSIVE — the binary probe produced no "
              "verdict, so this project is NOT certified. Re-run with a "
              "larger --probe-timeout or on a faster machine.")
        return 3
    print("DOCTOR: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
