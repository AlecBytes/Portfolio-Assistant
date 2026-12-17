// Runs the real model in Node. Needs `npm run build:lib` (for the worker) and downloads the pinned
// model once into node_modules/.cache. Run with `npm run test:model`.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { compileKnowledgeBase } from '../../src/build/compile.js';
import { ModelAssetError, prepareModel, semanticArtifact } from '../../src/build/semantic.js';
import { createEmbedder, type Embedder } from '../../src/semantic/embedder.js';
import { MODEL_FILES, semanticMetadata } from '../../src/semantic/model.js';
import { decodeVectors, rankEntries, type VectorIndex } from '../../src/semantic/vectors.js';
import { createSource, readSample } from '../unit/knowledge-fixture.js';

let folder: string;
let modelDir: string;
let embedder: Embedder | undefined;
const workerFile = join('dist', 'worker', 'semantic-worker.js');

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'portfolio-assistant-model-'));
  modelDir = join(folder, 'model');
  await prepareModel({
    outDir: modelDir,
    cacheDir: join('node_modules', '.cache', 'portfolio-assistant'),
    workerFile,
  });
  const read = async (name: string) => new Uint8Array(await readFile(join(modelDir, name)));
  embedder = await createEmbedder(ort, {
    model: await read(MODEL_FILES.model.name),
    runtime: await read(MODEL_FILES.runtime.name),
    tokenizer: JSON.parse(
      new TextDecoder().decode(await read(MODEL_FILES.tokenizer.name)),
    ) as object,
    tokenizerConfig: JSON.parse(
      new TextDecoder().decode(await read(MODEL_FILES.tokenizerConfig.name)),
    ) as object,
  });
}, 300_000);

function embed(text: string): Promise<Float32Array> {
  if (!embedder) throw new Error('The model did not load.');
  return embedder.embed(text);
}

afterAll(async () => {
  await embedder?.release();
  await rm(folder, { recursive: true, force: true });
});

async function compileSample() {
  const { manifest, files } = await compileKnowledgeBase(readSample(), [
    semanticArtifact(modelDir),
  ]);
  const file = (path: string) => files.find((candidate) => candidate.path === path)?.data;
  const index = JSON.parse(new TextDecoder().decode(file('semantic/index.json'))) as VectorIndex;
  const vectors = decodeVectors(
    index,
    file('semantic/vectors.bin')?.slice().buffer ?? new ArrayBuffer(0),
  );
  return { manifest, files, index, vectors };
}

describe('compiled vectors', () => {
  test('record the model and are reproducible', async () => {
    const first = await compileSample();
    expect(first.manifest.artifacts.semantic?.metadata).toEqual({
      ...semanticMetadata(),
      vectors: 24,
    });
    expect((await compileSample()).files).toEqual(first.files);
  }, 60_000);

  test('find paraphrases that share no words with the entry', async () => {
    const { index, vectors } = await compileSample();
    const paraphrases = {
      'Who employs Morgan these days?': 'experience-northwind',
      'What school did Morgan graduate from?': 'education-degree',
      "What's the best way of sending Morgan an email?": 'contact',
      'Has Morgan made any software for hikers?': 'project-trail-log',
    };
    for (const [question, entryId] of Object.entries(paraphrases)) {
      const [best] = rankEntries(index, vectors, await embed(question), 3);
      expect([question, best?.entryId]).toEqual([question, entryId]);
    }
  }, 60_000);
});

describe('embedding', () => {
  test('gives normalized vectors and handles text longer than the model accepts', async () => {
    for (const text of ['', 'C# and .NET', 'word '.repeat(2000)]) {
      const vector = await embed(text);
      expect(vector).toHaveLength(384);
      expect(Math.hypot(...vector)).toBeCloseTo(1, 5);
    }
  });

  test('ignores differences in spacing and Unicode form', async () => {
    expect(await embed('  Café́  au\n lait ')).toEqual(
      await embed('Café́ au lait'.normalize('NFKC')),
    );
  });
});

describe('model files', () => {
  test('a changed file is refused', async () => {
    const changed = join(folder, 'changed');
    await prepareModel({
      outDir: changed,
      cacheDir: join('node_modules', '.cache', 'portfolio-assistant'),
      workerFile,
    });
    await writeFile(join(changed, MODEL_FILES.tokenizer.name), '{}');
    await expect(compileKnowledgeBase(createSource(), [semanticArtifact(changed)])).rejects.toThrow(
      ModelAssetError,
    );
  }, 60_000);

  test('a missing worker is reported', async () => {
    await expect(
      prepareModel({
        outDir: join(folder, 'no-worker'),
        cacheDir: join('node_modules', '.cache', 'portfolio-assistant'),
        workerFile: join(folder, 'missing.js'),
      }),
    ).rejects.toThrow('worker is missing');
  }, 60_000);
});
