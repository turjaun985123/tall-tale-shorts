# OPERATING MODES — the declared field and its gate deltas

A mode is a declared `script.json` field plus a gate delta. `scripts/run.py`
validates the mode and applies its pipeline defaults; this file is the full
spec and SKILL.md §3 carries the summary table.

## Declaring a mode

```json
{ "title": "…", "tone": "funny", "mode": "quick", "lines": [ … ] }
```

- `"mode"` lives in `script.json`, beside `"tone"`. Absent = `standard`.
- Modes compose with **tone** (mode × tone: the mode says *how the work
  is run*, the tone says *what the film feels like*) and with
  `"loop": true` (a loop episode can run in any mode).
- `scripts/run.py` is the supported orchestrator. It rejects unknown modes,
  applies mode defaults, blocks restricted master renders, and records
  educational/experimental opt-in notes in `review/NOTES.md`. Direct tool
  commands remain available for debugging and do not replace the orchestrator.

## The inviolable line (Rule 9)

**No mode lowers a gate threshold, the resolution, the fps, the CRF, or
a caption floor.** Modes change exactly three things:

1. **Review depth** — which review *steps* run and how many frames are
   read (a gate that runs, runs at its full threshold).
2. **Deliverables** — whether a master is rendered, and what the
   handoff package contains.
3. **Defaults** — tone defaults, `CAP_CHECK` posture, which optional
   catalog material is in play.

A step a mode *defers* is reported as deferred (Gate 7 still records
it) — deferral is never silence, and a deferred gate is never reported
as passed.

## Gate deltas at a glance

Gates are `library/qa-gates.md` Gates 0–7. ● = run in full · ◐ = reduced
form stated in the mode's section · ○ = deferred, recorded at Gate 7 ·
— = not applicable by design (drafts are never published).

| gate | draft | standard | high-quality | quick | educational | client-review | experimental |
|---|---|---|---|---|---|---|---|
| 0 lint | ● | ● | ● | ● | ● | ● | ● |
| 1 timing | ○ | ● | ● | ● | ● | ● | ● |
| 2 check (strict) | ◐ plain check | ● | ● strict from first run | ● | ● | ● | ● |
| 3 sheet review | ◐ sheet only | ● | ● + frames at every beat | ◐ sheet + 3 spot frames | ● | ● | ● |
| 4 sound | ○ | ● | ● | ● | ● | ● | ● |
| 5 loop | ○ | ● if loop | ● if loop | ● if loop | ● if loop | ● if loop | ● if loop |
| 6 metadata | — | ● | ● | ○ deferred to handoff note | ● | ● | ○ unless shipping |
| 7 verdict record | ◐ draft record | ● | ● | ● | ● | ● | ● |

## The modes

### `draft` — exploration

For trying a topic, a voice, or a staging idea before committing.
Runs Gate 0, a plain (non-strict) check, and the contact sheet; the
deliverable is the sheet plus a short report **labelled DRAFT**. No
master is rendered, no metadata is written, and nothing in draft mode
may be published or handed off as finished — a draft that turns out
good is re-run in `standard`, not promoted. Thresholds of the steps
that run are unchanged.

### `standard` — the default

The documented path in SKILL.md, all Gates 0–7, exactly as written.
Every mode below is defined as a delta from this one. When in doubt,
this is the mode.

### `high-quality` — the release pass

Standard, plus depth: `CAP_CHECK=strict` from the *first* check (not
only at Gate 2), full-size frames read at every story beat (not only
the flagged ones), the castsheet read before the film sheet on
character-heavy episodes, and the on-master loop test plus
`measure.py` re-check treated as blocking rather than confirmatory.
Use it for episodes the user calls final, and for any re-issue of a
published episode.

### `quick` — autonomous turnaround

For the "make it and report" standing instruction. The intake funnel
collapses into the reported plan (SKILL.md §2, Autonomous mode).
Gates 0, 1, 2, 4 and 7 are mandatory and run in full. Gate 3 is reduced
to the 0.5 s / 9-column sheet plus three spot frames (frame 0, the brightest
frame, the darkest frame — the honesty core of the sheet review). Gate
6 is deferred into the handoff note, which must name it as deferred.
**Quick cuts review depth, never thresholds:** the master is still
1080×1920 / 30 fps / CRF 18, the caption floors still bind, and a FAIL
at any mandatory gate stops the episode exactly as in standard mode.

### `educational` — teaching episodes

Serious-tone defaults (bm_george, `bed`, slowPush grammar) unless the
user overrides them, with recap beats authored as ordinary lines (a
recap is script, not a feature — there is no label/diagram tooling in
the kit, and this mode does not pretend otherwise). Gate 1's pacing
bands are the standard bands. **Rule-9 clause:** if an educational
episode genuinely needs different pacing bands (slower median line,
longer holds), that is a gate change, not a mode default — it requires
the user's **explicit approval, recorded in the plan**, before the
build. Without that approval on record, the standard bands bind.

### `client-review` — approval before master

The deliverable is a **review package**, not a master: the contact
sheet, full-size frames at the story beats, and a watchable preview
of the project — the package carries a draft `video` render for watching.
All gates that can run
before a master run in full; the master renders **only after the
client approves the package**. Nothing is uploaded by the skill (the
hard rule stands) — the package changes hands by whatever route the
user chooses. Changes requested at review are ordinary correction
loops against the same project.

### `experimental` — trying the new machinery

Opt-in catalog items (`optIn: true` in `library/index.json`), new v6
modules on their first productions, and recipe/dialogue paths beyond
their proven examples are in play. Every experimental element used is
**named in the episode's `review/NOTES.md`** (what it is, where it was
used), and Gate 7's record carries the list. Gates run as in standard
mode — experimental describes the *material*, never a weaker bar. An
experimental episode is not a client deliverable unless the user
explicitly asks for it as one.

## Unified runner

Use `scripts/py scripts/run.py {plan|audio|check|review|master} PROJECT`. Add `--json` for a single structured diagnostic object. `init SLUG` delegates to `scripts/new_video.sh`.
