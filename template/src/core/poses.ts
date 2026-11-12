// POSES — curated starting bundles for Toon#set: spread one into set() first, then override
// freely, e.g. p.set({ ...POSES.point, look: [0.2, 0] }). A pose bundles arm/lean/head/mood
// state only — it is a starting point for acting, not a finished performance. Poses contain
// no functions, so they are safe in the repaint key.
// Arm convention: [shoulder°, elbow°], 0 = hanging down, + = outward/up (see core/toon.ts).
import type { ToonState } from './toon';

export const POSES = {
  point: { mood: 'neutral', armR: [92, -6], armL: [12, 8], lean: 2, headTurn: 0.15 },
  wave: { mood: 'happy', armR: [158, 12], armL: [10, 6] },
  shrug: { mood: 'neutral', armL: [75, -60], armR: [75, -60], bob: -6 },
  think: { mood: 'neutral', armR: [48, -118], armL: [20, -30], headTilt: 6, headTurn: 0.3, look: [0.4, -0.3] },
  celebrate: { mood: 'laugh', armL: [150, 14], armR: [150, 14], bob: -8 },
  mourn: { mood: 'sad', armL: [4, 4], armR: [4, 4], lean: 5, headTilt: -4, bob: 4 },
  explain: { mood: 'happy', armR: [68, -42], armL: [28, -24], look: [0.3, 0] },
  listen: { mood: 'neutral', armR: [118, -105], armL: [10, 8], lean: 3, headTilt: -5, headTurn: -0.2 },
} satisfies Record<string, Partial<ToonState>>;

export type PoseName = keyof typeof POSES;
