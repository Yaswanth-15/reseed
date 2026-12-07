# 006: Add Secret & URL Credential Redaction Regression Tests for Reset Detection

## Goal / why it matters
When `inspectNetworkForReset()` (`packages/core/src/reset-detector.ts`) encounters RPC transport failures on `getNetwork`, `getLatestLedger`, or `getHealth`, it wraps error details into `ResetDetectionResult.summary` and `diagnostics[].message` via `sanitizeErrorMessage`. Existing tests in `packages/core/test/reset-detector.test.ts` do not verify that embedded `S...` seeds, Bearer tokens, or credentialed URLs injected by failed RPC providers are stripped cleanly.

## Context (links to ADRs, docs, source files)
- Implementation: [packages/core/src/reset-detector.ts](../../packages/core/src/reset-detector.ts) (`buildIncompleteResetResult`, `inspectNetworkForReset`)
- Existing tests: [packages/core/test/reset-detector.test.ts](../../packages/core/test/reset-detector.test.ts)
- Related ADR: [ADR-0007: Ledger as Source of Truth and Safe Execution](../adr/0007-ledger-as-source-of-truth.md)
- Behavior source: [Stellar RPC `getLatestLedger` & `getHealth`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLatestLedger)

## Acceptance criteria (testable, checkbox list)
- [ ] Unit tests simulate failures on `getNetwork`, `getLatestLedger`, and optional `getHealth` throwing messages containing test-only `S...` strings, `Bearer ...` tokens, and `https://user:pass@host/rpc?apiKey=val#frag`.
- [ ] Asserts `result.status === "inconclusive"` (or degraded `RPC_HEALTH_UNAVAILABLE` warning) and asserts every secret/credential substring is absent from `result.summary` and all `result.diagnostics[].message` entries.
- [ ] Asserts `MainnetRefusedError` and `NetworkMismatchError` still propagate directly without being downgraded to `inconclusive`.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` passes offline.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `packages/core/test/reset-detector.test.ts`

**Must NOT touch:**
- `packages/core/src/reset-detector.ts`, `packages/core/src/reconciler.ts`, `apps/cli/**`, `packages/stellar/**`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run packages/core/test/reset-detector.test.ts
npm run check
```

## Out of scope
- Altering reset-detection thresholds, heuristics, or checkpoint schemas
- Modifying `reconciler.ts` or P2-3 execution logic

## Complexity: Trivial, with a one-line rationale
Self-contained regression assertions in `packages/core/test/reset-detector.test.ts` using mocked RPC readers (~1 hour).

## Suggested labels
`good first issue`, `complexity: trivial`, `area: core`, `area: security`, `area: testing`
