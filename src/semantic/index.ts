import { MAX_QUESTION_LENGTH } from '../core/engine.js';
import type { Retriever } from '../core/retrieval/types.js';
import { WORKER_FILE } from './model.js';
import type { SemanticFailure, WorkerRequest, WorkerResponse } from './protocol.js';
import type { SemanticMatch } from './vectors.js';

export type { SemanticFailure } from './protocol.js';
export type { SemanticMatch } from './vectors.js';

export interface SemanticRetrieverOptions {
  /** Folder written by `portfolio-assistant compile --semantic`, containing `manifest.json`. */
  knowledgeUrl: string | URL;
  /** Folder written by `portfolio-assistant prepare-model`. */
  modelUrl: string | URL;
  /** If given, the stored vectors must come from knowledge with this content hash. */
  contentHash?: string;
  /** Most entries to return per query. Default: 10. */
  maxResults?: number;
  /** Time allowed for downloading and starting the model. Default: 120000 ms. */
  loadTimeoutMs?: number;
  /** Time allowed for one query once loaded. Default: 10000 ms. */
  queryTimeoutMs?: number;
  /** Called whenever `status` changes. */
  onStatus?: (status: SemanticStatus) => void;
  /** Creates the worker from its URL. Override to apply your own worker policy. */
  createWorker?: (url: URL) => Worker;
}

export type SemanticStatus =
  | { state: 'idle' }
  | { state: 'loading'; loadedBytes: number; totalBytes: number | undefined }
  | { state: 'ready' }
  | { state: 'unavailable'; reason: SemanticFailure }
  | { state: 'disposed' };

/** Why a query did not return semantic results. */
export type SemanticQueryFailure = SemanticFailure | 'superseded' | 'disposed' | 'query-failed';

export class SemanticSearchError extends Error {
  override readonly name = 'SemanticSearchError';

  constructor(
    readonly reason: SemanticQueryFailure,
    message: string,
  ) {
    super(message);
  }
}

export interface SemanticRetriever extends Retriever<SemanticMatch> {
  readonly status: SemanticStatus;
  /** Starts loading without waiting for a query. Resolves when ready; rejects if unavailable. */
  load: () => Promise<void>;
  /** Stops the worker and rejects pending queries. The retriever cannot be used again. */
  dispose: () => void;
  /** Calls `listener` whenever `status` changes, until the returned function is called. */
  subscribe: (listener: (status: SemanticStatus) => void) => () => void;
}

interface PendingQuery {
  text: string;
  resolve: (matches: SemanticMatch[]) => void;
  reject: (error: SemanticSearchError) => void;
}

/**
 * Creates a semantic retriever that runs in a Web Worker. Nothing is downloaded until `load` or
 * the first query. While loading, and if loading fails, queries reject: use lexical results then.
 */
export function createSemanticRetriever(options: SemanticRetrieverOptions): SemanticRetriever {
  const {
    maxResults = 10,
    loadTimeoutMs = 120_000,
    queryTimeoutMs = 10_000,
    createWorker = (url: URL) => new Worker(url, { type: 'module' }),
  } = options;
  const base = typeof document === 'undefined' ? undefined : document.baseURI;
  const knowledgeUrl = new URL(options.knowledgeUrl, base).href;
  const modelUrl = new URL(options.modelUrl, base);

  let status: SemanticStatus = { state: 'idle' };
  let worker: Worker | undefined;
  let loading: Promise<void> | undefined;
  let active: (PendingQuery & { id: number; timer: ReturnType<typeof setTimeout> }) | undefined;
  let queued: PendingQuery | undefined;
  let nextId = 1;
  const listeners = new Set<(status: SemanticStatus) => void>();

  function setStatus(next: SemanticStatus): void {
    status = next;
    options.onStatus?.(next);
    for (const listener of [...listeners]) listener(next);
  }

  /** Stops everything. Pending queries are rejected with the given reason. */
  function shutDown(next: SemanticStatus, reason: SemanticQueryFailure, message: string): void {
    worker?.terminate();
    worker = undefined;
    if (active) {
      clearTimeout(active.timer);
      active.reject(new SemanticSearchError(reason, message));
      active = undefined;
    }
    queued?.reject(new SemanticSearchError(reason, message));
    queued = undefined;
    setStatus(next);
  }

  function fail(reason: SemanticFailure, message: string): SemanticSearchError {
    if (status.state !== 'disposed') shutDown({ state: 'unavailable', reason }, reason, message);
    return new SemanticSearchError(reason, message);
  }

  function post(message: WorkerRequest): void {
    worker?.postMessage(message);
  }

  function load(): Promise<void> {
    loading ??= new Promise<void>((resolve, reject) => {
      if (status.state === 'disposed') {
        reject(new SemanticSearchError('disposed', 'The retriever was disposed.'));
        return;
      }
      if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
        reject(fail('unsupported', 'This browser does not support Web Workers or WebAssembly.'));
        return;
      }
      const workerUrl = new URL(
        WORKER_FILE,
        modelUrl.href.endsWith('/') ? modelUrl : `${modelUrl.href}/`,
      );
      if (typeof location !== 'undefined' && workerUrl.origin !== location.origin) {
        reject(fail('cross-origin', 'Semantic search files must be on the same site.'));
        return;
      }
      try {
        worker = createWorker(workerUrl);
      } catch (error) {
        reject(fail('worker-error', messageOf(error)));
        return;
      }

      const timer = setTimeout(() => {
        reject(fail('timeout', 'Semantic search took too long to load.'));
      }, loadTimeoutMs);
      worker.addEventListener('error', (event) => {
        event.preventDefault();
        clearTimeout(timer);
        reject(fail('worker-error', 'The semantic search worker failed.'));
      });
      worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
        const message = event.data;
        switch (message.type) {
          case 'progress':
            if (status.state === 'idle' || status.state === 'loading') {
              const { loadedBytes, totalBytes } = message;
              setStatus({ state: 'loading', loadedBytes, totalBytes });
            }
            break;
          case 'ready':
            clearTimeout(timer);
            setStatus({ state: 'ready' });
            resolve();
            startNext();
            break;
          case 'failed':
            clearTimeout(timer);
            reject(fail(message.reason, message.message));
            break;
          case 'result':
          case 'query-failed':
            finish(message);
        }
      });
      setStatus({ state: 'loading', loadedBytes: 0, totalBytes: undefined });
      post({
        type: 'load',
        knowledgeUrl,
        modelUrl: modelUrl.href,
        contentHash: options.contentHash,
      });
    });
    return loading;
  }

  function startNext(): void {
    if (active || !queued || status.state !== 'ready') return;
    const query = queued;
    queued = undefined;
    const id = nextId++;
    const timer = setTimeout(() => {
      fail('timeout', 'A semantic search query took too long.');
    }, queryTimeoutMs);
    active = { ...query, id, timer };
    post({ type: 'query', id, text: query.text, limit: maxResults });
  }

  function finish(message: Extract<WorkerResponse, { type: 'result' | 'query-failed' }>): void {
    // A result for a query that already timed out or was rejected is ignored.
    if (active?.id !== message.id) return;
    const query = active;
    active = undefined;
    clearTimeout(query.timer);
    if (message.type === 'result') query.resolve(message.matches);
    else query.reject(new SemanticSearchError('query-failed', message.message));
    startNext();
  }

  return {
    get status() {
      return status;
    },
    load,
    async retrieve(query) {
      if (status.state === 'disposed') {
        throw new SemanticSearchError('disposed', 'The retriever was disposed.');
      }
      if (!query.trim() || query.length > MAX_QUESTION_LENGTH) return [];
      await load();
      return new Promise<SemanticMatch[]>((resolve, reject) => {
        // Only the newest waiting query is kept: older ones are no longer wanted.
        queued?.reject(new SemanticSearchError('superseded', 'A newer query replaced this one.'));
        queued = { text: query, resolve, reject };
        startNext();
      });
    },
    dispose() {
      if (status.state !== 'disposed') {
        shutDown({ state: 'disposed' }, 'disposed', 'The retriever was disposed.');
      }
      listeners.clear();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
