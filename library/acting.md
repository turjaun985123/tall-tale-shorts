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

## Builds (`build` on a CharacterDef, `BUILDS` in `core/rig.ts`) — v7

A build states a character's proportions as three segment **length**
ratios along the body axis — `head : torso : legs`, each a multiplier on
the default figure's lengths — and `defineCharacter` resolves them into
the def's `RigDef.proportions` (head scales the neck lever length; torso
scales the torso and the arm segment lengths; legs scale thigh + shin,
keeping their split). IK, the sit solver and the kneel solver consume
the resolved rig, so a build is a skeleton fact, not a drawing trick.
Builds have no other fields: a build object carrying any field besides
`head`, `torso`, `legs` is rejected, and every ratio — named or custom —
must sit inside the validated envelope (head 0.80–1.25, torso
0.75–1.30, legs 0.45–1.35) or `defineCharacter` / `variantOf` throws a
`BuildError`.

| build | head | torso | legs | in length terms |
|---|---|---|---|---|
| `adult` | 1 | 1 | 1 | the default figure, unchanged |
| `kid` | 1 | 1 | ≈0.563 | the adult torso and head lengths on shorter legs — the exact leg length the sit/kneel solvers have always used for a `kid` figure |
| `elder` | 1 | 0.96 | 0.94 | slightly shorter torso and legs at the same head length; the stoop itself stays a pose (`elderStoop`) |
| `tall` | 1 | 1.08 | 1.12 | longer legs first, then a longer torso, at the same head length |
| `stout` | 1 | 1.10 | 0.90 | a longer torso against shorter legs, standing at a similar total height to `adult` |

Authoring: set `build` on the def (`build: 'stout'` or a custom
`build: { head: 1, torso: 1.05, legs: 0.95 }`), or take a build variant
of an existing character with `variantOf(base, { id, build: 'elder' })`
— the variant keeps the base's look signature exactly (a build never
touches the signed look fields). Sugar: a def whose look carries
`kid: true` and states no build resolves as the `kid` build, so
existing kid defs gain the rig their solvers already assumed. Builds
compose with the look presets above rather than replacing them: a
preset sets the plane height and look, a build sets the rig's segment
lengths.

`crowdLook(i, palette)` dresses background crowds: per-member seeded
variation of **hat, neck, kid flag (~1 in 5) and body colour cycled
from a palette you supply** — there is no built-in palette set, and no
pattern or extras variation. Crowd members are unregistered extras by
design; never dress a cast principal with it — principals are cast
explicitly via the cast registry (STYLE §12), whose signatures the
continuity gate protects.

## Character design sheets (v7.6) — the deliverables for a NEW character

A character is designed on paper before it is animated. The castsheet
(`src/castsheet.ts`, rendered with `node tools/capture.mjs castsheet
<outdir>`) produces four sheet families; together they are the design
deliverables for any new character:

- **Turnaround sweep** (kind `turn`): the figure at facing yaw −60, −30,
  0, +30, +60 degrees — files `turn-adult--60` … `turn-adult-60` and
  `turn-kid--60` … `turn-kid-60` (a negative yaw carries a double dash).
  Each frame is staged the way the engine itself turns a cut-out: the
  plane foreshortens by cos(yaw) about the figure's centre, and the
  drawing's turn channel `headTurn` is set to yaw/75 (so ±60° lands on
  ±0.8, the channel's working limit — STYLE §8/§9).
- **Expression sheet** (kind `mood`): the full 19-mood set above, one
  frame per mood, from the same look.
- **Pose sheet** (kind `pose`): the full `POSES` set, one frame per pose.
- **Proportion comparison** (kind `proportion`, id `cast-heights`): kid
  (1.35 m), adult (1.75 m), tall (1.95 m) and elder (1.68 m, in its
  `elderStoop` pose) side by side on one floor line at their registered
  `LOOK_PRESETS` heights — proportion drift against the registry is
  visible at a glance.

**Identity lock.** These sheets are generated from the registered cast
look — the same `registerCast` entry (STYLE §12) and `LOOK_PRESETS`
data the film renders from, never from a hand-tweaked staging. A
character is **not "designed" until its sheets exist and match its
registerCast entry**: face, proportions, hairstyle/hat, signature
items and palette on the sheets must be the registry's values, and if
the look changes, the sheets are re-rendered in the same change. The
shipped castsheet sweeps the base adult and kid figures; for a named
character's own design run, stage the same items with that character's
registered look in place of the base look.

**Honesty note — there is no back view.** A Toon is a flat cut-out: it
reads cleanly to about ±75° of facing and at 90° it is an invisible
edge-on sliver (STYLE §9). The turnaround therefore shows the honest
±60° working range and nothing beyond it — no drawn back, no side
profile the engine cannot render. On screen, characters turn around
with the **flip-swap turnaround move**: the figure turns through the
readable range, `flip` mirrors it at the swap, and it settles facing
the other way — the same mirror the drawing and the continuity
signature already treat as one identity.

## Hats, necks, extras (`ToonLook`, `core/toon.ts`) — 22

Identity fields, chosen at `registerCast` time and protected by the
continuity gate (`lookSignature`) — never swap them mid-film. Catalogued
in `library/index.json` since v7 P2 (kinds `hat`, `neck`, `extra`); the
code registries are the `HatKind` / `NeckKind` unions and the `EXTRAS`
list in `core/toon.ts`.

- **Hats (11):** `beanie, boater, bow, bowler, bun, cap, flower,
  mailcap, none, tophat, visor` — set via `hat: '<id>'`.
- **Necks (5):** `bowtie, collar, none, scarf, tie` — set via
  `neck: '<id>'`.
- **Extras (6):** `blush, freckles, glasses, monocle, mustache,
  pencil` — the face extras `drawFace` honours, set via
  `extra: ['<id>']`.

### Expressive eyes, hair, wardrobe, tears & close embraces (v7.2–v7.3)

- **Opt-in look styling (`ToonLook`):** `eyeCol` paints a tinted iris;
  `eyeStyle: 'expressive' | 'large'` adds crisp sclera + highlight (`'large'`
  for children/vulnerable beats); `hairStyle: 'messy' | 'tiedBack' | 'shoulder'
  | 'crop'` paints silhouette hair with `hairCol` (`'tiedBack'` pairs cleanly
  with `hat: 'bun'`); `hairClipCol` clips an accent bar above the brow;
  `shorts: true` (`shortsCol`) hides leg cuffs when `sit` or `kneel` is active
  so seated legs beneath tables never sprout floating boxes; `dress: true`
  (`dressCol`) paints an adaptive flared skirt; `trousers: true` (`trousersCol`)
  colors full trousers; `shoeCol` tints rounded shoes cleanly; `stubble: true`
  adds quiet jawline stubble; `workJacket: true` (`jacketCol`, `stripeCol`,
  `gloveCol`) dresses utility/field workers with a reflective band and work
  gloves; `softTired: true` softens under-eye curves on `'tired' | 'sad' | 'worried'`.
- **Smooth tear control:** `'sad'` defaults cheek teardrops ON unless explicitly
  suppressed with `tears: 0` or `tears: false` (ideal for a hurt child holding
  back tears); when grief builds over time, use `'worried'` or `'sad'` and
  drive fractional `tears` across `0.05 → 0.99` (wells the lower-lid rim
  smoothly from `0.01`, then swells and drops a cheek tear above `0.22`).
- **Two-character embraces & 2D inserts:** 2D cutout head discs span ~`0.5 m`
  in diameter. Never place hugging/kneeling actors at `< 0.55 m` horizontal
  separation with depth offset (the front head swallows the speaker's mouth);
  stage them side-by-side (`Δx >= 0.72 m` at equal `z`) or switch to a
  dedicated 2D close-up canvas insert for physical hugs. In custom 2D canvas
  draws or end quote cards, always reset `ctx.strokeStyle = INK`,
  `ctx.lineWidth`, and `ctx.globalAlpha = 1` before eyebrows/linework, and
  fill full-frame dark plates at `alpha >= 0.99` (or skip `E.render`) so
  background geometry never ghosts through.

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

### Terrain walking (`core/terrain.ts`, v7.6)

Walking on flat ground is the default; slopes, steps and hills need a
ground sampler. `terrainWalker(sampler, path)` returns a function of `t`
giving `{ x, z, y, pitch, roll, distance }` — distance accumulates along
the path, so walk phase is driven by distance (never by `t` directly).
Build samplers with `flatGround`, `slopeGround`, `stepsGround`,
`hillsGround` or `composeGround` (max-composition). Pass the sampler as
`ground` in the locomotion driver spec and the driver's `LocoFrame`
carries `groundY` (feed it to `Toon#at`) plus a slope lean; without
`ground` the driver is byte-identical to before.

## v6 systems roster (integration, 2026-11-13)

The v6 intelligence layer registers its motion-kind items here; full
signatures live in `library/index.json` and each module's header docs.

- **IK solvers** (`core/ik.ts`): `twoBoneIK` (the closed-form two-bone
  solve), `fkChain`, `fkArm`, `handTarget`, `legIK`, `footTarget`,
  `headLookAt` — analytic limb placement; poses stay data, IK only aims.
- **Priority controller** (`core/control.ts`): `evaluateController`,
  `evaluatePriorityRig`, `resolvePriority` (react > interact > locomotion
  > idle), `locomotionController`, `locomotionAnchors`, `gaitForSpeed`,
  `validateControllerDef`, `validatePriorityRig`.
- **Locomotion substrate** (`core/motion.ts` + `core/locomotion.ts`):
  `walkBob` pairs with the registered `walkPhase` (phase from DISTANCE,
  corrected sign — see STYLE.md); `gaitSweep` (`core/lib.ts`) is the
  stance-linear sweep the foot-lock emits.
- **Ballistics substrate** (`core/actions.ts`): `jumpY`, `jumpFlightTime`,
  `jumpVelY`, `fallY`, `fallTime`, `fallSpeed`, `impactSpeed` — the
  analytic curves the action clips are built from.
- **Mechanics** (`core/mechanics.ts`): `squashStretchFactors` (exact,
  volume-preserving), `squashStretch`, `followThroughValue`,
  `followThrough`, `overlap`, `weightShiftPhase`, `weightShiftTo`,
  `recoil`, `dragLag`, `drag`, `exaggerate`.
- **Secondary motion** (`core/secondary.ts`): `springResponse`,
  `springTrack`, `springEvents`, `springFromAppendage`, `appendageSpring`,
  `tailChain`, `tailPose`, `earFlick`, `earFlicks`, `hairSway`,
  `scarfWave`, `accessorySettle`, `heavePulse` — closed-form springs, no
  state, no drift.
- **Face** (`core/face.ts`): `gazeAt` — screen-space gaze aim for a
  subject at a target (the registered gaze clips sit on top of it).
- **Interaction math** (`core/interact.ts`): `solveHand`, `placeMetres`,
  `handOf` — the shared pair-frame solvers under the pair recipes.
- **Physics** (`core/physics.ts`): `ballisticArc`, `bounceSeq`,
  `dropAndSettle`, `rollCircle`, `slideFriction`, `pendulum`, `propCarry`,
  `throwRelease` — precomputed-as-data trajectories.
- **Camera math registered as motion** (`core/cinema.ts`): `camForScale`,
  `frameSubject`, `distForHeight` (the derived distance rule),
  `screenPosOf`, `aimForScreenPos`, `evalCamClip`, `blendCamStates`.
- **Environment animation** (`core/envanim.ts`): `windField` (closed-form
  gust phase), `treeSway`, `waterShimmer`, `waves`, `rain`, `snowFall`,
  `cloudDrift`, `fireFlicker`, `dayCycle`, `envStateAt`, `evalEnvClip`,
  `envClipState`, `blendEnvStates`. Still-at-zero is byte-identical to
  the static scene.
- **Dialogue analysis** (`core/dialogue.ts`): `analyzeWord`,
  `visemeTrack` (spelling-based approximation — see SKILL.md §5.6),
  `phraseEnds`, `pauseBeats`, `breathTrack`, `emphasisTrack`,
  `listenerTrack`.
- **Butterfly flight** (`core/butterfly.ts`): `butterflyFollow`
  (followPath), `butterflyWander` (wanderPath), `butterflyPerch`
  (perchAt) — the wing-flap phase and the body bob are locked by
  construction.
- **Sit/kneel solvers** (`core/toon.ts`, `core/lib.ts`): `solveSitBody`,
  `solveSitLegs` (FIX-SIT seat-contact solver), `solveKneelBody`,
  `sitBodyDrop`, `kneelBodyDrop` — body drop and leg pose solved from the
  seat height, exact contact, planted feet.
- **Easing substrate** (`core/motion.ts`): `smootherstep`, `settle`,
  `springStep`, `anticipate`, `overshoot`, `snap`, `softLand`, `camK`,
  `arcV`, `beatStart`, `blinkAt`, `blinkDirector`, `poseTrack` — the
  pure functions every track above is timed with.
- **Characters** (`core/characters.ts`): `appendageLook` derives a look's
  appendage fields (ears/tail/wing/hair) from a CharacterDef; authored
  look fields always win.
