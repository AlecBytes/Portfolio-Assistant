# Coding agent instructions

Portfolio Assistant is a reusable, browser-only portfolio question-answering library. The package scaffold, knowledge base tools, and the engine with lexical and semantic retrieval, hybrid answers and follow-up context, the chat Web Component, and the evaluation, browser and privacy test suites exist; the other MVP features are specified in the docs but not implemented yet.

## Read only what you need
Read [product goals](docs/product.md) and the relevant GitHub issue first. Use [documentation index](docs/README.md) to select feature-specific files. Read architecture only for cross-cutting changes. Do not load every document by default.

| Task | Read |
|---|---|
| Project setup or package boundaries | [Architecture](docs/architecture.md), [Development](docs/development.md) |
| Knowledge schema, content, compiler | [Knowledge base](docs/knowledge-base.md) |
| Lexical search, ranking, conversation | [Retrieval](docs/retrieval.md) |
| Embeddings, workers, model assets | [Semantic search](docs/semantic-search.md), [Privacy](docs/privacy-security.md) |
| Chat UI and accessibility | [Chat interface](docs/chat-interface.md) |
| Privacy/security changes | [Privacy](docs/privacy-security.md) |
| Testing and benchmarking | [Quality](docs/testing.md), [Evaluation](docs/evaluation.md), [Performance](docs/performance.md) |
| Packaging, demo, hosting | [Distribution](docs/distribution.md), [Development](docs/development.md) |
| Website integration | [Integration](docs/integration.md), [Distribution](docs/distribution.md) |

## Non-negotiable constraints
- No runtime external inference, model-host calls, API keys, backend, database, analytics or question logging in the assistant. Same-origin static asset loading is allowed.
- No generative answers in MVP. Factual answer blocks must come from approved entries. Abstain or clarify instead of guessing.
- Keep engine framework-independent and free of any real person's data; use fictional fixtures.
- Lexical retrieval must work without the semantic model. Never block the chat UI on model initialization.
- Never ship private facts, secrets, internal employer data, or unreviewed model/dependency assets.

## Workflow
1. Read the issue and relevant docs; inspect existing code/tests and respect current conventions.
2. Implement a focused change on a feature branch. Add regression tests and update affected docs with behavior changes.
3. Run `npm run check` and `npm run test:e2e` (see [CONTRIBUTING.md](CONTRIBUTING.md)); report exact commands, failures and limitations. Do not claim unrun checks passed.
4. Open a PR referencing the issue; do not merge, publish packages, or deploy to production without owner approval. Automated demo deploys from merged main may be configured per distribution spec.

Docs describe intended behavior until implemented. Issues track work; code and tests establish actual behavior. If these disagree, document the discrepancy and propose a resolution rather than silently changing requirements. New significant architecture decisions belong in docs/decisions/; do not duplicate entire specs in this file.
