# Coding-Box Rules for divinevideo/divine-connections

## Repository Layout

`divine-connections` is a Cloudflare Worker and D1 TypeScript service managing cross-platform social connections and scheduled sync jobs.

- `src/`: Worker HTTP/scheduled handlers, OAuth/provider integrations, D1 persistence, and Vitest tests.
- `scripts/`: provider setup, production health scripts, and `node:test` script tests (`scripts/tests/provider-setup.cjs`, `scripts/tests/production-health.cjs`).
- `migrations/`: Cloudflare D1 SQL migrations.
- `wrangler.toml`: Worker bindings and cron triggers.

## Toolchain and Offline Environment

- Node.js 24 with npm (`package-lock.json`), Vitest (`vitest.config.ts`), and `node:test`.
- Phase-1 baseline seeding runs `npm ci --ignore-scripts` and freezes the dependency workspace for Phase-2 offline execution.
- Phase-2 coder turns and declared checks run completely offline (`enableInternet: false`) as unprivileged Linux users (`checker` UID 1002) over disposable hardlink workspaces so Vitest/Vite cache writes under `node_modules/.vite` succeed cleanly.
- Never invoke `wrangler deploy`, `wrangler dev`, or live provider API calls inside Coding-Box checks.

## Verification Order and Fail-Fast Expectations

Declared checks run in fastest-first order and stop at the first failure:

1. `typecheck`: `tsc --noEmit` checks TypeScript types across the Worker and tests.
2. `provider-setup`: `node --test scripts/tests/provider-setup.cjs scripts/tests/production-health.cjs` validates operational script contracts.
3. `unit`: `vitest run` executes the Vitest suite offline in single-run mode.

While iterating, narrow to the affected test file (`vitest run src/path.test.ts`), then run all three declared checks before finishing.

## Protected Files and Change Boundaries

- Never edit protected config or migration files (`package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `wrangler.toml`, `migrations/**`) or the shared test helpers named in `protectedTestPaths` to weaken or silence a check; explain any necessary edit in the pull request summary.
- Adding new unit or regression test files under `src/` or `scripts/tests/` is encouraged and is not blocked by `protectedTestPaths`.
- Never log OAuth tokens, refresh tokens, webhook secrets, or signing keys in error messages or test fixtures.
- Follow Conventional Commit titles (`feat:`, `fix:`, `chore:`, `refactor:`, `test:`, `docs:`) because `.github/workflows/semantic_pr.yml` enforces semantic pull request titles in CI.
