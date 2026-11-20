import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeBuildManifest } from './build_guard.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try {
  writeBuildManifest(root);
} catch (error) {
  console.error(`build manifest: ${error.message}`);
  process.exitCode = 1;
}
