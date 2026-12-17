# ADR 0003: Package scaffold and tooling

Status: Accepted. Implemented in issue #2.

## Context
[ADR 0002](0002-reusable-package.md) calls for a simple, framework-independent package and leaves its layout, name and license to be settled. The scaffold also needs enforceable component boundaries and pinned tools.

## Decision
- **Single package, not a workspace.** Four ESM entry points: the headless core, `/ui`, `/ui/define` and `/build`. The command-line tool is `portfolio-assistant`.
- **Two UI entry points.** `/ui` has no side effects. `/ui/define` registers the element and is listed in `sideEffects`, so bundlers keep it.
- **`/build` is exported only under the `node` condition.** Importing it in a browser bundle fails at build time.
- **Boundaries are checked by tools.** Each implemented source folder has a `tsconfig.json` listing only the globals it may use, and ESLint blocks core from importing the other folders.
- **The packed package is tested.** `npm run verify:package` installs the tarball in an empty project, imports core with browser and network globals trapped, checks types, and confirms that only `/ui/define` registers an element.
- **Vite builds the JavaScript and `tsc` emits the types.** Output is ESM only and unminified. Lit stays an external dependency.
- **Node 22.13+, 24 and 26 are supported.** Development uses the version in `.nvmrc`; CI tests all three lines.
- **TypeScript 6.0 rather than 7.** typescript-eslint 8.76 supports only versions below 6.1.
- **MIT license**, confirmed by the owner.
- **`"private": true` in `package.json`** prevents accidental publishing and still allows `npm pack`.

## Consequences
Consumers minify their own bundles. Revisit the TypeScript version when typescript-eslint supports 7. Remove `"private": true` only when the owner approves a release (issue #10).

The scaffold leaves some parts to later issues: `src/worker` holds only a note until #5, the Web Component is a placeholder until #7, and the command-line tool has only `--help` and `--version` until #3.

## Alternatives
An npm workspace (more tooling for the same isolation); one UI entry point that registers on import (prevents using the class without registration); TypeScript 7 without type-aware linting (loses checks such as unhandled promises).
