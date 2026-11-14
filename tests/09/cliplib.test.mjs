// cliplib tests (Agent 09) — run: bun cliplib.test.mjs
// Proves, per the seat brief: every clip evaluates to a sane Partial<ToonState>
// at 5 timestamps (fields in range, no NaN), loop-wrap equality for looping
// clips, determinism under shuffled evaluation order, and poseToClip matching
// poseTrack at sampled t for ALL 17 poses. Plus the library's own invariants:
// builder fns equal evalClip(def) at defaults (the catalogued def IS the
// default performance), params behave, fn-native clips equal the motion.ts
// helpers they wrap.
import {
  CLIP_BASE_STATE, CLIP_DEFS, CLIP_LIBRARY, celebrateClip, getClipDef, getClipFn,
  idleBreatheClip, laughClip, makeTalkLoop, nodClip, pointClip, poseClipFn,
  poseToClip, scalePartial, shakeHeadClip, startleClip, waveClip,
} from '../../template/src/core/cliplib.ts';
import { evalClip, mergePartials } from '../../template/src/core/clips.ts';
import { poseTrack, reactCue, talkTrack } from '../../template/src/core/motion.ts';
import { POSES, POSE_NAMES } from '../../template/src/core/poses.ts';
import { EXAMPLE_DURATION, WORDS, friendStateAt, heroStateAt } from './example-scene.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const near = (a, b, m, e = 1e-9) => ok(typeof a === 'number' && Math.abs(a - b) <= e, `${m} (got ${a}, want ${b})`);
const canon = (v) => {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${k}:${canon(v[k])}`).join(',')}}`;
  return String(v);
};
const eqCanon = (a, b, m) => ok(canon(a) === canon(b), `${m}\n  got  ${canon(a)}\n  want ${canon(b)}`);

// The 19 moods, verbatim (toon.ts:45) — hardcoded here so a toon.ts mood
// rename fails THIS suite loudly instead of silently passing.
const MOODS = ['neutral', 'smug', 'happy', 'laugh', 'shock', 'worried', 'angry', 'sad', 'sly', 'proud',
  'tired', 'dizzy', 'determined', 'embarrassed', 'awe', 'suspicious', 'relieved', 'puzzled', 'deadpan'];
// mix.py's real FX table (mix.py:122) — event cues must come from here.
const FX = ['ding', 'chirp', 'chug', 'stamp', 'inhale', 'heartbeat', 'whoosh', 'slide', 'pop', 'plop',
  'gulp', 'boing', 'bubbles', 'sizzle', 'sparkle', 'thud', 'slam', 'sting', 'tock', 'zip', 'alarm'];
// Documented channel envelopes (clips.ts channel notes + pose extremes, with
// headroom): a clip emitting outside these is a bug, not a style choice.
const RANGES = {
  blink: [0, 1], talk: [0, 1], sweat: [0, 1], lean: [-20, 20], bob: [-20, 16],
  squash: [-0.08, 0.16], headTilt: [-18, 18], headTurn: [-1, 1], camPitch: [-1, 1], phase: [-7, 7],
};
function sane(partial, label) {
  ok(partial && typeof partial === 'object', `${label}: returns an object`);
  for (const [f, v] of Object.entries(partial ?? {})) {
    if (v === undefined) continue;
    if (f === 'mood') { ok(MOODS.includes(v), `${label}: mood '${v}' is a real mood`); continue; }
    if (Array.isArray(v)) {
      ok(v.every((c) => Number.isFinite(c)), `${label}: ${f} tuple all finite`);
      if (f === 'look') ok(v.length === 2 && v.every((c) => c >= -1 && c <= 1), `${label}: look in [-1,1]`);
      if (f === 'armL' || f === 'armR') ok(v[0] >= -30 && v[0] <= 185 && v[1] >= -145 && v[1] <= 105, `${label}: ${f} angles in envelope (got ${v})`);
      continue;
    }
    if (typeof v === 'number') {
      ok(Number.isFinite(v), `${label}: ${f} finite`);
      const r = RANGES[f];
      if (r) ok(v >= r[0] - 1e-9 && v <= r[1] + 1e-9, `${label}: ${f}=${v} in [${r}]`);
    }
  }
}

// ---------------------------------------------------------- registry + defs
ok(CLIP_DEFS.length === 13, `13 static clips registered (got ${CLIP_DEFS.length})`);
ok(new Set(CLIP_DEFS.map((d) => d.id)).size === 13, 'clip ids unique');
for (const def of CLIP_DEFS) {
  ok(def.duration > 0, `${def.id}: duration > 0`);
  ok(['none', 'wrap', 'pingpong'].includes(def.loop), `${def.id}: honest loop mode '${def.loop}'`);
  ok(def.rootMotion && def.rootMotion.kind === 'none', `${def.id}: rootMotion none (Agent 11 owns travel)`);
  for (const [name, pd] of Object.entries(def.params ?? {})) {
    ok(pd.def >= (pd.min ?? -Infinity) && pd.def <= (pd.max ?? Infinity), `${def.id}: param ${name} default inside its range`);
  }
  for (const ev of def.events ?? []) ok(FX.includes(ev.cue), `${def.id}: event cue '${ev.cue}' exists in mix.py FX`);
  eqCanon(getClipDef(def.id), def, `${def.id}: getClipDef round-trips`);
  ok(typeof getClipFn(def.id) === 'function', `${def.id}: getClipFn resolves`);
}
let threw = false;
try { getClipFn('no_such_clip'); } catch { threw = true; }
ok(threw, 'getClipFn throws loud on an unknown id (Rule 8)');

// ------------------------------------------- per-clip sanity, 5 timestamps
for (const [id, { def, fn }] of Object.entries(CLIP_LIBRARY)) {
  for (const f of [0, 0.25, 0.5, 0.8, 1]) sane(fn(def.duration * f), `${id} @${(def.duration * f).toFixed(2)}s`);
}

// ------------------------------------------------------- loop-wrap equality
for (const id of ['idle_breathe', 'idle_look_around', 'tremble_clip']) {
  const { def, fn } = CLIP_LIBRARY[id];
  eqCanon(fn(def.duration), fn(0), `${id}: wrap value(duration) == value(0)`);
  eqCanon(fn(def.duration + 0.37), fn(0.37), `${id}: wrap value(duration + 0.37) == value(0.37)`);
}
{
  const { def, fn } = CLIP_LIBRARY.sleepy_sway; // the pingpong clip
  for (const x of [0.3, 1.1]) eqCanon(fn(def.duration + x), fn(def.duration - x), `sleepy_sway: pingpong mirrors at duration ± ${x}`);
}

// ------------------------------------------------- determinism under shuffle
for (const [id, { def, fn }] of Object.entries(CLIP_LIBRARY)) {
  const times = [0.11, 0.34, 0.57, 0.83].map((f) => def.duration * f);
  const inOrder = times.map((t) => canon(fn(t)));
  const shuffled = [2, 0, 3, 1].map((i) => canon(fn(times[i])));
  const byTime = {};
  [2, 0, 3, 1].forEach((ti, k) => { byTime[ti] = shuffled[k]; });
  ok(times.every((_, i) => byTime[i] === inOrder[i]), `${id}: shuffled evaluation order -> identical results`);
}

// -------------------------------------- builder invariant: fn == evalClip(def)
for (const [id, { def, fn }] of Object.entries(CLIP_LIBRARY)) {
  if (id === 'startle_clip') continue; // fn-native: proven against reactCue below
  for (const f of [0, 0.3, 0.7, 1]) {
    eqCanon(fn(def.duration * f), evalClip(def, def.duration * f), `${id}: fn(t) == evalClip(def, t) at defaults (t=${(def.duration * f).toFixed(2)})`);
  }
}

// ------------------------------------------------- poseToClip == poseTrack
ok(POSE_NAMES.length === 17, `17 poses on the bridge (got ${POSE_NAMES.length})`);
for (const name of POSE_NAMES) {
  const pose = POSES[name];
  const def = poseToClip(name, 1.2);
  const fn = poseClipFn(name, 1.2);
  ok(def.id === `pose_${name}` && def.duration === 1.2 && def.loop === 'none', `poseToClip(${name}): id/duration/loop`);
  const mid = fn(0.175); // halfway through the 0.35 s default move
  for (const [f, v] of Object.entries(pose)) {
    if (typeof v === 'number') {
      const expected = poseTrack([[0, CLIP_BASE_STATE[f]], [0.35, v, 0.35]], 0.175);
      near(mid[f], expected, `poseToClip(${name}).${f} matches poseTrack mid-move`, 1e-9);
    } else if (Array.isArray(v)) {
      v.forEach((c, i) => {
        const expected = poseTrack([[0, CLIP_BASE_STATE[f][i]], [0.35, c, 0.35]], 0.175);
        near(mid[f]?.[i], expected, `poseToClip(${name}).${f}[${i}] matches poseTrack mid-move`, 1e-9);
      });
    }
  }
  eqCanon(fn(0.6), pose, `poseToClip(${name}): settled state == POSES.${name} exactly`);
  if (pose.mood) {
    ok(fn(0.1).mood === 'neutral', `poseToClip(${name}): mood still base before arrival`);
    ok(fn(0.6).mood === pose.mood, `poseToClip(${name}): mood steps to '${pose.mood}' at arrival`);
  }
  sane(fn(0.175), `poseToClip(${name}) mid`);
  sane(fn(0.6), `poseToClip(${name}) held`);
}

// ------------------------------------------------------------- startle_clip
eqCanon(startleClip(0.2), {}, 'startle: silent before the drift window (hit - 0.25)');
ok(startleClip(0.48).blink === 1, 'startle: blink mask is a full 1 at hit + 0.03 (the mood swap hides here)');
ok(startleClip(0.75).mood === 'shock', 'startle: shock face in the hold');
eqCanon(startleClip(0.82).look, [-0.5, 0], 'startle: take-2 gaze flicks AWAY at hit + 0.37 (mood holds)');
ok(startleClip(0.82).mood === 'shock' && startleClip(0.82).blink === undefined, 'startle: take-2 flick is unmasked mid-window');
ok(startleClip(0.85).blink === 1, 'startle: second masked blink at hit + 0.40 (reactCue dt in [0.395, 0.425))');
for (const t of [0.5, 0.9, 1.2]) {
  eqCanon(startleClip(t), reactCue(t, 0.45, { dir: 1, takes: 2, hold: 0.9 }), `startle == reactCue(t, 0.45, takes 2) at t=${t}`);
}
near(startleClip(0.9, { intensity: 0.5 }).squash, startleClip(0.9).squash * 0.5, 'startle: intensity scales the squash ring', 1e-9);
ok(startleClip(0.48, { intensity: 0.5 }).blink === 1, 'startle: intensity never thins the blink mask');

// --------------------------------------------------------------- talk_loop
{
  const words = [{ s: 0.2, e: 0.6, line: 0 }, { s: 0.8, e: 1.2, line: 0 }];
  const tl = makeTalkLoop(words);
  near(tl.def.duration, 1.2, 'talk_loop: duration derives from the word timings');
  ok(tl.def.params.speed === undefined, 'talk_loop: no speed param (narration is the master clock)');
  for (const t of [0, 0.3, 0.7, 1.0, 1.5]) {
    near(tl.fn(t).talk, talkTrack(words, t, { gain: 0.85, rate: 0.14 }), `talk_loop == talkTrack at t=${t}`, 1e-12);
    sane(tl.fn(t), `talk_loop @${t}`);
  }
  ok(tl.fn(0.7).talk === 0, 'talk_loop: mouth closed in the gap between words');
  ok(tl.fn(0.1).talk === 0, 'talk_loop: mouth closed before the first word');
  near(tl.fn(0.3, { intensity: 0.5 }).talk, talkTrack(words, 0.3, { gain: 0.425, rate: 0.14 }), 'talk_loop: intensity scales gain', 1e-12);
}

// -------------------------------------------------------- params behaviour
near(nodClip(0.3).bob, 5.5, 'nod: peak dip at the authored key', 1e-9);
near(nodClip(0.3, { intensity: 0 }).bob, 0, 'nod: intensity 0 = no dip', 1e-9);
near(nodClip(0.15, { speed: 2 }).bob, nodClip(0.3).bob, 'nod: speed 2 at t/2 == t (contract speed)', 1e-9);
ok(shakeHeadClip(0.16).headTurn > 0, 'shake_head: first swing positive at dir +1');
ok(shakeHeadClip(0.16, { dir: -1 }).headTurn < 0, 'shake_head: dir -1 mirrors the first swing');
eqCanon(pointClip(0.8).armR, POSES.point.armR, 'point: right arm at the pose by 0.8 s');
eqCanon(pointClip(0.8, { dir: -1 }).armL, POSES.point.armR, 'point: dir -1 puts the pointing arm on the left');
eqCanon(pointClip(0.8, { dir: -1 }).armR, POSES.point.armL, 'point: dir -1 rests the right arm');
ok(canon(waveClip(1.2, { wags: 1 })) !== canon(waveClip(1.2, { wags: 4 })), 'wave: wags count changes the mid-clip forearm');
eqCanon(scalePartial(POSES.wave, 1), POSES.wave, 'scalePartial k=1 is the identity (exact)');
eqCanon(scalePartial(POSES.wave, 0).armR, CLIP_BASE_STATE.armR, 'scalePartial k=0 collapses to base');

// ------------------------------------------------- composition (the S1 law)
{
  const merged = mergePartials(idleBreatheClip(2.0), nodClip(0.3));
  eqCanon(merged.bob, nodClip(0.3).bob, 'layering: the acting clip owns bob over the idle');
  const idleOnly = mergePartials(idleBreatheClip(2.0), { bob: undefined });
  ok(idleOnly.squash === idleBreatheClip(2.0).squash, 'layering: idle channels survive under the gesture');
  ok(laughClip(0.5).mood === 'laugh', 'laugh: face lands and holds mid-clip');
  ok(celebrateClip(0.5).squash === POSES.celebrate.squash, 'celebrate: pose squash present under the hop track');
}

// ---------------------------------------------------------- example scene
for (const lt of [0, 1, 2.5, 3, 4.5, 6.4]) {
  sane(heroStateAt(lt), `example hero @${lt}`);
  sane(friendStateAt(lt), `example friend @${lt}`);
}
ok(EXAMPLE_DURATION === 6.5 && WORDS.length === 3, 'example: duration + line present');
ok(heroStateAt(2.48).blink === 1, 'example: the startle blink mask fires at 2.48 s');
eqCanon(heroStateAt(4.5).armL, POSES.point.armR, 'example: hero points left (dir -1) mid-line');
ok(friendStateAt(4.0).mood === 'laugh', 'example: friend is laughing at 4.0 s');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
