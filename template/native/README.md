# native/ — the bridge skeleton (native-first template)

This directory is the project's native film-data root: the adapter's
`NATIVE_DIR`, default `<project>/native`. It is scaffolded EMPTY by
`scripts/new_video.sh`. A fresh project is **UNBRIDGED** (see
`BRIDGE-STATUS.txt`, written by the scaffold script): capture refuses,
naming the missing manifest, until the bridge step fills this tree from
the project's own data. Nothing here is faked at scaffold time — there
is deliberately **no** `film.json` in a fresh project, because a
manifest asserts a duration, a frame count and a segment tiling that
only exist once voice timing and shot transcription exist.

## Layout the adapter expects (tools/CAPTURE-NATIVE.md, verified
against tools/capture_native.mjs `findManifest` / `findFilmDir`)

```
native/
  film.json                    the manifest (format "talerender-film", v1)
                               — OR scenes/film/film.json (fallback path)
  scenes/film/
    <segment>.scene.json       one per manifest segment, at exactly the
                               native-relative paths segments[] name
  film/                        the binary's data dir (NATIVE_FILM_DIR
                               overrides)
    onoda.json                 timing, word anchors, caption chunks
                               (the filename is the one the current
                               binary reads — it is not Onoda-specific
                               content, it is the loader's fixed name)
    assets/
      plates.json              plate anchor offsets
      *.png                    plates, calendar/sign plates, caption
                               strips — every file the data names
  talerender                   OPTIONAL: an operator-dropped binary is
                               discovered here (second discovery slot,
                               after TALERENDER_BIN). Never scaffolded.
```

`film.json.example` in this directory shows the manifest's shape with
placeholder values. It is an `.example` file on purpose: the adapter
only ever reads `film.json`, so the example can never be mistaken for
a real bridge.

## The bridge step (run once voice + words exist)

Bridging is transcription work done upstream of capture, in the
TaleRender repo's tooling — the skill template does not carry a bridge
builder of its own yet (named gap, see the B2-01 report):

```bash
# general builder (CR-B1-06): assembles native/ from the project's own
# timing data + a directory of transcribed segment scene files
python3 ~/workspace/talerender/tools/bridge/build_bridge.py \
    --project . --scenes <transcribed-scenes-dir>
```

After bridging, delete `BRIDGE-STATUS.txt` (or leave it — nothing reads
it; it is a human marker, and the adapter's own validation is the
authority). Then:

```bash
python3 tools/cues_native.py .                       # data/cues.json
RENDERER=native node tools/capture_native.mjs check  # the QA gate
```

Rendered PNG frames cache in `renders/native-frames/`
(`NATIVE_FRAMES_DIR` overrides), shared by all native modes.
