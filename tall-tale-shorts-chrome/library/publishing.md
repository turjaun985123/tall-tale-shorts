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

## 5. Cover picker

1. Candidates come from the episode's own `Wd()`-anchored reveal /
   reaction / punchline beats — pull those times from the shot list
   first, then capture full-size: `node tools/capture_native.mjs frames review/cover "<t>"`
   (the native adapter; see SKILL.md §1).
2. Hero head height ≥ **25 %** of frame height (the face is the click).
3. Hero + the story's object both visible; face, object and the burned-in
   words all inside **y 420–1500** (the crop-surviving middle square).
4. The band behind the words must be mid-luminance — not blown white, not
   crushed black; if it is, pick another frame (fix by frame choice).
   Never rely on text that exists inside the frame (small print is
   illegible at shelf size): the 3–4 burned-in words carry the topic.
5. Same series template every episode (background treatment, font, band
   position) — compare against the previous episode's cover file.
6. Text is composited by code only — the spec lives here: burn the
   3–4 cover words onto the chosen frame with ffmpeg `drawtext` (Inter
   Black, white fill, black border, centred inside y 420–1500), then
   derive the 2160×3840 upload copy and the 720×1280 thumb from the
   finished 1080×1920 cover with an ffmpeg scale. No hand-lettered
   text, no image-editor burns.
7. **180×320 legibility test — a check step, not a hope.** The validator
   (§6) emits `renders/<Name>-cover-shelf.jpg`. A reviewer opens it and
   must, at first glance in ≤2 s: read every burned-in word AND identify
   the hero + the story object. Record `shelf: pass` + reviewer in the
   metadata file. Fail → different frame or fewer/larger words, retest.
   Frame 0 is never sacrificed for the cover (no title-card frame).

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
