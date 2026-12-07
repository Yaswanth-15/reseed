# 013: Add Composite GitHub Action with Strict Input Validation and Offline Tests

## Goal / why it matters
Teams integrating Reseed into GitHub Actions CI need a reusable wrapper for offline `validate`/`plan` (and optional `--rpc-url` `verify`) with fail-fast input validation before invoking the Node CLI. Currently no GitHub Action exists in the repository (`UNVERIFIED` target path `.github/actions/reseed-validate/action.yml`), and unsafe user inputs (e.g., `mainnet`, Horizon URLs, or credentials embedded in `rpc-url`) must be rejected cleanly with zero secret leakage.

## Context (links to ADRs, docs, source files)
- Existing workflows (read-only context): [.github/workflows/ci.yml](../../.github/workflows/ci.yml), [.github/workflows/e2e-quickstart.yml](../../.github/workflows/e2e-quickstart.yml)
- CLI interface: [apps/cli/src/parser.ts](../../apps/cli/src/parser.ts)
- Network guardrails: [packages/stellar/src/networks.ts](../../packages/stellar/src/networks.ts), [AGENTS.md](../../AGENTS.md)
- `UNVERIFIED`: No `.github/actions/` directory or `action.yml` specification exists yet; exact Action input/output schema needs maintainer confirmation.
- Behavior source: [Stellar Networks & RPC Endpoints](https://developers.stellar.org/docs/networks)

## Acceptance criteria (testable, checkbox list)
- [ ] `.github/actions/reseed-validate/action.yml` defines a composite GitHub Action supporting `command` (`"validate" | "plan"` default `"validate"`), `manifest`, `working-directory`, and `json` (`"true" | "false"`).
- [ ] `scripts/validate-action-inputs.mjs` validates inputs before invoking CLI: rejects empty `manifest`, refuses path traversal outside `working-directory` (or NUL bytes), rejects non-boolean `json`, and rejects unsupported `command` values (`apply`/`seed` until P2-3 + explicit secret policy).
- [ ] `test/github-action-inputs.test.ts` parses `action.yml` and runs `validate-action-inputs.mjs` across valid and invalid inputs offline.
- [ ] Action contains zero hardcoded secrets, zero mainnet references, and passes `npm run check`.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `.github/actions/reseed-validate/action.yml`
- `scripts/validate-action-inputs.mjs`
- `test/github-action-inputs.test.ts`

**Must NOT touch:**
- `.github/workflows/ci.yml`, `.github/workflows/e2e-quickstart.yml`, `apps/cli/**`, `packages/**`, `package.json`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run test/github-action-inputs.test.ts
npm run check
```

## Out of scope
- Passing live secret seeds (`RESEED_TEST_SEED`) or executing `reseed apply` inside the GitHub Action
- Publishing the Action to GitHub Marketplace

## Complexity: Medium, with a one-line rationale
Creates a new GitHub composite Action, standalone Node input validator, and offline unit test suite across 3 files (~0.5–1 day).

## Suggested labels
`documentation`, `complexity: medium`, `area: ci`, `area: testing`
