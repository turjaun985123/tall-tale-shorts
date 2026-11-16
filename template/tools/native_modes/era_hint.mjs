// era_hint.mjs — era-pairing error surface for a missing telemetry verdict.
// CHROME-REPLACEMENT WAVE, Batch 1, Seat 10 (CR-B1-10).
//
// REMEDIATION Batch 2, Seat R2-02 (PATCH CANDIDATE — not yet landed):
// classification extended for the REMEDIATION-CONTRACTS §1.4 failure
// taxonomy. Two new named classes, both classified from positive
// evidence only, both checked BEFORE the older buckets they used to
// fall into:
//   (a) LEGACY-GUARD refusal — exit 3 + the binary's own guard text
//       ("film data is not staged by the legacy driver (missing
//       anchors: …); bridge it with driver: scene-sequence"). Before
//       this patch the guard text matched DATA_REFUSED_MARKER and got
//       the generic re-bridge remedy, which never names the driver
//       field the guard itself prescribes.
//   (b) CURRENT-BINARY PANIC — exit 101 (the Rust panic exit code)
//       with no stale evidence. Before this patch a 101 fell into the
//       generic bucket, whose text offers era mismatch as a named
//       cause and prints the provisioning remedy — exactly the wrong
//       remedy for a panic: post-§1.4, unstageable data must fail
//       with the exit-3 guard, so a remaining 101 from a current
//       binary is an engine defect, not an era problem.
//
// VERIFIED GAP (from code, 2026-11-15): when the gate finds no verdict line,
// capture_native.mjs's runTelemetry() fails with exactly:
//
//   "film telemetry produced no verdict line (binary <how>) — treated as a
//    FAILED gate. Exit 3 means the film data could not be read (the reason
//    is on stderr, above); exit 2 usually means the binary predates
//    --film-telemetry — use a current CI artifact."
//
// That names a cause ("predates --film-telemetry") and gestures at a remedy
// ("use a current CI artifact"), but it does NOT name the provisioning
// remedy the contract requires: it never mentions TALERENDER_BIN, never
// gives the CI download commands, and never warns that the repo-checkout
// discovery slot is the usual stale source (CAPTURE-NATIVE.md, Prerequisite
// 1 + "Era pairing"). An operator hitting the stale-binary wall — the exact
// failure of every local dry run in the adoption wave — gets no actionable
// next step from the adapter itself. This module supplies that message.
//
// Wiring (lead, see CR-B1-10-ADAPTER.md): in runTelemetry(), replace the
// final fail(...) for the no-verdict case with
//   fail(eraHintMessage({ status, signal, bin, via, stdout, stderr }))
// keeping the fail-closed semantics identical — this module changes only
// the TEXT, never the verdict.
//
// Node builtins only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const STALE_MARKER = 'unknown argument: --film-telemetry';
export const VERDICT_OK = 'FILM TELEMETRY: CHECK OK';
export const VERDICT_FAILED = 'FILM TELEMETRY: CHECK FAILED';

// Does this telemetry output contain a verdict line at all?
export function hasVerdictLine(stdout = '') {
  return String(stdout).split('\n').some((l) => l.startsWith(VERDICT_OK) || l.startsWith(VERDICT_FAILED));
}

// Classify a telemetry run that produced NO verdict line.
//   { status, signal, stdout, stderr } — spawnSync-shaped.
// Returns null when a verdict line IS present (not this module's case),
// otherwise { stale, dataRefused, legacyGuard, panicked, how } where
// `stale` is true only on positive evidence of an era mismatch: exit 2,
// or the binary's own "unknown argument: --film-telemetry" complaint on
// either stream. Other no-verdict runs (exit 3 = data unreadable, a
// signal, a crash) are NOT labelled stale — they are reported as
// no-verdict with the stale check offered as one named possibility,
// never asserted. `legacyGuard` and `panicked` (R2-02) are likewise
// positive-evidence only: the guard's own text on either stream, and
// the Rust panic exit code 101, respectively.
export const DATA_REFUSED_MARKER = 'film telemetry failed:';

// REMEDIATION-CONTRACTS §1.4 legacy-entry guard (talerender film.rs
// `legacy_anchor_guard`): the exact refusal phrase the binary prints
// (via main.rs as "film telemetry failed: <this phrase> …"). Verified
// live 2026-11-16 against the local binary + the Lighthouse Cat film:
// exit 3, 17 missing anchors named. The full guard line continues
// "; bridge it with driver: scene-sequence (see
// REMEDIATION-CONTRACTS §1)" — both halves are required so a partial
// quote or a paraphrase in some other message cannot trigger the class.
export const LEGACY_GUARD_MARKER = 'film data is not staged by the legacy driver';
export const LEGACY_GUARD_DRIVER_MARKER = 'driver: scene-sequence';

// Exit 101 is the Rust runtime's panic exit code. The named defect
// class for a current-era binary that panics on a film.
export const PANIC_EXIT = 101;
export const PANIC_CLASS = 'current-binary panic — engine defect, not an era problem';

export function classifyNoVerdict({ status = null, signal = null, stdout = '', stderr = '' } = {}) {
  if (hasVerdictLine(stdout)) return null;
  const combined = `${stdout}\n${stderr}`;
  const stale = status === 2 || combined.includes(STALE_MARKER);
  // Positive evidence the binary READ the call and refused the DATA
  // (CR-B3-04): the binary's own refusal line. A data refusal is not an
  // era problem — provisioning a different binary cannot fix it; the
  // remedy is re-bridging. Checked independently of `stale`: a refusal
  // line from a current binary is the common case.
  const dataRefused = combined.includes(DATA_REFUSED_MARKER);
  // R2-02: the §1.4 legacy-entry guard is a SPECIFIC data refusal, not
  // the generic one — its text names the missing anchors and prescribes
  // the scene-sequence driver. It also contains DATA_REFUSED_MARKER
  // (main.rs prefixes it), so eraHintMessage must test it FIRST.
  const legacyGuard = combined.includes(LEGACY_GUARD_MARKER) && combined.includes(LEGACY_GUARD_DRIVER_MARKER);
  // R2-02: a panic is exit 101. Whether it is the CURRENT-binary defect
  // class additionally requires no stale evidence — that decision is
  // made in eraHintMessage (panicked && !stale), mirroring the
  // dataRefused && !stale pattern below.
  const panicked = status === PANIC_EXIT;
  const how = status === null ? `killed by signal ${signal || '?'}` : `exit ${status}`;
  return { stale, dataRefused, legacyGuard, panicked, how };
}

// The re-bridge remedy for refused film data (stale or malformed bridge).
export function rebridgeRemedy() {
  return [
    'Re-bridge the project so its film data matches the current binary era:',
    '  - pre-adoption or stale-bridge projects: python3 scripts/retrofit.py <project> (skill scripts/)',
    '  - or rebuild the bridge from the project\'s own data: tools/bridge/build_bridge.py (talerender repo), then package it into the project',
    'Then re-run the same command. Provisioning a different binary does not fix refused data.',
  ].join('\n');
}

// The bridge remedy for the §1.4 legacy-entry guard (R2-02): the film
// was routed to the legacy Onoda staging driver — its manifest carries
// no "driver" field (§1.3) — but its data does not carry the legacy
// driver's fixed anchor set. The remedy is the one the guard itself
// prescribes: re-bridge so the manifest selects the generic driver.
export function legacyGuardRemedy() {
  return [
    'Re-bridge the film so its manifest selects the generic scene-sequence driver (REMEDIATION-CONTRACTS §1):',
    '  - rebuild the bridge with tools/bridge/build_bridge.py (talerender repo), which emits "driver": "scene-sequence" in the film manifest (film.json) for films it bridges from scene data (§1.5), then package the rebuilt bridge into the project;',
    '  - verify the project\'s film manifest contains "driver": "scene-sequence" — a manifest with no driver field routes to the legacy driver by design (§1.3), and the legacy driver can only stage the one film whose anchor set it was written for.',
    'Then re-run the same command. Provisioning a different binary does not fix a legacy-guard refusal: the binary is current — it read the data, named the missing anchors, and prescribed this remedy itself.',
  ].join('\n');
}

// The remedy for a current-binary panic (R2-02): there is NO operator
// remedy. A panic is a missing named error in the binary — report it
// as an engine defect with the evidence a maintainer needs. This text
// deliberately does NOT call provisioningRemedy() and does NOT offer
// any fallback: re-provisioning cannot fix a defect in the current
// binary, and there is no second renderer to fall back to (the Chrome
// backend is retired; §0).
export function panicRemedy(binPath = null) {
  return [
    'Report the defect — there is no operator remedy for a panic, and re-running with the same binary and the same data will panic the same way:',
    '  - preserve the binary\'s full output above, including the panic line ("thread \'main\' panicked at <file>:<line>: …") — that location is the defect report\'s key evidence;',
    '  - record the exact command, the film directory it was pointed at, and the binary path' + (binPath ? ` (${binPath})` : '') + ';',
    '  - file it against turjaun985123/talerender as an engine defect: a panic on film data is a missing named error in the binary (post-§1.4, unstageable data must fail with the exit-3 legacy-guard message, never a panic).',
    'Do NOT re-provision the binary or point TALERENDER_BIN at another build as a fix, do NOT re-bridge the project as a fix, and do NOT fall back to another renderer or render past the gate — none of those addresses a defect in the current binary.',
  ].join('\n');
}

// The provisioning remedy, verbatim in the shape of CAPTURE-NATIVE.md
// Prerequisite 1 (the repo runbook's commands). TALERENDER_BIN is named
// because an explicit TALERENDER_BIN is never second-guessed by discovery —
// it is the one remedy that cannot be silently overridden by a stale file
// sitting in a discovery slot.
export function provisioningRemedy(binPath = null) {
  return [
    'Provision a current binary from a green CI run of turjaun985123/talerender and point TALERENDER_BIN at it:',
    '  gh run list --repo turjaun985123/talerender --workflow CI --limit 5',
    '  gh run download <run-id> --repo turjaun985123/talerender -n talerender-binary -D ~/talerender-bin',
    '  chmod +x ~/talerender-bin/talerender',
    '  export TALERENDER_BIN=~/talerender-bin/talerender',
    'Do not rely on the repo-checkout discovery slot (~/workspace/talerender/talerender): it holds whatever build happens to sit in the checkout and was a stale pre-gate build in every local run of the integration wave.',
    ...(binPath ? [`Binary used for this run: ${binPath}`] : []),
  ].join('\n');
}

// Build the full fail() message for the no-verdict case. Returns null when
// a verdict line is present (the caller is in the wrong branch).
export function eraHintMessage({ status = null, signal = null, stdout = '', stderr = '', bin = null, via = null } = {}) {
  const c = classifyNoVerdict({ status, signal, stdout, stderr });
  if (!c) return null;
  const viaNote = via ? ` (via ${via})` : '';
  if (c.legacyGuard && !c.stale) {
    return [
      `film telemetry produced no verdict line (binary ${c.how}) — treated as a FAILED gate.`,
      `Symptom: legacy-guard refusal — the talerender binary${viaNote} read the film data and refused it by name: "${LEGACY_GUARD_MARKER} (missing anchors: …); bridge it with ${LEGACY_GUARD_DRIVER_MARKER}" (the missing anchor names are listed in the output above). The film's manifest selects no generic driver, so it was routed to the legacy staging driver, which consumes one fixed anchor set; this film's data does not carry that set, so the current binary refuses it with a named error (REMEDIATION-CONTRACTS §1.4) instead of panicking. The binary is era-current — this is not a stale binary and not generic data corruption.`,
      'Remedy: ' + legacyGuardRemedy(),
    ].join('\n');
  }
  if (c.panicked && !c.stale) {
    return [
      `film telemetry produced no verdict line (binary ${c.how}) — treated as a FAILED gate.`,
      `Defect class: ${PANIC_CLASS}.`,
      `Symptom: the talerender binary${viaNote} panicked (exit ${PANIC_EXIT} is the Rust panic exit code) while reading or staging this film — the binary itself crashed on a case it should have handled with a named error. Post-remediation (REMEDIATION-CONTRACTS §1.4), film data the legacy driver cannot stage fails with the exit-3 legacy-guard message, never a panic; a panic from a current-era binary is therefore a defect in the binary, not an era mismatch and not a bridge problem.`,
      'Remedy: ' + panicRemedy(bin),
    ].join('\n');
  }
  if (c.dataRefused && !c.stale) {
    return [
      `film telemetry produced no verdict line (binary ${c.how}) — treated as a FAILED gate.`,
      `Symptom: the talerender binary${viaNote} refused the film data — its refusal reason ("${DATA_REFUSED_MARKER} …") is in the output above. The binary is era-current enough to judge the data; the DATA is stale or malformed for this binary (the classic case is a bridge packaged by an older generation: missing F2 fields, flat plates.json).`,
      'Remedy: ' + rebridgeRemedy(),
    ].join('\n');
  }
  if (c.stale) {
    return [
      `film telemetry produced no verdict line (binary ${c.how}) — treated as a FAILED gate.`,
      `Symptom: era mismatch — the talerender binary${viaNote} predates the film gate: it does not recognise --film-telemetry (a current binary answers the telemetry call with a "FILM TELEMETRY: CHECK OK / CHECK FAILED" line; this one produced none). The binary and the project's bridge data must come from compatible repo states; a stale binary renders nothing rather than rendering wrong frames.`,
      'Remedy: ' + provisioningRemedy(bin),
      'Then re-run the same command. There is no flag to render past a failed gate.',
    ].join('\n');
  }
  return [
    `film telemetry produced no verdict line (binary ${c.how}) — treated as a FAILED gate.`,
    'Exit 3 means the film data could not be read (the reason is on stderr, above); a crash or signal means the binary itself failed — check the output above first.',
    `One other named cause is an era mismatch (a stale binary that predates --film-telemetry). Verify currency before re-running:  "$TALERENDER_BIN" --film-telemetry 2>&1 | grep -q '${STALE_MARKER}' && echo STALE || echo OK`,
    'If the binary is stale, the remedy is: ' + provisioningRemedy(bin),
  ].join('\n');
}

export default eraHintMessage;

// ---------------------------------------------------------------------
// Self-test: node tools/native_modes/era_hint.mjs --self-test
// Fixtures only (no binary is executed); exits 0 on PASS, 1 on FAIL.
// ---------------------------------------------------------------------
export function runSelfTest(log = console.log) {
  let failures = 0;
  const check = (name, cond, detail = '') => {
    log(`era-hint self-test: ${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` — ${detail}`}`);
    if (!cond) failures++;
  };
  // Sanity: the fixtures dir is a temp dir, proving nothing here touches a project.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'era-hint-test-'));
  try {
    const stale = eraHintMessage({ status: 2, stdout: '', stderr: `talerender: ${STALE_MARKER}`, bin: '/fixtures/talerender', via: 'TaleRender repo checkout' });
    check('stale fixture (exit 2 + unknown-argument) yields a message', typeof stale === 'string');
    check('stale message names the symptom (era mismatch / predates the film gate)', /era mismatch/.test(stale) && /predates the film gate/.test(stale));
    check('stale message names TALERENDER_BIN as the remedy', /export TALERENDER_BIN=/.test(stale));
    check('stale message gives the CI provisioning commands', /gh run download <run-id> --repo turjaun985123\/talerender -n talerender-binary/.test(stale));
    check('stale message warns against the repo-checkout slot', /repo-checkout discovery slot/.test(stale));
    check('stale classification is positive-evidence only', classifyNoVerdict({ status: 2, stdout: '', stderr: '' })?.stale === true && classifyNoVerdict({ status: 3, stdout: '', stderr: 'cannot read film data' })?.stale === false);

    const generic = eraHintMessage({ status: 3, stdout: '', stderr: 'cannot read film data: No such file or directory', bin: '/fixtures/talerender' });
    check('exit-3 fixture: message keeps the data-cause explanation', /Exit 3 means the film data could not be read/.test(generic));
    check('exit-3 fixture: stale offered as a check, not asserted', /One other named cause is an era mismatch/.test(generic) && /Verify currency/.test(generic));
    check('exit-3 fixture: remedy still names TALERENDER_BIN', /TALERENDER_BIN/.test(generic));

    const refused = eraHintMessage({ status: 3, stdout: '', stderr: 'film telemetry failed: film data: missing calendarYears', bin: '/fixtures/talerender' });
    check('data-refused fixture: classified as data refusal, not stale', classifyNoVerdict({ status: 3, stdout: '', stderr: 'film telemetry failed: x' })?.dataRefused === true);
    check('data-refused fixture: message names the data as the problem', /refused the film data/.test(refused) && /the DATA is stale or malformed/.test(refused));
    check('data-refused fixture: remedy is re-bridging, not provisioning', /retrofit\.py/.test(refused) && /Provisioning a different binary does not fix refused data/.test(refused));

    const sig = eraHintMessage({ status: null, signal: 'SIGKILL', stdout: '', stderr: '' });
    check('signal fixture: how is reported as killed-by-signal', /killed by signal SIGKILL/.test(sig));

    // --- R2-02 additions: legacy-guard (exit 3) + panic (exit 101) ---
    // Fixture text is the binary's VERBATIM guard line, captured live
    // 2026-11-16: local binary --film-telemetry on the Lighthouse Cat
    // film (exit 3, 17 anchors named).
    const GUARD_LINE = 'film telemetry failed: film data is not staged by the legacy driver (missing anchors: bookseller9, coconuts6, commander8, decades6, flew9, found7, loyal11, message3, never2, only8, order10, refused7, surrender2, surrendered10, thought4, trick4, years0); bridge it with driver: scene-sequence (see REMEDIATION-CONTRACTS §1)';
    const guard = eraHintMessage({ status: 3, stdout: '', stderr: GUARD_LINE, bin: '/fixtures/talerender' });
    check('legacy-guard fixture: classified legacyGuard, not merely dataRefused', classifyNoVerdict({ status: 3, stdout: '', stderr: GUARD_LINE })?.legacyGuard === true && classifyNoVerdict({ status: 3, stdout: '', stderr: GUARD_LINE })?.stale === false);
    check('legacy-guard fixture: message names the legacy-guard refusal', /legacy-guard refusal/.test(guard) && /not staged by the legacy driver/.test(guard));
    check('legacy-guard fixture: remedy is re-bridge with driver: scene-sequence', /"driver": "scene-sequence"/.test(guard) && /build_bridge\.py/.test(guard));
    check('legacy-guard fixture: remedy is NOT provisioning', !/gh run download/.test(guard) && /Provisioning a different binary does not fix a legacy-guard refusal/.test(guard));
    check('legacy-guard classification needs both guard markers (no partial-quote trigger)', classifyNoVerdict({ status: 3, stdout: '', stderr: 'film data is not staged by the legacy driver' })?.legacyGuard === false);

    const panic = eraHintMessage({ status: 101, stdout: '', stderr: "thread 'main' panicked at src/film.rs:3726:9: no entry found for key", bin: '/fixtures/talerender' });
    check('panic fixture (exit 101): classified panicked, not stale', classifyNoVerdict({ status: 101, stdout: '', stderr: "thread 'main' panicked" })?.panicked === true && classifyNoVerdict({ status: 101, stdout: '', stderr: "thread 'main' panicked" })?.stale === false);
    check('panic fixture: message names the defect class', /current-binary panic \u2014 engine defect, not an era problem/.test(panic));
    check('panic fixture: remedy is report-the-defect', /Report the defect/.test(panic) && /engine defect/.test(panic) && /panicked at/.test(panic));
    check('panic fixture: remedy does NOT provision or fall back', !/gh run download/.test(panic) && !/export TALERENDER_BIN=/.test(panic) && /Do NOT re-provision/.test(panic) && /do NOT fall back/i.test(panic));
    check('panic fixture: generic stale-as-possibility text is gone', !/One other named cause is an era mismatch/.test(panic));
    check('panic + stale evidence stays stale (current-era qualifier)', /era mismatch/.test(eraHintMessage({ status: 101, stdout: '', stderr: `talerender: ${STALE_MARKER}` }) || ''));

    check('verdict present is not this module\u2019s case (null)', eraHintMessage({ status: 0, stdout: 'FILM TELEMETRY: CHECK OK\n' }) === null && classifyNoVerdict({ status: 1, stdout: 'FILM TELEMETRY: CHECK FAILED (x)\n' }) === null);
    check('hasVerdictLine matches the adapter\u2019s exact prefixes', hasVerdictLine('FILM TELEMETRY: CHECK OK') && hasVerdictLine('x\nFILM TELEMETRY: CHECK FAILED (a)') && !hasVerdictLine('CHECK OK'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  log(`era-hint self-test: ${failures === 0 ? 'PASS' : `FAIL (${failures} failing)`}`);
  return failures === 0 ? 0 : 1;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  if (process.argv.includes('--self-test')) process.exitCode = runSelfTest();
  else { console.error('era-hint: this module is imported by capture_native.mjs; run it directly only as: node tools/native_modes/era_hint.mjs --self-test'); process.exitCode = 2; }
}
