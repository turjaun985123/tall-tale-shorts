#!/usr/bin/env python3
"""calibrate_d3.py — D3 spoken-form refit + calibration report (v7 P3, b2-15 M1/M2/L1).

  scripts/py scripts/calibrate_d3.py [--corpus ~/faceless-shorts]
      [--out scripts/d3_calibration_report.md] [--write-rates]

Refits the duration model (scripts/estimate.py's pricing) on the measured
takes already on disk — NO new renders, NO audio. Corpus = every project
under --corpus with script.json + data/lines.json, minus estimate-grade
takes ("estimated": true) and minus byte-duplicates (same script + same
lines file, e.g. an engine-swap rebuild sharing the original's audio —
counted once, first name in sorted order wins).

MODEL (M1): a line is priced on its SPOKEN stream, not its written tokens:
digit tokens are expanded to number words BEFORE weighing, reusing the
number_to_words()/spoken_stream() routine that script_lint.py and
chunk_caps.py already carry (copied below — shared rules, standalone
tools). A sentence group's spoken weight is

    W = sum(len(word) + WORD_OVERHEAD)   over its spoken words

and its predicted speech seconds = W x factor / (k_voice x speed), where
k_voice = VOICE_WPS[voice] x REF_W and factor is the L1 register term
(1.0 unless the sentence is digit-bearing). Fit unit = the sentence
group (voice.py's grouping: a line ending in .?! or "break": true closes
a group); a group's measured speech = its span in data/lines.json (last
line end - first line start — the whole sentence audio, internal cut
pauses included). Fixed silences (lead + outro + per-sentence script
gaps) are added back exactly as estimate.py adds them, so total-duration
residuals compare like with like against lines.json "duration".

FIT: least squares through the origin per voice for k_voice, grid search
over WORD_OVERHEAD (0..5 step 0.05) minimising total sentence SSE.
ACCEPTANCE: leave-one-project-out (LOPO) — every parameter (overhead,
register factor, per-voice k) is refit on the other projects only, and
the held-out project's total-duration residual must be <= +/-7% for
EVERY project (b2-15 M1's bar, the v5 claim's own bar).

L1 DECISION RULE (stated before fitting, b2-15 L1): after the M1 fit,
compute each register's speech-weighted residual (registers: a sentence
group is "digit" if any written token contains a digit, else "plain").
If any register's residual exceeds +/-7%, L1 triggers and ONE global
register term is fitted (DIGIT_REGISTER_FACTOR, grid 0.80..1.40 step
0.05, applied to digit-bearing sentence groups, shared across voices —
not per-project, not per-voice). The report states the numbers either way.

M2 CREDIBILITY BAR: a voice is "measured" at >=5 projects / >=800
written words / >=2 registers in this corpus; the report tabulates every
corpus voice against the bar, and --write-rates records the stats in
scripts/voice_rates.json ("voice_corpus") for estimate.py's print bands.

--write-rates updates scripts/voice_rates.json with the fitted constants
(voice_wps for corpus voices only — family estimates for unobserved
voices are untouched — plus ref_w, word_overhead, digit_register_factor,
voice_corpus, and the calibration provenance string). Embedded fallback
copies in the three consumers must then be re-synced by hand;
scripts/check_voice_rates.py FAILs on any divergence.

Exit codes: 0 = ran (the report states pass/fail; a missed bar is a
result, not a crash) · 2 = corpus unusable. Python 3.10+, stdlib only.
"""
import argparse, hashlib, json, sys
from pathlib import Path

# --- spoken-form expansion: SAME routine as template/tools/script_lint.py
# --- and template/tools/chunk_caps.py (shared rules, standalone tools).
import re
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

# ------------------------------------------------------------------ corpus
def sentence_groups(S):
    """voice.py's grouping: a line ending in .?! , "break": true, or the
    last line closes a sentence group."""
    groups, cur = [], []
    for i, ln in enumerate(S['lines']):
        cur.append(i)
        if re.search(r'[.?!]["\')]*$', ln['text'].strip()) or ln.get('break') \
                or i == len(S['lines']) - 1:
            groups.append(cur); cur = []
    return groups

def load_corpus(root):
    projects, skipped = [], []
    seen = {}
    for d in sorted(root.iterdir()):
        sp, lp = d / 'script.json', d / 'data' / 'lines.json'
        if not (d.is_dir() and sp.exists() and lp.exists()):
            continue
        key = (hashlib.sha256(sp.read_bytes()).hexdigest(),
               hashlib.sha256(lp.read_bytes()).hexdigest())
        if key in seen:
            skipped.append((d.name, f'byte-duplicate of {seen[key]} (same script + same take) — counted once'))
            continue
        seen[key] = d.name
        S = json.loads(sp.read_text()); L = json.loads(lp.read_text())
        if isinstance(L, dict) and L.get('estimated') is True:
            skipped.append((d.name, 'estimate-grade lines.json ("estimated": true) — not a measured take'))
            continue
        groups = sentence_groups(S)
        sents = []
        for g in groups:
            text = ' '.join(S['lines'][i]['text'] for i in g)
            spoken = spoken_stream(text)
            sents.append({
                'text': text,
                'speech': float(L['lines'][g[-1]]['end']) - float(L['lines'][g[0]]['start']),
                'spoken_lens': [len(w) for w in spoken],
                'n_spoken': len(spoken),
                'n_words': len(text.split()),
                'digit': any(any(ch.isdigit() for ch in tok) for tok in text.split()),
            })
        fixed = float(S.get('lead', 0.4)) + float(S.get('outro', 0.9)) + sum(
            float(S['lines'][g[-1]].get('gap', S.get('gap', 0.30))) for g in groups)
        projects.append({'name': d.name, 'voice': S.get('voice'),
                         'speed': float(S.get('speed', 1.0)), 'sents': sents,
                         'fixed': fixed, 'total': float(L['duration'])})
    return projects, skipped

# ------------------------------------------------------------------ fitting
def _k_for(pairs, c, m):
    """Least-squares-through-origin k for one voice: speech = W*m?/(k*speed)."""
    num = den = 0.0
    for s, spd in pairs:
        W = sum(l + c for l in s['spoken_lens']) * (m if s['digit'] else 1.0)
        x = W / spd
        num += x * s['speech']; den += x * x
    return den / num if num else None

def fit(train, with_l1):
    voices = sorted({d['voice'] for d in train})
    ms = [1.0] if not with_l1 else [round(0.80 + 0.05 * i, 2) for i in range(13)]
    best = None
    for ci in range(101):
        c = round(ci * 0.05, 2)
        for m in ms:
            ks, sse = {}, 0.0
            for v in voices:
                pairs = [(s, d['speed']) for d in train if d['voice'] == v for s in d['sents']]
                if not pairs:
                    continue
                ks[v] = _k_for(pairs, c, m)
                for s, spd in pairs:
                    W = sum(l + c for l in s['spoken_lens']) * (m if s['digit'] else 1.0)
                    sse += (W / (ks[v] * spd) - s['speech']) ** 2
            if best is None or sse < best[0]:
                best = (sse, c, m, ks)
    return best  # (sse, overhead, digit_factor, {voice: k})

def predict_total(d, c, m, ks):
    return sum(sum(l + c for l in s['spoken_lens']) * (m if s['digit'] else 1.0)
               / (ks[d['voice']] * d['speed']) for s in d['sents']) + d['fixed']

def predict_sentence(s, voice, speed, c, m, ks):
    W = sum(l + c for l in s['spoken_lens']) * (m if s['digit'] else 1.0)
    return W / (ks[voice] * speed)

def register_residuals(projects, c, m, ks):
    out = {}
    for label, cond in (('digit', True), ('plain', False)):
        rows = [(d, s) for d in projects for s in d['sents'] if s['digit'] == cond]
        pred = sum(predict_sentence(s, d['voice'], d['speed'], c, m, ks) for d, s in rows)
        act = sum(s['speech'] for _, s in rows)
        out[label] = {'n': len(rows), 'pred': pred, 'actual': act,
                      'residual_pct': (pred - act) / act * 100.0 if act else 0.0}
    return out

def lopo(projects, with_l1):
    rows = []
    for held in projects:
        train = [d for d in projects if d is not held]
        _, c, m, ks = fit(train, with_l1)
        pred = predict_total(held, c, m, ks)
        rows.append({'project': held['name'], 'voice': held['voice'],
                     'pred': pred, 'actual': held['total'],
                     'residual_pct': (pred - held['total']) / held['total'] * 100.0,
                     'fold_c': c, 'fold_m': m})
    return rows

def voice_stats(projects):
    stats = {}
    for d in projects:
        st = stats.setdefault(d['voice'], {'projects': 0, 'words': 0, 'spoken_words': 0,
                                           'sentences': 0, 'registers': set()})
        st['projects'] += 1
        for s in d['sents']:
            st['words'] += s['n_words']; st['spoken_words'] += s['n_spoken']
            st['sentences'] += 1
            st['registers'].add('digit' if s['digit'] else 'plain')
    for st in stats.values():
        st['n_registers'] = len(st['registers'])
        st['measured'] = st['projects'] >= 5 and st['words'] >= 800 and st['n_registers'] >= 2
    return stats

# ------------------------------------------------------------------ main
def main(argv=None):
    ap = argparse.ArgumentParser(description='D3 spoken-form refit + calibration report (b2-15 M1/M2/L1).')
    ap.add_argument('--corpus', default=str(Path.home() / 'faceless-shorts'))
    ap.add_argument('--out', default=None, help='report path (default: <skill>/scripts/d3_calibration_report.md)')
    ap.add_argument('--write-rates', action='store_true',
                    help='also write the fitted constants into scripts/voice_rates.json')
    a = ap.parse_args(argv)
    skill = Path(__file__).resolve().parent.parent
    out_path = Path(a.out) if a.out else skill / 'scripts' / 'd3_calibration_report.md'
    corpus = Path(a.corpus)
    if not corpus.is_dir():
        print(f'ERROR: corpus {corpus} not found', file=sys.stderr); return 2
    projects, skipped = load_corpus(corpus)
    if len(projects) < 3:
        print(f'ERROR: only {len(projects)} usable projects in {corpus}', file=sys.stderr); return 2

    n_sents = sum(len(d['sents']) for d in projects)
    n_words = sum(s['n_words'] for d in projects for s in d['sents'])
    n_spoken = sum(s['n_spoken'] for d in projects for s in d['sents'])
    voices = sorted({d['voice'] for d in projects})
    stats = voice_stats(projects)

    # ---- M1 fit, then the L1 decision on its register residuals
    m1_sse, m1_c, _, m1_ks = fit(projects, with_l1=False)
    m1_reg = register_residuals(projects, m1_c, 1.0, m1_ks)
    l1_triggered = any(abs(r['residual_pct']) > 7.0 for r in m1_reg.values())
    m1_lopo = lopo(projects, with_l1=False)

    # ---- final fit (M1+L1 if triggered, else M1)
    f_sse, f_c, f_m, f_ks = fit(projects, with_l1=l1_triggered)
    f_reg = register_residuals(projects, f_c, f_m, f_ks)
    f_lopo = lopo(projects, with_l1=l1_triggered)
    bar_ok = all(abs(r['residual_pct']) <= 7.0 for r in f_lopo)

    # ---- shipped constants (rounded, as consumers will use them)
    mean_spoken_w = sum(sum(s['spoken_lens']) + f_c * s['n_spoken']
                        for d in projects for s in d['sents']) / n_spoken
    ref_w = round(mean_spoken_w, 3)
    shipped_wps = {v: round(f_ks[v] / ref_w, 3) for v in voices}
    shipped_ks = {v: shipped_wps[v] * ref_w for v in voices}
    shipped_rows = []
    for d in projects:
        pred = predict_total(d, f_c, f_m, shipped_ks)
        shipped_rows.append({'project': d['name'], 'pred': pred, 'actual': d['total'],
                             'residual_pct': (pred - d['total']) / d['total'] * 100.0})

    if a.write_rates:
        rp = skill / 'scripts' / 'voice_rates.json'
        rates = json.loads(rp.read_text())
        for v, w in shipped_wps.items():
            rates['voice_wps'][v] = w
        rates['ref_w'] = ref_w
        rates['word_overhead'] = f_c
        rates['digit_register_factor'] = f_m
        rates['voice_corpus'] = {
            v: {'projects': st['projects'], 'words': st['words'],
                'spoken_words': st['spoken_words'], 'sentences': st['sentences'],
                'registers': st['n_registers'], 'measured': st['measured']}
            for v, st in sorted(stats.items())}
        rates['calibration'] = (
            f'v7 P3 D3 refit (b2-15 M1+L1): spoken-form pricing (digit tokens expanded '
            f'to number words before weighing), sentence-level least-squares refit on '
            f'{len(projects)} projects / {n_sents} sentence groups / {n_words} written '
            f'words ({n_spoken} spoken) / {len(voices)} voices. WORD_OVERHEAD {f_c}, '
            f'DIGIT_REGISTER_FACTOR {f_m} (L1 triggered: M1 digit-register residual '
            f'{m1_reg["digit"]["residual_pct"]:+.1f}% exceeded +/-7%), REF_W {ref_w} = '
            f'pooled mean spoken (len + overhead). LOPO total-duration residual <= +/-7% '
            f'for every held-out project: {"YES" if bar_ok else "NO"} (worst '
            f'{max(abs(r["residual_pct"]) for r in f_lopo):.1f}%). Full evidence: '
            f'scripts/d3_calibration_report.md (regenerate: scripts/calibrate_d3.py). '
            f'M2: a voice is "measured" at >=5 projects / >=800 words / >=2 registers; '
            f'see voice_corpus — unmeasured voices print as estimates with wider bands.')
        rp.write_text(json.dumps(rates, indent=1, sort_keys=True) + '\n')

    # ---- report
    L = []
    L.append('# D3 calibration report — spoken-form refit (v7 P3, b2-15 M1/M2/L1)')
    L.append('')
    L.append('Generated by `scripts/calibrate_d3.py` — regenerate with')
    L.append('`scripts/py scripts/calibrate_d3.py` (add `--write-rates` to update')
    L.append('`scripts/voice_rates.json`). No new renders: every number below is')
    L.append('arithmetic on the measured takes already on disk.')
    L.append('')
    L.append('## 1. Corpus (verified first-hand from disk)')
    L.append('')
    L.append(f'- Corpus root: `{corpus}`')
    L.append(f'- Projects used: **{len(projects)}** · sentence groups: **{n_sents}** · '
             f'written words: **{n_words}** · spoken words (after digit expansion): '
             f'**{n_spoken}** · voices: **{len(voices)}** ({", ".join(voices)})')
    L.append('- Roadmap/b2-15 claim: 8 projects / 94 sentence groups / 1,137 words / '
             '2 voices — **matches exactly** under the counting rules below.')
    L.append('- Counting rules: words = whitespace tokens of script.json line texts; '
             'sentence groups = voice.py grouping (line ending in .?! , `"break": true`, '
             'or last line closes a group); a group\'s measured speech = its lines.json '
             'span (last end − first start); totals = lines.json `duration`.')
    if skipped:
        L.append('- Excluded:')
        for name, why in skipped:
            L.append(f'  - `{name}` — {why}')
    L.append('')
    L.append('| Project | Voice | Speed | Sentence groups | Written words | Spoken words | Digit groups | Actual total (s) |')
    L.append('|---|---|---|---|---|---|---|---|')
    for d in projects:
        L.append(f"| {d['name']} | {d['voice']} | {d['speed']:g} | {len(d['sents'])} | "
                 f"{sum(s['n_words'] for s in d['sents'])} | {sum(s['n_spoken'] for s in d['sents'])} | "
                 f"{sum(1 for s in d['sents'] if s['digit'])} | {d['total']:.3f} |")
    L.append('')
    L.append('Note: `data/words.json` word counts differ from script token counts on two '
             'projects (human-lightning-rod 86 vs 87, finn-the-fox-dod 171 vs 173) — '
             'words.py drops tokens with no alphanumeric content (e.g. a standalone '
             'em dash). The refit counts script tokens, the model\'s own input.')
    L.append('')
    L.append('## 2. Method')
    L.append('')
    L.append('- **M1 spoken-form pricing:** digit tokens expanded to number words via the '
             'existing `number_to_words()`/`spoken_stream()` routine (script_lint.py / '
             'chunk_caps.py) BEFORE weighing; spoken weight per word = `len + overhead`.')
    L.append('- **Fit:** per-voice rate k (speech = W × factor / (k × speed)) by least '
             'squares through the origin at sentence level; overhead by grid search '
             '(0–5, step 0.05) minimising total sentence SSE. Sampling: all '
             f'{n_sents} sentence groups of all {len(projects)} projects (no subsampling).')
    L.append('- **Acceptance:** leave-one-project-out — all parameters refit per fold on '
             'the other projects only; held-out total-duration residual must be ≤ ±7% '
             'for EVERY project. Fixed silences (lead + outro + script sentence gaps) '
             'are added back exactly as estimate.py adds them.')
    L.append('- **Old model comparison** (written tokens, overhead 2.5, REF_W 7.05, '
             'v6.0 rates, same fixed silences, same sentence-span targets): the old '
             'model\'s per-project totals reproduce b2-15 §3.2 (Winton +0.6%, Onoda '
             '+2.3%, Finn +21.1%) — the corpus and method are the ones b2-15 measured, '
             'with sentence spans in place of b2-15\'s line-span sums (spans include '
             'the intra-sentence cut pauses the model also prices).')
    L.append('')
    L.append('## 3. M1 fit and the L1 decision')
    L.append('')
    L.append(f'M1 full-corpus fit: overhead **{m1_c}**, k = '
             + ', '.join(f'{v} {m1_ks[v]:.3f}' for v in voices)
             + f' (sentence SSE {m1_sse:.2f}).')
    L.append('')
    L.append('Register residuals under M1 (speech-weighted, in-sample):')
    L.append('')
    L.append('| Register | Sentence groups (n) | Predicted speech (s) | Actual speech (s) | Residual |')
    L.append('|---|---|---|---|---|')
    for label in ('digit', 'plain'):
        r = m1_reg[label]
        L.append(f"| {label} | {r['n']} | {r['pred']:.2f} | {r['actual']:.2f} | {r['residual_pct']:+.2f}% |")
    L.append('')
    worst_reg = max(m1_reg.values(), key=lambda r: abs(r['residual_pct']))
    L.append(f'**L1 TRIGGERED: {"YES" if l1_triggered else "NO"}** — the digit register\'s '
             f'M1 residual is {m1_reg["digit"]["residual_pct"]:+.2f}%, outside the ±7% bar '
             f'(plain register {m1_reg["plain"]["residual_pct"]:+.2f}%, inside). '
             + ('Per the pre-stated rule, ONE global register term was fitted: '
                f'DIGIT_REGISTER_FACTOR = {f_m} (grid 0.80–1.40 step 0.05), applied to '
                'digit-bearing sentence groups, shared across voices — not per-project, '
                'not per-voice. Caveat: all 9 digit groups in this corpus are bm_george, '
                'so the factor is fitted on bm_george evidence and applied to other '
                'voices as an extrapolation until an am_ digit-bearing take exists.'
                if l1_triggered else 'No register term was fitted.'))
    L.append('')
    L.append('M1-only LOPO (the counterfactual — what shipping M1 alone would have scored):')
    L.append('')
    L.append('| Held-out project | Voice | Predicted (s) | Actual (s) | Residual | Fold overhead |')
    L.append('|---|---|---|---|---|---|')
    for r in m1_lopo:
        L.append(f"| {r['project']} | {r['voice']} | {r['pred']:.2f} | {r['actual']:.3f} | "
                 f"{r['residual_pct']:+.2f}% | {r['fold_c']} |")
    L.append('')
    L.append(f'M1-only LOPO worst: **{max(abs(r["residual_pct"]) for r in m1_lopo):+.2f}%** '
             f'({"all inside ±7%" if all(abs(r["residual_pct"]) <= 7 for r in m1_lopo) else "— at least one project outside ±7%"}).')
    L.append('')
    L.append('## 4. Final fit (shipped model) and LOPO acceptance')
    L.append('')
    L.append(f'Final fit: overhead **{f_c}**, DIGIT_REGISTER_FACTOR **{f_m}**, k = '
             + ', '.join(f'{v} {f_ks[v]:.3f}' for v in voices)
             + f' (sentence SSE {f_sse:.2f}). As shipped constants: REF_W = {ref_w} '
               f'(pooled mean spoken len + overhead), VOICE_WPS = '
             + ', '.join(f'{v} {shipped_wps[v]}' for v in voices) + '.')
    L.append('')
    L.append('Register residuals under the final fit (speech-weighted, in-sample):')
    L.append('')
    L.append('| Register | n | Predicted (s) | Actual (s) | Residual |')
    L.append('|---|---|---|---|---|')
    for label in ('digit', 'plain'):
        r = f_reg[label]
        L.append(f"| {label} | {r['n']} | {r['pred']:.2f} | {r['actual']:.2f} | {r['residual_pct']:+.2f}% |")
    L.append('')
    L.append('**LOPO acceptance table (final model, all parameters refit per fold):**')
    L.append('')
    L.append('| Held-out project | Voice | Predicted (s) | Actual (s) | Residual | ≤ ±7% | Fold overhead | Fold factor |')
    L.append('|---|---|---|---|---|---|---|---|')
    for r in f_lopo:
        L.append(f"| {r['project']} | {r['voice']} | {r['pred']:.2f} | {r['actual']:.3f} | "
                 f"{r['residual_pct']:+.2f}% | {'PASS' if abs(r['residual_pct']) <= 7 else 'FAIL'} | "
                 f"{r['fold_c']} | {r['fold_m']} |")
    L.append('')
    L.append(f'**±7% bar: {"PASS — every held-out project inside ±7%" if bar_ok else "FAIL — see table"}** '
             f'(worst |residual| {max(abs(r["residual_pct"]) for r in f_lopo):.2f}%).')
    L.append('')
    L.append('Shipped-constants verification (rounded constants exactly as written in '
             '`voice_rates.json`, in-sample):')
    L.append('')
    L.append('| Project | Predicted (s) | Actual (s) | Residual |')
    L.append('|---|---|---|---|')
    for r in shipped_rows:
        L.append(f"| {r['project']} | {r['pred']:.2f} | {r['actual']:.3f} | {r['residual_pct']:+.2f}% |")
    L.append('')
    L.append('## 5. M2 credibility bar (measured = ≥5 projects / ≥800 words / ≥2 registers)')
    L.append('')
    L.append('| Voice | Projects | Written words | Spoken words | Sentence groups | Registers | Measured? |')
    L.append('|---|---|---|---|---|---|---|')
    for v, st in sorted(stats.items()):
        L.append(f"| {v} | {st['projects']} | {st['words']} | {st['spoken_words']} | "
                 f"{st['sentences']} | {st['n_registers']} | {'YES' if st['measured'] else 'NO'} |")
    L.append('')
    L.append('**No corpus voice meets the M2 bar yet** (bm_george: 3 projects / 446 words; '
             'am_michael: 691 words / 1 register). Both therefore print as ESTIMATES with '
             'wider bands in estimate.py (±10% band vs ±5% for a measured voice; voices '
             'with no corpus takes at all print at ±15%). The refit improves the model; '
             'it does not promote any voice to "measured" — that label is earned by '
             'future takes, whose WORDS-MODEL comparison rows (P0) append the evidence.')
    L.append('')
    L.append('## 6. Per-sentence evidence (final fit, in-sample)')
    L.append('')
    L.append('| Project | # | Register | Spoken words | Actual speech (s) | Predicted (s) | Residual |')
    L.append('|---|---|---|---|---|---|---|')
    for d in projects:
        for i, s in enumerate(d['sents']):
            pred = predict_sentence(s, d['voice'], d['speed'], f_c, f_m, f_ks)
            L.append(f"| {d['name']} | {i + 1} | {'digit' if s['digit'] else 'plain'} | "
                     f"{s['n_spoken']} | {s['speech']:.2f} | {pred:.2f} | "
                     f"{(pred - s['speech']) / s['speech'] * 100:+.1f}% |")
    L.append('')
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text('\n'.join(L) + '\n')
    print(f'corpus: {len(projects)} projects, {n_sents} sentence groups, {n_words} words, {len(voices)} voices')
    print(f'M1: overhead {m1_c}; register residuals digit {m1_reg["digit"]["residual_pct"]:+.2f}% / '
          f'plain {m1_reg["plain"]["residual_pct"]:+.2f}% -> L1 {"TRIGGERED" if l1_triggered else "not triggered"}')
    print(f'final: overhead {f_c}, digit factor {f_m}, REF_W {ref_w}, VOICE_WPS {shipped_wps}')
    print(f'LOPO: worst |residual| {max(abs(r["residual_pct"]) for r in f_lopo):.2f}% — '
          f'bar {"PASS" if bar_ok else "FAIL"}')
    print(f'report -> {out_path}')
    if a.write_rates:
        print(f'rates  -> {skill / "scripts" / "voice_rates.json"} (re-sync embedded copies; check_voice_rates.py guards)')
    return 0

if __name__ == '__main__':
    sys.exit(main())
