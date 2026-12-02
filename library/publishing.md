# PUBLISHING — title, cover, description, tags

The creative part stays with the author; the measurable part is a gate
(`scripts/metadata_check.py`). Draft the metadata file
`renders/<Name>-metadata.md` as you go — the five candidates and their
scores stay in it, so every choice is auditable afterwards.

## 1. Five candidate titles, scored

Draft **five** candidates: ≥2 in pattern **P1** `[Person] + [surprising
act]`, ≥2 in pattern **P2** `[Absolute A] vs [Absolute B]` — the impossible
matchup, used when the story's engine is a collision (man vs record, rule
vs exception, claim vs test) — plus 1 free-form. P2 needs genuinely
absolute words on **both** sides (unstoppable / never / always / impossible
…); one absolute + one ordinary noun is P1 with decoration.

Score each candidate on four tests; keep the best scorer; record all five
+ scores in the metadata file:

- **Pattern test:** identifiable as P1 or P2.
- **40-char onset test:** P1 — the surprising act starts at or before
  character 40; P2 — the *second* absolute starts at or before character
  40 (a matchup truncated in half is a list, not a paradox). Whole title
  ≤100 chars.
- **Spoiler test (premise in / outcome out):** the title must not contain
  the outcome. Outcome lexicon: `survived, died, won, lost, broke, broken,
  escaped, failed, worked, rescued, caught, sank, lived` — a hit fails
  UNLESS that resolution IS P1's surprising act itself ("lived without a
  head" states the act, not the ending). Human form: *could a viewer who
  reads only the title still need the video to know how it ends? If not,
  rewrite.*
- **Promise-match test:** title, cover words and line 1 promise the same
  fact in near-identical words — three surfaces, one promise.

## 2. Cover words

Derive **3–4 words** from the winning title's premise nouns — search
language, topic nouns (`MAILED TO GRANDMA`), never tease phrases
(`YOU WON'T BELIEVE THIS`).

## 3. Description and tags

- **40–60 words**; person + act (the title's premise) inside the first
  two lines.
- Ends with **at most 3 hashtags total, in the description only**
  (`#shorts` + 1–2 topic hashtags). **No hashtag ever in the title.**
- **5–8 tags** in the separate tags field (tags ≠ hashtags).

## 4. Posting rules (standing)

No best-hour delay. Never delete-and-reupload a flop — read its numbers
(analytics.md) and fix the next episode.

## 5. Cover & thumbnail craft (purpose-composed, never a dull screenshot)

Video shots are framed for motion, dialogue, and bottom captions (distant cameras, small props, empty headroom). A raw screenshot from the film or a cropped slice of a vertical frame almost always looks flat and unreadable on a phone shelf. The template ships an out-of-the-box close-up poster composer (`thumb.html` + `src/thumb.ts` `POSTER_SPEC` + `node tools/render_thumbs.mjs [Prefix]`) rendering native `1080×1920` (`-cover.jpg`, `-thumb.jpg`) and `1280×721` (`-thumb-16x9.jpg`) assets without modifying `src/shots.ts`:

1. **Three elements max (`< 1 s` read):** one close-up hero face, one oversized story object, and one silent visual contrast (curiosity gap). Never crowd the frame with small background clutter.
2. **Close-up hero emotion (`head ≥ 25–35 %` of frame height):** pull the camera tight (`fov 38–42`) on an unmistakable expression (welling tears, shock, awe, determination). The face is the click.
3. **Oversized foreground object + visual tension:** bring the signature prop into the foreground (`toon.attach(...)` or scaled 3D prop separated cleanly in Z so layered items never clip) so it reads unmistakably at `180 px` width. Pair it with visual mystery — e.g. an empty station bench seat beside two tickets, an empty plate beside saved bread, a lit porch lantern behind a tearful face — so the viewer asks *"why?"* without spoiling the ending.
4. **Depth, lighting & smooth gradient scrims:** boost rim/face fill so the hero separates cleanly from the 3D set, and grade a smooth dark atmospheric gradient behind text (never a flat bright backdrop or hard jarring cutout box).
5. **Shorts cover (`-cover.jpg`, `1080×1920`) vs vertical thumb (`-thumb.jpg`, `1080×1920` or `720×1280`):**
   - Keep face, oversized object, and cover text inside **y 420–1500** (the Shorts middle square).
   - Burn **3–4 premise words** on `-cover.jpg` with `fonts/Inter-Black.otf` in two-tone white + warm gold accent (`#F5D076`), thick `#1F1C33` border, and soft shadow (e.g. `TWO TICKETS. / ONE PROMISE.`).
   - Give `-thumb.jpg` a full vertical poster title lockup (`ANIMATED SHORT FILM` eyebrow + stacked two-tone title) cleanly below the hero and object rather than blindly scaling `-cover.jpg`.
6. **Native 16:9 widescreen poster (`-thumb-16x9.jpg`, `1280×721`):** never crop and upscale a vertical frame (`crop=1080:608` loses resolution and slices props). Render natively at `1280×721` with rule-of-thirds composition: close-up hero + oversized prop on the right two-thirds against the lit 3D scene, and the left third blended into a smooth dark gradient scrim holding stacked two-tone title typography + thin gold accent bar.
7. **180×320 shelf legibility check — a real inspection step:** `metadata_check.py` emits `renders/<Name>-cover-shelf.jpg`. Open it (and preview `-thumb-16x9.jpg` at thumbnail scale) and confirm you can read every word, the hero's emotion, the story object, and the visual curiosity hook in **≤ 2 s**. Record `shelf: pass` + reviewer in the metadata file; if anything looks small, crowded, or like a plain screenshot, tighten the camera and enlarge the prop before shipping. Frame 0 of the film is never sacrificed for a title card.

## 6. The validator

The metadata file carries a machine-readable header; the human prose
stays below it:

```
title: <the title>
pattern: P1 | P2
act: <exact substring of the title where the act / second absolute starts>
title-is-act-outcome: no | yes        (the P1 spoiler carve-out, declared)
description-words: <n>                (or the tool counts a fenced block)
hashtags: <n in description>
tags: tag1, tag2, …                   (5–8)
cover: renders/<Name>-cover.jpg
shelf: untested | pass
```

```
scripts/py scripts/metadata_check.py <project>
```

It checks: title ≤100 chars · `act` found, starting before char 40 ·
zero `#` in the title · spoiler scan (FAIL on a lexicon hit unless the
carve-out is declared, which then warns) · P2 absolutes on both sides of
` vs ` · description 40–60 words · ≤3 hashtags, all inside the
description · tags 5–8 · cover exists and is exactly 1080×1920 · writes
the 180×320 shelf JPEG next to the cover · `shelf: pass` attested for an
overall PASS. The tool verifies arithmetic and lexicon, not honesty —
the five-candidates record (§1) is the audit trail that keeps the
declarations reviewable.
