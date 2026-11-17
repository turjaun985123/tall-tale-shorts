// example-scene.ts — Agent 11 staged example (Batch rule 8: code + unit
// proofs ship now; QA renders this later — it is NOT executed by the unit
// tests, Toon needs THREE/canvas).
//
// One continuous locomotion performance for a kid-height character
// (Finn-shaped: height 1.1 — pass your own cast member + appendages):
//   sneak out → break into a happy walk → quarter-turn → jog → skid stop.
// Everything is ONE locomotion() driver: a pure function of shot-local t,
// so capture can seek frames in any order. Drop into a shot's draw():
//
//   const finnWalk = finnExample();            // build once, at shot scope
//   // inside draw(lt):  finnWalk(finn, lt, camera);
//
// The pose under the gait is the shot's business (base pose + mood are
// other layers); this example layers a mood per beat over the gait to
// show it (clips.ts LAYER_ORDER: base → locomotion → … → face).
import { locomotion, type LocoFrame } from '../../template/src/core/locomotion';
import type { Mood, Toon } from '../../template/src/core/toon';

const DRIVE = locomotion({
  start: [-3.4, 1.2],
  heading: Math.PI / 2, // travel +x across the set
  height: 1.1,          // kid proportions: stride guidance scales (0.35·h·factor)
  segments: [
    { kind: 'accel', style: 'sneak', fromSpeed: 0, toSpeed: 0.55, dur: 0.7 },
    { kind: 'steady', style: 'sneak', dur: 2.2 },                    // creeping
    { kind: 'accel', style: 'happy', from: 'sneak', fromSpeed: 0.55, toSpeed: 1.45, dur: 0.8 },
    { kind: 'steady', style: 'happy', dur: 1.6 },                    // out in the open, bouncing
    { kind: 'turn', angle: -Math.PI / 2, steps: 2, dur: 0.45 },     // pivot toward camera-left
    { kind: 'accel', style: 'jog', from: 'happy', fromSpeed: 1.45, toSpeed: 2.4, dur: 0.7 },
    { kind: 'steady', style: 'jog', dur: 1.4 },
    { kind: 'decel', style: 'jog', fromSpeed: 2.4, dur: 0.85, skid: 0.12 }, // skid stop, ring + settle
  ],
});

/** Mood per beat (the face layer's channel — locomotion never sets it). */
function beatMood(f: LocoFrame): Mood {
  if (f.segment <= 1) return 'sly';
  if (f.segment <= 3) return 'happy';
  if (f.segment === 4) return 'shock';
  return 'determined';
}

export function finnExample() {
  return (finn: Toon, lt: number): LocoFrame => {
    const f = DRIVE(lt);
    finn.at(f.at[0], 0, f.at[1]);            // position is the shot's job (ΔC-6) — the driver evaluates it
    // f.facing is the travel heading (radians) for shots that yaw the plane;
    // profile staging (face(camera)) ignores it.
    // Base layer: the engine's neutral defaults — the gait state supplies
    // legs/phase/bob/lean/arms; mood rides on top from the face layer.
    finn.set({ mood: beatMood(f), ...f.state });
    return f;
  };
}
