# THE CRITIC — Gate 8, the independent quality review

Gates 0–7 prove a film is technically legal: captions fit, loudness is
−14 LUFS, nothing overflows the canvas. None of them can tell a boring,
badly acted, visually dead film from a good one — a slideshow with correct
captions passes all seven. **Gate 8 is the gate that watches the film.**

Gate 8 is a scored review of the **rendered master**, performed by a
**critic** who did not make the episode, recorded in
`review/CRITIC.json`, and validated by
`template/tools/quality_critic.py`:

```bash
SKILL/scripts/py template/tools/quality_critic.py <project>     # or --json
# QUALITY CRITIC: PASS   (exit 0)  /  QUALITY CRITIC: FAIL (exit 1)
# missing data/lines.json or unreadable inputs: exit 2, no verdict
```

**A critic FAIL blocks delivery.** There is no override in the tool, in a
mode, or in a report. `draft` episodes do not ship, so they do not need
Gate 8; every episode handed off as finished does.

---

## 1. Who the critic is

- The critic is a **different agent/run than the maker** — different run
  id, recorded in `CRITIC.json` as `"critic"` next to the maker's
  `"maker"`. The validator fails `CRITIC-SAME-AUTHOR` when they match or
  either is empty.
- The critic is **not** a second pair of eyes on the maker's checklist.
  The critic does not read the maker's `review/NOTES.md`, gate numbers or
  self-assessment before watching. First impressions are the data; the
  paperwork can be reconciled afterwards.
- The critic's loyalty is to a viewer who has never heard of this
  project and will swipe away in two seconds. Review as that viewer's
  advocate, not as the maker's colleague.
- **The maker may never write or edit `CRITIC.json`** — not to fix a
  typo, not to update a path. Only the critic writes it. A maker-touched
  critic record is a failed gate by definition.

## 2. What the critic watches

- The **actual rendered master MP4** named in `CRITIC.json` (`"master"`),
  at **full speed, sound on**, at full size where the machine allows.
- **Not** the contact sheet, **not** stills, **not** the sheet review,
  **not** a scrub through the timeline. Stills cannot show dead air, a
  held pose that outstays its welcome, a camera move that drifts, or a
  joke whose payoff arrives after the laugh window. Those are exactly
  the failures Gate 8 exists to catch.
- The critic records honestly what was watched: `"watched_master": true`
  and `"watch": {"segments": [[start, end], ...], "full_speed": true}`.
  The segments must cover **≥ 95 %** of the master (duration from
  `data/lines.json`); the validator merges overlaps and fails
  `CRITIC-COVERAGE` below that. If you rewatched a section, list it —
  overlapping segments are fine. If you did not watch it, do not claim
  it: an unwatched claim is worse than no gate, because it launders a
  film nobody has seen.
- Watch once through without pausing before scoring anything. A second
  pass for writing beat notes is expected; the first pass is where the
  pacing and acting verdicts come from.

## 3. The rubric — seven dimensions, 0–5 each

Score **after** the full watch. Anchors: **1** = broken / actively bad,
**3** = competent, shippable minimum, **5** = would hold a stranger's
attention against the rest of their feed. Half points are allowed.
**Pass bar (validator-enforced): every dimension ≥ 3 and the mean
≥ 4.0.** A film that is merely competent everywhere (all 3s) does NOT
pass — Gate 8 exists to ship good films, not adequate ones.

### `story` — does the story earn its seconds?
- **1:** Incoherent, or the "story" is a list of facts in date order.
  The turn/escalation can't be stated. Ending just stops.
- **3:** Clear hook → escalate → turn → button shape; every line earns
  its place or is clearly colour; the ending lands as an ending.
- **5:** Every beat raises a question the next beat answers or sharpens;
  the biggest fact is saved for where it hits hardest; the final line
  re-frames the first. You could not cut a line without losing something.

### `acting` — do the characters perform, or just stand and change pose?
- **1:** Figures stand neutral while narration explains; mood swaps are
  the only "acting"; nobody reacts to anything; gestures miss their words.
- **3:** Poses and moods match the spoken beat; reactions happen on the
  right words; at least the principals feel alive in most shots.
- **5:** Characters *do* the story — anticipation, effort, reaction,
  double-takes; a muted viewer could follow who wants what from the
  bodies alone; nobody idles in neutral during someone else's big moment.

### `visual_event` — is something happening on screen, always?
- **1:** Long stretches where the only motion is a camera drift or a
  blinking face; beats where the picture adds nothing to the words.
- **3:** Every line has a visible event (action, reveal, prop beat,
  composition change) roughly synchronised with its words.
- **5:** The picture regularly tells you something the narration hasn't
  said yet; visual gags and reveals are staged, not implied; no frame
  could be swapped for a still without losing meaning.

### `camera` — does the camera direct attention?
- **1:** One static framing family throughout, or moves that start/stop
  without intent; subjects lost at frame edges; two-shots that fit nobody.
- **3:** A named move per shot with a reason; framing fits the subject;
  the reveal shot is closer/wider than the setup, as the beat needs.
- **5:** Camera is invisible as machinery and obvious as storytelling —
  pushes land on payoff words, reveals are timed, the final shot rhymes
  with the first; you'd notice if any move were removed.

### `pacing` — does it move at the speed of interest?
- **1:** Dead air, holds that sag, or a rushed pile-up where beats land
  on top of each other; the middle sags even though the script didn't.
- **3:** No beat noticeably over- or under-held; cuts arrive on or just
  before their words; the film's shortest and longest shots both feel
  deliberate.
- **5:** Rhythm varies with the material — quickening into the climax,
  a held breath before the button — and the loop restart (if any) feels
  like momentum, not a seam.

### `sound_performance` — does the audio perform, not just measure?
- **1:** Flat delivery against emotional material; music fights the voice
  or loops audibly; SFX missing where the picture begs for them, or
  pasted on where they mean nothing. (Loudness is Gate 4; this is
  performance.)
- **3:** Voice tone matches the declared tone; music supports without
  competing; the big beats have their sounds.
- **5:** You hear the joke before you parse it — pauses, emphasis,
  stingers and silence are used as acting; the mix makes the button
  land harder than the script alone would.

### `hook_button` — the first two seconds and the last line
- **1:** Frame 0 is a logo, a fade, a neutral face or an empty set; the
  hook is a promise the film doesn't keep; the ending trails off.
- **3:** Frame 0 shows subject + situation with the sound off; line 1's
  claim is paid off in the film; the final line is recognisably a button.
- **5:** You would stop scrolling on frame 0 alone; the hook's promise
  is paid off *better* than stated; the last line makes you want the
  first line again (loop) or sit with it a second (non-loop).

## 4. Fatal flaws — any one fails the episode outright

Record each in `"fatal"` (verbatim, specific, with a timestamp). The
validator fails `CRITIC-FATAL` on a non-empty list, whatever the scores
say. Scores never launder a fatal flaw.

- **Dead air:** more than **2 s** with no visual event — nothing moves,
  changes or is revealed while narration talks (or worse, doesn't).
- **Standing talking head:** a character stands essentially still,
  talking or being talked about, for more than **4 s**.
- **Incomprehensible beat:** a beat a first-time viewer cannot follow —
  who is this, where are we, what just changed — without rewinding.
- **Broken continuity the signature missed:** a face, costume, prop or
  set changes identity mid-film in a way the continuity *signature*
  cannot see (it checks look fields, not staging, props-in-hand or
  geography).
- **Joke with no visual payoff:** the script sets up a gag and the
  picture never pays it off — the laugh exists only in the narration.
- Also fatal, by the same principle: a caption-zone collision the sheet
  review missed, a character clipped by the frame edge at a gesture
  peak, the wrong person on screen for a line, a factual claim on screen
  the sources don't support.

## 5. Beat notes — one per line, from the watch

`"beats"` carries **at least one note per script line** (count from
`data/lines.json`), each with `"t"` at the line's start (the set of
notes must land within **1.0 s** of the first and the last line starts)
and a `"note"` of at least a sentence fragment — the validator requires
≥ 12 characters; the rubric requires more: **what you saw, and whether
it worked.** "Character crosses to the window as 'trapped' lands —
reads instantly, good" is a beat note. "ok", "fine", "shot 3 good" are
not, and a review made of them is a `CRITIC-BEATS` failure in spirit
even where it passes the letter.

## 6. The record — `review/CRITIC.json`

```json
{
  "maker": "<agent/run id that built the episode>",
  "critic": "<a DIFFERENT agent/run id>",
  "master": "renders/<slug>.mp4",
  "watched_master": true,
  "watch": {"segments": [[0.0, 61.2]], "full_speed": true},
  "scores": {
    "story": 0, "acting": 0, "visual_event": 0, "camera": 0,
    "pacing": 0, "sound_performance": 0, "hook_button": 0
  },
  "beats": [{"t": 0.3, "note": "what was on screen and whether it worked"}],
  "fatal": []
}
```

Failure codes the validator can print, one line each:
`CRITIC-MISSING` (no CRITIC.json) · `CRITIC-SAME-AUTHOR` ·
`CRITIC-NOT-WATCHED` · `CRITIC-COVERAGE` · `CRITIC-SCORE` ·
`CRITIC-BEATS` · `CRITIC-FATAL` · `CRITIC-MASTER` (the named master
does not exist under the project — a critic cannot have watched a file
that isn't there).

## 7. The loop after a FAIL

1. **Critic FAIL blocks delivery.** The episode is not handed off, in
   any mode, with a red Gate 8 — exactly as a red Gate 2 blocks it.
2. The **maker** fixes the film against the critic's beat notes and
   fatal list (fixes go in `script.json` / `src/shots.ts` / the mix —
   never in `CRITIC.json`).
3. A **new critic pass** is then required on the re-rendered master:
   full watch, fresh scores, fresh beat notes, a new `CRITIC.json`
   written by the critic. The **same critic may re-review** after fixes
   (they know where the bodies were buried); the maker still may not
   author or edit the record. A fix round without a new critic pass is
   an unreviewed film.
4. Gate 7's `review/NOTES.md` records Gate 8 like every other gate: the
   verdict line, the seven scores, the mean, the coverage, and the
   critic's run id — numbers, not "critic approved".
