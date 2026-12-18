// The question sets the evaluation runs. docs/evaluation.md describes their roles.
import { existsSync, readdirSync } from 'node:fs';
import { readCases, readKnowledge, type EvaluationCase } from './score.js';

/**
 * `held-out`: independently written questions the engine was never tuned on; the beta gates apply.
 * `regression`: questions that may guide changes; results must not fall below recorded floors.
 * `tuning`: the questions the rules and thresholds were first chosen with.
 */
export type SetKind = 'held-out' | 'regression' | 'tuning';

export interface QuestionSet {
  id: string;
  kind: SetKind;
  name: string;
  description: string;
  knowledge: unknown;
  cases: EvaluationCase[];
}

const HELD_OUT = new URL('held-out/', import.meta.url);

/** Held-out sets, one folder each with `knowledge-base.json` and `questions.json`. */
export function heldOutSets(): QuestionSet[] {
  if (!existsSync(HELD_OUT)) return [];
  return readdirSync(HELD_OUT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => ({
      id: `held-out-${name}`,
      kind: 'held-out' as const,
      name: `Held-out questions: ${name}`,
      description: `Independently written questions about a fictional profile the engine was not tuned on: [questions](../tests/evaluation/held-out/${name}/questions.json) about [the profile](../tests/evaluation/held-out/${name}/knowledge-base.json). These measure accuracy on new content; the beta gates apply.`,
      knowledge: readKnowledge(`held-out/${name}/knowledge-base.json`),
      cases: readCases(`held-out/${name}/questions.json`),
    }));
}

export function questionSets(): QuestionSet[] {
  return [
    ...heldOutSets(),
    {
      id: 'casey',
      kind: 'regression',
      name: 'Regression questions: Casey',
      description:
        'The first held-out set, [casey-regression.json](../tests/evaluation/casey-regression.json) about [casey-profile.json](../tests/evaluation/casey-profile.json). It was measured once before the engine was changed, then used to improve it, so it guards against regressions but no longer measures accuracy on new content.',
      knowledge: readKnowledge('casey-profile.json'),
      cases: readCases('casey-regression.json'),
    },
    {
      id: 'demo',
      kind: 'tuning',
      name: 'Tuning questions: demo profile',
      description:
        'The questions the rules and thresholds were first chosen with, about the demo profile: [lexical-baseline.json](../tests/evaluation/lexical-baseline.json) and [hybrid-tuning.json](../tests/evaluation/hybrid-tuning.json). Some paraphrases are labeled as allowed to abstain: they are not listed as failures when they abstain, but still count as unanswered in the metrics.',
      knowledge: readKnowledge('../../examples/demo/knowledge-base.json'),
      cases: [...readCases('lexical-baseline.json'), ...readCases('hybrid-tuning.json')],
    },
  ];
}
