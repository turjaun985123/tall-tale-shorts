#!/usr/bin/env python3
"""metadata_check.py — validate an episode's title / description / tags / cover
against the publishing rules (v5, spec: findings/p1-D8.md §3). Creative text is
never generated here; the tool verifies the agent-written metadata file and
emits the 180x320 shelf preview for the human legibility step.

  scripts/py scripts/metadata_check.py <project>

Input: <project>/renders/<Name>-metadata.md with the machine-readable header
defined in library/publishing.md (title / pattern / act / title-is-act-outcome /
description-words / hashtags / tags / cover / shelf) and the description in a
fenced code block in the same file. A direct path to a .md file also works.

Checks print PASS/FAIL with the measured value. Exit: 0 pass · 1 any FAIL ·
2 input error. Standard library only (the cover's JPEG size is read from the
JPEG SOF marker directly; the shelf derivative uses ffmpeg, a setup dependency).
"""
import re, subprocess, sys
from pathlib import Path

ABSOLUTES = {'unstoppable', 'unbreakable', 'never', 'always', 'impossible',
             'immortal', 'unbeatable', 'indestructible'}
# Outcome lexicon (D8 §3a spoiler test): words that resolve the premise.
SPOILERS = {'survived', 'died', 'won', 'lost', 'broke', 'broken', 'escaped',
            'failed', 'worked', 'rescued', 'caught', 'sank', 'lived'}

def jpeg_size(path):
    """(width, height) from the JPEG SOF marker, pure Python; None if not a JPEG."""
    data = path.read_bytes()
    if len(data) < 4 or data[0] != 0xFF or data[1] != 0xD8:
        return None
    i = 2
    while i + 9 < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xC0, 0xC1, 0xC2):  # SOF0/1/2: precision, height, width
            h = (data[i + 5] << 8) + data[i + 6]
            w = (data[i + 7] << 8) + data[i + 8]
            return w, h
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        seglen = (data[i + 2] << 8) + data[i + 3]
        if seglen < 2:
            return None
        i += 2 + seglen
    return None

HEADER_KEYS = {'title', 'pattern', 'act', 'title-is-act-outcome',
               'description-words', 'hashtags', 'tags', 'cover', 'shelf'}

def _unquote(val):
    val = val.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
        return val[1:-1].strip()
    return val

def parse_metadata(text):
    """Header fields are `key: value` lines anywhere outside the fenced
    description block (first occurrence wins); description = first fenced block."""
    m = re.search(r'```[^\n]*\n(.*?)```', text, re.S)
    desc = m.group(1) if m else None
    header = {}
    in_fence = False
    list_key = None
    list_vals = []
    for line in text.splitlines():
        if re.match(r'^```', line.strip()):
            in_fence = not in_fence
            list_key = None
            continue
        if in_fence:
            continue
        if list_key is not None:
            li = re.match(r'^\s+-\s+(.*)$', line)
            if li:
                item = _unquote(li.group(1))
                if item:
                    list_vals.append(item)
                continue
            header[list_key] = ', '.join(list_vals)
            list_key = None
            list_vals = []
        mm = re.match(r'^([a-z][a-z0-9-]*):\s*(.*)$', line)
        if mm and mm.group(1) in HEADER_KEYS and mm.group(1) not in header:
            k, v = mm.group(1), _unquote(mm.group(2))
            if k == 'tags' and not v:
                list_key = 'tags'
                list_vals = []
            else:
                header[k] = v
    if list_key is not None:
        header[list_key] = ', '.join(list_vals)
    return header, desc

def check_project(project_dir, md_path):
    R = []
    def add(ok, label, detail, warn=None):
        R.append((bool(ok), label, detail, warn))
    text = md_path.read_text()
    H, desc = parse_metadata(text)
    title = H.get('title', '')
    pattern = H.get('pattern', '')
    act = H.get('act', '')

    # title length
    add(0 < len(title) <= 100, 'title length',
        f'{len(title)} chars (max 100)' if title else 'no "title:" in header')
    # act onset: the surprising act (P1) / second absolute (P2) starts before char 40
    if not act:
        add(False, 'act onset', 'no "act:" declared in header')
    else:
        idx = title.lower().find(act.lower())
        if idx < 0:
            add(False, 'act onset', f'act "{act}" not found in the title')
        else:
            add(idx < 40, 'act onset',
                f'act starts at char {idx} (0-based; must be < 40)')
    # no hashtag in the title, ever
    add('#' not in title, 'no hashtag in title',
        'title contains a #' if '#' in title else 'clean')
    # spoiler test: premise in, outcome out — unless the act IS the outcome (declared)
    hits = sorted({w for w in re.findall(r"[a-z']+", title.lower()) if w in SPOILERS})
    carve = H.get('title-is-act-outcome', 'no').lower() == 'yes'
    if hits and not carve:
        add(False, 'spoiler test',
            f'title gives away the outcome: {", ".join(hits)} — could a viewer who '
            'reads only the title still need the video to know how it ends?')
    elif hits and carve:
        add(True, 'spoiler test',
            f'outcome word(s) {", ".join(hits)} present but declared as the act itself',
            warn='carve-out claimed (title-is-act-outcome: yes) — the five-candidate '
                 'record is the audit trail for this claim')
    else:
        add(True, 'spoiler test', 'no outcome words in the title')
    # pattern shape
    if pattern == 'P1':
        add(True, 'pattern P1', '[Person] + [surprising act] (act onset checked above)')
    elif pattern == 'P2':
        m = re.search(r'\s+vs\s+', title, re.I)
        if not m:
            add(False, 'pattern P2', 'no " vs " collision in the title')
        else:
            left = {w for w in re.findall(r"[a-z']+", title[:m.start()].lower())}
            right = {w for w in re.findall(r"[a-z']+", title[m.end():].lower())}
            both = bool(left & ABSOLUTES) and bool(right & ABSOLUTES)
            add(both, 'pattern P2',
                'absolutes on both sides of " vs "' if both else
                'P2 needs an absolute word on BOTH sides of " vs " '
                '(unstoppable / never / always / impossible / ...) — one absolute '
                'plus an ordinary noun is P1 with decoration')
    else:
        add(False, 'pattern', f'pattern "{pattern}" is not P1 or P2')
    # description: 40-60 words, counted from the fenced block
    if desc is None:
        add(False, 'description', 'no fenced description block in the metadata file')
    else:
        words = len(desc.split())
        ok = 40 <= words <= 60
        detail = f'{words} words (needs 40-60)'
        if 'description-words' in H:
            try:
                if int(H['description-words']) != words:
                    ok = False
                    detail += f' — header declares {H["description-words"]}, block has {words}'
            except ValueError:
                ok = False
                detail += ' — header "description-words" is not a number'
        add(ok, 'description words', detail)
        tags_in_desc = re.findall(r'#[A-Za-z0-9_]+', desc)
        ok = len(tags_in_desc) <= 3
        detail = f'{len(tags_in_desc)} hashtag(s) in the description (max 3)'
        if 'hashtags' in H:
            try:
                if int(H['hashtags']) != len(tags_in_desc):
                    ok = False
                    detail += f' — header declares {H["hashtags"]}'
            except ValueError:
                ok = False
        add(ok, 'hashtags', detail)
        # hashtags live in the description only
        outside = text.replace(desc, '')
        stray = [t for ln in outside.splitlines() if not ln.lstrip().startswith('#')
                 for t in re.findall(r'#[A-Za-z][A-Za-z0-9_]*', ln)]
        add(not stray, 'hashtags only in description',
            f'stray hashtag(s) outside the description: {", ".join(stray)}' if stray
            else 'none outside the description block')
    # tags field: 5-8 (tags are not hashtags)
    tags = [t.strip() for t in H.get('tags', '').split(',') if t.strip()]
    add(5 <= len(tags) <= 8, 'tags count', f'{len(tags)} tags (needs 5-8)')
    # cover: exists, exactly 1080x1920; emit the shelf preview
    cover_rel = H.get('cover', '')
    shelf_note = None
    if not cover_rel:
        add(False, 'cover', 'no "cover:" in header')
    else:
        cover = (project_dir / cover_rel)
        if not cover.exists():
            alt = md_path.parent / cover_rel
            if alt.exists():
                cover = alt
        if not cover.exists():
            add(False, 'cover', f'{cover_rel} not found')
        else:
            size = jpeg_size(cover)
            if size is None:
                add(False, 'cover', f'{cover_rel} is not a readable JPEG')
            else:
                add(size == (1080, 1920), 'cover size',
                    f'{cover_rel} is {size[0]}x{size[1]} (must be 1080x1920)')
                if '-cover.' in cover.name:
                    shelf = cover.with_name(cover.name.replace('-cover.', '-cover-shelf.'))
                else:
                    shelf = cover.with_name(cover.stem + '-shelf' + cover.suffix)
                try:
                    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(cover),
                                    '-vf', 'scale=180:320', str(shelf)],
                                   check=True, timeout=60)
                    shelf_note = f'shelf preview written: {shelf} (180x320) — a human ' \
                                 'must read it (every word + hero + object at a glance)'
                except Exception as e:
                    shelf_note = f'shelf preview NOT generated ({e}) — make it by ' \
                                 'hand: ffmpeg -i cover -vf scale=180:320'
    # shelf attestation
    add(H.get('shelf', '').lower() == 'pass', 'shelf test',
        'attested "shelf: pass"' if H.get('shelf', '').lower() == 'pass' else
        'not attested — read the 180x320 preview, then set "shelf: pass"')
    return R, shelf_note

def main(argv=None):
    args = [a for a in (argv if argv is not None else sys.argv[1:])]
    if len(args) != 1:
        print('usage: metadata_check.py <project>', file=sys.stderr)
        return 2
    P = Path(args[0])
    if P.is_file() and P.suffix == '.md':
        md_files = [P]
        project_dir = P.parent.parent if P.parent.name == 'renders' else P.parent
    elif P.is_dir():
        project_dir = P
        md_files = sorted((P / 'renders').glob('*-metadata.md'))
        if not md_files:
            print(f'ERROR: no renders/*-metadata.md under {P}', file=sys.stderr)
            return 2
    else:
        print(f'ERROR: {P} is not a project directory or metadata file', file=sys.stderr)
        return 2
    total_fail = 0
    for md in md_files:
        print(f'== {md.name} ==')
        R, shelf_note = check_project(project_dir, md)
        for ok, label, detail, warn in R:
            print(f'{"PASS" if ok else "FAIL"} {label}: {detail}')
            if warn:
                print(f'WARN {label}: {warn}')
            if not ok:
                total_fail += 1
        if shelf_note:
            print(shelf_note)
    print(f'METADATA: {"FAIL" if total_fail else "PASS"} '
          f'({total_fail} failed check(s))')
    return 1 if total_fail else 0

if __name__ == '__main__':
    sys.exit(main())
