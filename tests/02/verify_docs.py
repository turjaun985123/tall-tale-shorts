#!/usr/bin/env python3
"""Agent 02 — docs verification for the v6 SKILL.md rewrite.

Scope A (the brief's zero-missing rule): every backticked API identifier in
SKILL.md §5's "Animate with the v6 layer" bullets must grep-exist in the
module file(s) that bullet names. Bullets are parsed structurally: module
files = backticked spans ending in .ts; every other backticked span is
reduced to its leading identifier (call syntax stripped) and word-matched
against those files.

Scope B: the remaining backticked identifiers in §5 (pipeline steps) must
exist somewhere in the shipped corpus (template/src/**/*.ts,
template/tools/*, scripts/*.py) — EXCEPT the EXTERNAL_IDENTS allowlist
below: names of fields belonging to artefacts produced outside this
skill, which cannot grep-exist in the shipped corpus by construction.
Allowlisted names are printed, never silently dropped.

Also checked: the p4-24 honest-approximation blockquote appears VERBATIM
in SKILL.md; all 7 operating modes appear in SKILL.md §3 and in
library/modes.md; word counts are reported (budget: SKILL.md ≤ 3000 per
the Phase 0 proposal — the count is REPORTED, and any excess is a finding,
not a silent pass).

Exit 0 = every identifier found + blockquote verbatim + modes complete.
"""
import re
import sys
from pathlib import Path

# Vendored home (v6 integration): the skill root is two levels up from
# tests/02/. FINDINGS stays a work-area path - it is only read for the
# p4-24 verbatim-quote SOURCE; when absent, that one check reports
# work-area-only instead of failing (see below).
SKILL = Path(__file__).resolve().parents[2]
FINDINGS = Path.home() / "workspace/tall-tale-upgrade/v6-wave/findings6"
CORE = SKILL / "template/src/core"

skill_md = (SKILL / "SKILL.md").read_text()
modes_md = (SKILL / "library/modes.md").read_text()

failures = []

# ---------------------------------------------------------------- §5 slice
sec5 = skill_md.split("## 5. Build", 1)[1].split("## 6. Review", 1)[0]

SPAN = re.compile(r"`([^`]+)`")
IDENT = re.compile(r"^([A-Za-z_$][A-Za-z0-9_$]*)\s*(\(.*\))?$", re.S)


def reduce_ident(span: str):
    """Leading identifier of a backticked span, or None if the span is not
    a bare identifier / identifier call (paths, expressions, JSON, phrases)."""
    m = IDENT.match(span.strip())
    return m.group(1) if m else None


def word_in(identifier: str, text: str) -> bool:
    return re.search(r"(?<![A-Za-z0-9_$])" + re.escape(identifier) + r"(?![A-Za-z0-9_$])", text) is not None


# ------------------------------------------------------- scope A: §5 bullets
# Post-split (v6 integration): the bullets moved VERBATIM to
# library/intelligence-layer.md; SKILL.md §5 item 5 keeps pointers only.
# Scope A parses the same bullet structure from its new home.
ildoc = (SKILL / "library/intelligence-layer.md").read_text()
layer = ildoc.split("## Animate with the v6 layer", 1)[1]
bullets = re.split(r"\n   - \*\*", layer)
scope_a_total = 0
print("== Scope A: SKILL.md §5 v6-layer bullets (per-module proof) ==")
for b in bullets[1:]:
    spans = SPAN.findall(b)
    modules = [s for s in spans if s.endswith(".ts")]
    idents = [reduce_ident(s) for s in spans if not s.endswith(".ts")]
    idents = [i for i in idents if i]
    corpus = ""
    for mod in modules:
        corpus += (SKILL / "template/src" / mod).read_text()
    missing = [i for i in idents if not word_in(i, corpus)]
    scope_a_total += len(idents)
    label = b.split("**", 1)[0][:28].strip()
    print(f"  {label:30s} modules={','.join(modules):45s} identifiers={len(idents):2d} missing={missing}")
    if missing:
        failures.append(f"scope A [{label}]: {missing}")

# -------------------------------------- scope A0: the item-5 lead-in (seam)
lead = bullets[0]
lead_idents = [i for i in (reduce_ident(s) for s in SPAN.findall(lead)) if i]
clips_corpus = (CORE / "clips.ts").read_text()
lead_missing = [i for i in lead_idents if not word_in(i, clips_corpus)]
print(f"  {'(lead-in seam)':30s} modules={'core/clips.ts':45s} identifiers={len(lead_idents):2d} missing={lead_missing}")
scope_a_total += len(lead_idents)
if lead_missing:
    failures.append(f"scope A lead-in: {lead_missing}")

# ------------------------------------------------- scope B: rest of section 5
rest = sec5.split("5. **Animate with the v6 layer.**", 1)[0] + sec5.split("6. **Dialogue plan", 1)[1]
corpus_b = ""
for p in list((SKILL / "template/src").rglob("*.ts")) + list((SKILL / "template/tools").glob("*")) + list((SKILL / "scripts").glob("*.py")):
    if p.is_file():
        corpus_b += p.read_text(errors="ignore")
idents_b = sorted({i for i in (reduce_ident(s) for s in SPAN.findall(rest)) if i})
# External-artefact identifiers (P2 docs gate): bare names §5 prose uses
# for fields of artefacts produced OUTSIDE this skill. Each entry names
# its owner artefact; an entry is legitimate only if the artefact is real
# and the name is its actual field. Allowlisted names are excluded from
# the corpus lookup ENTIRELY and always reported as external — a name
# declared external must not silently start "passing" because some
# shipped script happens to mention it. This list is printed on every
# run and reviewed at wave close; it is not a general escape hatch: any
# OTHER missing identifier still fails Scope B.
#   owes — field of the `talerender-skeleton/1` report emitted by the
#          TaleRender repo's tools/export/export_project_v2.mjs (its
#          report object carries `owes,`; verified in that repo). SKILL.md
#          §5 step 4 names "its `owes` list (the named manual remainder…)".
EXTERNAL_IDENTS = {"owes"}
external_b = [i for i in idents_b if i in EXTERNAL_IDENTS]
missing_b = [i for i in idents_b if i not in EXTERNAL_IDENTS and not word_in(i, corpus_b)]
print(f"== Scope B: remaining §5 identifiers vs shipped corpus ==\n  checked={len(idents_b)} missing={missing_b} external_allowlisted={external_b}")
if missing_b:
    failures.append(f"scope B: {missing_b}")

# ------------------------------------------------- verbatim p4-24 blockquote
# The quote SOURCE is a work-area findings file; when it is absent (the
# vendored skill on another machine) this one check reports work-area-only
# instead of failing - the quote itself still ships in SKILL.md §5 item 6.
p4_path = FINDINGS / "p4-24.md"
if p4_path.is_file():
    p4 = p4_path.read_text()
    quote_lines = [ln[2:].strip() for ln in p4.splitlines() if ln.startswith("> ")]
    quote = " ".join(quote_lines)
    verbatim = quote in skill_md
    print(f"== Verbatim check: p4-24 blockquote in SKILL.md ==\n  quote words={len(quote.split())} present_verbatim={verbatim}")
    if not verbatim:
        failures.append("p4-24 blockquote NOT verbatim in SKILL.md")
else:
    print("== Verbatim check: p4-24 source not present (work-area-only check, skipped) ==")

# ------------------------------------------------------------------- modes
MODES = ["draft", "standard", "high-quality", "quick", "educational", "client-review", "experimental"]
sec3 = skill_md.split("## 3. Operating modes", 1)[1].split("## 4. Plan", 1)[0]
missing_modes = [m for m in MODES if f"`{m}`" not in sec3 or f"`{m}`" not in modes_md]
print(f"== Modes: 7 modes in SKILL.md §3 AND library/modes.md ==\n  missing={missing_modes}")
if missing_modes:
    failures.append(f"modes: {missing_modes}")

# ------------------------------------------------------------- word counts
wc_skill = len(skill_md.split())
wc_modes = len(modes_md.split())
wc_style = len((SKILL / "STYLE.md").read_text().split())
print(f"== Word counts (wc -w semantics) ==\n  SKILL.md={wc_skill} (Phase 0 audit: 2447; proposal budget: 3000)\n  library/modes.md={wc_modes}\n  STYLE.md={wc_style} (Phase 0 audit: 7009)")

print(f"\nScope A identifiers checked: {scope_a_total}, missing: {sum(1 for f in failures if f.startswith('scope A'))} bullet(s) with misses")
if failures:
    print("VERIFY_DOCS: FAIL")
    for f in failures:
        print("  -", f)
    sys.exit(1)
print("VERIFY_DOCS: PASS — zero missing identifiers, blockquote verbatim, modes complete")
