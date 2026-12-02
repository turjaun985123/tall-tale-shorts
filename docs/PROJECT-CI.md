# New Tall Tale projects: local authoring, CI review, final render

Use this flow whenever the user asks for a new Tall Tale short. The project
is authored in its own local folder. Its public GitHub repository is the
review and delivery loop: CI checks each pushed revision, and the full MP4
is a separate, deliberate render run.

## 1. Create and author locally

From `/home/user/faceless-shorts`, scaffold with the v7 TypeScript engine:

```bash
bash "$SKILL/scripts/new_video.sh" tall-tale <slug>
cd /home/user/faceless-shorts/<slug>
```

Read `$SKILL/STYLE.md`; write the script, voice, shots, and code in this local
project as usual. The scaffold carries `.github/workflows/short.yml`, a
project `.gitignore`, pinned CI dependencies, and a copy of the voice and
Whisper timing scripts. Do not commit generated narration, timing files,
audio mix, review images, or MP4s; CI regenerates those and publishes them as
workflow artifacts.

## 2. Publish the public project repository

The requested organization is `codevideccooddee`. Once it exists and the
GitHub account `jerinshop7-maker` can create repositories there, initialize
and publish the project. If needed, select that account with
`gh auth switch --hostname github.com --user jerinshop7-maker`. If the org is
missing, stop until it has been created; do not publish under a personal
account or another organization.

```bash
git init -b main
git add .
git commit -m "Start <slug> Tall Tale short"
gh repo create "codevideccooddee/<slug>" --public --source=. --remote=origin --push
```

If the org does not exist or GitHub rejects the create, stop and report the
specific blocker. Do not silently create the repo under a personal account or
make it private. The project repo is the source of truth for its code; make
all scene fixes in this local folder.

## 3. Let CI build and review every revision

Every push or pull request runs the project's GitHub Actions workflow on
GitHub-hosted Linux with software WebGL. It installs the pinned runtime,
downloads/verifies Kokoro and Whisper models, then:

1. Builds TypeScript and runs the script/story lint against measured voice timings.
2. Generates narration and requires Whisper word timings (`FS_WORDS_STRICT=1`).
3. Runs `capture.mjs check` with strict caption gates across the full film,
   split into five concurrent workers. Each worker audits one fifth of the
   timeline, and the review job requires all five reports to pass.
4. Extracts cues, mixes audio, and checks loudness/true peak.
5. Captures a full-film contact sheet, cast sheet, and purpose-composed cover
   and thumbnail images.
6. Uploads a `tall-tale-review-*` artifact with reports, sheets, posters,
   narration, transcript timings, and the mixed audio.

Push runs do **not** render an MP4. Download the review artifact from the
Actions run and inspect `review/check.txt`, `review/all.jpg`, `review/cast/`,
the poster images, `review/script-lint.txt`, `review/measure.txt`,
`review/words.txt`, and `data/narration.wav` / `data/mix.wav`. Automated
gates catch errors; the contact sheets and poster images still need a human
visual read.

If any gate fails or a scene looks wrong, fix the source locally, rebuild and
review it, then commit and push. Each push creates a fresh review artifact for
that exact commit. Repeat until the user accepts the review package.

## 4. Render the full video after approval

After the user says the review package is good, open **Actions → Tall Tale
short review and render → Run workflow**, choose the final code branch, and
enable `render_video`. The workflow reruns the review gates before rendering
the full 1080×1920, 30 fps H.264/AAC video. Five concurrent workers render
non-overlapping frame ranges; CI joins those segments and muxes the complete
soundtrack once, then verifies frame count and MP4 streams. It uploads a
separate `tall-tale-video-*` artifact. Download that artifact for delivery;
do not commit the rendered file.

If the final render exposes a problem, edit the local project and push the
fix. CI reviews the new revision first; wait for approval again before
dispatching another full render. Never call the master finished while a
required check failed or the user has not accepted the visual review.

## CI limits

GitHub-hosted renderers use SwiftShader, so they produce the same frame size,
frame rate, and encode quality as a GPU path but take longer. Five workers
share scene checks and the approved master render to cut wall time without
dropping frames. The review job uses the contact sheet rather than encoding a
throwaway video; the full-length encode runs only after approval. No API keys
or paid services are needed by the workflow.
