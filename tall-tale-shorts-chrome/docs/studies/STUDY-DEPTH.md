# STUDY — DEPTH (v7.0 3-study core, START)

**Status: START — dated 2026-11-16 (Phase P1a, Seat 6). NOT a completion.**
The B−S edge-spread quantity this study exists to define had **never been
measured** on our engine before this run (roadmap §2.1, §4.11 headline 4:
baseline "B−S edge spread never measured"). It is now **defined** (§2),
**protocol-specified** (§3), **validated on synthetic edges** (§4), and
**measured on the one paired corpus that survives** (§5) — with the
acceptance-grade version of the measurement explicitly deferred (§7).
**Consumer:** Phase **P5** — thin-lens DOF acceptance (roadmap §4.10 item 3,
§4.11 headline 4a): *DOF-on MS background edge-spread excess ≥ ~2.0
sigma720-equivalent over the stock pass, subject-edge excess ≤ 0.3*, plus
the per-face sharpness floor (§7 R8).
**Due:** **P5 entry** (roadmap §4.5).
**Also consumed by:** P4's DOF-table data half (§4.9: per-shot DOF table +
focus helpers) — this study's per-segment table (§5b) is the only measured
evidence about which of our shipped shots currently show any background
softening at all.

---

## 1. Corpus and artefacts for depth (what survives to measure)

Depth needs *frames*, and the corpus is a stills corpus (manifest §0: no
Chrome master survives for any film; Finn stills-only and sealed
validation; Lighthouse Cat not admitted). Exactly one content-paired
artefact set exists:

| Artefact | Renderer field | n | Provenance |
|---|---|---|---|
| Native Onoda MP4 `onoda-native-f021991.mp4` | `native` (TaleRender, lavapipe/VM-era — NOT RADV, NOT user-approved; open pale/faded complaint; acceptance case only) | 1,811 frames; this study samples the 60 frames at t = 0.5…59.5 s (frame 15+30k) | `~/workspace/your_files/` |
| Chrome Onoda full frames `review/frames/t0.50…t59.50.jpg` | `chrome` (Chrome capture pipeline; JPEG) | 60 stills, same timestamps | project `the-soldier-who-didnt-know/review/frames/` |

n_films = 1 (one film, two renderers — counted once, per manifest hygiene).
No other fitting film offers a background/subject pair at known timestamps
with a second renderer or a DOF-labelled shot list; per-film depth tables
for Chicken/127/Girl/Lightning Rod are **not measurable in P1a** (stills
exist, but no shot-scale/DOF labels and no paired baseline — a lone
absolute sigma on a still cannot separate lens blur from painter texture
softness; see §6). VALIDATION films (Finn, Winton) were **not** measured
for depth: Finn is stills-only and hygiene-excluded from depth time-series
fitting (manifest §2.6); Winton is sealed. There is therefore **no
held-out depth check in P1a** — stated, not omitted silently.

## 2. The metric — B−S edge-spread, defined precisely

**Edge-spread σ (per edge).** At a strong picture edge, take the luma
profile across the edge along its gradient direction. Fit the
error-function edge-spread model

    profile(t) = a + b · Φ((t − t0)/σ) + c·t

(Φ = standard normal CDF; a = base level, b = edge contrast, t0 = edge
centre, c·t = local linear background slope). **σ is the edge-spread**: the
Gaussian-equivalent blur width of that edge, in pixels at the measured
resolution. A perfectly hard digital edge has σ at the sampling floor
(≈0.3 px at 720p-equivalent in the reference's validation); optical/DOF
blur raises σ.

**Units.** All σ in this study are reported as **sigma720-equivalent**:
σ720 = σ_measured / 1.5, because our frames are 1080×1920 and the
programme's unit (roadmap §4.10/§4.11, reference method) is px at
720×1280. (Disc-radius conversion, for P5's cInf work: a uniform disc of
radius R has σ = R/2, so R at 1080p ≈ 3 × σ720.)

**Region statistics (per frame).** Edges are aggregated by picture region
(§3 P-4/P-5): **B** = p30 of kept background-region edge σ; **S** = p30 of
kept subject-region edge σ (p30 follows the reference depth report's
per-box p30 convention — a robust low quantile, so a region's *typical
sharp* edges set the statistic, not its softest texture).

**B−S excess (the acceptance quantity).**

    excess = sqrt(max(B² − S², 0))     [sigma720-equivalent]

Quadrature subtraction removes the sharpness floor shared by both regions
(sampling, codec, painter line softness) and isolates the *additional*
blur the background carries over the subject in the same frame. This —
not B alone — is the number P5's thin-lens acceptance is denominated in:
background excess ≥ ~2.0 with subject excess ≤ 0.3 (i.e. the subject stays
at the sharp floor while the background softens).

**Renderer field is part of the metric.** Every excess value is incomplete
without its renderer: Chrome-era frames carry the stock BokehPass-class
post of the Chrome pipeline; native frames carry TaleRender's native
bokeh post. The two are different implementations; §5 never pools them.

## 3. Measurement protocol v0.1 (as run; script preserved)

Script: `docs/studies/depth_edge_spread_v01.py` (study artefact, preserved
with this study so every number below is re-derivable — b3-25's
scripts-or-prose rule). Inputs: the 60 native PNG frames extracted via
`scripts/frame_decode.py` (the phase's one decoder) + the 60 Chrome JPEG
stills, paired by timestamp.

- **P-1 Luma.** Y′ Rec.709 gamma-encoded, normalised 0…1.
- **P-2 Mask.** Caption zone excluded before all statistics: rows
  y ≥ 1340 of 1920 (mask fraction 0.302, manifest M1 — same mask as
  `colour_check.py`).
- **P-3 Tiling.** The visible picture is tiled 135×160 px (1080p):
  8 cols × 8 rows = 64 tiles/frame.
- **P-4 Edge candidates.** Per tile, candidate pixels are ranked by Sobel
  gradient magnitude; up to 5 candidates per tile are tried, in rank
  order. A candidate is attempted only if its 25-sample profile
  (±12 px along the gradient direction, 1 px steps, bilinear sampling)
  spans ≥ 0.15 luma contrast.
- **P-5 Regions (PROXY v0.1 — the protocol's known weak point, §6).**
  B (background proxy) = tiles whose centre lies in the **top 30 %** of
  the visible picture. S (subject proxy) = tiles whose centre lies in the
  **central band** (x 25–75 % of width, y 35–70 % of visible height).
  These are geometric proxies, NOT hand-labelled subject/background boxes.
- **P-6 Fit + keep rule.** Least-squares fit of the §2 model per candidate;
  a fit is **kept iff** relative RMS ≤ 0.07 (the reference method's keep
  rule), 0.3 ≤ σ ≤ 16 px at 1080p, and |b| ≥ 0.15. Tile σ = the kept fit
  with lowest relative RMS in that tile.
- **P-7 Aggregation.** Per frame: B, S = p30 of kept tile σ per region;
  excess per §2. A region with **zero** kept tiles reports **NO
  MEASUREMENT** (never 0) for that frame.
- **P-8 Pairing.** Native frame k and Chrome still k share timestamp
  t = k + 0.5 s and segment (native `film.json`); comparisons are
  per-timestamp and per-segment, never pooled across segments without the
  segment table being shown.

**Deviations from the reference protocol, declared:** the reference
(b1-05/depth report) used hand labels for all 539 frames + 47 curated
subject/background/foreground boxes, and multi-scale detection (scales
1/2/4). Protocol v0.1 uses geometric proxy regions and single-scale
detection. Consequences are measured where visible (§5c, §6) and the
curated-box upgrade is remainder R-D1.

## 4. Synthetic validation of the fitter (protocol check, not corpus data)

Synthetic 1080×1920 test images (hard-edged blocks + noise σ=0.01),
Gaussian-blurred at known σ, run through P-1…P-7 (n = 3 images):

| True σ (px @1080p) | Kept tiles | Recovered B (px @1080p) | Recovered S (px @1080p) |
|---|---|---|---|
| 0 (hard edges) | 0 | NO MEASUREMENT | NO MEASUREMENT |
| 2.0 | 29 | 1.96 | 1.96 |
| 5.0 | 29 | 4.99 | 4.99 |

The fitter recovers known blur to within 2 % at σ = 2 and σ = 5. The
σ = 0 row exposes the keep-floor honestly: perfectly hard edges fall below
the 0.3 px keep floor and yield no kept tiles, so on near-hard real edges
the statistic is biased toward the softer kept subset — one more reason
excess is reported alongside kept-tile n (§5) and never alone.

## 5. Measured results — Onoda, paired (n_films = 1)

Run: 2026-11-16, this seat; 60 timestamps × 2 renderers; kept tiles:
native 1,594 (mean 26.6/frame of 64), chrome 1,737 (mean 28.9/frame).

### 5a. Film level (median of per-frame values; frames with a measurement only)

| Renderer | n_frames with excess | Excess σ720 median | Excess σ720 p90 | B σ720 median | S σ720 median |
|---|---|---|---|---|---|
| native | 48 / 60 | **0.81** | 1.27 | 0.98 | 0.36 |
| chrome | 50 / 60 | **0.84** | 1.34 | 1.10 | 0.35 |

Method sanity check (REF-PROVISIONAL comparison, not a target): the
subject statistic S ≈ 0.35–0.36 σ720 sits at the reference corpus's sharp
baseline (its per-frame edge-σ p10 = 0.33 σ720, on its own corpus) — the
instrument reads our subjects as *sharp*, as expected for painted line
work, which supports (does not prove) that the fit is measuring edge
width rather than noise.

### 5b. Per segment (median excess σ720; n = timestamps with a measurement)

| Seg | Atm | Set | n_t | Native excess (n) | Chrome excess (n) | Native B / S | Chrome B / S |
|---|---|---|---|---|---|---|---|
| s01 | noon | JG ext | 6 | 0.79 (6) | 0.72 (6) | 0.86 / 0.27 | 0.82 / 0.36 |
| s02 | noon | SH ext | 7 | NO MEAS (0) | NO MEAS (0) | — / 0.40 | — / 0.36 |
| s03 | noon | SH ext | 3 | 2.89 (2) | 2.08 (3) | 3.02 / 0.24 | 2.10 / 0.25 |
| s04 | noon | JG ext | 5 | 0.78 (5) | 0.93 (5) | 0.93 / 0.59 | 1.12 / 0.62 |
| s05a | noon | JG ext | 4 | NO MEAS (0) | 3.14 (1) | — / 0.79 | 3.24 / 0.79 |
| s05b | noon | JG ext | 1 | 0.00 (1) | 0.00 (1) | 0.29 / 0.34 | 0.27 / 0.33 |
| s06 | fog | JG ext | 4 | 0.87 (4) | 1.01 (4) | 1.01 / 0.51 | 1.16 / 0.56 |
| s07 | golden | JG ext | 4 | 0.53 (4) | 0.62 (4) | 0.90 / 0.39 | 0.91 / 0.34 |
| s08 | noon | JG ext | 6 | 0.46 (6) | 0.00 (6) | 1.00 / 0.81 | 1.18 / 1.23 |
| s08b | noon | JG ext | 2 | 0.91 (2) | 0.76 (2) | 0.96 / 0.30 | 0.81 / 0.27 |
| s09 | noon | JG ext | 3 | 0.94 (3) | 0.83 (3) | 0.99 / 0.30 | 0.87 / 0.28 |
| s10 | noon | BK **int** | 6 | 0.00 (6) | 0.07 (6) | 0.31 / 0.39 | 0.33 / 0.33 |
| s11 | dusk | JG ext | 5 | 1.11 (5) | 1.13 (5) | 1.16 / 0.31 | 1.18 / 0.32 |
| s12 | dusk | JG ext | 4 | 0.60 (4) | 0.54 (4) | 1.30 / 0.91 | 1.35 / 0.93 |

### 5c. What the numbers do and do not say (bounded reading)

1. **Baseline of the shipped-era look, both renderers:** median background
   excess ≈ **0.8 σ720** (native 0.81, chrome 0.84; n = 48/50 frames) —
   measurable background softening exists in the delivered picture, at
   roughly **40 % of the ~2.0 σ720 excess** P5's thin-lens acceptance
   requires on DOF-on MS shots. This film's per-shot DOF enablement is
   not labelled in any surviving artefact, so this is a *whole-film
   baseline*, NOT a pass/fail on any DOF-on shot class: segments that were
   authored sharp are correctly in the pool.
2. **Renderer agreement is close at film level** (Δ median excess = 0.03
   σ720) and per segment mostly within ±0.2 — with two named exceptions:
   s03 (native 2.89 vs chrome 2.08, n = 2–3 timestamps — small n, do not
   over-read) and s08 (native 0.46 vs chrome 0.00, driven by the *subject*
   statistic: chrome S = 1.23 vs native S = 0.81 — in s08 the Chrome
   centre band is softer than its top band, so quadrature excess floors
   at 0; a proxy-region artefact is as plausible as a renderer effect —
   R-D1's curated boxes are how this gets resolved).
3. **s10 (bookshop interior) excess ≈ 0 in both renderers** (B ≈ S ≈
   0.31–0.39): the background (shelves) sits close behind the subject, so
   thin-lens geometry predicts little far-blur — the measurement is
   consistent with the geometry, and it warns P5 not to expect interior
   near-wall shots to evidence DOF.
4. **NO MEASUREMENT is a result, recorded as such:** s02's background
   proxy yields zero kept tiles at **7/7 timestamps in both renderers**
   (smooth sky/sea top band: no edge meets the contrast/fit criteria) and
   s05a's native background at 4/4. Excess is undefined there — the
   protocol cannot see those backgrounds at all (single-scale detection +
   texture-free sky), which is a protocol limitation, not evidence of
   sharpness.
5. **Codec asymmetry, declared:** Chrome values come from JPEG stills,
   native values from H.264 MP4 frames (PNG-extracted). Both codecs soften
   edges; the paired design holds content constant, not codec. Absolute
   cross-renderer Δ below ~0.2 σ720 should be read as within combined
   codec/protocol noise until a same-codec pair exists (R-D3).

## 6. What this measurement is not (limitations, on the record)

- **Proxy regions ≠ labelled boxes.** The top-30 % band can contain
  foreground foliage, masts, or a tall subject's head; the central band
  can contain background seen between characters. Every §5 number carries
  this caveat; s08 (item 2 above) is its visible cost.
- **Painter texture softness is confounded with lens blur.** A background
  painted with soft texture reads as σ exactly as a blurred sharp
  background does. B−S on finished films measures the *delivered* edge
  width difference — which is what the acceptance headline asks for — but
  it cannot attribute the softening to the DOF pass vs the painters. The
  attribution experiment (same scene, DOF on/off) needs renders, i.e. P1b/
  P5, not P1a (R-D2).
- **Single-scale detection** misses very soft edges (σ ≳ 8 px @1080p
  candidates are attempted but low-contrast soft edges fail the 0.15
  contrast screen) and texture-free regions entirely (§5c item 4).
- **n_films = 1, one atmosphere mix** (jungle/ship/bookshop, noon-dominant).
  No shot-scale labels (CU/MS/FS) survive for these frames, so the
  acceptance form "DOF-on **MS** background excess" cannot yet be
  evaluated per shot class (R-D4).

## 7. What waits — P1b (RADV/PC) and P5 (explicit)

**Waits for P1b / the PC session:**
- **W-D1 — RADV native measurement.** Every native number in §5 is a
  lavapipe/VM-era TaleRender render. The thin-lens acceptance baseline
  must be re-struck on RADV renders on the user's PC (the renderer that
  actually ships), with the PC baseline file (`baseline-v7-pc.json`)
  recording machine/renderer strings and n per §4.7.
- **W-D2 — PC masters of Chrome films.** A decodable Chrome master (PC
  render route) converts depth from 60 stills/timestamps to full film
  decodes and removes the JPEG-vs-H.264 asymmetry for the Chrome side.
- **W-D3 — DOF on/off attribution renders.** Same-scene pairs with the
  stock pass on/off (and later thin-lens on/off) — the only design that
  separates lens blur from painter softness (§6).

**Waits for P5 (acceptance itself):**
- **W-D4 — The acceptance run.** Protocol v1.0 (§8 R-D1/R-D4) executed on
  thin-lens renders: DOF-on MS background excess ≥ ~2.0 σ720 over the
  stock pass, subject-edge excess ≤ 0.3, per-face sharpness floor (R8).
  Nothing in P1a can pre-judge this; §5 is the *stock-era baseline* the
  "over the stock pass" comparison will be made against.
- **W-D5 — cInf fitting.** The per-shot-class cInf table (P4 data half →
  P5 pass) is fitted against excess measurements on labelled shot classes;
  P1a supplies the baseline and the protocol, not the table.

## 8. Remainder — what remains to finish this study at P5 entry

NOT complete. Itemised remainder, owned by the P5-entry depth seat
unless noted:

- **R-D1 — Protocol v1.0: curated boxes.** Hand-labelled subject /
  background / foreground boxes on a stratified frame sample (the
  reference method's box pass, our frames), replacing proxy regions;
  re-run §5 on the same 60 pairs and publish the proxy-vs-curated delta
  (s08 is the test case).
- **R-D2 — Attribution experiment** (with W-D3): DOF on/off pairs on ≥3
  sets × ≥3 shot scales, excess reported per cell.
- **R-D3 — Same-codec pairing.** Re-measure the A/B from matched-codec
  artefacts when PC masters exist (W-D2); until then cross-renderer Δ
  carries the §5c item-5 caveat.
- **R-D4 — Shot-scale + DOF-state labels.** Per-frame shot class
  (CU/MS/FS/WS/insert) and authored DOF state for the measured frames, so
  excess can be reported in the acceptance's own strata (DOF-on MS first).
- **R-D5 — Multi-scale detection** (scales 1/2/4 per the reference
  method) + a sky/smooth-region rule, so s02-class backgrounds report a
  measurement or an explicit "no edges exist" — distinguishable from
  today's undifferentiated NO MEASUREMENT.
- **R-D6 — Foreground (F) statistic.** Protocol v0.1 measures B and S
  only; foreground occluder blur (the reference's 3.7–7.8 σ720 class,
  REF-PROVISIONAL as values) is unmeasured on our corpus and is part of
  the thin-lens story (near-field gather) at P5.
- **R-D7 — Second-film depth baseline.** Any second film with labelled
  segments + paired artefacts (post-PC-masters) to lift depth off
  n_films = 1; validation-side depth check (held-out film) likewise waits
  for an admitted validation film with decodable frames.

## INTEGRATOR ALERTS
None encountered by this seat. The reference depth report's §6 build
recipes are addressed to that repo's own stack and were read as method
data only.
