// Evaluates the engine with and without the real model on the tuning and held-out questions, and
// enforces the quality gates in docs/evaluation.md. `npm run evaluate` also writes the report.
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  createAssistantEngine,
  validateKnowledgeBase,
  type KnowledgeBase,
} from '../../src/core/index.js';
import { LexicalRetriever } from '../../src/core/retrieval/lexical.js';
import { SEMANTIC_MODEL } from '../../src/semantic/model.js';
import { hardGateProblems, requiredFor, shortfalls } from '../evaluation/gates.js';
import { renderReport, type ModeResult, type SetResult } from '../evaluation/report.js';
import { retrievalMetrics, run, summarize } from '../evaluation/score.js';
import { questionSets } from '../evaluation/sets.js';
import { loadLocalModel, type LocalModel } from './local-model.js';

const sets = questionSets();

function normalized(data: unknown): KnowledgeBase {
  const validation = validateKnowledgeBase(data);
  if (!validation.ok) throw new Error('Invalid evaluation knowledge base');
  return validation.knowledgeBase;
}

let model: LocalModel | undefined;
const results: SetResult[] = [];

beforeAll(async () => {
  model = await loadLocalModel();
  for (const set of sets) {
    const knowledge = normalized(set.knowledge);
    const semantic = await model.semanticFor(set.knowledge);
    const engines = {
      lexical: createAssistantEngine(set.knowledge),
      hybrid: createAssistantEngine(set.knowledge, { semantic, semanticWaitMs: 60_000 }),
    };
    const modes: ModeResult[] = [];
    for (const [mode, engine] of Object.entries(engines) as [
      ModeResult['mode'],
      typeof engines.lexical,
    ][]) {
      const outcomes = [];
      for (const item of set.cases) outcomes.push(await run(engine, item, knowledge));
      modes.push({ mode, outcomes, metrics: summarize(outcomes) });
    }
    const lexical = new LexicalRetriever(knowledge);
    results.push({
      name: set.name,
      kind: set.kind,
      description: set.description,
      modes,
      retrieval: [
        {
          retriever: 'Lexical',
          metrics: await retrievalMetrics(set.cases, (q) => lexical.retrieve(q)),
        },
        {
          retriever: 'Semantic',
          metrics: await retrievalMetrics(set.cases, (q) => semantic.retrieve(q)),
        },
      ],
    });
  }
  const report = process.env.EVALUATION_REPORT;
  if (report) {
    writeFileSync(
      report,
      renderReport(results, {
        date: new Date().toISOString().slice(0, 10),
        node: process.versions.node,
        platform: `${process.platform} ${process.arch}`,
        model: `${SEMANTIC_MODEL.repository} at revision ${SEMANTIC_MODEL.revision.slice(0, 7)}`,
      }) + '\n',
    );
  }
}, 600_000);

afterAll(async () => {
  await model?.release();
});

describe('evaluation', () => {
  test('shows only approved text and links, and answers no unsupported question', () => {
    expect(results).toHaveLength(sets.length);
    for (const set of results) {
      for (const { mode, metrics } of set.modes) {
        expect(hardGateProblems(metrics), `${set.name}, ${mode}`).toEqual([]);
      }
    }
  });

  test('meets the beta gates on held-out sets and the floors on regression sets', () => {
    for (const set of results) {
      for (const { mode, metrics } of set.modes) {
        const required = requiredFor(set, mode);
        if (required) expect(shortfalls(metrics, required), `${set.name}, ${mode}`).toEqual([]);
      }
    }
  });

  test.runIf(sets.every(({ kind }) => kind !== 'held-out'))(
    'reports that no independent held-out set exists yet',
    () => {
      console.log('No held-out set in tests/evaluation/held-out: the beta gates are not measured.');
    },
  );
});
