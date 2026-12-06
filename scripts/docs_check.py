#!/usr/bin/env python3
"""Docs gate (P2, ROADMAP-V7 §4.6; b2-19 P4/P5) — the mechanism that keeps
the D5 class (docs claiming what the code does not do) from recurring.

Legs:
  0. tests/02/verify_docs.py must PASS (identifier existence scopes A/A0/B,
     the verbatim honesty blockquote, the 7 modes). Its Scope B carries an
     EXTERNAL_IDENTS allowlist for fields of artefacts produced outside
     this skill (e.g. the skeleton report's `owes`) — printed every run.
  1. Claims registry (docs/claims.json):
     - every entry's anchor quotes must appear VERBATIM in their files;
     - retire_check tripwires: a symbol-absent check FAILS when the
       retiring symbol appears in the listed corpus (the label may have
       outlived its fix); a symbol-present check FAILS when a guarded
       landed-claim's evidence symbol vanishes; a census check re-runs
       library_check.py and FAILS when its recount disagrees with the
       registry snapshot; manual checks are printed as wave-close review
       items (the gate does not pretend to automate them);
     - tracked_stale records: known-stale text quoted in an entry is
       reported as TRACKED-STALE while present (non-failing, counted);
       if it disappears (fixed) without the registry being updated, the
       gate FAILS — a stale label can neither persist silently nor be
       fixed silently.
  2. Unregistered-label scan: every line of the standing doc set
     (SKILL.md, STYLE.md, README.md, QUICKSTART.md, library/**/*.md) that
     uses label vocabulary (approximation / placeholder / stand-in /
     not landed / pending …) must be covered by a registry anchor or
     tracked-stale quote for that file, or by a reviewed EXCLUSIONS entry
     below. library/index.json is scanned per item: an item whose text
     fields use the vocabulary must be named in some entry's index_items.
     CHANGELOG.md (append-only release history) and docs/ (dated review
     artefacts mixed with standing docs) are NOT scanned — the gate
     guards the set an agent reads as current truth.
  3. version_identity (P2 Seat 11 design, p2-11 §3.3): SKILL.md's
     frontmatter `version:` is the SINGLE hand-written stamp. The gate
     asserts mechanically that every other declared identity surface
     agrees with it: CHANGELOG.md's top `## vX` release heading (a
     required derived surface — a bump prepends a new heading), and
     any literal restatement of the form `**Version X**` in SKILL.md
     or `**Current version: X**` in README.md, if present, must equal
     the stamp (the standing text of both is a reference to the
     frontmatter, carrying no literal). SKILL.md.orig — a stray
     duplicate carrying a second identity — must not exist.
     Class B (historical/provenance mentions, incl. library/index.json
     `since` fields and the "v6 layer" name), Class C (format/schema
     versions) and Class D (toolchain pins and external dependencies)
     are NEVER compared to the stamp (p2-11 §2.3–2.5).
  4. Word budget: SKILL.md must be <= 3,500 words by the Python
     str.split() counter (the counter this gate names in its output;
     GNU wc -w reads ~202 lower on this file — p2-11 §1.1). Report-only
     counting is the verify_docs failure mode; here excess FAILS.

Exit 0 = DOCS_CHECK: PASS. Exit 1 = DOCS_CHECK: FAIL with each failure
named. Run from anywhere; the skill root is this file's parent's parent.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PY = sys.executable

VOCAB = re.compile(
    r"approximation|approximate|placeholder|stand-in|"
    r"not landed|has not landed|not yet landed|\bpending\b",
    re.I,
)
# Vocabulary note: the unhyphenated phrase "stand in" is deliberately NOT
# matched — its only in-tree hit is ordinary English ("'absorb' stand in
# place", landFrom's param description in library/index.json), while every
# actual stand-in label uses the hyphenated form.

# Reviewed exclusions for the line scan: line-substring -> why it is not a
# capability label. Printed count on every run; keep this list short —
# anything that IS a label belongs in docs/claims.json instead.
EXCLUSIONS = {
    "never placeholder art": "LIBRARY.md previewClip field definition: a "
    "prohibition on placeholder art for a field that is recorded only when "
    "a real render exists — a rule, not a capability label.",
}

failures = []
tracked_stale_live = 0
manual_items = []


def word_in(identifier: str, text: str) -> bool:
    return re.search(
        r"(?<![A-Za-z0-9_$])" + re.escape(identifier) + r"(?![A-Za-z0-9_$])", text
    ) is not None


def corpus_for(files):
    text = ""
    for rel in files:
        p = ROOT / rel
        if p.is_dir():
            for f in sorted(p.rglob("*.ts")):
                text += f.read_text(errors="ignore")
        elif p.is_file():
            text += p.read_text(errors="ignore")
    return text


# ------------------------------------------------------------ leg 0
print("== Leg 0: tests/02/verify_docs.py ==")
vd = subprocess.run(
    [PY, str(ROOT / "tests/02/verify_docs.py")],
    capture_output=True, text=True, cwd=ROOT,
)
for line in vd.stdout.splitlines():
    if line.startswith(("== Scope B", "  checked=", "VERIFY_DOCS")):
        print("  " + line.strip())
if vd.returncode != 0:
    failures.append("leg 0: verify_docs.py FAILED (see its own output)")
    print(vd.stdout)
else:
    print("  verify_docs: PASS")

# ------------------------------------------------- leg 1: the registry
print("== Leg 1: claims registry (docs/claims.json) ==")
registry = json.loads((ROOT / "docs/claims.json").read_text())
entries = registry["entries"]
covered_quotes = {}   # file -> set of quotes (anchors + tracked stale)
covered_index_items = set()
for e in entries:
    for a in e.get("anchors", []):
        covered_quotes.setdefault(a["file"], set()).add(a["quote"])
        target = ROOT / a["file"]
        if not target.is_file() or a["quote"] not in target.read_text(errors="ignore"):
            failures.append(
                f"registry [{e['id']}]: anchor NOT FOUND in {a['file']}: {a['quote']!r}"
            )
    covered_index_items.update(e.get("index_items", []))
    for s in e.get("tracked_stale", []):
        covered_quotes.setdefault(s["file"], set()).add(s["quote"])
        target = ROOT / s["file"]
        if target.is_file() and s["quote"] in target.read_text(errors="ignore"):
            tracked_stale_live += 1
            print(f"  TRACKED-STALE [{e['id']}] in {s['file']}: {s['note']}")
        else:
            failures.append(
                f"registry [{e['id']}]: tracked-stale text in {s['file']} is GONE "
                f"but the registry still records it — update the entry in the "
                f"same commit as the text fix: {s['quote']!r}"
            )
    rc = e.get("retire_check", {})
    rtype = rc.get("type")
    if rtype == "symbol-absent":
        if word_in(rc["symbol"], corpus_for(rc["files"])):
            failures.append(
                f"registry [{e['id']}]: retiring symbol {rc['symbol']!r} now "
                f"EXISTS in {rc['files']} — the label may have outlived its "
                f"fix; update the docs and this entry together"
            )
        else:
            print(f"  [{e['id']}] symbol-absent {rc['symbol']!r}: still absent (label live)")
    elif rtype == "symbol-present":
        if not word_in(rc["symbol"], corpus_for(rc["files"])):
            failures.append(
                f"registry [{e['id']}]: guarded evidence symbol {rc['symbol']!r} "
                f"MISSING from {rc['files']} — a landed-claim's evidence vanished"
            )
        else:
            print(f"  [{e['id']}] symbol-present {rc['symbol']!r}: present (guard holds)")
    elif rtype == "census":
        lib = subprocess.run(
            [PY, str(ROOT / "scripts/library_check.py")],
            capture_output=True, text=True, cwd=ROOT,
        )
        m = re.search(
            r"PREVIEWS: (\d+) rendered / (\d+) exempt \(non-visual[^)]*\) / "
            r"(\d+) exempt-with-reason[^/]*/ (\d+) pending",
            lib.stdout,
        )
        mi = re.search(r"LIBRARY OK \((\d+) items\)", lib.stdout)
        ms = re.search(r"PREVIEW SHEETS: (\d+)/(\d+)", lib.stdout)
        if not (m and mi and ms):
            tail = "\n".join((lib.stdout + lib.stderr).splitlines()[-40:])
            failures.append(f"registry [{e['id']}]: could not parse library_check census\n"
                            f"--- library_check output (tail) ---\n{tail}")
        else:
            recount = {
                "items": int(mi.group(1)),
                "rendered": int(m.group(1)),
                "exempt_nonvisual": int(m.group(2)),
                "exempt_with_reason": int(m.group(3)),
                "pending": int(m.group(4)),
                "preview_sheets": f"{ms.group(1)}/{ms.group(2)}",
            }
            if recount != e["census"]:
                failures.append(
                    f"registry [{e['id']}]: census drift — registry {e['census']} "
                    f"vs recount {recount}; refresh the snapshot (numbers only) "
                    f"or fix the drift it names"
                )
            else:
                print(f"  [{e['id']}] census recount matches registry: {recount}")
    elif rtype == "manual":
        manual_items.append(e["id"])
        print(f"  [{e['id']}] retire_check: MANUAL — wave-close review item")
    else:
        failures.append(f"registry [{e['id']}]: unknown retire_check type {rtype!r}")
print(f"  registry entries: {len(entries)} "
      f"(anchors checked: {sum(len(e.get('anchors', [])) for e in entries)}, "
      f"tracked-stale live: {tracked_stale_live}, manual retire checks: {len(manual_items)})")

# ------------------------------------------- leg 2: unregistered labels
print("== Leg 2: unregistered-label scan (standing doc set + index.json) ==")
scan_files = [ROOT / "SKILL.md", ROOT / "STYLE.md", ROOT / "README.md",
              ROOT / "QUICKSTART.md"]
scan_files += sorted((ROOT / "library").rglob("*.md"))
uncovered = []
excluded_lines = 0
for f in scan_files:
    rel = str(f.relative_to(ROOT))
    quotes = covered_quotes.get(rel, set())
    for lineno, line in enumerate(f.read_text(errors="ignore").splitlines(), 1):
        if not VOCAB.search(line):
            continue
        if any(q in line for q in quotes):
            continue
        if any(x in line for x in EXCLUSIONS):
            excluded_lines += 1
            continue
        uncovered.append(f"{rel}:{lineno}: {line.strip()[:110]}")
for u in uncovered:
    failures.append(f"unregistered label: {u}")

idx = json.loads((ROOT / "library/index.json").read_text())
idx_items = idx["items"] if isinstance(idx, dict) else idx
idx_vocab_items = []
for it in idx_items:
    def walk(v):
        if isinstance(v, str):
            return bool(VOCAB.search(v))
        if isinstance(v, list):
            return any(walk(x) for x in v)
        if isinstance(v, dict):
            return any(walk(x) for x in v.values())
        return False
    if any(walk(v) for k, v in it.items() if k != "id"):
        idx_vocab_items.append(it.get("id"))
        if it.get("id") not in covered_index_items:
            failures.append(
                f"unregistered label in library/index.json item {it.get('id')!r} "
                f"(not named in any registry entry's index_items)"
            )
print(f"  doc lines with label vocabulary: all covered except {len(uncovered)} uncovered "
      f"({excluded_lines} reviewed-exclusion line(s))")
print(f"  index.json items with label vocabulary: {idx_vocab_items} "
      f"(registered coverage: {sorted(covered_index_items)})")

# ------------------------------------- leg 3: version_identity (single stamp)
print("== Leg 3: version_identity (frontmatter = single stamp) ==")
WORD_BUDGET = 3500
skill_text = (ROOT / "SKILL.md").read_text()
stamp = None
fm = re.search(r"^---\n(.*?)\n---", skill_text, re.S)
if fm:
    mv = re.search(r"^version:\s*(\S+)\s*$", fm.group(1), re.M)
    if mv:
        stamp = mv.group(1)
if not stamp:
    failures.append("version_identity: no `version:` field in SKILL.md frontmatter")
else:
    print(f"  frontmatter stamp: {stamp}")
    cl = (ROOT / "CHANGELOG.md").read_text()
    mh = re.search(r"^## v(\d+(?:\.\d+)*)", cl, re.M)
    if not mh:
        failures.append("version_identity: CHANGELOG.md has no top `## vX` heading")
    elif mh.group(1) != stamp:
        failures.append(
            f"version_identity: CHANGELOG top heading v{mh.group(1)} != "
            f"frontmatter stamp {stamp}"
        )
    else:
        print(f"  CHANGELOG top heading: v{mh.group(1)} == stamp")
    readme_text = (ROOT / "README.md").read_text()
    for pat, name, text in (
        (r"\*\*Version (\d+(?:\.\d+)*)\*\*", "SKILL.md body version line", skill_text),
        (r"\*\*Current version: (\d+(?:\.\d+)*)\*\*", "README current-version line", readme_text),
    ):
        for mm in re.finditer(pat, text):
            if mm.group(1) != stamp:
                failures.append(
                    f"version_identity: {name} says {mm.group(1)} != "
                    f"frontmatter stamp {stamp}"
                )
            else:
                print(f"  {name}: {mm.group(1)} == stamp")
    if (ROOT / "SKILL.md.orig").exists():
        failures.append(
            "version_identity: SKILL.md.orig exists — a stray duplicate "
            "carrying a second identity surface; delete it"
        )
    else:
        print("  SKILL.md.orig: absent (no stray identity)")

# ------------------------------------------- leg 4: SKILL.md word budget
print("== Leg 4: SKILL.md word budget (Python str.split() counter) ==")
n_words = len(skill_text.split())
print(f"  SKILL.md = {n_words} words (budget {WORD_BUDGET}, Python split() counter)")
if n_words > WORD_BUDGET:
    failures.append(
        f"word budget: SKILL.md is {n_words} words by the Python split() "
        f"counter, over the {WORD_BUDGET} budget — move era detail to the "
        f"deep docs (p2-11 §3.2), do not pad the router"
    )

# ------------------------------------------------------------- verdict
print(f"\nManual wave-close review items (retire checks the gate cannot automate): "
      f"{manual_items}")
print(f"Tracked-stale records still live: {tracked_stale_live} "
      f"(each must shrink toward 0; see Leg 1 lines)")
if failures:
    print("DOCS_CHECK: FAIL")
    for f_ in failures:
        print("  -", f_)
    sys.exit(1)
print("DOCS_CHECK: PASS — verify_docs green, registry anchors + tripwires hold, "
      "no unregistered labels, version identity single-stamped, SKILL.md in budget")
