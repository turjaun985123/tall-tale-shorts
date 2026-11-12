# ACTING — poses, moods, look presets, motion tracks

The character kit. Everything here is also in `library/index.json`
(kinds `pose`, `mood`, `look`, `motion`, `held`) with copy-paste
snippets. The charter rule behind all of it: a character's identity
(face, proportions, signature items) never changes — acting is what
changes. Age is posture, never a new face.

## Poses (`POSES`, `core/poses.ts`) — 17

Spread-then-override: `p.set({ ...POSES.explain, mood: 'shock' })`.
Poses are state bundles only (arms / lean / head / mood) — safe in the
repaint key, pure like everything in §6 of STYLE.

- **v4 eight:** `point, wave, shrug, think, celebrate, mourn, explain,
  listen` — bundles tabulated in STYLE §8.
- **v5 nine:** `react` (the flinch under `reactCue`), `facepalm` (hand
  at the CHEEK edge — arms draw before the head, so a literal
  palm-over-face is structurally impossible; the bowed embarrassed face
  carries it), `sneak`, `exhausted` (stoop + sweat), `dazed` (spiral
  eyes, widest arm spread of the nine), `boast`, `salute` (hand at the
  brow), `read` (both hands down-forward for `PROPS.paper` / `book`,
  eyes down at it), `elderStoop` (the age posture; pairs with the
  `elder` look preset). Exact bundles: STYLE §8 + `poses.ts`.

## Moods (`drawFace`, `core/toon.ts`) — 19

`neutral, smug, happy, laugh, shock, worried, angry, sad, sly, proud,
tired, dizzy` (core) · `determined, embarrassed, awe, suspicious,
relieved` (v4, described in STYLE §8) · **`puzzled`** (v5: one brow up,
one down, short diagonal mouth — "wait, what?") and **`deadpan`** (v5:
heavy lids, perfectly flat mouth — the driest delivery in the kit).

Change mood **on the beat**, and mask the swap (`moodCue` below, or a
blink) — an unmasked mid-frame mood pop is a defect.

## Look presets (`LOOK_PRESETS`, `core/looks.ts`) — v5

```ts
new Toon({ ...look, ...LOOK_PRESETS.kid.look }, { height: LOOK_PRESETS.kid.height })
```

| preset | height | note |
|---|---|---|
| `kid` | 1.35 | `kid: true` (drawToon draws the short legs); pair stride 0.49 in `walkPhase` |
| `adult` | 1.75 | the default — every v4 project is this |
| `tall` | 1.95 | same drawing, taller plane — check headroom vs the caption zone |
| `elder` | 1.68 | carries `pose: 'elderStoop'` — stoop + bowed head do the ageing |
| `stocky` | 1.66 | height-only illusion of breadth; body width is NOT a look field — never fake it with squash |

`crowdLook(seed, palette)` dresses background crowds: seeded variation
of pattern / colours / hat / neck / extras across 8 palettes. It
**cannot** touch identity fields (`body, patCol, head, kid`) — safe for
extras; principals are always cast explicitly via the cast registry
(STYLE §12).

## Motion tracks (`core/motion.ts`) — v5

The acting helpers that ride on word times (STYLE §6 has the full API
table + purity/beat rules):

- `moodCue(keys, t)` — a whole mood arc as one auditable key list
  `[[time, mood, maskSecs?], …]`; returns `{ mood, blink, squash,
  headTilt }`, blink peaking at exactly 1 on each swap instant.
- `reactCue(t, tHit, { mood?, dir?, takes?, hold? })` — the double-take,
  anchored ON the word (`tHit = Wd(...)`): gaze-away anticipation,
  blink-masked flip, reaction hold; `takes: 2` adds the second flick.
  Spread it **last** into `set()`.
- `crowdReact(t, tHit, seed, opts?)` — `reactCue` rippled through a
  crowd (per-member delay `rnd(seed) × 0.18 s`, squash × 0.6).
- `talkTrack(words, t, { line?, gain?, rate? })` — lip-sync-lite: a
  `talk` value (0..~0.85) from word timings alone. Apply ONLY to the
  character delivering an on-camera line, for that line's span, and
  pair it with a mouth talk can open (`neutral / happy / smug /
  worried` — under `laugh` / `awe` the mouth is fixed-shape and talk
  is inert).
- `speakingAt(words, t)` — true while `t` is inside any word's span.
