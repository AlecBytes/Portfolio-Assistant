# ADR 0002: Framework-independent reusable package

Status: Accepted as MVP planning direction; package layout/name and license pending verification.

## Context
The first consumer is AlecBytes' portfolio, but the engine should be usable on other developers' sites with different frameworks and content.

## Decision
Separate repository/package, strict TypeScript ESM core, optional Lit Web Component and Node-only compiler entry. Consumer owns real profile, branding and assets. Standalone demo and fixtures use a fictional profile. Use a simple package layout unless workspace benefits justify additional complexity.

## Consequences
Reusable library, independent versioning, framework portability and clear privacy boundary. Adds package/asset integration, compatibility tests and release maintenance. Document SSR-safe imports and version pinning.

## Alternatives
Embed all logic directly in portfolio (simpler initially, tightly coupled); React-only widget (less portable); headless-only library (more work for consumers). See [architecture](../architecture.md), [distribution](../distribution.md).
