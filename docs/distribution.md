# Distribution, demo and releases

**Implementation:** issues #9 and #10.

## Package
Proposed npm name @alecbytes/portfolio-assistant (verify availability). ESM/types for framework-independent headless engine, explicit Web Component registration, and Node-only CLI. No model download or DOM access on core import. Keep large weights/runtime assets out of primary JS bundle; document separate deterministic asset preparation/copy step. Consumer hosts all runtime dependencies on same origin, with configurable base path and content/model-versioned filenames. Test clean npm pack install; exclude private data, development artifacts and unnecessary files.

## Demo
The [fictional demo](../examples/demo/) runs the actual component and engine at <https://alecbytes.github.io/Portfolio-Assistant/>. [Preview it locally](../README.md#run-the-demo-locally) under `/Portfolio-Assistant/`. It links to the [installation walkthrough](integration.md#install-on-a-vite-site), which uses a local npm tarball until a package is published.

The build verifies the [pinned assets](semantic-search.md), compiles Morgan's profile and emits the knowledge, vectors, worker, tokenizer, weights, WASM and notices together under `<content-hash>/assistant/`. Changing any of those files changes the directory and the referencing Vite bundle. Serve the entire `examples/demo/dist/` tree with the trailing slash on the project URL. Revalidate HTML on hosts with configurable caching.

### Enable GitHub Pages

1. In repository **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source. Restrict the `github-pages` environment to `main`.
2. After approval and merge, pushes to `main` rebuild the site. To rebuild manually, use **Actions → CI → Run workflow** on `main`. Pull requests build and test without uploading a Pages artifact or deploying.
3. The [workflow](../.github/workflows/ci.yml) deploys the browser-tested artifact only after all Node and browser jobs pass. Only the deployment job receives Pages write and OIDC permissions.
4. Open the deployment URL from the workflow summary. Verify the project path, both layouts and a paraphrase after smarter matching is ready. Block the model request and reload to verify keyword answers. Check that requests stay on the site until you click a link. The README links to the demo, so repeat these checks after changes that affect it.

## License and distribution gates
Original code is MIT licensed, confirmed by the owner. Review all dependency/model/tokenizer/runtime licenses and redistribution terms; include required notices/attribution and dependency inventory. If asset redistribution is unclear, do not distribute it until resolved; evaluate alternatives. Pin versions and model checksums. Do not publish packages or releases without owner approval and verified registry account/name.

## Beta process
Prepare 0.1.0-beta.1 candidate, CHANGELOG, packed artifact, release notes, checksums and integration docs. Run [quality gates](testing.md), verify production demo, perform external consumer install, audit package contents, document asset path/CSP/browser compatibility and limitations. GitHub prerelease workflow or manual instructions; publishing is an owner-approved step. Record version pinning and rollback instructions. Link verified demo/releases in README after release.

## Consumer docs
Provide install/config examples for plain HTML, React/Next.js (client-only registration), and Angular; document knowledge authoring, CLI, asset setup, supported browsers ([browser support](performance.md)) and local hosting. Exact API and commands are pending implementation. See [integration](integration.md).
