> **STAGED CLASSIFICATION — B2-07 (Chrome-replacement wave, Batch 2): RETIRED-LEGACY DOC / HISTORICAL RECORD.**
> This proposal was **consumed and superseded**: the SKILL.md native paragraph it proposed was
> applied at adoption (2026-11-15, opt-in form), and the Chrome-replacement wave (user order
> 2026-11-15 18:53 +06) then superseded the opt-in stance itself — native is now the default and
> only production renderer, and the SKILL.md rewrite is Batch 2 seat B2-02's, not this proposal's.
> The text below is preserved **verbatim** as the historical record of the adoption decision.
> Do not apply it. Current operator docs: `docs/NATIVE-BACKEND.md`, `template/tools/CAPTURE-NATIVE.md`.
>
# PROPOSAL — SKILL.md patch for the native capture backend

Status: **proposal only.** Nothing in `SKILL.md` is changed by
this document. It is the exact text and insertion point proposed
for when the TaleRender native backend is adopted (its proof
package accepted). Until adoption, `docs/NATIVE-BACKEND.md` is
the operator doc and Chrome remains the renderer of record —
which is what the proposed text itself says.

## Insertion point

`SKILL.md`, **§1 "Project layout & tools"**, immediately after
the "Run tools from inside the project folder" command block —
i.e. after the line:

```
node tools/capture.mjs video renders/x.mp4 # full master: CRF 18, faststart; kill-safe (.part.mp4 renamed on success)
```

and before the paragraph beginning "More tools (skill-level):".
No existing text is removed or altered; the section is purely
additive, so the Chrome instructions stay byte-identical.

## Proposed text (verbatim)

---

**Native capture (optional, TaleRender).** A project whose
staging has been bridged to film data can also be captured with
the native Rust/wgpu renderer — no browser. Select it per
invocation: `RENDERER=native node tools/capture_native.mjs
<mode>`. Invoked directly, the adapter also runs with
`RENDERER` unset, and refuses (exit 2) under any other explicit
value; the default `capture.mjs` capture is Chrome, unchanged. Native supports `check` (the telemetry audit — its
`CHECK OK` gates the capture), `frames` and `video` (same
finishing contract: x264 CRF 18, faststart, `.part` discipline,
the project's `data/mix.wav` muxed unchanged). `sheet` assembles
review sheets from native frames but the golden-sheet procedure
stays Chrome; `cues` and `castsheet` are Chrome-only and
**refuse** under `RENDERER=native` — the adapter never falls
back silently. Native frames are **clean**: no q0.93 JPEG
generation (contract decision (B)), and the native reference set
is the native golden pack, *not* the Chrome golden sheet. The
binary comes from TaleRender CI artifacts and needs a Vulkan
driver (RADV on the user's PC; lavapipe proves correctness, and
no speed claim is made from it). Full operator doc, parity
table and limits: `docs/NATIVE-BACKEND.md` in the
talerender-skill-wiring tree, then in this skill once adopted.

---

## Why this shape

- **One paragraph, in the capture chapter, where the modes are
  defined** — an operator choosing a renderer is already reading
  §1; a separate chapter would be missed.
- **It names the refusals and the no-silent-fallback rule** in
  the skill text itself, not only in the backend doc: the
  dangerous failure mode of a dual-renderer skill is a render
  whose provenance is mislabelled, and the skill text is the
  contract an agent actually reads.
- **It states the clean-frames decision and the golden split**
  (native golden pack ≠ Chrome golden sheet) at the point of
  use, so nobody A/Bs a native sheet against the Chrome golden
  or expects a JPEG generation that was deliberately decided
  against.
- It deliberately does **not** propose changes to the pipeline
  steps (§2+), the golden procedure, or the `capture.mjs`
  command lines: adoption of the backend must not rewrite the
  Chrome path's documented behaviour.
