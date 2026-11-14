// example-env.ts — Agent 22's staged example: ONE beach shot's environment
// animation, composed the way a project's shots.ts will compose envanim
// inside its draw(t) (v6 wave, Agent 22's seam: EnvState + systems).
//
// The shot: a beach (world.beach) at late afternoon, a squall arriving.
// The set itself never animates — the shot applies these handles per frame:
//
//   trees      rotation.z/x from treeSway()   — 4 shore trees, mixed kinds,
//                                               planted at x = -9, -3, 4, 9
//   clouds     sprite x += cloudDrift()       — 2 parallax layers
//   foam       foam[i].position.z = base + waves().advance (per strip lag)
//   sea        sea.position.y = waves().level; water sparkle via envState
//   rain       an overlay plane batch fed by rain() field params
//   lantern    a lantern3D point light driven by fireFlicker()
//   weather    envStateAt() underneath, one EnvClip swelling the wind and
//              rain as the squall line lands at lt 6
//
// This file stays engine-free (no three import) so the unit test can
// smoke-run it and a later QA seat can render it as-is inside a real
// shots.ts: everything below is exactly the numbers the shot would apply.
import {
  treeSway, waves, rain, cloudDrift, fireFlicker, envClipState,
} from '../../template/src/core/envanim.ts';
import type {
  EnvParams, EnvState, RainField, SwayAngles, EnvClipDef,
} from '../../template/src/core/envanim.ts';

/** The squall: wind and rain swell in over lt 6–8, hold, ease off by 14. */
export const SQUALL_CLIP: EnvClipDef = {
  id: 'squall-arrives',
  duration: 16,
  tracks: [
    { kind: 'scalar', field: 'wind', keys: [[0, 0.45], [6, 0.45], [8, 0.95], [12, 0.95], [14, 0.5], [16, 0.5]] },
    { kind: 'scalar', field: 'rainAmt', keys: [[0, 0], [6.5, 0], [8, 0.8], [12, 0.8], [14, 0.1], [16, 0.1]] },
  ],
};

/** The shot's base weather (before the squall clip is layered over it). */
export const EXAMPLE_PARAMS: EnvParams = { seed: 7, wind: 0.45, gustiness: 0.65, fire: 0.85 };

/** The still variant: every intensity zeroed — the v5 static beach. */
export const EXAMPLE_STILL: EnvParams = { seed: 7, wind: 0, gustiness: 0.65, fire: 0, rain: 0, snow: 0 };

/**
 * The still cue sheet: clips OVERRIDE params channel-by-channel, so a
 * still scene must author still clips too — this one pins wind/rainAmt
 * at 0 for the whole shot. (The composition rule, demonstrated.)
 */
export const STILL_CLIP: EnvClipDef = {
  id: 'still-air',
  duration: 16,
  tracks: [
    { kind: 'scalar', field: 'wind', keys: [[0, 0], [16, 0]] },
    { kind: 'scalar', field: 'rainAmt', keys: [[0, 0], [16, 0]] },
  ],
};

export interface ExampleEnv {
  /** composed environment state (squall clip over base weather) */
  state: EnvState;
  /** per-tree sway angles, in planting order: palm, round, pine, round */
  trees: SwayAngles[];
  /** cloud layer offsets (m) for the 2 sprite layers */
  cloudOffsets: number[];
  /** foam advance (m) for beach()'s 3 foam strips, far strip lagging */
  foam: number[];
  /** sea group y offset (m) */
  seaLevel: number;
  /** rain field params for the overlay batch (follows the squall's rainAmt) */
  rain: RainField;
  /** lantern light multiplier */
  lantern: number;
}

const TREE_SPOTS: Array<{ x: number; kind: 'palm' | 'round' | 'pine' }> = [
  { x: -9, kind: 'palm' }, { x: -3, kind: 'round' }, { x: 4, kind: 'pine' }, { x: 9, kind: 'round' },
];

/** Everything the shot applies at local time lt. Pure — seek-safe. */
export function exampleEnvAt(lt: number, params: EnvParams = EXAMPLE_PARAMS, clip: EnvClipDef = SQUALL_CLIP): ExampleEnv {
  const state = envClipState(clip, lt, params);
  // Systems are re-sampled with the CLIP's wind so the visible motion and
  // the reported state never disagree: shots feed state.wind back in as
  // the wind param wherever a system needs more than the summary state.
  const sysParams: EnvParams = { ...params, wind: state.wind };
  const trees = TREE_SPOTS.map((s, i) => treeSway(lt, i, { ...sysParams, x: s.x, kind: s.kind }));
  const cd = cloudDrift(lt, { ...sysParams, layers: [1, 0.55] });
  const wv = waves(lt, sysParams);
  // foam strips lag the surge by their distance out: sample the same wave
  // a beat earlier per strip (a pure time offset, not a simulation).
  const foam = [0, 1, 2].map((i) => waves(Math.max(0, lt - i * 0.45), sysParams).advance * (1 - i * 0.12));
  const rainField = rain(lt, { ...sysParams, intensity: state.rainAmt });
  const lantern = fireFlicker(lt, { seed: (params.seed ?? 7) + 3, intensity: params.fire ?? 0 }).level;
  return { state, trees, cloudOffsets: cd.offsets, foam, seaLevel: wv.level, rain: rainField, lantern };
}
