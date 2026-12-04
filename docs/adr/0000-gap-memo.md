# ADR 0000: Phase 0 Competitive Research & Technical Gap Memo

- **Status:** Accepted with conditions (Phase 0 + Phase 0.5 Scaffold Stellar validation complete — **CONTINUE** scoped Reseed execution, contingent on Phase 2 signing/submission completion and non-duplication with `stellar-scaffold-cli`)
- **Date:** 2026-12-03
- **Project:** Reseed (`https://github.com/reseed-labs/reseed`)
- **Governance:** Constrained by [AGENTS.md](../../AGENTS.md) (`quickstart`, `testnet`, `futurenet` only; mainnet refused; Stellar RPC only; no Horizon; no custom smart contracts, indexer, dashboard, or contract upgrade history)

---

## 1. Executive Summary

This memo synthesizes Phase 0 competitive research, network-reset recovery analysis, and a live Stellar Quickstart determinism experiment to evaluate whether **Reseed** has a defensible, non-redundant niche in the Stellar/Soroban developer ecosystem.

**Key takeaways:**

1. **Both pure contract lifecycle management and classic Testnet payment scenario testing already have active tools.**
   - **SoroForge** (`EmeditWeb/soroforge`, commit `ef72ab5`) already solves Soroban contract deployment, deterministic `--salt`, dependency-ordered `deploy --all`, SAC deployment, constructors/initializers, TTL `extend`/`restore`, `upgrade`, drift detection, and CI gating over Stellar RPC.
   - **Esure** (`Machundii/Esure`, commit `6af8512`) already solves declarative classic Stellar payment scenarios (ephemeral Friendbot-funded accounts, issued assets, `changeTrust`, `payment`, `manageSellOffer`, path payments, expected failures, and JSON/JUnit CI reports), though it relies exclusively on **Horizon** and targets **Testnet only**.
   - Official Stellar tooling (**Stellar CLI** v30.0.1 + **Scaffold Stellar** `stellar-scaffold-cli` / `stellar-registry-cli` + `stellar/quickstart`) already covers local container orchestration, WASM compilation, deterministic `--salt` deploys, and TypeScript client generation.
2. **Two requested reset-recovery targets could not be inspected and are marked `UNVERIFIED`:**
   - `https://github.com/qomiralabs/ujira-contracts` returned **HTTP 404** (`Repository not found`).
   - `https://github.com/Nanle-code/stellar-dev-dashboard/pull/1078` returned **HTTP 404** (`Not Found`).
3. **Quickstart determinism is experimentally verified — with an important caveat for reset recovery:**
   - Deploying identical WASM (`86285a92...`) with the same deployer public key (`GC7SDUJADDWV365HJ2QRFKLYYE2RROZC4IRBDYI7TX7IJ4GNVVJ73R65`), same 32-byte salt, and same network passphrase (`"Standalone Network ; February 2017"`) across a full Quickstart container wipe/reset produced the **exact same contract ID** (`CB5SRMOAT5TDTESMYL5VKOVPJ5XYHZ2ML5XZVTQZJDGXBQP4CKNAL3RA`).
   - However, our experiment also exposed a real operational pitfall: `getHealth` returned `"healthy"` at ledger 11–12 while Quickstart's Friendbot endpoint still returned `HTTP 502` for 3 seconds.
4. **Where a real gap exists:** None of the inspected tools provide **declarative, idempotent, RPC-only, cross-layer environment seeding and reset reconciliation** spanning *both* classic primitives (accounts, multisig signers, assets, trustlines, offers, liquidity pools, claimable balances) and Soroban primitives (SACs, contracts, initialization) across `quickstart`, `testnet`, and `futurenet`.
5. **Recommendation:** **CONDITIONAL GO** with a narrowed, differentiated positioning as a **deterministic, RPC-only cross-layer environment seeder & reset-reconciliation engine** (not a generic contract deployment tracker or Horizon payment runner) — or **PIVOT** to making that deterministic seeder the fixture-provisioning substrate of a **wallet/dApp RPC test harness** if user interviews show stronger pull from wallet QA teams than contract/backend teams.

---

## 2. Competitor Comparison Table

Evidence gathered from direct source inspection of `Machundii/Esure` (`6af85124e40467aec3d72ba538b7274abef83504`) and `EmeditWeb/soroforge` (`ef72ab5e9019b28323c3a7083419e24153359bb5`). Features are strictly classified as **Implemented**, **Partial**, **Planned (Not Implemented)**, or **No**.

| Capability | Esure (`Machundii/Esure`) | SoroForge (`EmeditWeb/soroforge`) | Evidence & Implementation Notes |
|---|---|---|---|
| **Account creation** | **Implemented** (ephemeral) | **Partial** (deployer only) | **Esure:** Generates `Keypair.random()` per run and funds via Friendbot (`esure-backend/src/stellar-gateway.ts:144,366-468`); assertions `accountExists`/`accountMissing` (`301-310`).<br>**SoroForge:** `soroforge fund` funds the single configured deployer key via Friendbot (`internal/deploy/account.go:132-170`, `internal/friendbot/friendbot.go:61-118`). Does not create arbitrary fixture accounts. |
| **Asset creation** | **Implemented** (classic issued) | **Partial** (SAC reference only) | **Esure:** Declares `type: "native"` and `type: "issued"` (`code` + `issuer`) in `scenario-schema.ts:39-44` and `stellar-gateway.ts:204-208`.<br>**SoroForge:** `ParseAsset` (`internal/stellar/ops.go:117-123`) parses `CODE:ISSUER` only to derive/deploy a SAC; does not issue or distribute classic asset balances. |
| **Trustline creation** | **Implemented** | **No** | **Esure:** `changeTrust` step with optional `limit` (`scenario-schema.ts:48`, `stellar-gateway.ts:211-214`) + `trustlineExists`/`trustlineMissing`/`trustlineLimitEquals` assertions (`311-323`).<br>**SoroForge:** No `ChangeTrust` operation in `internal/stellar/ops.go`. |
| **Liquidity pool creation & deposits** | **No** | **No** | Neither repository implements `changeTrust` pool shares or `liquidityPoolDeposit`/`Withdraw` operations. |
| **Offers** | **Partial** (`manageSellOffer` only) | **No** | **Esure:** `manageSellOffer` implemented (`scenario-schema.ts:50`, `stellar-gateway.ts:223-231`), alongside `pathPaymentStrictReceive`/`StrictSend` (`234-252`). `manageBuyOffer` and `createPassiveSellOffer` are absent.<br>**SoroForge:** No DEX offer operations in `internal/stellar/ops.go`. |
| **Signers** | **No** | **Partial** (co-signing only) | **Esure:** No `setOptions` / signer or threshold operations.<br>**SoroForge:** `MultiSigner` (`internal/stellar/multisig.go`) and `CommandSigner` (`command_signer.go`) sign with pre-configured multisig/HSM keys, but cannot create or mutate on-chain signers (`SetOptions`). |
| **Claimable balances** | **No** | **No** | Neither repository implements `createClaimableBalance` or `claimClaimableBalance`. |
| **SAC deployment** | **Planned** (not implemented) | **Implemented** | **Esure:** Excluded from MVP (`esure-docs/MVP.md:63`); proposed only in `esure-contracts/PROPOSAL.md`.<br>**SoroForge:** `CreateSacOp` (`internal/stellar/ops.go:137-153`) and `deploySAC` (`internal/deploy/deploy.go:720-818`) derive deterministic SAC IDs, check existence via `LedgerEntries`, and deploy if missing. |
| **Custom contract deployment** | **Planned** (not implemented) | **Implemented** | **Esure:** Proposed as `schemaVersion: 2` (`esure-contracts/PROPOSAL.md:26-54`); explicitly *"Not in the MVP execution path"* (`README.md:396`).<br>**SoroForge:** `UploadWasmOp` + `CreateContractOp` (`CreateContractV2`), deterministic `--salt`, dependency-ordered `deploy --all` (`computeDeployOrder`, `deploy.go:822-888`), `--dry-run`, `upgrade`, `upload`, `verify`, `diff`. |
| **Contract initialization** | **Planned** (not implemented) | **Implemented** | **Esure:** Proposed `invokeContract` step in `esure-contracts/PROPOSAL.md:41-46`, not implemented.<br>**SoroForge:** Supports atomic constructor args in `CreateContractV2` (including cross-contract `{type: address, contract: <alias>}` references), legacy `init_fn`/`init_args` (`deploy.go:379-441`), and `soroforge invoke` (`internal/deploy/invoke.go`). |
| **Persistent state** | **Partial** (off-chain reports/catalog only) | **Implemented** (deployment history + TTLs) | **Esure:** Optional PostgreSQL stores published scenario definitions and sanitized run reports (`persistence.ts`, `run-store.ts`), NOT on-chain accounts (ephemeral per run).<br>**SoroForge:** SQLite/Postgres `store.Store` (`internal/store/store.go`) persists tracked contracts, deployment history, and failed attempts with `history export`/`import`; also manages Soroban TTL `extend` and `restore` (`internal/stellar/ttl.go`). |
| **Testnet reset detection** | **No** (manual runbook) | **Partial** (indirect `StateMissing` only) | **Esure:** `esure-docs/TESTNET_RESET_RECOVERY.md` provides manual symptom steps and warns *"Do not hardcode reset schedules"*.<br>**SoroForge:** `soroforge status` (`internal/deploy/status.go:271-281`) marks wiped contracts as `StateMissing` (*"never deployed to this network"*), not reset-detected; `deploy --all` checks local DB and **skips** already-tracked rows (`deploy.go:561-568`), blocking automatic re-seeding after a reset. |
| **CI integration** | **Implemented** | **Implemented** | **Esure:** `esure-cli` (`--output json`, JUnit XML in `esure-cli/test/junit.test.ts`, exit codes `0`/`1`, GitHub/GitLab/CircleCI examples in `esure-docs/CI_INTEGRATION.md`).<br>**SoroForge:** Composite GitHub Action (`action.yml`) with checksum verification, `--json`, `--log-format json`, CI exit codes on `status --all`/`verify`/`networks`/`diff --fail-on-breaking`, CI run URL detection (`internal/deploy/ci.go`), HTTP API (`serve`), and Helm chart. |

**Architectural boundary note vs. Reseed `AGENTS.md`:**
- **Esure** is strictly coupled to **Horizon** (`new Horizon.Server(horizonUrl)` in `esure-backend/src/stellar-gateway.ts:139`) and hardcodes Testnet-only URLs (`README.md:312-313`), disqualifying it from `quickstart`, `futurenet`, and RPC-only workflows.
- **SoroForge** is RPC-only (plus Friendbot), written in Go, and explicitly supports **mainnet** (`protected: true`), deployment history, contract upgrades, and SoroVault cataloging — all explicit non-goals for Reseed.

---

## 3. Reset Recovery Research

| Project / Reference | Status | Resource Types Recreated | Recovery Mechanism | Dependencies | Idempotency Behavior | Limitations |
|---|---|---|---|---|---|---|
| **Kite Stellar Contracts**<br>(`Kite-01/stellar-contracts`, commit `43d2d89`) | **Verified** | 1. Deployer & operator accounts (Friendbot + mnemonic)<br>2. `kite` implementation WASM upload (`upload-kite.sh`)<br>3. `factory` contract deploy + `__constructor` (`deploy-factory.sh`)<br>4. Factory role/impl state (`admin.sh`: `set_implementation`, `grant_operator`)<br>5. Per-transfer `kite` deposit contracts (lazily deployed on-demand by `factory.settle`/`refund`/`recover` using `sha256(transfer)` salt) | Manual bash scripts in `sh_scripts/` (`upload-kite.sh`, `deploy-factory.sh`, `admin.sh`) wrapping `stellar` CLI and `jq`. `README.md:177` states: *"Testnet is reset every few months, which removes every contract on it. Deploy again after a reset."* `deployments/stellar-testnet.json` acts as a local record file (not present in git). | - Rust toolchain + `stellar` CLI `30.0.1` + `jq`<br>- Funded `STELLAR_ACCOUNT` / `STELLAR_SECRET_KEY`<br>- External Soroswap testnet WASMs/router (`soroswap_factory`, `pair`, `router` hashes pinned in `README.md:98`) when cross-token swaps are used<br>- Sequential ordering: `upload-kite` -> `deploy-factory` -> server config update | - `upload-kite.sh`: **Idempotent** on-chain (`stellar contract upload` returns same hash).<br>- `deploy-factory.sh`: **NOT idempotent** (`--salt` is NOT passed on line 24: `stellar contract deploy --wasm ...`), so every post-reset or repeat deploy generates a new random factory `C...` ID.<br>- On-chain `factory::deposit()` IS idempotent (`kite.try_get_status().is_ok()` in `contracts/factory/src/lib.rs:96`). | - Testnet-only (`need_testnet` in `sh_scripts/_lib.sh:36`).<br>- No automated reset detection (`status.sh` fails if factory is missing).<br>- Interactive `confirm` prompts unless `YES=1`.<br>- Overwrites `deployments/stellar-testnet.json` without checking ledger continuity.<br>- Does not recreate Soroswap pools/routers or test payer accounts/trustlines. |
| **Ujira Contracts**<br>(`https://github.com/qomiralabs/ujira-contracts`) | **UNVERIFIED** | UNVERIFIED | UNVERIFIED | UNVERIFIED | UNVERIFIED | **Unavailable:** `git clone` failed (`Repository not found`), `curl` returned **HTTP 404**, and `gh api users/qomiralabs/repos` returned only `ujira-demo`, `ujira-docs`, `ujira-mcp`, `drefyn`, `drefyn-examples`, `.github`. Likely private, deleted, or renamed. |
| **Stellar Dev Dashboard PR #1078**<br>(`https://github.com/Nanle-code/stellar-dev-dashboard/pull/1078`) | **UNVERIFIED** | UNVERIFIED | UNVERIFIED | UNVERIFIED | UNVERIFIED | **Unavailable:** `curl` returned **HTTP 404** on both repo and PR URL, and `gh api repos/Nanle-code/stellar-dev-dashboard/pulls/1078` returned **HTTP 404 Not Found**. Likely private, deleted, or fork removed. |
| **Esure (Reference)**<br>(`Esure/esure-docs/TESTNET_RESET_RECOVERY.md`) | **Verified** | Ephemeral Testnet accounts, classic issued assets, trustlines, payments, offers | Manual runbook: wait for reset completion, rerun `esure run <scenario>`. Every run generates fresh `Keypair.random()` accounts. | Horizon + Friendbot | Ephemeral-by-design (no persistent addresses or state across runs). | Zero Soroban contract/SAC recovery; random accounts cannot preserve deterministic addresses across runs. |
| **SoroForge (Reference)**<br>(`EmeditWeb/soroforge`) | **Verified** | Custom Soroban contracts, SACs, legacy initializers | No automated reset recovery. User must manually wipe/re-initialize local DB or deploy under a new alias because `contracts` rows remain tracked. | Stellar RPC + Friendbot + SQLite/Postgres | `deploySAC` checks `LedgerEntries` first (idempotent); `deploy --all` skips DB-tracked contracts even if `StateMissing` on-chain. | Local DB state decouples from reset chain state; `status` reports `StateMissing` (*"never deployed"*). |

---

## 4. Resource Coverage Matrix

Coverage across core Stellar & Soroban test-environment resources:

| Resource Type | Esure | SoroForge | Kite `sh_scripts` | `stellar` CLI / `scaffold` | Reseed Opportunity (RPC-Only) |
|---|---|---|---|---|---|
| Ephemeral / Deterministic Accounts | Ephemeral only | Deployer fund only | Manual CLI | Manual / `environments.toml` | **Yes** (deterministic seeded + funded) |
| Account Signers & Thresholds (`SetOptions`) | No | Sign-only (no setup) | No | Manual `tx new set-options` | **Yes** (multi-sig & threshold fixtures) |
| Classic Issued Assets | Yes (per run) | No | No | Manual CLI | **Yes** (issuer + distribution) |
| Trustlines (`ChangeTrust`) | Yes | No | No | Manual `tx new change-trust` | **Yes** (declarative + limit/flags) |
| Classic DEX Offers (`ManageSell`/`BuyOffer`) | `manageSellOffer` only | No | No | Manual `tx new` | **Yes** (orderbook seeding) |
| Liquidity Pools & Deposits | No | No | No | Manual `tx new` | **Yes** (classic AMM pool fixtures) |
| Claimable Balances | No | No | No | Manual `tx new` | **Yes** (claimant predicate fixtures) |
| Stellar Asset Contracts (SACs) | Planned | Yes | No (uses existing) | `stellar contract asset deploy` | **Yes** (asset + SAC in one graph) |
| Custom Soroban WASM Contracts | Planned | Yes | Yes (manual bash) | `stellar contract deploy` / `scaffold` | **Yes** (deterministic `--salt` + deps) |
| Contract Constructors / Initializers | Planned | Yes | Yes | Yes | **Yes** (typed args + cross-contract refs) |
| Reset Detection & Reconciliation | Manual runbook | Partial (`StateMissing` misclassified) | No | `stellar scaffold watch` (local dev) | **Yes** (genesis/ledger fingerprint + idempotent re-seed) |

---

## 5. Stellar Quickstart Experiment & Technical Findings

### 5.1 Experiment: Contract ID Determinism Across Local Network Reset

**Objective:** Verify whether deploying identical WASM bytecode with the same deployer account and 32-byte salt after resetting a disposable local `stellar/quickstart` network produces an identical contract ID.

**Environment & Assumptions:**
- Image: `docker.io/stellar/quickstart:latest` (digest `sha256:d44068b0032099bb3722c95f5ded46b715393a1a977edc56512aea79b44e3f8b`), running `--local --enable rpc` (Standalone Protocol 30, passphrase `"Standalone Network ; February 2017"`).
- Client: `stellar 30.0.1`.
- Artifact: `soroswap_factory.wasm` (Protocol 20, no `__constructor`), SHA-256 `86285a9234d3f0d687eaf88efe8d5d72172b38c9a86624c9934c0cbf2aff2993`, deployed with `--optimize=false` so uploaded bytes are bit-identical.
- Disposable test-only deployer key generated in scratch `--config-dir` (secret key never printed or committed):
  - `test-deployer` public key: `GC7SDUJADDWV365HJ2QRFKLYYE2RROZC4IRBDYI7TX7IJ4GNVVJ73R65`
  - Fixed 32-byte salt: `000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f`
- Network reset is simulated by destroying the disposable container (`docker rm -f`) and starting a fresh `--local` container from genesis.

**Exact Commands & Recorded Outputs:**

1. **Pre-reset container & key setup:**
   ```bash
   stellar keys generate test-deployer --config-dir "$CFG" --overwrite
   stellar keys public-key test-deployer --config-dir "$CFG"
   # Output: GC7SDUJADDWV365HJ2QRFKLYYE2RROZC4IRBDYI7TX7IJ4GNVVJ73R65

   docker run -d --rm -p 18000:8000 --name reseed-qs-1 stellar/quickstart:latest --local --enable rpc
   curl -s -X POST http://localhost:18000/rpc -H 'Content-Type: application/json' \
     -d '{"jsonrpc":"2.0","id":2,"method":"getNetwork"}'
   # Output: {"jsonrpc":"2.0","id":2,"result":{"friendbotUrl":"http://localhost:8000/friendbot","passphrase":"Standalone Network ; February 2017","protocolVersion":30}}

   curl -s "http://localhost:18000/friendbot?addr=GC7SDUJADDWV365HJ2QRFKLYYE2RROZC4IRBDYI7TX7IJ4GNVVJ73R65"
   # Output: HTTP/1.1 200 OK, "successful": true, "hash": "5fb2fbd88e847ba16ccd70072a39b0b7598de307cfd631d69b173dc3e9000c7a"
   ```

2. **Pre-reset deployment:**
   ```bash
   stellar contract deploy \
     --config-dir "$CFG" \
     --wasm "$WASM" \
     --source-account test-deployer \
     --rpc-url http://localhost:18000/rpc \
     --network-passphrase "Standalone Network ; February 2017" \
     --salt 000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f \
     --optimize=false
   ```
   **Actual output:**
   - Upload tx: `bd4dc2d13616c09b70ed330c5246daf3157c62d187d4ef279505fd73568ded68` (`wasm hash 86285a9234d3f0d687eaf88efe8d5d72172b38c9a86624c9934c0cbf2aff2993`)
   - Create tx: `e8b0f02284db9a87cea3f9fe71cb6e7bb50c62c2bbe48c1b5ed1b1c69e06721b`
   - **`CONTRACT_ID_1`: `CB5SRMOAT5TDTESMYL5VKOVPJ5XYHZ2ML5XZVTQZJDGXBQP4CKNAL3RA`**
   - Latest ledger after deploy: `sequence: 33`, `id: 5c235dfa7e344c472aad947226d535dbe8b14a56fe127c4db3de758e24e470af`
   - Simulated invoke `all_pairs_length` returned `HostError: Error(Contract, #201)` (`FactoryError::NotInitialized`), confirming the contract instance was live.

3. **Network reset & first-attempt failure finding:**
   - Destroyed `reseed-qs-1` and started `reseed-qs-2`.
   - At attempt 12, `getHealth` returned `{"status":"healthy","latestLedger":12}`, `stellar contract info env-meta --id CB5SRMOAT5TDTESMYL5VKOVPJ5XYHZ2ML5XZVTQZJDGXBQP4CKNAL3RA` returned `❌ error: Contract not found: CB5SRMOAT5TDTESMYL5VKOVPJ5XYHZ2ML5XZVTQZJDGXBQP4CKNAL3RA`, **but** immediate `curl` to `/friendbot` failed JSON parsing (non-JSON 502 response) and `stellar contract deploy` returned `❌ error: Account not found`.
   - **Finding:** Quickstart RPC `getHealth` becomes `"healthy"` before the Friendbot service behind nginx is ready to accept requests.

4. **Post-reset retry (waiting for Friendbot HTTP 200) & redeployment:**
   ```bash
   docker run -d --rm -p 18000:8000 --name reseed-qs-3 stellar/quickstart:latest --local --enable rpc
   # RPC healthy on attempt 11: latestLedger: 11, id: f8efe16907dfbcc5624b232aa779987ee36af944bca6632f580e62e6ead4b02c
   # Friendbot returned HTTP 502 on attempts 1-3, then HTTP 200 on attempt 4 (hash: ba3dc675b3ad5267d744724b1addfb20a8cee1557959e227893fdefb76f37064)

   stellar contract deploy \
     --config-dir "$CFG" \
     --wasm "$WASM" \
     --source-account test-deployer \
     --rpc-url http://localhost:18000/rpc \
     --network-passphrase "Standalone Network ; February 2017" \
     --salt 000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f \
     --optimize=false
   ```
   **Actual output:**
   - Upload tx: `5c2ee83a1a22ea966725e75018bc8f83cbc68fc9d958233332935be23db9d1a4`
   - Create tx: `7ea46ef8a74d9cc61e4cf2216162cc1ba3ee3a4ef08b1b6cd466e8a1dd993a69`
   - **`CONTRACT_ID_2`: `CB5SRMOAT5TDTESMYL5VKOVPJ5XYHZ2ML5XZVTQZJDGXBQP4CKNAL3RA`**
   - **Result:** **`CONTRACT_ID_1 == CONTRACT_ID_2`** (`CB5SRMOAT5TDTESMYL5VKOVPJ5XYHZ2ML5XZVTQZJDGXBQP4CKNAL3RA`).
   - **Control check** (different deployer `test-deployer-b`, identical WASM & salt): produced **`CCFDABQXVV7FHJVABUEYFJCBE4QV3CD3TGL5SXKAS6KSAERP7RIRRHRF`** (different ID).
   - Disposable container `reseed-qs-3` was removed via `docker rm -f reseed-qs-3`.

### 5.2 Protocol Explanation (Verified against `developers.stellar.org`)

Per Stellar's Soroban XDR specification (`HashIDPreimage` / `ContractIDPreimage`):
- A contract ID created from an address is `sha256(XDR(HashIDPreimage::ENVELOPE_TYPE_CONTRACT_ID { networkID: sha256(networkPassphrase), contractIDPreimage: CONTRACT_ID_PREIMAGE_FROM_ADDRESS { address, salt } }))`.
- **Critical implication:** Contract IDs depend *only* on `(networkPassphrase, deployerAddress, salt)` — **not** on ledger sequence, ledger history, or WASM bytecode.
- Therefore, post-reset contract ID determinism holds **if and only if** the tool preserves deterministic deployer keys (e.g., seeded from a manifest/seed rather than `Keypair.random()`), explicit salts, and the same network passphrase.
- Similarly, SAC contract IDs (`CONTRACT_ID_PREIMAGE_FROM_ASSET`) depend only on `(networkPassphrase, assetCode, issuerAddress)` — so preserving deterministic classic issuer keypairs guarantees identical SAC `C...` IDs after a reset.

### 5.3 Additional Technical Findings

1. **RPC-only operation is viable for classic + Soroban seeding:**
   - Stellar RPC's `getLedgerEntries` reads accounts, trustlines, offers, data entries, claimable balances, liquidity pools, `CONTRACT_DATA`, and `CONTRACT_CODE` directly via base64 `LedgerKey`s (`developers.stellar.org`), and `sendTransaction`/`getTransaction`/`getNetwork` submit and confirm *all* Stellar transactions (classic and Soroban) without Horizon.
   - `getNetwork` returns `networkPassphrase`, `protocolVersion`, and `friendbotUrl` (where available), enabling runtime verification without hardcoded Horizon endpoints.
2. **Staggered container readiness:** Quickstart `getHealth` reports `"healthy"` before Friendbot is serving HTTP 200; any automated Quickstart bootstrapper must poll Friendbot separately or handle 502/503 retries cleanly.
3. **SoroForge's local-DB vs chain split:** Storing a stateful `contracts` table without ledger-continuity checks causes `deploy --all` to silently skip contracts that were wiped by a Testnet/Futurenet/Quickstart reset. A declarative seeder should treat **the live ledger via `getLedgerEntries` as the source of truth** (idempotent `ensure` semantics), not an authoritative off-chain database.

---

## 6. Potentially Underserved Capabilities (Evidence-Backed)

1. **Declarative, Idempotent, Cross-Layer Fixture Seeding (Classic + SAC + Soroban in One DAG)**
   - *Evidence:* Esure covers classic accounts/trustlines/issued assets/`manageSellOffer` (via Horizon) but has zero Soroban support (`esure-docs/MVP.md:63`). SoroForge covers Soroban contracts + SACs (via RPC) but has zero classic account, issuer/distribution, trustline, offer, liquidity pool, claimable balance, or signer-setup support (`internal/stellar/ops.go`). Real projects like `Kite-01/stellar-contracts` rely on *both* layers simultaneously (`G...` accounts with trustlines + SAC tokens + factory/router contracts + post-deploy admin calls).
2. **Ledger-Verified Reset Detection & Idempotent Re-Seeding**
   - *Evidence:* Esure documents reset recovery as a manual runbook (`TESTNET_RESET_RECOVERY.md`); SoroForge's `status` misreports reset-wiped contracts as `StateMissing` (*"never deployed"*, `status.go:275-280`) while `deploy --all` skips DB-tracked aliases (`deploy.go:561-568`); Kite-01 uses manual `sh_scripts/` writing local JSON (`deployments/stellar-testnet.json`) with non-deterministic factory deploys (no `--salt`). None provide automated reset/missing-state detection backed by deterministic key/salt derivation and idempotent ledger reconciliation.
3. **RPC-Only Quickstart / Testnet / Futurenet Parity with Deterministic Key & Salt Derivation**
   - *Evidence:* Esure is hardcoded to Testnet Horizon (`stellar-gateway.ts:139`) and uses `Keypair.random()` (`stellar-gateway.ts:144`), making deterministic contract/SAC addresses impossible across runs or resets. `stellar scaffold watch` addresses rapid local loop for Rust workspaces, but does not target classic ledger fixtures (trustlines, multisig signers, pools, claimable balances) or multi-language TypeScript/CI test harnesses.

---

## 7. Risks and Technical Uncertainties

1. **Overlap with Official `stellar` CLI & `stellar scaffold` Evolution:**
   - `stellar` CLI (`30.0.1`) and `stellar-scaffold-cli` (`environments.toml`) are actively developed by SDF. If SDF expands `environments.toml` to seed classic accounts, trustlines, and pools alongside contracts, Reseed's standalone value narrows.
2. **Classic Ledger State Complexity & Limits in RPC-Only Mode:**
   - Without Horizon, Reseed must decode `LedgerEntryData` XDR directly (`@stellar/stellar-sdk` inside `packages/stellar`) and query exact `LedgerKey`s via `getLedgerEntries` (capped at 200 keys per call per `developers.stellar.org`). Listing *unknown* offers or claimable balances by account is harder in RPC-only mode (since RPC has no Horizon-style secondary indexes), **though** deterministic seeding knows the exact account/asset/claimant/pool keys it intends to create! (Offer IDs generated by `ManageSellOffer` are an exception: reading back created offer IDs requires decoding `TransactionMeta` / `resultXdr` from `getTransaction`, which must be verified carefully against SDK XDR types.)
3. **Friendbot Rate Limits & Public Testnet/Futurenet Flakiness:**
   - Public SDF Friendbot endpoints rate-limit bursty account funding (notice Esure caps concurrency at 5 with exponential backoff, `stellar-gateway.ts:60,366-464`). Seeding 10+ accounts on Testnet/Futurenet in CI can flake unless Friendbot calls are bounded/retried or funded from a single master faucet account via `CreateAccount` batching.
4. **UNVERIFIED External Benchmarks:**
   - Because `qomiralabs/ujira-contracts` and `Nanle-code/stellar-dev-dashboard/pull/1078` returned HTTP 404, any project-specific reset patterns in those two references remain unverified.
5. **Test-Only Key Management Discipline:**
   - Deterministic seeding requires deterministic test keypairs (e.g., derived from a clearly labeled test seed/manifest), which carries a risk of accidental reuse if users ever confuse test manifests with production accounts — making Reseed's strict mainnet-passphrase refusal mandatory.

---

## 8. Go / Pivot Recommendation

### 8.1 Direct Answers to Decision Questions

1. **Is Reseed worth building?**
   - **No**, if positioned as a general Soroban deployment/upgrade tracker (SoroForge and `stellar scaffold` already do this) or as a Testnet payment-scenario runner (Esure already does this).
   - **Yes (Conditionally)**, if strictly scoped as a **deterministic, RPC-only, cross-layer environment seeder & reset-reconciliation CLI/library** for `quickstart`, `testnet`, and `futurenet`. That specific intersection — deterministic classic + SAC + Soroban fixture graphs, RPC-only, idempotent against network resets — is currently unfilled.
2. **What is its actual competitive advantage?**
   - **Three concrete differentiators combined in one tool:**
     1. **Cross-layer DAG seeding:** Accounts, multisig signers, issued assets, trustlines, liquidity pools, offers, claimable balances, SACs, and Soroban contracts + initialization in a single declarative manifest.
     2. **RPC-only & multi-network (`quickstart`, `testnet`, `futurenet`):** Zero Horizon dependency (unlike Esure) and strict mainnet refusal (unlike SoroForge), enabling identical manifests to seed local Docker Quickstart in CI and recover public Testnet/Futurenet after periodic resets (typically 2–4 times per year on Testnet; as needed on Futurenet per `developers.stellar.org`).
     3. **Ledger-as-truth idempotency:** Queries `getLedgerEntries` and `getNetwork` rather than trusting a stale local SQLite/Postgres cache, plus deterministic test-only key derivation + explicit contract salts so contract IDs and SAC IDs remain identical across resets.
3. **Which features should be included in its MVP?**
   - Strict `packages/stellar` boundary wrapping `@stellar/stellar-sdk` (RPC `getNetwork`, `getHealth`, `getLedgerEntries`, `simulateTransaction`, `sendTransaction`, `getTransaction` + XDR decoding).
   - Mainnet passphrase refusal at config parse, network check, and transaction-signing boundaries.
   - Deterministic test-only key derivation (explicitly labeled test-only) + Friendbot bootstrap with Quickstart 502/503 retry + master-funder `CreateAccount` batching to avoid Friendbot rate limits.
   - Declarative manifest supporting a **minimal cross-layer DAG**:
     - Accounts + optional signers/thresholds
     - Classic issued assets + trustlines (`changeTrust`) + initial balances
     - SAC deployment (`CONTRACT_ID_PREIMAGE_FROM_ASSET`)
     - Soroban WASM upload + deterministic `CreateContractV2` (`--salt`) + constructor args / post-deploy `invoke` initialization (with cross-resource address references)
   - Idempotent `seed` / `verify` (status check against `getLedgerEntries`, detecting wiped/missing resources after reset and recreating only missing parts).
   - *Defer post-MVP:* Liquidity pools, DEX offers, claimable balances (add once `TransactionMeta` XDR offer-ID extraction and pool-ID derivation are verified against `developers.stellar.org`).
4. **What existing tools already solve the same problems?**
   - **Stellar CLI (`stellar`) + Scaffold Stellar (`stellar-scaffold-cli`)**: Local Quickstart management (`stellar container`), WASM upload/deploy with `--salt`, `environments.toml`, contract bindings.
   - **SoroForge (`EmeditWeb/soroforge`)**: Tracked Soroban + SAC deployments, upgrades, TTL management, drift detection, CI gates (RPC-only, Go).
   - **Esure (`Machundii/Esure`)**: Declarative classic Stellar payment & trustline scenario testing on Testnet with CI reports (Horizon-based, TypeScript).
5. **Should we continue with Reseed or pivot to the wallet test-harness concept?**
   - **Primary recommendation: CONTINUE with Reseed (narrowed to the cross-layer deterministic seeder MVP), rather than pivoting into a standalone wallet test-harness.**
   - **Rationale:**
     - **Esure** already targets *"wallet developers testing asset and trustline behavior"* (`Esure/README.md:58`) for classic Testnet payment assertions, so a generic payment-assertion wallet test-harness risks overlapping heavily with Esure unless it focuses specifically on signing/SEP protocols.
     - Conversely, **no existing RPC-only tool** builds deterministic, reset-resilient classic + Soroban ledger state. Even if you later build a wallet test-harness, **you still need Reseed's deterministic seeder first** to populate the accounts, signers, assets, trustlines, SACs, and contracts that a wallet test suite interacts with.
   - **When to PIVOT instead:** Pivot to **Wallet Test-Harness** (embedding Reseed's seeder as an internal setup module) *only if* stakeholder/user validation shows that Stellar wallet teams have an acute, unmet need for **automated multi-signer / hardware-or-SEP signing-flow & RPC-simulation assertions** that neither Esure nor Playwright/SDK unit tests solve — and even then, keep Reseed's core seeding engine decoupled so it remains useful standalone.

---

## 9. Evidence Links

- Governance: [AGENTS.md](../../AGENTS.md)
- Esure repository: `https://github.com/Machundii/Esure` (inspected at `6af85124e40467aec3d72ba538b7274abef83504`)
- SoroForge repository: `https://github.com/EmeditWeb/soroforge` (inspected at `ef72ab5e9019b28323c3a7083419e24153359bb5`)
- Kite Stellar Contracts: `https://github.com/Kite-01/stellar-contracts` (inspected at `43d2d89943a405b993231ca423c9d4b3894f8aed`; `main` subsequently updated to `b8863f83f5357ded5f7d36eef514ee7da0241039`)
- Ujira Contracts (**UNVERIFIED**, HTTP 404): `https://github.com/qomiralabs/ujira-contracts`
- Stellar Dev Dashboard PR #1078 (**UNVERIFIED**, HTTP 404): `https://github.com/Nanle-code/stellar-dev-dashboard/pull/1078`
- Official Stellar Docs: `https://developers.stellar.org` (Quickstart Docker image, Soroban `HashIDPreimage` / `ContractIDPreimage`, Stellar RPC `getNetwork` / `getLedgerEntries` / `simulateTransaction`, Testnet reset cadence, Scaffold Stellar)

---

## 10. Phase 0.5 Competitive Validation — Scaffold Stellar (`stellar-scaffold/cli`)

### 10.1 Repository Identification & Provenance

- **Official Documentation Entrypoint:** `https://developers.stellar.org/docs/tools/scaffold-stellar` (Markdown: `https://developers.stellar.org/docs/tools/scaffold-stellar.md`), plus `https://scaffoldstellar.org` (redirects to `https://stellarscaffold.org/` via `docs/site/static/CNAME`).
- **Official Repository URL:** `https://github.com/stellar-scaffold/cli` (verified: `https://github.com/theahaco/scaffold-stellar`, linked in SDF's docs, returns `HTTP/2 301` redirecting to `https://github.com/stellar-scaffold/cli`).
- **Provenance & Maintenance Evidence:** Listed on `developers.stellar.org/docs/tools/scaffold-stellar.md` and `developers.stellar.org/llms.txt`; developed under `stellar-scaffold` (created/authored by Aha Labs: `authors = ["Aha Labs <hello@theaha.co>"]` in `crates/stellar-scaffold-cli/Cargo.toml:5`) in collaboration with SDF (tracked in `developers.stellar.org/meetings/2025/07/10.md`, wraps `soroban-cli` / `stellar-rpc-client` v28.x).
- **Pinned Commit Inspected:** `9edb742ad28da81addccd4cee4801b630fcaeeb6` (`2026-11-03T09:44:21-05:00`, `stellar-scaffold-cli-v0.0.34-1-g9edb742`). Latest tagged release: `stellar-scaffold-cli-v0.0.34` (`2026-10-25T16:56:37Z`, `crates/stellar-scaffold-cli/Cargo.toml:8`).
- **Related Docs Inspected:** `README.md`, `docs/site/docs/configuration.md`, `crates/stellar-build/src/deps.rs`. **Evidence classification:** `VERIFIED`.

### 10.2 Capability Assessment Matrix (A–G)

Evaluated directly against `stellar-scaffold/cli` (`9edb742`) across **Config**, **CLI Execution**, **Ledger Verification**, **Idempotency**, and **Reset Recovery**:

| Capability | Overall Classification | Breakdown & Exact Implementation Evidence | Evidence Status |
|---|---|---|---|
| **A. Funded accounts** | **Partial** | **Config:** Network account alias lists only (`env_toml.rs:59,169-173`, `config/schema.rs:70`, `default-account:73`); zero deterministic KDF/seed derivation rules or starting XLM amounts.<br>**CLI Execution:** `Builder::handle_accounts` (`clients.rs:699-763`) invokes `stellar keys generate --fund` (`724-734`); if local keystore identity already exists, checks `rpc_client.get_account(&address)` (`750`) and runs `keys::fund::Cmd` (`752-756`) if missing.<br>**Ledger Verification:** Presence check (`get_account().is_err()`) during `build` only; no balance/sequence/options/standalone `verify` command.<br>**Idempotency / Reset Recovery:** Reuses existing keystore `G...` files and re-funds missing accounts after a reset (`clients.rs:737-758`), but keys are random per-machine files (`seed: None` in `clients.rs:729`), not portable/deterministic from config. | `VERIFIED` |
| **B. Classic issued assets** | **Absent** | **Config / CLI / Verify / Idempotency / Reset:** No config schema fields in `env_toml.rs` or `config/schema.rs` (`SourceType::Asset` at `config/source.rs:17-18,182-199` only validates `CODE:ISSUER` strings for generating SAC clients and is explicitly rejected at build time by `v2.rs:249`). No issuer creation, flags, or classic asset issuance/payments in `clients.rs`. | `VERIFIED` |
| **C. Trustlines** | **Absent** | **Config / CLI / Verify / Idempotency / Reset:** Zero `ChangeTrust` or trustline schema, builder, or RPC `LedgerKey::Trustline` verification anywhere in `crates/stellar-scaffold-cli` or `crates/stellar-build`. | `VERIFIED` |
| **D. Signers and thresholds** | **Absent** | **Config / CLI / Verify / Idempotency / Reset:** Zero `SetOptions`, signer weight, master weight, home domain, or threshold fields/operations anywhere in `crates/stellar-scaffold-cli` or `crates/stellar-build`. Note `scaffold.yml` `signer` (`config/schema.rs:101`) only chooses which local keystore alias signs contract deploy/invoke CLI calls (`clients.rs:252-262`). | `VERIFIED` |
| **E. SAC deployment** | **Partial** (`Absent` in `build` execution) | **Config:** `scaffold.yml` schema defines `SourceType::Asset` (`config/source.rs:17-18,182-199`) and `stellar-scaffold-macro` derives deterministic SAC contract IDs (`crates/stellar-scaffold-macro/src/asset.rs:34-49`).<br>**CLI Execution:** Not implemented in `build`: `v2::pipeline_entry` returns `Error::Unsupported` (`v2.rs:249`), `configuration.md:178-182` confirms `type: asset` fails at build time, and `clients.rs` contains zero `createStellarAssetContract` / `stellar contract asset deploy` calls. | `VERIFIED` |
| **F. Contract deployment** | **Partial** (no deterministic salt; non-SAC account refs supported) | **Config:** `workspace` crates and pinned `contract` IDs (`config/source.rs:10-25`); `__constructor` `args` map with `${account.<alias>}` interpolation (`config/interpolate.rs:8,141-200`, `config/cli_args.rs:15-43`) + `after-deploy` method list (`config/schema.rs:104`).<br>**CLI Execution:** Compiles Cargo workspace crates in Rust `cdylib` order (`crates/stellar-build/src/deps.rs:242-258`), uploads WASM (`clients.rs:1078-1104`), deploys via `contract::deploy::wasm::Cmd` (`clients.rs:1132-1174`), invokes `upgrade` if WASM hash changed and contract exports `upgrade` (`clients.rs:1176-1237`), and generates TypeScript bindings + flattened `index.ts`.<br>**Salt / Determinism gap:** `deploy_contract` (`clients.rs:1138-1166`) does **NOT** accept or pass `--salt` in either `environments.toml` or `scaffold.yml`, so every fresh deploy yields a random contract ID. Also no contract-to-contract deploy DAG (`${contract.*}` interpolation is reserved and rejected at `config/interpolate.rs:10,89-93`). | `VERIFIED` |
| **G. Reset detection and recovery** | **Absent** (implicit fresh contract redeploy with new random IDs) | **Config:** Zero checkpoint, baseline ledger sequence/hash, or reset-policy configuration.<br>**Ledger Verification & Detection:** Checks `get_account` (`clients.rs:750`) and `get_contract_hash` (`clients.rs:364-393`). Never calls `getLatestLedger` or compares ledger sequence/hash continuity against `.scaffold/state.json` (`state.rs:42-71` stores only `network-passphrase` + `{contract-id, alias}`).<br>**Reset Recovery:** After a reset, accounts in keystore are re-funded via Friendbot (preserving local keys only on that machine), wiped contracts return `Contract not found` (`DeployDecision::Fresh`, `clients.rs:1002-1004`), and `build` silently deploys **new random `C...` IDs** (no `--salt`), overwriting `.scaffold/state.json` and `index.ts` without warning or error. Rebuilds after unrelated `args`/`after-deploy` changes are also skipped (`clients.rs:983-986`, `configuration.md:222`). | `VERIFIED` |

### 10.3 Deep Inspection of `environments.toml` & `scaffold.yml` (`schema version 2`)

- **Important discovery:** `environments.toml` (`crates/stellar-scaffold-cli/src/commands/build/env_toml.rs:9`) is **deprecated** (`src/config/mod.rs:15-17`, `docs/site/docs/configuration.md:35-39,276-318`) in favor of `scaffold.yml` (`version: 2`, `src/config/schema.rs:19-34`, `v2.rs`), which translates resolved environments into the same `env_toml::Environment` execution model (`v2.rs:107-170`).
- **Supported fields (real repo examples):**
  - *Legacy `environments.toml`* (`tests/it/build_clients/accounts.rs:9-22`, `contracts.rs:533-538`, `docs/site/docs/configuration.md:290-302`):
    ```toml
    [development]
    network = { name = "local", run_locally = true }
    accounts = ["me", { name = "bob", default = true }]

    [development.contracts.guess_the_number]
    client = true
    constructor_args = "--admin me"
    after_deploy = "reset"
    ```
    Also supports `[env.network]` (`name`, `rpc-url`, `network-passphrase`, `rpc-headers`, `run-locally`, `allow-http`), top-level `extensions` + `[env.ext.<name>]`, and `contracts.<name>.id`.
  - *Current `scaffold.yml` (`version: 2`)* (`src/config/resolve.rs` / `src/commands/build/v2.rs:297-318`):
    ```yaml
    version: 2
    networks:
      local:
        accounts: [me, admin]
        default-account: admin
    contracts:
      my-token:
        type: workspace
        source: fungible-token
        signer: me
        args: { owner: "${account.admin}", supply: 1000000000000000000000000 }
        after-deploy: [init]
        networks: { local: }
    ```
- **Unsupported fields (no native configuration support found in either `environments.toml` or `scaffold.yml`):**
  - Deterministic account seed / derivation / mnemonic / `S...` key rules (`accounts` are alias strings only).
  - Account funding methods (`createAccount` from funder, `startingBalance` amounts).
  - Classic issued assets (`code`, `issuer`) and classic asset operations/payments.
  - Trustlines (`limit`, holder, issuer) and trustline verification.
  - Signers and thresholds (`setOptions`, `masterWeight`, `low`/`medium`/`high`, `homeDomain`, account flags).
  - Executable SAC deployment (`type: asset` fails at build time in `v2.rs:249`).
  - Deterministic contract `--salt` and `${contract.<alias>}` cross-contract constructor interpolation (`config/interpolate.rs:10`).
  - Desired-state ledger verification rules (`verify` / assertion checks), ledger checkpoints, or reset-detection policies.

### 10.4 Disposable Quickstart Reset Experiment

- **Environment:** Built `stellar-scaffold` v0.0.34 (`9edb742`) locally in `/tmp/scaffold-stellar-cli`; executed against disposable `docker.io/stellar/quickstart@sha256:d44068b0032099bb3722c95f5ded46b715393a1a977edc56512aea79b44e3f8b` (`--local --enable rpc`, Protocol 30) on `127.0.0.1:18123` with isolated `--config-dir` and `scaffold.yml` (`version: 2`, `accounts: [alice, bob]`, `contracts.hello` using `fixtures/contracts/hello_v1` with `signer: bob`, `args: { admin: "${account.alice}" }`).
- **Pre-reset Container 1 (genesis sequence `16`, ledger `49` after deploy):**
  - `stellar-scaffold config check --network local` -> `✅ scaffold.yml is valid`.
  - `stellar-scaffold build --network local --config-dir ...` generated random keystore keys `alice = GBHFMHGXKV3HS4HKNJ3GOTPPOCYLXB4MNJB4SK47VPQ7S4PDCHJY2P4P` and `bob = GCVN2AE2QDBRKVGXDT3NC6ARWELPVX26NXFRHLUVLBFTHCGLV75SJXAC`, funded both via Friendbot, uploaded WASM `28cb533d6328e6ba96cbfb1e6d8c398d26136ed2d0efede0aa2075109c1dfc22`, deployed contract ID **`CATQ35XQ2AP4ZSX4S64R7UT3NV4WU6TU4MOGXKB5642HBUTN4GHUPWLN`**, recorded it in `.scaffold/state.json`, and generated `app-lib/clients/index.ts`.
  - Second build on Container 1 skipped upload/deploy (`✅ Contract "hello" is up to date`), and `stellar contract invoke ... -- hello --to "reseed"` returned `"reseed"`.
- **Reset & Post-reset Container 2 (Container 1 destroyed via `docker rm -f`; Container 2 started at genesis sequence `15`):**
  - Verified pre-rebuild: `stellar contract info env-meta --id CATQ35XQ2AP4ZSX4S64R7UT3NV4WU6TU4MOGXKB5642HBUTN4GHUPWLN` -> `❌ error: Contract not found`.
  - Ran `stellar-scaffold build --network local --config-dir ...` **without** touching `.scaffold/state.json` or keystore:
    1. **Reset detection:** None — zero warning/error about ledger regression (`49 -> 15`) or history reset.
    2. **Accounts:** Detected `alice` and `bob` in local keystore -> `get_account` failed -> Friendbot re-funded the same local keys (`✅ Account alice funded`, `✅ Account bob funded`).
    3. **Contracts:** Uploaded WASM and silently deployed a **different contract ID** (**`CBJLJ7FUEF7QEJ5OFBORX4DKQREUT3TY7TV6HG5YWBX7LT227QGOEPKN`** != `CATQ35XQ...`), overwriting `.scaffold/state.json` and `app-lib/clients/index.ts`.
    4. **Post-deploy codegen caveat:** The subsequent `npm install` in `target/app-lib/clients/hello` exited `1` with local disk `ENOSPC: no space left on device` (`tar TAR_ENTRY_ERROR`) after on-chain redeployment had already succeeded and updated `.scaffold/state.json` + `index.ts`. Temporary artifacts were then cleared (`~7.4 GiB` free restored). **Status:** `VERIFIED` for on-chain reset non-detection, account re-funding, and non-deterministic contract ID churn; `PARTIALLY VERIFIED` on the final `npm install` exit code due to local host `ENOSPC`.

### 10.5 Comparison Against Reseed (Phase 1 Actual)

| Dimension | Scaffold Stellar (`stellar-scaffold/cli@9edb742`) | Reseed Phase 1 (`@reseed/core`, `@reseed/stellar`, `@reseed/cli`) |
|---|---|---|
| **Primary Goal** | Full-stack Rust contract + TypeScript frontend dev workflow | Deterministic classic + SAC environment seeder & reset-reconciliation engine |
| **Networks & Mainnet Policy** | `local`, `testnet`, `futurenet`, **mainnet supported** (`allow-deploy` / `config/resolve.rs`) | **`quickstart`, `testnet`, `futurenet` only**; explicit mainnet passphrase refusal (`AGENTS.md`, `packages/stellar/src/networks.ts`) |
| **Account Identity Model** | Random local keys in `~/.config/stellar` (`stellar keys generate`) | Deterministic `reseed-kdf-v1` HKDF-SHA256 derivation (`deriveAccountPublicKey` in `packages/stellar/src/derivation.ts`) or explicit `external` `G...` |
| **Funding & Classic Primitives** | Friendbot via `stellar keys` only; **no** `createAccount`, assets, trustlines, signers, or thresholds | Manifest v1 declares Friendbot + `createAccount`, `options` (flags, thresholds, signers, homeDomain), `assets`, `trustlines`, `payments`, `sacs` |
| **SAC & Contract Support** | Deploys Rust workspace WASMs (**no `--salt`**) + TS clients; **`type: asset` SAC unsupported in `build`** | Deploys/plans **SACs** (`buildDeploySacTransaction`); classic unsigned builders (`buildCreateAccountTransaction`, `buildSetOptionsTransaction`, `buildChangeTrustTransaction`); **custom WASM excluded in Phase 1** |
| **Dependency Graph** | Cargo Rust crate deps (`stellar-build/src/deps.rs`); manual declaration order for `contracts` (`${contract.*}` unimplemented) | Explicit cross-resource DAG + cycle detection (`PLAN_DEPENDENCY_CYCLE`) across accounts, options, assets, trustlines, SACs, payments (`packages/core/src/planner.ts`) |
| **Verification & Drift** | None standalone (`build` mutates directly); `args`/`after-deploy` edits do not trigger reconciliation | Standalone RPC `reseed verify` (`getLedgerEntries`) classifying `present`, `missing`, `drifted`, `unknown` (`packages/core/src/reconciler.ts`) |
| **Reset Detection & Recovery** | None (`get_account`/`get_contract_hash` miss silently re-funds and deploys new random `C...` IDs, overwriting `.scaffold/state.json`) | Explicit `LedgerCheckpoint` + `inspectNetworkForReset` (`conflicting_history_detected`, `suspected_reset`, `inconclusive`, atomic `0600` checkpoints, exit `6` safety abort) |
| **Execution Readiness (Current)** | **Executes live signatures & tx submissions** via embedded `soroban-cli` | Friendbot live execution works end-to-end; **unsigned `TransactionEnvelope` XDR generation only** (tx signing/submission exit `7`, `UNSUPPORTED_EXECUTION`, deferred post-Phase 1) |

### 10.6 Kill-Rule Evaluation & Recommendation

- **Kill Rule Check:** Does Scaffold Stellar natively cover **(A)** Funded accounts with deterministic identities, **(B)** Classic issued assets, **(C)** Trustlines, **(D)** Signers & thresholds, and **(G)** Reset detection & automatic deterministic reconstruction?
  - **No.** Only **A** is even **Partial** (non-deterministic local keystore aliases), **B**, **C**, and **D** are **Absent**, and **G** is **Absent** (silent non-deterministic redeploy without ledger-history reset detection).
- **Kill-Rule Triggered:** **NO** (`0 of 5` required criteria are **Native**).
- **Additional Verified Market-Demand Reset/Reseed Evidence:**
  1. **`stellar/anchor-platform`** ([`scripts/testnet_reset.sh`](https://github.com/stellar/anchor-platform/blob/a0a832fba1fafd06963dd4317f5bdf22215bd9d2/scripts/testnet_reset.sh), commit `a0a832fba1fafd06963dd4317f5bdf22215bd9d2`, `2026-10-20T18:38:39Z`): SDF's own Anchor Platform repository maintains a 394-line Bash script (*"used to setup up all accounts after a testnet reset"*, lines 1–4) combining Friendbot retries for 14 accounts (`lines 88-150`), `set-options` multisig thresholds (`lines 280-302`), `change-trust` trustlines (`lines 152-215`), classic `USDC`/`SRT` payments (`lines 217-285`), `--salt` Soroban deploys (`lines 316-363`), and `USDC` SAC deployment (`lines 365-375`).
  2. **`axelarnetwork/axelar-contract-deployments`** ([`releases/stellar/2025-06-GMP.md`](https://github.com/axelarnetwork/axelar-contract-deployments/blob/516b3947fb1d96addfe9eb6a46205b590767aed2/releases/stellar/2025-06-GMP.md), [`2026-01-GMP-1.1.1.md`](https://github.com/axelarnetwork/axelar-contract-deployments/blob/516b3947fb1d96addfe9eb6a46205b590767aed2/releases/stellar/2026-01-GMP-1.1.1.md), `stellar/faucet.js`, `stellar/deploy-contract.js`, commit `516b3947fb1d96addfe9eb6a46205b590767aed2`, `2026-01-22T13:57:25Z`): Documents 5+ manual Stagenet/Testnet redeployment cycles triggered explicitly by Stellar Testnet resets (June 18, 2025; August 14, 2025; December 17, 2025) executed via custom Node scripts (`stellar/faucet.js:1-54`, `stellar/deploy-contract.js:1-53`).
  3. **`InsurNiffy/niff-Stellar-shurance`** ([`docs/ops/stellar-testnet-reset-recovery.md`](https://github.com/InsurNiffy/niff-Stellar-shurance/blob/8a860750eb67b842d14c04afe2250e2d6ab57c8b/docs/ops/stellar-testnet-reset-recovery.md), commit `8a860750eb67b842d14c04afe2250e2d6ab57c8b`, `2026-06-24T14:40:56Z`): Production-style operational runbook covering `getLatestLedger` vs DB cursor reset detection (`lines 24-45`), Friendbot re-funding (`lines 80-95`), manual contract upload/deploy/init (`lines 105-146`), and manual `contracts/deployment-registry.json` rewrites (`lines 150-169`).
- **Verdict & Recommendation:** **CONTINUE** — Keep Reseed differentiated as an **RPC-only, deterministic, classic + SAC + reset-reconciliation fixture engine** (not a Rust contract compiler or TypeScript client generator like Scaffold Stellar), and prioritize shipping Phase 2 transaction signing & RPC submission so Reseed can execute the multi-layer plans it already validates, plans, reconciles, and builds.

### 10.7 Limitations & `UNVERIFIED` Items

- **Prior `UNVERIFIED` Phase 0 targets:** `https://github.com/qomiralabs/ujira-contracts` (HTTP 404) and `https://github.com/Nanle-code/stellar-dev-dashboard/pull/1078` (HTTP 404) remain `UNVERIFIED`.
- **Phase 0.5 experiment caveats:** The live Quickstart experiment verified `scaffold.yml` v2 execution cleanly through pre-reset deploy, idempotency, reset non-detection, account re-funding, and non-deterministic contract ID churn (`CATQ35XQ...` -> `CBJLJ7FU...`); only the final post-reset client `npm install` subprocess failed due to host disk `ENOSPC` (`TAR_ENTRY_ERROR`). Live execution of deprecated `environments.toml` and `after_deploy` shell hooks was inspected directly in source and integration tests (`clients.rs`, `tests/it/build_clients/*.rs`) rather than re-executed in Quickstart.
