"""Estimated timing with NO voice: script.json -> data/lines.json + data/words.json.

  scripts/py scripts/estimate.py <project> [--wps 2.67] [--target 60]
  scripts/py scripts/estimate.py [<project>] --plan 45 [--voice bm_george]   how many words fit N seconds? (prints only)

Use it for a captions-only video (the user records the voiceover later, to the captions), or to preview a cut
before the real voice exists. A line is priced by its words' (letters + 2.5) weights — the same weights
voice.py finds its cuts with — converted at the per-voice VOICE_WPS rate below (words/sec at speed 1.0 for
a reference-weight word, REF_W). Commas and full stops add NO time on top: the measured rate already
contains the pauses inside finished sentence audio, so charging per punctuation double-counts them.
When the real narration is ready, voice.py + words.py overwrite both files and everything re-times itself.
Only the Python standard library is needed.
"""
import argparse, json, math, re, sys
from pathlib import Path

# Words per second at speed 1.0, per Kokoro voice. ONLY am_michael and bm_george are
# measured (A6); the rest are family estimates. Keep this table IDENTICAL to the one
# in template/tools/script_lint.py (p1-D3 §2.1/§4.2) — cross-referenced on purpose.
VOICE_WPS = {
    'am_michael': 2.67, 'am_puck': 2.75, 'am_fenrir': 2.60, 'am_onyx': 2.55,
    'af_heart': 2.60, 'af_bella': 2.70, 'af_nicole': 2.55,
    'bm_george': 2.30, 'bm_fable': 2.35, 'bf_emma': 2.40,
}
VOICE_WPS_FAMILY = {'am_': 2.67, 'af_': 2.60, 'bm_': 2.32, 'bf_': 2.40}
VOICE_WPS_UNKNOWN = 2.60
# v5 calibration (Phase 3, seat 3B): the reference word weight — the (letters + 2.5)
# of an average word in real narration text, measured over the six delivered scripts
# (875 words, pooled mean 7.05). VOICE_WPS is words/sec for a word of this weight, so
# a line's speech seconds = Σ(len + 2.5) / (wps × speed × REF_W). The pre-v5 model
# priced lines by raw word COUNT and then charged +0.16 s per comma and +0.32 s per
# mid-line stop on top — a double count (the measured rate already includes those
# pauses) that over-read every delivered fixture by +4…+14%. With the weight base
# and no charges, all six fixtures land within ±7% of their real voice.py durations.
REF_W = 7.05


def voice_wps(voice):
    if voice in VOICE_WPS: return VOICE_WPS[voice]
    return VOICE_WPS_FAMILY.get((voice or '')[:3], VOICE_WPS_UNKNOWN)


ap = argparse.ArgumentParser()
ap.add_argument('project', nargs='?')
ap.add_argument('--wps', type=float, default=None, help='speaking rate in words per second at speed 1.0 (default: per-voice table; only am_michael and bm_george are measured, the rest are family estimates)')
ap.add_argument('--plan', type=float, default=None, metavar='SECONDS', help='inverse mode: print how many words/lines fit SECONDS in the chosen voice, write nothing, exit')
ap.add_argument('--target', type=float, default=None, help='target duration in seconds to compare the estimate against (else the script "target" field)')
ap.add_argument('--voice', help='voice to rate by (default: the script\'s voice, else am_michael)')
a = ap.parse_args()

S = {}
if a.project and (Path(a.project) / 'script.json').exists():
    S = json.loads((Path(a.project) / 'script.json').read_text())
voice = a.voice or S.get('voice', 'am_michael')
speed = float(S.get('speed', 1.05 if a.plan is not None else 1.0))
wps = a.wps if a.wps is not None else voice_wps(voice)

if a.plan is not None:
    mid = round(a.plan * wps * speed)
    lo, hi = int(mid * 0.95 + 0.5), int(mid * 1.05 + 0.5)
    print(f'{a.plan:g} s in {voice} @{speed:g} ≈ {lo}–{hi} words (midpoint {mid}), ≈ {int(a.plan / 3)}–{math.ceil(a.plan / 2.5)} lines at 2.5–3 s per line')
    sys.exit(0)

if not a.project: ap.error('project folder missing (or use --plan SECONDS)')
P = Path(a.project)
S = json.loads((P / 'script.json').read_text())
speed = float(S.get('speed', 1.0))
t = float(S.get('lead', 0.4))
lines, words = [], []
for i, ln in enumerate(S['lines']):
    toks = ln['text'].split()
    letters = [len(re.sub(r'[^A-Za-z0-9]', '', w)) or 1 for w in toks]
    base = sum(l + 2.5 for l in letters) / (wps * speed * REF_W)       # seconds of speech for this line (weight-priced; see REF_W)
    unit = base / sum(l + 2.5 for l in letters)
    start = t
    for w, l in zip(toks, letters):
        d = (l + 2.5) * unit
        words.append({'w': w, 'line': i, 's': round(t, 3), 'e': round(t + d * 0.92, 3)})
        t += d
        # NO per-punctuation pause charges (v5 calibration): the VOICE_WPS rate is
        # measured on finished sentence audio, which already contains the comma /
        # stop pauses — charging them again here was the systematic over-read.
    lines.append({'i': i, 'text': ln['text'], 'start': round(start, 3), 'end': round(t, 3)})
    # a08 #5 / a09 R4: charge gap per-SENTENCE, matching voice.py — only a line
    # that closes a sentence (terminal .?! , "break": true, or the last line)
    # is followed by a gap, and the gap value comes from that closing line.
    if re.search(r'[.?!]["\')]*$', ln['text'].strip()) or ln.get('break') or i == len(S['lines']) - 1:
        t += float(ln.get('gap', S.get('gap', 0.30)))
dur = lines[-1]['end'] + float(S.get('outro', 0.9))
(P / 'data').mkdir(exist_ok=True)
(P / 'data/lines.json').write_text(json.dumps({'duration': round(dur, 3), 'estimated': True, 'lines': lines}, indent=1))
(P / 'data/words.json').write_text(json.dumps(words, indent=1))
print(f'estimated timing: {len(lines)} lines, {len(words)} words, {dur:.2f} s → data/lines.json, data/words.json')
# Advisory lines only (v5, p1-D3 §4.2): estimate is a preview tool — no exit-code change, ever.
target = a.target if a.target is not None else S.get('target')
if target is not None:
    diff = dur - float(target)
    print(f'target: {float(target):g} s → estimate is {diff:+.1f} s {"OVER" if diff >= 0 else "UNDER"} (tolerance ±{0.1 * float(target):.1f} s)')
elif dur < 40 or dur > 60:
    print(f'⚠ estimated {dur:.1f} s is outside the 40–60 s band')
if float(S.get('lead', 0.4)) > 0.5:
    print(f"⚠ lead {float(S.get('lead', 0.4)):g} s: first word must start ≤ 0.5 s in (hook rule)")
