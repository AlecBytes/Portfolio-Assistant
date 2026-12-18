import { describe, expect, test } from 'vitest';
import { LexicalRetriever } from '../../src/core/retrieval/lexical.js';
import { tokenize } from '../../src/core/retrieval/text.js';
import {
  conceptToken,
  PORTFOLIO_CONCEPTS,
  Vocabulary,
} from '../../src/core/retrieval/vocabulary.js';
import { createAssistantEngine, validateKnowledgeBase } from '../../src/core/index.js';
import { createEntry, createSource } from './knowledge-fixture.js';

describe('the portfolio vocabulary', () => {
  test('is valid: unique concepts, no member in two concepts, no ignored words', () => {
    expect(() => new Vocabulary()).not.toThrow();
    const ids = PORTFOLIO_CONCEPTS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('holds only plain lowercase words, never names', () => {
    for (const { members } of PORTFOLIO_CONCEPTS)
      for (const member of members) expect(member).toMatch(/^[a-z]+(?: [a-z]+)*$/);
  });

  test('leaves out words with a common second meaning in software portfolios', () => {
    const members = new Set(PORTFOLIO_CONCEPTS.flatMap(({ members }) => members));
    for (const ambiguous of ['recognition', 'present', 'license', 'post', 'live', 'speak'])
      expect(members.has(ambiguous), ambiguous).toBe(false);
  });

  test('keeps kinds of the same thing apart', () => {
    const vocabulary = new Vocabulary();
    for (const kind of ['bachelor', 'master', 'phd', 'python', 'java', 'aws', 'spanish'])
      expect(vocabulary.conceptOf(kind), kind).toBeUndefined();
  });

  test('rejects a member in two concepts, an ignored word and a bad id', () => {
    expect(
      () =>
        new Vocabulary([
          { id: 'a', members: ['hire'] },
          { id: 'b', members: ['hiring', 'hire'] },
        ]),
    ).toThrow(/two|concepts/);
    expect(() => new Vocabulary([{ id: 'a', members: ['the'] }])).toThrow(/ignores/);
    expect(() => new Vocabulary([{ id: 'A b', members: ['hire'] }])).toThrow(/Invalid/);
  });

  test('finds phrases before their words, and word forms through the stemmer', () => {
    const vocabulary = new Vocabulary();
    const terms = (text: string) =>
      tokenize(text)
        .filter(({ filler }) => !filler)
        .map(({ term }) => term);
    expect(vocabulary.find(terms('built the user interface'))).toEqual([
      undefined,
      conceptToken('frontend'),
      conceptToken('frontend'),
    ]);
    // "user" alone is no concept.
    expect(vocabulary.find(terms('user research'))).toEqual([undefined, undefined]);
    expect(vocabulary.concepts(terms('Studied at a university'))).toEqual(
      new Set([conceptToken('education')]),
    );
    expect(vocabulary.conceptOf(terms('graduated')[0] ?? '')).toBe(conceptToken('education'));
  });
});

describe('lexical matching with the vocabulary', () => {
  const source = {
    ...createSource(),
    entries: [
      createEntry('work-preferences', {
        title: 'Work preferences',
        answer: 'Morgan is open to remote roles in data engineering.',
        category: 'about',
        keywords: ['hiring'],
      }),
      createEntry('education-degree', {
        title: 'Master of Science in Statistics',
        answer: 'Morgan earned a master of science in statistics from Example University.',
        category: 'education',
        keywords: ['degree'],
      }),
      createEntry('frontend', {
        title: 'Frontend work',
        answer: 'Morgan builds accessible user interfaces in TypeScript.',
        category: 'skills',
      }),
      createEntry('contact', {
        title: 'Contact',
        answer: 'Send Morgan an email at morgan@example.com.',
        category: 'contact',
      }),
    ],
  };
  const validation = validateKnowledgeBase(source);
  if (!validation.ok) throw new Error('The fixture is invalid.');
  const knowledge = validation.knowledgeBase;
  const engine = createAssistantEngine(knowledge);
  const retriever = new LexicalRetriever(knowledge);
  const without = new LexicalRetriever(knowledge, new Vocabulary([]));

  async function answered(question: string) {
    const result = await engine.query(question);
    return result.status === 'answered' ? result.blocks.map(({ entryId }) => entryId) : [];
  }

  test('answers with an entry that uses other words for the same concept', async () => {
    expect(await answered('Is Morgan available for hire?')).toEqual(['work-preferences']);
    expect(await answered('Which college did Morgan graduate from?')).toEqual(['education-degree']);
    expect(await answered('Does Morgan do UI work?')).toEqual(['frontend']);
    expect(await answered('How can I reach Morgan?')).toEqual(['contact']);
  });

  test('can be turned off', () => {
    expect(retriever.analyze('Is Morgan available for hire?').candidates[0]?.coverage).toBe(0.8);
    expect(without.analyze('Is Morgan available for hire?').candidates).toEqual([]);
  });

  test('counts a related word for less than the owner’s own word', () => {
    const exact = retriever.analyze('Is Morgan hiring?').candidates[0];
    const related = retriever.analyze('Is Morgan for hire?').candidates[0];
    expect(exact).toMatchObject({ entryId: 'work-preferences', coverage: 1 });
    expect(related).toMatchObject({ entryId: 'work-preferences', coverage: 0.8 });
    expect(related?.score ?? 0).toBeLessThan(exact?.score ?? 0);
  });

  test('still needs every specific word of the question', async () => {
    for (const question of [
      'Does Morgan have a bachelor degree?',
      'Did Morgan major in physics?',
      'Is Morgan available to relocate to Mars?',
      'Has Morgan published papers?',
    ])
      expect(await engine.query(question), question).toMatchObject({ status: 'unknown' });
  });

  test('does not flag a match through related words alone as partial', () => {
    // "out" is in no entry; "reach" matches the contact entry only through the vocabulary.
    const [contact] = retriever.analyze('How do I reach out to Morgan?').candidates;
    expect(contact).toMatchObject({ entryId: 'contact', partial: false });
    // The owner's own word still makes it partial.
    const [degree] = retriever.analyze('Is the degree in physics?').candidates;
    expect(degree).toMatchObject({ entryId: 'education-degree', partial: true });
  });

  test('does not report a known concept as an unknown name', () => {
    expect(retriever.analyze('Has Morgan built a UI?').unknownNames).toEqual([]);
    expect(without.analyze('Has Morgan built a UI?').unknownNames).toEqual(['ui']);
  });
});
