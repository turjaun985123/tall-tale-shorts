// Boot: fonts → script + timing → 3D engine + sets → captions → shots. draw(t) renders film time t (pure function of t):
// the shot renders its 3D frame into the hidden WebGL canvas, which is copied onto the 2D canvas, then the 2D layer
// (labels, counters) and the captions go on top. window.OP is the API used by
// this edition's Chrome capture tool.
import { W, H, setCtx, ctx, clamp } from './core/lib';
import { T, getWordAnchors, loadTiming } from './core/timing';
import { buildCaptions, drawCaption, captionList, CAPTION_ANCHOR_FALLBACKS } from './core/captions';
import { makeEngine, RES, AA, camera } from './core/engine';
import { Toon, TOONS, SEAT_HEIGHT_RISKS, USED_PROPS, measurePropReach, OVERFLOW_CANVASES, scanCanvasOverflow, registerOverflowCanvas } from './core/toon';
import * as WD from './core/world';
import * as THREE from 'three';
import { buildShots, type Shot, type Cue } from './shots';
import { worldContinuityReport, type WorldContinuityReport } from './core/worlds';
import { stage } from './core/shots';
import { CAST, lookSignature } from './core/cast';
import { sampleCameraPath, validateCameraPath, type CameraPathKey } from './core/transitions';

export interface CutoutBox { x0: number; y0: number; x1: number; y1: number; behind?: boolean; cameraFov?: number; distance?: number }
/** One sub-probe of OP.integrationProbe(): a measured number (null when the
 *  measurement could not be made) and its verdict (null = could-not-run,
 *  always with a reason — a probe never fabricates a pass). */
export interface IntegrationSubProbe { pass: boolean | null; reason?: string }
export interface IntegrationProbeResult {
  occlusion: IntegrationSubProbe & { hiddenFraction: number | null };
  shadow: IntegrationSubProbe & { delta: number | null };
  scale: IntegrationSubProbe & { ratio: number | null };
}
export interface CaptureOP {
  ready: boolean; _shots?: Shot[]; _cam?: THREE.Camera; _scene?: THREE.Scene; script?: unknown;
  duration?: () => number; draw?: (t: number) => void; frame?: (t: number, q?: number) => string;
  shots?: () => Array<{ id: string; at: number; end: number; note: string }>;
  transitions?: () => Array<{ shot: string; at: number; duration: number; path: CameraPathKey[] }>;
  captions?: () => Array<{ s: number; e: number; text: string; line: number; auto: boolean; rawW: number; fit: number; renderedW: number }>;
  cues?: () => Cue[]; cutouts?: () => Array<{ id: string; desc: string; pose: string; overflow: unknown; box: CutoutBox | null; sig: string }>;
  auditStates?: () => Array<{ t: number; actors: string[] }>;
  auditTimes?: () => number[];
  seatRisks?: () => string[];
  propReach?: () => Array<{ name: string; reach: number }>;
  propReachWarnings?: () => string[];
  captionAudit?: () => Array<{ lineIndex: number; chunkText: string; expectedWord: string }>;
  cast?: () => string[];
  integrationProbe?: () => IntegrationProbeResult;
  worldContinuity?: () => WorldContinuityReport;
  bootError?: string;
}
const cv = document.getElementById('cv') as HTMLCanvasElement, GL = document.getElementById('gl') as HTMLCanvasElement;
setCtx(cv.getContext('2d')!);
const OP: CaptureOP = ((window as unknown as { OP: CaptureOP }).OP = { ready: false });

function draw(t: number) {
  t = clamp(t, 0, T.dur - 1e-4);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.letterSpacing = '0px';
  const S = OP._shots!; let i = S.length - 1; while (i > 0 && S[i].at > t) i--;
  const sh = S[i], end = i < S.length - 1 ? S[i + 1].at : T.dur, d = end - sh.at, lt = t - sh.at;
  const blit = () => ctx.drawImage(GL, 0, 0, W, H);
  ctx.save();
  OP._cam = undefined;
  OP._scene = undefined;
  if (sh.active) { OP._scene = sh.active.scene; stage(sh.active.scene, sh.active.show); }
  const travel = sh.transitionIn;
  if (travel && lt < travel.duration) {
    const progress = clamp(lt / travel.duration);
    travel.draw(sampleCameraPath(travel.path, progress), progress, lt, d, t, blit);
  } else {
    sh.draw(lt, d, t, blit);
  }
  ctx.restore();
  ctx.globalAlpha = 1; ctx.letterSpacing = '0px';
  const fade = Math.min(clamp(t / 0.25), clamp((T.dur - t) / 0.4));
  if (fade < 1) { ctx.fillStyle = '#000'; ctx.globalAlpha = 1 - fade; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  drawCaption(t);
}

(async () => {
  try {
    await document.fonts.load('900 100px Inter'); await document.fonts.load('800 100px Inter');
    const script = await (await fetch('script.json', { cache: 'no-store' })).json();
    await loadTiming();
    buildCaptions(script);
    GL.width = Math.round(1080 * RES); GL.height = Math.round(1920 * RES);
    const E = makeEngine(GL, { w: GL.width, h: GL.height, samples: AA });
    const { shots, cues } = buildShots(E);
    // WP2: remember the last camera passed to E.render so OP.cutouts() can project
    // toon planes into screen space. buildShots captured E, but its shot draw
    // functions look E.render up on the object at call time, so reassigning the
    // property here (before OP.ready) intercepts every later draw.
    const _render = E.render.bind(E);
    E.render = (scene, cam, look) => { OP._cam = cam; OP._scene = scene; return _render(scene, cam, look); };
    shots.sort((a, b) => a.at - b.at);
    shots.forEach((shot, i) => {
      const route = shot.transitionIn;
      if (!route) return;
      if (i === 0) throw new Error(`Shot ${shot.id} cannot have a camera travel transition before the film's first shot`);
      if (!Number.isFinite(route.duration) || route.duration <= 0) throw new Error(`Shot ${shot.id} camera travel needs a positive duration`);
      validateCameraPath(route.path);
      const nextAt = shots[i + 1]?.at ?? T.dur;
      if (shot.at + route.duration >= nextAt) throw new Error(`Shot ${shot.id} camera travel overlaps the next shot`);
    });
    OP._shots = shots; OP.script = script;
    OP.duration = () => T.dur;
    OP.draw = draw;
    OP.auditStates = () => {
      const endOf = (i: number) => i < shots.length - 1 ? shots[i + 1].at : T.dur;
      // Isolation is opt-in for compatibility; audit its samples here. Legacy
      // shots keep their established persistent-visibility contract.
      const times = [...new Set(shots.flatMap((shot, i) => {
        if (!shot.active) return [];
        const end = endOf(i), span = end - shot.at;
        return [shot.at + Math.min(0.04, span / 4), (shot.at + end) / 2, end - Math.min(0.04, span / 4)];
      }).filter((t) => t >= 0 && t < T.dur))].sort((a, b) => a - b);
      const snapshot = () => TOONS.filter((toon) => {
        let node: THREE.Object3D | null = toon.group;
        while (node && node !== OP._scene) node = node.parent;
        return node === OP._scene;
      }).map((toon) => `${toon.name}:${toon.group.visible ? 1 : 0}:${toon.pivot.rotation.x},${toon.pivot.rotation.y},${toon.pivot.rotation.z}`).join('|');
      const forward = new Map<number, string>();
      times.forEach((t) => { draw(t); forward.set(t, snapshot()); });
      const leaks: Array<{ t: number; actors: string[] }> = [];
      [...times].reverse().forEach((t) => {
        draw(t);
        const expected = forward.get(t)!, actual = snapshot();
        if (expected !== actual) {
          const a = expected.split('|'), b = actual.split('|');
          leaks.push({ t: +t.toFixed(3), actors: a.flatMap((state, i) => state === b[i] ? [] : [state.split(':')[0]]) });
        }
      });
      return leaks;
    };
    OP.frame = (t, q = 0.92) => { draw(t); return cv.toDataURL('image/jpeg', q); };
    OP.shots = () => shots.map((s, i) => ({ id: s.id, at: +s.at.toFixed(3), end: +(i < shots.length - 1 ? shots[i + 1].at : T.dur).toFixed(3), note: s.note || '' }));
    OP.transitions = () => shots.flatMap((s) => s.transitionIn ? [{ shot: s.id, at: +s.at.toFixed(3), duration: s.transitionIn.duration, path: s.transitionIn.path }] : []);
    OP.captions = () => captionList().map((c) => ({ s: +c.s.toFixed(3), e: +c.e.toFixed(3), text: c.words.map((w) => (w.hi ? '*' : '') + w.txt).join(' '), line: c.line, auto: c.auto, rawW: c.rawW, fit: c.fit, renderedW: c.renderedW }));
    OP.captionAudit = () => CAPTION_ANCHOR_FALLBACKS.slice();
    OP.cues = () => cues.slice().sort((a, b) => a.t - b.t);
    OP.seatRisks = () => SEAT_HEIGHT_RISKS.slice();
    OP.propReach = () => measurePropReach();
    OP.propReachWarnings = () => {
      const unsafe: Record<string, number> = { parcels: 227, sign: 253 };
      return [...USED_PROPS].flatMap((key) => {
        const name = key.split(':', 1)[0];
        return unsafe[name] ? [`PROP_REACH_ADVISORY: PROPS.${name} reaches about ${unsafe[name]} units from the grip (>200); keep the hand and prop clear of the caption band.`] : [];
      });
    };
    OP.auditTimes = () => {
      const times: number[] = [];
      for (let t = 0; t < T.dur; t += 0.25) times.push(t);
      shots.forEach((shot, i) => {
        const end = shots[i + 1]?.at ?? T.dur, span = end - shot.at, inset = Math.min(0.04, span / 4);
        times.push(shot.at + inset, (shot.at + end) / 2, end - inset);
        if (shot.transitionIn) times.push(shot.at, shot.at + shot.transitionIn.duration / 2, shot.at + shot.transitionIn.duration);
      });
      cues.forEach((cue) => times.push(cue.t));
      times.push(...getWordAnchors());
      const unique: number[] = [];
      [...new Set(times.filter((t) => Number.isFinite(t) && t >= 0 && t < T.dur))].sort((a, b) => a - b).forEach((t) => {
        if (!unique.length || t - unique[unique.length - 1] > 0.03) unique.push(t);
      });
      return unique;
    };
    // WP2: per-toon audit data (originally for the Chrome-era tools/capture.mjs) — canvas overflow (painted
    // pixels in the texture border strips, from Seat A's toon.js contract) plus
    // the toon plane's screen-space box, projected with the last render camera.
    // The plane is wider/taller than the figure (safety margin), so `box` is the
    // PLANE bounds. That is not what the edge-touch warning measures: capture
    // converts `box` into the drawn figure's box (figBox in capture.ts — fixed
    // stage fractions, x 384..896 / y 256..1280 of the canvas) and tests THAT
    // against the frame, so a centred figure whose plane overhangs the frame
    // no longer warns spuriously (v5, Phase 3). Canvas overflow keeps the
    // plane/canvas pixel semantics exactly.
    OP.cutouts = () => {
      const items = TOONS.map((t) => {
      let box: CutoutBox | null = null;
      // Edge-touch only makes sense for toons in the scene that was just
      // rendered (every shot set builds its own cast; other sets' toons would
      // project as garbage against this camera). Overflow is scene-independent
      // and is reported for every toon regardless.
      let inScene = !OP._scene;
      if (!inScene) { let n: THREE.Object3D | null = t.group; while (n) { if (n === OP._scene) { inScene = true; break; } n = n.parent; } }
      if (inScene && t.group.visible !== false && OP._cam) {
        const cam = OP._cam;
        cam.updateMatrixWorld();
        t.mesh.updateWorldMatrix(true, false);
        const geo = t.mesh.geometry;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox!;
        const corners = [
          [bb.min.x, bb.min.y], [bb.min.x, bb.max.y],
          [bb.max.x, bb.min.y], [bb.max.x, bb.max.y],
        ];
        let behind = false;
        const xs: number[] = [], ys: number[] = [];
        for (const [cx, cy] of corners) {
          const v = new THREE.Vector3(cx, cy, bb.min.z).applyMatrix4(t.mesh.matrixWorld);
          // Behind the camera: in view space the camera looks down -Z, so a
          // corner with view-space z > 0 sits behind the camera plane.
          const viewZ = v.clone().applyMatrix4(cam.matrixWorldInverse).z;
          if (viewZ > 0) behind = true;
          v.project(cam);
          if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) { behind = true; v.x = Number.isFinite(v.x) ? v.x : 0; v.y = Number.isFinite(v.y) ? v.y : 0; v.z = Number.isFinite(v.z) ? v.z : 2; }
          if (v.z > 1) behind = true;
          // Screen px (frame is 1080x1920). Clamp only to a wide sane range so a
          // behind/far projection stays finite — NOT to the frame, or edge-touch
          // detection (box outside 0..1080 / 0..1920) could never fire.
          const clampPx = (n: number) => Math.max(-10000, Math.min(10000, n));
          xs.push(clampPx((v.x + 1) / 2 * 1080));
          ys.push(clampPx((1 - v.y) / 2 * 1920));
        }
        const cameraPosition = cam.getWorldPosition(new THREE.Vector3());
        const subjectPosition = t.group.getWorldPosition(new THREE.Vector3());
        box = {
          x0: Math.round(Math.min(...xs)), y0: Math.round(Math.min(...ys)),
          x1: Math.round(Math.max(...xs)), y1: Math.round(Math.max(...ys)),
          cameraFov: 'fov' in cam && Number.isFinite((cam as THREE.PerspectiveCamera).fov) ? (cam as THREE.PerspectiveCamera).fov : undefined,
          distance: cameraPosition.distanceTo(subjectPosition),
        };
        if (behind) box.behind = true;
      }
      return { id: t.name, desc: t.describe(), pose: t.poseSummary(), overflow: t.overflow(), box, sig: lookSignature(t.look) };
      });
      // Project-local canvas characters registered via registerOverflowCanvas
      // (core/toon): overflow-audited exactly like toons, but they own no
      // engine plane, so there is no screen box to project (box stays null —
      // no edge-touch line for them). Toon canvases are skipped here; they
      // are audited above, with their boxes.
      const toonCanvases = new Set(TOONS.map((t) => t.canvas));
      for (const e of OVERFLOW_CANVASES) {
        if (toonCanvases.has(e.canvas)) continue;
        items.push({ id: e.label, desc: 'registered canvas', pose: e.pose ? e.pose() : '', overflow: scanCanvasOverflow(e.canvas, e.res), box: null, sig: '' });
      }
      return items;
    };
    OP.cast = () => [...CAST.keys()];
    // ── Hybrid-integration probe (v7.6, mission §4/§11) ────────────────────
    // A miniature dedicated scene, built ONLY from the engine's own builders
    // (WD.sky, WD.sunlight, WD.mat ground, WD.crate occluder, a registered
    // Toon, the engine camera) and rendered through the normal E.render path,
    // that MEASURES whether a 2D cut-out truly integrates with the 3D world
    // instead of looking pasted on: real depth occlusion by 3D geometry, the
    // blob contact shadow on the ground, and perspective scale. It is not in
    // any shot list, never draws on the film canvas (pixels are read from the
    // WebGL canvas — the same surface draw() blits from — into a private
    // scratch canvas), and leaves every film render, timing and check
    // untouched. A measurement that cannot be made reports pass: null with a
    // reason — never a fabricated pass.
    const PROBE_OCCLUSION_MIN_HIDDEN = 0.95;  // fraction of the solo toon that must vanish behind the occluder
    const PROBE_SHADOW_MIN_DELTA = 0.04;      // mean luminance drop (0..1) in the under-feet region
    const PROBE_SCALE_TOLERANCE = 0.05;       // measured/expected pixel height must be 1.0 ± this
    const PROBE_DIFF = 28;                    // per-channel |delta| (0..255) above which a pixel counts as different
    const PROBE_MIN_MASK = 2000;              // solo-toon pixels required before any fraction is meaningful
    OP.worldContinuity = (): WorldContinuityReport => worldContinuityReport();
    OP.integrationProbe = (): IntegrationProbeResult => {
      const couldNotRun = (reason: string): IntegrationProbeResult => ({
        occlusion: { hiddenFraction: null, pass: null, reason },
        shadow: { delta: null, pass: null, reason },
        scale: { ratio: null, pass: null, reason },
      });
      try {
        const HEIGHT_M = 1.75;
        const scene = new THREE.Scene();
        WD.sky(scene, {});
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), WD.mat({ color: '#C9B18A', roughness: 1 }));
        ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
        WD.sunlight(scene, E, { pos: [1.5, 9, 7], target: [0, 0, 0], box: 8 });
        // castShadow off on the probe toon: the occlusion fraction must measure
        // the cut-out's own pixels, not the directional shadow it throws past
        // the occluder. The ground-contact shadow is the blob, measured below.
        const toon = new Toon({ name: 'integration-probe', body: '#D8343F' }, { height: HEIGHT_M, castShadow: false });
        toon.at(0, 0, 0); toon.set({}); scene.add(toon.group);
        const occluder = WD.crate(2.6); occluder.position.set(0, 0, 2.2); occluder.visible = false; scene.add(occluder);
        const cam = camera(36); cam.position.set(0, 1.35, 6.5); cam.lookAt(0, 0.95, 0); cam.updateMatrixWorld();
        // Neutral measurement look: the full composer path (E.render) with the
        // look-driven effects that would blur or grade pixels switched off.
        const LOOK = { aperture: 0, bloom: 0, grain: 0, vignette: 0, sat: 1, warm: 0, focus: 6.5 };
        const PW = GL.width, PH = GL.height;
        const scratch = document.createElement('canvas'); scratch.width = PW; scratch.height = PH;
        const sg = scratch.getContext('2d', { willReadFrequently: true })!;
        const grab = (): Uint8ClampedArray => {
          toon.face(cam);
          E.render(scene, cam, LOOK);
          sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalAlpha = 1;
          sg.clearRect(0, 0, PW, PH); sg.drawImage(GL, 0, 0);
          return sg.getImageData(0, 0, PW, PH).data;
        };
        const maxDiff = (a: Uint8ClampedArray, b: Uint8ClampedArray, i: number) =>
          Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        // The same scene in four configurations.
        const solo = grab();                                        // toon alone
        toon.group.visible = false; const empty = grab();           // world alone (reference)
        toon.group.visible = true; occluder.visible = true;
        const occluded = grab();                                    // toon fully behind the crate
        occluder.visible = false; toon.blob.visible = false;
        const noBlob = grab();                                      // figure alone (scale: no blob in the mask)
        toon.blob.visible = true;
        cam.updateMatrixWorld();
        const feetNdc = new THREE.Vector3(0, 0, 0).project(cam);
        const headNdc = new THREE.Vector3(0, HEIGHT_M, 0).project(cam);
        // OCCLUSION — of the pixels the toon occupies solo, how many no longer
        // show the toon once the crate stands between it and the camera.
        let mask = 0, hidden = 0;
        for (let i = 0; i < solo.length; i += 4) {
          if (maxDiff(solo, empty, i) <= PROBE_DIFF) continue;
          mask++;
          if (maxDiff(occluded, solo, i) > PROBE_DIFF) hidden++;
        }
        const hiddenFraction = mask >= PROBE_MIN_MASK ? +(hidden / mask).toFixed(4) : null;
        // CONTACT SHADOW — mean luminance of the ground strip directly under
        // the feet (where the blob lands), toon present vs absent.
        const fx = (feetNdc.x + 1) / 2 * PW, fy = (1 - feetNdc.y) / 2 * PH;
        const rx0 = Math.max(0, Math.floor(fx - 0.055 * PW)), rx1 = Math.min(PW - 1, Math.ceil(fx + 0.055 * PW));
        const ry0 = Math.min(PH - 1, Math.floor(fy + 2)), ry1 = Math.min(PH - 1, Math.ceil(fy + 0.045 * PH));
        let delta: number | null = null;
        if (rx1 > rx0 && ry1 > ry0) {
          const lum = (d: Uint8ClampedArray) => {
            let s = 0, n = 0;
            for (let y = ry0; y <= ry1; y++) for (let x = rx0; x <= rx1; x++) { const i = (y * PW + x) * 4; s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
            return s / n / 255;
          };
          delta = +(lum(empty) - lum(solo)).toFixed(4);
        }
        // SCALE — the figure's measured pixel height (blob excluded) against
        // HEIGHT_M projected through the active camera.
        let minRow = Infinity, maxRow = -1;
        for (let p = 0, i = 0; p < PW * PH; p++, i += 4) {
          if (maxDiff(noBlob, empty, i) > PROBE_DIFF) { const y = Math.floor(p / PW); if (y < minRow) minRow = y; if (y > maxRow) maxRow = y; }
        }
        const expectedPx = Math.abs(feetNdc.y - headNdc.y) / 2 * PH;
        const ratio = maxRow >= 0 && expectedPx > 0 ? +((maxRow - minRow + 1) / expectedPx).toFixed(4) : null;
        return {
          occlusion: {
            hiddenFraction,
            pass: hiddenFraction === null ? null : hiddenFraction >= PROBE_OCCLUSION_MIN_HIDDEN,
            ...(hiddenFraction === null ? { reason: `solo toon mask too small (${mask} px < ${PROBE_MIN_MASK}) — cannot measure occlusion` } : {}),
          },
          shadow: {
            delta,
            pass: delta === null ? null : delta >= PROBE_SHADOW_MIN_DELTA,
            ...(delta === null ? { reason: 'under-feet region projects outside the frame' } : {}),
          },
          scale: {
            ratio,
            pass: ratio === null ? null : Math.abs(ratio - 1) <= PROBE_SCALE_TOLERANCE,
            ...(ratio === null ? { reason: 'figure not found in the scale render' } : {}),
          },
        };
      } catch (e) {
        return couldNotRun(`probe scene failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    // Project code that never imports the engine modules can still register a
    // canvas-drawn character for the overflow gate.
    (window as unknown as { __registerOverflowCanvas?: typeof registerOverflowCanvas }).__registerOverflowCanvas = registerOverflowCanvas;
    OP.ready = true;
    const q = new URLSearchParams(location.search);
    if (!q.has('capture')) {
      if (q.has('t')) draw(+q.get('t')!);
      else {
        const audio = new Audio('data/mix.wav'); let t0: number | null = null; const btn = document.getElementById('play') as HTMLButtonElement; btn.hidden = false;
        btn.onclick = () => { btn.hidden = true; t0 = performance.now(); audio.currentTime = 0; audio.play().catch(() => {}); };
        const loop = (now: number) => { const t = t0 == null ? 0 : (now - t0) / 1000; draw(t); if (t0 != null && t > T.dur) { t0 = null; btn.hidden = false; } requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      }
    }
  } catch (e) { OP.bootError = String(e instanceof Error ? e.stack : e); console.error(e); }
})();
