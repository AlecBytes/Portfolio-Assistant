import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { runCli } from '../../src/build/index.js';
import { VERSION } from '../../src/core/index.js';
import { createSource, samplePath, withEntry } from './knowledge-fixture.js';

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'portfolio-assistant-cli-'));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

async function run(...args: string[]) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await runCli(args, {
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
  });
  return { code, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
}

async function writeSource(content: string): Promise<string> {
  const file = join(folder, 'source.json');
  await writeFile(file, content);
  return file;
}

test('prints the version', async () => {
  expect(await run('--version')).toEqual({ code: 0, stdout: VERSION, stderr: '' });
});

test.each([[[]], [['--help']], [['compile', '--help']]])('prints help for %j', async (args) => {
  const result = await run(...args);
  expect(result.code).toBe(0);
  expect(result.stdout).toContain('Usage: portfolio-assistant');
});

test.each([
  { args: ['unknown'], message: 'Unknown command: unknown' },
  { args: ['--unknown'], message: '--unknown' },
  { args: ['validate'], message: 'exactly one' },
  { args: ['validate', 'a', 'b'], message: 'exactly one' },
  { args: ['validate', 'a', '--out', 'b'], message: 'does not use --out' },
  { args: ['compile', 'a'], message: '--out' },
])('reports incorrect usage: $args', async ({ args, message }) => {
  const result = await run(...args);
  expect(result).toMatchObject({ code: 2, stdout: '' });
  expect(result.stderr).toContain(message);
});

test('validates the sample, with or without a byte order mark', async () => {
  expect(await run('validate', samplePath)).toMatchObject({ code: 0, stderr: '' });
  const file = await writeSource(`\ufeff${await readFile(samplePath, 'utf8')}`);
  expect(await run('validate', file)).toMatchObject({ code: 0, stderr: '' });
});

test('lists each problem with its location', async () => {
  const file = await writeSource(JSON.stringify(withEntry({ title: '', relatedIds: ['missing'] })));
  const result = await run('validate', file);
  expect(result).toMatchObject({ code: 1, stdout: '' });
  expect(result.stderr).toContain('entries[0].title (entry "first"): Must not be blank.');
  expect(result.stderr).toContain('entries[0].relatedIds[0] (entry "first"): No entry has this ID');
});

test('reports missing files, invalid JSON and oversized files', async () => {
  const missing = await run('validate', join(folder, 'none.json'));
  expect(missing.code).toBe(1);
  expect(missing.stderr).toContain('Cannot read');
  const invalid = await run('validate', await writeSource('{'));
  expect(invalid.code).toBe(1);
  expect(invalid.stderr).toContain('not valid JSON');
  const oversized = await run('validate', await writeSource(' '.repeat(4 * 1024 * 1024 + 1)));
  expect(oversized.code).toBe(1);
  expect(oversized.stderr).toContain('larger than 4 MB');
});

test('compiles identical files on every run', async () => {
  const compileTo = async (name: string) => {
    const out = join(folder, name);
    expect(await run('compile', samplePath, '--out', out)).toMatchObject({ code: 0, stderr: '' });
    const files = (await readdir(out)).sort();
    expect(files).toEqual(['knowledge.json', 'manifest.json']);
    return Promise.all(files.map((file) => readFile(join(out, file), 'utf8')));
  };
  expect(await compileTo('one')).toEqual(await compileTo('two/nested'));
});

test('writes nothing for an invalid source', async () => {
  const file = await writeSource('{}');
  expect(await run('compile', file, '--out', join(folder, 'out'))).toMatchObject({ code: 1 });
  expect(await readdir(folder)).toEqual(['source.json']);
});

test('does not overwrite its source', async () => {
  const file = join(folder, 'knowledge.json');
  const content = JSON.stringify(createSource(), null, 2);
  await writeFile(file, content);
  expect(await run('compile', file, '--out', folder)).toMatchObject({ code: 2 });
  expect(await readFile(file, 'utf8')).toBe(content);
});
