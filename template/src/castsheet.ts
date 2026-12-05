// Cast sheet page (v5 Phase 3): stages ONE library item per CAST.draw(i) call on a
// plain set — poses, moods, looks and held props, all drawn with core/toon's
// drawToon — plus, appended at the end since v7.6, the character design sheets:
// the turnaround sweep (kind 'turn') and the proportion comparison (kind
// 'proportion'), staged by the same drawToon path (see TURN_YAWS / stageProportion).
// In the Chrome era `tools/capture.mjs castsheet` rendered every
// library preview from this page; it uses the same cast and staging data
// (canvas items on a plain backdrop; no three.js scene, no film).
// Preview files are named <kind>-<id>.jpg after the library/index.json convention.
import { drawToon, MOODS, PROPS, type Mood, type PropFn, type ToonLook, type ToonState } from './core/toon';
import { POSES, POSE_NAMES } from './core/poses';
import { LOOK_PRESETS } from './core/looks';

export interface CastItem { kind: string; id: string; name: string }

const cv = document.getElementById('cv') as HTMLCanvasElement;
const g = cv.getContext('2d')!;

const BASE_LOOK: ToonLook = { body: '#7A5FBF', hat: 'none' };
const ALL_PROPS = PROPS as unknown as Record<string, (...a: never[]) => unknown>;
function propFn(id: string): PropFn {
  const raw = ALL_PROPS[id];
  // Factories (book/cash/sign/map — declared with <= 2 params) RETURN the PropFn;
  // direct PropFns take (g, x, y, ...) — 3+ declared params. Defaults apply.
  return (raw.length <= 2 ? (raw as () => PropFn)() : raw) as PropFn;
}

// --- Turnaround sweep (v7.6) -------------------------------------------------
// A Toon is a flat cut-out: in a film its plane yaws relative to the camera
// (Toon.face() aims the pivot; fixed-facing shots hold a pivot offset), and
// characters stay readable only to ±75° of facing — at 90° the plane is an
// invisible edge-on sliver (STYLE §9). There is NO back view. The sheet
// therefore shows the honest ±60° working range (STYLE §9's camera margin),
// staged the two ways the engine itself represents a turn on the drawing:
//   1. plane foreshortening — a plane yawed θ from the camera projects
//      cos(θ) of its width (applied in stage() about the figure's centre);
//   2. headTurn — the drawing's own turn channel (STYLE §8: features shift
//      headTurn × 30 units, hat lags at × 18, eye spacing compresses).
//      headTurn is mapped yaw/75 so the ±75° honesty limit is |headTurn| 1
//      and the sheet's ±60° edge lands on ±0.8, STYLE §8's stated working
//      limit for the channel. Sign: + yaw = turned toward screen-right,
//      matching headTurn's + convention.
const TURN_YAWS = [-60, -30, 0, 30, 60] as const;
function turnId(base: string, yaw: number): string {
  // Negative yaws carry a double dash: turn-adult--60 is the −60° frame.
  return yaw < 0 ? `${base}--${-yaw}` : `${base}-${yaw}`;
}
interface TurnSpec { look: ToonLook; height: number; yaw: number }
const TURN_SPECS = new Map<string, TurnSpec>();
const TURN_ITEMS: CastItem[] = [];
for (const base of ['adult', 'kid'] as const) {
  const p = LOOK_PRESETS[base];
  for (const yaw of TURN_YAWS) {
    const id = turnId(base, yaw);
    TURN_ITEMS.push({ kind: 'turn', id, name: `turn ${base} ${yaw} deg` });
    TURN_SPECS.set(id, { look: { ...BASE_LOOK, ...p.look }, height: p.height ?? 1.75, yaw });
  }
}

export const CAST_ITEMS: CastItem[] = [
  ...POSE_NAMES.map((id) => ({ kind: 'pose', id: id as string, name: `pose ${id}` })),
  ...MOODS.map((id) => ({ kind: 'mood', id: id as string, name: `mood ${id}` })),
  ...Object.keys(LOOK_PRESETS).map((id) => ({ kind: 'look', id, name: `look ${id}` })),
  ...Object.keys(PROPS).map((id) => ({ kind: 'held', id, name: `prop ${id}` })),
  // v7.6 design sheets — appended AFTER every existing item: existing item
  // order (and therefore existing preview filenames / contact-sheet layout)
  // is production-compared and must not shift.
  ...TURN_ITEMS,
  { kind: 'proportion', id: 'cast-heights', name: 'proportion kid adult tall elder' },
];

const FLOOR_Y = 1560;
function stage(look: ToonLook, st: ToonState, heightM = 1.75, yawDeg = 0): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#EFE7D6'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#DCCBA6'; g.fillRect(0, FLOOR_Y, cv.width, cv.height - FLOOR_Y);
  g.fillStyle = 'rgba(60,45,20,0.18)';
  g.beginPath(); g.ellipse(cv.width / 2, FLOOR_Y + 18, 280, 40, 0, 0, Math.PI * 2); g.fill();
  // drawToon paints in raw stage coords (512x1024 box, figure centred at x=256,
  // feet at y=1000): scale the stage so the feet land on FLOOR_Y, centred.
  const s = 1.35 * (heightM / 1.75);
  g.translate(cv.width / 2 - 256 * s, FLOOR_Y - 1000 * s);
  g.scale(s, s);
  if (yawDeg !== 0) {
    // Plane foreshortening for the turnaround sweep: a cut-out plane yawed
    // yawDeg from the camera projects cos(yaw) of its width, compressed
    // about the figure's own centre axis (stage x=256). Yaw 0 skips the
    // extra transforms entirely, so every pre-v7.6 item renders unchanged.
    const c = Math.cos((yawDeg * Math.PI) / 180);
    g.translate(256, 0); g.scale(c, 1); g.translate(-256, 0);
  }
  drawToon(g, look, st);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

// Proportion comparison (v7.6): the four height-bearing LOOK_PRESETS staged
// side by side on ONE floor line, each at its registered height, so height /
// proportion drift against the cast registry is visible at a glance. Elder
// carries its elderStoop pose, exactly as the 'look' items stage it.
function stageProportion(): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#EFE7D6'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#DCCBA6'; g.fillRect(0, FLOOR_Y, cv.width, cv.height - FLOOR_Y);
  g.fillStyle = 'rgba(60,45,20,0.35)'; g.fillRect(0, FLOOR_Y, cv.width, 4);
  const order = ['kid', 'adult', 'tall', 'elder'] as const;
  order.forEach((key, idx) => {
    const p = LOOK_PRESETS[key];
    const h = p.height ?? 1.75;
    const s = 1.35 * (h / 1.75);
    const cx = (cv.width * (idx + 0.5)) / order.length;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = 'rgba(60,45,20,0.18)';
    g.beginPath(); g.ellipse(cx, FLOOR_Y + 18, 120, 17, 0, 0, Math.PI * 2); g.fill();
    g.translate(cx - 256 * s, FLOOR_Y - 1000 * s);
    g.scale(s, s);
    drawToon(g, { ...BASE_LOOK, ...p.look }, p.pose ? { ...POSES[p.pose as keyof typeof POSES] } : {});
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#5A4A28'; g.font = '700 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(`${key} ${h.toFixed(2)} m`, cx, FLOOR_Y + 100);
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
}

function draw(i: number): void {
  const it = CAST_ITEMS[i];
  if (!it) return;
  if (it.kind === 'pose') stage(BASE_LOOK, { ...POSES[it.id as keyof typeof POSES] });
  else if (it.kind === 'mood') stage(BASE_LOOK, { mood: it.id as Mood });
  else if (it.kind === 'look') {
    const p = LOOK_PRESETS[it.id as keyof typeof LOOK_PRESETS];
    stage({ ...BASE_LOOK, ...p.look }, p.pose ? { ...POSES[p.pose as keyof typeof POSES] } : {}, p.height);
  } else if (it.kind === 'turn') {
    const spec = TURN_SPECS.get(it.id);
    if (spec) stage(spec.look, { headTurn: spec.yaw / 75 }, spec.height, spec.yaw);
  } else if (it.kind === 'proportion') stageProportion();
  else stage(BASE_LOOK, { holdR: propFn(it.id), armR: [72, -38], armL: [14, 8] });
}

function label(i: number): void {
  const it = CAST_ITEMS[i];
  if (!it) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, 92);
  g.fillStyle = '#fff'; g.font = '700 54px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillText(`${it.kind} — ${it.id}`, 22, 62);
}

const CAST = { ready: false, bootError: null as string | null, items: () => CAST_ITEMS, draw, label };
(window as unknown as { CAST: typeof CAST }).CAST = CAST;
try { draw(0); } catch (e) { CAST.bootError = e instanceof Error ? e.message : String(e); }
// Previews must not render in fallback fonts (held-prop lettering is Inter):
// ready only once the font set settles.
if (typeof document.fonts?.ready?.then === 'function') document.fonts.ready.then(() => { CAST.ready = true; });
else CAST.ready = true;
