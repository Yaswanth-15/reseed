# `@reseed/stellar`

Sole `@stellar/stellar-sdk` encapsulation package for **Reseed** (pinned to `@stellar/stellar-sdk` `17.5.0`).

## Governance Guarantees (`AGENTS.md`)

- **Supported networks only:** `quickstart`, `testnet`, and `futurenet`.
- **Mainnet refusal:** Rejects `mainnet` / `pubnet` network names, `Networks.PUBLIC` / mainnet network ID hash, and mainnet-like RPC URLs.
- **RPC only:** Wraps `@stellar/stellar-sdk` `rpc.Server` (`getHealth`, `getNetwork`, `getLatestLedger`, `getLedgerEntries`). Horizon endpoints and SDK imports are forbidden.
- **Base64 XDR only:** Uses base64 XDR decoding via `@stellar/stellar-sdk`; `xdrFormat: "json"` is forbidden.
- **Secret hygiene:** `StellarBoundaryError`, `sanitizeErrorMessage`, and `sanitizeErrorCause` strip `S...` secret seeds, Bearer tokens, URL userinfo, query strings, and raw HTTP client objects across both surfaced messages and nested `cause` chains.

## Public Surface (Task 2)

- `SUPPORTED_NETWORKS`, `resolveNetworkConfig`, `assertSupportedNetworkName`, `assertNotMainnetPassphrase`, `assertNetworkPassphraseMatches`, `getExpectedPassphrase`, `redactUrl`
- `StellarRpcClient` (`getHealth`, `getNetwork`, `getLatestLedger`, `getAccountSummary`, `getLedgerEntriesBase64`, `verifyReady`)
- Typed errors: `StellarBoundaryError`, `MainnetRefusedError`, `UnsupportedNetworkError`, `NetworkMismatchError`, `InvalidRpcUrlError`, `InvalidInputError`, `RpcRequestError`
