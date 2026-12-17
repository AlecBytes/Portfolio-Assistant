# Contributing

## Setup

Use the Node version in [.nvmrc](.nvmrc); 22.13 or later and 26 also work. npm is the package manager.

```sh
npm ci
npx playwright install chromium
```

## Scripts

| Command                  | What it does                                                              |
| ------------------------ | ------------------------------------------------------------------------- |
| `npm run dev`            | Serves the demo with live reload                                          |
| `npm run build`          | Builds the library into `dist/` and the demo into `examples/demo/dist/`   |
| `npm run preview`        | Serves the built demo                                                     |
| `npm test`               | Runs unit tests                                                           |
| `npm run test:e2e`       | Runs browser tests against the built demo; run `npm run build:demo` first |
| `npm run lint`           | Runs ESLint                                                               |
| `npm run typecheck`      | Type-checks each part of the source with its own allowed globals          |
| `npm run format`         | Formats code and config                                                   |
| `npm run verify:package` | Packs the built library and tests it in an empty project                  |
| `npm run check`          | Runs everything CI runs except the browser tests                          |

`verify:package` installs the packed library's dependencies from the npm registry, so it needs network access.

## Pull requests

- Keep each pull request to one issue and link it.
- Run `npm run check` and `npm run test:e2e` before opening it.
- Update the affected [docs](docs/README.md) in the same pull request. Record significant decisions, and any departure from the [roadmap](https://github.com/AlecBytes/Portfolio-Assistant/issues/1), in [docs/decisions](docs/decisions/README.md).
- Use only fictional people in examples and tests. Never commit keys, real profile data or chat logs.

When changing the version, update both `package.json` and `src/core/version.ts`. A test checks that they match.
