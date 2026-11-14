# EX01 — First Character: Wren Says Hello

**Teaches: the character system** — `core/characters.ts` (define + instantiate) with the cliplib idle layer and talk loop on top.

## The story
Wren keeps the garden at the edge of the village. The narrator introduces her (line 0, voice-over); then Wren greets the sun herself (line 1, on camera).

## What to look at in the code
- `WREN_DEF` — a character as **data**: one `defineCharacter` call is her entire identity (look, height, capabilities). It is validated against the frozen CharacterDef contract at import and frozen in the registry — no scene can quietly restyle her.
- `person()` — the registry's `instantiate()`: one Toon per set, height from the def, per-set options passed through. This replaces the v5 template's hand-typed `LOOK` table + `registerCast` calls.
- Shot 1 is **only** the idle layer: `idleBreatheClip` + `idleLookAroundClip` on disjoint channels, merged with `mergePartials`. If a character looks dead at rest, the fix is here, not in the shot.
- Shot 2 layers the **talk loop** (`makeTalkLoop(T.words, { line: 1 })` — a factory, because the clip's data is this project's word timings) and a **gesture** (`waveHelloClip`) whose clock is offset so its peak lands on the word "Hello". The talk loop goes ONLY on the character delivering an on-camera line.

## Run it
Copy `script.json`, `src/shots.ts` and `data/` into a fresh template copy (replacing its files), then the usual pipeline: `voice.py` + `words.py` when you want the real voice (the shipped `data/` is estimate.py output), `mix.py`, capture.

## Honest limits
- Miniature: ~9 s, one set, one character. It teaches definition + idle + talk, not staging or camera.
- Wren's ears/tail: none — she is a plain stickman (`capabilities: ['speech']`). Appendage characters are ex06's Finn and Pip.
