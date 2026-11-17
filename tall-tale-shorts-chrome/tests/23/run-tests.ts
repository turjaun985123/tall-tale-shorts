// @ts-nocheck — Bun-runtime wrapper (same pattern as template/tests/run-acting-probe.ts):
// bundles world2.test.ts with 'three' mapped onto template/vendor, then imports the bundle.
// Usage: cd <skill root> && bun tests/23/run-tests.ts
import { fileURLToPath } from 'url';

const vendor = (p: string) => fileURLToPath(new URL(`../../template/vendor/${p}`, import.meta.url));
const result = await Bun.build({
  entrypoints: [fileURLToPath(new URL('./world2.test.ts', import.meta.url))],
  target: 'bun',
  plugins: [{
    name: 'three-vendor-shim',
    setup(build) {
      build.onResolve({ filter: /^three$/ }, () => ({ path: vendor('three.module.js') }));
      build.onResolve({ filter: /^three\/addons\/(.*)$/ }, (args) => ({ path: vendor(`addons/${args.path.slice('three/addons/'.length)}`) }));
    },
  }],
});
if (!result.success) { for (const m of result.logs) console.error(m); process.exit(1); }
const bundle = `/tmp/world2-test-${process.pid}.mjs`;
await Bun.write(bundle, await result.outputs[0].text());
await import(bundle);
