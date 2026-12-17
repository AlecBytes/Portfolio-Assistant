// Runs semantic search off the main thread. Every file is fetched here from the page's own origin
// and checked before use; ONNX Runtime receives its WebAssembly binary as bytes and fetches nothing.
import * as ort from 'onnxruntime-web/wasm';
import { createEmbedder, type Embedder } from '../semantic/embedder.js';
import {
  MODEL_FILES,
  SEMANTIC_ARTIFACT,
  semanticMetadata,
  VECTOR_INDEX_FILE,
  VECTORS_FILE,
  type PinnedFile,
} from '../semantic/model.js';
import type { SemanticFailure, WorkerRequest, WorkerResponse } from '../semantic/protocol.js';
import {
  decodeVectors,
  rankEntries,
  VectorIndexError,
  type VectorIndex,
} from '../semantic/vectors.js';

declare const self: DedicatedWorkerGlobalScope;

class LoadError extends Error {
  constructor(
    readonly reason: SemanticFailure,
    message: string,
  ) {
    super(message);
  }
}

interface Search {
  embedder: Embedder;
  index: VectorIndex;
  vectors: Float32Array;
}

let search: Promise<Search> | undefined;

function send(message: WorkerResponse): void {
  self.postMessage(message);
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === 'load') {
    search ??= load(request);
    search.then(
      () => {
        send({ type: 'ready' });
      },
      (error: unknown) => {
        const reason = error instanceof LoadError ? error.reason : 'runtime-error';
        send({ type: 'failed', reason, message: messageOf(error) });
      },
    );
    return;
  }
  const { id, text, limit } = request;
  if (!search) {
    send({ type: 'query-failed', id, message: 'Semantic search is not loaded.' });
    return;
  }
  search
    .then(async ({ embedder, index, vectors }) => {
      const matches = rankEntries(index, vectors, await embedder.embed(text), limit);
      send({ type: 'result', id, matches });
    })
    .catch((error: unknown) => {
      send({ type: 'query-failed', id, message: messageOf(error) });
    });
});

async function load({
  knowledgeUrl,
  modelUrl,
  contentHash,
}: Extract<WorkerRequest, { type: 'load' }>): Promise<Search> {
  if (typeof WebAssembly === 'undefined') {
    throw new LoadError('unsupported', 'This browser does not support WebAssembly.');
  }
  const knowledgeBase = sameOriginFolder(knowledgeUrl);
  const modelBase = sameOriginFolder(modelUrl);

  const manifest = await fetchJson(new URL('manifest.json', knowledgeBase));
  const artifact = checkManifest(manifest, contentHash);
  const indexFile = artifact.files.find(
    ({ path }) => path === `${SEMANTIC_ARTIFACT}/${VECTOR_INDEX_FILE}`,
  );
  const vectorFile = artifact.files.find(
    ({ path }) => path === `${SEMANTIC_ARTIFACT}/${VECTORS_FILE}`,
  );
  if (!indexFile || !vectorFile) throw new LoadError('index-mismatch', 'Vector files are missing.');

  const pinned = Object.values(MODEL_FILES);
  const totalBytes = sum([...pinned, indexFile, vectorFile].map(({ bytes }) => bytes));
  const progress = new Progress(totalBytes);
  const download = (file: { name: string; bytes: number; sha256: string }, base: URL) =>
    fetchVerified(new URL(file.name, base), file, progress);

  const [model, runtime, tokenizer, tokenizerConfig, indexBytes, vectorBytes] = await Promise.all([
    download(MODEL_FILES.model, modelBase),
    download(MODEL_FILES.runtime, modelBase),
    download(MODEL_FILES.tokenizer, modelBase),
    download(MODEL_FILES.tokenizerConfig, modelBase),
    download({ ...indexFile, name: indexFile.path }, knowledgeBase),
    download({ ...vectorFile, name: vectorFile.path }, knowledgeBase),
  ]);

  let index: VectorIndex;
  let vectors: Float32Array;
  try {
    index = parseJson(indexBytes) as VectorIndex;
    vectors = decodeVectors(index, copyBuffer(vectorBytes));
  } catch (error) {
    if (error instanceof VectorIndexError || error instanceof LoadError) {
      throw new LoadError('index-mismatch', error.message);
    }
    throw error;
  }

  try {
    const embedder = await createEmbedder(ort, {
      model,
      runtime,
      tokenizer: parseJson(tokenizer) as object,
      tokenizerConfig: parseJson(tokenizerConfig) as object,
    });
    return { embedder, index, vectors };
  } catch (error) {
    // ONNX Runtime needs WebAssembly SIMD, which some older browsers lack.
    const reason = /SIMD|not supported/i.test(messageOf(error)) ? 'unsupported' : 'runtime-error';
    throw new LoadError(reason, messageOf(error));
  }
}

interface ManifestFile {
  path: string;
  bytes: number;
  sha256: string;
}

function checkManifest(
  manifest: unknown,
  contentHash: string | undefined,
): { files: ManifestFile[] } {
  const record = manifest as {
    contentHash?: unknown;
    artifacts?: Record<string, { files?: unknown; metadata?: Record<string, unknown> } | undefined>;
  };
  if (contentHash !== undefined && record.contentHash !== contentHash) {
    throw new LoadError('index-mismatch', 'The vectors were made from different content.');
  }
  const artifact = record.artifacts?.[SEMANTIC_ARTIFACT];
  if (!artifact) {
    throw new LoadError('index-mismatch', 'The knowledge base was compiled without vectors.');
  }
  const expected = semanticMetadata();
  for (const [key, value] of Object.entries(expected)) {
    if (artifact.metadata?.[key] !== value) {
      throw new LoadError('index-mismatch', `The vectors were made with a different ${key}.`);
    }
  }
  const files = artifact.files;
  if (!Array.isArray(files) || !files.every(isManifestFile)) {
    throw new LoadError('index-mismatch', 'The manifest is malformed.');
  }
  return { files };
}

function isManifestFile(value: unknown): value is ManifestFile {
  const file = value as Partial<ManifestFile> | null;
  return (
    typeof file?.path === 'string' &&
    typeof file.bytes === 'number' &&
    typeof file.sha256 === 'string'
  );
}

/** Resolves a folder URL and refuses any other origin, so nothing is requested from third parties. */
function sameOriginFolder(url: string): URL {
  const folder = new URL(url.endsWith('/') ? url : `${url}/`, self.location.href);
  if (folder.origin !== self.location.origin) {
    throw new LoadError('cross-origin', 'Semantic search files must be on the same site.');
  }
  return folder;
}

async function fetchJson(url: URL): Promise<unknown> {
  return parseJson(await fetchBytes(url));
}

async function fetchVerified(url: URL, file: PinnedFile, progress: Progress): Promise<Uint8Array> {
  const bytes = await fetchBytes(url, (count) => {
    progress.add(count);
  });
  if (bytes.byteLength !== file.bytes) {
    throw new LoadError('invalid-asset', `${file.name} has an unexpected size.`);
  }
  // Hashing needs a secure context, which every HTTPS site and localhost provides.
  if (self.isSecureContext) {
    const digest = await self.crypto.subtle.digest('SHA-256', copyBuffer(bytes));
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'));
    if (hex.join('') !== file.sha256) {
      throw new LoadError('invalid-asset', `${file.name} has unexpected content.`);
    }
  }
  return bytes;
}

async function fetchBytes(url: URL, onChunk?: (bytes: number) => void): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin', redirect: 'error' });
  } catch {
    throw new LoadError('missing-asset', `Could not download ${fileName(url)}.`);
  }
  if (!response.ok || !response.body) {
    throw new LoadError('missing-asset', `Could not download ${fileName(url)}.`);
  }
  const chunks: Uint8Array[] = [];
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onChunk?.(value.byteLength);
  }
  const bytes = new Uint8Array(sum(chunks.map((chunk) => chunk.byteLength)));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

class Progress {
  private loaded = 0;
  private reported = 0;

  constructor(private readonly total: number) {
    send({ type: 'progress', loadedBytes: 0, totalBytes: total });
  }

  add(bytes: number): void {
    this.loaded += bytes;
    // Reports about once per megabyte, and at the end.
    if (this.loaded - this.reported >= 1_000_000 || this.loaded >= this.total) {
      this.reported = this.loaded;
      send({ type: 'progress', loadedBytes: this.loaded, totalBytes: this.total });
    }
  }
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new LoadError('invalid-asset', 'A file is not valid JSON.');
  }
}

function copyBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer;
}

function fileName(url: URL): string {
  return url.pathname.split('/').pop() ?? 'a file';
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
