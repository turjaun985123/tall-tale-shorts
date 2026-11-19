// Reusable, frame-addressable camera paths for transitions between shots.
// A travel path is rendered inside an authored connector world: a shared
// location, doorway/corridor, continuous street, or a deliberate portal set.
// It never attempts to interpolate two unrelated THREE.Scene instances.
import { clamp } from './lib';

export type CameraVec3 = [number, number, number];

export interface CameraPathPose {
  pos: CameraVec3;
  look: CameraVec3;
  fov?: number;
  focus?: number;
  roll?: number;
}

export interface CameraPathKey {
  /** Normalized transition time in [0, 1]. */
  at: number;
  pose: CameraPathPose;
}

const finiteVec = (v: CameraVec3) => v.length === 3 && v.every(Number.isFinite);

function tangent(keys: CameraPathKey[], index: number, get: (p: CameraPathPose) => number): number {
  if (index === 0 || index === keys.length - 1) return 0;
  const before = keys[index - 1], after = keys[index + 1];
  return (get(after.pose) - get(before.pose)) / (after.at - before.at);
}

function hermite(a: number, b: number, ma: number, mb: number, dt: number, u: number): number {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * dt * ma
    + (-2 * u3 + 3 * u2) * b + (u3 - u2) * dt * mb;
}

/** Validate authored camera route data before Remotion starts rendering. */
export function validateCameraPath(keys: CameraPathKey[]): void {
  if (!Array.isArray(keys) || keys.length < 2) throw new Error('Camera travel needs at least two path keys.');
  if (keys[0].at !== 0 || keys[keys.length - 1].at !== 1) throw new Error('Camera path must start at 0 and end at 1.');
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!Number.isFinite(k.at) || k.at < 0 || k.at > 1) throw new Error(`Camera path key ${i} has invalid time.`);
    if (i > 0 && k.at <= keys[i - 1].at) throw new Error('Camera path keys must have strictly increasing times.');
    if (!finiteVec(k.pose.pos) || !finiteVec(k.pose.look)) throw new Error(`Camera path key ${i} has a non-finite position or aim point.`);
    if (k.pose.fov !== undefined && (!Number.isFinite(k.pose.fov) || k.pose.fov <= 0 || k.pose.fov >= 180)) throw new Error(`Camera path key ${i} has invalid fov.`);
    if (k.pose.focus !== undefined && (!Number.isFinite(k.pose.focus) || k.pose.focus <= 0)) throw new Error(`Camera path key ${i} has invalid focus distance.`);
    if (k.pose.roll !== undefined && !Number.isFinite(k.pose.roll)) throw new Error(`Camera path key ${i} has invalid roll.`);
  }
}

/**
 * Sample a smooth camera path. Hermite tangents are shared at interior keys,
 * so position and aim remain C1 continuous; the route eases to rest at both
 * ends. It is a pure function of the keys and normalized progress.
 */
export function sampleCameraPath(keys: CameraPathKey[], progress: number): CameraPathPose {
  validateCameraPath(keys);
  const t = clamp(progress, 0, 1);
  let i = keys.findIndex((key, n) => n < keys.length - 1 && t <= keys[n + 1].at);
  if (i < 0) i = keys.length - 2;
  const a = keys[i], b = keys[i + 1], dt = b.at - a.at, u = clamp((t - a.at) / dt, 0, 1);
  const vec = (field: 'pos' | 'look'): CameraVec3 => [0, 1, 2].map((axis) => {
    const get = (p: CameraPathPose) => p[field][axis];
    return hermite(get(a.pose), get(b.pose), tangent(keys, i, get), tangent(keys, i + 1, get), dt, u);
  }) as CameraVec3;
  const scalar = (field: 'fov' | 'focus' | 'roll'): number | undefined => {
    const av = a.pose[field], bv = b.pose[field];
    if (av === undefined && bv === undefined) return undefined;
    const left = av ?? bv!, right = bv ?? av!;
    const get = (p: CameraPathPose) => p[field] ?? left;
    return hermite(left, right, tangent(keys, i, get), tangent(keys, i + 1, get), dt, u);
  };
  return {
    pos: vec('pos'), look: vec('look'),
    ...(scalar('fov') !== undefined ? { fov: scalar('fov') } : {}),
    ...(scalar('focus') !== undefined ? { focus: scalar('focus') } : {}),
    ...(scalar('roll') !== undefined ? { roll: scalar('roll') } : {}),
  };
}
