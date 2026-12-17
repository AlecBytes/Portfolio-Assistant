// Runs the engine with the real model in Node, on the labeled tuning questions. Needs
// `npm run build:lib` (for the worker) and downloads the pinned model once. Run with
// `npm run test:model`.
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { compileKnowledgeBase } from '../../src/build/compile.js';
import { prepareModel, semanticArtifact } from '../../src/build/semantic.js';
import {
  createAssistantEngine,
  type AssistantEngine,
  type QueryResult,
  type SemanticSource,
} from '../../src/core/index.js';
import { createEmbedder, type Embedder } from '../../src/semantic/embedder.js';
import { MODEL_FILES } from '../../src/semantic/model.js';
import { decodeVectors, rankEntries, type VectorIndex } from '../../src/semantic/vectors.js';
import { readSample } from '../unit/knowledge-fixture.js';

interface Case {
  group: string;
  before?: string[];
  question: string;
  expect: string[];
}

function read(name: string): { cases: Case[] } {
  return JSON.parse(readFileSync(new URL(`../evaluation/${name}`, import.meta.url), 'utf8')) as {
    cases: Case[];
  };
}
const tuning = read('hybrid-tuning.json');
const baseline = read('lexical-baseline.json');

let folder: string;
let embedder: Embedder | undefined;
let hybrid: AssistantEngine;
const lexical = createAssistantEngine(readSample());

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'portfolio-assistant-hybrid-'));
  const modelDir = join(folder, 'model');
  await prepareModel({
    outDir: modelDir,
    cacheDir: join('node_modules', '.cache', 'portfolio-assistant'),
    workerFile: join('dist', 'worker', 'semantic-worker.js'),
  });
  const file = async (name: string) => new Uint8Array(await readFile(join(modelDir, name)));
  const json = async (name: string) =>
    JSON.parse(new TextDecoder().decode(await file(name))) as object;
  const loaded = await createEmbedder(ort, {
    model: await file(MODEL_FILES.model.name),
    runtime: await file(MODEL_FILES.runtime.name),
    tokenizer: await json(MODEL_FILES.tokenizer.name),
    tokenizerConfig: await json(MODEL_FILES.tokenizerConfig.name),
  });
  embedder = loaded;

  const { files } = await compileKnowledgeBase(readSample(), [semanticArtifact(modelDir)]);
  const output = (path: string) => files.find((candidate) => candidate.path === path)?.data;
  const index = JSON.parse(new TextDecoder().decode(output('semantic/index.json'))) as VectorIndex;
  const vectors = decodeVectors(
    index,
    output('semantic/vectors.bin')?.slice().buffer ?? new ArrayBuffer(0),
  );
  // The same ranking the browser worker runs, in this process.
  const semantic: SemanticSource = {
    status: { state: 'ready' },
    retrieve: async (text) => rankEntries(index, vectors, await loaded.embed(text), 10),
  };
  hybrid = createAssistantEngine(readSample(), { semantic, semanticWaitMs: 60_000 });
}, 300_000);

afterAll(async () => {
  await embedder?.release();
  await rm(folder, { recursive: true, force: true });
});

async function ask(engine: AssistantEngine, { before = [], question }: Case) {
  engine.reset();
  for (const earlier of before) await engine.query(earlier);
  return summarize(await engine.query(question));
}

function summarize(result: QueryResult) {
  switch (result.status) {
    case 'answered':
      return { status: result.status, ids: result.blocks.map(({ entryId }) => entryId) };
    case 'clarify':
      return { status: result.status, ids: result.candidates.map(({ entryId }) => entryId).sort() };
    default:
      return { status: 'unknown', ids: [] };
  }
}

function expected({ group, expect: ids }: Case) {
  if (ids.length === 0) return { status: 'unknown', ids: [] };
  if (ids.length === 1 || group === 'compound') return { status: 'answered', ids };
  return { status: 'clarify', ids: [...ids].sort() };
}

describe('hybrid tuning questions', () => {
  test.each(tuning.cases.filter(({ group }) => group !== 'hard-paraphrase'))(
    '$group: $question',
    async (item) => {
      expect(await ask(hybrid, item)).toEqual(expected(item));
    },
  );

  // Abstaining is fine; a wrong answer is not.
  test.each(tuning.cases.filter(({ group }) => group === 'hard-paraphrase'))(
    '$group: $question',
    async (item) => {
      expect([{ status: 'unknown', ids: [] }, expected(item)]).toContainEqual(
        await ask(hybrid, item),
      );
    },
  );
});

describe('lexical baseline with semantic search', () => {
  test.each(baseline.cases.filter(({ group }) => group !== 'needs-semantic'))(
    'gives the lexical result. $group: $question',
    async (item) => {
      expect(await ask(hybrid, item)).toEqual(await ask(lexical, item));
    },
  );

  test.each(baseline.cases.filter(({ group }) => group === 'needs-semantic'))(
    'answers the paraphrase. $question',
    async (item) => {
      expect(await ask(hybrid, item)).toEqual(expected(item));
    },
  );
});
