# Reseed

Reseed is an open-source Stellar and Soroban developer tool built for `quickstart`, `testnet`, and `futurenet` networks using Stellar RPC.

Reseed is an independent community project and is not affiliated with the Stellar Development Foundation.

Status: Phase 1 implementation in progress — final documentation and acceptance gates pending.

## Supported Networks & Scope

- **Supported networks:** `quickstart`, `testnet`, and `futurenet` only.
- **Mainnet refusal:** Mainnet passphrases are refused across validation, planning, RPC guards, and CLI execution.
- **RPC only:** Reseed communicates exclusively over Stellar RPC (plus Friendbot HTTP funding for supported test networks) and introduces no Horizon dependency.

## Architecture Overview

Reseed is structured as a strict three-layer TypeScript monorepo:

- [`apps/cli`](./apps/cli/README.md) (`@reseed/cli`) — Parses CLI arguments, loads manifests and checkpoints, prints human-readable or `--json` diagnostics, enforces stable exit codes (`0`–`7`), and orchestrates `@reseed/core` and `@reseed/stellar` without direct Stellar SDK imports.
- [`packages/core`](./packages/core/README.md) (`@reseed/core`) — Validates Manifest v1 files, resolves aliases and deterministic identities, compiles deterministic DAG execution plans, reconciles desired state against RPC ledger observations, and detects network resets.
- [`packages/stellar`](./packages/stellar/README.md) (`@reseed/stellar`) — Encapsulates `@stellar/stellar-sdk` for network profiles, `reseed-kdf-v1` deterministic account derivation, canonical asset/SAC IDs, Stellar RPC calls, Friendbot funding, and unsigned transaction envelope construction.

## Documentation

- [Manifest Specification](./docs/manifest-specification.md) — Manifest v1 schema, validation rules, alias resolution, deterministic identity, and examples.
- [CLI Usage Guide](./docs/cli-usage.md) — `validate`, `plan`, `verify`, and `seed` command reference, flags, `--json` output, checkpointing, and exit codes.
- [Quickstart & CI Guide](./docs/quickstart-ci.md) — Local pinned Quickstart Docker setup, E2E test execution, reset detection/recovery, and GitHub Actions CI workflows.
- [Phase 1 Implementation Plan ADR](./docs/adr/0001-phase1-plan.md) — Architectural decisions, task breakdown, and dependency pins.

## Quick Start

### Prerequisites

- Node.js `>= 22.12.0`
- Running Docker daemon (required only for `npm run test:e2e`)

### Install, Check & Build

```bash
npm ci
npm run check
npm run build
```

### Validate, Plan, Verify & Seed

```bash
node ./apps/cli/dist/bin.js validate --manifest path/to/reseed.manifest.json
node ./apps/cli/dist/bin.js plan --manifest path/to/reseed.manifest.json
node ./apps/cli/dist/bin.js verify --manifest path/to/reseed.manifest.json --rpc-url http://localhost:8000/rpc
node ./apps/cli/dist/bin.js seed --manifest path/to/reseed.manifest.json --rpc-url http://localhost:8000/rpc --dry-run
```

## Verification & Local Testing

### Unit Tests, Typecheck, and Governance Checks (No Docker Required)

```bash
npm run check
npm run build
```

### Disposable Quickstart E2E Suite (Requires Docker)

The E2E suite ([quickstart-reset-recovery.e2e.ts](./test/e2e/quickstart-reset-recovery.e2e.ts)) exercises the compiled CLI against disposable local `docker.io/stellar/quickstart` containers pinned by SHA-256 digest (`sha256:d44068b0032099bb3722c95f5ded46b715393a1a977edc56512aea79b44e3f8b`):

```bash
npm run build
npm run test:e2e
```

## Phase 1 Limitations & Explicit Non-Goals

Phase 1 execution covers Friendbot funding, RPC ledger verification, idempotent re-seeding, reset detection/recovery, secret redaction, and unsigned `TransactionEnvelope` generation (`createAccount`, `setOptions`, `changeTrust`, `deploySac`).

Explicit Phase 1 limitations and non-goals:

- **No signing or RPC submission yet:** Transaction signing and RPC transaction submission (`sendTransaction`/`pollTransaction`) are not implemented in Phase 1 `@reseed/stellar`; live `reseed seed` conservatively exits with `UNSUPPORTED_EXECUTION` (`7`) when on-chain transaction submission is required.
- **No automatic payment verification:** Payments are classified conservatively as `unknown` during ledger-as-truth reconciliation because current ledger balances cannot prove individual payment transfers occurred.
- **Non-goals:** Custom `.wasm` smart contract deployment or invocation, chain indexers, dashboards, contract upgrade history, Horizon support, and mainnet support.
