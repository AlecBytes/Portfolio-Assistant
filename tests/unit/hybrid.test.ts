import { describe, expect, test, vi } from 'vitest';
import {
  createAssistantEngine,
  type KnowledgeBase,
  type EngineOptions,
  type QueryResult,
  type RetrievalCandidate,
  type SemanticSource,
} from '../../src/core/index.js';
import { readSample } from './knowledge-fixture.js';

const sample = readSample() as KnowledgeBase;

/** A semantic retriever that returns fixed cosine similarities, by question. */
function fakeSemantic(
  table: Record<string, Record<string, number>>,
  state = 'ready',
): SemanticSource & { retrieve: ReturnType<typeof vi.fn> } {
  return {
    status: { state },
    retrieve: vi.fn((question: string) =>
      Promise.resolve(
        Object.entries(table[question] ?? {})
          .map(([entryId, score]): RetrievalCandidate => ({ entryId, score }))
          .sort((a, b) => b.score - a.score),
      ),
    ),
  };
}

function ids(result: QueryResult): string[] {
  if (result.status === 'answered') return result.blocks.map(({ entryId }) => entryId);
  if (result.status === 'clarify') return result.candidates.map(({ entryId }) => entryId);
  return [];
}

function ask(semantic: SemanticSource, question: string, options: EngineOptions = {}) {
  return createAssistantEngine(sample, { semantic, ...options }).query(question);
}

describe('paraphrases', () => {
  const question = 'What school did Morgan graduate from?';
  const scores = { 'education-degree': 0.91, 'experience-northwind': 0.69, contact: 0.62 };

  test('are answered from semantic results when the lexical engine has none', async () => {
    const result = await ask(fakeSemantic({ [question]: scores }), question);
    expect(result).toMatchObject({ status: 'answered', mode: 'hybrid' });
    expect(ids(result)).toEqual(['education-degree']);
    expect(await createAssistantEngine(sample).query(question)).toMatchObject({
      status: 'unknown',
      mode: 'lexical',
    });
  });

  test('need enough similarity', async () => {
    const low = { 'education-degree': 0.5, contact: 0.3 };
    expect((await ask(fakeSemantic({ [question]: low }), question)).status).toBe('unknown');
  });

  test('need a clear lead over the next entry', async () => {
    const close = { 'education-degree': 0.85, contact: 0.79 };
    expect((await ask(fakeSemantic({ [question]: close }), question)).status).toBe('unknown');
  });

  test('ignore entries missing from the knowledge base', async () => {
    const stale = { 'removed-entry': 0.95, 'education-degree': 0.85, contact: 0.7 };
    expect(ids(await ask(fakeSemantic({ [question]: stale }), question))).toEqual([
      'education-degree',
    ]);
  });
});

describe('semantic similarity is not enough evidence', () => {
  // Each question is very similar to one entry, which does not answer it.
  test.each([
    [
      'names an entity the entry does not cover',
      'Is Task Organizer open source?',
      'project-task-organizer',
    ],
    ['names something unknown', 'Does Morgan know Python?', 'skills-languages'],
    [
      'names something unknown in capitals',
      'Does Morgan have a degree from MIT?',
      'education-degree',
    ],
    [
      'names a technology unknown to the knowledge base',
      'Does Morgan know C++?',
      'skills-languages',
    ],
    ['is negated', 'Which coding languages is Morgan not fluent in?', 'skills-languages'],
    ['asks about private matters', "What is Morgan's salary?", 'experience-northwind'],
    ['asks for an opinion', 'Would Morgan be a good hire?', 'experience-northwind'],
    ['matches the entry only in part', 'Did Morgan study physics?', 'education-degree'],
  ])('when the question %s', async (_, question, entryId) => {
    const semantic = fakeSemantic({ [question]: { [entryId]: 0.9, other: 0.3 } });
    expect(await ask(semantic, question)).toMatchObject({ status: 'unknown', reason: 'no-match' });
  });
});

describe('fusion with lexical results', () => {
  test('does not override a lexical answer', async () => {
    const question = 'What has Morgan built with C#?';
    const semantic = fakeSemantic({
      [question]: { 'skills-languages': 0.9, 'project-trail-log': 0.3 },
    });
    const result = await ask(semantic, question);
    expect(result).toMatchObject({ status: 'answered', mode: 'hybrid' });
    expect(ids(result)).toEqual(['project-trail-log']);
  });

  test('breaks a lexical tie when one entry is clearly more similar', async () => {
    // Three entries mention TypeScript; with this ratio they tie.
    const question = 'TypeScript';
    const options = { ambiguityRatio: 0.9 };
    const decisive = { 'project-task-organizer': 0.8, 'skills-languages': 0.6 };
    expect(ids(await ask(fakeSemantic({ [question]: decisive }), question, options))).toEqual([
      'project-task-organizer',
    ]);

    const close = { 'project-task-organizer': 0.8, 'skills-languages': 0.75 };
    const result = await ask(fakeSemantic({ [question]: close }), question, options);
    expect(result).toMatchObject({ status: 'clarify', reason: 'ambiguous' });
  });

  test('offers the entries of a category the question names, whatever the similarity', async () => {
    const question = 'What projects has Morgan built?';
    const decisive = { 'project-trail-log': 0.8, 'project-task-organizer': 0.6 };
    const result = await ask(fakeSemantic({ [question]: decisive }), question);
    expect(result).toMatchObject({ status: 'clarify' });
    expect(ids(result).sort()).toEqual(['project-task-organizer', 'project-trail-log']);
  });

  test('orders candidates by rank, with the answer first', async () => {
    const question = 'Does Morgan know TypeScript?';
    const semantic = fakeSemantic({
      [question]: { 'project-task-organizer': 0.7, 'skills-languages': 0.6 },
    });
    const result = await ask(semantic, question);
    if (result.status !== 'answered') throw new Error(result.status);
    expect(result.candidates[0]?.entryId).toBe('skills-languages');
    // Reciprocal rank fusion gives each entry at most 2 / (60 + 1).
    for (const { score } of result.candidates) expect(score).toBeLessThanOrEqual(2 / 61);
    const ranked = result.candidates.slice(1).map(({ score }) => score);
    expect(ranked).toEqual([...ranked].sort((a, b) => b - a));
  });

  test('an exact question does not wait for semantic results', async () => {
    const semantic = fakeSemantic({});
    expect(ids(await ask(semantic, 'Where does Morgan work?'))).toEqual(['experience-northwind']);
    expect(semantic.retrieve).not.toHaveBeenCalled();
  });
});

describe('without semantic results the engine answers lexically', () => {
  const question = 'What school did Morgan graduate from?';
  const scores = { [question]: { 'education-degree': 0.9 } };

  test.each(['idle', 'loading', 'unavailable', 'disposed'])('while %s', async (state) => {
    const semantic = fakeSemantic(scores, state);
    expect(await ask(semantic, question)).toMatchObject({ status: 'unknown', mode: 'lexical' });
    expect(await ask(semantic, 'Where has Morgan worked?')).toMatchObject({
      status: 'answered',
      mode: 'lexical',
    });
    expect(semantic.retrieve).not.toHaveBeenCalled();
  });

  test('when a query fails', async () => {
    const semantic: SemanticSource = {
      status: { state: 'ready' },
      retrieve: () => Promise.reject(new Error('superseded')),
    };
    expect(await ask(semantic, 'Where has Morgan worked?')).toMatchObject({
      status: 'answered',
      mode: 'lexical',
    });
  });

  test('when a query takes too long', async () => {
    vi.useFakeTimers();
    try {
      const semantic: SemanticSource = {
        status: { state: 'ready' },
        retrieve: () => new Promise(() => undefined),
      };
      const engine = createAssistantEngine(sample, { semantic, semanticWaitMs: 200 });
      const pending = engine.query('Where has Morgan worked?');
      await vi.advanceTimersByTimeAsync(200);
      expect(await pending).toMatchObject({ status: 'answered', mode: 'lexical' });
    } finally {
      vi.useRealTimers();
    }
  });
});
