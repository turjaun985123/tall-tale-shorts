// spike-sheetplus.mjs — the sheet+ LIVE demo (no capture, no lock):
// trace the spike film headlessly (spike-trace.ts mirrors its shots.ts),
// then burn the annotations onto the frames P1-GATE already captured
// (spike-fox/review/runA: t2.00 / t6.50 / t10.30 / t10.60).
// Run: bun spike-sheetplus.mjs
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { traceScene, scanTrace, formatAnomalyTable, encodeTrace } from '../../template/src/core/qaframes.ts';
import { buildSpikeTraceSpec } from './spike-trace.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const doc = traceScene(buildSpikeTraceSpec(), { step: 0.05 });
fs.mkdirSync(path.join(here, 'out'), { recursive: true });
const tracePath = path.join(here, 'out', 'spike-trace.json');
fs.writeFileSync(tracePath, encodeTrace(doc));
console.log(`spike trace: ${doc.samples.length} samples @ 0.05s`);
console.log(formatAnomalyTable(scanTrace(doc)));
const tool = path.resolve(here, '../../template/tools/qa_visual.py');
const frames = path.resolve(here, '../../../tall-tale-v6-work/spike-fox/review/runA');
const out = path.join(here, 'out', 'spike-sheet-plus.jpg');
execFileSync('python3', [tool, 'sheet+', '--frames', frames, '--trace', tracePath, '--out', out, '--cols', '2', '--width', '432'], { stdio: 'inherit' });
console.log(`sheet+: ${out}`);
