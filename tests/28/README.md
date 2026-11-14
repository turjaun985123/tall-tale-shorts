# tests/28 — Agent 28 (performance) artifacts

- `perf_probe.test.mjs` — unit tests for the probe's pure helpers.
  Run: `node tests/28/perf_probe.test.mjs` → "12 passed, 0 failed".
- `baseline-golden.json` — perf_probe report for the golden template film
  (9 sparse timestamps, full quality, SwiftShader VM, 2026-11-12).
- `baseline-spike-fox.json` — same for the spike-fox v6 project (6 timestamps).

These two JSONs are the seed baselines for Agent 27's regression pack:
re-run `node skill/template/tools/perf_probe.mjs <project> --label <name>
--json out.json` and compare stage medians against the caps in
findings6/p6-28.md §9 (regression cap = baseline × 1.25).

Probe subjects were rendered under the render-lock protocol
(v5-wave/RENDER-QUEUE.md, Agent 28 entries 2026-11-12 19:00–19:32 UTC);
the video transport micro-runs used a scratch copy at
~/workspace/tall-tale-v6-work/perf-probe/golden (logs alongside it).
