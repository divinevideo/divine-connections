# Coding-Box Rules for divinevideo/divine-connections

## Repository Layout

`divine-connections` is a Cloudflare Worker and D1 TypeScript service for opt-in video crossposting: OAuth connections to external platform accounts, per-platform posting preferences, and crosspost jobs.

- `src/`: Worker HTTP, queue and scheduled handlers, OAuth/provider integrations, D1 persistence, and Vitest tests.
- `scripts/`: provider setup, production health scripts, and `node:test` script tests (`scripts/tests/provider-setup.cjs`, `scripts/tests/production-health.cjs`).
- `migrations/`: Cloudflare D1 SQL migrations.
- `wrangler.toml`: Worker bindings and cron triggers.

## Toolchain and Offline Environment

- Node.js 24 with npm (`package-lock.json`), Vitest (`vitest.config.ts`), and `node:test`.
- Phase-1 baseline seeding runs `npm ci --ignore-scripts` and freezes the dependency workspace for Phase-2 offline execution.
- Phase-2 coder turns and declared checks run in a container without direct network access (`enableInternet: false`), each as its own unprivileged Linux user (declared checks as `checker`, UID 1002), over disposable hardlink workspaces so Vitest/Vite cache writes under `node_modules/.vite` succeed cleanly.
- Never invoke `wrangler deploy`, `wrangler dev`, or live provider API calls inside Coding-Box checks.

## Verification Order and Fail-Fast Expectations

Declared checks run in the order listed and stop at the first failure:

1. `typecheck`: `tsc --noEmit` checks TypeScript types across the Worker and tests.
2. `provider-setup`: `node --test scripts/tests/provider-setup.cjs scripts/tests/production-health.cjs` validates operational script contracts.
3. `unit`: `npx vitest run`, with the environment prefix and flags declared in `.coding-box.json`, executes the Vitest suite offline in single-run mode.

`node_modules/.bin` is on `PATH` only for the declared checks, not in a coder turn: use `npx tsc --noEmit` there, and run the `provider-setup` and `unit` commands exactly as `.coding-box.json` declares them. While iterating, narrow `unit` to the affected test file by appending its path to that command (`... npx vitest run ... src/path.test.ts`), then run all three declared checks before finishing.

CI runs the same suite as `npm run test:once` (plain `vitest run`) with Vitest's default 5-second per-test timeout. The `unit` check allows 30 seconds as headroom for the offline container, so a test that needs more than 5 seconds passes here and fails CI: keep tests well under 5 seconds.

## Protected Files and Change Boundaries

- Never edit protected config or migration files (`tsconfig.json`, `vitest.config.ts`, `wrangler.toml`, `migrations/**`) or the shared test helpers named in `protectedTestPaths` to weaken or silence a check; explain any necessary edit in the pull request summary.
- `package.json` and `package-lock.json` are protected too, but in an ordinary box run they cannot be edited at all, and neither can `.coding-box.json` or anything under `.coding-box/`: the dependency baseline is seeded from these files, so a candidate that changes one, or adds another dependency or toolchain pin file (`.npmrc`, `.nvmrc`, `.node-version`, `.tool-versions`, `mise.toml`, a nested `package.json` or lockfile), is not validated and cannot be published. `.github/workflows/**` and `.github/actions/**` cannot be edited either. If the task needs a dependency, npm script, rules or workflow change, say so in the pull request summary and leave it to a maintainer.
- Do not rename, move or delete `.coding-box/rules.md` (it must also stay under 16 KiB) or the two script test files the `provider-setup` check names: `.coding-box.json` pins those paths and a box run cannot change it.
- For `migrations/**` a necessary edit means a new file: schema changes go in a new numbered migration. Never edit, rename or delete an existing one and never drop or alter existing tables (`AGENTS.md`): the D1 database holds live production state and CI applies new migrations to it on merge. A new migration is flagged to the reviewer because `migrations/**` is protected, so say in the pull request summary why the issue needs it.
- Adding new unit or regression test files under `src/` is encouraged and is not blocked by `protectedTestPaths`. Script tests are different: the `provider-setup` check and CI's `test:provider-setup` script run only the two files named above, so add new cases inside those files. A new file under `scripts/tests/` is run by nothing, and one named `*.test.cjs` would be collected by Vitest instead.
- Never log OAuth tokens, refresh tokens, webhook secrets, or signing keys in error messages or test fixtures.
- Use a Conventional Commit pull request title, `type(scope): summary` or `type: summary`, with one of the types `AGENTS.md` allows (`feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `build`, `ci`, `style`, `revert`); `.github/workflows/semantic_pr.yml` checks the title in CI.
