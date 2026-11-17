// World/asset library expansion (v6, Agent 23): the forest + pond story worlds and the
// interior/exterior dressing the Finn-the-Fox film needs, in the world.ts builder idiom —
// silhouette first, flat palette colours + shade() variants only, geometry + painted canvas
// textures, never images. NEW FILE: nothing here edits world.ts / props.ts / env.ts; the
// builders below REUSE world.ts (sky, sunlight, clouds, hills, tree, fence, T, mat,
// canvasTex) and complement props.ts (shelf / signpost / chair / table stay the canonical
// bookcase / signpost / seats — see the distinctFrom notes in findings6/p4-23.md).
//   forest(E, opts)     -> { scene, sun, stage, log, grove }    deep woods around a clearing
//   pondBank(E, opts)   -> { scene, sun, stage, pond, stones, reeds }
//   treeLine / underbrush / fallenLog (.seatY) / mushroomCluster / fern / ferns
//   pond (.waterY) / steppingStones / reeds
//   windowShaft (.shaft, update(t, glow?)) / bookshelfWall / rug / fireplace (.update(t, flicker?))
//   railFence / fenceRun / gate (.gate hinge) / pathStones / trailMarker
// DETERMINISM (board law 3): every variation derives from seedRnd(seed, i) — the world.ts
// sin-hash — so the same seed builds the same set, forever, in any project. Animation
// (fireplace, window shaft) is a pure function of t: no accumulated state, seek-safe.
import * as THREE from 'three';
import { type Engine, type LightRig } from './engine';
import { mat, canvasTex, T, sky, sunlight, clouds, hills, tree, fence } from './world';

// ---------- palette (the world palette system, forest/pond/interior extension) ----------
// Every colour literal in this file and in props2.ts comes from a palette table; builders
// reference the constants and derive variants with shade()/aerial mixes only. The unit
// tests assert source-literal ⊆ palette, so a stray colour fails the seat's own gate.
export const WORLD2_PALETTE = {
  leaf: '#4E9A3C', leafLight: '#5DA83E', leafPale: '#86B860', leafDark: '#3A6B2E', leafDeep: '#1E3320',
  grass: '#6DBB4A', grassDry: '#7DB55A', grassHill: '#79C25A', horizon: '#BFE4F7',
  skyDay: '#3D8EE0', skyHor: '#CBEAF8', skyDusk: '#5B4FA8', duskHor: '#FF9E6E',
  sunDusk: '#FFB27A', cloudDusk: '#FFB8A0', hemiDuskSky: '#C9A6E0', hemiDuskGnd: '#6A4A3A',
  bark: '#7A5234', barkDark: '#5A3E2A', wood: '#8A5A36', woodLight: '#A8693E', woodPale: '#C9B48A', pale: '#F4EFE4',
  dirt: '#C8763F', sand: '#E3C078', mud: '#7A4A2E',
  water: '#3F6E9A', waterLight: '#7FB3D8', waterPale: '#9CC7E4',
  stone: '#8A8D91', stoneDark: '#6E6A6A',
  cap: '#D8584A', capSpot: '#F4EFE4', stem: '#E9D7A5',
  cream: '#F2E6CF', brick: '#B5553C', brickDark: '#9E4A3A', iron: '#3A3A3F',
  gold: '#C9A13B', goldPale: '#E2B33C', violet: '#8C6FC9', rust: '#B5372E', bookBlue: '#3C6FB6',
  flame: '#F2913A', flameHot: '#F2C230', glow: '#FFE7A0', ember: '#FF6B35',
  rug: '#9E2E3A', rugMotif: '#B8414C',
  white: '#FFFFFF',
} as const;
const P = WORLD2_PALETTE;

/** the house seeded hash (world.ts rnd, verbatim formula): seed-variation that never drifts */
export const seedRnd = (seed: number, i: number): number => { const x = Math.sin((seed * 977 + i) * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const shade = (hex: string, k: number): string => { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };
/** aerial perspective: mix a colour toward the horizon colour by depth (env.ts rule: fog colour == horizon colour) */
const aerial = (hex: string, k: number): string => { const c = new THREE.Color(hex); c.lerp(new THREE.Color(P.horizon), k); return '#' + c.getHexString(); };

// ---------- geometry helpers (world.ts idiom, local copies as in props.ts) ----------
const GEOCACHE: Record<string, THREE.BufferGeometry> = {};
const boxGeo = (w: number, h: number, d: number) => { const k = 'b|' + w + '|' + h + '|' + d; return GEOCACHE[k] || (GEOCACHE[k] = new THREE.BoxGeometry(w, h, d)); };
const cylGeo = (r1: number, r2: number, h: number, seg: number) => { const k = 'c|' + r1 + '|' + r2 + '|' + h + '|' + seg; return GEOCACHE[k] || (GEOCACHE[k] = new THREE.CylinderGeometry(r1, r2, h, seg)); };
const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, parent?: THREE.Object3D) => { const b = new THREE.Mesh(boxGeo(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; if (parent) parent.add(b); return b; };
const cyl = (r1: number, r2: number, h: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent?: THREE.Object3D, seg = 12) => { const c = new THREE.Mesh(cylGeo(r1, r2, h, seg), m); c.position.set(x, y, z); c.castShadow = c.receiveShadow = true; if (parent) parent.add(c); return c; };
const blob = (r: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, sy = 0.62) => { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m); b.scale.set(1, sy, 0.8); b.position.set(x, y, z); b.castShadow = true; parent.add(b); return b; };

// ---------- forest components ----------
export interface TreeLineOptions { width?: number; rows?: number; depth?: number; seed?: number; col?: string; gap?: number }
/** layered tree lines with parallax spacing: rows recede in z, grow in scale, and fade
 *  toward the horizon colour (aerial perspective) — the depth cue is spacing + scale +
 *  colour, so a still already reads as deep woods. A centre gap keeps the clearing open. */
export function treeLine({ width = 44, rows = 3, depth = 30, seed = 7, col = P.leaf, gap = 3.2 }: TreeLineOptions = {}): THREE.Group {
  const g = new THREE.Group();
  for (let r = 0; r < rows; r++) {
    const z = -7 - (depth - 7) * (rows === 1 ? 0 : r / (rows - 1)) - seedRnd(seed, r * 31) * 2;
    const s = 1.05 + r * 0.5, fade = (r / Math.max(1, rows - 1)) * 0.38;
    const n = Math.max(3, Math.round(width / (4.6 - r * 0.5)));
    for (let i = 0; i < n; i++) {
      const x = -width / 2 + (i + 0.5) * (width / n) + (seedRnd(seed, r * 101 + i) - 0.5) * 2.4;
      if (Math.abs(x) < gap && r === 0) continue;                       // the clearing mouth
      const kind = seedRnd(seed, r * 57 + i * 3) > 0.72 ? 'pine' : seedRnd(seed, r * 71 + i) > 0.85 ? 'cypress' : 'round';
      const t = tree(s * (0.85 + seedRnd(seed, r * 13 + i * 7) * 0.4), aerial(shade(col, 0.9 + seedRnd(seed, i * 3 + r) * 0.2), fade), kind);
      t.position.set(x, -0.1, z); t.rotation.y = seedRnd(seed, r * 91 + i) * Math.PI * 2;
      t.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && r > 0) m.castShadow = false; }); // back rows dress, front rows shadow
      g.add(t);
    }
  }
  return g;
}

export interface UnderbrushOptions { n?: number; spread?: number; seed?: number; col?: string; inner?: number }
/** low leaf blobs + grass tufts ringing a clearing (instanced; centre kept clear for acting) */
export function underbrush({ n = 26, spread = 10, seed = 3, col = P.leafDark, inner = 2.4 }: UnderbrushOptions = {}): THREE.Group {
  const g = new THREE.Group();
  const blobs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), mat({ color: col }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const cc = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = seedRnd(seed, i * 3) * Math.PI * 2, r = inner + seedRnd(seed, i * 7) * (spread - inner);
    const s = 0.6 + seedRnd(seed, i * 11) * 1.1;
    e.set(0, seedRnd(seed, i * 13) * Math.PI, 0); q.setFromEuler(e);
    v.set(Math.cos(a) * r, 0.22 * s, Math.sin(a) * r - 2); sc.set(s, s * 0.62, s * 0.8);
    m4.compose(v, q, sc); blobs.setMatrixAt(i, m4);
    blobs.setColorAt(i, cc.set(shade(col, 0.85 + seedRnd(seed, i * 17) * 0.35)));
  }
  blobs.castShadow = true; g.add(blobs);
  const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.03, 0.22, 3), mat({ color: P.leafLight }), n * 6);
  for (let i = 0; i < n * 6; i++) {
    const a = seedRnd(seed, 500 + i * 3) * Math.PI * 2, r = inner * 0.7 + seedRnd(seed, 500 + i * 7) * spread;
    m4.makeTranslation(Math.cos(a) * r, 0.1, Math.sin(a) * r - 2); tufts.setMatrixAt(i, m4);
  }
  g.add(tufts);
  return g;
}

export interface FallenLogGroup extends THREE.Group { seatY: number; seatLen: number }
export interface FallenLogOptions { len?: number; r?: number; seed?: number; col?: string }
/** a fallen log, sitOn-able: the exported seatY is the log's top surface (the sitOn
 *  convention — a character's groundY while seated), seatLen the usable seat run. */
export function fallenLog({ len = 3.4, r = 0.26, seed = 5, col = P.bark }: FallenLogOptions = {}): FallenLogGroup {
  const g = new THREE.Group() as FallenLogGroup;
  const sunk = 0.08;                                                   // the log beds into the leaf litter
  const barkM = mat({ color: col, map: T.planks(col, [2, 0.5]) });
  const body = cyl(r, r * 1.06, len, barkM, 0, r - sunk, 0, g, 14); body.rotation.z = Math.PI / 2;
  const endT = canvasTex('logend' + col, 128, 128, (c) => {
    c.fillStyle = P.woodPale; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = shade(P.woodPale, 0.72); c.lineWidth = 3;
    for (let rr = 12; rr < 62; rr += 9 + seedRnd(seed, rr) * 5) { c.beginPath(); c.arc(64, 64, rr, 0, 7); c.stroke(); }
    c.strokeStyle = shade(col, 0.8); c.lineWidth = 8; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.stroke();
  });
  [-1, 1].forEach((s) => { const cap = new THREE.Mesh(new THREE.CircleGeometry(r * (s < 0 ? 1.06 : 1), 14), mat({ map: endT })); cap.position.set(s * len / 2, r - sunk, 0); cap.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; g.add(cap); });
  for (let i = 0; i < 4; i++) {                                        // moss patches on the sun side
    const x = -len / 2 + (i + 0.5) * (len / 4) + (seedRnd(seed, i * 3) - 0.5) * 0.4;
    blob(0.13 + seedRnd(seed, i * 7) * 0.08, mat({ color: shade(P.leaf, 0.8 + seedRnd(seed, i) * 0.3) }), x, r * 2 - sunk - 0.03, 0.08, g, 0.4);
  }
  const stub = cyl(0.045, 0.06, 0.5, mat({ color: shade(col, 0.9) }), len * 0.22, r + 0.12, 0.1, g, 8); stub.rotation.z = -0.7; // one broken branch
  g.seatY = r * 2 - sunk; g.seatLen = len * 0.8;
  return g;
}

export interface MushroomOptions { n?: number; seed?: number; col?: string }
/** a mushroom cluster: bent stems, spotted caps (the storybook read at 0.3 m tall) */
export function mushroomCluster({ n = 5, seed = 11, col = P.cap }: MushroomOptions = {}): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const a = seedRnd(seed, i * 3) * Math.PI * 2, rad = seedRnd(seed, i * 7) * 0.42;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad, h = 0.14 + seedRnd(seed, i * 11) * 0.2, cr = 0.09 + seedRnd(seed, i * 13) * 0.09;
    const stem = cyl(cr * 0.32, cr * 0.45, h, mat({ color: P.stem }), x, h / 2, z, g, 8); stem.rotation.z = (seedRnd(seed, i * 17) - 0.5) * 0.24;
    const capM = new THREE.Mesh(new THREE.SphereGeometry(cr, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), mat({ color: shade(col, 0.9 + seedRnd(seed, i * 19) * 0.2) }));
    capM.scale.y = 0.72; capM.position.set(x, h, z); capM.castShadow = true; g.add(capM);
    for (let k = 0; k < 3; k++) { const sa = seedRnd(seed, i * 23 + k) * Math.PI * 2, sr = cr * (0.3 + seedRnd(seed, i * 29 + k) * 0.5); const spot = new THREE.Mesh(new THREE.CircleGeometry(cr * 0.16, 8), mat({ color: P.capSpot })); spot.position.set(x + Math.cos(sa) * sr, h + Math.cos(Math.asin(Math.min(1, sr / cr))) * cr * 0.72 + 0.004, z + Math.sin(sa) * sr); spot.rotation.x = -Math.PI / 2 + Math.sin(sa) * 0.5; spot.rotation.z = Math.cos(sa) * 0.5; g.add(spot); }
  }
  return g;
}

let fernTex: THREE.Texture | null = null;
function fernTexture(): THREE.Texture {
  if (fernTex) return fernTex;
  fernTex = canvasTex('ferncard', 256, 256, (c) => {
    c.clearRect(0, 0, 256, 256);
    const frond = (x0: number, lean: number, len: number, col: string, dark: string) => {
      c.strokeStyle = dark; c.lineWidth = 4; c.beginPath(); c.moveTo(x0, 252); c.quadraticCurveTo(x0 + lean * 0.4, 252 - len * 0.6, x0 + lean, 252 - len); c.stroke();
      c.fillStyle = col;
      for (let k = 0; k < 9; k++) { const t = k / 9, px = x0 + lean * t * t, py = 252 - len * t, wdt = 30 * (1 - t * 0.75); c.beginPath(); c.ellipse(px - wdt / 2, py, wdt / 2, 5, 0.5, 0, 7); c.fill(); c.beginPath(); c.ellipse(px + wdt / 2, py, wdt / 2, 5, -0.5, 0, 7); c.fill(); }
    };
    frond(128, 0, 220, P.leafLight, P.leafDark); frond(84, -52, 168, P.leaf, P.leafDark); frond(172, 52, 168, P.leaf, P.leafDark); frond(52, -84, 118, shade(P.leaf, 0.9), P.leafDark); frond(204, 84, 118, shade(P.leaf, 0.9), P.leafDark);
  });
  return fernTex;
}
export interface FernOptions { h?: number; seed?: number }
/** a fern: three crossed painted cards (alpha-tested, no shadow casting — cards read as foliage, not paper) */
export function fern({ h = 0.55, seed = 2 }: FernOptions = {}): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * 1.15, h), mat({ map: fernTexture(), side: THREE.DoubleSide, transparent: true, alphaTest: 0.35, color: shade(P.white, 0.92 + seedRnd(seed, i) * 0.08) }));
    m.position.y = h / 2 - 0.02; m.rotation.y = i * Math.PI / 3 + seedRnd(seed, i * 7) * 0.4; g.add(m);
  }
  return g;
}
/** a fern patch: n ferns scattered in a disc */
export function ferns({ n = 7, spread = 3, seed = 21 }: { n?: number; spread?: number; seed?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) { const a = seedRnd(seed, i * 3) * Math.PI * 2, r = seedRnd(seed, i * 7) * spread; const f = fern({ h: 0.4 + seedRnd(seed, i * 11) * 0.35, seed: seed + i }); f.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); g.add(f); }
  return g;
}

// ---------- pond / river-bank components ----------
export interface PondGroup extends THREE.Group { waterY: number; r: number }
export interface PondOptions { r?: number; seed?: number; col?: string; pads?: boolean }
/** a pond: sand-mud bank ring, a darker depth disc under a translucent water surface
 *  (flat + shade discipline — the read is colour layering, not shaders), lily pads. */
export function pond({ r = 3.2, seed = 4, col = P.water, pads = true }: PondOptions = {}): PondGroup {
  const g = new THREE.Group() as PondGroup;
  const bank = new THREE.Mesh(new THREE.RingGeometry(r * 0.94, r * 1.3, 36), mat({ map: T.sand(P.sand, [3, 3]) }));
  bank.rotation.x = -Math.PI / 2; bank.position.y = 0.012; bank.receiveShadow = true; g.add(bank);
  const mud = new THREE.Mesh(new THREE.CircleGeometry(r * 1.02, 36), mat({ color: P.mud }));
  mud.rotation.x = -Math.PI / 2; mud.position.y = 0.018; mud.receiveShadow = true; g.add(mud);
  const deep = new THREE.Mesh(new THREE.CircleGeometry(r * 0.72, 32), mat({ color: shade(col, 0.62) }));
  deep.rotation.x = -Math.PI / 2; deep.position.y = 0.026; g.add(deep);
  const water = new THREE.Mesh(new THREE.CircleGeometry(r, 36), mat({ color: col, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.88 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.035; water.receiveShadow = true; g.add(water);
  const sparkle = new THREE.Mesh(new THREE.RingGeometry(r * 0.55, r * 0.58, 32, 1, 0.4, 2.2), new THREE.MeshBasicMaterial({ color: P.waterPale, transparent: true, opacity: 0.5, depthWrite: false }));
  sparkle.rotation.x = -Math.PI / 2; sparkle.position.y = 0.042; g.add(sparkle);
  if (pads) for (let i = 0; i < 4; i++) {
    const a = seedRnd(seed, i * 3) * Math.PI * 2, rr = r * (0.35 + seedRnd(seed, i * 7) * 0.4), pr = 0.16 + seedRnd(seed, i * 11) * 0.12;
    const pad = cyl(pr, pr, 0.015, mat({ color: shade(P.leafLight, 0.85 + seedRnd(seed, i) * 0.3) }), Math.cos(a) * rr, 0.045, Math.sin(a) * rr, g, 10);
    pad.rotation.y = seedRnd(seed, i * 13) * 3;
    if (i === 0) { const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), mat({ color: P.capSpot })); fl.position.set(Math.cos(a) * rr, 0.09, Math.sin(a) * rr); g.add(fl); }
  }
  g.waterY = 0.035; g.r = r;
  return g;
}

export interface StonesOptions { n?: number; seed?: number; wet?: boolean; span?: number }
/** a line of stepping stones across water (wet = darker, lower-roughness sheen tops).
 *  Stone tops sit at y ≈ 0.075 — above pond waterY 0.035, dry enough to stand on. */
export function steppingStones({ n = 5, seed = 6, wet = true, span = 5.6 }: StonesOptions = {}): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const x = -span / 2 + t * span, z = Math.sin(t * Math.PI) * 0.5 - 0.25 + (seedRnd(seed, i * 3) - 0.5) * 0.3;
    const r = 0.3 + seedRnd(seed, i * 7) * 0.2;
    const st = cyl(r, r * 1.12, 0.09, mat({ color: shade(wet ? P.stoneDark : P.stone, 0.85 + seedRnd(seed, i * 11) * 0.3), roughness: wet ? 0.35 : 0.9 }), x, 0.03, z, g, 9);
    st.rotation.y = seedRnd(seed, i * 13) * 3; st.scale.z = 0.82;
  }
  return g;
}
/** the same stone idiom on land: a garden/forest path of flat stones (dry by default) */
export function pathStones({ n = 6, seed = 13, wet = false, span = 5.6 }: StonesOptions = {}): THREE.Group {
  const g = steppingStones({ n, seed, wet, span });
  g.children.forEach((c) => { c.position.y = 0.005; });
  return g;
}

export interface ReedsOptions { n?: number; h?: number; seed?: number; col?: string }
/** a reed bed: tilted thin stems, cattail heads on a seeded subset (pond-edge dressing) */
export function reeds({ n = 9, h = 1.1, seed = 8, col = P.leaf }: ReedsOptions = {}): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const a = seedRnd(seed, i * 3) * Math.PI * 2, rr = seedRnd(seed, i * 7) * 0.75;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr, hh = h * (0.75 + seedRnd(seed, i * 11) * 0.5);
    const st = cyl(0.014, 0.02, hh, mat({ color: shade(col, 0.85 + seedRnd(seed, i * 13) * 0.3) }), x, hh / 2, z, g, 6);
    st.rotation.z = (seedRnd(seed, i * 17) - 0.5) * 0.16; st.rotation.x = (seedRnd(seed, i * 19) - 0.5) * 0.16; st.castShadow = false;
    if (seedRnd(seed, i * 23) > 0.55) cyl(0.028, 0.028, hh * 0.22, mat({ color: P.barkDark }), x + st.rotation.z * -hh * 0.45, hh * 0.86, z, g, 8);
    const blade = box(0.05, hh * 0.8, 0.008, mat({ color: shade(P.leafLight, 0.9) }), x + 0.06, hh * 0.4, z + 0.04, g);
    blade.rotation.z = 0.28 + seedRnd(seed, i * 29) * 0.2; blade.castShadow = false;
  }
  return g;
}

// ---------- SETS ----------
export interface ForestOptions { seed?: number; sunset?: boolean; logOn?: boolean; brushOn?: boolean }
export interface ForestSet { scene: THREE.Scene; sun: LightRig; stage: { y: number; r: number }; log: FallenLogGroup | null; grove: THREE.Group }
/** THE FOREST: a grass clearing (stage r 10 at the origin) wrapped in layered tree lines
 *  on three sides, underbrush, ferns, mushrooms — and the fallen log Finn sits on. */
export function forest(E: Engine, { seed = 1, sunset = false, logOn = true, brushOn = true }: ForestOptions = {}): ForestSet {
  const scene = new THREE.Scene();
  sky(scene, sunset ? { top: '#5B4FA8', horizon: '#FF9E6E' } : { top: '#3D8EE0', horizon: '#CBEAF8' });
  const sun = sunlight(scene, E, sunset ? { col: '#FFB27A', i: 2.4, pos: [-12, 4, -18], sky: '#C9A6E0', ground: '#6A4A3A', hemi: 1.0, box: 14 } : { pos: [8, 12, 6], box: 14 });
  clouds(scene, [[-30, 24, -90, 13], [25, 30, -100, 17], [55, 18, -80, 10]], sunset ? '#FFB8A0' : '#FFFFFF');
  const geo = new THREE.PlaneGeometry(190, 190, 76, 76); const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); const d = Math.hypot(x, y); p.setZ(i, d < 11 ? 0 : Math.sin(x * 0.09 + seed) * 0.7 + Math.cos(y * 0.07) * 0.8); }
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, mat({ map: T.grass(sunset ? P.grassDry : P.grass, [48, 48]) })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4; ground.receiveShadow = true; scene.add(ground);
  const flat = new THREE.Mesh(new THREE.CircleGeometry(11, 44), mat({ map: T.grass(sunset ? P.grassDry : P.grass, [6, 6]) })); flat.rotation.x = -Math.PI / 2; flat.receiveShadow = true; scene.add(flat);
  hills(scene, { z: -85, col: sunset ? P.grassDry : '#79C25A' });
  const grove = new THREE.Group(); scene.add(grove);
  const back = treeLine({ seed }); back.position.z = -6; grove.add(back);
  const left = treeLine({ width: 34, rows: 2, depth: 22, seed: seed + 40 }); left.rotation.y = Math.PI / 2.3; left.position.set(-13, 0, 2); grove.add(left);
  const right = treeLine({ width: 34, rows: 2, depth: 22, seed: seed + 80 }); right.rotation.y = -Math.PI / 2.3; right.position.set(13, 0, 2); grove.add(right);
  ([[-9.5, 4.5], [10.5, 3.5], [-7, 8], [8, 9]] as Array<[number, number]>).forEach(([x, z], i) => { const t = tree(1.15 + seedRnd(seed, i * 3) * 0.4, P.leaf, i % 3 === 2 ? 'pine' : 'round'); t.position.set(x, 0, z); scene.add(t); });
  if (brushOn) { const ub = underbrush({ seed: seed + 5 }); scene.add(ub); }
  const f1 = ferns({ seed: seed + 9 }); f1.position.set(-4.5, 0, -3.5); scene.add(f1);
  const f2 = ferns({ n: 5, seed: seed + 19 }); f2.position.set(5.5, 0, -1); scene.add(f2);
  let log: FallenLogGroup | null = null;
  if (logOn) { log = fallenLog({ seed: seed + 2 }); log.position.set(1.6, 0, -2.2); log.rotation.y = 0.35; scene.add(log); const ms = mushroomCluster({ seed: seed + 3 }); ms.position.set(2.9, 0, -1.2); scene.add(ms); }
  return { scene, sun, stage: { y: 0, r: 10 }, log, grove };
}

export interface PondBankOptions { seed?: number; sunset?: boolean }
export interface PondBankSet { scene: THREE.Scene; sun: LightRig; stage: { y: number; r: number }; pond: PondGroup; stones: THREE.Group; reeds: THREE.Group }
/** THE POND BANK: a grass stage with the pond sunk into its back-right — the release
 *  setting. Stepping stones cross the pond; reeds dress the far edge. */
export function pondBank(E: Engine, { seed = 1, sunset = false }: PondBankOptions = {}): PondBankSet {
  const scene = new THREE.Scene();
  sky(scene, sunset ? { top: '#5B4FA8', horizon: '#FF9E6E' } : { top: '#3D8EE0', horizon: '#CBEAF8' });
  const sun = sunlight(scene, E, sunset ? { col: '#FFB27A', i: 2.4, pos: [-12, 4, -18], sky: '#C9A6E0', ground: '#6A4A3A', hemi: 1.0, box: 14 } : { pos: [8, 12, 6], box: 14 });
  clouds(scene, [[-26, 22, -85, 12], [22, 28, -95, 16]], sunset ? '#FFB8A0' : '#FFFFFF');
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), mat({ map: T.grass(sunset ? P.grassDry : P.grass, [48, 48]) }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
  const flat = new THREE.Mesh(new THREE.CircleGeometry(11, 44), mat({ map: T.grass(sunset ? P.grassDry : P.grass, [6, 6]) })); flat.rotation.x = -Math.PI / 2; flat.receiveShadow = true; scene.add(flat);
  hills(scene, { z: -80, col: sunset ? P.grassDry : '#79C25A' });
  const back = treeLine({ width: 40, rows: 2, depth: 24, seed: seed + 30 }); back.position.z = -8; scene.add(back);
  const pd = pond({ seed: seed + 4 }); pd.position.set(4.2, 0, -4.5); scene.add(pd);
  const stones = steppingStones({ seed: seed + 6 }); stones.position.set(4.2, 0, -4.5); stones.rotation.y = 0.5; scene.add(stones);
  const rd = reeds({ seed: seed + 8 }); rd.position.set(6.8, 0.02, -6.8); scene.add(rd);
  const rd2 = reeds({ n: 6, seed: seed + 18 }); rd2.position.set(1.6, 0.02, -6.4); scene.add(rd2);
  const ub = underbrush({ n: 14, seed: seed + 12 }); scene.add(ub);
  const ms = mushroomCluster({ seed: seed + 14 }); ms.position.set(-3.4, 0, -2.6); scene.add(ms);
  return { scene, sun, stage: { y: 0, r: 9 }, pond: pd, stones, reeds: rd };
}

// ---------- interior expansion ----------
export interface WindowShaftGroup extends THREE.Group { shaft: THREE.Group; update: (t: number, glow?: number) => void }
export interface WindowShaftOptions { w?: number; h?: number; tilt?: number; len?: number; col?: string; seed?: number }
/** a window with a volumetric-feeling light shaft: frame + cross mullion, and the shaft
 *  as two crossed translucent planes leaning down into the room (geometry, not a shader).
 *  update(t, glow?) is param-driven: glow (Agent 22 envanim channel when it lands, else
 *  the shot's own value) scales the shaft opacity; the dust shimmer is a pure fn of t. */
export function windowShaft({ w = 2.4, h = 1.7, tilt = 0.62, len = 3.4, col = P.glow, seed = 1 }: WindowShaftOptions = {}): WindowShaftGroup {
  const g = new THREE.Group() as WindowShaftGroup;
  const frameM = mat({ color: P.wood, map: T.planks(P.wood, [0.5, 0.5]) });
  box(w + 0.18, 0.12, 0.14, frameM, 0, h / 2, 0, g); box(w + 0.18, 0.12, 0.14, frameM, 0, -h / 2, 0, g);
  box(0.12, h, 0.14, frameM, -w / 2, 0, 0, g); box(0.12, h, 0.14, frameM, w / 2, 0, 0, g);
  box(0.06, h, 0.08, frameM, 0, 0, 0, g); box(w, 0.06, 0.08, frameM, 0, 0, 0, g);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: P.waterPale, transparent: true, opacity: 0.28, depthWrite: false }));
  glass.position.z = -0.03; g.add(glass);
  box(w + 0.3, 0.07, 0.24, frameM, 0, -h / 2 - 0.06, 0.05, g);           // sill
  const shaft = new THREE.Group(); shaft.position.set(0, -0.1, 0.06); g.add(shaft);
  const mkShaft = (ww: number, opacity: number) => {
    const geo = new THREE.PlaneGeometry(ww, len); geo.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.rotation.x = -Math.PI / 2 + tilt; m.renderOrder = 5; shaft.add(m); return m;
  };
  const wide = mkShaft(w * 0.94, 0.13), core = mkShaft(w * 0.55, 0.1);
  core.rotation.y = 0.0; wide.rotation.y = 0.0;
  const cross = mkShaft(w * 0.8, 0.07); cross.rotation.y = Math.PI / 2; cross.rotation.x = -Math.PI / 2 + tilt;
  const planes = [wide, core, cross];
  g.shaft = shaft;
  g.update = (t: number, glow = 1) => { const shimmer = 0.93 + 0.07 * Math.sin(t * 0.9 + seed * 2.3) * Math.sin(t * 0.37 + seed); planes.forEach((pl, i) => { (pl.material as THREE.MeshBasicMaterial).opacity = [0.13, 0.1, 0.07][i] * glow * shimmer; }); };
  g.update(0);
  return g;
}

export interface BookshelfWallOptions { w?: number; h?: number; seed?: number; col?: string }
/** a floor-to-near-ceiling built-in bookcase wall (cornice, four shelves, seeded books,
 *  a leaning ladder) — the library wall. DISTINCT FROM props.ts shelf(): that is a small
 *  freestanding 1.6 m bookcase; this is fixed room architecture at 3.2 m wide. */
export function bookshelfWall({ w = 3.2, h = 2.6, seed = 9, col = P.wood }: BookshelfWallOptions = {}): THREE.Group {
  const g = new THREE.Group(), wood = mat({ map: T.planks(col, [1, 1]) });
  [-1, 1].forEach((s) => box(0.07, h, 0.34, wood, s * (w / 2 - 0.035), h / 2, 0, g));
  box(w, 0.09, 0.38, wood, 0, h - 0.045, 0, g);                          // cornice
  box(w, 0.14, 0.36, wood, 0, 0.07, 0, g);                              // plinth
  const spines = [P.rust, P.bookBlue, P.leafLight, P.goldPale, P.violet, P.cap];
  [0.62, 1.22, 1.82, 2.38].forEach((y, lvl) => {
    box(w - 0.1, 0.05, 0.32, wood, 0, y, 0, g);
    let x = -w / 2 + 0.16;
    for (let i = 0; x < w / 2 - 0.24 && i < 16; i++) {
      if (seedRnd(seed, lvl * 41 + i * 3) > 0.86) { x += 0.09; continue; }   // a breathing gap
      const bw = 0.055 + seedRnd(seed, lvl * 13 + i * 7) * 0.045, bh = 0.3 + seedRnd(seed, lvl * 7 + i * 3) * 0.14;
      const bk = box(bw, bh, 0.22, mat({ color: spines[Math.floor(seedRnd(seed, lvl * 91 + i) * spines.length)] }), x + bw / 2, y + 0.03 + bh / 2, 0, g);
      if (seedRnd(seed, lvl * 31 + i) > 0.82) bk.rotation.z = 0.1;            // one leaning book per shelf-ish
      x += bw + 0.014;
    }
  });
  const ladder = new THREE.Group(); ladder.position.set(w / 2 - 0.55, 0, 0.32); ladder.rotation.x = -0.16; g.add(ladder);
  [-0.16, 0.16].forEach((x) => box(0.05, h * 0.94, 0.04, wood, x, h * 0.47, 0, ladder));
  for (let y = 0.3; y < h * 0.9; y += 0.34) box(0.36, 0.04, 0.04, wood, 0, y, 0, ladder);
  return g;
}

export interface RugOptions { w?: number; d?: number; col?: string; motif?: string; seed?: number }
/** a flat woven rug: thin box with a painted border + diamond motif texture */
export function rug({ w = 2.6, d = 1.8, col = P.rug, motif = P.rugMotif, seed = 1 }: RugOptions = {}): THREE.Group {
  const g = new THREE.Group();
  const t = canvasTex('rug' + col + motif + seed, 512, Math.round(512 * d / w), (c, cw, ch) => {
    c.fillStyle = col; c.fillRect(0, 0, cw, ch);
    c.strokeStyle = motif; c.lineWidth = 16; c.strokeRect(18, 18, cw - 36, ch - 36);
    c.strokeStyle = P.cream; c.lineWidth = 4; c.strokeRect(44, 44, cw - 88, ch - 88);
    c.fillStyle = motif;
    const dia = (x: number, y: number, s: number) => { c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.fill(); };
    dia(cw / 2, ch / 2, 52); dia(cw * 0.22, ch / 2, 30); dia(cw * 0.78, ch / 2, 30);
    c.fillStyle = P.cream; dia(cw / 2, ch / 2, 22);
    for (let i = 0; i < 40; i++) { c.fillStyle = shade(col, 0.9 + seedRnd(seed, i) * 0.2); c.fillRect(seedRnd(seed, i * 3) * cw, seedRnd(seed, i * 7) * ch, 7, 2); }
  });
  const m = box(w, 0.03, d, mat({ map: t }), 0, 0.015, 0, g); m.castShadow = false;
  // seeded fringe tassels on the short edges (the seed visibly changes the rug)
  const fringeM = mat({ color: P.cream });
  [-1, 1].forEach((s) => {
    const nF = 9 + Math.floor(seedRnd(seed, 3) * 4);
    for (let i = 0; i < nF; i++) { const f = box(0.035, 0.012, 0.11, fringeM, -w / 2 + (i + 0.5) * (w / nF), 0.008, s * (d / 2 + 0.05), g); f.castShadow = false; f.rotation.y = (seedRnd(seed, i * 7 + (s > 0 ? 40 : 0)) - 0.5) * 0.3; }
  });
  return g;
}

export interface FireplaceGroup extends THREE.Group { update: (t: number, flicker?: number) => void; flame: THREE.Group; light: THREE.PointLight }
export interface FireplaceOptions { w?: number; col?: string; seed?: number }
/** a brick fireplace: pillars, lintel, mantel, hearth, logs and a painted-flame group.
 *  update(t, flicker?) — flicker is param-driven (Agent 22's envanim fire channel plugs
 *  in here when it lands); without it, a seeded closed-form flicker of t drives flame
 *  scale + light intensity. Pure function of t — seek-safe. */
export function fireplace({ w = 1.6, col = P.brick, seed = 3 }: FireplaceOptions = {}): FireplaceGroup {
  const g = new THREE.Group() as FireplaceGroup;
  const brickM = mat({ map: T.brick(col, [1.4, 1.4]) });
  const iw = w * 0.52, ih = 0.78;                                       // firebox opening
  [-1, 1].forEach((s) => box((w - iw) / 2, 1.5, 0.42, brickM, s * (iw / 2 + (w - iw) / 4), 0.75, 0, g));
  box(w, 1.5 - ih, 0.42, brickM, 0, ih + (1.5 - ih) / 2, 0, g);
  box(w + 0.24, 0.09, 0.56, mat({ map: T.planks(P.wood, [1.4, 0.4]) }), 0, 1.55, 0.02, g);   // mantel shelf
  box(w + 0.1, 0.3, 0.5, brickM, 0, 1.75, -0.02, g);                                        // chimney breast step
  const back = box(iw, ih, 0.06, mat({ color: shade(col, 0.4) }), 0, ih / 2, -0.17, g); back.castShadow = false;
  box(w + 0.3, 0.05, 0.85, mat({ color: P.stone }), 0, 0.025, 0.22, g);                     // hearth slab
  const logM = mat({ color: P.barkDark, map: T.planks(P.barkDark, [0.7, 0.3]) });
  const l1 = cyl(0.055, 0.055, 0.62, logM, 0, 0.1, 0.02, g, 10); l1.rotation.z = Math.PI / 2; l1.rotation.y = 0.2;
  const l2 = cyl(0.045, 0.045, 0.52, logM, 0.02, 0.2, -0.02, g, 10); l2.rotation.z = Math.PI / 2; l2.rotation.y = -0.35;
  const flameT = canvasTex('flamecard', 128, 160, (c) => {
    c.clearRect(0, 0, 128, 160);
    const tongue = (x: number, base: number, hgt: number, wdt: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.moveTo(x - wdt, base); c.quadraticCurveTo(x - wdt * 0.7, base - hgt * 0.55, x, base - hgt); c.quadraticCurveTo(x + wdt * 0.7, base - hgt * 0.55, x + wdt, base); c.quadraticCurveTo(x, base - hgt * 0.18, x - wdt, base); c.fill(); };
    tongue(64, 156, 138, 40, P.flame); tongue(44, 156, 96, 26, P.flameHot); tongue(82, 156, 108, 28, P.flameHot); tongue(64, 156, 62, 18, P.glow);
  });
  const flame = new THREE.Group(); flame.position.set(0, 0.06, 0.02); g.add(flame);
  for (let i = 0; i < 3; i++) {
    const fm = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.62), new THREE.MeshBasicMaterial({ map: flameT, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    fm.position.y = 0.31; fm.rotation.y = i * Math.PI / 3; fm.renderOrder = 4; flame.add(fm);
  }
  const light = new THREE.PointLight(P.flame, 5, 6, 1.8); light.position.set(0, 0.55, 0.45); g.add(light);
  const emberM = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: P.ember, emissive: P.ember, emissiveIntensity: 1.6 }));
  emberM.position.set(0.12, 0.07, 0.08); emberM.scale.y = 0.5; g.add(emberM);
  g.flame = flame; g.light = light;
  g.update = (t: number, flicker?: number) => {
    const f = flicker !== undefined ? Math.max(0, Math.min(1.4, flicker)) : 0.84 + 0.16 * Math.sin(t * 11 + seed * 3.1) * Math.sin(t * 5.3 + seed) + 0.08 * Math.sin(t * 23 + seed * 7.7);
    flame.scale.set(0.92 + 0.1 * f, 0.75 + 0.45 * f, 0.92 + 0.1 * f);
    flame.rotation.y = 0.06 * Math.sin(t * 3.7 + seed);
    light.intensity = 3.4 + 2.6 * f;
    emberM.material.emissiveIntensity = 1.1 + 0.9 * f;
  };
  g.update(0);
  return g;
}

// ---------- exterior expansion ----------
export interface RailFenceOptions { len?: number; seed?: number; col?: string }
/** a rustic split-rail fence (zigzag rails between posts) — the wild-country fence.
 *  DISTINCT FROM world.ts fence(): that is a straight white picket fence. */
export function railFence({ len = 8, seed = 12, col = P.wood }: RailFenceOptions = {}): THREE.Group {
  const g = new THREE.Group(), m = mat({ map: T.planks(col, [1, 0.3]) });
  const n = Math.max(2, Math.round(len / 2));
  for (let i = 0; i <= n; i++) {
    const post = box(0.13, 1.15, 0.13, m, i * (len / n), 0.57, (i % 2 ? 0.13 : -0.13), g);
    post.rotation.z = (seedRnd(seed, i * 3) - 0.5) * 0.05;
  }
  for (let lvl = 0; lvl < 3; lvl++) for (let i = 0; i < n; i++) {
    const rail = box(len / n + 0.25, 0.09, 0.05, m, (i + 0.5) * (len / n), 0.32 + lvl * 0.3, (i % 2 ? 0.13 : -0.13), g);
    rail.rotation.y = (i % 2 ? -1 : 1) * Math.atan2(0.26, len / n);
    rail.rotation.z = (seedRnd(seed, i * 7 + lvl) - 0.5) * 0.03;
  }
  return g;
}

export interface FenceRunOptions { len?: number; col?: string; seed?: number }
/** a long picket fence RUN: composes world.ts fence() segments end-to-end with seeded
 *  micro-jitter and capped ends — the way a shot actually fences a field edge. */
export function fenceRun({ len = 12, col = P.pale, seed = 15 }: FenceRunOptions = {}): THREE.Group {
  const g = new THREE.Group();
  const segLen = 6;
  for (let x = 0; x < len; x += segLen) {
    const f = fence(Math.min(segLen, len - x), col);
    f.position.set(x, 0, (seedRnd(seed, x) - 0.5) * 0.05); f.rotation.y = (seedRnd(seed, x * 3) - 0.5) * 0.02;
    g.add(f);
  }
  return g;
}

export interface GateGroup extends THREE.Group { gate: THREE.Group }
export interface GateOptions { w?: number; col?: string; open?: number }
/** a field gate on a hinge between two posts (g.gate — rotate .y to open, house-door
 *  idiom). Sized to drop into a fenceRun / railFence gap. */
export function gate({ w = 1.4, col = P.wood, open = 0 }: GateOptions = {}): GateGroup {
  const g = new THREE.Group() as GateGroup;
  const postM = mat({ map: T.planks(shade(col, 0.85), [0.3, 1]) });
  box(0.14, 1.25, 0.14, postM, -w / 2 - 0.07, 0.62, 0, g);
  box(0.14, 1.25, 0.14, postM, w / 2 + 0.07, 0.62, 0, g);
  const hinge = new THREE.Group(); hinge.position.set(-w / 2, 0, 0); g.add(hinge);
  const gm = mat({ map: T.planks(col, [1, 0.3]) });
  box(w, 0.09, 0.05, gm, w / 2, 0.98, 0, hinge); box(w, 0.09, 0.05, gm, w / 2, 0.38, 0, hinge);
  for (let i = 0; i < 4; i++) box(0.08, 0.68, 0.045, gm, 0.18 + i * (w - 0.3) / 3, 0.68, 0, hinge);
  const diag = box(Math.hypot(w - 0.2, 0.6), 0.08, 0.04, gm, w / 2, 0.68, -0.01, hinge); diag.rotation.z = Math.atan2(0.6, w - 0.2);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat({ color: P.iron, metalness: 0.5, roughness: 0.4 }));
  knob.position.set(w - 0.12, 0.95, 0.06); hinge.add(knob);
  hinge.rotation.y = open;
  g.gate = hinge;
  return g;
}

export interface TrailMarkerOptions { col?: string; seed?: number }
/** a forest trail marker post: notched top, a painted blaze band and a chevron plaque —
 *  wayfinding dressing. DISTINCT FROM props.ts signpost(): no text arms, trail-scale. */
export function trailMarker({ col = P.rust, seed = 17 }: TrailMarkerOptions = {}): THREE.Group {
  const g = new THREE.Group();
  const post = cyl(0.055, 0.075, 1.15, mat({ color: P.bark, map: T.planks(P.bark, [0.3, 1]) }), 0, 0.57, 0, g, 8);
  post.rotation.z = (seedRnd(seed, 1) - 0.5) * 0.04;
  box(0.15, 0.16, 0.15, mat({ color: col }), 0, 0.92, 0, g);              // the blaze
  const chevT = canvasTex('trailchev' + col, 96, 96, (c) => {
    c.clearRect(0, 0, 96, 96); c.fillStyle = P.woodPale; c.beginPath(); c.arc(48, 48, 44, 0, 7); c.fill();
    c.strokeStyle = col; c.lineWidth = 11; c.beginPath(); c.moveTo(32, 26); c.lineTo(62, 48); c.lineTo(32, 70); c.stroke();
  });
  const plaque = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), mat({ map: chevT, transparent: true, alphaTest: 0.4 }));
  plaque.position.set(0, 0.68, 0.075); g.add(plaque);
  return g;
}
