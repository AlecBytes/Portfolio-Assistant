// Runs the retrieval evaluation with the real model and writes docs/evaluation-results.md.
// Requires `npm run build:lib` first, for the worker that prepare-model copies.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const report = join(root, 'docs', 'evaluation-results.md');
const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(
  process.execPath,
  [vitest, 'run', '--config', 'vitest.model.config.ts', 'tests/model/evaluation.test.ts'],
  { cwd: root, stdio: 'inherit', env: { ...process.env, EVALUATION_REPORT: report } },
);
if (result.status === 0) console.log(`Wrote ${report}`);
process.exit(result.status ?? 1);
