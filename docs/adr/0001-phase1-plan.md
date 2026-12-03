# ADR 0001: Phase 1 Architecture, Specifications & Implementation Plan

- **Status:** Active (Task 1 in progress; Milestone 3 contract deployment gated on `AGENTS.md` clarification)
- **Date:** 2026-12-03
- **Governance:** Governed by [AGENTS.md](../../AGENTS.md)
- **Phase 0 Baseline:** Preserves [0000-gap-memo.md](./0000-gap-memo.md) unmodified

---

## 1. Governance & Scope Resolution (`AGENTS.md` Alignment)

[AGENTS.md](../../AGENTS.md) lists **"Custom smart contracts"** as a non-goal. To avoid overriding `AGENTS.md` without explicit approval:

1. **Task 1–6 & 8–10 scope** strictly covers workspace scaffolding, RPC client, base64 XDR decoders, mainnet refusal, deterministic key/salt/SAC derivation, Friendbot warmup, classic operations (`createAccount`, `setOptions`, `changeTrust`, `payment`), and SAC deployment (`Operation.createStellarAssetContract`). None of these author, bundle, or deploy custom smart contracts.
2. **Governance Gate before Task 7 (Custom WASM Deployment & Initialization):**
   - **Option A (Clarify `AGENTS.md` wording — requires explicit user approval):** Clarify the non-goal in `AGENTS.md` as *"Authoring, compiling, or shipping Reseed-owned custom smart contracts (e.g., on-chain factories/registries)"*, permitting protocol-native `uploadContractWasm` + `createCustomContract` (`CreateContractV2`) + `invokeContractFunction` for *user-supplied prebuilt `.wasm` fixtures*.
   - **Option B (Strict Exclusion):** Keep custom `.wasm` contract deployment and initialization excluded from Phase 1 MVP, limiting MVP strictly to classic resources (accounts, signers/thresholds, issued assets, trustlines, distributions) plus Stellar Asset Contracts (SACs).

Unless Option A is explicitly approved in `AGENTS.md`, **Reseed will follow Option B** and will not author or deploy custom smart contracts.

---

## 2. MVP Architecture & Package Boundaries

```text
apps/cli (@reseed/cli)
  │  MVP commands: validate, plan, seed, verify (init & status deferred)
  ▼
packages/core (@reseed/core)
  │  Manifest schema, DAG planner, reconciler, reset detector
  │  Zero @stellar/stellar-sdk imports
  ▼
packages/stellar (@reseed/stellar)
  │  Sole owner of @stellar/stellar-sdk (pinned 17.5.0)
  │  RPC client, base64 XDR decoders, deterministic key/salt/ID derivation,
  │  mainnet guardrail, Friendbot retry client, tx builders
  ▼
Stellar RPC (/rpc) + Friendbot (/friendbot) on quickstart | testnet | futurenet
```

### Supported Networks (Exclusive)

| Network Key | Official Passphrase Constant (`@stellar/stellar-sdk@17.5.0`) | Default RPC Endpoint (`developers.stellar.org`) |
|---|---|---|
| `quickstart` | `Networks.STANDALONE` (`"Standalone Network ; February 2017"`) | `http://localhost:8000/rpc` (configurable) |
| `testnet` | `Networks.TESTNET` (`"Test SDF Network ; September 2015"`) | `https://soroban-testnet.stellar.org` |
| `futurenet` | `Networks.FUTURENET` (`"Test SDF Future Network ; October 2022"`) | `https://rpc-futurenet.stellar.org` |

- **Mainnet refusal:** Refused via allowlist (`quickstart | testnet | futurenet`), explicit `passphrase === Networks.PUBLIC` rejection, and SHA-256 network ID check (`7ac33997544e3175d266bd022439b22cdb16508c01163f26e5cb2a3e1045a979`) without embedding the mainnet passphrase literal in code, tests, or docs.
- **Horizon ban:** Enforced via ESLint (`no-restricted-imports` + `no-restricted-syntax`) across all packages and tests.
- **CLI MVP Scope:** `reseed validate`, `reseed plan`, `reseed seed`, and `reseed verify` only. `init` and `status` are deferred post-MVP.

---

## 3. Deterministic Key & Salt Derivation Specification (`reseed-kdf-v1`)

To guarantee identical account addresses, SAC IDs, and contract salts across local Quickstart wipes and Testnet/Futurenet resets while maintaining strict network isolation:

### 3.1 Algorithm & Domain Separation

- **KDF:** HKDF-SHA256 (`node:crypto` `hkdfSync("sha256", ikm, salt, info, 32)`).
- **Input Keying Material (`ikm`):** UTF-8 bytes of a clearly labeled **test-only** root seed (`RESEED_TEST_SEED` env var or explicit test-only manifest input; minimum 16 bytes; rejected if empty or equal to an `S...` Stellar secret unless explicitly parsed as raw entropy).
- **KDF Salt:**
  - Account Ed25519 seeds: UTF-8 `"reseed-kdf-v1|ed25519"`
  - 32-byte Soroban contract salts: UTF-8 `"reseed-kdf-v1|contract-salt"`
- **KDF `info` (Domain + Version + Network + Alias):**
  - Account: `"reseed:v1:account:" + network + ":" + alias`
  - Contract salt: `"reseed:v1:salt:" + network + ":" + alias`
  - Preconditions: `network` MUST be `"quickstart" | "testnet" | "futurenet"`; `alias` MUST match `^[a-z][a-z0-9-]{0,63}$` (disallowing `:` so `network` and `alias` boundaries are unambiguous).
- **Keypair Construction (`packages/stellar`):** `Keypair.fromRawEd25519Seed(Buffer.from(derived32Bytes))`.

### 3.2 Verified Test Vectors (`@stellar/stellar-sdk@17.5.0` + `node:crypto`)

Input `ikm` (test-only): `"reseed-test-only-seed-vector-do-not-use-in-prod"` (UTF-8):

| Network | Alias | Expected Public Key (`G...`) | Expected 32-Byte Salt (hex) |
|---|---|---|---|
| `quickstart` | `deployer` | `GAEM3PBNCSM6QLN2MQSWEW737U3CP57DEGSIVFIDNOKBVHLCVC5D4Y2Z` | `a4db064f2ca37a96766f6dfd5750fa59b746af69d6c5c794a5a93362b48671f1` |
| `testnet` | `deployer` | `GABZN525YJF4BRAOIWFOIB2AHKQVFPOWCT7GR7MY5AHBY4SXLFFBE2NA` | `a21b3277b267ffa4fb8c62b4ee79088e72f91aa8f700e5b87528fa5d857d8460` |
| `quickstart` | `issuer` | `GCNFFIS7FCH5WQVNC2UIRWO6BAZHWJF6NCOAK3SCGIHSR5LHIWGQCP2A` | `1e78b41f28b793f2dd558697e6990c1ed9e638d1ced2360115aeff3d4a59631c` |

### 3.3 Secret Handling Rules

1. Derived 32-byte raw seeds and `Keypair` instances exist **only in memory** inside `packages/stellar` during transaction signing.
2. Secrets (`S...` seeds, `RESEED_TEST_SEED`) are **never** returned across the `packages/stellar` boundary, written to disk, emitted to stdout/stderr/`--json`, or interpolated into error messages.
3. Root test seeds and generated test accounts must be explicitly tagged as `test-only` in documentation and manifest schemas.

---

## 4. Verified `@stellar/stellar-sdk@17.5.0` APIs & XDR Handling

All symbols below were directly verified against `node_modules/@stellar/stellar-sdk/lib/esm/**/*.d.ts` in version `17.5.0` (pinned):

### 4.1 SDK-Parsed vs. Raw Base64 XDR Response Handling

In `@stellar/stellar-sdk@17.5.0`, `rpc.Server` (`lib/esm/rpc/server.d.ts`, `api.d.ts`, `parsers.d.ts`) exposes two layers over Stellar RPC's default **base64 XDR** wire format:

- **High-level SDK-parsed methods (default base64 XDR decoded by SDK):**
  - `server.getLedgerEntries(...keys: xdr.LedgerKey[]): Promise<Api.GetLedgerEntriesResponse>` — calls `_getLedgerEntries` (base64 XDR) and decodes via `parseRawLedgerEntries` into `entries[].key: xdr.LedgerKey` and `entries[].val: xdr.LedgerEntryData` (plus optional `liveUntilLedgerSeq?: number`).
  - `server.getTransaction(hash: string)` / `server.pollTransaction(hash: string, opts?)` — decodes base64 `envelopeXdr`, `resultXdr`, `resultMetaXdr` into `xdr.TransactionEnvelope`, `xdr.TransactionResult`, `xdr.TransactionMeta`.
  - `server.simulateTransaction(tx)` — decodes simulation `transactionData` (`SorobanDataBuilder`) and `results[].retval` / `auth` into `Api.SimulateTransactionResponse`.
  - `server.getLatestLedger()` — decodes `headerXdr` (`xdr.LedgerHeader`) and `metadataXdr` (`xdr.LedgerCloseMeta`).
- **Low-level raw base64 XDR methods (`_*`):** `_getLedgerEntries`, `_getTransaction`, `_getLatestLedger`, `_simulateTransaction` return `Api.Raw*Response` containing raw base64 XDR strings (`key`, `xdr`, `envelopeXdr`, `resultXdr`, `resultMetaXdr`).
- **RPC JSON view prohibition:** Stellar RPC's `xdrFormat: "json"` is **strictly forbidden** (enforced by ESLint; note `@stellar/stellar-sdk` itself documents in `parsers.d.ts:23-24` that `parseRawQueryEvents` throws on `xdrFormat: "json"`).
- **Reseed Boundary Rule:** `packages/stellar` may consume `rpc.Server`'s SDK-parsed responses (which decode base64 XDR via `@stellar/stellar-sdk`) and/or explicitly decode `Raw*` base64 strings via `xdr.LedgerEntryData.fromXDR(b64, "base64")` / `parseRawLedgerEntries`. Plain domain DTOs (never raw XDR structs or RPC JSON views) cross into `packages/core`.

### 4.2 Exact Verified SDK Methods

- **RPC Client (`@stellar/stellar-sdk/rpc`):**
  - `new rpc.Server(url)`
  - `server.getHealth(): Promise<Api.GetHealthResponse>`
  - `server.getNetwork(): Promise<Api.GetNetworkResponse>` (`passphrase`, `protocolVersion`, `friendbotUrl?`)
  - `server.getLatestLedger(): Promise<Api.GetLatestLedgerResponse>`
  - `server.getAccount(address: string): Promise<Account>`
  - `server.getAccountEntry(address: string): Promise<xdr.AccountEntry>`
  - `server.getLedgerEntries(...keys: xdr.LedgerKey[]): Promise<Api.GetLedgerEntriesResponse>`
  - `server.simulateTransaction(tx)` + `rpc.assembleTransaction(tx, sim)` + `Api.isSimulationSuccess(sim)`
  - `server.sendTransaction(tx)` + `server.pollTransaction(hash, opts?)` / `server.getTransaction(hash)`
- **Keys, Assets & Networks (`@stellar/stellar-sdk`):**
  - `Networks.STANDALONE`, `Networks.TESTNET`, `Networks.FUTURENET`, `Networks.PUBLIC` (refusal check only)
  - `Keypair.fromRawEd25519Seed(rawSeed: Uint8Array)`, `Keypair.fromPublicKey(publicKey: string)`
  - `new Asset(code, issuer)`, `Asset.native()`, `asset.contractId(networkPassphrase): string`
  - `TransactionBuilder`, `BASE_FEE`, `Address`
- **Operations (`Operation.*`, `lib/esm/base/operations/types.d.ts`):**
  - `Operation.createAccount({ destination, startingBalance, source? })`
  - `Operation.setOptions({ clearFlags?, setFlags?, masterWeight?, lowThreshold?, medThreshold?, highThreshold?, signer?, homeDomain?, source? })`
  - `Operation.changeTrust({ asset, limit?, source? })`
  - `Operation.payment({ destination, asset, amount, source? })`
  - `Operation.createStellarAssetContract({ asset, auth?, source? })`
  - *(Gated on `AGENTS.md` Option A approval)*: `Operation.uploadContractWasm({ wasm, auth?, source? })`, `Operation.createCustomContract({ address, wasmHash, constructorArgs?, salt?, auth?, source? })`, `Operation.invokeContractFunction({ contract, function, args, auth?, source? })`

---

## 5. Task Breakdown (Small, Independently Verifiable PRs)

1. **`chore(repo): initialize TypeScript monorepo workspaces, strict tsconfig, and SDK boundary lint rules`** *(Current PR)*
2. **`feat(stellar): add network registry, mainnet passphrase guardrail, and RPC client wrapper`**
3. **`feat(stellar): add base64 XDR LedgerKey builders and LedgerEntryData decoders`**
4. **`feat(stellar): add reseed-kdf-v1 deterministic keypair, salt, contract ID, and SAC ID derivation`**
5. **`feat(stellar): add Friendbot client with Quickstart 502/503 warmup retry and secret redaction`**
6. **`feat(stellar): add classic RPC builders (createAccount, setOptions, changeTrust, payment) and SAC deployer`**
7. *(Gated on Option A vs. Option B decision)* **`feat(stellar): add Soroban WASM upload, CreateContractV2, and invoke builders`**
8. **`feat(core): define manifest schema, validation, and cross-resource reference resolver`**
9. **`feat(core): implement DAG planner, ledger-as-truth reconciler, and reset detection`**
10. **`feat(cli): implement validate, plan, seed, and verify commands with JSON output and exit codes`**
11. **`test(e2e): add disposable Quickstart reset-recovery and idempotency integration suite`**
12. **`docs: document manifest specification, CLI usage, and quickstart CI workflow`**
