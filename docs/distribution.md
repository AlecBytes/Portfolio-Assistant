# Distribution, demo and releases

**Implementation:** issues #9 and #10.

## Package
Proposed npm name @alecbytes/portfolio-assistant (verify availability). ESM/types for framework-independent headless engine, explicit Web Component registration, and Node-only CLI. No model download or DOM access on core import. Keep large weights/runtime assets out of primary JS bundle; document separate deterministic asset preparation/copy step. Consumer hosts all runtime dependencies on same origin, with configurable base path and content/model-versioned filenames. Test clean npm pack install; exclude private data, development artifacts and unnecessary files.

## Demo
Use a fictional developer profile, actual library and same-origin assets. Demonstrate inline/floating configuration, supported questions, source links, model-loading/fallback and customization. Explain retrieval rather than generation, privacy boundary and initial model transfer. Static GitHub Pages project path /Portfolio-Assistant/ is planned; verify deployed URL before linking. No external fonts/analytics/model assets. CI builds PRs; deploy from main after checks, least-privilege Pages permissions, pinned actions. Document manual Pages enablement and manual rebuild if needed.

## License and distribution gates
Original code is MIT licensed, confirmed by the owner. Review all dependency/model/tokenizer/runtime licenses and redistribution terms; include required notices/attribution and dependency inventory. If asset redistribution is unclear, do not distribute it until resolved; evaluate alternatives. Pin versions and model checksums. Do not publish packages or releases without owner approval and verified registry account/name.

## Beta process
Prepare 0.1.0-beta.1 candidate, CHANGELOG, packed artifact, release notes, checksums and integration docs. Run [quality gates](testing.md), verify production demo, perform external consumer install, audit package contents, document asset path/CSP/browser compatibility and limitations. GitHub prerelease workflow or manual instructions; publishing is an owner-approved step. Record version pinning and rollback instructions. Link verified demo/releases in README after release.

## Consumer docs
Provide install/config examples for plain HTML, React/Next.js (client-only registration), and Angular; document knowledge authoring, CLI, asset setup, supported browsers ([browser support](performance.md)) and local hosting. Exact API and commands are pending implementation. See [integration](integration.md).
