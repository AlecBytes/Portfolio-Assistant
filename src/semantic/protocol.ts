import type { SemanticMatch } from './vectors.js';

/**
 * Why semantic search is unavailable.
 * - `unsupported`: the browser lacks Web Workers, WebAssembly or SIMD.
 * - `missing-asset`: a file could not be downloaded.
 * - `invalid-asset`: a file has the wrong size or content.
 * - `index-mismatch`: the stored vectors were made from other content or another model.
 * - `cross-origin`: a configured URL is on another site, which is never allowed.
 * - `worker-error`: the worker could not start or stopped unexpectedly.
 * - `runtime-error`: the model could not run.
 * - `timeout`: loading or a query took too long.
 */
export type SemanticFailure =
  | 'unsupported'
  | 'missing-asset'
  | 'invalid-asset'
  | 'index-mismatch'
  | 'cross-origin'
  | 'worker-error'
  | 'runtime-error'
  | 'timeout';

export type WorkerRequest =
  | {
      type: 'load';
      knowledgeUrl: string;
      modelUrl: string;
      contentHash: string | undefined;
    }
  | { type: 'query'; id: number; text: string; limit: number };

export type WorkerResponse =
  | { type: 'progress'; loadedBytes: number; totalBytes: number }
  | { type: 'ready' }
  | { type: 'failed'; reason: SemanticFailure; message: string }
  | { type: 'result'; id: number; matches: SemanticMatch[] }
  | { type: 'query-failed'; id: number; message: string };
