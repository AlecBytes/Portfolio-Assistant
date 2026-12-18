// Compares embedding models with the current engine on every question set (ADR 0010). Downloads
// each candidate model once from huggingface.co, at a pinned revision. Not part of `check`.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(
  process.execPath,
  [
    ...[vitest, 'run', '--config', 'vitest.model.config.ts', 'tests/model/compare-models.test.ts'],
    '--silent=false',
  ],
  { cwd: root, stdio: 'inherit', env: { ...process.env, COMPARE_MODELS: '1' } },
);
process.exit(result.status ?? 1);
