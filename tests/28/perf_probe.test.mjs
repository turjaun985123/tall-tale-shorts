// Unit tests for perf_probe.mjs's pure helpers (no Chrome, no captures).
// Run: node tests/28/perf_probe.test.mjs   (from the v6 work root)
import assert from 'node:assert';
import { median, mean, summarize, stageBudgets } from '../../template/tools/perf_probe.mjs';

let n = 0; const ok = (fn) => { fn(); n++; };

// median: odd / even / single / unsorted / empty
ok(() => assert.equal(median([3, 1, 2]), 2));
ok(() => assert.equal(median([4, 1, 3, 2]), 2.5));
ok(() => assert.equal(median([7]), 7));
ok(() => assert.ok(Number.isNaN(median([]))));
ok(() => assert.equal(median([10, -5, 0]), 0));
// mean
ok(() => assert.equal(mean([1, 2, 3, 4]), 2.5));
ok(() => assert.ok(Number.isNaN(mean([]))));
// summarize: filters non-finite, keeps n of the finite ones
ok(() => { const s = summarize([100, 200, NaN, 300, Infinity]); assert.equal(s.n, 3); assert.equal(s.median, 200); assert.equal(s.min, 100); assert.equal(s.max, 300); assert.equal(s.mean, 200); });
ok(() => { const s = summarize([]); assert.equal(s.n, 0); assert.ok(Number.isNaN(s.median)); });
// stageBudgets: factors applied, non-finite stages dropped, rounding sane
ok(() => {
  const b = stageBudgets({ draw: { median: 1000 }, jpeg: { median: 40 }, bad: { median: NaN }, worse: null });
  assert.deepEqual(Object.keys(b).sort(), ['draw', 'jpeg']);
  assert.equal(b.draw.baselineMs, 1000); assert.equal(b.draw.regressionCapMs, 1250); assert.equal(b.draw.targetMs, 700);
  assert.equal(b.jpeg.regressionCapMs, 50);
});
ok(() => { const b = stageBudgets({ draw: { median: 100 } }, { regressionFactor: 1.1, targetFactor: 0.5 }); assert.equal(b.draw.regressionCapMs, 110); assert.equal(b.draw.targetMs, 50); });
// budgets never invert: cap >= baseline >= target for positive medians
ok(() => { const b = stageBudgets({ x: { median: 333 } }); assert.ok(b.x.regressionCapMs >= b.x.baselineMs && b.x.baselineMs >= b.x.targetMs); });

console.log(`perf_probe.test: ${n} passed, 0 failed`);
