# STORY — picking, checking, hooking and structuring the script

How a one-line topic becomes a script.json that passes the lint and scores on
the rubric. The tools named here exist: `tools/script_lint.py`,
`tools/chunk_caps.py`, `scripts/estimate.py`. Run the lint before voice.py —
every failure it catches at script stage is free; after rendering it is a
correction loop.

## 1. Story picker

1. Draft **≥3 candidate true stories** for the brief before choosing any.
2. Score each candidate 0/1 on four gates:
   - (a) the surprising fact states in **≤11 words** as a single present-tense
     sentence (the future line 1 — if it can't, the story fails the hook
     before it starts);
   - (b) every essential picture is stageable with the existing kit (check
     `library/index.json`) plus **at most one** new set piece;
   - (c) ≥2 reliable sources agree on the load-bearing numbers;
   - (d) tone fit per §5's arbitration rule.
3. Pick the highest scorer; **record the rejected candidates and why** (one
   line each) in the plan, so a wrong-person pick is visible before the
   build, not after.
4. Disambiguation: when several real people match one brief, choose the
   candidate whose facts are most consistently sourced; never merge two
   people's facts into one character; if the famous version contradicts the
   brief (wrong gender, wrong war), say so in the plan and use the matching
   lesser-known one.

## 2. Fact-check protocol + `sources`

- Source tiers, in order: museums / national archives / encyclopaedias /
  Guinness / major-outlet reporting. Blogs and listicles are leads, never
  sources.
- **Two-source minimum** for every load-bearing number (heights, counts,
  dates, money); disagreement → majority value, wording kept simple.
- Every factual beat in the beat sheet (§4) carries a source index; a beat
  with no source is cut or rewritten as clearly-presented narration colour,
  never stated as fact.
- `sources` format — copy the template's shape exactly, one string per
  source: `"Publisher, 'Title' (the facts this source supports)"`.
  The lint's SRC-* checks enforce presence and minimal shape only; accuracy
  remains a human duty — this doc says so plainly.

## 3. Hook generator — 10 candidates, scored

Five line-1 formulas (slots; all present-tense, one sentence, one promise).
Two candidates per formula = 10:

- **F1** `Imagine [impossible scenario]`
- **F2** `[Person] [absolute act] [extreme number]`
- **F3** `[Extreme number] [extreme noun] couldn't [verb] him`
- **F4** collision: `[Person] kept [doing A] for [N] years after [A ended]`
- **F5** `[Person] [verb]ed [object] that was never meant to be [verb]ed`

Score each candidate 0/1 on the mechanical six (these are exactly the lint's
HOOK-* computations): words ≤ 11 · a marker is present (number ≥ 3, absolute
— never / always / impossible / …, or line-initial `Imagine`) · marker in the
first 6 words · the claim completes inside line 1 (no trailing fragment) ·
no explanation words (`because`, `which is why`, …) · payoff word identified
(the last marker token, or set line 1's `hookWord`). Then a human 0–5 "would
I stop scrolling" rating. **Require ≥3 candidates at 6/6 mechanical before
choosing**; if fewer, rewrite round — do not pick the least-bad.

Worked example (the template's own line 1): *"In 1914, a couple in Idaho
mailed their five year old daughter"* — 12 words ✗ · marker `1914` ✓ · in
first 6 ✓ · claim completes in line 1 ✗ (it finishes in line 2) · no
explanation ✓ · payoff identified ✓ → **4/6**. A rewrite at 6/6:
*"In 1914, Idaho parents mailed their daughter to grandma"* — 9 words, claim
complete, payoff `mailed`.

## 4. Beat sheet

Copy-paste table; one row per script line:

```
# | line (draft text) | visual (on-screen event) | beat job | loop device | source # | est. s
```

Beat jobs (closed vocabulary — the lint's annotations use the same words):
`hook · proof · rewind · escalate · rehook · micro · punch`. In script.json a
line may carry `"beat": "open" | "close" | "punch"` (or `"rehook": true`);
annotations always win over the lint's heuristics.

Rules:

- **Every line carries a visual event** (the sheet's `visual` column,
  written into script.json as `"visual"` on the line, ≥4 words, with a
  real action verb — the lint's VISUAL-MISSING / VISUAL-STATIC checks
  FAIL without one). If a line has no visual event, it is cut or merged
  into a line that does: narration explaining while a character stands
  still is the banned pattern — show it, don't narrate it.
- **Write line 1 and the final line first, as a pair.** The final line's loop
  mechanism is declared in the sheet in one of the two verified forms:
  (a) it reuses 2–3 exact content words from line 1, or (b) callback form —
  a content word seeded in lines 2–5 returns in the final line (the
  headless-chicken form: "dinner", seeded in line 5, returning in the final
  line; a word occurring ≥3× across the script including the final line also
  passes). List the loop words explicitly in the sheet.
- `rewind` ("See, …") starts by line 3; lines 2–3 are `proof`/`escalate`,
  never both background (the second-surprise rule).
- A `rehook` lands every 4–5 lines (10–15 s): it ends open — question, "but…"
  turn, or next step teased (mark `↪` in the sheet, `"beat": "open"` in
  script.json).
- One `micro` line (≤5 words, deadpan, own shot) immediately after the
  biggest `escalate` beat. Serious tone: the gravity form — a short flat
  factual line, no joke.
- Escalation discipline: each `escalate` row names what got bigger (number,
  danger, absurdity) vs the previous beat — monotonic.
- **Word budget**, computed before drafting:
  `words ≈ (target_s − lead − outro − sentence_gaps) × wps(voice) × speed`.
  Calibrated anchors (as printed by `estimate.py --plan`, v7 P3 spoken-form
  refit — scripts/d3_calibration_report.md): am_michael
  @1.05 → 60 s ≈ 155–189 words, 45 s ≈ 116–142, 30 s ≈ 77–95 ·
  bm_george @1.05 → 60 s ≈ 155–189 words, 45 s ≈ 116–142, 30 s ≈ 77–95.
  Both voices are ESTIMATE grade under the M2 bar (≥5 projects / ≥800 words /
  ≥2 registers — neither meets it yet), so the bands above are the tool's
  ±10 % estimate bands, not measured tolerances.
  Tolerance **±10 % or ±3 s, whichever is
  larger**. Or ask the tool: `scripts/py scripts/estimate.py <project>
  --plan 45 --voice bm_george`.

## 5. Tone selector

| field | funny | amazing | serious |
|---|---|---|---|
| `voice` | `am_michael` (alt `am_puck`, `af_heart`) | `am_michael` (alt `af_heart`, `bm_fable`) | `bm_george` (alt `bm_fable`, `bf_emma`) |
| `speed` | 1.05 | 1.05 | 1.05 |
| `music` | `bounce` | `tension` | `bed` (survival-serious may use `tension`) |
| `gap` | 0.18 | 0.18 | 0.18–0.30 |
| grade | sat 1.1 | sat 1.0–1.1 | sat 0.45–0.9, warm 0.02–0.06 |
| register | visual gags, deadpan voice | wonder, scale, no gags at others' expense | no jokes, no gore |

**Arbitration rule.** An explicitly user-ordered tone stands, BUT if the
story's event involved deaths or grave harm to people other than the
protagonist, the plan must carry one flag line ("Tone conflict: you asked
funny; the event killed his crewmates — proceeding funny / switching to
amazing, say if wrong") before building. With no explicit user tone, subject
gravity wins: deaths → serious, survival-against-odds → amazing. Silence is
the only failure mode this rule forbids.

**Wiring (so the chosen tone physically reaches the render).** script.json
carries `"tone": "funny" | "amazing" | "serious"` and writes `voice`, `speed`
and `music` **explicitly** with the tone's values — defaults become visible
file content, never consumer-side fallbacks. Where `music` is missing,
mix.py resolves: explicit `music` → tone-table music for `tone` → `bed`
(the last step is the pre-v5 behaviour, reached only by old projects with
neither field — their renders stay identical). The lint's TONE-* checks
fail a mismatched pair (funny + `bed`, serious + `bounce`) before voice.py
ever runs.

## 6. Script lint — when and how

Run it **twice**: script-only mode *before* voice.py; full mode after
words.py (it reads data/words.json + data/lines.json when present), before
writing shots.

```
scripts/py tools/script_lint.py <project> [--target SECONDS] [--lenient-caps] [--warn-only] [--json] [--codes]
```

Exit codes: **0** no FAILs (WARNs allowed) · **1** ≥1 FAIL · **2** input
error. Timing-dependent lines in script mode are estimates, suffixed `(EST)`
— re-run in full mode before rewriting a script on a borderline FAIL.
`--codes` prints the full check table from the tool itself; the families:

| codes | what they guard | the fix |
|---|---|---|
| HOOK-WORDS / FRAGMENT / MARKER / PAYOFF / EXPLAIN / SECOND | line 1: ≤11 words, complete claim, early marker, payoff ≤3.5 s, no self-explanation; lines 2–3 carry a second surprise | rewrite line 1 (§3); sharpen lines 2–3 |
| CLOSE-PAIR | two consecutive closing lines (the punchline must close alone) | annotate `"beat": "open"` or re-order |
| REHOOK-GAP | no open loop for >15 s | add a `↪` rehook line |
| LOOP-WORDS | final line shares no loop words (§4 forms) | write the pair first, seed the word |
| WORDS-TARGET / DUR-TARGET / WORDS-BAND / LINE-LONG | duration vs target ±10 %/±3 s; lines >5.5 s | add/cut words; split long lines |
| SRC-MISSING / SRC-THIN | hard law 4: sources present, shaped | add sources in the §2 format |
| CAPS-MISSING / TYPE / CHUNK / MISMATCH / POP | captions authored, pipe-string, ≤3 words/chunk, caps match speech, few 1-word chunks | author caps (§7) or run chunk_caps |
| TONE-MUSIC / TONE-VOICE / TONE-MISSING | the §5 matrix reaches the render | set `tone` + the table's fields |
| MICRO-BEAT | no ≤5-word deadpan candidate after the midpoint | add the micro line |

What lint cannot see: frame-0's picture, escalation quality, whether a
reveal *lands*. Those are judged on the sheet (qa-gates.md Gates 3–5).
Lint never claims them.

## 7. Caption chunking

Author `caps` on every line — a line without authored caps gets the engine's
~1-word auto-chunks and fails CAPS-MISSING. The full contract (anchoring,
hold rule, the two floors) lives in `captions.md`; the chunking procedure:

1. **Atoms first** — never split: article+noun, preposition phrases, proper
   names, number expressions ("forty-eight and a half" is one atom),
   negation+verb.
2. **Pack atoms into 2–3 word chunks**, preferring clause boundaries (after
   commas, before conjunctions / relative pronouns).
3. **Display merge** — with words.json present, a non-final chunk that would
   display < 0.45 s merges with the next chunk if the merge stays ≤3 words;
   if it can't, the tool prints a `⚠ fast chunk` note instead of silently
   breaking the rule.
4. **Special lines** — line 1 and the final line may pop the payoff word as
   a one-word chunk; nowhere else.
5. **Digits are allowed in caps** and mean the spoken number word
   ("73 miles" ≡ "seventy-three miles" — the lint's equivalence).

```
scripts/py tools/chunk_caps.py <project>            # propose, print only
scripts/py tools/chunk_caps.py <project> --write    # fill ONLY missing caps
scripts/py tools/chunk_caps.py <project> --check    # verify caps against text
scripts/py tools/chunk_caps.py <project> --line N   # only line N (1-based)
scripts/py tools/chunk_caps.py <project> --write --force  # also REPLACE authored caps (diff printed per line)
```

The tool proposes; authored caps stay the default path. Measured against
the delivered episodes' human caps it agrees 93.5 % (chicken) / 86.4 %
(Onoda) at 100 % rule compliance — the residual differences are legitimate
human variants, so read its output before `--write`, don't worship it.
