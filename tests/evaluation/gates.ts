// Quality gates. docs/evaluation.md explains them.
import { ratio, type Metrics } from './score.js';
import type { QuestionSet } from './sets.js';

export type Mode = 'lexical' | 'hybrid';

export interface Targets {
  correctAnswers: number;
  safeOnUnsupported: number;
}

/** Beta gates from issue #8, for held-out sets in both modes. Never lowered to pass. */
export const BETA_TARGETS: Targets = { correctAnswers: 0.85, safeOnUnsupported: 0.95 };

/**
 * Results on the Casey regression set, last raised on 2026-12-18 with the portfolio vocabulary of
 * ADR 0012. CI fails if results drop below them. Raise them when results improve; never lower
 * them to pass.
 */
export const REGRESSION_FLOORS: Record<Mode, Targets> = {
  lexical: { correctAnswers: 50 / 65, safeOnUnsupported: 48 / 49 },
  hybrid: { correctAnswers: 52 / 65, safeOnUnsupported: 48 / 49 },
};

/** Gates that hold in every question set and mode. Problems found, as messages. */
export function hardGateProblems(metrics: Metrics): string[] {
  const problems = [...metrics.ungrounded];
  if (metrics.unsupportedAnswered.count > 0) {
    problems.push(`${String(metrics.unsupportedAnswered.count)} unsupported questions answered`);
  }
  return problems;
}

/** The share each metric must reach for this set, or nothing for tuning sets. */
export function requiredFor(set: Pick<QuestionSet, 'kind'>, mode: Mode): Targets | undefined {
  if (set.kind === 'held-out') return BETA_TARGETS;
  if (set.kind === 'regression') return REGRESSION_FLOORS[mode];
  return undefined;
}

/** Metrics below what is required, as messages. */
export function shortfalls(metrics: Metrics, required: Targets): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(required) as (keyof Targets)[]) {
    const actual = ratio(metrics[key]);
    // A small tolerance keeps exact fractions from failing on rounding.
    if (actual + 1e-9 < required[key]) {
      problems.push(`${key}: ${actual.toFixed(3)} is below ${required[key].toFixed(3)}`);
    }
  }
  return problems;
}
