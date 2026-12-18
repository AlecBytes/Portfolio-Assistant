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
import { hardGateProblems, heldOutShortfalls } from '../evaluation/gates.js';
import { renderReport, type ModeResult, type SetResult } from '../evaluation/report.js';
import {
  readCases,
  readKnowledge,
  retrievalMetrics,
  run,
  summarize,
  type EvaluationCase,
} from '../evaluation/score.js';
import { loadLocalModel, type LocalModel } from './local-model.js';

interface QuestionSet {
  name: string;
  description: string;
  knowledge: unknown;
  cases: EvaluationCase[];
}

const sets: QuestionSet[] = [
  {
    name: 'Held-out questions',
    description:
      'Questions about a fictional profile the engine was not tuned on, written before the engine was run on them: [held-out.json](../tests/evaluation/held-out.json) about [held-out-profile.json](../tests/evaluation/held-out-profile.json). These measure accuracy on new content.',
    knowledge: readKnowledge('held-out-profile.json'),
    cases: readCases('held-out.json'),
  },
  {
    name: 'Tuning questions',
    description:
      'The questions the rules and thresholds were chosen with, about the demo profile: [lexical-baseline.json](../tests/evaluation/lexical-baseline.json) and [hybrid-tuning.json](../tests/evaluation/hybrid-tuning.json). Passing them does not measure accuracy on new questions. Some paraphrases are labeled as allowed to abstain: they are not listed as failures when they abstain, but still count as unanswered in the metrics.',
    knowledge: readKnowledge('../../examples/demo/knowledge-base.json'),
    cases: [...readCases('lexical-baseline.json'), ...readCases('hybrid-tuning.json')],
  },
];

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
    for (const set of results) {
      for (const { mode, metrics } of set.modes) {
        expect(hardGateProblems(metrics), `${set.name}, ${mode}`).toEqual([]);
      }
    }
  });

  test('meets the held-out gates, or the recorded floors while the exception stands', () => {
    const heldOut = results.find(({ name }) => name === 'Held-out questions');
    expect(heldOut?.modes).toHaveLength(2);
    for (const { mode, metrics } of heldOut?.modes ?? []) {
      expect(heldOutShortfalls(mode, metrics), mode).toEqual([]);
    }
  });

  test('semantic search answers at least as many held-out questions correctly', () => {
    const [lexical, hybrid] = results[0]?.modes ?? [];
    expect(hybrid?.metrics.correctAnswers.count).toBeGreaterThanOrEqual(
      lexical?.metrics.correctAnswers.count ?? Infinity,
    );
  });
});
