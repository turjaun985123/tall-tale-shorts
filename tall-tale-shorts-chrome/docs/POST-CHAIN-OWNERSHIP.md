# Post-chain ownership map — one page, per branch

> **P0 paperwork, Seat 7.** Authority: ROADMAP-V7 §3 (post-chain
> ownership row), §4.3 (paperwork paragraph), §6.4 (the three
> branches), §6.5 (agnostic vs branch-specific summary); findings
> b2-11 P6/E5 and b3-23 (post-chain tables per branch).
>
> **This map is the contract that enforces the split** (ROADMAP-V7
> §6.5): no look proposal is accepted without naming its row here.
> Branches are A / B / C as defined in
> `docs/BRANCH-TRIGGER-CHECKLIST.md` — a row applies only in the
> branch the checklist currently evidences. **Never build a post
> feature twice** (ROADMAP-V7 §6.4 never-do rules): in A the TS
> version is cancelled, in C the wgpu version is cancelled, in B
> neither is built. Remotion is not a branch — it is rejected
> (`docs/REMOTION-REJECTION.md`); its React-host chain owns nothing.

## The map

| Stage | **Branch A — Native-default** | **Branch B — Native-opt-in (dual)** | **Branch C — Chrome-hold** |
|---|---|---|---|
| **Capture / render** | **TaleRender binary (Rust + wgpu)** via `template/tools/capture_native.mjs`. Input is pre-bridged film data (`film.json` v1 + scenes + assets) — the binary does not read `src/shots.ts`; per-film transcription/bridge is a real per-episode cost in this branch. Frames are clean PNGs into the persistent, integrity-checked `renders/native-frames/` cache (resumable). Chrome capture stays quarantined in `legacy/` as history only. | **Both, per project:** Chrome `capture.mjs` (reads `shots.ts`) **and** the native adapter + binary (reads bridged film data), selected by the shipped selection mechanism. Every project record names which renderer rendered it. D7 is closed only for projects actually rendered natively. | **Chrome capture (`capture.mjs`)** — headless Chrome + CDP, project served over local HTTP, reads `src/shots.ts` directly. Frames stream as JPEG (master q0.93) through a pipe to ffmpeg; no frame cache — resumability, if funded, is P6's Chrome parts port, not a cache. Native adapter/docs are dormant assets, kept, not deleted. |
| **Post-processing** (composer, lens, bloom, ink plumbing) | **Inside the TaleRender binary:** render → bokeh → bloom → output → GRADE. Native bokeh is already custom; v7 work is RADV fp16 verification + calibration, not a new lens. **No world-ink pass exists** in this chain — ink, if built, is a wgpu pass proposed to the TaleRender repo, sequenced after the RADV programme (v7.1 first item). The TS `engine.ts` composer is **frozen legacy** — no v7 look investment in it. Captions / calendar / fades are CPU-composited after readback. | **Per-backend status quo — post-level work DEFERRED / unowned.** Stock BokehPass (TS) and native bokeh both stay as-is; no TS LensBlur port, no native calibration beyond what the RADV session itself measures, no ink in either layer. Design/measurement work may proceed; implementation waits for branch resolution. | **TS template `engine.ts` EffectComposer:** RenderPass → BokehPass (stock three/addons) → UnrealBloomPass → OutputPass → GRADE. Lens work, if built, is a TS custom thin-lens replacing BokehPass. Ink, if built (v7.1), is a TS pass on three/addons `Pass`, before BokehPass. Overlays are in-page, drawn in the 2D canvas pass. |
| **Grade / look** (grade stages + painter look) | **Binary-side GRADE stages** — the 4-stage grade v2 extends the binary's existing GRADE position, built **once**, serially in P5 (grade v2 → thin-lens single-pass → card shading). TS GRADE extension is **cancelled**. Painter look: one design; the **Rust painter is the shipping implementation** (TS painter matters only insofar as TS still authors the staging the bridge transcribes — flagged, not assumed, per b2-11). | **Neither grade implementation is built.** The 4-scalar GRADE (vignette / grain / warm / sat) stays the shipping grade on **both** backends. The only look work allowed is **painter-level**: shared intent, **two ports, budgeted as such — or neither**. A painter change landing on one backend only creates two looks with one name. | **`engine.ts` GRADE extension** — the 4-stage pipeline replaces the 4-scalar pass **as a swap, never an append**. Binary grade stages are **cancelled**. Painter look: **TS painter only** — the only branch where painter work is single-port. |
| **Telemetry** (pre-render / gate audit) | **The binary's telemetry gate.** `frames`/`video` are gated on the binary's `FILM TELEMETRY: CHECK OK` verdict, fail-closed, with no flag to render past it. GOLDEN.md names the sampling artefact/stage for every telemetry verdict (ROADMAP-V7 §6.1 A-4). | **Per selected backend, per project:** binary telemetry gate for native projects; Chrome `check`-mode audit for Chrome projects. No verdict may be quoted without naming its backend (never-do: no branch-free verdict language). | **Chrome `check`-mode audit** in the capture tool (overflow / continuity / captions, in-process). The binary telemetry gate is dormant and un-cited while C lasts. |
| **Previews** (library previews, sheets, review deliverables) | **Native modes:** `sheet` (review contact sheet from native frames; a review deliverable, **not** a golden), `castsheet` (native staging rendered by the binary; doubles as the library-preview generator — `library/previews/<kind>-<id>.jpg` is the name castsheet writes), `cues` routed to the skill-side emitter. **`preview` is RETIRED** (answers with its retirement, exit 1); the review package is sheet / frames / video. Any doc promising a `capture preview` URL is stale in this branch. | **Per backend:** native projects get sheet / castsheet and **no** `preview`; Chrome projects keep the Chrome modes including `preview`. Docs must state **both** truths per line (e.g. the client-review deliverable is named per backend) — B is the highest documentation-risk branch, and this row is why. | **Chrome modes:** `check · cues · sheet · frames · video · preview · castsheet`. `preview` serves the project locally for watching; castsheet renders the library previews from the TS staging. Native sheet/castsheets are dormant. |
| **Release** (selftest, golden, version, sync) | **Native-era `scripts/selftest.sh` is the selftest of record**, owned by the skill from the flip commit onward; the v6-legacy script stays in `legacy/`, never run or cited as a gate. Era pairing (binary ↔ bridge data) currency check is a first-class release step — a stale pair is safe-but-blocked and the record says which pair was live. Look golden lives in **two repos** (skill + TaleRender): re-baseline is a two-repo cross-citing protocol, never one commit (ROADMAP-V7 §6.1 A-6). Version bump + standing GitHub sync close the release; no rendered photos/previews to GitHub. | **Dual era, explicitly labelled.** Both selftests are live, owned by the skill; shared renderer-agnostic legs (library, loudness, examples, docs) run once, not forked; every run's verdict journal records era + renderer + binary/browser build. The look golden stays **record-only + drift report** — no re-baseline ceremony in B (it would have to be done twice). No doc may call either backend "the only capture tool" while B lasts. | **Chrome-era selftest is the selftest of record**, rebuilt to the native era's standard on the renderer-agnostic legs (real loudness, both-directions gate proof, FAIL vs ENV-BLOCKED, verdict journal, examples + master-profile + kill/resume legs). The native-era script is archived with the dormant native assets, visibly dormant (banner + path), and **no gate may cite it** while C lasts. The look-golden ceremony proceeds on the Chrome sheet lineage after the golden-pack repair. |

## What changes hands at a flip

A flip is a **disclosed, non-identity, project-level event**
(ROADMAP-V7 §6.2): frames after the flip are not byte-identical to
frames before it, by design (clean PNGs, no JPEG generation, vs
Chrome masters' q0.93 JPEG generation — A/B numbers between them carry
a known one-directional bias and are **never gated as pixel equality**).

| At the moment the checklist evidences… | Changes hands | Does **not** change hands |
|---|---|---|
| **→ A** (flip promotes) | Capture/render, post-processing, grade, telemetry, previews and release ownership all move to the **native column** above, as one set — there is no partial flip of individual stages. TS composer freezes as legacy. Per-project migration evidence becomes the A/B-stats form (per-shot colour/geometry stats, disposed shot by shot), not byte identity (ROADMAP-V7 §6.1 A-1). The v6 baseline is frozen as an **archive golden** — citable for A/B stats forever, off PASS/FAIL duty. | Story / staging / library / captions / audio ownership (renderer-agnostic throughout); user projects' own files (projects carry copied template/tools — a skill flip or rollback never reaches into a project, ROADMAP-V7 §6.3). |
| **A → B** (step back: RADV determinism FAIL, a bokeh fp16 verdict invalidating shipped masters, or era pairing unworkable in production) | Ownership reverts to the **dual column**: both selftests and both telemetry gates become live, post-level look work freezes as deferred, and the step-back is recorded as an evidenced decision with the failing RADV record attached — never a quiet revert. A perf disappointment alone does **not** trigger this move; it reprices the episode model and the look defaults. | The flip's history: Chrome stays quarantined unless/until a separate C declaration (C-T4) lifts it; shipped native masters stay valid records of the branch they were rendered in. |
| **B → A** | Only when A-T1…A-T5 are **all** evidenced — no partial credit. The dual column collapses to the native column; dual selftest ownership ends. | — |
| **B → C, or → C** (stand-down declared) | Ownership moves to the **Chrome column** as one set; de-quarantining Chrome is executed via the per-phase predecessor archives (ROADMAP-V7 §6.3), not by deleting native assets. Native docs/adapter become dormant, banner-marked, un-cited by gates. D7 re-opens as v7's own funded Chrome work. | The dormant branch's assets — **never deleted** in any branch (ROADMAP-V7 §6.4 never-do rules); a later wave may revive them (C → B requires a *new* native wave's evidence; C → A only via B, with the full A trigger set). |
| **Any rollback** (post-flip or per-phase) | The rollback unit is a **per-promotion predecessor archive** — restore the archive whole + re-run that phase's gates (ROADMAP-V7 §6.3, A-8). Binary and bridge data roll back **as a pair**, and the record states which pair was live. After D-5, rollback uses the short-form ceremony: restore, re-strike nothing, look golden recorded as *suspended* until a full ceremony re-runs. | User projects (insulated by construction — see → A row). |

## How to use this map

1. Before scheduling any look, render, telemetry, preview or release
   work, read the row for the branch
   `docs/BRANCH-TRIGGER-CHECKLIST.md` currently evidences. If no
   branch is evidenced, only renderer-agnostic work (frame-purity
   contract, probe *design*, timing source of truth, audio, story /
   camera / staging / library / captions) may be scheduled
   (ROADMAP-V7 §6.5).
2. A work order that does not name its row in this map is not
   accepted. In Branch B, a row reading "deferred" is a complete
   answer.
3. If on-disk code disagrees with this map (e.g. a stage's chain is
   found somewhere the map does not name), the map is corrected at
   the next decision date (D-2/D-3) from filed evidence — the code's
   presence alone does not amend the map (b2-11 E1).
