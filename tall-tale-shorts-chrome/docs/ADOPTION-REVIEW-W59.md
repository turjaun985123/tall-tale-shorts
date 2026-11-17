> **STAGED CLASSIFICATION — B2-07 (Chrome-replacement wave, Batch 2): HISTORICAL RECORD.**
> This adoption review describes the pre-adoption, opt-in era (Chrome as renderer of record,
> the native backend invisible from SKILL.md, gaps G1–G8). Its state was superseded first by
> adoption (2026-11-15) and then by the Chrome-replacement wave (user order 2026-11-15 18:53
> +06): native is now the default and only production renderer. Preserved **verbatim** below
> (banner excepted) as the historical record. Current operator docs: `docs/NATIVE-BACKEND.md`,
> `template/tools/CAPTURE-NATIVE.md`.
>
# W59 — Adoption review of the skill work copy

Seat W59, 2026-11-14. Subject: this wiring tree
(`~/workspace/talerender-skill-wiring`) read as an adopter would read
it, against the shipped skill (`~/workspace/custom-skills/tall-tale-shorts`,
read-only reference). This document is the only file written; nothing
else was modified, nothing is committed.

**State note (read first).** Two sibling seats landed *during* this
review: W53 rewrote `docs/NATIVE-BACKEND.md` (mtime 07:49 UTC) and
W54 rewrote `template/tools/capture_native.mjs` (mtime 07:50 UTC),
after my first reads of both. Every verdict below is against the
**post-W53/W54 tree** (adapter 434 lines; backend doc 249 lines,
with its "Corrected — W53" section), re-read in full. Where the
pre-fix state matters, it is named as such.

---

## 1. Drift — the copy is still the shipped skill, plus 7 files

**Verdict: 0 files differ.** A full recursive `diff -rq` of the two
trees (1,663 files in the shipped skill, 1,670 in the work copy,
`node_modules` included), run twice — before and after the W53/W54
landings — reports **no "differ" line for any common file** and
nothing that exists only in the shipped skill. `SKILL.md`,
`template/tools/capture.mjs`, `scripts/selftest.sh`, the whole
`library/`, `template/` and `scripts/` trees are byte-identical.

The only differences are the wave's additions, exactly the 7 files
expected:

| Added path | Origin |
|---|---|
| `template/tools/capture_native.mjs` | W33 (adapter), W54 (hardening) |
| `template/tools/CAPTURE-NATIVE.md` | W33 |
| `tools/selftest_native.sh` | W35 |
| `tools/SELFTEST-NATIVE.md` | W35 |
| `docs/NATIVE-BACKEND.md` | W34, reconciled W43, corrected W53 |
| `docs/NATIVE-BACKEND-SKILL-PATCH.md` | W34 |
| `docs/DRY-RUN-W44.md` | W44 |

Two structural notes: the additions create **two directories the
shipped skill does not have** — a skill-root `docs/` and a
skill-root `tools/` (the shipped skill keeps skill-level code in
`scripts/` and prose in `library/`). The `template/tools/` pair is
the only addition that lands inside an existing directory.

---

## 2. Coherence — docs and code agree (post-W43/W53/W54)

Checked first-hand: the adapter source, `CAPTURE-NATIVE.md`,
`NATIVE-BACKEND.md`, the patch proposal, the selftest pair.

**Selection rule — consistent everywhere.** Code (adapter header +
the `RENDERER_SEL` guard): the adapter runs when `RENDERER` is
unset or `native`, refuses with exit 2 under any other explicit
value, and nothing routes `capture.mjs` traffic to it.
`NATIVE-BACKEND.md`, the patch proposal's text, and
`CAPTURE-NATIVE.md`'s Selection section all state the same rule.
One exception, listed as gap G8: `CAPTURE-NATIVE.md`'s Environment
table row for `RENDERER` ("Unset = Chrome default (use
`capture.mjs`)") describes the *pipeline* default and reads, in
the adapter's own reference, as if the adapter refused when
unset. It does not.

**Modes parity — code, both docs, one table.** `check` /
`frames` / `video` implemented and gated; `sheet` partial —
`sheetMode` calls `renderRanges` with **no telemetry gate**,
which is deliberate and disclosed in the mode's own closing
output and in `CAPTURE-NATIVE.md` (W44's F2), not a silent
bypass; `cues` / `castsheet` / `preview` refuse with exit 1 and
name the Chrome command (verified in code's `REFUSALS` map and
in W44's dry-run transcripts); unknown mode exits 2; explicit
non-native `RENDERER` exits 2. The CLI shapes match
`capture.mjs`'s real ones (verified against its header:
`frames <dir> "<t,…>"`, `sheet <out> [step] [cols]`) — it is
`SKILL.md`'s one-line shorthand (`frames 12.5 out.jpg`) that
matches neither tool, a pre-existing shipped-skill looseness,
not an adapter divergence.

**Gate semantics — consistent, and W54's fixes are real.**
The film-telemetry verdict is a stdout line, never an exit code,
in code (`runTelemetry`) and in both docs. Post-W54 the parser
tests `CHECK FAILED` **before** `CHECK OK` (F1 fixed, comment
cites it); cached frames are no longer trusted by existence —
`pngCheck` (PNG signature + IHDR dimensions + closing IEND, the
tail test catching hard-kill truncations) runs over the cache
before rendering (corrupt frames are deleted and re-rendered)
and again after (F3 fixed); `frames` stages and then counts and
verifies its copies (F4 fixed); pre-validation accumulates
across the manifest and data stages (F10 fixed). One distinction
an adopter must not blur, which the docs keep correctly apart:
the *per-shot* telemetry the smoke test drives (`--telemetry
ab1…`) **does** return verdict exit codes (0/1/2), while
`--film-telemetry` never does.

**Finishing — verbatim parity, as documented.** Master: x264
slow CRF 18, `-threads 4`, BT.709 tags + `x264-params` triple,
AAC 256k; draft: veryfast CRF 23, AAC 192k; `data/mix.wav` cut
with `-ss`/`-t` when present, announced `SILENT` fallback when
not; `.part.mp4` renamed only on a zero ffmpeg exit. Code,
`CAPTURE-NATIVE.md`, and `NATIVE-BACKEND.md` agree, including
that the adapter follows `capture.mjs`, not the repo's
`film/finish.sh`.

**Status honesty — now consistent with the repo's own record.**
Pre-W53, `NATIVE-BACKEND.md` claimed the native path was "proven
end-to-end … telemetry CHECK OK, per-shot A/B + MP4 evidence in
`docs/integration/`" — false against the tree (the repo's
integration README still lists the proof as `TBD-PROOF`;
`WAVE-RECORD.md` states no completed full-film verdict exists; a
search of the repo finds no MP4 and no A/B report). W53's
correction — which landed during this review, citing REVIEW-W50
finding C2 — now states what exists (bridge complete and
validator-clean 7/7, pre-validation passing on real data, gate
proven fail-closed in the failing direction only) and names the
proof **pending**: no full 1,811-frame render, no whole-film
verdict, no A/B table, no MP4 yet. The doc, as it now stands,
agrees with the repo. Any adoption decision taken from the
pre-W53 text should be re-taken from the corrected one.

**SKILL.md discoverability — an operator following SKILL.md
alone would never learn the native path exists.** The shipped
`SKILL.md` (byte-identical here) contains no mention of the
native backend, TaleRender, or `capture_native.mjs` (a grep for
`native|talerender` finds only the substring inside
"alternatives"). Since `SKILL.md` is the file the skill itself
designates "the operating core — read it fully, every time,"
the backend is invisible until the patch proposal is applied.
The proposal's insertion point was verified against
`SKILL.md` itself (the copy in this tree, byte-identical to the
shipped skill's): the anchor line (`node tools/capture.mjs
video renders/x.mp4 …`, §1) and the "More tools (skill-level):"
paragraph that follows it are both present, in that order.
*[Sentence completed by W72, 2026-11-14: this file reached the
restoration seat ending mid-sentence at "against". The
completion states only what the patch proposal specifies and
what W72 re-verified first-hand against `SKILL.md`.]*
...[truncated 6151 chars]

---

## Restoration note (W72, 2026-11-14)

**§§3–4 restored 2026-11-14 by W72 from W59's completion
report + W64/W65 fix records; summary-grade where noted.**

This file reached W72 truncated: it held §1 and §2 only, and
§2's final sentence ended mid-sentence at "…was verified
against " (131 lines, 6,579 bytes). W64 and W65 had each found
the same truncation independently when they came to read the
gap list, and executed their fixes from their briefs instead.
The reconstruction below rests on the surviving records: W59's
completion report (as reflected in the repo's
`docs/integration/FINAL-REPORT.md` §4.4, which was written from
it), the W64/W65 fix notes in `template/tools/CAPTURE-NATIVE.md`,
`docs/NATIVE-BACKEND.md` and `docs/DRY-RUN-W44.md`, and §2's own
inline statement of gap G8 above. §1 and the surviving part of
§2 are unaltered; §2's truncated final sentence was completed
by W72 and is bracketed as such.

**What is lost:** the original wording of §§3–4 in full, and
the topics of two of the eight gaps — the numbers G3, G4 and
G6 survive nowhere with topics attached (one attested topic,
"the selftest's home", belongs to one of them; see §4). Those
two topics are recorded below as lost rather than reconstructed.

## 3. Adoption path (restored, summary-grade)

W59's framing, as carried into the repo's final report:
**adoption is the user's decision, and adoption is not
defaulting.** The backend is adopted as an opt-in alternative;
Chrome remains the default and the renderer of record, and the
native backend becomes the default only on accepted end-to-end
proof (which §2 records as still pending). The decision itself
— adopt now as opt-in, or wait for the proof — was left open by
the review and is still open at this restoration.

The mechanical path the review set out:

1. **Copy the 7 wave additions** (the table in §1) from this
   work copy into the shipped skill tree at the same paths.
   Two of them land in directories the shipped skill does not
   have — a skill-root `docs/` and a skill-root `tools/`; the
   `template/tools/` pair lands in an existing directory.
2. **Apply the SKILL.md patch** proposed in
   `docs/NATIVE-BACKEND-SKILL-PATCH.md`: one additive paragraph
   in §1 of `SKILL.md`, after the `capture.mjs video` command
   line, removing and altering nothing (insertion point as
   verified at the end of §2 above). Without this step the
   backend stays invisible to an operator reading `SKILL.md`
   alone.
3. **Gate it with the native selftest:** `tools/selftest_native.sh`
   is the adoption gate, invoked from `scripts/selftest.sh` at
   the point `tools/SELFTEST-NATIVE.md` proposes (after the
   Chrome gates, with its exit-code treatment: SKIP /
   ENV-BLOCKED do not fail the selftest; FAIL does).
4. **Provision the binary before first use**, per gap G1's fix:
   a current CI-artifact binary at a stable path named by
   `TALERENDER_BIN`, with the binary↔bridge era-pairing check —
   never the repo-checkout discovery fallback, which silently
   selected a stale build in every local wave run.

## 4. Adoption gaps G1–G8 (restored; status at 2026-11-14)

| Gap | Summary (as recovered) | Status |
|---|---|---|
| G1 | Binary provisioning + era pairing: no documented route to a current binary, and the adapter's discovery fallback silently selected the stale repo-root build in every local run | **FIXED by W64** — provisioning commands, stable `TALERENDER_BIN` placement and a currency check in `template/tools/CAPTURE-NATIVE.md`; era-pairing rule also in `docs/NATIVE-BACKEND.md` |
| G2 | No retrofit instructions: nothing told an operator how to add the native path to an existing project | **FIXED by W65** — "Adding the native path to an existing project" section in `docs/NATIVE-BACKEND.md` (bridge-packager route; binary first, bridge second, `RENDERER=native` last) |
| G3 | **Unrecovered** — see note below | — |
| G4 | **Unrecovered** — see note below | — |
| G5 | Review freshness: `docs/DRY-RUN-W44.md` predates the W54 hardening, so its pre-fix findings read as the adapter's current state | **FIXED by W65** — status header at the top of `docs/DRY-RUN-W44.md` (F1/F3/F4/F10 FIXED by W54; F2/F5–F9 OPEN, one line each) |
| G6 | **Unrecovered** — see note below | — |
| G7 | No version discipline: no version/CHANGELOG step anywhere for the adapter | **FIXED by W65** — Provenance / version block in `template/tools/CAPTURE-NATIVE.md`: contract version = the manifest format it validates (`talerender-film` v1); on adoption the shipped copy is stamped under the skill's own version discipline |
| G8 | `CAPTURE-NATIVE.md`'s Environment table row for `RENDERER` ("Unset = Chrome default (use `capture.mjs`)") described the pipeline default and read as if the adapter refused when unset; it does not (stated inline in §2 above) | **FIXED by W64** — row corrected in `template/tools/CAPTURE-NATIVE.md` to state the adapter's actual behaviour |

**Note on G3/G4/G6.** No surviving record in the work copy or
the repo attaches a topic to these three numbers. One further
gap topic *is* attested: the repo's final report (§4.4),
summarising W59's list, names "the selftest's home" alongside
G1, G2 and G7's topics — the selftest pair lives in the new
skill-root `tools/`, while the shipped skill keeps skill-level
code in `scripts/`, and `SELFTEST-NATIVE.md` itself proposes an
invocation point inside `scripts/selftest.sh`. That topic
belongs to one of G3/G4/G6, but which one is not recoverable.
The remaining two topics are lost outright and are not guessed
at here. (Do not confuse these numbers with the unrelated
G-numbers in the repo's `WAVE-RECORD.md`, which belong to an
earlier data-format gap register.)
