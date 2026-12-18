// Compares embedding models with the current engine, for ADR 0010. Runs only through
// `npm run compare:models`, which downloads each model at a pinned revision from huggingface.co
// into node_modules/.cache/portfolio-assistant-experiments. Nothing here is used at runtime.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web';
import { expect, test } from 'vitest';
import {
  createAssistantEngine,
  validateKnowledgeBase,
  type RetrievalCandidate,
} from '../../src/core/index.js';
import { run, summarize, type Metrics } from '../evaluation/score.js';
import { questionSets } from '../evaluation/sets.js';

interface Candidate {
  repo: string;
  revision: string;
  pooling: 'mean' | 'cls';
  /** Text the model card says to put before queries, and before passages. */
  query?: string;
  passage?: string;
}

const RETRIEVAL_INSTRUCTION = 'Represent this sentence for searching relevant passages: ';
const CANDIDATES: Candidate[] = [
  {
    repo: 'Xenova/all-MiniLM-L6-v2',
    revision: '751bff37182d3f1213fa05d7196b954e230abad9',
    pooling: 'mean',
  },
  {
    repo: 'Xenova/multi-qa-MiniLM-L6-cos-v1',
    revision: '3c96c1df3fec9a98a5de76e80877c8bec18498f6',
    pooling: 'mean',
  },
  {
    repo: 'Xenova/paraphrase-MiniLM-L3-v2',
    revision: '4b544e74dfc3256b2b56849ea5d7064fee1ac846',
    pooling: 'mean',
  },
  {
    repo: 'Snowflake/snowflake-arctic-embed-xs',
    revision: 'd8c86521100d3556476a063fc2342036d45c106f',
    pooling: 'cls',
    query: RETRIEVAL_INSTRUCTION,
  },
  {
    repo: 'Xenova/all-MiniLM-L12-v2',
    revision: 'beeb2e4b69e95f188a15cc2e90d09fd035dac229',
    pooling: 'mean',
  },
  {
    repo: 'Xenova/bge-small-en-v1.5',
    revision: 'ea104dacec62c0de699686887e3f920caeb4f3e3',
    pooling: 'cls',
    query: RETRIEVAL_INSTRUCTION,
  },
  {
    repo: 'Xenova/gte-small',
    revision: '5927d1727bb12db490052a1b33265ad78058de08',
    pooling: 'mean',
  },
  {
    repo: 'Xenova/e5-small-v2',
    revision: '02af79985278377e65c724a76275707cb0333c70',
    pooling: 'mean',
    query: 'query: ',
    passage: 'passage: ',
  },
  {
    repo: 'Snowflake/snowflake-arctic-embed-s',
    revision: 'e596f507467533e48a2e17c007f0e1dacc837b33',
    pooling: 'cls',
    query: RETRIEVAL_INSTRUCTION,
  },
];
const SIMILARITIES = [0.3, 0.4, 0.5, 0.55, 0.6, 0.7, 0.8];
const MARGINS = [0.03, 0.05, 0.07, 0.08, 0.1, 0.12, 0.15];

const cacheDir = join('node_modules', '.cache', 'portfolio-assistant-experiments');

async function download(candidate: Candidate, path: string): Promise<Uint8Array> {
  const local = join(cacheDir, candidate.repo, candidate.revision, path);
  if (!existsSync(local)) {
    const url = `https://huggingface.co/${candidate.repo}/resolve/${candidate.revision}/${path}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${String(response.status)}`);
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, new Uint8Array(await response.arrayBuffer()));
  }
  return new Uint8Array(readFileSync(local));
}

type Embed = (text: string) => Promise<Float32Array>;

async function load(candidate: Candidate) {
  const weights = await download(candidate, 'onnx/model_quantized.onnx');
  const json = async (path: string) =>
    JSON.parse(new TextDecoder().decode(await download(candidate, path))) as object;
  const tokenizer = new (
    Tokenizer as unknown as new (
      tokenizer: object,
      config: object,
    ) => { encode: (text: string) => { ids: number[] } }
  )(await json('tokenizer.json'), await json('tokenizer_config.json'));
  const session = await ort.InferenceSession.create(weights, { executionProviders: ['wasm'] });
  const output = session.outputNames[0] ?? '';
  const embed: Embed = async (text) => {
    let ids = tokenizer.encode(text.normalize('NFKC').replace(/\s+/g, ' ').trim()).ids;
    if (ids.length > 256) ids = [...ids.slice(0, 255), ids[ids.length - 1] ?? 0];
    const length = ids.length;
    const tensor = (values: BigInt64Array) => new ort.Tensor('int64', values, [1, length]);
    const feeds: Record<string, ort.Tensor> = {
      input_ids: tensor(BigInt64Array.from(ids, (id) => BigInt(id))),
      attention_mask: tensor(new BigInt64Array(length).fill(1n)),
    };
    if (session.inputNames.includes('token_type_ids')) {
      feeds.token_type_ids = tensor(new BigInt64Array(length));
    }
    const hidden = (await session.run(feeds))[output]?.data;
    if (!(hidden instanceof Float32Array)) throw new Error('Unexpected model output');
    const dimensions = hidden.length / length;
    const sums = new Float64Array(dimensions);
    const rows = candidate.pooling === 'cls' ? 1 : length;
    for (let row = 0; row < rows; row++) {
      for (let d = 0; d < dimensions; d++) {
        sums[d] = (sums[d] ?? 0) + (hidden[row * dimensions + d] ?? 0);
      }
    }
    const norm = Math.hypot(...sums);
    return Float32Array.from(sums, (value) => value / norm);
  };
  return {
    embed,
    megabytes: weights.length / 1e6,
    sha256: createHash('sha256').update(weights).digest('hex'),
    release: () => session.release(),
  };
}

function dot(a: Float32Array, b: Float32Array): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += (a[i] ?? 0) * (b[i] ?? 0);
  return total;
}

interface Totals {
  correct: number;
  answerable: number;
  wrong: number;
  unsupported: number;
  safe: number;
  unanswerable: number;
}

function add(totals: Totals, metrics: Metrics): void {
  totals.correct += metrics.correctAnswers.count;
  totals.answerable += metrics.correctAnswers.total;
  totals.wrong += metrics.wrongAnswers.count;
  totals.unsupported += metrics.unsupportedAnswered.count;
  totals.safe += metrics.safeOnUnsupported.count;
  totals.unanswerable += metrics.safeOnUnsupported.total;
}

test.runIf(process.env.COMPARE_MODELS === '1')(
  'compares embedding models on every question set',
  async () => {
    ort.env.wasm.wasmBinary = readFileSync(
      'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
    );
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = 'error';
    const sets = questionSets().map((set) => {
      const validation = validateKnowledgeBase(set.knowledge);
      if (!validation.ok) throw new Error(`${set.id} is invalid`);
      return { ...set, knowledgeBase: validation.knowledgeBase };
    });

    const rows: string[] = [];
    for (const candidate of CANDIDATES) {
      const model = await load(candidate);
      const latencies: number[] = [];
      const retrievers = new Map<string, (text: string) => Promise<RetrievalCandidate[]>>();
      for (const set of sets) {
        // One vector per title, answer and alias, as the compiler makes them.
        const vectors: { entryId: string; vector: Float32Array }[] = [];
        for (const entry of set.knowledgeBase.entries) {
          for (const text of new Set([entry.title, entry.answer])) {
            const vector = await model.embed((candidate.passage ?? '') + text);
            vectors.push({ entryId: entry.id, vector });
          }
          for (const alias of entry.aliases) {
            const vector = await model.embed((candidate.query ?? '') + alias);
            vectors.push({ entryId: entry.id, vector });
          }
        }
        const memo = new Map<string, RetrievalCandidate[]>();
        retrievers.set(set.id, async (text) => {
          const known = memo.get(text);
          if (known) return known;
          const start = performance.now();
          const query = await model.embed((candidate.query ?? '') + text);
          latencies.push(performance.now() - start);
          const best = new Map<string, number>();
          for (const { entryId, vector } of vectors) {
            best.set(entryId, Math.max(best.get(entryId) ?? -1, dot(query, vector)));
          }
          const ranked = [...best]
            .map(([entryId, score]) => ({ entryId, score }))
            .sort((a, b) => b.score - a.score);
          memo.set(text, ranked);
          return ranked;
        });
      }

      const results: (Totals & { similarity: number; margin: number })[] = [];
      for (const similarity of SIMILARITIES) {
        for (const margin of MARGINS) {
          const totals = { correct: 0, answerable: 0, wrong: 0, unsupported: 0, safe: 0 };
          const sum = { ...totals, unanswerable: 0 };
          for (const set of sets) {
            const retrieve = retrievers.get(set.id);
            if (!retrieve) throw new Error(set.id);
            const engine = createAssistantEngine(set.knowledge, {
              semantic: { status: { state: 'ready' }, retrieve },
              minSimilarity: similarity,
              similarityMargin: margin,
              semanticWaitMs: 60_000,
            });
            const outcomes = [];
            for (const item of set.cases) {
              outcomes.push(await run(engine, item, set.knowledgeBase));
            }
            add(sum, summarize(outcomes));
          }
          results.push({ ...sum, similarity, margin });
        }
      }
      const defaults = results.find(
        ({ similarity, margin }) => similarity === 0.55 && margin === 0.1,
      );
      // Tuned on these very questions, so the best setting is an optimistic ceiling.
      const [ceiling] = results
        .filter(({ unsupported, wrong }) => unsupported === 0 && wrong <= (defaults?.wrong ?? 0))
        .sort((a, b) => b.correct - a.correct || b.margin - a.margin);
      latencies.sort((a, b) => a - b);
      const median = latencies[Math.floor(latencies.length / 2)] ?? NaN;
      const describe = (r: (typeof results)[number] | undefined) =>
        r
          ? `${String(r.correct)}/${String(r.answerable)}, ${String(r.wrong)} wrong, ${String(r.unsupported)} unsupported`
          : 'none';
      rows.push(
        `| ${candidate.repo} | ${model.megabytes.toFixed(1)} MB | ${median.toFixed(1)} ms | ${describe(defaults)} | ${describe(ceiling)}${ceiling ? ` (${String(ceiling.similarity)} / ${String(ceiling.margin)})` : ''} | \`${model.sha256.slice(0, 12)}\` |`,
      );
      await model.release();
    }
    console.log(
      [
        '| Model | Weights (q8) | Query embedding, p50 | Default thresholds (0.55 / 0.1) | Best without unsupported answers (similarity / margin) | Weights SHA-256 |',
        '|---|---|---|---|---|---|',
        ...rows,
      ].join('\n'),
    );
    expect(rows).toHaveLength(CANDIDATES.length);
  },
  3_600_000,
);
