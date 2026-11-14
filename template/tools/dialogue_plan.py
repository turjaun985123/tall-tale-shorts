"""Dialogue plan: words.json + a speaker map -> a plan JSON that shots.ts consumes.

  python3 tools/dialogue_plan.py data/words.json dialogue.json [-o data/dialogue-plan.json]
                                 [--min-gap 0.45] [--punct-gap 0.3] [--phrase-gap 0.35]

dialogue.json maps script lines to speakers (index = the words' `line` id):

  { "lines": [ { "speaker": "finn", "text": "…" }, { "speaker": "wren" } ] }
  (a bare list of the same objects also works; "who" is accepted for "speaker";
   "text" is optional and, when present, is echoed into the plan BYTE-EXACT)

The plan carries, per word: its speaker and its viseme SEED segments (the
letter-class analysis in core/dialogue.ts, mirrored here table-for-table);
per line: emphasis picks (global word indices — exactly what
dialogue.emphasisTrack consumes), phrase ends, and the speaker; plus breath
events in the gaps (attributed to whoever speaks NEXT) and SFX cue
suggestions at line ends / breaths, in mix.py's Cue shape {t, type, gain}.

═══════════════════════════════════════════════════════════════════════════
THE HONEST-APPROXIMATION STATEMENT (P0 F6 — SKILL.md carries this verbatim):

  words.json carries WORD timings only — no phonemes, no audio energy.
  Everything in this module is an APPROXIMATION layered on word spans:
  mouth openness is shaped by viseme CLASSES guessed from a word's letters
  (vowels open, b/p/m close, s/f narrow), never by measured phonetics.
  It reads as speech rhythm at cartoon scale. It is NOT phonetic truth,
  and no tool in the skill may claim otherwise. Dialogue TEXT is never
  altered by this module or by dialogue_plan.py — letters are read from a
  normalised COPY for classification; the original strings pass through
  untouched.
═══════════════════════════════════════════════════════════════════════════

Text discipline: word strings and dialogue texts are copied, never edited,
re-cased or re-punctuated. A dialogue line whose text disagrees (after
normalisation) with its words is a WARNING (the plan is still written —
words.json is the timing truth); a line-count mismatch, a missing speaker
or a line with no words is a hard error (exit 2, words.py's convention).
"""
import argparse, json, re, sys

APPROXIMATION = (
    "words.json carries WORD timings only — no phonemes, no audio energy. "
    "Viseme classes here are GUESSED from each word's letters (vowels open, "
    "b/p/m close, s/f narrow) layered on word spans: an approximation that "
    "reads as speech rhythm at cartoon scale, NOT phonetic truth. Dialogue "
    "text is never altered by this tool."
)

# ── the letter-class analyser — dialogue.ts analyzeWord, mirrored ──────────
# Parity is pinned by a shared fixture (tests/24): any table change must
# land in BOTH files or the parity test fails.
VOWEL_OPEN = {'a': 1.0, 'o': 0.85, 'u': 0.68, 'e': 0.62, 'i': 0.5}
NARROW_OPEN = 0.3
CARRY_OPEN = 0.34
DIGRAPHS = {
    'ou': ([0.95, 0.68], 'glide', 1.7), 'ow': ([0.95, 0.68], 'glide', 1.7),
    'ai': ([1.0, 0.5], 'glide', 1.7), 'ay': ([1.0, 0.5], 'glide', 1.7),
    'au': ([1.0, 0.85], 'glide', 1.7), 'aw': ([1.0, 0.85], 'glide', 1.7),
    'oi': ([0.85, 0.5], 'glide', 1.7), 'oy': ([0.85, 0.5], 'glide', 1.7),
    'oo': ([0.68], 'open', 1.6), 'ee': ([0.5], 'open', 1.6), 'ea': ([0.62], 'open', 1.6),
    'sh': ([0.28], 'narrow', 1.0), 'ch': ([0.28], 'narrow', 1.0), 'th': ([0.28], 'narrow', 1.0),
}


def _letter_unit(ch, idx):
    if ch in VOWEL_OPEN: return ([VOWEL_OPEN[ch]], 'open', 1.6)
    if ch in 'bpm': return ([0], 'close', 0.7)
    if ch in 'szfv': return ([NARROW_OPEN], 'narrow', 1.0)
    if ch == 'j': return ([0.35], 'narrow', 1.0)
    if ch == 'y': return ([0.55], 'open', 1.3) if idx > 0 else ([CARRY_OPEN], 'carry', 1.0)
    if ch == 'w': return ([0.55], 'carry', 0.9)
    if ch == 'r': return ([0.42], 'carry', 1.0)
    if ch == 'l': return ([0.4], 'carry', 1.0)
    return ([CARRY_OPEN], 'carry', 1.0)


def classify_word(w):
    """viseme-class segments [{f0, f1, cls, open}] for a word's letters —
    dialogue.ts analyzeWord's twin. [] when the word has no a-z letters.
    The input string is never modified; a normalised copy is classified."""
    letters = re.sub(r'[^a-z]', '', w.lower())
    if not letters: return []
    units, i = [], 0
    while i < len(letters):
        two = letters[i:i + 2]
        if len(two) == 2 and two in DIGRAPHS:
            units.append(DIGRAPHS[two]); i += 2; continue
        units.append(_letter_unit(letters[i], i)); i += 1
    total = sum(u[2] for u in units) or 1
    segs, f = [], 0.0
    for opens, cls, weight in units:
        each = (weight / total) / len(opens)
        for o in opens:
            segs.append({'f0': round(f, 4), 'f1': round(f + each, 4), 'cls': cls, 'open': o})
            f += each
    if segs: segs[-1]['f1'] = 1
    return segs


# ── phrases + breaths — dialogue.ts phraseEnds / pauseBeats, mirrored ──────
def phrase_ends(words, gap=0.35):
    out = []
    for i, w in enumerate(words):
        n = words[i + 1] if i + 1 < len(words) else None
        if n is None or n['s'] - w['e'] >= gap or ('line' in n and 'line' in w and n['line'] != w['line']):
            out.append(i)
    return out


PUNCT_END = re.compile(r'[,.?!…]$')


def breath_events(words, min_gap=0.45, punct_gap=0.3):
    """(gap rule identical to dialogue.ts pauseBeats; speaker attribution —
    the breather is whoever speaks NEXT — is added by build_plan.)"""
    out = []

    def mk(gap_start, gap_end, after):
        g = gap_end - gap_start
        t = gap_start + min(0.12, g * 0.25)
        dur = gap_end - t - 0.05
        if dur >= 0.08:
            out.append({'t': round(t, 3), 'dur': round(dur, 3), 'gapStart': gap_start,
                        'gapEnd': gap_end, 'after': after, 'kind': 'breath'})

    if words and words[0]['s'] >= min_gap: mk(0, words[0]['s'], -1)
    for i in range(len(words) - 1):
        gap = words[i + 1]['s'] - words[i]['e']
        need = punct_gap if PUNCT_END.search(words[i]['w'].strip()) else min_gap
        if gap >= need: mk(words[i]['e'], words[i + 1]['s'], i)
    out.sort(key=lambda b: b['t'])
    return out


# ── emphasis picks — a deterministic heuristic, stated as one ──────────────
STOPWORDS = set('the a an and or but of to in on at it its is was were are be been he she they we you i that this with for as by from had has have not no so just'.split())


def emphasis_picks(line_words):
    """up to 2 word indices (into line_words): the punctuation peak (a word
    ending ! or ? — the LAST such) and the longest content word (letters
    >= 3, not a stopword; ties -> earliest). Returned in word order."""
    picks = set()
    punct = [k for k, w in enumerate(line_words) if w['w'].rstrip().endswith(('!', '?'))]
    if punct: picks.add(punct[-1])
    best, best_len = None, 2
    for k, w in enumerate(line_words):
        letters = re.sub(r'[^a-z]', '', w['w'].lower())
        if len(letters) > best_len and letters not in STOPWORDS:
            best, best_len = k, len(letters)
    if best is not None: picks.add(best)
    return sorted(picks)


def _norm_text(t):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9]+', ' ', t.lower())).strip()


def build_plan(words, dialogue, min_gap=0.45, punct_gap=0.3, phrase_gap=0.35):
    """words: words.json list [{w, line, s, e}]; dialogue: the parsed
    dialogue script (dict with 'lines' or a bare list). Returns the plan
    dict. Raises ValueError on hard mismatches (the CLI turns that into
    exit 2); text disagreements come back in plan['warnings']."""
    lines_in = dialogue.get('lines') if isinstance(dialogue, dict) else dialogue
    if not isinstance(lines_in, list):
        raise ValueError('dialogue script: expected {"lines": [...]} or a bare list')
    if any('line' not in w for w in words):
        raise ValueError('words.json: every word needs a "line" id')
    line_ids = sorted({w['line'] for w in words})
    if line_ids != list(range(len(lines_in))):
        raise ValueError(f'line mismatch: words carry lines {line_ids} but the dialogue script has {len(lines_in)} lines')

    by_line = {lid: [] for lid in line_ids}
    for gi, w in enumerate(words): by_line[w['line']].append(gi)

    warnings, speakers, plan_lines, plan_words = [], [], [], []
    emphasis_all, cue_suggestions = [], []
    speaker_of = {}  # global word index -> speaker (robust to any word order)
    for lid in line_ids:
        entry = lines_in[lid]
        speaker = entry.get('speaker') or entry.get('who')
        if not speaker:
            raise ValueError(f'dialogue line {lid}: no "speaker"')
        if speaker not in speakers: speakers.append(speaker)
        idxs = by_line[lid]
        if not idxs:
            raise ValueError(f'dialogue line {lid} ({speaker}): no words in words.json')
        lws = [words[gi] for gi in idxs]
        text = entry.get('text')
        if text is None:
            text = ' '.join(w['w'] for w in lws)
        elif _norm_text(text) != _norm_text(' '.join(w['w'] for w in lws)):
            warnings.append(f'line {lid}: dialogue text disagrees with words.json (plan kept the dialogue text verbatim; words.json is the timing truth)')
        picks = [idxs[k] for k in emphasis_picks(lws)]
        for gi in picks:
            emphasis_all.append({'word': gi, 't': words[gi]['s'], 'line': lid, 'speaker': speaker})
        ends = [idxs[k] for k in phrase_ends(lws, phrase_gap)]
        plan_lines.append({
            'line': lid, 'speaker': speaker, 'text': text,
            's': lws[0]['s'], 'e': lws[-1]['e'], 'words': idxs,
            'emphasis': picks, 'phraseEnds': ends,
        })
        for gi in idxs:
            w = words[gi]
            speaker_of[gi] = speaker
            plan_words.append({'i': gi, 'w': w['w'], 'line': lid, 'speaker': speaker,
                               's': w['s'], 'e': w['e'], 'visemes': classify_word(w['w'])})
        last = lws[-1]['w'].rstrip()
        if last.endswith('!'):
            cue_suggestions.append({'t': round(lws[-1]['e'] + 0.03, 3), 'type': 'pop', 'gain': 0.35,
                                    'why': f'exclamation at end of line {lid} ({speaker})', 'line': lid})

    breaths = []
    for b in breath_events(words, min_gap, punct_gap):
        nxt = words[b['after'] + 1] if b['after'] + 1 < len(words) else None
        # the breather is whoever speaks NEXT
        if b['after'] + 1 < len(words):
            sp = speaker_of[b['after'] + 1]
        elif speaker_of:
            sp = speaker_of[max(speaker_of)]
        else:
            sp = None
        breaths.append({**b, 'speaker': sp})
        if b['dur'] >= 0.25:
            cue_suggestions.append({'t': b['t'], 'type': 'inhale', 'gain': 0.5,
                                    'why': f'breath before {sp} speaks', 'line': nxt['line'] if nxt else None})
    cue_suggestions.sort(key=lambda c: c['t'])

    return {
        'version': 1, 'tool': 'dialogue_plan.py', 'approximation': APPROXIMATION,
        'duration': words[-1]['e'] if words else 0,
        'speakers': speakers, 'lines': plan_lines, 'words': plan_words,
        'emphasis': emphasis_all, 'breaths': breaths,
        'cueSuggestions': cue_suggestions, 'warnings': warnings,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description='words.json + dialogue script -> dialogue plan JSON')
    ap.add_argument('words', help='path to data/words.json')
    ap.add_argument('dialogue', help='path to the dialogue script JSON (lines -> speakers)')
    ap.add_argument('-o', '--out', help='plan output path (default: stdout)')
    ap.add_argument('--min-gap', type=float, default=0.45)
    ap.add_argument('--punct-gap', type=float, default=0.3)
    ap.add_argument('--phrase-gap', type=float, default=0.35)
    a = ap.parse_args(argv)
    try:
        words = json.loads(open(a.words, encoding='utf-8').read())
        dialogue = json.loads(open(a.dialogue, encoding='utf-8').read())
        plan = build_plan(words, dialogue, a.min_gap, a.punct_gap, a.phrase_gap)
    except (OSError, ValueError, KeyError, TypeError) as ex:
        print(f'dialogue_plan.py: {ex}', file=sys.stderr)
        return 2
    for wmsg in plan['warnings']:
        print(f'dialogue_plan.py: WARNING {wmsg}', file=sys.stderr)
    blob = json.dumps(plan, ensure_ascii=False, indent=1)
    if a.out:
        with open(a.out, 'w', encoding='utf-8') as fh:
            fh.write(blob + '\n')
    else:
        print(blob)
    print(f"dialogue plan: {len(plan['words'])} words · {len(plan['lines'])} lines · "
          f"{len(plan['emphasis'])} emphasis · {len(plan['breaths'])} breaths · "
          f"{len(plan['cueSuggestions'])} cue suggestions", file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main())
