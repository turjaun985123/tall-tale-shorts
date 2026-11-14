// Agent 20 — physics.ts unit tests (pure, no captures).
// Run: bun tests/20/physics.test.mjs
// Stage plane: x right, y DOWN, gravity g > 0 pulls +y. Every expected
// value below is hand-computed from the closed forms in physics.ts.
import {
  ballisticArc, ballisticPoint, bounceSeq, dropAndSettle, rollCircle,
  slideFriction, pendulum, propCarry, throwRelease, PHYS_G, REST_APEX_EPSILON,
} from '../../template/src/core/physics.ts';

let pass = 0, fail = 0;
const near = (a, b, eps = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= eps;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log(`FAIL: ${name}`); } }
function nearPt(name, p, x, y, eps = 1e-6) { ok(`${name} (got ${p.x.toFixed(6)},${p.y.toFixed(6)} want ${x},${y})`, near(p.x, x, eps) && near(p.y, y, eps)); }
function throws(name, fn) { try { fn(); ok(name, false); } catch (e) { ok(name, e instanceof RangeError); } }

// ---- ballistic kernel: g=1000, p0=(0,1000), v0=(50,-400) ----
// y(t) = 1000 - 400t + 500t^2 ; at t=0.4: y = 1000-160+80 = 920, vy = 0.
{
  const s = ballisticPoint({ x: 0, y: 1000 }, { x: 50, y: -400 }, 1000, 0.4);
  nearPt('kernel pos t=.4', s.pos, 20, 920);
  nearPt('kernel vel t=.4', s.vel, 50, 0);
}

// ---- ballisticArc, apex form: from (0,900) to (300,900), apex 200, g=1000 ----
// vy0 = -sqrt(2*1000*200) = -632.4555; T = 2*632.4555/1000 = 1.2649111; vx = 300/T.
{
  const arc = ballisticArc({ x: 0, y: 900 }, { x: 300, y: 900 }, { apex: 200, g: 1000 });
  const vy0 = -Math.sqrt(400000);
  ok('arc vy0', near(arc.vy0, vy0, 1e-12));
  ok('arc duration', near(arc.duration, -2 * vy0 / 1000, 1e-12));
  ok('arc apexT', near(arc.apexT, -vy0 / 1000, 1e-12));
  nearPt('arc apexPos (midpoint, 200 up)', arc.apexPos, 150, 700, 1e-9);
  nearPt('arc at(0) == from', arc.at(0).pos, 0, 900);
  nearPt('arc at(T) == to exactly', arc.at(arc.duration).pos, 300, 900);
  nearPt('arc at(-5) clamps to from', arc.at(-5).pos, 0, 900);
  nearPt('arc at(T+9) clamps to to', arc.at(arc.duration + 9).pos, 300, 900);
  ok('arc events launch/apex/impact', arc.events.map(e => e.type).join(',') === 'launch,apex,impact');
}

// ---- ballisticArc, flightTime form: from (0,800) to (200,1000), T=1, g=1000 ----
// vx = 200; vy0 = (200 - 500)/1 = -300. Apex at t=0.3: x=60, y = 800-90+45 = 755.
{
  const arc = ballisticArc({ x: 0, y: 800 }, { x: 200, y: 1000 }, { flightTime: 1, g: 1000 });
  ok('arcT vx', near(arc.vx, 200) && near(arc.vy0, -300));
  ok('arcT apexT', near(arc.apexT, 0.3, 1e-12));
  nearPt('arcT apexPos', arc.apexPos, 60, 755, 1e-9);
  nearPt('arcT at(T) == to', arc.at(1).pos, 200, 1000);
  throws('arc both apex+time throws', () => ballisticArc({ x: 0, y: 0 }, { x: 1, y: 1 }, { apex: 5, flightTime: 1 }));
  // apex too small to reach a target above the launch: build-time RangeError, never NaN
  throws('arc unreachable apex throws', () => ballisticArc({ x: 0, y: 900 }, { x: 10, y: 100 }, { apex: 50, g: 1000 }));
  throws('arc g=0 throws', () => ballisticArc({ x: 0, y: 0 }, { x: 1, y: 1 }, { g: 0 }));
}

// ---- bounceSeq: vImpact=800, e=0.5, g=1000, floorY=1000, vx=100, x0=40 ----
// rebounds: 400, 200, 100, 50, 25, 12.5, 6.25
// apex heights: r^2/2000 = 80, 20, 5, 1.25(<2 stop) -> 3 bounces tabulated.
// durations: 0.8, 0.4, 0.2 -> restT = 1.4. restPos.x = 40 + 100*1.4 = 180.
{
  const tr = bounceSeq({ vImpact: 800, e: 0.5, floorY: 1000, g: 1000, vx: 100, x0: 40 });
  ok('train bounce count (apex<eps stops)', tr.bounces.length === 3);
  ok('train apex heights', tr.bounces.every((b, i) => near(b.apexHeight, [80, 20, 5][i], 1e-12)));
  // restitution invariant: apex ratio between successive bounces == e^2
  ok('train apex ratio == e^2', near(tr.bounces[1].apexHeight / tr.bounces[0].apexHeight, 0.25, 1e-12)
    && near(tr.bounces[2].apexHeight / tr.bounces[1].apexHeight, 0.25, 1e-12));
  ok('train rebound speeds == e^(k+1)*vImpact', tr.bounces.every((b, i) => near(b.rebound, 800 * Math.pow(0.5, i + 1), 1e-12)));
  ok('train restT', near(tr.restT, 1.4, 1e-12));
  nearPt('train restPos', tr.restPos, 180, 1000);
  // apex of bounce 0 at t=0.4: y = 1000-80 = 920, x = 40+40 = 80, vy = 0
  const a0 = tr.at(0.4);
  nearPt('train apex sample', a0.pos, 80, 920); ok('train apex vy=0 + phase', near(a0.vel.y, 0) && a0.phase === 'bounce' && a0.index === 0);
  // bounce 1 apex at t = 0.8+0.2 = 1.0: y = 980, x = 140
  const a1 = tr.at(1.0);
  nearPt('train bounce1 apex', a1.pos, 140, 980); ok('train bounce1 index', a1.index === 1);
  // seek far future == rest, exactly
  const rest = tr.at(5000);
  ok('train at(5000) is rest', rest.phase === 'rest' && rest.pos.x === tr.restPos.x && rest.pos.y === 1000 && rest.vel.x === 0 && rest.vel.y === 0);
  ok('train events types', tr.events.map(e => e.type).join(',') === 'impact,bounce,bounce,bounce,rest');
  ok('train bounce events carry index', tr.events[2].index === 1 && near(tr.events[2].t, 0.8, 1e-12));
}
{
  // e = 0: no bounces, rests at the impact instant.
  const tr = bounceSeq({ vImpact: 500, e: 0, floorY: 900, g: 1000 });
  ok('e=0 rests immediately', tr.bounces.length === 0 && tr.restT === 0 && tr.at(0).phase === 'rest' && tr.at(3).pos.y === 900);
  throws('e=1 throws', () => bounceSeq({ vImpact: 100, e: 1, floorY: 0 }));
  throws('vImpact=0 throws', () => bounceSeq({ vImpact: 0, e: 0.5, floorY: 0 }));
  // pathological e close to 1 terminates at MAX_BOUNCES, still finite rest
  const tr2 = bounceSeq({ vImpact: 100, e: 0.999, floorY: 0, g: 1000, epsilon: 1e-12 });
  ok('e=.999 capped + finite rest', tr2.bounces.length === 64 && Number.isFinite(tr2.restT));
}

// ---- dropAndSettle: from (100,200) rest, floorY=1000, g=1000, e=0.5 ----
// fall: 800 = 500 t^2 -> fallT = sqrt(1.6) = 1.2649111; vImpact = 1000*fallT = 1264.9111
// rebounds: 632.4555 (apex 200), 316.2278 (50), 158.1139 (12.5), 79.0569 (3.125), 39.5285 (0.781<2 stop)
// -> 4 bounces. train restT = 2*(632.4555+316.2278+158.1139+79.0569)/1000 = 2.3717082
{
  const s = dropAndSettle({ x: 100, y: 200 }, { floorY: 1000, e: 0.5, g: 1000 });
  const fallT = Math.sqrt(1.6);
  ok('settle fallT', near(s.fallT, fallT, 1e-12));
  ok('settle vImpact = g*fallT', near(s.vImpact, 1000 * fallT, 1e-9));
  nearPt('settle impactPos', s.impactPos, 100, 1000);
  ok('settle bounce count', s.train.bounces.length === 4);
  ok('settle first apex height 200', near(s.train.bounces[0].apexHeight, 200, 1e-9));
  ok('settle restT', near(s.restT, fallT + 2 * (632.4555320336759 + 316.22776601683794 + 158.11388300841897 + 79.05694150420949) / 1000, 1e-9));
  // mid-fall: t=0.5 -> y = 200 + 125 = 325, phase fall
  const mid = s.at(0.5);
  ok('settle mid-fall', mid.phase === 'fall' && near(mid.pos.y, 325) && near(mid.vel.y, 500));
  // at impact instant: right-continuous -> phase bounce, vel.y = -rebound0
  const imp = s.at(s.fallT);
  ok('settle impact right-continuous', imp.phase === 'bounce' && near(imp.vel.y, -0.5 * s.vImpact, 1e-9) && near(imp.pos.y, 1000));
  // first bounce apex absolute time: fallT + rebound0/g; y = 800
  const ap = s.at(s.fallT + s.train.bounces[0].rebound / 1000);
  ok('settle first apex y=800', near(ap.pos.y, 800, 1e-6) && near(ap.vel.y, 0, 1e-6));
  const rest = s.at(5000);
  ok('settle at(5000) == rest exactly', rest.phase === 'rest' && rest.pos.x === 100 && rest.pos.y === 1000 && rest.vel.y === 0);
  ok('settle events', s.events[0].type === 'launch' && s.events[1].type === 'impact' && s.events[s.events.length - 1].type === 'rest');
}
{
  // thrown UP from the floor: from (0,1000), vel0 (0,-600), g=1000 -> up 0.6s, lands t=1.2 with 600.
  const s = dropAndSettle({ x: 0, y: 1000 }, { vel0: { x: 0, y: -600 }, floorY: 1000, e: 0.5, g: 1000 });
  ok('floor-throw fallT=1.2', near(s.fallT, 1.2, 1e-12) && near(s.vImpact, 600, 1e-9));
  ok('floor-throw apex y=820 at t=.6', near(s.at(0.6).pos.y, 820) && s.at(0.6).phase === 'fall');
  // resting on the floor: immediate rest
  const s2 = dropAndSettle({ x: 5, y: 1000 }, { floorY: 1000, e: 0.5, g: 1000 });
  ok('floor-rest immediate', s2.fallT === 0 && s2.restT === 0 && s2.at(0).phase === 'rest' && s2.at(9).pos.x === 5);
  throws('below floor throws', () => dropAndSettle({ x: 0, y: 1200 }, { floorY: 1000, e: 0.5 }));
}

// ---- rollCircle: x0=0, floorY=1000, r=50, v0=400, decel=200 ----
// stopT = 2, distance = 400^2/400 = 400. centre y = 950. angle at stop = 400/50 = 8 rad.
{
  const r = rollCircle({ x0: 0, floorY: 1000, radius: 50, v0: 400, decel: 200 });
  ok('roll stopT/distance', near(r.stopT, 2) && near(r.distance, 400));
  const s1 = r.at(1); // d = 400 - 100 = 300
  ok('roll t=1', near(s1.pos.x, 300) && near(s1.pos.y, 950) && near(s1.angle, 6, 1e-12) && near(s1.vel.x, 200));
  const sStop = r.at(2);
  ok('roll at stop', near(sStop.pos.x, 400) && near(sStop.angle, 8, 1e-12) && sStop.vel.x === 0);
  const sLate = r.at(5000);
  ok('roll frozen after stop', sLate.pos.x === sStop.pos.x && sLate.angle === sStop.angle);
  // no-slip invariant: angle * radius == distance travelled, many t
  ok('roll no-slip invariant', [0.3, 0.7, 1.3, 1.9].every(t => near(r.at(t).angle * 50, r.at(t).pos.x - 0, 1e-9)));
  const r2 = rollCircle({ x0: 100, floorY: 1000, radius: 25, v0: -200, decel: 100 });
  ok('roll reverse', near(r2.stopT, 2) && near(r2.at(2).pos.x, 100 - 200) && near(r2.at(2).angle, -8, 1e-12));
  const r3 = rollCircle({ x0: 0, floorY: 1000, radius: 10, v0: 100, decel: 0 });
  ok('roll decel=0 forever', r3.stopT === Infinity && near(r3.at(3).pos.x, 300) && near(r3.at(3).angle, 30, 1e-12));
}

// ---- slideFriction: from (0,1000), v0=300, decel=150 ----
// stopT = 2, distance = 90000/300 = 300.
{
  const sl = slideFriction({ x: 0, y: 1000 }, { v0: 300, decel: 150 });
  ok('slide stopT/distance/stopPos', near(sl.stopT, 2) && near(sl.distance, 300) && near(sl.stopPos.x, 300) && sl.stopPos.y === 1000);
  const s1 = sl.at(1); // d = 300 - 75 = 225
  ok('slide t=1', near(s1.pos.x, 225) && near(s1.vel.x, 150) && s1.pos.y === 1000);
  ok('slide rest after stop', sl.at(5000).pos.x === 300 && sl.at(5000).vel.x === 0);
  const sl2 = slideFriction({ x: 500, y: 1000 }, { v0: -300, decel: 150 });
  ok('slide reverse', near(sl2.stopPos.x, 200) && near(sl2.at(1).pos.x, 500 - 225));
  throws('slide no-decel throws', () => slideFriction({ x: 0, y: 0 }, { v0: 10, decel: 0 }));
  const sl3 = slideFriction({ x: 7, y: 1000 }, { v0: 0, decel: 0 });
  ok('slide zero is rest', sl3.stopT === 0 && sl3.at(4).pos.x === 7);
}

// ---- pendulum: anchor (256,100), L=400, g=1000 -> omegaN = sqrt(2.5) ----
// theta0 = 0.3, released at rest, undamped: theta(t) = 0.3 cos(omegaN t).
// quarter period t = pi/(2 omegaN): theta = 0, omega = -0.3*omegaN.
{
  const p = pendulum({ anchor: { x: 256, y: 100 }, length: 400, theta0: 0.3, g: 1000 });
  const w = Math.sqrt(2.5);
  ok('pend regime under + omegaN', p.regime === 'under' && near(p.omegaN, w, 1e-12));
  const s0 = p.at(0);
  ok('pend t=0 bob', near(s0.bob.x, 256 + 400 * Math.sin(0.3)) && near(s0.bob.y, 100 + 400 * Math.cos(0.3)) && near(s0.omega, 0));
  const tq = Math.PI / (2 * w);
  const sq = p.at(tq);
  ok('pend quarter period', near(sq.angle, 0, 1e-12) && near(sq.omega, -0.3 * w, 1e-12) && near(sq.bob.x, 256) && near(sq.bob.y, 500));
  // bob speed at bottom = L * |omega| = 400*0.3*w, direction -x
  ok('pend bottom velocity', near(sq.vel.x, -400 * 0.3 * w, 1e-9) && near(sq.vel.y, 0, 1e-9));
  // half period: back to -0.3
  ok('pend half period', near(p.at(Math.PI / w).angle, -0.3, 1e-12));
  // damped: amplitude envelope e^{-lambda t}; lambda=0.1, at t=10 ratio e^-1 vs undamped peak
  const pd = pendulum({ anchor: { x: 0, y: 0 }, length: 400, theta0: 0.3, g: 1000, damping: 0.1 });
  const wd = Math.sqrt(2.5 - 0.01);
  const tPeak = 2 * Math.PI / wd; // one full damped period -> same phase, envelope e^{-0.1 t}
  ok('pend damped envelope', near(pd.at(tPeak).angle, 0.3 * Math.exp(-0.1 * tPeak), 1e-9));
  ok('pend damped initial omega (omega0=0)', near(pd.at(0).omega, 0, 1e-12));
  // critical: lambda = omegaN; theta(t) = (0.3 + (0 + lambda*0.3) t) e^{-lambda t}
  const pc = pendulum({ anchor: { x: 0, y: 0 }, length: 400, theta0: 0.3, g: 1000, damping: w });
  ok('pend critical regime', pc.regime === 'critical' && near(pc.at(1).angle, (0.3 + w * 0.3) * Math.exp(-w), 1e-9));
  // over: lambda = 3 > omegaN
  const po = pendulum({ anchor: { x: 0, y: 0 }, length: 400, theta0: 0.3, g: 1000, damping: 3 });
  ok('pend over regime, decays monotone', po.regime === 'over' && po.at(2).angle > 0 && po.at(2).angle < po.at(0.5).angle && near(po.at(500).angle, 0, 1e-6));
  throws('pend length 0 throws', () => pendulum({ anchor: { x: 0, y: 0 }, length: 0, theta0: 0.1 }));
}

// ---- propCarry + throwRelease: analytic carry path ----
// Carrier swings the grip along pos(t) = (100 + 200 t, 700 - 50 t + 25 t^2) for t in [0, 2]
// -> vel(t) = (200, -50 + 50 t). Release at t0 = 1.2: pos = (340, 676), vel = (200, 10).
// floorY = 1000, g = 1000, e = 0.5.
{
  const posFn = t => ({ x: 100 + 200 * t, y: 700 - 50 * t + 25 * t * t });
  const velFn = t => ({ x: 200, y: -50 + 50 * t });
  const carry = propCarry(posFn, { velFn, offset: { x: 0, y: 24 } });
  nearPt('carry pos applies offset', carry.pos(1.2), 340, 700);
  nearPt('carry vel ignores offset', carry.vel(1.2), 200, 10);
  const bare = propCarry(posFn);
  let bareThrew = false;
  try { bare.vel(0); } catch (e) { bareThrew = e instanceof RangeError; }
  ok('carry without velFn: vel() throws RangeError', bareThrew);

  const rel = throwRelease(carry, 1.2, { floorY: 1000, e: 0.5, g: 1000 });
  nearPt('release pos', rel.releasePos, 340, 700);
  nearPt('release vel', rel.releaseVel, 200, 10);
  // continuity: carried sample just before t0 vs settle sample at t0
  const before = rel.at(1.2 - 1e-7);
  const atRel = rel.at(1.2);
  ok('release pos continuity', near(before.pos.x, atRel.pos.x, 1e-3) && near(before.pos.y, atRel.pos.y, 1e-3));
  ok('release vel continuity AT t0 (exact)', atRel.vel.x === 200 && atRel.vel.y === 10 && atRel.phase === 'fall');
  ok('release phases', rel.at(0.5).phase === 'carry' && rel.at(rel.restT + 10).phase === 'rest');
  // post-release motion is dropAndSettle from (340,700) v0 (200,10):
  // drop 300: 500 t^2 + 10 t - 300 = 0 -> t = (-10 + sqrt(100 + 600000))/1000
  const fallT = (-10 + Math.sqrt(600100)) / 1000;
  ok('release fall time analytic', near(rel.settle.fallT, fallT, 1e-12));
  ok('release rest = settle rest shifted', near(rel.restT, 1.2 + rel.settle.restT, 1e-12) && rel.restPos.y === 1000);
  const lateSample = rel.at(5000);
  ok('release at(5000) rest at restPos', lateSample.pos.x === rel.restPos.x && lateSample.pos.y === 1000);
  ok('release events ordered', rel.events.map(e => e.type).join(',').startsWith('launch,release,impact') && rel.events[1].t === 1.2);
}

// ---- determinism + shuffled order: same samples regardless of call order ----
{
  const s = dropAndSettle({ x: 100, y: 200 }, { floorY: 1000, e: 0.5, g: 1000 });
  const times = [0, 0.3, 1.2649110640673518, 2.0, 3.3, 3.7, 5000];
  const forward = times.map(t => JSON.stringify(s.at(t)));
  const shuffledIdx = [5, 2, 6, 0, 4, 1, 3];
  const shuffled = new Array(times.length);
  for (const i of shuffledIdx) shuffled[i] = JSON.stringify(s.at(times[i]));
  ok('settle shuffled-order bit-identical', forward.every((v, i) => v === shuffled[i]));
  // independent rebuild == same samples (no hidden state anywhere)
  const s2 = dropAndSettle({ x: 100, y: 200 }, { floorY: 1000, e: 0.5, g: 1000 });
  ok('settle rebuild bit-identical', times.every(t => JSON.stringify(s.at(t)) === JSON.stringify(s2.at(t))));
  const p = pendulum({ anchor: { x: 1, y: 2 }, length: 300, theta0: 0.2, damping: 0.05, g: 900 });
  ok('pendulum shuffled bit-identical', JSON.stringify(p.at(7.7)) === JSON.stringify(p.at(7.7)) && JSON.stringify([p.at(3), p.at(1)]) !== '');
  ok('defaults exported', PHYS_G === 2400 && REST_APEX_EPSILON === 2);
}

console.log(`physics.test: ${pass} passed, ${fail} failed (${pass + fail} assertions)`);
if (fail > 0) process.exit(1);
