import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import { MODEL_FILES, WORKER_FILE } from '../../src/semantic/model.js';

export default defineConfig(({ command }) => {
  const root = import.meta.dirname;
  const base = '/Portfolio-Assistant/';
  const build = { target: 'es2022', outDir: 'dist', emptyOutDir: true };
  if (command === 'serve') {
    return { root, base, build, define: { __ASSISTANT_URL__: JSON.stringify('assistant/') } };
  }

  // Keep the worker's relative paths intact. Only ship the prepared files, never
  // stale files from a previous build or unrelated contents of public/.
  const files = [
    'knowledge.json',
    'manifest.json',
    'semantic/index.json',
    'semantic/vectors.bin',
    ...Object.values(MODEL_FILES).map(({ name }) => 'model/' + name),
    'model/' + WORKER_FILE,
    'model/LICENSE-Apache-2.0.txt',
    'model/NOTICE.md',
  ].map((name) => ({ name, source: readFileSync(join(root, 'public/assistant', name)) }));
  const hash = createHash('sha256');
  for (const { name, source } of files) hash.update(name).update(source);
  const folder = hash.digest('hex').slice(0, 16) + '/assistant/';
  return {
    root,
    base,
    build,
    publicDir: false,
    define: { __ASSISTANT_URL__: JSON.stringify(folder) },
    plugins: [
      {
        name: 'demo-assets',
        generateBundle() {
          for (const { name, source } of files) {
            this.emitFile({ type: 'asset', fileName: folder + name, source });
          }
        },
      },
    ],
  };
});
