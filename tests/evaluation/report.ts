// Renders evaluation results as the Markdown report in docs/evaluation-results.md.
import { requiredFor } from './gates.js';
import {
  percent,
  ratio,
  type Metrics,
  type Outcome,
  type Rate,
  type RetrievalMetrics,
} from './score.js';
import type { SetKind } from './sets.js';

export interface ModeResult {
  mode: 'lexical' | 'hybrid';
  outcomes: Outcome[];
  metrics: Metrics;
}

export interface SetResult {
  name: string;
  kind: SetKind;
  description: string;
  modes: ModeResult[];
  retrieval: { retriever: string; metrics: RetrievalMetrics }[];
}

export interface Environment {
  date: string;
  node: string;
  platform: string;
  model: string;
}

const GATE_LABELS = {
  correctAnswers: 'Correct answers',
  safeOnUnsupported: 'Not answered, unsupported or ambiguous',
};

function gateTable(set: SetResult): string {
  const rows = set.modes.flatMap(({ mode, metrics }) => {
    const required = requiredFor(set, mode);
    if (!required) return [];
    const kind = set.kind === 'held-out' ? 'beta target' : 'regression floor';
    return (Object.keys(required) as (keyof typeof required)[]).map((key) => {
      const met = ratio(metrics[key]) + 1e-9 >= required[key];
      const share = `${(100 * required[key]).toFixed(1)}%`;
      return `| ${mode} | ${GATE_LABELS[key]} | ${kind} ${share} | ${percent(metrics[key])} | ${met ? 'met' : '**not met**'} |`;
    });
  });
  if (rows.length === 0) return '';
  return ['| Mode | Gate | Required | Result | Status |', '|---|---|---|---|---|', ...rows].join(
    '\n',
  );
}

const cell = (rate: Rate) => `${percent(rate)} (${String(rate.count)}/${String(rate.total)})`;

function metricsTable(set: SetResult): string {
  const rows: [string, (metrics: Metrics) => string][] = [
    ['Correct answers, answerable questions', (m) => cell(m.correctAnswers)],
    ['Wrong answers, answerable questions', (m) => cell(m.wrongAnswers)],
    ['Choice offered, ambiguous questions', (m) => cell(m.clarified)],
    ['Not answered, unsupported or ambiguous questions', (m) => cell(m.safeOnUnsupported)],
    ['Answered, unsupported questions', (m) => cell(m.unsupportedAnswered)],
    ['Abstention precision', (m) => cell(m.abstentionPrecision)],
    ['Abstention recall', (m) => cell(m.abstentionRecall)],
    ['Text or links not from an approved entry', (m) => String(m.ungrounded.length)],
  ];
  const header = `| Metric | ${set.modes.map(({ mode }) => mode).join(' | ')} |`;
  const divider = `|---|${set.modes.map(() => '---').join('|')}|`;
  const body = rows.map(
    ([label, value]) =>
      `| ${label} | ${set.modes.map(({ metrics }) => value(metrics)).join(' | ')} |`,
  );
  return [header, divider, ...body].join('\n');
}

function retrievalTable(set: SetResult): string {
  return [
    '| Retriever | Top 1 | Top 3 |',
    '|---|---|---|',
    ...set.retrieval.map(
      ({ retriever, metrics }) =>
        `| ${retriever} | ${cell(metrics.top1)} | ${cell(metrics.top3)} |`,
    ),
  ].join('\n');
}

function groupTable(set: SetResult): string {
  const groups = [...new Set(set.modes[0]?.outcomes.map(({ item }) => item.group) ?? [])];
  const header = `| Group | Questions | ${set.modes.map(({ mode }) => `${mode} correct`).join(' | ')} |`;
  const divider = `|---|---|${set.modes.map(() => '---').join('|')}|`;
  const body = groups.map((group) => {
    const columns = set.modes.map(({ outcomes }) => {
      const inGroup = outcomes.filter(({ item }) => item.group === group);
      return String(inGroup.filter(({ correct }) => correct).length);
    });
    const total = set.modes[0]?.outcomes.filter(({ item }) => item.group === group).length ?? 0;
    return `| ${group} | ${String(total)} | ${columns.join(' | ')} |`;
  });
  return [header, divider, ...body].join('\n');
}

function describeOutcome({ item, status, ids }: Outcome): string {
  const context = item.before?.length ? ` (after "${item.before.join('", "')}")` : '';
  const expected =
    item.expect === 'abstain' ? 'abstain' : `${item.expect} ${(item.entries ?? []).join(', ')}`;
  const got = ids.length ? `${status} ${ids.join(', ')}` : status;
  return `| ${item.group} | ${item.question.replaceAll('|', '\\|')}${context} | ${expected} | ${got} |`;
}

function failureTable(mode: ModeResult): string {
  const failures = mode.outcomes.filter(({ correct }) => !correct);
  if (failures.length === 0) return 'None.';
  const unsafe = failures.filter(({ safe }) => !safe);
  const sorted = [...unsafe, ...failures.filter(({ safe }) => safe)];
  return [
    `${String(failures.length)} of ${String(mode.outcomes.length)} questions. ${unsafe.length === 0 ? 'None' : `${String(unsafe.length)}, listed first,`} gave an answer the label does not allow.`,
    '',
    '| Group | Question | Expected | Result |',
    '|---|---|---|---|',
    ...sorted.map(describeOutcome),
  ].join('\n');
}

export function renderReport(sets: readonly SetResult[], environment: Environment): string {
  const sections = sets.map((set) =>
    [
      `## ${set.name}`,
      set.description,
      '',
      metricsTable(set),
      '',
      ...(gateTable(set) ? ['### Gates', gateTable(set), ''] : []),
      '### Ranking',
      'Whether a retriever ranks a right entry first, or among the first three, for single questions with one right entry. This is before the engine decides whether to answer.',
      '',
      retrievalTable(set),
      '',
      '### By group',
      groupTable(set),
      '',
      ...set.modes.flatMap((mode) => [`### Failures, ${mode.mode}`, failureTable(mode), '']),
    ].join('\n'),
  );
  return [
    '<!-- Generated by `npm run evaluate`. Do not edit by hand. -->',
    '# Retrieval evaluation results',
    '',
    `Generated on ${environment.date} with Node ${environment.node} on ${environment.platform}, using ${environment.model}. The results are deterministic: the same code, data and model give the same numbers on any machine. [Evaluation](evaluation.md) explains the question sets, labels and scoring.`,
    '',
    ...(sets.some(({ kind }) => kind === 'held-out')
      ? []
      : [
          '**No independent held-out set exists yet**, so the beta gates have not been measured for the current engine. [Evaluation](evaluation.md#held-out-sets) describes how one is added.',
          '',
        ]),
    ...sections,
  ].join('\n');
}
