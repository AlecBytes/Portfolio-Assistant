// The rules that offer a choice instead of guessing one entry (ADR 0009), on the fictional Casey
// profile, with semantic scores given directly.
import { describe, expect, test } from 'vitest';
import {
  createAssistantEngine,
  type QueryResult,
  type RetrievalCandidate,
  type SemanticSource,
} from '../../src/core/index.js';
import { readKnowledge } from '../evaluation/score.js';

const casey = readKnowledge('casey-profile.json');

function semanticOf(scores: Record<string, number>): SemanticSource {
  const ranked: RetrievalCandidate[] = Object.entries(scores)
    .map(([entryId, score]) => ({ entryId, score }))
    .sort((a, b) => b.score - a.score);
  return { status: { state: 'ready' }, retrieve: () => Promise.resolve(ranked) };
}

function ids(result: QueryResult): string[] {
  if (result.status === 'answered') return result.blocks.map(({ entryId }) => entryId);
  if (result.status === 'clarify') return result.candidates.map(({ entryId }) => entryId).sort();
  return [];
}

async function ask(question: string, scores?: Record<string, number>, before: string[] = []) {
  const engine = createAssistantEngine(casey, scores ? { semantic: semanticOf(scores) } : {});
  for (const earlier of before) await engine.query(earlier);
  const result = await engine.query(question);
  return { status: result.status, ids: ids(result) };
}

const JOBS = ['experience-bluefin', 'experience-harbor', 'experience-internship'];

describe('generic words alone', () => {
  test('do not pick one of several entries by keywords', async () => {
    const result = await ask('Where has Casey worked?');
    expect(result.status).toBe('clarify');
    expect(result.ids).not.toEqual(['work-preferences']);
  });

  test('offer the category of the two most similar entries when they are close', async () => {
    const scores = {
      'experience-bluefin': 0.93,
      'experience-harbor': 0.88,
      'work-preferences': 0.8,
      volunteering: 0.77,
    };
    expect(await ask('Where has Casey worked?', scores)).toEqual({ status: 'clarify', ids: JOBS });
  });

  test('offer both entries when keywords and similarity disagree', async () => {
    const scores = { 'spoken-languages': 0.94, 'skills-programming': 0.82, contact: 0.6 };
    expect(await ask('What languages does Casey know?', scores)).toEqual({
      status: 'clarify',
      ids: ['skills-programming', 'spoken-languages'],
    });
  });

  test('still answer when similarity decisively agrees with the keywords', async () => {
    const scores = { 'skills-programming': 0.94, 'spoken-languages': 0.8, contact: 0.6 };
    expect(await ask('What languages does Casey know?', scores)).toEqual({
      status: 'answered',
      ids: ['skills-programming'],
    });
  });
});

test('a question about a category with several entries offers them all', async () => {
  expect(await ask("Tell me about Casey's education")).toEqual({
    status: 'clarify',
    ids: ['education-certification', 'education-degree'],
  });
});

describe('a question about knowing or using something', () => {
  test('is answered by the skills entry when it ties with others', async () => {
    // Similarity reads "Go" as a verb; it must not decide.
    const scores = { volunteering: 0.7, 'experience-bluefin': 0.69, 'skills-programming': 0.5 };
    for (const semantic of [undefined, scores]) {
      expect(await ask('Does Casey know Go?', semantic)).toEqual({
        status: 'answered',
        ids: ['skills-programming'],
      });
    }
    expect(await ask('Has Casey used Postgres?')).toEqual({
      status: 'answered',
      ids: ['skills-data'],
    });
  });

  test('without a skills entry among the tied ones, still asks', async () => {
    expect((await ask('What did Casey build with Python?')).status).toBe('clarify');
  });
});

describe('"it" with nothing earlier to refer to', () => {
  test('offers the matching entries', async () => {
    expect(await ask('Has it been released?')).toEqual({
      status: 'clarify',
      ids: ['project-ledgerline', 'project-tidepool'],
    });
  });

  test('after an answer about one project, means that project', async () => {
    expect(await ask('Has it been released?', undefined, ['What is Tidepool?'])).toEqual({
      status: 'answered',
      ids: ['project-tidepool'],
    });
  });
});

test('unsupported near-misses still get no answer', async () => {
  for (const question of [
    'Does Casey know Kubernetes?',
    'Did Casey study physics?',
    'Is Tidepool written in Go?',
    'Did Casey intern at Harbor Example Bank?',
  ]) {
    expect(await ask(question), question).toEqual({ status: 'unknown', ids: [] });
  }
});
