// acting tests (Agent 17) — run: bun acting.test.mjs
// Proves, per the seat brief: escalation monotonicity on the build
// performances' intensity channels, endpoints landing on the named
// poses/moods, determinism under shuffled evaluation, no-NaN param
// sweeps, and — the P1-C rule — mood swaps ONLY at moodCue mask points
// (blink == 1 at every interior mood key; no mood transition anywhere
// else). Plus the library's honesty invariant: at default params each
// performance fn IS withMoodCue(evalClip(def), moodKeys) — the exported
// def + keys are the whole performance, no hidden channels.
import {
  ACTING_DEFS, ACTING_LIBRARY, chainActing, determinationSetClip,
  getActingDef, getActingFn, getActingPerformance, reliefExhaleClip,
  scaleAct, withMoodCue,
} from '../../template/src/core/acting.ts';
import { evalClip } from '../../template/src/core/clips.ts';
import { POSES } from '../../template/src/core/poses.ts';
import { EXAMPLE_DURATION, friendStateAt, heroStateAt } from './example-scene.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const near = (a, b, m, e = 1e-6) => ok(typeof a === 'number' && Math.abs(a - b) <= e, `${m} (got ${a}, want ${b})`);
const canon = (v) => {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${k}:${canon(v[k])}`).join(',')}}`;
  return String(v);
};
const eqCanon = (a, b, m) => ok(canon(a) === canon(b), `${m}\n  got  ${canon(a)}\n  want ${canon(b)}`);

// The 19 moods, verbatim (toon.ts:45) — hardcoded so a mood rename fails loudly.
const MOODS = ['neutral', 'smug', 'happy', 'laugh', 'shock', 'worried', 'angry', 'sad', 'sly', 'proud',
  'tired', 'dizzy', 'determined', 'embarrassed', 'awe', 'suspicious', 'relieved', 'puzzled', 'deadpan'];
const LEGS = ['stand', 'walk', 'run', 'sit', 'jump'];
// Channel envelopes (cliplib.test.mjs's documented ranges — the house envelope).
const RANGES = {
  blink: [0, 1], talk: [0, 1], sweat: [0, 1], lean: [-20, 20], bob: [-20, 16],
  squash: [-0.08, 0.16], headTilt: [-18, 18], headTurn: [-1, 1], camPitch: [-1, 1],
};
function sane(partial, label) {
  ok(partial && typeof partial === 'object', `${label}: returns an object`);
  for (const [f, v] of Object.entries(partial ?? {})) {
    if (v === undefined) continue;
    if (f === 'mood') { ok(MOODS.includes(v), `${label}: mood '${v}' is a real mood`); continue; }
    if (f === 'legs') { ok(LEGS.includes(v), `${label}: legs '${v}' is a real LegPose`); continue; }
    if (f === 'tears') { ok(typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)), `${label}: tears sane`); continue; }
    if (Array.isArray(v)) {
      ok(v.every((c) => Number.isFinite(c)), `${label}: ${f} tuple all finite`);
      if (f === 'look') ok(v.length === 2 && v.every((c) => c >= -1 && c <= 1), `${label}: look in [-1,1] (got ${v})`);
      if (f === 'armL' || f === 'armR') ok(v[0] >= -30 && v[0] <= 185 && v[1] >= -145 && v[1] <= 105, `${label}: ${f} angles in envelope (got ${v})`);
      continue;
    }
    if (typeof v === 'number') {
      ok(Number.isFinite(v), `${label}: ${f} finite (got ${v})`);
      const r = RANGES[f];
      if (r) ok(v >= r[0] - 1e-9 && v <= r[1] + 1e-9, `${label}: ${f}=${v} in [${r[0]},${r[1]}]`);
    }
  }
}
const windowRange = (fn, field, a, b, step = 0.005) => {
  let mn = Infinity, mx = -Infinity;
  for (let t = a; t <= b; t += step) { const v = fn(t)[field] ?? 0; if (v < mn) mn = v; if (v > mx) mx = v; }
  return mx - mn;
};
const windowMaxAbs = (fn, field, a, b, step = 0.005) => {
  let m = 0;
  for (let t = a; t <= b; t += step) { const v = Math.abs(fn(t)[field] ?? 0); if (v > m) m = v; }
  return m;
};

const IDS = ['laughing_fit', 'crying_sob', 'anger_build', 'fear_tremble_build', 'joy_burst',
  'grief_collapse', 'suspicion_narrow', 'relief_exhale', 'determination_set', 'love_swoon'];

// ---------------------------------------------------------------- registry
eqCanon(Object.keys(ACTING_LIBRARY).sort(), [...IDS].sort(), 'registry holds exactly the 10 performances');
ok(ACTING_DEFS.length === 10, 'ACTING_DEFS has 10 defs');
for (const id of IDS) {
  const perf = getActingPerformance(id);
  ok(perf.def.id === id && perf.fn === getActingFn(id) && perf.def === getActingDef(id), `${id}: registry wiring`);
  ok(typeof perf.note === 'string' && perf.note.length > 40, `${id}: staging note present`);
  for (const pn of ['intensity', 'duration', 'speed']) ok(perf.def.params[pn], `${id}: declares param ${pn}`);
  ok(perf.def.loop === 'none', `${id}: oneshot (performances do not loop)`);
}
let threw = false;
try { getActingFn('nope'); } catch { threw = true; }
ok(threw, 'getActingFn throws loud on an unknown id (Rule 8)');

// ------------------------------------------------- per-performance battery
for (const id of IDS) {
  const perf = getActingPerformance(id);
  const { fn, def, moodKeys } = perf;
  const D = def.duration;

  // default sanity across the whole arc + held outro
  for (let i = 0; i <= 40; i++) sane(fn(-0.25 + (D + 1) * (i / 40)), `${id} default t#${i}`);

  // composition honesty: fn == withMoodCue(evalClip(def), moodKeys)
  const composed = withMoodCue((tt) => evalClip(def, tt), moodKeys);
  for (const t of [0, 0.13, D * 0.31, D * 0.5, D * 0.77, D - 0.01, D, D + 0.6]) {
    eqCanon(fn(t), composed(t), `${id}: fn(${t}) is exactly def+moodKeys composed`);
  }

  // determinism under shuffled evaluation (LCG shuffle, fixed seed)
  const times = [];
  for (let i = 0; i < 60; i++) times.push((D + 0.5) * (i / 59));
  const inOrder = times.map((t) => canon(fn(t)));
  const idx = times.map((_, i) => i);
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const shuffled = new Array(times.length);
  for (const i of idx) shuffled[i] = canon(fn(times[i]));
  eqCanon(shuffled, inOrder, `${id}: shuffled evaluation is bit-identical`);
  eqCanon(times.map((t) => canon(fn(t))), inOrder, `${id}: repeated evaluation is bit-identical`);

  // masked swaps: blink == 1 at every interior key; mood steps AT the key
  for (let k = 1; k < moodKeys.length; k++) {
    const kt = moodKeys[k][0];
    near(fn(kt).blink, 1, `${id}: blink fully masks the swap at key ${kt}`, 1e-9);
    ok(fn(kt - 0.01).mood === moodKeys[k - 1][1], `${id}: mood before key ${kt} is '${moodKeys[k - 1][1]}' (got ${fn(kt - 0.01).mood})`);
    ok(fn(kt + 0.01).mood === moodKeys[k][1], `${id}: mood after key ${kt} is '${moodKeys[k][1]}' (got ${fn(kt + 0.01).mood})`);
  }
  // …and mood NEVER changes anywhere else (dense scan)
  let prev = fn(0).mood, transitions = 0;
  for (let t = 0.005; t <= D; t += 0.005) {
    const m = fn(t).mood;
    if (m !== prev) {
      transitions++;
      ok(moodKeys.some(([kt]) => Math.abs(kt - t) <= 0.01), `${id}: mood transition at ${t.toFixed(3)} is at a moodKey`);
      prev = m;
    }
  }
  ok(transitions === moodKeys.length - 1, `${id}: exactly ${moodKeys.length - 1} mood transitions (got ${transitions})`);

  // no-NaN param sweeps (finite + in-envelope for every combo)
  const dMin = def.params.duration.min, dMax = def.params.duration.max;
  const combos = [
    { intensity: 0 }, { intensity: 0.5 }, { intensity: 2 },
    { duration: dMin }, { duration: dMax }, { duration: dMax, intensity: 2 },
    { speed: 0.5 }, { speed: 2.5 }, { dir: -1 }, { dir: 0 }, { dir: 0.4 },
  ];
  for (const c of combos) {
    const dur = c.duration ?? D;
    for (let i = 0; i <= 16; i++) sane(fn((dur + 0.4) * (i / 16) - 0.1, c), `${id} sweep ${JSON.stringify(c)} t#${i}`);
  }
}

// ------------------------------------------------------------- escalation
{
  const { fn, def } = getActingPerformance('laughing_fit');
  const D = def.duration, q = [0, 1, 2, 3].map((i) => windowMaxAbs(fn, 'bob', (D * i) / 4, (D * (i + 1)) / 4));
  ok(q[1] >= q[0] - 1e-9 && q[2] >= q[1] - 1e-9 && q[3] >= q[2] - 1e-9, `laughing_fit: bob envelope monotonic across quarters (${q.map((v) => v.toFixed(2))})`);
  ok(q[3] > q[0] * 1.6, `laughing_fit: final quarter > 1.6x first (${q[3].toFixed(2)} vs ${q[0].toFixed(2)})`);
}
{
  const { fn, def } = getActingPerformance('crying_sob');
  const D = def.duration, q = [0, 1, 2, 3].map((i) => windowMaxAbs(fn, 'bob', (D * i) / 4, (D * (i + 1)) / 4));
  ok(q[1] >= q[0] - 1e-9 && q[2] >= q[1] - 1e-9 && q[3] >= q[2] - 0.05, `crying_sob: sob envelope grows then sustains (${q.map((v) => v.toFixed(2))})`);
  ok(q[3] > q[0] * 1.4, `crying_sob: sustained sobs well above the first (${q[3].toFixed(2)} vs ${q[0].toFixed(2)})`);
}
{
  const { fn, def } = getActingPerformance('anger_build');
  const D = def.duration;
  const leans = [0.2, 0.4, 0.6, 0.68].map((u) => fn(u * D).lean ?? 0);
  ok(leans[1] >= leans[0] && leans[2] >= leans[1] && leans[3] >= leans[2], `anger_build: lean creeps monotonically pre-flare (${leans.map((v) => v.toFixed(2))})`);
  near(fn(0.74 * D).lean, 9, 'anger_build: lean jumps at the flare', 0.6);
  const tremEarly = windowRange(fn, 'headTurn', 0.1 * D, 0.3 * D);
  const tremLate = windowRange(fn, 'headTurn', 0.55 * D, 0.7 * D);
  ok(tremLate > 0.04 && tremLate > tremEarly + 0.04, `anger_build: suppression tremble grows (early ${tremEarly.toFixed(3)}, late ${tremLate.toFixed(3)})`);
}
{
  const { fn, def } = getActingPerformance('fear_tremble_build');
  const D = def.duration, q = [0, 1, 2, 3].map((i) => windowRange(fn, 'lean', (D * i) / 4, (D * (i + 1)) / 4));
  ok(q[1] >= q[0] - 0.05 && q[2] >= q[1] - 0.05 && q[3] >= q[2] - 0.05, `fear_tremble_build: tremble range monotonic across quarters (${q.map((v) => v.toFixed(2))})`);
  ok(q[2] > q[0] * 1.3, `fear_tremble_build: third quarter > 1.3x first (${q[2].toFixed(2)} vs ${q[0].toFixed(2)})`);
}

// -------------------------------------------------------------- endpoints
{
  const end = (id) => { const p = getActingPerformance(id); return p.fn(p.def.duration + 0.75); };
  let s = end('laughing_fit');
  ok(s.mood === 'laugh', 'laughing_fit ends on laugh'); eqCanon(s.armR, [118, 14], 'laughing_fit ends arms thrown up');
  s = end('crying_sob');
  ok(s.mood === 'sad' && s.tears === true, 'crying_sob ends sad with tears'); near(s.headTilt, -8, 'crying_sob ends head fully drooped', 0.3);
  s = end('anger_build');
  ok(s.mood === 'angry' && s.sweat === 1, 'anger_build ends angry + sweating'); near(s.lean, 8, 'anger_build ends at full lean', 0.3);
  s = end('fear_tremble_build');
  ok(s.mood === 'shock', 'fear_tremble_build ends on shock'); eqCanon(s.armR, [86, -38], 'fear_tremble_build ends arms flung up warding');
  s = end('joy_burst');
  ok(s.mood === 'laugh', 'joy_burst ends on laugh');
  eqCanon(s.armR, POSES.celebrate.armR, 'joy_burst lands exactly on POSES.celebrate armR');
  eqCanon(s.armL, POSES.celebrate.armL, 'joy_burst lands exactly on POSES.celebrate armL');
  near(s.bob, POSES.celebrate.bob, 'joy_burst lands on celebrate bob');
  s = end('grief_collapse');
  ok(s.mood === 'sad' && s.legs === 'sit' && s.tears === true, 'grief_collapse ends kneeling (legs sit), sad, tears');
  near(s.headTilt, -9, 'grief_collapse ends head lower than standing mourn', 0.3);
  s = end('suspicion_narrow');
  ok(s.mood === 'suspicious', 'suspicion_narrow ends suspicious'); near(s.look?.[0], 0.48, 'suspicion_narrow ends gaze pinned +dir'); near(s.lean, 5.5, 'suspicion_narrow ends rocked fractionally back', 0.3);
  s = getActingPerformance('suspicion_narrow').fn(99, { dir: -1 });
  near(s.look?.[0], -0.48, 'suspicion_narrow dir=-1 mirrors the pinned gaze');
  s = end('relief_exhale');
  ok(s.mood === 'relieved', 'relief_exhale ends relieved'); eqCanon(s.armR, [10, 8], 'relief_exhale ends arms fully dropped');
  s = end('determination_set');
  ok(s.mood === 'determined', 'determination_set ends determined');
  eqCanon(s.armR, POSES.boast.armR, 'determination_set plants POSES.boast armR (fist to chest)');
  eqCanon(s.armL, POSES.boast.armL, 'determination_set plants POSES.boast armL');
  s = end('love_swoon');
  ok(s.mood === 'awe', 'love_swoon ends on awe'); eqCanon(s.armR, [30, -106], 'love_swoon ends hand on chest');
}

// ------------------------------------------------------- params behaviour
{
  const p = getActingPerformance('laughing_fit');
  // duration re-times the staging: at duration 5 the laugh swap sits at 1.75
  ok(p.fn(1.7, { duration: 5 }).mood === 'happy' && p.fn(1.8, { duration: 5 }).mood === 'laugh',
    'laughing_fit: duration param re-times the mood arc');
  // speed is the contract's generic time scale, face arc included
  eqCanon(p.fn(1.0, { speed: 2 }), p.fn(2.0), 'laughing_fit: speed scales body AND face together');
  // intensity 0: body collapses to rest, the (discrete) face arc still plays
  const j = getActingPerformance('joy_burst');
  const rest = j.fn(j.def.duration + 0.5, { intensity: 0 });
  eqCanon(rest.armR, [8, 6], 'joy_burst intensity 0: arms at base rest');
  near(rest.bob, 0, 'joy_burst intensity 0: no hop');
  ok(rest.mood === 'laugh', 'joy_burst intensity 0: face arc still plays (moods are discrete)');
}

// --------------------------------------------------------- helper units
{
  const body = () => ({ squash: 0.05, headTilt: 3, blink: 0.2 });
  const f = withMoodCue(body, [[0, 'neutral'], [1, 'happy']]);
  let s = f(0.5);
  ok(s.mood === 'neutral' && s.blink === 0.2 && s.squash === 0.05 && s.headTilt === 3, 'withMoodCue: outside masks the body passes through');
  s = f(1.0);
  ok(s.mood === 'happy', 'withMoodCue: mood swaps at the key');
  near(s.blink, 1, 'withMoodCue: blink peaks at the swap', 1e-9);
  near(s.squash, 0.03, 'withMoodCue: mask squash accent ADDS to the body (0.05 - 0.02)');
  near(s.headTilt, 5, 'withMoodCue: mask headTilt accent ADDS to the body (3 + 2)');
  s = f(1.2);
  ok(s.blink === 0.2 && s.squash === 0.05, 'withMoodCue: mask fully released after the window');
}
{
  const chain = chainActing([
    { fn: reliefExhaleClip, duration: 2.8 },
    { fn: determinationSetClip, duration: 2.4 },
  ]);
  near(chain.duration, 5.2, 'chainActing: total duration is the sum');
  ok(chain.fn(2.0).mood === 'relieved', 'chainActing: segment 1 plays its own arc');
  eqCanon(chain.fn(2.9), determinationSetClip(0.1), 'chainActing: segment 2 starts at its local 0');
  ok(chain.fn(2.9).mood === 'worried', 'chainActing: the resolve beat opens worried (the reversal is the read)');
  eqCanon(chain.fn(6.0), determinationSetClip(3.2), 'chainActing: past the end holds the last outro');
  eqCanon(chainActing([]).fn(1), {}, 'chainActing: empty chain is a no-op');
}
{
  const clamped = scaleAct({ armR: [150, 14] }, 2);
  ok(clamped.armR[0] === 170 && clamped.armR[1] === 22, `scaleAct: intensity-2 arms clamp to the safe envelope (got ${clamped.armR})`);
  ok(scaleAct({ armR: [25, -105] }, 2).armR[1] === -120, 'scaleAct: deep elbows clamp at -120 (overshoot headroom)');
  ok(scaleAct({ sweat: 1 }, 2).sweat === 1, 'scaleAct: sweat clamps to 1');
  eqCanon(scaleAct(POSES.celebrate, 1), POSES.celebrate, 'scaleAct at k=1 is the authored bundle untouched');
}

// ------------------------------------------------------------ example scene
for (let i = 0; i <= 60; i++) {
  const lt = (EXAMPLE_DURATION * i) / 60;
  sane(heroStateAt(lt), `example hero t=${lt.toFixed(2)}`);
  sane(friendStateAt(lt), `example friend t=${lt.toFixed(2)}`);
}
ok(heroStateAt(1.0).mood === 'suspicious', 'example: hero narrows at the sound (suspicion)');
ok(heroStateAt(4.0).mood === 'worried', 'example: hero trembles worried (fear build)');
ok(heroStateAt(5.3).mood === 'shock', 'example: the scare lands (shock)');
ok(heroStateAt(7.5).mood === 'relieved', 'example: hero exhales (relief)');
ok(friendStateAt(8.0).mood === 'laugh', 'example: friend is mid laughing-fit');

console.log(`\nacting tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
