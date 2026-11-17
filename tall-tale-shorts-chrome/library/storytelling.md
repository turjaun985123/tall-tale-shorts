# STORYTELLING — beat templates, caption patterns, and the beat planner

The story-structure reference. `story.md` covers picking, fact-checking,
hooking and writing the script; THIS doc covers the *shape* a finished
script must have — the seven beats, where each one sits in a 30 / 45 /
60 s film, how it should be framed, what to caption it with, and which
library items carry it. The companion tool is `tool:story_beats`
(`template/tools/story_beats.py`): it labels every line of a draft
script with its beat, flags structural risks, and prints a shopping
list per beat. **The planner never rewrites a line** — it labels and
flags only; the author's text is law (story.md §4).

Registered as `doc:storytelling`. Run the planner before voice work,
beside `tool:script_lint`:

```
scripts/py tools/story_beats.py <project> [--target SECONDS] [--json] [--out beat-sheet.json]
```

Exit 0 = no structural risks · 1 = at least one risk · 2 = input error.

## 1. The seven beats

| beat | purpose | shot-scale guidance (vertical 1080×1920) |
|---|---|---|
| `hook` | state the impossible claim whole; stop the scroll | the claim's whole picture readable in one frame, OR a smash close on the payoff object — never a mid shot of nothing happening |
| `setup` | who / where / the normal world the claim breaks | medium-wide, subject centred with headroom; a slow push may start here and pay off later |
| `rising` | proof and escalation — each line bigger than the last | medium; alternate scales line to line (wide for scale, close for effort) so escalation is visible, not just spoken |
| `reveal` | the biggest fact lands, on its word, with a reaction | the reveal move travels TO the thing; then a reaction close-up on the listener's face within one line (cameras.md T6) |
| `turn` | the reversal — what nobody in the story saw coming | medium-close; restraint — one emphasis device maximum in this beat |
| `payoff` | the claim pays off; the punchline or the flip | close on the payoff word; the hook's framing may return at full strength here, once |
| `echo` | return to the hook image / words; close the loop | restage the hook shot's set, position and scale (cameras.md T7) |

## 2. Templates as data

The planner's templates, verbatim. Fractions of total duration are the
authoritative numbers; seconds are the fraction × the template length.
A line belongs to the beat whose band contains its midpoint — except
the final line: a closing line that *starts* in the last 15 % of the
film is the echo even if its midpoint still sits in the payoff band
(a final line that starts earlier has swallowed the payoff into
itself — that is what the PAYOFF-NO-ECHO risk flags).

```json
{ "template": 30,
  "beats": [
    { "beat": "hook",   "band": [0.00, 0.10], "seconds": [0.0, 3.0] },
    { "beat": "setup",  "band": [0.10, 0.30], "seconds": [3.0, 9.0] },
    { "beat": "rising", "band": [0.30, 0.55], "seconds": [9.0, 16.5] },
    { "beat": "reveal", "band": [0.55, 0.72], "seconds": [16.5, 21.6] },
    { "beat": "turn",   "band": [0.72, 0.84], "seconds": [21.6, 25.2] },
    { "beat": "payoff", "band": [0.84, 0.94], "seconds": [25.2, 28.2] },
    { "beat": "echo",   "band": [0.94, 1.00], "seconds": [28.2, 30.0] } ] }
```

```json
{ "template": 45,
  "beats": [
    { "beat": "hook",   "band": [0.00, 0.07], "seconds": [0.0, 3.1] },
    { "beat": "setup",  "band": [0.07, 0.24], "seconds": [3.1, 10.8] },
    { "beat": "rising", "band": [0.24, 0.55], "seconds": [10.8, 24.8] },
    { "beat": "reveal", "band": [0.55, 0.70], "seconds": [24.8, 31.5] },
    { "beat": "turn",   "band": [0.70, 0.83], "seconds": [31.5, 37.4] },
    { "beat": "payoff", "band": [0.83, 0.94], "seconds": [37.4, 42.3] },
    { "beat": "echo",   "band": [0.94, 1.00], "seconds": [42.3, 45.0] } ] }
```

```json
{ "template": 60,
  "beats": [
    { "beat": "hook",   "band": [0.00, 0.05], "seconds": [0.0, 3.0] },
    { "beat": "setup",  "band": [0.05, 0.22], "seconds": [3.0, 13.2] },
    { "beat": "rising", "band": [0.22, 0.55], "seconds": [13.2, 33.0] },
    { "beat": "reveal", "band": [0.55, 0.70], "seconds": [33.0, 42.0] },
    { "beat": "turn",   "band": [0.70, 0.82], "seconds": [42.0, 49.2] },
    { "beat": "payoff", "band": [0.82, 0.93], "seconds": [49.2, 55.8] },
    { "beat": "echo",   "band": [0.93, 1.00], "seconds": [55.8, 60.0] } ] }
```

What changes with length: the hook never grows (3 s at every length —
the scroll window does not care how long the film is); setup and
rising absorb the extra time at 45 / 60 s; the reveal sits just past
the middle at 30 s and at the 55–70 % mark at 60 s; the echo is always
the final line's job and never more than the last ~7 %.

## 3. Library pointers per beat

Every id below is registered in `library/index.json` or a v6
registration fragment — the citation check in `tests/26` verifies
them mechanically.

- **hook** — `shot:smashIn` (the hook move; also the punchline return)
  or `shot:craneDown` (establishing hook that lands on the subject);
  `motion:reactCue` + `mood:shock` when the claim itself is a reaction.
- **setup** — `shot:slowPush` (the explanation / intimacy default),
  `shot:orbitShot` for a new place; `clip:idle_breathe` as the base
  layer so nobody statues; `motion:talkTrack` on the on-camera speaker.
- **rising** — `motion:moodCue` for the escalation arc as one auditable
  key list; `motion:locomotionController` when the escalation is
  travel; `clip:point_clip` for the proof gesture; `shot:whipPan` for
  an intra-line change of place.
- **reveal** — `shot:reveal` or `shot:punchIn` (the move completes ON
  the reveal word); `clip:startle_clip` for the flinch;
  `clip:gazeTrack` to put the eyes on the revealed thing;
  `mood:awe` for the reaction face; `shot:cutIn` for the listener's
  answer face right after.
- **turn** — `shot:dutch` (unease / a lie — at most twice per film,
  never on hook or payoff); `mood:suspicious` into `motion:moodCue`;
  `shot:whipPan` when the turn is a place change.
- **payoff** — `shot:punchIn` on the payoff word or the `shot:smashIn`
  return; `pose:celebrate` with `clip:celebrate_clip` for the win;
  `mood:proud` held under it.
- **echo** — `shot:craneUp` out of the hook framing, or `shot:anchored`
  to land the last word exactly; `mood:relieved` settling onto
  `clip:idle_breathe`.

Tone wiring still comes from story.md §5 — the templates do not change
it: the tone field picks the music register (`music:bounce` funny,
`music:tension` amazing, `music:bed` serious) and the planner reports
against the declared target, not against a tone.

## 4. Caption & hook text patterns

STYLE only — the shapes below are patterns, never lines to copy. The
caption contract itself (floors, anchoring, chunk rules) lives in
`captions.md` and story.md §7; this section is about what each beat's
text *does*.

- **hook** — one complete claim, ≤ 11 words, marker (number / absolute
  / line-initial "Imagine") inside the first 6 words, payoff word
  identified and popped as a one-word chunk in the caps. Formulas
  (story.md §3): `Imagine [impossible scenario]` ·
  `[Person] [absolute act] [extreme number]` ·
  `[Extreme number] [extreme noun] couldn't [verb] him` ·
  `[Person] kept [doing A] for [N] years after [A ended]` ·
  `[Person] [verb]ed [object] that was never meant to be [verb]ed`.
  No explanation words — the video explains, the hook only promises.
- **setup** — plain declarative chunks, 2–3 words each, no pops: the
  viewer is learning names and places; spend the emphasis budget later.
- **rising** — chunk boundaries climb with the stakes: put each new
  number or danger at a chunk START so it lands on a fresh caption.
- **reveal** — the reveal word opens its chunk (never buried mid-chunk)
  and the reaction line may run one flat `mood:deadpan`-style short
  chunk against it — contrast is the emphasis.
- **turn** — the turn word ("but", "except", the name nobody expected)
  starts a chunk; a question caption is allowed exactly here and at
  re-hooks, nowhere else by default.
- **payoff** — mirror the hook's caps shape: if the hook popped its
  payoff word alone, the payoff beat pops its answer word alone too.
- **echo** — reuse 2–3 exact content words from line 1's caps (the loop
  rule, enforced by the lint's LOOP-WORDS check); the final chunk is
  the hook's final chunk, restated.

## 5. The planner's risk flags

| code | level | fires when |
|---|---|---|
| `NO-HOOK-EARLY` | RISK | no hook-beat line starts within the first 3 s of the narration estimate — the scroll-stop window is empty (usually a long `lead` or a first line the template has already pushed into setup) |
| `REVEAL-NO-SETUP` | RISK | the reveal beat has lines but the setup beat is empty — the reveal has no normal world to break |
| `PAYOFF-NO-ECHO` | RISK | the payoff lands but the echo beat is empty — the ending never returns to the opening |
| `DOUBLE-TURN` | RISK | two consecutive lines both land in the turn beat — two reversals back-to-back cancel each other |
| `BEAT-EMPTY` | WARN | the reveal or payoff beat has no line at all |

The planner's timings are the shared estimator (same numbers as
`tool:script_lint` / `tool:estimate`); when `data/lines.json` exists,
its recorded per-line timings replace the estimate. Annotations win
over position: a line carrying a beat name from the template
vocabulary in its script.json beat field keeps it, and the story.md
annotation `"beat": "punch"` maps to the payoff beat.

The beat sheet's shopping list is per beat: free-text need strings in
the shape discovery queries accept ( Agent 04's `need` mode), plus the
§3 ids for that beat. Feed the need strings to discovery first
(Rule 4: search → reuse → parameterize → extend → create); the ids are
the known-good starting point, not a substitute for the search.

## 6. Worked example — the fox and the bird, mapped

The Phase 0 discovery test (findings6/p0-04.md) decomposed "happy fox
running through a forest, stopping suddenly after noticing a
butterfly"; the Definition-of-Done film is the same arc at 60 s:
`character:finn_fox` finds `character:pip_bird` injured, helps her
recover, releases her. As beats (60 s template):

- **hook** (0–3 s) — the claim whole: a fox, a bird that cannot fly,
  one frame. Needs: "hook smash-in opening shot".
- **setup** (3–13 s) — the forest and the fox's ordinary round.
  `set:meadow` with its trees option is the PARTIAL base the audit
  found; the dense-forest need stays a discovery need string
  ("forest set with dense trees"), not an invented id.
- **rising** (13–33 s) — the circling, the bent wing, the hawk's
  shadow: escalation named per line (stillness → injury → predator).
- **reveal** (33–42 s) — the wing twitches; she was hiding, not dying.
  `shot:reveal` lands it on the word; the fox's `clip:startle_clip`
  answers it.
- **turn** (42–49 s) — the hawk still hunts: helping her is now a
  winter-long commitment, not a moment's kindness.
- **payoff** (49–56 s) — the healed wing, the branch edge, the sky.
- **echo** (56–60 s) — the hook's words return: the bird who could
  not fly, flying. Final line starts at ~56 s — inside the last 15 %,
  so the planner labels it echo by the §2 rule.

The planner run on the test fixtures in `tests/26/fixtures` (the
good60 fixture is this arc in miniature) prints exactly this shape —
and the bad fixtures show each §5 risk firing on a script that breaks
the corresponding rule.
