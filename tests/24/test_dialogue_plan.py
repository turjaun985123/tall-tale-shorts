# V6 Agent 24 — dialogue_plan.py tests (plain python3, no pytest, no captures).
#
# Run:  python3 tests/24/test_dialogue_plan.py   (from the skill root)
#
# Expectations are hand-computed from the shared fixture (fixture_words.json /
# fixture_dialogue.json — the SAME files dialogue.test.mjs reads):
#   gaps: .04 .04 .50 .08 | .60 .05 .05 .40 -> phrase ends [2,4,7,8];
#   breaths: leading (t .12, dur .83, -> ash), after 2 (1.92, .33, ash),
#            after 4 (3.52, .43, wren), after 7 (5.55, .25, wren — the comma
#            on "softly," earns it via the 0.3 punct gap);
#   emphasis: line 0 -> [3, 4] (longest content word "sassafras" + the
#            exclamation carrier "song!"), line 1 -> [6] ("whispered");
#   cues: inhale at each breath (all dur >= .25) + pop at line 0's end (3.43).
# The classifier expectations below are dialogue.ts analyzeWord's hand values
# — the parity contract: both implementations must produce them.
import importlib.util, json, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).parent
TOOL = HERE.parent.parent / 'template/tools/dialogue_plan.py'
spec = importlib.util.spec_from_file_location('dialogue_plan', TOOL)
dp = importlib.util.module_from_spec(spec); spec.loader.exec_module(dp)

WORDS = json.loads((HERE / 'fixture_words.json').read_text())
DIALOGUE = json.loads((HERE / 'fixture_dialogue.json').read_text())

passed = failed = 0
def ok(cond, msg):
    global passed, failed
    if cond: passed += 1
    else: failed += 1; print('  FAIL', msg)
def eq(a, b, msg): ok(a == b, f'{msg} — got {a!r}, want {b!r}')
def near(a, b, eps, msg): ok(isinstance(a, (int, float)) and abs(a - b) <= eps, f'{msg} — got {a!r}, want {b} ±{eps}')
def seg_eq(segs, want, msg):
    eq(len(segs), len(want), f'{msg}: segment count')
    for i, (f0, f1, cls, o) in enumerate(want):
        if i >= len(segs): return
        near(segs[i]['f0'], f0, 1e-3, f'{msg}: seg{i} f0')
        near(segs[i]['f1'], f1, 1e-3, f'{msg}: seg{i} f1')
        eq(segs[i]['cls'], cls, f'{msg}: seg{i} cls')
        near(segs[i]['open'], o, 1e-9, f'{msg}: seg{i} open')

# ── 1 · classifier parity with dialogue.ts analyzeWord (hand values) ──────
seg_eq(dp.classify_word('pop'), [(0, 0.2333, 'close', 0), (0.2333, 0.7667, 'open', 0.85), (0.7667, 1, 'close', 0)], 'pop')
seg_eq(dp.classify_word('awe'), [(0, 0.2576, 'glide', 1.0), (0.2576, 0.5152, 'glide', 0.85), (0.5152, 1, 'open', 0.62)], 'awe')
seg_eq(dp.classify_word('you'), [(0, 0.3704, 'carry', 0.34), (0.3704, 0.6852, 'glide', 0.95), (0.6852, 1, 'glide', 0.68)], 'you')
seg_eq(dp.classify_word('shout'), [(0, 0.2703, 'narrow', 0.28), (0.2703, 0.5, 'glide', 0.95), (0.5, 0.7297, 'glide', 0.68), (0.7297, 1, 'carry', 0.34)], 'shout')
eq(dp.classify_word('1914'), [], 'digits -> no shape (fallback, not invention)')
eq(dp.classify_word(''), [], 'empty -> no segments')
src = 'PoP!'
dp.classify_word(src)
eq(src, 'PoP!', 'classify_word never modifies its input')

# ── 2 · phrases + breaths mirror the TS rules ──────────────────────────────
eq(dp.phrase_ends(WORDS), [2, 4, 7, 8], 'phrase ends (gap rule + line change + last)')
evs = dp.breath_events(WORDS)
eq(len(evs), 4, 'four breaths')
for i, (after, t, dur) in enumerate([(-1, 0.12, 0.83), (2, 1.92, 0.33), (4, 3.52, 0.43), (7, 5.55, 0.25)]):
    eq(evs[i]['after'], after, f'breath {i} after')
    near(evs[i]['t'], t, 1e-9, f'breath {i} t')
    near(evs[i]['dur'], dur, 1e-9, f'breath {i} dur')

# ── 3 · the plan: speakers, per-word seeds, emphasis, breaths, cues ───────
plan = dp.build_plan(WORDS, DIALOGUE)
eq(plan['speakers'], ['ash', 'wren'], 'speakers in first-appearance order')
eq(plan['warnings'], [], 'the fixture texts agree -> no warnings')
eq(plan['duration'], 6.25, 'plan duration = last word end')
eq(plan['lines'][0]['emphasis'], [3, 4], 'line 0 emphasis: sassafras + song!')
eq(plan['lines'][1]['emphasis'], [6], 'line 1 emphasis: whispered')
eq([(e['word'], e['speaker']) for e in plan['emphasis']], [(3, 'ash'), (4, 'ash'), (6, 'wren')], 'emphasis entries carry global indices + speakers')
near(plan['emphasis'][0]['t'], 2.30, 1e-9, 'emphasis t = the word start (copied, not recomputed)')
eq(plan['lines'][0]['phraseEnds'], [2, 4], 'line 0 phrase ends (line-local view of the global rule)')
eq([w['speaker'] for w in plan['words']], ['ash'] * 5 + ['wren'] * 4, 'per-word speakers')
seg_eq(plan['words'][0]['visemes'], [(0, 0.2333, 'close', 0), (0.2333, 0.7667, 'open', 0.85), (0.7667, 1, 'close', 0)], 'plan seed for "Pop"')
eq(plan['words'][4]['w'], 'song!', 'word strings pass through with punctuation intact')
eq([(b['after'], b['speaker']) for b in plan['breaths']], [(-1, 'ash'), (2, 'ash'), (4, 'wren'), (7, 'wren')], 'breaths attributed to whoever speaks NEXT')
cues = [(c['t'], c['type']) for c in plan['cueSuggestions']]
eq(cues, [(0.12, 'inhale'), (1.92, 'inhale'), (3.43, 'pop'), (3.52, 'inhale'), (5.55, 'inhale')], 'cue suggestions: inhales at breaths + pop on the exclamation, time-sorted')
ok(all(set(c) >= {'t', 'type', 'gain', 'why'} for c in plan['cueSuggestions']), 'cue suggestions carry the mix.py Cue fields + a why')
ok('APPROXIMATION' not in plan['approximation'] and 'NOT phonetic truth' in plan['approximation'], 'the plan carries the honest-approximation statement')

# ── 4 · text preservation: byte-exact, even when the texts disagree ───────
tricky_words = [{'w': 'café', 'line': 0, 's': 0.1, 'e': 0.5}, {'w': "don't", 'line': 0, 's': 0.55, 'e': 0.9}]
tricky_dlg = {'lines': [{'speaker': 'ash', 'text': "café don't — verbatim!"}]}
tp = dp.build_plan(tricky_words, tricky_dlg)
eq(tp['words'][0]['w'], 'café', 'unicode word preserved exactly')
eq(tp['words'][1]['w'], "don't", 'apostrophe word preserved exactly')
eq(tp['lines'][0]['text'], "café don't — verbatim!", 'dialogue text echoed byte-exact even though it disagrees with the words')
eq(len(tp['warnings']), 1, 'the disagreement is a warning, never a silent rewrite')
blob = json.dumps(tp, ensure_ascii=False)
ok('café' in blob and "don't" in blob, 'serialised plan keeps the raw characters (ensure_ascii=False)')

# ── 5 · hard errors (exit-2 class) ─────────────────────────────────────────
def raises(fn, msg):
    try: fn(); ok(False, msg + ' — did not raise')
    except ValueError: ok(True, msg)
raises(lambda: dp.build_plan(WORDS, {'lines': [{'speaker': 'ash', 'text': 'x'}]}), 'line-count mismatch raises')
raises(lambda: dp.build_plan(WORDS, {'lines': [{'text': 'x'}, {'speaker': 'wren'}]}), 'missing speaker raises')
raises(lambda: dp.build_plan([{'w': 'hi', 's': 0, 'e': 1}], {'lines': [{'speaker': 'a'}]}), 'word without a line id raises')

# ── 6 · CLI end-to-end ─────────────────────────────────────────────────────
with tempfile.TemporaryDirectory() as td:
    out = Path(td) / 'plan.json'
    r = subprocess.run([sys.executable, str(TOOL), str(HERE / 'fixture_words.json'), str(HERE / 'fixture_dialogue.json'), '-o', str(out)],
                       capture_output=True, text=True)
    eq(r.returncode, 0, f'CLI exits 0 — stderr: {r.stderr.strip()[:200]}')
    cli_plan = json.loads(out.read_text(encoding='utf-8'))
    eq(cli_plan['words'][3]['w'], 'sassafras', 'CLI plan round-trips the words')
    ok('9 words' in r.stderr and '5 cue suggestions' in r.stderr, 'CLI prints its summary')
    bad = Path(td) / 'bad.json'; bad.write_text('{"lines": [{"text": "no speaker"}, {"speaker": "wren"}]}')
    r2 = subprocess.run([sys.executable, str(TOOL), str(HERE / 'fixture_words.json'), str(bad)], capture_output=True, text=True)
    eq(r2.returncode, 2, 'CLI exits 2 on a speaker-less dialogue script')
    ok('no "speaker"' in r2.stderr, 'CLI names the problem')

print(f'test_dialogue_plan: {passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
