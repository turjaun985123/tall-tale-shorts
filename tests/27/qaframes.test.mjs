// tests/27 — Agent 27 (Visual QA) unit proofs for core/qaframes.ts.
// Run: bun qaframes.test.mjs — no captures (Batch rule 8).
// Covers: gaze residual math (Agent 16's gazeAt as ground truth), trace
// determinism / seek-stability (p0-01 W11 made runnable), sanitising, the
// anomaly scan on synthetic docs with PLANTED defects (exact counts), the
// JSON round-trip of non-finite markers, and the example scene end-to-end.
import {
  traceScene, scanTrace, encodeTrace, sanitizeState, gazeResidualDeg, QA_THRESHOLDS,
} from '../../template/src/core/qaframes.ts';
import { gazeAt } from '../../template/src/core/face.ts';
import { buildTraceSpec } from './example-trace.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);
const eq = (a, b, m) => ok(a === b, `${m} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`);

// ---------------------------------------------------------------------------
// A. gazeResidualDeg vs gazeAt's own mapping. Camera at origin looking
//    down -z... house convention: cam look point defines fwd; place the
//    camera at (0,1.6,7) looking at (0,1,0), subject standing at origin.
// ---------------------------------------------------------------------------
const CAM = { pos: { x: 0, y: 1.6, z: 7 }, look: { x: 0, y: 1, z: 0 } };
const SUBJ = { pos: { x: 0, y: 0, z: 0 }, height: 1.75 };
// Targets are built FROM the camera basis (an independent transcription
// of face.ts §2: fwd = norm(look−pos), right = norm(fwd×up), upv =
// right×fwd) so "dead ahead" means on the camera axis through the head.
{
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const norm = (a) => { const n = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / n, y: a.y / n, z: a.z / n }; };
  const fwd = norm(sub(CAM.look, CAM.pos));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  const head = { x: 0, y: 1.75 * 0.8, z: 0 };
  const at = (r, f) => ({ x: head.x + right.x * r + fwd.x * f, y: head.y + right.y * r + fwd.y * f, z: head.z + right.z * r + fwd.z * f });
  const r1 = gazeAt(SUBJ, at(0, 5), CAM);
  const res1 = gazeResidualDeg(r1);
  near(res1[0], 0, 1e-9, 'A dead-ahead target: yaw residual 0');
  near(res1[1], 0, 1e-9, 'A dead-ahead target: pitch residual 0');
  // a target 50° off-axis in yaw: head covers 20 (at saturation) + pupils
  // 10 → residual = |angle| − 30, measured against gazeAt's own angleDeg.
  const th = 50 * Math.PI / 180;
  const r2 = gazeAt(SUBJ, at(Math.sin(th) * 5, Math.cos(th) * 5), CAM);
  const res2 = gazeResidualDeg(r2);
  near(Math.abs(res2[0]), Math.max(0, Math.abs(r2.angleDeg[0]) - 30), 1e-9, 'A saturated yaw: residual = |angle| − (20 head + 10 pupil)');
  ok(r2.behind === false, 'A 50° target is not behind');
  const behind = gazeAt(SUBJ, at(0, -5), CAM);
  ok(behind.behind === true, 'A target past the head plane reads behind');
}

// ---------------------------------------------------------------------------
// B. Trace determinism + seek stability on the example scene (W11).
// ---------------------------------------------------------------------------
{
  const spec = buildTraceSpec();
  const d1 = traceScene(spec);
  const d2 = traceScene(spec);
  eq(encodeTrace(d1), encodeTrace(d2), 'B two traceScene runs are byte-identical');
  eq(d1.samples.length, 49, 'B 12 s @ 0.25 s step = 49 samples');
  // seek stability: evaluating a char's stateAt late-then-early equals the
  // trace's stored values (no accumulated state anywhere in the chain).
  const finn = spec.chars[0];
  const late = JSON.stringify(sanitizeState(finn.stateAt(9.0)));
  void finn.stateAt(1.0); void finn.stateAt(3.3);
  const lateAgain = JSON.stringify(sanitizeState(finn.stateAt(9.0)));
  eq(lateAgain, late, 'B stateAt(9) is unchanged after seeking backwards');
  const at9 = d1.samples.find((s) => s.t === 9);
  eq(JSON.stringify(at9.chars[0].state), late, 'B trace sample t=9 equals a direct stateAt(9)');
  // introspection flows: the gasp preempts around the 'bird' anchor (5.0).
  const at55 = d1.samples.find((s) => s.t === 5.5);
  ok(at55.chars[0].clips.includes('gasp'), `B clips at t=5.5 include gasp (got ${at55.chars[0].clips.join('+')})`);
  const at2 = d1.samples.find((s) => s.t === 2);
  eq(at2.chars[0].controller, 'walk', 'B controller at t=2 is walk');
  eq(at2.shot, 'S01', 'B shot at t=2 is S01');
  ok(at2.chars[0].stance && (at2.chars[0].stance.side === -1 || at2.chars[0].stance.side === 1), 'B stance sampled while walking');
  ok(d1.drift.finn && d1.drift.finn.contacts.length > 0, 'B drift report attached for the loco char');
  const anomalies = scanTrace(d1);
  const fails = anomalies.filter((a) => a.severity === 'FAIL');
  eq(fails.length, 0, `B example scene scans with 0 FAILs (got ${fails.map((f) => f.detail).join(' | ') || 'none'})`);
}

// ---------------------------------------------------------------------------
// C. sanitizeState: PropFn holds become markers; data survives untouched.
// ---------------------------------------------------------------------------
{
  const fn = () => {};
  const s = sanitizeState({ mood: 'happy', look: [0.5, -0.25], holdR: fn, holdL: null, phase: 3.5 });
  eq(s.holdR, '<fn>', 'C holdR function → "<fn>"');
  eq(s.holdL, null, 'C holdL null stays null');
  eq(JSON.stringify(s.look), '[0.5,-0.25]', 'C look pair preserved');
  eq(s.phase, 3.5, 'C phase preserved');
}

// ---------------------------------------------------------------------------
// D. The scan on synthetic docs with PLANTED defects — exact expectations.
// ---------------------------------------------------------------------------
function docWith(sample, drift = {}) {
  return { kind: 'tt-state-trace', version: 1, duration: 1, step: 0.25, samples: [sample], drift };
}
const baseEnv = { wind: 0.4, gust: 0.1, waterLevel: 0, wavePhase: 1, cloudDrift: 0, lightFlicker: 1, sunAngle: 0, sunElev: 1, rainAmt: 0, snowAmt: 0 };
const charWith = (state, extra = {}) => ({ id: 'x', state, clips: [], ...extra });
const scan1 = (sample, drift) => scanTrace(docWith(sample, drift));

{
  // D1: NaN channel → exactly one nonfinite FAIL.
  const a = scan1({ t: 0.5, chars: [charWith({ blink: NaN })], env: baseEnv });
  eq(a.length, 1, 'D1 one anomaly for NaN blink');
  ok(a[0].kind === 'nonfinite' && a[0].severity === 'FAIL' && a[0].channel === 'blink', 'D1 it is the nonfinite FAIL on blink');
  // D2: look beyond ±1 → range FAIL.
  const b = scan1({ t: 0.5, chars: [charWith({ look: [1.7, 0] })], env: baseEnv });
  ok(b.some((x) => x.kind === 'range' && x.severity === 'FAIL' && x.channel === 'look[0]'), 'D2 look[0]=1.7 → range FAIL');
  // D3: squash −1.2 → hard FAIL (the drawn y-scale 1+squash inverts —
  // squash is a 0-based delta, toon.ts:192/282); lean 80 → soft WARN.
  const c = scan1({ t: 0.5, chars: [charWith({ squash: -1.2, lean: 80 })], env: baseEnv });
  ok(c.some((x) => x.channel === 'squash' && x.severity === 'FAIL'), 'D3 squash=-1.2 → FAIL');
  ok(c.some((x) => x.channel === 'lean' && x.severity === 'WARN'), 'D3 lean=80 → WARN');
  eq(c.filter((x) => x.severity === 'FAIL').length, 1, 'D3 exactly one FAIL');
  // D3b: squash 0 is NEUTRAL in this engine (reactCue/moodCue rest) → clean.
  eq(scan1({ t: 0.5, chars: [charWith({ squash: 0 })], env: baseEnv }).length, 0, 'D3b squash=0 → clean (0-based delta)');
  // D4: env rainAmt out of its clamped range → FAIL (a custom envAt lying).
  const d = scan1({ t: 0.5, chars: [charWith({})], env: { ...baseEnv, rainAmt: 1.4 } });
  ok(d.some((x) => x.channel === 'env.rainAmt' && x.severity === 'FAIL'), 'D4 rainAmt=1.4 → FAIL');
  // D5: gaze — behind → FAIL; residual 31° → FAIL; residual 12° → WARN; 5° → clean.
  const g = (residualDeg, behind = false) => scan1({ t: 1, chars: [charWith({}, { gaze: { angleDeg: [40, 0], headTurn: 1, look: [1, 0], residualDeg, behind } })], env: baseEnv });
  ok(g([0, 0], true).some((x) => x.kind === 'gaze' && x.severity === 'FAIL'), 'D5 behind → gaze FAIL');
  ok(g([31, 0]).some((x) => x.kind === 'gaze' && x.severity === 'FAIL'), 'D5 residual 31° → FAIL');
  const w = g([12, 0]);
  ok(w.length === 1 && w[0].severity === 'WARN', 'D5 residual 12° → single WARN');
  eq(g([5, 0]).length, 0, 'D5 residual 5° → clean');
  // D6: drift — 95 units → FAIL; 20 → WARN; 4 (native wobble) → clean.
  const dr = (u) => scan1({ t: 0, chars: [charWith({})], env: baseEnv },
    { x: { maxDriftM: u * 0.0034, maxDriftUnits: u, contacts: [{ segment: 0, side: -1, t0: 0, t1: 1, driftM: u * 0.0034, driftUnits: u }] } });
  ok(dr(95).some((x) => x.kind === 'drift' && x.severity === 'FAIL'), 'D6 drift 95u → FAIL');
  ok(dr(20).some((x) => x.kind === 'drift' && x.severity === 'WARN'), 'D6 drift 20u → WARN');
  eq(dr(4).length, 0, 'D6 drift 4u → clean');
  // D7: thresholds are the exported defaults.
  eq(QA_THRESHOLDS.driftWarnUnits, 12, 'D7 default drift WARN = 12 units');
  eq(QA_THRESHOLDS.gazeFailDeg, 25, 'D7 default gaze FAIL = 25°');
}

// ---------------------------------------------------------------------------
// E. JSON round-trip: a NaN survives encodeTrace as a marker and the scan
//    still convicts it after parsing (disk never launders defects).
// ---------------------------------------------------------------------------
{
  const doc = docWith({ t: 0.25, chars: [charWith({ talk: NaN, blink: Infinity })], env: baseEnv });
  const text = encodeTrace(doc);
  ok(text.includes('"NaN"') && text.includes('"Infinity"'), 'E markers written into the JSON');
  const back = JSON.parse(text);
  const a = scanTrace(back);
  eq(a.filter((x) => x.kind === 'nonfinite').length, 2, 'E both nonfinite channels convicted after round-trip');
}

console.log(`\nqaframes.test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
