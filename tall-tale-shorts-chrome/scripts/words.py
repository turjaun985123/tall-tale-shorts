"""Word timings with local Whisper (faster-whisper small.en, MIT) -> data/words.json [{w, line, s, e}].

  scripts/py scripts/words.py <project>                       after voice.py (uses data/narration.wav + data/lines.json)
  scripts/py scripts/words.py <project> --audio my_vo.m4a      YOUR OWN recording: becomes data/narration.wav, and the
                                                               line times (data/lines.json) are rebuilt from what you said

The words keep the SCRIPT's spelling with the times Whisper heard. Words Whisper heard differently ("7" vs "seven")
or missed share the time between their matched neighbours, by length. Also writes data/words.txt to eyeball.

Per-word PROVENANCE (v7 P3, b2-15 M4): every words.json entry carries a "src" tag — "heard" (Whisper matched
the word), "interpolated" (gap-filled between matched neighbours), or "fallback" (the whole file is a
length-spread estimate; see below). Consumers ignore the tag until a gate wants it; the format stays
backward-compatible. Every run prints its aligned / interpolated / clamped counts (the figure a DoD agent
once had to assemble by hand: "171/173 aligned").

No Whisper (not installed, or its model can't download)? After voice.py the line times are exact anyway, so each
line's words are spread inside it by length, with pauses at commas and full stops (within ~0.1-0.2 s of the speech).
That fallback is LOUD (v5 P-04): a banner line is printed and data/words.fallback records the reason — words.json
itself keeps its exact format either way. FS_WORDS_STRICT=1 makes a fallback run exit 2. Also: if script.json
no longer matches data/lines.json (edited after voice.py), words.py refuses with exit 2 — re-run voice.py first.
"""
import argparse, json, os, re, subprocess, sys
from difflib import SequenceMatcher
from pathlib import Path

norm = lambda w: re.sub(r'[^a-z0-9]+', '', w.lower())
norm_line = lambda t: re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9]+', ' ', t.lower())).strip()


def check_lines_fresh(P, S):
    """Staleness gate (v5 P-04): data/lines.json must describe the CURRENT script.json.
    Legacy lines.json has no hash, so compare line count + normalised texts directly."""
    f = P / 'data/lines.json'
    if not f.exists(): return
    have = json.loads(f.read_text())['lines']; want = S['lines']
    for i in range(max(len(have), len(want))):
        a = norm_line(have[i]['text']) if i < len(have) else None
        b = norm_line(want[i]['text']) if i < len(want) else None
        if a != b:
            print(f'words.py: data/lines.json does not match script.json (line {i + 1} differs) — re-run voice.py first')
            sys.exit(2)


def fallback(P, S, reason):
    """The length-spread fallback, made unmissable (v5 P-04): banner + marker file.
    words.json keeps its format; exit stays 0 unless FS_WORDS_STRICT=1."""
    print(reason)
    print('*** WORDS FALLBACK — timings are length-spread ESTIMATES, not Whisper ***')
    (P / 'data').mkdir(exist_ok=True)
    (P / 'data/words.fallback').write_text(reason + '\n')
    inline_fallback(P, S)
    if os.environ.get('FS_WORDS_STRICT') == '1':
        print('FS_WORDS_STRICT=1: refusing estimate-grade word timings (see data/words.fallback)')
        sys.exit(2)


def align(script_words, heard, t0, t1):
    """script_words: [str]; heard: [(word, s, e)] → ([(s, e)], [src]) per script
    word, inside [t0, t1]. src is the M4 provenance tag: 'heard' for words
    Whisper matched, 'interpolated' for gap-filled words (b2-15 M4 — guesses
    are no longer indistinguishable from measurements)."""
    a = [norm(w) for w in script_words]; b = [norm(h[0]) for h in heard]
    times = [None] * len(a); srcs = ['interpolated'] * len(a)
    for blk in SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            times[blk.a + k] = (heard[blk.b + k][1], heard[blk.b + k][2]); srcs[blk.a + k] = 'heard'
    # fill gaps between matched neighbours, split by word length
    i = 0
    while i < len(a):
        if times[i] is not None: i += 1; continue
        j = i
        while j < len(a) and times[j] is None: j += 1
        lo = times[i - 1][1] if i > 0 else t0; hi = times[j][0] if j < len(a) else t1
        if hi <= lo: hi = lo + 0.05 * (j - i)
        L = [max(1, len(a[k])) for k in range(i, j)]; tot = sum(L); c = lo
        for k, l in zip(range(i, j), L): d = (hi - lo) * l / tot; times[k] = (c, c + d * 0.9); c += d
        i = j
    return times, srcs


def inline_fallback(P, S):
    L = json.loads((P / 'data/lines.json').read_text())['lines']; words = []
    for i, ln in enumerate(S['lines']):
        toks = [w for w in ln['text'].split() if norm(w)]
        wts = [len(norm(w)) + 2.5 + (2.5 if w.endswith(',') else 4.5 if re.search(r'[.?!]$', w) and k < len(toks) - 1 else 0) for k, w in enumerate(toks)]
        lo, hi = L[i]['start'], L[i]['end']; c = lo; tot = sum(wts)
        for w, wt in zip(toks, wts):
            d = (hi - lo) * wt / tot; speak = d - (hi - lo) * (wt - len(norm(w)) - 2.5) / tot
            words.append({'w': w, 'line': i, 's': round(c, 3), 'e': round(c + speak * 0.92, 3), 'src': 'fallback'}); c += d
    (P / 'data/words.json').write_text(json.dumps(words, indent=1))
    (P / 'data/words.txt').write_text('\n'.join(f"{w['s']:7.2f} {w['e']:7.2f}  L{w['line']:<2d} {w['w']}" for w in words))
    print(f'data/words.json: {len(words)} words (spread inside the voice line times)')
    print(f'word provenance: aligned 0, interpolated 0, clamped 0, fallback {len(words)} (M4 tags in data/words.json)')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('project'); ap.add_argument('--audio'); a = ap.parse_args()
    P = Path(a.project); S = json.loads((P / 'script.json').read_text())
    if not a.audio: check_lines_fresh(P, S)   # --audio rebuilds lines.json from this script, so it is fresh by construction
    try:
        from faster_whisper import WhisperModel
        # r10 #2: CTranslate2 silently defaults to 4 CPU threads when cpu_threads
        # is unset. Default to the physical-core count of the target machine
        # (capped at 6), overridable via FS_WHISPER_THREADS.
        _default_threads = min(6, os.cpu_count() or 1)
        try:
            _threads = int(os.environ.get('FS_WHISPER_THREADS') or _default_threads)
            if _threads < 1: raise ValueError('FS_WHISPER_THREADS must be >= 1')
        except (TypeError, ValueError):
            print(f"warning: invalid FS_WHISPER_THREADS={os.environ.get('FS_WHISPER_THREADS')!r}; using {_default_threads}")
            _threads = _default_threads
        model = WhisperModel('small.en', device='cpu', compute_type='int8', cpu_threads=_threads)
    except Exception as e:
        if a.audio or not (P / 'data/lines.json').exists():
            raise SystemExit(f'Whisper is needed for your own recording and could not load: {e}')
        return fallback(P, S, f'Whisper unavailable ({type(e).__name__}); spreading words inside the exact line times instead')
    if a.audio:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a.audio, '-ac', '1', '-ar', '24000', str(P / 'data/narration.wav')], check=True)
    try:   # decode with ffmpeg ourselves (avoids PyAV version problems), 16 kHz mono float32
        import numpy as np
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(P / 'data/narration.wav'), '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        segs, _ = model.transcribe(np.frombuffer(raw, dtype=np.float32), word_timestamps=True, vad_filter=False)
        heard = [(w.word.strip(), w.start + 0.04, w.end) for s in segs for w in s.words]   # Whisper starts run a little early
    except Exception as e:
        if a.audio or not (P / 'data/lines.json').exists():
            raise SystemExit(f'Whisper could not transcribe the recording: {e}')
        return fallback(P, S, f'Whisper failed ({type(e).__name__}: {e}); spreading words inside the exact line times instead')
    toks = [(w, i) for i, ln in enumerate(S['lines']) for w in ln['text'].split() if norm(w)]
    # r10 #6 seatbelt: suspiciously few heard words (e.g. a dropped span) would
    # silently turn stretches of align() into length-proportional guesses.
    if toks and len(heard) < 0.9 * len(toks):
        print(f'warning: Whisper heard suspiciously few words ({len(heard)}) vs script ({len(toks)} words); word timings may be less accurate — check data/words.txt')
    try:
        _ff = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(P / 'data/narration.wav')], capture_output=True, text=True)
        if _ff.returncode != 0: raise ValueError(f'ffprobe exit {_ff.returncode}')
        dur_audio = float(_ff.stdout.strip())
    except (ValueError, AttributeError, OSError):   # ffprobe guard (v5 P-04): missing/binary-broken/empty-output ffprobe must never kill a good transcription
        if (P / 'data/lines.json').exists():
            dur_audio = float(json.loads((P / 'data/lines.json').read_text())['duration'])
            print('words.py: ffprobe failed — using lines.json duration')
        else:
            dur_audio = heard[-1][1] if heard else 0.0
            print('words.py: ffprobe failed — using the last heard word end')
    times, srcs = align([w for w, _ in toks], heard, 0.0, dur_audio)
    words = [{'w': w, 'line': i, 's': round(s, 3), 'e': round(e, 3), 'src': src}
             for (w, i), (s, e), src in zip(toks, times, srcs)]
    n_aligned = sum(1 for w in words if w['src'] == 'heard')
    n_interp = len(words) - n_aligned
    n_clamped = 0
    if a.audio or not (P / 'data/lines.json').exists():
        lines = []
        for i, ln in enumerate(S['lines']):
            ws = [w for w in words if w['line'] == i]
            if not ws:   # empty-line guard (v5 P-04): nothing Whisper could anchor — zero-length window, warned, never IndexError
                z = lines[-1]['end'] if lines else (words[0]['s'] if words else 0.0)
                print(f'warning: line {i + 1} has no timed words — giving it a zero-length window at {z:.2f} s; check that script line')
                lines.append({'i': i, 'text': ln['text'], 'start': z, 'end': z}); continue
            lines.append({'i': i, 'text': ln['text'], 'start': ws[0]['s'], 'end': ws[-1]['e']})
        (P / 'data/lines.json').write_text(json.dumps({'duration': round(dur_audio, 3), 'lines': lines}, indent=1))
        if a.audio: check_lines_fresh(P, S)   # spec order: in --audio mode the check runs against the rebuilt lines.json
    else:   # keep every word inside its line's exact TTS window
        L = json.loads((P / 'data/lines.json').read_text())['lines']
        for w in words:
            lo, hi = L[w['line']]['start'], L[w['line']]['end']
            ns = round(min(max(w['s'], lo), hi), 3); ne = round(min(max(w['e'], ns), hi), 3)
            # M4 clamped count (b2-15 §3.6.2: clamping could silently zero out
            # words — now every word the clamp moved, or collapsed to s == e,
            # is counted and printed below)
            if ns != w['s'] or ne != w['e'] or ne == ns: n_clamped += 1
            w['s'], w['e'] = ns, ne
    (P / 'data/words.fallback').unlink(missing_ok=True)   # Whisper succeeded — no stale fallback marker may survive
    (P / 'data/words.json').write_text(json.dumps(words, indent=1))
    (P / 'data/words.txt').write_text('\n'.join(f"{w['s']:7.2f} {w['e']:7.2f}  L{w['line']:<2d} {w['w']}" for w in words))
    print(f'data/words.json: {len(words)} words (Whisper heard {len(heard)})')
    print(f'word provenance: aligned {n_aligned}, interpolated {n_interp}, clamped {n_clamped} (M4 tags in data/words.json)')


if __name__ == '__main__':
    main()
