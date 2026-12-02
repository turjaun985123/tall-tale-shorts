// Tall Tale Theatrical Poster Composer (`tools/render_thumbs.mjs` -> `-cover.jpg`, `-thumb.jpg`, `-thumb-16x9.jpg`).
// Customize `POSTER_SPEC` per story with your real `CAST` looks, hero emotion, companion, and key prop/note card.
import { drawToon, INK, type ToonLook, type ToonState } from './core/toon';

export interface PosterActorSpec {
  look: ToonLook;
  state: ToonState;
}

export interface PosterNoteSpec {
  eyebrow: string;
  line: string;
  rotation?: number;
}

export interface PosterSpec {
  titleLines: [string, string];
  backdrop: {
    top: string;
    mid: string;
    bot: string;
    haloCol: string;
    rimCol: string;
    streaks?: boolean;
  };
  hero: PosterActorSpec;
  companion?: PosterActorSpec;
  note?: PosterNoteSpec;
}

const DEFAULT_TITLE: [string, string] = ['THE UNTOLD', 'STORY…'];

export const POSTER_SPEC: PosterSpec = {
  titleLines: [...DEFAULT_TITLE],
  backdrop: {
    top: '#101828',
    mid: '#1D293E',
    bot: '#121822',
    haloCol: '#F2AE48',
    rimCol: '#FFE094',
    streaks: false,
  },
  hero: {
    look: {
      hairStyle: 'crop',
      hairCol: '#24202E',
      body: '#2C425C',
      workJacket: true,
      jacketCol: '#263850',
      stripeCol: '#EBC84D',
      eyeStyle: 'expressive',
      eyeCol: '#3A2319',
      head: '#F5D6BA',
    },
    state: {
      mood: 'worried',
      sweat: 0,
      tears: 0,
      armL: [18, -22],
      armR: [48, -74],
      headTilt: -4,
      look: [-0.28, 0.2],
    },
  },
  note: {
    eyebrow: 'Look closer —',
    line: 'Every detail told the truth.',
    rotation: -0.025,
  },
};

function renderToonSprite(look: ToonLook, st: ToonState): HTMLCanvasElement {
  const res = 2;
  const c = document.createElement('canvas');
  c.width = 1280 * res;
  c.height = 1408 * res;
  const g = c.getContext('2d')!;
  g.scale(res, res);
  g.translate(384, 256);
  drawToon(g, look, st);
  return c;
}

function drawNoteCard(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, note: PosterNoteSpec, scale = 1) {
  g.save();
  g.translate(cx, cy);
  g.rotate(note.rotation ?? -0.025);
  g.scale(scale, scale);

  // Underlying sheet corner peeking beneath main card for tactile depth.
  g.save();
  g.translate(-22, -26);
  g.rotate(-0.07);
  g.fillStyle = 'rgba(8, 12, 20, 0.45)';
  g.beginPath();
  g.roundRect(-w / 2 + 10, -h / 2 + 12, w, h, 14);
  g.fill();
  g.fillStyle = '#FDF6E4';
  g.strokeStyle = INK;
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, 14);
  g.fill();
  g.stroke();
  g.restore();

  // Main note card shadow + cream fill
  g.fillStyle = 'rgba(6, 10, 18, 0.58)';
  g.beginPath();
  g.roundRect(-w / 2 + 14, -h / 2 + 18, w, h, 16);
  g.fill();

  const pg = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  pg.addColorStop(0, '#FDF5DF');
  pg.addColorStop(1, '#EFE2C4');
  g.fillStyle = pg;
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(-w / 2, -h / 2, w, h, 16);
  g.fill();
  g.stroke();

  // Dog-ear corner fold
  g.fillStyle = '#D9C9A5';
  g.beginPath();
  g.moveTo(w / 2 - 58, -h / 2);
  g.lineTo(w / 2, -h / 2 + 58);
  g.lineTo(w / 2 - 58, -h / 2 + 58);
  g.closePath();
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.stroke();

  g.fillStyle = '#20263A';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const lx = -w / 2 + 44;
  g.font = 'italic 700 42px Caladea, Georgia, serif';
  g.fillText(note.eyebrow, lx, -38);
  const uw = g.measureText(note.eyebrow).width;
  g.strokeStyle = 'rgba(32, 38, 58, 0.42)';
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

function paintTitleTypography(g: CanvasRenderingContext2D, w: number, titleLines: [string, string]) {
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.miterLimit = 2;

  const lines = [
    { text: titleLines[0], y: 155, size: 108, fill: '#FFFDF7', shadow: 'rgba(10, 12, 22, 0.85)' },
    { text: titleLines[1], y: 278, size: 112, fill: '#F5D076', shadow: 'rgba(10, 12, 22, 0.90)' },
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

function splitTitleTwoLines(raw: string): [string, string] {
  const words = raw.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (!words.length) return [...DEFAULT_TITLE];
  if (words.length === 1) return [words[0].toUpperCase(), ''];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' ').toUpperCase(), words.slice(mid).join(' ').toUpperCase()];
}

export function renderPoster(canvas: HTMLCanvasElement, mode: 'cover' | 'thumb' | '16x9', spec: PosterSpec = POSTER_SPEC) {
  const isWide = mode === '16x9';
  const W = isWide ? 1280 : 1080;
  const H = isWide ? 721 : 1920;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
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
    g.strokeStyle = 'rgba(175, 205, 240, 0.16)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (let i = 0; i < 28; i++) {
      const rx = (i * 89) % (W * 0.55);
      const ry = (i * 157) % (H * 0.85);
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

    g.drawImage(heroSpr, hCx - (heroSpr.width * hScale) / 2, -110, heroSpr.width * hScale, heroSpr.height * hScale);
    if (compSpr) {
      const cScale = 0.40;
      g.drawImage(compSpr, 240 - (compSpr.width * cScale) / 2, -55, compSpr.width * cScale, compSpr.height * cScale);
    }

    const bot = g.createLinearGradient(0, H * 0.62, 0, H);
    bot.addColorStop(0, 'rgba(10, 14, 24, 0)');
    bot.addColorStop(1, 'rgba(10, 14, 24, 0.82)');
    g.fillStyle = bot;
    g.fillRect(0, H * 0.62, W, H * 0.38);

    if (spec.note) drawNoteCard(g, compSpr ? 600 : 325, 550, 620, 210, spec.note, 0.72);
    return;
  }

  const topOffset = mode === 'cover' ? 95 : 0;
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

  if (mode === 'cover') {
    const topScrim = g.createLinearGradient(0, 0, 0, 440);
    topScrim.addColorStop(0, 'rgba(8, 12, 22, 0.88)');
    topScrim.addColorStop(0.75, 'rgba(8, 12, 22, 0.36)');
    topScrim.addColorStop(1, 'rgba(8, 12, 22, 0)');
    g.fillStyle = topScrim;
    g.fillRect(0, 0, W, 440);
  }
  const botScrim = g.createLinearGradient(0, 1340, 0, H);
  botScrim.addColorStop(0, 'rgba(8, 12, 22, 0)');
  botScrim.addColorStop(0.45, 'rgba(8, 12, 22, 0.60)');
  botScrim.addColorStop(1, 'rgba(8, 12, 22, 0.92)');
  g.fillStyle = botScrim;
  g.fillRect(0, 1340, W, H - 1340);

  if (spec.note) drawNoteCard(g, 540, 1655, 830, 260, spec.note, 1.0);
  if (mode === 'cover') paintTitleTypography(g, W, spec.titleLines);
}

interface ThumbAPI {
  ready: boolean;
  init: () => Promise<void>;
  render: (m: 'cover' | 'thumb' | '16x9') => string;
}

(window as unknown as { THUMB: ThumbAPI }).THUMB = {
  ready: true,
  async init() {
    if (POSTER_SPEC.titleLines[0] !== DEFAULT_TITLE[0] || POSTER_SPEC.titleLines[1] !== DEFAULT_TITLE[1]) return;
    try {
      const res = await fetch('script.json', { cache: 'no-store' });
      if (!res.ok) return;
      const script = (await res.json()) as { title?: string };
      if (typeof script?.title === 'string' && script.title.trim()) {
        POSTER_SPEC.titleLines = splitTitleTwoLines(script.title);
      }
    } catch {}
  },
  render(m) {
    const cv = document.getElementById('cv') as HTMLCanvasElement;
    renderPoster(cv, m, POSTER_SPEC);
    return cv.toDataURL('image/jpeg', 0.94);
  },
};
