// src/core/toon.ts
import * as THREE from "three";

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
var clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));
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
  shadowTex = new THREE.CanvasTexture(c);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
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
  _attQ = new THREE.Quaternion;
  _attOff = new THREE.Vector3;
  _attW = new THREE.Vector3;
  _envC = new THREE.Color;
  _envFog = new THREE.Color;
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
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const H = height / DEFAULT_RIG_GEOMETRY.heightDivisor;
    const planeW = H * 1280 / 1024, planeH = H * 1408 / 1024;
    const geo = new THREE.PlaneGeometry(planeW, planeH);
    geo.translate(0, H * 552 / 1024, 0);
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.castShadow = castShadow;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const blobW = H / 2 * 0.9;
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(blobW, H / 2 * 0.34), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.55 }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.01;
    this.group = new THREE.Group;
    this.pivot = new THREE.Group;
    this.pivot.rotation.order = "YXZ";
    this.pivot.add(this.mesh);
    this.group.add(this.pivot, this.blob);
    this.group.userData.toon = this;
    this.key = "";
    this.H = H;
    this._facePos = new THREE.Vector3;
    if (multiPlane) {
      const s = H / 1024;
      this.headCanvas = document.createElement("canvas");
      this.headCanvas.width = 1024 * res;
      this.headCanvas.height = 1024 * res;
      this.headG = this.headCanvas.getContext("2d");
      this.headTex = new THREE.CanvasTexture(this.headCanvas);
      this.headTex.colorSpace = THREE.SRGBColorSpace;
      this.headTex.anisotropy = 4;
      const headMat = new THREE.MeshBasicMaterial({ map: this.headTex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, toneMapped: false });
      this.headMesh = new THREE.Mesh(new THREE.PlaneGeometry(1024 * s, 1024 * s), headMat);
      this.headMesh.castShadow = true;
      this.headMesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.headTex, alphaTest: 0.5 });
      this.headMesh.renderOrder = this.mesh.renderOrder + 1;
      this.headPivot = new THREE.Group;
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
      this.pivot.rotation.x = clamp2(pitchAng * 0.45, -0.38, 0.38);
    }
    if (this.multiPlane && this.headPivot)
      this.headPivot.rotation.y = (this.st?.headTurn || 0) * -0.22;
    this.syncBlob();
    this.syncAttachments();
    return this;
  }
  syncBlob() {
    const air = clamp2(this.group.position.y - this.groundY, 0, 3);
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
    const e = clamp2(Math.sqrt(Math.max(t.exposure, 0)), 0, 1.15);
    r *= e;
    gg *= e;
    b *= e;
    const c = this._envC.setRGB(r, gg, b);
    if (t.fogMix > 0)
      c.lerp(this._envFog.set(t.fogColor), clamp2(t.fogMix, 0, 1));
    this.mat.color.copy(c);
    if (this.headMesh)
      this.headMesh.material.color.copy(c);
    return this;
  }
  attach(obj, hand, opts = {}) {
    this._attachments = this._attachments.filter((e) => e.obj !== obj);
    const [rx, ry, rz] = opts.rot ?? [0, 0, 0];
    this._attachments.push({ obj, hand, offset: new THREE.Vector3(...opts.offset ?? [0, 0, 0]), rotQ: new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)) });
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
var _camPitchTmp = new THREE.Vector3;

// src/thumb.ts
var DEFAULT_TITLE = ["THE UNTOLD", "STORY…"];
var POSTER_SPEC = {
  titleLines: [...DEFAULT_TITLE],
  backdrop: {
    top: "#101828",
    mid: "#1D293E",
    bot: "#121822",
    haloCol: "#F2AE48",
    rimCol: "#FFE094",
    streaks: false
  },
  hero: {
    look: {
      hairStyle: "crop",
      hairCol: "#24202E",
      body: "#2C425C",
      workJacket: true,
      jacketCol: "#263850",
      stripeCol: "#EBC84D",
      eyeStyle: "expressive",
      eyeCol: "#3A2319",
      head: "#F5D6BA"
    },
    state: {
      mood: "worried",
      sweat: 0,
      tears: 0,
      armL: [18, -22],
      armR: [48, -74],
      headTilt: -4,
      look: [-0.28, 0.2]
    }
  },
  note: {
    eyebrow: "Look closer —",
    line: "Every detail told the truth.",
    rotation: -0.025
  }
};
function renderToonSprite(look, st) {
  const res = 2;
  const c = document.createElement("canvas");
  c.width = 1280 * res;
  c.height = 1408 * res;
  const g = c.getContext("2d");
  g.scale(res, res);
  g.translate(384, 256);
  drawToon(g, look, st);
  return c;
}
function drawNoteCard(g, cx, cy, w, h, note, scale = 1) {
  g.save();
  g.translate(cx, cy);
  g.rotate(note.rotation ?? -0.025);
  g.scale(scale, scale);
  g.save();
  g.translate(-22, -26);
  g.rotate(-0.07);
  g.fillStyle = "rgba(8, 12, 20, 0.45)";
  g.beginPath();
  g.roundRect(-w / 2 + 10, -h / 2 + 12, w, h, 14);
  g.fill();
  g.fillStyle = "#FDF6E4";
  g.strokeStyle = INK;
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, 14);
  g.fill();
  g.stroke();
  g.restore();
  g.fillStyle = "rgba(6, 10, 18, 0.58)";
  g.beginPath();
  g.roundRect(-w / 2 + 14, -h / 2 + 18, w, h, 16);
  g.fill();
  const pg = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  pg.addColorStop(0, "#FDF5DF");
  pg.addColorStop(1, "#EFE2C4");
  g.fillStyle = pg;
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, 16);
  g.fill();
  g.stroke();
  g.fillStyle = "#D9C9A5";
  g.beginPath();
  g.moveTo(w / 2 - 58, -h / 2);
  g.lineTo(w / 2, -h / 2 + 58);
  g.lineTo(w / 2 - 58, -h / 2 + 58);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = "#20263A";
  g.textBaseline = "middle";
  g.textAlign = "left";
  const lx = -w / 2 + 44;
  g.font = "italic 700 42px Caladea, Georgia, serif";
  g.fillText(note.eyebrow, lx, -38);
  const uw = g.measureText(note.eyebrow).width;
  g.strokeStyle = "rgba(32, 38, 58, 0.42)";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(lx, -14);
  g.lineTo(lx + uw, -14);
  g.stroke();
  let lineSize = 46;
  g.font = `italic 700 ${lineSize}px Caladea, Georgia, serif`;
  const maxTextW = w - 88;
  while (g.measureText(note.line).width > maxTextW && lineSize > 24) {
    lineSize -= 2;
    g.font = `italic 700 ${lineSize}px Caladea, Georgia, serif`;
  }
  g.fillText(note.line, lx, 38);
  g.restore();
}
function paintTitleTypography(g, w, titleLines) {
  g.save();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.miterLimit = 2;
  const lines = [
    { text: titleLines[0], y: 155, size: 108, fill: "#FFFDF7", shadow: "rgba(10, 12, 22, 0.85)" },
    { text: titleLines[1], y: 278, size: 112, fill: "#F5D076", shadow: "rgba(10, 12, 22, 0.90)" }
  ];
  for (const ln of lines) {
    let size = ln.size;
    g.font = `900 ${size}px Inter, sans-serif`;
    while (g.measureText(ln.text).width > w - 96 && size > 54) {
      size -= 4;
      g.font = `900 ${size}px Inter, sans-serif`;
    }
    g.shadowColor = ln.shadow;
    g.shadowBlur = 24;
    g.shadowOffsetY = 8;
    g.strokeStyle = INK;
    g.lineWidth = Math.round(size * 0.19);
    g.strokeText(ln.text, w / 2, ln.y);
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    g.fillStyle = ln.fill;
    g.fillText(ln.text, w / 2, ln.y);
  }
  g.restore();
}
function splitTitleTwoLines(raw) {
  const words = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (!words.length)
    return [...DEFAULT_TITLE];
  if (words.length === 1)
    return [words[0].toUpperCase(), ""];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" ").toUpperCase(), words.slice(mid).join(" ").toUpperCase()];
}
function renderPoster(canvas, mode, spec = POSTER_SPEC) {
  const isWide = mode === "16x9";
  const W = isWide ? 1280 : 1080;
  const H = isWide ? 721 : 1920;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  g.clearRect(0, 0, W, H);
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, spec.backdrop.top);
  bg.addColorStop(0.55, spec.backdrop.mid);
  bg.addColorStop(1, spec.backdrop.bot);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  const lampX = W * 0.72;
  const lampY = isWide ? H * 0.25 : H * 0.26;
  const halo = g.createRadialGradient(lampX, lampY, 20, lampX, lampY, isWide ? 560 : 720);
  halo.addColorStop(0, `${spec.backdrop.haloCol}99`);
  halo.addColorStop(0.45, `${spec.backdrop.haloCol}3A`);
  halo.addColorStop(1, `${spec.backdrop.haloCol}00`);
  g.fillStyle = halo;
  g.fillRect(0, 0, W, H);
  if (spec.backdrop.streaks) {
    g.save();
    g.strokeStyle = "rgba(175, 205, 240, 0.16)";
    g.lineWidth = 3;
    g.lineCap = "round";
    for (let i = 0;i < 28; i++) {
      const rx = i * 89 % (W * 0.55);
      const ry = i * 157 % (H * 0.85);
      g.beginPath();
      g.moveTo(rx, ry);
      g.lineTo(rx - 14, ry + 78);
      g.stroke();
    }
    g.restore();
  }
  const heroSpr = renderToonSprite(spec.hero.look, spec.hero.state);
  const compSpr = spec.companion ? renderToonSprite(spec.companion.look, spec.companion.state) : null;
  if (isWide) {
    const hScale = 0.44;
    const hCx = compSpr ? 920 : 835;
    const rim = g.createRadialGradient(hCx, 210, 20, hCx, 210, 290);
    rim.addColorStop(0, `${spec.backdrop.rimCol}5C`);
    rim.addColorStop(1, `${spec.backdrop.rimCol}00`);
    g.fillStyle = rim;
    g.fillRect(0, 0, W, H);
    g.drawImage(heroSpr, hCx - heroSpr.width * hScale / 2, -110, heroSpr.width * hScale, heroSpr.height * hScale);
    if (compSpr) {
      const cScale = 0.4;
      g.drawImage(compSpr, 240 - compSpr.width * cScale / 2, -55, compSpr.width * cScale, compSpr.height * cScale);
    }
    const bot = g.createLinearGradient(0, H * 0.62, 0, H);
    bot.addColorStop(0, "rgba(10, 14, 24, 0)");
    bot.addColorStop(1, "rgba(10, 14, 24, 0.82)");
    g.fillStyle = bot;
    g.fillRect(0, H * 0.62, W, H * 0.38);
    if (spec.note)
      drawNoteCard(g, compSpr ? 600 : 325, 550, 620, 210, spec.note, 0.72);
    return;
  }
  const topOffset = mode === "cover" ? 95 : 0;
  const hCx = compSpr ? 710 : 540;
  const hScale = compSpr ? 0.84 : 0.92;
  const heroRim = g.createRadialGradient(hCx, 580 + topOffset * 0.4, 30, hCx, 580 + topOffset * 0.4, 460);
  heroRim.addColorStop(0, `${spec.backdrop.rimCol}6B`);
  heroRim.addColorStop(1, `${spec.backdrop.rimCol}00`);
  g.fillStyle = heroRim;
  g.fillRect(0, 0, W, H);
  const hw = heroSpr.width * hScale;
  const hh = heroSpr.height * hScale;
  g.drawImage(heroSpr, hCx - hw / 2, 48 + topOffset * 0.45, hw, hh);
  if (compSpr) {
    const cScale = 0.72;
    const cw = compSpr.width * cScale;
    const ch = compSpr.height * cScale;
    g.drawImage(compSpr, 280 - cw / 2, 165 + topOffset * 0.35, cw, ch);
  }
  if (mode === "cover") {
    const topScrim = g.createLinearGradient(0, 0, 0, 440);
    topScrim.addColorStop(0, "rgba(8, 12, 22, 0.88)");
    topScrim.addColorStop(0.75, "rgba(8, 12, 22, 0.36)");
    topScrim.addColorStop(1, "rgba(8, 12, 22, 0)");
    g.fillStyle = topScrim;
    g.fillRect(0, 0, W, 440);
  }
  const botScrim = g.createLinearGradient(0, 1340, 0, H);
  botScrim.addColorStop(0, "rgba(8, 12, 22, 0)");
  botScrim.addColorStop(0.45, "rgba(8, 12, 22, 0.60)");
  botScrim.addColorStop(1, "rgba(8, 12, 22, 0.92)");
  g.fillStyle = botScrim;
  g.fillRect(0, 1340, W, H - 1340);
  if (spec.note)
    drawNoteCard(g, 540, 1655, 830, 260, spec.note, 1);
  if (mode === "cover")
    paintTitleTypography(g, W, spec.titleLines);
}
window.THUMB = {
  ready: true,
  async init() {
    if (POSTER_SPEC.titleLines[0] !== DEFAULT_TITLE[0] || POSTER_SPEC.titleLines[1] !== DEFAULT_TITLE[1])
      return;
    try {
      const res = await fetch("script.json", { cache: "no-store" });
      if (!res.ok)
        return;
      const script = await res.json();
      if (typeof script?.title === "string" && script.title.trim()) {
        POSTER_SPEC.titleLines = splitTitleTwoLines(script.title);
      }
    } catch {}
  },
  render(m) {
    const cv = document.getElementById("cv");
    renderPoster(cv, m, POSTER_SPEC);
    return cv.toDataURL("image/jpeg", 0.94);
  }
};
export {
  POSTER_SPEC,
  renderPoster
};
