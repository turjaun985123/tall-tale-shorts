// tests/04/example-scene.ts — STAGED EXAMPLE (QA renders this later;
// Agent 04's seat runs no captures).
//
// The p0-04 audit sentence, staged using ONLY items that
// template/tools/discover.py finds in the merged catalog + v6 fragments:
//
//   discover.py plan "Happy fox running through a forest, stopping
//   suddenly after noticing a butterfly"
//     character  FOUND  character:finn_fox      (reg-06)
//     acting     FOUND  mood:happy              (index)
//     locomotion FOUND  clip:runJog             (reg-11)
//     transition FOUND  clip:decelStop          (reg-11)
//     reaction   FOUND  motion:reactCue         (index)
//     gaze       FOUND  motion:gazeAt           (reg-16)
//     secondary  FOUND  motion:tailChain        (reg-14)
//     set        FOUND  set:forest              (reg-23)
//     camera     FOUND  shot:panFollow          (reg-21)
//     interaction PARTIAL — a mechanism exists (reg-08 handTarget is
//     IK, not noticing) and there is still no butterfly prop: the
//     noticing below is composed from reactCue + gazeAt, and the
//     butterfly is a placeholder comment, NOT a faked asset.
//
// Beat: Finn runs happily through the forest (0–4 s), notices the
// butterfly (4 s), skids to a stop (4–5.2 s), gaze locked on it,
// tail still swinging from the run, ears flicking at the surprise.

import { instantiate } from './core/characters';
import { locomotion } from './core/locomotion';
import { reactCue } from './core/motion';
import { gazeAt } from './core/face';
import { tailChain, earFlick } from './core/secondary';
import { forest } from './core/world2';
import { panFollow } from './core/cinema';

export function foxButterflyScene(E: any, S: any) {
  const set = forest(E, { seed: 7, sunset: true });
  const finn = instantiate('finn_fox', { toon: { envMatch: true } }).toon;

  // Locomotion: run segment, then a decel segment into the stop.
  // (locomotion driver + runJog + decelStop — all discovered clips.)
  const drive = locomotion({
    start: [-6, 0], heading: 0, height: 1.75, stride: 0.9,
    params: {},
    segments: [
      { clip: 'runJog', until: 4.0 },
      { clip: 'decelStop', fromSpeed: 3.2, dur: 1.2 },
    ],
  });

  const BUTTERFLY_AT = [2.2, 1.6, 0]; // staging point only — no prop yet

  S.addShot({
    dur: 7,
    setup(p: any, t: number, cam: any) {
      const f = drive(t);
      p.place(finn, f.at, f.facing);
      p.set({ mood: t < 4 ? 'happy' : 'shock' });
      // Reaction + gaze at the notice beat (t = 4.0).
      if (t >= 4) {
        const g = gazeAt({ pos: f.at, height: 1.75 }, BUTTERFLY_AT, cam);
        p.set({ look: g.look, headTurn: g.headTurn });
        p.apply(reactCue(t, 4.0, { mood: 'shock', takes: 2 }));
        p.apply(earFlick(t, 4.0, { intensity: 1 }));
      }
      // Tail keeps the run's energy, then settles — secondary motion.
      p.applyTail(tailChain(f, 3, { wagAmp: 0.4 }, t));
      return panFollow((tt: number) => drive(tt).at, { offset: [0, 1.2, 7] });
    },
  });
  return { set, finn };
}
