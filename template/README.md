# A fresh Tall Tale project (native-first template)

Scaffolded by `scripts/new_video.sh` from the skill's native-first
template (Chrome-replacement wave, Batch 2). **Capture is native
only**: the renderer is TaleRender (native Rust + wgpu) driven through
`tools/capture_native.mjs`. This template ships no browser capture
file, and no step of making a film from this project starts a
browser.

## What is in a fresh project

| Path | What it is |
|---|---|
| `script.json` | The story: lines, caps, voice, music (rewrite it). |
| `src/shots.ts` + `src/core/` | The authoring source — shots, cast, engine. The bridge transcribes this; it is not executed by a browser in the native pipeline. |
| `src/main.ts`, `src/sheet.ts`, `src/castsheet.ts` | Retained authoring/catalog sources (`castsheet.ts` is the catalog enumeration `tools/castsheet_native.py` reads). Their old browser pages (`index.html` / `sheet.html` / `castsheet.html`) are quarantined out of the template — see the skill batch's REMOVALS.md. |
| `tools/capture_native.mjs` + `tools/CAPTURE-NATIVE.md` | The capture adapter and its contract. Modes: `check` · `frames` · `sheet` · `video` · `castsheet`; `cues` routes to the emitter below; `preview` is retired (it only ever served a page to a browser). |
| `tools/native_modes/` | The adapter's mode modules: `check_mode.mjs`, `sheet_mode.mjs`, `castsheet_mode.mjs`, `mode_dispatch.mjs`, `filmdata_validate.mjs`, `era_hint.mjs`, `render_meta.mjs`. |
| `tools/cues_native.py` | Emits `data/cues.json` from the bridged scene data (the shape `tools/mix.py` consumes). |
| `tools/castsheet_native.py` | Generates native castsheet scene data (catalog or project cast) for the adapter's `castsheet` mode. |
| `tools/*.py` (mix, discover, measure, …) | The unchanged non-capture tooling — none of it ever needed a browser. |
| `data/` | Timing + audio land here (`lines.json`, `words.json`, `cues.json`, `mix.wav`). The template film's timing set is stripped at scaffold time. |
| `native/` | The bridge skeleton — see `native/README.md`. Empty until bridged; `native/BRIDGE-STATUS.txt` says so. |
| `renders/`, `review/` | Outputs. Native PNG frames cache in `renders/native-frames/`. |
| `fonts/`, `vendor/`, `tests/`, `tsconfig.json`, `package.json` | Carried from the template unchanged (the `bun run build` step is TypeScript compilation only). |

## The flow

```bash
bun run build                                   # after editing src/*.ts
# voice + words via the skill's scripts/voice.py + scripts/words.py
# bridge: build native/ (see native/README.md)
python3 tools/cues_native.py .                  # data/cues.json
RENDERER=native node tools/capture_native.mjs check
RENDERER=native node tools/capture_native.mjs sheet review/all.jpg
RENDERER=native node tools/capture_native.mjs castsheet
RENDERER=native node tools/capture_native.mjs video renders/<name>.mp4
```

The master encode is unchanged: x264 CRF 18 (draft: `--draft`,
CRF 23). The binary comes from `TALERENDER_BIN` or
`native/talerender` — see `tools/CAPTURE-NATIVE.md`, prerequisite 1.
