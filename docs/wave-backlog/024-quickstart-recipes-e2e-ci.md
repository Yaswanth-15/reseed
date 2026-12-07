# 024: Add Live Quickstart E2E CI Tests for Multi-Layer `reseed apply` Recipes (Post-P2-3) [Quickstart]

## Goal / why it matters
Once P2-3 enables `reseed apply` in `apps/cli`, Reseed needs live disposable Quickstart E2E coverage proving full end-to-end classic manifest execution (`createAccount`, `setOptions` multisig/thresholds, `changeTrust`, explicit `--allow-payments` transfers, SAC deployment, idempotent re-runs, and `--accept-reset` atomic recovery) using real recipe manifests without maintainer secrets.

## Context (links to ADRs, docs, source files)
- Existing E2E harness & suite: [test/e2e/quickstart-harness.ts](../../test/e2e/quickstart-harness.ts), [test/e2e/quickstart-reset-recovery.e2e.ts](../../test/e2e/quickstart-reset-recovery.e2e.ts)
- Offline recipe prerequisite: Issue `015` (`examples/recipes/`)
- Execution governance: [ADR-0007](../adr/0007-ledger-as-source-of-truth.md)
- CI guide: [docs/quickstart-ci.md](../quickstart-ci.md)
- Behavior source: [Stellar Quickstart Docker Documentation](https://developers.stellar.org/docs/tools/developer-tools/quickstart)

## Acceptance criteria (testable, checkbox list)
- [ ] Adds `examples/recipes/multisig-rotation.manifest.json` demonstrating derived accounts, `createAccount` funding, `setOptions` thresholds/signers, issued assets, `changeTrust`, and gated native/issued `payments[]`.
- [ ] `test/e2e/quickstart-harness.ts` preserves pinned SHA-256 Quickstart digest validation while adding helper support (e.g., funding/checkpoint inspection utilities) cleanly without disabling `:latest` image rejection.
- [ ] `test/e2e/recipes-apply.e2e.ts` runs compiled `apps/cli/dist/bin.js` against a disposable pinned Quickstart container: executes `reseed apply` (non-payment first -> `--allow-payments`), verifies convergence with `reseed verify` (`exit 0`), verifies second `reseed apply` is idempotent, simulates Quickstart reset + `--accept-reset` recovery, and asserts zero test secrets leak in stdout/stderr/JSON.
- [ ] Passes `npm run check`, `npm run build`, and `npm run test:e2e` cleanly with Docker running (marked **Quickstart**).

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `test/e2e/recipes-apply.e2e.ts`
- `test/e2e/quickstart-harness.ts`
- `examples/recipes/multisig-rotation.manifest.json`

**Must NOT touch:**
- `test/e2e/quickstart-reset-recovery.e2e.ts`, `test/quickstart-image-pinning.test.ts`, `examples/recipes/asset-and-sac.manifest.json`, `examples/recipes/README.md`, `apps/cli/**`, `packages/**`

## Independent? (yes/no; if no, name the dependency issue)
no — Blocked until P2-3 (`packages/core` executor and `reseed apply`) merges into `main`, and builds on Issue `015` recipe conventions.

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npm run check
npm run build
# Quickstart (requires local Docker daemon)
npm run test:e2e
```

## Out of scope
- Targeting public Testnet or Futurenet during automated CI tests (Quickstart-only per `docs/quickstart-ci.md`)
- Modifying core executor or CLI parser behavior

## Complexity: High, with a one-line rationale
Multi-step disposable Quickstart integration suite exercising real on-chain `reseed apply`, multisig, payment gating, and reset recovery (~1–2 days).

## Suggested labels
`complexity: high`, `area: testing`, `area: ci`
