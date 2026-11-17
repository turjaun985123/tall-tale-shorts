// EX06 — FINN AND PIP: the v6 Definition-of-Done story at miniature
// scale (~22 s): Finn finds the injured bird Pip in the forest, helps
// her recover, and releases her. Every beat is a shipped system doing
// its real job — this file is the wave's integration proof in story
// form:
//   S01 locomotion driver (11)      S02 startle + tremble clips (09)
//   S03 acting chain (17)           S04 interaction handoff (19) +
//                                   prop physics (20)
//   S05 action hop (12) + gesture farewell (18), crane-up (v5 shots)
// Characters come from the shipped catalog defs (06): finn_fox +
// pip_bird, instantiated per set exactly as a production does.
import * as THREE from 'three';
import { seg } from './core/lib';
import { L, Wd } from './core/timing';
import { camera, type Engine } from './core/engine';
import { cut, createShoot, craneUp, slowPush, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import * as W2 from './core/world2';
import { applyAtmosphere } from './core/env';
import { mergePartials } from './core/clips';
import { PROPS, type ToonState } from './core/toon';
import { instantiate } from './core/characters';
import { idleBreatheClip, startleClip, trembleClip, poseClipFn } from './core/cliplib';
import { locomotion, locoDuration, type LocomotionSpec } from './core/locomotion';
import { arcV, camK } from './core/motion';
import { handoff, PAIR_UNIT_M, type HandoffPair } from './core/interact';
import { dropAndSettle } from './core/physics';
import { hop, rootOffsetM } from './core/actions';
import { chainActing, fearTrembleBuildClip, reliefExhaleClip, fearTrembleBuildDef, reliefExhaleDef } from './core/acting';
import { waveGoodbyeClip } from './core/gestures';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const FIELD: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

  // ── the forest clearing: meadow base + world2's forest dressing ─────
  const MD = WD.meadow(E, { fenceOn: false, treesOn: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const treeLine = W2.treeLine({ width: 46, rows: 3, depth: 26, seed: 7 });
  treeLine.position.set(0, 0, -18); MD.scene.add(treeLine);
  const brush = W2.underbrush({ n: 22, spread: 11, seed: 3 });
  brush.position.set(0, 0, -4.5); MD.scene.add(brush);
  const log = W2.fallenLog({ len: 3.2, r: 0.26, seed: 5 });
  log.position.set(1.9, 0, -1.2); log.rotation.y = 0.4; MD.scene.add(log);
  const pond = W2.pond({ r: 2.6, seed: 4 });
  pond.position.set(-4.8, 0, -3.2); MD.scene.add(pond);

  const finn = instantiate('finn_fox', { toon: { envMatch: true } }).toon;
  const pip = instantiate('pip_bird', { toon: { envMatch: true } }).toon;
  [finn, pip].forEach((p) => MD.scene.add(p.group));
  // The berry: a real 3D prop for the physics beat (painters carry it
  // while a hand holds it; the sphere flies the drop — see S04).
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), WD.mat({ color: '#B5372E' }));
  berry.castShadow = true; berry.visible = false;
  MD.scene.add(berry);

  // ── S01's walk, budgeted by line 0 (ex02's pattern) ──────────────────
  const walkSecs = Math.max(1.8, L(1) - 0.3 - cut(0));
  const spec: LocomotionSpec = {
    start: [-4.6, 1.4], heading: Math.PI / 2, height: 1.75,
    segments: [
      { kind: 'accel', style: 'normal', fromSpeed: 0, toSpeed: 1.15, dur: walkSecs * 0.25 },
      { kind: 'steady', style: 'normal', dur: walkSecs * 0.75 },
    ],
  };
  const DRIVE = locomotion(spec);
  const driveDur = locoDuration(spec);

  // ── the care arc, as ONE acting chain (S03 → S04, clock continuous
  // across the cut — chainActing is a pure ClipFn of its own t) ────────
  const careChain = chainActing([
    { fn: fearTrembleBuildClip, duration: fearTrembleBuildDef.duration },
    { fn: reliefExhaleClip, duration: reliefExhaleDef.duration },
  ]);

  // ── S04's handoff + the fumbled berry, built once at authoring time ──
  const FINN_W = { x: 0.55, z: 0.55 };               // Finn's world spot for S03/S04
  const PAIR: HandoffPair = handoff({
    a: { x: 0, ground: 1000, scale: 1 },
    b: { x: 330, ground: 1000, scale: 0.5 / 1.75, by: 190 },
    duration: 3.2, transferAt: 1.7,
  });
  const fumbleT = PAIR.duration + 0.5;               // pair-local: Pip fumbles the berry
  const DROP = dropAndSettle(PAIR.gripB(fumbleT), { vel0: { x: 26, y: 0 }, floorY: 1000, e: 0.35 });
  // physics events → cues (the S3 seam): each bounce is a soft 'pop'
  for (const ev of DROP.events) {
    if (ev.type === 'impact' || ev.type === 'bounce') cue(cut(3) + fumbleT + ev.t, 'pop', { gain: 0.35 });
  }
  // pair-frame (stage units, y down from the ground line) → world metres
  const pairToWorld = (p: { x: number; y: number }) => ({
    x: FINN_W.x + p.x * PAIR_UNIT_M,
    y: (1000 - p.y) * PAIR_UNIT_M,
    z: 0.95,
  });

  // ── 1 · Finn trots through the forest ────────────────────────────────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'Finn trots in through the pines (locomotion driver, accel → steady)', draw(lt, d, t, blit) {
      const f = DRIVE(Math.min(lt, driveDur));
      finn.at(f.at[0], 0, f.at[1]);
      finn.set({ mood: 'happy', ...f.state, blink: blink(t) });
      pip.group.visible = false; berry.visible = false;
      const cx = f.at[0];
      shoot(MD.scene, [finn], V3(cx - 1.8, 2.0, 7.2), V3(cx - 1.8, 2.0, 7.2), V3(cx, 1.3, f.at[1]), null, 1, FIELD);
      blit();
    } });
    cue(st + 0.05, 'whoosh', { gain: 0.4 }); }

  // ── 2 · the tiny cry: discovery ──────────────────────────────────────
  { const st = cut(1), wCry = Wd('cry', 1);
    add({ id: 'S02', at: st, note: 'beneath the log: Finn startles on "cry"; Pip sits hurt on the log, trembling, in tears', draw(lt, d, t, blit) {
      pip.group.visible = true;
      finn.at(-0.7, 0, 1.0);
      finn.set(mergePartials(idleBreatheClip(t), startleClip(t - wCry), { look: [0.55, 0.25], blink: blink(t) }));
      pip.at(1.7, 0, -1.0);
      pip.set(mergePartials(trembleClip(t, { intensity: 0.6 }), {
        mood: 'sad', tears: true, legs: 'sit', sitOn: log.seatY, blink: blink(t, 0.5),
      }));
      const f = slowPush(V3(-0.2, 1.8, 7.6), V3(0.1, 1.7, 6.6), V3(0.5, 1.1, -0.2), camK(lt, d));
      shoot(MD.scene, [finn, pip], V3(f.pos.x, f.pos.y, f.pos.z), V3(f.pos.x, f.pos.y, f.pos.z), V3(f.look.x, f.look.y, f.look.z), null, 1, FIELD);
      blit();
    } });
    cue(wCry, 'pop', { gain: 0.5 }); }

  // ── 3 · Finn comes closer; Pip's fear begins ─────────────────────────
  { const st = cut(2);
    add({ id: 'S03', at: st, note: 'Finn kneels into the listen pose; Pip (down from the log) starts the fear→relief acting chain', draw(lt, d, t, blit) {
      finn.at(FINN_W.x, 0, FINN_W.z);
      finn.set(mergePartials(idleBreatheClip(t), poseClipFn('listen', 3)(lt), { mood: 'worried', blink: blink(t) }));
      pip.at(FINN_W.x + 330 * PAIR_UNIT_M, 0, FINN_W.z);
      pip.set(mergePartials(careChain.fn(t - cut(2)), { blink: blink(t, 0.5) }));
      shoot(MD.scene, [finn, pip], V3(0.85, 1.45, 6.4), V3(0.9, 1.4, 6.0), V3(0.85, 0.9, 0.3), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } }); }

  // ── 4 · the care beat: a berry, hand to hand — then fumbled ─────────
  { const st = cut(3);
    add({ id: 'S04', at: st, note: 'handoff: Finn gives Pip the berry (grip-solved arms, one shared object path); she fumbles it — dropAndSettle bounces it to rest at their feet', draw(lt, d, t, blit) {
      const pairT = lt;
      const holder = PAIR.holderAt(pairT);
      const held = pairT < fumbleT;
      finn.at(FINN_W.x, 0, FINN_W.z);
      finn.set(mergePartials(PAIR.a(pairT), {
        mood: pairT > 2 ? 'happy' : 'neutral', blink: blink(t),
        ...(held && holder !== 'b' ? { holdR: PROPS.apple } : {}),
      }));
      pip.at(FINN_W.x + 330 * PAIR_UNIT_M, 0, FINN_W.z);
      pip.set(mergePartials(PAIR.b(pairT), careChain.fn(t - cut(2)), {
        blink: blink(t, 0.5),
        ...(held && holder !== 'a' ? { holdL: PROPS.apple } : {}),
      }));
      if (held) { berry.visible = false; }
      else {
        const s = DROP.at(pairT - fumbleT), w = pairToWorld(s.pos);
        berry.visible = true; berry.position.set(w.x, w.y, w.z);
      }
      shoot(MD.scene, [finn, pip], V3(0.85, 1.4, 6.0), V3(0.9, 1.35, 5.7), V3(0.85, 0.85, 0.4), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } }); }

  // ── 5 · recovery, and the release ────────────────────────────────────
  { const st = cut(4), wFlew = Wd('flew', 4);
    const HOP = hop({});
    add({ id: 'S05', at: st, note: 'recovered: Pip test-hops (action clip + root offset), then on "flew" she arcs away over the pond; Finn waves goodbye under a crane-up', draw(lt, d, t, blit) {
      berry.visible = false;
      finn.at(FINN_W.x, 0, FINN_W.z);
      finn.set(mergePartials(idleBreatheClip(t), waveGoodbyeClip(t - wFlew), { mood: 'happy', blink: blink(t) }));
      const pipBase = { x: FINN_W.x + 330 * PAIR_UNIT_M, z: FINN_W.z };
      if (t < wFlew) {
        // test hops: the action clip's state on set(), its root arc on at()
        const hopT = (lt % (HOP.duration + 0.6));
        if (hopT < HOP.duration) {
          const off = rootOffsetM(HOP, hopT, 0.5);
          pip.at(pipBase.x + off.dx, off.dy, pipBase.z);
          pip.set(mergePartials(HOP.fn(hopT), { mood: 'happy', blink: blink(t, 0.5) }));
        } else {
          pip.at(pipBase.x, 0, pipBase.z);
          pip.set(mergePartials(idleBreatheClip(t, { intensity: 0.7 }), { mood: 'happy', blink: blink(t, 0.5) }));
        }
      } else {
        const u = seg(t, wFlew, wFlew + 2.6);
        const pos = arcV({ x: pipBase.x, y: 0, z: pipBase.z }, { x: 4.4, y: 2.9, z: -2.8 }, 1.1, u);
        pip.at(pos.x, pos.y, pos.z);
        pip.set({ mood: 'happy', lean: -12, bob: Math.sin(t * 20) * 3, blink: blink(t, 0.5) });
        if (u >= 1) pip.group.visible = false;
      }
      const f = craneUp(V3(0.9, 1.4, 6.2), V3(1.6, 2.85, 8.6), V3(0.85, 0.8, 0.4), V3(1.8, 1.05, -0.6), camK(lt, d));
      shoot(MD.scene, [finn, pip], V3(f.pos.x, f.pos.y, f.pos.z), V3(f.pos.x, f.pos.y, f.pos.z), V3(f.look.x, f.look.y, f.look.z), null, 1, FIELD);
      blit();
    } });
    cue(wFlew, 'whoosh', { gain: 0.6 }); }

  return { shots: S, cues: CUES };
}

// ToonState is re-exported for readers tracing the painter fields used
// above (holdR/holdL in S04 are ToonState's held-prop channels).
export type { ToonState };
