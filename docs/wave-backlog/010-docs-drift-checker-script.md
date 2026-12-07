# 010: Implement Standalone Offline Doc-Drift Verification Script (`scripts/check-docs-drift.mjs`)

## Goal / why it matters
Repository audit on `main` (`151f1c6`) revealed real doc drift: `README.md`, `packages/core/README.md`, `docs/manifest-specification.md`, and `docs/cli-usage.md` still claim P2-1/P2-2 features (`inflationDest` decoding, signing, RPC submission) do not exist, and `docs/quickstart-ci.md` still reports `14 test files / 112 tests` instead of `15 test files / 123 tests`. An automated offline doc-drift script (`UNVERIFIED`: no `scripts/` directory or doc-drift script exists yet) prevents future docs from going stale silently without modifying shared root `package.json`.

## Context (links to ADRs, docs, source files)
- CLI option & exit code sources of truth: [apps/cli/src/parser.ts](../../apps/cli/src/parser.ts), [apps/cli/src/exit-codes.ts](../../apps/cli/src/exit-codes.ts)
- Governance test pattern: [test/governance-boundaries.test.ts](../../test/governance-boundaries.test.ts)
- `UNVERIFIED`: `scripts/check-docs-drift.mjs` does not exist yet on `main`.
- Behavior source: [Stellar RPC API Reference](https://developers.stellar.org/docs/data/apis/rpc)

## Acceptance criteria (testable, checkbox list)
- [ ] `scripts/check-docs-drift.mjs` runs standalone via `node scripts/check-docs-drift.mjs` and validates offline:
  - Every relative Markdown link across `README.md`, `AGENTS.md`, `docs/**/*.md`, `packages/*/README.md`, and `apps/*/README.md` resolves to a real file on disk.
  - CLI command names (`SUPPORTED_CLI_COMMANDS`) and exit codes (`0..7`) match `apps/cli/src/parser.ts` and `apps/cli/src/exit-codes.ts`.
  - No documentation claims Horizon usage or embeds the refused mainnet passphrase.
- [ ] `test/docs-drift.test.ts` exercises positive and negative fixture cases for the doc-drift checker offline (without breaking while docs sync issue `016` updates existing stale prose separately, and without editing root `package.json`).
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` passes cleanly.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `scripts/check-docs-drift.mjs`
- `test/docs-drift.test.ts`

**Must NOT touch:**
- `package.json`, `README.md`, `docs/manifest-specification.md`, `docs/quickstart-ci.md`, `packages/core/README.md`, `packages/stellar/README.md`, `apps/cli/README.md`, `.github/workflows/ci.yml`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
node scripts/check-docs-drift.mjs
npx vitest run test/docs-drift.test.ts
npm run check
```

## Out of scope
- Editing root `package.json` or CI workflows (run `node scripts/check-docs-drift.mjs` standalone to avoid shared-file contention)
- Rewriting stale prose in `README.md`, `docs/*.md`, or package READMEs (owned by issue `016`)
- Adding network link crawling (`http`/`https` external link checks remain out of scope for offline CI)

## Complexity: Medium, with a one-line rationale
Builds a reusable standalone Node verification script and unit test fixtures across 2 new files (~0.5 day).

## Suggested labels
`documentation`, `complexity: medium`, `area: testing`, `area: ci`
