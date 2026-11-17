# CAPTIONS — the contract the engine actually enforces

STYLE.md says "set caps to 2–3 word chunks" and stops. The engine
(`template/src/core/captions.ts`) demands more, and every clause below is
load-bearing: each one was found by reading the engine after a silent
failure, not by guessing. The lint (`tools/script_lint.py`, CAPS-* checks)
and the chunker (`tools/chunk_caps.py`) exist to enforce this contract
before render; this doc is so a human can keep it by hand.

## 1. The anchoring rule — first word exact, or the chunk shifts

Chunks are timed by searching words.json for each chunk's **first word**
(normalised: lowercase, stripped to `[a-z0-9']`). If that word is not found,
the engine **silently falls back to one word after the previous chunk's
position** (captions.ts, `buildCaptions`) — the chunk displays one word
late, captions overlap, and nothing anywhere reports it. The lint's
**CAPS-ANCHOR** check is the one normative simulation of this search
(v7 P2, b2-15 S5): it replays the engine's sequential first-word search
on the line's spoken stream and FAILs any chunk that cannot anchor, so
the silent fallback is caught before render. This section summarises
that check; the check is the contract.

**Contract: the first word of every chunk must match a spoken word exactly
(after normalisation).** Corollary: the chunk words, concatenated, must
equal the line's spoken words — any divergence (a word edited in `text`
but not in `caps`, a typo, a dropped word) misanchors every chunk after
it. script_lint's CAPS-MISMATCH is the only place this failure surfaces
early; chunk_caps `--check` verifies it after hand edits.

**Digits: equality is not anchoring.** For CAPS-MISMATCH (caps ≡ text),
digits in caps mean the spoken number word — caps `"73 miles"` ≡ text
"seventy-three miles", `"48 and a half"` ≡ "forty-eight and a half" —
and the lint's equivalence table accepts exactly this and nothing else.
But that equivalence is **not** an anchoring sanction: the engine's
first-word search has no digit equivalence, so a chunk *opening* on
`"73"` cannot anchor to the spoken token "seventy-three" and silently
shifts a word late. CAPS-ANCHOR FAILs exactly that case. Authoring
rule: digits ride **mid-chunk** (`"weighed 48"`), or the chunk opens
on the number word itself. Where the line's own *text* writes digits
("In 1914, …"), the spoken token is the digit string and a digit-led
chunk anchors normally — CAPS-ANCHOR judges against the line's own
stream, not a blanket ban on digits.

## 2. The hold rule — a chunk outlives its line by 0.25 s

A chunk normally ends when the next chunk starts. Exception (captions.ts,
the `buildCaptions` chunk-end rule):
when the next chunk belongs to **another line** and starts **more than
0.6 s after this line ends**, the chunk holds until **line end + 0.25 s**
instead of stretching across the gap. Consequences worth knowing:

- A chunk's display time is not just "until the next chunk" — long
  inter-line gaps (>0.6 s) truncate to the hold. Very short lines before a
  long pause get *less* display than the gap suggests.
- Chunk display floors (§3) are computed with this rule, not with naive
  next-start arithmetic — the capture check's `CAPTION DISPLAY (C2)`
  line aggregates the caption audit's per-chunk windows, which already
  carry this rule, against the Gate 1 bounds; under `CAP_CHECK=strict`
  a C2 violation FAILs the check (v7 P2, b2-15 S4).

## 3. The two floors — and which one wins (R5)

The skill demands **≥0.33 s per word** of caption display and **≤850 px**
rendered caption width. At the skill's own target length (≈175 words in
≈60 s) the speech itself runs at ~0.31 s/word — **both floors cannot hold
at once**, and pretending otherwise just leaves the next author to
rediscover it.

**Ruling (R5): the width floor wins.** A too-wide caption is a visible
defect on every frame it touches; a marginally fast caption is a pacing
note. So:

- **Width ≤850 px and fit ≥0.68 are hard.** Enforcement note (R1): the
  renderer constant `CAP.maxW` stays 960 in code — v4 projects must render
  pixel-identically — and the floors are enforced as a **caption audit in
  capture check** (WARN by default, FAIL under `CAP_CHECK=strict`; all v5
  test shorts must pass strict). The audit **has landed**: capture check
  prints `CAPTION AUDIT: N chunks, A/L lines authored, min fit …, max
  rendered width … px` from the renderer's own measureText metrics on
  every run. CAPS-CHUNK + CAPS-MISMATCH in the lint remain
  *pre-render* enforcement for chunk shape and caps↔text divergence
  only — the lint never measures rendered width or fit, so it does
  NOT catch the width/fit failures above; those are caught only by
  the capture check's caption audit, after a capture is spent.
- **The 0.33 s/word display floor is advisory**: aim for it (chunk display
  median ≥0.65 s per 2-word chunk, ≤20 % of chunks under 0.45 s — the
  qa-gates Gate 1 numbers), fix violations by re-chunking or splitting
  lines, but never by widening a caption past 850 px. Enforcement of the
  Gate 1 numbers themselves landed in v7 P2: the capture check prints
  them as its `CAPTION DISPLAY (C2)` line on every run — WARN outside
  strict, FAIL under `CAP_CHECK=strict`.

## 4. Chunk shape (the part STYLE does say — completed)

- Author `caps` on **every** line. No authored caps → the engine's
  auto-chunker emits ~1 word per chunk (measured on shipped episodes:
  median 1 word, 47–63 % of chunks under 0.45 s) — the flashing-caption
  failure the lint flags as CAPS-MISSING.
- **2–3 words per chunk.** A chunk of exactly 4 words fails CAPS-CHUNK
  unless it is an unsplittable proper name (≥2 consecutive capitalised
  tokens), which warns instead.
- **One-word chunks are reserved**: line 1, the final line, and deliberate
  emphasis. Elsewhere, >25 % one-word chunks fails CAPS-POP.
- Never split an atom: article+noun, preposition phrase, proper name,
  number expression, negation+verb (the chunking procedure is story.md §7).

## 5. Placement and legibility

- The caption zone is **y 1340–1550** in the 1080×1920 frame. Faces,
  plaques and held props stay out of it (the sheet review checks every
  tile — qa-gates Gate 3). Enforcement for faces landed in v7 P3
  (b2-15 M3): the capture check's `CAPTION ZONE GATE (M3)` line gates
  the telemetry's caption-zone entries whose first sampled frame is
  caption-visible — WARN by default, FAIL under `CAP_CHECK=strict`
  (qa-gates Gate 2), sampled at the telemetry's 0.25 s cadence, not
  every frame. Plaques and held props have no tracked box in either
  painter today (held plates paint into the holder's canvas, plaques
  are composited textures), so they remain sheet-review-only until a
  painter tracks their boxes; the gate consumes those kinds the
  moment they are emitted.
- Captions must read on the **brightest and the darkest** tiles of the
  finished film, not on an average frame. A caption that only reads on
  mid-luminance frames is a fail (DoD gate).
- Fix legibility by frame/grade choice per shot, never by restyling the
  caption itself mid-film.
