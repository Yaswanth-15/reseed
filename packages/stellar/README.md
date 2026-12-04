# `@reseed/stellar`

Sole `@stellar/stellar-sdk` encapsulation package for **Reseed** (pinned to `@stellar/stellar-sdk` `17.5.0`).

## Governance Guarantees (`AGENTS.md`)

- **Supported networks only:** `quickstart`, `testnet`, and `futurenet`.
- **Mainnet refusal:** Rejects `mainnet` / `pubnet` network names, `Networks.PUBLIC` / mainnet network ID hash, and mainnet-like RPC URLs.
- **RPC only:** Wraps `@stellar/stellar-sdk` `rpc.Server` (`getHealth`, `getNetwork`, `getLatestLedger`, `getLedgerEntries`). Horizon endpoints and SDK imports are forbidden.
- **Base64 XDR only:** Uses base64 XDR decoding via `@stellar/stellar-sdk`; `xdrFormat: "json"` is forbidden.
- **Secret hygiene:** `StellarBoundaryError`, `sanitizeErrorMessage`, and `sanitizeErrorCause` strip `S...` secret seeds, Bearer tokens, URL userinfo, query strings, and raw HTTP client objects across both surfaced messages and nested `cause` chains.

## Public Surface

### Network & RPC Client (Task 2)

- `SUPPORTED_NETWORKS`, `resolveNetworkConfig`, `assertSupportedNetworkName`, `assertNotMainnetPassphrase`, `assertNetworkPassphraseMatches`, `getExpectedPassphrase`, `redactUrl`
- `StellarRpcClient` (`getHealth`, `getNetwork`, `getLatestLedger`, `getAccountSummary`, `getAccountEntry`, `getTrustlineEntry`, `getContractDataEntry`, `getLedgerEntriesBase64`, `verifyReady`)
- Typed errors: `StellarBoundaryError`, `MainnetRefusedError`, `UnsupportedNetworkError`, `NetworkMismatchError`, `InvalidRpcUrlError`, `InvalidInputError`, `UnsupportedLedgerEntryError`, `RpcRequestError`

### Base64 XDR Builders & Decoders (Task 3)

- **LedgerKey builders (base64 XDR):** `buildAccountLedgerKeyBase64`, `buildTrustlineLedgerKeyBase64`, `buildContractDataLedgerKeyBase64`, `buildContractInstanceLedgerKeyBase64`
- **LedgerKey decoder:** `decodeLedgerKeyBase64` -> `DecodedLedgerKey`
- **LedgerEntryData decoders:** `decodeLedgerEntryDataBase64`, `decodeAccountEntryBase64`, `decodeTrustlineEntryBase64`, `decodeContractDataEntryBase64`
- **Domain DTOs (zero `@stellar/stellar-sdk` type leakage):** `IssuedAssetRef`, `ClassicAssetRef`, `ContractDataDurability`, `ContractDataKeyInput`, `DecodedAccountEntry` (includes `inflationDest: string | null`), `DecodedTrustlineEntry`, `DecodedContractDataEntry`, `DecodedContractInstance`, `DecodedContractExecutable`, `DecodedLedgerEntryData`, `DecodedLedgerKey`
- Non-MVP entry variants (`offer`, `data`, `claimableBalance`, `liquidityPool`, `contractCode`, `configSetting`, `ttl`, `trustline:assetTypePoolShare`) throw `UnsupportedLedgerEntryError`; non-canonical/malformed base64, invalid XDR, and invalid durability values throw sanitized `InvalidInputError`.

### Deterministic Derivation (`reseed-kdf-v1`, Task 4)

- **Constants:** `RESEED_KDF_VERSION`, `RESEED_KDF_MIN_SEED_BYTES`, `RESEED_KDF_ALIAS_PATTERN`
- **Public derivation functions:** `deriveAccountPublicKey`, `deriveContractSalt`, `deriveContractId`, `deriveSacId`
- **Secret isolation:** Uses Node.js `crypto.hkdfSync` (`SHA-256`) with strict domain separation (`reseed:v1:account:<network>:<alias>` and `reseed:v1:salt:<network>:<alias>`). Raw seeds and `Keypair` instances exist strictly in memory inside `@reseed/stellar` and are never exposed in public exports, DTOs, logs, or error messages.

### Friendbot Client (Task 5, test-only networks)

- **Public surface:** `FriendbotClient`, `validateFriendbotUrl`, `computeBackoffDelayMs`, `DEFAULT_FRIENDBOT_URLS`, `FriendbotRequestError`, and configuration/result DTOs (`FriendbotClientOptions`, `FriendbotFundingResult`, `FriendbotNetworkProvider`).
- **Supported networks only:** Exclusively `quickstart`, `testnet`, and `futurenet` (refuses `mainnet` / `pubnet` and Horizon hosts; forbids insecure remote HTTP).
- **Endpoint resolution order:** (1) explicit validated `friendbotUrl`, (2) `rpcClient.getNetwork().friendbotUrl` (with passphrase + mainnet validation), (3) documented defaults (`http://localhost:8000/friendbot`, `https://friendbot.stellar.org/`, `https://friendbot-futurenet.stellar.org/`) unless `allowDefaultFallback: false`.
- **Quickstart 502/503 warmup retry policy:** Bounded exponential backoff (`baseDelayMs=500`, `maxDelayMs=4000`, default `maxRetries=5`, hard max `10`) applies strictly to HTTP `502` and `503` on `quickstart`. Unrelated HTTP errors (`400`, `404`, `429`, `500`, `504`), timeouts (`timeoutMs` default `10_000`ms), transport failures, and `testnet`/`futurenet` requests never enter warmup retry loops.
- **Usability & security:** Uses `redirect: "error"` to block unvalidated HTTP redirects, validates `computeBackoffDelayMs` bounds (`0..MAX_FRIENDBOT_DELAY_MS`), and returns `FriendbotFundingResult` with `accountVerifiedOnLedger: false` (HTTP acceptance does not prove on-ledger account usability; verify via `StellarRpcClient.getAccountEntry`). Raw response bodies, account addresses, `S...` seeds, Bearer tokens, URL credentials, query strings, and raw HTTP request/response objects are never exposed in DTOs or errors.

### Classic Operations & SAC Deployer (Task 6 + P2-1, unsigned only)

- **Single-operation builders:** `buildCreateAccountTransaction`, `buildSetOptionsTransaction`, `buildChangeTrustTransaction` (issued assets only, `"0"` limit removes zero-balance trustlines), and `buildPaymentTransaction` (native XLM + issued assets).
- **Multi-operation classic builder (P2-1):** `buildClassicOperationsTransaction` builds an ordered unsigned classic transaction containing `1` to `MAX_OPERATIONS_PER_TRANSACTION` (`100`) classic operations (`createAccount`, `setOptions`, `changeTrust`, `payment`), validates total `uint32` fee scaling (`feeStroopsPerOperation * operationCount <= 4294967295`), rejects Soroban operations (e.g. SAC deployment per Stellar's 1-op Soroban rule), and requires explicit `allowPayments: true` whenever any `"payment"` operation is included (ADR-0007 D3). Returns `MultiOperationTransactionResult` (`signed: false`, `submitted: false`).
- **SAC deployment builder:** `buildDeploySacTransaction` wraps `Operation.createStellarAssetContract` for native XLM and issued assets, deriving `expectedSacId` via `deriveSacId` and returning `SacDeploymentTransactionResult`.
- **Unsigned-only lifecycle:** All builders output plain, SDK-free `UnsignedTransactionResult` or `MultiOperationTransactionResult` (`signed: false`, `submitted: false`) with base64 `TransactionEnvelope` XDR (`tx.toXdr()`), explicit transaction `sourceAccount` vs optional `operationSource`, exact decimal-string precision via `BigInt` stroop validation (`parseStellarAmountString`, max 7 decimals, never floating-point), `feeStroops` (`100..4294967295` per op, default `"100"`), and `timeoutSeconds` (`0` = infinite, default `300`).
- **Source account & sequence loading:** Accepts either an explicit `{ kind: "snapshot", accountId, sequence }` (`accountSequenceBefore`, incremented by `1` for `transactionSequence`) or `{ kind: "rpc", accountId, rpcClient }` loading via `StellarRpcClient.getAccountSummary` (RPC `getLedgerEntries`, never Horizon). Missing accounts throw `SourceAccountNotFoundError` and RPC errors propagate untouched.
- **Explicit exclusions:** Does not sign transactions, submit (`sendTransaction`), simulate (`simulateTransaction`), poll transactions, deploy custom WASM, or invoke arbitrary contracts.

## Detailed Documentation

- [CLI Usage Guide](../../docs/cli-usage.md)
- [Quickstart & CI Guide](../../docs/quickstart-ci.md)
