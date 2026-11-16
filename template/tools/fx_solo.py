"""FX-solo hash harness — the skill's first rendered-audio proof (v7 P3, Slice 1).

Renders every FX in mix.py's FX table SOLO (isolated) through the real,
unmodified mix.py pipeline and hashes the resulting WAV, so a later change
can prove numerically which FX changed and which did not:

  python3 tools/fx_solo.py [--out MANIFEST.json] [--check MANIFEST.json]
                           [--mix PATH_TO_MIX_PY] [--keep DIR]

How a solo is rendered (exactly):
  * a throwaway project dir is built per FX: script.json = {"music": "none"}
    (no narration file -> captions-only path, no voice, no music bed), and
    data/cues.json = {"duration": 4.0, "cues": [{"t": 0.05, "type": NAME}]}
    — one cue, gain absent (= 1.0), pan absent (= 0), dur absent (the FX's
    own default duration).
  * mix.py runs as a subprocess on that project (its module-global RNG is
    freshly seeded 11 per run, and the single cue is the first RNG consumer,
    so each solo is the FX's canonical first-use render).
  * the hash is SHA-256 over the final data/mix.wav bytes exactly as mix.py
    left them (post soft-clip / peak pin / loudnorm master — mix.py never
    deletes the file, even on a loudness FAIL; the exit code and the
    `loudness:` line are recorded alongside the hash).

--check re-renders everything and diffs against a manifest: exit 0 when
every hash matches, 1 with a per-FX CHANGED/same table otherwise.
Deterministic by construction (seeded RNG, fixed project shape); running
the harness twice must produce identical manifests.
"""
import ast, hashlib, json, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
DUR = 4.0
CUE_T = 0.05


def fx_names(mix_path):
    """FX vocabulary from mix.py's source (the FX = dict(...) assignment),
    in table order — same source-parsing approach as tests/25's drift guard."""
    tree = ast.parse(Path(mix_path).read_text())
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'FX' for t in node.targets):
            return [kw.arg for kw in node.value.keywords]
    raise ValueError(f'no FX = dict(...) assignment found in {mix_path}')


def render_solo(mix_path, name, keep_dir=None):
    tmp = Path(keep_dir) / name if keep_dir else Path(tempfile.mkdtemp(prefix=f'fx-solo-{name}-'))
    proj = tmp if keep_dir else tmp / 'proj'
    (proj / 'data').mkdir(parents=True, exist_ok=True)
    (proj / 'script.json').write_text(json.dumps({'title': f'fx-solo {name}', 'music': 'none'}))
    (proj / 'data' / 'cues.json').write_text(json.dumps(
        {'duration': DUR, 'cues': [{'t': CUE_T, 'type': name}]}))
    r = subprocess.run([sys.executable, str(mix_path), str(proj)],
                       capture_output=True, text=True)
    wav = proj / 'data' / 'mix.wav'
    if not wav.exists():
        raise RuntimeError(f'{name}: mix.py produced no mix.wav\n{r.stdout}\n{r.stderr}')
    loud = next((ln for ln in r.stdout.splitlines() if ln.startswith('loudness:') and ('LUFS' in ln or 'FAIL' in ln)), '')
    return {'sha256': hashlib.sha256(wav.read_bytes()).hexdigest(),
            'exit': r.returncode, 'loudness': loud}


def render_all(mix_path, keep_dir=None):
    out = {}
    for name in fx_names(mix_path):
        out[name] = render_solo(mix_path, name, keep_dir)
        print(f"  {name:10s} {out[name]['sha256'][:16]}…  exit {out[name]['exit']}")
    return out


def main(argv):
    mix_path = HERE / 'mix.py'
    out_path = check_path = keep_dir = None
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--out': out_path = argv[i + 1]; i += 2
        elif a == '--check': check_path = argv[i + 1]; i += 2
        elif a == '--mix': mix_path = Path(argv[i + 1]); i += 2
        elif a == '--keep': keep_dir = argv[i + 1]; i += 2
        else: print(f'fx_solo.py: unknown argument {a}'); return 2
    print(f'fx_solo: rendering solos via {mix_path}')
    results = render_all(mix_path, keep_dir)
    manifest = {'tool': 'fx_solo.py', 'mix': str(mix_path), 'duration': DUR, 'cue_t': CUE_T,
                'fx': {k: v['sha256'] for k, v in results.items()},
                'detail': results}
    if out_path:
        Path(out_path).write_text(json.dumps(manifest, indent=1) + '\n')
        print(f'fx_solo: manifest written to {out_path}')
    if check_path:
        ref = json.loads(Path(check_path).read_text())['fx']
        bad = 0
        print(f'{"FX":10s} {"verdict":8s} hash')
        for name, h in manifest['fx'].items():
            same = ref.get(name) == h
            bad += 0 if same else 1
            print(f'{name:10s} {"same" if same else "CHANGED":8s} {h}')
        for name in ref:
            if name not in manifest['fx']:
                bad += 1; print(f'{name:10s} MISSING in current render')
        print(f'fx_solo: {len(manifest["fx"]) - bad}/{len(manifest["fx"])} hashes match {check_path}')
        return 1 if bad else 0
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
