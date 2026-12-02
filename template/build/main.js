// src/core/lib.ts
var W = 1080;
var H = 1920;
var FPS = 30;
var ctx;
function setCtx(c) {
  ctx = c;
}
var clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
var lerp = (a, b, t) => a + (b - a) * t;
var seg = (t, a, b) => clamp((t - a) / (b - a || 0.000001));
var eo = (t) => 1 - Math.pow(1 - t, 3);
var eio = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
var eob = (t) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
var rnd = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
var TAU = Math.PI * 2;
var sitBodyDrop = (sitDrop) => (400 - sitDrop) / 0.98;
var kneelBodyDrop = (kid = false) => (426 - 210 * (kid ? 239.8 / 426 : 1)) / 0.98;
var gaitSweep = (theta) => {
  const tw = Math.atan2(Math.sin(theta), Math.cos(theta));
  return Math.abs(tw) <= Math.PI / 2 ? -tw / (Math.PI / 2) : -Math.sin(theta);
};

// src/core/timing.ts
var T = { dur: 0, lines: [], words: [] };
var wordAnchors = [];
var norm = (w) => String(w).toLowerCase().replace(/[^a-z0-9']+/g, "");
async function loadTiming() {
  const get = async (f) => {
    const r = await fetch(f, { cache: "no-store" });
    if (!r.ok)
      throw new Error(`missing ${f}: run voice.py + words.py (or estimate.py)`);
    return r.json();
  };
  const lines = await get("data/lines.json"), words = await get("data/words.json");
  T.lines = lines.lines;
  T.words = words;
  T.dur = lines.duration;
  wordAnchors.length = 0;
  return T;
}
var getWordAnchors = () => wordAnchors.slice();
var L = (i) => {
  const l = T.lines[i];
  if (!l)
    throw new Error(`no line ${i}`);
  return l.start;
};
function Wd(word, line, which = "s") {
  const n = norm(word);
  const hit = T.words.find((w) => (line == null || w.line === line) && norm(w.w).startsWith(n));
  if (!hit)
    throw new Error(`word "${word}" not found${line != null ? ` in line ${line}` : ""}`);
  wordAnchors.push(hit[which]);
  return hit[which];
}
var lineWords = (i) => T.words.filter((w) => w.line === i);

// src/core/captions.ts
var CAP = { y: 1340, size: 88, maxW: 960 };
var FONT = `900 ${CAP.size}px Inter`;
var fitCache = new Map;
function measure(text) {
  let m = fitCache.get(text);
  if (!m) {
    const w = ctx.measureText(text).width;
    m = { w, fit: Math.min(1, CAP.maxW / w) };
    fitCache.set(text, m);
  }
  return m;
}
var caps = [];
var CAPTION_ANCHOR_FALLBACKS = [];
var SHORT = /^(a|an|the|to|of|in|on|at|by|and|but|or|so|is|it|he|she|we|i|his|her|my|no|up|for|was)$/i;
var UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
var TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function numberWords(value) {
  if (!/^\d+$/.test(value))
    return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n))
    return null;
  if (n < 20)
    return [UNITS[n]];
  if (n < 100)
    return [TENS[Math.floor(n / 10)], ...n % 10 ? [UNITS[n % 10]] : []];
  if (n < 1000)
    return [...numberWords(String(Math.floor(n / 100))), "hundred", ...n % 100 ? numberWords(String(n % 100)) : []];
  if (n >= 1100 && n <= 2099) {
    const hi = Math.floor(n / 100), lo = n % 100;
    return [...numberWords(String(hi)), ...lo ? numberWords(String(lo)) : n < 2000 ? ["hundred"] : []];
  }
  if (n < 1e4)
    return [...numberWords(String(Math.floor(n / 1000))), "thousand", ...n % 1000 ? numberWords(String(n % 1000)) : []];
  return [String(n)];
}
function spokenToken(token) {
  const clean = token.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");
  const digits = numberWords(clean);
  if (digits)
    return digits;
  const parts = clean.split("-");
  if (parts.length > 1 && parts.every((part) => UNITS.includes(part) || TENS.includes(part) || ["hundred", "thousand"].includes(part)))
    return parts;
  return [clean.replace(/[^a-z0-9']/g, "")].filter(Boolean);
}
function matchesAnchor(words, start, expected) {
  const target = spokenToken(expected);
  if (!target.length)
    return false;
  const actual = [];
  for (let i = start;i < words.length; i++) {
    actual.push(...spokenToken(words[i].w));
    if (actual.length === target.length)
      return target.every((word, j) => word === actual[j]);
    if (actual.length > target.length)
      return false;
  }
  return false;
}
function findAnchor(words, expected, from) {
  for (let i = Math.max(0, from);i < words.length; i++)
    if (matchesAnchor(words, i, expected))
      return i;
  return -1;
}
function autoChunks(ws) {
  const out = [];
  for (let i = 0;i < ws.length; i++) {
    const w = ws[i], n = ws[i + 1], bare = w.replace(/[^A-Za-z']/g, "");
    if (n && SHORT.test(bare) && !/[,.!?;:]$/.test(w) && (w + n).length <= 11) {
      out.push([i, i + 1]);
      i++;
    } else
      out.push([i, i]);
  }
  return out;
}
function buildCaptions(script) {
  caps = [];
  CAPTION_ANCHOR_FALLBACKS.length = 0;
  script.lines.forEach((ln, i) => {
    const ws = lineWords(i);
    if (!ws.length)
      return;
    const textWords = ln.text.split(/\s+/).filter(Boolean);
    const spoken = ws.length === textWords.length ? textWords : ws.map((w) => w.w);
    if (ln.caps) {
      let from = 0;
      ln.caps.split("|").map((c) => c.trim()).filter(Boolean).forEach((c, j) => {
        const expectedWord = c.split(/\s+/)[0];
        let idx = findAnchor(ws, expectedWord, j === 0 ? 0 : from + 1);
        if (idx < 0) {
          CAPTION_ANCHOR_FALLBACKS.push({ lineIndex: i, chunkText: c, expectedWord });
          idx = Math.min(ws.length - 1, j === 0 ? 0 : from + 1);
        }
        from = idx;
        caps.push({ line: i, s: ws[idx].s - 0.03, e: 0, text: c.replace(/\*/g, ""), auto: false });
      });
    } else
      autoChunks(spoken).forEach(([a, b]) => caps.push({ line: i, s: ws[a].s - 0.03, e: 0, text: spoken.slice(a, b + 1).join(" "), auto: true }));
  });
  const isNonLoop = script.loop === false;
  caps.forEach((c, k) => {
    const next = caps[k + 1], lineEnd = T.lines[c.line].end;
    c.e = next ? next.s - lineEnd > 0.6 && next.line !== c.line ? lineEnd + 0.25 : next.s : isNonLoop ? Math.min(T.dur, lineEnd + 0.35) : T.dur;
  });
  return caps;
}
function captionMetrics() {
  ctx.save();
  ctx.font = FONT;
  ctx.letterSpacing = "0px";
  const out = caps.map((c) => {
    const m = measure(c.text);
    return { line: c.line, s: c.s, e: c.e, text: c.text, auto: c.auto, rawW: +m.w.toFixed(1), fit: +m.fit.toFixed(3), renderedW: +(m.w * m.fit).toFixed(1) };
  });
  ctx.restore();
  return out;
}
var captionList = () => {
  const ms = captionMetrics();
  return caps.map((c, k) => ({ ...c, rawW: ms[k].rawW, fit: ms[k].fit, renderedW: ms[k].renderedW, words: [{ txt: c.text }] }));
};
function captionText(text, x = 540, y = CAP.y, sc = 1) {
  ctx.save();
  ctx.font = FONT;
  ctx.letterSpacing = "0px";
  const fit = measure(text).fit;
  ctx.translate(x, y);
  ctx.scale(sc * fit, sc * fit);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillText(text, 3, 9);
  ctx.lineWidth = 15;
  ctx.strokeStyle = "#0B0B10";
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
function drawCaption(t) {
  const c = caps.find((c) => t >= c.s && t < c.e);
  if (!c)
    return;
  const lt = t - c.s;
  captionText(c.text, 540, CAP.y, lt < 0.1 ? lerp(0.86, 1, eob(seg(lt, 0, 0.1))) : 1);
}

// src/core/engine.ts
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
var W2 = 1080;
var H2 = 1920;
var Q = new URLSearchParams(typeof location !== "undefined" ? location.search : "");
var qsVal = (name, dflt, ok) => {
  const s = Q.get(name);
  const n = s === null || s === "" ? NaN : +s;
  return Number.isFinite(n) && ok(n) ? n : dflt;
};
var RES = qsVal("res", 1, (v) => v > 0 && v <= 1);
var AA = qsVal("aa", 4, (v) => [0, 2, 4, 8].includes(v));
var SHADOW = qsVal("shadow", 2048, (v) => [512, 1024, 2048, 4096].includes(v));
var GRADE = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.35 }, uGrain: { value: 0.025 }, uTime: { value: 0 }, uWarm: { value: 0.04 }, uSat: { value: 1.12 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uGrain, uTime, uWarm, uSat; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; d.x *= 0.5625;
      c.rgb *= 1.0 - uVig * smoothstep(0.25, 0.75, length(d) * 1.4);
      c.rgb += (h(vUv * 1000.0) - 0.5) * uGrain; c.r += uWarm * 0.5; c.b -= uWarm * 0.5; float l = dot(c.rgb, vec3(0.299, 0.587, 0.114)); c.rgb = mix(vec3(l), c.rgb, uSat); gl_FragColor = c; }`
};
function makeEngine(canvas, { w = W2, h = H2, samples = 4, shadowSize = 2048 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setSize(w, h, false);
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer), envMap = pmrem.fromScene(new RoomEnvironment, 0.04).texture;
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
  renderer.userData = { shadowSize };
  const composer = new EffectComposer(renderer, rt);
  composer.setSize(w, h);
  const rp = new RenderPass(new THREE.Scene, new THREE.PerspectiveCamera);
  composer.addPass(rp);
  const bokeh = new BokehPass(rp.scene, rp.camera, { focus: 3, aperture: 0.002, maxblur: 0.008 });
  composer.addPass(bokeh);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.6, 0.85);
  composer.addPass(bloom);
  composer.addPass(new OutputPass);
  const grade = new ShaderPass(GRADE);
  composer.addPass(grade);
  return {
    renderer,
    envMap,
    composer,
    render(scene, camera, look = {}) {
      renderer.shadowMap.needsUpdate = true;
      rp.scene = scene;
      rp.camera = camera;
      bokeh.scene = scene;
      bokeh.camera = camera;
      bokeh.enabled = (look.aperture ?? 0.0015) > 0;
      const bu = bokeh.uniforms;
      bu.focus.value = look.focus ?? 3;
      bu.aperture.value = look.aperture ?? 0.0015;
      bu.maxblur.value = look.maxblur ?? 0.006;
      bloom.strength = look.bloom ?? 0.3;
      bloom.threshold = look.bloomThreshold ?? 0.85;
      bloom.radius = 0.6;
      renderer.toneMappingExposure = look.exposure ?? 1;
      grade.uniforms.uVig.value = look.vignette ?? 0.18;
      grade.uniforms.uGrain.value = look.grain ?? 0.008;
      grade.uniforms.uSat.value = look.sat ?? 1.12;
      grade.uniforms.uWarm.value = look.warm ?? 0.02;
      grade.uniforms.uTime.value = look.t ?? 0;
      composer.render();
    }
  };
}
function lightRig(scene, { key = "#FFE2C2", keyI = 3.2, keyPos = [2.5, 4, 3], rimCol = "#BFD8FF", rimI = 2.2, sky = "#FFF4E6", ground = "#8C6E55", hemiI = 0.9, shadowBox = 3, target = [0, 1, 0] } = {}) {
  const g = new THREE.Group;
  scene.add(g);
  const k = new THREE.DirectionalLight(key, keyI);
  k.position.set(...keyPos);
  k.target.position.set(...target);
  k.castShadow = true;
  k.shadow.mapSize.set(SHADOW, SHADOW);
  k.shadow.bias = -0.0004;
  k.shadow.normalBias = 0.02;
  k.shadow.radius = 6;
  Object.assign(k.shadow.camera, { left: -shadowBox, right: shadowBox, top: shadowBox, bottom: -shadowBox, near: 0.1, far: 20 });
  k.shadow.camera.updateProjectionMatrix();
  g.add(k, k.target);
  const r = new THREE.DirectionalLight(rimCol, rimI);
  r.position.set(-3, 3, -3);
  g.add(r);
  g.add(new THREE.HemisphereLight(sky, ground, hemiI));
  return { key: k, rim: r, group: g };
}
function camera(fov = 30) {
  return new THREE.PerspectiveCamera(fov, W2 / H2, 0.05, 800);
}

// src/core/toon.ts
import * as THREE2 from "three";

// src/core/rig.ts
var DEFAULT_RIG_GEOMETRY = {
  stage: { w: 512, h: 1024, canvasW: 1280, canvasH: 1408, ox: 384, oy: 256 },
  centreX: 256,
  feetY: 1000,
  bodyTop: 330,
  bodyBot: 600,
  bodyHalfW: 92,
  hipY: 574,
  headCentreY: 178,
  headR: 138,
  headPivotY: 318,
  headGap: 18,
  kidDrop: 190,
  jumpLift: 60,
  defaultSitDrop: 220.2,
  legSpan: 426,
  walkAmp: 0.55,
  runAmp: 1,
  walkLift: 34,
  runLift: 70,
  inkWidth: 9,
  legWidth: 15,
  armWidth: 14,
  handRx: 15,
  handRy: 17,
  footRx: 20,
  footRy: 10,
  heightDefaultM: 1.75,
  heightDivisor: 0.96
};
var DEFAULT_RIG = {
  id: "default",
  proportions: { upperArm: 118, foreArm: 112, thigh: 210, shin: 216, neck: 140, torso: 270 },
  joints: [
    { id: "torso", len: 0, minDeg: -30, maxDeg: 30, restDeg: 0 },
    { id: "neck", parent: "torso", len: 256, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "head", parent: "neck", len: 140, minDeg: -25, maxDeg: 25, restDeg: 0 },
    { id: "shoulderL", parent: "neck", len: 0, anchor: { dx: -66, dy: 58 }, minDeg: -30, maxDeg: 175, restDeg: 8 },
    { id: "shoulderR", parent: "neck", len: 0, anchor: { dx: 66, dy: 58 }, minDeg: -30, maxDeg: 175, restDeg: 8 },
    { id: "elbowL", parent: "shoulderL", len: 118, minDeg: -135, maxDeg: 120, restDeg: 6 },
    { id: "elbowR", parent: "shoulderR", len: 118, minDeg: -135, maxDeg: 120, restDeg: 6 },
    { id: "wristL", parent: "elbowL", len: 112, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "wristR", parent: "elbowR", len: 112, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "hipL", parent: "torso", len: 0, anchor: { dx: -42, dy: 0 }, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "hipR", parent: "torso", len: 0, anchor: { dx: 42, dy: 0 }, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "kneeL", parent: "hipL", len: 210, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "kneeR", parent: "hipR", len: 210, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "ankleL", parent: "kneeL", len: 216, minDeg: -180, maxDeg: 180, restDeg: 0 },
    { id: "ankleR", parent: "kneeR", len: 216, minDeg: -180, maxDeg: 180, restDeg: 0 }
  ],
  appendages: []
};
var KID_LEG_RATIO = (DEFAULT_RIG_GEOMETRY.feetY - (DEFAULT_RIG_GEOMETRY.hipY + 0.98 * DEFAULT_RIG_GEOMETRY.kidDrop)) / (DEFAULT_RIG.proportions.thigh + DEFAULT_RIG.proportions.shin);

// src/core/motion.ts
function smootherstep(u) {
  u = clamp(u, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
}
function camK(lt, d, hold = 0.1) {
  const h = clamp(hold, 0, 0.45);
  const span = 1 - 2 * h;
  return smootherstep(((d > 0 ? lt / d : 1) - h) / (span || 0.000001));
}
function overshoot(u, c = 1.35) {
  u = clamp(u, 0, 1);
  return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2);
}
function poseTrack(keys, t) {
  if (!keys || keys.length === 0)
    return 0;
  if (t <= keys[0][0] || keys.length === 1)
    return keys[0][1];
  for (let i = 0;i < keys.length - 1; i++) {
    const next = keys[i + 1];
    const moveSecs = next[2] ?? 0.35;
    const curve = typeof next[3] === "function" ? next[3] : smootherstep;
    const start = next[0] - moveSecs;
    if (t < start)
      return keys[i][1];
    if (t < next[0]) {
      const u = moveSecs > 0 ? (t - start) / moveSecs : 1;
      return lerp(keys[i][1], next[1], curve(clamp(u, 0, 1)));
    }
  }
  return keys[keys.length - 1][1];
}
function lerpV(a, b, k) {
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) };
}
function crane(from, to, lookFrom, lookTo, k) {
  const kk = clamp(k, 0, 1);
  return { pos: lerpV(from, to, kk), look: lerpV(lookFrom, lookTo, kk) };
}

// src/core/mechanics.ts
function finite(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}
function squashScale(verticalScale, opts) {
  const lo = finite(opts.minScale ?? 0.55, 0.55);
  const hi = finite(opts.maxScale ?? 1.65, 1.65);
  const a = Math.min(lo, hi), b = Math.max(lo, hi);
  return clamp(finite(verticalScale, 1), a, b);
}
function squashStretchFactors(verticalScale, opts = {}) {
  const s = squashScale(verticalScale, opts);
  return { scaleX: 1 / s, scaleY: s };
}
// src/core/toon.ts
var INK = "#1F1C33";
var LW = DEFAULT_RIG_GEOMETRY.inkWidth;
var R2D = Math.PI / 180;
var RIG_JOINTS = {};
for (const j of DEFAULT_RIG.joints)
  RIG_JOINTS[j.id] = j;
var REST_ARM = [RIG_JOINTS.shoulderL.restDeg, RIG_JOINTS.elbowL.restDeg];
var MOODS = ["neutral", "smug", "happy", "laugh", "shock", "worried", "angry", "sad", "sly", "proud", "tired", "dizzy", "determined", "embarrassed", "awe", "suspicious", "relieved", "puzzled", "deadpan"];
function resolveHeadContour(c) {
  return {
    seed: c.seed,
    nTop: c.nTop ?? 2,
    nBot: c.nBot ?? 2,
    egg: c.egg ?? 0,
    asym: c.asym ?? 0,
    rot: c.rot ?? 0,
    noise: c.noise ?? 0,
    hw: c.hw ?? 0.97
  };
}
function contourUnitPoints(c, n) {
  const ph = [0, 1, 2].map((k) => rnd(c.seed * 131 + 17 + k * 7) * Math.PI * 2);
  const cr = Math.cos(c.rot * R2D), sr = Math.sin(c.rot * R2D);
  const pts = [];
  for (let i = 0;i < n; i++) {
    const t = i / n * Math.PI * 2, co = Math.cos(t), si = Math.sin(t);
    const e = 2 / (si < 0 ? c.nTop : c.nBot);
    let X = Math.sign(co) * Math.abs(co) ** e;
    const Y = Math.sign(si) * Math.abs(si) ** e;
    X *= (1 + c.egg * Y) * (1 + c.asym * Math.sign(X));
    const r = 1 + c.noise * (Math.cos(2 * t + ph[0]) + 0.7 * Math.cos(3 * t + ph[1]) + 0.5 * Math.cos(4 * t + ph[2]));
    const x = X * r, y = c.hw * Y * r;
    pts.push([x * cr - y * sr, x * sr + y * cr]);
  }
  return pts;
}
function headContourPoints(c, hx, hy, rp, n = 72) {
  return contourUnitPoints(c, n).map(([x, y]) => [hx + x * rp, hy + y * rp]);
}
var OUTLINE_WIDTHS = { head: LW + 1, body: LW, limb: { leg: DEFAULT_RIG_GEOMETRY.legWidth, arm: DEFAULT_RIG_GEOMETRY.armWidth }, appendage: 7 };
var LIMB_WIDTH_ABS_CAP = 20;
var LIMB_WIDTH_RATIO_CAP = 0.14;
function limbWidthCap(shortestSegment) {
  return Math.min(LIMB_WIDTH_ABS_CAP, LIMB_WIDTH_RATIO_CAP * shortestSegment);
}
function resolveOutlineWidths(o) {
  const legCap = limbWidthCap(DEFAULT_RIG.proportions.thigh);
  const armCap = limbWidthCap(DEFAULT_RIG.proportions.foreArm);
  return {
    head: o?.head ?? OUTLINE_WIDTHS.head,
    body: o?.body ?? OUTLINE_WIDTHS.body,
    limb: {
      leg: Math.min(o?.limb?.leg ?? OUTLINE_WIDTHS.limb.leg, legCap),
      arm: Math.min(o?.limb?.arm ?? OUTLINE_WIDTHS.limb.arm, armCap)
    },
    appendage: o?.appendage ?? OUTLINE_WIDTHS.appendage
  };
}
var RING_K = 0.45;
var RING_THICK = 115 * R2D;
function inkRingPath(pts, cx, cy, w0) {
  const n = pts.length;
  const out = [], inn = [];
  pts.forEach((q, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    let nx = b[1] - a[1], ny = a[0] - b[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    if (nx * (q[0] - cx) + ny * (q[1] - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    const h = 0.5 * w0 * (1 + RING_K * Math.cos(Math.atan2(q[1] - cy, q[0] - cx) - RING_THICK));
    out.push([q[0] + nx * h, q[1] + ny * h]);
    inn.push([q[0] - nx * h, q[1] - ny * h]);
  });
  const path = new Path2D;
  out.forEach(([x, y], i) => {
    if (i)
      path.lineTo(x, y);
    else
      path.moveTo(x, y);
  });
  path.closePath();
  inn.reverse().forEach(([x, y]) => path.lineTo(x, y));
  path.closePath();
  return path;
}
var clamp3 = (v, a, b) => Math.max(a, Math.min(b, v));
function shadeOf(hex, k = 0.78) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, gg = n >> 8 & 255, b = n & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
  return "#" + ((1 << 24) + (f(r) << 16) + (f(gg) << 8) + f(b)).toString(16).slice(1);
}
var STAGE = { W: DEFAULT_RIG_GEOMETRY.stage.w, H: DEFAULT_RIG_GEOMETRY.stage.h, CW: DEFAULT_RIG_GEOMETRY.stage.canvasW, CH: DEFAULT_RIG_GEOMETRY.stage.canvasH, OX: DEFAULT_RIG_GEOMETRY.stage.ox, OY: DEFAULT_RIG_GEOMETRY.stage.oy };
var TOONS = [];
var SEAT_HEIGHT_RISKS = [];
var USED_PROPS = new Set;
var seatRiskKeys = new Set;
var OVERFLOW_CANVASES = [];
function registerOverflowCanvas(canvas, label, opts = {}) {
  if (!canvas || OVERFLOW_CANVASES.some((e) => e.canvas === canvas))
    return;
  OVERFLOW_CANVASES.push({ canvas, res: opts.res ?? 1, label, pose: opts.pose });
}
function scanCanvasOverflow(canvas, res = 1, strip = 1) {
  const counts = { top: 0, right: 0, bottom: 0, left: 0 };
  if (!canvas || !canvas.width || !canvas.height)
    return counts;
  const g = canvas.getContext("2d");
  if (!g)
    return counts;
  const { width: W, height: Hh } = canvas;
  const s = Math.max(1, Math.round(strip * res));
  const scan = (x, y, w, h) => {
    if (w <= 0 || h <= 0)
      return 0;
    const d = g.getImageData(x, y, w, h).data;
    let n = 0;
    for (let i = 3;i < d.length; i += 4)
      if (d[i] > 32)
        n++;
    return n;
  };
  counts.top = scan(0, 0, W, Math.min(s, Hh));
  counts.bottom = scan(0, Hh - Math.min(s, Hh), W, Math.min(s, Hh));
  counts.left = scan(0, 0, Math.min(s, W), Hh);
  counts.right = scan(W - Math.min(s, W), 0, Math.min(s, W), Hh);
  return counts;
}
var SIT_THIGH = DEFAULT_RIG.proportions.thigh;
var SIT_SHIN = DEFAULT_RIG.proportions.shin;
var KID_LEG_TOTAL = DEFAULT_RIG_GEOMETRY.feetY - (DEFAULT_RIG_GEOMETRY.hipY + 0.98 * DEFAULT_RIG_GEOMETRY.kidDrop);
function solveSitBody(sitDrop, kid = false, rig) {
  const seatY = DEFAULT_RIG_GEOMETRY.feetY - sitDrop;
  const by = sitBodyDrop(sitDrop);
  const hipY = DEFAULT_RIG_GEOMETRY.hipY + 0.98 * by;
  if (rig)
    return { by, hipY, botY: hipY + 26, seatY, thigh: rig.proportions.thigh, shin: rig.proportions.shin };
  const scale = kid ? KID_LEG_TOTAL / (SIT_THIGH + SIT_SHIN) : 1;
  return { by, hipY, botY: hipY + 26, seatY, thigh: SIT_THIGH * scale, shin: SIT_SHIN * scale };
}
function solveSitLegs(hipY, thigh, shin) {
  const hh = DEFAULT_RIG_GEOMETRY.feetY - hipY;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  const sstep = (x) => {
    x = cl(x, 0, 1);
    return x * x * (3 - 2 * x);
  };
  let a, b;
  if (hh >= shin) {
    a = Math.asin(cl((hh - shin) / thigh, 0, 1));
    b = 0;
  } else {
    b = Math.acos(cl(hh / shin, -1, 1));
    if (b > 58 * R2D) {
      b = 58 * R2D;
      a = Math.asin(cl((hh - shin * Math.cos(b)) / thigh, -1, 1));
    } else
      a = 0;
  }
  const k = sstep((hh - (thigh + shin)) / 40);
  let footTiltDeg = 0;
  if (k > 0) {
    a += (54 * R2D - a) * k;
    b += (-8 * R2D - b) * k;
    footTiltDeg = 62 * k;
  }
  const kneeDy = thigh * Math.sin(a);
  const footDy = kneeDy + shin * Math.cos(b);
  return { thighDeg: a / R2D, shinDeg: b / R2D, kneeDy, footDy, footY: hipY + footDy, planted: k === 0, footTiltDeg };
}
function solveKneelBody(kid = false, rig) {
  if (rig) {
    const thigh = rig.proportions.thigh, shin = rig.proportions.shin;
    return { by: (DEFAULT_RIG_GEOMETRY.legSpan - thigh) / 0.98, hipY: DEFAULT_RIG_GEOMETRY.feetY - thigh, thigh, shin };
  }
  const scale = kid ? KID_LEG_TOTAL / (SIT_THIGH + SIT_SHIN) : 1;
  const thigh = SIT_THIGH * scale, shin = SIT_SHIN * scale;
  const hipY = DEFAULT_RIG_GEOMETRY.feetY - thigh;
  return { by: kneelBodyDrop(kid), hipY, thigh, shin };
}
var ANCHOR_INSET = 4;
function solveCanvasAnchor(look = {}, st = {}) {
  const L = { body: "#E8734A", head: "#F7F7FA", hat: "none", neck: "none", pattern: "plain", extra: [], ...look };
  const S = { mood: "neutral", look: [0, 0], blink: 0, talk: 0, armL: [...REST_ARM], armR: [...REST_ARM], legs: "stand", phase: 0, lean: 0, bob: 0, squash: 0, ...st, headTilt: st.headTilt ?? 0, headTurn: st.headTurn ?? 0, camPitch: st.camPitch ?? 0, tailA: st.tailA ?? 0, earA: st.earA ?? 0, wingA: st.wingA ?? 0, browLift: st.browLift ?? 0, browTilt: st.browTilt ?? 0, bodyPitch: st.bodyPitch ?? 0, bodyPitchCounter: st.bodyPitchCounter ?? 1 };
  const sit = S.legs === "sit", jump = S.legs === "jump";
  const sitS = S.sitDrop ?? DEFAULT_RIG_GEOMETRY.defaultSitDrop;
  const sitBody = sit ? solveSitBody(sitS, !!L.kid) : null;
  const kneelBody = S.legs === "kneel" ? solveKneelBody(!!L.kid) : null;
  const by = (sitBody ? sitBody.by : kneelBody ? kneelBody.by * (S.kneelDepth ?? 1) : L.kid ? DEFAULT_RIG_GEOMETRY.kidDrop : 0) + (S.bob || 0) + (jump ? -DEFAULT_RIG_GEOMETRY.jumpLift : 0);
  const bx = DEFAULT_RIG_GEOMETRY.centreX, top = DEFAULT_RIG_GEOMETRY.bodyTop + by, bot = DEFAULT_RIG_GEOMETRY.bodyBot + by * 0.98, bw = DEFAULT_RIG_GEOMETRY.bodyHalfW;
  const hipY = bot - (DEFAULT_RIG_GEOMETRY.bodyBot - DEFAULT_RIG_GEOMETRY.hipY);
  const hx = DEFAULT_RIG_GEOMETRY.centreX, hy = DEFAULT_RIG_GEOMETRY.headCentreY + by * 0.99, r = DEFAULT_RIG_GEOMETRY.headR, pivotY = DEFAULT_RIG_GEOMETRY.headPivotY + by * 0.99;
  const lean = S.lean || 0;
  const pitch = S.bodyPitch || 0;
  const effHeadTilt = (S.headTilt || 0) - pitch * (S.bodyPitchCounter ?? 1);
  const pts = [];
  const rot = (x, y, cx, cy, deg) => {
    if (!deg)
      return [x, y];
    const c = Math.cos(deg * R2D), s = Math.sin(deg * R2D), dx = x - cx, dy = y - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  };
  const push = (x, y, rad, head = false, upper = false) => {
    let px = x, py = y;
    if (head) {
      const q = rot(px, py, DEFAULT_RIG_GEOMETRY.centreX, pivotY, effHeadTilt);
      px = q[0];
      py = q[1];
    }
    if (upper) {
      const q = rot(px, py, bx, hipY, pitch);
      px = q[0];
      py = q[1];
    }
    const q = rot(px, py, DEFAULT_RIG_GEOMETRY.centreX, DEFAULT_RIG_GEOMETRY.feetY, lean);
    px = q[0];
    py = q[1];
    if (S.flip)
      px = DEFAULT_RIG_GEOMETRY.stage.w - px;
    pts.push({ x: px, y: py, r: rad });
  };
  const quad = (p0, p1, p2, n) => {
    const out = [];
    for (let i = 0;i <= n; i++) {
      const u = i / n, v = 1 - u;
      out.push([v * v * p0[0] + 2 * v * u * p1[0] + u * u * p2[0], v * v * p0[1] + 2 * v * u * p1[1] + u * u * p2[1]]);
    }
    return out;
  };
  const cubic = (p0, p1, p2, p3, n) => {
    const out = [];
    for (let i = 0;i <= n; i++) {
      const u = i / n, v = 1 - u;
      out.push([v ** 3 * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u ** 3 * p3[0], v ** 3 * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u ** 3 * p3[1]]);
    }
    return out;
  };
  const bean = [
    cubic([bx - 58, top + 10], [bx - 80, top + 40], [bx - bw - 6, bot - 120], [bx - bw, bot - 50], 12),
    cubic([bx - bw, bot - 50], [bx - bw + 4, bot + 6], [bx + bw - 4, bot + 6], [bx + bw, bot - 50], 12),
    cubic([bx + bw, bot - 50], [bx + bw + 6, bot - 120], [bx + 80, top + 40], [bx + 58, top + 10], 12),
    cubic([bx + 58, top + 10], [bx + 30, top - 8], [bx - 30, top - 8], [bx - 58, top + 10], 12)
  ];
  for (const seg of bean)
    for (const p of seg)
      push(p[0], p[1], DEFAULT_RIG_GEOMETRY.inkWidth / 2, false, true);
  {
    const rp = r * (1 + 0.04 * (S.camPitch || 0));
    const sqF = squashStretchFactors(1 + (S.squash || 0));
    if (L.headContour) {
      const wHead = resolveOutlineWidths(L.outline).head;
      for (const [x, y] of headContourPoints(resolveHeadContour(L.headContour), hx, hy, rp)) {
        push(hx + (x - hx) * sqF.scaleX, hy + (y - hy) * sqF.scaleY, wHead * (1 + RING_K) / 2 + 0.5, true, true);
      }
    } else {
      for (let i = 0;i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        const x = hx + rp * Math.cos(a), y = hy + rp * 0.97 * Math.sin(a);
        push(hx + (x - hx) * sqF.scaleX, hy + (y - hy) * sqF.scaleY, (DEFAULT_RIG_GEOMETRY.inkWidth + 1) / 2, true, true);
      }
    }
    if (L.ears === "fox") {
      [-1, 1].forEach((s) => {
        const exx = hx + s * rp * 0.52, eyy = hy - rp * 0.74;
        const ea = (s < 0 ? S.earAL : S.earAR) ?? S.earA;
        const ca = Math.cos(s * 0.16 + ea), sa = Math.sin(s * 0.16 + ea);
        for (const [lx, ly] of [[-28, 8], [0, -88], [28, 8]]) {
          push(exx + lx * ca - ly * sa, eyy + lx * sa + ly * ca, 3.5, true, true);
        }
      });
    }
    if (L.hat === "tophat")
      push(hx, hy - rp - 84, 50, true, true);
  }
  if (L.tail) {
    const segs = S.tailSegs;
    const n = segs ? segs.length : 3;
    let px = bx + 24, py = hipY - 4;
    push(px, py, 21.5, false, true);
    for (let k = 0;k < n; k++) {
      const len = L.tailLens?.[k] ?? (k < 3 ? [54, 50, 44][k] : Math.max(16, 44 - 6 * (k - 2)));
      const a = segs ? segs[k] : 0.85 + S.tailA + k * 0.24 + S.tailA * 0.45 * k;
      px += Math.sin(a) * len;
      py += Math.cos(a) * len;
      push(px, py, ((k < 3 ? [34, 28, 20][k] : Math.max(12, 20 - 6 * (k - 2))) + 9) / 2, false, true);
    }
  }
  if (L.scarf) {
    const segs = S.scarfSegs;
    const n = segs ? segs.length : 4;
    let px = bx + 26, py = top + 34;
    push(px, py, 16, false, true);
    for (let k = 0;k < n; k++) {
      const a = segs ? segs[k] : 0.15;
      px += Math.sin(a) * 30;
      py += Math.cos(a) * 30;
      push(px, py, 16, false, true);
    }
  }
  if (L.wing) {
    for (const far of [true, false]) {
      const geom = wingChainGeom(L, S, bx, top, far);
      for (let k = 0;k < geom.pts.length; k++) {
        const rad = (k < geom.widths.length ? geom.widths[k] / 2 : geom.widths[geom.widths.length - 1] / 2) + 3.5;
        push(geom.pts[k][0], geom.pts[k][1], rad, false, true);
      }
    }
  }
  const arm = (side, aE) => {
    const sx = bx + side * 66, sy = top + 46;
    const [a, e] = aE, a1 = a * R2D, a2 = (a + e) * R2D;
    const ex = sx + side * Math.sin(a1) * 118, ey = sy + Math.cos(a1) * 118;
    const hxp = ex + side * Math.sin(a2) * 112, hyp = ey + Math.cos(a2) * 112;
    for (const p of quad([sx, sy], [ex, ey], [hxp, hyp], 8))
      push(p[0], p[1], DEFAULT_RIG_GEOMETRY.armWidth / 2, false, true);
    push(hxp, hyp, DEFAULT_RIG_GEOMETRY.handRy, false, true);
  };
  arm(-1, S.armL);
  arm(1, S.armR);
  const leg = (sx, side) => {
    const footPt = (fx, fy, cxoff = 10) => push(fx + side * cxoff, fy - 4, DEFAULT_RIG_GEOMETRY.footRx);
    if (sit && sitBody) {
      const sol = solveSitLegs(hipY, sitBody.thigh, sitBody.shin);
      const kx = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky = hipY + sol.kneeDy;
      const fx = sx + side * (34 + sitBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22), fy = hipY + sol.footDy;
      push(sx, hipY, 7.5);
      push(kx, ky, 7.5);
      push(fx, fy, 7.5);
      const k = sol.footTiltDeg / 62;
      if (k > 0)
        push(fx + side * (10 - 6 * k), fy - 4 + 10 * k, DEFAULT_RIG_GEOMETRY.footRx);
      else
        footPt(fx, fy);
      return;
    }
    if (S.legs === "kneel" && kneelBody) {
      const kd = S.kneelDepth ?? 1, ks = S.kneelSide ?? -1;
      if (side === ks) {
        const kx = sx - ks * 20 * kd, ky = hipY + (DEFAULT_RIG_GEOMETRY.feetY - hipY) * kd;
        const fx = kx - kneelBody.shin * 0.9 * kd, fy = ky - 4 * kd;
        push(sx, hipY, 7.5);
        push(kx, ky, 7.5);
        push(fx, fy, 7.5);
        push(fx - 6, fy, DEFAULT_RIG_GEOMETRY.footRx);
        return;
      }
      const sol = solveSitLegs(hipY, kneelBody.thigh, kneelBody.shin);
      const kx = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky = hipY + sol.kneeDy;
      const fx = sx + side * (34 + kneelBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22), fy = hipY + sol.footDy;
      push(sx, hipY, 7.5);
      push(kx, ky, 7.5);
      push(fx, fy, 7.5);
      const k = sol.footTiltDeg / 62;
      if (k > 0)
        push(fx + side * (10 - 6 * k), fy - 4 + 10 * k, DEFAULT_RIG_GEOMETRY.footRx);
      else
        footPt(fx, fy);
      return;
    }
    let kx, ky, fx, fy;
    if (S.legs === "walk" || S.legs === "run") {
      const ph = S.phase + (side > 0 ? Math.PI : 0);
      const lift = Math.max(0, -Math.cos(ph)) * (S.legs === "run" ? DEFAULT_RIG_GEOMETRY.runLift : DEFAULT_RIG_GEOMETRY.walkLift);
      if (S.strideU != null && S.strideU > 0) {
        const sweep = gaitSweep(-ph) * (S.strideU / 2);
        kx = sx + sweep * (22 / 34) + side * 6;
        ky = hipY + 200 - lift * 0.6;
        fx = sx + sweep + side * 8;
        fy = DEFAULT_RIG_GEOMETRY.feetY - lift;
      } else {
        const amp = S.legs === "run" ? DEFAULT_RIG_GEOMETRY.runAmp : DEFAULT_RIG_GEOMETRY.walkAmp, a = Math.sin(ph) * amp;
        kx = sx + a * 22 + side * 6;
        ky = hipY + 200 - lift * 0.6;
        fx = sx + a * 34 + side * 8;
        fy = DEFAULT_RIG_GEOMETRY.feetY - lift;
      }
    } else if (S.legs === "jump") {
      kx = sx + side * 40;
      ky = hipY + 170;
      fx = sx + side * 18;
      fy = 940;
    } else {
      kx = sx + side * 4;
      ky = hipY + 210;
      fx = sx + side * 10;
      fy = DEFAULT_RIG_GEOMETRY.feetY;
    }
    for (const p of quad([sx, hipY], [kx, ky], [fx, fy], 8))
      push(p[0], p[1], DEFAULT_RIG_GEOMETRY.legWidth / 2);
    footPt(fx, fy);
  };
  leg(bx - 42, -1);
  leg(bx + 42, 1);
  const BL = -DEFAULT_RIG_GEOMETRY.stage.ox + ANCHOR_INSET, BR = DEFAULT_RIG_GEOMETRY.stage.canvasW - DEFAULT_RIG_GEOMETRY.stage.ox - ANCHOR_INSET;
  const BT = -DEFAULT_RIG_GEOMETRY.stage.oy + ANCHOR_INSET, BB = DEFAULT_RIG_GEOMETRY.stage.canvasH - DEFAULT_RIG_GEOMETRY.stage.oy - ANCHOR_INSET;
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (const p of pts) {
    minx = Math.min(minx, p.x - p.r);
    maxx = Math.max(maxx, p.x + p.r);
    miny = Math.min(miny, p.y - p.r);
    maxy = Math.max(maxy, p.y + p.r);
  }
  let ax = 0, ay = 0;
  if (maxx - minx <= BR - BL) {
    if (minx < BL)
      ax = BL - minx;
    else if (maxx > BR)
      ax = BR - maxx;
  } else
    ax = (BL + BR) / 2 - (minx + maxx) / 2;
  if (maxy - miny <= BB - BT) {
    if (miny < BT)
      ay = BT - miny;
    else if (maxy > BB)
      ay = BB - maxy;
  } else
    ay = (BT + BB) / 2 - (miny + maxy) / 2;
  return { ax, ay };
}
function wingChainGeom(look, st, bx, top, far) {
  const segs = st.wingSegs;
  const n = segs ? segs.length : 2;
  const lens = [];
  for (let k = 0;k < n; k++)
    lens.push((look.wingLens?.[k] ?? (k === 0 ? 58 : Math.max(24, 58 - 12 * k))) * (far ? 0.88 : 1));
  const widths = [];
  for (let k = 0;k < n; k++)
    widths.push(Math.max(20, 46 - 12 * k) * (far ? 0.88 : 1));
  let px = bx + (far ? -38 : 46), py = top + (far ? 84 : 96);
  const pts = [[px, py]];
  for (let k = 0;k < n; k++) {
    const a0 = segs ? segs[k] : k === 0 ? 1.25 + (st.wingA || 0) : 1.25 + (st.wingA || 0) - 2;
    const a = far ? -a0 : a0;
    px += Math.sin(a) * lens[k];
    py += Math.cos(a) * lens[k];
    pts.push([px, py]);
  }
  return { pts, lens, widths };
}
function paintWingChain(g, geom, col, far) {
  const { pts, lens, widths } = geom;
  const n = lens.length;
  for (let k = 0;k < n; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
    g.save();
    g.translate((x0 + x1) / 2, (y0 + y1) / 2);
    g.rotate(Math.atan2(y1 - y0, x1 - x0));
    g.fillStyle = far ? shadeOf(col, 0.72) : col;
    g.strokeStyle = INK;
    g.lineWidth = far ? 6 : 7;
    g.beginPath();
    g.ellipse(0, 0, lens[k] / 2 + 7, widths[k] / 2, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
  }
  if (far)
    return;
  g.strokeStyle = shadeOf(col, 0.75);
  g.lineWidth = 4;
  for (let k = 0;k < n; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, ox = uy * -widths[k] * 0.18, oy = ux * widths[k] * 0.18;
    g.beginPath();
    g.moveTo(x0 + ux * 8 + ox, y0 + uy * 8 + oy);
    g.quadraticCurveTo((x0 + x1) / 2 + ox * 1.6, (y0 + y1) / 2 + oy * 1.6, x1 - ux * 8 + ox, y1 - uy * 8 + oy);
    g.stroke();
  }
  g.strokeStyle = shadeOf(col, 0.7);
  g.lineWidth = 3;
  for (let k = 1;k < n; k++) {
    const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const px = -dy / len, py = dx / len, hw = widths[k] * 0.42;
    g.beginPath();
    g.moveTo(x1 - px * hw, y1 - py * hw);
    g.lineTo(x1 + px * hw, y1 + py * hw);
    g.stroke();
  }
}
function drawToon(g, look = {}, st = {}) {
  return drawToonLayer(g, look, st, "full");
}
function drawToonLayer(g, look = {}, st = {}, layer) {
  const L = { body: "#E8734A", head: "#F7F7FA", hat: "none", neck: "none", pattern: "plain", extra: [], ...look };
  const S = { mood: "neutral", look: [0, 0], blink: 0, talk: 0, armL: [...REST_ARM], armR: [...REST_ARM], legs: "stand", phase: 0, lean: 0, bob: 0, squash: 0, ...st, headTilt: st.headTilt ?? 0, headTurn: st.headTurn ?? 0, camPitch: st.camPitch ?? 0, tailA: st.tailA ?? 0, earA: st.earA ?? 0, wingA: st.wingA ?? 0, browLift: st.browLift ?? 0, browTilt: st.browTilt ?? 0, bodyPitch: st.bodyPitch ?? 0, bodyPitchCounter: st.bodyPitchCounter ?? 1 };
  const W = resolveOutlineWidths(L.outline);
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  const anchor = solveCanvasAnchor(look, st);
  if (anchor.ax !== 0 || anchor.ay !== 0)
    g.translate(anchor.ax, anchor.ay);
  if (S.flip) {
    g.translate(DEFAULT_RIG_GEOMETRY.stage.w, 0);
    g.scale(-1, 1);
  }
  g.translate(DEFAULT_RIG_GEOMETRY.centreX, DEFAULT_RIG_GEOMETRY.feetY);
  g.rotate((S.lean || 0) * R2D);
  g.translate(-DEFAULT_RIG_GEOMETRY.centreX, -DEFAULT_RIG_GEOMETRY.feetY);
  const sit = S.legs === "sit", jump = S.legs === "jump";
  const sitS = S.sitDrop ?? DEFAULT_RIG_GEOMETRY.defaultSitDrop;
  const sitBody = sit ? solveSitBody(sitS, !!L.kid) : null;
  const kneelBody = S.legs === "kneel" ? solveKneelBody(!!L.kid) : null;
  const by = (sitBody ? sitBody.by : kneelBody ? kneelBody.by * (S.kneelDepth ?? 1) : L.kid ? DEFAULT_RIG_GEOMETRY.kidDrop : 0) + (S.bob || 0) + (jump ? -DEFAULT_RIG_GEOMETRY.jumpLift : 0);
  const bx = DEFAULT_RIG_GEOMETRY.centreX, top = DEFAULT_RIG_GEOMETRY.bodyTop + by, bot = DEFAULT_RIG_GEOMETRY.bodyBot + by * 0.98, bw = DEFAULT_RIG_GEOMETRY.bodyHalfW;
  const hipY = bot - (DEFAULT_RIG_GEOMETRY.bodyBot - DEFAULT_RIG_GEOMETRY.hipY);
  const hx = DEFAULT_RIG_GEOMETRY.centreX, hy = DEFAULT_RIG_GEOMETRY.headCentreY + by * 0.99, r = DEFAULT_RIG_GEOMETRY.headR, pivotY = DEFAULT_RIG_GEOMETRY.headPivotY + by * 0.99;
  const pitch = S.bodyPitch || 0;
  const pitched = pitch !== 0;
  const pitchBegin = () => {
    g.save();
    g.translate(bx, hipY);
    g.rotate(pitch * R2D);
    g.translate(-bx, -hipY);
  };
  const rotPt = (x, y) => {
    const c = Math.cos(pitch * R2D), s = Math.sin(pitch * R2D), dx = x - bx, dy = y - hipY;
    return [bx + dx * c - dy * s, hipY + dx * s + dy * c];
  };
  const SHead = pitched ? { ...S, headTilt: S.headTilt - pitch * S.bodyPitchCounter } : S;
  if (layer === "headonly") {
    if (pitched) {
      pitchBegin();
      drawHeadPart(g, L, SHead, hx, hy, r, pivotY);
      g.restore();
    } else
      drawHeadPart(g, L, S, hx, hy, r, pivotY);
    g.restore();
    return {};
  }
  if (pitched)
    pitchBegin();
  if (L.tail) {
    const segs = S.tailSegs;
    const n = segs ? segs.length : 3;
    const lens = [];
    for (let k = 0;k < n; k++)
      lens.push(L.tailLens?.[k] ?? (k < 3 ? [54, 50, 44][k] : Math.max(16, 44 - 6 * (k - 2))));
    let px = bx + 24, py = hipY - 4;
    const pts = [[px, py]];
    for (let k = 0;k < n; k++) {
      const a = segs ? segs[k] : 0.85 + S.tailA + k * 0.24 + S.tailA * 0.45 * k;
      px += Math.sin(a) * lens[k];
      py += Math.cos(a) * lens[k];
      pts.push([px, py]);
    }
    for (let pass = 0;pass < 2; pass++)
      for (let k = 0;k < n; k++) {
        const w = k < 3 ? [34, 28, 20][k] : Math.max(12, 20 - 6 * (k - 2));
        g.strokeStyle = pass === 0 ? INK : k === n - 1 ? "#F7F1E3" : L.tailCol || L.body;
        g.lineWidth = w + (pass === 0 ? 9 : 0);
        g.beginPath();
        g.moveTo(pts[k][0], pts[k][1]);
        g.lineTo(pts[k + 1][0], pts[k + 1][1]);
        g.stroke();
      }
  }
  if (L.scarf) {
    const segs = S.scarfSegs;
    const n = segs ? segs.length : 4;
    let px = bx + 26, py = top + 34;
    const pts = [[px, py]];
    for (let k = 0;k < n; k++) {
      const a = segs ? segs[k] : 0.15;
      px += Math.sin(a) * 30;
      py += Math.cos(a) * 30;
      pts.push([px, py]);
    }
    const col = L.scarfCol || L.neckCol || "#D8343F";
    for (let pass = 0;pass < 2; pass++)
      for (let k = 0;k < n; k++) {
        const w = Math.max(10, 24 - 4 * k);
        g.strokeStyle = pass === 0 ? INK : col;
        g.lineWidth = w + (pass === 0 ? 8 : 0);
        g.beginPath();
        g.moveTo(pts[k][0], pts[k][1]);
        g.lineTo(pts[k + 1][0], pts[k + 1][1]);
        g.stroke();
      }
  }
  if (pitched)
    g.restore();
  g.strokeStyle = INK;
  g.lineWidth = W.limb.leg;
  const paintShoe = (cx, cy, rot = 0) => {
    if (!L.shoeCol) {
      g.fillStyle = INK;
      g.beginPath();
      if (rot) {
        g.save();
        g.translate(cx, cy);
        g.rotate(rot);
        g.ellipse(0, 0, DEFAULT_RIG_GEOMETRY.footRx, DEFAULT_RIG_GEOMETRY.footRy, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else {
        g.ellipse(cx, cy, DEFAULT_RIG_GEOMETRY.footRx, DEFAULT_RIG_GEOMETRY.footRy, 0, 0, Math.PI * 2);
        g.fill();
      }
      return;
    }
    g.save();
    g.translate(cx, cy);
    if (rot)
      g.rotate(rot);
    g.beginPath();
    g.ellipse(0, 0, DEFAULT_RIG_GEOMETRY.footRx, DEFAULT_RIG_GEOMETRY.footRy, 0, 0, Math.PI * 2);
    g.fillStyle = L.shoeCol;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 4.5;
    g.stroke();
    g.restore();
  };
  const strokeLeg = (drawPath) => {
    if (L.trousers) {
      g.strokeStyle = INK;
      g.lineWidth = W.limb.leg + 8;
      drawPath();
      g.stroke();
      g.strokeStyle = L.trousersCol || "#282D38";
      g.lineWidth = W.limb.leg;
      drawPath();
      g.stroke();
      g.strokeStyle = INK;
    } else {
      drawPath();
      g.stroke();
    }
  };
  const leg = (sx, side) => {
    let kx, ky, fx, fy;
    if (sit && sitBody) {
      const sol = solveSitLegs(hipY, sitBody.thigh, sitBody.shin);
      const kx2 = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky2 = hipY + sol.kneeDy;
      fx = sx + side * (34 + sitBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22);
      fy = hipY + sol.footDy;
      strokeLeg(() => {
        g.beginPath();
        g.moveTo(sx, hipY);
        g.lineTo(kx2, ky2);
        g.lineTo(fx, fy);
      });
      const k = sol.footTiltDeg / 62;
      if (k > 0)
        paintShoe(fx + side * (10 - 6 * k), fy - 4 + 10 * k, side * sol.footTiltDeg * R2D);
      else
        paintShoe(fx + side * 10, fy - 4);
      return;
    } else if (S.legs === "kneel" && kneelBody) {
      const kd = S.kneelDepth ?? 1, ks = S.kneelSide ?? -1;
      if (side === ks) {
        const kx2 = sx - ks * 20 * kd, ky2 = hipY + (DEFAULT_RIG_GEOMETRY.feetY - hipY) * kd;
        fx = kx2 - kneelBody.shin * 0.9 * kd;
        fy = ky2 - 4 * kd;
        strokeLeg(() => {
          g.beginPath();
          g.moveTo(sx, hipY);
          g.lineTo(kx2, ky2);
          g.lineTo(fx, fy);
        });
        paintShoe(fx - 6, fy);
        return;
      }
      const sol = solveSitLegs(hipY, kneelBody.thigh, kneelBody.shin);
      const kx2 = sx + side * (30 + 6 * Math.cos(sol.thighDeg * R2D)), ky2 = hipY + sol.kneeDy;
      fx = sx + side * (34 + kneelBody.shin * Math.sin(sol.shinDeg * R2D) * 0.22);
      fy = hipY + sol.footDy;
      strokeLeg(() => {
        g.beginPath();
        g.moveTo(sx, hipY);
        g.lineTo(kx2, ky2);
        g.lineTo(fx, fy);
      });
      const k = sol.footTiltDeg / 62;
      if (k > 0)
        paintShoe(fx + side * (10 - 6 * k), fy - 4 + 10 * k, side * sol.footTiltDeg * R2D);
      else
        paintShoe(fx + side * 10, fy - 4);
      return;
    } else if (S.legs === "walk" || S.legs === "run") {
      const ph = S.phase + (side > 0 ? Math.PI : 0);
      const lift = Math.max(0, -Math.cos(ph)) * (S.legs === "run" ? DEFAULT_RIG_GEOMETRY.runLift : DEFAULT_RIG_GEOMETRY.walkLift);
      if (S.strideU != null && S.strideU > 0) {
        const sweep = gaitSweep(-ph) * (S.strideU / 2);
        kx = sx + sweep * (22 / 34) + side * 6;
        ky = hipY + 200 - lift * 0.6;
        fx = sx + sweep + side * 8;
        fy = DEFAULT_RIG_GEOMETRY.feetY - lift;
      } else {
        const amp = S.legs === "run" ? DEFAULT_RIG_GEOMETRY.runAmp : DEFAULT_RIG_GEOMETRY.walkAmp, a = Math.sin(ph) * amp;
        kx = sx + a * 22 + side * 6;
        ky = hipY + 200 - lift * 0.6;
        fx = sx + a * 34 + side * 8;
        fy = DEFAULT_RIG_GEOMETRY.feetY - lift;
      }
    } else if (jump) {
      kx = sx + side * 40;
      ky = hipY + 170;
      fx = sx + side * 18;
      fy = 940;
    } else {
      kx = sx + side * 4;
      ky = hipY + DEFAULT_RIG.proportions.thigh;
      fx = sx + side * 10;
      fy = DEFAULT_RIG_GEOMETRY.feetY;
    }
    strokeLeg(() => {
      g.beginPath();
      g.moveTo(sx, hipY);
      g.quadraticCurveTo(kx, ky, fx, fy);
    });
    paintShoe(fx + side * 10, fy - 4);
  };
  leg(bx + RIG_JOINTS.hipL.anchor.dx, -1);
  leg(bx + RIG_JOINTS.hipR.anchor.dx, 1);
  if (pitched)
    pitchBegin();
  if (L.wing)
    paintWingChain(g, wingChainGeom(L, S, bx, top, true), L.wingCol || L.body, true);
  const body = new Path2D;
  body.moveTo(bx - 58, top + 10);
  body.bezierCurveTo(bx - 80, top + 40, bx - bw - 6, bot - 120, bx - bw, bot - 50);
  body.bezierCurveTo(bx - bw + 4, bot + 6, bx + bw - 4, bot + 6, bx + bw, bot - 50);
  body.bezierCurveTo(bx + bw + 6, bot - 120, bx + 80, top + 40, bx + 58, top + 10);
  body.bezierCurveTo(bx + 30, top - 8, bx - 30, top - 8, bx - 58, top + 10);
  body.closePath();
  g.fillStyle = L.body;
  g.fill(body);
  g.save();
  g.clip(body);
  if (!L.workJacket)
    drawPattern(g, L, bx, top, bot, bw);
  g.fillStyle = L.shade || shadeOf(L.body, 0.8);
  g.globalAlpha = 0.85;
  g.beginPath();
  g.ellipse(bx + bw + 40, (top + bot) / 2 + 20, 70, 260, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.25;
  g.fillStyle = "#FFFFFF";
  g.beginPath();
  g.ellipse(bx - 50, top + 90, 16, 60, 0.2, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  if (L.workJacket) {
    drawPattern(g, L, bx, top, bot, bw);
    const jc = L.jacketCol || "#233654";
    g.fillStyle = shadeOf(jc, 0.72);
    g.globalAlpha = 0.72;
    g.beginPath();
    g.ellipse(bx + bw + 42, (top + bot) / 2 + 20, 66, 260, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
  g.restore();
  if (L.headContour) {
    const cubic = (p0, p1, p2, p3, n) => {
      const out = [];
      for (let i = 0;i < n; i++) {
        const u = i / n, v = 1 - u;
        out.push([v ** 3 * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u ** 3 * p3[0], v ** 3 * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u ** 3 * p3[1]]);
      }
      return out;
    };
    const beanPts = [
      ...cubic([bx - 58, top + 10], [bx - 80, top + 40], [bx - bw - 6, bot - 120], [bx - bw, bot - 50], 24),
      ...cubic([bx - bw, bot - 50], [bx - bw + 4, bot + 6], [bx + bw - 4, bot + 6], [bx + bw, bot - 50], 24),
      ...cubic([bx + bw, bot - 50], [bx + bw + 6, bot - 120], [bx + 80, top + 40], [bx + 58, top + 10], 24),
      ...cubic([bx + 58, top + 10], [bx + 30, top - 8], [bx - 30, top - 8], [bx - 58, top + 10], 24)
    ];
    g.fillStyle = INK;
    g.fill(inkRingPath(beanPts, bx, (top + bot) / 2, W.body), "evenodd");
  } else {
    g.strokeStyle = INK;
    g.lineWidth = W.body;
    g.stroke(body);
  }
  const drawWaistBand = (col, wTop, wBot) => {
    const shade = shadeOf(col, 0.78);
    const waist = new Path2D;
    waist.moveTo(bx - bw + 2, wTop);
    waist.lineTo(bx + bw - 2, wTop);
    waist.quadraticCurveTo(bx + bw + 4, (wTop + wBot) / 2, bx + bw - 4, wBot);
    waist.lineTo(bx - bw + 4, wBot);
    waist.quadraticCurveTo(bx - bw - 4, (wTop + wBot) / 2, bx - bw + 2, wTop);
    waist.closePath();
    g.fillStyle = col;
    g.fill(waist);
    g.save();
    g.clip(waist);
    g.fillStyle = shade;
    g.globalAlpha = 0.72;
    g.fillRect(bx + 18, wTop - 10, bw, wBot - wTop + 20);
    g.globalAlpha = 1;
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 7;
    g.stroke(waist);
  };
  if (L.shorts) {
    const shortCol = L.shortsCol || L.patCol || "#6E4B35";
    const wBot = sit || S.legs === "kneel" ? bot + 14 : bot + 10;
    drawWaistBand(shortCol, bot - 72, wBot);
    if (!sit && S.legs !== "kneel") {
      [-1, 1].forEach((s) => {
        const cx = bx + s * 42;
        const cy = wBot + 10;
        g.fillStyle = shortCol;
        g.strokeStyle = INK;
        g.lineWidth = 6.5;
        g.beginPath();
        g.roundRect(cx - 26, cy - 16, 52, 34, 10);
        g.fill();
        g.stroke();
      });
    }
  } else if (L.trousers) {
    drawWaistBand(L.trousersCol || "#282D38", bot - 62, sit || S.legs === "kneel" ? bot + 14 : bot + 10);
  } else if (L.dress) {
    const skCol = L.dressCol || L.body;
    const skShade = L.dressCol ? shadeOf(L.dressCol, 0.82) : L.shade || shadeOf(L.body, 0.8);
    const flareH = sit ? 54 : S.legs === "kneel" ? 68 : 106;
    const flareW = bw + (sit ? 18 : 26);
    const skTop = bot - 56;
    const skBot = bot + flareH;
    const skirt = new Path2D;
    skirt.moveTo(bx - bw + 8, skTop);
    skirt.lineTo(bx + bw - 8, skTop);
    skirt.quadraticCurveTo(bx + flareW, skTop + flareH * 0.65, bx + flareW - 6, skBot);
    skirt.quadraticCurveTo(bx, skBot + 16, bx - flareW + 6, skBot);
    skirt.quadraticCurveTo(bx - flareW, skTop + flareH * 0.65, bx - bw + 8, skTop);
    skirt.closePath();
    g.fillStyle = skCol;
    g.fill(skirt);
    g.save();
    g.clip(skirt);
    g.fillStyle = skShade;
    g.globalAlpha = 0.75;
    g.beginPath();
    g.ellipse(bx + flareW - 14, (skTop + skBot) / 2 + 10, 48, flareH + 40, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = W.body;
    g.stroke(skirt);
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(bx - bw + 12, skTop + 6);
    g.quadraticCurveTo(bx, skTop + 16, bx + bw - 12, skTop + 6);
    g.stroke();
  }
  drawNeckwear(g, L, bx, top);
  if (L.wing)
    paintWingChain(g, wingChainGeom(L, S, bx, top, false), L.wingCol || L.body, false);
  const hands = {};
  const arm = (side, [a, e], hold) => {
    const sx = bx + (side < 0 ? RIG_JOINTS.shoulderL.anchor.dx : RIG_JOINTS.shoulderR.anchor.dx), sy = top + 46;
    const u = DEFAULT_RIG.proportions.upperArm, lo = DEFAULT_RIG.proportions.foreArm;
    const a1 = a * R2D, a2 = (a + e) * R2D;
    const ex = sx + side * Math.sin(a1) * u, ey = sy + Math.cos(a1) * u;
    const hx = ex + side * Math.sin(a2) * lo, hy = ey + Math.cos(a2) * lo;
    g.strokeStyle = INK;
    g.lineWidth = W.limb.arm;
    g.beginPath();
    g.moveTo(sx, sy);
    g.quadraticCurveTo(ex, ey, hx, hy);
    g.stroke();
    if (hold) {
      g.save();
      hold(g, hx, hy, side * (a + e) * R2D, side);
      g.restore();
    }
    if (L.gloveCol) {
      g.fillStyle = L.gloveCol;
      g.strokeStyle = INK;
      g.lineWidth = 4.5;
      g.beginPath();
      g.ellipse(hx, hy, DEFAULT_RIG_GEOMETRY.handRx + 3, DEFAULT_RIG_GEOMETRY.handRy + 3, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    } else {
      g.fillStyle = INK;
      g.beginPath();
      g.ellipse(hx, hy, DEFAULT_RIG_GEOMETRY.handRx, DEFAULT_RIG_GEOMETRY.handRy, 0, 0, Math.PI * 2);
      g.fill();
    }
    hands[side < 0 ? "L" : "R"] = pitched ? rotPt(hx, hy) : [hx, hy];
  };
  arm(-1, S.armL, S.holdL);
  arm(1, S.armR, S.holdR);
  if (layer === "full")
    drawHeadPart(g, L, SHead, hx, hy, r, pivotY);
  if (pitched)
    g.restore();
  g.restore();
  return hands;
}
function drawHeadPart(g, L, S, hx, hy, r, pivotY) {
  const turn = S.headTurn || 0;
  const rp = r * (1 + 0.04 * (S.camPitch || 0));
  const fx = hx + turn * 30;
  const contour = L.headContour ? resolveHeadContour(L.headContour) : null;
  const W = resolveOutlineWidths(L.outline);
  const contourPts = contour ? headContourPoints(contour, hx, hy, rp) : null;
  const crownOff = contourPts ? Math.min(...contourPts.map((p) => p[1])) - (hy - rp * 0.97) : 0;
  g.save();
  g.translate(DEFAULT_RIG_GEOMETRY.centreX, pivotY);
  g.rotate((S.headTilt || 0) * R2D);
  g.translate(-DEFAULT_RIG_GEOMETRY.centreX, -pivotY);
  const sqF = squashStretchFactors(1 + (S.squash || 0));
  g.save();
  g.translate(hx, hy);
  g.scale(sqF.scaleX, sqF.scaleY);
  g.translate(-hx, -hy);
  if (L.ears === "fox") {
    [-1, 1].forEach((s) => {
      const exx = hx + s * rp * 0.52, eyy = hy - rp * 0.74;
      const ea = (s < 0 ? S.earAL : S.earAR) ?? S.earA;
      g.save();
      g.translate(exx, eyy);
      g.rotate(s * 0.16 + ea);
      g.fillStyle = L.body;
      g.strokeStyle = INK;
      g.lineWidth = W.appendage;
      g.beginPath();
      g.moveTo(-28, 8);
      g.lineTo(0, -88);
      g.lineTo(28, 8);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = "#F7F1E3";
      g.beginPath();
      g.moveTo(-14, 2);
      g.lineTo(0, -52);
      g.lineTo(14, 2);
      g.closePath();
      g.fill();
      g.restore();
    });
  }
  if (L.hair) {
    const segs = S.hairSegs;
    const n = segs ? segs.length : 6;
    const col = L.hairCol || "#6B4A3A";
    for (let pass = 0;pass < 2; pass++)
      for (let k = 0;k < n; k++) {
        const arcA = n > 1 ? -1 + 2 * k / (n - 1) : 0;
        const rx0 = hx + Math.sin(arcA) * rp * 0.98, ry0 = hy - Math.cos(arcA) * rp * 0.95;
        const a = segs ? segs[k] : 0;
        const tx = rx0 + Math.sin(a) * 74, ty = ry0 + Math.cos(a) * 74;
        const cx = rx0 + Math.sin(a) * 36 + Math.cos(arcA) * 7, cy = ry0 + Math.cos(a) * 36;
        g.strokeStyle = pass === 0 ? INK : col;
        g.lineWidth = pass === 0 ? 17 : 11;
        g.beginPath();
        g.moveTo(rx0, ry0);
        g.quadraticCurveTo(cx, cy, tx, ty);
        g.stroke();
      }
  }
  if (L.hat === "bun") {
    g.fillStyle = L.hatCol || "#6B4A3A";
    g.beginPath();
    g.arc(hx + 10 + turn * 18, hy - rp - 8 + crownOff, 46, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = LW;
    g.stroke();
  }
  if (L.hairStyle === "shoulder") {
    const col = L.hairCol || "#211B1A";
    const x0 = hx + turn * 10;
    g.fillStyle = col;
    g.strokeStyle = INK;
    g.lineWidth = 7;
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.moveTo(x0 + s * rp * 0.55, hy - rp * 0.55);
      g.quadraticCurveTo(x0 + s * (rp + 30), hy + rp * 0.35, x0 + s * (rp + 18), hy + rp * 1.48);
      g.quadraticCurveTo(x0 + s * (rp - 16), hy + rp * 1.56, x0 + s * rp * 0.45, hy + rp * 1.05);
      g.closePath();
      g.fill();
      g.stroke();
    });
  }
  const head = new Path2D;
  if (contourPts) {
    contourPts.forEach(([x, y], i) => {
      if (i)
        head.lineTo(x, y);
      else
        head.moveTo(x, y);
    });
    head.closePath();
  } else {
    head.ellipse(hx, hy, rp, rp * 0.97, 0, 0, Math.PI * 2);
  }
  g.fillStyle = L.head;
  g.fill(head);
  g.save();
  g.clip(head);
  g.fillStyle = shadeOf(L.head, 0.9);
  g.beginPath();
  g.arc(hx + 52 + turn * 30, hy + 44, rp, 0, Math.PI * 2);
  g.rect(hx - 400, hy - 400, 800, 800);
  g.fill("evenodd");
  g.restore();
  if (contourPts) {
    g.fillStyle = INK;
    g.fill(inkRingPath(contourPts, hx, hy, W.head), "evenodd");
  } else {
    g.strokeStyle = INK;
    g.lineWidth = W.head;
    g.stroke(head);
  }
  drawFace(g, L, S, fx, hy);
  drawHat(g, L, hx + turn * 18, hy + crownOff, rp);
  if (L.hairStyle && L.hairStyle !== "none") {
    const col = L.hairCol || "#1B1718";
    const hxC = hx + turn * 18;
    const crownY = hy - rp * 0.97 + crownOff;
    if (L.hairStyle === "crop") {
      g.fillStyle = col;
      g.strokeStyle = INK;
      g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 0.95, hy - rp * 0.14);
      g.quadraticCurveTo(hxC - rp * 0.88, crownY - 12, hxC + 10, crownY - 6);
      g.quadraticCurveTo(hxC + rp * 0.9, crownY - 8, hxC + rp * 0.95, hy - rp * 0.16);
      g.quadraticCurveTo(hxC + rp * 0.52, crownY + 26, hxC + 6, crownY + 20);
      g.quadraticCurveTo(hxC - rp * 0.48, crownY + 28, hxC - rp * 0.95, hy - rp * 0.14);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = shadeOf(col, 0.85);
      [-1, 1].forEach((s) => {
        g.beginPath();
        g.ellipse(hxC + s * rp * 0.88, hy - rp * 0.04, 10, 20, s * 0.15, 0, Math.PI * 2);
        g.fill();
      });
    } else if (L.hairStyle === "shoulder") {
      g.fillStyle = col;
      g.strokeStyle = INK;
      g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 1.02, hy + rp * 0.06);
      g.quadraticCurveTo(hxC - rp * 0.96, crownY - 22, hxC, crownY - 14);
      g.quadraticCurveTo(hxC + rp * 0.96, crownY - 22, hxC + rp * 1.02, hy + rp * 0.06);
      g.quadraticCurveTo(hxC + rp * 0.58, crownY + 26, hxC + 14, crownY + 34);
      g.lineTo(hxC + 4, crownY + 14);
      g.quadraticCurveTo(hxC - rp * 0.45, crownY + 32, hxC - rp * 1.02, hy + rp * 0.06);
      g.closePath();
      g.fill();
      g.stroke();
    } else if (L.hairStyle === "tiedBack") {
      g.fillStyle = col;
      g.strokeStyle = INK;
      g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 1, hy - rp * 0.04);
      g.quadraticCurveTo(hxC - rp * 0.94, crownY - 20, hxC, crownY - 12);
      g.quadraticCurveTo(hxC + rp * 0.94, crownY - 20, hxC + rp * 1, hy - rp * 0.04);
      g.quadraticCurveTo(hxC + rp * 0.56, crownY + 22, hxC + 8, crownY + 26);
      g.lineTo(hxC - 2, crownY + 10);
      g.quadraticCurveTo(hxC - rp * 0.52, crownY + 26, hxC - rp * 1, hy - rp * 0.04);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = L.band || shadeOf(L.body, 0.85);
      g.strokeStyle = INK;
      g.lineWidth = 4.5;
      g.beginPath();
      g.roundRect(hxC - 16, crownY - 18, 52, 14, 7);
      g.fill();
      g.stroke();
    } else if (L.hairStyle === "messy") {
      g.fillStyle = col;
      g.strokeStyle = INK;
      g.lineWidth = W.head;
      g.beginPath();
      g.moveTo(hxC - rp * 0.98, hy - rp * 0.14);
      g.quadraticCurveTo(hxC - rp * 0.92, crownY - 14, hxC - rp * 0.45, crownY - 12);
      g.lineTo(hxC - rp * 0.34, crownY - 36);
      g.lineTo(hxC - rp * 0.08, crownY - 18);
      g.lineTo(hxC + rp * 0.1, crownY - 40);
      g.lineTo(hxC + rp * 0.32, crownY - 16);
      g.lineTo(hxC + rp * 0.56, crownY - 30);
      g.quadraticCurveTo(hxC + rp * 0.9, crownY - 10, hxC + rp * 0.98, hy - rp * 0.16);
      g.quadraticCurveTo(hxC + rp * 0.62, crownY + 28, hxC + rp * 0.34, crownY + 34);
      g.lineTo(hxC + rp * 0.22, crownY + 14);
      g.lineTo(hxC + rp * 0.02, crownY + 38);
      g.lineTo(hxC - rp * 0.16, crownY + 16);
      g.lineTo(hxC - rp * 0.44, crownY + 34);
      g.quadraticCurveTo(hxC - rp * 0.72, crownY + 26, hxC - rp * 0.98, hy - rp * 0.14);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }
  if (L.hairClipCol) {
    const clipX = hx + turn * 18;
    g.save();
    g.translate(clipX + rp * 0.62, hy - rp * 0.6);
    g.rotate(0.45);
    g.fillStyle = L.hairClipCol;
    g.strokeStyle = INK;
    g.lineWidth = 4.5;
    g.beginPath();
    g.roundRect(-20, -8, 40, 16, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#F5D076";
    g.beginPath();
    g.arc(10, 0, 3.2, 0, 7);
    g.fill();
    g.restore();
  }
  g.restore();
  g.restore();
}
function drawPattern(g, L, bx, top, bot, bw) {
  const pc = L.patCol || shadeOf(L.body, 0.7);
  if (L.pattern === "check") {
    g.strokeStyle = pc;
    g.globalAlpha = 0.55;
    g.lineWidth = 6;
    for (let x = bx - 120;x < bx + 120; x += 34) {
      g.beginPath();
      g.moveTo(x, top - 20);
      g.lineTo(x, bot + 20);
      g.stroke();
    }
    for (let y = top;y < bot + 20; y += 34) {
      g.beginPath();
      g.moveTo(bx - 130, y);
      g.lineTo(bx + 130, y);
      g.stroke();
    }
    g.lineWidth = 2;
    g.globalAlpha = 0.5;
    g.strokeStyle = L.patCol2 || "#B5372E";
    for (let x = bx - 103;x < bx + 120; x += 68) {
      g.beginPath();
      g.moveTo(x, top - 20);
      g.lineTo(x, bot + 20);
      g.stroke();
    }
    g.globalAlpha = 1;
  } else if (L.pattern === "stripes") {
    g.fillStyle = pc;
    for (let x = bx - 130;x < bx + 130; x += 36)
      g.fillRect(x, top - 20, 14, bot - top + 40);
  } else if (L.pattern === "overalls") {
    g.fillStyle = L.patCol || "#3E5FA8";
    g.beginPath();
    g.roundRect(bx - 62, top + 110, 124, 110, 14);
    g.fill();
    g.fillRect(bx - 130, top + 190, 260, 200);
    g.strokeStyle = shadeOf(g.fillStyle, 0.75);
    g.lineWidth = 4;
    g.setLineDash([8, 7]);
    g.strokeRect(bx - 48, top + 124, 96, 80);
    g.setLineDash([]);
    g.fillStyle = L.patCol || "#3E5FA8";
    g.fillRect(bx - 58, top, 16, 120);
    g.fillRect(bx + 42, top, 16, 120);
    g.fillStyle = "#F1C24B";
    [[-50, 118], [50, 118]].forEach(([dx, dy]) => {
      g.beginPath();
      g.arc(bx + dx, top + dy, 8, 0, 7);
      g.fill();
    });
  } else if (L.pattern === "vest") {
    g.fillStyle = L.patCol || "#3B3346";
    g.beginPath();
    g.moveTo(bx - 140, top - 10);
    g.lineTo(bx - 8, top + 120);
    g.lineTo(bx - 8, bot + 20);
    g.lineTo(bx - 140, bot + 20);
    g.fill();
    g.beginPath();
    g.moveTo(bx + 140, top - 10);
    g.lineTo(bx + 8, top + 120);
    g.lineTo(bx + 8, bot + 20);
    g.lineTo(bx + 140, bot + 20);
    g.fill();
    g.fillStyle = "#E9C46A";
    [150, 195, 240].forEach((dy) => {
      g.beginPath();
      g.arc(bx + 26, top + dy, 6, 0, 7);
      g.fill();
    });
  } else if (L.pattern === "stamps" || L.stamps) {
    const n = L.stamps ?? 6;
    const spots = [[-50, 70, -0.2], [30, 60, 0.15], [-10, 140, 0.05], [50, 150, -0.12], [-60, 180, 0.18], [10, 215, -0.1], [-30, 100, 0.3], [60, 105, 0.08], [20, 175, 0.25], [-45, 240, -0.05]];
    spots.slice(0, n).forEach(([dx, dy, r], i) => {
      g.save();
      g.translate(bx + dx, top + dy);
      g.rotate(r);
      const cols = ["#D8343F", "#3C6FB6", "#2E8A5A", "#E2B33C", "#8C6FC9"];
      g.fillStyle = "#FFFDF4";
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.beginPath();
      g.rect(-22, -27, 44, 54);
      g.fill();
      g.stroke();
      g.fillStyle = cols[i % 5];
      g.fillRect(-15, -20, 30, 32);
      g.fillStyle = "#FFFDF4";
      g.font = "900 13px Inter";
      g.textAlign = "center";
      g.fillText(i % 2 ? "5¢" : "2¢", 0, 22);
      g.beginPath();
      g.arc(0, -6, 8, 0, 7);
      g.fill();
      g.restore();
    });
  } else if (L.pattern === "apron") {
    g.fillStyle = L.patCol || "#F4EFE4";
    g.beginPath();
    g.roundRect(bx - 70, top + 90, 140, bot - top, 18);
    g.fill();
    g.strokeStyle = shadeOf(L.patCol || "#F4EFE4", 0.8);
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(bx - 40, top + 190, 80, 60, 8);
    g.stroke();
  }
  if (L.workJacket) {
    const jc = L.jacketCol || "#253954";
    const sc = L.stripeCol || "#F0D54A";
    g.fillStyle = jc;
    g.beginPath();
    g.moveTo(bx - 140, top - 10);
    g.lineTo(bx - 18, top + 20);
    g.lineTo(bx - 12, top + 92);
    g.lineTo(bx - 12, bot + 20);
    g.lineTo(bx - 140, bot + 20);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(bx + 140, top - 10);
    g.lineTo(bx + 18, top + 20);
    g.lineTo(bx + 12, top + 92);
    g.lineTo(bx + 12, bot + 20);
    g.lineTo(bx + 140, bot + 20);
    g.closePath();
    g.fill();
    g.fillStyle = shadeOf(jc, 1.15);
    g.strokeStyle = INK;
    g.lineWidth = 3.5;
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.moveTo(bx + s * 20, top + 12);
      g.lineTo(bx + s * 46, top + 26);
      g.lineTo(bx + s * 14, top + 86);
      g.closePath();
      g.fill();
      g.stroke();
    });
    g.fillStyle = sc;
    g.fillRect(bx - 140, top + 148, 128, 22);
    g.fillRect(bx + 12, top + 148, 128, 22);
    g.fillStyle = "rgba(255,255,235,0.45)";
    g.fillRect(bx - 140, top + 151, 128, 5);
    g.fillRect(bx + 12, top + 151, 128, 5);
    g.strokeStyle = shadeOf(jc, 0.7);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(bx - 12, top + 20);
    g.lineTo(bx - 12, bot);
    g.moveTo(bx + 12, top + 20);
    g.lineTo(bx + 12, bot);
    g.stroke();
    g.fillStyle = "#E8DFC8";
    g.strokeStyle = INK;
    g.lineWidth = 2.5;
    g.fillRect(bx + 24, top + 106, 36, 10);
    g.strokeRect(bx + 24, top + 106, 36, 10);
  }
}
function drawNeckwear(g, L, bx, top) {
  const c = L.neckCol || "#D8343F";
  g.strokeStyle = INK;
  g.lineWidth = 6;
  if (L.neck === "bowtie") {
    const y = top + 24, bt = new Path2D;
    bt.moveTo(bx, y);
    bt.bezierCurveTo(bx - 30, y - 30, bx - 64, y - 26, bx - 62, y);
    bt.bezierCurveTo(bx - 64, y + 26, bx - 30, y + 30, bx, y);
    bt.bezierCurveTo(bx + 30, y - 30, bx + 64, y - 26, bx + 62, y);
    bt.bezierCurveTo(bx + 64, y + 26, bx + 30, y + 30, bx, y);
    g.fillStyle = c;
    g.fill(bt);
    if (L.dots) {
      g.save();
      g.clip(bt);
      g.fillStyle = "#FFFFFF";
      for (let i = -3;i <= 3; i++)
        for (let j = -1;j <= 1; j++) {
          g.beginPath();
          g.arc(bx + i * 18 + (j & 1) * 9, y + j * 15, 4.5, 0, 7);
          g.fill();
        }
      g.restore();
    }
    g.stroke(bt);
    g.fillStyle = shadeOf(c, 0.75);
    g.beginPath();
    g.roundRect(bx - 13, y - 13, 26, 26, 6);
    g.fill();
    g.stroke();
  } else if (L.neck === "tie") {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(bx - 14, top + 10);
    g.lineTo(bx + 14, top + 10);
    g.lineTo(bx + 20, top + 140);
    g.lineTo(bx, top + 170);
    g.lineTo(bx - 20, top + 140);
    g.closePath();
    g.fill();
    g.stroke();
  } else if (L.neck === "scarf") {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(bx + 20, top + 20);
    g.lineTo(bx + 58, top + 130);
    g.lineTo(bx + 24, top + 138);
    g.lineTo(bx + 6, top + 26);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(bx - 70, top + 4);
    g.quadraticCurveTo(bx, top + 44, bx + 70, top + 4);
    g.lineTo(bx + 66, top + 34);
    g.quadraticCurveTo(bx, top + 76, bx - 66, top + 34);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = shadeOf(c, 0.75);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(bx - 50, top + 26);
    g.quadraticCurveTo(bx, top + 56, bx + 50, top + 26);
    g.stroke();
  } else if (L.neck === "collar") {
    g.fillStyle = "#FFFFFF";
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.moveTo(bx, top + 18);
      g.lineTo(bx + s * 56, top + 2);
      g.lineTo(bx + s * 40, top + 46);
      g.closePath();
      g.fill();
      g.stroke();
    });
  }
}
var FACE_TABLE = {
  neutral: { brow: [4, 0], eye: "pupil", mouth: "neutralCurve" },
  smug: { brow: [-8, 10], browSide: { right: [16, -4] }, browNote: "asymmetric in the renderer: one brow lifts to 16/−4", eye: "pupil", lid: 0, mouth: "smirk" },
  happy: { brow: [8, 0], eye: "arc", mouth: "smile" },
  laugh: { brow: [10, 0], eye: "arc", mouth: "laugh", blush: true },
  shock: { brow: [24, 0], eye: "wide", pupilR: 7, mouth: "shockOpen" },
  worried: { brow: [10, -16], eye: "pupil", glint: true, mouth: "worriedWaver", forceSweat: true },
  angry: { brow: [-10, 22], eye: "pupil", mouth: "angryFrown" },
  sad: { brow: [8, -18], eye: "pupil", glint: true, mouth: "sadFrown", forceTears: true },
  sly: { brow: [-6, 12], browSide: { right: [16, -4] }, browNote: "asymmetric in the renderer: one brow lifts to 16/−4", eye: "pupil", lid: 0, mouth: "smirk" },
  proud: { brow: [6, 4], eye: "pupil", lid: 0, mouth: "smile", blush: true },
  tired: { brow: [-2, 0], eye: "pupil", lid: 6, mouth: "flat" },
  dizzy: { brow: [14, 0], browNote: "the spiral eyes are the read — the brow barely registers", eye: "spiral", mouth: "flat" },
  determined: { brow: [-4, 16], eye: "pupil", lid: 0, mouth: "determinedLine" },
  embarrassed: { brow: [12, -10], eye: "pupil", mouth: "embarrassedWaver", blush: true },
  awe: { brow: [26, 0], eye: "wide", pupilR: 9, sparkle: true, mouth: "aweOpen" },
  suspicious: { brow: [-2, 6], browSide: { left: [18, -6] }, browNote: "asymmetric in the renderer: one brow lifts to 18/−6, and one eye is drawn as a slit", eye: "pupil", slitLeft: true, mouth: "suspiciousSlope" },
  relieved: { brow: [14, -4], eye: "arc", mouth: "relievedSmile" },
  puzzled: { brow: [6, 4], browSide: { left: [16, -2], right: [-2, 8] }, browNote: "fully asymmetric in the renderer: brows at 16/−2 and −2/8 per side", eye: "pupil", mouth: "puzzledSlope" },
  deadpan: { brow: [2, 0], browNote: "near-flat by design — emphasis reads through the accent, not the brow", eye: "pupil", lid: 8, pupilScaleY: 0.8, mouth: "flat" }
};
function paintEyeArc(g, x, y) {
  g.lineWidth = 10;
  g.beginPath();
  g.arc(x, y + 10, 20, Math.PI * 1.15, Math.PI * 1.85);
  g.stroke();
}
function paintEyeSpiral(g, x, y, side) {
  g.lineWidth = 6;
  g.beginPath();
  for (let a = 0;a < 12; a += 0.3) {
    const rr = a * 1.6;
    g.lineTo(x + Math.cos(a * side) * rr, y + Math.sin(a * side) * rr);
  }
  g.stroke();
}
function paintEyeWide(g, x, y, lx, ly, row, L) {
  g.fillStyle = "#FFFFFF";
  g.lineWidth = 6;
  g.beginPath();
  g.ellipse(x, y, 26, 30, 0, 0, 7);
  g.fill();
  g.stroke();
  if (L?.eyeCol) {
    g.fillStyle = L.eyeCol;
    g.beginPath();
    g.arc(x + lx * 8, y + ly * 8, (row.pupilR ?? 7) + 2, 0, 7);
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x + lx * 8, y + ly * 8, Math.max(4, (row.pupilR ?? 7) - 2), 0, 7);
    g.fill();
  } else {
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x + lx * 8, y + ly * 8, row.pupilR ?? 7, 0, 7);
    g.fill();
  }
  if (row.sparkle) {
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.arc(x + lx * 8 - 3, y + ly * 8 - 3, 3, 0, 7);
    g.fill();
  }
}
function paintEyeClosed(g, x, y) {
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(x - 14, y + 4);
  g.quadraticCurveTo(x, y + 10, x + 14, y + 4);
  g.stroke();
}
function paintEyePupil(g, x, y, S, side, L, row) {
  const [lx, ly] = S.look;
  const bl = S.blink || 0;
  const px = x + lx * 9, py = y + ly * 8;
  const ry = 17 * (1 - bl * 0.6) * (row.slitLeft && side < 0 ? 0.55 : 1) * (row.pupilScaleY ?? 1);
  if (L.eyeStyle === "large" || L.eyeStyle === "expressive") {
    const large = L.eyeStyle === "large";
    const ew = large ? 22 : 19;
    const eh = (large ? 25 : 21) * (1 - bl * 0.65) * (row.slitLeft && side < 0 ? 0.55 : 1);
    g.fillStyle = "#FFFFFF";
    g.strokeStyle = INK;
    g.lineWidth = 4.5;
    g.beginPath();
    g.ellipse(x, y, ew, eh, 0, 0, 7);
    g.fill();
    g.stroke();
    const ir = large ? 14 : 12;
    const irY = Math.min(eh - 2, ir * (1 - bl * 0.55));
    g.fillStyle = L.eyeCol || "#4B2E1E";
    g.beginPath();
    g.ellipse(px, py, ir, irY, 0, 0, 7);
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(px, py, ir * 0.56, irY * 0.58, 0, 0, 7);
    g.fill();
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.arc(px - 4, py - 4, large ? 4.2 : 3.2, 0, 7);
    g.fill();
  } else if (L.eyeCol) {
    g.fillStyle = L.eyeCol;
    g.beginPath();
    g.ellipse(px, py, 14, ry, 0, 0, 7);
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(px, py, 8, ry * 0.62, 0, 0, 7);
    g.fill();
  } else {
    g.beginPath();
    g.ellipse(px, py, 13, ry, 0, 0, 7);
    g.fill();
  }
  if (row.lid !== undefined) {
    const lid = row.lid;
    g.fillStyle = L.head;
    g.fillRect(x - 24, y - 28, 48, 26 + lid);
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(x - 20, y - 2 + lid);
    g.lineTo(x + 20, y - 2 + lid);
    g.stroke();
  }
  if (row.glint) {
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.arc(px - 3, py - 5, 3.5, 0, 7);
    g.fill();
  }
}
function eye(g, x, y, S, side, L, row) {
  const [lx, ly] = S.look;
  const bl = S.blink || 0;
  g.fillStyle = INK;
  g.strokeStyle = INK;
  if (row.eye === "arc") {
    paintEyeArc(g, x, y);
    return;
  }
  if (row.eye === "spiral") {
    paintEyeSpiral(g, x, y, side);
    return;
  }
  if (row.eye === "wide") {
    paintEyeWide(g, x, y, lx, ly, row, L.eyeCol || L.eyeStyle ? L : undefined);
    return;
  }
  if (bl > 0.6) {
    paintEyeClosed(g, x, y);
    return;
  }
  paintEyePupil(g, x, y, S, side, L, row);
}
function paintOpenMouth(g, fx, my, w, h, tongue = true) {
  g.beginPath();
  g.ellipse(fx, my + h * 0.3, w, Math.max(4, h), 0, 0, 7);
  g.fillStyle = "#3A1A2A";
  g.fill();
  g.stroke();
  if (tongue && h > 12) {
    g.save();
    g.clip();
    g.fillStyle = "#E2697A";
    g.beginPath();
    g.ellipse(fx, my + h * 1.1, w * 0.7, h * 0.6, 0, 0, 7);
    g.fill();
    g.restore();
  }
}
function paintMouth(g, kind, fx, my, t) {
  switch (kind) {
    case "shockOpen":
      paintOpenMouth(g, fx, my, 16, 20 + t * 6);
      return;
    case "laugh": {
      g.beginPath();
      g.moveTo(fx - 40, my - 6);
      g.quadraticCurveTo(fx, my - 2, fx + 40, my - 6);
      g.quadraticCurveTo(fx + 34, my + 52, fx, my + 52);
      g.quadraticCurveTo(fx - 34, my + 52, fx - 40, my - 6);
      g.closePath();
      g.fillStyle = "#3A1A2A";
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = "#E2697A";
      g.beginPath();
      g.ellipse(fx, my + 50, 24, 18, 0, 0, 7);
      g.fill();
      g.fillStyle = "#FFFFFF";
      g.fillRect(fx - 40, my - 10, 80, 12);
      g.restore();
      g.stroke();
      return;
    }
    case "smile": {
      g.beginPath();
      g.moveTo(fx - 28, my);
      g.quadraticCurveTo(fx, my + 26, fx + 28, my);
      g.stroke();
      return;
    }
    case "smirk": {
      g.beginPath();
      g.moveTo(fx - 22, my + 6);
      g.quadraticCurveTo(fx + 4, my + 16, fx + 24, my - 4);
      g.stroke();
      return;
    }
    case "worriedWaver": {
      g.beginPath();
      g.moveTo(fx - 26, my + 8);
      g.bezierCurveTo(fx - 12, my - 4, fx + 8, my + 14, fx + 26, my + 2);
      g.stroke();
      return;
    }
    case "angryFrown": {
      g.beginPath();
      g.moveTo(fx - 30, my + 12);
      g.quadraticCurveTo(fx, my - 8, fx + 30, my + 12);
      g.stroke();
      g.lineWidth = 5;
      g.fillStyle = "#FFFFFF";
      g.beginPath();
      g.roundRect(fx - 24, my - 2, 48, 14, 6);
      g.fill();
      g.stroke();
      return;
    }
    case "sadFrown": {
      g.beginPath();
      g.moveTo(fx - 24, my + 12);
      g.quadraticCurveTo(fx, my - 4, fx + 24, my + 12);
      g.stroke();
      return;
    }
    case "flat": {
      g.beginPath();
      g.moveTo(fx - 18, my + 6);
      g.lineTo(fx + 18, my + 6);
      g.stroke();
      return;
    }
    case "determinedLine": {
      g.beginPath();
      g.moveTo(fx - 24, my + 5);
      g.lineTo(fx + 24, my + 1);
      g.stroke();
      return;
    }
    case "embarrassedWaver": {
      g.beginPath();
      g.moveTo(fx - 17, my + 4);
      g.quadraticCurveTo(fx - 8, my - 2, fx, my + 4);
      g.quadraticCurveTo(fx + 8, my + 10, fx + 17, my + 4);
      g.stroke();
      return;
    }
    case "aweOpen":
      paintOpenMouth(g, fx, my, 11, 13, false);
      return;
    case "suspiciousSlope": {
      g.beginPath();
      g.moveTo(fx - 22, my);
      g.quadraticCurveTo(fx, my + 2, fx + 24, my + 9);
      g.stroke();
      return;
    }
    case "puzzledSlope": {
      g.beginPath();
      g.moveTo(fx - 16, my + 5);
      g.quadraticCurveTo(fx, my + 1, fx + 16, my - 1);
      g.stroke();
      return;
    }
    case "relievedSmile": {
      g.beginPath();
      g.moveTo(fx - 20, my);
      g.quadraticCurveTo(fx, my + 18, fx + 20, my);
      g.stroke();
      g.fillStyle = "#3A1A2A";
      g.beginPath();
      g.ellipse(fx, my + 16, 5, 3, 0, 0, 7);
      g.fill();
      return;
    }
    case "neutralCurve": {
      g.beginPath();
      g.moveTo(fx - 20, my + 2);
      g.quadraticCurveTo(fx, my + 14, fx + 20, my + 2);
      g.stroke();
      return;
    }
  }
}
function drawFace(g, L, S, fx, hy) {
  const m = S.mood, ex = 46 * (1 - 0.18 * Math.abs(S.headTurn || 0)), ey = hy + 4 + (S.camPitch || 0) * 8;
  const row = FACE_TABLE[m] ?? FACE_TABLE.neutral;
  g.strokeStyle = INK;
  g.lineWidth = 12;
  [-1, 1].forEach((s) => {
    const sideRow = s < 0 ? row.browSide?.left : row.browSide?.right;
    let lift = sideRow ? sideRow[0] : row.brow[0], tilt = sideRow ? sideRow[1] : row.brow[1] * s;
    lift += S.browLift;
    tilt += S.browTilt * s;
    const y = ey - 44 - lift;
    g.beginPath();
    g.moveTo(fx + s * (ex - 26), y + tilt * 0.5);
    g.quadraticCurveTo(fx + s * ex, y - 7, fx + s * (ex + 26), y - tilt * 0.5);
    g.stroke();
  });
  eye(g, fx - ex, ey, S, -1, L, row);
  eye(g, fx + ex, ey, S, 1, L, row);
  if (L.softTired && (S.mood === "tired" || S.mood === "sad" || S.mood === "worried")) {
    g.strokeStyle = "rgba(145,105,88,0.28)";
    g.lineWidth = 2.6;
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.arc(fx + s * ex, ey + 14, 16, 0.35, Math.PI - 0.35);
      g.stroke();
    });
  }
  if (L.extra.includes("glasses")) {
    g.strokeStyle = INK;
    g.lineWidth = 5;
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.arc(fx + s * ex, ey, 30, 0, 7);
      g.stroke();
    });
    g.beginPath();
    g.moveTo(fx - 16, ey - 4);
    g.lineTo(fx + 16, ey - 4);
    g.stroke();
  }
  if (L.extra.includes("monocle")) {
    g.strokeStyle = "#C9A13B";
    g.lineWidth = 5;
    g.beginPath();
    g.arc(fx + ex, ey, 30, 0, 7);
    g.stroke();
    g.beginPath();
    g.moveTo(fx + ex + 22, ey + 22);
    g.quadraticCurveTo(fx + ex + 40, ey + 90, fx + ex + 10, ey + 140);
    g.stroke();
  }
  if (L.extra.includes("blush") || row.blush) {
    g.fillStyle = "rgba(240,120,130,0.35)";
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.ellipse(fx + s * 78, ey + 40, 22, 12, 0, 0, 7);
      g.fill();
    });
  }
  if (L.extra.includes("freckles")) {
    g.fillStyle = "#C98A64";
    [-1, 1].forEach((s) => [[0, 0], [12, 8], [-10, 10]].forEach(([dx, dy]) => {
      g.beginPath();
      g.arc(fx + s * (74 + dx), ey + 36 + dy, 3.5, 0, 7);
      g.fill();
    }));
  }
  if (L.stubble) {
    g.fillStyle = "rgba(34, 30, 42, 0.34)";
    [
      [-58, 72],
      [-44, 86],
      [-28, 96],
      [-12, 102],
      [12, 102],
      [28, 96],
      [44, 86],
      [58, 72],
      [-48, 66],
      [-32, 78],
      [-18, 88],
      [0, 94],
      [18, 88],
      [32, 78],
      [48, 66],
      [-36, 94],
      [0, 104],
      [36, 94]
    ].forEach(([dx, dy]) => {
      g.beginPath();
      g.arc(fx + dx, ey + dy, 2.1, 0, 7);
      g.fill();
    });
  }
  const my = ey + 62, t = S.talk || 0;
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.lineWidth = 8;
  if (row.mouth === "shockOpen")
    paintMouth(g, row.mouth, fx, my, t);
  else if (row.mouth === "laugh")
    paintMouth(g, row.mouth, fx, my, t);
  else if (t > 0.05)
    paintOpenMouth(g, fx, my, 14 + t * 10, 6 + t * 18);
  else
    paintMouth(g, row.mouth, fx, my, t);
  if (L.extra.includes("mustache")) {
    g.fillStyle = L.mustacheCol || "#3A2A22";
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(fx, my - 18);
    g.bezierCurveTo(fx - 20, my - 32, fx - 60, my - 22, fx - 64, my - 2);
    g.bezierCurveTo(fx - 44, my - 8, fx - 20, my - 4, fx, my - 10);
    g.bezierCurveTo(fx + 20, my - 4, fx + 44, my - 8, fx + 64, my - 2);
    g.bezierCurveTo(fx + 60, my - 22, fx + 20, my - 32, fx, my - 18);
    g.fill();
    g.stroke();
  }
  if (L.extra.includes("pencil")) {
    g.save();
    g.translate(fx + 132, hy - 50);
    g.rotate(-0.5);
    g.fillStyle = "#F2C230";
    g.fillRect(-8, -60, 16, 120);
    g.fillStyle = "#E58A9A";
    g.fillRect(-8, -70, 16, 14);
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.strokeRect(-8, -70, 16, 130);
    g.restore();
  }
  if (S.sweat || row.forceSweat) {
    const k = S.sweat ?? 1;
    g.globalAlpha = Math.min(1, k);
    g.fillStyle = "#8FD3F4";
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    const sx = fx + 104, sy = hy - 70;
    g.moveTo(sx, sy - 26);
    g.quadraticCurveTo(sx + 18, sy, sx, sy + 12);
    g.quadraticCurveTo(sx - 18, sy, sx, sy - 26);
    g.fill();
    g.stroke();
    g.globalAlpha = 1;
  }
  if (typeof S.tears === "number" && S.tears > 0 && S.tears < 1) {
    const tearLevel = S.tears;
    g.save();
    [-1, 1].forEach((s) => {
      const rimA = Math.min(0.72, tearLevel * 1.4);
      g.fillStyle = `rgba(143, 211, 244, ${rimA.toFixed(3)})`;
      g.beginPath();
      g.ellipse(fx + s * ex, ey + 20, 14, 3 + Math.min(1, tearLevel * 2) * 3, 0, 0, Math.PI);
      g.fill();
      if (tearLevel > 0.22) {
        const dropP = Math.min(1, (tearLevel - 0.22) / 0.78);
        const dropY = ey + 26 + dropP * 26;
        const dropR = 3.5 + dropP * 4;
        g.globalAlpha = Math.min(0.92, dropP * 1.25);
        g.fillStyle = "#8FD3F4";
        g.beginPath();
        g.ellipse(fx + s * (ex + 7), dropY, dropR, dropR * 1.85, 0, 0, 7);
        g.fill();
      }
    });
    g.restore();
  } else if (S.tears !== 0 && S.tears !== false && (S.tears || row.forceTears)) {
    g.fillStyle = "#8FD3F4";
    [-1, 1].forEach((s) => {
      g.beginPath();
      g.ellipse(fx + s * (ex + 6), ey + 40, 7, 14, 0, 0, 7);
      g.fill();
    });
  }
}
function drawHat(g, L, hx, hy, r) {
  const c = L.hatCol || "#7A5236", top = hy - r * 0.97;
  g.strokeStyle = INK;
  g.lineWidth = LW;
  g.fillStyle = c;
  const band = (y, w, col) => {
    g.fillStyle = col;
    g.fillRect(hx - w, y - 12, w * 2, 24);
    g.strokeRect(hx - w, y - 12, w * 2, 24);
  };
  if (L.hat === "cap") {
    g.beginPath();
    g.ellipse(hx + 6, top + 34, r * 0.98, 62, -0.05, Math.PI, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = shadeOf(c, 0.75);
    g.beginPath();
    g.ellipse(hx - 24, top + 40, r * 0.78, 22, 0.05, 0, Math.PI);
    g.fill();
    g.stroke();
    g.fillStyle = shadeOf(c, 1.15);
    g.beginPath();
    g.arc(hx + 6, top - 26, 12, 0, 7);
    g.fill();
    g.stroke();
  } else if (L.hat === "bowler") {
    g.beginPath();
    g.ellipse(hx, top + 26, r * 1.02, 22, 0, 0, 7);
    g.fill();
    g.stroke();
    g.beginPath();
    g.ellipse(hx, top + 14, r * 0.66, 80, 0, Math.PI, 0);
    g.closePath();
    g.fill();
    g.stroke();
    band(top + 4, r * 0.64, L.band || shadeOf(c, 0.6));
  } else if (L.hat === "boater") {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(hx, top + 30, r * 1.3, 26, 0, 0, 7);
    g.fill();
    g.stroke();
    g.beginPath();
    g.roundRect(hx - r * 0.66, top - 46, r * 1.32, 76, [16, 16, 4, 4]);
    g.fill();
    g.stroke();
    band(top + 8, r * 0.66, L.band || "#3C6FB6");
    g.strokeStyle = shadeOf(c, 0.82);
    g.lineWidth = 3;
    for (let x = -r * 0.6;x < r * 0.6; x += 16) {
      g.beginPath();
      g.moveTo(hx + x, top - 40);
      g.lineTo(hx + x + 6, top - 6);
      g.stroke();
    }
  } else if (L.hat === "beanie") {
    g.beginPath();
    g.ellipse(hx, top + 50, r * 0.95, 96, 0, Math.PI, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = shadeOf(c, 0.8);
    g.beginPath();
    g.roundRect(hx - r * 0.98, top + 30, r * 1.96, 40, 18);
    g.fill();
    g.stroke();
    g.fillStyle = L.band || "#F4EFE4";
    g.beginPath();
    g.arc(hx, top - 52, 22, 0, 7);
    g.fill();
    g.stroke();
  } else if (L.hat === "visor") {
    g.fillStyle = "rgba(70,190,120,0.85)";
    g.beginPath();
    g.moveTo(hx - r * 1, top + 70);
    g.quadraticCurveTo(hx, top + 10, hx + r * 1, top + 70);
    g.lineTo(hx + r * 1.15, top + 98);
    g.quadraticCurveTo(hx, top + 54, hx - r * 1.15, top + 98);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(hx - r * 0.96, top + 64);
    g.quadraticCurveTo(hx, top + 4, hx + r * 0.96, top + 64);
    g.lineTo(hx + r * 0.9, top + 80);
    g.quadraticCurveTo(hx, top + 24, hx - r * 0.9, top + 80);
    g.closePath();
    g.fill();
    g.stroke();
  } else if (L.hat === "tophat") {
    g.beginPath();
    g.ellipse(hx, top + 24, r * 1, 20, 0, 0, 7);
    g.fill();
    g.stroke();
    g.beginPath();
    g.roundRect(hx - r * 0.6, top - 140, r * 1.2, 164, 8);
    g.fill();
    g.stroke();
    band(top - 4, r * 0.6, L.band || "#B5372E");
  } else if (L.hat === "bow") {
    const fx = hx + r * 0.5, fy = top + 26, c2 = L.hatCol || "#D8343F";
    g.fillStyle = c2;
    g.lineWidth = 6;
    [-1, 1].forEach((s2) => {
      g.beginPath();
      g.moveTo(fx, fy);
      g.bezierCurveTo(fx + s2 * 30, fy - 46, fx + s2 * 66, fy - 30, fx + s2 * 60, fy);
      g.bezierCurveTo(fx + s2 * 66, fy + 30, fx + s2 * 30, fy + 40, fx, fy);
      g.fill();
      g.stroke();
    });
    g.beginPath();
    g.arc(fx, fy, 15, 0, 7);
    g.fill();
    g.stroke();
    if (!L.hairStyle || L.hairStyle === "none") {
      g.fillStyle = L.hairCol || "#6B4A3A";
      [-1, 1].forEach((s2) => {
        g.beginPath();
        g.ellipse(hx + s2 * (r + 4), hy + 10, 22, 50, s2 * -0.2, 0, 7);
        g.fill();
        g.stroke();
      });
    }
  } else if (L.hat === "mailcap") {
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(hx - r * 0.72, top - 40, r * 1.44, 70, [20, 20, 4, 4]);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(hx - 10, top + 34, r * 0.82, 18, 0.04, 0, Math.PI);
    g.fill();
    g.fillStyle = "#E2B33C";
    g.beginPath();
    g.arc(hx, top - 6, 13, 0, 7);
    g.fill();
    g.lineWidth = 4;
    g.stroke();
  } else if (L.hat === "flower") {
    const fx = hx + r * 0.62, fy = top + 40;
    for (let i = 0;i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      g.fillStyle = L.hatCol || "#F29BB5";
      g.beginPath();
      g.arc(fx + Math.cos(a) * 18, fy + Math.sin(a) * 18, 14, 0, 7);
      g.fill();
      g.lineWidth = 4;
      g.stroke();
    }
    g.fillStyle = "#F6C945";
    g.beginPath();
    g.arc(fx, fy, 11, 0, 7);
    g.fill();
    g.stroke();
  }
}
var PROPS = {
  parcels: (g, x, y) => {
    [[0, 0, 150, 90], [10, -88, 120, 80], [-6, -160, 96, 64]].forEach(([dx, dy, w, h], i) => {
      g.fillStyle = ["#C8935A", "#B9844E", "#D3A26A"][i];
      g.strokeStyle = INK;
      g.lineWidth = 6;
      g.beginPath();
      g.rect(x - w / 2 + dx - 40, y - h + dy, w, h);
      g.fill();
      g.stroke();
      g.fillStyle = "#E9D7A5";
      g.fillRect(x + dx - 46, y - h + dy, 12, h);
      g.fillStyle = "#D8343F";
      g.fillRect(x + dx + w / 2 - 70, y - h + dy + 10, 18, 22);
    });
  },
  book: (title = "RULES", open = 0) => (g, x, y) => {
    g.save();
    g.translate(x, y - 70);
    g.strokeStyle = INK;
    g.lineWidth = 6;
    if (open > 0.5) {
      g.fillStyle = "#F4EFE4";
      g.beginPath();
      g.rect(-110, -70, 110, 140);
      g.rect(0, -70, 110, 140);
      g.fill();
      g.stroke();
      g.fillStyle = "#9B958A";
      for (let i = 0;i < 6; i++) {
        g.fillRect(-96, -50 + i * 20, 82, 6);
        g.fillRect(14, -50 + i * 20, 82, 6);
      }
    } else {
      g.fillStyle = "#8A2E2E";
      g.beginPath();
      g.roundRect(-80, -100, 160, 200, 8);
      g.fill();
      g.stroke();
      g.fillStyle = "#E2B33C";
      g.font = "900 30px Inter";
      g.textAlign = "center";
      g.fillText(title, 0, -20);
      g.fillRect(-50, 10, 100, 6);
    }
    g.restore();
  },
  ticket: (g, x, y) => {
    g.save();
    g.translate(x + 10, y - 40);
    g.rotate(-0.2);
    g.fillStyle = "#F2D37A";
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.roundRect(-70, -40, 140, 80, 6);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.font = "900 24px Inter";
    g.textAlign = "center";
    g.fillText("TICKET", 0, -4);
    g.font = "900 30px Inter";
    g.fillStyle = "#B5372E";
    g.fillText("$$$", 0, 30);
    g.restore();
  },
  purse: (g, x, y) => {
    g.fillStyle = "#7A5236";
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.ellipse(x, y - 30, 44, 34, 0, 0, 7);
    g.fill();
    g.stroke();
    g.strokeStyle = "#C9A13B";
    g.beginPath();
    g.moveTo(x - 30, y - 56);
    g.lineTo(x + 30, y - 56);
    g.stroke();
    g.fillStyle = "#C9C2B5";
    g.beginPath();
    g.arc(x + 30, y - 6, 4, 0, 7);
    g.fill();
  },
  letters: (g, x, y) => {
    for (let i = 0;i < 3; i++) {
      g.save();
      g.translate(x - 10 + i * 10, y - 40 - i * 8);
      g.rotate(-0.3 + i * 0.2);
      g.fillStyle = i === 1 ? "#F2E6CF" : "#FFFDF4";
      g.strokeStyle = INK;
      g.lineWidth = 4;
      g.beginPath();
      g.rect(-50, -30, 100, 60);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(-50, -30);
      g.lineTo(0, 6);
      g.lineTo(50, -30);
      g.stroke();
      g.fillStyle = "#D8343F";
      g.fillRect(28, -24, 14, 16);
      g.restore();
    }
  },
  rubberStamp: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.fillStyle = "#7A5236";
    g.beginPath();
    g.roundRect(x - 14, y - 90, 28, 60, 8);
    g.fill();
    g.stroke();
    g.fillStyle = "#B5372E";
    g.beginPath();
    g.roundRect(x - 40, y - 34, 80, 28, 4);
    g.fill();
    g.stroke();
    g.fillStyle = "#7A5236";
    g.beginPath();
    g.arc(x, y - 100, 20, 0, 7);
    g.fill();
    g.stroke();
  },
  stamp: (g, x, y) => {
    g.save();
    g.translate(x, y - 40);
    g.fillStyle = "#FFFDF4";
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.rect(-24, -30, 48, 60);
    g.fill();
    g.stroke();
    g.fillStyle = "#D8343F";
    g.fillRect(-16, -22, 32, 36);
    g.restore();
  },
  cash: (n = 1) => (g, x, y) => {
    for (let i = 0;i < n; i++)
      bill(g, x - 30, y - 34 - i * 12, 0.06 * (i % 2 ? -1 : 1));
  },
  bill: (g, x, y) => bill(g, x - 10, y - 50, -0.5),
  stack: (g, x, y) => {
    for (let i = 0;i < 5; i++) {
      g.fillStyle = i % 2 ? "#7FBF7A" : "#8FD08A";
      g.strokeStyle = INK;
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(x - 60, y - 40 - i * 16, 120, 18, 4);
      g.fill();
      g.stroke();
    }
    g.fillStyle = "#E9D7A5";
    g.fillRect(x - 12, y - 120, 24, 82);
    g.strokeRect(x - 12, y - 120, 24, 82);
  },
  paper: (text = "NEWS") => (g, x, y) => {
    g.save();
    g.translate(x, y - 70);
    g.rotate(-0.08);
    g.fillStyle = "#F2EDE0";
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.rect(-70, -90, 140, 180);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.font = "900 30px Inter";
    g.textAlign = "center";
    g.fillText(text, 0, -50);
    g.fillStyle = "#9B958A";
    for (let i = 0;i < 6; i++)
      g.fillRect(-56, -26 + i * 18, i === 2 ? 60 : 112, 7);
    g.restore();
  },
  mirror: (g, x, y) => {
    g.strokeStyle = "#B8862F";
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - 60);
    g.stroke();
    g.fillStyle = "#E6B850";
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(x, y - 110, 54, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#BFE6F5";
    g.beginPath();
    g.arc(x, y - 110, 40, 0, 7);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.beginPath();
    g.ellipse(x - 14, y - 124, 9, 18, 0.6, 0, 7);
    g.fill();
  },
  cup: (g, x, y) => {
    g.fillStyle = "#F4EFE4";
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(x - 30, y - 70, 60, 70, [4, 4, 14, 14]);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(x + 34, y - 36, 16, -1.4, 1.4);
    g.stroke();
    g.fillStyle = "#7A4A2A";
    g.fillRect(x - 24, y - 64, 48, 10);
  },
  key: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.fillStyle = "#E6B850";
    g.beginPath();
    g.arc(x, y - 60, 22, 0, 7);
    g.fill();
    g.stroke();
    g.fillRect(x - 5, y - 40, 10, 50);
    g.strokeRect(x - 5, y - 40, 10, 50);
  },
  sign: (text = "SALE", col = "#F2EDE0") => (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#9A6A43";
    g.fillRect(x - 6, y - 150, 12, 160);
    g.strokeRect(x - 6, y - 150, 12, 160);
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(x - 100, y - 250, 200, 110, 10);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.font = "900 44px Inter";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, x, y - 194);
  },
  axe: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#9A6A43";
    g.beginPath();
    g.roundRect(x - 8, y - 135, 16, 150, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#C9CDD4";
    g.beginPath();
    g.moveTo(x + 4, y - 138);
    g.lineTo(x + 18, y - 95);
    g.lineTo(x + 2, y - 88);
    g.quadraticCurveTo(x - 30, y - 104, x - 45, y - 150);
    g.quadraticCurveTo(x - 22, y - 140, x + 4, y - 138);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#8A8D91";
    g.fillRect(x - 4, y - 140, 12, 46);
  },
  hammer: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#9A6A43";
    g.beginPath();
    g.roundRect(x - 7, y - 100, 14, 120, 6);
    g.fill();
    g.stroke();
    g.fillStyle = "#B9BEC7";
    g.beginPath();
    g.roundRect(x - 52, y - 128, 104, 32, 6);
    g.fill();
    g.stroke();
    g.fillStyle = "#8A8D91";
    g.fillRect(x - 52, y - 118, 14, 12);
    g.fillRect(x + 38, y - 118, 14, 12);
  },
  wrench: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#B9BEC7";
    g.beginPath();
    g.roundRect(x - 9, y - 95, 18, 113, 8);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(x, y - 104, 19, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.moveTo(x, y - 104);
    g.lineTo(x + 20, y - 122);
    g.lineTo(x + 22, y - 96);
    g.closePath();
    g.fill();
  },
  shovel: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#9A6A43";
    g.fillRect(x - 7, y - 140, 14, 200);
    g.strokeRect(x - 7, y - 140, 14, 200);
    g.lineWidth = 7;
    g.beginPath();
    g.roundRect(x - 20, y - 168, 40, 34, 10);
    g.stroke();
    g.fillStyle = "#8A8D91";
    g.beginPath();
    g.moveTo(x - 13, y + 52);
    g.lineTo(x + 13, y + 52);
    g.lineTo(x + 26, y + 128);
    g.quadraticCurveTo(x + 24, y + 168, x, y + 186);
    g.quadraticCurveTo(x - 24, y + 168, x - 26, y + 128);
    g.closePath();
    g.fill();
    g.stroke();
  },
  apple: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#D8343F";
    g.beginPath();
    g.arc(x, y - 26, 24, 0, 7);
    g.fill();
    g.stroke();
    g.strokeStyle = "#6B4A3A";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x, y - 44);
    g.quadraticCurveTo(x + 4, y - 54, x + 8, y - 56);
    g.stroke();
    g.fillStyle = "#5DA83E";
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(x + 14, y - 50, 11, 6, -0.5, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.beginPath();
    g.ellipse(x - 9, y - 34, 6, 10, 0.4, 0, 7);
    g.fill();
  },
  bottle: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#3E7C59";
    g.beginPath();
    g.roundRect(x - 17, y - 80, 34, 80, 8);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(x - 17, y - 80);
    g.quadraticCurveTo(x - 8, y - 92, x - 7, y - 100);
    g.lineTo(x + 7, y - 100);
    g.quadraticCurveTo(x + 8, y - 92, x + 17, y - 80);
    g.fill();
    g.fillRect(x - 7, y - 104, 14, 8);
    g.fillStyle = "#C9A13B";
    g.fillRect(x - 9, y - 112, 18, 9);
    g.strokeRect(x - 9, y - 112, 18, 9);
    g.fillStyle = "#F2E6CF";
    g.fillRect(x - 12, y - 62, 24, 30);
  },
  sandwich: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#EFBE7D";
    g.beginPath();
    g.moveTo(x - 40, y - 40);
    g.lineTo(x + 40, y - 40);
    g.lineTo(x, y + 6);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = "#5DA83E";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x - 30, y - 26);
    for (let i = 0;i < 4; i++)
      g.quadraticCurveTo(x - 22 + i * 16, y - 34, x - 14 + i * 16, y - 26);
    g.stroke();
    g.fillStyle = "#D8343F";
    g.beginPath();
    g.arc(x - 8, y - 18, 7, 0, 7);
    g.fill();
    g.fillStyle = "#F6C945";
    g.beginPath();
    g.moveTo(x - 24, y - 12);
    g.lineTo(x + 16, y - 12);
    g.lineTo(x - 4, y + 2);
    g.closePath();
    g.fill();
  },
  fish: (g, x, y) => {
    g.save();
    g.translate(x + 22, y - 38);
    g.rotate(-0.6);
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#E8873A";
    g.beginPath();
    g.ellipse(0, 0, 55, 24, 0, 0, 7);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(-50, 0);
    g.lineTo(-78, -20);
    g.lineTo(-78, 20);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#FFFFFF";
    g.beginPath();
    g.arc(34, -6, 8, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(36, -6, 4, 0, 7);
    g.fill();
    g.strokeStyle = "#C25E1E";
    g.lineWidth = 4;
    [-16, 0, 16].forEach((dx) => {
      g.beginPath();
      g.arc(dx, 0, 12, -0.9, 0.9);
      g.stroke();
    });
    g.restore();
  },
  flower: (g, x, y) => {
    g.strokeStyle = "#3E7C43";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x, y + 10);
    g.quadraticCurveTo(x - 4, y - 30, x, y - 70);
    g.stroke();
    g.fillStyle = "#5DA83E";
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(x - 13, y - 38, 12, 6, -0.6, 0, 7);
    g.fill();
    g.stroke();
    for (let i = 0;i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      g.fillStyle = "#F29BB5";
      g.beginPath();
      g.arc(x + Math.cos(a) * 15, y - 86 + Math.sin(a) * 15, 12, 0, 7);
      g.fill();
      g.lineWidth = 4;
      g.stroke();
    }
    g.fillStyle = "#F6C945";
    g.beginPath();
    g.arc(x, y - 86, 10, 0, 7);
    g.fill();
    g.stroke();
  },
  egg: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#F7F1E3";
    g.beginPath();
    g.ellipse(x, y - 28, 21, 27, 0, 0, 7);
    g.fill();
    g.stroke();
    g.strokeStyle = "#C9BFA8";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x - 20, y - 30);
    g.lineTo(x - 8, y - 22);
    g.lineTo(x + 2, y - 31);
    g.lineTo(x + 12, y - 23);
    g.lineTo(x + 20, y - 29);
    g.stroke();
  },
  feather: (g, x, y) => {
    g.save();
    g.translate(x, y);
    g.rotate(0.3);
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.fillStyle = "#BFD9EA";
    g.beginPath();
    g.moveTo(0, 10);
    g.bezierCurveTo(-24, -20, -20, -70, 6, -104);
    g.bezierCurveTo(26, -66, 22, -18, 0, 10);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = "#7FA3BC";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 10);
    g.quadraticCurveTo(2, -50, 6, -102);
    g.stroke();
    g.restore();
  },
  ball: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#F4EFE4";
    g.beginPath();
    g.arc(x, y - 36, 34, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#D8343F";
    g.beginPath();
    g.arc(x, y - 36, 34, 0.9, 2.2);
    g.lineTo(x, y - 36);
    g.closePath();
    g.fill();
    g.beginPath();
    g.arc(x, y - 36, 34, 3.6, 4.9);
    g.lineTo(x, y - 36);
    g.closePath();
    g.fill();
    g.fillStyle = "#3C6FB6";
    g.beginPath();
    g.arc(x, y - 36, 34, 5.6, 6.9);
    g.lineTo(x, y - 36);
    g.closePath();
    g.fill();
  },
  trophy: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#E6B850";
    g.beginPath();
    g.moveTo(x - 30, y - 95);
    g.lineTo(x + 30, y - 95);
    g.quadraticCurveTo(x + 28, y - 48, x + 8, y - 40);
    g.lineTo(x - 8, y - 40);
    g.quadraticCurveTo(x - 28, y - 48, x - 30, y - 95);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(x - 32, y - 72, 13, Math.PI * 0.5, Math.PI * 1.6);
    g.stroke();
    g.beginPath();
    g.arc(x + 32, y - 72, 13, -Math.PI * 0.6, Math.PI * 0.5);
    g.stroke();
    g.fillRect(x - 6, y - 40, 12, 20);
    g.strokeRect(x - 6, y - 40, 12, 20);
    g.fillRect(x - 22, y - 20, 44, 14);
    g.strokeRect(x - 22, y - 20, 44, 14);
    g.fillStyle = "#FFF3C4";
    g.beginPath();
    g.arc(x, y - 72, 9, 0, 7);
    g.fill();
  },
  phone: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#2A2A33";
    g.beginPath();
    g.roundRect(x - 21, y - 78, 42, 76, 8);
    g.fill();
    g.stroke();
    g.fillStyle = "#BFE6F5";
    g.fillRect(x - 15, y - 64, 30, 48);
    g.fillStyle = "#8A8D91";
    g.beginPath();
    g.arc(x, y - 70, 3, 0, 7);
    g.fill();
    g.fillStyle = "#F4EFE4";
    g.beginPath();
    g.arc(x, y - 9, 4, 0, 7);
    g.fill();
  },
  camera: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.fillStyle = "#4A4A52";
    g.beginPath();
    g.roundRect(x - 46, y - 78, 92, 72, 8);
    g.fill();
    g.stroke();
    g.fillStyle = "#6E6A6A";
    g.fillRect(x - 14, y - 92, 24, 14);
    g.strokeRect(x - 14, y - 92, 24, 14);
    g.fillStyle = "#B9BEC7";
    g.beginPath();
    g.arc(x, y - 42, 20, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#2B4A70";
    g.beginPath();
    g.arc(x, y - 42, 12, 0, 7);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.7)";
    g.beginPath();
    g.arc(x - 4, y - 46, 4, 0, 7);
    g.fill();
    g.fillStyle = "#D8343F";
    g.beginPath();
    g.arc(x + 36, y - 68, 5, 0, 7);
    g.fill();
  },
  radio: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x + 26, y - 90);
    g.lineTo(x + 64, y - 140);
    g.stroke();
    g.fillStyle = "#D8343F";
    g.beginPath();
    g.arc(x + 64, y - 140, 5, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#7A5236";
    g.beginPath();
    g.roundRect(x - 52, y - 96, 82, 100, 8);
    g.fill();
    g.stroke();
    g.fillStyle = "#3A2A22";
    for (let r = 0;r < 3; r++)
      for (let c = 0;c < 3; c++) {
        g.beginPath();
        g.arc(x - 34 + c * 13, y - 62 + r * 15, 4, 0, 7);
        g.fill();
      }
    g.fillStyle = "#F2D37A";
    g.beginPath();
    g.arc(x + 8, y - 52, 13, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#F4EFE4";
    g.fillRect(x - 44, y - 88, 66, 14);
  },
  umbrella: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x, y - 100);
    g.lineTo(x, y + 4);
    g.stroke();
    g.beginPath();
    g.arc(x + 8, y + 6, 8, 0, Math.PI);
    g.stroke();
    g.fillStyle = "#3C6FB6";
    g.beginPath();
    g.moveTo(x - 100, y - 56);
    g.quadraticCurveTo(x, y - 128, x + 100, y - 56);
    g.quadraticCurveTo(x + 66, y - 42, x + 33, y - 56);
    g.quadraticCurveTo(x, y - 42, x - 33, y - 56);
    g.quadraticCurveTo(x - 66, y - 42, x - 100, y - 56);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#2A2A33";
    g.fillRect(x - 3, y - 116, 6, 14);
  },
  lantern: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(x, y - 96, 16, Math.PI, 0);
    g.stroke();
    g.fillStyle = "#3A3A3F";
    g.fillRect(x - 20, y - 96, 40, 12);
    g.strokeRect(x - 20, y - 96, 40, 12);
    g.fillStyle = "#FFDF8A";
    g.beginPath();
    g.roundRect(x - 22, y - 84, 44, 60, 6);
    g.fill();
    g.stroke();
    g.fillStyle = "#FFB84D";
    g.beginPath();
    g.ellipse(x, y - 52, 8, 13, 0, 0, 7);
    g.fill();
    g.fillStyle = "#3A3A3F";
    g.fillRect(x - 24, y - 24, 48, 12);
    g.strokeRect(x - 24, y - 24, 48, 12);
  },
  map: (text = "") => (g, x, y) => {
    g.save();
    g.translate(x, y - 58);
    g.rotate(-0.05);
    g.fillStyle = "#F2E6CF";
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.rect(-75, -55, 150, 110);
    g.fill();
    g.stroke();
    g.strokeStyle = "#C9BFA8";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-25, -55);
    g.lineTo(-25, 55);
    g.moveTo(25, -55);
    g.lineTo(25, 55);
    g.stroke();
    g.strokeStyle = "#D8343F";
    g.lineWidth = 4;
    g.setLineDash([8, 6]);
    g.beginPath();
    g.moveTo(-58, 34);
    g.quadraticCurveTo(-10, -6, 30, -18);
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(38, -34);
    g.lineTo(56, -16);
    g.moveTo(56, -34);
    g.lineTo(38, -16);
    g.stroke();
    if (text) {
      g.fillStyle = INK;
      g.font = "900 20px Inter";
      g.textAlign = "center";
      g.fillText(text, 0, 46);
    }
    g.restore();
  },
  rope: (g, x, y) => {
    g.strokeStyle = "#9A6A43";
    g.lineWidth = 9;
    [-16, -34, -52].forEach((cy) => {
      g.beginPath();
      g.ellipse(x, y + cy, 40, 15, 0, 0, 7);
      g.stroke();
    });
    g.strokeStyle = INK;
    g.lineWidth = 3;
    [-16, -34, -52].forEach((cy) => {
      g.beginPath();
      g.ellipse(x, y + cy, 40, 15, 0, 0, 7);
      g.stroke();
    });
    g.strokeStyle = "#9A6A43";
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(x + 34, y - 20);
    g.quadraticCurveTo(x + 48, y + 6, x + 30, y + 26);
    g.stroke();
  },
  medal: (g, x, y) => {
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.fillStyle = "#3C6FB6";
    g.beginPath();
    g.moveTo(x - 4, y);
    g.lineTo(x - 18, y + 36);
    g.lineTo(x - 6, y + 40);
    g.lineTo(x, y + 10);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#D8343F";
    g.beginPath();
    g.moveTo(x + 4, y);
    g.lineTo(x, y + 10);
    g.lineTo(x + 6, y + 40);
    g.lineTo(x + 18, y + 36);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#E6B850";
    g.beginPath();
    g.arc(x, y + 58, 23, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = "#FFF3C4";
    g.beginPath();
    for (let i = 0;i < 5; i++) {
      const a = -Math.PI / 2 + i * (Math.PI * 4 / 5);
      g.lineTo(x + Math.cos(a) * 12, y + 58 + Math.sin(a) * 12);
    }
    g.closePath();
    g.fill();
  }
};
var withPropKey = (draw, key) => {
  Object.defineProperty(draw, "__key", { value: key, configurable: false, enumerable: false });
  return draw;
};
var parameterizedProps = new Set(["book", "cash", "paper", "sign", "map"]);
for (const name of Object.keys(PROPS)) {
  const entry = PROPS[name];
  if (parameterizedProps.has(name)) {
    const factory = entry;
    PROPS[name] = (...args) => withPropKey(factory(...args), `${name}:${JSON.stringify(args)}`);
  } else {
    withPropKey(entry, String(name));
  }
}
var PROP_FACTORY_ARGS = {
  book: ["RULES", 0],
  cash: [1],
  paper: ["NEWS"],
  sign: ["POST", "#B5372E"],
  map: [""]
};
function measurePropReach() {
  const size = 2048, grip = size / 2, canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  const results = [];
  for (const name of Object.keys(PROPS)) {
    g.clearRect(0, 0, size, size);
    const entry = PROPS[name];
    const draw = PROP_FACTORY_ARGS[name] ? entry(...PROP_FACTORY_ARGS[name]) : entry;
    draw(g, grip, grip, 0, 1);
    const pixels = g.getImageData(0, 0, size, size).data;
    let maxReach = 0;
    for (let y = 0;y < size; y++)
      for (let x = 0;x < size; x++) {
        if (pixels[(y * size + x) * 4 + 3] > 0)
          maxReach = Math.max(maxReach, Math.abs(y - grip));
      }
    results.push({ name, reach: Math.ceil(maxReach) });
  }
  return results;
}
function bill(g, x, y, rot) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = "#9ED39A";
  g.strokeStyle = INK;
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(-10, -26, 100, 52, 6);
  g.fill();
  g.stroke();
  g.strokeStyle = "#4F8F55";
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(-2, -18, 84, 36, 4);
  g.stroke();
  g.fillStyle = "#4F8F55";
  g.beginPath();
  g.arc(40, 0, 11, 0, 7);
  g.fill();
  g.restore();
}
var shadowTex = null;
function blobTex() {
  if (shadowTex)
    return shadowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(30,20,40,0.75)");
  gr.addColorStop(0.6, "rgba(30,20,40,0.25)");
  gr.addColorStop(1, "rgba(30,20,40,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE2.CanvasTexture(c);
  shadowTex.colorSpace = THREE2.SRGBColorSpace;
  return shadowTex;
}

class Toon {
  look;
  res;
  name;
  _overflowKey;
  _overflowCache;
  canvas;
  g;
  tex;
  mat;
  mesh;
  blob;
  group;
  pivot;
  key;
  H;
  heightM;
  _facePos;
  st;
  hands;
  perspective;
  envMatch;
  multiPlane;
  _anchor = { ax: 0, ay: 0 };
  groundY = 0;
  headCanvas;
  headG;
  headTex;
  headMesh;
  headPivot;
  _attachments = [];
  _attQ = new THREE2.Quaternion;
  _attOff = new THREE2.Vector3;
  _attW = new THREE2.Vector3;
  _envC = new THREE2.Color;
  _envFog = new THREE2.Color;
  constructor(look = {}, { height = DEFAULT_RIG_GEOMETRY.heightDefaultM, res = 2, castShadow = true, perspective = false, multiPlane = false, envMatch = false } = {}) {
    this.look = look;
    this.res = res;
    this.heightM = height;
    this.perspective = perspective;
    this.multiPlane = multiPlane;
    this.envMatch = envMatch;
    this.headCanvas = null;
    this.headG = null;
    this.headTex = null;
    this.headMesh = null;
    this.headPivot = null;
    this.name = look.name || `toon#${TOONS.length}`;
    TOONS.push(this);
    this._overflowKey = null;
    this._overflowCache = null;
    this.canvas = document.createElement("canvas");
    this.canvas.width = STAGE.CW * res;
    this.canvas.height = STAGE.CH * res;
    OVERFLOW_CANVASES.push({ canvas: this.canvas, res, label: this.name, pose: () => this.poseSummary() });
    this.g = this.canvas.getContext("2d");
    this.tex = new THREE2.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE2.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const H = height / DEFAULT_RIG_GEOMETRY.heightDivisor;
    const planeW = H * 1280 / 1024, planeH = H * 1408 / 1024;
    const geo = new THREE2.PlaneGeometry(planeW, planeH);
    geo.translate(0, H * 552 / 1024, 0);
    this.mat = new THREE2.MeshBasicMaterial({ map: this.tex, transparent: true, alphaTest: 0.04, side: THREE2.DoubleSide, toneMapped: false });
    this.mesh = new THREE2.Mesh(geo, this.mat);
    this.mesh.castShadow = castShadow;
    this.mesh.customDepthMaterial = new THREE2.MeshDepthMaterial({ depthPacking: THREE2.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const blobW = H / 2 * 0.9;
    this.blob = new THREE2.Mesh(new THREE2.PlaneGeometry(blobW, H / 2 * 0.34), new THREE2.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.55 }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.01;
    this.group = new THREE2.Group;
    this.pivot = new THREE2.Group;
    this.pivot.rotation.order = "YXZ";
    this.pivot.add(this.mesh);
    this.group.add(this.pivot, this.blob);
    this.group.userData.toon = this;
    this.key = "";
    this.H = H;
    this._facePos = new THREE2.Vector3;
    if (multiPlane) {
      const s = H / 1024;
      this.headCanvas = document.createElement("canvas");
      this.headCanvas.width = 1024 * res;
      this.headCanvas.height = 1024 * res;
      this.headG = this.headCanvas.getContext("2d");
      this.headTex = new THREE2.CanvasTexture(this.headCanvas);
      this.headTex.colorSpace = THREE2.SRGBColorSpace;
      this.headTex.anisotropy = 4;
      const headMat = new THREE2.MeshBasicMaterial({ map: this.headTex, transparent: true, alphaTest: 0.04, side: THREE2.DoubleSide, toneMapped: false });
      this.headMesh = new THREE2.Mesh(new THREE2.PlaneGeometry(1024 * s, 1024 * s), headMat);
      this.headMesh.castShadow = true;
      this.headMesh.customDepthMaterial = new THREE2.MeshDepthMaterial({ depthPacking: THREE2.RGBADepthPacking, map: this.headTex, alphaTest: 0.5 });
      this.headMesh.renderOrder = this.mesh.renderOrder + 1;
      this.headPivot = new THREE2.Group;
      this.headPivot.position.set(0, 648 * s, 0.055);
      this.headPivot.add(this.headMesh);
      this.pivot.add(this.headPivot);
      OVERFLOW_CANVASES.push({ canvas: this.headCanvas, res, label: this.name + ":head", pose: () => this.poseSummary() });
    }
    this.set({});
  }
  set(st = {}) {
    if (this.group.visible === false)
      return this;
    if (st.sitOn != null && this.heightM > 0 && st.sitOn / this.heightM > 0.65) {
      const key = `${this.name}:${st.sitOn}:${this.heightM}`;
      if (!seatRiskKeys.has(key)) {
        seatRiskKeys.add(key);
        SEAT_HEIGHT_RISKS.push(`SEAT_HEIGHT_RISK: ${this.name} sitOn=${st.sitOn.toFixed(2)}m is ${(st.sitOn / this.heightM * 100).toFixed(0)}% of heightM=${this.heightM.toFixed(2)}m (safe max ~0.30m)`);
      }
    }
    const thrBits = ((st.blink ?? 0) > 0.6 ? "1" : "0") + ((st.talk ?? 0) > 0.05 ? "1" : "0") + ((st.talk ?? 0) > 1 / 3 ? "1" : "0") + (st.tears ? "1" : "0") + (st.sweat ? "1" : "0") + (st.strideU != null && st.strideU > 0 ? "1" : "0");
    const heldPropKeys = [st.holdL, st.holdR].map((prop) => prop ? prop.__key ?? String(prop) : "").join("|");
    [st.holdL, st.holdR].forEach((prop) => {
      if (prop)
        USED_PROPS.add(prop.__key ?? "custom");
    });
    const key = JSON.stringify(st, (k, v) => typeof v === "function" ? v.name || String(v).length : v) + `|props=${heldPropKeys}|` + thrBits;
    if (key === this.key) {
      this.syncBlob();
      return this;
    }
    this.key = key;
    this.st = st;
    const drawSt = st.sitOn != null && st.sitDrop == null ? { ...st, sitDrop: st.sitOn * 1024 / this.H } : st;
    this._anchor = solveCanvasAnchor(this.look, drawSt);
    {
      const s = this.H / 1024;
      this.mesh.position.set(-this._anchor.ax * s, this._anchor.ay * s, 0);
      if (this.headMesh)
        this.headMesh.position.set(-this._anchor.ax * s, this._anchor.ay * s, 0);
    }
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.scale(this.res, this.res);
    g.translate(STAGE.OX, STAGE.OY);
    if (this.multiPlane && this.headCanvas && this.headG && this.headTex) {
      this.hands = drawToonLayer(g, this.look, drawSt, "nohead");
      const g2 = this.headG;
      g2.setTransform(1, 0, 0, 1, 0, 0);
      g2.clearRect(0, 0, this.headCanvas.width, this.headCanvas.height);
      g2.scale(this.res, this.res);
      g2.translate(256, 160);
      drawToonLayer(g2, this.look, drawSt, "headonly");
      this.headTex.needsUpdate = true;
    } else {
      this.hands = drawToon(g, this.look, drawSt);
    }
    this.tex.needsUpdate = true;
    this.syncBlob();
    return this;
  }
  overflow() {
    if (!this.key)
      return null;
    if (this._overflowKey === this.key && this._overflowCache)
      return this._overflowCache;
    const r = scanCanvasOverflow(this.canvas, this.res);
    this._overflowKey = this.key;
    this._overflowCache = r;
    return r;
  }
  describe() {
    const L = this.look || {};
    return `hat=${L.hat ?? "none"} body=${L.body ?? "#E8734A"} pattern=${L.pattern ?? "plain"}`;
  }
  poseSummary() {
    if (!this.st)
      return "never painted";
    const s = this.st, fmt = (a) => `[${(Array.isArray(a) ? a : [8, 6]).join(",")}]`;
    const base = `mood=${s.mood ?? "neutral"} armL=${fmt(s.armL)} armR=${fmt(s.armR)} legs=${s.legs ?? "stand"}`;
    const ht = s.headTilt || 0, hn = s.headTurn || 0;
    return ht || hn ? `${base} head=${ht}/${hn}` : base;
  }
  face(cam) {
    if (this.group.visible === false) {
      this.syncAttachments();
      return this;
    }
    const p = this._facePos;
    this.group.getWorldPosition(p);
    this.pivot.rotation.y = Math.atan2(cam.position.x - p.x, cam.position.z - p.z) - this.group.rotation.y;
    if (this.perspective) {
      const dy = cam.position.y - (p.y + this.H * 0.6), dh = Math.hypot(cam.position.x - p.x, cam.position.z - p.z);
      const pitchAng = dh < 0.0001 ? 0 : Math.atan2(dy, dh);
      this.pivot.rotation.x = clamp3(pitchAng * 0.45, -0.38, 0.38);
    }
    if (this.multiPlane && this.headPivot)
      this.headPivot.rotation.y = (this.st?.headTurn || 0) * -0.22;
    this.syncBlob();
    this.syncAttachments();
    return this;
  }
  syncBlob() {
    const air = clamp3(this.group.position.y - this.groundY, 0, 3);
    this.blob.position.y = 0.01 - air;
    const sc = 1 / (1 + air * 0.55);
    this.blob.scale.set(sc, sc, 1);
    this.blob.material.opacity = 0.55 * Math.exp(-air * 1.1);
  }
  matchEnv(t) {
    let r = 1, gg = 1, b = 1;
    r *= 1 + t.warm * 0.6;
    b *= 1 - t.warm * 0.6;
    if (t.sat < 1) {
      const k = (1 - t.sat) * 0.25;
      r += (0.92 - r) * k;
      gg += (0.92 - gg) * k;
      b += (0.92 - b) * k;
    }
    const e = clamp3(Math.sqrt(Math.max(t.exposure, 0)), 0, 1.15);
    r *= e;
    gg *= e;
    b *= e;
    const c = this._envC.setRGB(r, gg, b);
    if (t.fogMix > 0)
      c.lerp(this._envFog.set(t.fogColor), clamp3(t.fogMix, 0, 1));
    this.mat.color.copy(c);
    if (this.headMesh)
      this.headMesh.material.color.copy(c);
    return this;
  }
  attach(obj, hand, opts = {}) {
    this._attachments = this._attachments.filter((e) => e.obj !== obj);
    const [rx, ry, rz] = opts.rot ?? [0, 0, 0];
    this._attachments.push({ obj, hand, offset: new THREE2.Vector3(...opts.offset ?? [0, 0, 0]), rotQ: new THREE2.Quaternion().setFromEuler(new THREE2.Euler(rx, ry, rz)) });
    return this;
  }
  detach(obj) {
    this._attachments = obj ? this._attachments.filter((e) => e.obj !== obj) : [];
    return this;
  }
  syncAttachments() {
    if (!this._attachments.length)
      return;
    if (this.group.visible === false) {
      for (const e of this._attachments)
        e.obj.visible = false;
      return;
    }
    const s = this.H / 1024;
    this.mesh.updateWorldMatrix(true, false);
    this.mesh.getWorldQuaternion(this._attQ);
    for (const e of this._attachments) {
      const h = this.hands?.[e.hand];
      if (!h)
        continue;
      const w = this._attW.set((STAGE.OX + h[0] - STAGE.CW / 2) * s, (1256 - (STAGE.OY + h[1])) * s, 0);
      this.mesh.localToWorld(w);
      e.obj.position.copy(w).add(this._attOff.copy(e.offset).applyQuaternion(this._attQ));
      e.obj.quaternion.copy(this._attQ).multiply(e.rotQ);
      e.obj.visible = true;
    }
  }
  tint(col) {
    this.mat.color.set(col);
    return this;
  }
  restyle(patch) {
    Object.assign(this.look, patch);
    this.key = "";
    return this;
  }
  at(x, y, z) {
    this.group.position.set(x, y, z);
    this.syncBlob();
    return this;
  }
}
var _camPitchTmp = new THREE2.Vector3;

// src/main.ts
import * as THREE7 from "three";

// src/shots.ts
import * as THREE6 from "three";

// src/core/shots.ts
var stagedProps = new WeakMap;
function stage(scene, show) {
  const managed = new Set;
  scene.traverse((object) => {
    if (object.userData?.toon)
      managed.add(object);
  });
  stagedProps.get(scene)?.forEach((prop) => managed.add(prop));
  managed.forEach((object) => {
    object.visible = false;
    const toon = object.userData?.toon;
    toon?.pivot.rotation.set(0, 0, 0);
  });
  show.forEach((object) => {
    object.visible = true;
    const toon = object.userData?.toon;
    toon?.pivot.rotation.set(0, 0, 0);
  });
}
var cut = (i) => i === 0 ? 0 : L(i) - 0.06;
function createShoot(E, cam, opts = {}) {
  const baseFov = opts.baseFov ?? 36;
  const mix = (a, b, k) => a.clone().lerp(b, k);
  return (scene, people, from, to, at, at2, k, look, focus) => {
    const fov = look.fov || baseFov;
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.position.copy(mix(from, to, k));
    const tgt = at2 ? mix(at, at2, k) : at;
    cam.lookAt(tgt);
    if (look.roll)
      cam.rotateZ(look.roll);
    people.forEach((p) => p.face(cam));
    E.render(scene, cam, { ...look, focus: focus ?? cam.position.distanceTo(tgt) });
  };
}

// src/core/world.ts
import * as THREE4 from "three";

// src/core/props.ts
import * as THREE3 from "three";
var rnd2 = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
var GEOCACHE = {};
var boxGeo = (w, h, d) => {
  const k = "b|" + w + "|" + h + "|" + d;
  return GEOCACHE[k] || (GEOCACHE[k] = new THREE3.BoxGeometry(w, h, d));
};
var cylGeo = (r1, r2, h, seg) => {
  const k = "c|" + r1 + "|" + r2 + "|" + h + "|" + seg;
  return GEOCACHE[k] || (GEOCACHE[k] = new THREE3.CylinderGeometry(r1, r2, h, seg));
};
var box = (w, h, d, m, x = 0, y = 0, z = 0, parent) => {
  const b = new THREE3.Mesh(boxGeo(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = b.receiveShadow = true;
  if (parent)
    parent.add(b);
  return b;
};
var cyl = (r1, r2, h, m, x, y, z, parent, seg = 16) => {
  const c = new THREE3.Mesh(cylGeo(r1, r2, h, seg), m);
  c.position.set(x, y, z);
  c.castShadow = c.receiveShadow = true;
  if (parent)
    parent.add(c);
  return c;
};
var INK2 = "#1F1C33";
function house({ wall = "#F2E6CF", roof = "#B5553C", trim = "#FFFFFF", door = "#3C6FB6" } = {}) {
  const g = new THREE3.Group, W = 6, D = 4.5, H = 3.2;
  const wm = mat({ map: T2.siding(wall, [3, 2]) });
  box(W, H, D, wm, 0, H / 2, 0, g);
  const sh = new THREE3.Shape;
  sh.moveTo(-W / 2 - 0.4, 0);
  sh.lineTo(0, 2);
  sh.lineTo(W / 2 + 0.4, 0);
  sh.lineTo(-W / 2 - 0.4, 0);
  const gable = new THREE3.Mesh(new THREE3.ExtrudeGeometry(sh, { depth: D - 0.02, bevelEnabled: false }), wm);
  gable.position.set(0, H, -D / 2 + 0.01);
  gable.castShadow = true;
  g.add(gable);
  const rm = mat({ color: roof, map: T2.planks(roof, [2, 2]) }), slope = Math.hypot(W / 2 + 0.6, 2.1);
  [-1, 1].forEach((s) => {
    const r = box(slope, 0.14, D + 0.8, rm, s * (W / 4 + 0.15), H + 1.02, 0, g);
    r.rotation.z = -s * Math.atan2(2.1, W / 2 + 0.6);
  });
  cyl(0.3, 0.3, 1.4, mat({ color: "#9E4A3A", map: T2.brick("#9E4A3A", [0.5, 1]) }), 1.6, H + 1.6, -0.6, g, 4);
  box(W + 0.4, 0.25, 1.8, mat({ map: T2.planks("#A8693E", [2, 1]) }), 0, 0.12, D / 2 + 0.9, g);
  [-W / 2, -1, 1, W / 2].forEach((x) => box(0.14, 2.6, 0.14, mat({ color: trim }), x, 1.4, D / 2 + 1.7, g));
  const pr = box(W + 0.6, 0.12, 2, mat({ color: roof }), 0, 2.75, D / 2 + 0.9, g);
  pr.rotation.x = 0.12;
  for (let x = -W / 2;x <= W / 2; x += 0.35)
    if (Math.abs(x) > 0.9)
      box(0.06, 0.7, 0.06, mat({ color: trim }), x, 0.6, D / 2 + 1.75, g);
  [-1, 1].forEach((sd) => box(W / 2 - 0.9, 0.08, 0.08, mat({ color: trim }), sd * (W / 4 + 0.45), 0.95, D / 2 + 1.75, g));
  const winTex = canvasTex("housewin" + trim, 128, 160, (c) => {
    c.fillStyle = trim;
    c.fillRect(0, 0, 128, 160);
    const gr = c.createLinearGradient(0, 0, 128, 160);
    gr.addColorStop(0, "#9CC7E4");
    gr.addColorStop(1, "#3F6E9A");
    c.fillStyle = gr;
    c.fillRect(12, 12, 104, 136);
    c.fillStyle = trim;
    c.fillRect(60, 12, 8, 136);
    c.fillRect(12, 76, 104, 8);
    c.fillStyle = "#E58A9A";
    c.fillRect(12, 12, 20, 136);
    c.fillRect(96, 12, 20, 136);
  });
  [-1.9, 1.9].forEach((x) => {
    const w = new THREE3.Mesh(new THREE3.PlaneGeometry(0.9, 1.15), mat({ map: winTex }));
    w.position.set(x, 1.7, D / 2 + 0.01);
    g.add(w);
    box(1.1, 0.1, 0.25, mat({ color: trim }), x, 1.07, D / 2 + 0.1, g);
  });
  const hinge = new THREE3.Group;
  hinge.position.set(-0.5, 0.25, D / 2 + 0.03);
  g.add(hinge);
  const dTex = canvasTex("door" + door, 128, 256, (c) => {
    c.fillStyle = door;
    c.fillRect(0, 0, 128, 256);
    c.strokeStyle = "rgba(0,0,0,0.25)";
    c.lineWidth = 6;
    c.strokeRect(16, 16, 96, 100);
    c.strokeRect(16, 136, 96, 104);
    c.fillStyle = "#E2B33C";
    c.beginPath();
    c.arc(104, 136, 7, 0, 7);
    c.fill();
  });
  const dm = box(1, 2.1, 0.08, [mat({ color: door }), mat({ color: door }), mat({ color: door }), mat({ color: door }), mat({ map: dTex }), mat({ color: door })], 0.5, 1.05, 0, hinge);
  const dark = new THREE3.Mesh(new THREE3.PlaneGeometry(1, 2.1), new THREE3.MeshBasicMaterial({ color: "#2A1E1A" }));
  dark.position.set(0, 1.3, D / 2 + 0.005);
  g.add(dark);
  box(1.2, 0.1, 0.1, mat({ color: trim }), 0, 2.4, D / 2 + 0.05, g);
  g.door = hinge;
  return g;
}
function signpost(arms = [["LEWISTON  73 MI", "r"], ["GRANGEVILLE", "l"]]) {
  const g = new THREE3.Group;
  cyl(0.08, 0.1, 3, mat({ color: "#7A5236", map: T2.planks("#7A5236", [0.3, 1]) }), 0, 1.5, 0, g, 8);
  arms.forEach(([txt, dir], i) => {
    const t = canvasTex("arm" + txt + dir, 512, 128, (c) => {
      c.fillStyle = "#F2E6CF";
      c.beginPath();
      if (dir === "r") {
        c.moveTo(0, 8);
        c.lineTo(440, 8);
        c.lineTo(504, 64);
        c.lineTo(440, 120);
        c.lineTo(0, 120);
      } else {
        c.moveTo(512, 8);
        c.lineTo(72, 8);
        c.lineTo(8, 64);
        c.lineTo(72, 120);
        c.lineTo(512, 120);
      }
      c.closePath();
      c.fill();
      c.strokeStyle = INK2;
      c.lineWidth = 8;
      c.stroke();
      c.fillStyle = INK2;
      c.font = "700 54px Caladea, Georgia, serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(txt, 256, 68);
    });
    const m = new THREE3.Mesh(new THREE3.PlaneGeometry(1.8, 0.45), new THREE3.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.5, side: THREE3.DoubleSide, roughness: 0.8 }));
    m.position.set(dir === "r" ? 0.85 : -0.85, 2.5 - i * 0.55, 0.1);
    m.rotation.y = i ? -0.15 : 0.12;
    m.castShadow = true;
    g.add(m);
  });
  return g;
}
function platformScale() {
  const g = new THREE3.Group, iron = mat({ color: "#2E3A35", roughness: 0.4, metalness: 0.4 }), brass = mat({ color: "#C9A13B", roughness: 0.3, metalness: 0.7 });
  box(0.9, 0.08, 0.7, brass, 0, 0.04, 0, g);
  box(0.95, 0.04, 0.75, iron, 0, 0, 0, g);
  box(0.08, 1.45, 0.08, iron, 0, 0.75, -0.3, g);
  const cv = document.createElement("canvas");
  cv.width = cv.height = 512;
  const c = cv.getContext("2d");
  const tex = new THREE3.CanvasTexture(cv);
  tex.colorSpace = THREE3.SRGBColorSpace;
  const dial = new THREE3.Mesh(new THREE3.CylinderGeometry(0.3, 0.3, 0.08, 40), [iron, new THREE3.MeshStandardMaterial({ map: tex, roughness: 0.4 }), iron]);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(0, 1.62, -0.28);
  dial.castShadow = true;
  g.add(dial);
  const ang = (v) => -Math.PI * 0.75 + v / 60 * Math.PI * 1.5;
  let lastLbs;
  g.set = (lbs) => {
    if (lbs === lastLbs)
      return;
    lastLbs = lbs;
    c.fillStyle = "#C9A13B";
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = "#FFF8E6";
    c.beginPath();
    c.arc(256, 256, 236, 0, 7);
    c.fill();
    c.strokeStyle = "#D8343F";
    c.lineWidth = 34;
    c.beginPath();
    c.arc(256, 256, 196, ang(50) - Math.PI / 2, ang(60) - Math.PI / 2);
    c.stroke();
    c.fillStyle = INK2;
    c.font = "900 40px Inter";
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (let v = 0;v <= 60; v += 5) {
      const a = ang(v) - Math.PI / 2, big = v % 10 === 0;
      c.strokeStyle = INK2;
      c.lineWidth = big ? 8 : 4;
      c.beginPath();
      c.moveTo(256 + Math.cos(a) * 214, 256 + Math.sin(a) * 214);
      c.lineTo(256 + Math.cos(a) * (big ? 176 : 192), 256 + Math.sin(a) * (big ? 176 : 192));
      c.stroke();
      if (big)
        c.fillText(String(v), 256 + Math.cos(a) * 140, 256 + Math.sin(a) * 140);
    }
    c.font = "900 30px Inter";
    c.fillStyle = "#D8343F";
    c.fillText("LIMIT", 256, 360);
    c.fillStyle = INK2;
    c.fillText("POUNDS", 256, 400);
    const a = ang(lbs) - Math.PI / 2;
    c.strokeStyle = "#B5372E";
    c.lineWidth = 12;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(256 - Math.cos(a) * 30, 256 - Math.sin(a) * 30);
    c.lineTo(256 + Math.cos(a) * 200, 256 + Math.sin(a) * 200);
    c.stroke();
    c.fillStyle = INK2;
    c.beginPath();
    c.arc(256, 256, 18, 0, 7);
    c.fill();
    tex.needsUpdate = true;
  };
  g.set(0);
  g.dial = dial;
  return g;
}
function rails(len = 200) {
  const g = new THREE3.Group, steel = mat({ color: "#6E6A6A", roughness: 0.4, metalness: 0.6 });
  [-0.72, 0.72].forEach((z) => box(len, 0.1, 0.08, steel, 0, 0.17, z, g));
  const ties = new THREE3.InstancedMesh(new THREE3.BoxGeometry(0.25, 0.1, 2.2), mat({ color: "#5A3E2A" }), Math.floor(len / 0.7)), m4 = new THREE3.Matrix4;
  for (let i = 0;i < ties.count; i++) {
    m4.makeTranslation(-len / 2 + i * 0.7, 0.07, 0);
    ties.setMatrixAt(i, m4);
  }
  ties.receiveShadow = true;
  g.add(ties);
  const bed = box(len, 0.06, 3, mat({ map: T2.dirt("#9C8A78", [len / 4, 1], false) }), 0, 0.02, 0, g);
  bed.castShadow = false;
  return g;
}
var smokeT = null;
function smokeTex() {
  if (smokeT)
    return smokeT;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 60);
  gr.addColorStop(0, "rgba(240,240,245,1)");
  gr.addColorStop(0.7, "rgba(225,225,235,0.85)");
  gr.addColorStop(1, "rgba(225,225,235,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  smokeT = new THREE3.CanvasTexture(c);
  smokeT.colorSpace = THREE3.SRGBColorSpace;
  return smokeT;
}
function train() {
  const g = new THREE3.Group, black = mat({ color: "#25242B", roughness: 0.45, metalness: 0.3 }), red = mat({ color: "#B5372E", roughness: 0.5 }), brass = mat({ color: "#C9A13B", metalness: 0.7, roughness: 0.3 });
  const loco = new THREE3.Group;
  g.add(loco);
  const boiler = cyl(0.62, 0.62, 3.4, black, 1, 1.55, 0, loco, 24);
  boiler.rotation.z = Math.PI / 2;
  [0.2, 1, 1.8].forEach((x) => {
    const b = cyl(0.64, 0.64, 0.08, brass, x, 1.55, 0, loco, 24);
    b.rotation.z = Math.PI / 2;
  });
  const front = cyl(0.5, 0.5, 0.1, mat({ color: "#3A3940" }), 2.72, 1.55, 0, loco, 24);
  front.rotation.z = Math.PI / 2;
  const lampM = new THREE3.MeshStandardMaterial({ color: "#FFF3C8", emissive: "#FFE7A0", emissiveIntensity: 1 });
  const lp = new THREE3.Mesh(new THREE3.SphereGeometry(0.16, 12, 8), lampM);
  lp.position.set(2.75, 2.3, 0);
  loco.add(lp);
  cyl(0.2, 0.32, 0.9, black, 2.2, 2.55, 0, loco);
  cyl(0.36, 0.2, 0.25, black, 2.2, 3.05, 0, loco);
  cyl(0.22, 0.22, 0.4, brass, 1.2, 2.3, 0, loco);
  box(1.6, 1.9, 1.7, red, -1.3, 1.95, 0, loco);
  box(1.9, 0.12, 1.95, black, -1.3, 2.95, 0, loco);
  [-0.86, 0.86].forEach((z) => {
    const w = new THREE3.Mesh(new THREE3.PlaneGeometry(0.7, 0.6), mat({ color: "#F2D37A", emissive: "#F2C060", emissiveIntensity: 0.25 }));
    w.position.set(-1.3, 2.2, z * 1.001);
    w.rotation.y = z > 0 ? 0 : Math.PI;
    loco.add(w);
  });
  box(4.6, 0.3, 1.5, black, 0.2, 0.75, 0, loco);
  const cc = new THREE3.Mesh(new THREE3.ConeGeometry(0.8, 0.9, 4), red);
  cc.rotation.set(0, Math.PI / 4, Math.PI / 2);
  cc.position.set(3, 0.55, 0);
  cc.scale.set(1, 1, 0.5);
  loco.add(cc);
  const wheels = [];
  [[-1.3, 0.55], [0, 0.55], [1, 0.55], [2.1, 0.38]].forEach(([x, r]) => [-0.72, 0.72].forEach((z) => {
    const w = cyl(r, r, 0.12, red, x, r + 0.2, z, loco, 20);
    w.rotation.x = Math.PI / 2;
    wheels.push(w);
    const hub = cyl(r * 0.3, r * 0.3, 0.14, brass, x, r + 0.2, z, loco, 10);
    hub.rotation.x = Math.PI / 2;
  }));
  const car = new THREE3.Group;
  car.position.x = -6.2;
  g.add(car);
  const green = mat({ color: "#2E5A44", roughness: 0.6, map: T2.planks("#2E5A44", [2, 1]) });
  box(7, 2.4, 2.2, green, 0, 2, 0, car);
  box(7.3, 0.2, 2.5, black, 0, 3.3, 0, car);
  box(7, 0.3, 1.6, black, 0, 0.75, 0, car);
  [1, -1].forEach((s) => {
    const sb = signBoard("U.S. MAIL", { w: 3.2, h: 0.55, bg: "#2E5A44", fg: "#F2D37A" });
    sb.position.set(0, 2.6, s * 1.13);
    if (s < 0)
      sb.rotation.y = Math.PI;
    car.add(sb);
    for (let x = -3;x <= 3; x += 2)
      if (Math.abs(x) > 1.5) {
        const w = new THREE3.Mesh(new THREE3.PlaneGeometry(0.7, 0.6), mat({ color: "#F2D37A", emissive: "#F2C060", emissiveIntensity: 0.3 }));
        w.position.set(x, 2, s * 1.115);
        if (s < 0)
          w.rotation.y = Math.PI;
        car.add(w);
      }
  });
  [-2.6, -1.8, 1.8, 2.6].forEach((x) => [-0.72, 0.72].forEach((z) => {
    const w = cyl(0.4, 0.4, 0.12, black, x, 0.6, z, car, 18);
    w.rotation.x = Math.PI / 2;
    wheels.push(w);
  }));
  const puffs = [];
  for (let i = 0;i < 14; i++) {
    const s = new THREE3.Sprite(new THREE3.SpriteMaterial({ map: smokeTex(), transparent: true, depthWrite: false, color: "#EEEEF4" }));
    g.add(s);
    puffs.push(s);
  }
  g.update = (t, speed = 6) => {
    wheels.forEach((w) => {
      w.rotation.y = -t * speed * 1.6;
    });
    puffs.forEach((p, i) => {
      const age = (t * 1.4 + i / puffs.length) % 1;
      const k = age;
      p.position.set(2.2 - k * speed * 0.9 - k * 1.5, 3.2 + k * 2.6, (rnd2(i) - 0.5) * k * 1.4);
      const sc = 0.5 + k * 2.4;
      p.scale.set(sc, sc, 1);
      p.material.opacity = (1 - k) * 0.9;
    });
  };
  g.update(0);
  return g;
}
function cubbies(w = 3, h = 1.8) {
  const g = new THREE3.Group, wood = mat({ map: T2.planks("#8A5A36", [1, 1]) });
  box(w, h, 0.4, mat({ color: "#4A2E1E" }), 0, h / 2, 0, g);
  const nx = Math.round(w / 0.32), ny = Math.round(h / 0.26);
  for (let i = 0;i <= nx; i++)
    box(0.03, h, 0.42, wood, -w / 2 + i * w / nx, h / 2, 0.01, g);
  for (let j = 0;j <= ny; j++)
    box(w, 0.03, 0.42, wood, 0, j * h / ny, 0.01, g);
  const lm = [mat({ color: "#FFFDF4" }), mat({ color: "#F2E6CF" }), mat({ color: "#E9D7A5" })];
  for (let i = 0;i < nx; i++)
    for (let j = 0;j < ny; j++)
      if (rnd2(i * 17 + j) > 0.35) {
        const l = box(w / nx * 0.7, h / ny * (0.4 + rnd2(i + j * 3) * 0.4), 0.02, lm[(i + j) % 3], -w / 2 + (i + 0.5) * w / nx, j * h / ny + 0.03 + h / ny * 0.25, 0.12, g);
        l.rotation.z = (rnd2(i * j) - 0.5) * 0.2;
      }
  return g;
}
function mailSack(s = 1, col = "#C9B48A") {
  const g = new THREE3.Group;
  const m = new THREE3.Mesh(new THREE3.SphereGeometry(0.4 * s, 16, 12), mat({ color: col, roughness: 1 }));
  m.scale.set(1, 1.2, 0.85);
  m.position.y = 0.42 * s;
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  const tie = cyl(0.08 * s, 0.14 * s, 0.25 * s, mat({ color: col }), 0, 0.98 * s, 0, g, 10);
  const lab = canvasTex("sacklab", 128, 64, (c) => {
    c.fillStyle = "#F2E6CF";
    c.fillRect(0, 0, 128, 64);
    c.fillStyle = "#2E4E8A";
    c.font = "900 26px Inter";
    c.textAlign = "center";
    c.fillText("U.S. MAIL", 64, 42);
  });
  const l = new THREE3.Mesh(new THREE3.PlaneGeometry(0.4 * s, 0.2 * s), mat({ map: lab }));
  l.position.set(0, 0.45 * s, 0.35 * s);
  g.add(l);
  return g;
}
function parcel(w = 0.5, h = 0.35, d = 0.4, label = true) {
  const t = canvasTex("parcel" + label, 256, 256, (c) => {
    c.fillStyle = "#C8935A";
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = "#B07A48";
    for (let i = 0;i < 30; i++)
      c.fillRect(rnd2(i) * 256, rnd2(i * 3) * 256, 40, 2);
    c.fillStyle = "#E9D7A5";
    c.fillRect(120, 0, 16, 256);
    c.fillRect(0, 120, 256, 16);
    if (label) {
      c.fillStyle = "#FFFDF4";
      c.fillRect(150, 150, 90, 70);
      c.fillStyle = "#D8343F";
      c.fillRect(214, 156, 20, 24);
    }
  });
  const g = new THREE3.Group;
  box(w, h, d, mat({ map: t }), 0, h / 2, 0, g);
  return g;
}
function desk(w = 2.2) {
  const g = new THREE3.Group, wood = mat({ map: T2.planks("#6B3E26", [1, 1]) });
  box(w, 0.08, 1, mat({ map: T2.felt("#2E5A44") }), 0, 0.84, 0, g);
  box(w + 0.1, 0.06, 1.1, wood, 0, 0.78, 0, g);
  box(0.5, 0.76, 0.95, wood, -w / 2 + 0.3, 0.38, 0, g);
  box(0.5, 0.76, 0.95, wood, w / 2 - 0.3, 0.38, 0, g);
  box(w - 1, 0.6, 0.06, wood, 0, 0.45, -0.45, g);
  return g;
}
function poster(lines = ["NOTICE"], { w = 1.6, h = 2, bg = "#F4EBD6", fg = "#1F1C33", accent = "#B5372E" } = {}) {
  const t = canvasTex("poster" + lines.join("|") + "|" + w + "|" + h + "|" + bg + "|" + fg + "|" + accent, Math.round(w * 300), Math.round(h * 300), (c, cw, ch) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = fg;
    c.lineWidth = 8;
    c.strokeRect(16, 16, cw - 32, ch - 32);
    c.textAlign = "center";
    c.textBaseline = "middle";
    let y = ch * 0.16;
    lines.forEach((l, i) => {
      const big = i === 0 || l.startsWith("!");
      const txt = l.replace(/^!/, "");
      let fs = big ? ch * 0.12 : ch * 0.065;
      c.font = `${big ? 900 : 800} ${fs}px Inter`;
      while (c.measureText(txt).width > cw * 0.84) {
        fs -= 2;
        c.font = `${big ? 900 : 800} ${fs}px Inter`;
      }
      c.fillStyle = l.startsWith("!") ? accent : fg;
      c.fillText(txt, cw / 2, y);
      y += fs * 1.35;
      if (i === 0) {
        c.fillStyle = accent;
        c.fillRect(cw * 0.2, y - fs * 0.3, cw * 0.6, 8);
        y += 24;
      }
    });
  });
  const m = new THREE3.Mesh(new THREE3.PlaneGeometry(w, h), mat({ map: t, side: THREE3.DoubleSide }));
  m.castShadow = true;
  const g = new THREE3.Group;
  g.add(m);
  g.mesh = m;
  return g;
}
function chickCrate(n = 6) {
  const g = new THREE3.Group;
  const holes = canvasTex("crate", 256, 128, (c) => {
    c.fillStyle = "#C8935A";
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = "#5A3E2A";
    for (let i = 0;i < 5; i++) {
      c.beginPath();
      c.arc(30 + i * 49, 64, 12, 0, 7);
      c.fill();
    }
    c.fillStyle = "#D8343F";
    c.font = "900 22px Inter";
    c.textAlign = "center";
    c.fillText("LIVE CHICKS", 128, 112);
    c.fillText("THIS SIDE UP", 128, 26);
  });
  const wood = mat({ color: "#C8935A" }), fm = mat({ map: holes });
  box(1, 0.36, 0.6, [wood, wood, wood, wood, fm, wood], 0, 0.18, 0, g);
  const ct = canvasTex("chick", 256, 256, (c) => {
    c.lineWidth = 9;
    c.strokeStyle = INK2;
    c.fillStyle = "#F6D54A";
    c.beginPath();
    c.ellipse(128, 160, 88, 80, 0, 0, 7);
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(128, 92, 62, 0, 7);
    c.fill();
    c.stroke();
    c.fillStyle = "#F6D54A";
    c.beginPath();
    c.moveTo(118, 32);
    c.quadraticCurveTo(128, 6, 140, 34);
    c.fill();
    c.stroke();
    c.fillStyle = INK2;
    [-1, 1].forEach((s) => {
      c.beginPath();
      c.ellipse(128 + s * 24, 86, 8, 11, 0, 0, 7);
      c.fill();
    });
    c.fillStyle = "#F2913A";
    c.beginPath();
    c.moveTo(114, 104);
    c.lineTo(142, 104);
    c.lineTo(128, 124);
    c.closePath();
    c.fill();
    c.lineWidth = 5;
    c.stroke();
    c.fillStyle = "rgba(240,120,130,0.4)";
    [-1, 1].forEach((s) => {
      c.beginPath();
      c.ellipse(128 + s * 44, 112, 12, 7, 0, 0, 7);
      c.fill();
    });
  });
  const chicks = [];
  for (let i = 0;i < n; i++) {
    const s = new THREE3.Mesh(new THREE3.PlaneGeometry(0.22, 0.22), new THREE3.MeshBasicMaterial({ map: ct, transparent: true, alphaTest: 0.1 }));
    s.position.set(-0.38 + i * 0.76 / (n - 1), 0.4, -0.05 + i % 2 * 0.1);
    g.add(s);
    chicks.push(s);
  }
  g.update = (t) => chicks.forEach((c, i) => {
    c.position.y = 0.38 + Math.max(0, Math.sin(t * 7 + i * 1.7)) * 0.07;
    c.rotation.z = Math.sin(t * 5 + i) * 0.15;
  });
  g.chicks = chicks;
  return g;
}

// src/core/world.ts
var rnd3 = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
var TEX = {};
function canvasTex(key, w, h, draw, rep = [1, 1]) {
  let t = TEX[key];
  if (!t) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    t = new THREE4.CanvasTexture(c);
    t.colorSpace = THREE4.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE4.RepeatWrapping;
    t.anisotropy = 8;
    TEX[key] = t;
  }
  const u = t.clone();
  u.repeat.set(rep[0], rep[1]);
  u.needsUpdate = true;
  return u;
}
var shade = (hex, k) => {
  const c = new THREE4.Color(hex);
  c.multiplyScalar(k);
  return "#" + c.getHexString();
};
var MATCACHE = {};
var mat = (o = {}) => {
  if (o.map || Object.values(o).some((v) => v !== null && typeof v === "object"))
    return new THREE4.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });
  const eff = { roughness: 0.85, metalness: 0, ...o };
  const key = Object.keys(eff).sort().map((k) => k + "=" + String(eff[k])).join("|");
  return MATCACHE[key] || (MATCACHE[key] = new THREE4.MeshStandardMaterial(eff));
};
var GEOCACHE2 = {};
var boxGeo2 = (w, h, d) => {
  const k = "b|" + w + "|" + h + "|" + d;
  return GEOCACHE2[k] || (GEOCACHE2[k] = new THREE4.BoxGeometry(w, h, d));
};
var cylGeo2 = (r1, r2, h, seg) => {
  const k = "c|" + r1 + "|" + r2 + "|" + h + "|" + seg;
  return GEOCACHE2[k] || (GEOCACHE2[k] = new THREE4.CylinderGeometry(r1, r2, h, seg));
};
var box2 = (w, h, d, m, x = 0, y = 0, z = 0, parent) => {
  const b = new THREE4.Mesh(boxGeo2(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = b.receiveShadow = true;
  if (parent)
    parent.add(b);
  return b;
};
var cyl2 = (r1, r2, h, m, x, y, z, parent, seg = 12) => {
  const c = new THREE4.Mesh(cylGeo2(r1, r2, h, seg), m);
  c.position.set(x, y, z);
  c.castShadow = c.receiveShadow = true;
  if (parent)
    parent.add(c);
  return c;
};
var T2 = {
  planks: (col = "#A8693E", rep = [1, 1]) => canvasTex("planks" + col, 512, 512, (g, w, h) => {
    const n = 8, ph = h / n;
    for (let i = 0;i < n; i++) {
      g.fillStyle = shade(col, 0.86 + rnd3(i * 3) * 0.24);
      g.fillRect(0, i * ph, w, ph);
      g.strokeStyle = shade(col, 0.7);
      g.globalAlpha = 0.35;
      g.lineWidth = 2;
      for (let k = 0;k < 4; k++) {
        g.beginPath();
        const y = i * ph + 8 + rnd3(i * 7 + k) * (ph - 16);
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + 6, w * 0.6, y - 6, w, y + 2);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.fillStyle = shade(col, 0.45);
      g.fillRect(0, i * ph, w, 4);
      const jx = rnd3(i * 11) * w;
      g.fillRect(jx, i * ph, 4, ph);
      g.fillStyle = shade(col, 0.5);
      [jx - 14, jx + 18].forEach((x) => {
        g.beginPath();
        g.arc(x, i * ph + ph / 2, 3, 0, 7);
        g.fill();
      });
    }
  }, rep),
  wallpaper: (col = "#9E2E3A", motif = "#B8414C", rep = [1, 1]) => canvasTex("wp" + col + motif, 256, 256, (g, w, h) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    g.fillStyle = motif;
    g.strokeStyle = motif;
    g.lineWidth = 5;
    const fleur = (x, y, s) => {
      g.save();
      g.translate(x, y);
      g.scale(s, s);
      g.beginPath();
      g.moveTo(0, -40);
      g.bezierCurveTo(18, -20, 18, 0, 0, 14);
      g.bezierCurveTo(-18, 0, -18, -20, 0, -40);
      g.fill();
      g.beginPath();
      g.arc(-22, 4, 12, 0, 7);
      g.arc(22, 4, 12, 0, 7);
      g.fill();
      g.fillRect(-3, 10, 6, 26);
      g.restore();
    };
    [[64, 64], [192, 192], [192, 64 - 256], [64, 192]].forEach(([x, y], i) => i < 2 && fleur(x, y, 0.9));
    g.globalAlpha = 0.5;
    for (let i = 0;i < 4; i++) {
      g.beginPath();
      g.arc(i % 2 ? 192 : 64, i < 2 ? 192 : 64, 6, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  }, rep),
  brick: (col = "#B5553C", rep = [1, 1]) => canvasTex("brick" + col, 512, 512, (g, w, h) => {
    g.fillStyle = shade(col, 0.6);
    g.fillRect(0, 0, w, h);
    const bh = 32, bw = 85;
    for (let r = 0;r < h / bh; r++)
      for (let c = -1;c < w / bw + 1; c++) {
        const x = c * bw + r % 2 * bw / 2;
        g.fillStyle = shade(col, 0.85 + rnd3(r * 31 + c) * 0.3);
        g.fillRect(x + 3, r * bh + 3, bw - 6, bh - 6);
      }
  }, rep),
  siding: (col = "#6FA3B8", rep = [1, 1]) => canvasTex("siding" + col, 256, 256, (g, w, h) => {
    for (let i = 0;i < 8; i++) {
      const y = i * 32;
      const gr = g.createLinearGradient(0, y, 0, y + 32);
      gr.addColorStop(0, shade(col, 1.06));
      gr.addColorStop(1, shade(col, 0.86));
      g.fillStyle = gr;
      g.fillRect(0, y, w, 32);
      g.fillStyle = shade(col, 0.6);
      g.fillRect(0, y + 30, w, 2);
    }
  }, rep),
  dirt: (col = "#C8763F", rep = [1, 1], tracks = true) => canvasTex("dirt" + col + tracks, 512, 512, (g, w, h) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0;i < 2600; i++) {
      g.fillStyle = shade(col, 0.75 + rnd3(i) * 0.5);
      g.globalAlpha = 0.5;
      g.beginPath();
      g.arc(rnd3(i * 2.1) * w, rnd3(i * 3.7) * h, 1 + rnd3(i * 5.3) * 2.5, 0, 7);
      g.fill();
    }
    g.globalAlpha = 0.18;
    g.fillStyle = shade(col, 0.6);
    if (tracks)
      [0.3, 0.38, 0.62, 0.7].forEach((x) => g.fillRect(x * w, 0, 14, h));
    g.globalAlpha = 1;
  }, rep),
  grass: (col = "#6DBB4A", rep = [1, 1]) => canvasTex("grass" + col, 512, 512, (g, w, h) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0;i < 5000; i++) {
      const x = rnd3(i * 1.3) * w, y = rnd3(i * 2.9) * h;
      g.strokeStyle = shade(col, 0.7 + rnd3(i * 7.7) * 0.6);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd3(i) - 0.5) * 6, y - 6 - rnd3(i * 9) * 8);
      g.stroke();
    }
  }, rep),
  sand: (col = "#E3C078", rep = [1, 1]) => canvasTex("sand" + col, 512, 512, (g, w, h) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0;i < 3200; i++) {
      g.fillStyle = shade(col, 0.78 + rnd3(i) * 0.45);
      g.globalAlpha = 0.5;
      g.beginPath();
      g.arc(rnd3(i * 2.3) * w, rnd3(i * 3.1) * h, 1 + rnd3(i * 5.7) * 2, 0, 7);
      g.fill();
    }
    g.globalAlpha = 0.16;
    g.strokeStyle = shade(col, 0.68);
    g.lineWidth = 3;
    for (let r = 0;r < 7; r++) {
      g.beginPath();
      for (let x = 0;x <= w; x += 16) {
        const y = 30 + r * 70 + Math.sin(x * 0.05 + r * 2.2) * 7;
        x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }, rep),
  snow: (col = "#F4F8FC", rep = [1, 1]) => canvasTex("snow" + col, 512, 512, (g, w, h) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0;i < 2400; i++) {
      g.fillStyle = shade(col, 0.9 + rnd3(i) * 0.09);
      g.globalAlpha = 0.55;
      g.beginPath();
      g.arc(rnd3(i * 1.9) * w, rnd3(i * 2.7) * h, 1 + rnd3(i * 4.3) * 3, 0, 7);
      g.fill();
    }
    g.globalAlpha = 0.1;
    g.fillStyle = "#9FB8D8";
    for (let i = 0;i < 260; i++) {
      g.beginPath();
      g.arc(rnd3(i * 3.3) * w, rnd3(i * 6.1) * h, 1.5 + rnd3(i * 2.2) * 2.5, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = "#FFFFFF";
    for (let i = 0;i < 130; i++)
      g.fillRect(rnd3(i * 7.7) * w, rnd3(i * 8.3) * h, 2.5, 2.5);
  }, rep),
  felt: (col = "#1F5A45") => canvasTex("felt" + col, 256, 256, (g, w, h) => {
    g.fillStyle = col;
    g.fillRect(0, 0, w, h);
    for (let i = 0;i < 3000; i++) {
      g.fillStyle = shade(col, 0.85 + rnd3(i) * 0.3);
      g.fillRect(rnd3(i * 3) * w, rnd3(i * 7) * h, 2, 2);
    }
  })
};
function facade(name, { wall = "#C9603F", kind = "brick", trim = "#F2E6CF", sign = "#2E4E3F", signText = "#F2D37A", awning = null, w = 5, h = 7, seed = 1 } = {}) {
  const px = 110, cw = Math.round(w * px), ch = Math.round(h * px);
  return canvasTex("fac" + name + wall + w + h + seed, cw, ch, (g) => {
    if (kind === "brick") {
      const b = T2.brick(wall).image;
      for (let y = 0;y < ch; y += 512)
        for (let x = 0;x < cw; x += 512)
          g.drawImage(b, x, y);
    } else {
      const b = T2.siding(wall).image;
      for (let y = 0;y < ch; y += 256)
        for (let x = 0;x < cw; x += 256)
          g.drawImage(b, x, y);
    }
    g.fillStyle = trim;
    g.fillRect(0, 0, cw, 40);
    g.fillStyle = shade(trim, 0.7);
    g.fillRect(0, 40, cw, 10);
    for (let x = 10;x < cw; x += 34) {
      g.fillStyle = trim;
      g.fillRect(x, 50, 16, 16);
    }
    const nw = Math.max(2, Math.round(w / 1.6)), ww = cw / nw;
    for (let i = 0;i < nw; i++) {
      const x = i * ww + ww * 0.22, y = ch * 0.16, wd = ww * 0.56, ht = ch * 0.22;
      g.fillStyle = trim;
      g.fillRect(x - 10, y - 14, wd + 20, ht + 28);
      const gr = g.createLinearGradient(x, y, x + wd, y + ht);
      gr.addColorStop(0, "#7FB3D8");
      gr.addColorStop(0.5, "#3F6E9A");
      gr.addColorStop(1, "#2B4A70");
      g.fillStyle = gr;
      g.fillRect(x, y, wd, ht);
      g.fillStyle = "rgba(255,255,255,0.35)";
      g.beginPath();
      g.moveTo(x + wd * 0.1, y + ht);
      g.lineTo(x + wd * 0.45, y);
      g.lineTo(x + wd * 0.6, y);
      g.lineTo(x + wd * 0.25, y + ht);
      g.fill();
      g.fillStyle = trim;
      g.fillRect(x + wd / 2 - 4, y, 8, ht);
      g.fillRect(x, y + ht / 2 - 4, wd, 8);
      if (rnd3(seed * 13 + i) > 0.5) {
        g.fillStyle = shade(wall, 0.8);
        g.fillRect(x, y, wd, ht * 0.35);
      }
    }
    const sy = ch * 0.47, sh = ch * 0.1;
    g.fillStyle = sign;
    g.fillRect(cw * 0.06, sy, cw * 0.88, sh);
    g.strokeStyle = signText;
    g.lineWidth = 5;
    g.strokeRect(cw * 0.06 + 8, sy + 8, cw * 0.88 - 16, sh - 16);
    g.fillStyle = signText;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let fs = sh * 0.56;
    g.font = `700 ${fs}px Caladea, Georgia, serif`;
    while (g.measureText(name).width > cw * 0.78 && fs > 10) {
      fs -= 2;
      g.font = `700 ${fs}px Caladea, Georgia, serif`;
    }
    g.fillText(name, cw / 2, sy + sh / 2 + 2);
    const by = sy + sh + 16, bh = ch - by;
    g.fillStyle = shade(trim, 0.9);
    g.fillRect(0, by, cw, bh);
    const dw = cw * 0.2, dx = rnd3(seed) > 0.5 ? cw * 0.08 : cw * 0.72;
    g.fillStyle = "#5A3A26";
    g.fillRect(dx, by + 14, dw, bh - 14);
    g.fillStyle = "#3F6E9A";
    g.fillRect(dx + 12, by + 30, dw - 24, bh * 0.4);
    g.fillStyle = "#E8C060";
    g.beginPath();
    g.arc(dx + dw - 18, by + bh * 0.62, 6, 0, 7);
    g.fill();
    const wx = dx < cw / 2 ? dx + dw + 20 : cw * 0.06, wwid = cw * 0.66 - 20;
    const gr = g.createLinearGradient(wx, by, wx + wwid, by + bh);
    gr.addColorStop(0, "#9CC7E4");
    gr.addColorStop(0.45, "#4C7FA8");
    gr.addColorStop(1, "#2A4565");
    g.fillStyle = "#4A2E1E";
    g.fillRect(wx - 8, by + 14, wwid + 16, bh * 0.7 + 16);
    g.fillStyle = gr;
    g.fillRect(wx, by + 22, wwid, bh * 0.7);
    for (let i = 0;i < 5; i++) {
      g.fillStyle = ["#E7B04A", "#D8584A", "#7DB36A", "#F2E6CF", "#8A6FC0"][(i + seed) % 5];
      g.fillRect(wx + 16 + i * (wwid - 32) / 5, by + bh * 0.55, (wwid - 32) / 5 - 10, bh * 0.2);
    }
    g.fillStyle = "rgba(255,255,255,0.3)";
    g.beginPath();
    g.moveTo(wx + wwid * 0.15, by + 22 + bh * 0.7);
    g.lineTo(wx + wwid * 0.4, by + 22);
    g.lineTo(wx + wwid * 0.52, by + 22);
    g.lineTo(wx + wwid * 0.27, by + 22 + bh * 0.7);
    g.fill();
    if (awning) {
      const ay = by - 4;
      for (let x = 0, i = 0;x < cw; x += 40, i++) {
        g.fillStyle = i % 2 ? "#F4EFE4" : awning;
        g.fillRect(x, ay, 40, 46);
        g.beginPath();
        g.arc(x + 20, ay + 46, 20, 0, Math.PI);
        g.fill();
      }
    }
  });
}
function signBoard(text, { w = 2, h = 0.5, bg = "#2E4E3F", fg = "#F2D37A", font = "Caladea" } = {}) {
  const t = canvasTex("sign" + text + bg + fg + w + h, Math.round(w * 200), Math.round(h * 200), (g, cw, ch) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = fg;
    g.lineWidth = 6;
    g.strokeRect(10, 10, cw - 20, ch - 20);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let fs = ch * 0.5;
    g.font = `700 ${fs}px ${font}, Georgia, serif`;
    while (g.measureText(text).width > cw * 0.86) {
      fs -= 2;
      g.font = `700 ${fs}px ${font}, Georgia, serif`;
    }
    g.fillText(text, cw / 2, ch / 2 + 3);
  });
  const m = new THREE4.Mesh(new THREE4.BoxGeometry(w, h, 0.05), [mat({ color: shade(bg, 0.7) }), mat({ color: shade(bg, 0.7) }), mat({ color: shade(bg, 0.7) }), mat({ color: shade(bg, 0.7) }), mat({ map: t }), mat({ color: shade(bg, 0.7) })]);
  m.castShadow = true;
  return m;
}
function sky(scene, { top = "#3D8EE0", horizon = "#BFE4F7", ground = "#BFE4F7", r = 380 } = {}) {
  const m = new THREE4.ShaderMaterial({
    side: THREE4.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    uniforms: { top: { value: new THREE4.Color(top) }, hor: { value: new THREE4.Color(horizon) }, gnd: { value: new THREE4.Color(ground) } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top, hor, gnd; varying vec3 vP; void main(){ float y = vP.y; vec3 c = y > 0.0 ? mix(hor, top, pow(clamp(y * 1.6, 0.0, 1.0), 0.7)) : gnd; gl_FragColor = vec4(c, 1.0); }"
  });
  const s = new THREE4.Mesh(new THREE4.SphereGeometry(r, 32, 16), m);
  s.renderOrder = -10;
  scene.add(s);
  return s;
}
var cloudT = null;
function cloudTex() {
  if (cloudT)
    return cloudT;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  const puffs = [[110, 175, 58], [185, 140, 80], [285, 118, 96], [380, 150, 70], [250, 178, 70], [440, 180, 44], [70, 190, 36]];
  g.filter = "blur(3px)";
  g.fillStyle = "#B9CCE6";
  puffs.forEach(([x, y, r]) => {
    g.beginPath();
    g.arc(x + 4, y + 14, r, 0, 7);
    g.fill();
  });
  g.fillStyle = "#FFFFFF";
  puffs.forEach(([x, y, r]) => {
    g.beginPath();
    g.arc(x - 2, y - 2, r * 0.92, 0, 7);
    g.fill();
  });
  g.globalCompositeOperation = "destination-out";
  g.filter = "blur(10px)";
  g.fillRect(0, 214, 512, 60);
  cloudT = new THREE4.CanvasTexture(c);
  cloudT.colorSpace = THREE4.SRGBColorSpace;
  return cloudT;
}
function clouds(scene, list, tint = "#FFFFFF") {
  const out = [];
  list.forEach(([x, y, z, s]) => {
    const sp = new THREE4.Sprite(new THREE4.SpriteMaterial({ map: cloudTex(), color: tint, fog: false, toneMapped: false, depthWrite: false }));
    sp.position.set(x, y, z);
    sp.scale.set(s * 2, s, 1);
    scene.add(sp);
    out.push(sp);
  });
  return out;
}
function sunlight(scene, E, { col = "#FFF0D6", i = 2.6, pos = [6, 10, 6], target = [0, 0, 0], box = 12, sky = "#CFE6FF", ground = "#C48A5A", hemi = 1.25, env = 0.25 } = {}) {
  scene.environment = E.envMap;
  scene.environmentIntensity = env;
  const r = lightRig(scene, { key: col, keyI: i, keyPos: pos, target, shadowBox: box, rimCol: "#FFFFFF", rimI: 0.4, sky, ground, hemiI: hemi });
  r.key.shadow.camera.far = 80;
  r.key.shadow.bias = -0.0006;
  r.key.shadow.camera.updateProjectionMatrix();
  return r;
}
function hills(scene, { col = "#79C25A", z = -90, list } = {}) {
  const g = new THREE4.Group;
  scene.add(g);
  (list || [[-40, z, 34, 12], [10, z - 10, 46, 16], [60, z + 4, 36, 11], [-90, z + 10, 40, 10]]).forEach(([x, zz, r, h], i) => {
    const m = new THREE4.Mesh(new THREE4.SphereGeometry(1, 32, 16), mat({ color: shade(col, 0.92 + rnd3(i) * 0.16), map: T2.grass(col, [6, 3]) }));
    m.scale.set(r, h, r * 0.6);
    m.position.set(x, -h * 0.25, zz);
    g.add(m);
    for (let k = 0;k < 6; k++) {
      const a = rnd3(i * 9 + k) * 2 - 1;
      const t = tree(0.5 + rnd3(k) * 0.4);
      t.traverse((o) => {
        if (o.isMesh)
          o.castShadow = false;
      });
      t.position.set(x + a * r * 0.6, h * (0.75 - Math.abs(a) * 0.45) - 1, zz + r * 0.25);
      t.scale.multiplyScalar(2.2);
      g.add(t);
    }
  });
  return g;
}
function tree(s = 1, col = "#4E9A3C", kind = "round") {
  const g = new THREE4.Group;
  cyl2(0.12 * s, 0.18 * s, 1.6 * s, mat({ color: "#7A5234" }), 0, 0.8 * s, 0, g);
  const lm = mat({ color: col });
  if (kind === "pine") {
    [[1.15, 1.9], [0.85, 2.75], [0.55, 3.55]].forEach(([r, y], i) => {
      const c = new THREE4.Mesh(new THREE4.ConeGeometry(r * s, 1.7 * s, 10), mat({ color: shade(col, 0.88 + i * 0.09) }));
      c.position.y = y * s;
      c.castShadow = true;
      g.add(c);
    });
    return g;
  }
  if (kind === "cypress") {
    const c = new THREE4.Mesh(new THREE4.SphereGeometry(1, 16, 12), lm);
    c.scale.set(0.7 * s, 2.6 * s, 0.7 * s);
    c.position.y = 3.2 * s;
    c.castShadow = true;
    g.add(c);
  } else
    [[0, 2.3, 0, 1], [0.6, 2, 0.2, 0.75], [-0.6, 2, -0.1, 0.8], [0.1, 2.9, -0.2, 0.75], [0.2, 2.2, 0.6, 0.7]].forEach(([x, y, z, r], i) => {
      const m = new THREE4.Mesh(new THREE4.IcosahedronGeometry(r * s, 2), mat({ color: shade(col, 0.9 + rnd3(i) * 0.2) }));
      m.position.set(x * s, y * s, z * s);
      m.castShadow = true;
      g.add(m);
    });
  return g;
}
function pole(h = 7) {
  const g = new THREE4.Group, w = mat({ color: "#6E4E36" });
  cyl2(0.09, 0.12, h, w, 0, h / 2, 0, g, 8);
  box2(1.8, 0.1, 0.1, w, 0, h - 0.6, 0, g);
  box2(1.2, 0.08, 0.08, w, 0, h - 1.1, 0, g);
  [-0.8, -0.3, 0.3, 0.8].forEach((x) => {
    const ins = cyl2(0.03, 0.03, 0.12, mat({ color: "#CFE3E8" }), x, h - 0.5, 0, g, 6);
    ins.castShadow = false;
  });
  return g;
}
function wire(a, b, sag = 0.6, col = "#2A2A33") {
  const pts = [];
  for (let i = 0;i <= 20; i++) {
    const t = i / 20;
    const p = new THREE4.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  const m = new THREE4.Mesh(new THREE4.TubeGeometry(new THREE4.CatmullRomCurve3(pts), 20, 0.015, 4), new THREE4.MeshBasicMaterial({ color: col }));
  return m;
}
function lamp() {
  const g = new THREE4.Group, m = mat({ color: "#2E3A35", metalness: 0.3, roughness: 0.5 });
  cyl2(0.05, 0.07, 3.2, m, 0, 1.6, 0, g, 8);
  cyl2(0.18, 0.1, 0.3, m, 0, 3.3, 0, g, 8);
  const b = new THREE4.Mesh(new THREE4.SphereGeometry(0.14, 12, 8), new THREE4.MeshStandardMaterial({ color: "#FFF3C8", emissive: "#FFE7A0", emissiveIntensity: 0.6 }));
  b.position.y = 3.15;
  g.add(b);
  return g;
}
function barrel() {
  const g = new THREE4.Group;
  cyl2(0.33, 0.33, 0.8, mat({ color: "#9A6337", map: T2.planks("#9A6337") }), 0, 0.4, 0, g, 16);
  [0.12, 0.68].forEach((y) => cyl2(0.345, 0.345, 0.05, mat({ color: "#3A3A3F", metalness: 0.4 }), 0, y, 0, g, 16));
  return g;
}
function crate(s = 0.6) {
  const g = new THREE4.Group;
  box2(s, s, s, mat({ map: T2.planks("#B07A48", [0.5, 0.5]) }), 0, s / 2, 0, g);
  return g;
}
function car(col = "#2C3A4A") {
  const g = new THREE4.Group, m = mat({ color: col, roughness: 0.4, metalness: 0.2 }), dark = mat({ color: "#1E1E24", roughness: 0.6 });
  box2(1.5, 0.5, 3.2, m, 0, 0.75, 0, g);
  box2(1.3, 0.8, 1.4, m, 0, 1.4, -0.3, g);
  box2(1.2, 0.5, 0.05, mat({ color: "#9CC7E4", roughness: 0.1 }), 0, 1.5, 0.41, g);
  [[-0.78, 1.1], [0.78, 1.1], [-0.78, -1.1], [0.78, -1.1]].forEach(([x, z]) => {
    const w = cyl2(0.36, 0.36, 0.22, dark, x, 0.36, z, g, 16);
    w.rotation.z = Math.PI / 2;
    const hub = cyl2(0.12, 0.12, 0.24, mat({ color: "#D9D2C2" }), x, 0.36, z, g, 10);
    hub.rotation.z = Math.PI / 2;
  });
  [-0.5, 0.5].forEach((x) => {
    const l = new THREE4.Mesh(new THREE4.SphereGeometry(0.12, 10, 8), mat({ color: "#FFF3C8", emissive: "#FFE7A0", emissiveIntensity: 0.3 }));
    l.position.set(x, 0.95, 1.62);
    g.add(l);
  });
  return g;
}
function fence(len = 10, col = "#F4EFE4") {
  const g = new THREE4.Group, m = mat({ color: col });
  for (let x = 0;x <= len; x += 1.5)
    box2(0.1, 1, 0.1, m, x, 0.5, 0, g);
  [0.45, 0.85].forEach((y) => box2(len, 0.08, 0.06, m, len / 2, y, 0, g));
  return g;
}
function bunting(a, b, cols = ["#D8343F", "#F4EFE4", "#3C6FB6", "#F2C230"]) {
  const g = new THREE4.Group;
  g.add(wire(a, b, 0.5, "#3A2A2A"));
  const n = Math.round(a.distanceTo(b) / 0.5);
  for (let i = 1;i < n; i++) {
    const t = i / n, p = new THREE4.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(t * Math.PI) * 0.5;
    const tri = new THREE4.Mesh(new THREE4.BufferGeometry().setFromPoints([new THREE4.Vector3(-0.16, 0, 0), new THREE4.Vector3(0.16, 0, 0), new THREE4.Vector3(0, -0.32, 0)]), new THREE4.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE4.DoubleSide }));
    tri.position.copy(p);
    tri.lookAt(p.x + (b.z - a.z), p.y, p.z - (b.x - a.x));
    g.add(tri);
  }
  return g;
}
var LOOKS = [
  { body: "#5C8FD6", hat: "bowler", hatCol: "#3B3346" },
  { body: "#E8734A", hat: "cap", hatCol: "#6E8A4F" },
  { body: "#F2B8C6", hat: "flower", pattern: "apron" },
  { body: "#9BC46A", hat: "boater", hatCol: "#E8C77A" },
  { body: "#8C6FC9", hat: "tophat", hatCol: "#2A2638" },
  { body: "#F2C230", hat: "beanie", hatCol: "#D8343F", pattern: "overalls" },
  { body: "#4FB3A9", hat: "none", neck: "tie" },
  { body: "#D8584A", hat: "cap", hatCol: "#3B3346", pattern: "stripes" }
];
function extras(scene, spots, moodFn) {
  return spots.map(([x, z, k, mood], i) => {
    const p = new Toon(LOOKS[(k ?? i) % LOOKS.length], { height: 1.7, res: 0.5 });
    p.set({ mood: mood || "neutral", armL: [8, 6], armR: [8, 6] });
    p.at(x, 0, z);
    scene.add(p.group);
    return p;
  });
}
var SHOPS = [
  ["BAKERY", "#C9603F", "brick", "#D8343F"],
  ["GENERAL STORE", "#6FA3B8", "wood", null],
  ["BARBER", "#E3C16F", "wood", "#3C6FB6"],
  ["GRAND HOTEL", "#9E4A3A", "brick", null],
  ["POST OFFICE", "#7FA36A", "wood", null],
  ["TAILOR", "#B98ACF", "wood", "#2E4E3F"],
  ["HARDWARE", "#B5553C", "brick", "#F2C230"],
  ["CAFE", "#E58A6A", "wood", "#2E4E3F"],
  ["BANK", "#C7B79A", "brick", null],
  ["PHARMACY", "#5FA39A", "wood", "#D8343F"],
  ["SHOES", "#D9A34A", "wood", null],
  ["THEATER", "#A3485A", "brick", "#F2C230"]
];
function mainStreet(E, { len = 70, people = true, cars = true, dusk = false, shops = SHOPS } = {}) {
  const buildings = [];
  const scene = new THREE4.Scene;
  sky(scene, dusk ? { top: "#3B3F8F", horizon: "#F59C6B" } : {});
  const sun = sunlight(scene, E, dusk ? { col: "#FFB27A", i: 2, pos: [-8, 5, -14], sky: "#B9A2D8", ground: "#7A4A3A", hemi: 0.9 } : { pos: [9, 13, 5], box: 16 });
  clouds(scene, [[-30, 26, -100, 16], [20, 34, -110, 20], [55, 22, -90, 12], [-60, 30, -80, 14], [5, 20, -70, 9]], dusk ? "#FFC9B0" : "#FFFFFF");
  hills(scene, { z: -len - 30 });
  const road = new THREE4.Mesh(new THREE4.PlaneGeometry(8, len + 40), mat({ map: T2.dirt("#C98A52", [2, (len + 40) / 8]) }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -len / 2 + 10);
  road.receiveShadow = true;
  scene.add(road);
  const ground = new THREE4.Mesh(new THREE4.PlaneGeometry(300, 300), mat({ map: T2.grass("#79C25A", [60, 60]) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);
  [-1, 1].forEach((s) => {
    const walk = box2(2.2, 0.18, len + 20, mat({ map: T2.planks("#A8693E", [(len + 20) / 3, 1]) }), s * 5.1, 0.09, -len / 2 + 5, scene);
    walk.material.map.rotation = Math.PI / 2;
    let z = 8, k = s > 0 ? 0 : 5;
    while (z > -len) {
      const [name, wall, kind, aw] = shops[k % shops.length];
      const w = 5 + rnd3(k) * 2.5, h = 6 + rnd3(k * 3) * 3.5;
      k++;
      const front = mat({ map: facade(name, { wall, kind, awning: aw, w, h, seed: k }) }), side = mat({ color: shade(wall, 0.85) });
      const b = new THREE4.Mesh(new THREE4.BoxGeometry(6, h, w), s < 0 ? [front, side, side, side, side, side] : [side, front, side, side, side, side]);
      b.position.set(s * 9.2, h / 2, z - w / 2);
      b.castShadow = b.receiveShadow = true;
      scene.add(b);
      buildings.push({ name, side: s, z: z - w / 2, w, h, x: s * 6.2 });
      if (aw) {
        const a = box2(1.4, 0.06, w - 0.4, mat({ color: aw }), s * 5.6, 2.9, z - w / 2, scene);
        a.rotation.z = s * 0.35;
      }
      z -= w + 0.15;
    }
    for (let zz = 4;zz > -len; zz -= 12) {
      const p = pole(7.5);
      p.position.set(s * 4.4, 0, zz);
      scene.add(p);
    }
    for (let zz = -2;zz > -len; zz -= 16) {
      const l = lamp();
      l.position.set(s * 4.3, 0.18, zz);
      scene.add(l);
    }
  });
  for (let zz = 4;zz > -len + 12; zz -= 12)
    [-1, 1].forEach((s) => [-0.8, -0.3, 0.3, 0.8].forEach((dx) => scene.add(wire(new THREE4.Vector3(s * 4.4 + dx, 6.95, zz), new THREE4.Vector3(s * 4.4 + dx, 6.95, zz - 12), 0.45))));
  for (let zz = -6;zz > -len; zz -= 22)
    scene.add(bunting(new THREE4.Vector3(-4.4, 6.2, zz), new THREE4.Vector3(4.4, 6.2, zz - 2)));
  [[-4.6, -3], [4.7, -9], [-4.8, -20], [4.6, -27]].forEach(([x, z], i) => {
    const o = i % 2 ? barrel() : crate();
    o.position.set(x, 0.18, z);
    scene.add(o);
  });
  const carsList = [];
  if (cars)
    [[2, -14, "#2C3A4A"], [-2, -30, "#7A2E2E"], [2, -44, "#2E5A44"]].forEach(([x, z, c]) => {
      const v = car(c);
      v.position.set(x, 0, z);
      if (x < 0)
        v.rotation.y = Math.PI;
      scene.add(v);
      carsList.push(v);
    });
  const crowd = people ? extras(scene, [[-5.3, -6], [5, -10, 2], [-5, -15], [5.4, -18, 4], [-5.4, -24, 3], [4.9, -31, 5], [-5, -36, 6], [5.3, -42, 7], [-5.2, -48, 1]]) : [];
  if (dusk)
    crowd.forEach((p) => p.tint("#D9B9C9"));
  return { scene, sun, people: crowd, cars: carsList, buildings, faceAll(cam) {
    crowd.forEach((p) => p.face(cam));
  } };
}
var INTERIOR_PRESETS = {
  shop: { wall: "#9E2E3A", motif: "#B8414C", floor: "#A8693E", signText: "NO CREDIT · CASH ONLY", counterOn: true, picture: true },
  home: { wall: "#7FA36A", motif: "#93B584", floor: "#8A5A36", signText: null, counterOn: false, picture: true },
  office: { wall: "#5F7A8A", motif: "#72909E", floor: "#A8693E", signText: "OFFICE", counterOn: true, picture: false },
  classroom: { wall: "#C9A86A", motif: "#D8BC82", floor: "#A8693E", signText: null, counterOn: false, picture: true }
};
function interior(E, opts = {}) {
  const P = INTERIOR_PRESETS[opts.preset ?? "shop"];
  const w = opts.w ?? 8, depth = opts.depth ?? 7, h = opts.h ?? 4.2, ceiling = opts.ceiling ?? "#24524A";
  const view = opts.view ?? null, bulbs = opts.bulbs ?? true, litter = opts.litter ?? true;
  const wall = opts.wall ?? P.wall, motif = opts.motif ?? P.motif, floor = opts.floor ?? P.floor;
  const signText = opts.signText !== undefined ? opts.signText : P.signText;
  const picture = opts.picture !== undefined ? opts.picture : P.picture;
  const counterOn = opts.counterOn !== undefined ? opts.counterOn : P.counterOn;
  const scene = new THREE4.Scene;
  scene.background = new THREE4.Color("#1A1418");
  scene.environment = E.envMap;
  scene.environmentIntensity = 0.35;
  const fl = new THREE4.Mesh(new THREE4.PlaneGeometry(w, depth + 2), mat({ map: T2.planks(floor, [w / 2.5, (depth + 2) / 2.5]) }));
  fl.rotation.x = -Math.PI / 2;
  fl.position.z = -depth / 2 + 1;
  fl.receiveShadow = true;
  scene.add(fl);
  fl.material.map.rotation = Math.PI / 2;
  const wp = (len) => mat({ map: T2.wallpaper(wall, motif, [len / 1.4, h / 1.4]) });
  const wain = (len) => mat({ map: T2.planks("#6B3E26", [len / 2, 0.5]) });
  const ww = 3.2, wh = 1.9, wy = 1.1;
  const back = new THREE4.Group;
  back.position.z = -depth;
  scene.add(back);
  box2((w - ww) / 2, h, 0.2, wp((w - ww) / 2), -(w + ww) / 4, h / 2, 0, back);
  box2((w - ww) / 2, h, 0.2, wp((w - ww) / 2), (w + ww) / 4, h / 2, 0, back);
  box2(ww, wy, 0.2, wain(ww), 0, wy / 2, 0, back);
  box2(ww, h - wy - wh, 0.2, wp(ww), 0, h - (h - wy - wh) / 2, 0, back);
  const frameM = mat({ color: "#2F5C52" });
  box2(ww + 0.2, 0.14, 0.3, frameM, 0, wy, 0.05, back);
  box2(ww + 0.2, 0.14, 0.3, frameM, 0, wy + wh, 0.05, back);
  box2(0.12, wh, 0.3, frameM, -ww / 2, wy + wh / 2, 0.05, back);
  box2(0.12, wh, 0.3, frameM, ww / 2, wy + wh / 2, 0.05, back);
  box2(0.06, wh, 0.1, frameM, 0, wy + wh / 2, 0.05, back);
  const viewPlane = new THREE4.Mesh(new THREE4.PlaneGeometry(ww * 2.6, wh * 2.6), new THREE4.MeshBasicMaterial({ color: "#BFE4F7", toneMapped: false }));
  viewPlane.position.set(0, wy + wh / 2, -2.5);
  back.add(viewPlane);
  if (view) {
    viewPlane.material.map = view;
    viewPlane.material.color.set("#FFFFFF");
  }
  [-1, 1].forEach((s) => {
    const sw = box2(0.2, h, depth + 2, wp(depth + 2), s * w / 2, h / 2, -depth / 2 + 1, scene);
    sw.material.map.repeat.set((depth + 2) / 1.4, h / 1.4);
  });
  [-1, 1].forEach((s) => box2(0.24, 1, depth + 2, wain(depth + 2), s * (w / 2 - 0.02), 0.5, -depth / 2 + 1, scene));
  box2((w - ww) / 2, 1, 0.24, wain(2), -(w + ww) / 4, 0.5, -depth + 0.02, scene);
  box2((w - ww) / 2, 1, 0.24, wain(2), (w + ww) / 4, 0.5, -depth + 0.02, scene);
  const ceil = box2(w, 0.2, depth + 2, mat({ map: T2.wallpaper(ceiling, shade(ceiling, 1.25), [w / 1.2, (depth + 2) / 1.2]) }), 0, h + 0.1, -depth / 2 + 1, scene);
  box2(w, 0.16, 0.3, mat({ color: "#E8DCC0" }), 0, h - 0.08, -depth + 0.1, scene);
  const counter = new THREE4.Group;
  counter.position.set(w / 2 - 1.3, 0, -depth / 2 + 0.6);
  if (counterOn)
    scene.add(counter);
  box2(1, 1.1, depth - 1.5, mat({ map: T2.planks("#7A3E24", [1, 2]) }), 0, 0.55, 0, counter);
  box2(1.2, 0.08, depth - 1.3, mat({ map: T2.felt("#1F5A45") }), 0, 1.14, 0, counter);
  box2(0.1, 0.06, depth - 1.3, mat({ color: "#C9A13B", metalness: 0.6, roughness: 0.3 }), -0.62, 1.12, 0, counter);
  const pic = canvasTex("pic", 256, 200, (g) => {
    g.fillStyle = "#E9DCC0";
    g.fillRect(0, 0, 256, 200);
    g.strokeStyle = "#3A2A22";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(40, 140);
    g.quadraticCurveTo(90, 60, 140, 120);
    g.quadraticCurveTo(170, 80, 220, 140);
    g.stroke();
    g.fillStyle = "#C9603F";
    g.beginPath();
    g.arc(190, 60, 22, 0, 7);
    g.fill();
  });
  if (picture) {
    const pf = box2(0.9, 0.7, 0.05, [mat({ color: "#C9A13B" }), mat({ color: "#C9A13B" }), mat({ color: "#C9A13B" }), mat({ color: "#C9A13B" }), mat({ map: pic }), mat({ color: "#C9A13B" })], -w / 2 + 0.13, 2.4, -depth / 2, scene);
    pf.rotation.y = Math.PI / 2;
  }
  if (signText) {
    const sb = signBoard(signText, { w: 2.2, h: 0.4, bg: "#3A2A2A", fg: "#F2E6CF" });
    sb.position.set(w / 2 - 0.13, 2.9, -depth / 2 + 0.6);
    sb.rotation.y = -Math.PI / 2;
    scene.add(sb);
  }
  const sun = new THREE4.DirectionalLight("#FFE4B8", 2.4);
  sun.position.set(-2, 6, -depth - 6);
  sun.target.position.set(0.5, 0, -1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 30 });
  sun.shadow.bias = -0.0006;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  scene.add(new THREE4.HemisphereLight("#FFE9D2", "#5A3A2A", 1.1));
  const fill = new THREE4.PointLight("#FFD9A8", 6, 12, 1.4);
  fill.position.set(0, 3.2, -1);
  scene.add(fill);
  const bulbLights = [];
  if (bulbs)
    [[-1.5, -2.2], [1.6, -4.5]].forEach(([x, z]) => {
      const cord = cyl2(0.008, 0.008, 1, new THREE4.MeshBasicMaterial({ color: "#C9A13B" }), x, h - 0.5, z, scene, 4);
      const b = new THREE4.Mesh(new THREE4.SphereGeometry(0.1, 12, 8), new THREE4.MeshStandardMaterial({ color: "#FFF6DA", emissive: "#FFE7A0", emissiveIntensity: 2.2 }));
      b.position.set(x, h - 1.05, z);
      scene.add(b);
      const pl = new THREE4.PointLight("#FFD9A0", 3, 6, 1.6);
      pl.position.set(x, h - 1.15, z);
      scene.add(pl);
      bulbLights.push(pl);
    });
  const slips = new THREE4.InstancedMesh(new THREE4.PlaneGeometry(0.16, 0.1), new THREE4.MeshStandardMaterial({ color: "#F2E6CF", side: THREE4.DoubleSide }), 140);
  const m4 = new THREE4.Matrix4, q = new THREE4.Quaternion, e = new THREE4.Euler;
  for (let i = 0;i < 140; i++) {
    e.set(-Math.PI / 2, 0, rnd3(i * 3) * 6.3);
    q.setFromEuler(e);
    m4.compose(new THREE4.Vector3((rnd3(i) - 0.5) * (w - 1), 0.005 + i * 0.00005, -rnd3(i * 7) * depth + 0.8), q, new THREE4.Vector3(1, 1, 1));
    slips.setMatrixAt(i, m4);
    slips.setColorAt(i, new THREE4.Color(["#F2E6CF", "#E9D7A5", "#F4C7B0", "#CFE3D0"][i % 4]));
  }
  slips.receiveShadow = true;
  if (litter)
    scene.add(slips);
  return { scene, sun: { key: sun, fills: [fill, ...bulbLights] }, counter, window: viewPlane, w, depth, h };
}
function meadow(E, { sunset = false, flowers = true, fenceOn = true, treesOn = true } = {}) {
  const scene = new THREE4.Scene;
  sky(scene, sunset ? { top: "#5B4FA8", horizon: "#FF9E6E" } : { top: "#3D8EE0", horizon: "#CBEAF8" });
  const sun = sunlight(scene, E, sunset ? { col: "#FFB27A", i: 2.4, pos: [-12, 4, -18], sky: "#C9A6E0", ground: "#6A4A3A", hemi: 1, box: 14 } : { pos: [8, 12, 6], box: 14 });
  clouds(scene, [[-30, 22, -90, 14], [25, 30, -100, 18], [60, 18, -80, 11], [-5, 16, -60, 8]], sunset ? "#FFB8A0" : "#FFFFFF");
  const geo = new THREE4.PlaneGeometry(200, 200, 100, 100);
  const p = geo.attributes.position;
  for (let i = 0;i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setZ(i, Math.sin(x * 0.08) * 0.6 + Math.cos(y * 0.06 + 1) * 0.8 + (Math.abs(x) < 6 && Math.abs(y) < 10 ? 0 : 0));
  }
  geo.computeVertexNormals();
  const ground = new THREE4.Mesh(geo, mat({ map: T2.grass(sunset ? "#7DB55A" : "#6DBB4A", [50, 50]) }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.5;
  ground.receiveShadow = true;
  scene.add(ground);
  const flat = new THREE4.Mesh(new THREE4.CircleGeometry(12, 48), mat({ map: T2.grass(sunset ? "#7DB55A" : "#6DBB4A", [6, 6]) }));
  flat.rotation.x = -Math.PI / 2;
  flat.receiveShadow = true;
  scene.add(flat);
  hills(scene, { z: -70, col: sunset ? "#86B860" : "#79C25A" });
  (treesOn ? [[-7, -9, "round"], [8, -14, "round"], [-14, -20, "cypress"], [-11, -22, "cypress"], [14, -26, "cypress"], [17, -25, "cypress"]] : []).forEach(([x, z, k], i) => {
    const t = tree(1.1 + rnd3(i) * 0.4, "#4E9A3C", k);
    t.position.set(x, 0, z);
    scene.add(t);
  });
  if (fenceOn) {
    const f = fence(16);
    f.position.set(-8, 0, -6);
    scene.add(f);
  }
  if (flowers) {
    const fl = new THREE4.InstancedMesh(new THREE4.IcosahedronGeometry(0.05, 0), new THREE4.MeshStandardMaterial({ roughness: 0.6 }), 1600), m4 = new THREE4.Matrix4;
    for (let i = 0;i < 1600; i++) {
      const a = rnd3(i) * 6.28, r = 2 + rnd3(i * 3.3) * 22;
      m4.makeTranslation(Math.cos(a) * r, 0.1, Math.sin(a) * r - 4);
      fl.setMatrixAt(i, m4);
      fl.setColorAt(i, new THREE4.Color(["#F2D23A", "#F29BB5", "#FFFFFF", "#B98ACF", "#F28C4A"][i % 5]));
    }
    scene.add(fl);
    const tufts = new THREE4.InstancedMesh(new THREE4.ConeGeometry(0.025, 0.16, 3), mat({ color: sunset ? "#6FA650" : "#5DA83E" }), 4000);
    for (let i = 0;i < 4000; i++) {
      const a = rnd3(i * 1.7) * 6.28, r = 1 + rnd3(i * 5.1) * 14;
      m4.makeTranslation(Math.cos(a) * r, 0.07, Math.sin(a) * r - 3);
      tufts.setMatrixAt(i, m4);
    }
    scene.add(tufts);
  }
  return { scene, sun };
}
function snapshot(E, scene, cam, w = 1024, h = 768) {
  const rt = new THREE4.WebGLRenderTarget(w, h, { samples: 4, type: THREE4.HalfFloatType });
  const r = E.renderer;
  const prev = r.getRenderTarget();
  r.setRenderTarget(rt);
  r.shadowMap.needsUpdate = true;
  r.render(scene, cam);
  r.setRenderTarget(prev);
  return rt.texture;
}

// src/core/cast.ts
var CAST = new Map;
function lookSignature(look) {
  const round4 = (v) => Math.round(v * 1e4) / 1e4;
  const contour = look.headContour ? (() => {
    const c = resolveHeadContour(look.headContour);
    return { seed: c.seed, nTop: round4(c.nTop), nBot: round4(c.nBot), egg: round4(c.egg), asym: round4(c.asym), rot: round4(c.rot), noise: round4(c.noise), hw: round4(c.hw) };
  })() : null;
  const resolvedOutline = look.outline ? resolveOutlineWidths(look.outline) : null;
  const outline = resolvedOutline && JSON.stringify(resolvedOutline) !== JSON.stringify(OUTLINE_WIDTHS) ? resolvedOutline : null;
  return JSON.stringify({
    body: look.body ?? null,
    pattern: look.pattern ?? null,
    patCol: look.patCol ?? null,
    hat: look.hat ?? null,
    hatCol: look.hatCol ?? null,
    band: look.band ?? null,
    neck: look.neck ?? null,
    neckCol: look.neckCol ?? null,
    head: look.head ?? null,
    kid: Boolean(look.kid),
    extra: [...look.extra ?? []].sort(),
    ...look.eyeCol ? { eyeCol: look.eyeCol } : {},
    ...look.eyeStyle && look.eyeStyle !== "dot" ? { eyeStyle: look.eyeStyle } : {},
    ...look.hairStyle && look.hairStyle !== "none" ? { hairStyle: look.hairStyle } : {},
    ...look.shorts ? { shorts: true, ...look.shortsCol ? { shortsCol: look.shortsCol } : {} } : {},
    ...look.dress ? { dress: true, ...look.dressCol ? { dressCol: look.dressCol } : {} } : {},
    ...look.trousers ? { trousers: true, ...look.trousersCol ? { trousersCol: look.trousersCol } : {} } : {},
    ...look.shoeCol ? { shoeCol: look.shoeCol } : {},
    ...look.softTired ? { softTired: true } : {},
    ...look.stubble ? { stubble: true } : {},
    ...look.hairClipCol ? { hairClipCol: look.hairClipCol } : {},
    ...look.workJacket ? { workJacket: true, ...look.jacketCol ? { jacketCol: look.jacketCol } : {}, ...look.stripeCol ? { stripeCol: look.stripeCol } : {} } : {},
    ...look.gloveCol ? { gloveCol: look.gloveCol } : {},
    contour,
    outline
  });
}
function registerCast(name, look) {
  const existing = CAST.get(name);
  if (existing) {
    const prevSig = lookSignature(existing);
    const nextSig = lookSignature(look);
    if (prevSig !== nextSig) {
      const prev = JSON.parse(prevSig);
      const next = JSON.parse(nextSig);
      const keys = [...Object.keys(prev), ...Object.keys(next).filter((k) => !(k in prev))];
      const fields = keys.filter((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
      console.error(`registerCast: character "${name}" already registered with a different look — differing fields: ${fields.join(", ")}; keeping the first registration`);
    }
    return existing;
  }
  const stored = { ...look, extra: [...look.extra ?? []], name };
  CAST.set(name, stored);
  return stored;
}
function castLook(name) {
  const stored = CAST.get(name);
  if (!stored)
    throw new Error(`castLook: unregistered character "${name}" — call registerCast("${name}", look) first`);
  return { ...stored, extra: [...stored.extra ?? []], name };
}
var BLINK_LEAD_FRAMES = 2;
var BLINK_LEAD_SECS = BLINK_LEAD_FRAMES / FPS;

// src/core/env.ts
import * as THREE5 from "three";
var ATMOSPHERES = {
  dawn: {
    name: "dawn",
    skyTop: "#4A5AA8",
    skyHor: "#F9C0A8",
    skyGnd: "#F9C0A8",
    cloudTint: "#FFD9C8",
    fog: { color: "#F9C0A8", near: 24, far: 115 },
    keyCol: "#FFB49A",
    keyI: 1.9,
    keyPos: [-9, 3.5, 4],
    rimI: 0.55,
    hemiSky: "#C9B8E8",
    hemiGround: "#8A5A48",
    hemiI: 0.85,
    grade: { sat: 1.05, warm: 0.06, exposure: 0.98 },
    tint: { sat: 0.96, warm: 0.05, exposure: 0.97, fogColor: "#F9C0A8", fogMix: 0.08 }
  },
  noon: {
    name: "noon",
    skyTop: "#3D8EE0",
    skyHor: "#BFE4F7",
    skyGnd: "#BFE4F7",
    cloudTint: "#FFFFFF",
    fog: null,
    keyCol: "#FFF0D6",
    keyI: 2.6,
    rimI: 0.4,
    hemiSky: "#CFE6FF",
    hemiGround: "#C48A5A",
    hemiI: 1.25,
    grade: { sat: 1.12, warm: 0.02, exposure: 1 },
    tint: { sat: 1, warm: 0, exposure: 1, fogColor: "#FFFFFF", fogMix: 0 }
  },
  golden: {
    name: "golden",
    skyTop: "#4A90D9",
    skyHor: "#FFD98A",
    skyGnd: "#FFD98A",
    cloudTint: "#FFE3B0",
    fog: { color: "#FFD98A", near: 30, far: 140 },
    keyCol: "#FFB35C",
    keyI: 2.3,
    keyPos: [-8, 4.5, 5],
    rimI: 0.6,
    hemiSky: "#FFE0B0",
    hemiGround: "#B07A48",
    hemiI: 1,
    grade: { sat: 1.15, warm: 0.08, exposure: 1.02 },
    tint: { sat: 1.02, warm: 0.08, exposure: 1, fogColor: "#FFD98A", fogMix: 0.06 }
  },
  dusk: {
    name: "dusk",
    skyTop: "#3B3F8F",
    skyHor: "#F59C6B",
    skyGnd: "#F59C6B",
    cloudTint: "#FFC9B0",
    fog: { color: "#F59C6B", near: 28, far: 120 },
    keyCol: "#FFB27A",
    keyI: 2,
    keyPos: [-8, 5, -14],
    rimI: 0.5,
    hemiSky: "#B9A2D8",
    hemiGround: "#7A4A3A",
    hemiI: 0.9,
    grade: { sat: 1.08, warm: 0.06, exposure: 0.97 },
    tint: { sat: 0.97, warm: 0.06, exposure: 0.96, fogColor: "#F59C6B", fogMix: 0.08 }
  },
  night: {
    name: "night",
    skyTop: "#0E1838",
    skyHor: "#3A4F6B",
    skyGnd: "#232F45",
    cloudTint: "#6A7F9E",
    fog: { color: "#3A4F6B", near: 18, far: 90 },
    keyCol: "#9AB8FF",
    keyI: 0.55,
    keyPos: [-5, 10, 4],
    rimI: 0.35,
    hemiSky: "#4A5F8A",
    hemiGround: "#1E2430",
    hemiI: 0.25,
    grade: { sat: 0.8, warm: -0.02, exposure: 0.85 },
    tint: { sat: 0.8, warm: -0.02, exposure: 0.8, fogColor: "#3A4F6B", fogMix: 0.25 }
  },
  storm: {
    name: "storm",
    skyTop: "#5E6A72",
    skyHor: "#9AA3A8",
    skyGnd: "#7A848A",
    cloudTint: "#8A959C",
    fog: { color: "#9AA3A8", near: 12, far: 65 },
    keyCol: "#C8D2D8",
    keyI: 1.1,
    rimI: 0.2,
    hemiSky: "#B8C2C8",
    hemiGround: "#5E6A62",
    hemiI: 1.1,
    grade: { sat: 0.85, warm: -0.01, exposure: 0.94 },
    tint: { sat: 0.85, warm: -0.01, exposure: 0.93, fogColor: "#9AA3A8", fogMix: 0.18 }
  },
  fog: {
    name: "fog",
    skyTop: "#C8CDD0",
    skyHor: "#E6E9EA",
    skyGnd: "#D8DCDE",
    cloudTint: "#EDEFEF",
    fog: { color: "#E6E9EA", near: 3, far: 38 },
    keyCol: "#EAF0F2",
    keyI: 0.7,
    rimI: 0.15,
    hemiSky: "#E6E9EA",
    hemiGround: "#B8BCBE",
    hemiI: 0.9,
    grade: { sat: 0.82, warm: 0, exposure: 0.96 },
    tint: { sat: 0.82, warm: 0, exposure: 0.94, fogColor: "#E6E9EA", fogMix: 0.35 }
  },
  snow: {
    name: "snow",
    skyTop: "#7FA8D8",
    skyHor: "#EAF2FA",
    skyGnd: "#EAF2FA",
    cloudTint: "#FFFFFF",
    fog: { color: "#EAF2FA", near: 20, far: 95 },
    keyCol: "#FFF4E0",
    keyI: 2.4,
    keyPos: [5, 8, 4],
    rimI: 0.5,
    hemiSky: "#DCE9F7",
    hemiGround: "#B9C4CE",
    hemiI: 1.35,
    grade: { sat: 0.92, warm: 0, exposure: 1.05 },
    tint: { sat: 0.94, warm: 0, exposure: 1.03, fogColor: "#EAF2FA", fogMix: 0.12 }
  },
  underwater: {
    name: "underwater",
    skyTop: "#0B3B5C",
    skyHor: "#2E7FA8",
    skyGnd: "#0E2E44",
    cloudTint: "#7FB8D4",
    fog: { color: "#2E7FA8", near: 4, far: 42 },
    keyCol: "#9ADBE8",
    keyI: 1.6,
    keyPos: [0, 10, 2],
    rimI: 0.3,
    hemiSky: "#3E7CA6",
    hemiGround: "#12303F",
    hemiI: 0.8,
    grade: { sat: 0.95, warm: -0.06, exposure: 0.95 },
    tint: { sat: 0.92, warm: -0.05, exposure: 0.94, fogColor: "#2E7FA8", fogMix: 0.3 }
  },
  dust: {
    name: "dust",
    skyTop: "#B98A5A",
    skyHor: "#E8C79A",
    skyGnd: "#E8C79A",
    cloudTint: "#EFD3AC",
    fog: { color: "#E8C79A", near: 10, far: 60 },
    keyCol: "#FFD9A3",
    keyI: 1.8,
    keyPos: [-7, 6, 3],
    rimI: 0.25,
    hemiSky: "#E8C79A",
    hemiGround: "#8A6A4A",
    hemiI: 1.05,
    grade: { sat: 0.9, warm: 0.07, exposure: 0.97 },
    tint: { sat: 0.9, warm: 0.06, exposure: 0.96, fogColor: "#E8C79A", fogMix: 0.2 }
  }
};
function setUniformColour(uniform, hex) {
  if (uniform.value instanceof THREE5.Color)
    uniform.value.set(hex);
  else
    uniform.value = new THREE5.Color(hex);
}
function dressSkyMaterial(mat, preset) {
  if (!(mat instanceof THREE5.ShaderMaterial))
    return;
  const u = mat.uniforms;
  if (!u.top || !u.hor || !u.gnd)
    return;
  setUniformColour(u.top, preset.skyTop);
  setUniformColour(u.hor, preset.skyHor);
  setUniformColour(u.gnd, preset.skyGnd);
}
function applyAtmosphere(scene, name, opts = {}) {
  const preset = typeof name === "string" ? ATMOSPHERES[name] : name;
  scene.fog = preset.fog ? new THREE5.Fog(preset.fog.color, preset.fog.near, preset.fog.far) : null;
  if (opts.sky !== false) {
    scene.traverse((obj) => {
      if (obj.isSprite) {
        obj.material.color.set(preset.cloudTint);
      }
      const holder = obj;
      if (Array.isArray(holder.material))
        holder.material.forEach((m) => dressSkyMaterial(m, preset));
      else if (holder.material)
        dressSkyMaterial(holder.material, preset);
    });
  }
  const applyHemi = (hemi) => {
    hemi.color.set(preset.hemiSky);
    hemi.groundColor.set(preset.hemiGround);
    hemi.intensity = preset.hemiI;
  };
  const rig = opts.rig;
  if (rig) {
    if (rig.key) {
      rig.key.color.set(preset.keyCol);
      rig.key.intensity = preset.keyI;
      if (preset.keyPos)
        rig.key.position.set(preset.keyPos[0], preset.keyPos[1], preset.keyPos[2]);
    }
    if (rig.rim)
      rig.rim.intensity = preset.rimI;
    if (rig.hemi)
      applyHemi(rig.hemi);
    if (rig.group) {
      rig.group.traverse((obj) => {
        if (obj.isHemisphereLight && obj !== rig.hemi) {
          applyHemi(obj);
        }
      });
    }
  }
  if (rig?.fills) {
    const key = new THREE5.Color(preset.keyCol);
    rig.fills.forEach((fill) => {
      fill.intensity *= preset.grade.exposure;
      fill.color.lerp(key, 0.5);
    });
  }
  scene.traverse((obj) => {
    const toon = obj.userData?.toon;
    if (toon && toon.envMatch === true && typeof toon.matchEnv === "function") {
      toon.matchEnv(preset.tint);
    }
  });
  return preset;
}

// src/shots.ts
var V3 = (x, y, z) => new THREE6.Vector3(x, y, z);
var mix = (a, b, k) => a.clone().lerp(b, k);
var talk = (t, on = 1) => on ? 0.25 + 0.75 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 5.3)) : 0;
var blink = (t, off = 0) => (t + off) % 3.3 < 0.12 ? 1 : 0;
var LOOK = {
  may: { body: "#7FC8E8", hat: "bow", hatCol: "#D8343F", hairCol: "#7A4A2E", kid: true, neck: "collar", pattern: "stamps", stamps: 0 },
  dad: { body: "#6FA35A", pattern: "overalls", patCol: "#3E5FA8", hat: "boater", hatCol: "#E8C77A", band: "#B5372E", extra: ["mustache"] },
  mom: { body: "#B98ACF", hat: "bun", hatCol: "#7A4A2E", pattern: "apron" },
  clerk: { body: "#4FB3A9", hat: "visor", hatCol: "#2F8F5B", neck: "collar", pattern: "vest", patCol: "#2B5E73", extra: ["pencil"] },
  grandma: { body: "#E58A6A", hat: "bun", hatCol: "#D9D9E2", pattern: "apron", patCol: "#FFF4E0", extra: ["glasses", "blush"] },
  cousin: { body: "#3E5FA8", hat: "mailcap", hatCol: "#2E4E8A", neck: "tie", neckCol: "#E2B33C" },
  boss: { body: "#4A4560", hat: "tophat", hatCol: "#2A2638", neck: "bowtie", neckCol: "#D8343F", dots: 1, pattern: "vest", patCol: "#2A2638", extra: ["monocle", "mustache"] },
  sister: { body: "#F2C230", hat: "bow", hatCol: "#3C6FB6", hairCol: "#3A2A22", kid: true, pattern: "stamps", stamps: 4, extra: ["freckles"] }
};
Object.entries(LOOK).forEach(([k, v]) => registerCast(k, v));
var person = (k, opts) => new Toon(castLook(k), { envMatch: true, ...opts });
function buildShots(E) {
  const S = [], CUES = [], add = (o) => (S.push(o), o), cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const LOOKS = { street: { bloom: 0.15, aperture: 0.0012, maxblur: 0.008 }, room: { bloom: 0.3, aperture: 0.001, maxblur: 0.008 }, field: { bloom: 0.25, aperture: 0.001, maxblur: 0.007 } };
  const SHOP_ORDER = [
    ["BAKERY", "#C9603F", "brick", "#D8343F"],
    ["GENERAL STORE", "#6FA3B8", "wood", null],
    ["BARBER", "#E3C16F", "wood", "#3C6FB6"],
    ["GRAND HOTEL", "#9E4A3A", "brick", null],
    ["TAILOR", "#B98ACF", "wood", "#2E4E3F"],
    ["POST OFFICE", "#7FA36A", "brick", "#2E4E8A"],
    ["HARDWARE", "#B5553C", "brick", "#F2C230"],
    ["CAFE", "#E58A6A", "wood", "#2E4E3F"],
    ["BANK", "#C7B79A", "brick", null],
    ["PHARMACY", "#5FA39A", "wood", "#D8343F"],
    ["SHOES", "#D9A34A", "wood", null],
    ["THEATER", "#A3485A", "brick", "#F2C230"]
  ];
  const ST = mainStreet(E, { shops: SHOP_ORDER });
  ST.sun.key.target.position.set(-4, 0, 0);
  ST.sun.key.position.set(5, 13, 6);
  const PO = ST.buildings.find((b) => b.name === "POST OFFICE");
  const stDad = person("dad"), stMom = person("mom"), stMay = person("may", { height: 1.4 }), stMan = person("cousin");
  [stDad, stMom, stMay, stMan].forEach((p) => ST.scene.add(p.group));
  const piles = [];
  for (let i = 0;i < 6; i++) {
    const p = parcel(0.5 + i % 3 * 0.1, 0.32 + i % 2 * 0.1, 0.42);
    p.position.set(-5.6 + i % 2 * 0.55, 0.18 + Math.floor(i / 2) * 0, PO.z - 1.6 + i * 0.45);
    p.rotation.y = i * 0.4;
    ST.scene.add(p);
    piles.push(p);
  }
  const streetPeople = () => [...ST.people, stDad, stMom, stMay, stMan];
  const view = (scene, from, look, people = []) => {
    const c = new THREE6.PerspectiveCamera(42, 4 / 3, 0.1, 800);
    c.position.copy(from);
    c.lookAt(look);
    people.forEach((p) => p.face(c));
    const t = snapshot(E, scene, c);
    t.wrapS = THREE6.RepeatWrapping;
    return t;
  };
  const IN = interior(E, { wall: "#2F6B5A", motif: "#3B7D69", ceiling: "#5A3A2A", signText: "PARCEL POST", view: view(ST.scene, V3(2, 1.8, -12), V3(-3, 2.2, 10), ST.people), picture: false });
  {
    const cb = cubbies(2.6, 2.2);
    cb.position.set(-2.4, 0.95, -6.75);
    IN.scene.add(cb);
    const sb = signBoard("U.S. POST OFFICE", { w: 3, h: 0.5, bg: "#2E4E8A", fg: "#F2E6CF" });
    sb.position.set(0, 3.55, -6.86);
    IN.scene.add(sb);
    [[-3.3, -4.6], [-3.2, -3.9], [-3.4, -3.2]].forEach(([x, z], i) => {
      const s = mailSack(0.9 + i * 0.1);
      s.position.set(x, 0, z);
      IN.scene.add(s);
    });
    [[-3.3, -1.8, 0], [-3.1, -1.3, 0.32]].forEach(([x, z, y], i) => {
      const p = parcel(0.6, 0.4, 0.5);
      p.position.set(x, y, z);
      p.rotation.y = i;
      IN.scene.add(p);
    });
  }
  const scale = platformScale();
  scale.position.set(2.7, 1.18, -2);
  IN.scene.add(scale);
  const chicks = chickCrate(6);
  chicks.position.set(2.7, 1.18, -3.6);
  chicks.rotation.y = -0.5;
  chicks.visible = false;
  IN.scene.add(chicks);
  const box = parcel(0.9, 0.55, 0.7, true);
  box.position.set(1.2, 0, -1.9);
  box.visible = false;
  IN.scene.add(box);
  const inClerk = person("clerk"), inMay = person("may", { height: 1.4 }), inDad = person("dad"), inMom = person("mom"), inSis = person("sister", { height: 1.4 });
  inClerk.at(3.55, 0, -2.5);
  inSis.at(1.2, 0, -1.95);
  inSis.group.visible = false;
  [inClerk, inMay, inDad, inMom, inSis].forEach((p) => IN.scene.add(p.group));
  const inPeople = [inClerk, inMay, inDad, inMom, inSis];
  const MD = meadow(E, { fenceOn: false });
  MD.sun.key.position.set(9, 14, 8);
  MD.sun.key.target.position.set(5, 0, -6);
  Object.assign(MD.sun.key.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22 });
  MD.sun.key.shadow.camera.updateProjectionMatrix();
  const home = house({ wall: "#F2E6CF", roof: "#B5553C", door: "#3C6FB6" });
  home.position.set(0, 0, -6);
  MD.scene.add(home);
  const gma = house({ wall: "#F2C9D6", roof: "#3E5FA8", door: "#D8343F", trim: "#FFFFFF" });
  gma.position.set(12, 0, -9);
  gma.rotation.y = -0.35;
  MD.scene.add(gma);
  const post = signpost([["LEWISTON  73 MI", "r"], ["GRANGEVILLE", "l"]]);
  post.position.set(5.5, 0, 2.5);
  MD.scene.add(post);
  {
    const f = fence(10);
    f.position.set(-12, 0, -1);
    MD.scene.add(f);
    const f2 = fence(8);
    f2.position.set(15, 0, -2);
    MD.scene.add(f2);
  }
  const mdDad = person("dad"), mdMom = person("mom"), mdMay = person("may", { height: 1.4 }), mdGma = person("grandma"), mdCousin = person("cousin");
  [mdDad, mdMom, mdMay, mdGma, mdCousin].forEach((p) => MD.scene.add(p.group));
  const gDoor = new THREE6.Vector3;
  const gmaFront = (dx, dz) => gma.localToWorld(V3(dx, 0, dz));
  const mdPeople = [mdDad, mdMom, mdMay, mdGma, mdCousin];
  const TR = meadow(E, { fenceOn: false, treesOn: false });
  TR.sun.key.position.set(6, 12, 10);
  TR.sun.key.target.position.set(0, 0, -12);
  const rl = rails(400);
  rl.position.set(0, 0, -12);
  TR.scene.add(rl);
  const tr = train();
  tr.position.set(0, 0, -12);
  TR.scene.add(tr);
  {
    const p = pole(6);
    for (let x = -60;x < 80; x += 14) {
      const q = p.clone();
      q.position.set(x, 0, -15);
      TR.scene.add(q);
    }
  }
  const MC = interior(E, {
    w: 4.4,
    depth: 8,
    h: 3.4,
    wall: "#7A5236",
    motif: "#86603F",
    floor: "#8A5A36",
    ceiling: "#3A2A20",
    signText: null,
    picture: false,
    litter: false,
    view: (tr.position.x = 500, view(TR.scene, V3(0, 1.6, 8), V3(0, 2.2, -40)))
  });
  MC.window.material.map.repeat.set(0.5, 1);
  {
    const cb = cubbies(3.4, 1.6);
    cb.position.set(-2, 1, -4.2);
    cb.rotation.y = Math.PI / 2;
    MC.scene.add(cb);
    [[-1.3, -5.6, 1], [-0.7, -6.2, 0.9], [-1.5, -6.4, 1.1], [0.2, -6.5, 0.95]].forEach(([x, z, s]) => {
      const m = mailSack(s);
      m.position.set(x, 0, z);
      MC.scene.add(m);
    });
  }
  const mcMay = person("may", { height: 1.4 }), mcCousin = person("cousin");
  [mcMay, mcCousin].forEach((p) => MC.scene.add(p.group));
  mcMay.restyle({ stamps: 10 });
  const seat = mailSack(1.15);
  seat.position.set(-0.75, 0, -3.95);
  MC.scene.add(seat);
  const OF = interior(E, {
    w: 7,
    depth: 6,
    wall: "#2E4E8A",
    motif: "#3A5E9C",
    ceiling: "#2A2638",
    floor: "#7A3E24",
    signText: null,
    counterOn: false,
    litter: false,
    view: view(ST.scene, V3(0, 6, 6), V3(0, 3, -40))
  });
  const dk = desk(2.4);
  dk.position.set(0.4, 0, -3.2);
  OF.scene.add(dk);
  const notice = poster(["NOTICE", "!NO PEOPLE", "MAY BE SENT", "BY MAIL", "POSTMASTER GENERAL"], { w: 1.3, h: 1.7 });
  notice.position.set(-2.4, 2.1, -5.87);
  OF.scene.add(notice);
  {
    const fl = signBoard("POSTMASTER GENERAL", { w: 2.4, h: 0.4, bg: "#2A2638", fg: "#E2B33C" });
    fl.position.set(0, 3.55, -5.88);
    OF.scene.add(fl);
    const p = parcel(0.4, 0.15, 0.3);
    p.position.set(1.2, 0.88, -3.1);
    OF.scene.add(p);
  }
  const ofBoss = person("boss");
  ofBoss.at(0.4, 0, -3.95);
  OF.scene.add(ofBoss.group);
  applyAtmosphere(ST.scene, "noon", { rig: ST.sun, sky: false });
  applyAtmosphere(MD.scene, "noon", { rig: MD.sun, sky: false });
  applyAtmosphere(TR.scene, "noon", { rig: TR.sun, sky: false });
  applyAtmosphere(IN.scene, "noon");
  applyAtmosphere(MC.scene, "noon");
  applyAtmosphere(OF.scene, "noon");
  const s1b = Wd("mailed", 0) - 0.12;
  {
    const st = cut(0);
    add({ id: "S01", at: st, note: "crane down main street to the post office; the family arrives", draw(lt, d, t, blit) {
      const k = camK(lt, d);
      const z = PO.z;
      stDad.at(-5, 0.18, z - 3.2 + k * 1.6);
      stMom.at(-4.6, 0.18, z - 2.4 + k * 1.6);
      stMay.at(-4.8, 0.18, z - 2.8 + k * 1.6);
      [stDad, stMom].forEach((p, i) => p.set({ legs: "walk", phase: t * 7 + i * 2, mood: "happy", blink: blink(t, i) }));
      stMay.set({ legs: "walk", phase: t * 9, mood: "happy", armL: [40, 20], blink: blink(t, 1.3) });
      stMan.group.visible = false;
      piles.forEach((p) => p.visible = false);
      const rig = crane(V3(0.5, 6, z - 22), V3(-2.3, 1.7, z - 6.4), V3(-2.5, 3, z), V3(-4.8, 1.25, z - 1.5), k);
      shoot(ST.scene, streetPeople(), V3(rig.pos.x, rig.pos.y, rig.pos.z), V3(rig.pos.x, rig.pos.y, rig.pos.z), V3(rig.look.x, rig.look.y, rig.look.z), null, k, { ...LOOKS.street, fov: 44 });
      blit();
    } });
    cue(st + 0.05, "whoosh", { gain: 0.6 });
    cue(Wd("1914", 0), "ding", { gain: 0.7 });
  }
  const counterScene = (lt, t, o = {}) => {
    inMay.at(2.7, 1.26, -1.95);
    inDad.at(1.65, 0, -2.75);
    inMom.at(1, 0, -3.4);
    inDad.group.visible = o.dad ?? true;
    inMom.group.visible = o.mom ?? true;
    inMay.group.visible = o.may ?? true;
  };
  {
    const st = s1b;
    add({ id: "S02", at: st, note: "May stands on the post-office scale, clerk gasps, parents proud", active: { scene: IN.scene, show: inPeople.map((p) => p.group) }, draw(lt, d, t, blit) {
      const k = eo(clamp(lt / d));
      counterScene(lt, t);
      scale.set(lerp(30, 48.5, eob(seg(lt, 0, 0.5))));
      if (inMay.look.stamps !== 4)
        inMay.restyle({ stamps: 4 });
      inMay.set({ mood: "proud", armL: [20, 10], armR: [20, 10], blink: blink(t) });
      inClerk.set({ mood: lt > 0.35 ? "shock" : "neutral", armL: [30, -20], armR: [40, -30], sweat: 1 });
      inDad.set({ mood: "proud", armR: [60, -60], blink: blink(t, 1) });
      inMom.set({ mood: "happy", armL: [40, -90] });
      shoot(IN.scene, inPeople, V3(-0.4, 1.9, 1.6), V3(0.1, 1.85, 0.9), V3(2.7, 1.9, -2.2), null, k, LOOKS.room);
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.35, "boing", { gain: 0.6 });
  }
  {
    const st = cut(1);
    add({ id: "S03", at: st, note: "grandma's pink house, grandma waving on the porch", draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      mdDad.group.visible = mdMom.group.visible = mdMay.group.visible = mdCousin.group.visible = false;
      mdGma.group.visible = true;
      mdGma.group.position.copy(gmaFront(0.9, 3.3));
      mdGma.set({ mood: "happy", armR: [150 + Math.sin(t * 9) * 18, 10] });
      gma.door.rotation.y = 0;
      const a = gmaFront(0.8, 3);
      shoot(MD.scene, mdPeople, gmaFront(1.4, 9.5).setY(1.8), gmaFront(1, 7).setY(1.6), a.clone().setY(2), a.clone().setY(1.5), k, LOOKS.field);
      blit();
    } });
    cue(st, "whoosh", { gain: 0.6 });
  }
  {
    const st = cut(2), w0 = Wd("stamps", 2);
    add({ id: "S04", at: st, note: 'close-up of May: stamps pop onto her coat on "stamps"', draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      counterScene(lt, t, { dad: false, mom: false });
      const n = Math.min(6, 4 + Math.floor(clamp((t - w0) / 0.18) * 2 + (t > w0 ? 1 : 0)));
      if (inMay.look.stamps !== n)
        inMay.restyle({ stamps: n });
      inMay.set({ mood: t > w0 + 0.4 ? "smug" : "happy", armL: [30, -20], armR: [20, 10], look: [0.4, 0], blink: blink(t) });
      inClerk.set({ mood: "shock", armL: [30, -20], armR: [40, -30] });
      shoot(IN.scene, inPeople, V3(1.75, 2.1, -0.15), V3(1.95, 2.05, -0.55), V3(2.7, 2, -1.95), null, k, LOOKS.room, 1.5);
      blit();
    } });
    cue(st, "whoosh");
    [0, 0.18, 0.36].forEach((o) => cue(w0 + o, "pop", { gain: 0.8 }));
  }
  {
    const st = cut(3), w0 = Wd("packages", 3);
    add({ id: "S05", at: st, note: 'post office front: the mailman carries parcels out, parcels pile up on "packages"', draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      const z = PO.z;
      stDad.group.visible = stMom.group.visible = stMay.group.visible = false;
      stMan.group.visible = true;
      stMan.at(-5.2, 0.18, z - 0.6 - k * 2.4);
      stMan.set({ legs: "walk", phase: t * 7, mood: "happy", armL: [30, -100], armR: [30, -100], holdR: PROPS.parcels, v: "parcels" });
      piles.forEach((p, i) => {
        const a = clamp((t - w0 + 0.3 - i * 0.08) / 0.25);
        p.visible = a > 0;
        p.scale.setScalar(eob(a) || 0.001);
      });
      shoot(ST.scene, streetPeople(), V3(-1.5, 2.6, z - 6.5), V3(-1.8, 1.8, z - 6), V3(-5.6, 3.4, z - 0.5), V3(-5.4, 1.2, z - 2.2), k, LOOKS.street);
      blit();
    } });
    cue(st, "whoosh");
    cue(w0 - 0.25, "plop");
    cue(w0 - 0.1, "plop");
    cue(w0 + 0.05, "plop");
    cue(w0 + 0.2, "plop");
  }
  const homeFront = (lt, t) => {
    mdDad.at(-0.8, 0, -1);
    mdMom.at(0.8, 0, -1.1);
    mdMay.at(0.05, 0, -0.7);
    mdGma.group.visible = mdCousin.group.visible = false;
    mdDad.group.visible = mdMom.group.visible = mdMay.group.visible = true;
  };
  {
    const st = cut(4);
    add({ id: "S06", at: st, note: "home: the family in the front yard, May hopeful, mom talking", draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      homeFront(lt, t);
      mdDad.set({ mood: "happy", armL: [20, 10], blink: blink(t) });
      mdMom.set({ mood: "happy", talk: talk(t), armR: [70, -60], look: [-0.6, 0.3] });
      mdMay.set({ mood: "happy", armL: [140, 20], armR: [140, 20], legs: Math.sin(t * 8) > 0.3 ? "jump" : "stand", look: [0, -0.4] });
      shoot(MD.scene, mdPeople, V3(-1, 1.7, 4.6), V3(-0.3, 1.5, 3.6), V3(0, 1.3, -1), null, k, { ...LOOKS.field, fov: 52 });
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.3, "boing", { gain: 0.5 });
  }
  {
    const st = cut(5), travel = 0.8;
    add({ id: "S07", at: st, note: "camera leaves the family and tracks across the shared meadow to the signpost, then rises toward the hills", transitionIn: {
      duration: travel,
      path: [
        { at: 0, pose: { pos: [-0.3, 1.5, 3.6], look: [0, 1.3, -1], fov: 52, focus: 4.61 } },
        { at: 0.5, pose: { pos: [1.6, 1.8, 4.6], look: [3.6, 2.1, 1.5], fov: 48, focus: 5 } },
        { at: 1, pose: { pos: [3.4, 2.3, 5.2], look: [6.2, 2.4, 2.4], fov: 48, focus: 4 } }
      ],
      draw(pose, _u, _lt, _d, t, blit) {
        homeFront(0, t);
        mdDad.set({ mood: "happy", armL: [20, 10], blink: blink(t) });
        mdMom.set({ mood: "happy", armR: [70, -60], look: [-0.6, 0.3] });
        mdMay.set({ mood: "happy", armL: [140, 20], armR: [140, 20], legs: Math.sin(t * 8) > 0.3 ? "jump" : "stand", look: [0, -0.4] });
        const from = V3(...pose.pos), look = V3(...pose.look);
        shoot(MD.scene, mdPeople, from, from, look, null, 1, { ...LOOKS.field, fov: pose.fov ?? 48 }, pose.focus);
        blit();
      }
    }, draw(lt, d, t, blit) {
      const afterTravel = Math.max(0, d - travel);
      const k = afterTravel > 0 ? eio(clamp((lt - travel) / afterTravel)) : 1;
      mdDad.group.visible = mdMom.group.visible = mdMay.group.visible = mdGma.group.visible = mdCousin.group.visible = false;
      shoot(MD.scene, mdPeople, V3(3.4, 2.3, 5.2), V3(4.2, 4.6, 3), V3(6.2, 2.4, 2.4), V3(40, 3, -60), eio(k), { ...LOOKS.field, fov: 48 }, 4);
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.1, "slide", { dur: 1.4, gain: 0.5 });
  }
  {
    const st = cut(6);
    add({ id: "S08", at: st, note: 'close-up dad: ticket "$$$", sweating; mom peeks with an empty purse', draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      homeFront(lt, t);
      mdMay.group.visible = false;
      mdDad.at(-0.45, 0, -1);
      mdMom.at(0.6, 0, -1.4);
      mdDad.set({ mood: "worried", armR: [30, -90], holdR: PROPS.ticket, sweat: 1, look: [0.5, 0.6], v: "tk" });
      mdMom.set({ mood: "worried", armL: [30, -90], holdL: PROPS.purse, look: [-0.8, 0.4], v: "pu" });
      shoot(MD.scene, mdPeople, V3(-0.2, 1.75, 2.6), V3(-0.1, 1.7, 1.8), V3(-0.05, 1.45, -1.1), null, k, LOOKS.field);
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.4, "zip", { gain: 0.5 });
  }
  {
    const st = cut(7);
    add({ id: "S09", at: st, note: "dad and May walk along the boardwalk to the post office, camera tracks", draw(lt, d, t, blit) {
      const k = clamp(lt / d);
      const z = PO.z;
      stMan.group.visible = false;
      stMom.group.visible = false;
      stDad.group.visible = stMay.group.visible = true;
      piles.forEach((p) => (p.visible = true, p.scale.setScalar(1)));
      const zz = z - 7 + k * 4.2;
      stDad.at(-4.9, 0.18, zz);
      stMay.at(-4.3, 0.18, zz + 0.05);
      stDad.set({ legs: "walk", phase: t * 7, mood: "proud", armR: [30, 0] });
      stMay.set({ legs: "walk", phase: t * 9 + 1, mood: "happy", armL: [50, 0] });
      shoot(ST.scene, streetPeople(), V3(-2.4, 1.6, zz - 3.8), V3(-2.6, 1.55, zz - 3), V3(-4.6, 1.25, zz), null, eio(k), LOOKS.street);
      blit();
    } });
    cue(st, "whoosh");
    cue(Wd("post", 7), "ding", { gain: 0.6 });
  }
  {
    const st = cut(8), wk = Wd("kid", 8);
    add({ id: "S10", at: st, note: 'dad asks at the counter; on "kid" the clerk freezes and we punch in', draw(lt, d, t, blit) {
      counterScene(lt, t, { mom: false });
      inMay.at(1.05, 0, -1.6);
      scale.set(0);
      inDad.set({ mood: "happy", talk: talk(t, t < wk + 0.25), armL: [60, -70], blink: blink(t) });
      inMay.set({ mood: "happy", look: [0.6, -0.5], blink: blink(t, 1) });
      inClerk.set({ mood: t > wk ? "shock" : "neutral", armL: [20, 10], armR: [20, 10], look: [-0.6, 0] });
      const punch = eo(clamp((t - wk) / 0.25));
      shoot(IN.scene, inPeople, mix(V3(-0.6, 1.7, 1.6), V3(-0.3, 1.7, 1.2), eio(clamp(lt / d))), mix(V3(-0.3, 1.7, 1.2), V3(2.3, 1.65, -0.9), punch), V3(2.3, 1.7, -2.3), V3(3.55, 1.5, -2.5), punch, LOOKS.room);
      blit();
    } });
    cue(st, "whoosh");
    cue(wk, "boing");
  }
  {
    const st = cut(9), travel = 0.75;
    add({ id: "S11", at: st, note: "camera carries the previous counter close-up across the room to the clerk and RULES book", transitionIn: {
      duration: travel,
      path: [
        { at: 0, pose: { pos: [2.3, 1.65, -0.9], look: [3.55, 1.5, -2.5], fov: 36, focus: 2.03 } },
        { at: 0.56, pose: { pos: [2.75, 1.68, -1.55], look: [3.5, 1.42, -2.55], fov: 38, focus: 2.8 } },
        { at: 1, pose: { pos: [2.6, 1.75, -1], look: [3.2, 1.45, -2.5], fov: 36, focus: 1.9 } }
      ],
      draw(pose, _u, _lt, _d, t, blit) {
        counterScene(0, t, { dad: false, mom: false, may: false });
        inClerk.set({ mood: "worried", armL: [60, -40], armR: [100, -30], holdR: PROPS.book("RULES", 1), look: [0, 0.8], v: "open", sweat: 1 });
        const from = V3(...pose.pos), look = V3(...pose.look);
        shoot(IN.scene, inPeople, from, from, look, null, 1, { ...LOOKS.room, fov: pose.fov ?? 36 }, pose.focus);
        blit();
      }
    }, draw(lt, d, t, blit) {
      const afterTravel = Math.max(0, d - travel);
      const k = afterTravel > 0 ? eio(clamp((lt - travel) / afterTravel)) : 1;
      counterScene(lt, t, { dad: false, mom: false, may: false });
      inClerk.set({ mood: "worried", armL: [60, -40], armR: [100, -30], holdR: PROPS.book("RULES", 1), look: [0, 0.8], v: "open" + Math.floor(t * 4) % 2, sweat: 1, lean: Math.sin(t * 4) * 2 });
      shoot(IN.scene, inPeople, V3(2.6, 1.75, -1), V3(2.2, 1.7, -0.9), V3(3.2, 1.45, -2.5), null, k, LOOKS.room);
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.2, "slide", { dur: 0.4, gain: 0.5 });
    cue(st + 0.8, "slide", { dur: 0.4, gain: 0.5 });
  }
  {
    const st = cut(10), travel = 0.55;
    add({ id: "S12", at: st, note: "camera pulls back across the same counter to include Dad as the clerk shrugs", transitionIn: {
      duration: travel,
      path: [
        { at: 0, pose: { pos: [2.2, 1.7, -0.9], look: [3.2, 1.45, -2.5], fov: 36, focus: 1.9 } },
        { at: 0.55, pose: { pos: [1.55, 1.75, -0.1], look: [3.2, 1.5, -2.3], fov: 40, focus: 3.2 } },
        { at: 1, pose: { pos: [0.6, 1.8, 0.7], look: [3.3, 1.55, -2.5], fov: 36, focus: 4.2 } }
      ],
      draw(_pose, _u, lt, _d, t, blit) {
        counterScene(lt, t, { mom: false, may: false });
        const shrug = poseTrack([[0, 0], [0.6, 1, 0.35]], lt);
        inClerk.set({ mood: lt > 0.4 ? "happy" : "neutral", armL: [lerp(40, 75, shrug), lerp(-80, -60, shrug)], armR: [lerp(40, 75, shrug), lerp(-80, -60, shrug)], holdR: lt < 0.3 ? PROPS.book("RULES", 0) : null, armL0: 0, v: "shut", bob: -shrug * 10 });
        inDad.set({ mood: "proud", armR: [40, -40] });
        const c = V3(..._pose.pos), a = V3(..._pose.look);
        shoot(IN.scene, inPeople, c, c, a, null, 1, { ...LOOKS.room, fov: _pose.fov ?? 36 }, _pose.focus);
        blit();
      }
    }, draw(lt, d, t, blit) {
      const afterTravel = Math.max(0, d - travel);
      const k = afterTravel > 0 ? eio(clamp((lt - travel) / afterTravel)) : 1;
      counterScene(lt, t, { mom: false, may: false });
      const shrug = poseTrack([[0, 0], [0.6, 1, 0.35]], lt);
      inClerk.set({ mood: lt > 0.4 ? "happy" : "neutral", armL: [lerp(40, 75, shrug), lerp(-80, -60, shrug)], armR: [lerp(40, 75, shrug), lerp(-80, -60, shrug)], holdR: lt < 0.3 ? PROPS.book("RULES", 0) : null, armL0: 0, v: "shut", bob: -shrug * 10 });
      inDad.set({ mood: "proud", armR: [40, -40] });
      shoot(IN.scene, inPeople, V3(0.6, 1.8, 0.7), V3(1, 1.75, 0.2), V3(3.3, 1.55, -2.5), null, k, { ...LOOKS.room, fov: 36 });
      blit();
    } });
    cue(st + 0.2, "thud");
    cue(st + 0.5, "boing", { gain: 0.5 });
  }
  const W485 = Wd("pounds", 11);
  {
    const st = cut(11), travel = 0.55;
    add({ id: "S13", at: st, note: "camera arcs around the same counter and lands on May as the scale needle rises", transitionIn: {
      duration: travel,
      path: [
        { at: 0, pose: { pos: [1, 1.75, 0.2], look: [3.3, 1.55, -2.5], fov: 36, focus: 3.55 } },
        { at: 0.55, pose: { pos: [1.15, 1.9, 0.55], look: [3, 1.75, -2.35], fov: 39, focus: 3.5 } },
        { at: 1, pose: { pos: [1.3, 1.9, 0.6], look: [2.7, 1.75, -2.1], fov: 36, focus: 3.05 } }
      ],
      draw(pose, _u, lt, _d, t, blit) {
        counterScene(lt, t, { dad: false, mom: false });
        chicks.visible = false;
        box.visible = false;
        scale.visible = true;
        scale.set(lerp(30, 48.5, eob(seg(lt, 0, 0.5))));
        inMay.set({ mood: "happy", armL: [30, 10], armR: [30, 10], legs: lt < 0.25 ? "jump" : "stand", blink: blink(t) });
        inClerk.set({ mood: "neutral", armL: [20, 10], armR: [40, -60], look: [-0.6, 0.6] });
        const c = V3(...pose.pos), a = V3(...pose.look);
        shoot(IN.scene, inPeople, c, c, a, null, 1, { ...LOOKS.room, fov: pose.fov ?? 36 }, pose.focus);
        blit();
      }
    }, draw(lt, d, t, blit) {
      const afterTravel = Math.max(0, d - travel);
      const k = afterTravel > 0 ? eio(clamp((lt - travel) / afterTravel)) : 1;
      counterScene(lt, t, { dad: false, mom: false });
      chicks.visible = false;
      box.visible = false;
      scale.visible = true;
      const a = clamp((t - st - 0.2) / (W485 - st - 0.2));
      scale.set(48.5 * overshoot(a) + Math.sin(t * 20) * (1 - a) * 2);
      inMay.set({ mood: a < 1 ? "happy" : "proud", armL: [30, 10], armR: [30, 10], legs: lt < 0.25 ? "jump" : "stand", blink: blink(t) });
      inClerk.set({ mood: "neutral", armL: [20, 10], armR: [40, -60], look: [-0.6, 0.6] });
      shoot(IN.scene, inPeople, V3(1.3, 1.9, 0.6), V3(1.65, 1.85, 0), V3(2.7, 1.75, -2.1), null, k, { ...LOOKS.room, fov: 36 });
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.2, "slide", { dur: 0.9, gain: 0.6 });
    cue(W485, "tock");
  }
  {
    const st = cut(12), wu = Wd("under", 12), travel = 0.55;
    add({ id: "S14", at: st, note: "camera pushes from May to the scale dial in the same room for the limit reveal", transitionIn: {
      duration: travel,
      path: [
        { at: 0, pose: { pos: [1.65, 1.85, 0], look: [2.7, 1.75, -2.1], fov: 36, focus: 2.36 } },
        { at: 0.55, pose: { pos: [2.2, 2.35, -0.55], look: [2.7, 2.4, -2.15], fov: 36, focus: 1.8 } },
        { at: 1, pose: { pos: [2.55, 2.9, -1.1], look: [2.7, 2.8, -2.28], fov: 36, focus: 0.85 } }
      ],
      draw(pose, _u, _lt, _d, t, blit) {
        counterScene(0, t, { dad: false, mom: false });
        chicks.visible = false;
        box.visible = false;
        scale.visible = true;
        scale.set(48.5 + Math.sin(t * 30) * 0.35);
        inMay.set({ mood: _u < 0.5 ? "proud" : "smug" });
        inClerk.set({ mood: "neutral", armL: [20, 10], armR: [40, -60] });
        const c = V3(...pose.pos), a = V3(...pose.look);
        shoot(IN.scene, inPeople, c, c, a, null, 1, { ...LOOKS.room, fov: pose.fov ?? 36, aperture: 0.002 }, pose.focus ?? 0.85);
        blit();
      }
    }, draw(lt, d, t, blit) {
      const afterTravel = Math.max(0, d - travel);
      const k = afterTravel > 0 ? eio(clamp((lt - travel) / afterTravel)) : 1;
      counterScene(lt, t, { dad: false, mom: false });
      chicks.visible = false;
      box.visible = false;
      scale.visible = true;
      scale.set(48.5 + Math.sin(t * 30) * 0.35);
      inMay.set({ mood: "smug" });
      const dial = V3(2.7, 2.8, -2.28);
      shoot(IN.scene, inPeople, V3(2.55, 2.9, -1.1), V3(2.68, 2.84, -1.55), dial, null, k, { ...LOOKS.room, fov: 36, aperture: 0.002 }, 0.85);
      blit();
    } });
    cue(st, "whoosh");
    cue(wu, "ding", { gain: 0.8 });
  }
  {
    const st = cut(13), travel = 0.55;
    add({ id: "S15", at: st, note: "camera pulls back from the dial and returns to the same counter as stamps land", transitionIn: {
      duration: travel,
      path: [
        { at: 0, pose: { pos: [2.68, 2.84, -1.55], look: [2.7, 2.8, -2.28], fov: 36, focus: 0.85 } },
        { at: 0.48, pose: { pos: [1.85, 2.3, -0.5], look: [2.8, 1.9, -2.25], fov: 39, focus: 2.3 } },
        { at: 1, pose: { pos: [0.9, 1.95, 0.7], look: [3, 1.85, -2.2], fov: 36, focus: 3.58 } }
      ],
      draw(pose, _u, lt, _d, t, blit) {
        counterScene(lt, t, { dad: false, mom: false });
        chicks.visible = false;
        box.visible = false;
        scale.visible = true;
        const n = Math.min(10, 4 + Math.floor(lt / 0.32));
        if (inMay.look.stamps !== n)
          inMay.restyle({ stamps: n });
        inClerk.set({ mood: "happy", armR: [95, -20], holdR: PROPS.stamp, armL: [30, -30], v: "st" });
        inMay.set({ mood: "laugh", armL: [30, -10], armR: [30, -10], bob: 3 });
        const c = V3(...pose.pos), a = V3(...pose.look);
        shoot(IN.scene, inPeople, c, c, a, null, 1, { ...LOOKS.room, fov: pose.fov ?? 36 }, pose.focus);
        blit();
      }
    }, draw(lt, d, t, blit) {
      const afterTravel = Math.max(0, d - travel);
      const k = afterTravel > 0 ? eio(clamp((lt - travel) / afterTravel)) : 1;
      counterScene(lt, t, { dad: false, mom: false });
      chicks.visible = false;
      box.visible = false;
      scale.visible = true;
      const n = Math.min(10, 4 + Math.floor(lt / 0.32));
      if (inMay.look.stamps !== n)
        inMay.restyle({ stamps: n });
      const hit = lt % 0.32 / 0.32;
      inClerk.set({ mood: "happy", armR: [lerp(150, 95, eo(hit)), -20], holdR: PROPS.stamp, armL: [30, -30], v: "st" });
      inMay.set({ mood: "laugh", armL: [30, -10], armR: [30, -10], bob: (1 - hit) * 6 });
      shoot(IN.scene, inPeople, V3(0.9, 1.95, 0.7), V3(1.2, 1.95, 0.2), V3(3, 1.85, -2.2), null, k, { ...LOOKS.room, fov: 36 });
      blit();
    } });
    for (let i = 1;i <= 6; i++)
      cue(cut(13) + i * 0.32 - 0.02, "stamp", { gain: 0.8 });
  }
  {
    const st = cut(14);
    add({ id: "S16", at: st, note: "wide: steam train with the U.S. MAIL car rolls across the meadow", draw(lt, d, t, blit) {
      const k = clamp(lt / d);
      const x = -10 + lt * 5.5;
      tr.position.x = x;
      tr.update(t);
      shoot(TR.scene, [], V3(x + 8, 1.4, -3.5), V3(x + 5.5, 2.6, -4.5), V3(x + 0.5, 2, -12), V3(x - 1.5, 2, -12), k, { ...LOOKS.field, aperture: 0.0005, fov: 48 }, 11);
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.05, "chug", { dur: L(15) - st, gain: 0.9 });
  }
  {
    const st = cut(15), wc = Wd("cousin", 15);
    add({ id: "S17", at: st, note: "inside the mail car: May sits on a mail sack, the cousin sorts letters, tips his cap", draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      MC.window.material.map.offset.x = t * 0.25 % 1;
      mcMay.at(-0.55, 0, -3.15);
      mcCousin.at(0.12, 0, -3.95);
      mcMay.set({ mood: "happy", legs: "sit", armL: [40, -30], armR: [40, -30], look: [0.6, 0], blink: blink(t), bob: Math.abs(Math.sin(t * 9)) * 4 });
      const tip = clamp((t - wc) / 0.3) * (1 - clamp((t - wc - 1.4) / 0.3));
      mcCousin.set({ mood: tip > 0.2 ? "proud" : "neutral", armL: [lerp(30, 150, eo(tip)), lerp(-60, 10, tip)], armR: [40, -80], holdR: PROPS.letters, look: [-0.6, 0], v: "l" });
      shoot(MC.scene, [mcMay, mcCousin], V3(-0.3, 1.35, -0.7), V3(-0.2, 1.25, -1.1), V3(-0.2, 1, -3.6), null, k, { ...LOOKS.room, fov: 54 });
      blit();
    } });
    cue(st, "whoosh");
    cue(st, "chug", { dur: L(16) - st, gain: 0.5 });
    cue(wc + 0.1, "pop", { gain: 0.6 });
  }
  {
    const st = cut(16), wd = Wd("door", 16);
    add({ id: "S18", at: st, note: "cousin walks May up grandma's path; the door opens on 'door'; grandma beams", draw(lt, d, t, blit) {
      const k = clamp(lt / d);
      mdDad.group.visible = mdMom.group.visible = false;
      [mdMay, mdCousin, mdGma].forEach((p) => p.group.visible = true);
      const walk = eio(clamp(lt / (wd - st)));
      mdCousin.group.position.copy(gmaFront(1.25, lerp(7.5, 3.6, walk))).setY(walk > 0.85 ? 0.25 : 0);
      mdMay.group.position.copy(gmaFront(0.5, lerp(7.2, 3.3, walk))).setY(walk > 0.85 ? 0.25 : 0);
      mdCousin.set({ legs: walk < 1 ? "walk" : "stand", phase: t * 7, mood: "happy", armL: [40, 0] });
      if (mdMay.look.stamps !== 10)
        mdMay.restyle({ stamps: 10 });
      mdMay.set({ legs: walk < 1 ? "walk" : "stand", phase: t * 9, mood: "happy", armR: [lerp(40, 150, clamp((t - wd) / 0.3)), 10] });
      const open = eo(clamp((t - wd + 0.15) / 0.35));
      gma.door.rotation.y = -open * 1.6;
      mdGma.group.visible = open > 0.15;
      mdGma.group.position.copy(gmaFront(-0.05, 2.3));
      mdGma.set({ mood: open > 0.6 ? "laugh" : "shock", armL: [lerp(10, 120, open), 0], armR: [lerp(10, 120, open), 0] });
      const a = gmaFront(0.2, 3.2);
      shoot(MD.scene, mdPeople, gmaFront(0.4, 10.5).setY(1.8), gmaFront(0.3, 8.2).setY(1.6), gmaFront(0.3, 3.2).setY(1.3), null, eio(k), LOOKS.field);
      blit();
    } });
    cue(st, "whoosh");
    cue(wd, "ding");
    cue(wd + 0.4, "sparkle", { gain: 0.6 });
  }
  {
    const st = cut(17), wb = Wd("banned", 17);
    add({ id: "S19", at: st, note: 'Postmaster General slams his stamp on "banned"; NOTICE: NO PEOPLE pops on the wall', draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      const hit = clamp((t - wb + 0.2) / 0.2);
      ofBoss.set({ mood: t > wb ? "angry" : "neutral", armR: [lerp(40, 140, eo(seg(lt, 0, wb - st - 0.2))) - hit * 110, -20], holdR: PROPS.rubberStamp, armL: [20, 10], v: "rs" });
      notice.visible = false;
      shoot(OF.scene, [ofBoss], V3(0.6, 1.7, 0.4), V3(0.5, 1.65, -0.5), V3(0.4, 1.45, -4), null, k, LOOKS.room);
      blit();
      const pop = clamp((t - wb) / 0.22);
      if (pop > 0) {
        ctx.save();
        ctx.translate(540, 560);
        ctx.rotate(lerp(-0.4, -0.06, eo(pop)));
        const sc = lerp(1.8, 1, eo(pop));
        ctx.scale(sc, sc);
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(-250, -290, 520, 600);
        ctx.fillStyle = "#F4EBD6";
        ctx.fillRect(-270, -310, 520, 600);
        ctx.strokeStyle = "#1F1C33";
        ctx.lineWidth = 8;
        ctx.strokeRect(-250, -290, 480, 560);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#1F1C33";
        ctx.font = "900 92px Inter";
        ctx.fillText("NOTICE", -10, -200);
        ctx.fillStyle = "#B5372E";
        ctx.fillRect(-170, -135, 320, 10);
        ctx.font = "900 70px Inter";
        ctx.fillText("NO PEOPLE", -10, -40);
        ctx.fillStyle = "#1F1C33";
        ctx.font = "800 50px Inter";
        ctx.fillText("MAY BE SENT", -10, 50);
        ctx.fillText("BY MAIL", -10, 115);
        ctx.font = "800 30px Inter";
        ctx.fillText("POSTMASTER GENERAL", -10, 215);
        ctx.restore();
      }
    } });
    cue(st, "whoosh");
    cue(wb, "stamp", { gain: 1 });
    cue(wb + 0.05, "slam", { gain: 0.6 });
  }
  {
    const st = cut(18), wc = Wd("chicks", 18);
    add({ id: "S20", at: st, note: "a crate of peeping chicks on the counter, the clerk happily stamps it", draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      counterScene(lt, t, { dad: false, mom: false, may: false });
      chicks.visible = true;
      chicks.update(t);
      scale.visible = false;
      chicks.chicks.forEach((c) => c.lookAt(mix(V3(0.9, 2.1, -0.2), V3(1.3, 1.95, -1), k)));
      inClerk.at(3.55, 0, -3.3);
      inClerk.set({ mood: "happy", armR: [60, -60], armL: [30, -30], holdR: PROPS.stamp, v: "c" });
      shoot(IN.scene, inPeople, V3(0.9, 2.1, -0.2), V3(1.3, 1.95, -1), V3(3, 1.6, -3.5), null, k, LOOKS.room);
      blit();
    } });
    cue(st, "whoosh");
    cue(st + 0.2, "chirp", { dur: 2.6 });
    cue(wc, "stamp", { gain: 0.7 });
  }
  {
    const st = cut(19), wsis = Wd("sister", 19);
    add({ id: "S21", at: st, note: "little sister stands in a stamped parcel box, smug; RETURN TO SENDER stamp slams down", draw(lt, d, t, blit) {
      const k = eio(clamp(lt / Math.min(d, 2.2)));
      counterScene(lt, t, { dad: false, mom: false, may: false });
      chicks.visible = false;
      scale.visible = true;
      inClerk.at(3.55, 0, -2.5);
      box.visible = true;
      inSis.group.visible = true;
      inSis.at(1.2, 0.02, -1.95);
      inSis.set({ mood: t > wsis + 0.3 ? "sad" : "smug", armL: [150, 20], armR: [20, 10], blink: blink(t) });
      inClerk.set({ mood: "angry", armL: [70, -70], armR: [70, -70], look: [-0.8, 0.6] });
      shoot(IN.scene, inPeople, V3(0, 1.55, 1.3), V3(0.35, 1.45, 0.7), V3(1.5, 1.05, -2), null, k, LOOKS.room);
      blit();
      const sp = clamp((t - wsis - 0.15) / 0.18);
      if (sp > 0) {
        ctx.save();
        ctx.translate(540, 640);
        ctx.rotate(-0.16);
        const s = lerp(2.6, 1.25, eo(sp));
        ctx.scale(s, s);
        ctx.globalAlpha = Math.min(1, sp * 1.5);
        ctx.strokeStyle = "#C8283A";
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.roundRect(-330, -95, 660, 190, 22);
        ctx.stroke();
        ctx.fillStyle = "#C8283A";
        ctx.font = "900 92px Inter";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("RETURN TO", 0, -36);
        ctx.fillText("SENDER", 0, 50);
        ctx.restore();
      }
    } });
    cue(st, "whoosh");
    cue(wsis + 0.15, "stamp", { gain: 1 });
    cue(wsis + 0.17, "slam", { gain: 0.7 });
  }
  return { shots: S, cues: CUES };
}

// src/core/transitions.ts
var finiteVec = (v) => v.length === 3 && v.every(Number.isFinite);
function tangent(keys, index, get) {
  if (index === 0 || index === keys.length - 1)
    return 0;
  const before = keys[index - 1], after = keys[index + 1];
  return (get(after.pose) - get(before.pose)) / (after.at - before.at);
}
function hermite(a, b, ma, mb, dt, u) {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * dt * ma + (-2 * u3 + 3 * u2) * b + (u3 - u2) * dt * mb;
}
function validateCameraPath(keys) {
  if (!Array.isArray(keys) || keys.length < 2)
    throw new Error("Camera travel needs at least two path keys.");
  if (keys[0].at !== 0 || keys[keys.length - 1].at !== 1)
    throw new Error("Camera path must start at 0 and end at 1.");
  for (let i = 0;i < keys.length; i++) {
    const k = keys[i];
    if (!Number.isFinite(k.at) || k.at < 0 || k.at > 1)
      throw new Error(`Camera path key ${i} has invalid time.`);
    if (i > 0 && k.at <= keys[i - 1].at)
      throw new Error("Camera path keys must have strictly increasing times.");
    if (!finiteVec(k.pose.pos) || !finiteVec(k.pose.look))
      throw new Error(`Camera path key ${i} has a non-finite position or aim point.`);
    if (k.pose.fov !== undefined && (!Number.isFinite(k.pose.fov) || k.pose.fov <= 0 || k.pose.fov >= 180))
      throw new Error(`Camera path key ${i} has invalid fov.`);
    if (k.pose.focus !== undefined && (!Number.isFinite(k.pose.focus) || k.pose.focus <= 0))
      throw new Error(`Camera path key ${i} has invalid focus distance.`);
    if (k.pose.roll !== undefined && !Number.isFinite(k.pose.roll))
      throw new Error(`Camera path key ${i} has invalid roll.`);
  }
}
function sampleCameraPath(keys, progress) {
  validateCameraPath(keys);
  const t = clamp(progress, 0, 1);
  let i = keys.findIndex((key, n) => n < keys.length - 1 && t <= keys[n + 1].at);
  if (i < 0)
    i = keys.length - 2;
  const a = keys[i], b = keys[i + 1], dt = b.at - a.at, u = clamp((t - a.at) / dt, 0, 1);
  const vec = (field) => [0, 1, 2].map((axis) => {
    const get = (p) => p[field][axis];
    return hermite(get(a.pose), get(b.pose), tangent(keys, i, get), tangent(keys, i + 1, get), dt, u);
  });
  const scalar = (field) => {
    const av = a.pose[field], bv = b.pose[field];
    if (av === undefined && bv === undefined)
      return;
    const left = av ?? bv, right = bv ?? av;
    const get = (p) => p[field] ?? left;
    return hermite(left, right, tangent(keys, i, get), tangent(keys, i + 1, get), dt, u);
  };
  return {
    pos: vec("pos"),
    look: vec("look"),
    ...scalar("fov") !== undefined ? { fov: scalar("fov") } : {},
    ...scalar("focus") !== undefined ? { focus: scalar("focus") } : {},
    ...scalar("roll") !== undefined ? { roll: scalar("roll") } : {}
  };
}

// src/main.ts
var cv = document.getElementById("cv");
var GL = document.getElementById("gl");
setCtx(cv.getContext("2d"));
var OP = window.OP = { ready: false };
function draw(t) {
  t = clamp(t, 0, T.dur - 0.0001);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.letterSpacing = "0px";
  const S = OP._shots;
  let i = S.length - 1;
  while (i > 0 && S[i].at > t)
    i--;
  const sh = S[i], end = i < S.length - 1 ? S[i + 1].at : T.dur, d = end - sh.at, lt = t - sh.at;
  const blit = () => ctx.drawImage(GL, 0, 0, W, H);
  ctx.save();
  OP._cam = undefined;
  OP._scene = undefined;
  if (sh.active) {
    OP._scene = sh.active.scene;
    stage(sh.active.scene, sh.active.show);
  }
  const travel = sh.transitionIn;
  if (travel && lt < travel.duration) {
    const progress = clamp(lt / travel.duration);
    travel.draw(sampleCameraPath(travel.path, progress), progress, lt, d, t, blit);
  } else {
    sh.draw(lt, d, t, blit);
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.letterSpacing = "0px";
  const fade = Math.min(clamp(t / 0.25), clamp((T.dur - t) / 0.4));
  if (fade < 1) {
    ctx.fillStyle = "#000";
    ctx.globalAlpha = 1 - fade;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  drawCaption(t);
}
(async () => {
  try {
    await document.fonts.load("900 100px Inter");
    await document.fonts.load("800 100px Inter");
    const script = await (await fetch("script.json", { cache: "no-store" })).json();
    await loadTiming();
    buildCaptions(script);
    GL.width = Math.round(1080 * RES);
    GL.height = Math.round(1920 * RES);
    const E = makeEngine(GL, { w: GL.width, h: GL.height, samples: AA });
    const { shots, cues } = buildShots(E);
    const _render = E.render.bind(E);
    E.render = (scene, cam, look) => {
      OP._cam = cam;
      OP._scene = scene;
      return _render(scene, cam, look);
    };
    shots.sort((a, b) => a.at - b.at);
    shots.forEach((shot, i) => {
      const route = shot.transitionIn;
      if (!route)
        return;
      if (i === 0)
        throw new Error(`Shot ${shot.id} cannot have a camera travel transition before the film's first shot`);
      if (!Number.isFinite(route.duration) || route.duration <= 0)
        throw new Error(`Shot ${shot.id} camera travel needs a positive duration`);
      validateCameraPath(route.path);
      const nextAt = shots[i + 1]?.at ?? T.dur;
      if (shot.at + route.duration >= nextAt)
        throw new Error(`Shot ${shot.id} camera travel overlaps the next shot`);
    });
    OP._shots = shots;
    OP.script = script;
    OP.duration = () => T.dur;
    OP.draw = draw;
    OP.auditStates = () => {
      const endOf = (i) => i < shots.length - 1 ? shots[i + 1].at : T.dur;
      const times = [...new Set(shots.flatMap((shot, i) => {
        if (!shot.active)
          return [];
        const end = endOf(i), span = end - shot.at;
        return [shot.at + Math.min(0.04, span / 4), (shot.at + end) / 2, end - Math.min(0.04, span / 4)];
      }).filter((t) => t >= 0 && t < T.dur))].sort((a, b) => a - b);
      const snapshot = () => TOONS.filter((toon) => {
        let node = toon.group;
        while (node && node !== OP._scene)
          node = node.parent;
        return node === OP._scene;
      }).map((toon) => `${toon.name}:${toon.group.visible ? 1 : 0}:${toon.pivot.rotation.x},${toon.pivot.rotation.y},${toon.pivot.rotation.z}`).join("|");
      const forward = new Map;
      times.forEach((t) => {
        draw(t);
        forward.set(t, snapshot());
      });
      const leaks = [];
      [...times].reverse().forEach((t) => {
        draw(t);
        const expected = forward.get(t), actual = snapshot();
        if (expected !== actual) {
          const a = expected.split("|"), b = actual.split("|");
          leaks.push({ t: +t.toFixed(3), actors: a.flatMap((state, i) => state === b[i] ? [] : [state.split(":")[0]]) });
        }
      });
      return leaks;
    };
    OP.frame = (t, q = 0.92) => {
      draw(t);
      return cv.toDataURL("image/jpeg", q);
    };
    OP.shots = () => shots.map((s, i) => ({ id: s.id, at: +s.at.toFixed(3), end: +(i < shots.length - 1 ? shots[i + 1].at : T.dur).toFixed(3), note: s.note || "" }));
    OP.transitions = () => shots.flatMap((s) => s.transitionIn ? [{ shot: s.id, at: +s.at.toFixed(3), duration: s.transitionIn.duration, path: s.transitionIn.path }] : []);
    OP.captions = () => captionList().map((c) => ({ s: +c.s.toFixed(3), e: +c.e.toFixed(3), text: c.words.map((w) => (w.hi ? "*" : "") + w.txt).join(" "), line: c.line, auto: c.auto, rawW: c.rawW, fit: c.fit, renderedW: c.renderedW }));
    OP.captionAudit = () => CAPTION_ANCHOR_FALLBACKS.slice();
    OP.cues = () => cues.slice().sort((a, b) => a.t - b.t);
    OP.seatRisks = () => SEAT_HEIGHT_RISKS.slice();
    OP.propReach = () => measurePropReach();
    OP.propReachWarnings = () => {
      const unsafe = { parcels: 227, sign: 253 };
      return [...USED_PROPS].flatMap((key) => {
        const name = key.split(":", 1)[0];
        return unsafe[name] ? [`PROP_REACH_ADVISORY: PROPS.${name} reaches about ${unsafe[name]} units from the grip (>200); keep the hand and prop clear of the caption band.`] : [];
      });
    };
    OP.auditTimes = () => {
      const times = [];
      for (let t = 0;t < T.dur; t += 0.25)
        times.push(t);
      shots.forEach((shot, i) => {
        const end = shots[i + 1]?.at ?? T.dur, span = end - shot.at, inset = Math.min(0.04, span / 4);
        times.push(shot.at + inset, (shot.at + end) / 2, end - inset);
        if (shot.transitionIn)
          times.push(shot.at, shot.at + shot.transitionIn.duration / 2, shot.at + shot.transitionIn.duration);
      });
      cues.forEach((cue) => times.push(cue.t));
      times.push(...getWordAnchors());
      const unique = [];
      [...new Set(times.filter((t) => Number.isFinite(t) && t >= 0 && t < T.dur))].sort((a, b) => a - b).forEach((t) => {
        if (!unique.length || t - unique[unique.length - 1] > 0.03)
          unique.push(t);
      });
      return unique;
    };
    OP.cutouts = () => {
      const items = TOONS.map((t) => {
        let box = null;
        let inScene = !OP._scene;
        if (!inScene) {
          let n = t.group;
          while (n) {
            if (n === OP._scene) {
              inScene = true;
              break;
            }
            n = n.parent;
          }
        }
        if (inScene && t.group.visible !== false && OP._cam) {
          const cam = OP._cam;
          cam.updateMatrixWorld();
          t.mesh.updateWorldMatrix(true, false);
          const geo = t.mesh.geometry;
          if (!geo.boundingBox)
            geo.computeBoundingBox();
          const bb = geo.boundingBox;
          const corners = [
            [bb.min.x, bb.min.y],
            [bb.min.x, bb.max.y],
            [bb.max.x, bb.min.y],
            [bb.max.x, bb.max.y]
          ];
          let behind = false;
          const xs = [], ys = [];
          for (const [cx, cy] of corners) {
            const v = new THREE7.Vector3(cx, cy, bb.min.z).applyMatrix4(t.mesh.matrixWorld);
            const viewZ = v.clone().applyMatrix4(cam.matrixWorldInverse).z;
            if (viewZ > 0)
              behind = true;
            v.project(cam);
            if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) {
              behind = true;
              v.x = Number.isFinite(v.x) ? v.x : 0;
              v.y = Number.isFinite(v.y) ? v.y : 0;
              v.z = Number.isFinite(v.z) ? v.z : 2;
            }
            if (v.z > 1)
              behind = true;
            const clampPx = (n) => Math.max(-1e4, Math.min(1e4, n));
            xs.push(clampPx((v.x + 1) / 2 * 1080));
            ys.push(clampPx((1 - v.y) / 2 * 1920));
          }
          const cameraPosition = cam.getWorldPosition(new THREE7.Vector3);
          const subjectPosition = t.group.getWorldPosition(new THREE7.Vector3);
          box = {
            x0: Math.round(Math.min(...xs)),
            y0: Math.round(Math.min(...ys)),
            x1: Math.round(Math.max(...xs)),
            y1: Math.round(Math.max(...ys)),
            cameraFov: "fov" in cam && Number.isFinite(cam.fov) ? cam.fov : undefined,
            distance: cameraPosition.distanceTo(subjectPosition)
          };
          if (behind)
            box.behind = true;
        }
        return { id: t.name, desc: t.describe(), pose: t.poseSummary(), overflow: t.overflow(), box, sig: lookSignature(t.look) };
      });
      const toonCanvases = new Set(TOONS.map((t) => t.canvas));
      for (const e of OVERFLOW_CANVASES) {
        if (toonCanvases.has(e.canvas))
          continue;
        items.push({ id: e.label, desc: "registered canvas", pose: e.pose ? e.pose() : "", overflow: scanCanvasOverflow(e.canvas, e.res), box: null, sig: "" });
      }
      return items;
    };
    OP.cast = () => [...CAST.keys()];
    window.__registerOverflowCanvas = registerOverflowCanvas;
    OP.ready = true;
    const q = new URLSearchParams(location.search);
    if (!q.has("capture")) {
      if (q.has("t"))
        draw(+q.get("t"));
      else {
        const audio = new Audio("data/mix.wav");
        let t0 = null;
        const btn = document.getElementById("play");
        btn.hidden = false;
        btn.onclick = () => {
          btn.hidden = true;
          t0 = performance.now();
          audio.currentTime = 0;
          audio.play().catch(() => {});
        };
        const loop = (now) => {
          const t = t0 == null ? 0 : (now - t0) / 1000;
          draw(t);
          if (t0 != null && t > T.dur) {
            t0 = null;
            btn.hidden = false;
          }
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      }
    }
  } catch (e) {
    OP.bootError = String(e instanceof Error ? e.stack : e);
    console.error(e);
  }
})();
