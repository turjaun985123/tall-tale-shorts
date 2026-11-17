# EX02 — Walk and Arrive: Finn Walks to the Signpost

**Teaches: the locomotion driver** — `core/locomotion.ts` — plus the arrival acting beat that follows root motion.

## The story
Finn hurries down the meadow path to the old signpost (line 0), stops, reads it, and grins on "Home" (line 1).

## What to look at in the code
- `spec` — a path as **closed-form segments**: `accel` (0 → 1.25 m/s), `steady`, `decel` with a small `skid`. `locomotion(spec)` compiles it once into a pure driver; `DRIVE(lt)` returns a `LocoFrame` — the shot applies `f.at` to `Toon#at` and `f.state` to `Toon#set` and never integrates anything itself. Seek any frame in any order: same pose.
- **The walk is budgeted by the narration**: segment durations are fractions of `L(1) − cut(0)`, so the stop lands ~0.35 s before line 1 whatever the voice's pace. Movement is timed against the voice, not guessed in seconds.
- Mood is NOT the driver's business: `beatMood(f)` reads `f.segment` and layers the face over the gait.
- Shot 2 is the **arrival**: once the driver ends, the base layer becomes the idle clip, and the acting is a pose-clip (`poseClipFn('read', …)`) plus a `nodClip` on its own word-offset clock.

## Run it
Copy `script.json`, `src/shots.ts` and `data/` into a fresh template copy, then the usual pipeline (voice/words/mix/capture). The shipped `data/` is estimate.py output.

## Honest limits
- One character, one straight path, no turn segment (the driver's `turn` kind is exercised in Agent 11's own tests, not here).
- The tracking camera is the v5 idiom (fixed offset from `f.at`); solver-framed camera moves are ex05's subject.
