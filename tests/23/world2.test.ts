// world2.test.ts — Agent 23 (world/asset library expansion) unit proofs.
// Run: cd <skill root> && bun tests/23/run-tests.ts
// (the wrapper bundles this file with 'three' mapped onto template/vendor,
// plus the DOM stub — same pattern as template/tests/run-acting-probe.ts.)
// NO captures: builders are exercised headlessly; geometry, determinism,
// reach, palette and NaN discipline are asserted, never pixels.
import './dom-stub';
import * as THREE from 'three';
import { readFileSync } from 'fs';
import {
  WORLD2_PALETTE, seedRnd, treeLine, underbrush, fallenLog, mushroomCluster, fern, ferns,
  pond, steppingStones, pathStones, reeds, forest, pondBank,
  windowShaft, bookshelfWall, rug, fireplace, railFence, fenceRun, gate, trailMarker,
} from '../../template/src/core/world2';
import { PROPS2, PROP2_PALETTE } from '../../template/src/core/props2';

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean) => { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } };
const near = (name: string, a: number, b: number, tol: number) => ok(`${name} (got ${a}, want ${b} ±${tol})`, Math.abs(a - b) <= tol);

// ---------------------------------------------------------------- helpers
/** serialise a built group: transforms + geometry bounds + material colours.
 *  Two builds with the same seed must produce byte-identical serialisations. */
function serialise(root: THREE.Object3D): string {
  const rows: string[] = [];
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    let extra = '';
    if (m.isMesh) {
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox!;
      const mat = m.material as THREE.MeshStandardMaterial;
      extra = `|geo:${r6(bb.min.x)},${r6(bb.min.y)},${r6(bb.min.z)}..${r6(bb.max.x)},${r6(bb.max.y)},${r6(bb.max.z)}|col:${mat.color ? mat.color.getHexString() : '-'}|op:${r6(mat.opacity ?? 1)}`;
      if ((m as THREE.InstancedMesh).isInstancedMesh) {
        const im = m as THREE.InstancedMesh; const arr: number[] = [];
        const mm = new THREE.Matrix4();
        for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, mm); arr.push(...mm.elements.map(r6)); }
        extra += `|inst:${im.count}:${arr.join(',')}`;
      }
    }
    rows.push(`${o.type}@${r6(o.position.x)},${r6(o.position.y)},${r6(o.position.z)} r${r6(o.rotation.x)},${r6(o.rotation.y)},${r6(o.rotation.z)} s${r6(o.scale.x)},${r6(o.scale.y)},${r6(o.scale.z)}${extra}`);
  });
  return rows.join('\n');
}
function allFinite(root: THREE.Object3D): boolean {
  let good = true;
  root.traverse((o) => {
    for (const v of [o.position, o.scale]) if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) good = false;
    if (!Number.isFinite(o.rotation.x + o.rotation.y + o.rotation.z)) good = false;
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined;
      if (pos) for (let i = 0; i < pos.count; i++) if (!Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))) good = false;
    }
  });
  return good;
}
/** a fake Engine: world2 sets only touch E.envMap via sunlight() */
const fakeE = { envMap: null } as unknown as Parameters<typeof forest>[0];

// ------------------------------------------------------- determinism law
{
  const cases: Array<[string, () => THREE.Object3D, () => THREE.Object3D]> = [
    ['treeLine', () => treeLine({ seed: 7 }), () => treeLine({ seed: 8 })],
    ['underbrush', () => underbrush({ seed: 3 }), () => underbrush({ seed: 4 })],
    ['fallenLog', () => fallenLog({ seed: 5 }), () => fallenLog({ seed: 6 })],
    ['mushroomCluster', () => mushroomCluster({ seed: 11 }), () => mushroomCluster({ seed: 12 })],
    ['ferns', () => ferns({ seed: 21 }), () => ferns({ seed: 22 })],
    ['pond', () => pond({ seed: 4 }), () => pond({ seed: 5 })],
    ['steppingStones', () => steppingStones({ seed: 6 }), () => steppingStones({ seed: 7 })],
    ['reeds', () => reeds({ seed: 8 }), () => reeds({ seed: 9 })],
    ['bookshelfWall', () => bookshelfWall({ seed: 9 }), () => bookshelfWall({ seed: 10 })],
    ['railFence', () => railFence({ seed: 12 }), () => railFence({ seed: 13 })],
    ['rug', () => rug({ seed: 1 }), () => rug({ seed: 2 })],
  ];
  for (const [name, build, buildAlt] of cases) {
    ok(`determinism: ${name} same seed = same set`, serialise(build()) === serialise(build()));
    ok(`determinism: ${name} different seed differs`, serialise(build()) !== serialise(buildAlt()));
  }
  ok('seedRnd: same (seed, i) = same value, forever', seedRnd(7, 42) === seedRnd(7, 42) && seedRnd(7, 42) >= 0 && seedRnd(7, 42) < 1);
  // whole sets (scene-level): build twice, compare the full scene serialisation
  const f1 = forest(fakeE, { seed: 3 }), f2 = forest(fakeE, { seed: 3 });
  ok('determinism: forest(E) same seed = same scene', serialise(f1.scene) === serialise(f2.scene));
  const p1 = pondBank(fakeE, { seed: 3 }), p2 = pondBank(fakeE, { seed: 3 });
  ok('determinism: pondBank(E) same seed = same scene', serialise(p1.scene) === serialise(p2.scene));
}

// ---------------------------------------------------------- NaN sweeps
{
  const built: Array<[string, THREE.Object3D]> = [
    ['treeLine', treeLine({})], ['underbrush', underbrush({})], ['fallenLog', fallenLog({})],
    ['mushroomCluster', mushroomCluster({})], ['fern', fern({})], ['ferns', ferns({})],
    ['pond', pond({})], ['steppingStones', steppingStones({})], ['pathStones', pathStones({})],
    ['reeds', reeds({})], ['windowShaft', windowShaft({})], ['bookshelfWall', bookshelfWall({})],
    ['rug', rug({})], ['fireplace', fireplace({})], ['railFence', railFence({})],
    ['fenceRun', fenceRun({})], ['gate', gate({})], ['trailMarker', trailMarker({})],
    ['forest.scene', forest(fakeE, {}).scene], ['pondBank.scene', pondBank(fakeE, {}).scene],
  ];
  for (const [name, g] of built) ok(`no-NaN sweep: ${name}`, allFinite(g));
  // extreme params must not produce NaN either
  ok('no-NaN sweep: edge params', allFinite(treeLine({ rows: 1, width: 4 })) && allFinite(underbrush({ n: 1 })) && allFinite(steppingStones({ n: 1 })) && allFinite(fallenLog({ len: 0.5, r: 0.05 })));
}

// ------------------------------------------------- seat height (sitOn law)
{
  const log = fallenLog({});
  // the seat export must sit at the log BODY's top surface (the moss and the broken
  // branch stub legitimately protrude above it — the seat is the cylinder's crown)
  let bodyTop = NaN;
  log.traverse((o) => { const m = o as THREE.Mesh; const geo = m.geometry as THREE.CylinderGeometry; if (m.isMesh && geo?.parameters?.height === 3.4) bodyTop = m.position.y + (geo.parameters.radiusTop ?? 0); });
  near('fallenLog seatY = log body top surface', log.seatY, bodyTop, 1e-9);
  ok('fallenLog seatY in the sitOn band (0.3..0.75)', log.seatY >= 0.3 && log.seatY <= 0.75);
  near('fallenLog seatY = 2r − sunk (analytic)', log.seatY, 0.26 * 2 - 0.08, 1e-9);
  ok('fallenLog seatLen usable (≥ 2 m)', log.seatLen >= 2);
  const big = fallenLog({ r: 0.4, len: 5 });
  near('fallenLog seatY follows r', big.seatY, 0.4 * 2 - 0.08, 1e-9);
}

// ------------------------------------------------- pond / stones contract
{
  const pd = pond({});
  ok('pond waterY is its surface height', Math.abs(pd.waterY - 0.035) < 1e-9 && pd.r === 3.2);
  const st = steppingStones({});
  let minTop = Infinity;
  st.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); minTop = Math.min(minTop, m.position.y + m.geometry.boundingBox!.max.y); } });
  ok('stepping stones stand proud of pond waterY', minTop > pd.waterY);
  const ps = pathStones({});
  ok('pathStones returns a group of stones', ps.children.length === 6);
}

// ------------------------------------------------ fireplace / shaft law
{
  const fp = fireplace({ seed: 3 });
  const a = fp.light.intensity; fp.update(0); const b = fp.light.intensity;
  ok('fireplace update(0) is a pure function (same t, same light)', a === b);
  fp.update(2.5); const c = fp.light.intensity; fp.update(2.5);
  ok('fireplace update(2.5) repeat-identical', fp.light.intensity === c);
  fp.update(2.5, 0); const dark = fp.light.intensity;
  fp.update(2.5, 1); const bright = fp.light.intensity;
  ok('fireplace flicker param drives the light (0 < 1)', dark < bright);
  ok('fireplace flame + light exposed', !!fp.flame && !!fp.light);
  const ws = windowShaft({});
  ws.update(1.2, 0); const o0 = (ws.shaft.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
  const op0 = o0.opacity; ws.update(1.2, 1);
  ok('windowShaft glow param scales shaft opacity', op0 === 0 && o0.opacity > 0);
  ok('gate exposes its hinge', !!gate({}).gate);
}

// ------------------------------------------------------- palette discipline
{
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const hexes = (src: string) => new Set((strip(src).match(/#[0-9A-Fa-f]{6}\b/g) ?? []).map((s) => s.toUpperCase()));
  const w2 = readFileSync(process.cwd() + '/template/src/core/world2.ts', 'utf8');
  const p2 = readFileSync(process.cwd() + '/template/src/core/props2.ts', 'utf8');
  const wPal = new Set(Object.values(WORLD2_PALETTE).map((s) => s.toUpperCase()));
  const pPal = new Set(Object.values(PROP2_PALETTE).map((s) => s.toUpperCase()));
  const wBad = [...hexes(w2)].filter((h) => !wPal.has(h));
  const pBad = [...hexes(p2)].filter((h) => !pPal.has(h));
  ok(`palette: every world2.ts colour literal is in WORLD2_PALETTE (strays: ${wBad.join(',') || 'none'})`, wBad.length === 0);
  ok(`palette: every props2.ts colour literal is in PROP2_PALETTE (strays: ${pBad.join(',') || 'none'})`, pBad.length === 0);
}

// ------------------------------------------------- reach contract (props2)
{
  // A recording 2D context: tracks the current transform + path points exactly
  // as the painter issues them (the spike's measure-from-the-draw-code method,
  // automated): max painted distance from the grip, + half the widest stroke.
  type M = [number, number, number, number, number, number];
  const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  class Rec {
    m: M = [1, 0, 0, 1, 0, 0]; stack: M[] = []; pts: Array<[number, number]> = [];
    maxD = 0; maxLW = 0; lineWidth = 1;
    fillStyle: unknown = ''; strokeStyle: unknown = ''; lineCap = ''; lineJoin = ''; globalAlpha = 1; font = '';
    save(): void { this.stack.push([...this.m] as M); }
    restore(): void { const p = this.stack.pop(); if (p) this.m = p; }
    translate(x: number, y: number): void { this.m = mul(this.m, [1, 0, 0, 1, x, y]); }
    rotate(a: number): void { const c = Math.cos(a), s = Math.sin(a); this.m = mul(this.m, [c, s, -s, c, 0, 0]); }
    scale(x: number, y: number): void { this.m = mul(this.m, [x, 0, 0, y, 0, 0]); }
    private pt(x: number, y: number): void { const [a, b, c, d, e, f] = this.m; this.pts.push([a * x + c * y + e, b * x + d * y + f]); }
    private flush(): void { for (const [px, py] of this.pts) this.maxD = Math.max(this.maxD, Math.hypot(px, py)); this.maxLW = Math.max(this.maxLW, this.lineWidth); this.pts = []; }
    beginPath(): void { this.pts = []; }
    closePath(): void { /* endpoints already recorded */ }
    moveTo(x: number, y: number): void { this.pt(x, y); }
    lineTo(x: number, y: number): void { this.pt(x, y); }
    quadraticCurveTo(cx: number, cy: number, x: number, y: number): void { this.pt(cx, cy); this.pt(x, y); }
    bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void { this.pt(a, b); this.pt(c, d); this.pt(x, y); }
    arc(x: number, y: number, r: number): void { this.pt(x, y); this.pt(x + r, y); this.pt(x - r, y); this.pt(x, y + r); this.pt(x, y - r); }
    ellipse(x: number, y: number, rx: number, ry: number): void { this.pt(x, y); this.pt(x + rx, y); this.pt(x - rx, y); this.pt(x, y + ry); this.pt(x, y - ry); }
    rect(x: number, y: number, w: number, h: number): void { this.pt(x, y); this.pt(x + w, y); this.pt(x, y + h); this.pt(x + w, y + h); }
    roundRect(x: number, y: number, w: number, h: number): void { this.rect(x, y, w, h); }
    fill(): void { this.flush(); }
    stroke(): void { this.flush(); }
    fillRect(x: number, y: number, w: number, h: number): void { this.rect(x, y, w, h); this.flush(); }
    strokeRect(x: number, y: number, w: number, h: number): void { this.rect(x, y, w, h); this.flush(); }
  }
  const measure = (fn: (g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number) => void): number => {
    const rec = new Rec();
    fn(rec as unknown as CanvasRenderingContext2D, 0, 0, 0, 1);
    return rec.maxD + rec.maxLW / 2;
  };
  const reaches: Record<string, number> = {
    nest0: measure(PROPS2.nest(0)), nest2: measure(PROPS2.nest(2)), nest4: measure(PROPS2.nest(4)),
    bandage: measure(PROPS2.bandage), dropper: measure(PROPS2.dropper),
    splint: measure(PROPS2.splint), berrySprig: measure(PROPS2.berrySprig),
  };
  console.log('props2 measured reaches:', Object.entries(reaches).map(([k, v]) => `${k}=${v.toFixed(1)}`).join(' '));
  for (const [name, r] of Object.entries(reaches)) ok(`reach contract: ${name} ≤ 200 (measured ${r.toFixed(1)})`, r <= 200);
  ok('PROPS2 carries exactly the five bird-care props', JSON.stringify(Object.keys(PROPS2).sort()) === JSON.stringify(['bandage', 'berrySprig', 'dropper', 'nest', 'splint']));
}

console.log(`\nworld2/props2 tests: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
