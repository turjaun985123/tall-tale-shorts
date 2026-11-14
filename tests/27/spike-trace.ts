// spike-trace.ts — a qaframes trace spec that MIRRORS the P1-B spike film
// (~/workspace/tall-tale-v6-work/spike-fox/src/shots.ts) function for
// function, so the sheet+ demo annotates REAL captured frames with the
// state that actually produced them — no invented data:
//
//   - shot boundaries are the film's line starts (spike-fox/data/
//     lines.json): S01 at 0, S02 at L(1)=5.008, S03 at L(2)=9.034,
//     duration 13.349.
//   - every state value below is the spike's own expression, transcribed
//     1:1 (same motion.ts helpers, same constants) — tailA/earA/wingA are
//     the spike's appendage channels.
//   - the spike is pre-clip hand composition, so clipsAt names the hand
//     idioms with a 'hand:' prefix — provenance stays honest on the sheet.
//   - the spike uses a STATIC noon atmosphere (applyAtmosphere), no env
//     animation system: envAt is envanim's REST_ENV_STATE by construction.
//   - the spike has no gaze system and no controller: both are omitted,
//     and the annotations omit them too.

import { clamp, lerp, eio } from '../../template/src/core/lib';
import { walkPhase, walkBob, blinkDirector, reactCue, settle } from '../../template/src/core/motion';
import { REST_ENV_STATE } from '../../template/src/core/envanim';
import type { TraceSpec } from '../../template/src/core/qaframes';
import type { ToonState } from '../../template/src/core/toon';
import type { Vec3Like } from '../../template/src/core/motion';

const AT = [0, 5.008, 9.034];
const DUR = 13.349;
const D = [AT[1] - AT[0], AT[2] - AT[1], DUR - AT[2]];
const HIT = 1.2;
const blinkF = blinkDirector(7), blinkB = blinkDirector(23);
const shotOf = (t: number) => (t < AT[1] ? 0 : t < AT[2] ? 1 : 2);

function finnState(t: number): Partial<ToonState> {
  const s = shotOf(t), lt = t - AT[s], d = D[s];
  if (s === 0) return { mood: 'happy', blink: blinkF(t), armL: [14, 8], armR: [14, 8], tailA: 0.14 * Math.sin(lt * 1.3), earA: 0.05 * Math.sin(lt * 0.9) } as Partial<ToonState>;
  if (s === 1) {
    const x = lerp(-1.8, 1.8, clamp(lt / d)), phase = walkPhase(x + 1.8, 0.62);
    return { legs: 'walk', phase, bob: walkBob(phase, 5), mood: 'happy', blink: blinkF(t), tailA: -1.75 + 0.18 * Math.sin(phase), earA: 0.1 } as Partial<ToonState>;
  }
  const rc = reactCue(lt, HIT, { dir: 1, takes: 2 });
  return { ...rc, blink: Math.max(blinkF(t), rc.blink ?? 0), tailA: -0.15 + 0.45 * settle(lt, HIT, 3.5, 4), earA: -0.3 * settle(lt, HIT, 5, 3) } as Partial<ToonState>;
}

function finnPos(t: number): Vec3Like {
  const s = shotOf(t), lt = t - AT[s];
  if (s === 0) return { x: -0.65, y: 0, z: -1 };
  if (s === 1) return { x: lerp(-1.8, 1.8, clamp(lt / D[1])), y: 0, z: -1 };
  return { x: -0.35, y: 0, z: -1 };
}

function birdState(t: number): Partial<ToonState> {
  const s = shotOf(t), lt = t - AT[s];
  if (s === 0) return { mood: 'neutral', blink: blinkB(t), wingA: 0.1 * Math.sin(lt * 2.1) } as Partial<ToonState>;
  if (s === 1) {
    const hop = Math.abs(Math.sin(lt * 5.2));
    return { legs: hop > 0.55 ? 'jump' : 'stand', wingA: -0.55 * hop, mood: 'happy', blink: blinkB(t) } as Partial<ToonState>;
  }
  const hk = clamp((lt - HIT) / 0.8), startled = hk > 0 && hk < 1;
  return { legs: startled ? 'jump' : 'stand', wingA: startled ? -0.85 * Math.sin(hk * Math.PI * 2) * (1 - hk * 0.4) : 0, mood: 'shock', blink: blinkB(t) } as Partial<ToonState>;
}

function birdPos(t: number): Vec3Like {
  const s = shotOf(t), lt = t - AT[s];
  if (s === 0) return { x: 0.6, y: 0, z: -0.75 };
  if (s === 1) {
    const x = lerp(-1.8, 1.8, clamp(lt / D[1])), hop = Math.abs(Math.sin(lt * 5.2));
    return { x: x + 0.95, y: hop * 0.14, z: -0.7 };
  }
  const hk = clamp((lt - HIT) / 0.8), startled = hk > 0 && hk < 1;
  return { x: 0.75, y: startled ? Math.sin(hk * Math.PI) * 0.3 : 0, z: -0.55 };
}

export function buildSpikeTraceSpec(): TraceSpec {
  return {
    duration: DUR,
    chars: [
      {
        id: 'finn', height: 1.75, posAt: finnPos, stateAt: finnState,
        clipsAt: (t) => [['hand:idle-sway', 'hand:walkPhase', 'hand:reactCue'][shotOf(t)]],
      },
      {
        id: 'bird', height: 0.5, posAt: birdPos, stateAt: birdState,
        clipsAt: (t) => [['hand:wing-idle', 'hand:hop+flap', 'hand:startle-hop'][shotOf(t)]],
      },
    ],
    envAt: () => ({ ...REST_ENV_STATE }),
    camAt: (t) => {
      const s = shotOf(t), lt = t - AT[s];
      if (s === 0) return { pos: [0, 1.7, 4.6], look: [0, 1.25, -1], fov: 36 };
      if (s === 1) {
        const x = lerp(-1.8, 1.8, clamp(lt / D[1]));
        return { pos: [x * 0.55, 1.7, 4.3], look: [x * 0.8, 1.2, -1], fov: 36 };
      }
      const u = eio(clamp(lt / D[2]));
      return { pos: [lerp(0, 0.1, u), lerp(1.7, 1.6, u), lerp(4.6, 3.9, u)], look: [0.1, 1.25, -0.9], fov: 36 };
    },
    shotAt: (t) => ['S01', 'S02', 'S03'][shotOf(t)],
  };
}
