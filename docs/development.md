# Development workflow

**Implementation:** the scaffold from issue #2 is in place. See [ADR 0003](decisions/0003-scaffold-tooling.md) for the tooling choices.

## Structure
```text
src/core/       # headless engine, knowledge, retrieval, conversation
src/ui/         # Lit component and styles
src/semantic/   # semantic search client, model pinning, embedding
src/worker/     # semantic search Web Worker
src/build/      # Node-only compiler and asset preparation
examples/demo/  # static consumer with fictional profile
tests/          # unit, model, evaluation and e2e (tests/e2e/site: component test pages)
docs/           # durable requirements and architecture decisions
.github/workflows/
```
A single package with distinct ESM entry points. Strict TypeScript, Vite, ESLint, Prettier, Vitest, Playwright. Pin supported Node LTS and lockfile. Declare types/exports and registration side effects correctly; exclude model weights from main JS bundle.

## Commands
[CONTRIBUTING.md](../CONTRIBUTING.md) lists the setup steps and working commands. `npm run check` runs everything CI runs except the browser tests, which are `npm run test:e2e`.

The knowledge base commands are described in [Knowledge base](knowledge-base.md#build-cli), and model preparation in [Semantic search](semantic-search.md#build-pipeline). Do not advertise commands before they are verified.

## Change workflow
Read relevant docs and issue; use a focused branch and PR, reference acceptance criteria, add regression tests and update affected documentation. Run checks before review. Maintain stable public contracts, version schema changes and document migration. Avoid unrelated refactors or dependencies. Keep demo content fictional. Do not publish/merge/production-deploy without approval. Merging to main triggers [demo deployment](distribution.md#demo) after checks.

## CI
PR checks use lockfile and pinned toolchain, least-privilege permissions, deterministic builds and test reports. Model assets from verified pinned sources may be prepared/cached in build jobs by hash; never silently update revisions. Main branch demo deployment only after checks. No secrets needed for inference. Release credentials only if explicitly authorized.

## Documentation policy
README is public overview, AGENTS.md is concise routing and constraints, docs are feature contracts, issues track tasks, CHANGELOG records releases. Update docs in the same PR as behavioral changes. Significant decisions get ADRs under decisions/. Avoid speculative API detail unless labeled proposed.
