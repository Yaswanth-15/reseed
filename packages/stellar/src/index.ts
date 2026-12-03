/**
 * `@reseed/stellar` — Sole `@stellar/stellar-sdk` encapsulation boundary.
 *
 * Per AGENTS.md:
 * - Supported networks: `quickstart`, `testnet`, and `futurenet` only.
 * - Mainnet passphrase is refused.
 * - Stellar RPC only; no Horizon dependency and no RPC JSON views.
 */
export const STELLAR_PACKAGE_BOUNDARY = "@reseed/stellar" as const;

export {
  InvalidInputError,
  InvalidRpcUrlError,
  MainnetRefusedError,
  NetworkMismatchError,
  RpcRequestError,
  StellarBoundaryError,
  UnsupportedNetworkError,
  sanitizeErrorCause,
  sanitizeErrorMessage,
} from "./errors.js";
export {
  REFUSED_MAINNET_NETWORK_ID_HEX,
  SUPPORTED_NETWORKS,
  assertNetworkPassphraseMatches,
  assertNotMainnetPassphrase,
  assertSupportedNetworkName,
  getExpectedPassphrase,
  isSupportedNetworkName,
  redactUrl,
  resolveNetworkConfig,
  type NetworkConfig,
  type SupportedNetwork,
} from "./networks.js";
export {
  MAX_LEDGER_ENTRIES_PER_REQUEST,
  StellarRpcClient,
  type RpcAccountSummary,
  type RpcHealth,
  type RpcLatestLedger,
  type RpcLedgerEntriesResult,
  type RpcLedgerEntryBase64,
  type RpcNetworkInfo,
  type StellarRpcClientOptions,
} from "./rpc-client.js";
