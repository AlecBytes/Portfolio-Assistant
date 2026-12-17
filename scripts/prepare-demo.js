// Prepares the demo's semantic search files and compiles its knowledge base with vectors.
// Requires `npm run build:lib` first. Downloads the model once, then reuses the cache.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const assistant = join(root, 'examples/demo/public/assistant');
const model = join(assistant, 'model');
const cli = join(root, 'dist/build/cli.js');
const run = (...args) => {
  execFileSync(process.execPath, [cli, ...args], { cwd: root, stdio: 'inherit' });
};

run('prepare-model', '--out', model);
run(
  'compile',
  join(root, 'examples/demo/knowledge-base.json'),
  '--semantic',
  model,
  '--out',
  assistant,
);
