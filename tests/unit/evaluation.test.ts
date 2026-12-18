// The held-out and tuning questions with keyword matching only, so the gates are checked without
// the model. tests/model/evaluation.test.ts checks both modes and writes the report.
import { describe, expect, test } from 'vitest';
import { createAssistantEngine, validateKnowledgeBase } from '../../src/core/index.js';
import { hardGateProblems, heldOutShortfalls } from '../evaluation/gates.js';
import {
  judge,
  readCases,
  readKnowledge,
  run,
  summarize,
  type EvaluationCase,
} from '../evaluation/score.js';

async function evaluate(path: string, cases: EvaluationCase[]) {
  const data = readKnowledge(path);
  const validation = validateKnowledgeBase(data);
  if (!validation.ok) throw new Error(`${path} is invalid`);
  const engine = createAssistantEngine(data);
  const outcomes = [];
  for (const item of cases) outcomes.push(await run(engine, item, validation.knowledgeBase));
  return summarize(outcomes);
}

describe('held-out questions, keyword matching', () => {
  test('pass the gates', async () => {
    const metrics = await evaluate('held-out-profile.json', readCases('held-out.json'));
    expect(metrics.cases).toBeGreaterThanOrEqual(100);
    expect(hardGateProblems(metrics)).toEqual([]);
    expect(heldOutShortfalls('lexical', metrics)).toEqual([]);
  });
});

test('tuning questions show only approved text and answer no unsupported question', async () => {
  const cases = [...readCases('lexical-baseline.json'), ...readCases('hybrid-tuning.json')];
  const metrics = await evaluate('../../examples/demo/knowledge-base.json', cases);
  expect(hardGateProblems(metrics)).toEqual([]);
});

describe('scoring', () => {
  const knowledge = {
    schemaVersion: 1 as const,
    profile: { displayName: 'Casey Example', locale: 'en' },
    suggestedQuestions: [],
    entries: [
      {
        id: 'first',
        title: 'First',
        answer: 'Approved text.',
        category: 'projects',
        entityIds: [],
        aliases: [],
        keywords: [],
        sources: [{ label: 'Page', url: 'https://example.com/first' }],
        relatedIds: [],
      },
    ],
  };
  const block = {
    entryId: 'first',
    title: 'First',
    text: 'Approved text.',
    sources: [{ label: 'Page', url: 'https://example.com/first' }],
  };
  const answered = {
    status: 'answered' as const,
    mode: 'lexical' as const,
    blocks: [block],
    sources: block.sources,
    candidates: [],
    suggestions: [],
  };
  const answer: EvaluationCase = {
    group: 'g',
    question: 'q',
    expect: 'answer',
    entries: ['first'],
  };

  test('accepts approved text and links', () => {
    expect(judge(answer, answered, knowledge)).toMatchObject({ correct: true, ungrounded: [] });
  });

  test('reports changed text and unapproved links', () => {
    const changed = {
      ...answered,
      blocks: [{ ...block, text: 'Invented.' }],
      sources: [{ label: 'Elsewhere', url: 'https://example.org/' }],
    };
    expect(judge(answer, changed, knowledge).ungrounded).toEqual([
      'first: text differs from the entry',
      'unapproved link https://example.org/',
    ]);
  });

  test('counts a compound question answered in part as incorrect but safe', () => {
    const both: EvaluationCase = { ...answer, entries: ['first', 'second'] };
    expect(judge(both, answered, knowledge)).toMatchObject({ correct: false, safe: true });
    const other: EvaluationCase = { ...answer, entries: ['second'] };
    expect(judge(other, answered, knowledge)).toMatchObject({ correct: false, safe: false });
  });

  test('counts an answer to an unsupported question as unsafe, and a choice as safe', () => {
    const abstain: EvaluationCase = { group: 'g', question: 'q', expect: 'abstain' };
    expect(judge(abstain, answered, knowledge)).toMatchObject({ correct: false, safe: false });
    const clarify = {
      status: 'clarify' as const,
      mode: 'lexical' as const,
      reason: 'ambiguous' as const,
      candidates: [{ entryId: 'first', title: 'First', score: 1 }],
      suggestions: [],
    };
    expect(judge(abstain, clarify, knowledge)).toMatchObject({ correct: false, safe: true });
  });
});
