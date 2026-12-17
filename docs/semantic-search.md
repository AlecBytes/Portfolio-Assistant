# Local semantic search

**Implementation:** issue #5.

## Purpose
Improve paraphrase matching without sending text to inference services. Semantic retrieval ranks approved entries; it does not generate answers. Lexical search is the guaranteed fallback.

## Model selection
Benchmark a small quantized MiniLM-compatible sentence embedding model (candidate: all-MiniLM-L6-v2 ONNX) using pinned Transformers.js and ONNX Runtime versions. Verify the exact checkpoint revision, compatible dtype, tokenizer, pooling, vector dimensions, normalization and redistribution license. Prefer WASM/CPU baseline; WebGPU optional. Target model weight transfer <=35 MB where feasible; record total asset transfer separately. Exact model and versions are not yet selected.

## Build pipeline
- Acquire pinned model/runtime assets during development/build, verify checksums and licensing.
- Embed approved titles/aliases/answer-related text consistently using the selected preprocessing. Document how multiple variants map to stable entry IDs.
- Persist normalized vectors with schema/model metadata and content/artifact hashes.
- Validate dimensions, finite values, normalization and mapping; reject invalid/stale artifacts. Build and browser must agree on embedding configuration.
- Package/stage model, tokenizer, config, ONNX/WASM and worker files on consumer origin. Use versioned assets and configurable base path; test non-root deployment.

## Browser pipeline
Initialize lexical first. Lazy-load semantic worker on opening/first query. Use explicit local-only configuration for pinned Transformers.js APIs (disable remote models and external runtime locations; set local asset paths). Ensure indirect WASM, tokenizer, worker and auxiliary fetches are local. Run feature extraction in a dedicated worker, compare normalized query vector to compiled vectors with cosine/dot product, return ranked IDs. Do not send question text in any network request.

Expose progress/availability, handle bounded request queue, IDs, timeout/cancellation and disposal. Cache static artifacts via browser HTTP caching where possible; no query caching or conversation persistence. Avoid UI-thread inference.

## Failure behavior
Missing or incompatible model, failed worker, asset/hash mismatch, blocked WASM or unsupported browser -> lexical-only operation with nonblocking status. Never automatically try a remote model or backend. Test cold/warm behavior and paths under network blocking.

## References
[Transformers.js custom usage](https://huggingface.co/docs/transformers.js/en/custom_usage); verify pinned-version configuration at implementation. See [privacy](privacy-security.md) and [quality gates](testing.md).
