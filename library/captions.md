# CAPTIONS — the contract the engine actually enforces

STYLE.md says "set caps to 2–3 word chunks" and stops. The engine
(`template/src/core/captions.ts`) demands more, and every clause below is
load-bearing: each one was found by reading the engine after a silent
failure, not by guessing. The lint (`tools/script_lint.py`, CAPS-* checks)
and the chunker (`tools/chunk_caps.py`) exist to enforce this contract
before render; this doc is so a human can keep it by hand.

## 1. The anchoring rule — every chunk must find its spoken start

Chunks are timed by searching words.json for each chunk's **first word**
(normalised: lowercase, stripped to `[a-z0-9']`). It accepts either a
literal match or a spoken-number equivalent (`73` ↔ `seventy three`,
`1914` ↔ `nineteen fourteen`). If no match exists, the renderer records a
`CAPTION ANCHOR FALLBACK` with the line, chunk, and expected word; `capture
check` fails instead of silently shifting the chunk. The lint's
**CAPS-ANCHOR** check mirrors this search before voice/render.

**Contract: the first word of every chunk must match the spoken stream
literally or through number equivalence.** Corollary: the chunk words, concatenated, must
equal the line's spoken words — any divergence (a word edited in `text`
but not in `caps`, a typo, a dropped word) misanchors every chunk after
it. script_lint's CAPS-MISMATCH is the only place this failure surfaces
early; chunk_caps `--check` verifies it after hand edits.

**Digits:** number equivalence applies during both CAPS-MISMATCH and
caption anchoring. A chunk may start with `"73 miles"` when Whisper's
timed words are `"seventy"`, `"three"`, `"miles"`; the engine anchors it
at the first word in that spoken phrase.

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

- **Width ≤850 px and fit ≥0.68 are hard.** Gate 0 uses Pillow with the
  shipped Inter Black 88 px font before TTS or Chrome. `script_lint.py`
  prints the exact measured width and fails over the threshold;
  `chunk_caps.py` splits generated chunks to stay under it. The Chrome
  `measureText()` audit remains the final renderer-specific check. The
  renderer constant `CAP.maxW` stays 960 in code — v4 projects must render
  pixel-identically — and strict capture QA remains available for the
  final branch-relative measurement.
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
  (qa-gates Gate 2), sampled on the merged audit schedule: the 0.25 s
  grid plus shot, word-anchor, cue, and transition beats (deduplicated
  within 0.03 s), not every frame. Plaques and held props have no tracked box in either
  painter today (held plates paint into the holder's canvas, plaques
  are composited textures), so they remain sheet-review-only until a
  painter tracks their boxes; the gate consumes those kinds the
  moment they are emitted.
- Captions must read on the **brightest and the darkest** tiles of the
  finished film, not on an average frame. A caption that only reads on
  mid-luminance frames is a fail (DoD gate).
- Fix legibility by frame/grade choice per shot, never by restyling the
  caption itself mid-film.
