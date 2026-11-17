# STUDY — GRADE (v7.0 3-study core, START)

**Status: START — dated 2026-11-16 (Phase P1a, Seat 6). NOT a completion.**
This study is a start written for its consuming phase. Anything not yet
measured is listed as a remainder in §6, not smoothed over.
**Consumer:** Phase **P5** — grade-v2 fitting (roadmap §4.10 item 2: initial
GradeParams values fitted from P1a's colour metrics on our films, never copied
from the reference) + the colour gate's bands (`colour_check.py` WARN bands).
**Due:** **P5 entry** (roadmap §4.5: "grade/depth outputs due at P5 entry").
Secondary consumer: P4 grade binding (the binding is written against the
GradeParams-shaped record, §4.9), which reads this study's per-atmosphere
tables but does not fit from them.
**Instrument:** `scripts/colour_check.py` + `scripts/frame_decode.py`
(P1a Seat 1). Every number below was produced by that instrument; runs are
cited per table. No look default is changed by this study (instruments only).

---

## 1. Corpus, roles and sampling (binding on every table)

Corpus = the P1a manifest (`docs/CORPUS-MANIFEST.md` + `docs/corpus-manifest.json`,
Seat 3). **The corpus is a STILLS corpus: no Chrome master MP4 survives for any
film** (8 delivery zips = 0 MP4 entries; 9 project `renders/` = 0 film MP4s).

- **FITTING set (5 films, renderer = chrome for all):** Onoda-Chrome (primary),
  Headless Chicken v4fixed, 127 Hours, Girl Who Fell From the Sky,
  Human Lightning Rod.
- **VALIDATION set — sealed, held out, never fitted (2 films):** Finn,
  Nicholas Winton. Their numbers appear ONLY in §5, labelled as held-out
  checks, reported separately.
- **Acceptance case only, never a calibrator:** Native Onoda
  (`onoda-native-f021991.mp4`, TaleRender native, lavapipe/VM-era render —
  NOT RADV, NOT user-approved; open pale/faded complaint). Used in §4 as
  localisation evidence only.
- **Sampling regime for every stills scan:** full frames only (`source: frame`,
  manifest M8 — no contact-sheet tiles pooled), pixel stride 2 (25 % of
  pixels), caption mask 0.302 (CAP y=1340/1920, M1), ink (#1F1C33, dist ≤ 22)
  excluded from black-point pool and signature masks only (M2). Y′ = Rec.709
  gamma-encoded luma on the 0–255 scale; S = HSV saturation p50;
  CF = Hasler–Süsstrunk colourfulness; C* = CIELAB chroma of lit pixels
  (Y′ > 0.5), p50/p90; vignette = corner-block / centre-block mean Y′.
- **Honest-n rule (A3):** stills are shot-*samples*; distinct-shot identity
  cannot be certified from the surviving artefacts (only Onoda's stills map
  to known segments). Every n below therefore carries n_films and
  n_stills alongside any frame count, and no band in this study is normative.

## 2. Per-film grade distributions — FITTING set (measured)

Source run: Seat 1 `colour_check.py` stills scans, 2026-11-16 (scan JSONs
produced under `/tmp/p1a01/` during P1a; the tables here are the phase record).
Film-level pooled values (Y′/S pooled via histograms; scalar stats
frame-averaged), renderer = chrome for every row:

| Film (fitting) | n_films | n_stills | Y′ p5 | Y′ p50 | Y′ p99 | Black pt (RGB) | White pt (RGB) | S p50 | CF | C* p50 | C* p90 | Vignette |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Onoda-Chrome | 1 | 60 | 40.5 | 117.5 | 238.5 | [13.9, 6.3, 20.0] | [253.4, 252.6, 252.0] | 0.48 | 52.2 | 13.0 | 38.6 | 1.06 |
| Chicken v4fixed | 1 | 60 | 41.5 | 141.5 | 243.5 | [16.9, 8.1, 16.5] | [252.6, 252.2, 251.7] | 0.53 | 92.5 | 16.4 | 62.6 | 0.92 |
| 127 Hours | 1 | 16 | 14.5 | 67.5 | 240.5 | [21.1, 8.8, 23.5] | [250.3, 249.0, 248.6] | 0.94 | 78.0 | 13.3 | 46.8 | 0.95 |
| Girl From the Sky | 1 | 11 | 5.5 | 95.5 | 237.5 | [8.9, 7.6, 24.3] | [234.5, 235.7, 237.5] | 0.70 | 60.3 | 12.1 | 20.3 | 1.33 |
| Lightning Rod | 1 | 22 | 12.5 | 93.5 | 239.5 | [19.4, 13.8, 28.9] | [247.9, 246.0, 240.0] | 0.36 | 46.4 | 15.7 | 26.6 | 0.88 |
| **Fitting pooled** | **5** | **169** | — | — | — | — | — | — | — | — | — | — |

Reading, stated as numbers not adjectives (n_films = 5, n_stills = 169):
film-level Y′ p50 spans 67.5–141.5 (a 74-unit spread across films pooled over
all their atmospheres); Y′ p99 spans 237.5–243.5; white-point R spans
234.5–253.4 (Girl is the low outlier — its stills are storm/sky-weighted);
S p50 spans 0.36–0.94; CF spans 46.4–92.5. **A single pooled "film look"
number does not exist in this corpus at film granularity** — the spread is
atmosphere- and content-driven, which is why §3 (per-atmosphere) is the
grade-relevant table and why the pooled band in §4 stays WARN-only.

## 3. Per-atmosphere grade distributions — Onoda (the only atmosphere-labelled fitting film)

Only Onoda carries coded `applyAtmosphere` segment labels that survive with
matching stills (manifest §7: JS-era films' atmospheres are descriptive, not
preset-coded; Winton is coded but sealed validation — §5). Per-atmosphere
fitting therefore rests on **n_films = 1** today. That is the headline
limitation of this section, printed here rather than in a footnote.

### 3a. Chrome stills, grouped by native `film.json` segment timestamps
(n_films = 1; unweighted mean of per-still values within each atmosphere;
renderer = chrome; sampling as §1)

| Atmosphere | n_shots (segments) | n_stills | Y′ p5 | Y′ p50 | Y′ p99 | S p50 | CF | C* p50 | C* p90 | Vignette |
|---|---|---|---|---|---|---|---|---|---|---|
| noon | 10 | 43 | 55.5 | 129.8 | 237.8 | 0.44 | 51.1 | 13.2 | 39.0 | 1.12 |
| fog | 1 | 4 | 87.3 | 167.5 | 226.0 | 0.04 | 15.9 | 3.9 | 7.4 | 0.72 |
| golden | 1 | 4 | 43.0 | 104.5 | 211.5 | 0.67 | 54.9 | 10.6 | 46.5 | 0.81 |
| dusk | 2 | 9 | 35.2 | 86.8 | 222.3 | 0.76 | 72.7 | 17.5 | 47.1 | 1.01 |
| dawn / night / storm / snow / underwater / dust | 0 | 0 | — | — | — | — | — | — | — | — |

**NO DATA — NO TARGET** for dawn, night, storm, snow, underwater, dust in the
fitting set (A2). Fog and golden rest on n_shots = 1 each: descriptive only,
below the A3 credibility bar (≥3 films × ≥5 distinct shots per film
in-stratum) by a wide margin.

### 3b. What this means for grade-v2 fitting (measured gaps, not targets)
- The four coded atmospheres separate cleanly on S p50 (fog 0.04 → noon 0.44
  → golden 0.67 → dusk 0.76) and on CF (15.9 → 51.1 → 54.9 → 72.7) in this one
  film — the preset axis is doing measurable work in the delivered look.
- Y′ p99 falls as atmosphere darkens (noon 237.8 → dusk 222.3, fog 226.0)
  while white points at film level stay near 248–253 (§2): the corpus's
  top end is carried by a small pixel fraction, which is exactly the region
  §4 shows compressing in the native path.
- No per-atmosphere number in §3 may be used as a grade-v2 *target* yet:
  n_films = 1 in every stratum. They are the fitting *inputs* P5 starts
  from, to be re-struck when atmosphere-labelled frames from ≥3 films exist
  (remainder R-G2, §6).

## 4. Evidence about the native grade path — Onoda A/B localisation

Source: Seat 1 finding p1a-01 §2 (stills-vs-film A/B; quoted and extended
here, not re-run). Pair: native Onoda MP4 (all **1,811 frames**, stride 1,
renderer = native) vs **60 Chrome full frames** grouped into the 14 native
segments (n_chrome = 1–7 stills/segment — sampling asymmetry stated in
p1a-01 and carried here).

Film level (Chrome stills pooled n=60 → native pooled n=1,811):
Y′ 40.5/**117.5**/238.5 → 38.5/**120.5**/232.5 · black point
[13.9, 6.3, 20.0] → [13.7, 4.8, 20.1] · white point [253.4, 252.6, 252.0] →
[250.2, 248.6, 248.0] · S p50 **0.485 → 0.485** · CF 52.2 → 53.3 ·
lit-C* 13.0/38.6 → 14.2/38.5 · vignette 1.06 → 1.09.

Localisation (Seat 1 verdict, adopted verbatim in substance):
1. **The pale/faded complaint does NOT reproduce as a saturation/chroma
   defect** in any of the 14 segments: S p50 identical in 13/14 segments;
   CF and lit-C* on average slightly *higher* in native (+0.9, +1.9 mean Δ).
2. **Top-end compression:** native white point −3…−5 and Y′ p99 −6
   (238.5 → 232.5) film-wide.
3. **Midtone lift:** native Y′ p50 +5…+8 in jungle segments s01/s08/s08b/s09
   and dusk s11/s12. (2)+(3) = a compressed contrast range — brighter mids,
   dimmer peaks — the measured shape grade-v2's curve stage must be able to
   express and the current 4-scalar grade cannot (b1-06).
4. Signature-colour evidence (p1a-01 §4): Onoda body ΔE drifts ≈3.9 across
   atmospheres (noon 10.35 → dusk 14.29, native) with native≈Chrome ≤ ~2 ΔE
   per segment — the drift is a grade/atmosphere property shared by both
   renderers, not a native-renderer signature shift. This is the number
   P5's R7 signature-Δ cap will be set against; no cap is set here.

**Closure status: the complaint stays OPEN.** This A/B localises; it does
not close (roadmap §4.4/§7.2 S2: closure requires renderer-validation on
≥1 further native film of different atmosphere mix).

## 5. VALIDATION — held-out checks only (sealed; NOT fitted, NOT pooled)

Separate section per A1. These films were not used to strike any band or
table above. n_films = 2, renderer = chrome, sampling as §1.

| Film (validation) | n_stills | Y′ p5/p50/p99 | Black pt | White pt | S p50 | CF | C* p50/p90 | Vignette |
|---|---|---|---|---|---|---|---|---|
| Finn | 10 | 31.5 / 145.5 / 239.5 | [12.4, 7.5, 22.4] | [254.8, 254.7, 254.6] | 0.69 | 99.2 | 42.7 / 82.6 | 0.97 |
| Winton | 14 | 28.5 / 125.5 / 243.5 | [13.3, 5.5, 16.8] | [254.8, 254.6, 254.5] | 0.29 | 57.0 | 12.7 / 29.1 | 0.60 |

Held-out check against the pooled ALL band of p1a-01 §3 (descriptive):
Finn's lit-C* p50 exceeds the band's high end in **9/10 stills** (27.3–75.4
vs hi 25.9) and C* p90 in 10/10; Winton's vignette falls below the band in
**10/14 stills** (film 0.60 vs lo 0.66) and S p50 below in 6/14. The pooled
band therefore does **not** predict the sealed films — recorded as a failed
validation of the pooled band, which is the A1 mechanism working as
designed, and the reason no band graduates in P1a.

## 6. The colour gate's bands — current published state (from p1a-01 §3)

| Band | Status | n_films | n_stills | n_frames | Renderer |
|---|---|---|---|---|---|
| ALL (atmospheres pooled) | **UNCALIBRATED-SPARSE, WARN-only** | 5 | 169 | 169 (1 per still) | chrome — **UNVALIDATED on native** |
| noon / fog / golden / dusk / dawn / night / storm / snow / underwater / dust | **UNBANDED** (no band published) | 0 | 0 | 0 | — |

ALL-band descriptive intervals (p10–p90 of per-still values): Y′ p5
[26.1, 81.5] · Y′ p50 [57.1, 174.7] · Y′ p99 [182.5, 243.5] · S p50
[0.251, 0.877] · CF [39.2, 101.3] · lit-C* p50 [0.9, 25.9] · lit-C* p90
[14.0, 75.1] · vignette [0.66, 1.42]. Descriptive only — §5 shows they fail
held-out prediction on chroma and vignette.

## 7. REF-PROVISIONAL citations (never targets)

The reference repo's fitted grade values (e.g. its day median Y′ ≈ .57 on
its own 2,164-frame sample, its fitted preset pairs) are **REF-PROVISIONAL**
under roadmap §7.2: evidence that a value was measured on another channel's
corpus, never a target for ours. No reference number is used as a target,
band, or acceptance value anywhere in this study. The reference's
*structure* (7-knot curve → zone saturation → split-tone → vignette) is the
roadmap-adopted grade-v2 shape (§4.10); its *values* are not imported.

## 8. Remainder — what remains to finish this study at P5 entry

This study is NOT complete. Itemised remainder, owned by the P5-entry
grade seat unless noted:

- **R-G1 — Native corpus does not exist.** Every fitting number above is
  renderer = chrome stills. Grade-v2 ships in the post-remediation renderer
  world; fitting it needs ≥1 user-approved native master (RADV, on the
  user's PC) decoded per-shot — P1b/PC session output. Until then all bands
  carry `UNVALIDATED on native`.
- **R-G2 — Atmosphere-labelled frames from ≥3 films.** Per-atmosphere
  strata rest on n_films = 1 (Onoda). Needed: shot/segment-labelled frame
  samples for ≥3 fitting films per stratum to meet the A3 bar, or the
  strata stay UNBANDED at P5 and grade-v2 fits noon/fog/golden/dusk from
  Onoda alone with that scope printed on the presets.
- **R-G3 — PC masters.** No Chrome master MP4 survives for any film; PC
  renders of the fitting films (the standing delivery route) would convert
  this corpus from stills (n=169) to film decodes (n≈9,000 frames) and make
  distinct-shot counts certifiable for the first time.
- **R-G4 — Held-out re-validation after fitting.** Once P5 strikes
  per-atmosphere bands, Finn + Winton must be re-checked against them
  (held-out section updated, separately reported) before any band earns
  normative posture; rotation of the holdout set happens only at a version
  boundary with a new holdout named in the same record (A1).
- **R-G5 — Signature-mask upgrade.** The colour-ball signature statistic
  carries measured world-pixel admixture (p1a-01 §4 failure modes 1–4:
  companion inseparability, absent-character false positives, ball-escape,
  lit/shaded averaging). The R7 cap at P5 needs staging-derived spatial
  masks, or the cap inherits localisation-grade uncertainty.
- **R-G6 — Pale/faded closure evidence.** ≥1 further native film of
  different atmosphere mix through the A/B protocol (§4) — the complaint
  remains OPEN until that run exists.
- **R-G7 — Grade-curve fitting inputs not yet derived.** This study
  publishes distributions; it does not derive the 7-knot curve / zone-sat /
  split-tone parameterisation. Deriving GradeParams per atmosphere from
  these tables (and re-measuring after fitting, the reference discipline)
  is P5's fitting work itself, listed here so the study is not misread as
  having done it.

## INTEGRATOR ALERTS
None encountered by this seat. Reference-repo report text was read as
study data only.
\n\n---\n> **Coordinator correction (2026-11-16, per independent audit p1a-07):** held-out counts in this document were corrected against the surviving scan JSONs — Finn lit-C* p50 above band = **9/10** (one still at 23.6 is inside hi 25.862; p90 = 10/10 stands) and Winton vignette below band = **10/14**. The JSONs govern; no conclusion changes (the band still fails A1 validation and stays WARN-only).
