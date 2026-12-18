// Every question set with keyword matching only, so the gates are checked without the model.
// tests/model/evaluation.test.ts checks both modes and writes the report.
import { describe, expect, test } from 'vitest';
import { createAssistantEngine, validateKnowledgeBase } from '../../src/core/index.js';
import { hardGateProblems, requiredFor, shortfalls } from '../evaluation/gates.js';
import { judge, run, summarize, type EvaluationCase } from '../evaluation/score.js';
import { questionSets } from '../evaluation/sets.js';

describe.each(questionSets())('$name, keyword matching', (set) => {
  test('passes the gates', async () => {
    const validation = validateKnowledgeBase(set.knowledge);
    if (!validation.ok) throw new Error(`${set.id} is invalid`);
    const engine = createAssistantEngine(set.knowledge);
    const outcomes = [];
    for (const item of set.cases) outcomes.push(await run(engine, item, validation.knowledgeBase));
    const metrics = summarize(outcomes);
    expect(hardGateProblems(metrics)).toEqual([]);
    const required = requiredFor(set, 'lexical');
    if (required) expect(shortfalls(metrics, required)).toEqual([]);
  });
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
