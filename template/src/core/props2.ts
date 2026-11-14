// Canvas (held) props expansion (v6, Agent 23): the bird-care story props for the
// Finn-the-Fox film, drawn in the toon.ts PROPS idiom — flat colours, INK outline,
// grip at (x, y), everything painted relative to the grip. NEW FILE: toon.ts's PROPS
// map is integrator territory; these live in PROPS2 here and merge at integration.
// The held checker's block idiom (the PROPS map block + `^  id:` entries) is honoured
// verbatim so library_check finds them in this file unchanged.
// REACH CONTRACT (v5 D5, task restated): max distance from the grip ≤ 200 units —
// every entry below is designed ≤ 130 and the seat's tests MEASURE the painted
// reach with a recording context (control points + arc extremes + half line width).
import type { PropFn } from './toon';

export const PROP2_PALETTE = {
  ink: '#1F1C33',
  twig: '#7A5234', twigDark: '#5A3E2A', twigLight: '#9A6A43',
  egg: '#BFD9EA', eggSpot: '#7FA3BC',
  cloth: '#F4EFE4', clothStripe: '#D8343F', clothShade: '#E3DCC8',
  glass: '#BFE6F5', glassShade: '#8FC3DC', rubber: '#D8584A', drop: '#5EA9D6',
  splint: '#C9B48A', splintDark: '#A98F5F', wrap: '#E9D7A5',
  berry: '#B5372E', berryDark: '#8A2E2E', berryHi: '#E88A8A',
  leaf: '#5DA83E', leafDark: '#3E7C43',
  white: '#FFFFFF',
} as const;
const K = PROP2_PALETTE;

/** a twig nest cradling `eggs` eggs — carried in two hands / set down as the bird's bed.
 *  Bowl spans x −72..72, y −14..40 from the grip; eggs peek over the rim. */
export const nest = (eggs = 2): PropFn => (g, x, y) => {
  g.lineCap = 'round';
  // back rim twigs (behind the eggs)
  g.strokeStyle = K.twigDark; g.lineWidth = 7;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x, y + 16, 62 - i * 5, Math.PI * (1.08 + i * 0.05), Math.PI * (1.72 - i * 0.04)); g.stroke(); }
  // eggs
  for (let i = 0; i < eggs; i++) {
    const ex = x + (i - (eggs - 1) / 2) * 34, ey = y - 2 - (i % 2) * 4;
    g.fillStyle = K.egg; g.strokeStyle = K.ink; g.lineWidth = 5;
    g.beginPath(); g.ellipse(ex, ey, 17, 21, (i - 0.5) * 0.15, 0, 7); g.fill(); g.stroke();
    g.fillStyle = K.eggSpot; [[-6, -8], [5, 2], [-2, 9]].forEach(([dx, dy]) => { g.beginPath(); g.arc(ex + dx, ey + dy, 2.6, 0, 7); g.fill(); });
  }
  // bowl: interlaced twig arcs, three rows
  for (let r = 0; r < 3; r++) {
    g.strokeStyle = [K.twig, K.twigLight, K.twigDark][r]; g.lineWidth = 8;
    g.beginPath(); g.arc(x, y + 2 + r * 4, 66 - r * 6, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
    g.strokeStyle = K.ink; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y + 2 + r * 4, 66 - r * 6, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
  }
  // woven cross-twigs + a soft lining tuft
  g.strokeStyle = K.twigDark; g.lineWidth = 5;
  [-44, -16, 14, 42].forEach((dx, i) => { g.beginPath(); g.moveTo(x + dx, y + 26 + (i % 2) * 6); g.lineTo(x + dx + 10, y + 2); g.stroke(); });
  g.strokeStyle = K.leaf; g.lineWidth = 4;
  [-30, 0, 30].forEach((dx) => { g.beginPath(); g.moveTo(x + dx, y + 30); g.quadraticCurveTo(x + dx + 4, y + 40, x + dx + 10, y + 38); g.stroke(); });
};

/** a bandage roll with a loose strip tail — the wing-dressing prop */
export const bandage: PropFn = (g, x, y) => {
  // loose strip, hanging from the roll and curling at the end
  g.fillStyle = K.cloth; g.strokeStyle = K.ink; g.lineWidth = 5;
  g.beginPath(); g.moveTo(x + 14, y - 38); g.quadraticCurveTo(x + 34, y - 4, x + 26, y + 26); g.quadraticCurveTo(x + 22, y + 40, x + 34, y + 42); g.lineTo(x + 44, y + 30); g.quadraticCurveTo(x + 34, y + 22, x + 40, y - 2); g.quadraticCurveTo(x + 46, y - 26, x + 30, y - 44); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = K.clothStripe; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 30, y + 30); g.lineTo(x + 42, y + 22); g.stroke();
  // the roll: concentric spiral
  g.fillStyle = K.cloth; g.strokeStyle = K.ink; g.lineWidth = 6;
  g.beginPath(); g.arc(x, y - 52, 34, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = K.clothShade; g.lineWidth = 5;
  g.beginPath(); g.arc(x, y - 52, 24, 0.4, 5.4); g.stroke();
  g.beginPath(); g.arc(x, y - 52, 15, 2.2, 7.2); g.stroke();
  g.fillStyle = K.clothShade; g.beginPath(); g.arc(x, y - 52, 6, 0, 7); g.fill();
  g.strokeStyle = K.clothStripe; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 33, y - 60); g.lineTo(x + 30, y - 66); g.stroke();
};

/** a water dropper (pipette): rubber bulb, glass tube, one droplet at the tip —
 *  for giving the injured bird water, drop by drop */
export const dropper: PropFn = (g, x, y) => {
  g.save(); g.translate(x, y); g.rotate(0.72);
  // glass tube (drawn first, bulb caps it)
  g.fillStyle = K.glass; g.strokeStyle = K.ink; g.lineWidth = 5;
  g.beginPath(); g.roundRect(-8, -34, 16, 96, 7); g.fill(); g.stroke();
  g.fillStyle = K.glassShade; g.fillRect(-8, 26, 16, 30);
  g.strokeStyle = K.ink; g.lineWidth = 4; g.beginPath(); g.moveTo(-8, 56); g.lineTo(0, 74); g.lineTo(8, 56); g.stroke();
  // rubber bulb
  g.fillStyle = K.rubber; g.beginPath(); g.ellipse(0, -52, 17, 22, 0, 0, 7); g.fill(); g.stroke();
  g.fillStyle = K.white; g.globalAlpha = 0.45; g.beginPath(); g.ellipse(-6, -60, 5, 9, 0.4, 0, 7); g.fill(); g.globalAlpha = 1;
  g.restore();
  // the droplet, just leaving the tip
  g.fillStyle = K.drop; g.strokeStyle = K.ink; g.lineWidth = 4;
  g.beginPath(); g.moveTo(x + 52, y + 62); g.quadraticCurveTo(x + 62, y + 76, x + 52, y + 82); g.quadraticCurveTo(x + 42, y + 76, x + 52, y + 62); g.fill(); g.stroke();
};

/** two splint sticks with binding wraps — sized for a small wing or leg */
export const splint: PropFn = (g, x, y) => {
  g.save(); g.translate(x, y); g.rotate(-0.06);
  // sticks
  g.fillStyle = K.splint; g.strokeStyle = K.ink; g.lineWidth = 5;
  g.beginPath(); g.roundRect(-24, -80, 13, 168, 6); g.fill(); g.stroke();
  g.beginPath(); g.roundRect(11, -80, 13, 168, 6); g.fill(); g.stroke();
  g.strokeStyle = K.splintDark; g.lineWidth = 3;
  g.beginPath(); g.moveTo(-18, -66); g.lineTo(-18, 74); g.moveTo(17, -60); g.lineTo(17, 70); g.stroke();
  // binding wraps crossing between the sticks
  g.fillStyle = K.wrap;
  [-38, 0, 38].forEach((wy) => { g.beginPath(); g.roundRect(-27, wy - 10, 54, 20, 5); g.fill(); g.strokeStyle = K.ink; g.lineWidth = 4; g.stroke(); });
  g.strokeStyle = K.clothStripe; g.lineWidth = 3;
  [-38, 0, 38].forEach((wy) => { g.beginPath(); g.moveTo(-27, wy); g.lineTo(27, wy); g.stroke(); });
  g.restore();
};

/** a berry sprig: curved stem, two leaves, a cluster of five berries (bird food /
 *  the recovery treat) */
export const berrySprig: PropFn = (g, x, y) => {
  // stem
  g.strokeStyle = K.leafDark; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x, y + 42); g.quadraticCurveTo(x - 6, y, x + 2, y - 62); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.moveTo(x - 2, y - 20); g.quadraticCurveTo(x - 22, y - 30, x - 32, y - 48); g.stroke();
  g.beginPath(); g.moveTo(x, y - 34); g.quadraticCurveTo(x + 20, y - 44, x + 30, y - 58); g.stroke();
  // leaves
  g.fillStyle = K.leaf; g.strokeStyle = K.ink; g.lineWidth = 4;
  g.beginPath(); g.ellipse(x - 34, y - 52, 17, 8, -0.7, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(x + 32, y - 64, 17, 8, -0.5, 0, 7); g.fill(); g.stroke();
  g.strokeStyle = K.leafDark; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 46, y - 44); g.lineTo(x - 24, y - 58); g.moveTo(x + 22, y - 58); g.lineTo(x + 42, y - 70); g.stroke();
  // berries
  const berry = (bx: number, by: number, r: number, col: string) => {
    g.fillStyle = col; g.strokeStyle = K.ink; g.lineWidth = 4;
    g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill(); g.stroke();
    g.fillStyle = K.berryHi; g.beginPath(); g.ellipse(bx - r * 0.35, by - r * 0.4, r * 0.28, r * 0.18, -0.6, 0, 7); g.fill();
  };
  berry(x - 36, y - 56, 12, K.berry); berry(x + 36, y - 68, 12, K.berryDark);
  berry(x - 12, y - 74, 13, K.berryDark); berry(x + 14, y - 80, 13, K.berry); berry(x + 1, y - 58, 11, K.berry);
};

/** the PROPS2 map — merges into toon.ts PROPS at integration (same PropFn currency) */
export const PROPS2: { nest: typeof nest; bandage: PropFn; dropper: PropFn; splint: PropFn; berrySprig: PropFn } = {
  nest: nest,
  bandage: bandage,
  dropper: dropper,
  splint: splint,
  berrySprig: berrySprig,
};
