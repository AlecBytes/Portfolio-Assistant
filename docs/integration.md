# Consumer integration

## Generic integration (planned)
1. Install version-pinned package (local tarball/tagged release during beta; npm after approval).
2. Create and review public JSON entries per [knowledge base](knowledge-base.md).
3. Run build CLI to validate, compile and embed; stage data/model/runtime assets together on the website origin.
4. Import headless API or explicitly register custom element on client; pass config/data and asset base path. For SSR frameworks avoid importing browser-only registration on server.
5. Customize theme, suggested questions and source links; verify keyboard/mobile and lexical fallback.
6. Run production network/privacy tests; rebuild whenever source data/model configuration changes.

Exact API examples and commands will be added after implementation. A consumer must not need any inference keys or service accounts.

## First production consumer: AlecBytes portfolio
Tracked in [AlecBytes/portfolio#24](https://github.com/AlecBytes/portfolio/issues/24). The website is a Next.js/React app; preserve its visual identity and dedicated /chatbot route rather than redesigning navigation or introducing a global popup. The real profile belongs in that repository. Derive approved content from current public résumé, project pages and verified source links; owner reviews before deployment. Distinguish experience types and planned versus shipped features. Do not copy confidential employer information or personal/private facts.

Use the package's client-only integration and content-hash build pipeline. Ensure direct visits/hydration work, no former chatbot endpoint requests, no runtime external model hosts, and no chat data captured by site analytics. Test unrelated routes and preserve demo rewrites. Remove the maintenance notice and legacy chatbot rewrite/env dependency only after replacement verification; retain rollback plan. No new OpenAI or Supabase credentials. Outstanding legacy exposure remediation is separate; do not delete old services/repos or rotate credentials without owner approval. Close old issues only after their respective requirements are verified.

## Failure and rollback
Lexical path remains useful when semantic assets are unavailable. Keep previous known-good version/config/assets available for rollback; if migration fails, preserve a maintenance/fallback page rather than routing to a broken or insecure service. Report content freshness and browser limitations honestly.
