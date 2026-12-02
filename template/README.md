# A fresh Tall Tale project (Chrome-edition template)

Scaffolded by `scripts/new_video.sh` from the skill's template.
**Capture is Chrome**: the renderer
is headless Chrome (three.js / WebGL, GPU-accelerated via ANGLE on
Linux) driven through `tools/capture.mjs`.

## What is in a fresh project

| Path | What it is |
|---|---|
| `script.json` | The story: lines, caps, voice, music (rewrite it). |
| `src/shots.ts` + `src/core/` | The authoring source — shots, cast, engine. Capture executes this (via the built bundle) in the page; it is not transcribed anywhere. |
| `index.html` | The film page. Loads `build/main.js`; `src/main.ts` publishes `window.OP` — the entire capture API surface (`draw` / `frame` / `shots` / `captions` / `cues` / `cutouts`). Every film mode opens this page. |
| `castsheet.html` | The cast page. Loads `build/castsheet.js`; `src/castsheet.ts` publishes `window.CAST`. Opened by `capture.mjs castsheet` only. |
| `sheet.html` | The style-sheet page (loads `build/sheet.js`). A manual deliverable that regenerates the skill's `style-sheet.png` — despite the name it has nothing to do with `capture.mjs sheet` (the contact sheet). |
| `build/` | The built bundles (`main.js`, `sheet.js`, `castsheet.js`) from `bun run build`. `castsheet.js` is generated at scaffold time, never shipped. |
| `tools/capture.mjs` + `tools/CAPTURE-CHROME.md` | The capture tool and its contract. Modes: `check` · `cues` · `sheet` · `frames` · `video` · `castsheet` · `preview`. |
| `tools/voice.py` + `tools/words.py` | Standalone project copies added by the scaffold for local use and CI. |
| `.github/workflows/short.yml` + `CI.md` | Push-triggered review artifact and the approval-gated full-video workflow. |
| `tools/capture.ts` | The Bun/TypeScript port of `capture.mjs` (same CLI, same env). Shipped for parity; the wired default is `node tools/capture.mjs`. |
| `tools/perf_probe.mjs` | Standalone frame-cost diagnostic (not a pipeline step) — see `CAPTURE-CHROME.md` for its quirks. |
| `tools/*.py` (mix, discover, measure, …) | The unchanged non-capture tooling. |
| `data/` | Timing + audio land here (`lines.json`, `words.json`, `cues.json`, `mix.wav`). The template film's timing set is stripped at scaffold time. |
| `renders/`, `review/` | Outputs. Frames are JPEGs from the page; there is no PNG frame cache and no `.render.json` sidecar in this edition. |
| `fonts/`, `vendor/`, `tests/`, `tsconfig.json`, `package.json` | Carried from the template unchanged (the `bun run build` step is TypeScript compilation only). |

## The flow

```bash
bun run build                                   # after editing src/*.ts
python tools/voice.py . && python tools/words.py .  # local narration + Whisper timing
node tools/capture.mjs cues                     # data/cues.json (from the page's OP.cues())
python tools/mix.py .                           # data/mix.wav
node tools/capture.mjs check                    # QA gate — read the capture: gl_renderer= line
node tools/capture.mjs sheet review/all.jpg
node tools/capture.mjs castsheet review/cast
node tools/capture.mjs video renders/<name>.mp4
```

Fresh projects also include `.github/workflows/short.yml`. Pushes to the
public project repository run narration, strict word timing, build/lint,
five parallel scene and caption audit workers, audio mix/measurement, and
contact-sheet capture. The review artifact contains all five worker reports,
the full-film sheet, cast sheet, posters,
timing text, narration, and mix. The workflow does not render an MP4 on push. After approving
the review artifact, run **Actions → Tall Tale short review and render → Run
workflow** with `render_video` enabled to produce and download the full MP4.
See `CI.md` for repository setup and the full review cycle.

The master encode is unchanged: x264 CRF 18 (draft: `--draft`,
CRF 23). The browser comes from `CHROME` or capture's discovery
list; the GPU route and its proof (the `capture: gl_renderer=…`
capability line) are specified in `tools/CAPTURE-CHROME.md`.
There is no bridge step. Capture checks source, page, and bundle hashes
before Chrome starts and automatically runs `bun run build` when needed.
Use `--no-autobuild` or `AUTO_BUILD=0` to make stale sources fail closed.

Shot boundaries cut directly by default. For adjacent beats in connected
geography, an incoming shot may define `transitionIn` with a shared connector
world and a camera path from `src/core/transitions.ts`. The route callback
renders the journey; the endpoint should match the incoming shot's camera
start. `node tools/capture.mjs check` reports route spans. See the skill's
`library/cameras.md` for authoring and visual review requirements.
