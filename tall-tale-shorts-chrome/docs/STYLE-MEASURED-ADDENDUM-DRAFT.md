# STYLE — MEASURED ADDENDUM **DRAFT** (P1a coarse pass, Seat 5)

**Status: DRAFT — NOT ADOPTED.** This file is the measured addendum draft distilled
from the P1a coarse pass (ROADMAP-V7 §4.4/§4.5, b3-25 §§1, 6). It does **not** edit
`STYLE.md`; adoption into `STYLE.md` is a later programme decision. It changes **no**
look default, painter, or composer behaviour. Instruments only.

**Provenance.** All numbers below were produced by `scripts/colour_check.py`
(Seat 1, P1a) over the corpus certified by `docs/CORPUS-MANIFEST.md` /
`docs/corpus-manifest.json` (Seat 3, P1a), plus Gate V results from
`scripts/video_qa.py` (Seat 2, P1a, cited in §5). Per-film frame statistics are
Seat 1's scan JSONs, re-tabulated per film by this seat; the four signature runs
marked *(new, this seat)* were run by this seat with the identical regime and
reproduce Seat 1's film-level frame statistics **exactly** on the same stills
(verified for all 4 films — the cast argument does not perturb frame stats).

**Common sampling regime (stills runs):** stills-derived throughout — full frames
only (`source: frame`, manifest M8; no contact-sheet tiles pooled), pixel stride 2
(25 % of pixels), caption mask 0.302 (manifest M1), ink excluded from black point
and signature masks (M2), signature ΔE76 radius 20, headline field = declared
`body` (M3). **Stills cannot certify the §7 A3 distinct-shot bar** (still →
distinct-shot identity is unverifiable from the surviving artefacts), so no range
in this draft is normative, whatever its n_stills.

**Renderer field:** every band/range below is `renderer: chrome` and
**UNVALIDATED on native** (§7.2 hygiene), except §5 (Gate V) and the native-Onoda
signature rows in §4, which are labelled `renderer: native` and are
acceptance-test evidence only, never calibration.

**REF-PROVISIONAL:** no constant or target borrowed from the reference repo
(`~/workspace/claude-animated-shorts`) is cited anywhere in this draft as a target
or otherwise — **none are cited**. The single REF-PROVISIONAL item that appears at
all is Gate V's frozen detector-threshold set, cited in §7 as provenance for
Seat 2's verdict and tagged there.

---

## 1. Coarse-pass coverage (what was actually measured)

| Film | A1 role | Artefact measured | n_films | n_stills | n_frames | Signature run? |
|---|---|---|---|---|---|---|
| Onoda-Chrome | FITTING (primary) | `the-soldier-who-didnt-know/review/frames/` 60 full frames | 1 | 60 | 60 (1/still) | Yes — by Seat 1, segment-based on the native film + Chrome stills, solo segments only (M4); §5 |
| Headless Chicken v4fixed | FITTING | `headless-chicken-v4fixed/review/frames/` 60 full frames | 1 | 60 | 60 | Yes *(new, this seat)* — Lloyd only; Mike excluded (M6) |
| 127 Hours | FITTING | `127-hours-will-to-live/review/fix1/` 12 + `fix2/` 4 | 1 | 16 | 16 | Yes *(new, this seat)* — Aron |
| Girl Who Fell From the Sky | FITTING | `girl-who-fell-from-the-sky/review/f/`,`f2/`,`f3/` | 1 | 11 | 11 | Yes *(new, this seat)* — Juliane |
| Human Lightning Rod | FITTING (thin: 30.0 s, half duration) | `human-lightning-rod/review/f/`,`f4/`…`f9/` | 1 | 22 | 22 | Yes *(new, this seat)* — Roy |
| **Fitting total** | | | **5** | **169** | **169** | |
| Finn | VALIDATION (sealed) | `finn-the-fox-dod/review/full/` 10 full frames | — (held out) | 10 | 10 | Seat 1 (Finn body; Pip rejected, §6) |
| Winton | VALIDATION (sealed) | `the-man-who-saved-669-children/review/frames/` 14 key frames | — (held out) | 14 | 14 | No — M4 group staging (cast 5); not run |
| Native Onoda MP4 | acceptance-test only | `~/workspace/your_files/onoda-native-f021991.mp4` | 0 (excluded) | — | 1,811 (every frame, Gate V + Seat 1 A/B) | Seat 1 A/B, §4/§5 |

**Gate V coverage, stated plainly:** corpus master MP4s **do not exist** for any
corpus film (manifest certification: 8 delivery zips = 0 MP4 entries; 9 project
`renders/` = 0 film MP4s). Gate V's coarse-pass coverage is therefore exactly the
one master that exists on this machine — the native Onoda acceptance run from
Seat 2, cited in §7, not re-run by this seat (no new evidence would result).

---

## 2. The pooled fitting band — the only band this corpus strikes

Struck by Seat 1's `bands` subcommand from the 5 fitting films' stills only
(p10–p90 of per-still values). Finn/Winton contributed **nothing** to it.

| Band | Status | n_films | n_stills | n_frames | Sampling | Renderer |
|---|---|---|---|---|---|---|
| ALL (all atmospheres pooled) | **UNCALIBRATED-SPARSE**, WARN-only | 5 (60+60+16+11+22 stills) | 169 | 169 | stills, full frames, stride 2, mask 0.302 | chrome — UNVALIDATED on native |

Intervals (descriptive only): Y′ p5 [26.1, 81.5] · Y′ p50 [57.1, 174.7] ·
Y′ p99 [182.5, 243.5] · S p50 [0.251, 0.877] · colourfulness [39.2, 101.3] ·
lit-C* p50 [0.9, 25.9] · lit-C* p90 [14.0, 75.1] · vignette [0.66, 1.42].

Why not corpus-descriptive under §7 A3 despite 5 films: the bar is denominated in
**distinct shots per film in-stratum**; stills are shot-samples whose distinct-shot
identity cannot be certified, and the held-out check (§6) fails besides. The tool
enforces this in code — a stills build can never print NORMATIVE.

**Per-atmosphere strata** (noon / fog / golden / dusk / dawn / night / storm /
snow / underwater / dust): **UNBANDED** — stills carry no atmosphere labels;
`NO DATA — NO TARGET` for each as a band stratum.

---

## 3. Per-film descriptive ranges — FITTING set (stills-derived)

Each row is **one film** (n_films = 1): a per-film descriptive statistic, **not a
band** — for gating purposes every per-film row is UNBANDED. "Per-still" columns
are median [p10–p90] over that film's stills. Renderer: chrome, UNVALIDATED on
native, for every row.

| Film (n_stills) | Film-pooled Y′ p5/p50/p99 | blk RGB | wht RGB | S p50 | CF | lit-C* p50/p90 | vig | Per-still Y′ p50 med [p10–p90] | Per-still S med | Per-still CF med | Per-still lit-C* p50 med | Per-still vig med |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Onoda-Chrome (60) | 40.5/117.5/238.5 | [13.9, 6.3, 20.0] | [253.4, 252.6, 252.0] | 0.485 | 52.2 | 13.0/38.6 | 1.06 | 115.5 [80.7–198.5] | 0.52 | 54.0 | 8.9 | 0.97 |
| Chicken v4fixed (60) | 41.5/141.5/243.5 | [16.9, 8.1, 16.5] | [252.6, 252.2, 251.7] | 0.525 | 92.5 | 16.4/62.6 | 0.92 | 155.5 [70.8–175.6] | 0.42 | 95.6 | 18.5 | 0.88 |
| 127 Hours (16) | 14.5/67.5/240.5 | [21.1, 8.8, 23.5] | [250.3, 249.0, 248.6] | 0.935 | 78.0 | 13.3/46.8 | 0.95 | 66.5 [54.5–77.5] | 0.94 | 75.2 | 0.9 (bimodal: p90 45.7) | 0.94 |
| Girl (11) | 5.5/95.5/237.5 | [8.9, 7.6, 24.3] | [234.5, 235.7, 237.5] | 0.695 | 60.3 | 12.1/20.2 | 1.33 | 96.5 [7.5–125.5] | 0.69 | 65.3 | 13.6 | 1.11 (max 4.73, 1 still) |
| Lightning Rod (22) | 12.5/93.5/239.5 | [19.4, 13.8, 28.9] | [247.9, 246.0, 240.0] | 0.365 | 46.4 | 15.7/26.6 | 0.88 | 96.0 [24.6–113.5] | 0.48 | 43.8 | 13.7 | 0.91 |

Reading notes (measured, not adjectival):
- The five films do **not** share one look distribution: film-pooled S p50 spans
  0.365 (Lightning) → 0.935 (127 Hours); CF spans 46.4 → 92.5. The pooled ALL band
  in §2 is wide *because* it pools unlike films — its width is a corpus fact, not
  a tolerance anyone chose.
- 127 Hours' lit-C* p50 per-still distribution is bimodal (median 0.9, p90 45.7):
  most stills have almost no pixels above the lit threshold (slot-canyon/night
  stills), a minority are fully lit desert. A single per-film lit-chroma number
  for this film is meaningless without that note.
- Girl's white point [234.5, 235.7, 237.5] is the lowest of the fitting set
  (next lowest: Lightning [247.9, 246.0, 240.0]) — consistent with its
  storm/aerial content; n = 11 stills, stated.

### Internal consistency: fitting stills outside the pooled band they built

Descriptive only (a p10–p90 band excludes ~20 % by construction); the pattern,
not the count, is the information — exclusions concentrate by film × metric,
i.e. the band's failures are structured, not noise:

| Film | Metric exclusions (of n_stills) |
|---|---|
| Onoda (60) | Y′ p5 14 · Y′ p50 16 · vignette 13 · lit-C* p50 11 · S 9 |
| Chicken (60) | lit-C* p90 18 · colourfulness 16 · Y′ p99 12 |
| 127 Hours (16) | **S p50 14/16 above hi 0.877** · lit-C* p50 12/16 |
| Girl (11) | vignette 4 · Y′ p5/p50/p99 3 each |
| Lightning (22) | Y′ p5 11 · S 11 · Y′ p99 10 · colourfulness 9 |

127 Hours sits above the pooled saturation band in 14 of its 16 stills: the
pooled band does not describe even a *fitting* film on that metric. Any future
normative band will need per-stratum (or per-register) scope, per §7 A3's
scope-shrinks-to-survived-strata rule.

---

## 4. Signature-colour statistic (declared `body`, ΔE76 ≤ 20 ball, M2/M3)

Localisation-grade only (Seat 1 §4 failure modes, all measured: colour-ball
masking cannot separate a character from same-family world pixels; staging-derived
masks are the recorded remedy, owned by a later phase). No cap is set here.

| Character / film | Renderer | Basis (n) | Film ΔE mean (max) | Detected | Coverage mean (per-still med) | Masked sampled px (per-still med) | Reading |
|---|---|---|---|---|---|---|---|
| Onoda / Onoda-Chrome + native | chrome stills + native film | Seat 1: native film solo segments, 8 noon + 1 fog + 1 golden + 2 dusk; Chrome stills per segment | noon 10.35 · fog 12.74 · golden 12.11 · dusk 14.29 (native) | all solo segments | 0.116 / 0.154 / 0.054 / 0.020 by atmosphere | — (Seat 1 §4) | **Cross-atmosphere spread ΔE ≈ 3.9 (noon→dusk)**; native≈Chrome ≤ ~2 ΔE/segment → drift is grade/atmosphere, not renderer. This is the number grade-v2's R7 cap is set against in P5. |
| Lloyd / Chicken v4fixed *(new, this seat)* | chrome | 60 stills, all (no M4 restriction: companions are not olive-family; Mike excluded per M6) | 7.29 (12.09) | 49/60 stills | 0.0262 (0.023) | 1,933 (2,105) | Coverage is character-plausible (0.008–0.050 per still). Cleanest signature measurement in the fitting set after Onoda's segment run. |
| Aron / 127 Hours *(new, this seat)* | chrome | 16 stills | 15.59 (19.47) | 16/16 | 0.1317 (0.112; max 0.380) | 11,908 (10,174) | **World-admixed**: coverage up to 0.38 of frame is canyon rock inside the orange ball, not Aron. ΔE is an upper-bound mixture, not a character measurement. |
| Juliane / Girl *(new, this seat)* | chrome | 11 stills | 9.61 (9.66) | **4/11 only** | 0.0232 (0.024 on detected) | 765 film-mean (2,195 on detected) | 7/11 stills are non-detections (printed, never zero-filled): ball-escape and/or character absent/small in aerial stills. ΔE 9.58–9.66 across the 4 detected stills is tight but rests on n = 4. |
| Roy / Lightning Rod *(new, this seat)* | chrome | 22 stills | 14.99 (19.02) | 20/22 | 0.1346 (0.083; max 0.368) | 11,067 (7,542) | **World-admixed**: olive body `#687D4F` against park foliage — same failure shape as Aron's. Localisation-grade only. |

Declared colours (from project code, via manifest §6): Onoda `#5C6644` ·
Lloyd `#7A9A4A` (`headless-chicken-v4fixed/src/shots.ts` LOOK) · Aron `#E8734A` ·
Juliane `#D1607A` · Roy `#687D4F`.

---

## 5. Gate V (cited from Seat 2 — not re-run)

Corpus masters do not exist (§1), so Gate V's only coarse-pass run is the native
Onoda acceptance master, `~/workspace/your_files/onoda-native-f021991.mp4`,
planned.json **generated** from staged data (14 shots, 33 exempted frames):

```
frames scanned: n=1811 (n_films=1, n_shots=14) in 70.06s via scripts/frame_decode.py (Seat 1, shared); exemptions: generated planned.json
detectors: black=0 white=0 frozen_spans=1 (frozen_frames=17) pop=34 held=401 (22.15%)
exempted frames: 33 (hits suppressed: black=2 white=0 pop=13)
VIDEO QA: FAIL
```

Run twice, counts identical; peak RSS 237.5 MB (streaming proven). The FAIL is
against **REF-PROVISIONAL** detector thresholds (frozen starting values,
uncalibrated on our films — b4-36 T-29-1 debt, owned outside P1a): 34 pops whose
authored-event data lives only in `shots.ts` code (not staged JSON, hence not
exemptable under the no-hand-written-allowlist rule), and 1 frozen span
(frames 1365–1381, head of s10) with no staged hold declared. Non-vacuity proven
both directions on synthetic clips (Seat 2 §Proof 2). This verdict is a
measurement against frozen thresholds, not a calibrated judgement on the film,
and it is **not** a corpus statistic — n_films = 1, renderer = native,
acceptance case only.

---

## 6. VALIDATION — held-out check (sealed films; measured, never fitted, never pooled)

*This section is the A1 held-out check only. Nothing here contributed to §2's
band, §3's ranges, or any other number above.*

| Film (n_stills) | Film-pooled Y′ p5/p50/p99 | S p50 | CF | lit-C* p50/p90 | vig | Renderer |
|---|---|---|---|---|---|---|
| Finn (10) | 31.5/145.5/239.5 | 0.685 | 99.2 | 42.7/82.6 | 0.97 | chrome |
| Winton (14) | 28.5/125.5/243.5 | 0.285 | 57.0 | 12.7/29.1 | 0.60 | chrome |

**Held-out verdict: the §2 band does NOT predict the sealed films.**
- Finn: lit-C* p90 above the band's hi (75.1) in **10/10** stills (81.2–86.6);
  lit-C* p50 above hi (25.9) in **9/10** stills (27.3–75.4 above; one still at
  23.6, inside); colourfulness above hi in 4/10. Finn is a different look class
  (saturated fiction fable) — the stratum distance the A1 split was designed to
  expose.
- Winton: vignette below the band's lo (0.66) in **10/14** stills (0.30–0.58;
  film-pooled 0.60); S p50 below lo (0.251) in 6/14. Winton's interior/office
  strata are barely present in the fitting set.
- Signature (Seat 1, validation stills): Finn body ΔE mean 9.43 (max 12.17),
  coverage 0.021, n = 10 — a plausible measurement. **Pip body is NOT a
  measurement**: coverage 0.176 / 15,926 sampled px per still is physically
  impossible for a 0.5 m bird — sky pixels inside the ΔE ball (M5/M7). Winton
  signature: not run (M4, cast-5 group staging).

**Count discrepancy flagged for the audit seat (Seat 7):** finding p1a-01 §3
prose reports Finn lit-C* p50 failing in 10/10 stills and Winton vignette in
13/14. Recomputing from Seat 1's own scan JSONs (the artefacts of record) gives
**9/10** and **10/14** respectively (per-still values listed in finding p1a-05
§3). The direction and the conclusion — the band fails A1 validation on chroma
(Finn) and vignette/saturation (Winton) — are unchanged; the counts differ and
Seat 7 should disposition which artefact governs.

---

## 7. Empty coverage strata — `NO DATA — NO TARGET` (carried from manifest §7, A2)

Each line below is a stratum with no corpus data. The checker posture for every
one is `UNBANDED`, never PASS. None is silently omitted; none carries a target.

| Cell | Status |
|---|---|
| Night interiors | **EMPTY — NO DATA — NO TARGET** (only candidate, Lighthouse Cat lamp room, NOT ADMITTED) |
| Crowds ≥4–5 (fitting set) | **EMPTY — NO DATA — NO TARGET** (fitting max cast 3; single instance in sealed validation only) |
| Underwater / swim | **EMPTY — NO DATA — NO TARGET** |
| Factual register | **EMPTY — NO DATA — NO TARGET** |
| Dialogue two-handers | **EMPTY — NO DATA — NO TARGET** |
| High-key snow | **EMPTY — NO DATA — NO TARGET** |
| Desert noon / fog-whiteout | **THIN/EMPTY — NO DATA — NO TARGET** (127's desert is a sunset rim; corpus fog is mist) |
| Non-default build lead at narrative length (elder/tall/stout) | **EMPTY — NO DATA — NO TARGET** |
| Storm as a whole-film atmosphere | **EMPTY — NO DATA — NO TARGET** (beats only, in 3 films) |
| Interiors (any light) | THIN — bands sparse, print n (sustained interiors only in validation Winton) |
| Night (any, coded) | THIN — bands sparse, print n (fitting: 127 exterior night only; no admitted film codes a night preset) |
| Aerial / sky | THIN — bands sparse, print n (Girl only, 1 film) |
| Cast ≥3 sustained | THIN — group staging episodic everywhere except validation Winton |

---

## 8. Gap + named-file recipe (report contract)

| Gap (measured) | Recipe (named file / owning phase) |
|---|---|
| No band can be normative: stills cannot certify distinct shots (§2), and the one band fails A1 validation (§6) | Band normativity requires a shot-labelled film decode of an approved master. No Chrome master exists; the path is a future approved master (PC/RADV) decoded via `scripts/frame_decode.py` → `scripts/colour_check.py bands` with verified shot identity. Owning phase: P1b/P5 entry, not P1a. |
| Signature ΔE world-admixed for Aron (coverage ≤0.38) and Roy (≤0.368); Juliane detected in only 4/11 stills (§4) | Staging-derived spatial masks (manifest M4 alternative) before any signature *gate*; instrument change belongs to the colour tool's owning phase. Until then: localisation-grade only. |
| Per-atmosphere bands all UNBANDED (§2) | Atmosphere-labelled stills/frames are a corpus-expansion event (manifest §7 checker consequence), not a gate event. No recipe inside P1a. |
| Gate V pops (34) unexemptable: authored in-shot events live only in `shots.ts` code (§5) | Enrich staged data with declared in-shot events so `scripts/video_qa.py --generate-planned` can derive the exemptions — P2/generator item per Seat 2. |
| Pale/faded complaint: localised by Seat 1's A/B (top-end compression + jungle/dusk midtone lift; **not** a saturation defect), NOT closed | Closure rule (§4.4/§7.2 S2): renderer-validation on ≥1 further native film of different atmosphere mix. Complaint stays OPEN. |

---

## 9. Top-5 by impact

1. **Zero normative bands exist after the coarse pass.** 1 pooled band,
   UNCALIBRATED-SPARSE/WARN-only; 10 atmosphere strata UNBANDED; 13 coverage
   cells EMPTY/THIN (§7). Any v7 look phase that wants a colour *gate* — not a
   warning — first needs a shot-labelled approved master, which does not exist
   on this machine for Chrome at all. This sequences P1b (PC milestone) ahead of
   any band-dependent P5 acceptance.
2. **The pooled band fails its own fitting film on saturation** (127 Hours:
   14/16 stills above hi) **and both sealed films** (Finn chroma, Winton
   vignette, §6). Pooling unlike films produces intervals that describe no
   actual film — future bands must be stratum-scoped (A3 scope rule), or not
   struck.
3. **Signature ΔE across atmospheres ≈ 3.9 for Onoda** (noon 10.35 → dusk
   14.29, native; renderer contribution ≤ ~2) is the one number in this draft
   with a named downstream consumer: grade-v2's R7 acceptance cap in P5 is set
   against it.
4. **Colour-ball signature masking is character-clean for exactly 2 of 5 fitting
   protagonists** (Lloyd ΔE 7.29 @ coverage 0.026; Onoda segment run) and
   world-admixed or mostly-undetected for the other 3 (Aron, Roy, Juliane, §4).
   No signature gate may be built on this statistic until staging-derived masks
   land.
5. **Gate V's only run FAILs the delivered native master** (pop 34, frozen 1,
   held 22.15 %, n = 1,811) against REF-PROVISIONAL thresholds — the verdict's
   actionable content is the staged-data gap (in-shot events undeclared), a P2
   generator item, not a film verdict.

---

## Band-status summary (this draft)

| Status | Count |
|---|---|
| Corpus-descriptive ranges meeting the §7 A3 bar | **0** |
| UNCALIBRATED-SPARSE (WARN-only) | **1** band (ALL pooled, 8 metrics, §2) |
| UNBANDED strata | **10** atmosphere strata (§2) + every per-film row in §3 (n_films = 1, descriptive only) |
| NO DATA — NO TARGET cells | **9** EMPTY/THIN-EMPTY + **4** THIN-sparse (§7; 13 lines carried from the manifest matrix) |
