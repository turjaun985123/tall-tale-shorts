// Inside Out engine: canvas, palette, math and drawing primitives.
// Every drawing function in the kit uses the shared `ctx` exported here (set once by main.js).
export const W = 1080, H = 1920, FPS = 30;
export let ctx: CanvasRenderingContext2D;
export function setCtx(c: CanvasRenderingContext2D) { ctx = c; }

// The style sheet palette. Only these (plus the derived shades) appear on screen.
export const C = {
  skin: '#E8B89A', pink: '#E57A8A', red: '#D62839', cyan: '#4FD1E8', yellow: '#FFD43B', bg: '#F4F1EA',
  // derived shades (darker / lighter tones of the palette, used for flat shading)
  pinkLight: '#F29AA7', pinkDark: '#C9566E', skinShade: '#D49C7E', navy: '#0E1A2B', xnavy: '#0B2238',
  hair: '#3B2A20', hairHi: '#5A4030', shirt: '#3A7BD5', shirtShade: '#2F67BE', pants: '#1F2A44', pantsShade: '#18213A',
  ink: '#1A1A1E', mouth: '#6B2A2A', gum: '#F7F4EE', gumEdge: '#C9C2B5', white: '#FFFFFF',
  stomachBg: '#B83A55', stomachBgDark: '#A3304A', stomachFold: '#D4637C', floor: '#E4DCCB', sky: '#BFE3F2',
  leaf: '#5BAE6A', pot: '#C8734A', watch: '#1E2A44',
};

// ---------- math ----------
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const seg = (t: number, a: number, b: number) => clamp((t - a) / ((b - a) || 1e-6));
export const eo = (t: number) => 1 - Math.pow(1 - t, 3);
export const eio = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const eob = (t: number) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
export const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const TAU = Math.PI * 2;
/** the body-drop (`by`) contribution of sitting at seat height `sitDrop` (stage units above
 *  the feet line), from toon.ts's seat-contact solver (v6 FIX-SIT): puts the seated body
 *  bottom exactly ON the seat surface. Lives here (dependency-free) because BOTH toon.ts
 *  (the painter) and moves.ts (sitDown/standUp's crouch) must use the identical value —
 *  that identity is what makes the legs-cut frame pop-free. */
export const sitBodyDrop = (sitDrop: number): number => (400 - sitDrop) / 0.98;
/** the body-drop (`by`) contribution of a full kneel (v6 Agent 07, seam e):
 *  the kneeling knee fixes the hip one thigh-length above the floor —
 *  hipY = 1000 − thigh, and by = (hipY − 574)/0.98 = (426 − thigh)/0.98
 *  (adult thigh 210 → 220.41; kid thigh scales by the FIX-SIT leg ratio
 *  239.8/426 → 314.06). Lives here beside sitBodyDrop for the same reason:
 *  toon.ts's solveKneelBody and moves.ts's kneelClip descent must use the
 *  identical value or the legs-cut frame pops. */
export const kneelBodyDrop = (kid = false): number => (426 - 210 * (kid ? 239.8 / 426 : 1)) / 0.98;
/** gaitSweep(theta) — the stance-linear foot-sweep factor of the v6 foot-lock
 *  profile (Agent 07, findings6/p7-07.md seam a), in units of HALF the stride:
 *  +1 = foot planted a half-stride AHEAD of the hip, −1 = a half-stride
 *  BEHIND at toe-off, 0 = under the hip. `theta` is the travel-increasing
 *  cycle angle (theta = −phase under the FIX-WALK sign law: phase decreases
 *  as distance grows). Contact is the half-cycle |wrap(theta)| ≤ π/2 — the
 *  same half where the painter's lift is 0 — and there the factor is LINEAR
 *  in theta, so a foot placed by it travels at exactly the body's speed in
 *  the opposite direction: its world velocity through contact is 0 at ANY
 *  stride (the pre-v6 sinusoidal profile could only cancel at one native
 *  stride and still wobbled ±0.211·A there). The flight half returns the
 *  foot on −sin(theta) (continuous at both boundaries, ±1 at the contact
 *  edges, 0 at mid-flight). Lives here (dependency-free) because BOTH
 *  toon.ts (the leg painter) and locomotion.ts (footOffsetX, the drift
 *  measurement transcription) must evaluate the IDENTICAL profile. */
export const gaitSweep = (theta: number): number => {
  const tw = Math.atan2(Math.sin(theta), Math.cos(theta));
  return Math.abs(tw) <= Math.PI / 2 ? -tw / (Math.PI / 2) : -Math.sin(theta);
};

// ---------- primitives ----------
export function rr(x: number, y: number, w: number, h: number, r: number) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
export function circle(x: number, y: number, r: number, fill: string) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
export function ell(x: number, y: number, rx: number, ry: number, fill: string, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
export function line(pts: ReadonlyArray<readonly [number, number]>, color: string, w: number) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
}
export function fillAll(color: string) { ctx.fillStyle = color; ctx.fillRect(-300, -300, W + 600, H + 600); }
/** outlined bold text (the caption look), centred at x, y */
export function bigText(text: string, x: number, y: number, size: number, fill: string = C.white, rot = 0, sc = 1) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
  ctx.font = `900 ${size}px Inter`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.2; ctx.strokeStyle = C.ink; ctx.strokeText(text, 0, 0); ctx.fillStyle = fill; ctx.fillText(text, 0, 0);
  ctx.restore();
}
