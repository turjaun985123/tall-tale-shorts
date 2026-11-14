// trace-scene.mjs — run the example trace: evaluate the scene headlessly,
// write out/trace.json, print the anomaly table. NO capture involved.
// Run: bun trace-scene.mjs   (exit 1 iff the scan finds a FAIL)
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { traceScene, scanTrace, formatAnomalyTable, encodeTrace } from '../../template/src/core/qaframes.ts';
import { buildTraceSpec } from './example-trace.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const doc = traceScene(buildTraceSpec());
const anomalies = scanTrace(doc);
fs.mkdirSync(path.join(here, 'out'), { recursive: true });
fs.writeFileSync(path.join(here, 'out', 'trace.json'), encodeTrace(doc));
console.log(`trace: ${doc.samples.length} samples @ ${doc.step}s over ${doc.duration}s, chars: ${doc.samples[0].chars.map((c) => c.id).join(', ')}`);
for (const [id, rep] of Object.entries(doc.drift)) {
  console.log(`drift[${id}]: max ${rep.maxDriftUnits.toFixed(2)} stage units (${rep.maxDriftM.toFixed(3)} m) over ${rep.contacts.length} contacts`);
}
console.log(formatAnomalyTable(anomalies));
console.log(`wrote ${path.join(here, 'out', 'trace.json')}`);
process.exit(anomalies.some((a) => a.severity === 'FAIL') ? 1 : 0);
