# Reseed Backlog Index

**Baseline Verified Commit (`main`):** `151f1c6` (PRs #1–#15 merged; **0 open PRs** on GitHub as of `2026-12-07`; P2-1 and P2-2 merged, P2-3 not yet merged; CI currently runs `ubuntu-latest` only until `#26` lands `windows-latest`).
**Backlog Drafts:** **24** drafts total — **8 Trivial** (100 pts) | **10 Medium** (150 pts) | **6 High** (200 pts)
**Published Live GitHub Issues (`#16`–`#31`):** **16** issues (**2,050 pts** total: 8 Trivial [800 pts], 7 Medium [1,050 pts], 1 High [200 pts]); with `#31` (`020`) marked **Blocked**, active unblocked live total is **1,850 pts** across **15** issues (`#16`–`#30`).
**File Ownership Rule:** All 24 drafts below have **strictly disjoint** `Files owned` lists (root `package.json` is untouched by all issues; root `README.md` and `packages/core/README.md` are owned solely by `016` / `#29`; `.github/workflows/ci.yml` is owned solely by `011` / `#26`).

---

## Backlog Index

| ID | Title | Complexity | Files Owned | Dependencies | Status | GitHub Issue |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| [001](./001-schema-validation-error-messages.md) | Improve `account.options` and `asset.code` schema validation messages | Trivial | `packages/core/src/schema.ts`, `packages/core/test/manifest.test.ts` | None | Ready (Offline) | [#16](https://github.com/reseed-labs/reseed/issues/16) |
| [002](./002-resolver-reference-error-messages.md) | Clarify cross-resource reference diagnostic messages in `resolver.ts` | Trivial | `packages/core/src/resolver.ts`, `packages/core/test/resolver-diagnostics.test.ts` | None | Ready (Offline) | [#17](https://github.com/reseed-labs/reseed/issues/17) |
| [003](./003-stellar-error-code-table-tests.md) | Add exhaustive error-code & subclass invariant table tests in `@reseed/stellar` | Trivial | `packages/stellar/test/errors.test.ts` | None | Ready (Offline) | [#18](https://github.com/reseed-labs/reseed/issues/18) |
| [004](./004-core-diagnostic-code-table-tests.md) | Add exhaustive core diagnostic & CLI exit-code parity table tests | Trivial | `packages/core/test/diagnostic-codes-table.test.ts` | None | Ready (Offline) | [#19](https://github.com/reseed-labs/reseed/issues/19) |
| [005](./005-friendbot-url-secret-redaction-tests.md) | Expand Friendbot URL validation & secret redaction tests | Trivial | `packages/stellar/test/friendbot.test.ts` | None | Ready (Offline) | [#20](https://github.com/reseed-labs/reseed/issues/20) |
| [006](./006-reset-detector-redaction-tests.md) | Add secret & URL credential redaction regression tests for reset detection | Trivial | `packages/core/test/reset-detector.test.ts` | None | Ready (Offline) | [#21](https://github.com/reseed-labs/reseed/issues/21) |
| [007](./007-cli-validate-plan-json-snapshots.md) | Add offline `--json` output snapshot tests for `validate` and `plan` | Trivial | `apps/cli/test/cli-json-snapshots.test.ts` | None | Ready (Offline) | [#22](https://github.com/reseed-labs/reseed/issues/22) |
| [008](./008-planner-tiebreak-edge-case-tests.md) | Add deterministic Kahn tie-breaking and SAC dependency edge-case tests | Trivial | `packages/core/test/planner.test.ts` | None | Ready (Offline) | [#23](https://github.com/reseed-labs/reseed/issues/23) |
| [009](./009-json-schema-manifest-v1.md) | Publish formal JSON Schema v1 (`schemas/reseed.manifest.v1.schema.json`) and validated examples | Medium | `schemas/reseed.manifest.v1.schema.json`, `examples/manifests/valid-full.json`, `packages/core/test/json-schema-parity.test.ts` | None | Ready (Offline; new schema path `UNVERIFIED`) | [#24](https://github.com/reseed-labs/reseed/issues/24) |
| [010](./010-docs-drift-checker-script.md) | Implement standalone offline doc-drift verification script (`scripts/check-docs-drift.mjs`) | Medium | `scripts/check-docs-drift.mjs`, `test/docs-drift.test.ts` | None | Ready (Offline; new script path `UNVERIFIED`) | [#25](https://github.com/reseed-labs/reseed/issues/25) |
| [011](./011-windows-path-handling.md) | Add cross-platform / Windows path normalization helper, Windows CI job, tests, and CLI path docs | Medium | `apps/cli/src/paths.ts`, `apps/cli/test/windows-paths.test.ts`, `docs/cli-usage.md`, `.github/workflows/ci.yml` | None | Ready (Offline + Windows CI) | [#26](https://github.com/reseed-labs/reseed/issues/26) |
| [012](./012-checkpoint-state-store-edge-cases.md) | Add checkpoint I/O edge-case tests for `readCheckpointJsonFile` and `writeCheckpointJsonFile` | Medium | `apps/cli/test/checkpoint-io-edge-cases.test.ts` | None | Ready (Offline) | [#27](https://github.com/reseed-labs/reseed/issues/27) |
| [013](./013-github-action-input-validation.md) | Add composite GitHub Action with strict input validation and offline tests | Medium | `.github/actions/reseed-validate/action.yml`, `scripts/validate-action-inputs.mjs`, `test/github-action-inputs.test.ts` | None | Needs maintainer input; Action path/spec `UNVERIFIED` | Not created |
| [014](./014-compat-canary-workflow.md) | Add scheduled compatibility canary workflow & offline drift precheck | Medium | `.github/workflows/compat-canary.yml`, `scripts/check-sdk-compat.mjs`, `test/compat-canary.test.ts` | None | Needs maintainer input; canary matrix `UNVERIFIED` | Not created |
| [015](./015-recipes-with-offline-ci-tests.md) | Add reusable manifest recipes with offline CI validation suite | Medium | `examples/recipes/asset-and-sac.manifest.json`, `examples/recipes/README.md`, `test/recipes-ci.test.ts` | None | Ready (Offline; new `examples/recipes/` path `UNVERIFIED`) | [#28](https://github.com/reseed-labs/reseed/issues/28) |
| [016](./016-sync-docs-post-p2-1-p2-2.md) | Sync root/package READMEs and core reference docs with P2-1 & P2-2 | Medium | `README.md`, `packages/core/README.md`, `packages/stellar/README.md`, `docs/manifest-specification.md`, `docs/quickstart-ci.md` | None | Ready (Offline) | [#29](https://github.com/reseed-labs/reseed/issues/29) |
| [017](./017-cross-package-redaction-fuzz-matrix.md) | Add cross-package secret redaction matrix tests (`core`, `stellar`, `cli`) | Medium | `packages/stellar/test/rpc-redaction.test.ts`, `packages/core/test/redaction-matrix.test.ts`, `apps/cli/test/cli-redaction.test.ts` | None | Ready (Offline) | [#30](https://github.com/reseed-labs/reseed/issues/30) |
| [018](./018-cli-apply-json-snapshots-post-p2-3.md) | Add `--json` output snapshots & documentation for `reseed apply` and deprecated `reseed seed` | Medium | `apps/cli/test/apply-json-snapshots.test.ts`, `apps/cli/README.md` | P2-3 | Blocked until P2-3 merges (`apply` JSON fields `UNVERIFIED`) | Not created |
| [019](./019-atomic-checkpoint-promotion-state-store-recovery.md) | Harden transactional checkpoint staging, promotion & interrupted-state recovery edge cases | High | `apps/cli/src/io.ts`, `apps/cli/test/checkpoint-promotion-recovery.test.ts`, `docs/adr/0007-ledger-as-source-of-truth.md` | P2-3 | Blocked until P2-3 merges (P2-3 state-store `UNVERIFIED`) | Not created |
| [020](./020-stellar-data-and-claimable-xdr-builders.md) | [Blocked] Add `DataEntry` (`manageData`) and `ClaimableBalanceEntry` XDR codecs & unsigned builders in `@reseed/stellar` | High | `packages/stellar/src/xdr.ts`, `packages/stellar/src/transactions.ts`, `packages/stellar/src/index.ts`, `packages/stellar/test/data-and-claimable.test.ts` | P2-3, ADR-0008 / ADR-0009 | Blocked until P2-3 & consumer ADRs land (no consumer on `main@151f1c6`) | [#31](https://github.com/reseed-labs/reseed/issues/31) |
| [021](./021-classic-data-entry-resource-handler.md) | Add classic `accounts[].data` (`manageData`) manifest, reconciler & executor resource handler | High | `packages/core/src/handlers/data-entry.ts` (`UNVERIFIED`), `packages/core/test/data-entry-handler.test.ts`, `docs/adr/0008-classic-data-entries.md` | P2-3, `020` | Blocked until P2-3 merges (executor handler path `UNVERIFIED`) | Not created |
| [022](./022-classic-claimable-balance-resource-handler.md) | Add classic `claimableBalances[]` resource handler & balance-ID reconciliation | High | `packages/core/src/handlers/claimable-balance.ts` (`UNVERIFIED`), `packages/core/test/claimable-balance-handler.test.ts`, `docs/adr/0009-claimable-balances.md` | P2-3, `020` | Blocked until P2-3 merges; needs input (handler path & DSL `UNVERIFIED`) | Not created |
| [023](./023-classic-signer-threshold-inflation-convergence.md) | Complete signer rotation, threshold ordering & `inflationDest` drift convergence | High | `packages/core/src/reconciler.ts`, `packages/core/test/reconciler.test.ts`, `packages/core/test/signer-threshold-convergence.test.ts`, `docs/adr/0010-signer-convergence.md` | P2-3 | Blocked until P2-3 merges | Not created |
| [024](./024-quickstart-recipes-e2e-ci.md) | Add live Quickstart E2E CI tests for multi-layer `reseed apply` recipes | High | `test/e2e/recipes-apply.e2e.ts`, `test/e2e/quickstart-harness.ts`, `examples/recipes/multisig-rotation.manifest.json` | P2-3, `015` | Blocked until P2-3 merges (**Quickstart** / Docker required) | Not created |

---

## Blocked until P2-3 merges

As of `main@151f1c6`, P2-3 (`packages/core` execution engine and `apps/cli` `reseed apply` / deprecated `seed` alias) has not merged into `main` (exact P2-3 file paths such as a core executor module or state store are **`UNVERIFIED`** until the P2-3 PR lands). To avoid merge conflicts and prematurely assuming unmerged contracts, the following areas and **6 backlog issues** are held back until P2-3 merges:

- **Avoided in-progress P2-3 files / areas (unowned by unblocked Wave issues):**
  - `packages/core` execution engine (`executor.ts` / `reconciler.ts` execution convergence)
  - `apps/cli/src/cli.ts`, `apps/cli/src/parser.ts`, `apps/cli/src/seed-helpers.ts`, `apps/cli/src/index.ts`, `apps/cli/src/exit-codes.ts`, `apps/cli/src/io.ts` (checkpoint staging/promotion hooks)
  - `apps/cli/test/cli.test.ts` and `test/e2e/quickstart-reset-recovery.e2e.ts`
- **Blocked Issues Waiting on P2-3:**
  - **[018](./018-cli-apply-json-snapshots-post-p2-3.md)** (`Medium`): `--json` output snapshots & `apps/cli/README.md` updates for `reseed apply` and deprecated `reseed seed`.
  - **[019](./019-atomic-checkpoint-promotion-state-store-recovery.md)** (`High`): Two-phase staged checkpoint promotion and interrupted execution recovery edge cases (`apps/cli/src/io.ts`).
  - **[021](./021-classic-data-entry-resource-handler.md)** (`High`, also depends on `020`): `accounts[].data` (`manageData`) resource handler in `@reseed/core`.
  - **[022](./022-classic-claimable-balance-resource-handler.md)** (`High`, also depends on `020`): `claimableBalances[]` resource handler in `@reseed/core`.
  - **[023](./023-classic-signer-threshold-inflation-convergence.md)** (`High`): Signer rotation/lockout ordering and `inflationDest` drift reconciliation in `packages/core/src/reconciler.ts`.
  - **[024](./024-quickstart-recipes-e2e-ci.md)** (`High`, also depends on `015`, **Quickstart**): Live disposable Quickstart E2E CI for `reseed apply` recipes.
