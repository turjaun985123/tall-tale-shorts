# Tall Tale 3D: funny true stories, 9:16

Playful, clever, a little cheeky. Flat 2D cartoon people (thick ink outlines, big round white heads, bean bodies, stick
limbs) acting inside a sunny, saturated 3D world: small-town streets, wallpapered shops, meadows, trains. The camera moves
in every shot, faces react on every beat, captions come in 2–3 word chunks (one-word pop only for the hook and the punchline).
Example: `template/` = **THE GIRL WHO WAS MAILED TO GRANDMA** (1914; 52 s, 21 shots). Sheet: `style-sheet.png`.

## 1. Rules
- **People are 2D, the world is 3D.** Every person is a `Toon` cut-out that turns to face the camera and casts a real
  shadow. Never build people in 3D; never draw sets flat.
- **Faces do the acting.** Change the mood on the beat: `smug` when someone's clever, `shock` on the reveal, `laugh` /
  `happy` for the payoff, `worried` + `sweat` for trouble. Blink with `blink(t)`, talk with `talk(t)`.
- One hat + one neck thing per character; same look all video. Kids: `kid: true` (short legs) and `height: 1.35`
  (the `LOOK_PRESETS.kid` preset, `core/looks.ts`).
- Camera always moving: push-ins, pans, crane-downs, a punch-in on the reveal word. New shot every 1.5-3 s.
- Bright midday sun outside, warm bulbs inside, pink sunset for endings or flashbacks.
- Captions: **chunked by default** — set the per-line `caps` field in `script.json` to **2–3 word chunks broken at
  grammatical boundaries** (never split article+noun, preposition+phrase, or a name); **one-word pop is reserved
  for line 1 (the hook) and the punchline's key word**. White Inter Black with a black edge and soft shadow,
  centre screen (y 1340). No colour highlight. Words keep their punctuation. (Note: the shipped template example
  predates the current Gate 0 rules generally — not just this chunked default: its line 1 is 12 words, its caps
  are missing on most lines, its loop pair and `tone` field are absent, and the lint FAILs it on all of those.
  It is a worked example of the *format*, not a passing script — never copy its script habits into a new episode.)
- Story shape: open on the most surprising fact ("they mailed their daughter"), then "See, ..." rewind and explain the
  trick step by step — but lines 2–3 must carry a **second surprise, a stake, or a proof of the hook**, not background
  alone — one picture per clause, short reaction beats, end on a punchline that flips the start **and loops back to
  it**: the final line reuses 2–3 exact words from line 1, and the final shot returns to the opening shot's set,
  camera position and character placement (for loop-optimised episodes set `outro` ≤ 0.3 s in `script.json`; see
  SKILL.md §3).
- **Re-hook every 10–15 s** (≈ every 4–5 lines): end the stretch on an open loop — an unanswered question, a
  "but…" turn, or the next step teased before it is shown. No two consecutive lines may both close a beat.
- Narration: upbeat storyteller, `am_michael` x1.05. Music `"bounce"` (light comedy). Lots of small sounds: `pop`,
  `plop`, `boing`, `stamp`, `ding`, `chirp`, `chug`, `whoosh` on cuts.
- True stories only, checked against good sources (museums, encyclopaedias, major outlets) and listed in `script.json`
  "sources". If sources disagree on a number, use the one most of them give and keep the wording simple.

## 2. Engine map (`template/src/`)
| file | gives you |
|---|---|
| `core/engine.ts` | `makeEngine` (neutral tone curve, soft shadows, bloom, depth of field, saturation grade), `camera(fov)`, `lightRig()` (the standard key/rim/hemisphere rig) |
| `core/lib.ts` | shared context + math helpers every core module imports (`ctx`, `clamp`, `lerp`, `seg`, the easings) |
| `core/timing.ts` | the voice's clock: `T` (loaded timing), `L(i)` / `Le(i)` (line start/end), `Wd(prefix, line?, 's'\|'e')` (first word in a line whose text starts with the prefix — throws when nothing matches), `lineWords(i)`, `loadTiming()` |
| `core/board.ts` | the pose/mood style-sheet board (QA surface only — never shipped in a film) |
| — | Catalog metadata has ONE home: `library/index.json` (v7 P2 retired the former in-code meta type and its per-module meta arrays; the code keeps only the runtime registries — `POSES`, the mood/hat/neck unions, `EXTRAS`, `LOOK_PRESETS` — whose id sets `library_check.py` gates against the index) |
| `core/looks.ts` | `LOOK_PRESETS` (v5): `kid` (h 1.35), `adult` (h 1.75, the default), `tall` (h 1.95), `elder` (h 1.68 + `POSES.elderStoop` — age is posture, never a new face), `stocky` (h 1.66); `crowdLook(i, palette)` — seeded per-member crowd variation (hat / neck / kid flag / body colour) |
| `core/shots.ts` | the shot engine (v5 factoring — `template/src/shots.ts` re-exports it): `cut`, `createShoot`, `Cue`, `ShotLook` (adds `roll` for dutch), `SHOT_CATALOG` + the named shot helpers (`library/cameras.md`): `smashIn`, `slowPush`, `whipPan`, `reveal`, `punchIn`, `overShoulder`, `dutch`, `orbitShot`, `craneDown`, `craneUp`, `cutIn`, `wideGag`, `anchored` |
| `core/toon.ts` | `drawToon(g, look, st)` (2D drawing), `new Toon(look, { height, res })` (3D cut-out: `.at(x,y,z)`, `.set(st)`, `.face(cam)`, `.tint(col)`, `.restyle(patch)`), `PROPS` held in hands — all 36: `parcels, book, ticket, purse, letters, rubberStamp, stamp, cash, bill, stack, paper, mirror, cup, key, sign` + v5 `axe, hammer, wrench, shovel, apple, bottle, sandwich, fish, flower, egg, feather, ball, trophy, phone, camera, radio, umbrella, lantern, map, rope, medal`; since v3 the character canvas has a wide safety margin around the logical box (see the prop-reach contract below); v4 adds head control (`headTilt` / `headTurn` state, §8), perspective (`{ perspective: true }` + `camPitchOf(toon, camPos)`, §9), multi-plane heads (`{ multiPlane: true }`, §9), ground contact (`groundY`, `sitOn`, §10), environment matching (`{ envMatch: true }` + `.matchEnv(tint)`, §11) and attach3D (`.attach(obj, hand, opts)` / `.detach(obj?)`, §2 prop contract + §12) |
| `core/poses.ts` | `POSES` — curated pose/expression starting bundles for `Toon#set` (§8): the v4 eight `point`, `wave`, `shrug`, `think`, `celebrate`, `mourn`, `explain`, `listen` + v5 nine `react`, `facepalm`, `sneak`, `exhausted`, `dazed`, `boast`, `salute`, `read`, `elderStoop` (17 total) |
| `core/env.ts` | atmosphere presets + environment matching (§11): `ATMOSPHERES` (ten presets: `dawn`, `noon`, `golden`, `dusk`, `night`, `storm`, `fog` + v5 `snow`, `underwater`, `dust`), `applyAtmosphere(scene, name, { rig, sky })` (re-dresses fog, sky, clouds, the light rig and every `envMatch` Toon in the scene; returns the preset), and the preset's advisory `grade` (`{ sat, warm, exposure }`, fed by the shot into its `E.render` look) |
| `core/cast.ts` | cast registry + continuity (§12): `registerCast(name, look)` (define each character's one true look once), `castLook(name)` (a fresh clone of it for each set's own Toon), `lookSignature(look)` (the canonical JSON signature of a look's identity fields) |
| `core/rig.ts` + `core/character.ts` | v6 contracts: `RigDef` / `JointDef` / `AppendageDef` (joint limits are ADVISORY envelopes, never renderer clamps), `DEFAULT_RIG` + `DEFAULT_RIG_GEOMETRY` (every constant cited to its toon.ts line), `CharacterDef` (identity lives in `look`; `rig` embeds the RigDef) |
| `core/characters.ts` | v6 CharacterRegistry: `defineCharacter(def)` (validate + register, identity immutable), `instantiate(id)` (Toon built through the cast registry), `variantOf(base, spec)` (age/scale variants that may not touch identity fields); shipped defs `ADULT_DEF`, `KID_DEF`, `FINN_DEF` (fox ears + 3-segment tail), `BIRD_DEF` (wing, 0.5 m) |
| `core/clips.ts` + `core/cliplib.ts` | v6 clips: `ClipDef` (data: tracks/params/events) evaluated by `evalClip` into a partial state; layers compose via `mergePartials` / `blendPartials` in `LAYER_ORDER`; the ready library is `CLIP_LIBRARY` in cliplib.ts (idles, gestures, reactions, `poseToClip`, `makeTalkLoop`) |
| `core/controller.ts` + `core/control.ts` | v6 controllers: `ControllerDef` + `resolveState` (state derived purely from (t, anchors), never simulated); the runtime `evaluateController` composes clips with crossfades; `locomotionController()` is the ready idle→walk→run rig |
| `core/ik.ts` | v6 two-bone IK in drawToon's angle convention: `twoBoneIK`, `fkChain`, `handTarget` / `footTarget` (return ready-to-set state; ankle math only — drawing stays footless), `headLookAt` (pupils lead, head follows) |
| `core/locomotion.ts` | v6 locomotion: named gait styles as parameterised clip factories (`walkCycle` / `runCycle`), phase ALWAYS from distance travelled; `locomotion(spec)` drives a whole journey (accel/decel/turn segments) and returns root position with the pose |
| `core/actions.ts` | v6 action sequences: closed-form jump/fall/recover arcs (`jump`, `tripFall`, `slipFall`, `loseBalance`, `getUp`, `landFrom`, …), composed with `sequenceActions`, roots placed with `rootOffsetM` |
| `core/mechanics.ts` | v6 body mechanics — the 12-principles layer above motion.ts: `anticipation`, `squashStretch`, `followThrough`, `overlap`, `weightShiftTo`, `recoil`, `drag`, `exaggerate` |
| `core/secondary.ts` | v6 secondary motion: tails/ears/hair/scarves/accessories as CLOSED-FORM springs of t (`tailChain`, `earFlick`, `hairSway`, `scarfWave`, `accessorySettle`) — analytic, seek-safe, never simulated |
| `core/moves.ts` | v6 movement set: `pivotTurnClip`, `crawlClip`, `climbClip`, `swimClip`, `danceClip`, `sitDownClip` / `standUpClip`, `kneelClip`, `pushClip` / `pullClip`, `carryClip`, `balanceClip` |
| `core/face.ts` | v6 facial animation over the existing face channels: `gazeTrack`, `gazePursuit`, `gazeAt`, `blinkTrack` / `blinkOnAnchors`, `expressionTrack` / `expressionBlend`, `browEmphasis`, composed with `combineFace` |
| `core/acting.ts` | v6 acting library: full emotional PERFORMANCES as clips in `ACTING_LIBRARY` (laughing fit, crying sob, anger build, grief collapse, joy burst, …), sequenced with `chainActing`, mood arcs attached with `withMoodCue` |
| `core/dialogue.ts` | v6 dialogue: `visemeTrack` (mouth shaped over word spans — APPROXIMATION from the word's letters, see §6), `emphasisTrack`, `listenerTrack`, `breathTrack`; planned by `tools/dialogue_plan.py` |
| `core/physics.ts` | v6 prop physics: closed-form, event-anchored (`ballisticArc`, `bounceSeq`, `dropAndSettle`, `rollCircle`, `slideFriction`, `pendulum`, `propCarry`, `throwRelease`); events compile to sound via `tools/audio_recipes.py`, never directly into cues.json |
| `core/motion.ts` | pure motion helpers (v3, §6): easings (`smootherstep`, `overshoot`, `snap`, `softLand`, `anticipate`), camera holds (`camK`), analytic follow-through (`settle`, `springStep`), arcs (`arc`, `arcV`), hold-move-hold poses (`poseTrack`), beat timing (`beatStart`), distance-locked walking (`walkPhase`, `walkBob`), blink direction (`blinkDirector`, `blinkAt`); v4 camera rigs (§6 purity rules apply — THREE-free, driven by an eased `k` from `camK`): `dollyZoom(from, to, look, k, fov0, fov1)`, `orbit(centre, radius, height, a0, a1, k, lookAt?)`, `crane(from, to, lookFrom, lookTo, k)`, `trackAhead(subjFrom, subjTo, offset, lead, k)` — each returns a `RigFrame` `{ pos, look, fov? }`; v5 acting tracks (§6 table): `moodCue`, `reactCue`, `crowdReact`, `talkTrack`, `speakingAt` |
| `core/world.ts` | sets: `mainStreet(E, { shops, dusk })` (returns `buildings` with each shop's position), `interior(E, { preset: 'shop' \| 'home' \| 'office' \| 'classroom', wall, motif, floor, ceiling, view, signText, counterOn, … })` (v5: a preset supplies the room's defaults; an explicit option always beats the preset — resolution is `!== undefined`, so an explicit `null`/`false` wins too), `meadow(E, { sunset, fenceOn })`; v5 sets: `openSky(E, { deckY, deckOn, cloudCol, sunAlt })` (altitude — NO ground, NO stage; the falling-staging contract is in `library/worlds.md`), `farm`, `desert`, `snowfield`, `beach`, `cityStreet`, `mountain`, `fieldCamp`, `spaceLite` (envMatch OFF there by design); pieces: `sky, clouds, sunlight, hills, tree, pole, wire, lamp, barrel, crate, car, fence, bunting, signBoard, facade, extras` + v5 `palm, cactus, peak, stars, cloudDeck, fgLeaves`; painted textures `T.planks/wallpaper/brick/siding/dirt/grass/felt`; `snapshot(E, scene, cam)` renders a set into a texture (window views) |
| `core/props.ts` | `house()` (`.door` opens), `signpost`, `platformScale()` (`.set(lbs)`), `train()` (`.update(t)` — its smoke puffs are the kit's smoke), `rails`, `cubbies`, `mailSack`, `parcel`, `desk`, `poster(lines)`, `chickCrate()`; v5 builders: `aircraft()` (`.update(t)` spins the prop), `parachute()` (origin AT the harness), `windsock`, `barn`, `tent`, `sandbags`, `watchtower`, `boat`, `balloon`, `lander`, `table` (top 0.74 m), `chair` (seat 0.45 m), `shelf`, and the attach-first trio `lantern3D` / `bucket` / `toolbox` (origins AT the handle) |
| `core/captions.ts` | word-synced chunked captions (chunks from `script.json` `caps`), `captionText(text, x, y)` |
| `src/main.ts` | the page/outliner bridge (`OP`): `OP.cutouts()` items carry a `sig` (the `lookSignature` of each Toon's CURRENT look) and `OP.cast()` returns the registered cast names — the data capture's CAST/CONTINUITY report (§12) is built from |
| `tools/capture_native.mjs` | the native capture adapter (TaleRender binary): check mode prints the `CAST: …` line and the `CONTINUITY: clean (N named characters tracked)` / `CONTINUITY VIOLATION: …` report lines (§12 — violations fail the check); sheet mode accepts `--guides` (rule-of-thirds grid + caption-zone overlay on every tile, §12). The Chrome-era `capture.mjs`/`capture.ts` are retired to `legacy/chrome-capture/` and are not a fallback. |

**Toon look**: `{ name?, body, shade?, pattern: plain│check│stripes│overalls│vest│apron│stamps, patCol, patCol2, hat: none│cap│bowler│boater│beanie│visor│tophat│bun│flower│bow│mailcap, hatCol, band, neck: none│bowtie│tie│scarf│collar, neckCol, dots, extra: [mustache, glasses, freckles, blush, pencil, monocle], head: round│square│long, kid, stamps, hairCol, mustacheCol }` (`shade` = a darker shade of the body colour for the far arm/leg; `patCol2` = the pattern's second colour; `head` picks the head outline).
**Toon state**: `{ mood: neutral│smug│happy│laugh│shock│worried│angry│sad│sly│proud│tired│dizzy│determined│embarrassed│awe│suspicious│relieved│puzzled│deadpan, look: [dx, dy], blink, talk,
sweat, tears, armL / armR: [shoulder°, elbow°] (0 = down, 150 = up), legs: stand│walk│run│sit│jump, phase, lean, bob,
holdL / holdR: PROPS.x, flip, headTilt (° about the neck pivot, + = head top tips toward screen-right; default 0), headTurn: −1..1 (+ = face turns toward screen-right; default 0), camPitch: −1..1 (from `camPitchOf(toon, camPos)`; default 0), sitOn (seat height in metres above the feet line, with `legs: 'sit'`; §10) }` (§8–§10). A prop made with arguments (`PROPS.book('RULES', 1)`) needs a `v: 'something'` in the
state that changes when the prop changes, so the cut-out redraws.
Positions: people stand at y 0 (boardwalks y 0.18, on a counter y 1.26). Interior counter: x 2.2..3.2, clerk at x 3.55.

**Prop-reach contract:** Held props are drawn inside the character's canvas (1280×1408 logical units since v3: the 512×1024 stage sits with margins of 384 units to each side, 256 above the head and 128 below the feet). A prop is GUARANTEED fully drawn if no part of it extends more than 200 logical units from the grip point (the hand), in any direction, at any arm angle; a long-handled tool prop at full overhead raise (~198 units) is the reference case. Hats: every built-in hat fits. Lean rotates the figure about its feet, which shifts a raised hand sideways (and dips a foot a few units below the stage floor — what the below-feet margin is for): the whole built-in library and every hat are stress-reel-verified at leans up to ±15°, and the 200-unit guarantee holds there too for props near the grip's vertical axis; a near-limit prop swung wide at extreme lean is the check's call, not the contract's. If a prop needs more reach, draw it as a world prop instead. capture check fails on CANVAS OVERFLOW — never ship a project whose check reports one.

**attach3D — real 3D props in canvas hands (v4):** a Toon can hold a real 3D object instead of a canvas-drawn `PROPS` prop: `toon.attach(obj, 'L' | 'R', { offset, rot })` (`offset` / `rot` are `[x, y, z]` triples, both optional, default `[0, 0, 0]`; `toon.detach(obj)` releases one object, `toon.detach()` releases all). The shot must add the object to the scene itself — attach does not add it. From then on the object is posed at the drawn hand inside `face()` (so it occludes, is occluded, and casts real shadows), and it is hidden while the Toon is hidden. It is not canvas-bound, so the canvas prop-reach contract does not apply to the object — give it a sane real-world size so the hand visually meets it — but the contract **still applies to the HAND pose**: the arm angles that place the hand must keep the hand itself inside the guaranteed reach. See also the attach origin note in §12.

**Custom canvas characters:** the overflow gate is not Toon-specific. Any project-local class that paints a character into its own canvas (an animal, a mascot, a one-off creature) registers that canvas once, where it is created — `registerOverflowCanvas(canvas, 'label', { res, pose })` from `core/toon` (also exposed as `window.__registerOverflowCanvas` for code that does not import the engine modules). Registered canvases are audited by the same check/sheet scans, reported under their label, and fail the check on overflow exactly like a built-in Toon. `res` = canvas pixels per logical unit of the drawing (default 1). Built-in Toons register automatically.

## 3. Shot anatomy (see `template/src/shots.ts`; the shot engine itself is `core/shots.ts`)
Build every set once at the top, give each set its own cut-outs, then per shot: place people, set each person's and
prop's visibility explicitly (`p.group.visible = true/false` — see the visibility lesson in §5), `set()` their state
from `t`, `shoot(scene, people, camFrom, camTo, lookFrom, lookTo, k, LOOK)` (moves the camera, turns everyone to face
it, renders with depth of field), `blit()`, then any 2D overlay (a RETURN TO SENDER stamp). Cues go on the word
(`cue(Wd('banned', 17), 'stamp')`).

**Scene-to-scene camera travel (v7.1):** direct cuts remain the default. If two beats share geography, put a
`transitionIn` route on the incoming `Shot`; its callback renders a shared connector world (doorway, corridor,
continuous street, or motivated visual bridge) while `sampleCameraPath()` moves the camera. Match the route's
last pose to the next shot's starting camera and aim, and motivate its first pose from the outgoing frame. See
`library/cameras.md` for the API and review steps. Use a deliberate cut for a new place or time jump.

## 4. QA pitfalls
- A cut-out seen from the side becomes a sliver: keep the camera within ~60° of facing people (`.face(cam)` handles the rest).
- People inside furniture: check feet heights (boardwalk 0.18, counter top 1.18 + scale 0.08).
- Shadows only fall inside the sun's shadow box: move `sun.key.target` near the action when you build a new set.
- **No draft-quality shortcuts — ever.** There is no reduced-resolution / reduced-fps recipe in this kit:
  drafts are the same frames at the same settings, just fewer of them (check samples, sheets, single frames).
  On a GPU-less machine capture is slow (software GL, ~3 s/frame) — a reason to check less often, never to
  render smaller. `SOFTWARE_GL=1` exists only as the explicit opt-out that forces the software path at FULL
  quality (GPU-less machines, driver debugging); on a GPU machine capture already defaults to the GPU flags.

## 5. Field lessons (from real projects: emu-war, two-bombs, 127 Hours, The Girl Who Fell, Lightning Rod)

- **GPU first, at full quality.** The native renderer (TaleRender, Vulkan) uses the machine's GPU
  automatically — on a Linux machine with a real GPU (e.g. AMD Vega iGPU via RADV) there are no flags
  to pass; the binary prints its adapter line at startup: believe that line. (History: the retired
  Chrome route needed hand-passed ANGLE flags for the same effect; `CHROME_FLAGS`/`SOFTWARE_GL` no
  longer exist. Native render speed on the iGPU is confirmed in the PC session, not assumed here.)
- **Visibility is not automatic — and there is no helper for it.** Set `p.group.visible` **explicitly in every
  shot**, for every person (and prop) the shot shows or hides: `may.group.visible = false;` hides May,
  `may.group.visible = true;` shows her. **There is no `hide()` function in this kit — do not call one.**
  The real trap is *forgetting*: visibility state **persists across shots** (nothing resets it between shots),
  so a missed assignment leaves an actor invisible — or a prop (the parcel box, the chick crate, the scale)
  visible — for several shots that never mention it. Set it for the whole cast of the set in every shot, not
  just for whoever moves (a missed call cost a full debug loop in two-bombs).
- **The horizontal FOV is narrow.** At `fov: 36` on a 9:16 frame it is only **~20.7° wide (±10.4°)** — about
  1.46 m of frame width at 4 m distance. Two people 2 m apart at 4 m distance fall outside it. Aim at the midpoint
  between subjects and open the fov to 50-60 for two-shots, or back the camera off.
- **Camera-distance rule.** Same maths, worked for set pieces: at fov 36 a **10 m object needs the camera
  25–30 m away** to read whole. If a barn, train or tower "doesn't fit", the fix is distance (or a wider fov
  from the shot catalog), never scaling the set down. The capture framing linter warns when a subject exceeds
  the frame or falls under 15% of frame height — believe it.
- **Move the camera, not the story, out of the way.** A parked prop on the sight line ruins a shot: lamp posts, sign
  posts, utility poles on the boardwalk, a tram in the middle of the street. Park the tram at `z = -95` unless the
  shot needs it.
- **Camera vs debris/smoke:** keep the stage in front of the lens clear of debris, and keep smoke (the train's
  puffs, `core/props.ts`) opacity low near the lens, or the shot is a grey screen.
- **Captions sit at y 1340 (max y 1550).** Keep faces, plaques and props above ~1250. Caption QA floors: the
  longest chunk must still render at **fit ≥ ~0.68 (≈ 60 px effective size)** — split the chunk rather than accept
  the shrink — and rendered caption **width ≤ 850 px** (the Shorts button rail eats ~96–190 px of the right edge).
- **Grade per shot** through the `E.render` look: `sat`, `warm`, `exposure`, `vignette`, `grain`, `focus`. Period or
  serious = `sat 0.45-0.9, warm 0.02-0.06`. Sunny comedy = `sat 1.1`.
- **Copy the closest finished project, not just the template**, when one exists with the sets/kit you need (two-bombs
  added a 1945 Japan kit: `props1945.js`, `sets1945.js`, `cards.js`, `toon.js` `extra: ['greyhair']`, `PROPS.briefcase`).
- **Serious subjects:** keep the look, drop the comedy — muted grade, documentary voice (`bm_george`), `bed` music,
  no gore, no jokes (see the tone defaults in SKILL.md §2).

## 6. Motion (v3)

All motion goes through `template/src/core/motion.ts` (`import * as MO from './core/motion'`). The helpers were
generalised from a production episode's shots-local curve bank, where they were proven on a real film.

- **The purity rule.** `draw(t)` is a pure function of film time `t` — capture draws arbitrary times in arbitrary
  order (the QA sheet and the check pass jump around the film). Every motion helper is therefore a pure function
  of `t` (or of `lt` / a normalised `u` derived from it): no stateful integrators, no closures that mutate across
  frames, no "previous value". Follow-through and lag are analytic — a damped-oscillation response after an event
  time `t0` (`settle`, `springStep`) — never simulated frame to frame.
- **The beat rule.** Actions start **3–5 frames BEFORE their word** (`MO.beatStart(wordTime)`, default 4 frames at
  30 fps) so the action's **peak lands on the word**; reaction poses then **hold 6–10 frames** before anything else
  moves. Anticipation first (a dip / wind-back via `anticipate`), peak on the word (via `overshoot` or `snap`),
  hold after (via `poseTrack` or simply not moving the value again).
- **Motion budget.** One primary action per shot. Roughly **60–70% of each shot is a held pose** — stillness is
  what makes the one action read. The camera moves only with intent — **push-in = reveal, pan = follow,
  crane = scale** — and always via `camK`-style holds at both ends, **never constant drift** (no linear
  `lt / d` camera moves, no sine loops standing in for acting).
- **Squash.** `drawToon` state already accepts `squash` — use small values (**±0.06**) for landings and settles
  (a hop touching down, a character plopping onto a seat, the beat after a `springStep` arrival). Bigger reads as
  a glitch, not as cartoon squash.

### The motion.ts API

| helper | does what |
|---|---|
| `smootherstep(u)` | quintic ease, zero slope at both ends — the default move-and-land curve |
| `camK(lt, d, hold = 0.1)` | camera progress 0..1 holding `hold` of the shot at both ends, smootherstep between |
| `anticipate(u, dip = 0.18)` | moves BACKWARD to `-dip` over the first 30%, then rises to 1 — lerp with it directly, values < 0 early are the point |
| `overshoot(u, c = 1.35)` | easeOutBack-style arrival: races past 1, settles back to exactly 1 |
| `snap(u)` | easeOutQuart strike — fastest start, for swings / stamps / pecks whose peak lands on a word |
| `softLand(u)` | gentle quintic ease-out, no overshoot — quiet settles and hand-done camera stops |
| `settle(t, t0, freq = 6, decay = 5)` | damped oscillation after event `t0` (0 before) — the follow-through channel for bob / lean / hat / prop lag |
| `springStep(t, t0, { freq, decay })` | analytic underdamped step response: 0 before `t0`, overshoots past 1, rings down to 1 — spring-lagged arrivals |
| `arc(p0, p1, lift, u)` | quadratic Bézier between 2D points; control = midpoint raised `lift` in −y (screen space, up is −y) |
| `arcV(a, b, lift, u, up = 'y')` | `arc` for plain `{x, y, z}` objects; control offset `lift` along the `up` axis (+y raises, world space) |
| `poseTrack(keys, t)` | hold-move-hold: `[[time, value, moveSecs?, curve?], …]`; the move INTO a key runs over its `moveSecs` ENDING at its time (default 0.35, smootherstep) |
| `beatStart(wordTime, framesEarly = 4, fps = 30)` | `wordTime − framesEarly / fps` — start the action here so its peak lands on the word |
| `walkPhase(distance, stride = 0.62)` | walk phase in radians from DISTANCE travelled (`−(distance / stride) × π`; one π = one step). **The sign is the law (v6 FIX-WALK): phase DECREASES with distance** — with a rising phase the planted foot sweeps toward travel and the gait reads as walking backward |
| `walkBob(phase, amp = 6)` | bob px paired with `walkPhase`: `amp × \|sin(phase)\|` — body LOWEST at footstrike / full split (\|sin\| = 1), HIGHEST at passing. (Pre-v6 this row read `amp × (1 − \|sin\|)`, peaked at passing — the inverted bounce FIX-WALK corrected in the code; the code won.) |
| `blinkDirector(seed)` | returns a pure `blink(t)` for one character: irregular intervals [2.7, 3.9, 3.1, 4.4, 2.9, 3.6] s rotated / offset by the seed, 0.12 s blinks |
| `blinkAt(t, beats)` | 1 if `t` is within 0.12 s after any beat time — a deliberate blink ON a thought beat |
| `moodCue(keys, t)` | v5: a per-character mood arc as ONE key list `[[time, mood, maskSecs?], …]`; returns `{ mood, blink, squash, headTilt }` — swaps are blink-masked (blink peaks at exactly 1 on the swap instant), so a mood change never pops |
| `reactCue(t, tHit, opts?)` | v5: the word-anchored double-take — gaze-away anticipation, blink-masked flip AT the word, reaction hold; `takes: 2` adds the classic second flick; spread the result LAST into `set()` |
| `crowdReact(t, tHit, seed, opts?)` | v5: `reactCue` delayed per member by `rnd(seed) × 0.18 s` with squash × 0.6 — a crowd ripples instead of snapping in unison |
| `talkTrack(words, t, opts?)` | v5: lip-sync-lite — a `talk` value (0..~0.85) from word timings alone; apply only to the on-camera speaker for that line's span, with a mouth talk can open |
| `speakingAt(words, t)` | v5: true while `t` falls inside any word's `[s, e]` span |

### Walking

Feet must not slide: advance the walker's world position by speed × progress, then derive the leg phase from the
**distance travelled** with `walkPhase` and the body bob from the same phase with `walkBob` — never take either
from `t`. Set the stride per character: **stride ≈ 0.35 × height** in metres (≈ 0.62 for a 1.75 m adult, ≈ 0.49
for a 1.4 m kid).

**Locomotion styles (v6).** `core/locomotion.ts` packages this law into named, parameterised gaits:
`walkCycle(style, opts)` (styles: `normal`, `slow`, `fast`, `happy`, `sad`, `nervous`, `sneak`, `tired`,
`heavy`) and `runCycle(style, opts)` (`jog`, `sprint`, `panic`, `excited`, `exhausted`) — every style is a
parameter bundle (speed, stride factor, bob, lean, arm swing) over the same distance law, so feet stay locked
in every style. For a whole journey (start → travel → stop, with turns), use the `locomotion(spec)` driver:
it owns the root position and returns the pose with it — clips themselves never move a character. Style is a
performance choice (a sad walk at the sad beat), not a per-project reinvention.

**Stage walks through the driver (v6 FIX-WALK steering).** Prefer the `locomotion()` driver for any
staged journey: it emits the character's facing (`flip` + `headTurn` from the travel direction) and the
`strideU` foot-lock channel with the pose. Hand-rolled phase is where the backward-walk bug lived: if you
compute phase yourself, it must come from distance via `walkPhase` — phase DECREASES as distance grows —
and never as `phase: t × k`, which reads backward and slides. Project staging that hand-rolls the old
rising-phase convention stays reversed until it adopts the corrected sign or the driver.

**Mouth honesty (v6).** words.json carries word timings only — no phonemes, no audio energy. `talkTrack`
pulses the mouth on word spans, and `visemeTrack` (`core/dialogue.ts`) shapes openness by viseme CLASSES
guessed from a word's letters (vowels open, b/p/m close, s/f narrow). Both are **labelled approximations** —
they read as speech rhythm at cartoon scale and are never phonetic truth; no doc or tool may claim otherwise.
The full statement is carried verbatim in SKILL.md §5.

### Blinking

One `blinkDirector(seed)` per character, a **different seed for every cast member**, kept for the whole film —
blinks stay irregular and the cast never blinks in sync. Add `blinkAt(t, [wordTime, …])` (take the max of the two)
for a deliberate blink on a thought beat: a realisation, a decision, a sly look.

### The slop checklist (run it on every QA sheet)

- Anticipation present before every big action (a dip, crouch or wind-back — not a move that starts at full speed)?
- Does the action's **peak land on its spoken word** (started 3–5 frames early via `beatStart`)?
- Is there a **hold after the peak** (6–10 frames minimum; ~60–70% of the shot held overall)?
- Do hands and props travel on **arcs, not straight lines** (`arc` / `arcV`, or an overshoot on the angle)?
- **Feet sliding?** Phase and bob must come from distance travelled (`walkPhase` / `walkBob`), never from `t`.
- Are blinks **irregular**, and are off-beat characters **not blinking in sync** (per-character `blinkDirector` seeds)?
- Is the **camera holding at both ends** of the shot (`camK`), moving only with intent, never constant drift?
- **One primary action only** in the shot — everything else held, breathing, or following through (`settle`)?

## 7. Universality contract

This skill is not fitted to any single video. What any future project — any story, any characters,
any props — can rely on **without re-testing**:

- **Canvas margin.** Every canvas character draws on a 1280×1408 logical canvas with the figure's
  512×1024 stage anchored centre-x: safety margins of 384 units to each side, 256 above the head
  and 128 below the feet (the below-feet margin absorbs the foot dip of a leaning figure).
  Nothing about a project's content changes this geometry.
- **Prop reach.** A held prop is guaranteed fully drawn if no part extends more than **200 logical
  units from the grip**, in any direction, at any arm angle; every built-in hat fits at any pose.
  The whole built-in PROPS library at pose extremes (both arms, kid proportions, leans to ±15°,
  two-shots at fov 36 and 55) is exercised by the stress reel and reports zero overflows.
- **Overflow gate.** `capture check` (and sheet mode) audits every registered canvas —
  built-in Toons automatically, project-local canvas characters via `registerOverflowCanvas` —
  and FAILS on any canvas overflow. An episode never ships with a clipped character.
  **Sampling caveat (honest limit):** the audit samples the film every **0.25 s** — a pose held
  entirely *between* two samples escapes it. Keep extreme poses on beats the sampler lands on,
  and judge the sheet as well; the gate plus the sheet together are the guarantee, not the gate alone.
- **Motion.** The `core/motion` curves and directors are pure functions of time/state with
  content-agnostic APIs: the beat rule, holds, arcs, distance-locked walk phase and irregular
  blinks (§6) apply to any action in any story.
- **Audio.** The mix normalises to −14 LUFS integrated / −1 dB true peak by a two-pass
  measurement, whatever the voice/music balance of the episode.
- **Runtime.** Authoring sources are TypeScript (strict); projects build with Bun (`bun run build`)
  into dependency-free JS — the built bundle is what the bridge transcribes into native film data.
  The capture tooling is the native adapter under Node (`node tools/capture_native.mjs`).
  Without Bun, only the template's shipped prebuilt bundle runs — edited sources need a build
  (SKILL.md §0 states the limit plainly).
- **Golden.** A sheet is a review deliverable, never a golden; what "golden"
  means — and every baseline, namespace and ceremony — is owned by
  `docs/GOLDEN.md`, which see. (Sampling note: `selftest.sh`'s own sheet step
  uses **1 s / 8 cols**; a sheet's sampling is a review choice, not a golden
  procedure.)

## 8. Poses & expressions (v4)

`POSES` (`template/src/core/poses.ts`, `import { POSES } from './core/poses'`) is a library of
curated **starting bundles** for `Toon#set`. A pose bundles arm / lean / head / mood state only —
it is a starting point for acting, not a finished performance.

| pose | bundles |
|---|---|
| `point` | `mood: 'neutral'`, `armR: [92, -6]`, `armL: [12, 8]`, `lean: 2`, `headTurn: 0.15` — one arm out pointing, body and face turned slightly toward the point |
| `wave` | `mood: 'happy'`, `armR: [158, 12]`, `armL: [10, 6]` — greeting hand raised high |
| `shrug` | `mood: 'neutral'`, `armL / armR: [75, -60]`, `bob: -6` — both forearms upturned, body lifted slightly: "who knows?" |
| `think` | `mood: 'neutral'`, `armR: [48, -118]` (hand to chin), `armL: [20, -30]`, `headTilt: 6`, `headTurn: 0.3`, `look: [0.4, -0.3]` — head tipped and turned, eyes aside |
| `celebrate` | `mood: 'laugh'`, `armL / armR: [150, 14]`, `bob: -8` — both arms thrown up, laughing |
| `mourn` | `mood: 'sad'`, `armL / armR: [4, 4]`, `lean: 5`, `headTilt: -4`, `bob: 4` — arms hanging, leaning forward, head bowed |
| `explain` | `mood: 'happy'`, `armR: [68, -42]`, `armL: [28, -24]`, `look: [0.3, 0]` — one hand presenting, the other mid-gesture |
| `listen` | `mood: 'neutral'`, `armR: [118, -105]` (hand cupped up by the ear), `armL: [10, 8]`, `lean: 3`, `headTilt: -5`, `headTurn: -0.2` — leaning in to hear |

**Spread-then-override contract:** spread the pose into `set()` first, then override any field
after it — later keys win:

```ts
p.set({ ...POSES.explain, mood: 'happy' });
```

Poses are **state bundles, nothing more**: they contain no functions, so they are safe in the
repaint key, and they obey the §6 purity rule like any other state (same state in, same drawing
out, at any `t`, in any order).

**Nine new poses (v5)** — the pose library is now 17; the v5 nine (bundles verbatim from `poses.ts`):

| pose | bundles |
|---|---|
| `react` | `mood: 'shock'`, `armL / armR: [34, -26]`, `lean: -3`, `squash: 0.03` — the hands-half-up flinch; the starting bundle under `reactCue` |
| `facepalm` | `mood: 'embarrassed'`, `armR: [120, 78]`, `armL: [10, 6]`, `headTilt: -6`, `lean: 4`, `bob: 2` — the hand lands at the **cheek edge**: arms draw before the head, so a literal palm-over-face is structurally impossible; the bowed embarrassed face carries the read |
| `sneak` | `mood: 'sly'`, `armL / armR: [35, -55]`, `lean: 8`, `bob: 2`, `look: [0.5, 0]` — mid-stride crouch, eyes slid aside |
| `exhausted` | `mood: 'tired'`, `armL / armR: [4, 2]`, `lean: 9`, `headTilt: -7`, `bob: 5`, `sweat: 1` — full stoop with a sweat drop |
| `dazed` | `mood: 'dizzy'`, `armL: [70, -15]`, `armR: [105, -40]`, `lean: -4`, `headTilt: 9`, `squash: 0.02`, `look: [0.3, 0.2]` — spiral eyes, uneven windmill arms |
| `boast` | `mood: 'proud'`, `armR: [25, -105]`, `armL: [38, -110]`, `lean: -3`, `bob: -2` — arms folded at the chest |
| `salute` | `mood: 'determined'`, `armR: [146, 30]`, `armL: [8, 6]` — right hand snapped to the brow |
| `read` | `mood: 'neutral'`, `armL / armR: [42, -48]`, `look: [0, 0.5]`, `headTilt: 4` — both hands down-forward holding a letter/book (pair with `PROPS.paper` / `PROPS.book`) |
| `elderStoop` | `mood: 'neutral'`, `armL: [12, 8]`, `armR: [20, -30]`, `lean: 7`, `headTilt: -5`, `bob: 3` — the age posture; pairs with `LOOK_PRESETS.elder` |

**Two new moods (v5)** — the mood list is now 19:

- `puzzled` — one brow up, the other down, a short diagonal mouth: "wait, what?" — the not-quite-getting-it beat.
- `deadpan` — heavy lids dropped further, a perfectly flat mouth: the driest delivery in the kit; the wide-gag's face.

**Five new moods (v4)** — the v4 five (the list reached 17 in v4, 19 in v5):

- `determined` — heavy lids, brows angled in, a flat straight mouth: set-jaw resolve, "I'm doing it anyway."
- `embarrassed` — brows raised at the inner ends, blush on both cheeks, a small wavy mouth: flustered, caught out.
- `awe` — eyes wide like `shock` but with a bigger, sparkling pupil, and a small open mouth: wonder, not alarm.
- `suspicious` — one brow cocked up, the viewer's-left eye narrowed, mouth skewed to one side: "I don't buy it."
- `relieved` — eyes closed in the happy arc, mouth curved open in a small exhale: the danger just passed.

**Head control (v4):** two new state fields, both defaulting to 0 (at 0 the drawing is exactly v3):

- `headTilt` — degrees, rotation about the neck pivot; + tips the head top toward screen-right.
  A few degrees (±4–6 in the pose library) reads as thought, sympathy or doubt; it is an accent, not a pose on its own.
- `headTurn` — −1..1; + turns the face toward screen-right. The face features shift by `headTurn × 30`
  stage units, the hat/bun by `headTurn × 18` (parallax lag behind the features), and eye spacing
  compresses with `|headTurn|` — the head outline itself stays centred. Keep it inside ±0.8 for a
  drawn turn; past that you are asking the plane, not the drawing, to turn (see §9).

## 9. Perspective & facing (v4)

**Perspective is opt-in, per Toon:** `new Toon(look, { perspective: true })`. With it on, `face(cam)`
also pitches the plane toward the camera's height — the pivot pitch is the camera's pitch angle
**damped by 0.45** and clamped to ±0.38 rad — so a character shot from above tips their top toward
the lens and one shot from below tips it away, instead of staying rigidly vertical. Pair it with the
drawing-side compensation in every `set()`:

```ts
p.set({ camPitch: camPitchOf(p, cam.position) });
```

`camPitchOf(toon, camPos)` returns the camera pitch relative to the toon, normalised to −1..1; fed
in as `camPitch` it scales the drawn head radius by `1 + 0.04 × camPitch` and slides the face
features with the angle, so drawing and plane agree. Both halves default off / 0, and with them off
the output is v3-identical.

What perspective is **NOT**: it is not a cure for pasted-on staging. It corrects the plane's pitch
for the camera height; it does not fix a character planted at the wrong scale, on the wrong ground
line, or lit for a different scene. Composition — placement, scale, ground contact (§10), atmosphere
(§11) — still does that work.

**Facing honesty:** a Toon is a flat plane that `face()` yaws to the camera, and characters read
cleanly to about **±75°** of facing. At **90° the plane is an invisible edge-on sliver** — that is a
physical limit of a flat cut-out, not a bug, and no state fixes it; stage around it (the §4 rule —
keep the camera within ~60° of facing people — still stands as the working margin).

**Multi-plane heads (v4, shipped opt-in):** `new Toon(look, { multiPlane: true })` draws the head
on its own second plane, pushed **0.055 m** toward the viewer from the body plane, and `face()`
rotates that head plane by `headTurn × −0.22`, so a head turn (§8) gains real parallax against the
body instead of only shifting the painted features. Verdict from the charter reel's prototype stills
(fixed ~30° camera azimuth, `headTurn` sweeping −0.8 → +0.8): **a single clean head disc, no neck
seam, no doubling** — shipped as an opt-in. Be honest about the size of the effect: with a 0.055 m
plane offset the **parallax is gentle**, a seasoning on a turn, not a 3D head. Default off =
v3-identical (one plane, one canvas, exactly as before).

## 10. Ground contact (v4)

**`toon.groundY` — the shadow's surface.** The character's feet line is `group.y` (where you place
the group with `.at(x, y, z)`); the blob shadow's surface is the separate `toon.groundY` field
(default 0). For a character standing on a platform, step or bench top: stand the group on the
surface (`.at(x, surfaceHeight, z)`) **and set `toon.groundY` to that same surface height**, so the
blob stays glued under the feet instead of falling to the floor below:

```ts
p.at(1.2, 0.6, -2);  p.groundY = 0.6;   // standing on a 0.6 m platform
```

**Blob behaviour:** the blob tracks the height above `groundY` (`air = group.y − groundY`, clamped
0..3 m). At contact (`air` 0) it sits tight under the feet at its construction size and opacity
(0.55). As the character rises — a jump, a hop, being lifted — the blob stays on the `groundY`
surface, **shrinks** (`1 / (1 + air × 0.55)`) and **fades** (`0.55 × exp(−air × 1.1)`), and lands
tight again on touchdown. `groundY` is synced wherever the blob is (`set()` / `face()` / `.at()`),
so set it once per staging, not per frame.

**`sitOn` — seat height in metres.** With `legs: 'sit'`, pass the seat's height above the feet line
as `sitOn` and `set()` converts it to the drawing's seat drop (`sitOn × 1024 / H` stage units);
omitting it keeps the v3 default seat exactly:

```ts
p.set({ legs: 'sit', sitOn: 0.45 });   // sitting on a 0.45 m bench
```

Honest limits — this is a **sprite-space seat**, not a solved contact: on a high seat the drawn feet
**dangle above the floor**; on a low seat they **plant on it** (the shin endpoint is clamped at the
floor line). And the group origin stays at **the ground under the seat** — `sitOn` raises the hips
inside the drawing, it does not move the group — so position the character so the seat's edge is
under them, with the group's feet line on the floor the seat stands on.

## 11. Atmosphere & environment matching (v4)

`ATMOSPHERES` (`template/src/core/env.ts`) bundles a whole scene's light into ten presets (seven
from v4, three added in v5). Each preset carries the sky-dome colours, a cloud tint, scene fog,
key / rim / hemisphere values for a light rig, a render `grade` and a character `tint`.

| preset | the light it makes |
|---|---|
| `dawn` | low warm-pink key raking in from the side (`keyPos` set), pale haze fog (near 24, far 115) |
| `noon` | **neutral** — the values the sets and engine already ship: no fog, key `#FFF0D6` at 2.6, identity grade/tint. Adopting it changes no pixel |
| `golden` | rich amber key, low from the side (`keyPos` set), warm haze far off (fog near 30, far 140) |
| `dusk` | purple-orange evening (`keyPos` set), fog near 28, far 120 |
| `night` | dim blue moonlight — weak blue key (`keyPos` set), very low hemisphere bounce, fog near 18, far 90; characters pulled a quarter of the way (`fogMix` 0.25) toward the blue-grey fog colour |
| `storm` | grey flat light, low-contrast key with the hemisphere doing most of the work, near grey fog (near 12, far 65) |
| `fog` | white-grey everything, fog starting almost at the camera (near 3, far 38) — the world dissolves within a few dozen metres and characters fade hardest into it (`fogMix` 0.35) |
| `snow` (v5) | pale blue-white winter light: warm-white key, bright haze fog (near 20, far 95), exposure a touch up (1.05); the lowest-contrast preset family for captions — judge caption legibility on the sheet |
| `underwater` (v5) | deep blue-green: cyan key from directly above, fog near 4 / far 42 (the world ends fast), grade slightly cooled (`warm` −0.06); pair with `spaceLite`-style restraint — no bubbles/particles ship, the grade carries it |
| `dust` (v5) | desert haze / dust-storm-lite — a warm tan wall of air (fog near 10, far 60, `#E8C79A`), amber key, grade warmed (+0.07); the `desert` / `fieldCamp` sets' preset |

**Call pattern:** `applyAtmosphere(scene, name, { rig, sky })` returns the preset. `rig` is the
set's `sunlight()` return (the outdoor sets expose it as e.g. `ST.sun`); interiors, whose rig is a
partial `{ key }`-only object, are also safe — every rig field is optional and guarded. Pass
`sky: false` when the set dresses its own sky, or when the call must stay pixel-identical:

```ts
const preset = applyAtmosphere(ST.scene, 'dusk', { rig: ST.sun });
// grade is ADVISORY — feed it into your own render look:
E.render(scene, cam, { sat: preset.grade.sat, warm: preset.grade.warm, exposure: preset.grade.exposure });
```

**Grade is advisory:** `applyAtmosphere` never touches the renderer. It sets scene fog, re-dresses
the sky dome + cloud sprites (unless `sky: false`), adjusts the rig (key colour/intensity, key
position only when the preset sets one, rim intensity, hemisphere colours/intensity), and runs the
env-match pass below. The shot still owns its `E.render` look and can override any part of the grade.

**`envMatch: true` — characters tinted toward the scene.** Opt in per Toon:
`new Toon(look, { envMatch: true })`. The Toon registers itself on its group (`group.userData.toon`),
and `applyAtmosphere`'s env-match pass finds every such Toon in the scene and calls
`matchEnv(preset.tint)`. The tint is derived from the preset's `EnvTint { sat, warm, exposure, fogColor, fogMix }`:
`warm` scales the red/blue channels by `1 ± warm × 0.6`; `sat < 1` mixes every channel toward grey
(0.92) by `(1 − sat) × 0.25` — a multiply approximation that can mute a character toward the scene
but cannot truly desaturate a painted colour; `exposure` is applied as its square root, clamped to
1.15; and `fogMix` lerps the result toward `fogColor`. The template example adopts this with the
neutral `'noon'` preset on every set (`applyAtmosphere(scene, 'noon', { rig, sky: false })` outdoors,
no rig indoors) — noon's tint is the identity tint, so the path is exercised with **zero visual change**.

**Fog reaches characters two ways:** a Toon's plane material is a `MeshBasicMaterial`, which honours
`scene.fog` like the set's materials, so people and world fade with distance consistently; and the
`envMatch` `fogMix` tint pulls the character's own colours toward the fog colour even at close range.
(The sky dome and cloud sprites opt out of fog — `applyAtmosphere` re-colours them directly.)

## 12. Cast, continuity & composition QA (v4)

**Define the cast once.** `registerCast(name, look)` / `castLook(name)` (`template/src/core/cast.ts`):
register each character's one true look at the top of the shot setup, then build **every set's own
copy** of that character from `castLook(name)` — each set needs its own Toon instance, and the
registry is what stops the copies drifting apart:

```ts
Object.entries(LOOK).forEach(([k, v]) => registerCast(k, v));
const person = (k, opts) => new Toon(castLook(k), { envMatch: true, ...opts });
```

Registering the same name twice with a different identity logs a `console.error` naming the
character and the differing fields and keeps the **first** registration; `castLook` on an
unregistered name throws.

**Identity vs state.** A look's identity — the fields `lookSignature(look)` signs, in fixed order —
is: `body`, `pattern`, `patCol`, `hat`, `hatCol`, `band`, `neck`, `neckCol`, `head`, `kid`, `extra`
(sorted). Deliberately **not** identity: `stamps`, `dots`, `shade`, `patCol2`, `hairCol`,
`mustacheCol` (and the name itself) — surface details a story may legitimately restyle mid-film.
And per-shot **state is never identity**: mood, arms, props, head control — everything passed to
`set()` — is acting, and changing it shot to shot is the job, not a continuity error.

**What capture check prints.** In check mode (both runtimes) capture prints a
`CAST: a, b, c` line (from `OP.cast()`, when the page provides it) and audits every cut-out's
signature (`OP.cutouts()` `sig`) across the shots it samples:

- `CONTINUITY: clean (N named characters tracked)` — every named character kept one signature.
- `CONTINUITY VIOLATION: <id> in <shotId> — changed: <field, field>` — the same character appeared
  with a different identity; the changed identity fields are named. **Violations FAIL the check**,
  exactly like a canvas overflow.

**Sheet `--guides`.** `capture_native.mjs sheet … --guides` overlays
composition guides on every tile: a white **rule-of-thirds grid** (`drawgrid` 72×128 on the 216×384
tile) and a red outline of the **caption zone** (`drawbox` at tile y 268, height 42 — the frame's
y 1340..1550 zone, §5). Use it to judge placement against thirds and to catch faces/props drifting
into the caption zone; without the flag the sheet is unchanged.

**Field notes from the charter reel:**

- **Fixed-facing trap.** A shot that never calls `face()` inherits the Toon's **previous pivot
  rotation** — and capture draws shots out of order (check/sheet jump around the film), so "previous"
  is whatever unrelated shot was drawn last, not the story-previous shot. For fixed-facing staging
  (a character deliberately held at a set angle), **zero `pivot.rotation` explicitly** in the shot
  (`p.pivot.rotation.set(0, 0, 0)`, or set the exact yaw you want) — never rely on it still being 0.
- **Attach origin semantics.** `attach()` (§2) anchors the object's **own origin** at the hand:
  offsets read from that origin. `WD.crate`'s origin is its **base**, so a crate attached with no
  offset sits its base at the hand — allow for the object's height in the offset (or in where you
  expect it to hang) instead of assuming a centred origin.

## 13. Acting performances (v6)

Poses (§8) are instants; **performances** are arcs. `core/acting.ts` ships full emotional performances as
parameterised clips in `ACTING_LIBRARY` — laughing fit, crying sob, anger build, fear-tremble build, joy
burst, grief collapse, suspicion narrow, relief exhale, determination set, love swoon — each a body clip
with its mood arc attached (fetch the pair with `getActingFn` / `getActingDef`; attach a mood arc to any
other body clip with `withMoodCue`, sequence performances with `chainActing`). Use a performance when the
beat is the *change* of feeling over 1–4 s; use a pose + `moodCue` when the beat is a held reaction. The
performance owns its arc — don't fight it with per-frame mood overrides inside its span.
