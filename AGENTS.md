# Agent instructions

Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, scripts and pull request rules, and [docs/architecture.md](docs/architecture.md) before changing structure.

Constraints that must hold:

- `src/core` uses no DOM, Node, network or model APIs, and imports nothing from `ui`, `worker` or `build`.
- Only `src/ui/define.ts` registers a custom element on import. A new module with import side effects must be added to `sideEffects` in `package.json`.
- No runtime requests to third parties, and no telemetry. Model and WASM files are same-origin assets, never bundled into JavaScript.
- Answers come only from approved content. Do not add generated text.
- Examples and tests use fictional people. No secrets, personal facts or real chat logs.
- Do not publish to npm or remove `"private": true` without the owner's approval.

Before finishing, run `npm run check` and `npm run test:e2e`.
