# Reseed

Reseed is an open-source Stellar and Soroban developer tool built for `quickstart`, `testnet`, and `futurenet` networks using Stellar RPC.

Reseed is an independent community project and is not affiliated with the Stellar Development Foundation.

Status: Phase 1 implementation in progress — final documentation and acceptance gates pending.

## Verification & Local Testing

### Unit Tests, Typecheck, and Governance Checks (No Docker Required)

```bash
npm run check
npm run build
```

### Disposable Quickstart E2E Suite (Requires Docker)

The E2E suite ([quickstart-reset-recovery.e2e.ts](./test/e2e/quickstart-reset-recovery.e2e.ts)) exercises the compiled CLI against disposable local `docker.io/stellar/quickstart` containers pinned by SHA-256 digest (`sha256:d44068b0032099bb3722c95f5ded46b715393a1a977edc56512aea79b44e3f8b`):

- Prerequisites: Node.js `>= 22.12.0` and a running Docker daemon.
- Build and run:

```bash
npm run build
npm run test:e2e
```

Phase 1 execution covers Friendbot funding, RPC ledger verification, idempotent re-seeding, reset detection/recovery, secret redaction, and unsigned TransactionEnvelope generation (`createAccount`, `setOptions`, `changeTrust`, `deploySac`); transaction signing and RPC submission (`sendTransaction`/`pollTransaction`) are not yet implemented in `@reseed/stellar` and conservatively exit with `UNSUPPORTED_EXECUTION` (`7`) in live mode.
