# STUDY — CHARACTERS (measured-quality programme, §4.5)

**Status: ENTRY DOCUMENT — dated 2026-11-16 (Phase P3, Seat 10).**
This is the characters study due at P3 entry (roadmap §4.5 ordering note;
b4-38 C-05 deferred the *fitted* characters programme to v7.1 — in v7.0
painter refinements are accepted by the **castsheet gate**, and this study
is the measured record that gate judges against). It INFORMS: it changes
no painter, no default, no code.
**Consumers:** (1) the **castsheet gate in v7.0** — P3 Seats 2 (head
contour + ink ring), 3 (builds as RigDef ratio sets) and 5 (wing/Pip)
accept refinements against §§3–6 below; (2) **P3's character seats**
generally (Seats 1, 4, 6, 11 read the head/face tables); (3) the v7.1
fitted characters study, which inherits the remainders in §9.
**Instruments:** P1a instruments as they exist — `scripts/colour_check.py`
(signature-colour Δ, §6), `scripts/frame_decode.py` (not needed: no Chrome
master survives, §1), `scripts/video_qa.py` (Gate V; no master to scan —
not applicable to a stills corpus, stated not skipped silently), plus the
study script preserved with this document,
`docs/studies/characters_measure_v01.py` (head detection + contour +
thumbnail protocol, §2; scripts-or-prose rule, b3-25 §3).
**Authority for scope:** b3-25 §2.4 (characters study quantities) +
roadmap §4.5 + BOARD-P3 Seat 10 brief.

---

## 1. Corpus, roles and sampling (binding on every table)

Corpus = the P1a manifest (`docs/CORPUS-MANIFEST.md`, Seat P1a-03).
**The corpus is a STILLS corpus: no Chrome master MP4 survives for any
film**, so every quantity below is measured on review stills, never on a
film decode.

- **FITTING set (5 films, renderer = chrome):** Onoda-Chrome (primary),
  Headless Chicken v4fixed, 127 Hours, Girl Who Fell From the Sky,
  Human Lightning Rod. Stills scanned by this study: **n_stills = 169**
  (Onoda 60 @ 1 still/s, Chicken 60 @ 1 still/s, 127 Hours 16,
  Girl 11, Lightning Rod 22 — the same still sets P1a Seat 1 scanned).
- **VALIDATION set — sealed, held out, never fitted (2 films):** Finn
  (10 stills), Nicholas Winton (14 stills). Their numbers appear ONLY in
  §8, labelled held-out, reported separately, never pooled.
- **Acceptance case only:** Native Onoda — not re-measured here; its
  signature evidence is P1a Seat 1's (§6, cited).
- **Declared-data census (§3, §4):** cast/LOOK tables read from each
  project's own `src/shots.*` (all 7 CORE films) + the shipped registry
  `template/src/core/characters.ts` / `rig.ts` in the work tree. This is
  code-declared data, counted, not pixel-measured; each table says so.
- **Honest-n rule (A3):** stills are shot-*samples*; distinct-shot
  identity cannot be certified (only Onoda's stills map to known
  segments). Every n carries n_films and n_stills/n_heads. **No number
  in this study meets the A3 credibility bar for a normative band**
  (≥3 films × ≥5 distinct shots per film in-stratum, with held-out
  validation): the head tables rest on 3 films with verified detections,
  and §8's held-out check is partial. Everything below therefore prints
  as **descriptive / UNCALIBRATED**, exactly as P1a's bands did. Zero
  normative bands exist in this study.

## 2. Head-detection protocol v0.1 (new in this study; declared limits)

The P1a instruments contain no head/face statistic, so this study defines
one, in the open, at v0.1 fidelity:

1. Ink mask: RGB distance to ink `#1F1C33` ≤ 38; caption zone (bottom
   30.2%, manifest M1) cleared.
2. `binary_fill_holes(ink)`: the head is a closed ink ellipse in this
   painter, so its interior is a hole of the ink mask. Candidate =
   hole component with bbox W,H ∈ 50–600 px, W/H ∈ 0.80–1.25,
   fill (area/bbox) ≥ 0.60.
3. **Face-verification gate:** a candidate counts as a *verified head*
   only if its face zone (bbox x 18–82%, y 30–78%) contains 2+ ink
   components of ≥3 px with ink fraction 0.005–0.20 — eyes/brows/mouth
   are ink inside the disc; round world objects (boulders, wheels,
   plates) carry no such interior ink. Unverified candidates are
   counted and discarded, never silently pooled.
4. Per verified head: W, H, W/H, fill, head width as % of frame width;
   superellipse exponent fit per half (crown = top half, jaw = bottom
   half) from row-chord widths at |dy| ∈ {0.25, 0.50, 0.75}, least
   squares over n ∈ 1.2–6.0 (n = 2 is an exact ellipse); facing
   asymmetry = (right−left)/(right+left) mean chord halves, middle band.
5. Thumbnail protocol: whole frame downscaled (PIL LANCZOS) to widths
   270 / 180 / 108 px; the verified head's face zone is re-cropped at
   the scaled bbox; dark components (luma < 100, ≥2 px) counted there
   vs the full-resolution face-component count on the same head.

**Detection yield is itself a measured result** (fitting set):

| Film | n_stills | Candidates | Verified heads | Stills with ≥1 verified |
|---|---|---|---|---|
| Onoda | 60 | 35 | 33 | 24 |
| Chicken v4fixed | 60 | 12 | 11 | 5 |
| 127 Hours | 16 | 39 | 12 | 7 |
| Girl | 11 | 0 | 0 | 0 |
| Lightning Rod | 22 | 5 | 0 | 0 |
| **Fitting total** | **169** | **91** | **56** | **36** |

Reading, as numbers: the detector's precision problem is visible in
127 Hours (39 candidates → 12 verified; canyon boulders are ink-ringed
round holes) and its recall problem in Girl (0/11 — Juliane's stills are
predominantly wide/aerial/fall shots; any head present is below the
50 px gate or not ink-closed under her flower hat + hair) and Lightning
Rod (5 candidates, 0 verified — the candidates are round world objects;
Roy's heads in the surviving stills are mostly < 50 px or in
three-quarter staging the hole test misses). **All head tables below
rest on n_films = 3 (Onoda, Chicken, 127 Hours), n_heads = 56.** That
is the headline limitation of this study, printed here, not footnoted.

## 3. Declared cast census — identity descriptors as data (b3-25 §2.4)

Named characters declared in the 7 CORE films' cast tables (counted
from code, §1): **n = 28 named cast entries — 27 Toon characters +
Mike the chicken** (canvas cut-out, manifest M6: excluded from every
Toon statistic below, counted here so the census is complete).

| Film (role) | Named Toon cast | Body colours (declared) | Hats used | Kid-flag |
|---|---|---|---|---|
| Onoda (FIT) | 5 | #5C6644 #68744E #59613F #C96A42 #4A4560 | cap, bowler | 0 |
| Chicken v4fixed (FIT) | 5 (+Mike, non-Toon) | #7A9A4A #C96F8E #DDE3E8 #8FB8C9 #B5372E | cap, bun, boater, none | 0 |
| 127 Hours (FIT) | 3 | #E8734A #F2C230 #4FB3A9 | cap | 0 |
| Girl (FIT) | 3 | #D1607A #8A6A42 #4E7A8A | flower, boater, beanie | 0 |
| Lightning Rod (FIT) | 3 | #687D4F #B5553C #4E7A8A | boater, cap, beanie | 0 |
| Finn (VAL) | 2 | #DE7A35 #7FB6D9 | none (ears/wing appendages) | 1 (Pip) |
| Winton (VAL) | 6 | #3E5FA8 #8A4A5E #5A5148 #C9603F #4C7A9E #6A5A7A | bowler, bun, cap, bow | 2 (kid1, kid2) |

Descriptor diversity across the corpus cast (n = 27 Toon characters):
**27/27 distinct body hexes** (no two named characters in the corpus
share a body colour); hat kinds used = **7 of the 11** shipped HatKind
values (cap, bowler, boater, beanie, bun, flower, bow; unused in the
corpus: visor, tophat, mailcap, and `none` worn by 3); neck kinds used
= 4 of 5 (scarf, tie, collar, bowtie); patterns used = 6 of 7 (plain,
vest, check, stripes, overalls, apron; unused: stamps); extras used =
glasses ×2, mustache ×2, pencil ×1.

**Within-film body-colour separation** (ΔE76 between declared body
hexes, all pairs per film; computed from the table above):

| Film | n_char | n_pairs | Min pair ΔE (pair) | Median pair ΔE |
|---|---|---|---|---|
| Onoda | 5 | 10 | **2.1 (onoda ↔ compB)** | 43.3 |
| Chicken | 5 | 10 | 21.8 (sciA ↔ sciB) | 56.3 |
| 127 Hours | 3 | 3 | 52.3 | 86.1 |
| Girl | 3 | 3 | 44.6 | 45.1 |
| Lightning Rod | 3 | 3 | 36.5 | 54.4 |
| Finn (VAL) | 2 | 1 | 88.0 | 88.0 |
| Winton (VAL) | 6 | 15 | 22.0 (kid2 ↔ grete) | 41.2 |
| **All films** | **27** | **45** | **2.1** | **50.9** |

The corpus's identity system is, by this measure, colour-separated
everywhere except exactly where the manifest already flagged it:
Onoda's olive trio (min pair ΔE 2.1, inside one signature ΔE ball of
radius 20 — the measured reason for manifest rule M4's solo-shot
restriction). No other film's closest pair is below ΔE 21.8.

## 4. Build / proportion distribution (b3-25 §2.4; consumer: Seat 3)

### 4a. The shipped registry, as data (`characters.ts`, work tree)

| Def | heightM | kid | Rig | Appendages |
|---|---|---|---|---|
| `adult` (Generic Adult) | 1.75 | — | DEFAULT_RIG | none |
| `kid` (Generic Kid) | 1.35 | true | DEFAULT_RIG | none |
| `finn_fox` | (absent → painter default 1.75) | — | FINN_RIG = DEFAULT proportions | ears (52 u), tail (3 × 50 u) |
| `pip_bird` | 0.5 | true | BIRD_RIG = DEFAULT proportions | wing (2 × 58 u) |

The registry holds **4 defs, 1 proportion set**: FINN_RIG and BIRD_RIG
both copy `DEFAULT_RIG.proportions` verbatim (`rigFromDefault`) — at
P3 entry, *no shipped def carries a distinct segment-ratio set*; build
variety in the shipped system is heightM × the kid flag only. That is
the measured baseline Seat 3's RigDef ratio sets start from.

### 4b. DEFAULT_RIG proportions in head-heights (computed from `rig.ts`)

Stage units; head H = 2 × 138 × 0.97 = 267.7 u; standing figure =
feet line 1000 − head top (178 − 133.9) = 955.9 u.

| Quantity | Stage units | Head-heights |
|---|---|---|
| Figure height (adult, standing) | 955.9 | **3.57 HH** |
| Head height | 267.7 | 1.00 HH |
| Torso (body box 330→600) | 270 | 1.01 HH |
| Leg span (hip 574 → feet 1000) | 426 | 1.59 HH |
| Arm (upper 118 + fore 112) | 230 | 0.86 HH |
| Kid figure (kidDrop 190; leg span 239.8 per `toon.ts`) | ≈767.7 | **≈2.87 HH** |
| Kid leg span | 239.8 | 0.90 HH |

The kid build is therefore not a scaled adult: at 1.35 m (0.77× the
adult heightM) its head stays 138 u radius while its leg span falls
to 0.56× the adult's — head share of figure height rises from
28.0% (adult) to 34.9% (kid). Pip (0.5 m, kid proportions) inherits
the kid ratios at 0.29× adult heightM — proportions are figure-local,
only the plane scale changes (`characters.ts` BIRD_RIG comment,
verified in the code read).

### 4c. Build distribution across the shipped corpus cast (declared)

Of the 27 named Toon characters (§3): **adult-default height (no
height passed → 1.75 m) = 24; kid height 1.35 m = 2 (Winton kid1/kid2,
both also kid-flagged); 0.5 m = 1 (Pip, kid-flagged)**. Kid-flagged
looks = 3/27. Non-Toon Mike is staged at 0.58 m. **Elder / tall /
stout leads at narrative length: 0** — the fitting set's leads are
all adult-default, exactly the manifest §7 EMPTY cell ("non-default
build lead at narrative length — EMPTY — NO DATA — NO TARGET"),
re-confirmed here by census rather than by the coverage matrix.
Any proportion band the castsheet gate applies to a non-default-build
*lead* is therefore uncalibrated by this corpus, and §4b's kid row
(n = 1 build, code-derived, never pixel-verified at narrative length)
is the only kid evidence that exists.

## 5. Head geometry — measured on verified heads (b3-25 §2.4)

Fitting set, verified heads only (§2 protocol; renderer = chrome;
stills as §1). H/W is the reciprocal of W/H; the painter's coded value
is H/W = 0.97 exactly (`toon.ts:838`, ellipse `rp × rp·0.97`).

| Film | n_heads | W px med (IQR) | W/H med (IQR) | H/W med | Fill med |
|---|---|---|---|---|---|
| Onoda | 33 | 171 (137–196) | 0.96 (0.94–1.18) | 1.04 | 0.76 |
| Chicken | 11 | 81 (65–135) | 0.94 (0.86–1.00) | 1.06 | 0.66 |
| 127 Hours | 12 | 223 (55–267) | 0.89 (0.84–0.94) | 1.12 | 0.77 |
| **Pooled fitting** | **56** | **162 (114–197)** | **0.95 (0.94–1.04)** | **1.05** | **0.76** |

Measured structure, stated as numbers:
- **Pooled H/W median 1.05 vs the coded 0.97** — delivered heads
  measure ≈8% taller relative to width than the ellipse constant.
  The bias is film-dependent (127 Hours 1.12, Onoda 1.04, Chicken
  1.06) and the protocol measures the *ink-hole* (interior + ring),
  which perspective (camPitch head scaling, `toon.ts`), squash and
  JPEG erosion all move; this study records the gap and does **not**
  adjudicate it — it is precisely the quantity Seat 2's contour work
  must re-measure on castsheet-controlled stills before any exponent
  or ratio is treated as a painter target (remainder R-C2).
- **Fill median 0.76 vs the ellipse's π/4 = 0.785**: the hole test
  recovers 97% of the ideal ellipse fill — the detector is measuring
  the disc, not an artefact of similar shape. Chicken's 0.66 is the
  outlier (smaller heads, W med 81 px: ring thickness eats the hole).
- **Superellipse exponents** (per-half chord fits, §2 step 4; n = 2 is
  a true ellipse; the fit saturates at the 6.0 search cap and those
  heads are inside the ranges):

| Stratum | n_heads | Crown n med (IQR) | Jaw n med (IQR) |
|---|---|---|---|
| Onoda | 33 | 2.45 (2.20–2.75) | 2.05 (1.80–2.10) |
| Chicken | 11 | 2.05 (2.05–2.23) | 1.95 (1.90–2.08) |
| 127 Hours | 12 | 2.90 (2.64–3.13) | 2.08 (1.95–2.10) |
| **Pooled fitting** | **56** | **2.45 (2.18–2.85)** | **2.05 (1.89–2.10)** |

  The jaw half is ellipse-consistent (median 2.05, tight IQR) in all
  three films. The crown half measures consistently *above* 2
  (fuller/flatter crown than an ellipse) — but the crown is exactly
  where hats sit and where the head's own shading arc and hat brims
  erode the ink hole, so this study reports crown n as a
  **descriptive, confounded** statistic: it must not be read as the
  painter's crown exponent (the painter has none — it draws an
  ellipse). Its consumer value is as the *baseline a contoured head
  will be diffed against* by Seat 2, with the confound named.
- **Facing asymmetry:** pooled median **0.00 (IQR −0.01…+0.01,
  range −0.11…+0.02, n = 56)** — at stills sampling the delivered
  head is left/right symmetric to within 1% of chord width; no
  measurable facing bulge exists in the shipped painter (consistent
  with the code: features shift by `headTurn`, the outline does not).
- **Head scale on screen:** verified-head width as % of frame width,
  pooled fitting: **median 15.0% (IQR 10.6–18.3%, range 5.0–41.0%,
  n = 56)**. Per film: Onoda 15.8%, Chicken 7.5%, 127 Hours 20.7%
  (bimodal — its verified set mixes wide canyon shots at ≈5% with
  slot-canyon close-ups at ≈25–41%; the median is a mixture, stated).

## 6. Signature-colour stability (P1a Δ instrument; consumer: R7 cap)

Method: `colour_check.py` signature statistic exactly as P1a Seat 1
defined it (ΔE76 ≤ 20 ball around the declared `body` hex, ink
excluded, caption mask 0.302, pixel stride 2; masked mean's ΔE from
authored). Failure modes are P1a-01 §4's, all observed again here:
world-pixel admixture inflates coverage where the world shares the
character's colour family; lit/shaded pixels average into one mean;
a character graded outside the ball vanishes instead of reporting a
large ΔE. **Differences and detection counts are the defensible
reading; absolute ΔE carries unknown admixture.**

### 6a. Per-atmosphere — Onoda (the only atmosphere-coded fitting film)

From P1a-01 §4 (cited, not re-run; native film n = 1,811 frames for
the native column, Chrome stills n = 60; solo segments only, M4):

| Atmosphere | Segments | Onoda body ΔE (native) | ΔE (Chrome stills) | Coverage (native) |
|---|---|---|---|---|
| noon | 8 | 10.35 | ≈10.9 | 0.116 |
| fog | 1 | 12.74 | 13.03 | 0.154 |
| golden | 1 | 12.11 | 12.79 | 0.054 |
| dusk | 2 | 14.29 | ≈14.3 | 0.020 |

**Cross-atmosphere spread for one named character: ΔE ≈ 3.9
(noon → dusk)**, renderer agreement ≤ ~2 ΔE per segment — the drift
is an atmosphere/grade property shared by both renderers. This
remains the only per-atmosphere signature measurement the corpus
supports (the JS-era films carry no coded atmospheres; their sets
are descriptive, manifest §2.3–2.5) and it is the number P5's R7
signature-Δ cap will be set against. No cap is set here.

### 6b. Within-film stability — the other fitting protagonists (new)

Run by this seat with the P1a instrument on the §1 stills (renderer
= chrome; per-still ΔE over detected stills; atmospheres pooled —
JS-era films have no coded strata to split by):

| Character (film) | Authored body | n_stills | Detected | ΔE per-still med (IQR) | ΔE range | Coverage med (max) | Masked px/still |
|---|---|---|---|---|---|---|---|
| Lloyd (Chicken) | #7A9A4A | 60 | 49/60 | 7.09 (6.19–8.20) | 4.03–12.09 | 0.023 (0.050) | ≈1,933 |
| Aron (127 Hours) | #E8734A | 16 | 16/16 | 16.51 (14.07–17.87) | 8.27–19.47 | **0.113 (0.380)** | ≈11,908 |
| Juliane (Girl) | #D1607A | 11 | **4/11** | 9.60 (9.59–9.62) | 9.58–9.66 | 0.024 (0.026) | ≈765 |
| Roy (Lightning Rod) | #687D4F | 22 | 20/22 | 16.94 (11.00–17.73) | 8.61–19.02 | **0.083 (0.369)** | ≈11,067 |

Reading, as numbers:
- **Lloyd is the cleanest signature in the fitting set**: ΔE med 7.09,
  coverage 0.023 (a uniform's plausible screen share), detected in
  49/60 stills. His within-film per-still ΔE spread (max−min) is 8.06
  — *larger* than Onoda's cross-atmosphere 3.9, on pooled atmospheres;
  a per-character R7 cap struck from Onoda alone would not describe
  Lloyd's film.
- **Aron and Roy print ΔE med ≈16.5–16.9 with coverage 0.08–0.38** —
  coverage that high is not a costume (Aron's ball catches the
  canyon's orange walls, Roy's the park's olive foliage; both films'
  worlds are built from their protagonist's colour family). Their
  ΔE values are **admixture-dominated and are reported as
  localisation-grade only**; the honest stability statement for Aron
  and Roy is "not separable from their worlds by this instrument"
  (the staging-mask remainder, R-C4, already filed as STUDY-GRADE
  R-G5).
- **Juliane is SPARSE**: detected in only 4/11 stills (her stills are
  wide/aerial — §2's recall limit in signature form), masked ≈765
  px/still. The 4 detected stills agree tightly (ΔE 9.58–9.66), but
  n = 4 stills from 1 film is a description of those stills, not a
  stability measurement.
- Detection itself is atmosphere/scale-sensitive: 49/60, 16/16,
  4/11, 20/22 across four protagonists in the same instrument —
  any future signature *gate* inherits this variance; the castsheet
  gate (controlled staging, known scale) is the right venue, not
  film stills.

## 7. Face / head readability at thumbnail scale

Protocol §2 step 5 (fitting set; largest verified head per still;
n_stills = 36: Onoda 24, Chicken 5, 127 Hours 7). Full-resolution
face zone carries **median 4 ink components** (IQR 3–5, n = 36) at
ink fraction median 0.04 — the brow/eye/mouth set, as counted, not
asserted.

| Frame width | Head W px med (IQR) | Face-zone dark components med (IQR) | Component survival vs full-res (per-film medians) |
|---|---|---|---|
| 1080 (full) | 162 (114–197) | 4 (3–5) [ink components] | 1.00 (definition) |
| 270 | 46 (39–55) | 5 (3–5) | — (anti-aliasing splits/merges; counts not comparable 1:1) |
| 180 | 30 (26–36) | 5 (2–5) | — |
| 108 | 18 (16–22) | **1 (1–2)** | **Onoda 0.25 · Chicken 0.20 · 127 Hours 1.00** |

Reading, as numbers: at the 270 px-wide scale (a phone feed tile),
the median verified head is 46 px wide and its face zone still
resolves ≈5 dark components — the feature *set* survives. At
108 px wide (small shelf/thumbnail), the median head is 18 px wide
and the component count collapses to a median of 1: **the face
stops resolving into features at somewhere between 180 and 108 px
frame width for the median corpus head** (30 → 18 px head width).
127 Hours' survival of 1.00 at 108 px is a scale effect, not a
painter effect: its face subset is close-ups (head W med 264 px
full-res in that subset). Per-film medians are printed in the table
precisely so this is not read as a per-film quality ranking.
No readability *threshold* is set here: n = 36 stills, 3 films,
mixture of shot scales — descriptive / UNCALIBRATED.

## 8. VALIDATION — held-out checks only (sealed; NOT fitted)

Renderer = chrome, sampling as §1, reported separately per A1.
These films contributed nothing to any table above.

| Quantity | Finn (n_stills = 10) | Winton (n_stills = 14) |
|---|---|---|
| Verified heads (§2 protocol) | **0** | 5 (from 13 candidates; face subset n = 2 stills) |
| Head W/H med (verified) | NO DATA | 1.21 (n = 5 — outside the fitting IQR's centre; group-shot scale + bowler/bun occlusion suspected, n too small to adjudicate) |
| Signature ΔE (body) | Finn 9.43 med (P1a-01 §4; coverage 0.021, ≈1,900 px/still) | Winton 11.81 per-still med (IQR 11.17–12.93, detected 12/14, **coverage 0.0028, ≈214 px/still — SPARSE, M5**) |
| Pip signature | **NOT REPORTED as a character measurement** (P1a-01: coverage 0.176 is sky pixels inside the ball, M5/M7) | — |

Held-out reading: the §2 detector **fails outright on Finn** (0
candidates — the fox head's ear appendages break the closed-ellipse
hole the protocol keys on, and Pip at 0.5 m sits below the 50 px
gate at Finn's shot scales). The fitting-set head statistics
therefore **do not transfer to the corpus's only appendage cast** —
recorded as a failed held-out transfer of the *protocol*, which is
the A1 mechanism working as designed. Winton's sparse signature
(214 px/still) confirms M5's floor matters at group-shot scales.
Neither film re-opens any fitting table; both feed remainder R-C3.

## 9. REF-PROVISIONAL citations (never targets)

The reference repo's character numbers (head H/W ≈ 0.94 on its own
96-frame/38-fit sample, build medians 3.5 HH adult / 2.7–3.0 HH kid,
blink gaps 0.5–2.3 s, ink thick/thin ratio ≈2.9–3.5 — b1-02) are
**REF-PROVISIONAL** under roadmap §7.2: evidence a value was measured
on another channel's corpus, never a target for ours. Two of ours
land near theirs by independent measurement (adult figure 3.57 HH
vs their 3.5 HH fit; kid ≈2.87 HH vs their 2.7–3.0 HH range) —
recorded as agreement of measurements, not as adoption. No
reference number is used as a target, band, or acceptance value
anywhere in this study.

## 10. What could NOT be measured — itemised remainders

This study is an entry document, NOT a completion. Every b3-25
§2.4 quantity is either measured above or listed here with its
owner:

- **R-C1 — Walk bob % (b3-25 §2.4): NOT MEASURED.** Bob is a
  per-frame time-series quantity (gait cycle ≈0.5 s); the corpus is
  stills at 1 still/s in the two films that have 60-still sets, and
  no Chrome master survives to decode. Aliased by construction.
  **Owner: the v7.1 motion study** (which owns gait/bob fitting;
  needs a PC master or castsheet-motion renders).
- **R-C2 — Head contour at acceptance fidelity: PARTIAL.** §5's
  exponents/H-W are stills-derived with named confounds (hats,
  shading arc, JPEG, perspective). The acceptance-grade version —
  contour fits on castsheet-controlled stills at known scale, no
  hats, no world — is **P3 Seat 2's proof-matrix work / the
  castsheet gate itself**, which this study baselines but does not
  replace.
- **R-C3 — Appendage + small-build heads: NOT MEASURED.** Finn/Pip
  defeat the hole protocol (§8); Girl's and Lightning Rod's heads
  fall below its recall floor. A staging-derived mask (the painter
  knows where it put the head) is the fix. **Owner: v7.1 fitted
  characters study**, or earlier if Seat 2's castsheet fixtures
  adopt staging masks for the gate.
- **R-C4 — Signature ΔE for world-coloured protagonists (Aron,
  Roy): NOT SEPARABLE** by the colour-ball instrument (§6b).
  Needs staging-derived spatial masks. **Owner: P5** (same remainder
  as STUDY-GRADE R-G5 — the R7 cap's mask upgrade); this study adds
  the two named films to that remainder's evidence.
- **R-C5 — Blink period/duration (b3-25 §2.4, shared with motion):
  NOT MEASURED.** A blink lasts ≈4 frames (0.13 s); 1 still/s
  sampling cannot see one, and mood/blink state is not labelled on
  any surviving still. **Owner: v7.1 motion study** (with R-C1);
  P3 Seat 6's blink machinery ships opt-in against code-level
  schedules, not against a corpus blink number — none exists.
- **R-C6 — Head rotation/tilt from stills: NOT REPORTED.** The
  protocol computed a principal-axis tilt, and it is ill-conditioned
  by construction on near-circular masks (eigenvalues near-equal;
  raw values scattered 54–180° on heads whose coded tilt envelope
  is −7…+9°). Reporting it would be dressing noise as a
  measurement; it is struck from the tables and the script's tilt
  field is not cited anywhere above. **Owner: castsheet gate**
  (tilt is a staged parameter there, measurable exactly).
- **R-C7 — Per-atmosphere signature ΔE beyond Onoda: NOT
  MEASURABLE** on this corpus (JS-era atmospheres are descriptive,
  not coded; §6a). **Owner: P5-entry grade seat** (with STUDY-GRADE
  R-G2 — atmosphere-labelled frames from ≥3 films).
- **R-C8 — Crowd identity (cast ≥4): NO DATA — NO TARGET**
  (manifest §7: fitting max cast 3; Winton's 5 is sealed). The
  §3 separation table's min-pair statistic has no crowd stratum.
  **Owner: corpus expansion** (a future admitted film), not a phase
  seat.
- **R-C9 — Native-renderer character numbers: NONE.** Every pixel
  number above is renderer = chrome, UNVALIDATED on native
  (manifest §0 hygiene). Re-strike on a user-approved RADV master
  is **P1b/PC-session** work, inherited by whichever phase first
  needs native character evidence (likely the P5 freeze).

## INTEGRATOR ALERTS
None encountered by this seat. Project cast tables and painter code
were read as measurement data only.
