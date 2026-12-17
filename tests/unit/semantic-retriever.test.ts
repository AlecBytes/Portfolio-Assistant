import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_QUESTION_LENGTH } from '../../src/core/index.js';
import {
  createSemanticRetriever,
  SemanticSearchError,
  type SemanticRetrieverOptions,
  type SemanticStatus,
} from '../../src/semantic/index.js';
import type { WorkerRequest, WorkerResponse } from '../../src/semantic/protocol.js';

/** Stands in for the worker: records requests and lets a test send responses. */
class FakeWorker extends EventTarget {
  readonly requests: WorkerRequest[] = [];
  terminated = false;

  constructor(readonly url: URL) {
    super();
  }

  postMessage(request: WorkerRequest): void {
    this.requests.push(request);
  }

  terminate(): void {
    this.terminated = true;
  }

  respond(response: WorkerResponse): void {
    this.dispatchEvent(new MessageEvent('message', { data: response }));
  }

  fail(): void {
    this.dispatchEvent(new Event('error', { cancelable: true }));
  }

  get queries() {
    return this.requests.filter(
      (request): request is Extract<WorkerRequest, { type: 'query' }> => request.type === 'query',
    );
  }
}

let workers: FakeWorker[];
let statuses: SemanticStatus['state'][];

function create(options: Partial<SemanticRetrieverOptions> = {}) {
  return createSemanticRetriever({
    knowledgeUrl: 'https://portfolio.example/assistant/',
    modelUrl: 'https://portfolio.example/assistant/model',
    onStatus: (status) => statuses.push(status.state),
    createWorker: (url) => {
      const worker = new FakeWorker(url);
      workers.push(worker);
      return worker as unknown as Worker;
    },
    ...options,
  });
}

function worker(): FakeWorker {
  const [only] = workers;
  if (!only || workers.length !== 1)
    throw new Error(`Expected one worker, got ${String(workers.length)}`);
  return only;
}

async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  workers = [];
  statuses = [];
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('loading', () => {
  test('waits for the first query, then starts one worker from the model folder', async () => {
    const retriever = create({ contentHash: 'abc' });
    expect(workers).toEqual([]);
    expect(retriever.status).toEqual({ state: 'idle' });

    const result = retriever.retrieve('Who employs Morgan?');
    await settle();
    expect(worker().url.href).toBe('https://portfolio.example/assistant/model/semantic-worker.js');
    expect(worker().requests).toEqual([
      {
        type: 'load',
        knowledgeUrl: 'https://portfolio.example/assistant/',
        modelUrl: 'https://portfolio.example/assistant/model',
        contentHash: 'abc',
      },
    ]);

    worker().respond({ type: 'progress', loadedBytes: 5, totalBytes: 10 });
    expect(retriever.status).toEqual({ state: 'loading', loadedBytes: 5, totalBytes: 10 });
    worker().respond({ type: 'ready' });
    await settle();
    const [query] = worker().queries;
    expect(query).toMatchObject({ text: 'Who employs Morgan?', limit: 10 });
    worker().respond({
      type: 'result',
      id: query?.id ?? 0,
      matches: [{ entryId: 'a', score: 0.5 }],
    });
    await expect(result).resolves.toEqual([{ entryId: 'a', score: 0.5 }]);
    expect(statuses).toEqual(['loading', 'loading', 'ready']);
  });

  test('tells subscribers about status changes until they unsubscribe', async () => {
    const retriever = create();
    const seen: string[] = [];
    const unsubscribe = retriever.subscribe((status) => seen.push(status.state));
    void retriever.load();
    worker().respond({ type: 'ready' });
    await settle();
    unsubscribe();
    retriever.dispose();
    expect(seen).toEqual(['loading', 'ready']);
    expect(statuses).toEqual(['loading', 'ready', 'disposed']);
  });

  test('ignores empty and overlong questions without loading', async () => {
    const retriever = create();
    await expect(retriever.retrieve('  ')).resolves.toEqual([]);
    await expect(retriever.retrieve('a'.repeat(MAX_QUESTION_LENGTH + 1))).resolves.toEqual([]);
    expect(workers).toEqual([]);
  });

  test.each([
    [
      'the worker reports a failure',
      (w: FakeWorker) => {
        w.respond({ type: 'failed', reason: 'missing-asset', message: 'gone' });
      },
      'missing-asset',
    ],
    [
      'the worker script fails',
      (w: FakeWorker) => {
        w.fail();
      },
      'worker-error',
    ],
  ] as const)('becomes unavailable when %s', async (_, breakIt, reason) => {
    const retriever = create();
    const loading = retriever.load();
    breakIt(worker());
    await expect(loading).rejects.toMatchObject({ reason });
    expect(retriever.status).toEqual({ state: 'unavailable', reason });
    expect(worker().terminated).toBe(true);
    // Later queries fail at once instead of trying again.
    await expect(retriever.retrieve('anything')).rejects.toMatchObject({ reason });
    expect(workers).toHaveLength(1);
  });

  test('gives up when loading takes too long', async () => {
    const retriever = create({ loadTimeoutMs: 1000 });
    const loading = retriever.load();
    const assertion = expect(loading).rejects.toMatchObject({ reason: 'timeout' });
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
    expect(retriever.status).toEqual({ state: 'unavailable', reason: 'timeout' });
  });

  test('reports missing browser support', async () => {
    vi.stubGlobal('Worker', undefined);
    const retriever = create();
    await expect(retriever.load()).rejects.toMatchObject({ reason: 'unsupported' });
    expect(workers).toEqual([]);
  });

  test('reports a worker that cannot be created', async () => {
    const retriever = create({
      createWorker: () => {
        throw new Error('Blocked by policy');
      },
    });
    await expect(retriever.load()).rejects.toMatchObject({ reason: 'worker-error' });
  });

  test('refuses a model folder on another site', async () => {
    vi.stubGlobal('location', new URL('https://portfolio.example/'));
    const retriever = create({ modelUrl: 'https://cdn.example/model/' });
    await expect(retriever.load()).rejects.toMatchObject({ reason: 'cross-origin' });
    expect(workers).toEqual([]);
  });
});

describe('queries', () => {
  async function ready(options: Partial<SemanticRetrieverOptions> = {}) {
    const retriever = create(options);
    const loading = retriever.load();
    worker().respond({ type: 'ready' });
    await loading;
    return retriever;
  }

  test('run one at a time, and only the newest waiting query is kept', async () => {
    const retriever = await ready();
    const first = retriever.retrieve('first');
    const second = retriever.retrieve('second');
    const secondRejected = expect(second).rejects.toMatchObject({ reason: 'superseded' });
    const third = retriever.retrieve('third');
    await settle();
    await secondRejected;
    expect(worker().queries.map(({ text }) => text)).toEqual(['first']);

    const [firstQuery] = worker().queries;
    worker().respond({ type: 'result', id: firstQuery?.id ?? 0, matches: [] });
    await expect(first).resolves.toEqual([]);
    await settle();
    const thirdQuery = worker().queries[1];
    expect(thirdQuery?.text).toBe('third');
    worker().respond({ type: 'query-failed', id: thirdQuery?.id ?? 0, message: 'broken' });
    await expect(third).rejects.toMatchObject({ reason: 'query-failed' });
  });

  test('ignore results for other queries', async () => {
    const retriever = await ready();
    const pending = retriever.retrieve('question');
    await settle();
    worker().respond({ type: 'result', id: 999, matches: [{ entryId: 'stale', score: 1 }] });
    const [query] = worker().queries;
    worker().respond({ type: 'result', id: query?.id ?? 0, matches: [] });
    await expect(pending).resolves.toEqual([]);
  });

  test('that take too long make semantic search unavailable', async () => {
    const retriever = await ready({ queryTimeoutMs: 500 });
    const pending = retriever.retrieve('slow');
    const assertion = expect(pending).rejects.toMatchObject({ reason: 'timeout' });
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    expect(retriever.status).toEqual({ state: 'unavailable', reason: 'timeout' });
    expect(worker().terminated).toBe(true);
  });

  test('are rejected when the retriever is disposed', async () => {
    const retriever = await ready();
    const pending = retriever.retrieve('question');
    await settle();
    retriever.dispose();
    await expect(pending).rejects.toBeInstanceOf(SemanticSearchError);
    await expect(pending).rejects.toMatchObject({ reason: 'disposed' });
    expect(retriever.status).toEqual({ state: 'disposed' });
    expect(worker().terminated).toBe(true);
    await expect(retriever.retrieve('again')).rejects.toMatchObject({ reason: 'disposed' });
  });
});
