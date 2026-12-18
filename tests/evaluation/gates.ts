// Quality gates for the held-out questions. docs/evaluation.md explains them.
import { ratio, type Metrics } from './score.js';

/** Beta targets from docs/testing.md. */
export const BETA_TARGETS = {
  correctAnswers: 0.85,
  safeOnUnsupported: 0.95,
};

/**
 * Held-out results recorded on 2026-12-17, below the beta targets. They are an exception awaiting
 * the owner's review (docs/evaluation.md#exceptions), not new targets: CI fails if results drop
 * below them, so they can only go up. Raise them when results improve; never lower them to pass.
 */
export const RECORDED_FLOORS: Record<'lexical' | 'hybrid', typeof BETA_TARGETS> = {
  lexical: { correctAnswers: 45 / 65, safeOnUnsupported: 44 / 49 },
  hybrid: { correctAnswers: 49 / 65, safeOnUnsupported: 44 / 49 },
};

/** Gates that hold in every question set and mode. Problems found, as messages. */
export function hardGateProblems(metrics: Metrics): string[] {
  const problems = [...metrics.ungrounded];
  if (metrics.unsupportedAnswered.count > 0) {
    problems.push(`${String(metrics.unsupportedAnswered.count)} unsupported questions answered`);
  }
  return problems;
}

/** The held-out gates: the beta target, or the recorded floor while the exception stands. */
export function heldOutShortfalls(mode: 'lexical' | 'hybrid', metrics: Metrics): string[] {
  const problems: string[] = [];
  for (const key of Object.keys(BETA_TARGETS) as (keyof typeof BETA_TARGETS)[]) {
    const required = Math.min(BETA_TARGETS[key], RECORDED_FLOORS[mode][key]);
    const actual = ratio(metrics[key]);
    // A small tolerance keeps exact fractions from failing on rounding.
    if (actual + 1e-9 < required) {
      problems.push(`${key}: ${actual.toFixed(3)} is below ${required.toFixed(3)}`);
    }
  }
  return problems;
}
