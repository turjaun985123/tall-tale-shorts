/** Advisory framing math shared by Chrome capture diagnostics and unit tests. */
export function distForHeight(distance, actualHeightFraction, targetHeightFraction) {
  const d = Number(distance), h = Number(actualHeightFraction), target = Number(targetHeightFraction);
  if (!(d > 0 && h > 0 && target > 0)) return null;
  return d * h / target;
}

function fovForScale(fovDeg, scale) {
  const fov = Number(fovDeg);
  if (!(fov > 0 && scale > 0)) return null;
  return 2 * Math.atan(Math.tan(fov * Math.PI / 360) * scale) * 180 / Math.PI;
}

export function framingHint({ kind, heightFraction = 0, widthFraction = 0, distance = 0, fov = 36 }) {
  const dist = Number(distance), field = Number(fov);
  const camera = `at ${dist.toFixed(1)} m (fov ${field.toFixed(0)}°)`;
  if (kind === 'zone') return 'raise camera aim / tilt up or step back so the subject face clears y 1250.';
  if (kind === 'small') {
    const target = distForHeight(dist, heightFraction, 0.35);
    return target ? `subject is ${(heightFraction * 100).toFixed(0)}% of frame height ${camera}; move camera to about ${target.toFixed(1)} m or tighten FOV.`
      : 'move closer or tighten FOV until the subject reads at about 35% of frame height.';
  }
  const pullback = heightFraction > 0.9 ? distForHeight(dist, heightFraction, 0.9) : null;
  if (pullback && pullback > dist) return `subject exceeds frame ${camera}; back camera to about ${pullback.toFixed(1)} m or widen FOV to 50–60°.`;
  const required = fovForScale(field, Math.max(1, widthFraction));
  const suggested = required == null ? 50 : Math.ceil(Math.min(60, Math.max(50, required)));
  return `subject exceeds frame ${camera}; back camera away or widen FOV to about ${suggested}° (two-shot guidance: 50–60°).`;
}
