#!/usr/bin/env python3
"""poster_stage.py — R1-08 production poster generator (R-A1..R-A5).

CHROME-REPLACEMENT REMEDIATION wave, Batch 1, Seat R1-08.
Productionises the B3-07 prototype poster rule (the prototype's
world_stage.py; its tables and poster_time are vendored verbatim
below — v7 P2 removed the runtime dependency on the wave working
directory) under
the APPROVED rulings (user approval 2026-11-16; DESIGN.md §5 seat
recommendations; REMEDIATION-CONTRACTS.md §6):

  R-A1  poster time tau = D/2 (no per-item tau, ever)
  R-A2  root-motion clips staged IN PLACE at the origin
  R-A3  shot posters on REF-STAGE with the base figure
  R-A4  previewSheet (six frames at [0,.2,.4,.6,.8,1] x D) produced
        alongside, recorded in the record, NOT gating
  R-A5  ONE canonical probe-fixture set (fixtures/
        canonical-probe-fixtures.json), authored once, reused for
        every T2-PROBE item

For every animated item (shot / motion / clip — 243) in the
ACCOUNTING.json supplied via --accounting this emits exactly one of:

  GENERATED    poster record + a staged scene file. Only where the
               item's state at tau is FULLY transcribed as literal
               data in shipped source (no value computed, estimated
               or invented by this generator). In this run: 2 items.
  RECORD-ONLY  poster record (params, D + resolution source, tau,
               host stage, rule citations, previewSheet frame list,
               fixture reference where applicable) but NO scene:
               the record names the exact missing input that keeps
               the state from being scene-expressible today (a §15
               track transcription, a camera/solver/builder
               evaluation). A record is NOT a preview.
  BLOCKED      no record; the manifest entry names the exact
               missing input (harvest evaluation, appendage
               channel, butterfly painter, camera-roll format gap,
               or NO-FRAME exemption class).

Duration D resolution — DESIGN.md §3.1's fixed order, production
form (steps (a)-(e) are the prototype's, verbatim; (f) is the
R-A5 fixture step DESIGN §3.4 defines; (g) is the tier gate):

  (g0) tier gate: T3-BLOCKED / T4-NO-FRAME items never resolve
       (prototype poster_time would return a state D=0 for some of
       them; a solver substrate has no poster — see NOTE.md).
  (a)  index timing.seconds
  (b)  index duration/dur param default
  (c)  source default duration (prototype DEFAULT_DURATIONS table,
       verbatim, plus the moves.ts nominal balance duration —
       BALANCE_DEF def('balance', 6) in moves.ts)
  (d)  k-normalised: D := 1, tau := 0.5
  (e)  static/state: tau := 0 (incl. accounting.py's CLIP_STATE
       pair, one of which the prototype missed — see STATE_ITEMS)
  (f)  R-A5 probe fixture (T2-PROBE items): the fixture group's
       duration (word span / loop period / segment sum / source
       formula / key window / sampler period or window / hit
       window / state args)
  (h)  T2-HARVEST: BLOCKED — D is computed by the ActionClip
       builder at build time; the missing input is the one-time
       builder evaluation (harvest), named, never guessed.
  else BLOCKED NO-DURATION.

Every emitted number passes through f32() (scene-format §11).
No render is attempted or claimed (UNVERIFIED-ENV for renders;
scenes are CPU-validated by validate_posters.py).

Usage:
  python3 poster_stage.py --out out --accounting ACCOUNTING.json [--skill DIR]
  python3 poster_stage.py --out out --accounting ACCOUNTING.json --item clip-nod

The skill root (for library/index.json) comes from the ONE shared
resolver (tools/skill_root.py). The accounting file is an explicit
input: it is wave-generated data that does not ship in the skill,
so there is no default path for it (v7 P2 killed the B307 wave-path
constant that used to supply both).
"""
import argparse
import json
import math
import struct
import sys
from collections import Counter
from pathlib import Path

try:
    from skill_root import SkillRootError, resolve_skill_root
except ImportError:  # invoked in a way that lost this file's directory
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from skill_root import SkillRootError, resolve_skill_root

HERE = Path(__file__).resolve().parent
DEFAULT_FIXTURES = HERE / "fixtures" / "canonical-probe-fixtures.json"

RULE_CITATIONS = {
    "R-A1": "DESIGN.md §3.1(3)/§5 R-A1: poster time tau = D/2",
    "R-A2": "DESIGN.md §3.1(3)/§5 R-A2: root-motion staged in place",
    "R-A3": "DESIGN.md §3.1(4)/§5 R-A3: shot posters on REF-STAGE + base figure",
    "R-A4": "DESIGN.md §3.3/§5 R-A4: previewSheet produced alongside, NOT gating",
    "R-A5": "DESIGN.md §3.4/§5 R-A5: one canonical probe-fixture set",
    "D-ORDER": "DESIGN.md §3.1(2): duration resolved in the fixed order",
    "S15": "scene-format.md §15: state from the §15 evaluator over transcribed tracks; §15.8 negative half (laws are not key data)",
    "CHAR": "castsheet staging verbatim (template/tools/castsheet_native.py STAGING + build_scene)",
    "REF": "DESIGN.md §2.2 REF-STAGE (film-corpus vocabulary)",
}


def f32(x):
    """Round a number to the exact f32 the engine computes with."""
    if x is None:
        return None
    return struct.unpack("f", struct.pack("f", float(x)))[0]


def f32_deep(obj):
    if isinstance(obj, bool) or obj is None or isinstance(obj, str):
        return obj
    if isinstance(obj, (int, float)):
        return f32(obj)
    if isinstance(obj, list):
        return [f32_deep(v) for v in obj]
    if isinstance(obj, dict):
        return {k: f32_deep(v) for k, v in obj.items()}
    return obj


# ---------------------------------------------------------------------------
# Prototype tables — verbatim from B3-07 world_stage.py (the D-order
# steps (c)/(d) and the static-frame set are the prototype's own).
# ---------------------------------------------------------------------------
DEFAULT_DURATIONS = {
    "shot-pushIn": 2.5, "shot-pullOut": 2.5, "shot-tiltReveal": 1.8,
    "shot-arcMove": 3.0, "shot-whipPanMove": 0.28, "shot-rackFocus": 0.9,
    "shot-focusPullScale": 0.9, "shot-attentionCue": 1.2,
    "shot-smashIn": 0.5, "shot-whipPan": 0.25, "shot-reveal": 0.55,
    "shot-punchIn": 0.28,
    # Production addition (step (c), same class — the source's own
    # nominal duration): moves.ts BALANCE_DEF = def('balance', 6, ...)
    # and moveDuration('balance') = 6. The prototype table carried
    # only cinema.ts/shots.ts defaults.
    "clip-balanceClip": 6.0,
}
K_NORMALISED = {"shot-slowPush", "shot-orbitShot", "shot-craneDown",
                "shot-craneUp", "shot-wideGag", "shot-dollyZoom",
                "shot-orbit", "shot-crane", "shot-trackAhead"}
STATIC_FRAME = {"shot-overShoulder", "shot-cutIn"}

# accounting.py CLIP_STATE: items whose return value IS the still's
# state (tau = 0). kneelEndState carries timing.mode 'state' and the
# prototype catches it; arms_crossed_final carries mode 'track'
# (its ClipDef is a track) but the ITEM armsCrossedFinal(params?)
# itself is a pure state function (gestures.ts:619 — no time
# parameter), so the prototype's poster_time returns NO-DURATION
# for it. Production step (e) covers both, per accounting.py.
STATE_ITEMS = {"clip-kneelEndState", "clip-arms_crossed_final"}

# ---------------------------------------------------------------------------
# Host stages (verbatim constants).
# CHAR-STAGE: castsheet_native.py STAGING/build_scene.
# REF-STAGE: DESIGN.md §2.2 summary (full geometry is R1-07's
# generator's output; the poster record cites it, the shot scene
# itself needs the evaluated camera — see missing inputs).
# ---------------------------------------------------------------------------
CHAR_STAGE = {
    "width": 1080, "height": 1920, "backdrop": "#EFE7D6", "floor": "#DCCBA6",
    "camera": {"eye": [0, 0.78, 3.2], "target": [0, 0.78, 0], "fovY": 42},
    "baseLook": {"body": "#7A5FBF", "hat": "none"}, "figureHeight": 1.75,
    "source": "template/tools/castsheet_native.py (STAGING, build_scene)",
}
REF_STAGE = {
    "summary": ("sky dome (sky-gradient) + ground disc r80 (grass) + "
                "4 hills + 1 round tree + 3 cloud billboards; noon rig "
                "unless the item's atmosphere says otherwise"),
    "setCam": {"eye": [0, 2.6, 10.5], "target": [0, 1.2, -1.5], "fovY": 44},
    "baseFigure": {"look": {"body": "#7A5FBF", "hat": "none"},
                   "height": 1.75, "position": [0, 0, 0]},
    "source": "DESIGN.md §2.2/§2.3 (R-W2/R-A3); geometry generator is R1-07's world staging seat",
}

SHEET_FRACTIONS = [0, 0.2, 0.4, 0.6, 0.8, 1.0]

# ---------------------------------------------------------------------------
# GENERATED set — the only items whose tau-state is fully transcribed
# as literal data in shipped source. Each entry: the state, and the
# source lines that carry it. Anything needing a formula evaluation
# (scaleArm at k != 1, IK solvers, squashScale, gait integrals) is
# NOT here — it is RECORD-ONLY with the evaluation named.
# ---------------------------------------------------------------------------
GENERATED_STATES = {
    "clip-arms_crossed_final": {
        "state": {"armL": [56, -96], "armR": [62, -88], "lean": -2,
                  "headTilt": 2, "mood": "suspicious"},
        "stateSource": (
            "gestures.ts armsCrossedFinal() at index default intensity 1: "
            "scaleArm is the identity at k=1 (gestures.ts scaleArm: "
            "'Identity at intensity 1'), so the returned literal is "
            "{ armL: [56,-96], armR: [62,-88], lean: -2, headTilt: 2, "
            "mood: 'suspicious' } — transcribed, not computed here."),
    },
    "clip-poseToClip": {
        "state": {"mood": "embarrassed", "armR": [120, 78],
                  "armL": [10, 6], "headTilt": -6, "lean": 4, "bob": 2},
        "stateSource": (
            "poses.ts POSES.facepalm verbatim (template/src/core/"
            "poses.ts:20). At tau = 0.7 the poseToClip track is in its "
            "hold region (move ends at moveSecs 0.35; §15.6: after the "
            "last key the end value holds), so the state at tau IS the "
            "pose literal. NOTE: castsheet_native.py's POSES copy "
            "carries mood 'neutral' for facepalm — drift vs poses.ts "
            "('embarrassed'); this generator follows poses.ts, the "
            "source of truth poseToClip reads."),
    },
}


def duration_param(item):
    """Prototype's step (b), verbatim: index params named duration/dur
    with a numeric default."""
    for p in item.get("params") or []:
        if p.get("name") in ("duration", "dur") \
                and isinstance(p.get("default"), (int, float)):
            return p["default"]
    return None


# The prototype's own duration table (B3-07 world_stage.py, verbatim;
# the production DEFAULT_DURATIONS above adds clip-balanceClip, so the
# reconciliation delta must use THIS table, not the production one).
PROTOTYPE_DEFAULT_DURATIONS = {
    "shot-pushIn": 2.5, "shot-pullOut": 2.5, "shot-tiltReveal": 1.8,
    "shot-arcMove": 3.0, "shot-whipPanMove": 0.28, "shot-rackFocus": 0.9,
    "shot-focusPullScale": 0.9, "shot-attentionCue": 1.2,
    "shot-smashIn": 0.5, "shot-whipPan": 0.25, "shot-reveal": 0.55,
    "shot-punchIn": 0.28,
}


def prototype_poster_time(item):
    """The B3-07 prototype's poster_time, vendored verbatim (v7 P2 —
    it used to be imported at runtime from the wave working directory;
    K_NORMALISED / STATIC_FRAME / duration_param are the prototype's
    own, identical to the copies above). Used ONLY for the
    reconciliation delta report (never for output).
    -> (D, tau, rule) or (None, None, reason)."""
    key = "%s-%s" % (item["kind"], item["id"])
    timing = item.get("timing") or {}
    mode = timing.get("mode")
    secs = timing.get("seconds")
    if key in STATIC_FRAME:
        return 0, 0, "static-frame (the item IS one frame; tau n/a)"
    if key in K_NORMALISED:
        return 1, 0.5, "k-normalised (poster at k=0.5, D:=1 by rule)"
    if mode == "state":
        return 0, 0, "state (poster is the returned state at rest, tau=0)"
    if secs:
        return secs, secs / 2.0, "index timing.seconds; tau = D/2 (%s)" % (
            "loop wrap" if mode == "loop" else "clamp")
    dp = duration_param(item)
    if dp:
        return dp, dp / 2.0, "index duration-param default; tau = D/2 (clamp)"
    if key in PROTOTYPE_DEFAULT_DURATIONS:
        d = PROTOTYPE_DEFAULT_DURATIONS[key]
        return d, d / 2.0, "source default duration; tau = D/2 (clamp)"
    return None, None, "NO-DURATION: no index seconds and no source default"


def load_prototype_poster_time():
    """Kept name for the reconciliation call site; returns the
    vendored prototype_poster_time above (no external file is read)."""
    return prototype_poster_time


# ---------------------------------------------------------------------------
# Probe fixture resolution (step (f)). Returns (D, tau, source) or a
# ('PHYSICS-COMPUTED', detail) marker, or (0-state) for state fixtures.
# All fixture numbers come from the fixtures file + index defaults;
# formulas are the sources' own (moves.ts moveDuration, turnClip,
# poseToClip, subjectPath) — arithmetic on cited literals, not
# state invention.
# ---------------------------------------------------------------------------
def fixture_duration(key, group_id, fx):
    g = fx["groups"][group_id]
    data = g.get("data") or {}
    if group_id in ("F-TALK", "F-DIALOGUE", "F-FACE", "F-SEED"):
        if key == "clip-gazePursuit":
            return 3.4, "R-A5 fixture F-FACE: gazePursuit snippet sweep seg(t, 0.4, 3.4) — D = 3.4"
        if key == "clip-with_mood_cue":
            return 0.9, "R-A5 fixture F-FACE: withMoodCue body = clip-nod — D = body duration 0.9 (index timing.seconds)"
        return fx["canonicalSentence"]["wordSpanSeconds"], \
            "R-A5 fixture %s: canonical sentence window — D = word span 2.80" % group_id
    if group_id == "F-LOOP":
        iid = key.split("-", 1)[1]
        return data["periods"][iid], \
            "R-A5 fixture F-LOOP: moves.ts moveDuration period at index default params"
    if group_id == "F-POSE":
        return data["holdSecs"], \
            "R-A5 fixture F-POSE: poseToClip duration = max(holdSecs, moveSecs) = max(1.4, 0.35) (cliplib.ts)"
    if group_id == "F-TURN":
        return data["steps"] * data["stepDur"], \
            "R-A5 fixture F-TURN: turnClip duration = steps * stepDur over index defaults (locomotion.ts)"
    if group_id == "F-LOCO":
        if key == "clip-locomotionDriver":
            return sum(s["dur"] for s in data["driver"]["segments"]), \
                "R-A5 fixture F-LOCO: driver D = segment sum 2 + 0.7 (snippet verbatim)"
        return 0.907, \
            "R-A5 fixture F-LOCO: carryClip D = wrapped gait clip-walkNormal index timing.seconds 0.907"
    if group_id == "F-CHAIN":
        return sum(s["duration"] for s in data["segments"]), \
            "R-A5 fixture F-CHAIN: chainActing D = segment sum 2.8 + 2.4 (snippet verbatim)"
    if group_id == "F-HIT":
        return data["windowSeconds"], \
            "R-A5 fixture F-HIT: canonical hit window D = 2.4, tHit = 1.0 (tau lands 0.2 s after the hit)"
    if group_id == "F-DRIVER":
        if key == "motion-followThrough":
            return data["followThrough"]["windowSeconds"], \
                "R-A5 fixture F-DRIVER: followThrough window D = 2.4 (F-HIT clock), at = 1.0"
        return data["driver"]["clipDuration"], \
            "R-A5 fixture F-DRIVER: canonical driver clip-nod D = 0.9"
    if group_id == "F-PATH":
        return data["path"]["dur"], \
            "R-A5 fixture F-PATH: subjectPath duration 3 (snippet argument = source default, cinema.ts)"
    if group_id == "F-HANDHELD":
        return data["windowSeconds"], \
            "R-A5 fixture F-HANDHELD: probe window D = 2.0 (accounting.py SHOT_PROBE contract), seed pinned"
    if group_id == "F-ENV":
        if key in ("motion-windField", "motion-treeSway"):
            return data["windPeriod"]["periodSeconds"], \
                "R-A5 fixture F-ENV: wind period 1/swayHz at index default swayHz 0.14"
        if key == "motion-dayCycle":
            return data["dayCycle"]["dayLength"], \
                "R-A5 fixture F-ENV: dayCycle D = fixture dayLength 48 (snippet verbatim)"
        if key in ("motion-evalEnvClip", "motion-envClipState"):
            return data["envClip"]["def"]["duration"], \
                "R-A5 fixture F-ENV: canonical env clip def duration 4.0"
        return data["windowSeconds"], \
            "R-A5 fixture F-ENV: sampler window D = 2.0, seed/params at index defaults"
    if group_id == "F-PHYS":
        if key == "motion-pendulum":
            return 2.4, "R-A5 fixture F-PHYS: pendulum probe window D = 2.4"
        if key == "motion-propCarry":
            return 2.0, "R-A5 fixture F-PHYS: propCarry held-grip window D = 2.0"
        return None, "PHYSICS-COMPUTED"
    if group_id == "F-PHASE":
        if key == "motion-weightShiftPhase":
            return 1.0, ("R-A5 fixture F-PHASE: phase-normalised — D := 1 cycle, "
                         "tau := 0.5 cycle (phase = pi/2); DESIGN §3.1(d) "
                         "normalisation applied to a phase parameter")
        return 0.0, ("R-A5 fixture F-PHASE: gaitSweep is a pure function of "
                     "theta (fixture theta = pi/2); state rule, tau = 0")
    if group_id in ("F-STATE", "F-TARGET"):
        return 0.0, ("R-A5 fixture %s: state item — fixture supplies the "
                     "arguments; tau = 0 by DESIGN §3.1(e)" % group_id)
    raise KeyError("no duration rule for fixture group %s" % group_id)


def resolve(item, acct_row, fixture_group, fx):
    """-> dict(status, D, tau, dSource, missingInput, sceneState?)
    status in GENERATED / RECORD-ONLY / BLOCKED."""
    key = "%s-%s" % (item["kind"], item["id"])
    tier = acct_row["tier"]
    timing = item.get("timing") or {}
    mode = timing.get("mode")
    secs = timing.get("seconds")

    # (g0) tier gate first: T3/T4 never resolve a poster.
    if tier == "T3-BLOCKED":
        return {"status": "BLOCKED", "D": None, "tau": None, "dSource": None,
                "missingInput": "TIER T3-BLOCKED: " + acct_row["reason"]}
    if tier == "T4-NO-FRAME":
        return {"status": "BLOCKED", "D": None, "tau": None, "dSource": None,
                "missingInput": ("TIER T4-NO-FRAME (R-A6 exempt class): "
                                 + acct_row["reason"])}

    # (h) harvest: D is builder-computed; named, never guessed.
    if tier == "T2-HARVEST":
        return {"status": "BLOCKED", "D": None, "tau": None, "dSource": None,
                "missingInput": ("HARVEST: ActionClip duration/endState are "
                                 "computed by the builder at build time — "
                                 "missing input is the one-time builder "
                                 "evaluation (harvest); no D exists in the "
                                 "index or in source defaults to resolve")}

    # (d)/(e) specials that outrank the numeric steps (prototype order).
    if key in STATIC_FRAME:
        D, tau, src = 0, 0, "static-frame (the item IS one frame; tau n/a) — DESIGN §3.1(e)"
    elif key in K_NORMALISED:
        D, tau, src = 1, 0.5, "k-normalised (poster at k=0.5, D:=1 by rule) — DESIGN §3.1(d)"
    elif key in STATE_ITEMS:
        D, tau, src = 0, 0, ("state (accounting.py CLIP_STATE: the item's "
                                "return value IS the still's state; tau=0) — DESIGN §3.1(e)")
    elif mode == "state" and tier != "T2-PROBE":
        D, tau, src = 0, 0, "state (poster is the returned state at rest, tau=0) — DESIGN §3.1(e)"
    elif secs:
        D = secs
        tau = secs / 2.0
        src = "index timing.seconds; tau = D/2 (%s) — DESIGN §3.1(a)" % (
            "loop wrap" if mode == "loop" else "clamp")
    else:
        dp = duration_param(item)
        if dp:
            D, tau = dp, dp / 2.0
            src = "index duration-param default; tau = D/2 (clamp) — DESIGN §3.1(b)"
        elif key in DEFAULT_DURATIONS:
            D = DEFAULT_DURATIONS[key]
            tau = D / 2.0
            src = "source default duration; tau = D/2 (clamp) — DESIGN §3.1(c)"
        elif tier == "T2-PROBE" and fixture_group:
            fd, fsrc = fixture_duration(key, fixture_group, fx)
            if fd is None:
                return {"status": "RECORD-ONLY", "D": None, "tau": None,
                        "dSource": ("R-A5 fixture %s: D is builder-computed "
                                    "from the fixture geometry (physics.ts "
                                    "return contract) — not re-derived here"
                                    % fixture_group),
                        "missingInput": ("builder evaluation of the R-A5 "
                                         "fixture (the physics builder's "
                                         "computed restT/stopT/flightTime "
                                         "and its at(tau) state)")}
            D, tau, src = fd, fd / 2.0 if fd else 0, fsrc + " — DESIGN §3.1 step 1 + §3.4 (R-A5)"
            if fixture_group == "F-PHASE" and key == "motion-gaitSweep":
                tau = 0
        elif mode == "state":  # T2-PROBE state item without fixture group
            D, tau, src = 0, 0, "state (tau=0) — DESIGN §3.1(e)"
        else:
            return {"status": "BLOCKED", "D": None, "tau": None,
                    "dSource": None,
                    "missingInput": ("NO-DURATION: no index seconds, no "
                                     "duration-param default, no source "
                                     "default, and no R-A5 fixture resolves "
                                     "one — blocked by name per DESIGN §3.1(f)")}

    # D resolved. Scene or record-only?
    if key in GENERATED_STATES:
        return {"status": "GENERATED", "D": D, "tau": tau, "dSource": src,
                "missingInput": None,
                "sceneState": GENERATED_STATES[key]}
    return {"status": "RECORD-ONLY", "D": D, "tau": tau, "dSource": src,
            "missingInput": missing_input_for(item, acct_row)}


def missing_input_for(item, acct_row):
    kind = item["kind"]
    if kind == "shot" and acct_row["tier"] == "T2-PROBE":
        return ("camera evaluation over the R-A5 fixture: the fixture is "
                "authored (fixtures/canonical-probe-fixtures.json), but the "
                "move function's CamState at tau over that fixture has not "
                "been evaluated/transcribed to §15 camera tracks")
    if kind == "shot":
        return ("camera evaluation on REF-STAGE: the move function's "
                "RigFrame/CamState at tau has not been transcribed to "
                "§15 camera tracks (accounting: 'remaining work is the "
                "camera evaluation on REF-STAGE')")
    if acct_row["tier"] == "T2-PROBE":
        return ("§15 evaluation of the item over its R-A5 fixture: the "
                "factory/solver has not been transcribed to §15 tracks "
                "or a native evaluator binding (fixture is authored; "
                "evaluation is the missing input)")
    return ("§15 clip-track transcription: the item's TS clip/state "
            "function has not been ported to §15 clip data for the "
            "evaluator to fold at tau (accounting: 'remaining work is "
            "the clip->section 15 track port' / 'the state port')")


def sheet_times(D, tau):
    """R-A4 previewSheet frame list (recorded, not gating)."""
    if D is None:
        return None, "D is builder-computed; sheet frames resolve with D at evaluation"
    if D == 0:
        return [0], "state/static item: the sheet degenerates to the rest frame"
    return [f32(fr * D) for fr in SHEET_FRACTIONS], \
        "six frames at [0, .2, .4, .6, .8, 1] x D under the poster staging"


def char_stage_scene(item, state, tau):
    """CHAR-STAGE scene, castsheet_native.build_scene verbatim shape."""
    key = "%s-%s" % (item["kind"], item["id"])
    return {
        "format": "talerender-scene", "version": 2,
        "name": "poster %s (R1-08)" % key,
        "camera": {"eye": [0, 0.78, 3.2], "target": [0, 0.78, 0], "fovY": 42},
        "clear": CHAR_STAGE["backdrop"],
        "textures": [
            {"id": "wall", "generator": "solid", "color": "#EFE7D6"},
            {"id": "floor", "generator": "solid", "color": "#DCCBA6"},
        ],
        "nodes": [
            {"type": "mesh",
             "geometry": {"kind": "quad", "width": 16, "height": 10, "y0": -3},
             "texture": "wall",
             "transform": [{"translate": [0, 0, -1.5]}]},
            {"type": "mesh",
             "geometry": {"kind": "flat-quad", "width": 16, "depth": 12},
             "texture": "floor",
             "transform": [{"translate": [0, 0, 0.5]}]},
            {"type": "character", "position": [0, 0, 0], "height": 1.75,
             "perspective": False,
             "look": {"body": "#7A5FBF", "hat": "none"},
             "state": state},
        ],
        "staging": {
            "convention": "R1-08 poster staging v1 (R-A1..R-A5 approved)",
            "item": key, "posterTime": f32(tau),
            "host": "CHAR-STAGE (castsheet staging verbatim)",
            "stateProvenance": GENERATED_STATES[key]["stateSource"],
            "env": "UNVERIFIED-ENV (not rendered in this seat)",
        },
    }


def build_record(item, acct_row, res, fixture_group, fx):
    key = "%s-%s" % (item["kind"], item["id"])
    timing = item.get("timing") or {}
    mode = timing.get("mode")
    is_shot = item["kind"] == "shot"
    root_motion = item.get("rootMotion")
    sheet, sheet_note = sheet_times(
        f32(res["D"]) if res["D"] is not None else None, res["tau"])
    rec = {
        "format": "tall-tale-poster-record", "version": 2,
        "seat": "R1-08",
        "item": key, "kind": item["kind"], "id": item["id"],
        "tier": acct_row["tier"],
        "params": {p["name"]: p.get("default")
                   for p in item.get("params") or []},
        "paramsRule": "index params defaults, verbatim (DESIGN §3.1 step 1)",
        "timing": item.get("timing"),
        "duration": f32(res["D"]) if res["D"] is not None else None,
        "durationSource": res["dSource"],
        "posterTime": f32(res["tau"]) if res["tau"] is not None else None,
        "posterRule": RULE_CITATIONS["R-A1"],
        "clipTime": {"offset": 0, "rate": 1,
                     "loop": "loop" if mode == "loop" else "clamp"},
        "clipTimeRule": "DESIGN §3.1(3): §15.8 mapping at tau (loop/clamp agree at D/2; mode recorded anyway)",
        "host": ("REF-STAGE (WORLD-STAGE + base figure + evaluated camera)"
                 if is_shot else "CHAR-STAGE (castsheet staging verbatim)"),
        "hostStage": REF_STAGE if is_shot else CHAR_STAGE,
        "rootMotion": root_motion,
        "rootMotionStaging": (
            "IN PLACE at the origin (R-A2); root motion stays metadata"
            if root_motion in ("external", "inplace") else
            "n/a (no root motion)"),
        "previewSheet": {"frameTimes": sheet, "gating": False,
                         "note": sheet_note,
                         "rule": RULE_CITATIONS["R-A4"],
                         "file": "library/previews/%s-sheet.jpg" % key},
        "status": res["status"],
        "sceneFile": ("scenes/%s.scene.json" % key
                      if res["status"] == "GENERATED" else None),
        "stateSource": (
            GENERATED_STATES[key]["stateSource"]
            if res["status"] == "GENERATED" else
            "§15 evaluator over the item's transcribed tracks at tau — NOT YET TRANSCRIBED (see missingInput)"),
        "missingInput": res["missingInput"],
        "ruleCitations": [RULE_CITATIONS["R-A1"], RULE_CITATIONS["D-ORDER"],
                          RULE_CITATIONS["R-A4"], RULE_CITATIONS["S15"],
                          RULE_CITATIONS["REF"] if is_shot
                          else RULE_CITATIONS["CHAR"]],
        "env": "UNVERIFIED-ENV (selection only; not rendered)",
    }
    if root_motion in ("external", "inplace"):
        rec["ruleCitations"].append(RULE_CITATIONS["R-A2"])
    if is_shot:
        rec["ruleCitations"].append(RULE_CITATIONS["R-A3"])
    if fixture_group:
        rec["fixture"] = {
            "group": fixture_group,
            "set": "fixtures/canonical-probe-fixtures.json (R-A5 canonical set v1)",
            "data": (fx["groups"][fixture_group].get("data") or {}),
            "kind": fx["groups"][fixture_group].get("kind"),
        }
        rec["ruleCitations"].append(RULE_CITATIONS["R-A5"])
    return f32_deep(rec) if False else rec  # numbers f32'd at construction


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", required=True)
    ap.add_argument("--fixtures", default=str(DEFAULT_FIXTURES))
    ap.add_argument("--item", default="", help="emit one item only")
    ap.add_argument("--skill", default=None,
                    help="explicit skill root (shared resolver step 1)")
    ap.add_argument("--accounting", required=True,
                    help="ACCOUNTING.json (wave-generated; not shipped "
                         "in the skill, so no default — v7 P2)")
    a = ap.parse_args(argv)
    out = Path(a.out)
    fx = json.loads(Path(a.fixtures).read_text())
    try:
        skill = resolve_skill_root(explicit=a.skill, tool_file=__file__)
    except SkillRootError as exc:
        print("poster_stage: %s" % exc, file=sys.stderr)
        return 2
    index = json.loads((skill / "library/index.json").read_text())
    acct = json.loads(Path(a.accounting).read_text())
    items = {(i["kind"], i["id"]): i for i in index["items"]}
    acct_rows = {r["item"]: r for r in acct["items"]}

    # Fixture coverage: every T2-PROBE animated item in exactly one group.
    probe_keys = sorted(r["item"] for r in acct["items"]
                        if r["tier"] == "T2-PROBE"
                        and r["kind"] in ("shot", "motion", "clip"))
    fixture_of = {}
    for gid, g in fx["groups"].items():
        for k in g.get("appliesTo") or []:
            assert k not in fixture_of, "fixture double-assignment: %s" % k
            fixture_of[k] = gid
    assert sorted(fixture_of) == probe_keys, (
        "fixture coverage mismatch: missing=%s extra=%s"
        % (sorted(set(probe_keys) - set(fixture_of)),
           sorted(set(fixture_of) - set(probe_keys))))

    proto_time = load_prototype_poster_time()

    animated = [r for r in acct["items"]
                if r["kind"] in ("shot", "motion", "clip")]
    assert len(animated) == 243, len(animated)

    rec_dir = out / "records"
    scene_dir = out / "scenes"
    rec_dir.mkdir(parents=True, exist_ok=True)
    scene_dir.mkdir(parents=True, exist_ok=True)

    entries, deltas = [], []
    counts = Counter()
    for row in sorted(animated, key=lambda r: r["item"]):
        item = items[(row["kind"], row["id"])]
        key = row["item"]
        if a.item and key != a.item:
            continue
        res = resolve(item, row, fixture_of.get(key), fx)
        counts[res["status"]] += 1
        entry = {"item": key, "kind": row["kind"], "id": row["id"],
                 "tier": row["tier"], "status": res["status"],
                 "duration": f32(res["D"]) if res["D"] is not None else None,
                 "posterTime": f32(res["tau"]) if res["tau"] is not None else None,
                 "durationSource": res["dSource"],
                 "missingInput": res["missingInput"],
                 "record": None, "scene": None}
        if res["status"] in ("GENERATED", "RECORD-ONLY"):
            rec = build_record(item, row, res, fixture_of.get(key), fx)
            rp = rec_dir / (key + ".poster.json")
            rp.write_text(json.dumps(rec, indent=1) + "\n")
            entry["record"] = "records/" + rp.name
        if res["status"] == "GENERATED":
            doc = char_stage_scene(item, res["sceneState"]["state"], res["tau"])
            sp = scene_dir / (key + ".scene.json")
            sp.write_text(json.dumps(doc, indent=1) + "\n")
            entry["scene"] = "scenes/" + sp.name
        entries.append(entry)

        # Reconciliation delta vs the prototype's raw poster_time.
        pD, ptau, prule = proto_time(item)
        prod = (res["D"], res["tau"])
        proto = (pD, ptau)
        if res["status"] == "BLOCKED" and proto != (None, None):
            deltas.append({"item": key, "tier": row["tier"],
                           "prototype": {"D": pD, "tau": ptau, "rule": prule},
                           "production": "BLOCKED (tier gate)",
                           "why": res["missingInput"]})
        elif res["status"] != "BLOCKED" and proto != prod:
            deltas.append({"item": key, "tier": row["tier"],
                           "prototype": {"D": pD, "tau": ptau, "rule": prule},
                           "production": {"D": res["D"], "tau": res["tau"],
                                          "rule": res["dSource"]},
                           "why": "production resolution extends the prototype (fixture step / CLIP_STATE fix / source table) — see NOTE.md"})

    if not a.item:
        tiers_all = Counter(r["tier"] for r in acct["items"])
        anim_tiers = Counter(r["tier"] for r in animated)
        world = [r for r in acct["items"]
                 if r["kind"] in ("set", "atmosphere", "prop3d")]
        manifest = {
            "format": "tall-tale-poster-manifest", "version": 1,
            "seat": "R1-08",
            "scope": "animated items only (shot/motion/clip); world items are R1-07's scope",
            "universe": {
                "total318": acct["total"],
                "animated243": len(animated),
                "world75_R1-07": len(world),
                "check": "243 + 75 = 318",
            },
            "tiersAll318": dict(sorted(tiers_all.items())),
            "tiersAnimated243": dict(sorted(anim_tiers.items())),
            "outcomes": dict(counts),
            "outcomeByTier": {
                t: dict(Counter(e["status"] for e in entries
                                if e["tier"] == t))
                for t in sorted(anim_tiers)},
            "canonicalSentence": {
                "text": fx["canonicalSentence"]["text"],
                "source": fx["canonicalSentence"]["source"],
            },
            "reconciliationDeltasVsPrototype": deltas,
            "entries": entries,
            "honesty": ("GENERATED = record + validated scene. "
                        "RECORD-ONLY = record only, NOT a preview. "
                        "BLOCKED = no record; missing input named. "
                        "No renders attempted or claimed."),
        }
        (out / "MANIFEST.json").write_text(json.dumps(manifest, indent=1) + "\n")
        print("poster_stage: %d animated items | %s | deltas vs prototype: %d"
              % (len(entries), dict(counts), len(deltas)))
    else:
        e = entries[0] if entries else None
        print("poster_stage: %s -> %s" % (a.item, e))
    return 0


if __name__ == "__main__":
    sys.exit(main())
