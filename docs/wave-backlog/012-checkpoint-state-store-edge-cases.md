# 012: Add Checkpoint I/O Edge-Case Tests for `readCheckpointJsonFile` and `writeCheckpointJsonFile`

## Goal / why it matters
`apps/cli/src/io.ts` enforces strict `LedgerCheckpoint` validation and atomic `0600` temp-file writes via `readCheckpointJsonFile` and `writeCheckpointJsonFile`, yet `apps/cli/test/cli.test.ts` does not directly exercise edge cases such as UTF-8 BOMs, corrupt JSON types (`ledgerSequence` float/NaN, `oldestLedger < 0`), valid non-mainnet network/passphrase mismatches, or symlink/directory write refusals. *(No separate Phase 2 execution `state-store` module exists on `main@151f1c6`; keeping this issue focused strictly on `apps/cli/src/io.ts` tests preserves one concern per PR while P2-1/P2-2 doc sync lives in issue `016`.)*

## Context (links to ADRs, docs, source files)
- Checkpoint I/O module (read-only here): [apps/cli/src/io.ts](../../apps/cli/src/io.ts) (`readCheckpointJsonFile`, `writeCheckpointJsonFile`, `CliOperationError`)
- Reset detector: [packages/core/src/reset-detector.ts](../../packages/core/src/reset-detector.ts)
- Related ADRs: [ADR-0006](../adr/0006-deterministic-identity.md), [ADR-0007](../adr/0007-ledger-as-source-of-truth.md)
- Behavior source: [Stellar RPC `getLatestLedger`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLatestLedger)

## Acceptance criteria (testable, checkbox list)
- [ ] `apps/cli/test/checkpoint-io-edge-cases.test.ts` thoroughly tests `readCheckpointJsonFile` and `writeCheckpointJsonFile` edge cases: UTF-8 BOM inputs, negative/float/NaN `ledgerSequence` & `oldestLedger`, empty `ledgerId`, network/passphrase cross-network mismatch (`testnet` + `Standalone` passphrase), symlink destination refusal, directory destination refusal, atomic overwrite preservation on invalid input, and strict `0600` mode check on POSIX.
- [ ] Verifies zero secret leakage (`S...`, credentials) in thrown `CliOperationError` messages and keeps existing checkpoint test helpers isolated from `apps/cli/src/io.ts`.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` passes completely offline.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `apps/cli/test/checkpoint-io-edge-cases.test.ts`

**Must NOT touch:**
- `apps/cli/src/io.ts`, `packages/core/src/reconciler.ts`, `README.md`, `packages/core/README.md`, `docs/manifest-specification.md`, `docs/quickstart-ci.md`, `packages/stellar/README.md`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run apps/cli/test/checkpoint-io-edge-cases.test.ts test/governance-boundaries.test.ts
npm run check
```

## Out of scope
- Modifying `apps/cli/src/io.ts` (deferred to post-P2-3 issue `019`)
- Syncing `README.md` or `packages/core/README.md` (moved to issue `016` for single-concern PRs)
- Implementing execution evidence state persistence (`state-store`) or `reseed apply`

## Complexity: Medium, with a one-line rationale
Covers exhaustive filesystem, symlink, atomic-write, BOM, and cross-network schema edge cases for checkpoint I/O in a dedicated test suite (~0.5 day).

## Suggested labels
`complexity: medium`, `area: cli`, `area: testing`
