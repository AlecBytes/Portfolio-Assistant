# Development workflow

**Implementation:** issue #2. Commands and layout are proposed until scaffold exists.

## Suggested structure
```text
src/core/       # headless engine, knowledge, retrieval, conversation
src/ui/         # Lit component and styles
src/worker/     # semantic inference lifecycle
src/build/      # Node-only compiler and asset preparation
examples/demo/  # static consumer with fictional profile
tests/          # unit, evaluation and e2e
docs/           # durable requirements and architecture decisions
.github/workflows/
```
Prefer a simple package with distinct ESM entry points; workspace only if justified. Strict TypeScript, Vite, ESLint, Prettier, Vitest, Playwright. Pin supported Node LTS and lockfile. Declare types/exports and registration side effects correctly; exclude model weights from main JS bundle.

## Proposed commands
After scaffold, document actual commands for npm ci, dev, lint, typecheck, test, test:e2e, build, knowledge validation/compilation, asset preparation and npm pack. Do not advertise commands as working until verified. Include clean-install instructions and troubleshooting in CONTRIBUTING.md.

## Change workflow
Read relevant docs and issue; use a focused branch and PR, reference acceptance criteria, add regression tests and update affected documentation. Run checks before review. Maintain stable public contracts, version schema changes and document migration. Avoid unrelated refactors or dependencies. Keep demo content fictional. Do not publish/merge/production-deploy without approval. Demo auto-deploy after merge is planned.

## CI
PR checks use lockfile and pinned toolchain, least-privilege permissions, deterministic builds and test reports. Model assets from verified pinned sources may be prepared/cached in build jobs by hash; never silently update revisions. Main branch demo deployment only after checks. No secrets needed for inference. Release credentials only if explicitly authorized.

## Documentation policy
README is public overview, AGENTS.md is concise routing and constraints, docs are feature contracts, issues track tasks, CHANGELOG records releases. Update docs in the same PR as behavioral changes. Significant decisions get ADRs under decisions/. Avoid speculative API detail unless labeled proposed.
