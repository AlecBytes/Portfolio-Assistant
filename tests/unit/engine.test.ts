import { describe, expect, test } from 'vitest';
import {
  createAssistantEngine,
  KnowledgeBaseError,
  MAX_QUESTION_LENGTH,
  type KnowledgeBase,
  type QueryResult,
} from '../../src/core/index.js';
import { createEntry, createSource, readSample } from './knowledge-fixture.js';

const sample = readSample() as KnowledgeBase;
const engine = createAssistantEngine(sample);

function withEntries(...entries: ReturnType<typeof createEntry>[]) {
  return createAssistantEngine({ ...createSource(), entries });
}

function answerIds(result: QueryResult) {
  return result.status === 'answered' ? result.blocks.map(({ entryId }) => entryId) : [];
}

describe('answers', () => {
  test('return the approved text and links unchanged', async () => {
    const result = await engine.query('What is Trail Log?');
    const entry = sample.entries.find(({ id }) => id === 'project-trail-log');
    expect(result).toMatchObject({
      status: 'answered',
      mode: 'lexical',
      sources: entry?.sources,
      blocks: [
        {
          entryId: 'project-trail-log',
          title: entry?.title,
          text: entry?.answer,
          sources: entry?.sources,
        },
      ],
      candidates: [{ entryId: 'project-trail-log', title: 'Trail Log' }],
      suggestions: ['What is Task Organizer?'],
    });
  });

  test('every alias and title in the sample finds its own entry', async () => {
    for (const { id, title, aliases } of sample.entries) {
      for (const question of [title, ...aliases]) {
        expect([question, answerIds(await engine.query(question))]).toEqual([question, [id]]);
      }
    }
  });

  test('no suggested question is a dead end', async () => {
    for (const question of sample.suggestedQuestions) {
      expect([question, (await engine.query(question)).status]).not.toEqual([question, 'unknown']);
    }
  });

  test('suggest other matching entries as follow-ups', async () => {
    const result = await engine.query('Does Morgan know TypeScript?');
    expect(answerIds(result)).toEqual(['skills-languages']);
    expect(result.suggestions).toContain('Where does Morgan work?');
    expect(result.suggestions).toContain('What is Task Organizer?');
  });

  test('cannot be changed by modifying an earlier result', async () => {
    const first = await engine.query('What is Trail Log?');
    if (first.status !== 'answered') throw new Error(first.status);
    const [source] = first.blocks[0]?.sources ?? [];
    if (!source) throw new Error('Missing source');
    source.url = 'https://changed.example';
    expect(JSON.stringify(await engine.query('What is Trail Log?'))).not.toContain('changed');
  });

  test('an alias made only of common words still works', async () => {
    const about = withEntries(createEntry('about', { aliases: ['Who is Morgan?'] }));
    expect(answerIds(await about.query('who is morgan'))).toEqual(['about']);
    expect((await about.query('who is she')).status).toBe('unknown');
  });

  test('a library matches with or without its .js suffix', async () => {
    const libraries = withEntries(
      createEntry('node', { keywords: ['Node.js'] }),
      createEntry('react', { keywords: ['React'] }),
    );
    for (const question of ['node', 'NodeJS', 'Node.js?']) {
      expect(answerIds(await libraries.query(question))).toEqual(['node']);
    }
    expect(answerIds(await libraries.query('React.js'))).toEqual(['react']);
  });
});

describe('abstaining', () => {
  test.each(['', '  \n '])('treats %j as empty', async (question) => {
    expect(await engine.query(question)).toEqual({
      status: 'unknown',
      mode: 'lexical',
      reason: 'empty',
      suggestions: sample.suggestedQuestions,
    });
  });

  test('rejects overlong questions instead of reading part of them', async () => {
    const question = 'What is Trail Log?'.padEnd(MAX_QUESTION_LENGTH);
    expect((await engine.query(question)).status).toBe('answered');
    expect(await engine.query(`${question} `)).toMatchObject({ reason: 'too-long' });
  });

  test('gives no candidates when there is no approved answer', async () => {
    const result = await engine.query('Does Morgan know COBOL?');
    expect(result).toEqual({
      status: 'unknown',
      mode: 'lexical',
      reason: 'no-match',
      suggestions: sample.suggestedQuestions,
    });
  });

  test('suggests entries when the owner suggested no questions', async () => {
    const { suggestions } = await withEntries(createEntry('only')).query('');
    expect(suggestions).toEqual(['Example project']);
  });
});

describe('ambiguity', () => {
  const twins = [createEntry('b', { title: 'Beta' }), createEntry('a', { title: 'Alpha' })];

  test('asks when entries match equally, in a fixed order', async () => {
    for (const entries of [twins, [...twins].reverse()]) {
      expect(await withEntries(...entries).query('fictional organizer')).toMatchObject({
        status: 'clarify',
        reason: 'ambiguous',
        candidates: [{ entryId: 'a' }, { entryId: 'b' }],
        suggestions: ['Alpha', 'Beta'],
      });
    }
  });

  test('asks when two entries share the exact question', async () => {
    const aliases = ['What is new?'];
    const shared = withEntries(createEntry('a', { aliases }), createEntry('b', { aliases }));
    expect((await shared.query('What is new?')).status).toBe('clarify');
  });

  test('each choice leads to its own entry', async () => {
    const result = await engine.query('What projects has Morgan built?');
    if (result.status !== 'clarify') throw new Error(result.status);
    for (const { entryId, title } of result.candidates) {
      expect(answerIds(await engine.query(title))).toEqual([entryId]);
    }
  });
});

describe('configuration', () => {
  test('thresholds change how readily the engine answers', async () => {
    const question = 'Is Task Organizer open source?';
    expect((await engine.query(question)).status).toBe('unknown');
    const lenient = createAssistantEngine(sample, { minCoverage: 0.3 });
    expect(answerIds(await lenient.query(question))).toEqual(['project-task-organizer']);

    const cautious = createAssistantEngine(sample, { ambiguityRatio: 0.5 });
    expect((await cautious.query('Does Morgan know TypeScript?')).status).toBe('clarify');
  });

  test.each([0, -1, 1.1, NaN])('rejects a threshold of %s', (value) => {
    for (const name of ['minCoverage', 'ambiguityRatio', 'minSimilarity', 'similarityMargin']) {
      expect(() => createAssistantEngine(sample, { [name]: value })).toThrow(RangeError);
    }
  });

  test.each([0, -1, 60_001, NaN])('rejects a semantic wait of %s ms', (value) => {
    expect(() => createAssistantEngine(sample, { semanticWaitMs: value })).toThrow(RangeError);
  });

  test('rejects an invalid knowledge base', () => {
    expect(() => createAssistantEngine({ schemaVersion: 2 })).toThrow(KnowledgeBaseError);
  });
});

test('results do not depend on the order of entries', async () => {
  const reversed = createAssistantEngine({ ...sample, entries: [...sample.entries].reverse() });
  for (const question of ['projects', 'TypeScript', 'C#', 'Morgan work', 'software']) {
    expect(await reversed.query(question)).toEqual(await engine.query(question));
  }
});
