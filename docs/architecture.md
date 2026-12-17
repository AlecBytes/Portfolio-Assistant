# Architecture

## Structure

| Path            | Role                                               | May use                  |
| --------------- | -------------------------------------------------- | ------------------------ |
| `src/core`      | Headless engine                                    | Standard JavaScript only |
| `src/ui`        | Lit Web Component and its registration             | DOM, core                |
| `src/worker`    | Semantic search worker (reserved for issue #5)     | Worker APIs, core        |
| `src/build`     | Command-line tool and build-time code              | Node, core               |
| `examples/demo` | Static demo with a fictional profile               | DOM, UI                  |
| `tests`         | Unit tests (Vitest) and browser tests (Playwright) |                          |

Each existing source folder has its own `tsconfig.json` listing only the globals it may use, so using `document` or `process` in core fails type-checking. ESLint blocks core from importing the other folders.

`npm run verify:package` checks the built package from outside: it installs the tarball in an empty project, imports core in Node with browser and network globals trapped, checks types, and bundles each browser entry point to confirm that only `ui/define` registers an element.

## Decisions

- **Single package, not a workspace.** Separate entry points give the same isolation with less tooling.
- **Vite builds the JavaScript, `tsc` emits the types.** Output is ESM only and unminified; consumers minify their own bundles. Lit stays an external dependency.
- **Two UI entry points.** `ui` has no side effects. `ui/define` registers the element and is listed in `sideEffects`, so bundlers keep it.
- **`build` is exported only under the `node` condition.** Importing it in a browser bundle fails at build time.
- **Node 22.13+, 24 and 26 are supported; development uses 24.** CI tests all three.
- **TypeScript 6.0 rather than 7.** typescript-eslint 8.76 supports TypeScript below 6.1 only. Revisit when it supports 7.
- **`"private": true` in `package.json`.** It prevents accidental publishing and still allows `npm pack`. Remove it only when the owner approves a release (issue #10).
- **MIT license**, confirmed by the owner.
- **CI uses a read-only token and actions pinned to commit hashes.**

## Roadmap deviations

None in architecture. These parts are intentionally left to later issues:

- `src/worker` contains only a note until issue #5.
- The Web Component is a placeholder until issue #7.
- The command-line tool has only `--help` and `--version` until issue #3, which also defines the knowledge base format and its fictional sample. For now the demo contains only a fictional name.
