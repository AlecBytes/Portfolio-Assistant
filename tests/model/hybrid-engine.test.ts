// Runs the engine with the real model in Node, on the labeled tuning questions. Needs
// `npm run build:lib` (for the worker) and downloads the pinned model once. Run with
// `npm run test:model`.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  createAssistantEngine,
  type AssistantEngine,
  type QueryResult,
} from '../../src/core/index.js';
import { readSample } from '../unit/knowledge-fixture.js';
import { loadLocalModel, type LocalModel } from './local-model.js';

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

let model: LocalModel | undefined;
let hybrid: AssistantEngine;
const lexical = createAssistantEngine(readSample());

beforeAll(async () => {
  model = await loadLocalModel();
  const semantic = await model.semanticFor(readSample());
  hybrid = createAssistantEngine(readSample(), { semantic, semanticWaitMs: 60_000 });
}, 300_000);

afterAll(async () => {
  await model?.release();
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
