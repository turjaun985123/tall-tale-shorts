# Branch-trigger checklist — when the renderer branch re-evaluates

> **P0 paperwork, Seat 7.** Authority: ROADMAP-V7 §4.2 (decision dates
> D-0…D-5), §4.3 (paperwork paragraph), §6.4 (the three branches),
> §6.2–§6.3; findings b2-11 P1 and b3-23 (trigger IDs, decision-date
> discipline, §RADV). This file is the checklist Seat 10's audit verifies
> is "on file" (ROADMAP-V7 §4.3 exit gate: "branch checklist + ownership
> map on file").
>
> **Branch-explicit by design.** This checklist describes all three
> branches. It declares none of them. A branch exists only when the
> evaluator below files an evaluation citing the trigger IDs in §2 —
> file presence, file absence, elapsed time, and another wave's
> confidence are **not** evidence (ROADMAP-V7 §4.2 D-0 rule; b2-11 E1;
> b3-23 "What decides, in one line").

## 1. Named evaluator

| Item | Adopted value |
|---|---|
| **Evaluator (named role)** | **The Phase Integrator** — the single integrator for the current v7 phase (the wave coordinator role in ROADMAP-V7 §4.1 wave mechanics: "one integrator per phase owns the board, the branch-trigger evaluation, merge order and the exit-gate verdict"). No other seat, agent, or wave may declare a branch. Seats supply evidence and recommendations only (b3-23, Decision discipline: "Who decides"). |
| **Acts for** | The user. A declaration the user has not seen is filed on the v7 board / wave-state file, not announced as a user decision. |
| **Must record, per evaluation** | Date; branch letter (or "no branch evidenced"); for **each** trigger ID in §2: artefact path + hash or commit ID, or `NOT FILED`; any waived ID by name (waivers: see §4). A record missing an ID is not an evaluation. |
| **Verifier (not evaluator)** | The phase's independent audit seat (P0: Seat 10) checks this checklist is on file and that any filed evaluation cites IDs. Auditing is not declaring. |

## 2. Trigger IDs — the exact evidence required

IDs are b3-23's (A-T / B-T / C-T), adopted by ROADMAP-V7 §6.4 in
substance. **D-3 discipline (ROADMAP-V7 §4.2, b4-37 V-12): "a branch is
evidenced" without trigger IDs does not count and does not open P5.**
At D-3 the evaluator must enumerate, at minimum: proof report ID,
flip commit, version string, RADV record ID.

### Branch A — Native-default (ROADMAP-V7 §6.4 Branch A)

All of A-T1…A-T4 required; A-T5 required for *full* closure
(the branch is "A-provisional" until A-T5 lands).

- [ ] **A-T1 — Independent Chrome-free production proof PASS.** A fresh
  agent, Chrome unreachable, produces a complete **NEW** short (not the
  bridged fixture film) through check / frames / sheet / video, with
  the binary's `FILM TELEMETRY: CHECK OK` verdict and an **empty
  Chrome-exec log**. Artefact: the proof **report** (project, verdicts,
  hashes, renderer string), filed with the wave record.
- [ ] **A-T2 — Default-flip commit landed.** The commit that makes
  native the default and only production capture path in the shipped
  skill, Chrome remaining only under `legacy/` as history. Commit hash
  recorded on the v7 board.
- [ ] **A-T3 — Version identity agrees and is past 6.0.** SKILL.md
  frontmatter version == README version line == CHANGELOG top heading,
  all > 6.0.
- [ ] **A-T4 — Standing GitHub sync of the flipped version completed**
  under the user's standing per-version sync rule, with no rendered
  photos/previews pushed.
- [ ] **A-T5 — RADV record filed (D-4).** The §RADV record in §3 below.
  Until A-T5, every native perf/determinism sentence carries the
  qualifier "lavapipe-proven, RADV-owed" (b2-11 P8).

### Branch B — Native-opt-in, dual-backend (ROADMAP-V7 §6.4 Branch B)

Any of B-T1…B-T3, with Branch A **not** fully triggered.

- [ ] **B-T1 — Fixture proof passes, new-film proof outstanding.** The
  bridged fixture film passes the Chrome-free proof, but A-T1's
  new-short proof has not been run or has not yet passed.
- [ ] **B-T2 — Proof passes, RADV outstanding.** A-T1/A-T2/A-T3 met but
  the RADV session (A-T5) has not run. When in doubt, the branch is B
  (b3-23 Branch B).
- [ ] **B-T3 — Native lands as opt-in.** A renderer-selection mechanism
  is shipped, with both capture paths documented as live. Artefact:
  the selection mechanism's commit + docs naming **both** backends as
  current.

On declaring B, the evaluator must **in the same record** write both
exits with owners — B → A and B → C (§4) — or B becomes permanent by
drift (ROADMAP-V7 §6.4; b2-11 branch tree).

### Branch C — Chrome-hold (ROADMAP-V7 §6.4 Branch C)

Any of C-T1…C-T3, **plus** C-T4.

- [ ] **C-T1 — Acceptance proof FAILS and the wave is stood down.** The
  A-T1 proof returns FAIL **and** the remediation wave records a
  stand-down (not merely a delay). Artefacts: failed proof report +
  stand-down record.
- [ ] **C-T2 — Provisioning / era pairing unworkable in production.**
  Documented, repeated failure of binary provisioning or of the
  binary ↔ bridge-data currency discipline on real projects, where the
  documented remedy does not clear the block. A single stale-build
  incident does **not** meet C-T2 (stale builds are expected and block
  safely).
- [ ] **C-T3 — RADV determinism FAILS on the user's PC.** The §RADV
  session, run as a diagnostic, returns non-identical frames on
  repeat/seek renders under RADV.
- [ ] **C-T4 — Rollback / dormancy is explicit.** Shipping state is
  confirmed Chrome-of-record (quarantine lifted, or the template again
  ships Chrome capture as default) **and** native docs/adapter are
  marked dormant — kept, not deleted. Silence or a wave going quiet is
  **not** a C transition (b3-23 Branch B exit rule).

## 3. The RADV record (D-4) — what A-T5 / C-T3 must contain

Per ROADMAP-V7 §4.2 D-4 and §4.7 (P1b), and b3-23 §RADV. Lavapipe / CI /
VM numbers **never** substitute. The record must contain:

- [ ] Seek-determinism probe on RADV: cold frame N vs frame N rendered
  after 0…N−1 — byte/pixel equality verdict, differing frames named by
  index, not summarised away. Repeat-render probe (cold process, twice)
  and a cross-session repeat in the same record.
- [ ] Native bench rows replacing PENDING-PC: same ranges as the CI
  bench record (frames 0–100 minimum), frame mean + p95, peak RSS,
  plus telemetry/check wall time on RADV.
- [ ] Bokeh depth-format verdict: Rgba8Unorm vs HalfFloat on RADV, with
  a diff census. End state is (a) HalfFloat may be adopted, with the
  census as evidence, or (b) Rgba8Unorm stays the default for v7 and
  the fp16 path is documented RADV-rejected. "Unverified" is not an
  allowed end state.
- [ ] Native frame-cache measurement for one full film
  (`renders/native-frames/` bytes + `renders/` breakdown) — measured,
  never estimated.
- [ ] Session metadata: date, machine (Ryzen 5 PRO 5650G / Vega 7 /
  RADV), OS/Mesa/RADV versions as reported by the binary's adapter
  line, renderer string per run, binary hash/version, bridge-data
  hash, operator. No number from the session may be quoted without its
  renderer string.

A determinism FAIL in this record is a **branch event** (C-T3, or an
A → B step-back), not a bug to be quietly retried: the failing record
is filed, the branch is re-declared, and any re-run is a new session
with its own record that dispositions the first failure by name
(b3-23 §RADV, Failure handling).

## 4. When the evaluator evaluates, and what each outcome triggers

Decision dates are ROADMAP-V7 §4.2's D-0…D-5. **Numbering note:**
b3-23's D-0…D-6 are superseded by ROADMAP-V7 §4.2's D-0…D-5 (Batch 4
re-cut, b4-37 V-9/V-12); this checklist uses the roadmap numbering
only.

| Date | Evaluation point | If the evidence shows… | Then (triggered action) |
|---|---|---|---|
| **D-0** | Provisional branch declaration at roadmap ratification | Whatever acceptance evidence exists that day | Provisional planning branch recorded. Branch-specific scheduling stays frozen until the next evaluation. File presence confers nothing. |
| **D-1** | 6.1 GO/NO-GO, same sitting as ratification | Recorded either way, with its date | Fixes P0's scope unambiguously. If the flip later promotes first, the 6.1 fail-stop is checked at D-2 (ROADMAP-V7 §4.2). |
| **D-2** | Remediation flip event — external, unscheduled. **Re-evaluate immediately, mid-phase if necessary**, whenever the flip promotes **or** the wave is stood down | A-T1…A-T4 filing, or C-T1 filing | Branch re-declared on the new IDs; 6.1 fail-stop checked; cross-branch doc sweep executed against the **new** branch's truths at this point, not at release (b3-23 D-2). |
| *(every phase gate)* | Phase exit gate (ROADMAP-V7 §6.4: triggers evaluated "at D-0, D-2, D-3 and every phase gate") | Last declaration still matches the filed IDs | Phase may exit under that branch. A declaration older than one full phase without re-check is **stale and confers no authority** (b3-23 cadence rule). |
| *(unscheduled)* | Any participant obtains a trigger artefact between checkpoints | Proof report, FAIL verdict, or RADV record surfaces | That participant surfaces it to the Phase Integrator immediately; the Integrator **must** call an unscheduled re-check before any branch-specific work package starts (b3-23 cadence rule). |
| **D-3** | Pre-look declaration, at P5 entry | Trigger IDs enumerated: proof report ID, flip commit, version string, RADV record ID | **Only then** does P5 open, and only in the evidenced branch's layer (see `docs/POST-CHAIN-OWNERSHIP.md`). In Branch B, D-3 is where post-level look implementation stops by design. No IDs → no P5. |
| **D-4** | RADV record, inside the P1b PC milestone | A-T5 filed PASS, or C-T3 FAIL | PASS: Branch A becomes full A; the costing spike (`baseline-v7-pc.json`) may be scheduled. FAIL: step-back / C transition declared with the failing record attached. P5 entry is blocked until D-4's exit is met (ROADMAP-V7 §4.7). |
| **D-5** | Freeze ceremony, at P5 exit | Geometry golden green; expected-diff statement enumerates P3+P4+P5 pixel sources | The one look re-baseline ceremony for the wave runs here and only here (plus at most one transition baseline per renderer flip, ROADMAP-V7 §6.1 A-2). In Branch B this point cannot be reached — the branch must resolve first. |

### Outcome → consequence summary

| Outcome | D7 wording allowed | Post-level look work | Selftest of record |
|---|---|---|---|
| **A evidenced** (A-T1…A-T5) | "D7 closed — in Branch A", naming native resumability + keyed cache (ROADMAP-V7 §6.2; never branch-free) | wgpu-side (TaleRender repo) or painter-side only; TS composer frozen legacy | Native-era `scripts/selftest.sh` |
| **A-provisional** (A-T1…A-T4, A-T5 missing) | Same as A, with "lavapipe-proven, RADV-owed" on every perf/determinism claim | Same as A; no feature defaults ON until `baseline-v7-pc.json` exists | Native-era |
| **B evidenced** (any B-T, A incomplete) | "D7 closed" **per project actually rendered natively** only — never globally | **Deferred / unowned** — neither TS nor wgpu post work is built; painter-level only, dual-port or neither | **Dual, era-labelled** — no document may say "the selftest" without an era qualifier |
| **C evidenced** (any C-T1…C-T3, plus C-T4) | "D7 open" until P6's Chrome parts port closes it | TS-side only (`engine.ts` composer); wgpu work dormant | Chrome-era selftest, rebuilt to the native era's standard; native-era script archived, un-cited by gates |
| **No branch evidenced** | No closure claim in any branch | **None scheduled.** Never start branch-specific work against an unevidenced branch (ROADMAP-V7 §6.4 never-do rules) | No era may be cited as "of record" on branch grounds |

**Waivers (b3-23, adopted):** only A-T4 (sync timing) may be waived,
and only explicitly, by name, in the evaluation record. A-T1, A-T3 and
C-T4 are never waivable.

**Never-do rules bound by this checklist** (ROADMAP-V7 §6.4): never
build a post feature twice; never quote lavapipe/CI/VM numbers as
hardware performance; never start branch-specific work against an
unevidenced branch; never delete the dormant branch's assets; never
let a stale binary/bridge pair render (era pairing fails closed, and
the refusal names the remedy).

## 5. Snapshot evaluation — 2026-11-16 (P0 entry, for the record)

Filed so Seat 10 and later phases can see what this checklist found on
the day it was adopted. This is a snapshot, not a declaration that
survives D-2.

| ID | State at snapshot | Evidence |
|---|---|---|
| D-0 | **Recorded: provisional branch = Chrome-era live lineage** | P0 board, Decisions (2026-11-16). Live skill is v6.0 on the Chrome-era lineage. |
| D-1 | **Recorded: 6.1 NO-GO** (user decision, 2026-11-16, "Skip 6.1 — launch v7 at P0") | P0 board, Decisions. The frozen-lineage 6.1 train does not run; D1/D2-core/D3-contract/D5-narrowed are authored once in P0 on the live lineage. 6.1 fail-stop is therefore moot unless D-1 is revisited. |
| A-T1 | **NOT FILED** | Remediation wave: Batches 1–2 closed; **acceptance gate still pending at talerender HEAD `47d9ca2`**; the flip has **not** promoted (P0 board, Entry snapshot). No new-film Chrome-free proof PASS report is on file for this gate. |
| A-T2 | **NOT FILED** | No default-flip commit. |
| A-T3 | **NOT MET** | Work-tree and live SKILL.md frontmatter still read `version: 6.0`. |
| A-T4 | **NOT FILED** | No flipped version exists to sync. |
| A-T5 / D-4 | **NOT FILED** | No RADV session record. All native numbers on file are CI lavapipe / VM software Vulkan. |
| B-T1…B-T3 | **NOT DECLARED** | No B declaration is filed at snapshot. (b3-23 notes the on-disk state is "at best" B-like; the P0 D-0 record above is the governing provisional posture until the Phase Integrator files a B evaluation citing a B-T artefact.) |
| C-T1…C-T4 | **NOT MET** | No proof FAIL + stand-down record, no C-T2 unworkability record, no RADV FAIL, no explicit dormancy declaration. **Branch C is not evidenced either** — a provisional Chrome-era planning posture is not a Branch C declaration. |
| **Result** | **No branch (A, B or C) is evidenced at snapshot.** P0 proceeds because P0 is branch-agnostic by design (ROADMAP-V7 §4.3: "Branch sensitivity: none"); any item found branch-sensitive is ejected to its branch phase, not forced through. | — |
