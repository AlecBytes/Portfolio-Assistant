/**
 * The pinned embedding model and runtime. Build-time embedding and the browser worker both read
 * this, so stored vectors and query vectors always come from the same files and settings.
 */
export const SEMANTIC_MODEL = {
  repository: 'Xenova/all-MiniLM-L6-v2',
  revision: '751bff37182d3f1213fa05d7196b954e230abad9',
  /** The original model this ONNX conversion was made from. */
  upstream: 'sentence-transformers/all-MiniLM-L6-v2@1110a243fdf4706b3f48f1d95db1a4f5529b4d41',
  license: 'Apache-2.0',
  dtype: 'q8',
  pooling: 'mean',
  normalized: true,
  dimensions: 384,
  /** Tokens per text, including the start and end tokens, as in the upstream configuration. */
  maxTokens: 256,
  /** Increase when the text given to the model changes, so that old vectors are rejected. */
  preprocessing: 1,
} as const;

/** Version of onnxruntime-web whose WebAssembly binary is pinned below. */
export const RUNTIME_VERSION = '1.31.1';

export interface PinnedFile {
  /** File name in the prepared model folder. */
  name: string;
  bytes: number;
  sha256: string;
}

export const MODEL_FILES = {
  model: {
    name: 'model_quantized.onnx',
    bytes: 22_972_370,
    sha256: 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
  },
  tokenizer: {
    name: 'tokenizer.json',
    bytes: 711_661,
    sha256: 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
  },
  tokenizerConfig: {
    name: 'tokenizer_config.json',
    bytes: 366,
    sha256: '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
  },
  runtime: {
    name: 'ort-wasm-simd-threaded.wasm',
    bytes: 14_848_852,
    sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
  },
} as const satisfies Record<string, PinnedFile>;

/** Path of each model file in the Hugging Face repository. */
export const MODEL_SOURCES = {
  model: 'onnx/model_quantized.onnx',
  tokenizer: 'tokenizer.json',
  tokenizerConfig: 'tokenizer_config.json',
} as const;

export const WORKER_FILE = 'semantic-worker.js';
export const SEMANTIC_ARTIFACT = 'semantic';
export const VECTOR_INDEX_FILE = 'index.json';
export const VECTORS_FILE = 'vectors.bin';

/** Manifest metadata that must match for stored vectors to be used with this model. */
export function semanticMetadata(): Record<string, string | number | boolean> {
  return {
    repository: SEMANTIC_MODEL.repository,
    revision: SEMANTIC_MODEL.revision,
    modelSha256: MODEL_FILES.model.sha256,
    dtype: SEMANTIC_MODEL.dtype,
    pooling: SEMANTIC_MODEL.pooling,
    normalized: SEMANTIC_MODEL.normalized,
    dimensions: SEMANTIC_MODEL.dimensions,
    maxTokens: SEMANTIC_MODEL.maxTokens,
    preprocessing: SEMANTIC_MODEL.preprocessing,
  };
}
