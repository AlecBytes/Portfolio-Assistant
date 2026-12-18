# Local semantic search

**Implementation:** issue #5. The engine combines semantic and keyword results as described in [retrieval](retrieval.md#hybrid-ranking) (issue #6).

## Purpose
Improve paraphrase matching without sending text to inference services. Semantic retrieval ranks approved entries; it does not generate answers. Lexical search is the guaranteed fallback.

## Model
| | |
|---|---|
| Model | [Xenova/all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2) at revision `751bff37182d3f1213fa05d7196b954e230abad9`, an ONNX conversion of sentence-transformers/all-MiniLM-L6-v2 |
| License | Apache-2.0, for the model and the tokenizer |
| Weights | `onnx/model_quantized.onnx`, 8-bit quantized, 22.97 MB |
| Settings | Mean pooling, normalized, 384 dimensions, at most 256 tokens; from the upstream configuration |
| Runtime | onnxruntime-web 1.31.1, WebAssembly with SIMD, one thread; tokenizers from @huggingface/tokenizers 0.2.0 |

Every file has a pinned SHA-256 in [src/semantic/model.ts](../src/semantic/model.ts). The project uses ONNX Runtime directly rather than through Transformers.js; [ADR 0005](decisions/0005-onnx-runtime-without-transformers-js.md) explains why. WebGPU is not used.

## Build pipeline
```sh
npm install onnxruntime-web@1.31.1
portfolio-assistant prepare-model --out public/assistant/model
portfolio-assistant compile knowledge-base.json --semantic public/assistant/model --out public/assistant
```
- `prepare-model` downloads the model and tokenizer from huggingface.co once, into `node_modules/.cache/portfolio-assistant` (change it with `--cache`), and checks their hashes. It then writes all the files browsers need, plus license notices, into one folder. Nothing is downloaded at runtime.
- `compile --semantic` embeds each entry's title, each alias and its answer, one vector per distinct text. It writes `semantic/vectors.bin` (little-endian 32-bit floats) and `semantic/index.json`, which maps each vector to its entry. The manifest records the model, revision, model hash, settings, a preprocessing version and the file hashes.
- An entry's semantic score is its best-matching vector's cosine similarity with the question.
- Text is normalized with Unicode NFKC and single spaces before tokenizing, at build time and in browsers alike.
- Compiling the same content again gives byte-identical files on the same machine. Vectors made in a browser match the stored ones to a cosine similarity above 0.9999; browser tests check this for every alias in the sample.

## Browser pipeline
```js
import { createSemanticRetriever } from '@alecbytes/portfolio-assistant/semantic';

const semantic = createSemanticRetriever({
  knowledgeUrl: '/assistant/',
  modelUrl: '/assistant/model/',
  contentHash, // optional: from the manifest of the knowledge the page uses
  onStatus: (status) => console.log(status.state),
});
const matches = await semantic.retrieve('Who employs Morgan these days?');
// [{ entryId: 'experience-northwind', score: 0.71 }, ...]
```
- **Loading.** Nothing loads until `load()` or the first `retrieve()`. The worker downloads the files and checks each one's size, and its SHA-256 in secure contexts (HTTPS and localhost). It also checks that the vectors match the model and, if given, `contentHash`. ONNX Runtime receives its WebAssembly binary from the worker and makes no requests.
- **Same origin only.** URLs must be on the page's own origin and redirects are refused, so no question or file request goes to a third party. Questions never leave the worker; only the fixed file names are requested.
- **Queries.** One runs at a time. A newer question replaces one still waiting, which rejects with `superseded`. Results for an abandoned query are ignored.
- **Statuses.** `idle`, `loading` (with bytes loaded), `ready`, `unavailable` (with a reason) and `disposed`. Read `status`, pass `onStatus`, or call `subscribe(listener)`, which returns a function that unsubscribes; the [chat component](chat-interface.md) uses `subscribe`. `dispose()` stops the worker.
- **Limits.** Loading may take 120 s and a query 10 s, both configurable. Questions that are empty or over 500 characters return no matches.
- **Caching.** Files are fetched normally, so the browser's HTTP cache applies. Serve the model folder with long cache lifetimes, and change its path when the model or package version changes.

## Failure behavior
Any problem makes semantic search `unavailable` with one reason: `unsupported`, `missing-asset`, `invalid-asset`, `index-mismatch`, `cross-origin`, `worker-error`, `runtime-error` or `timeout`. Then every `retrieve()` rejects at once, without retrying or contacting another server. Keyword search is unaffected. Browser tests cover a missing model, a changed model, a missing worker and vectors from another model.

## Hosting requirements
- Serve `.wasm` files as `application/wasm`.
- With a Content Security Policy, the page needs `worker-src 'self'`, `connect-src 'self'` and `script-src 'self' 'wasm-unsafe-eval'`, as WebAssembly requires. This follows from the browser standards and has not been tested yet.
- Cross-origin isolation is not needed, because the runtime uses one thread.

## Measurements
Measured on 2026-12-17 on the developer's Windows 11 PC, using Chromium 160 headless through Playwright against `vite preview` on the same machine. There was no network delay.

| File | Size | gzip | Brotli |
|---|---|---|---|
| Model weights | 22.97 MB | 16.20 MB | 15.44 MB |
| WebAssembly runtime | 14.85 MB | 3.80 MB | 2.45 MB |
| Tokenizer files | 0.71 MB | 0.21 MB | 0.15 MB |
| Worker | 0.15 MB | 0.04 MB | 0.04 MB |
| **Total** | **38.7 MB** | **20.3 MB** | **18.1 MB** |

The vectors for the six-entry sample add 37 kB; each vector takes 1.5 kB.

- The first semantic answer took about 2.0 s, mostly starting the runtime and loading the model. Over a real connection, add the transfer: about 3 s at 50 Mbit/s with Brotli.
- Later questions took 75–90 ms through the demo page, including the browser test's clicks. Embedding one question takes about 7 ms in Node.

These are single-machine results, not guarantees. Issue #8 covers measurements on documented reference hardware and other browsers.

## References
[ADR 0005](decisions/0005-onnx-runtime-without-transformers-js.md), [privacy](privacy-security.md), [quality gates](testing.md).
