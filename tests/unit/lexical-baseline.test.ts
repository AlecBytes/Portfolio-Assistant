import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { createAssistantEngine } from '../../src/core/index.js';
import { readSample } from './knowledge-fixture.js';

interface Case {
  group: string;
  question: string;
  expect: string[];
}

const { cases } = JSON.parse(
  readFileSync(new URL('../evaluation/lexical-baseline.json', import.meta.url), 'utf8'),
) as { cases: Case[] };
const engine = createAssistantEngine(readSample());

async function ask(question: string) {
  // Each case is a new conversation.
  engine.reset();
  const result = await engine.query(question);
  if (result.status === 'unknown' || result.status === 'message') {
    return { status: result.status, ids: [] };
  }
  const found = result.status === 'answered' ? result.blocks : result.candidates;
  return { status: result.status, ids: found.map(({ entryId }) => entryId).sort() };
}

function expectedResult(ids: readonly string[]) {
  const status = ids.length === 0 ? 'unknown' : ids.length === 1 ? 'answered' : 'clarify';
  return { status, ids: [...ids].sort() };
}

describe('lexical baseline', () => {
  test.each(cases.filter(({ group }) => group !== 'needs-semantic'))(
    '$group: $question',
    async (item) => {
      expect(await ask(item.question)).toEqual(expectedResult(item.expect));
    },
  );

  // Paraphrases that share no words with their entry. Abstaining is fine; a wrong answer is not.
  test.each(cases.filter(({ group }) => group === 'needs-semantic'))(
    '$group: $question',
    async (item) => {
      expect([expectedResult([]), expectedResult(item.expect)]).toContainEqual(
        await ask(item.question),
      );
    },
  );
});
