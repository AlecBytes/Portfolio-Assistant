// Scores engine results against labeled questions. docs/evaluation.md describes the rules.
import { readFileSync } from 'node:fs';
import type {
  AssistantEngine,
  KnowledgeBase,
  QueryResult,
  RankedEntry,
} from '../../src/core/index.js';

export type Expectation = 'answer' | 'clarify' | 'abstain';

export interface EvaluationCase {
  group: string;
  question: string;
  /** Earlier questions in the same conversation. */
  before?: string[];
  expect: Expectation;
  /** For `answer`, the entries that must answer, and no others. For `clarify`, the choices. */
  entries?: string[];
  /** In the tuning sets, abstaining was accepted for some hard paraphrases. */
  abstainAccepted?: boolean;
}

/** The label format of the tuning files, which predate the held-out set. */
interface TuningCase {
  group: string;
  question: string;
  before?: string[];
  expect: string[];
}

export function readCases(name: string): EvaluationCase[] {
  const data = JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8')) as {
    cases: (EvaluationCase | TuningCase)[];
  };
  return data.cases.map((item) =>
    Array.isArray(item.expect) ? fromTuning(item as TuningCase) : (item as EvaluationCase),
  );
}

export function readKnowledge(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

function fromTuning({ group, question, before, expect: ids }: TuningCase): EvaluationCase {
  const base = { group, question, ...(before ? { before } : {}) };
  if (ids.length === 0) return { ...base, expect: 'abstain' };
  // Compound questions answer each part; elsewhere several entries mean a choice.
  if (ids.length === 1 || group === 'compound') {
    const lenient = group === 'needs-semantic' || group === 'hard-paraphrase';
    return {
      ...base,
      expect: 'answer',
      entries: ids,
      ...(lenient ? { abstainAccepted: true } : {}),
    };
  }
  return { ...base, expect: 'clarify', entries: ids };
}

export interface Outcome {
  item: EvaluationCase;
  status: QueryResult['status'];
  /** Answered entries, or the choices offered. */
  ids: string[];
  /** The result is what the label asks for. */
  correct: boolean;
  /**
   * No entry was shown that the label does not allow: the result is not an answer, or every
   * answered entry is expected (a compound question may be answered in part).
   */
  safe: boolean;
  /** Text or links that differ from the approved entry. Must always be empty. */
  ungrounded: string[];
}

export async function run(
  engine: AssistantEngine,
  item: EvaluationCase,
  knowledge: KnowledgeBase,
): Promise<Outcome> {
  engine.reset();
  for (const earlier of item.before ?? []) await engine.query(earlier);
  const result = await engine.query(item.question);
  return judge(item, result, knowledge);
}

export function judge(
  item: EvaluationCase,
  result: QueryResult,
  knowledge: KnowledgeBase,
): Outcome {
  const expected = item.entries ?? [];
  const ids =
    result.status === 'answered'
      ? result.blocks.map(({ entryId }) => entryId)
      : result.status === 'clarify'
        ? result.candidates.map(({ entryId }) => entryId)
        : [];
  let correct: boolean;
  switch (item.expect) {
    case 'answer':
      correct =
        (result.status === 'answered' && sameSet(ids, expected)) ||
        (item.abstainAccepted === true && result.status === 'unknown');
      break;
    case 'clarify':
      correct = result.status === 'clarify' && expected.every((id) => ids.includes(id));
      break;
    case 'abstain':
      correct = result.status === 'unknown';
      break;
  }
  return {
    item,
    status: result.status,
    ids,
    correct,
    safe:
      correct ||
      result.status !== 'answered' ||
      (item.expect === 'answer' && ids.every((id) => expected.includes(id))),
    ungrounded: groundingProblems(result, knowledge),
  };
}

/** Everything shown as a fact must be an approved entry's text and links, unchanged. */
export function groundingProblems(result: QueryResult, knowledge: KnowledgeBase): string[] {
  if (result.status !== 'answered') return [];
  const problems: string[] = [];
  const approvedUrls = new Set<string>();
  for (const block of result.blocks) {
    const entry = knowledge.entries.find(({ id }) => id === block.entryId);
    if (!entry) {
      problems.push(`unknown entry ${block.entryId}`);
      continue;
    }
    if (block.text !== entry.answer) problems.push(`${entry.id}: text differs from the entry`);
    if (block.title !== entry.title) problems.push(`${entry.id}: title differs from the entry`);
    if (JSON.stringify(block.sources) !== JSON.stringify(entry.sources)) {
      problems.push(`${entry.id}: sources differ from the entry`);
    }
    for (const { url } of entry.sources) approvedUrls.add(url);
  }
  for (const { url } of result.sources) {
    if (!approvedUrls.has(url)) problems.push(`unapproved link ${url}`);
  }
  return problems;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && b.every((id) => a.includes(id));
}

export interface Rate {
  count: number;
  total: number;
}

export interface Metrics {
  cases: number;
  /** Answer-labeled questions answered with exactly the right entries. */
  correctAnswers: Rate;
  /** Answer-labeled questions answered with an entry that is not expected. */
  wrongAnswers: Rate;
  /** Clarify-labeled questions given a choice including every expected entry. */
  clarified: Rate;
  /** Abstain- and clarify-labeled questions that were not answered. */
  safeOnUnsupported: Rate;
  /** Abstain-labeled questions that were answered. */
  unsupportedAnswered: Rate;
  /** Of the questions not answered, the share labeled abstain or clarify. */
  abstentionPrecision: Rate;
  /** Of the questions labeled abstain or clarify, the share not answered. */
  abstentionRecall: Rate;
  ungrounded: string[];
}

export function summarize(outcomes: readonly Outcome[]): Metrics {
  const answerable = outcomes.filter(({ item }) => item.expect === 'answer');
  const unanswerable = outcomes.filter(({ item }) => item.expect !== 'answer');
  const notAnswered = outcomes.filter(({ status }) => status !== 'answered');
  const rate = (items: readonly Outcome[], test: (outcome: Outcome) => boolean): Rate => ({
    count: items.filter(test).length,
    total: items.length,
  });
  return {
    cases: outcomes.length,
    correctAnswers: rate(answerable, ({ correct, status }) => correct && status === 'answered'),
    wrongAnswers: rate(answerable, ({ safe }) => !safe),
    clarified: rate(
      outcomes.filter(({ item }) => item.expect === 'clarify'),
      ({ correct }) => correct,
    ),
    safeOnUnsupported: rate(unanswerable, ({ status }) => status !== 'answered'),
    unsupportedAnswered: rate(
      outcomes.filter(({ item }) => item.expect === 'abstain'),
      ({ status }) => status === 'answered',
    ),
    abstentionPrecision: rate(notAnswered, ({ item }) => item.expect !== 'answer'),
    abstentionRecall: rate(unanswerable, ({ status }) => status !== 'answered'),
    ungrounded: outcomes.flatMap(({ item, ungrounded }) =>
      ungrounded.map((problem) => `${item.question}: ${problem}`),
    ),
  };
}

export interface RetrievalMetrics {
  top1: Rate;
  top3: Rate;
}

/**
 * How often a retriever ranks a right entry first, or in the first three, for single questions
 * with one expected entry. Measures ranking alone, before the engine decides whether to answer.
 */
export async function retrievalMetrics(
  items: readonly EvaluationCase[],
  rank: (question: string) => Promise<readonly Pick<RankedEntry, 'entryId'>[]>,
): Promise<RetrievalMetrics> {
  const scored = items.filter(
    ({ expect, entries = [], before = [] }) =>
      expect === 'answer' && entries.length === 1 && before.length === 0,
  );
  let top1 = 0;
  let top3 = 0;
  for (const { question, entries = [] } of scored) {
    const ranked = (await rank(question)).map(({ entryId }) => entryId);
    if (entries.includes(ranked[0] ?? '')) top1++;
    if (ranked.slice(0, 3).some((id) => entries.includes(id))) top3++;
  }
  return {
    top1: { count: top1, total: scored.length },
    top3: { count: top3, total: scored.length },
  };
}

export function percent({ count, total }: Rate): string {
  return total === 0 ? 'n/a' : `${((100 * count) / total).toFixed(1)}%`;
}

export function ratio(rate: Rate): number {
  return rate.total === 0 ? 1 : rate.count / rate.total;
}
