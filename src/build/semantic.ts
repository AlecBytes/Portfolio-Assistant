import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEmbedder } from '../semantic/embedder.js';
import {
  MODEL_FILES,
  MODEL_SOURCES,
  RUNTIME_VERSION,
  SEMANTIC_ARTIFACT,
  SEMANTIC_MODEL,
  semanticMetadata,
  VECTOR_INDEX_FILE,
  VECTORS_FILE,
  WORKER_FILE,
  type PinnedFile,
} from '../semantic/model.js';
import { encodeVectors, type VectorIndex } from '../semantic/vectors.js';
import type { ArtifactGenerator } from './compile.js';

/** Thrown when model files cannot be prepared or used. */
export class ModelAssetError extends Error {
  override readonly name = 'ModelAssetError';
}

export interface PrepareModelOptions {
  /** Folder to write the files to serve. */
  outDir: string;
  /** Folder for downloaded files, reused across runs. */
  cacheDir: string;
  /** The built worker to copy. Defaults to the one shipped with this package. */
  workerFile?: string;
  /** Called with a line of progress text. */
  log?: (text: string) => void;
}

const LICENSE_FILE = 'LICENSE-Apache-2.0.txt';

/**
 * Writes everything a browser needs for semantic search into one folder: the pinned model and
 * tokenizer (downloaded once and checked against their hashes), the ONNX Runtime WebAssembly
 * binary, the worker, and license notices.
 */
export async function prepareModel({
  outDir,
  cacheDir,
  // Built code lives one folder below dist, beside dist/worker.
  workerFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'worker', WORKER_FILE),
  log = () => undefined,
}: PrepareModelOptions): Promise<string[]> {
  const require = createRequire(import.meta.url);
  let runtime: string;
  try {
    runtime = require.resolve(`onnxruntime-web/${MODEL_FILES.runtime.name}`);
  } catch {
    throw new ModelAssetError(
      `Semantic search needs onnxruntime-web. Install it: npm install onnxruntime-web@${RUNTIME_VERSION}`,
    );
  }
  if (!(await hasContent(runtime, MODEL_FILES.runtime))) {
    throw new ModelAssetError(
      `The installed onnxruntime-web is not the supported version. Install it: npm install onnxruntime-web@${RUNTIME_VERSION}`,
    );
  }
  await mkdir(outDir, { recursive: true });
  for (const key of ['model', 'tokenizer', 'tokenizerConfig'] as const) {
    const file = MODEL_FILES[key];
    const cached = join(cacheDir, SEMANTIC_MODEL.revision, file.name);
    if (!(await hasContent(cached, file))) {
      log(`Downloading ${file.name} (${megabytes(file.bytes)})`);
      await download(MODEL_SOURCES[key], cached, file);
    }
    await copyFile(cached, join(outDir, file.name));
  }

  await copyFile(runtime, join(outDir, MODEL_FILES.runtime.name));

  try {
    await copyFile(workerFile, join(outDir, WORKER_FILE));
  } catch {
    throw new ModelAssetError(`The semantic search worker is missing: ${workerFile}`);
  }
  // The package's entry point is in its dist folder, beside the license file's folder.
  const tokenizers = dirname(dirname(require.resolve('@huggingface/tokenizers')));
  await copyFile(join(tokenizers, 'LICENSE'), join(outDir, LICENSE_FILE));
  await writeFile(join(outDir, 'NOTICE.md'), NOTICE);

  return [
    ...Object.values(MODEL_FILES).map(({ name }) => name),
    WORKER_FILE,
    LICENSE_FILE,
    'NOTICE.md',
  ];
}

/**
 * Adds semantic search vectors to a compiled knowledge base, using model files from
 * `prepareModel`. Each entry gets one vector for its title, each alias and its answer.
 */
export function semanticArtifact(modelDir: string): ArtifactGenerator {
  return {
    name: SEMANTIC_ARTIFACT,
    async generate({ knowledgeBase }) {
      const read = async (file: PinnedFile) => {
        const path = join(modelDir, file.name);
        if (!(await hasContent(path, file))) {
          throw new ModelAssetError(
            `${path} is missing or changed. Run: portfolio-assistant prepare-model --out ${modelDir}`,
          );
        }
        return new Uint8Array(await readFile(path));
      };
      const json = async (file: PinnedFile) =>
        JSON.parse(new TextDecoder().decode(await read(file))) as object;

      const ort = await importRuntime();
      const embedder = await createEmbedder(ort, {
        model: await read(MODEL_FILES.model),
        runtime: await read(MODEL_FILES.runtime),
        tokenizer: await json(MODEL_FILES.tokenizer),
        tokenizerConfig: await json(MODEL_FILES.tokenizerConfig),
      });

      try {
        const entries = [...knowledgeBase.entries].sort((a, b) => (a.id < b.id ? -1 : 1));
        const index: VectorIndex = {
          format: 1,
          dimensions: SEMANTIC_MODEL.dimensions,
          entryIds: entries.map(({ id }) => id),
          rows: [],
        };
        const vectors: Float32Array[] = [];
        for (const [position, entry] of entries.entries()) {
          for (const text of new Set([entry.title, ...entry.aliases, entry.answer])) {
            vectors.push(await embedder.embed(text));
            index.rows.push(position);
          }
        }
        return {
          files: [
            {
              path: VECTOR_INDEX_FILE,
              data: new TextEncoder().encode(`${JSON.stringify(index)}\n`),
            },
            { path: VECTORS_FILE, data: encodeVectors(vectors) },
          ],
          metadata: { ...semanticMetadata(), vectors: vectors.length },
        };
      } finally {
        await embedder.release();
      }
    },
  };
}

async function importRuntime(): Promise<typeof import('onnxruntime-web')> {
  try {
    return await import('onnxruntime-web');
  } catch {
    throw new ModelAssetError(
      `Semantic search needs onnxruntime-web. Install it: npm install onnxruntime-web@${RUNTIME_VERSION}`,
    );
  }
}

async function download(source: string, target: string, file: PinnedFile): Promise<void> {
  const { repository, revision } = SEMANTIC_MODEL;
  const url = `https://huggingface.co/${repository}/resolve/${revision}/${source}`;
  let data: Uint8Array;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
    data = new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    throw new ModelAssetError(`Could not download ${url}: ${messageOf(error)}`);
  }
  if (!matches(data, file)) {
    throw new ModelAssetError(`${url} does not match its pinned SHA-256 hash.`);
  }
  await mkdir(dirname(target), { recursive: true });
  // Writing to a temporary name first leaves no partial file if the process stops.
  await writeFile(`${target}.partial`, data);
  await rename(`${target}.partial`, target);
}

async function hasContent(path: string, file: PinnedFile): Promise<boolean> {
  try {
    return matches(await readFile(path), file);
  } catch {
    return false;
  }
}

function matches(data: Uint8Array, { bytes, sha256 }: PinnedFile): boolean {
  return data.byteLength === bytes && createHash('sha256').update(data).digest('hex') === sha256;
}

function megabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const NOTICE = `# Third-party files

These files are served to visitors' browsers for semantic search. They are used unmodified.

## ${MODEL_FILES.model.name}, ${MODEL_FILES.tokenizer.name}, ${MODEL_FILES.tokenizerConfig.name}

ONNX conversion of all-MiniLM-L6-v2 from https://huggingface.co/${SEMANTIC_MODEL.repository}, revision ${SEMANTIC_MODEL.revision}, based on https://huggingface.co/${SEMANTIC_MODEL.upstream.replace('@', ' revision ')}.
Licensed under the Apache License 2.0; see ${LICENSE_FILE}.

## ${MODEL_FILES.runtime.name}

ONNX Runtime Web ${RUNTIME_VERSION}, https://github.com/microsoft/onnxruntime

MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## ${WORKER_FILE}

Includes ONNX Runtime Web ${RUNTIME_VERSION} (MIT License, above) and Tokenizers.js from https://github.com/huggingface/tokenizers.js (Apache License 2.0; see ${LICENSE_FILE}).
`;
