# WORLDS — sets, sky, 3D props, atmospheres

Everything a scene is built from. All of it is also in `library/index.json`
(kinds `set`, `prop3d`, `atmosphere`, `held`) with copy-paste snippets;
this doc is the orientation + the contracts that bite.

## Sets (`core/world.ts`)

| set | call | returns / notes |
|---|---|---|
| `mainStreet` | `mainStreet(E, opts)` | the small-town street; `buildings` carries each shop's position |
| `interior` | `interior(E, { preset?, … })` | a room. **Presets (v5):** `shop` (the v4 defaults, verbatim), `home`, `office`, `classroom`. Resolution order: an explicit option beats the preset, which beats the built-in default — resolution is `!== undefined`, so an explicit `null`/`false` wins over a preset's value. Returns the room's `fills` |
| `meadow` | `meadow(E, opts)` | open grass, fence optional |
| `openSky` | `openSky(E, { deckY?, deckOn?, cloudCol?, sunAlt? })` | **altitude**: sun + a cloud deck far below (default `deckY` −55). NO ground and NO stage, by design. Returns `{ scene, sun, deck, cloudsNear }` |
| `farm` | `farm(E, { sunset?, crops?, barnCol?, houseOn? })` | returns `{ scene, sun, stage, barn, house, field }` |
| `desert` | `desert(E, { oasis?, bones?, sunset? })` | returns `{ scene, sun, stage }`; pair with the `dust` atmosphere |
| `snowfield` | `snowfield(E, { blizzard?, cabin?, pond? })` | returns `{ scene, sun, stage }`; pair with `snow` (the lowest-contrast combo in the kit — judge captions on the sheet) |
| `beach` | `beach(E, { sunset?, palms?, boatOn? })` | returns `{ scene, sun, stage, sea, foam }` |
| `cityStreet` | `cityStreet(E, { len?, night?, blocks? })` | returns `{ scene, sun, stage, buildings }` |
| `mountain` | `mountain(E, { sunset?, snowline?, cabin? })` | returns `{ scene, sun, stage }` |
| `fieldCamp` | `fieldCamp(E, { dawn?, tents?, tower? })` | a camp, not a battlefield — tents, sandbags, a watchtower. **No weapons, no gore, ever** (the set's own doc comment carries the rule). Returns `{ scene, sun, stage }` |
| `spaceLite` | `spaceLite(E, { earth?, landerOn?, flagCol? })` | a minimal off-world set; **envMatch is OFF here by design** (documented in the set) — don't re-enable it casually. Returns `{ scene, sun, stage }` |

World pieces (same module): `sky, clouds, sunlight, hills, tree, pole,
wire, lamp, barrel, crate, car, fence, bunting, signBoard, facade, extras`
+ v5 `palm, cactus, peak, stars, cloudDeck, fgLeaves`.

### The openSky falling contract

There is no floor to land on and no stage to stand on, so altitude staging
inverts the usual rule: **the world moves, the character stays.** Keep the
character near the origin; move the cloud deck (and the camera) to sell
climb and fall. A landing is a **cut** to a ground set, never a touchdown
inside openSky. Stage parachute work with `parachute()` — its origin is
AT the harness, where the character hangs.

## 3D props (`core/props.ts`)

Placed in the scene; handed to a character only via `attach3D` (STYLE §2).
v4: `house()` (`.door` opens), `signpost`, `platformScale()` (`.set(lbs)`),
`train()` (`.update(t)` — its puffs are the kit's smoke), `rails`,
`cubbies`, `mailSack`, `parcel`, `desk`, `poster(lines)`, `chickCrate()`.
v5: `aircraft()` (`.update(t)` spins the prop — the only animated part),
`parachute()` (origin AT the harness), `windsock`, `barn`, `tent`,
`sandbags`, `watchtower`, `boat`, `balloon`, `lander`, `table` (box centered
at `0.74 m`, thickness `0.06` → **real top surface at `0.77 m`**; place plates
at `0.772` and props on plates at `0.790` so nothing sinks into the wood),
`chair` (seat slab centered at `0.45 m`, top `0.475 m` — pair `sitOn: 0.45`), `shelf`,
and the attach-first trio `lantern3D` / `bucket` / `toolbox` — **origins
AT the handle**, so `attach()` needs no offset archaeology; their natural
hang below the grip is 0.33 / 0.46 / 0.33 m.

### Set prop isolation (`registerStageProps` completeness rule)

When a set builder (`buildRoom`, `buildCottage`, etc.) creates alternate props
in the same `THREE.Scene` (for instance different meals, morning vs birthday
plates, cups, or garlands), register **every** swappable prop in
`registerStageProps(scene, [...])` before `buildShots` runs `stage()`. Any
visible prop omitted from `registerStageProps` is invisible to `stage()` and
remains rendered on screen across every subsequent shot in that scene.

## Held props (`PROPS`, `core/toon.ts`)

36 canvas props drawn at the grip, bound by the **200-unit prop-reach
contract** (STYLE §2/§7): legacy 15 (`parcels, book, ticket, purse,
letters, rubberStamp, stamp, cash, bill, stack, paper, mirror, cup, key,
sign`) + v5 21 (`axe` first — the one that clipped in production — then
`hammer, wrench, shovel, apple, bottle, sandwich, fish, flower, egg,
feather, ball, trophy, phone, camera, radio, umbrella, lantern, map,
rope, medal`). The v5 21 were measured from the draw code: all ≤ 190
units of reach, `shovel` tightest at 186 — re-measure it if redrawn.
Two legacy exceptions live outside the guarantee and say so in their
index entries: `sign` (~250) and `parcels` (~220).

## Atmospheres (`core/env.ts`)

Ten presets — `dawn, noon, golden, dusk, night, storm, fog` (v4) +
`snow, underwater, dust` (v5) — applied with
`applyAtmosphere(scene, name, { rig, sky })`. The full per-preset table
(light, fog ranges, grade, tint) is STYLE §11. Remember: the grade is
**advisory** (the shot feeds it into its own `E.render` look), and a
preset may carry optional scene `fills` (v5) that `applyAtmosphere`
applies when present — v4-style rigs without `fills` render identically.

## v6 sets, props and held items (integration roster)

- **Sets** (`core/world2.ts`): `forest` (seeded tree line, brush and a
  log seat), `pondBank` (bank, reeds and still water staging).
- **3D props** (`core/world2.ts`): `treeLine`, `underbrush`, `fallenLog`,
  `mushroomCluster`, `fern`, `ferns`, `steppingStones`, `pathStones`,
  `reeds`, `windowShaft`, `bookshelfWall`, `rug`, `fireplace`,
  `railFence`, `fenceRun`, `gate`, `trailMarker`.
- **Held props** (`core/props2.ts`, all reaches measured ≤ 200 units):
  `nest`, `bandage`, `dropper`, `splint`, `berrySprig` — the Finn/Pip
  care kit.
- **Held** (`core/butterfly.ts`): `butterfly` — the painted butterfly
  (~110-unit disc at size 1), drawn by `drawButterfly` and registered as
  a held painter so staging tools can measure it like any other prop.

## Persistent locations (`core/worlds.ts`, v7.6)

Sets are rebuilt per story; **locations are the places the story keeps
returning to**, and they must be the same place on every visit — same set
signature, same atmosphere — unless the story itself changes them. The
registry in `core/worlds.ts` (pure TypeScript, no three.js) is how a
project declares and proves that:

1. **Declare each location once**, when the sets are built:
   `registerLocation('post-office', { set: 'interior', atmosphere: 'noon' })`
   — `set` is the builder/set signature id that stages the place,
   `atmosphere` the `applyAtmosphere` preset it lives under, `timeOfDay`
   optional free text (tracked and reported, never itself a violation).
   One set may stage several locations (the template's single meadow
   build is both `family-home` and `grandma-house`), and several
   locations may share one set signature — identity is the location id.
2. **Tag every shot** with the place it stages:
   `tagShotLocation('S02', 'post-office')`. A tag may carry per-shot
   overrides (`{ set, atmosphere, timeOfDay }`) for what the shot
   actually staged when it deviates from the registered def.
3. **A deviation needs a declared reason.** If the story explicitly
   changes the place — a storm arrives, night falls — the deviating tag
   carries it: `tagShotLocation('S09', 'meadow', { atmosphere: 'storm', worldChange: 'storm arrives' })`.
   A declared change is continuity; an undeclared one is a violation.

The capture check reads the registry after the shots are built and
prints **`WORLD CONTINUITY: clean`** when `worldContinuityReport()`
finds no violations — a violation names the location, the field (`set`
or `atmosphere`), every distinct value seen, and the shots on the
conflicting sides. Two rules to know:

- **Registering the same id twice with a different set/atmosphere is
  recorded, never silently overwritten** — the first registration stays
  canonical and the disagreement itself reports as a violation. No
  `worldChange` can cover it: two builders disagreeing about what a
  place *is* is not a story change.
- **Untagged shots are reported as untagged, not failed, in v7.6** —
  the check lists them so a project can adopt tagging incrementally;
  only an actual set/atmosphere conflict between tagged shots (or
  registrations) is a violation.
