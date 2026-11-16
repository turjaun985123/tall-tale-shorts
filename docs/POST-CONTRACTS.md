# Post contracts — normative rules for all post work (P1a, Seat 4)

> **Status: NORMATIVE from P1a onward.** Authority: ROADMAP-V7 §4.4
> ("Per-shot disable rule + pass-count budget adopted as normative
> contracts for all later post work"), §4.10 (Phase 5 exit gate),
> §7.5; source findings b2-20 (P-PERF1 / P-PERF2 / P-SPIKE), b1-03
> (ink structure), b1-05 (lens structure), p6-28 §7/§9 (v6 perf
> baseline + regression caps). Companion map:
> `docs/POST-CHAIN-OWNERSHIP.md` (P0) — this document does not
> contradict it: the ownership map says *which layer* builds a post
> feature in each branch; this document says *what shape* any post
> feature must have in whichever layer owns it. Where the two could
> be read against each other, the ownership map governs layer/branch
> questions and this document governs disable/budget questions.
>
> **Scope:** every post-processing pass in either production chain —
> the TS chain (`template/src/core/engine.ts` EffectComposer) and
> the native chain (TaleRender binary: `src/scenefile.rs` composer
> path + `src/film.rs` film path, consumed via
> `template/tools/capture_native.mjs`). No post effect is built
> under these contracts in P1a; P1a lands this document plus the
> `check` print (§5).

---

## 1. The chains as they actually are (evidence, not aspiration)

### 1.1 TS chain — `template/src/core/engine.ts`

`makeEngine()` builds one `EffectComposer` and adds five passes, in
this order (engine.ts:40–44):

| # | Pass | Kind |
|---|------|------|
| 1 | `RenderPass` | infrastructure (scene render) — not an optional effect |
| 2 | `BokehPass` (stock three/addons) | optional effect: depth-of-field |
| 3 | `UnrealBloomPass` | optional effect: bloom |
| 4 | `OutputPass` | infrastructure (tone/colour conversion) — not an optional effect |
| 5 | `ShaderPass(GRADE)` | optional effect: vignette/grain/warm/sat (the 4-scalar grade) |

Per-render values arrive as the shot's `RenderLook`
(`{ bloom, bloomThreshold, focus, aperture, maxblur, exposure,
vignette, grain, warm, sat, t }`, engine.ts:28), supplied per shot
via `shoot(..., look)` (`template/src/core/shots.ts` `createShoot`;
authored per shot in each project's `src/shots.ts`, e.g. the
template's `LOOKS` table + per-shot overrides).

Measured shape of the whole draw (p6-28 §7, quoted in b2-20 E1):
the composer chain is *"2048² PCFSoft shadow pass + scene render +
BokehPass depth render + bokeh composite + UnrealBloom mip chain +
OutputPass + grade pass — roughly **8–10 fullscreen-equivalent
passes** over 2.07 Mpx, plus a 4.19 Mpx shadow map"*, ≈99 % of draw
time on the SwiftShader VM. **This 8–10 fullscreen-equivalent figure
is the v6 baseline envelope for every budget rule in §3.**

### 1.2 Native chain — TaleRender binary (external repo)

- **Scene-file path** (`src/scenefile.rs`): per-shot staged data —
  each `<segment>.scene.json` carries a `post` block:
  `post.bokeh {focus, aperture, maxblur}`,
  `post.bloom {threshold, strength, radius}`,
  `post.grade {vignette, grain, warm, sat, exposure, time}`
  (loader defaults per field at scenefile.rs:1138–1155 mirror the
  engine defaults). The composer path is entered only when
  `post.bokeh` is present (scenefile.rs:1387/1410); bloom and grade
  dispatch only when their blocks are present (§2.2).
- **Film path** (`src/film.rs`): per-shot `PostState { bloom,
  aperture, maxblur, sat, warm, vig, grain, exposure }` is computed
  **in code** (e.g. `g_jungle()` / `g_shop()` at film.rs:1343/1349,
  per-shot overrides such as film.rs:1580), not read from staged
  data. All of bokeh → bloom → output → grade dispatch
  unconditionally per frame (film.rs render loop, ~3631–3650).

### 1.3 Where per-shot post configuration lives today (for §5)

For the native `check`, the staged per-shot post configuration is
the scene files' `post` blocks, indexed by the film manifest
(`native/film.json` → `segments[].scene`). The manifest segments
themselves carry only `set` / `atmosphere` / `filmLook` labels —
**not** numeric post values. On the one fully bridged film on disk
(Onoda, 14 segments), every scene file carries a full
bokeh+bloom+grade `post` block (some fields staged, the rest filled
by the loader defaults named in §1.2). A project whose scene files
carry no `post` block has **no per-shot post configuration staged**,
and `check` says exactly that (§5).

---

## 2. PC-1 — The per-shot disable rule (normative)

> **A disabled post pass is REMOVED from the composer. A shader
> that still runs fullscreen and early-returns, zeroes its effect,
> or otherwise pays the pass while producing no effect does NOT
> count as disabled.** [b2-20 P-PERF1 point 2; ROADMAP-V7 §4.10
> "Pass-enable bindings throughout [b2-17 S4]: neutral look ⇒ pass
> skipped (removed, not early-returned)"]

### 2.1 What "removed" means operationally — TS chain

In `template/src/core/engine.ts`'s EffectComposer, a pass is
removed when **either**:

- it is never added (`composer.addPass` is not called for it), or
- its `enabled` flag is `false` at render time — three's
  EffectComposer skips disabled passes entirely: the pass's shaders
  do not execute, its render targets are not written, and it costs
  no fullscreen pass.

The one existing conforming example is BokehPass:
`bokeh.enabled = (look.aperture ?? 0.0015) > 0` (engine.ts:51) —
aperture 0 (or a shot look that neutralises DOF) removes the pass.
Every future TS post feature MUST gate on the same mechanism,
driven by its per-shot field (§2.3).

Explicitly **not** removal in the TS chain: setting
`bloom.strength = 0` (the mip chain still runs), setting GRADE
uniforms to neutral values (the GRADE shader still runs
fullscreen), or an in-shader `if` that skips the effect math.

### 2.2 What "removed" means operationally — native chain

In the wgpu chains there is no composer object; "removed" means
**the pass's dispatch is not encoded for that shot's frames and
its dedicated render targets are not allocated**. The scene-file
path already implements this shape for two of three effects:

- `post_chain` (the `PostChain` object) is created only when
  `scene.bloom.is_some() || scene.grade.is_some()`
  (scenefile.rs ~2155), the grade target only when grade is
  present, and bloom/grade dispatch inside
  `if let (Some(chain), Some(cfg))` guards (scenefile.rs ~2288,
  ~2327). **Absent block ⇒ no dispatch ⇒ removed.** This is the
  conforming pattern every native post feature must follow:
  configuration absence (or an explicit per-shot off value the
  loader maps to absence) ⇒ no dispatch, no target.
- The film path has no equivalent mechanism today (see DEF-POST-3).

### 2.3 Per-shot field requirement

Every post feature ships with a **per-shot field** (b2-20 P-PERF1
point 1): e.g. ink on/off/strength; DOF via `aperture` (0 = off,
the existing field); grade via preset/`amount`. The field defaults
from shot class/atmosphere where the feature's design says so
(e.g. DOF 0 for establishing/aerial/wide per b1-05 P2; ink off for
sky/effect-only shots), and is discoverable via the library docs.
A feature with only a global on/off does not satisfy PC-1.

### 2.4 Proof owed per feature (exit-gate evidence)

A disabled shot renders **byte-identical to the v6 chain** for the
same staging **and within ±5 % of v6 frame time** [b2-20 P-PERF1
point 3; the ±5 % figure is labelled [E] proposed in its source
and is adopted here as proposed, to be ratified with the P1b
thresholds]. ROADMAP-V7 §4.10 makes the same pair (byte-identity +
≤ +5 %) the per-feature P5 exit gate, proven on the PC. A feature
whose disabled path is not byte-identical is not "off" — it is a
different look with the old look's name.

### 2.5 Conformance audit of today's chains (defects recorded, NOT fixed in P1a)

| ID | Where | Finding | Owner |
|----|-------|---------|-------|
| — | TS `engine.ts:51` BokehPass | **Conforming**: `enabled=false` removal, per-shot via `aperture`. | — |
| DEF-POST-1 | TS `engine.ts:42,53` UnrealBloomPass | **No disable exists.** `bloom.strength` is set per render (default 0.3); strength 0 would still pay the full mip chain. No per-shot off. | P5 (look stack) |
| DEF-POST-2 | TS `engine.ts:44,55` GRADE ShaderPass | **No disable exists.** The pass always dispatches; neutral uniforms are an early-return equivalent. (Grade v2's swap in P5 must land with a neutral ⇒ skipped binding per ROADMAP-V7 §4.10.) | P5 |
| DEF-POST-3 | Native `film.rs` render loop | **No disable exists.** Bokeh, bloom and grade dispatch unconditionally; `PostState` has no off state and no shot sets one. | P5, Branch A (TaleRender-repo proposal; skill side owns this contract, not the code) |
| DEF-POST-4 | Native `scenefile.rs` composer path | **Partial.** Bloom/grade conform (§2.2). Bokeh does not: once the composer path is entered, the bokeh pass dispatches even at `aperture: 0` — the shader computes zero blur but the fullscreen pass (plus depth prepass) is paid. TS parity would gate the dispatch on `aperture > 0`. | P5, Branch A |

These are recorded for their owning phase per the P1a board rule
(defects are recorded, never fixed in the instruments phase). No
P1a deliverable changes any line named above.

---

## 3. PC-2 — The pass-count budget (normative)

### 3.1 The unit

Costs are stated in **fullscreen-equivalent passes**
("pass-equivalents") at production resolution (1080×1920,
2.07 Mpx), the b1-03/b1-05 discipline adopted by b2-20 P-PERF2.
Derived unit cost [E, b2-20 E1]: one average pass-equivalent ≈
**1.4–1.8 s/frame on this VM** (SwiftShader) and **≈12–15 ms/frame
on the user's Vega 7 PC** (from the ≤120 ms draw budget, p6-28
§9 Env B). A multi-target or multi-mip effect counts all of its
fullscreen stages (e.g. stock BokehPass = depth render + composite
= 2 stages; UnrealBloomPass = its mip chain).

### 3.2 Adopted numbers — every number below is sourced; none is new

| # | Budget item | Adopted value | Source |
|---|-------------|---------------|--------|
| B1 | v6 baseline envelope | **8–10 fullscreen-equivalent passes** (incl. shadow pass + scene render) | p6-28 §7 via b2-20 E1 |
| B2 | Feature-OFF regression cap | **×1.25** on drawFirst / drawSteady vs the recorded baseline — applies to the feature-OFF path **unconditionally** | p6-28 §9 via b2-20 P-PERF2 |
| B3 | Disabled-shot bar | byte-identical to v6 chain **and ≤ +5 %** frame time (i.e. within ±5 %) | b2-20 P-PERF1.3 ([E] proposed there); ROADMAP-V7 §4.10 exit gate |
| B4 | Default-ON bar (all-on) | all-on steady draw **≤ +50 %** over the v6 baseline **on the PC**; a feature failing it ships opt-in per project with its measured cost printed in the library doc | b2-20 P-SPIKE (proposed there; ratified at P1b per ROADMAP-V7 §4.7) |
| B5 | Grade v2 | **0 net pass-equivalents** — a 1-for-1 **swap** replacing the GRADE pass. The append form (+1 pass-equiv, +10–14 % VM) is **forbidden** | b2-20 §2; ROADMAP-V7 §4.10 step 2 |
| B6 | Thin-lens DOF, single-pass | **Swap** for BokehPass: removes bokeh depth+composite, adds one 96-tap (64+32) gather pass; net Δ **−5 % to +20 %** VM, **0 to +20 ms** PC — net pass-equivalents ≈ 0, sign genuinely uncertain until the P1b spike measures it | b2-20 §2; b1-05 P1 |
| B7 | Thin-lens DOF, two-pass variant | **exactly +1 pass-equivalent** over single-pass (+10–14 % VM, +12–15 ms PC); PC-path option only, **never the VM default** | b2-20 §2 |
| B8 | World ink (v7.1) | **+4.5 to +7 pass-equivalents**: world-only re-render 0.5–1 (no shadow re-render, cheap shader) + mask 2–4 + composite+copy 2; plus **3 full-res render targets ≈ 50 MB** GPU memory. Total cost class: VM +45–90 %, PC +35–70 % | b1-03 §4 structure; b2-20 §2 |

**Explicit non-adoption:** no absolute ceiling of the form "the
chain may never exceed N passes" is adopted, because no such
number exists in b2-20, p6-28 or the roadmap. The budget is
B1+B2+B3+B4 plus the per-proposal declarations of §3.3. Any future
absolute ceiling must be proposed with its own measurement
evidence and ratified at a decision date — it may not be smuggled
in as if it were part of this adoption.

### 3.3 The up-front statement rule

> **Any future post proposal must state its pass-equivalents and
> its render-target count up front, before review** [b2-20
> P-PERF2, verbatim discipline from b1-03/b1-05]. The statement
> names: passes added, passes removed (for a swap), net
> pass-equivalents vs B1, targets added and their memory, the
> per-shot field (§2.3), and the disabled-path proof plan (§2.4).
> **A proposal without this statement is not reviewable** — review
> returns it unread on the merits. Estimates are labelled [E] with
> their derivation, exactly as b2-20 labels its own; a measured
> number replaces the estimate only via the P1b spike format
> (`baseline-v7-pc.json`, renderer string + n per variant).

Worked dispositions of the already-known proposals under this
rule: grade v2 = B5 (swap, 0 net); thin-lens single-pass = B6
(swap, ≈0 net); thin-lens two-pass = B7 (+1, PC-only); ink = B8
(+4.5–7, v7.1, default-OFF until its cost class is measured in
P1b — ROADMAP-V7 §4.10 step 5). Card shading is not a post pass
(it is painter/scene-level, P5 step 4) and carries 0 post
pass-equivalents **unless** an implementation adds a fullscreen
pass, in which case §3.3 applies to it in full before review.

### 3.4 Defaults discipline

Until the P1b costing spike exists, **every v7 post feature ships
default-OFF, opt-in per project** [b2-20 P-SPIKE]. Default-ON is
earned per feature at P1b/P5 by meeting B3+B4 on PC measurements;
**no feature ships (or defaults) on VM numbers** [ROADMAP-V7
§4.10 exit gate]. None of these rules licenses lowering
resolution/fps/CRF for speed (§7.5 standing guardrail) — the only
honest cost levers are tap counts / RMAX-class parameters, which
change the look and need their own calibration.

---

## 4. How these contracts bind later phases

- **P1b (PC milestone):** the costing spike measures exactly the
  quantities B2–B4 gate on (per-variant frame times, the
  per-shot-disabled proofs, a 300-frame part wall time, peak RSS,
  `renders/` bytes) and ratifies B3/B4. A spike report that does
  not state its disabled-path results has not measured the
  contracts' central claim.
- **P4 (world/camera/score-depth):** the DOF table and grade
  binding land *plumbing* for P5 (ROADMAP-V7 §4.9: "P5 is a pass
  swap, not a plumbing project"). Plumbing built in P4 must
  preserve PC-1 semantics: the per-shot fields it threads
  (focus/aperture, grade params) are the same fields whose zero /
  neutral values trigger removal in P5. Plumbing that hard-codes a
  pass as always-on violates PC-1 before P5 begins.
- **P5 (look stack):** every item enters through §3.3 (statement
  first), is built in the serial order of ROADMAP-V7 §4.10
  (order contract → grade v2 → thin-lens → card shading), and
  exits per feature on §2.4/B3 evidence quoted from PC runs.
  DEF-POST-1…4 are P5's recorded starting defects; closing one
  means the §2.1/§2.2 mechanism exists and §2.4 is proven, not
  that a neutral-value path was added. In Branch B, P5 post work
  is deferred by the ownership map — these contracts then bind
  nothing until B exits, and bind in full the moment it does. In
  Branch A, the native items are proposals to the TaleRender
  repo; the contracts are the skill-side acceptance terms for
  those proposals.
- **v7.1 (ink):** inherits B8 as its opening budget position; the
  reserved composer slot (P5 step 1: Render → [Ink] → DOF →
  Bloom → Output → Grade) is the only legal insertion point in
  the TS chain.
- **Any phase, any proposal:** §3.3's statement rule and PC-1
  apply to post work proposed outside P4/P5/v7.1 as well (e.g. a
  P6 parts-driver change that alters the chain, or a new effect
  proposed in a maintenance wave). There is no post work outside
  these contracts.

### 4.1 What a violation looks like (review checklist)

A change violates these contracts if any of the following is
true — each is checkable from the diff + the feature's filed
evidence, without taste judgements:

1. A pass executes fullscreen for a shot whose per-shot field
   disables its feature (early-return shader, strength-0 bloom,
   neutral-uniform grade, aperture-0 bokeh dispatch on the native
   composer path). → PC-1 violation.
2. The feature has no per-shot field, or its off state is
   global-only. → PC-1 (§2.3) violation.
3. The proposal/review record lacks the §3.3 statement
   (pass-equivalents, targets, net vs B1). → PC-2 violation;
   not reviewable.
4. Grade v2 (or any "replacement") lands as an additional pass
   alongside the pass it replaces. → B5 violation (append form).
5. The feature-OFF path exceeds the ×1.25 cap (B2), or the
   disabled path is not byte-identical / exceeds +5 % (B3), on
   the measurements the phase's gate requires. → budget
   violation; the feature does not pass its exit gate.
6. A feature defaults ON without P1b-format PC evidence meeting
   B4. → defaults-discipline violation (§3.4).
7. `check`'s per-shot post print (§5) disagrees with the staged
   scene data, or is absent. → instrument defect (P1a-owned);
   the print is the visibility half of P-PERF1 point 4 — an
   expensive shot must never be silently on.

---

## 5. The `check` print (P1a instrument, landed with this document)

`node tools/capture_native.mjs check` prints, after the shot
list, a **per-shot post configuration** block sourced from the
staged scene data (§1.3): for each manifest segment, the scene
file's `post.bokeh` / `post.bloom` / `post.grade` staged fields,
verbatim. A segment whose scene file has no `post` block prints
`post: (none configured)`; a missing/unreadable scene file prints
`(scene file unavailable: <reason>)`. Fields staged in the file
are printed; fields the file omits are the loader defaults of
§1.2 and are not invented by the print.

The print is **print-only**: it reads files the check already
depends on, never writes, never feeds the verdict counts, and
cannot change the `CHECK OK` / `CHECK FAILED` line or the exit
code. Its contract home is b2-20 P-PERF1 point 4 ("`check` prints
the per-shot post configuration, so an expensive shot is never
silently on; the post-config feeds the D7 fingerprint") — the
fingerprint half of that point belongs to the P6 parts work, not
to P1a.

Implementation: `template/tools/native_modes/check_mode.mjs`
(`postConfigLines()` + its call inside `runCheck()`). Owned by
this seat in P1a; behaviour changes to it after P1a need the same
before/after verdict-invariance proof the P1a finding files.
