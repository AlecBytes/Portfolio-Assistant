# ADR 0005: Run the embedding model with ONNX Runtime Web directly

Status: Accepted, pending owner review. Implemented in issue #5. Departs from the roadmap's choice of Transformers.js.

## Context
The roadmap and [semantic search spec](../semantic-search.md) planned Transformers.js to run the model. Vectors for the knowledge base are made at build time in Node; query vectors are made in the browser. The two must agree.

Transformers.js 4.3.2 runs ONNX Runtime's native `onnxruntime-node` (288 MB installed) in Node and its WebAssembly build in browsers. Measured on the same model and tokens:

- **Node and the browser disagree.** Cosine similarity between Node and WebAssembly vectors fell as low as 0.988.
- **The browser runtime is twice the size.** Transformers.js loads the 29.5 MB WebGPU-capable runtime instead of the 14.8 MB plain WebAssembly runtime.
- **The dependencies are heavy.** It requires `sharp`, an image library this project does not use.

## Decision
Use `onnxruntime-web` 1.31.1 and `@huggingface/tokenizers` 0.2.0 directly. This is the same tokenizer and runtime Transformers.js uses in browsers. About 60 lines of code do what Transformers.js did: tokenize, truncate to 256 tokens, run the model, average the token vectors and normalize.

- Node and browsers run the same WebAssembly binary on one thread. Its SHA-256 is pinned, and Node loads it from the prepared model folder, not from the package.
- The worker fetches every file itself and passes the binary to ONNX Runtime, which then makes no requests of its own.
- `onnxruntime-web` is an optional peer dependency, needed only to prepare model files and compile vectors.

## Consequences
On the sample, vectors made in Node and in Chromium agree to a cosine similarity above 0.9999, and Node output is byte-identical across runs. Outputs matched Transformers.js to within 6e-8 for the tested sentences. Pooling and normalization are now this project's code, so upgrading the model means checking them against the model's configuration. Other Transformers.js models and features, such as WebGPU, are not available without more work.

## Alternatives
- **Transformers.js everywhere.** Larger, and its Node and browser vectors drift apart.
- **Transformers.js in the browser and ONNX Runtime Web in Node.** It still needs the larger runtime.
- **Bundling the runtime binary into the package.** That adds 15 MB to every install, including for sites that use only keyword search.
