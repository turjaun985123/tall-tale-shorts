"""Narration for $0 on this computer: Kokoro-82M text-to-speech (Apache-2.0) via kokoro-onnx. No account, no API.

  scripts/py scripts/voice.py <project>          script.json -> data/narration.wav + data/lines.json (exact line times)
  scripts/py scripts/voice.py --list             voices that narrate well
  scripts/py scripts/voice.py --download         only fetch the model files (~340 MB, once)

script.json: { "voice": "am_michael", "speed": 1.05, "lead": 0.3, "outro": 1.2, "gap": 0.18, "music": "bounce",
               "lines": [ { "text": "What if you swallow gum?", "caps": "...", "gap": 0.3 }, ... ] }
(the example values are the template's real ones; omitted fields fall back to lead 0.4 / outro 0.9 / gap 0.3 in code)
One line = one CUT, not one sentence: a sentence can run across several lines ("It slides down your throat and lands
in your stomach," / "where acid gets to work on it."). Lines are grouped into whole sentences and each sentence is
spoken in ONE pass, so the intonation flows naturally; then every cut inside a sentence is found in the audio (snapped
to the nearest pause, else placed by a text-weighted prior — the len+2.5 per-word weighting used by estimate.py /
words.py — with no per-line re-synthesis). "gap" (on a sentence's last line) = the pause after that sentence.
Write numbers the way they're SAID. Then run words.py for the word timings.
Optional "pronounce": {"Onoda": "oh-no-da"} respells words ONLY in the string handed to Kokoro (D7-3) —
the script, lines.json, captions and words.py keep the correct written spelling; absent = identical narration.
Optional multi-voice & scene-pacing fields (v7.2, opt-in — absent = identical single-voice narration):
- Top-level "voices": { "mother": { "voice": "af_heart", "speed": 0.96, "pitch": 1.0, "soft": true }, ... }
- Line-level: "who" (key into "voices"), "voice", "speed", "pitch" (ffmpeg rate-preserving shift, e.g. 1.13 for child),
  "soft" (warm intimate lowpass+comp), "preGap" (silence s before line), "padTo" (exact target timeline s after line).
"""
import argparse, hashlib, json, os, re, socket, subprocess, sys, urllib.request
from pathlib import Path
import numpy as np
from scipy.io import wavfile

HOME = Path(os.environ.get('FACELESS_HOME', Path.home() / '.faceless-shorts'))
KDIR = HOME / 'kokoro'
FILES = {
    'kokoro-v1.0.onnx': 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx',
    'voices-v1.0.bin': 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin',
}
# Pinned integrity for the model files (v5 P-06): exact byte size + SHA-256 per file.
# Provenance: computed 2026-11-12 from the known-good files in ~/.faceless-shorts/kokoro
# on the build machine — the set that produced every delivered project — originally
# downloaded from the FILES URLs above. If upstream ever re-issues a file under the
# same URL, this check fails LOUDLY on purpose: verify the new file by hand, then re-pin.
EXPECTED = {
    'kokoro-v1.0.onnx': (325532387, '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5'),
    'voices-v1.0.bin': (28214398, 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d'),
}
GOOD = {
    'am_michael': 'US male, steady explainer (default)', 'am_puck': 'US male, lively, playful', 'am_fenrir': 'US male, deeper',
    'am_onyx': 'US male, low', 'af_heart': 'US female, warm (best overall)', 'af_bella': 'US female, bright',
    'af_nicole': 'US female, soft and close', 'bm_george': 'UK male, documentary', 'bm_fable': 'UK male, storyteller',
    'bf_emma': 'UK female, calm',
}
SR = 24000


def _integrity_ok(p, name):
    size, sha = EXPECTED[name]
    if p.stat().st_size != size: return False
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''): h.update(chunk)
    return h.hexdigest() == sha


def ensure_models():
    socket.setdefaulttimeout(60)   # a stalled download must fail loudly, not hang setup forever
    KDIR.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        p = KDIR / name
        if p.exists() and _integrity_ok(p, name): continue
        if p.exists():
            print(f'voice.py: {name} failed its integrity check (size/hash) — deleting and re-downloading', flush=True)
            p.unlink()
        print(f'downloading {name} (once)...', flush=True)
        tmp = p.with_suffix('.part')
        try:
            urllib.request.urlretrieve(url, tmp); tmp.rename(p)
        except Exception:
            tmp.unlink(missing_ok=True)
            raise SystemExit(f'voice.py: model file {name} failed integrity check (size/hash) — delete {KDIR} and re-run setup.sh')
        if not _integrity_ok(p, name):
            raise SystemExit(f'voice.py: model file {name} failed integrity check (size/hash) — delete {KDIR} and re-run setup.sh')


def load_script(P):
    """script.json validation at pipeline entry (v5 P-07): one actionable line, exit 2, no traceback."""
    f = P / 'script.json'
    if not f.exists(): print(f'script.json: not found in {P}'); sys.exit(2)
    try: S = json.loads(f.read_text())
    except Exception as e: print(f'script.json: cannot parse ({e})'); sys.exit(2)
    lines = S.get('lines')
    if not isinstance(lines, list) or not lines: print('script.json: "lines" is empty — nothing to narrate'); sys.exit(2)
    for i, ln in enumerate(lines):
        if not isinstance(ln, dict) or not isinstance(ln.get('text'), str) or not ln['text'].strip():
            print(f"script.json: line {i + 1} has no 'text'"); sys.exit(2)
    return S


def apply_pronounce(text, pmap):
    """D7-3 pronunciation map: respell ONLY the string handed to Kokoro — the script,
    lines.json, cut weights, words.py and captions all keep the written spelling.
    Word-boundary regex over the keys, longest key first, case-insensitive; the
    surrounding punctuation is never part of the match, so it survives untouched,
    and a Capitalised token capitalises the replacement's first letter (sentence
    starts and proper nouns). Values may contain spaces/hyphens (multi-syllable
    respells) — Kokoro is grapheme-based, so respelling IS the mechanism.
    Returns (spoken_text, substitution_count)."""
    if not pmap: return text, 0
    keys = sorted(pmap, key=len, reverse=True)
    pat = re.compile(r'\b(?:' + '|'.join(re.escape(k) for k in keys) + r')\b', re.IGNORECASE)
    lower = {k.lower(): v for k, v in pmap.items()}
    n = 0
    def _sub(m):
        nonlocal n; n += 1
        rep = lower[m.group(0).lower()]
        if m.group(0)[:1].isupper(): rep = rep[:1].upper() + rep[1:]
        return rep
    return pat.sub(_sub, text), n


def trim(x, thr=0.008):
    """cut leading/trailing silence so line start/end times are exact"""
    idx = np.where(np.abs(x) > thr)[0]
    if not len(idx): return x
    a = max(0, idx[0] - int(0.01 * SR)); b = min(len(x), idx[-1] + int(0.03 * SR)); return x[a:b]


def silences(x, thr=0.012, min_len=0.06):
    """pauses inside speech: [(start_s, end_s)] where the 10 ms RMS stays under thr for >= min_len"""
    hop = int(0.01 * SR); n = len(x) // hop
    rms = np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1)); quiet = rms < thr * np.abs(x).max()
    out, st = [], None
    for f, q in enumerate(quiet):
        if q and st is None: st = f
        if (not q or f == n - 1) and st is not None:
            if (f - st) * 0.01 >= min_len: out.append((st * 0.01, f * 0.01))
            st = None
    return out


def _ffmpeg_cast(x, pitch=1.0, soft=False):
    """Apply optional pitch scaling (e.g. child cast ~1.12) and gentle soft warmth EQ."""
    if (not pitch or abs(float(pitch) - 1.0) <= 1e-3) and not soft:
        return x
    raw = (np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()
    af = []
    if pitch and abs(float(pitch) - 1.0) > 1e-3:
        p = float(pitch)
        af.append(f'asetrate={int(round(SR * p))},atempo={1.0 / p:.6f},aresample={SR}')
    if soft:
        af.append('lowpass=f=4800,acompressor=threshold=0.25:ratio=2.0:makeup=1.15')
    if not af:
        return x
    out = subprocess.run(
        ['ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
         '-af', ','.join(af), '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-'],
        input=raw, capture_output=True, check=True,
    ).stdout
    return np.frombuffer(out, dtype=np.float32).astype(np.float64)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('project', nargs='?'); ap.add_argument('--list', action='store_true'); ap.add_argument('--download', action='store_true')
    ap.add_argument('--voice'); ap.add_argument('--speed', type=float)
    a = ap.parse_args()
    if a.list:
        for k, v in GOOD.items(): print(f'{k:12s} {v}')
        return
    S = load_script(Path(a.project)) if a.project and not a.download else None   # fail fast on a bad script, before any download
    ensure_models()
    if a.download:
        from kokoro_onnx import Kokoro
        Kokoro(str(KDIR / 'kokoro-v1.0.onnx'), str(KDIR / 'voices-v1.0.bin'))   # --download is a real verification: the model must LOAD
        print('voice ok (model loads)')
        return
    if not a.project: ap.error('project folder missing')
    from kokoro_onnx import Kokoro
    P = Path(a.project)
    base_voice = a.voice or S.get('voice', 'am_michael'); base_speed = float(a.speed or S.get('speed', 1.0))
    voices_cfg = S.get('voices') if isinstance(S.get('voices'), dict) else {}
    has_cast = bool(voices_cfg) or any(
        any(k in ln for k in ('voice', 'speed', 'pitch', 'soft', 'preGap', 'padTo'))
        for ln in S['lines']
    )

    def _sig(ln):
        vc = voices_cfg.get(ln.get('who', ''), {}) if voices_cfg else {}
        if not isinstance(vc, dict): vc = {}
        return (
            str(ln.get('voice') or vc.get('voice') or base_voice),
            float(ln.get('speed', vc.get('speed', base_speed))),
            float(ln.get('pitch', vc.get('pitch', 1.0)) or 1.0),
            bool(ln.get('soft', vc.get('soft', False))),
        )

    # D7-3: opt-in pronunciation map — absent/empty/invalid = the spoken string is
    # built exactly as v4 built it (byte-identical narration).
    pmap = {}
    if isinstance(S.get('pronounce'), dict):
        pmap = {str(k): str(v) for k, v in S['pronounce'].items() if str(k).strip() and str(v).strip()}
    pron_n = 0
    k = Kokoro(str(KDIR / 'kokoro-v1.0.onnx'), str(KDIR / 'voices-v1.0.bin'))

    # group lines into whole sentences (or cast/timing boundaries when opt-in casting is present)
    groups, cur = [], []
    for i, ln in enumerate(S['lines']):
        if cur and has_cast:
            prev = S['lines'][cur[-1]]
            if _sig(prev) != _sig(ln) or ln.get('preGap') is not None or prev.get('padTo') is not None:
                groups.append(cur); cur = []
        cur.append(i)
        if re.search(r'[.?!]["\')]*$', ln['text'].strip()) or ln.get('break') or i == len(S['lines']) - 1:
            groups.append(cur); cur = []
    if cur:
        groups.append(cur)

    lead_s = float(S.get('lead', 0.4))
    out = [np.zeros(int(round(lead_s * SR)) if has_cast else int(lead_s * SR))]
    t = len(out[0]) / SR; lines = [None] * len(S['lines'])
    for g in groups:
        pre_gap = float(S['lines'][g[0]].get('preGap') or 0.0)
        if pre_gap > 0:
            pg = np.zeros(int(round(pre_gap * SR)))
            out.append(pg); t += len(pg) / SR
        v_id, spd, pitch, soft = _sig(S['lines'][g[0]])
        lang = 'en-gb' if v_id.startswith('b') else 'en-us'
        spoken = ' '.join(S['lines'][i]['text'] for i in g)   # ORIGINAL texts — lines.json + cut weights below read S, never this string
        if pmap: spoken, _nsub = apply_pronounce(spoken, pmap); pron_n += _nsub
        raw_x = np.asarray(k.create(spoken, voice=v_id, speed=spd, lang=lang)[0], dtype=np.float64)
        if abs(pitch - 1.0) > 1e-3 or soft:
            raw_x = _ffmpeg_cast(raw_x / (np.abs(raw_x).max() + 1e-9) * 0.9, pitch=pitch, soft=soft)
        x = trim(raw_x)
        cuts = [0.0]
        if len(g) > 1:                                    # find each cut inside the sentence
            # Text-weighted prior (a08 #1 / r10 #1): weight each line by its words'
            # (len + 2.5) — the same weighting estimate.py and words.py's fallback
            # use, plus the same comma / mid-sentence-stop bonuses words.py uses.
            def _line_weight(text):
                toks = text.split(); tot = 0.0
                for kk, w in enumerate(toks):
                    lw = len(re.sub(r'[^a-z0-9]', '', w.lower())) or 1
                    bonus = 2.5 if w.endswith(',') else 4.5 if re.search(r'[.?!]$', w) and kk < len(toks) - 1 else 0
                    tot += lw + 2.5 + bonus
                return tot
            weights = np.array([_line_weight(S['lines'][i]['text']) for i in g], dtype=float)
            prop = np.cumsum(weights)[:-1] / weights.sum() * len(x) / SR   # proportional cuts, seconds
            pauses = silences(x)                                           # UNCHANGED snap logic below
            for c in prop:
                near = [p for p in pauses if abs((p[0] + p[1]) / 2 - c) < 0.4]
                if near: p = min(near, key=lambda p: abs((p[0] + p[1]) / 2 - c)); cuts.append((p[0], p[1]))
                else: cuts.append((c, c))
            # a09 R6 guard: validate the cuts are monotonic and leave every line a
            # positive span; if snapping violated that, fall back to the
            # proportional positions for the whole sentence.
            _n = len(x) / SR; _ok = True; _prev_end = 0.0
            for _cs, _ce in cuts[1:]:
                if not (0.0 < _cs <= _ce < _n) or _cs < _prev_end: _ok = False; break
                _prev_end = _ce
            if _ok:
                for _j in range(len(g)):
                    _a = 0.0 if _j == 0 else cuts[_j][1]; _b = _n if _j == len(g) - 1 else cuts[_j + 1][0]
                    if _b <= _a: _ok = False; break
            if not _ok:
                print(f'  warning: snapped cuts for sentence starting at line {g[0]} were not monotonic; using proportional cuts', flush=True)
                cuts = [0.0] + [(float(c), float(c)) for c in prop]
        n = len(x) / SR
        for j, i in enumerate(g):
            a = 0.0 if j == 0 else cuts[j][1]; b = n if j == len(g) - 1 else cuts[j + 1][0]
            rec = {'i': i, 'text': S['lines'][i]['text'], 'start': round(t + a, 3), 'end': round(t + b, 3)}
            who = S['lines'][i].get('who')
            if has_cast and who: rec['speaker'] = who
            lines[i] = rec
            tag = f' [{v_id} x{spd}' + (f' pitch{pitch}' if abs(pitch - 1.0) > 1e-3 else '') + (' soft' if soft else '') + ']' if has_cast else ''
            print(f'{i:2d} {lines[i]["start"]:6.2f}-{lines[i]["end"]:6.2f}{tag}  {S["lines"][i]["text"]}', flush=True)
        last_ln = S['lines'][g[-1]]
        pad_to = last_ln.get('padTo')
        if pad_to is not None:
            rem_pad = float(pad_to) - (t + n)
            if rem_pad < 0.05:
                print(f'  warning: line {g[-1]} ended at {t + n:.2f}s > padTo={float(pad_to):.2f}s (clamping gap to 0.10s)', flush=True)
                gap_s = 0.10
            else:
                gap_s = rem_pad
        else:
            gap_s = float(last_ln.get('gap', S.get('gap', 0.3)))
        gap = np.zeros(int(round(gap_s * SR)) if has_cast else int(gap_s * SR))
        out += [x, gap]; t += (len(x) + len(gap)) / SR
    outro_raw = S.get('outro', 0.9)
    outro_s = float(outro_raw) if outro_raw is not None else 0.9
    if has_cast and S['lines'] and S['lines'][-1].get('padTo') is not None:
        outro_s = 0.0
    elif has_cast and 'target' in S and S['lines']:
        rem = float(S['target']) - t
        if rem >= 0.0: outro_s = rem
    outro = np.zeros(int(round(outro_s * SR)) if has_cast else int(outro_s * SR)); out.append(outro)
    y = np.concatenate(out); y = y / (np.abs(y).max() + 1e-9) * 0.9
    (P / 'data').mkdir(exist_ok=True)
    if pmap: print(f'pronunciation: applied {pron_n} substitutions ({len(pmap)} keys)')
    wavfile.write(P / 'data/narration.wav', SR, (y * 32767).astype(np.int16))
    dur = len(y) / SR
    (P / 'data/lines.json').write_text(json.dumps({'duration': round(dur, 3), 'voice': base_voice, 'speed': base_speed, 'lines': lines}, indent=1))
    print(f'data/narration.wav ({dur:.2f} s, {base_voice} x{base_speed}) + data/lines.json. Next: words.py')


if __name__ == '__main__':
    main()
