# EX04 — Weather Mood: The Squall

**Teaches: environment animation** — `core/envanim.ts` — plus atmosphere grading and secondary-motion response (`core/secondary.ts`).

## The story
A golden, still afternoon (line 0). The wind stands up, the trees whisper, the first rain arrives (line 1). Finn holds his ears against the squall — and laughs (line 2).

## What to look at in the code
- `SQUALL` — the weather as **data**: an `EnvClipDef` whose scalar tracks swell `wind` and `rainAmt` over a base `EnvParams`. One staging function (`stageWeather`) serves all three shots, so the weather is continuous across the cuts.
- **The composition rule**: systems (`treeSway`, `cloudDrift`, `rain`) are re-sampled with the CLIP's wind from `envClipState` — what the state reports is what the trees, clouds and rain do. They can never disagree.
- The rain is drawn from `rain()`'s field (drop positions/slant/alpha in field fractions) as streaks on the 2D canvas after `blit()` — under the captions, over the world.
- **Secondary response**: Finn's `lean` is the gust envelope (`windField().gust`) run through `springResponse` — an analytic spring — so he is pushed a half-beat AFTER each gust lands. The driver re-derives the clip's wind at every sample time, keeping the response seek-safe. His `headTilt` gets one `earFlick` impulse at the squall's first blast.
- Pip's huddle is keyed to the same state (`rainAmt` → squash), so both characters weather the same storm.
- The grade is `applyAtmosphere(..., 'golden', ...)` — the calm is a lighting choice; the squall is an animation choice. They are separate systems.

## Run it
Copy `script.json`, `src/shots.ts` and `data/` into a fresh template copy, then the usual pipeline. The shipped `data/` is estimate.py output.

## Honest limits
- The atmosphere grade itself does not animate (atmospheres are per-set, applied at build); the *mood* change is carried by wind/rain/acting. A grade crossfade would need two sets or an env.ts extension — noted for integration.
- Finn's ear flick drives the drawn `headTilt` channel — that routing is ex04's own staging choice (`src/shots.ts` feeds `secondary.earFlick(...)` into `headTilt`). The ear appendage painter HAS landed: fox ears are drawn in `template/src/core/toon.ts` (head appendage block), tilted per ear by the `earA` / `earAL` / `earAR` state channels. So the flick reads as a head accent here because ex04 routes it to `headTilt`, not because a moving ear is unavailable — routing the same impulse into `earA` would move the ears.
