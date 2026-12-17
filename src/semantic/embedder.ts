import { Tokenizer } from '@huggingface/tokenizers';
import type * as Ort from 'onnxruntime-web';
import { SEMANTIC_MODEL } from './model.js';

/**
 * The part of the tokenizer used here. The package's type declarations use import paths that
 * Node-style module resolution cannot follow, so its class is typed by hand.
 */
interface TextTokenizer {
  encode: (text: string) => { ids: number[] };
}
const TokenizerClass = Tokenizer as unknown as new (
  tokenizer: object,
  config: object,
) => TextTokenizer;

export interface EmbedderAssets {
  model: Uint8Array;
  runtime: Uint8Array;
  tokenizer: object;
  tokenizerConfig: object;
}

export interface Embedder {
  /** Returns a normalized vector for the text. Calls run one at a time. */
  embed: (text: string) => Promise<Float32Array>;
  release: () => Promise<void>;
}

/** Text given to the model. Changing this requires a new `preprocessing` version. */
export function prepareText(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

/**
 * Runs the pinned model with the given ONNX Runtime module. Node and browsers use the same
 * WebAssembly binary on one thread, so they produce the same vectors.
 */
export async function createEmbedder(
  ort: typeof Ort,
  { model, runtime, tokenizer, tokenizerConfig }: EmbedderAssets,
): Promise<Embedder> {
  ort.env.wasm.wasmBinary = runtime;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';

  const textTokenizer = new TokenizerClass(tokenizer, tokenizerConfig);
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  const output: string | undefined = session.outputNames[0];
  if (output === undefined) throw new Error('The model has no output.');
  const outputName = output;
  let queue: Promise<unknown> = Promise.resolve();

  async function run(text: string): Promise<Float32Array> {
    const ids = truncate(textTokenizer.encode(prepareText(text)).ids);
    const length = ids.length;
    const tensor = (values: BigInt64Array) => new ort.Tensor('int64', values, [1, length]);
    const result = await session.run({
      input_ids: tensor(BigInt64Array.from(ids, (id) => BigInt(id))),
      attention_mask: tensor(new BigInt64Array(length).fill(1n)),
      token_type_ids: tensor(new BigInt64Array(length)),
    });
    const hidden = result[outputName];
    if (!hidden || !(hidden.data instanceof Float32Array)) {
      throw new Error('The model returned an unexpected output.');
    }
    return meanPoolAndNormalize(hidden.data, length);
  }

  return {
    embed(text) {
      const next = queue.then(() => run(text));
      queue = next.catch(() => undefined);
      return next;
    },
    release: () => session.release(),
  };
}

/** Keeps the start token and the end token when a text is too long. */
function truncate(ids: readonly number[]): number[] {
  const { maxTokens } = SEMANTIC_MODEL;
  if (ids.length <= maxTokens) return [...ids];
  return [...ids.slice(0, maxTokens - 1), ids[ids.length - 1] ?? 0];
}

function meanPoolAndNormalize(hidden: Float32Array, tokens: number): Float32Array {
  const { dimensions } = SEMANTIC_MODEL;
  const sums = new Float64Array(dimensions);
  for (let token = 0; token < tokens; token++) {
    for (let dimension = 0; dimension < dimensions; dimension++) {
      sums[dimension] = (sums[dimension] ?? 0) + (hidden[token * dimensions + dimension] ?? 0);
    }
  }
  const norm = Math.hypot(...sums);
  if (!(norm > 0)) throw new Error('The model returned an empty vector.');
  return Float32Array.from(sums, (sum) => sum / norm);
}
