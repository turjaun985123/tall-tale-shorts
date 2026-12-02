// Render native close-up posters (`<Prefix>-cover.jpg`, `<Prefix>-thumb.jpg`, `<Prefix>-thumb-16x9.jpg`)
// via headless Chrome + bundled Inter Black typography.
//   node tools/render_thumbs.mjs [Prefix] [--no-autobuild]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureFreshBuild } from './build_guard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);
const noAutobuild = rawArgs.includes('--no-autobuild');
const prefixArg = rawArgs.find((a) => !a.startsWith('--'));

function derivePrefix() {
  if (prefixArg) return prefixArg.replace(/[^A-Za-z0-9_-]/g, '');
  try {
    const script = JSON.parse(fs.readFileSync(path.join(ROOT, 'script.json'), 'utf8'));
    if (typeof script?.title === 'string' && script.title.trim()) {
      const words = script.title.trim().split(/[^A-Za-z0-9]+/).filter(Boolean);
      if (words.length) return words.map((w) => w[0].toUpperCase() + w.slice(1)).join('');
    }
  } catch {}
  return 'Story';
}

const CHROME = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(process.env.FACELESS_HOME || path.join(os.homedir(), '.faceless-shorts'), 'chrome', 'chrome'),
  '/usr/bin/brave-browser',
  '/usr/bin/brave',
  '/usr/bin/brave-browser-stable',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
].find((p) => p && fs.existsSync(p));

if (!CHROME) {
  console.error('render_thumbs: Chrome/Chromium not found. Set CHROME=/path/to/chrome or install into ~/.faceless-shorts/chrome.');
  process.exit(1);
}

ensureFreshBuild(ROOT, 'thumb', { noAutobuild });

const PREFIX = derivePrefix();
const RENDERS_DIR = path.join(ROOT, 'renders');
fs.mkdirSync(RENDERS_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = await new Promise((res) => {
  const s = http.createServer((req, r) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(ROOT, u === '/' ? 'thumb.html' : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  s.listen(0, '127.0.0.1', () => res(s));
});

const port = srv.address().port;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-thumb-'));
const chrome = spawn(CHROME, [
  '--headless=new',
  '--remote-debugging-port=0',
  `--user-data-dir=${prof}`,
  '--no-sandbox',
  '--disable-gpu',
  '--hide-scrollbars',
  'about:blank',
], { stdio: 'ignore' });

try {
  let dbg;
  for (let i = 0; i < 150 && !dbg; i++) {
    try { dbg = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch { await sleep(80); }
  }
  if (!dbg) throw new Error('Chrome did not start');
  const t = await (await fetch(`http://127.0.0.1:${dbg}/json/new?${encodeURIComponent(`http://127.0.0.1:${port}/thumb.html`)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      const p = pend.get(m.id); pend.delete(m.id);
      m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
    }
  };
  const ev = (expr) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }));
  }).then((r) => {
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  });

  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) {
    ready = await ev('window.__loadFonts ? window.__loadFonts() : false').catch(() => false);
    if (!ready) await sleep(80);
  }
  if (!ready) throw new Error('thumb.html fonts/THUMB bundle did not initialize');

  const jobs = [
    ['cover', `renders/${PREFIX}-cover.jpg`],
    ['thumb', `renders/${PREFIX}-thumb.jpg`],
    ['16x9', `renders/${PREFIX}-thumb-16x9.jpg`],
  ];
  for (const [mode, outPath] of jobs) {
    const url = await ev(`THUMB.render(${JSON.stringify(mode)})`);
    fs.writeFileSync(path.join(ROOT, outPath), Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote', outPath);
  }
  ws.close();
} finally {
  chrome.kill('SIGKILL');
  srv.close();
  fs.rmSync(prof, { recursive: true, force: true });
}
