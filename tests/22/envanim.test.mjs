// envanim.test.mjs — Agent 22 (environment + weather animation) unit proofs.
// Run: bun tests/22/envanim.test.mjs   (from the skill root)
// Idiom follows tests/14/secondary.test.mjs: pass/fail counters, ok/near.
import {
  windField, treeSway, waterShimmer, waves, rain, snowFall, cloudDrift,
  fireFlicker, dayCycle, envStateAt, evalEnvClip, envClipState,
  blendEnvStates, smoothNoise, REST_ENV_STATE,
} from '../../template/src/core/envanim.ts';
import { exampleEnvAt, EXAMPLE_STILL, STILL_CLIP } from './example-env.ts';

let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };
const near = (name, a, b, tol) => ok(`${name} (got ${a}, want ${b} ±${tol})`, Math.abs(a - b) <= tol);
const TAU = Math.PI * 2;
const wrapPi = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const finiteDeep = (v) => {
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(finiteDeep);
  if (v && typeof v === 'object') return Object.values(v).every(finiteDeep);
  return true;
};
const SAMPLE_T = [0, 0.37, 1.5, 4.2, 9.99, 33.3, 61.7, 250.5];

// ---------------------------------------------------------- THE STILL LAW
// intensity / wind 0 == the v5 static scene, exactly, at every t.
{
  let still = true;
  for (const t of [...SAMPLE_T, -12.5, 1e6]) {
    const s = treeSway(t, 3, { wind: 0 });
    if (s.bend !== 0 || s.bendZ !== 0 || s.lean !== 0 || s.osc !== 0) still = false;
    const wf = windField(t, { wind: 0 });
    if (wf.speed !== 0 || wf.phase !== 0) still = false;
    const ws = waterShimmer(t, 5, { wind: 0 });
    if (ws.level !== 0 || ws.sparkle !== 0) still = false;
    const wv = waves(t, { wind: 0 });
    if (wv.advance !== 0 || wv.level !== 0) still = false;
    const cd = cloudDrift(t, { wind: 0 });
    if (cd.speed !== 0 || cd.offsets.some((o) => o !== 0)) still = false;
  }
  ok('still: wind 0 freezes sway/water/waves/clouds exactly', still);

  ok('still: rain intensity 0 → zero active drops', rain(3.3, { intensity: 0 }).active === 0 && rain(3.3, { intensity: 0 }).drops.length === 0);
  ok('still: snow intensity 0 → zero active flakes', snowFall(3.3, { intensity: 0 }).active === 0);

  let fireStill = true;
  for (const t of SAMPLE_T) { const f = fireFlicker(t, { intensity: 0, base: 2.5 }); if (f.level !== 2.5 || f.warmth !== 0) fireStill = false; }
  ok('still: fire intensity 0 → level === base, warmth === 0, all t', fireStill);

  const frozen1 = dayCycle(3, {});
  const frozen2 = dayCycle(97.5, {});
  ok('still: dayCycle dayLength 0 is frozen', JSON.stringify(frozen1) === JSON.stringify(frozen2));

  let envStill = true;
  for (const t of SAMPLE_T) {
    const e = envStateAt(t, { wind: 0, rain: 0, snow: 0, fire: 0 });
    if (e.wind !== 0 || e.gust !== 0 || e.waterLevel !== 0 || e.cloudDrift !== 0 ||
        e.rainAmt !== 0 || e.snowAmt !== 0 || e.lightFlicker !== 1 || e.wavePhase !== 0) envStill = false;
  }
  ok('still: envStateAt zeroed params == REST channels (sun frozen separately)', envStill);
  ok('still: REST_ENV_STATE is the documented still record', REST_ENV_STATE.lightFlicker === 1 && REST_ENV_STATE.wind === 0);
  ok('still: example scene (still params + still clip) is all-zero motion', (() => {
    const ex = exampleEnvAt(7.7, EXAMPLE_STILL, STILL_CLIP);
    return ex.trees.every((a) => a.bend === 0 && a.bendZ === 0) && ex.foam.every((f) => f === 0) &&
      ex.cloudOffsets.every((o) => o === 0) && ex.rain.active === 0 && ex.seaLevel === 0;
  })());
}

// ---------------------------------------------------------- DETERMINISM + SHUFFLED EVAL
// Pure functions of (t, params, seed): evaluating in any order gives the
// same values as evaluating in time order — the capture seek model.
{
  const probes = [];
  for (const t of [0.5, 2.25, 7.75, 13.1, 42.42, 99.99]) {
    probes.push(
      ['windField', () => windField(t, {}, 3)],
      ['treeSway', () => treeSway(t, 2, {})],
      ['waterShimmer', () => waterShimmer(t, 1.5, {})],
      ['waves', () => waves(t, {})],
      ['rain', () => rain(t, { intensity: 0.8 })],
      ['snowFall', () => snowFall(t, { intensity: 0.8 })],
      ['cloudDrift', () => cloudDrift(t, {})],
      ['fireFlicker', () => fireFlicker(t, {})],
      ['dayCycle', () => dayCycle(t, { dayLength: 48 })],
      ['envStateAt', () => envStateAt(t, { rain: 0.4, fire: 0.7, dayLength: 48 })],
    );
  }
  const inOrder = probes.map(([n, f]) => [n, JSON.stringify(f())]);
  // deterministic shuffle (LCG) — evaluate backwards/randomly, compare exact
  let s = 12345;
  const idx = probes.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = s % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const shuffled = new Array(probes.length);
  for (const i of idx) shuffled[i] = JSON.stringify(probes[i][1]());
  ok('determinism: shuffled evaluation is byte-identical to in-order', inOrder.every(([n, v], i) => shuffled[i] === v));
  ok('determinism: repeat call identical', JSON.stringify(envStateAt(5.5, { rain: 1 })) === JSON.stringify(envStateAt(5.5, { rain: 1 })));
  ok('determinism: different seed = different weather', JSON.stringify(windField(9, { seed: 1 })) !== JSON.stringify(windField(9, { seed: 2 })));
}

// ---------------------------------------------------------- SPATIAL PHASE COHERENCE
// Nearby trees share the gust front; distant trees decorrelate. Measured
// on windField's phase (treeSway adds only ±0.175 rad of per-tree jitter).
{
  let adjSum = 0, farSum = 0, n = 0;
  for (let t = 20; t < 400; t += 9.7) {
    const p0 = windField(t, {}).phase;
    adjSum += Math.abs(wrapPi(windField(t, {}, 2.2).phase - p0));
    farSum += Math.abs(wrapPi(windField(t, {}, 80).phase - p0));
    n++;
  }
  const adjMean = adjSum / n, farMean = farSum / n;
  console.log(`  phase coherence: adjacent(2.2 m) mean |Δphase| = ${adjMean.toFixed(3)} rad; far(80 m) = ${farMean.toFixed(3)} rad`);
  ok('coherence: adjacent trees phase-locked (mean |Δ| < 0.45 rad)', adjMean < 0.45);
  ok('coherence: far trees decorrelate (mean |Δ| > 2.5× adjacent)', farMean > 2.5 * adjMean);
}

// ---------------------------------------------------------- RAIN CYCLE WRAPAROUND
// Within a cycle y rises monotonically; at the wrap it re-enters at the
// top (y→0) and the cycle counter steps by exactly 1 — infinite rain,
// no state, no popping mid-frame.
{
  const opts = { intensity: 1, drops: 40 };
  let prev = rain(0, opts).drops[0];
  let wraps = 0, mono = true, cycStep = true;
  for (let t = 0.002; t < 8; t += 0.002) {
    const d = rain(t, opts).drops[0];
    if (d.y < prev.y - 0.5) { wraps++; if (d.cycle !== prev.cycle + 1) cycStep = false; }
    else if (d.y < prev.y - 1e-9) mono = false;
    prev = d;
  }
  ok(`rain: drop 0 wrapped ${wraps} times in 8 s (>= 3)`, wraps >= 3);
  ok('rain: y monotonic within a cycle', mono);
  ok('rain: cycle counter steps by exactly 1 at each wrap', cycStep);

  let bounds = true;
  for (const t of SAMPLE_T) {
    const f = rain(t, { intensity: 0.65, drops: 90 });
    if (f.active !== Math.round(0.65 * 90)) bounds = false;
    if (Math.abs(f.slant) > 0.5 + 1e-9) bounds = false;
    for (const d of f.drops) {
      if (!(d.x >= 0 && d.x <= 1 && d.y >= 0 && d.y <= 1 && d.alpha > 0 && d.alpha <= 1 && d.len > 0)) bounds = false;
    }
  }
  ok('rain: active count, slant and per-drop bounds hold', bounds);
}

// ---------------------------------------------------------- SNOW BOUNDS + DRIFT
{
  let bounds = true;
  for (const t of SAMPLE_T) {
    const f = snowFall(t, { intensity: 0.5, flakes: 70 });
    if (f.active !== 35) bounds = false;
    for (const fl of f.flakes) {
      if (!(fl.x >= -0.07 - 1e-9 && fl.x <= 1.07 + 1e-9 && fl.y >= 0 && fl.y < 1 && fl.r >= 1.2 && fl.r <= 3.5)) bounds = false;
    }
  }
  ok('snow: active count and per-flake bounds hold (wrap margin band included)', bounds);
  const calm = snowFall(30, { wind: 0, intensity: 1 }).flakes.map((f) => f.x);
  const blown = snowFall(30, { wind: 1, intensity: 1 }).flakes.map((f) => f.x);
  const moved = calm.filter((x, i) => Math.abs(wrapPi((blown[i] - x) * TAU) / TAU) > 0.02 || Math.abs(blown[i] - x) > 0.02).length;
  ok(`snow: wind moves the field (${moved}/${calm.length} flakes displaced at t=30)`, moved > calm.length * 0.6);
}

// ---------------------------------------------------------- BOUNDED OUTPUTS (sweeps)
{
  let windOk = true, prevPhase = -Infinity, monoPhase = true;
  for (let t = 0; t < 600; t += 0.37) {
    const wf = windField(t, { wind: 0.8 });
    if (!(wf.speed >= 0 && wf.speed <= 0.8 && wf.gust >= 0 && wf.gust <= 1)) windOk = false;
    if (!(wf.phase > prevPhase)) monoPhase = false;
    prevPhase = wf.phase;
  }
  ok('wind: speed in [0, wind], gust in [0, 1] over a 600 s sweep', windOk);
  ok('wind: phase strictly increases (gustFloor > 0)', monoPhase);

  let swayOk = true, rmsLo = 0, rmsHi = 0, nS = 0;
  for (let t = 0; t < 200; t += 0.41) {
    const s = treeSway(t, 1, { wind: 1, gustiness: 1, maxBend: 0.06 });
    if (Math.abs(s.bend) > 1.8 * 0.06 + 1e-9 || Math.abs(s.bendZ) > 0.3 * 0.06 + 1e-9) swayOk = false;
    rmsLo += treeSway(t, 1, { wind: 0.8, stiffness: 0.4 }).bend ** 2;
    rmsHi += treeSway(t, 1, { wind: 0.8, stiffness: 3 }).bend ** 2;
    nS++;
  }
  ok('sway: |bend| <= 1.8·maxBend, |bendZ| <= 0.3·maxBend in a full gale', swayOk);
  ok(`sway: flexible trees bend more than stiff ones (RMS ${(Math.sqrt(rmsLo / nS)).toFixed(4)} > ${(Math.sqrt(rmsHi / nS)).toFixed(4)})`, rmsLo > rmsHi);

  let fireOk = true, waterOk = true, waveOk = true;
  for (let t = 0; t < 300; t += 0.29) {
    const f = fireFlicker(t, { intensity: 0.9, base: 2 });
    if (!(f.level >= 2 * (1 - 0.35 * 0.9) - 1e-9 && f.level <= 2 * (1 + 0.35 * 0.9) + 1e-9 && Math.abs(f.warmth) <= 0.55 * 0.9 + 1e-9)) fireOk = false;
    const ws = waterShimmer(t, 2.5, { wind: 1 });
    if (Math.abs(ws.level) > 0.05 + 1e-9 || ws.sparkle < 0 || ws.sparkle > 1) waterOk = false;
    const wv = waves(t, { wind: 1 });
    if (!(wv.advance >= 0 && wv.advance <= 0.4)) waveOk = false;
  }
  ok('fire: level within base·(1 ± 0.35·intensity), warmth bounded', fireOk);
  ok('water: |level| <= waveAmp, sparkle in [0, 1]', waterOk);
  ok('waves: advance in [0, maxFoam]', waveOk);

  let noiseOk = true;
  for (let u = -50; u < 500; u += 0.613) { const v = smoothNoise(u, 3); if (!(v >= -1 && v <= 1)) noiseOk = false; }
  ok('smoothNoise: bounded [-1, 1], negative-u safe', noiseOk);
}

// ---------------------------------------------------------- WATER / WIND PHASE LOCK
// The water's dominant term is sin(windPhase · coupling): correlation
// with the wind phase must be high — flags, trees and water agree.
{
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, n = 0;
  for (let t = 0; t < 120; t += 0.4) {
    const x = Math.sin(windField(t, {}).phase * 2.2);
    const y = waterShimmer(t, 0, {}).level;
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; n++;
  }
  const corr = (sxy - sx * sy / n) / Math.sqrt((sxx - sx * sx / n) * (syy - sy * sy / n));
  console.log(`  phase lock: corr(water level, sin(windPhase·coupling)) = ${corr.toFixed(3)}`);
  ok('phase lock: water shimmer tracks the wind phase (corr > 0.8)', corr > 0.8);

  const exact = waterShimmer(4.4, 3, {});
  const expectPh = ((windField(4.4, {}, 3).phase * 2.2 + 3 * 1.9) % TAU + TAU) % TAU;
  near('phase lock: shimmer phase == windPhase·coupling + x·waveNumber (wrapped)', exact.phase, expectPh, 1e-9);

  let advMin = Infinity, advMax = -Infinity;
  for (let t = 0; t < 120; t += 0.25) { const a = waves(t, {}).advance; advMin = Math.min(advMin, a); advMax = Math.max(advMax, a); }
  ok(`waves: surge travels with wind (advance range ${(advMax - advMin).toFixed(3)} m > half of maxFoam)`, advMax - advMin > 0.2);
}

// ---------------------------------------------------------- DAY CYCLE
{
  near('day: startPhase 0.25 = noon, sunElev == maxElev', dayCycle(0, { startPhase: 0.25 }).sunElev, 1.05, 1e-9);
  near('day: startPhase 0.5 = sunset, sunElev == 0', dayCycle(0, { startPhase: 0.5 }).sunElev, 0, 1e-9);
  const night = dayCycle(0, { startPhase: 0.75 });
  ok('day: midnight has dayAmt 0 and the moonlight floor keyI 0.1', night.dayAmt === 0 && Math.abs(night.keyI - 0.1) < 1e-9);
  ok('day: low sun is warmer than noon sun', dayCycle(0, { startPhase: 0.02 }).keyWarm > dayCycle(0, { startPhase: 0.25 }).keyWarm);
  near('day: dayLength advances phase', dayCycle(12, { dayLength: 48, startPhase: 0 }).phase, 0.25, 1e-9);
  near('day: a full dayLength wraps to the same state', dayCycle(48, { dayLength: 48, startPhase: 0.1 }).sunElev, dayCycle(0, { dayLength: 48, startPhase: 0.1 }).sunElev, 1e-9);
}

// ---------------------------------------------------------- ENV CLIPS (the seam)
{
  const swell = {
    id: 'rain-swell', duration: 4, loop: 'wrap',
    tracks: [{ kind: 'scalar', field: 'wind', keys: [[0, 0.1], [2, 0.9], [4, 0.1]] }],
  };
  near('envclip: keyed value reached at its key time', evalEnvClip(swell, 2).wind, 0.9, 1e-9);
  near('envclip: wrap loop — t=6 evaluates as t=2', evalEnvClip(swell, 6).wind, 0.9, 1e-9);
  near('envclip: wrap loop — t=10 evaluates as t=2', evalEnvClip(swell, 10).wind, 0.9, 1e-9);
  const pp = { id: 'pp', duration: 2, loop: 'pingpong', tracks: [{ kind: 'scalar', field: 'rainAmt', keys: [[0, 0], [2, 1]] }] };
  near('envclip: pingpong mirrors (t=3 == t=1)', evalEnvClip(pp, 3).rainAmt, evalEnvClip(pp, 1).rainAmt, 1e-12);
  const composed = envClipState(swell, 2, { rain: 0.5, wind: 0.2 });
  near('envclip: clip channel overrides envStateAt', composed.wind, 0.9, 1e-9);
  near('envclip: untouched channels still come from envStateAt', composed.rainAmt, 0.5, 1e-12);
  const a = envStateAt(3, { rain: 0.2 }), b = envStateAt(3, { rain: 0.6, wind: 0.9 });
  ok('blendEnvStates: endpoints exact', blendEnvStates(a, b, 0).wind === a.wind && blendEnvStates(a, b, 1).wind === b.wind);
  near('blendEnvStates: midpoint is the mean', blendEnvStates(a, b, 0.5).rainAmt, (a.rainAmt + b.rainAmt) / 2, 1e-12);
}

// ---------------------------------------------------------- NO NaN AT EXTREME t
{
  let allFinite = true;
  for (const t of [0, 1e-9, -50, -1e6, 1e6]) {
    const vals = [
      windField(t, { wind: 1, gustiness: 1 }), treeSway(t, 0, { wind: 1 }), treeSway(t, 5, { kind: 'palm' }),
      waterShimmer(t, 100, {}), waves(t, {}), rain(t, { intensity: 1 }), snowFall(t, { intensity: 1 }),
      cloudDrift(t, {}), fireFlicker(t, {}), dayCycle(t, { dayLength: 48 }), dayCycle(t, {}),
      envStateAt(t, { rain: 1, snow: 1, fire: 1, dayLength: 30 }),
      evalEnvClip({ id: 'x', duration: 3, loop: 'wrap', tracks: [{ kind: 'scalar', field: 'gust', keys: [[0, 0], [3, 1]] }] }, t),
      exampleEnvAt(t, {}),
    ];
    if (!vals.every(finiteDeep)) { allFinite = false; console.log('  non-finite at t =', t); }
  }
  ok('extremes: every output finite at t in {0, 1e-9, -50, -1e6, 1e6}', allFinite);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
