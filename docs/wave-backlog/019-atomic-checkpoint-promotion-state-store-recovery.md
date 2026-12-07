# 019: Harden Transactional Checkpoint Staging, Promotion & Interrupted-State Recovery Edge Cases (Post-P2-3)

## Goal / why it matters
ADR-0007 D5 mandates that under `--accept-reset` (or multi-wave `reseed apply`), Reseed preserves the pre-reset checkpoint on disk until full ledger convergence and post-run RPC verification succeed, promoting the replacement checkpoint atomically only at the end. Any edge-case crash, mid-write error, stale temp file cleanup, cross-filesystem rename limitation, or incomplete RPC verification must leave the prior baseline byte-for-byte intact without losing durable transaction-evidence records (`UNVERIFIED` P2-3 state-store layout).

## Context (links to ADRs, docs, source files)
- Execution governance: [ADR-0007 §2 D5, §4, §7 Criteria 5–8](../adr/0007-ledger-as-source-of-truth.md)
- Checkpoint I/O: [apps/cli/src/io.ts](../../apps/cli/src/io.ts) (`readCheckpointJsonFile`, `writeCheckpointJsonFile`)
- Reset detector: [packages/core/src/reset-detector.ts](../../packages/core/src/reset-detector.ts)
- `UNVERIFIED`: P2-3 execution evidence / staged checkpoint interface in `packages/core` and `apps/cli` (`cli.ts` / `state-store`) is not yet merged on `main`.
- Behavior source: [Stellar RPC `getLatestLedger` & `getTransaction`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLatestLedger)

## Acceptance criteria (testable, checkbox list)
- [ ] `apps/cli/src/io.ts` implements explicit two-phase staged checkpoint helpers (staging temp file in destination dir with `0600` mode, clean rollback/discard helper on failed/inconclusive verification, stale `.tmp-*` resilience, and zero cross-device fallback bugs).
- [ ] `apps/cli/test/checkpoint-promotion-recovery.test.ts` simulates mid-execution failures, interrupted runs, incomplete RPC verification (`unknown` blocking states), and `--accept-reset` aborts, asserting the original checkpoint file remains byte-for-byte unchanged (`sha256` equality) while successful convergence promotes atomically.
- [ ] Preserves secret sanitization (`sanitizeCliText`) across any recovery/state diagnostics.
- [ ] Documents verified atomic-promotion and state-store edge behavior in [docs/adr/0007-ledger-as-source-of-truth.md](../adr/0007-ledger-as-source-of-truth.md) (appending implementation notes without weakening D1–D5).
- [ ] `npm run check` and `npm run build` pass completely offline.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `apps/cli/src/io.ts`
- `apps/cli/test/checkpoint-promotion-recovery.test.ts`
- `docs/adr/0007-ledger-as-source-of-truth.md`

**Must NOT touch:**
- `apps/cli/src/paths.ts`, `apps/cli/src/cli.ts`, `apps/cli/test/checkpoint-io-edge-cases.test.ts`, `packages/core/src/reset-detector.ts`

## Independent? (yes/no; if no, name the dependency issue)
no — Blocked until P2-3 (`packages/core` executor and `reseed apply`) merges into `main`.

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run apps/cli/test/checkpoint-promotion-recovery.test.ts
npm run check
npm run build
```

## Out of scope
- Changing core reset-detection invariants in `packages/core/src/reset-detector.ts`
- Storing secret seeds or private keys inside checkpoint/state files

## Complexity: High, with a one-line rationale
Involves transactional filesystem recovery primitives, failure-injection integration tests, and ADR-0007 alignment notes across 3 files (~1–2 days).

## Suggested labels
`complexity: high`, `area: cli`, `area: testing`
