import { expect, test } from 'vitest';
import { runCli } from '../../src/build/index.js';
import { VERSION } from '../../src/core/index.js';

function run(...args: string[]) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = runCli(args, {
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
  });
  return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
}

test('prints the version', () => {
  expect(run('--version')).toEqual({ code: 0, stdout: VERSION, stderr: '' });
});

test.each([[[]], [['--help']]])('prints help for %j', (args) => {
  const result = run(...args);
  expect(result.code).toBe(0);
  expect(result.stdout).toContain('Usage: portfolio-assistant');
});

test.each(['unknown', '--unknown'])('rejects %s', (arg) => {
  const result = run(arg);
  expect(result.code).toBe(2);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain(arg);
});
