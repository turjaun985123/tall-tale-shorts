# ANALYTICS — the post-publish note

One template, copied into `renders/<Name>-metadata.md` at publish time and
completed at ~48 h. Every field is measured, none invented.

```
## Analytics (≈48 h after posting — judge on ENGAGED views, never public count)
- Posted: <date/time> · Title pattern used: P1 | P2 · Cover shelf test: pass
- Stayed-to-watch: <x> %  → band: ≥70 reuse structure / 60–70 note / <60 HOOK FAILED
- Average Percentage Viewed (APV): <x> %
- Engaged views: <n> · Loops (if shown): <n>
- Steepest mid-video drop: at <t> s, −<x> % over <Δ> s
  → line/beat at that second: <line n + beat name, from data/lines.json —
    the line whose [start, end) contains t>
  → re-hook due? <was a ↪ loop opened within the 15 s before t?>
  → shot length there: <s> · caption state there: <chunk display
    time / authored?>
  → diagnosis (pick one): no re-hook / long shot / caption flash / grade or
    legibility / story sag (lines 2–3) / other
- ONE fix carried into the next episode's plan: <sentence — copied verbatim
  into the next plan's header>
- If Stayed-to-watch < 60 %: next episode changes line 1 / frame 0 ONLY
  — record what changed: <…>
```

Standing rules, stated once:

- The bands are creator-data heuristics, not YouTube guarantees.
- The drop→beat mapping is mechanical (a lines.json lookup — no guessing
  which line was playing at second t).
- A flop is never deleted or re-uploaded. Read the numbers, fix the next
  episode.
- The one carried fix is copied **verbatim** into the next episode's plan
  header, so the lesson cannot quietly evaporate between episodes.
