# capture.mjs — the Chrome capture backend contract

> This is the contract for the skill's capture backend: the v6
> capture wiring restored verbatim, plus the edition's GPU patch
> (flag defaults + honest capability reporting). Behavioural claims
> are sourced in the packaging programme's censuses (Census A §1,
> the GPU-patch seat note).

`tools/capture.mjs` is the skill's capture tool: the same command
words and output discipline the pipeline has always used, rendered
by **headless Chrome** (three.js / WebGL) with **GPU acceleration
via ANGLE** on Linux. In this edition it is the default and only
production renderer: there is no second backend to select and no
fallback to fall back to. This document is the tool's own
reference — inputs, outputs, exit codes, and the rules it refuses
to bend.

## Invocation

```bash
node tools/capture.mjs check
node tools/capture.mjs video renders/x.mp4
bun run tools/capture.ts check   # the Bun port — same CLI, same env
```

- Run from the project folder; the project root is resolved as the
  parent of `tools/`. No npm packages — Node 22+ builtins only.
- Invoking `capture.mjs` **is** the selection. There is no
  `RENDERER` variable in this edition.
- `capture.ts` is a TypeScript port with identical logic, CLI and
  env, run under Bun. It is shipped for parity; **the wired default
  everywhere (SKILL.md, scripts, selftest) is
  `node tools/capture.mjs`** — the port is never on an operational
  path.
- Transport: except for `preview`, capture starts its own static
  HTTP server on `127.0.0.1` port 0 (ephemeral) rooted at the
  project folder, launches headless Chrome with
  `--remote-debugging-port=0`, and drives the page over the CDP
  WebSocket with `Runtime.evaluate`. Readiness polls every 100 ms
  (up to ~120 s) for `window.OP` (castsheet: `window.CAST`); boot
  exceptions and console errors are collected and fail the run.

## Prerequisites (checked up front, every miss named)

1. **A Chrome / Chromium / Brave binary.** Discovery order is the
   contract — see [Discovery order](#discovery-order) below. If
   none exists, `openPage()` throws `Chrome not found: install
   Google Chrome or set CHROME=/path/to/chrome`. `setup.sh` checks
   the identical list, so setup's verdict and capture's behaviour
   cannot diverge. There is **no version floor** anywhere in this
   edition: setup prints the found browser's `--version` string
   advisory-only; capture launches with `--headless=new`, which is
   the implicit requirement.
2. **The built bundle.** Capture serves the project's pages, which
   load `build/main.js` (film modes), `build/sheet.js` (style
   sheet) and `build/castsheet.js` (castsheet). The shipped
   template carries `build/main.js` + `build/sheet.js`;
   **`build/castsheet.js` is generated, never shipped** — the
   scaffold-time `bun run build` produces it, and `castsheet`
   pre-flights on it (below). Before Chrome starts, capture hashes
   `src/**/*.ts`, project pages/config, and the requested bundle. Stale
   sources auto-build with Bun; `--no-autobuild` / `AUTO_BUILD=0`
   makes staleness a hard error.
3. **ffmpeg** on `PATH` (sheet/castsheet tiling + video finishing).
4. **No bridge, no film data.** Capture reads the project directly
   — `src/shots.ts` via the built page. There is nothing to
   transcribe or stage before capture in this edition.

## Modes

| Mode | Command | Outputs | Exit |
|---|---|---|---|
| `check` | `node tools/capture.mjs check` | The full QA report (below), ending `CHECK OK` / `CHECK FAILED`; `CAPTURE_CHECK_SHARDS=N CAPTURE_CHECK_SHARD_INDEX=I` audits one interleaved N-th of samples | 0 OK; 1 on any failure |
| `probe` | `node tools/capture.mjs probe` | Hybrid-integration probe (below): one measured line per sub-probe (occlusion / contact shadow / scale), ending `INTEGRATION PROBE: PASS` / `INTEGRATION PROBE: FAIL` | 0 PASS; 1 on FAIL or could-not-run |
| `cues` | `node tools/capture.mjs cues` | `data/cues.json` (`{duration, cues}` from `OP.cues()`) — the input `tools/mix.py` consumes | 0 |
| `sheet [out] [step] [cols] [--guides]` | `node tools/capture.mjs sheet review/all.jpg 0.5 9` | Tiled contact-sheet JPEG + the cutouts audit at the sheet's own sample times | 0; 1 if any audit sample was lost |
| `frames [dir] "<t,…>"` | `node tools/capture.mjs frames review/full "1.2,8.4"` | One full-size JPEG per time (`t<time>.jpg`, q0.92) | 0 |
| `castsheet [outdir] [kind]` | `node tools/capture.mjs castsheet review/cast` | `<kind>-<id>.jpg` per item (the `library/index.json` preview naming) + labelled `castsheet.jpg` | 0; 1 on missing page/bundle or empty kind |
| `video [out] [start] [end] [--draft] [--video-only]` | `node tools/capture.mjs video renders/x.mp4` | The finished master at `<out>` (kill-safe, below); `--video-only` writes a silent H.264 segment for parallel CI assembly. **No provenance sidecar is written.** | 0; non-zero on ffmpeg or frame-transport failure |
| `preview` | `node tools/capture.mjs preview` | Serves the project on fixed port 8765 and prints the URL. **No Chrome is launched** — the human's own browser is the renderer. Never a production step. | blocks until killed |

An unknown or absent mode prints
`modes: check · cues · sheet · frames · video · preview · castsheet · prop-reach · probe`
and exits 0 (it falls through the mode chain; there is no
usage-error exit).

### check — the QA report

`check` opens `index.html` and prints: `duration <d> s`; the
renderer probe (below); the shot list from `OP.shots()`; the
`captions:` list from `OP.captions()`; then a forward/reverse actor-state audit for opted-in shots and a union audit of the 0.25 s grid plus shot, word, cue, and transition beats
loop (`OP.draw(t)` + `OP.cutouts()` in one evaluate per sample)
producing the `CANVAS OVERFLOW`, `EDGE TOUCH`, `CONTINUITY`,
composition/framing and caption-audit lines; and the final
`CHECK OK` / `CHECK FAILED`. Exit 1 on any failure: bad samples,
page logs, actor state leaks, overflow, a continuity violation, or caption failures
under `CAP_CHECK=strict` (default: caption WIDTH > 850 px /
FIT < 0.68 print as WARN and are verdict-neutral).

`prop-reach` measures all 36 built-in held props from the hand grip and
prints their maximum vertical alpha-pixel reach. Results live in
`library/index.json`; `check` warns when `PROPS.sign` or `PROPS.parcels`
is used because both exceed the 200-unit contract.

### sheet

Samples `t = step/2 + k·step` via `OP.frame(t, 0.8)` with a
burned-in timestamp label (fixed 250×86 black box), tiles with
ffmpeg (`scale=216:384,tile=<cols>x<rows>:padding=4`, `-q:v 3`;
`--guides` adds `drawgrid` + the caption-zone `drawbox`). After
tiling it re-runs the cutouts audit at the sheet's own sample
times, report-only — except a lost sample makes the audit print
`unknown`, and the mode exits non-zero: a sheet never certifies
an audit it did not run.

### video — finishing parity

Per-frame `OP.frame(t, draft?0.8:0.93)` JPEGs piped to ffmpeg
`image2pipe`. The encode is the pipeline's standing contract —
identical in both editions:

- master: `libx264 -preset slow -crf 18 -threads 4 -pix_fmt
  yuv420p`, BT.709 `-color_*` tags **and** the `-x264-params`
  colour triple, `-color_range tv`, AAC 256k @ 48 kHz;
- `--draft`: `veryfast`, CRF 23, AAC 192k;
- audio: `data/mix.wav` (`-ss start -t range`) when present, else
  silent `anullsrc` (the summary line says `SILENT`);
- `-shortest`, `+faststart`; frames are counted as
  `n = round((a1−a0)·FPS)`.

Kill-safety: the encode writes `<out>.part.mp4` and renames onto
`<out>` **only** after ffmpeg exits 0; any failure deletes the
`.part` and throws. A `.part` file is never a finished render.

### castsheet — the pre-flight

`castsheet` refuses (exit 1, remedy printed) unless **both**
`castsheet.html` and `build/castsheet.js` exist in the project.
It then stages each `CAST.items()` entry (optionally filtered to
one `kind` ∈ pose/mood/look/held) via `CAST.draw(i)` →
`<kind>-<id>.jpg` (q0.92) and tiles the labelled frames into
`<outdir>/castsheet.jpg` (ffmpeg `scale=270:480,tile=4x<rows>`,
`-q:v 3`). Held props are drawn by the painter's PropFns directly
— there is no plate mechanism and no skip list in this edition.

### probe — the hybrid-integration proof

`probe` boots `index.html` like `check` and calls
`OP.integrationProbe()`: a dedicated miniature scene (sky, sunlit
ground, one registered Toon, one opaque crate), rendered through the
normal `E.render` path and pixel-measured from the WebGL canvas. It
prints one line per sub-probe with its measured number — `OCCLUSION`
(hidden fraction ≥ 0.95 when the toon stands fully behind the crate),
`CONTACT SHADOW` (under-feet luminance delta ≥ 0.04, toon present vs
absent), `SCALE` (measured/projected pixel-height ratio 1.00 ± 0.05)
— then `INTEGRATION PROBE: PASS` / `FAIL`. A sub-probe that cannot
measure reports `UNKNOWN` with its reason and fails the run: an
unmeasured probe is never a pass. The probe scene is not in the
film's shot list and changes no film render, timing or `check`
output.

### cues — a real mode

`cues` evaluates `OP.cues()` in the page and writes
`data/cues.json` as `JSON.stringify({duration, cues}, null, 1)`,
printing the cue count. It is not routing and never refuses on
bridge grounds — there is no bridge. If the bundle is stale, the
cues are stale with it; rebuild first.

## GPU flags — `CHROME_FLAGS`, the default, the Vulkan preset

Chrome's GL backend is selected by flags. The flags change
**speed only** — never resolution, FPS, JPEG quality or encoder
settings (the no-quality-loss rule).

| Case | Effective extra flags |
|---|---|
| `CHROME_FLAGS` set (non-empty), any platform | The env value, whitespace-split. **Explicit always wins** — it suppresses the default below. |
| Unset/empty, Linux, `SOFTWARE_GL` unset | **Default:** `--no-sandbox --use-gl=angle --use-angle=gl` |
| Unset/empty, Linux, `SOFTWARE_GL=1` | `--no-sandbox` — plus `--use-angle=swiftshader` |
| Unset/empty, non-Linux | *(none)* |

- The default is the "Chrome-GPU" route: ANGLE on desktop GL —
  ~0.15 s/frame on a real GPU (e.g. AMD Vega 7 over RADV/Mesa) vs
  ~3 s/frame on SwiftShader, at identical quality. It applies on
  Linux whenever `CHROME_FLAGS` is unset; on a GPU-less machine
  the same flags fall back to SwiftShader and the capability line
  reports that honestly (below) — the flags never fabricate a GPU.
- `SOFTWARE_GL` counts only as `1`/`true` (case-insensitive,
  trimmed). It forces `--use-angle=swiftshader` (the CPU path) and
  suppresses the default. Setting it together with `CHROME_FLAGS`
  prints a conflict warning — never combine the two.
- **Vulkan alternative preset (documented, never implicit).**
  Where the Vulkan driver stack is healthier than the GL one, the
  equivalent preset may be selected explicitly — and only
  explicitly:

  ```bash
  CHROME_FLAGS="--no-sandbox --use-gl=angle --use-angle=vulkan --enable-features=Vulkan"
  ```

  The GL preset stays the default because ANGLE/desktop-GL on
  RADV is the route measured at ~0.15 s/frame on the user's PC.
- Stock launch flags are all preserved alongside: `--headless=new`,
  `--ignore-gpu-blocklist` (stops Chrome blocklisting the Vega 7 /
  RADV stack — the GPU flags would be moot without it),
  `--enable-unsafe-swiftshader` (merely *permits* a software
  fallback so GPU-less machines still render; it does not force
  software), `--no-sandbox` when running as root (de-duplicated
  against the default's copy — passed exactly once).

## The capability line — honest renderer reporting

Every page-opening mode (`check` / `sheet` / `frames` / `video` /
`castsheet`) probes the page's WebGL `UNMASKED_RENDERER_WEBGL`
string once, right after the page opens, and prints:

```
renderer: <string>
capture: gl_renderer="<string>" gpu=<yes|no|unknown>
```

plus — iff the renderer is software —

```
capture: WARNING: SOFTWARE RENDERING — gl_renderer="<string>" is a software renderer; …
*** WARNING: SOFTWARE RENDERER *** …
```

(The stock `renderer:` line and the stock `*** WARNING: SOFTWARE
RENDERER ***` lines are kept verbatim alongside the contract line,
so existing log greps keep working.)

**Classification** (from that string only):

| Verdict | Condition | Selftest/setup wording |
|---|---|---|
| `gpu=yes` | A named renderer string that is not a known software renderer | `GPU-CONFIRMED` |
| `gpu=no` | String matches SwiftShader / llvmpipe / lavapipe / "software" | `SOFTWARE-FALLBACK` |
| `gpu=unknown` | No usable string: probe failed, empty value, the probe's `unknown (…)` sentinel, literal `null`/`undefined`, or a merely masked renderer (`WebKit WebGL` carries no GPU identity and is reported as `unknown (masked renderer: …)`, never guessed at) | `UNVERIFIED` |

Rules that keep this honest:

- `gpu=yes` must be *earned* by a named, non-software string —
  never a fall-through default. (The patch's smoke test caught a
  degraded page context returning the literal string `"null"`;
  the probe now tries the page's `#gl` context, then fresh
  throwaway canvases, webgl2 then webgl, and the classifier treats
  `null`/`undefined`/masked strings as `unknown`.)
- The probe is **advisory only — it never fails a run.** GPU-less
  machines legitimately capture QA frames on SwiftShader.
- `setup.sh` reports GPU **preconditions only** (`/dev/dri`,
  effective flag state) with the wording `PRECONDITIONS MET — not
  proven`. Proof is this capability line from a real capture run —
  `scripts/selftest.sh` prints the classification
  (`GPU-CONFIRMED` / `SOFTWARE-FALLBACK` / `UNVERIFIED`) from its
  check leg.

## Discovery order

First existing path in this exact ordered list wins
(`$CHROME` first; `FACELESS_HOME` defaults to `~/.faceless-shorts`):

1. `$CHROME`
2. `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`
3. `/Applications/Chromium.app/Contents/MacOS/Chromium`
4. `/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`
5. `/usr/bin/google-chrome`, `/usr/bin/google-chrome-stable`
6. `/usr/bin/chromium`, `/usr/bin/chromium-browser`, `/snap/bin/chromium`
7. `C:/Program Files/Google/Chrome/Application/chrome.exe`,
   `C:/Program Files (x86)/Google/Chrome/Application/chrome.exe`
8. `$FACELESS_HOME/chrome/chrome` — appended last-but-one in v5
   (P-09) so a machine-discovered browser always keeps winning;
   this slot only rescues machines with none
9. `/usr/bin/brave-browser`, `/usr/bin/brave`,
   `/usr/bin/brave-browser-stable`,
   `/Applications/Brave Browser.app/Contents/MacOS/Brave Browser`

## Environment

| Variable | Meaning |
|---|---|
| `CHROME` | Explicit browser path; wins over all discovery. |
| `CHROME_FLAGS` | Extra Chrome flags, whitespace-split. An explicit value always wins and suppresses the GPU default. |
| `SOFTWARE_GL` | Only `1`/`true` count. Forces `--use-angle=swiftshader`; on Linux it retains `--no-sandbox`; conflicts loudly with `CHROME_FLAGS`. |
| `FPS` | Default 30. Positive finite number; drives `video` frame count `round((a1-a0)*FPS)` and output cadence (use `FPS=24` for 24 fps cinema deliverables, e.g. `70 s = 1,680` frames). |
| `FACELESS_HOME` | Base for the bundled-Chrome discovery slot (default `~/.faceless-shorts`). |
| `QS` | Raw string appended to the page URL after `?capture=1` (engine query-string overrides). |
| `CAP_CHECK` | `strict` (exact, lower-cased) folds caption WIDTH (> 850 px) / FIT (< 0.68) violations into the `check` verdict as FAIL; otherwise WARN, verdict-neutral. |
| `FRAME_TRANSPORT` | `raw` only, `video` only, **experimental**: the page POSTs raw 1080×1920 RGBA frames to the server's `/__frame` sink instead of base64 JPEG over CDP. Pending validation on the user's GPU PC; the JPEG path is the default and is unchanged when the var is unset. |

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success — for `check`, the gate printed `CHECK OK`. An absent/unknown mode also exits 0 after printing the mode list. |
| 1 | Capture failed: `check` verdict FAILED (or bad samples / page logs), `castsheet` pre-flight or empty kind, invalid `FPS`, a lost `sheet` audit sample, or an ffmpeg / frame-transport failure in `video`. There is no exit-2/exit-3 class in this edition. |

## perf_probe.mjs — a diagnostic, with known divergences

`tools/perf_probe.mjs` is a standalone frame-cost diagnostic
(`node tools/perf_probe.mjs <projectDir> [--times …] [--label …]
[--json out.json]`), **not a pipeline step**: no script, selftest
leg or SKILL.md workflow calls it. It serves the probed project
read-only and never writes into it. Three divergences from
`capture.mjs` are documented so nobody "fixes" them by assumption:

1. Its Chrome discovery is a *different, shorter* list: `$CHROME`,
   then `~/.faceless-shorts/chrome/opt/google/chrome/chrome` (a
   slot `capture.mjs` does not have), then the usual
   `/usr/bin/google-chrome*` / `chromium*` / `/snap/bin/chromium`,
   then `$FACELESS_HOME/chrome/chrome`, then Brave. No
   macOS/Windows/Edge entries.
2. It has **no GPU-flag logic at all**: no `CHROME_FLAGS`, no
   `SOFTWARE_GL`, no GPU default. A probe run measures whatever
   the default GL stack gives it — not guaranteed to be the
   ANGLE/GL path `capture.mjs` would take on the same machine.
3. Its header documents `[--chrome /path/to/chrome]`, but **no
   such flag is parsed** — discovery consults only the `CHROME`
   env var. Dead documentation, recorded here as such.

## Troubleshooting

- **`capture: … gpu=no` + `SOFTWARE RENDERING` on a GPU machine.**
  The flags were applied but ANGLE still got a software renderer.
  Check the GPU/driver state (on the user's PC: RADV/Mesa present,
  `/dev/dri` populated), then try the explicit field route
  `CHROME_FLAGS="--no-sandbox --use-gl=angle --use-angle=gl"`, or
  the Vulkan preset above. Until the capability line says
  `gpu=yes`, expect ~3 s/frame — correct frames, CPU speed, hot
  machine. Do not lower resolution, fps or CRF to compensate:
  quality defaults never change for speed.
- **`gpu=no` on a machine with no GPU.** Expected and honest. QA
  captures (`check` / `sheet` / `frames`) are legitimate there;
  master renders belong on the GPU machine — the same command
  produces the same file there, in minutes.
- **`gpu=unknown`.** No renderer string could be obtained (or only
  a masked one). The run is still valid; the GPU state is simply
  unproven. Re-run `check` and read the full probe output before
  drawing any speed conclusion.
- **`Chrome not found`.** Install Google Chrome, put a
  Chromium/Brave on the discovery list, or set
  `CHROME=/path/to/chrome`. Note the bundled slot is
  `$FACELESS_HOME/chrome/chrome` exactly — a Chrome installed at
  `…/chrome/opt/google/chrome/chrome` (the faceless-shorts layout
  on some machines) is **not** in capture's list; point `CHROME`
  at it explicitly.
- **SOFTWARE_GL + CHROME_FLAGS conflict warning.** Unset one: the
  two select opposite backends.
- **Stale frames / stale cues.** Capture normally rebuilds stale source
  automatically. For diagnosis without rebuilding, use
  `--no-autobuild` or `AUTO_BUILD=0`.
- **`castsheet` refuses.** `castsheet.html` /
  `build/castsheet.js` missing: the project predates the template
  or was never built. Capture rebuilds it automatically; for an old
  project, add `castsheet.html` + `src/castsheet.ts` from the
  template first.

## Known limits of this backend

- Frames are transported as JPEG (q0.93 master / q0.8 draft) —
  that transport is part of this backend's proven v6 behaviour;
  the experimental `FRAME_TRANSPORT=raw` path is unvalidated.
- `preview` serves a page for a human browser; it renders nothing
  and proves nothing.
- The ~0.15 s/frame figure is the project's historical measurement
  on the user's PC (Vega 7 / RADV), quoted from the capture
  header/history — it is a property of that machine + route, not
  a promise for any other machine. The capability line, not this
  doc, states what a given run actually got.
