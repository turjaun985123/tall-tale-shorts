# STUDY — LIGHTING (v7.0 3-study core, START)

**Status: START — dated 2026-11-16 (Phase P1a, Seat 6). NOT a completion.**
**Consumer:** Phase **P4 entry** (roadmap §4.5, §4.9 entry gate: "textures/
motion/lighting studies due at entry" — of the kept core, lighting is the
P4-due study). Feeds, per roadmap §4.5/§4.9/§4.10: **grade scene values**
(the values P4's grade binding and P5's grade v2 solve from), the
**card-shading bright floor** (P5 item 4, accepted under the joint
character-shading budget, §7 R2), and **`untone()`** (P4: sky/fog/water/lit
colours specified as on-screen targets, pre-inverted through the tone map;
existing presets migrated by re-measured on-screen targets, never blind hex
reinterpretation). Also feeds P5.
**Due:** **P4 entry.**
**Instrument:** `scripts/colour_check.py` (P1a Seat 1) — lit-chroma C*,
Y′ percentiles, black/white points are frame statistics; this study states
plainly in §5 which lighting quantities the instrument does *not* measure
(same-surface lit/shade ratios, head-luminance floor) and therefore remain
unmeasured, rather than dressing frame statistics up as those quantities.

---

## 1. Corpus, roles, sampling

Identical discipline to STUDY-GRADE §1 (same manifest, same A1 split, same
sampling regime: full frames only, pixel stride 2, caption mask 0.302, ink
excluded from black-point/signature pools). FITTING = 5 Chrome films
(n_stills = 169); VALIDATION sealed = Finn + Winton (§6, held-out only);
Native Onoda = acceptance case only (n = 1,811 frames, renderer = native).
Atmosphere labels are **coded** only for TS-era films (Onoda, Winton, Finn);
JS-era films (127 Hours, Girl, Lightning Rod, Chicken pre-v4 lineage) carry
descriptive set labels only (manifest §7, marked † there) and are NOT filed
under coded atmosphere strata in this study.

## 2. Lit-chroma C* across coded atmospheres — Onoda (n_films = 1)

The only fitting film with coded atmospheres + segment labels. Two
samplings of the same content, reported side by side with renderer on every
row — they are NOT pooled:

**(a) Native film** — frame-weighted mean of per-segment values; segment =
shot; renderer = native; n_frames as shown:

| Atmosphere | n_shots | n_frames | Y′ p50 | Y′ p99 | S p50 | C* p50 | C* p90 | Vignette |
|---|---|---|---|---|---|---|---|---|
| noon | 10 | 1,277 | 132.7 | 230.9 | 0.45 | 14.6 | 40.0 | 1.17 |
| fog | 1 | 128 | 165.5 | 216.5 | 0.04 | 3.8 | 8.6 | 0.72 |
| golden | 1 | 115 | 102.5 | 234.5 | 0.68 | 11.5 | 31.7 | 0.71 |
| dusk | 2 | 291 | 92.0 | 226.0 | 0.77 | 18.7 | 47.6 | 1.03 |
| dawn / night / storm / snow / underwater / dust | 0 | 0 | — | — | — | — | — | — |

**(b) Chrome stills** — unweighted mean of per-still values, stills grouped
by segment timestamps; renderer = chrome:

| Atmosphere | n_shots | n_stills | Y′ p50 | Y′ p99 | S p50 | C* p50 | C* p90 | Vignette |
|---|---|---|---|---|---|---|---|---|
| noon | 10 | 43 | 129.8 | 237.8 | 0.44 | 13.2 | 39.0 | 1.12 |
| fog | 1 | 4 | 167.5 | 226.0 | 0.04 | 3.9 | 7.4 | 0.72 |
| golden | 1 | 4 | 104.5 | 211.5 | 0.67 | 10.6 | 46.5 | 0.81 |
| dusk | 2 | 9 | 86.8 | 222.3 | 0.76 | 17.5 | 47.1 | 1.01 |

Measured structure (both renderers agree on ordering): lit-chroma C* p50
orders **fog (3.8–3.9) < golden (10.6–11.5) < noon (13.2–14.6) < dusk
(17.5–18.7)** while S p50 orders fog (0.04) < noon (0.44–0.45) < golden
(0.67) < dusk (0.76–0.77) — i.e. in this corpus the *lit-pixel* chroma and
the *median-pixel* saturation rank atmospheres differently (golden's lit
pixels are less chromatic than noon's despite a more saturated median
pixel). Any P4 scene-value solve that keys chroma off a single saturation
scalar will mis-order golden vs noon; the two statistics must be carried
separately. Fog's C* p90 (7.4–8.6) sits below every other atmosphere's C*
*p50* — fog is the corpus's one genuinely low-chroma lit regime, on
n_shots = 1.

## 3. Exposure / white-point behaviour (fitting set, film level)

Renderer = chrome, stills, sampling as §1 (full table in STUDY-GRADE §2):

| Film | n_stills | Y′ p5 | Y′ p50 | Y′ p99 | White pt R/G/B | Black pt R/G/B |
|---|---|---|---|---|---|---|
| Onoda-Chrome | 60 | 40.5 | 117.5 | 238.5 | 253.4 / 252.6 / 252.0 | 13.9 / 6.3 / 20.0 |
| Chicken v4fixed | 60 | 41.5 | 141.5 | 243.5 | 252.6 / 252.2 / 251.7 | 16.9 / 8.1 / 16.5 |
| 127 Hours | 16 | 14.5 | 67.5 | 240.5 | 250.3 / 249.0 / 248.6 | 21.1 / 8.8 / 23.5 |
| Girl | 11 | 5.5 | 95.5 | 237.5 | 234.5 / 235.7 / 237.5 | 8.9 / 7.6 / 24.3 |
| Lightning Rod | 22 | 12.5 | 93.5 | 239.5 | 247.9 / 246.0 / 240.0 | 19.4 / 13.8 / 28.9 |

- White points cluster at 248–255 in 4 of 5 films; **Girl is the measured
  exception** (white point ≈235–238, Y′ p99 237.5 — its stills carry no
  near-white pixels; storm/sky content, n_stills = 11). A white-point
  expectation struck from the other four films would flag Girl; struck
  including Girl it would be too wide to flag anything. White-point bands
  must therefore be per-atmosphere/per-content, not per-corpus — and the
  corpus cannot yet support them (§7, R-L2).
- Black points are blue-dominant in every fitting film (B channel highest
  in 5/5: B−R = +6.1, −0.4, +2.4, +15.4, +9.5) and dark (max channel ≤ 28.9):
  delivered shadows in this corpus are deep and cool-leaning at the 0.5 %
  tail. This is a *tail* statistic (darkest 0.5 %, ink-excluded), not a
  shadow-colour measurement — see §5 for the difference and why it matters
  to the two-tone/`untone()` work.
- Native comparison (acceptance case, n = 1,811 frames): white point
  [250.2, 248.6, 248.0] vs Chrome-stills [253.4, 252.6, 252.0] and Y′ p99
  232.5 vs 238.5 — the native path's top end sits 3–6 units lower on the
  same content (STUDY-GRADE §4). For `untone()`: the on-screen targets P4
  migrates presets against must be struck per renderer until a RADV native
  master exists, or the migration bakes the lavapipe-era top-end offset
  into the presets (remainder R-L4).

## 4. Interior / exterior split — what exists, honestly counted

Coded split available only where set identity survives with labels: Onoda's
`film.json` set field (JG jungle exterior, SH ship exterior, BK bookshop
interior). Native film, renderer = native:

| Stratum | Segments | n_shots | n_frames | Y′ p50 | C* p50 | C* p90 | Vignette |
|---|---|---|---|---|---|---|---|
| Exterior noon (JG+SH) | s01–s05b, s08–s09 | 9 | 1,118 | 121.5–201.5 per segment (range) | 6.5–40.2 per segment (range) | — | — |
| Interior noon (BK bookshop) | s10 | 1 | 159 | 54.5 | 9.2 | 36.8 | 1.01 |
| Exterior fog/golden/dusk | s06, s07, s11, s12 | 4 | 534 | see §2(a) | see §2(a) | see §2(a) | see §2(a) |
| Interior, any non-noon atmosphere | — | 0 | 0 | — | — | — | — |

Chrome stills agree on the interior segment (s10 stills n = 6: Y′ p50 55.5,
C* p50 8.9 — vs native 54.5 / 9.2): the corpus's single interior is also its
darkest noon segment by Y′ p50 in both renderers (54.5–55.5 vs exterior-noon
segment range 81.5–201.5 native). **That is n_shots = 1, n_films = 1.** The
fitting set's other interiors (Chicken kitchen, Lightning Rod ranger
station, Girl aircraft cabin — manifest §7) survive only as unlabelled
stills pooled inside their film-level rows; no interior statistic may be
struck from them without per-still set labels (remainder R-L3).

**Thin / empty strata, named (manifest §7 A2 matrix, binding here):**
- **Interiors (any light): THIN** — sustained interiors exist only in
  sealed validation (Winton, §6). Fitting interior n = 1 shot.
- **Night (any): THIN** — fitting night = 127 Hours' exterior slot beats,
  descriptive labels only, no coded night preset in any admitted film.
  Coded-night rows in every table of this study: **NO DATA — NO TARGET**.
- **Night interiors: EMPTY** — no admitted film has one (the only
  candidate, Lighthouse Cat's lamp room, was NOT ADMITTED at manifest
  audit). **NO DATA — NO TARGET.** Any P4/P5 lighting value for night
  interiors will be authored, not measured, and must be labelled as such
  when it ships.
- **Storm as whole-film atmosphere: EMPTY** (beats only, 3 films).

## 5. What the consuming items need — and what this study does NOT yet give them

| Consumer item | What it needs from this study | What exists now (measured) | Gap |
|---|---|---|---|
| Grade scene values (P4 binding → P5 grade v2) | Per-atmosphere lit/scene statistics to solve preset scene values against | §2 C*/Y′/S per coded atmosphere, n_films = 1 (Onoda), 4 of 10 presets | 6 presets NO DATA; n_films = 1 in the 4 covered |
| Card-shading bright floor (P5 item 4) | A measured floor: the dimmest on-screen luminance/chroma at which character surfaces actually sit, per atmosphere, so the floor guards without flattening (R2 joint budget) | **Not measured.** Frame-level C*/Y′ do not isolate character pixels; the signature statistic (p1a-01 §4) averages lit+shaded character pixels into one mean and carries world-pixel admixture — it cannot yield a floor | Needs character-region sampling (staging-derived masks) + a head/card luminance statistic that does not exist in `colour_check.py` yet (R-L5) |
| `untone()` preset migration (P4) | On-screen (post-tonemap) targets for sky/fog/water/lit colours per preset, per renderer | Film/segment Y′ + white/black points (§2–§3) as whole-frame anchors only; no sky/fog/water region statistics exist | Needs region-masked sampling (sky band, fog field, water) per preset — no such mask exists in the instrument today (R-L6) |
| Two-tone shadow colour (v7.x evaluation only, §4.10 item 6) | Same-surface lit/shade patch pairs in linear light, per-channel ratios (the reference method, b1-06) | **Not measured.** Black-point tail (§3) is not a lit/shade ratio and must not be cited as one | Needs a patch-pair protocol + linear-light pipeline; trigger measurement for the v7.x evaluation (R-L7) |

REF-PROVISIONAL note: the reference's bright floor (its card shader
0.86–0.88; its measured head V .97, never < .86, on its own corpus) and its
lit/shade ratios are **REF-PROVISIONAL** — method evidence only, never our
floor or our ratios (roadmap §7.2). Our floor, when measured, will carry
our n.

## 6. VALIDATION — held-out checks only (sealed; NOT fitted)

Renderer = chrome, sampling as §1, reported separately per A1:

| Film (validation) | n_stills | Y′ p5/p50/p99 | White pt | S p50 | C* p50/p90 | Vignette | Note |
|---|---|---|---|---|---|---|---|
| Finn | 10 | 31.5 / 145.5 / 239.5 | [254.8, 254.7, 254.6] | 0.69 | 42.7 / 82.6 | 0.97 | Coded atmosphere = noon only (story night/dawn beats are NOT preset-coded — manifest §2.6); its C* p50 (42.7) exceeds every fitting film's (12.1–16.4) — a different look class, held out precisely to expose pooled-band overreach |
| Winton | 14 | 28.5 / 125.5 / 243.5 | [254.8, 254.6, 254.5] | 0.29 | 12.7 / 29.1 | 0.60 | The corpus's only sustained interiors + widest coded spread (dawn/noon/storm/golden/fog) — but sealed: its interior evidence may be *reported* here, never fitted in v7 |

Winton's vignette (0.60) sits below the fitting pooled band's low end
(0.66) in 10/14 stills (p1a-01 §3, as corrected) — consistent with an interior-weighted
film sitting outside an exterior-weighted pooled band; recorded as a
held-out observation, not as a fitting input.

## 7. Remainder — what remains to finish this study at P4 entry

NOT complete. Itemised remainder, owned by the P4-entry lighting seat
unless noted:

- **R-L1 — Coded-atmosphere breadth.** 6 of 10 presets (dawn, night, storm,
  snow, underwater, dust) have NO DATA in the fitting set; the 4 covered
  rest on n_films = 1. P4 entry needs atmosphere-labelled samples from
  ≥3 films per stratum it intends to solve scene values for, or those
  values ship labelled authored-not-measured.
- **R-L2 — Per-atmosphere exposure/white-point bands.** Blocked on R-L1 +
  on certifiable distinct-shot counts (stills corpus limit, STUDY-GRADE
  R-G3: PC masters convert stills to decodable films).
- **R-L3 — Per-still set labels for JS-era interiors.** Chicken kitchen,
  Lightning Rod station, Girl cabin stills must be set-labelled before any
  interior statistic beyond Onoda s10 (n_shots = 1) can be struck.
- **R-L4 — RADV native anchors for `untone()`.** All native numbers here
  are lavapipe/VM-era and sit under the open pale/faded complaint; P4's
  preset migration needs on-screen targets from a user-approved RADV
  master (P1b/PC session), struck per renderer.
- **R-L5 — Bright-floor statistic (new instrument work).** A
  character-region luminance floor (staging-derived masks; head/card
  regions) per atmosphere — the P5 card-shading acceptance input. Does not
  exist in `colour_check.py` today; building it is P4-entry work, not P1a.
- **R-L6 — Region masks for `untone()` targets.** Sky/fog/water region
  sampling per preset (the whole-frame anchors in §3 are insufficient to
  migrate individual colour fields).
- **R-L7 — Lit/shade patch-pair protocol (v7.x trigger evidence).**
  Same-surface pairs in linear light + shadow-edge logistic widths, if
  and when the two-tone evaluation trigger is pulled; explicitly not
  required for P4 entry, listed so its absence is on record.
- **R-L8 — Night-interior corpus expansion.** The EMPTY cell stays empty
  until a film with a night interior is admitted to the corpus (a
  corpus-expansion event per A2, e.g. Lighthouse Cat re-admission path in
  the manifest §4 — which would enter as validation-only for one full
  version, so even then it would not feed P4 fitting).

## INTEGRATOR ALERTS
None encountered by this seat.
\n\n---\n> **Coordinator correction (2026-11-16, per independent audit p1a-07):** held-out counts in this document were corrected against the surviving scan JSONs — Finn lit-C* p50 above band = **9/10** (one still at 23.6 is inside hi 25.862; p90 = 10/10 stands) and Winton vignette below band = **10/14**. The JSONs govern; no conclusion changes (the band still fails A1 validation and stays WARN-only).
