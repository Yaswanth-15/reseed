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
  FriendbotRequestError,
  InvalidInputError,
  InvalidRpcUrlError,
  MainnetRefusedError,
  NetworkMismatchError,
  RpcRequestError,
  StellarBoundaryError,
  UnsupportedLedgerEntryError,
  UnsupportedNetworkError,
  sanitizeErrorCause,
  sanitizeErrorMessage,
  type FriendbotErrorDetails,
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
export {
  buildAccountLedgerKeyBase64,
  buildContractDataLedgerKeyBase64,
  buildContractInstanceLedgerKeyBase64,
  buildTrustlineLedgerKeyBase64,
  decodeAccountEntryBase64,
  decodeContractDataEntryBase64,
  decodeLedgerEntryDataBase64,
  decodeLedgerKeyBase64,
  decodeTrustlineEntryBase64,
  type ClassicAssetRef,
  type ContractDataDurability,
  type ContractDataKeyInput,
  type DecodedAccountEntry,
  type DecodedAccountSigner,
  type DecodedAccountThresholds,
  type DecodedContractDataEntry,
  type DecodedContractExecutable,
  type DecodedContractInstance,
  type DecodedLedgerEntryData,
  type DecodedLedgerKey,
  type DecodedSignerType,
  type DecodedTrustlineEntry,
  type IssuedAssetRef,
} from "./xdr.js";
export {
  RESEED_KDF_ALIAS_PATTERN,
  RESEED_KDF_MIN_SEED_BYTES,
  RESEED_KDF_VERSION,
  deriveAccountPublicKey,
  deriveContractId,
  deriveContractSalt,
  deriveSacId,
  type DeriveContractIdInput,
  type DeriveForAliasInput,
  type DeriveSacIdInput,
  type DerivedAccountIdentity,
  type DerivedContractId,
  type DerivedContractSalt,
  type DerivedSacId,
} from "./derivation.js";
export {
  DEFAULT_FRIENDBOT_BASE_DELAY_MS,
  DEFAULT_FRIENDBOT_MAX_DELAY_MS,
  DEFAULT_FRIENDBOT_TIMEOUT_MS,
  DEFAULT_FRIENDBOT_URLS,
  DEFAULT_QUICKSTART_FRIENDBOT_MAX_RETRIES,
  FriendbotClient,
  MAX_FRIENDBOT_DELAY_MS,
  MAX_FRIENDBOT_RETRIES,
  MAX_FRIENDBOT_TIMEOUT_MS,
  computeBackoffDelayMs,
  validateFriendbotUrl,
  type FriendbotClientOptions,
  type FriendbotFundingResult,
  type FriendbotNetworkProvider,
} from "./friendbot.js";
