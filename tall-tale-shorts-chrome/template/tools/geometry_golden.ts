// geometry_golden.ts — the geometry-golden harness (P0-01).
//
// Driven by template/tools/qa_visual.py (`geometry-verify` and the
// geometry entries of `pack-verify`); not a human entry point. It
// evaluates the geometry fixture (fixtures/geometry-golden.ts) through
// core/qaframes.ts in one of two modes and prints ONE JSON object:
//
//   bun tools/geometry_golden.ts sweep [--step 0.25]
//       One ascending sweep: traceScene over the whole fixture. This is
//       the SEQUENTIAL side of the relation — frame N evaluated after
//       frames 0..N-1 in the same process.
//   bun tools/geometry_golden.ts cold [--step 0.25]
//       The COLD side: every sample evaluated as an isolated
//       single-sample trace (traceScene from=to=t), visited in
//       DESCENDING time order, in a separate process from the sweep.
//       Frame N here has never seen frames 0..N-1.
//
// Per sample the harness emits a digest: md5 of the sample's canonical
// JSON (qaframes encodeTrace encoding, so non-finite values are marker
// strings, never laundered). The digest is a LIVE comparison token
// between the two runs of this invocation — it is never stored, never
// pinned, and no pack entry may carry one (identity law A-4: the
// geometry golden asserts the relation cold N ≡ sequential N, not a
// stored hash). qa_visual.py compares the two sides and applies the
// second half of the gate: scanTrace over the assembled doc must
// report zero FAIL anomalies (channel ranges, non-finite values,
// stance drift, gaze residuals — the geometry contract).

import { createHash } from 'node:crypto';
import { traceScene, scanTrace, encodeTrace, type TraceDoc } from '../src/core/qaframes';
import { buildGeometrySpec } from './fixtures/geometry-golden';

const mode = process.argv[2];
const stepFlag = process.argv.indexOf('--step');
const step = stepFlag >= 0 ? Number(process.argv[stepFlag + 1]) : 0.25;
if (mode !== 'sweep' && mode !== 'cold') {
  console.error('geometry_golden: mode must be "sweep" or "cold"');
  process.exit(2);
}

const spec = buildGeometrySpec();
const digestOf = (sample: unknown) =>
  createHash('md5').update(encodeTrace({ samples: [sample] } as unknown as TraceDoc)).digest('hex');

let doc: TraceDoc;
if (mode === 'sweep') {
  doc = traceScene(spec, { step });
} else {
  const times: number[] = [];
  for (let t = 0; t <= spec.duration + 1e-9; t += step) times.push(+t.toFixed(6));
  const samples = times
    .slice()
    .reverse() // descending: every cold evaluation is a seek, never a continuation
    .map((t) => traceScene(spec, { step, from: t, to: t }).samples[0])
    .sort((a, b) => a.t - b.t);
  // drift is a whole-path property of the spec (identical in both modes);
  // take it from a zero-length trace so the cold doc is complete.
  doc = { ...traceScene(spec, { step, from: 0, to: 0 }), samples };
}

const anomalies = scanTrace(doc);
console.log(JSON.stringify({
  mode,
  step,
  samples: doc.samples.map((s) => ({ t: s.t, digest: digestOf(s) })),
  scan: {
    fail: anomalies.filter((a) => a.severity === 'FAIL').length,
    warn: anomalies.filter((a) => a.severity === 'WARN').length,
    anomalies: anomalies.map((a) => `${a.severity} ${a.kind} ${a.channel ?? ''} @t=${a.t} ${a.detail}`),
  },
  drift: Object.fromEntries(Object.entries(doc.drift).map(([id, d]) => [id, d.maxDriftUnits])),
}));
