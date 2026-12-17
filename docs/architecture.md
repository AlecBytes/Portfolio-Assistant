# Architecture

## Intended stack
Strict TypeScript/ESM; Vite build; MiniSearch lexical adapter; ONNX Runtime Web and a pinned quantized all-MiniLM-L6-v2 ONNX model ([ADR 0005](decisions/0005-onnx-runtime-without-transformers-js.md)); browser Web Worker with WASM baseline; optional Lit custom element; Vitest and Playwright. Exact versions and model revision are implementation decisions to pin and document.

## Component boundaries
- Node-only build CLI: validates public JSON, compiles deterministic records, generates embedding artifacts and asset manifest.
- Headless core: pure typed retrieval, ranking, context, response assembly. Import must not register elements, access DOM or download models.
- Lexical adapter: indexes approved fields and returns ranked entry IDs.
- Semantic adapter/worker: lazy initialization, query embedding and similarity over compiled vectors; reports availability and failures.
- UI: renders typed results, manages interaction lifecycle; does not decide factual answers.
- Consumer: owns data, branding, asset hosting and integration. Standalone demo uses fiction.

## Data flow
```mermaid
flowchart TD
  K[Approved JSON] --> V[Build CLI: validate and compile]
  V --> D[Records and manifest]
  V --> E[Precomputed vectors]
  D --> L[Lexical index]
  E --> S[Semantic adapter]
  Q[Visitor question] --> C[Context resolution]
  C --> L
  C --> S
  W[Local model assets and worker] --> S
  L --> R[Hybrid rank and confidence]
  S --> R
  R --> A[Approved answer blocks or clarification / abstention]
  A --> U[Chat component or custom UI]
```

Build-time network access for pinned dependencies/model acquisition is allowed; no runtime third-party requests. Only static same-origin data/model/runtime assets are fetched; the visitor query stays in browser memory.

## Proposed contracts
Define typed async engine query with a result discriminant (answered, clarify, unknown), approved blocks and source references, suggested prompts, retrieval mode and optional diagnostic status. Diagnostics must not imply confidence percentages or leak query data. Expose initialize/query/reset/dispose and semantic availability/progress events where needed; exact names are provisional. Adapter candidates use stable entry IDs and rank/score metadata; model settings and content hash must match the index manifest. UI should depend on public interfaces, not internal ranking.

## Lifecycle and failures
Initialize lexical index from validated records; make it available immediately. Lazy-start worker on open or first question. In-flight requests have IDs; ignore stale results, bound queues and terminate on disposal. Query uses semantic ranking only when available and compatible. Missing assets, unsupported browser or worker errors do not prevent lexical answers. Invalid knowledge data must fail visibly without hallucination. No post-hoc replacement of a displayed answer during semantic initialization.

## References
[Knowledge base](knowledge-base.md), [Retrieval](retrieval.md), [Semantic search](semantic-search.md), [Chat interface](chat-interface.md), [Privacy](privacy-security.md), [Decisions](decisions/README.md).
