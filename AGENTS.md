# AGENTS

Team rules for AI coding agents. `CLAUDE.md` imports this file. Lints and tests (`bun run quality:check --base main` and `bun run quality:test`) enforce mechanical rules; this file holds only judgment rules.

If `AGENTS.local.md` exists at the repo root, read it once per session. It extends these rules and never overrides them.

## Judgment rules

- Start new plugins from the existing plugin scaffold.
- Clone pro plugins under `packages/plugins/` or `packages/pro-plugins/` as standalone git checkouts.
- Frontend code uses Ant Design v5 components and conventions (https://ant.design/llms.txt).
- Wrap user-facing strings in `t()` / `useTranslation()`.
- Add no abstraction, error-handling layer, or feature flag the task does not need.
- New tables, columns, and indexes sync automatically on `yarn nocobase upgrade`. Write a migration under `src/server/migrations/` only for changes to existing data or columns.

## Tests

- One file: `yarn test <path>` (client or server) or `bunx vitest run -c vitest.demo.config.ts` (Fenbase demo and Convex backend).
- Run server tests one file at a time; concurrent runs share a database and interfere.
