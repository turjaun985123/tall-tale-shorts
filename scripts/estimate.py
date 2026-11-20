"""Estimated timing with NO voice: script.json -> data/lines.json + data/words.json.

  scripts/py scripts/estimate.py <project> [--wps 2.67] [--target 60]
  scripts/py scripts/estimate.py [<project>] --plan 45 [--voice bm_george]   how many words fit N seconds? (prints only)

Use it for a captions-only video (the user records the voiceover later, to the captions), or to preview a cut
before the real voice exists. A line is priced by its SPOKEN words' (letters + WORD_OVERHEAD) weights —
digit tokens are expanded to number words BEFORE weighing (v7 P3 D3 refit, b2-15 M1: the model prices what
Kokoro says, not what the page shows) — converted at the per-voice VOICE_WPS rate below (words/sec at
speed 1.0 for a reference-weight word, REF_W). A sentence group containing a digit token is priced with
the L1 register term (DIGIT_REGISTER_FACTOR — fitted because M1 left the digit register at -9.0%, outside
±7%; see scripts/d3_calibration_report.md). Commas and full stops add NO time on top: the measured rate
already contains the pauses inside finished sentence audio, so charging per punctuation double-counts them.
When the real narration is ready, voice.py + words.py overwrite both files and everything re-times itself.
Only the Python standard library is needed.

M2 GRADE PRINTING (b2-15 M2): a voice is "measured" only at >=5 projects / >=800 words / >=2 registers
in the calibration corpus (scripts/voice_rates.json "voice_corpus"). Measured voices print with a ±5%
band; corpus voices below the bar print as ESTIMATES at ±10%; voices with no corpus takes (family /
unknown) print as ESTIMATES at ±15%. As of the P3 refit NO voice meets the bar — both corpus voices
print as estimates, honestly labelled, until future takes earn the label.
"""
import argparse, json, math, os, re, sys
from pathlib import Path

# Words per second at speed 1.0, per Kokoro voice. am_michael and bm_george are
# fitted on the measured corpus (v7 P3 refit); the rest are family estimates, and
# NO voice yet meets the M2 "measured" bar (see header). CANONICAL HOME (v7 P0
# D3-contract, b2-15 S3): scripts/voice_rates.json — the loader below reads it
# when reachable. The literals here (and the copies in template/tools/script_lint.py
# and template/tools/story_beats.py) are standalone fallbacks for when the tools
# are copied away from the skill tree; scripts/check_voice_rates.py FAILs on any
# divergence between a copy and the canonical file.
VOICE_WPS = {
    'am_michael': 2.723, 'am_puck': 2.75, 'am_fenrir': 2.60, 'am_onyx': 2.55,
    'af_heart': 2.60, 'af_bella': 2.70, 'af_nicole': 2.55,
    'bm_george': 2.738, 'bm_fable': 2.35, 'bf_emma': 2.40,
}
VOICE_WPS_FAMILY = {'am_': 2.67, 'af_': 2.60, 'bm_': 2.32, 'bf_': 2.40}
VOICE_WPS_UNKNOWN = 2.60
# v7 P3 D3 refit (b2-15 M1 + L1; scripts/calibrate_d3.py, report in
# scripts/d3_calibration_report.md): the model prices the SPOKEN stream.
# WORD_OVERHEAD is the fitted per-spoken-word overhead in (len + overhead);
# REF_W is the pooled mean spoken (len + WORD_OVERHEAD) over the calibration
# corpus (8 projects / 94 sentence groups / 1,137 written words / 1,160 spoken
# words / 2 voices), so VOICE_WPS stays "words/sec for a word of this weight"
# and a sentence's speech seconds = Σ(len + WORD_OVERHEAD) × factor /
# (wps × speed × REF_W), where factor is DIGIT_REGISTER_FACTOR for a sentence
# group containing a digit token, else 1.0 (L1 register term — triggered
# because M1 alone left the digit register at −9.0% speech-weighted residual,
# outside ±7%; final register residuals: digit −0.1%, plain +0.6%).
# LOPO acceptance: every held-out project within ±7% total (worst 4.0%).
# The v5 model this replaces priced WRITTEN tokens at (len + 2.5) / REF_W 7.05
# and over-read the digit-free Finn script by +21.1% total (+29.0% on speech).
WORD_OVERHEAD = 0.9
DIGIT_REGISTER_FACTOR = 1.15
REF_W = 5.466
# M2 corpus stats (fallback copy of voice_rates.json "voice_corpus"; the
# canonical file wins when reachable). measured = >=5 projects / >=800 words
# / >=2 registers (b2-15 M2 bar).
VOICE_CORPUS = {
    'am_michael': {'projects': 5, 'words': 691, 'spoken_words': 697, 'sentences': 59, 'registers': 1, 'measured': False},
    'bm_george': {'projects': 3, 'words': 446, 'spoken_words': 463, 'sentences': 35, 'registers': 2, 'measured': False},
}


def _canonical_rates():
    """scripts/voice_rates.json, when reachable from this file (skill tree or
    $TALL_TALE_SKILL/$SKILL root); None when running as a standalone copy."""
    here = Path(__file__).resolve()
    cands = []
    env = os.environ.get('TALL_TALE_SKILL') or os.environ.get('SKILL')
    if env:
        cands.append(Path(env) / 'scripts' / 'voice_rates.json')
    cands.append(here.parent / 'voice_rates.json')
    try:
        cands.append(here.parents[2] / 'scripts' / 'voice_rates.json')
    except IndexError:
        pass
    for c in cands:
        try:
            if c.is_file():
                return json.loads(c.read_text())
        except Exception:
            continue
    return None


_RATES = _canonical_rates()
if _RATES:
    VOICE_WPS = {k: float(v) for k, v in _RATES['voice_wps'].items()}
    VOICE_WPS_FAMILY = {k: float(v) for k, v in _RATES['voice_wps_family'].items()}
    VOICE_WPS_UNKNOWN = float(_RATES['voice_wps_unknown'])
    REF_W = float(_RATES['ref_w'])
    if 'word_overhead' in _RATES: WORD_OVERHEAD = float(_RATES['word_overhead'])
    if 'digit_register_factor' in _RATES: DIGIT_REGISTER_FACTOR = float(_RATES['digit_register_factor'])
    if isinstance(_RATES.get('voice_corpus'), dict): VOICE_CORPUS = _RATES['voice_corpus']


def voice_wps(voice):
    if voice in VOICE_WPS: return VOICE_WPS[voice]
    return VOICE_WPS_FAMILY.get((voice or '')[:3], VOICE_WPS_UNKNOWN)


def voice_grade(voice):
    """M2 grade for print: (band_fraction, label). A voice is "measured" only
    at >=5 projects / >=800 words / >=2 registers in the calibration corpus;
    corpus voices below the bar and voices with no takes at all both print
    as ESTIMATES, with wider bands than a measured voice's ±5%."""
    st = VOICE_CORPUS.get(voice)
    if st and st.get('measured'):
        return 0.05, (f"voice {voice}: MEASURED (M2 bar met: {st['projects']} projects / "
                      f"{st['words']} words / {st['registers']} registers) — band ±5%")
    if st:
        return 0.10, (f"voice {voice}: ESTIMATE grade — below the M2 measured bar "
                      f"({st['projects']} projects / {st['words']} words / {st['registers']} "
                      f"registers; bar is >=5 / >=800 / >=2) — band ±10%")
    return 0.15, (f"voice {voice}: ESTIMATE grade — no calibration-corpus takes for this "
                  f"voice (family rate) — band ±15%")


# --- spoken-form expansion: SAME routine as template/tools/script_lint.py and
# --- template/tools/chunk_caps.py (shared rules, standalone tools). The refit
# --- prices the spoken stream: digit tokens become number words BEFORE weighing.
UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
         'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
         'seventeen', 'eighteen', 'nineteen']
TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
NUMBER_WORDS = set(UNITS) | set(TENS) | {'hundred', 'thousand', 'million', 'billion',
                                         'twice', 'double'}

def number_to_words(n):
    """Spoken-word form of a numeric string (same as script_lint.py)."""
    if '.' in n:
        ip, fp = n.split('.', 1)
        return number_to_words(ip) + ['point'] + [UNITS[int(d)] for d in fp if d.isdigit()]
    v = int(n)
    if v < 20:
        return [UNITS[v]]
    if v < 100:
        t, u = divmod(v, 10)
        return [TENS[t - 2]] + ([UNITS[u]] if u else [])
    if v < 1000:
        h, r = divmod(v, 100)
        return [UNITS[h], 'hundred'] + (number_to_words(str(r)) if r else [])
    if 1100 <= v <= 1999 or 2000 <= v <= 2099:
        hi, lo = divmod(v, 100)
        out = number_to_words(str(hi))
        if lo:
            out += number_to_words(str(lo))
        elif v < 2000:
            out += ['hundred']
        return out
    if v < 10000:
        th, r = divmod(v, 1000)
        return number_to_words(str(th)) + ['thousand'] + (number_to_words(str(r)) if r else [])
    return [str(v)]

def spoken_stream(text):
    """Word stream with digits expanded to spoken words (same as script_lint.py)."""
    out = []
    for tok in text.split():
        t = tok.lower().strip('.,!?;:"()[]…')
        if not t:
            continue
        if re.fullmatch(r'\d+(\.\d+)?', t):
            out += number_to_words(t)
        elif '-' in t:
            parts = t.split('-')
            if all(p in NUMBER_WORDS or p.isdigit() for p in parts):
                for p in parts:
                    out += number_to_words(p) if p.isdigit() else [p]
            else:
                out.append(re.sub(r"[^a-z0-9']", '', t))
        else:
            out.append(re.sub(r"[^a-z0-9']", '', t))
    return [w for w in out if w]

def token_spoken_weight(tok):
    """(len + WORD_OVERHEAD) summed over the spoken words of ONE written token
    (a digit token weighs as its whole number phrase; an unspoken token such
    as a standalone em dash weighs 0)."""
    return sum(len(w) + WORD_OVERHEAD for w in spoken_stream(tok))

def sentence_digit_flags(S):
    """Per line index: True when the line's sentence group (voice.py grouping)
    contains a digit token — the L1 register term applies to the whole group."""
    flags = [False] * len(S['lines'])
    group = []
    def flush():
        has = any(any(ch.isdigit() for ch in tok)
                  for i in group for tok in S['lines'][i]['text'].split())
        for i in group: flags[i] = has
    for i, ln in enumerate(S['lines']):
        group.append(i)
        if re.search(r'[.?!]["\')]*$', ln['text'].strip()) or ln.get('break') \
                or i == len(S['lines']) - 1:
            flush(); group = []
    return flags


ap = argparse.ArgumentParser()
ap.add_argument('project', nargs='?')
ap.add_argument('--wps', type=float, default=None, help='speaking rate in words per second at speed 1.0 (default: per-voice table; am_michael and bm_george are corpus-fitted, the rest are family estimates, and NO voice yet meets the M2 measured bar — see the grade line this tool prints)')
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
    band, grade = voice_grade(voice)
    mid = round(a.plan * wps * speed)
    lo, hi = int(mid * (1 - band) + 0.5), int(mid * (1 + band) + 0.5)
    print(f'{a.plan:g} s in {voice} @{speed:g} ≈ {lo}–{hi} words (midpoint {mid}), ≈ {int(a.plan / 3)}–{math.ceil(a.plan / 2.5)} lines at 2.5–3 s per line')
    print(grade)
    sys.exit(0)

if not a.project: ap.error('project folder missing (or use --plan SECONDS)')
P = Path(a.project)
S = json.loads((P / 'script.json').read_text())
speed = float(S.get('speed', 1.0))
t = float(S.get('lead', 0.4))
lines, words = [], []
digit_flags = sentence_digit_flags(S)
for i, ln in enumerate(S['lines']):
    toks = ln['text'].split()
    weights = [token_spoken_weight(w) for w in toks]   # SPOKEN-form weights (M1): digit tokens weigh as their number phrase
    factor = DIGIT_REGISTER_FACTOR if digit_flags[i] else 1.0   # L1 register term, sentence-group level
    base = sum(weights) * factor / (wps * speed * REF_W)       # seconds of speech for this line (weight-priced; see REF_W)
    unit = base / sum(weights) if sum(weights) else 0.0
    start = t
    for w, wt in zip(toks, weights):
        d = wt * unit
        # M4 provenance: estimate-grade words are a length-spread with no voice
        # take behind them — tagged 'fallback' (words.py's tags: heard /
        # interpolated / fallback; consumers ignore the tag until a gate wants it).
        words.append({'w': w, 'line': i, 's': round(t, 3), 'e': round(t + d * 0.92, 3), 'src': 'fallback'})
        t += d
        # NO per-punctuation pause charges: the VOICE_WPS rate is measured on
        # finished sentence audio, which already contains the comma / stop
        # pauses — charging them again was the pre-v5 systematic over-read.
    lines.append({'i': i, 'text': ln['text'], 'start': round(start, 3), 'end': round(t, 3)})
    # a08 #5 / a09 R4: charge gap per-SENTENCE, matching voice.py — only a line
    # that closes a sentence (terminal .?! , "break": true, or the last line)
    # is followed by a gap, and the gap value comes from that closing line.
    if re.search(r'[.?!]["\')]*$', ln['text'].strip()) or ln.get('break') or i == len(S['lines']) - 1:
        t += float(ln.get('gap', S.get('gap', 0.30)))
dur = lines[-1]['end'] + float(S.get('outro', 0.9))
(P / 'data').mkdir(exist_ok=True)
(P / 'data/lines.json').write_text(json.dumps({'duration': round(dur, 3), 'estimated': True, 'lines': lines}, indent=1))
# words.json stays a BARE LIST on purpose: template/src/core/timing.ts types it
# as an array ([{w, line, s, e}]) — wrapping it in an object to carry a flag
# would break every project's render. The pair's provenance flag therefore
# lives in lines.json (written atomically with words.json here, exactly as
# voice.py + words.py write the measured pair), and script_lint honours the
# flag for the pair (v7 P0 D3-contract S2): estimate-grade data is judged in
# script mode and never claimed as an "actual". script_lint ALSO honours an
# "estimated" flag on an object-form words.json, should a future writer emit one.
(P / 'data/words.json').write_text(json.dumps(words, indent=1))
print(f'estimated timing: {len(lines)} lines, {len(words)} words, {dur:.2f} s → data/lines.json, data/words.json')
print(f'word provenance: aligned 0, interpolated 0, clamped 0, fallback {len(words)} (estimate-grade spread — no voice take; M4 tags in data/words.json)')
band, grade = voice_grade(voice)
print(grade)
print(f'Predicted: {dur:.1f} s (estimate band ±{band * 100:.0f}%: {dur * (1 - band):.1f}–{dur * (1 + band):.1f} s)')
# Advisory lines only (v5, p1-D3 §4.2): estimate is a preview tool — no exit-code change, ever.
target = a.target if a.target is not None else S.get('target')
if target is not None:
    diff = dur - float(target)
    print(f'target: {float(target):g} s → estimate is {diff:+.1f} s {"OVER" if diff >= 0 else "UNDER"} (tolerance ±{0.1 * float(target):.1f} s)')
elif dur < 40 or dur > 60:
    print(f'⚠ estimated {dur:.1f} s is outside the 40–60 s band')
if float(S.get('lead', 0.4)) > 0.5:
    print(f"⚠ lead {float(S.get('lead', 0.4)):g} s: first word must start ≤ 0.5 s in (hook rule)")
