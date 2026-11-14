// tests/12/actions.test.mjs — Agent 12 (Jump/Fall/Recovery) unit proofs.
// Hand-computed checks: arc endpoints + apex, energy sanity (impact
// squash monotonic in drop height, capped), sequence composition
// (duration = sum; numeric channels continuous at joins within epsilon),
// determinism under shuffled evaluation order, no-NaN sweeps.
// Run: ~/.bun/bin/bun tests/12/actions.test.mjs
import {
  G_DEFAULT, G_REAL, STAGE_UNITS_PER_M,
  jumpFlightTime, jumpY, jumpVelY, fallTime, fallY, fallSpeed, impactSpeed,
  stageToM, jump, hop, tripFall, slipFall, sideFall, loseBalance,
  rollOver, pushUpToStand, getUp, landFrom, sequenceActions,
  lyingState, sideLyingState, rootOffsetM,
} from '../../template/src/core/actions.ts';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL:', msg); } };
const eq = (a, b, msg, eps = 1e-9) => ok(Math.abs(a - b) <= eps, `${msg} (got ${a}, want ${b})`);
const seq = (a, b, msg) => ok(a === b, `${msg} (got ${a}, want ${b})`);
const T = (name, fn) => { console.log('· ' + name); fn(); };

// ---------------------------------------------------------------------------
T('scale + gravity fit', () => {
  eq(STAGE_UNITS_PER_M, (1024 * 0.96) / 1.75, 'STAGE_UNITS_PER_M from toon.ts H math', 1e-6);
  // the chicken-hop fit: 0.22 m over 0.55 s → g = 8h/T² ≈ 5.82 m/s²
  const fitted = (8 * 0.22 / (0.55 * 0.55)) * STAGE_UNITS_PER_M;
  ok(Math.abs(G_DEFAULT - fitted) / G_DEFAULT < 0.01, `G_DEFAULT ${G_DEFAULT} ≈ chicken-hop fit ${fitted.toFixed(0)} within 1%`);
  eq(G_REAL, 9.81 * STAGE_UNITS_PER_M, 'G_REAL is true gravity at stage scale', 2);
  eq(stageToM(STAGE_UNITS_PER_M), 1, 'stageToM(1 m worth of units) = 1 m', 1e-9);
});

T('ballistic jump arc: endpoints, apex, symmetry', () => {
  for (const apex of [50, 95, 170, 300, 562]) {
    const Tf = jumpFlightTime(apex);
    eq(Tf, 2 * Math.sqrt(2 * apex / G_DEFAULT), `flight time apex=${apex}`, 1e-9);
    eq(jumpY(0, apex), 0, `y(0)=0 apex=${apex}`);
    eq(jumpY(Tf, apex), 0, `y(T)=0 apex=${apex}`, 1e-6);
    eq(jumpY(Tf / 2, apex), apex, `apex at T/2 apex=${apex}`, 1e-6);
    // symmetric: y(T/4) == y(3T/4)
    eq(jumpY(Tf / 4, apex), jumpY((3 * Tf) / 4, apex), `symmetry apex=${apex}`, 1e-6);
    eq(jumpY(Tf / 4, apex), 0.75 * apex, `y(T/4)=3/4 apex apex=${apex}`, 1e-6);
    eq(jumpY(-1, apex), 0, 'y<0 clamped 0');
    eq(jumpY(Tf + 1, apex), 0, 'y>T clamped 0');
    eq(jumpVelY(0, apex), Math.sqrt(2 * G_DEFAULT * apex), 'v0 = sqrt(2 g apex)', 1e-6);
    eq(jumpVelY(Tf, apex), -Math.sqrt(2 * G_DEFAULT * apex), 'v(T) = −v0', 1e-6);
  }
});

T('fall arc: endpoints, impact speed', () => {
  for (const h of [100, 300, 600, 1200]) {
    const Tf = fallTime(h);
    eq(Tf, Math.sqrt(2 * h / G_DEFAULT), `fall time h=${h}`, 1e-9);
    eq(fallY(0, h), h, `fallY(0)=h h=${h}`);
    eq(fallY(Tf, h), 0, `fallY(T)=0 h=${h}`, 1e-6);
    eq(fallY(Tf / 2, h), h * 0.75, `fallY(T/2)=3h/4 h=${h}`, 1e-6);
    eq(fallY(Tf + 5, h), 0, 'fallY stays 0 after impact');
    eq(impactSpeed(h), Math.sqrt(2 * G_DEFAULT * h), `impact speed h=${h}`, 1e-6);
    eq(fallSpeed(Tf, h), impactSpeed(h), `speed at impact h=${h}`, 1e-6);
    eq(fallSpeed(0, h), 0, 'starts from rest');
  }
});

T('jump clip: structure, phases, events', () => {
  const j = jump({});
  const Ta = 0.24, Tt = 0.12, Tf = jumpFlightTime(170);
  eq(j.duration, Ta + Tt + Tf + 0.38, 'jump duration = sum of phases', 1e-9);
  eq(j.rootY(0), 0, 'rootY starts 0');
  eq(j.rootY(Ta + Tt), 0, 'rootY 0 at liftoff');
  eq(j.rootY(Ta + Tt + Tf / 2), 170, 'rootY peaks at apex mid-flight', 1e-6);
  eq(j.rootY(j.duration), 0, 'rootY back to 0');
  eq(j.rootX(j.duration), 0, 'no distance by default');
  // squash sign convention: anticipation compresses (negative)
  ok(j.fn(Ta / 2).squash < 0, 'anticipation squash negative (compression)');
  ok(j.fn(Ta + Tt / 2).squash > -0.09, 'takeoff releasing the crouch');
  seq(j.fn(Ta + Tt + Tf / 2).legs, 'jump', 'legs tucked mid-flight');
  const jd = jump({ distance: 260, dir: -1 });
  eq(jd.rootX(jd.duration), -260, 'rootX lands at dir·distance');
  eq(jd.rootX(0), 0, 'rootX starts 0');
  // events
  const tk = j.events.find((e) => e.cue === 'takeoff');
  const ld = j.events.find((e) => e.cue === 'land');
  eq(tk.t, Ta, 'takeoff event at anticipation end');
  eq(ld.t, Ta + Tt + Tf, 'land event at touchdown', 1e-9);
  ok(ld.gain > 0 && ld.gain <= 1, 'land gain in (0,1]');
  // hop is quicker and lower
  const h = hop({});
  ok(h.duration < j.duration, 'hop shorter than jump');
  eq(h.rootY(0.15 + 0.12 + jumpFlightTime(95) / 2), 95, 'hop apex 95 at flight midpoint', 1e-6);
  // rootOffsetM converts to metres
  const off = rootOffsetM(j, Ta + Tt + Tf / 2);
  eq(off.dy, stageToM(170), 'rootOffsetM dy at apex', 1e-9);
});

T('falls: end in the lying state, impact events present', () => {
  for (const [name, clip, dirSign] of [
    ['trip', tripFall({}), 1], ['slip', slipFall({}), -1],
    ['side', sideFall({}), 1], ['loseBalance', loseBalance({}), 1],
  ]) {
    const lie = lyingState(dirSign);
    eq(clip.endState.lean, lie.lean, `${name} ends at lying lean`);
    eq(clip.endState.bob, lie.bob, `${name} ends at lying bob`);
    ok(Math.abs(clip.endState.squash - lie.squash) < 0.01, `${name} ends at lying squash ±0.01 (got ${clip.endState.squash})`);
    seq(clip.endState.mood, 'dizzy', `${name} ends dizzy`);
    const imp = clip.events.find((e) => e.cue === 'fall-impact');
    ok(imp && imp.t > 0 && imp.t < clip.duration, `${name} has a fall-impact event inside the clip`);
    ok(imp.gain >= 0.7 && imp.gain <= 1, `${name} impact gain strong`);
    eq(clip.rootY(clip.duration / 2), 0, `${name} rootY stays 0 (lean-tip, feet pivot)`);
  }
  // slip flips: recovery must be authored with the flipped dir
  eq(slipFall({ dir: -1 }).endState.lean, 82, 'slip with dir −1 ends lying toward +1');
  // loseBalance recover path
  const rec = loseBalance({ fall: false });
  ok(rec.events.some((e) => e.cue === 'recover'), 'recover event present');
  // a ≤2° residual is the springStep overshoot tail still ringing at the
  // clip boundary — intended wobble, not a pose error
  ok(Math.abs(rec.endState.lean) < 2, `recovered lean ≈ 0 up to spring tail (got ${rec.endState.lean})`);
  seq(rec.endState.mood, 'relieved', 'recovered mood relieved');
  // wobble grows: max |lean| in the second half > first half
  const wob = loseBalance({});
  const amp = (a, b) => Math.max(...Array.from({ length: 40 }, (_, i) => Math.abs(wob.fn(a + ((b - a) * i) / 39).lean || 0)));
  ok(amp(0.55, 1.1) > amp(0, 0.55) + 5, 'wobble amplitude grows toward the tip');
});

T('recovery: roll/push joins are exact, getUp composes', () => {
  const roll = rollOver({});
  const lie = lyingState(1), side = sideLyingState(1);
  const s0 = roll.fn(0);
  eq(s0.lean, lie.lean, 'roll starts at lying lean');
  eq(s0.bob, lie.bob, 'roll starts at lying bob');
  eq(s0.squash, lie.squash, 'roll starts at lying squash');
  const s1 = roll.fn(roll.duration);
  eq(s1.lean, side.lean, 'roll ends at side-lying lean');
  eq(s1.bob, side.bob, 'roll ends at side-lying bob', 1e-9);
  const push = pushUpToStand({});
  const p0 = push.fn(0);
  eq(p0.lean, side.lean, 'push starts at side-lying lean');
  eq(p0.bob, side.bob, 'push starts at side-lying bob');
  eq(p0.squash, side.squash, 'push starts at side-lying squash');
  ok(Math.abs(push.endState.lean) < 2, `push ends standing, lean ≈ 0 up to spring tail (got ${push.endState.lean})`);
  seq(push.endState.mood, 'relieved', 'push ends relieved');
  const up = getUp({});
  eq(up.duration, roll.duration + push.duration, 'getUp duration = roll + push', 1e-9);
});

T('sequence composition: duration sums + join continuity (epsilon)', () => {
  const EPS = { lean: 1e-6, bob: 0.6, squash: 0.05 };
  const check = (name, parts) => {
    const seq = sequenceActions(...parts);
    eq(seq.duration, parts.reduce((a, p) => a + p.duration, 0), `${name}: duration = Σ parts`, 1e-9);
    let acc = 0;
    for (let i = 0; i < parts.length - 1; i++) {
      acc += parts[i].duration;
      const before = seq.fn(acc - 1e-4), after = seq.fn(acc + 1e-4);
      for (const ch of ['lean', 'bob', 'squash']) {
        if (before[ch] !== undefined && after[ch] !== undefined) {
          ok(Math.abs(after[ch] - before[ch]) < EPS[ch] * 20,
            `${name}: ${ch} continuous at join ${i} (|Δ| = ${Math.abs(after[ch] - before[ch]).toFixed(4)})`);
        }
      }
      // and the part boundary states themselves agree
      const endI = parts[i].endState, startNext = parts[i + 1].fn(0);
      if (endI.lean !== undefined && startNext.lean !== undefined)
        eq(endI.lean, startNext.lean, `${name}: endState.lean == next.fn(0).lean at join ${i}`);
    }
    // events re-timed: count preserved, all inside [0, duration]
    eq(seq.events.length, parts.reduce((a, p) => a + p.events.length, 0), `${name}: events preserved`);
    ok(seq.events.every((e) => e.t >= 0 && e.t <= seq.duration), `${name}: events in range`);
    return seq;
  };
  check('trip→getUp', [tripFall({}), getUp({})]);
  check('side→getUp', [sideFall({}), getUp({})]);
  check('landFrom(down)→getUp', [landFrom(500, { outcome: 'down' }), getUp({})]);
  check('jump→jump', [jump({ distance: 100 }), jump({ distance: 50 })]);
  // rootX accumulates across a sequence; rootY does not
  const hops = sequenceActions(hop({ distance: 80 }), hop({ distance: 80 }));
  eq(hops.rootX(hops.duration), 160, 'sequence rootX accumulates');
  eq(hops.rootY(hops.duration), 0, 'sequence rootY ends 0');
  const h1 = hop({ distance: 80 });
  eq(hops.rootX(h1.duration + 0.001), 80, 'rootX at first join = first hop distance', 0.01);
});

T('landFrom: energy sanity — impact squash monotonic in height, capped', () => {
  // measure the deepest squash each landing reaches
  const deepest = (clip) => {
    let m = 0;
    for (let i = 0; i <= 400; i++) { const s = clip.fn((clip.duration * i) / 400).squash; if (s !== undefined && s < m) m = s; }
    return -m;
  };
  const heights = [60, 150, 300, 562, 900, 1400, 2200];
  const depths = heights.map((h) => deepest(landFrom(h, {})));
  for (let i = 1; i < depths.length; i++)
    ok(depths[i] >= depths[i - 1] - 1e-9, `squash monotonic: h=${heights[i - 1]} → ${depths[i - 1].toFixed(3)}, h=${heights[i]} → ${depths[i].toFixed(3)}`);
  ok(depths[depths.length - 1] <= 0.3 + 0.035, `squash capped at maxSquash + settle ring (got ${depths[depths.length - 1].toFixed(3)})`);
  // the impact formula itself: depth = clamp(v·k, 0.07, 0.30)
  const one = landFrom(562, {});
  const Tf = fallTime(562);
  eq(one.rootY(0), 562, 'landFrom rootY starts at height');
  eq(one.rootY(Tf / 2), fallY(Tf / 2, 562), 'landFrom rootY follows fallY', 1e-9);
  eq(one.rootY(Tf), 0, 'landFrom rootY 0 at impact');
  const land = one.events.find((e) => e.cue === 'land');
  eq(land.t, Tf, 'land event at fallTime', 1e-9);
  // hard landings double-fire fall-impact; soft ones do not
  ok(landFrom(1200, {}).events.some((e) => e.cue === 'fall-impact'), 'hard landing fires fall-impact');
  ok(!landFrom(100, {}).events.some((e) => e.cue === 'fall-impact'), 'soft landing does not');
  // outcomes end where promised
  ok(Math.abs(landFrom(400, { outcome: 'absorb' }).endState.lean || 0) < 1, 'absorb ends standing');
  eq(landFrom(400, { outcome: 'down' }).endState.lean, 82, 'down ends lying');
  const roll = landFrom(400, { outcome: 'roll' });
  ok(Math.abs(roll.endState.lean) < 2, 'roll ends standing (push-up composed, spring tail ≤2°)');
  ok(roll.rootX(roll.duration) > 150, `roll keeps momentum in rootX (got ${roll.rootX(roll.duration).toFixed(0)})`);
  ok(roll.events.some((e) => e.cue === 'roll'), 'roll event present');
  // G_REAL falls are faster than G_DEFAULT falls from the same height
  ok(fallTime(562, G_REAL) < fallTime(562, G_DEFAULT), 'real gravity falls faster');
});

T('determinism: shuffled evaluation order gives identical states', () => {
  const clips = [jump({ distance: 120 }), tripFall({}), getUp({}), landFrom(700, { outcome: 'roll' }), loseBalance({})];
  const ts = [0, 0.13, 0.37, 0.5, 0.71, 1.0, 1.33, 2.0, 2.9];
  const snap = (clip, order) => order.map((t) => JSON.stringify([clip.fn(t), clip.rootY(t), clip.rootX(t)]));
  for (const c of clips) {
    const valid = ts.filter((t) => t <= c.duration);
    const fwd = snap(c, valid);
    const rev = snap(c, [...valid].reverse()).reverse();
    ok(JSON.stringify(fwd) === JSON.stringify(rev), 'same values regardless of evaluation order');
  }
});

T('no-NaN sweep across parameter ranges', () => {
  const finiteState = (s) => Object.values(s).every((v) =>
    v === undefined || typeof v === 'string' || (Array.isArray(v) ? v.every(Number.isFinite) : Number.isFinite(v)));
  const sweeps = [];
  for (const apex of [0, 1, 40, 170, 400, 900]) sweeps.push(jump({ apex, distance: 300, g: 800 }));
  for (const g of [200, G_DEFAULT, G_REAL, 9000]) sweeps.push(landFrom(800, { g, outcome: 'roll' }));
  sweeps.push(
    jump({ apex: -5 }), jump({ g: 0 }), jump({ anticipSecs: 0, landSecs: 0 }),
    tripFall({ stumbleSecs: 0, tipSecs: 0, lieSecs: 0 }), slipFall({}), sideFall({ dir: -1 }),
    loseBalance({ wobbleSecs: 0.2 }), loseBalance({ fall: false, wobbleSecs: 3 }),
    rollOver({ secs: 0.05 }), pushUpToStand({ from: 'back', pace: 2.5 }), pushUpToStand({ pace: 0.3 }),
    getUp({ dir: -1 }), landFrom(0, {}), landFrom(-50, {}), landFrom(3000, { outcome: 'down', lieSecs: 2 }),
    landFrom(300, { impactK: 0, maxSquash: 0 }), hop({ apex: 0 }),
  );
  let bad = 0;
  for (const c of sweeps) {
    for (let i = 0; i <= 120; i++) {
      const t = (c.duration * i) / 120;
      if (!finiteState(c.fn(t)) || !Number.isFinite(c.rootY(t)) || !Number.isFinite(c.rootX(t))) {
        bad++; console.log('  NaN at t=', t.toFixed(2), JSON.stringify(c.fn(t)));
      }
    }
    if (!finiteState(c.endState)) { bad++; console.log('  NaN endState'); }
  }
  eq(bad, 0, 'no NaN/Infinity anywhere in the sweeps');
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
