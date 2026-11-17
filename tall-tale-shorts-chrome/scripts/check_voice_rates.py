#!/usr/bin/env python3
"""check_voice_rates.py — divergence guard for the D3 pricing tables (v7 P0, b2-15 S3).

  scripts/py scripts/check_voice_rates.py [skill_root]

The canonical home of VOICE_WPS / VOICE_WPS_FAMILY / VOICE_WPS_UNKNOWN / REF_W /
WORD_OVERHEAD / DIGIT_REGISTER_FACTOR (the last two added by the v7 P3 D3 refit)
is scripts/voice_rates.json. scripts/estimate.py, template/tools/script_lint.py
and template/tools/story_beats.py each keep an embedded copy as a standalone
fallback (the template tools are copied into projects without the skill tree)
and read the canonical file when it is reachable. This check FAILs (exit 1)
if any embedded copy diverges from the canonical file, if a consumer's
effective (post-load) table diverges, or if estimate.py's --plan probe prices
a voice off-table. Wired into the tree's test conventions via
tests/d3-contract/test_d3_contract.py (unittest discover).

Exit codes: 0 = all copies agree with the canonical home · 1 = divergence ·
2 = input error (missing/unparseable file). Python 3.10+, stdlib only.
"""
import ast, importlib.util, json, subprocess, sys
from pathlib import Path

CONSUMERS = ('scripts/estimate.py', 'template/tools/script_lint.py',
             'template/tools/story_beats.py')
NAMES = {'VOICE_WPS': 'voice_wps', 'VOICE_WPS_FAMILY': 'voice_wps_family',
         'VOICE_WPS_UNKNOWN': 'voice_wps_unknown', 'REF_W': 'ref_w',
         'WORD_OVERHEAD': 'word_overhead',
         'DIGIT_REGISTER_FACTOR': 'digit_register_factor'}


def embedded_tables(path):
    """Literal VOICE_WPS/REF_W assignments from a consumer's source (AST, so
    estimate.py — which parses argv at import — is never executed)."""
    tree = ast.parse(path.read_text())
    out = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 \
                and isinstance(node.targets[0], ast.Name) \
                and node.targets[0].id in NAMES:
            try:
                out[node.targets[0].id] = ast.literal_eval(node.value)
            except Exception:
                pass  # non-literal re-assignment (the loader) — not the copy
    return out


def diffs(label, got, want):
    out = []
    for name, key in NAMES.items():
        if name not in got:
            out.append(f'{label}: embedded {name} missing')
            continue
        g, w = got[name], want[key]
        if isinstance(w, dict):
            for k in sorted(set(g) | set(w)):
                if g.get(k) != w.get(k):
                    out.append(f'{label}: {name}[{k!r}] = {g.get(k)!r} '
                               f'!= canonical {w.get(k)!r}')
        elif g != w:
            out.append(f'{label}: {name} = {g!r} != canonical {w!r}')
    return out


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    root = Path(argv[0]).resolve() if argv else Path(__file__).resolve().parent.parent
    canon_path = root / 'scripts' / 'voice_rates.json'
    try:
        canon = json.loads(canon_path.read_text())
        want = {k: canon[k] for k in NAMES.values()}
    except Exception as e:
        print(f'ERROR: canonical {canon_path} unusable: {e}', file=sys.stderr)
        return 2
    problems = []
    for rel in CONSUMERS:
        p = root / rel
        if not p.exists():
            print(f'ERROR: consumer {p} missing', file=sys.stderr)
            return 2
        problems += diffs(rel, embedded_tables(p), want)
        # effective (post-loader) values for the import-safe consumers
        if rel != 'scripts/estimate.py':
            try:
                spec = importlib.util.spec_from_file_location(p.stem, p)
                m = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(m)
                eff = {n: getattr(m, n) for n in NAMES if hasattr(m, n)}
                problems += [d.replace(rel, rel + ' (effective)')
                             for d in diffs(rel, eff, want)]
            except Exception as e:
                problems.append(f'{rel}: cannot import for effective check: {e!r}')
    # estimate.py effective probe: --plan prices bm_george off the loaded table
    probe = subprocess.run(
        [sys.executable, str(root / 'scripts' / 'estimate.py'),
         '--plan', '60', '--voice', 'bm_george'],
        capture_output=True, text=True)
    mid = round(60 * want['voice_wps']['bm_george'] * 1.05)
    if probe.returncode != 0 or f'midpoint {mid}' not in probe.stdout:
        problems.append(
            f'scripts/estimate.py (effective): --plan 60 bm_george probe '
            f'expected midpoint {mid}, got rc={probe.returncode} '
            f'out={probe.stdout.strip()!r} err={probe.stderr.strip()!r}')
    if problems:
        print('VOICE RATES DIVERGED:')
        for d in problems:
            print(f'  FAIL {d}')
        return 1
    print(f'VOICE RATES OK: canonical scripts/voice_rates.json == embedded + '
          f'effective tables in {", ".join(CONSUMERS)} '
          f'(REF_W {want["ref_w"]}, {len(want["voice_wps"])} voices)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
