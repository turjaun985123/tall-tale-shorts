// perf_probe.mjs — frame-cost probe for the Tall Tale render pipeline (v6, Agent 28).
// Measures WHERE a frame's time goes, at FULL quality settings (1080x1920, the
// project's own QS/engine defaults — this tool never touches res/fps/CRF or any
// quality knob; it only chooses WHICH timestamps to draw, sparsely).
//
//   node tools/perf_probe.mjs <projectDir> [--times 1.0,6.0,12.0] [--label golden]
//                             [--json out.json] [--chrome /path/to/chrome]
//
// Method (black-box through the OP seam, main.ts): for each timestamp t —
//   draw #1  "first"   : OP.draw(t) after moving from a different time — visible
//                        toons whose repaint key changed repaint their canvas
//                        and re-upload their texture (the animated-beat cost).
//   draw #2/#3 "steady": OP.draw(t) again at the same t — repaint keys are
//                        unchanged, so Toon#set skips repaint+upload; what
//                        remains is state evaluation + 3D + post + blit +
//                        captions (the static-hold floor every frame pays).
//   paint+upload delta = first − steady.
// In-page wrappers (installed via Page.addScriptToEvaluateOnNewDocument before
// the page's own scripts run) split each draw into: canvas-2D time (toon
// repaints + blit + captions), WebGL draw-call time (shadow pass + render pass
// + bokeh + bloom + output/grade), texture-upload bytes (canvas sources only),
// and JPEG time (HTMLCanvasElement.toDataURL inside OP.frame).
// The residual (total − 2D − GL) is JS evaluation: shot logic, repaint keys,
// three scene traversal, matrix updates, composer bookkeeping.
// Driver-side wall per evaluate is also recorded; wall − in-page ≈ CDP +
// base64 transport (quantified end-to-end by the capture.mjs video micro-run
// in findings6/p6-28.md).
//
// No npm packages (Node 22+), mirroring tools/capture.mjs's server/CDP code.
// This tool NEVER writes into the probed project; reports go to stdout/--json.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ---------- pure helpers (unit-tested in tests6/28) ----------
export const median = (xs) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export function summarize(xs) { const v = xs.filter((x) => Number.isFinite(x)); return { n: v.length, median: median(v), mean: mean(v), min: v.length ? Math.min(...v) : NaN, max: v.length ? Math.max(...v) : NaN }; }
/** per-stage budget table from a measured baseline: regression cap (fail above)
 *  and improvement target, as MULTIPLES of the baseline medians — budgets are
 *  relative so they survive moving between machines; absolute reference numbers
 *  for the machine that produced the baseline ride along in the report. */
export function stageBudgets(baseline, { regressionFactor = 1.25, targetFactor = 0.7 } = {}) {
  const out = {};
  for (const [stage, s] of Object.entries(baseline)) {
    if (!s || !Number.isFinite(s.median)) continue;
    out[stage] = { baselineMs: +s.median.toFixed(1), regressionCapMs: +(s.median * regressionFactor).toFixed(1), targetMs: +(s.median * targetFactor).toFixed(1) };
  }
  return out;
}

// ---------- page instrumentation (installed before page scripts run) ----------
const INSTRUMENT = `(() => {
  const P = window.__PERF = { c2dMs: 0, c2dCalls: 0, blitMs: 0, blitCalls: 0, glMs: 0, glCalls: 0, upCalls: 0, upBytes: 0, upMax: 0, jpegMs: 0, jpegCalls: 0 };
  const now = () => performance.now();
  for (const m of ['fillRect','clearRect','fillText','strokeText','fill','stroke','clip','measureText']) {
    const orig = CanvasRenderingContext2D.prototype[m]; if (!orig) continue;
    CanvasRenderingContext2D.prototype[m] = function (...a) { const t0 = now(); const r = orig.apply(this, a); P.c2dMs += now() - t0; P.c2dCalls++; return r; };
  }
  // drawImage tracked SEPARATELY: in this pipeline it is the GL->2D blit, i.e. the
  // synchronization point where SwiftShader's queued 3D work materializes.
  const origDI = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...a) { const t0 = now(); const r = origDI.apply(this, a); P.blitMs += now() - t0; P.blitCalls++; return r; };
  const origTDU = HTMLCanvasElement.prototype.toDataURL;
  HTMLCanvasElement.prototype.toDataURL = function (...a) { const t0 = now(); const r = origTDU.apply(this, a); P.jpegMs += now() - t0; P.jpegCalls++; return r; };
  const srcBytes = (s) => { try { if (s && typeof s.width === 'number' && typeof s.height === 'number') return s.width * s.height * 4; } catch (e) {} return 0; };
  for (const proto of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype]) {
    if (!proto) continue;
    for (const m of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements']) {
      const orig = proto[m]; if (!orig) continue;
      proto[m] = function (...a) { const t0 = now(); const r = orig.apply(this, a); P.glMs += now() - t0; P.glCalls++; return r; };
    }
    for (const m of ['texImage2D','texSubImage2D']) {
      const orig = proto[m]; if (!orig) continue;
      proto[m] = function (...a) { const b = srcBytes(a[a.length - 1]); if (b > 0) { P.upCalls++; P.upBytes += b; if (b > P.upMax) P.upMax = b; } return orig.apply(this, a); };
    }
  }
  P.take = () => { const o = { c2dMs: P.c2dMs, c2dCalls: P.c2dCalls, blitMs: P.blitMs, blitCalls: P.blitCalls, glMs: P.glMs, glCalls: P.glCalls, upCalls: P.upCalls, upBytes: P.upBytes, upMax: P.upMax, jpegMs: P.jpegMs, jpegCalls: P.jpegCalls };
    P.c2dMs = 0; P.c2dCalls = 0; P.blitMs = 0; P.blitCalls = 0; P.glMs = 0; P.glCalls = 0; P.upCalls = 0; P.upBytes = 0; P.upMax = 0; P.jpegMs = 0; P.jpegCalls = 0; return o; };
})()`;

const DRAW_EXPR = (t) => `(() => { const t0 = performance.now(); OP.draw(${t}); const ms = performance.now() - t0; return { ms, perf: window.__PERF.take() }; })()`;
const FRAME_EXPR = (t, q) => `(() => { const d = OP.frame(${t}, ${q}); const perf = window.__PERF.take(); return { dataUrlLen: d.length, perf }; })()`;
const SCENE_EXPR = `(() => { const s = OP._scene; if (!s) return null; let objects = 0, meshes = 0, sprites = 0, points = 0, lights = 0; const geos = new Set(), mats = new Set(), texs = new Set();
  s.traverse((o) => { objects++; if (o.isMesh) meshes++; if (o.isSprite) sprites++; if (o.isPoints) points++; if (o.isLight) lights++;
    if (o.geometry) geos.add(o.geometry.uuid); const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    for (const m of ms) { mats.add(m.uuid); if (m.map) texs.add(m.map.uuid); } });
  return { objects, meshes, sprites, points, lights, geometries: geos.size, materials: mats.size, textures: texs.size, toons: OP.cutouts ? OP.cutouts().length : null }; })()`;
const RENDERER_PROBE = `(() => { try { const c = document.getElementById('gl'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return 'unknown (no WebGL context)'; const ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) { return 'unknown (' + e.message + ')'; } })()`;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.otf': 'font/otf', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function discoverChrome() {
  const cands = [process.env.CHROME,
    path.join(os.homedir(), '.faceless-shorts', 'chrome', 'opt', 'google', 'chrome', 'chrome'),
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
    path.join(process.env.FACELESS_HOME || path.join(os.homedir(), '.faceless-shorts'), 'chrome', 'chrome'),
    '/usr/bin/brave-browser', '/usr/bin/brave'];
  return cands.find((p) => p && fs.existsSync(p));
}

async function openProbePage(projectDir, chromePath) {
  const srv = http.createServer((req, r) => {
    const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(projectDir, u === '/' ? 'index.html' : u);
    if (!f.startsWith(projectDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(r);
  });
  await new Promise((res) => srv.listen(0, '127.0.0.1', res));
  const port = srv.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-chrome-'));
  const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--window-size=1080,1920', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-precise-memory-info',
    ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
  let dbg;
  for (let i = 0; i < 200 && !dbg; i++) { try { dbg = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch { await sleep(100); } }
  if (!dbg) throw new Error('Chrome did not start');
  const r = await fetch(`http://127.0.0.1:${dbg}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
  const target = await r.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => { const w0 = Date.now(); const x = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (x.exceptionDetails) throw new Error(x.exceptionDetails.exception?.description || x.exceptionDetails.text); return { value: x.result.value, wallMs: Date.now() - w0 }; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?capture=1` });
  for (let i = 0; ; i++) {
    const st = await ev('window.OP ? (OP.bootError ? "ERR:" + OP.bootError : OP.ready) : false').then((x) => x.value).catch(() => false);
    if (st === true) break;
    if (typeof st === 'string') throw new Error('boot failed: ' + st);
    if (i > 1200) throw new Error('boot timeout');
    await sleep(100);
  }
  const close = () => { try { ws.close(); } catch {} chrome.kill('SIGKILL'); srv.close(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} }, 300); };
  return { ev, close };
}

async function probeProject(projectDir, times, label) {
  const chromePath = discoverChrome();
  if (!chromePath) throw new Error('Chrome not found (set CHROME=/path/to/chrome)');
  const P = await openProbePage(projectDir, chromePath);
  try {
    const renderer = (await P.ev(RENDERER_PROBE)).value;
    const duration = (await P.ev('OP.duration()')).value;
    const heapStart = (await P.ev('performance.memory ? performance.memory.usedJSHeapSize : null')).value;
    // warm-up: shader/program compile + first-paint costs land here, not in samples
    for (let i = 0; i < 3; i++) await P.ev(DRAW_EXPR(0.5));
    const rows = [];
    for (const t of times) {
      if (!(t >= 0 && t < duration)) { console.error(`skip t=${t} (outside 0..${duration})`); continue; }
      // move AWAY first so the "first" draw sees changed repaint keys (seek to a distant time, discard)
      await P.ev(DRAW_EXPR(Math.max(0, Math.min(duration - 0.01, t + 7.31))));
      const first = await P.ev(DRAW_EXPR(t));
      const steady1 = await P.ev(DRAW_EXPR(t));
      const steady2 = await P.ev(DRAW_EXPR(t));
      const frame = await P.ev(FRAME_EXPR(t, 0.93));
      const scene = (await P.ev(SCENE_EXPR)).value;
      const row = { t, first: first.value, firstWallMs: first.wallMs, steady: [steady1.value, steady2.value], steadyWallMs: [steady1.wallMs, steady2.wallMs], frame: frame.value, frameWallMs: frame.wallMs, scene };
      rows.push(row);
      console.error(`[${label}] t=${t.toFixed(2)} first=${first.value.ms.toFixed(0)}ms steady=${steady1.value.ms.toFixed(0)}/${steady2.value.ms.toFixed(0)}ms uploads(first)=${(first.value.perf.upBytes / 1048576).toFixed(1)}MB jpeg=${frame.value.perf.jpegMs.toFixed(0)}ms`);
    }
    // pure blit-copy bound: re-blit the already-rendered GL canvas; sample 1 drains
    // any residual pipeline work, samples 2-3 are copy-only (1080x1920, 8.3 MB).
    const BLIT_EXPR = `(() => { const cv = document.getElementById('cv'); const g = cv.getContext('2d'); const GL = document.getElementById('gl'); const t0 = performance.now(); g.drawImage(GL, 0, 0, cv.width, cv.height); return performance.now() - t0; })()`;
    const blitSamples = [];
    for (let i = 0; i < 3; i++) blitSamples.push((await P.ev(BLIT_EXPR)).value);
    const blitOnly = { samples: blitSamples.map((x) => +x.toFixed(1)), pureCopyMs: +median(blitSamples.slice(1)).toFixed(1) };
    const heapEnd = (await P.ev('performance.memory ? performance.memory.usedJSHeapSize : null')).value;
    const f = (g) => rows.map(g);
    const steadyMs = f((r) => median(r.steady.map((s) => s.ms)));
    const stages = {
      drawFirstMs: summarize(f((r) => r.first.ms)),
      drawSteadyMs: summarize(steadyMs),
      paintUploadDeltaMs: summarize(f((r, i) => r.first.ms - steadyMs[i])),
      c2dFirstMs: summarize(f((r) => r.first.perf.c2dMs)),
      c2dSteadyMs: summarize(f((r, i) => median(r.steady.map((s) => s.perf.c2dMs)))),
      blitFirstMs: summarize(f((r) => r.first.perf.blitMs)),
      blitSteadyMs: summarize(f((r, i) => median(r.steady.map((s) => s.perf.blitMs)))),
      glFirstMs: summarize(f((r) => r.first.perf.glMs)),
      glSteadyMs: summarize(f((r, i) => median(r.steady.map((s) => s.perf.glMs)))),
      residualSteadyMs: summarize(f((r, i) => steadyMs[i] - median(r.steady.map((s) => s.perf.c2dMs)) - median(r.steady.map((s) => s.perf.blitMs)) - median(r.steady.map((s) => s.perf.glMs)))),
      uploadMBFirst: summarize(f((r) => r.first.perf.upBytes / 1048576)),
      uploadMBSteady: summarize(f((r, i) => median(r.steady.map((s) => s.perf.upBytes)) / 1048576)),
      jpegMs: summarize(f((r) => r.frame.perf.jpegMs)),
      jpegWireKB: summarize(f((r) => (r.frame.dataUrlLen * 3 / 4) / 1024)),
      cdpOverheadFirstMs: summarize(f((r) => r.firstWallMs - r.first.ms)),
      cdpOverheadFrameMs: summarize(f((r, i) => r.frameWallMs - (steadyMs[i] + r.frame.perf.jpegMs))),
    };
    const sceneStats = rows.map((r) => ({ t: r.t, ...(r.scene || {}) }));
    return { label, projectDir, renderer, duration, times: rows.map((r) => r.t), stages, sceneStats, blitOnly, heapMB: (heapStart != null && heapEnd != null) ? { start: +(heapStart / 1048576).toFixed(1), end: +(heapEnd / 1048576).toFixed(1), grossPerDrawnFrame: +(((heapEnd - heapStart) / 1048576) / Math.max(1, rows.length * 3)).toFixed(2) } : null, rows };
  } finally { P.close(); }
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (name, dflt) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : dflt; };
  const projectDir = path.resolve(argv.find((a) => !a.startsWith('--')) || '.');
  const label = opt('label', path.basename(projectDir));
  const jsonOut = opt('json', null);
  // default sparse timestamps; golden template viewers can pass their own
  const times = (opt('times', null) || '').split(',').map((s) => s.trim()).filter(Boolean).map(Number).filter((x) => Number.isFinite(x));
  const P = await probeProject(projectDir, times.length ? times : [1.0, 6.0, 12.0, 20.0, 27.0, 34.0, 41.0, 47.0, 50.5], label);
  const budgets = stageBudgets({ drawFirst: P.stages.drawFirstMs, drawSteady: P.stages.drawSteadyMs, paintUploadDelta: P.stages.paintUploadDeltaMs, jpeg: P.stages.jpegMs });
  const report = { tool: 'perf_probe.mjs', at: new Date().toISOString(), label: P.label, projectDir: P.projectDir, renderer: P.renderer, duration: P.duration, stages: P.stages, sceneStats: P.sceneStats, blitOnly: P.blitOnly, heapMB: P.heapMB, budgets };
  console.log(JSON.stringify(report, null, 1));
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ ...report, rows: P.rows }, null, 1));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) main().catch((e) => { console.error('perf_probe: ' + (e.stack || e.message)); process.exit(1); });
