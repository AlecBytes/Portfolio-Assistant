# Contributing

## Setup

Use the Node version in [.nvmrc](.nvmrc); 22.13 or later and 26 also work. npm is the package manager.

```sh
npm ci
npx playwright install chromium firefox webkit
```

## Scripts

| Command                  | What it does                                                              |
| ------------------------ | ------------------------------------------------------------------------- |
| `npm run dev`            | Serves the demo with live reload                                          |
| `npm run build`          | Builds the library into `dist/`, prepares the demo's model files and vectors, and builds the demo into `examples/demo/dist/` |
| `npm run preview`        | Serves the built demo                                                     |
| `npm test`               | Runs unit tests                                                           |
| `npm run test:model`     | Runs the real embedding model in Node; run `npm run build` first          |
| `npm run test:e2e`       | Runs browser tests in Chromium, Firefox and WebKit against the built demo, the component test pages and a site built from the packed package; run `npm run build` first |
| `npm run evaluate`       | Runs the retrieval evaluation with the real model and writes [docs/evaluation-results.md](docs/evaluation-results.md); run `npm run build` first |
| `npm run compare:models` | Compares other embedding models with the current engine ([ADR 0010](docs/decisions/0010-keep-minilm.md)); downloads them from huggingface.co first |
| `npm run measure:assets` | Prints the size of each part of the built demo, raw and compressed       |
| `npm run lint`           | Runs ESLint                                                               |
| `npm run typecheck`      | Type-checks each part of the source with its own allowed globals          |
| `npm run format`         | Formats code and config                                                   |
| `npm run verify:package` | Packs the built library and tests it in an empty project                  |
| `npm run check`          | Runs everything CI runs except the browser tests                          |

`verify:package` and the browser tests' consumer site install the packed library's dependencies from the npm registry, so they need network access or npm's cache. The first `npm run build` downloads the 23 MB embedding model from huggingface.co into `node_modules/.cache/portfolio-assistant`; later builds reuse it. `npm run dev` needs a build first, for the demo's model files.

## Pull requests

- Keep each pull request to one issue and link it.
- Run `npm run check` and `npm run test:e2e` before opening it.
- Update the affected [docs](docs/README.md) in the same pull request. Record significant decisions, and any departure from the [roadmap](https://github.com/AlecBytes/Portfolio-Assistant/issues/1), in [docs/decisions](docs/decisions/README.md).
- Use only fictional people in examples and tests. Never commit keys, real profile data or chat logs.

When changing the version, update both `package.json` and `src/core/version.ts`. A test checks that they match.
