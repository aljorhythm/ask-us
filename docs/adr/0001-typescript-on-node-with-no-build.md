# 1. TypeScript on Node with no build, and Postgres

Date: 2026-12-27

## Status

Accepted

## Context

An app adds ask-us with an import and a few lines of configuration, and runs its own copy. The design already settles on a
TypeScript package and Postgres only. What's left is how the code is run and tested.

## Decision

- Node runs the TypeScript directly, so there is no build while developing. Types that need a build step (enums,
  namespaces) are not allowed, and `tsc` checks the rest.
- npm, with one `package.json`: the service and the client are one package.
- vitest for tests, with PGlite, a Postgres in memory, where a database is needed.
- `private: true` in `package.json` until the first release, so it can't be published by accident.

## Consequences

- Node doesn't run TypeScript from inside `node_modules`, so what an app installs is JavaScript and types, which `tsc` writes to
  `dist/` when the package is packed or installed from git. Nothing here runs from `dist/`.
- PGlite is one connection. Two writers at once have to be tested against a real Postgres.
