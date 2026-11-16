# Remotion rejection — recorded, with corrected reasons

> **P0 paperwork, Seat 7.** Authority: ROADMAP-V7 §1, §2.2, §4.3
> (paperwork paragraph), §9.1 item 5; findings b2-11 P3 / E4 (the
> correction), b1-10 W5/W8/W9 and NOT-TAKING #5 (the original
> rejection), b1-01 §2–§3 (reference pipeline anatomy).
>
> **The rejection stands. Some originally-stated reasons were wrong.**
> This file records the corrected, evidence-cited reasons so nobody
> re-litigates the decision from a false premise in either direction
> (b2-11 E4, net verdict). Do not cite the superseded reasons in §3 as
> grounds for anything.

## 1. Decision

The Remotion render stack — Remotion / React / `@remotion/three`
rendering, its bundle-to-temp model, its `--scale` upscaled export,
and dual-canvas crossfade rendering — is **rejected** for Tall Tale
Shorts. Our render paths are the Chrome capture (Branch C) and the
TaleRender native renderer (Branches A/B) in
`docs/POST-CHAIN-OWNERSHIP.md`. No second renderer programme is run
(b1-10 NOT-TAKING #5; ROADMAP-V7 §9.2: "a second renderer programme —
Never (this roadmap)").

This rejection is about the **stack**, not the reference's methods:
the measured-reference method, world-ink / thin-lens / grade
techniques and other transfers are adopted as methods and re-derived
in our own pipeline (ROADMAP-V7 §2.1, §9.1). Methods ≠ stack.

## 2. Corrected reasons — the load-bearing set (cite these)

Each reason is confirmed on evidence, not asserted.

| # | Corrected reason | Evidence |
|---|---|---|
| R1 | **Disk behaviour is disqualifying on this user's hardware.** Every Remotion bundle copies `public/` (~1.3 GB) to temp and never deletes it; ~500 folders / ~110 GB after 4 rounds; a render died with ENOSPC. On a ~6.7 GiB-RAM, small-headroom PC this failure mode alone disqualifies it. | Reference `SKILL.md:148` (author's own record), via b1-10 W5 and b2-11 E4/E8; ROADMAP-V7 §2.2 |
| R2 | **Non-resumable — worse than our Chrome path on debt D7.** One `npx remotion render` invocation; no chunking, checkpoint or resume anywhere in the repo. Adopting it would not close D7 (the Finn master loss); it would deepen it. | b1-10 W5; b2-11 E3/E4; ROADMAP-V7 §3 (render pipeline row) |
| R3 | **Duplication of two existing render programmes.** It would be a third renderer alongside the TS engine and the in-flight TaleRender native (Rust + wgpu) programme — the exact "build it twice" cost the branch plan forbids for post work, at whole-renderer scale. | b2-11 P3 (corrected reason list); ROADMAP-V7 §1 |
| R4 | **Not runnable as shipped; unpinned tooling.** No `package.json`, lockfile, `tsconfig`, tests or CI tracked; dependency versions exist only as prose for a separate, unshipped project; the 26 Kenney GLBs it loads are absent and `loadKit` silently drops any that fail to load. Silent degradation is an anti-pattern here: fail loudly. | b1-10 W8, W5; ROADMAP-V7 §2.2, §9.1 item 9 |
| R5 | **Windows-only shipped tooling.** The stills helper hard-codes a Windows Chrome path (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Our production is Linux-only (user PC + this VM). | `templates/scripts/bridge-stills.mjs:11`, via b1-10 W5; b2-11 E4 |
| R6 | **Monolith shape violates the universal-library law.** Reuse = copy the whole ~4,800-line one-film folder and edit it in place; one fixed story, cast, world, format and grammar; no library, discovery or catalog. Our skill is a validated 479-item catalog and must stay universal within the hybrid format, never fitted to one video. | b1-10 W1/W2; b2-11 P3; ROADMAP-V7 §2.2, §9.1 items 4/12 |
| R7 | **Upscaled "2K" is a resolution fiction.** The composition is 1080×1920 rendered at `--scale 1.3333` to 1440×2560. Our quality law forbids lowering effective resolution for speed or appearance. Crossfades additionally render the whole 3D scene twice (two stacked canvases). | Reference `SKILL.md:24, 76`, via b1-10 W5; b2-11 E4; `Bridge.tsx` via b1-01 §3 |
| R8 | **Performance, as far as it is known, does not argue for adoption.** Author's figures only: ~4 fps at 1440×2560 (≈10 min for 67 s) on the author's Windows machine; RAM behaviour on a 6.7 GiB machine is unstated in the repo — unknown, not assumed. These figures are not transferable to our VM or the user's Vega 7 PC. | Reference `SKILL.md:153`, via b1-10 W5; b2-11 E7 |

## 3. Superseded reasons — what was wrong, and the correction

| Originally stated (b1-10) | Status | Corrected record |
|---|---|---|
| **Licensing is a blocker / bars adoption** — W9 flagged Remotion's commercial terms as "verify before adopting", and NOT-TAKING #5 rejected the stack "pending — and regardless of — the W9 license verification", which invited later readers to cite licensing as a ground. | **WRONG as a present blocker for this user. Do not cite it as one.** | Verified against Remotion's official License FAQ + License & Pricing pages (remotion.dev, checked 2026-11-16, via b2-11 E4): the **Free License covers an individual, whether for personal or commercial use**, organisations of up to 3 people, non-profits and evaluation, with unlimited commercial use. A Company License is required **only at 4+ headcount** (Creators $25/seat/mo, or Automators $0.01/render with $100/mo minimum, per the same official pricing page). This user is an individual creator, so Remotion would very likely be **free for them today**. ROADMAP-V7 §1 and §9.1 item 5 record the rejection on the §2 reasons, **not** on licensing. |
| Licensing is therefore irrelevant in all respects. *(The over-correction to avoid.)* | **Also wrong.** | Licensing remains a real, narrower **tripwire**, recorded accurately: (a) Remotion is source-available under its own license, not OSI open-source; (b) the free tier is a headcount rule — growth to a 4-person operation flips it to paid, and this user has stated they have no money for paid plans; (c) any future re-check must re-verify, because terms change (a v5.0 terms set already exists). This is a reading of published terms, not legal advice (b2-11 E4). |
| "Heavy" as a general impression. | **Imprecise — replaced.** | Heavy is confirmed only in the specific, cited forms in R1/R7/R8 above (temp-copy leak + ENOSPC death; double-scene crossfades; author's ~4 fps). Do not cite an unquantified "heavy" or "slow" without those artefacts. |

## 4. What would have to change to re-open this — and what would not

- Re-opening requires **new evidence against R1–R6**, filed as a
  finding and evaluated by the Phase Integrator — not a re-argument
  from this file, and not a licensing discovery in either direction
  (licensing was never load-bearing after the correction).
- Even if a future Remotion version fixed its disk and resume
  behaviour, R3 (duplication) and R6 (monolith vs universal library)
  would still stand until the branch plan itself changes.
- If Remotion is ever revisited for any reason, its license terms
  **must be re-verified at that date** (§3 tripwire (c)); the
  2026-11-16 reading in §3 expires with the terms it read.
