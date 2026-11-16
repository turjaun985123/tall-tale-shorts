# CORPUS MANIFEST — Tall Tale v7 measured programme (P1a, Seat 3)

Audit date: 2026-11-16. Auditor: P1a Seat 3 (corpus assembly + manifest audit).
Authority: ROADMAP-V7 §4.4/§4.5, §7.2 (A1/A2/A3, REF-PROVISIONAL, corpus-hygiene
corollaries); findings b3-25 §1 (corpus charter), b4-32 §1.
Machine-readable companion: `docs/corpus-manifest.json` (same data, same date).
Corpus artefacts are READ-ONLY evidence. Nothing in this manifest fits, calibrates,
or changes any default.

---

## ⚠ CERTIFICATION STATUS — READ FIRST (for Seat 1 / colour tool, and all consumers)

**The headline fact of this audit: NO Chrome master MP4 survives for ANY corpus film.**
Search record in §5. Every CORE Chrome film survives as (a) its project, (b) a
delivery project-zip (which contains **no MP4** — verified by zip listing, §2), and
(c) Chrome-captured review stills/sheets in the project's `review/` folder.
The delivery model for these films was "project zip → user renders the master on
their GPU PC" (stated verbatim in the Chicken, Onoda and Winton NOTES.md files:
"No MP4 is included — that render is yours").

Consequences, binding on Seat 1:

| Question | Certified answer |
|---|---|
| Which films are **approved** (provenance-certified) for calibration? | Onoda-Chrome, Headless Chicken (v4fixed = canonical version), 127 Hours, Girl Who Fell From the Sky, Human Lightning Rod — delivered + gate records (§2). Winton is approved-delivered **with Gate 2 NOT VERIFIED** (see §2.7) and is therefore **not** in the fitting set. Finn is gate-passed (CHECK OK, run 4b) but is a proof film — validation-only by hygiene rule. |
| What artefact may bands be struck **from**? | **Chrome review stills only** — full-size frames (`review/frames/`, `review/fix*/`, `review/f*/`) and contact sheets (`review/all.jpg`). There is no Chrome film to decode. Any band struck from stills must print its sampling as stills (n_films, n_shots/stills, timestamps), never as a film decode. |
| Is there a Chrome Onoda master for Seat 1's A/B? | **NO — MISSING** (§5). The A/B as boarded ("if it survives") cannot run as a film-vs-film decode. The surviving A/B pair is: native Onoda MP4 (exists, §3) vs Chrome Onoda **stills** (`the-soldier-who-didnt-know/review/frames/`, 60 full-size 1080×1920 frames at 0.5 s spacing + `review/all.jpg`). That is a stills-vs-film comparison and must be labelled as such. |
| Renderer field on every Chrome band | `renderer: chrome`, and per §7.2 hygiene: a Chrome band is **UNVALIDATED on native** until a user-approved native master (RADV) passes through it. The two native Onoda MP4s on this machine are lavapipe/VM-era renders under an **open pale/faded user complaint** — they are NOT user-approved native masters and do NOT validate any band. |
| Finn | **STILLS-ONLY** (master died; the surviving `.part.mp4` is corrupt — §2.6). Excluded from all motion/depth/grade time-series fitting. Validation set only. |
| Lighthouse Cat | **NOT ADMITTED — EXTENDED REJECTED at this audit** (§4). No MP4, no film frames/sheet; original Gate 2 FAILED; remediation acceptance proof had no verdict on record at audit time. |

---

## 1. The A1 role split — applied BEFORE any fitting (§7.2 A1)

Partition of the 7 CORE films. Sealed: no fitting-set band may be re-struck using a
validation film until a version boundary, where a new holdout must be named in the
same record.

| Role | Films | Rationale (stratum distance) |
|---|---|---|
| **FITTING** (5) | Onoda-Chrome (primary calibrator) · Headless Chicken v4fixed · 127 Hours · Girl Who Fell From the Sky · Human Lightning Rod | The approved Chrome biographical cluster: jungle-war, farm, canyon-survival, storm/sky survival, park. All delivered with gate records; all stills-surviving. Lightning Rod is thin (30 s, 12 shots) — its weight in any band must be n-stated, not assumed equal. Girl's inclusion is argued in the paragraph below this table. |
| **VALIDATION — held out, sealed** (2 required, 2 named) | **Finn the Fox** · **Nicholas Winton** | Finn = maximum distance: only fiction/fable, only animal cast (fox + 0.5 m bird), forest/pond, bm_george lyrical register; also a proof film → hygiene rule already bars it from fitting in v7. Winton = the biographical holdout (per A1's example): only urban/interior film (office, home, station), only cast-5 staging, only kid-build supporting cast, widest atmosphere spread (dawn/noon/storm/golden/fog coded), digit-heavy chronicle register — AND its Gate 2 is NOT VERIFIED, so it must not strike bands regardless. |
| **VALIDATION — acceptance-test only, never a calibrator** | Native Onoda (both MP4s, §3) | Same content as the primary calibrator, different renderer, under an open user colour complaint. Localisation evidence only (b4-32 S2: an A/B localises; it does not close the complaint). |
| **NOT ADMITTED** | Lighthouse Cat (§4) · Headless Chicken pre-v4 (duplicate — same audio/script as v4fixed, counted once, per b2-15 §3.2) | See §4 and §2.2 note. |

Girl Who Fell From the Sky stays in FITTING deliberately: it is the fitting set's
only storm/sky/aerial film; moving it to validation would leave the fitting set with
no storm stratum at all. Its delivery caveat (first zip sent before sheet QA was
eyeballed — memory 2026-11-10) is superseded by the 2026-11-12 delivery record
(CHECK OK, delivered for GPU render — memory 2026-11-12).

---

## 2. Per-film audit — CORE

Common format (all CORE films): 1080×1920, 30 fps target, x264 CRF 18 master
*specified* (PC render), Kokoro narration + Whisper word timing in `data/`.
Durations below are `data/lines.json` measured narration durations.
Review stills are Chrome captures (project `tools/capture.mjs`; VM captures are
SwiftShader/ANGLE-class — see each project's NOTES for its capture record).

### 2.1 Onoda — Chrome original — `the-soldier-who-didnt-know` — PRIMARY CALIBRATOR, FITTING
- **Surviving:** project `~/faceless-shorts/the-soldier-who-didnt-know/`; delivery zip
  `~/workspace/your_files/the-soldier-who-didnt-know.zip` → `~/workspace/goals/the-soldier-who-didn-t-know-the-war-was-over/files/the-soldier-who-didnt-know.zip`, 33,506,768 B, 181 entries, **0 MP4 inside**; stills: `review/all.jpg` (1,447,833 B) + `review/frames/` **60 full-size 1080×1920 frames** (t0.50–t59.50, 1/s) + `review/qa1…qa8/` rounds; `review/NOTES.md` (13,846 B). **Master MP4: MISSING (§5).**
- **Approval provenance:** NOTES.md — finishing pass re-ran full capture check:
  **CHECK OK**; mix −14.0 LUFS / −1.65 dBTP (ffmpeg loudnorm on shipped `data/mix.wav`);
  delivery note states the MP4 render is the user's PC step. Memory record: delivered
  as project zip for GPU render on the user's PC.
- **Renderer:** Chrome (`tools/capture.mjs`, CHROME_FLAGS ANGLE route per NOTES).
  A separate **native** bridge also exists in-project (`native/`, 102 files) — that is
  the remediation-era bridge, NOT the source of the delivered Chrome stills.
- **Script/timing:** 12 lines, 146 words, bm_george ×1.05, duration 60.357 s (≈1,811 frames at 30 fps — matches the native census frame count for the same content).
- **Masking (colour tool):** signature character Onoda, body `#5C6644`, cap `#4C5638`
  (src/shots.ts LOOK table). Companions compA `#68744E` / compB `#59613F` are
  near-identical olive — colour-proximity masking **cannot separate Onoda from his
  companions**; signature stat is valid only in Onoda-solo shots (camp/patrol beats per
  shot notes) or with a staging-derived mask. See §6.
- **Era/format:** TS-era (v3/v4-class template, `src/*.ts`, cast registry +
  `applyAtmosphere` coded: noon dominant, fog, golden, dusk).

### 2.2 Headless Chicken — `headless-chicken` + `headless-chicken-v4fixed` — FITTING (v4fixed canonical)
- **Surviving:** two projects; delivery zips: original 28,189,806 B and
  **v4fixed 28,590,968 B** (`~/workspace/your_files/headless-chicken-v4fixed.zip` →
  goals file), 127 entries, **0 MP4 inside**; stills: `review/all.jpg` + `review/frames/`
  60 frames in both projects; NOTES.md in both (v4fixed 20,358 B). **Master MP4: MISSING.**
- **Approval provenance:** v4fixed NOTES.md — "the delivered film re-ported onto skill
  v4.0, engine only; script/narration/words/cues/mix untouched"; cues byte-identical
  (47 cues, 59.68 s); capture check **CHECK OK, CANVAS OVERFLOW: none** (239 poses);
  delivered 2026-11-12 (MEMORY.md: "Chicken FIXED zip DELIVERED", sha256 recorded there).
  Known defect carried, not hidden: mix is the v2-era master at **−15.3 LUFS vs −14
  target** (audio only; does not affect colour, but no consumer may cite this film as
  loudness-clean).
- **Renderer:** Chrome (capture.mjs; v4fixed NOTES gives the PC CHROME_FLAGS command).
- **Script/timing:** 22 lines, 196 words, am_michael ×1.26, 59.676 s. The two projects
  share audio/script — **counted once** in every corpus n.
- **Masking:** Lloyd Olsen is a Toon (LOOK table in src/shots); **Mike the chicken is a
  canvas-texture cut-out (`src/core/chicken.js`), NOT a Toon, and is headless from S06**
  — there is no head/face region to mask and no Toon palette entry. Rule: Mike is
  **excluded from the character-masked signature statistic**; Lloyd may be measured.
  Do not invent a Mike signature colour from frame pixels.
- **Era/format:** original = JS-era (v2 skill); v4fixed = TS-era v4 engine, same content.

### 2.3 127 Hours — `127-hours-will-to-live` — FITTING
- **Surviving:** project; delivery zip `~/workspace/your_files/127-hours-will-to-live.zip`,
  12,959,247 B, 71 entries, **0 MP4 inside**; stills: `review/all.jpg` (474,221 B) +
  `review/fix1/` 12 frames + `review/fix2/` 4 frames (timestamped full frames).
  `renders/` empty. **Master MP4: MISSING** (a VM render was started 2026-11-10 per
  memory and no MP4 survives — §5). No NOTES.md in the project.
- **Approval provenance:** MEMORY.md — "COMPLETE through mix + full QA; 13 MB zip for
  full-quality GPU render on user's PC". QA fixes recorded in memory 2026-11-10
  (Aron un-clipped, night scenes re-tinted, helicopter visible, final crane).
  Provenance is **memory-record only** — there is no in-project gate record. Weakest
  provenance file of the fitting set; stated, not papered over.
- **Renderer:** Chrome (faceless-shorts era capture.mjs; project has no native bridge).
- **Script/timing:** 25 lines/shots, 133 words, am_michael ×0.92, 60.0 s.
- **Masking:** solo protagonist Aron, body `#E8734A` (src/shots.js). Rescuers RESC1/RESC2
  appear only at the end. Solo-shot signature stat is clean in principle; stills sample
  is small (17 review images total) — n must be printed per band.
- **Era/format:** JS-era; atmospheres are **hand-rolled in set builders, not
  `applyAtmosphere` presets** — sets declared in the shots header: DAY canyon,
  NIGHT slot (exterior), SUNSET desert rim. Atmosphere labels for this film are
  descriptive (from set comments), not preset-coded.

### 2.4 Girl Who Fell From the Sky — `girl-who-fell-from-the-sky` — FITTING
- **Surviving:** project; delivery zip `~/workspace/your_files/girl-who-fell-from-the-sky.zip`,
  12,462,120 B, 67 entries, **0 MP4 inside**; stills: `review/all.jpg` (529,325 B) +
  `review/f/`, `f2/`, `f3/` (12 images total). `renders/` empty. **Master MP4: MISSING.**
  No NOTES.md in the project.
- **Approval provenance:** memory 2026-11-12 — delivered 2026-11-11 among "Tall Tale,
  CHECK OK, for GPU render on the user's PC" films (60 s, 20 shots, 12 MB zip);
  memory 2026-11-10 — narration exactly 60.00 s, 38 sound cues, finished mix; first
  zip was sent before contact-sheet QA was eyeballed (caveat recorded there).
- **Renderer:** Chrome (JS-era capture.mjs; no native bridge in project).
- **Script/timing:** 20 lines/shots, 162 words, am_michael ×1.09, 60.0 s.
- **Masking:** solo protagonist Juliane, body `#D1607A`. Loggers LOG1/LOG2 only in the
  final beats. Signature stat clean in solo shots; stills n is small (12 images).
- **Era/format:** JS-era, hand-rolled atmospheres: storm sky + airliner (aircraft-cabin
  vehicle interior), the fall (aerial/sky), Amazon jungle, stream/river, hut, boat.

### 2.5 Human Lightning Rod — `human-lightning-rod` — FITTING (thin)
- **Surviving:** project; delivery zip `~/workspace/your_files/human-lightning-rod.zip` →
  goals file, 8,759,810 B, 82 entries, **0 MP4 inside**; stills: `review/all.jpg`
  (321,834 B) + `review/f/…f9/` rounds (23 images total). `renders/` empty.
  **Master MP4: MISSING.** No NOTES.md in the project.
- **Approval provenance:** memory 2026-11-12 — delivered 2026-11-11, CHECK OK,
  30 s, 12 shots, 8.4 MB zip, for GPU render on the user's PC.
- **Renderer:** Chrome (JS-era capture.mjs).
- **Script/timing:** 12 lines/shots, **86 words, am_michael ×1.22, 30.0 s — half the
  duration of every other CORE film.** Every corpus n that includes this film must
  state it; a per-film-equal weighting silently double-weights it per second.
- **Masking:** solo protagonist Roy, body `#687D4F`; BUD1/BUD2 supporting looks exist.
- **Era/format:** JS-era, hand-rolled: Shenandoah park exterior day, lookout tower,
  patrol truck, stream, ranger station; lightning/storm as beats, not a whole-film
  atmosphere.

### 2.6 Finn the Fox — `finn-the-fox-dod` — VALIDATION (held out), STILLS-ONLY
- **Surviving:** project; delivery zip `~/workspace/your_files/finn-the-fox-dod-project.zip`,
  19,961,451 B, 152 entries, **0 MP4 inside**; report `~/workspace/your_files/finn-dod-report.md`
  (13,227 B); stills: `review/all.jpg` (2,569,014 B; sheet of 117 frames at 0.5 s per
  NOTES/Gate 3) + `review/full/` 10 full frames + fix/cover rounds (30 review files);
  covers in `renders/` (4 JPGs + metadata.md). **Master MP4: DOES NOT EXIST** —
  `renders/finn-the-fox-dod.mp4.part.mp4` (6,291,504 B) is a killed partial:
  ffprobe verdict "moov atom not found / Invalid data" (measured at this audit).
  It is not playable, not a stills source, and must never be decoded as a film.
- **Approval provenance:** review/NOTES.md + finn-dod-report.md — Gate 0 lint PASS on
  substance (the remaining WORDS-TARGET FAIL is the D3 estimate defect, not the film);
  Gate 1: 58.37 s, Whisper 171/173; Gate 2 run 4b **CHECK OK** (overflow none,
  continuity clean, caption audit 70 chunks, min fit 1.00, max width 846 px);
  Gate 3 sheet read in full, PASS. DoD proof film for v6.0 (MEMORY.md).
- **Renderer:** Chrome (v6 skill capture; the master was a Chrome-route render killed
  by a VM restart — MEMORY.md, 2026-11-15).
- **Script/timing:** 20 lines/shots, 171 aligned words (173 in script), bm_george ×1.05,
  58.368 s. Fiction (`"fiction": true`).
- **Masking:** Finn `finn_fox` body `#DE7A35`, head `#FBF3E4`; Pip `pip_bird` body
  `#7FB6D9`, head `#FDF6E3`, **0.5 m** (src/core/characters.ts FINN_DEF/BIRD_DEF).
  Pip's masked pixel count per frame is inherently tiny — her signature stat is
  SPARSE by construction; report masked-pixel n per shot or do not report Pip at all.
  Cream heads (`#FBF3E4`/`#FDF6E3`) are near sky/cloud whites — proximity masking must
  exclude sky regions or it will measure the sky, not the character.
- **Era/format:** TS-era v6.0 template. **Atmosphere caution:** the only
  `applyAtmosphere` call in shots.ts is `'noon'` — story beats include night
  (Pip sleeps through the night) and sunrise/evening, but they are **not preset-coded**.
  Do not file Finn under night/golden atmosphere strata on story text alone.
- **Hygiene:** proof film → validation-only for one full version after its proof
  (§7.2 corollary); stills-based studies only until a PC master exists.

### 2.7 Nicholas Winton — `the-man-who-saved-669-children` — VALIDATION (held out)
- **Surviving:** project; delivery zip `~/workspace/your_files/the-man-who-saved-669-children.zip`,
  15,621,561 B, 111 entries, **0 MP4 inside**; stills: `review/frames/` 14 full-size
  1080×1920 key frames + `review/cover/`; covers + metadata in `renders/`
  (cover 183,927 B, cover-4k 376,958 B, metadata.md 2,976 B). **No `review/all.jpg`
  contact sheet. Master MP4: MISSING** (NOTES: "Final MP4 was NOT rendered on this VM").
- **Approval provenance:** review/NOTES.md gate record — Gate 0 lint PASS (0 FAIL,
  3 WARN); Gate 1 Whisper 127/127; **Gate 2 strict check NOT VERIFIED — two runs, both
  killed mid-audit by VM replacements, neither produced a verdict** (partial logs
  `review/check-run1-killed.log`, `check-run2-killed.log` survive); Gate 3 visual
  review done with two fix rounds; Gate 4 mix PASS −14.0 LUFS / −1.7 dBTP;
  Gate 6 metadata PASS. Delivered 2026-11-14/15 as the zip above (MEMORY.md).
  **This film is delivered and user-seen, but it is NOT gate-complete. That is a
  second, independent reason (besides stratum distance) it is held out of fitting.**
- **Renderer:** Chrome (capture.mjs; NOTES gives the PC CHROME_FLAGS strict-check command).
- **Script/timing:** 16 lines/shots, 127 words, bm_george ×1.0, 62.338 s. User's
  narration verbatim; `"fiction": false`.
- **Masking:** Winton body `#3E5FA8` (vest `#2E3A55`, bowler, tie — src/shots.ts LOOK).
  Family: mother `#8A4A5E`, father `#5A5148`, kid1 `#C9603F` (kid build), kid2 `#4C7A9E`
  (kid build), Grete `#6A5A7A`. Group stagings carry up to **5 named characters** —
  per-character masks in group shots need staging-derived regions; colour proximity
  alone will bleed across the family palette in station/platform shots.
- **Era/format:** TS-era v6-class template; `applyAtmosphere` coded and varied:
  dawn, noon, storm, golden, fog across street/office/station/home sets — the widest
  coded atmosphere spread in the corpus.

---

## 3. Excluded from calibration — Native Onoda (acceptance-test film only)

| Artefact | Path | Size | ffprobe (measured at this audit) |
|---|---|---|---|
| Native Onoda, f021991 (delivered) | `~/workspace/your_files/onoda-native-f021991.mp4` | 29,689,829 B | h264 1080×1920 @30, 1,811 frames, 60.457 s, AAC |
| Same file, second copy | `~/workspace/film-final/onoda-native.mp4` | 29,689,829 B | md5 identical to f021991 (`f51681aef29974a2d6d17c4ded3a96a7`) — it is ONE film, not two samples |
| Native Onoda, 381ff47 (earlier) | `~/workspace/your_files/onoda-native-381ff47.mp4` | 29,722,802 B | h264 1080×1920 @30, 1,811 frames, 60.457 s, AAC |

Renderer: TaleRender native (wgpu; VM/CI renders are lavapipe-class, **not RADV**).
Status: **EXCLUDED as calibrator** (b2-18 §3 / b3-25 E4) — it is the film under the
user's open pale/faded complaint (MEMORY.md, 2026-11-14: cause not localised; do not
treat its colour as user-approved). Its role is the colour tool's A/B acceptance test
against the Chrome stills of §2.1 — a stills-vs-film A/B, labelled as such.
Colour bands carry `renderer: chrome`; on native they are UNVALIDATED (§0).

---

## 4. Lighthouse Cat — EXTENDED verdict: NOT ADMITTED

Candidate: `the-lighthouse-cats-last-shift` (B3-01 proof project; remediation proof film).

| Verification item (b3-25 §1: "if its frames/MP4 verify at manifest audit") | Evidence at audit |
|---|---|
| Master MP4 | **ABSENT.** `renders/` contains only `The-Lighthouse-Cats-Last-Shift-metadata.md` (1,529 B) and an **empty** `renders/native-frames/` directory. No MP4 in the project, none in `~/workspace/your_files/`. NOTES.md: "Master MP4: NOT PRODUCED". |
| Film frames / sheet | **ABSENT.** No `review/all.jpg`. `review/` holds only NOTES.md + `review/cast/` — 10 castsheet pose tiles (JPG + PNG), which are catalog pose renders, **not film frames**. |
| Original gate record | review/NOTES.md — Gate 0 PASS, Gate 1 OK (113/113 words, 39.05 s), **Gate 2 FAILED at the gate** (native binary telemetry panic, film.rs "no entry found for key" — the hardcoded-Onoda driver defect), Gate 3 NOT PASSED, Gate 6 cover/shelf FAIL. |
| Remediation-era record | `~/workspace/chrome-replacement/remediation/WAVE-STATE.md` — re-bridge landed; generic telemetry on the re-bridge: **FILM TELEMETRY: CHECK OK** (diagnostic invocation, then canonical after the lead's filmtelemetry fix); validator RESULT OK. But the wave record closes with "**ACCEPTANCE GATE NEXT** at HEAD 47d9ca2" — the CI proof run for this film (run 43808795644) was last recorded **in progress, no verdict** in the workspace records searched, and no PASS verdict is filed in WAVE-STATE.md. A telemetry CHECK OK on bridged scene data is not a film, a frame set, or a master. |
| Script/timing (for the record) | 11 lines/shots, 113 words, am_michael ×1.05, 39.049 s, fiction. Cast: Biscuit (cat, body `#E8913A`, `kid: true` proportions, collar `#B5372E`) + fisher. Sets: lighthouse lamp room (interior), gallery, shore/sea; story arc dusk → night → storm → dawn, with `applyAtmosphere(BCH.scene,'dusk')` the one coded call in shots.ts plus shot-look records named dusk/room/night. |

**Verdict: NOT VERIFIED → NOT ADMITTED, not even as a validation film for colour.**
Reason in one line: there is no film artefact to validate against — no MP4, no film
frames — and its only complete gate record is a FAIL at Gate 2.
**Cost of the exclusion, stated honestly:** this was the corpus's only night-interior
candidate (lamp room at night) and its only single-animal-protagonist fiction besides
Finn. Its exclusion is why §7 lists night interiors as an empty cell rather than a
thin one. Re-admission path: a produced master (or a complete film frame set) +
a filed acceptance-proof PASS verdict; at that point, as a proof film, it enters as
**validation-only for one full version** (§7.2 corollary), never as a fitting film
in v7.

---

## 5. Search record — the missing Chrome masters (evidence of absence)

Searched at this audit, 2026-11-16:
1. `~/faceless-shorts/<project>/renders/` for all 9 project folders (7 CORE + Chicken
   duplicate + Lighthouse Cat): **0 film MP4s**. Only Finn's corrupt `.part.mp4` (§2.6)
   and cover/metadata files (Winton, Finn, Lighthouse Cat) exist there.
2. `~/workspace/your_files/` full listing: the only Tall Tale film MP4s present are the
   two **native** Onoda files (§3). No Chrome MP4 of any CORE film.
3. Delivery zips listed programmatically (zipfile, all 8 zips): **0 `.mp4` entries in
   every zip** — they are project zips (src/data/review), by design.
4. Filesystem-wide `find ~/workspace ~/faceless-shorts -name "*.mp4"`: no additional
   CORE-film MP4 anywhere (other hits are unrelated projects/previews).
Conclusion: **Chrome Onoda master MP4: MISSING. Chrome masters for all other CORE
films: MISSING, same record.** The Chrome corpus is a stills corpus. Any later seat
that writes "the Chrome films" as a decodable source is contradicting this manifest.

---

## 6. Masking rules for the colour tool (character-masked statistic + frame stats)

General rules (ours, re-derived per b3-25 §1; the tool implements, this manifest specifies):
- **M1 Caption band:** mask the caption zone on every frame/still before any frame
  statistic. Geometry from the project's own captions module: `CAP = { y: 1340,
  size: 88, maxW: 960 }` in the TS-era template (identically in Finn's and Onoda's
  `src/core/captions.ts`); JS-era projects carry the equivalent constant in their
  captions module. The tool must read/derive the band per project era, not hard-code
  one pixel row for all films. Text plates / signs in-world (e.g. Winton's PRAGUE sign,
  Onoda's leaflets) are NOT caption band — they are picture content; do not mask them
  out of frame stats, but exclude plate pixels from any character mask.
- **M2 Ink:** character outline ink (`#1F1C33` family) is excluded from the
  signature-colour statistic (it is outline, not signature fill) and from black-point
  estimation per the E2 metric set (caption + ink masked).
- **M3 Signature colour = the character's declared `body` colour** from the project's
  cast/LOOK table (per-film values in §2), measured as the Δ of masked pixels nearest
  that declared colour across atmospheres. Where no declared look exists in code, no
  signature stat may be reported for that character.
- **M4 Solo-shot restriction:** where companions share the protagonist's colour family
  (Onoda §2.1; Winton family §2.7), the signature stat is valid only on shots whose
  staging (shot notes / stage calls) puts the named character alone, unless the tool
  uses staging-derived spatial masks. Report which shots were used.
- **M5 Small-character sparsity:** Pip (0.5 m) and the Winton kids: report masked-pixel
  n per shot alongside any Δ; below a stated floor the stat prints SPARSE, not a number
  dressed as a measurement.
- **M6 Non-Toon characters:** Mike the chicken (canvas cut-out, headless from S06) is
  excluded from the signature statistic entirely (§2.2). No corpus film's signature
  stat may be built from a cut-out character.
- **M7 Cream-head confusion:** Finn/Pip cream heads vs sky/cloud whites (§2.6) —
  proximity masks must be intersected with the character's staged region.
- **M8 Stills provenance:** every still carries its source (full frame vs contact-sheet
  tile). Contact-sheet tiles are downscaled composites — usable for coarse stats,
  flagged `source: sheet-tile`; full frames are `source: frame`. Do not pool them
  silently in one n.

Per-film signature table (declared values, from code):

| Film | Character | Declared body | Notes |
|---|---|---|---|
| Onoda | Onoda | `#5C6644` | companions near-identical olive → M4 applies |
| Chicken v4fixed | Lloyd Olsen | (LOOK table, src/shots) | Mike excluded (M6) |
| 127 Hours | Aron | `#E8734A` | solo in nearly all stills |
| Girl | Juliane | `#D1607A` | solo until final beats |
| Lightning Rod | Roy | `#687D4F` | solo protagonist |
| Finn (validation) | Finn / Pip | `#DE7A35` / `#7FB6D9` | heads cream → M7; Pip → M5 |
| Winton (validation) | Winton | `#3E5FA8` | family group shots → M4 |

---

## 7. A2 coverage matrix (§7.2 A2) — film × strata

Legend: ● present (multiple shots) · ◐ thin (1 film-beat / few shots) · — absent.
Atmosphere for TS-era films is preset-coded in shots.ts; for JS-era films it is
descriptive from set construction (marked †). Story time-of-day ≠ coded atmosphere
(Finn §2.6 is the standing example).

| Film (role) | Atmospheres present | Interior / Exterior | Day / Night | Shot scales present | Max cast on screen | Register |
|---|---|---|---|---|---|---|
| Onoda (FIT) | noon ●, fog ◐, golden ◐, dusk ◐ | exterior ●; interior ◐ (bookshop, 1 scene) | day ●; dusk ◐; night — | push-in MS/CU ●, wide/crane ◐ | 3 | biographical narration, serious |
| Chicken v4fixed (FIT) | day † ●, sunset † ◐ | exterior ● (farm); interior ◐ (kitchen) | day ●; night — | two-shots ●, CU ◐, wide ◐ | 3 (Lloyd+Clara; scientists pair) | biographical tall-tale, comic narration |
| 127 Hours (FIT) | day † ●, night † ◐, sunset † ◐ | exterior ● only | day ●; night ◐ (exterior slot) | CU/MS ●, wide ◐ | 1 (3 only in rescue beat) | survival biographical narration |
| Girl (FIT) | storm † ●, day † ● | sky/aerial ●; jungle exterior ●; vehicle interior ◐ (aircraft cabin) | day ●; storm-dark ◐; night — (coded) | wide/aerial ●, MS/CU ● | 1 (3 in rescue beat) | survival biographical narration |
| Lightning Rod (FIT) | day † ●, storm-beats † ◐ | exterior ●; interior ◐ (ranger station) | day ●; night — | MS/CU ●, wide ◐ | 1–2 | biographical narration (30 s, thin) |
| Finn (VAL) | noon (coded) ●; story dawn/evening/night **not coded** | exterior ● only (forest/pond) | day ● (coded); night — (coded) | two-shot ●, cut-in CU ●, wide ◐ | 2 | fiction fable, lyrical narration |
| Winton (VAL) | dawn ◐, noon ●, storm ◐, golden ◐, fog ◐ | exterior ● (street/station); interior ● (office, home) | day ●; dawn/dusk-family ◐; night — | group shots ●, MS/CU ●, wide ◐ | **5** | biographical chronicle, digit-heavy |
| Lighthouse Cat (NOT ADMITTED) | dusk coded; night/storm/dawn story arc | interior (lamp room) + exterior | night ● (story) | — (no film frames exist to measure) | 1–2 | fiction |

### Named empty / thin cells — corpus level (each prints `NO DATA — NO TARGET`)

| Cell | Status | Evidence |
|---|---|---|
| **Night interiors** | **EMPTY — NO DATA — NO TARGET** | No admitted film has one. 127's night is an exterior slot; Winton interiors are day; the only candidate (Lighthouse Cat lamp room) is not admitted (§4). |
| **Crowds ≥4–5** | **EMPTY in the fitting set; single instance in validation** | Fitting max cast = 3. Only Winton stages 5, and Winton is sealed validation. A crowd band struck from the fitting set would be fabricated. |
| **Underwater / swim** | **EMPTY — NO DATA — NO TARGET** | No CORE film enters water below the surface. Girl wades/follows streams; that is not a swim/underwater stratum. (`underwater` exists as a preset name in the v6 env module — a preset is not corpus data.) |
| **Factual register** | **EMPTY — NO DATA — NO TARGET** | All 7 CORE films are single-narrator anecdote/chronicle. Winton's digit-heavy lines are still biographical narration, not an explainer/factual film with plates/diagrams. |
| **Dialogue two-handers** | **EMPTY — NO DATA — NO TARGET** | No character speaks on screen in any CORE film; all audio is one narrator (2 voices total across the corpus: bm_george ×3 films, am_michael ×4 films). Visual two-shots exist (Finn handoff, Winton family) — dialogue does not. |
| **High-key extremes: snow** | **EMPTY — NO DATA — NO TARGET** | No snow film/beat in CORE (`snow` is a preset name only). |
| **High-key extremes: desert noon / fog-whiteout** | **THIN / EMPTY** | Desert = 127 Hours sunset rim only (not noon, not high-key). Fog in Onoda/Winton is mist at noon/golden, not whiteout. No white-point band may be struck for these cells. |
| **Non-default builds at narrative length** | **THIN, validation-only** | Leads in the fitting set are all adult-default human builds. Non-default builds appear only as: Pip 0.5 m + Finn quadruped (Finn, validation, stills), Winton kids in supporting roles (validation), aged Winton = posture change on the same adult def (not a build). Elder/tall/stout **lead** at narrative length: **EMPTY — NO DATA — NO TARGET**. |
| **Interiors (any light)** | THIN | Fitting: Chicken kitchen ◐, Onoda bookshop 1 scene, Lightning station ◐, Girl aircraft cabin ◐. Only Winton (validation) has sustained interiors. Interior bands from the fitting set alone are sparse — print n. |
| **Night (any)** | THIN | 127 exterior night ◐ is the fitting set's whole night stratum. No coded night atmosphere exists in any admitted film's shots (Finn/Winton code none; JS-era night is hand-rolled in 127 only). |
| **Storm as a whole film** | EMPTY | Storm is a beat in Girl/Winton/Lightning, never a film-length atmosphere. |
| **Aerial / sky** | THIN (1 film) | Girl only. |
| **Cast ≥3 sustained** | THIN | Group staging is episodic everywhere except Winton. |

Checker consequence (A2, binding): a shot whose stratum cell is listed EMPTY above
emits `UNBANDED`, never PASS, from any band this corpus feeds. A mostly-unbanded film
is a corpus-expansion event, not a gate event.

---

## 8. Hygiene corollaries — how each was applied (§7.2)

1. **Finn stills-only** until a PC master exists → §2.6, validation role, excluded from
   time-series fitting. The corrupt `.part.mp4` is recorded as a non-artefact.
2. **Proof/DoD films enter only as validation for one full version after their proof** →
   Finn: validation. Lighthouse Cat: would have been validation-only even if it had
   verified; it did not verify, so it is out entirely (§4).
3. **Colour bands carry a renderer field** → every film above carries its renderer;
   Chrome bands are UNVALIDATED on native (§0, §3). Native Onoda is a test case, never
   a calibrator, and its two identical-copy MP4s count as one film.
4. **Duplicate counting** → Headless Chicken's two projects/zips are one film (same
   audio, script, cues); v4fixed is the canonical version for all stills work.
5. **REF-PROVISIONAL** → no reference-repo number appears in this manifest as a target;
   every number herein is a count, a size, a duration, or a declared code value from
   our own corpus, with its source named.
6. **Honest n (A3)** → every film entry states n_films contribution (=1, or 0 for the
   Chicken duplicate), lines/shots, words, duration, and stills counts. Bands built on
   this manifest must carry n_films + n_shots/stills alongside any frame count —
   frames inside one film are not independent samples (b4-32 E0).

## INTEGRATOR ALERTS
None. Project README/NOTES files describing production flows (e.g. the Lighthouse Cat
project README's native-capture flow) were read as audit data only; no file inspected
directed this seat to do anything outside the manifest scope, and nothing was followed.
