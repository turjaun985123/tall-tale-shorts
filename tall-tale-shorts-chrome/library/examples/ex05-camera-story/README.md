# EX05 — Camera Story: The Bell

**Teaches: the cinema module** — `core/cinema.ts` — composed camera moves, and a **match cut** planned with `planMatchCut`.

## The story
Finn hears the supper bell from the hill (line 0), hurries down to the cottage door (line 1), and inside, the keeper is already ladling the soup (line 2). The exterior and interior are ONE continuous shot-pair: the cut at the door does not move Finn in the frame.

## What to look at in the code
- The exterior camera is **three composed segments**, each a pure `(lt) => Partial<CamState>`: `arcMove` (establish), `pushIn` between two `camForScale`-solved poses (medium → mediumClose — endpoints computed from Finn's height and the scale table, not eyeballed), and `panFollow` riding his walk with look-ahead. Segments layer over bases with `mergeCamPartial`.
- `applyCam` is the bridge: `toRigFrame(state, 36)` → the v5 `shoot()` call, with the state's `focus` channel passed through to the engine's bokeh.
- **The match cut is planned, not hoped for**: at build time the exterior camera's final state is evaluated, and `planMatchCut` solves the interior camera so Finn's head sits at the *same screen position at the same scale* (`keepScale`) on both sides of the cut.
- The interior push + rack focus are the same kind of move expressed as **data** — a `CamClipDef` through `evalCamClip` (cam keys move into their key over `moveSecs`; the focus channel is a scalar track). Function path outside, data path inside: one camera language.

## Run it
Copy `script.json`, `src/shots.ts` and `data/` into a fresh template copy, then the usual pipeline. The shipped `data/` is estimate.py output.

## Honest limits
- Finn's walk is a hand-authored path function (position is the shot's job); ex02's driver is the production answer for longer travel.
- The match cut's guarantee is geometric (screen position + scale of the head point). Lighting and background change across the cut — that contrast is the point of the device.
- The keeper is the shipped `adult` def — a plain stickman; the cinema is the subject here, not character authoring (ex01).
