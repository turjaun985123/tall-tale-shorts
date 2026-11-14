#!/usr/bin/env python3
"""story_beats.py — beat planner for a Tall Tale project (v6, Agent 26).

  scripts/py tools/story_beats.py <project|script.json> [--target SECONDS]
      [--out PATH] [--json]

Reads script.json (a project directory containing one, or the file itself)
and assigns every line to a story beat from a duration template
(hook / setup / rising / reveal / turn / payoff / echo — see
library/storytelling.md). It emits a beat sheet (JSON) plus a per-beat
library shopping list: discover.py-ready need strings and VERIFIED
library ids (kind:id, present in library/index.json or a v6 registration
fragment — the citation check in tests6/26 guards them).

THE PLANNER NEVER REWRITES LINES. It labels and flags only: line text is
carried through byte-exact, the input file is never opened for writing,
and the beat sheet is written only to stdout or an explicit --out path
outside the project. User text is law (story.md §4).

Structural risks flagged (level RISK):
  NO-HOOK-EARLY   no hook-beat line starts within the first 3 s of the
                  narration estimate — the scroll-stop window is empty.
  REVEAL-NO-SETUP a reveal-beat line exists but the setup beat is empty —
                  the reveal has nothing to reveal FROM.
  PAYOFF-NO-ECHO  the payoff beat has lines but the echo beat is empty —
                  the ending never returns to the opening (loop rule).
  DOUBLE-TURN     two consecutive lines both land in the turn beat —
                  two reversals back-to-back cancel each other.
  BEAT-EMPTY      (WARN) the reveal or payoff beat has no line at all.

Timing uses the same calibrated letter-weight estimate as
tools/script_lint.py / scripts/estimate.py (VOICE_WPS + REF_W, copied —
house rule: standalone tools, no shared module). Script-mode estimates
only; when data/lines.json exists its per-line timings win.

Exit codes: 0 = no RISKs (WARNs allowed) · 1 = at least one RISK ·
2 = input error. Python 3.10+, standard library only.
"""
import argparse, json, re, sys
from pathlib import Path

# --- shared per-voice rate table + estimator: identical numbers to
# --- tools/script_lint.py / scripts/estimate.py (keep the copies in sync).
VOICE_WPS = {
    'am_michael': 2.67, 'am_puck': 2.75, 'am_fenrir': 2.60, 'am_onyx': 2.55,
    'af_heart': 2.60, 'af_bella': 2.70, 'af_nicole': 2.55,
    'bm_george': 2.30, 'bm_fable': 2.35, 'bf_emma': 2.40,
}
VOICE_WPS_FAMILY = {'am_': 2.67, 'af_': 2.60, 'bm_': 2.32, 'bf_': 2.40}
REF_W = 7.05

def wps_for(voice):
    if voice in VOICE_WPS:
        return VOICE_WPS[voice]
    return VOICE_WPS_FAMILY.get((voice or '')[:3], 2.60)

def sentence_closing(ln, is_last):
    return bool(re.search(r"[.?!][\"')]*$", ln.get('text', '').strip())) or \
        bool(ln.get('break')) or is_last

def estimate_timeline(S):
    """Copied from script_lint.py: speech seconds per line from the
    letter-weight model, per-sentence gap rule, NO punctuation charges."""
    speed = float(S.get('speed', 1.0))
    wps = wps_for(S.get('voice'))
    t = float(S.get('lead', 0.4))
    lines = []
    n = len(S['lines'])
    for i, ln in enumerate(S['lines']):
        toks = ln['text'].split()
        letters = [len(re.sub(r'[^A-Za-z0-9]', '', w)) or 1 for w in toks]
        base = sum(l + 2.5 for l in letters) / (wps * speed * REF_W)
        start = t
        t += base
        lines.append({'i': i, 'text': ln['text'], 'start': start, 'end': t})
        if sentence_closing(ln, i == n - 1):
            t += float(ln.get('gap', S.get('gap', 0.30)))
    return lines

def expected_seconds(S, tl_lines):
    return float(tl_lines[-1]['end']) + float(S.get('outro', 0.9))

# ---------------------------------------------------------------- templates
# Fraction bands of total duration; library/storytelling.md carries the
# same numbers as guidance tables. Beat order is fixed.
BEATS = ['hook', 'setup', 'rising', 'reveal', 'turn', 'payoff', 'echo']
TEMPLATES = {
    30: {'hook': (0.00, 0.10), 'setup': (0.10, 0.30), 'rising': (0.30, 0.55),
         'reveal': (0.55, 0.72), 'turn': (0.72, 0.84), 'payoff': (0.84, 0.94),
         'echo': (0.94, 1.00)},
    45: {'hook': (0.00, 0.07), 'setup': (0.07, 0.24), 'rising': (0.24, 0.55),
         'reveal': (0.55, 0.70), 'turn': (0.70, 0.83), 'payoff': (0.83, 0.94),
         'echo': (0.94, 1.00)},
    60: {'hook': (0.00, 0.05), 'setup': (0.05, 0.22), 'rising': (0.22, 0.55),
         'reveal': (0.55, 0.70), 'turn': (0.70, 0.82), 'payoff': (0.82, 0.93),
         'echo': (0.93, 1.00)},
}
PURPOSE = {
    'hook':   'state the impossible claim whole; stop the scroll',
    'setup':  'who / where / the normal world the claim breaks',
    'rising': 'proof and escalation — each line bigger than the last',
    'reveal': 'the biggest fact lands, on its word, with a reaction',
    'turn':   'the reversal — what nobody in the story saw coming',
    'payoff': 'the claim pays off; the punchline or the flip',
    'echo':   'return to the hook image/words; close the loop',
}
# Per-beat shopping list: discover.py-ready need strings + library ids
# verified against library/index.json and findings6/reg/*.json by the
# citation check in tests6/26 (a cited-but-missing id is a defect).
BEAT_LIBRARY = {
    'hook': {
        'needs': ['hook smash-in opening shot', 'sudden reaction double-take'],
        'library': ['shot:smashIn', 'shot:craneDown', 'motion:reactCue',
                    'mood:shock'],
    },
    'setup': {
        'needs': ['slow push explanation shot', 'idle breathing base layer',
                  'lip-sync talk track for the speaker'],
        'library': ['shot:slowPush', 'shot:orbitShot', 'clip:idle_breathe',
                    'motion:talkTrack'],
    },
    'rising': {
        'needs': ['escalating mood arc', 'locomotion controller for travel',
                  'point gesture beat'],
        'library': ['motion:moodCue', 'motion:locomotionController',
                    'clip:point_clip', 'shot:whipPan'],
    },
    'reveal': {
        'needs': ['reveal move that lands on its word',
                  'startle reaction clip', 'gaze track to the revealed thing'],
        'library': ['shot:reveal', 'shot:punchIn', 'clip:startle_clip',
                    'clip:gazeTrack', 'mood:awe'],
    },
    'turn': {
        'needs': ['dutch angle for unease', 'mood arc into suspicion'],
        'library': ['shot:dutch', 'mood:suspicious', 'motion:moodCue',
                    'shot:whipPan'],
    },
    'payoff': {
        'needs': ['punch-in on the payoff word', 'celebration pose beat'],
        'library': ['shot:punchIn', 'shot:smashIn', 'pose:celebrate',
                    'clip:celebrate_clip', 'mood:proud'],
    },
    'echo': {
        'needs': ['crane up ending that restages the opening',
                  'idle breathing base layer'],
        'library': ['shot:craneUp', 'shot:anchored', 'mood:relieved',
                    'clip:idle_breathe'],
    },
}
# script.json may pre-annotate a line's beat (story.md vocabulary wins
# where it names one of ours; 'punch' is the payoff by another name).
ANNOTATION_MAP = {'punch': 'payoff'}

def pick_template(target):
    if target <= 37.5:
        return 30
    if target <= 52.5:
        return 45
    return 60

def beat_for(frac, template):
    bands = TEMPLATES[template]
    for b in BEATS:
        lo, hi = bands[b]
        if lo <= frac < hi or (b == 'echo' and frac >= lo):
            return b
    return 'echo'

def plan(S, target_override=None, tl_rows=None):
    """Pure planner: script dict -> beat sheet dict. Never mutates S.
    tl_rows, when given, are recorded per-line timings ({start, end})
    from data/lines.json and replace the estimate as the timing source."""
    target = target_override if target_override is not None else S.get('target')
    if tl_rows is not None:
        tl = [{'i': i, 'text': ln['text'], 'start': float(r['start']),
               'end': float(r['end'])}
              for i, (ln, r) in enumerate(zip(S['lines'], tl_rows))]
    else:
        tl = estimate_timeline(S)
    est = expected_seconds(S, tl)
    total = float(target) if target else est
    template = pick_template(total)
    assignments = []
    for ln, t in zip(S['lines'], tl):
        mid = (float(t['start']) + float(t['end'])) / 2.0
        # beats are fractions of the PLANNED length: the declared target
        # when there is one (duration drift vs target is script_lint's
        # WORDS-TARGET job, not the planner's), else the estimate.
        frac = mid / total if total else 0.0
        beat = beat_for(frac, template)
        source = 'position'
        ann = ln.get('beat')
        if isinstance(ann, str):
            mapped = ANNOTATION_MAP.get(ann, ann)
            if mapped in BEATS:
                beat, source = mapped, 'annotation'
        assignments.append({
            'index': t['i'] + 1,
            'text': ln['text'],          # byte-exact carry-through
            'start': round(float(t['start']), 2),
            'end': round(float(t['end']), 2),
            'beat': beat,
            'beatSource': source,
        })
    # The echo is the final line's job (story.md §4: write line 1 and the
    # final line as a pair). A closing line that STARTS in the last 15 %
    # of the film is the echo even when its midpoint still sits in the
    # payoff band; a final line that starts earlier has swallowed the
    # payoff into itself — that is exactly what PAYOFF-NO-ECHO flags.
    if len(assignments) >= 2 and total:
        last = assignments[-1]
        if last['beatSource'] == 'position' and last['beat'] != 'echo' \
                and last['start'] / total >= 0.85:
            last['beat'] = 'echo'
    by_beat = {b: [a for a in assignments if a['beat'] == b] for b in BEATS}
    risks = []
    def risk(code, level, line, msg):
        risks.append({'code': code, 'level': level, 'line': line, 'msg': msg})
    hook_lines = by_beat['hook']
    if not any(a['start'] < 3.0 for a in hook_lines):
        risk('NO-HOOK-EARLY', 'RISK', None,
             'no hook-beat line starts within the first 3 s of the narration '
             'estimate — line 1 must land inside the scroll-stop window '
             '(check "lead" and line 1 length)')
    if by_beat['reveal'] and not by_beat['setup']:
        risk('REVEAL-NO-SETUP', 'RISK', by_beat['reveal'][0]['index'],
             'the reveal beat has lines but the setup beat is empty — '
             'nothing establishes the normal world the reveal breaks')
    if by_beat['payoff'] and not by_beat['echo']:
        risk('PAYOFF-NO-ECHO', 'RISK', by_beat['payoff'][0]['index'],
             'the payoff lands but the echo beat is empty — the final line '
             'never returns to the hook (loop rule, story.md §4)')
    for a, b in zip(assignments, assignments[1:]):
        if a['beat'] == 'turn' and b['beat'] == 'turn':
            risk('DOUBLE-TURN', 'RISK', b['index'],
                 f'lines {a["index"]} and {b["index"]} are both turn beats '
                 'back-to-back — two reversals in a row cancel each other; '
                 'give the first turn a line to land')
    for b in ('reveal', 'payoff'):
        if not by_beat[b]:
            risk('BEAT-EMPTY', 'WARN', None,
                 f'the {b} beat has no line — the template expects one')
    beats_out = []
    for b in BEATS:
        lo, hi = TEMPLATES[template][b]
        beats_out.append({
            'beat': b, 'purpose': PURPOSE[b],
            'bandSeconds': [round(lo * total, 1), round(hi * total, 1)],
            'lines': by_beat[b],
        })
    return {
        'title': S.get('title'),
        'voice': S.get('voice'),
        'targetSeconds': target,
        'estimatedSeconds': round(est, 2),
        'template': template,
        'beats': beats_out,
        'assignments': assignments,
        'risks': risks,
        'shoppingList': [
            {'beat': b, 'needs': BEAT_LIBRARY[b]['needs'],
             'library': BEAT_LIBRARY[b]['library']}
            for b in BEATS if by_beat[b]
        ],
    }

def load_script(path_arg):
    P = Path(path_arg)
    sp = P if P.is_file() else P / 'script.json'
    if not sp.exists():
        print(f'ERROR: {sp} not found', file=sys.stderr)
        return None, None
    try:
        S = json.loads(sp.read_text())
    except Exception as e:
        print(f'ERROR: script.json unparseable: {e}', file=sys.stderr)
        return None, None
    if not isinstance(S, dict) or not S.get('lines'):
        print('ERROR: script.json has zero lines', file=sys.stderr)
        return None, None
    # full-mode timings: data/lines.json beside the script, when present
    lp = sp.parent / 'data' / 'lines.json'
    rows = None
    if lp.exists():
        try:
            data = json.loads(lp.read_text())
            rows = data['lines']
            if len(rows) != len(S['lines']):
                raise ValueError('lines.json line count != script.json')
        except Exception as e:
            print(f'ERROR: {lp} present but malformed: {e}', file=sys.stderr)
            return None, None
    return (S, rows), sp

def main(argv=None):
    ap = argparse.ArgumentParser(
        description='Beat planner for a Tall Tale project (labels + flags only).')
    ap.add_argument('project', help='project directory or script.json path')
    ap.add_argument('--target', type=float, default=None)
    ap.add_argument('--out', default=None,
                    help='write the beat sheet JSON here (never into the project)')
    ap.add_argument('--json', action='store_true')
    a = ap.parse_args(argv)
    loaded, _ = load_script(a.project)
    if loaded is None:
        return 2
    S, rows = loaded
    sheet = plan(S, a.target, tl_rows=rows)
    if a.out:
        Path(a.out).write_text(json.dumps(sheet, indent=1) + '\n')
    if a.json:
        print(json.dumps(sheet, indent=1))
    else:
        print(f"BEAT SHEET: {sheet['title']!r} · template {sheet['template']} s · "
              f"est. {sheet['estimatedSeconds']} s")
        for entry in sheet['beats']:
            lo, hi = entry['bandSeconds']
            print(f"\n[{entry['beat']}] {lo:.1f}-{hi:.1f} s — {entry['purpose']}")
            for asg in entry['lines']:
                print(f"  L{asg['index']} ({asg['start']:.1f}-{asg['end']:.1f} s) "
                      f"{asg['text']}")
        print('\nSHOPPING LIST (discover.py need strings + verified ids):')
        for item in sheet['shoppingList']:
            print(f"  [{item['beat']}] needs: {'; '.join(item['needs'])}")
            print(f"  [{item['beat']}] library: {', '.join(item['library'])}")
        if sheet['risks']:
            print('\nRISKS:')
            for r in sheet['risks']:
                loc = f" line {r['line']}" if r['line'] else ''
                print(f"  {r['level']} {r['code']}{loc}: {r['msg']}")
        else:
            print('\nRISKS: none')
    return 1 if any(r['level'] == 'RISK' for r in sheet['risks']) else 0

if __name__ == '__main__':
    sys.exit(main())
