// Runs the real model in Node, with the same ranking the browser worker uses. Needs
// `npm run build:lib` (for the worker) and downloads the pinned model once.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { compileKnowledgeBase } from '../../src/build/compile.js';
import { prepareModel, semanticArtifact } from '../../src/build/semantic.js';
import type { RetrievalCandidate, SemanticSource } from '../../src/core/index.js';
import { createEmbedder, type Embedder } from '../../src/semantic/embedder.js';
import { MODEL_FILES } from '../../src/semantic/model.js';
import { decodeVectors, rankEntries, type VectorIndex } from '../../src/semantic/vectors.js';

export interface LocalModel {
  /** A semantic source for one knowledge base, as the browser retriever gives it when ready. */
  semanticFor(knowledge: unknown): Promise<
    SemanticSource & {
      retrieve(text: string): Promise<RetrievalCandidate[]>;
    }
  >;
  release(): Promise<void>;
}

export async function loadLocalModel(): Promise<LocalModel> {
  const folder = await mkdtemp(join(tmpdir(), 'portfolio-assistant-model-'));
  const modelDir = join(folder, 'model');
  let embedder: Embedder | undefined;
  try {
    await prepareModel({
      outDir: modelDir,
      cacheDir: join('node_modules', '.cache', 'portfolio-assistant'),
      workerFile: join('dist', 'worker', 'semantic-worker.js'),
    });
    const file = async (name: string) => new Uint8Array(await readFile(join(modelDir, name)));
    const json = async (name: string) =>
      JSON.parse(new TextDecoder().decode(await file(name))) as object;
    embedder = await createEmbedder(ort, {
      model: await file(MODEL_FILES.model.name),
      runtime: await file(MODEL_FILES.runtime.name),
      tokenizer: await json(MODEL_FILES.tokenizer.name),
      tokenizerConfig: await json(MODEL_FILES.tokenizerConfig.name),
    });
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
  const loaded = embedder;

  return {
    async semanticFor(knowledge) {
      const { files } = await compileKnowledgeBase(knowledge, [semanticArtifact(modelDir)]);
      const output = (path: string) => files.find((candidate) => candidate.path === path)?.data;
      const index = JSON.parse(
        new TextDecoder().decode(output('semantic/index.json')),
      ) as VectorIndex;
      const vectors = decodeVectors(
        index,
        output('semantic/vectors.bin')?.slice().buffer ?? new ArrayBuffer(0),
      );
      return {
        status: { state: 'ready' },
        retrieve: async (text) => rankEntries(index, vectors, await loaded.embed(text), 10),
      };
    },
    async release() {
      await loaded.release();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
