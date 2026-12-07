# 018: Add `--json` Output Snapshots & Documentation for `reseed apply` and Deprecated `reseed seed` (Post-P2-3)

## Goal / why it matters
Per ADR-0007 D4, Phase 2 promotes `reseed apply` to the canonical execution command while retaining `reseed seed` as a deprecated alias enforcing identical safety guards (`--allow-payments`, `--accept-reset`, `--dry-run`, atomic checkpoints) and exit codes. Once P2-3 merges, Reseed needs strict `--json` output contract tests verifying parity between `apply` and `seed` (including deprecation notice formatting and zero secret leakage) plus matching updates in `apps/cli/README.md`.

## Context (links to ADRs, docs, source files)
- Execution governance: [ADR-0007 §2 D3–D5 & §7](../adr/0007-ledger-as-source-of-truth.md)
- Existing CLI guide: [apps/cli/README.md](../../apps/cli/README.md)
- Existing exit codes: [apps/cli/src/exit-codes.ts](../../apps/cli/src/exit-codes.ts)
- `UNVERIFIED`: Exact `reseed apply` JSON response field names (`applyResult`, deprecation notice field, payment summary fields) are not yet finalized on `main` until P2-3 merges.
- Behavior source: [Stellar RPC `sendTransaction` & `getTransaction`](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction)

## Acceptance criteria (testable, checkbox list)
- [ ] `apps/cli/test/apply-json-snapshots.test.ts` captures deterministic `--json` snapshots using mocked RPC/Friendbot adapters across `reseed apply --json` and `reseed seed --json` (dry-run convergence, `--allow-payments` refusal, `--accept-reset` safe abort vs recovery, ambiguous `unknown` timeout preserving `txHash`, and exit parity).
- [ ] Verifies `reseed seed --json` emits the documented non-secret deprecation notice steering users to `reseed apply` while matching `reseed apply` safety behavior identically.
- [ ] Verifies zero root seeds, `S...` keys, or URL credentials leak anywhere in JSON snapshots.
- [ ] Updates `apps/cli/README.md` with accurate `reseed apply` / `seed` alias examples, `--allow-payments`, and `--accept-reset` flags.
- [ ] `npm run check` passes completely offline.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `apps/cli/test/apply-json-snapshots.test.ts`
- `apps/cli/README.md`

**Must NOT touch:**
- `apps/cli/src/cli.ts`, `apps/cli/src/parser.ts`, `apps/cli/test/cli-json-snapshots.test.ts`, `docs/cli-usage.md`

## Independent? (yes/no; if no, name the dependency issue)
no — Blocked until P2-3 (`packages/core` executor and `reseed apply`) merges into `main`.

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run apps/cli/test/apply-json-snapshots.test.ts
npm run check
```

## Out of scope
- Implementing `reseed apply` itself (part of P2-3)
- Live Docker E2E execution (covered by `024`)

## Complexity: Medium, with a one-line rationale
Requires aligning `--json` contract tests and CLI package README across 2 files against the merged P2-3 `apply` surface (~0.5 day).

## Suggested labels
`documentation`, `complexity: medium`, `area: cli`, `area: testing`
