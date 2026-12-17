import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import {
  compileKnowledgeBase,
  KnowledgeBaseError,
  type ArtifactGenerator,
} from '../../src/build/index.js';
import { validateKnowledgeBase } from '../../src/core/index.js';
import { createSource, readSample, withEntry } from './knowledge-fixture.js';

function decode(data: Uint8Array | undefined): unknown {
  return JSON.parse(new TextDecoder().decode(data));
}

test('repeated compilation is identical, regardless of entry and field order', async () => {
  const { entries, profile } = createSource();
  const reordered = {
    entries: entries.map((entry) => Object.fromEntries(Object.entries(entry).reverse())).reverse(),
    profile,
    schemaVersion: 1,
  };
  const first = await compileKnowledgeBase(createSource());
  expect(await compileKnowledgeBase(createSource())).toEqual(first);
  expect(await compileKnowledgeBase(reordered)).toEqual(first);
});

test('changed content changes the hash', async () => {
  const before = await compileKnowledgeBase(createSource());
  const after = await compileKnowledgeBase(withEntry({ answer: 'Something else.' }));
  expect(after.manifest.contentHash).not.toBe(before.manifest.contentHash);
});

test('the manifest describes the knowledge file, which is itself valid', async () => {
  const { manifest, files } = await compileKnowledgeBase(readSample());
  expect(files.map(({ path }) => path)).toEqual(['knowledge.json', 'manifest.json']);
  const [knowledge, manifestFile] = files;
  if (!knowledge) throw new Error('Missing knowledge file');
  const sha256 = createHash('sha256').update(knowledge.data).digest('hex');
  expect(decode(manifestFile?.data)).toEqual(manifest);
  expect(manifest).toEqual({
    manifestVersion: 1,
    schemaVersion: 1,
    contentHash: sha256,
    entryCount: 6,
    knowledge: { path: 'knowledge.json', bytes: knowledge.data.byteLength, sha256 },
    artifacts: {},
  });
  expect(validateKnowledgeBase(decode(knowledge.data)).ok).toBe(true);
});

test('rejects invalid input', async () => {
  await expect(compileKnowledgeBase({ schemaVersion: 2 })).rejects.toBeInstanceOf(
    KnowledgeBaseError,
  );
});

describe('artifact generators', () => {
  const generator = (name: string, path: string): ArtifactGenerator => ({
    name,
    generate: ({ knowledgeBase, contentHash }) =>
      Promise.resolve({
        files: [{ path, data: new Uint8Array([1, 2, 3]) }],
        metadata: { source: contentHash, firstId: knowledgeBase.entries[0]?.id ?? '' },
      }),
  });

  test('add files and metadata tied to the content hash', async () => {
    const { manifest, files } = await compileKnowledgeBase(createSource(), [
      generator('vectors', 'index.bin'),
    ]);
    expect(files.map(({ path }) => path)).toEqual([
      'knowledge.json',
      'vectors/index.bin',
      'manifest.json',
    ]);
    expect(manifest.artifacts.vectors).toMatchObject({
      files: [{ path: 'vectors/index.bin', bytes: 3 }],
      metadata: { source: manifest.contentHash, firstId: 'first' },
    });
  });

  test.each([
    ['..', 'index.bin'],
    ['vectors', '../index.bin'],
    ['vectors', 'C:\\index.bin'],
    ['manifest.json', 'index.bin'],
  ])('cannot use the name %j with the path %j', async (name, path) => {
    await expect(compileKnowledgeBase(createSource(), [generator(name, path)])).rejects.toThrow(
      'Invalid artifact name',
    );
  });

  test('must have distinct names', async () => {
    const generators = [generator('vectors', 'a'), generator('vectors', 'b')];
    await expect(compileKnowledgeBase(createSource(), generators)).rejects.toThrow('Duplicate');
  });
});
