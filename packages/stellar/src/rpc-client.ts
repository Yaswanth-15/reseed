import { rpc, xdr } from "@stellar/stellar-sdk";
import { RpcRequestError, StellarBoundaryError } from "./errors.js";
import {
  assertNetworkPassphraseMatches,
  redactUrl,
  resolveNetworkConfig,
  type NetworkConfig,
  type SupportedNetwork,
} from "./networks.js";
import {
  buildAccountLedgerKeyXdr,
  buildContractDataLedgerKeyXdr,
  buildTrustlineLedgerKeyXdr,
  decodeAccountEntryXdr,
  decodeContractDataEntryXdr,
  decodeTrustlineEntryXdr,
  parseLedgerKeyBase64,
  type ContractDataKeyInput,
  type DecodedAccountEntry,
  type DecodedContractDataEntry,
  type DecodedTrustlineEntry,
  type IssuedAssetRef,
} from "./xdr.js";

/**
 * Maximum ledger keys permitted per Stellar RPC `getLedgerEntries` request.
 *
 * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
 */
export const MAX_LEDGER_ENTRIES_PER_REQUEST = 200;

export interface RpcHealth {
  readonly status: "healthy";
  readonly latestLedger: number;
  readonly oldestLedger: number;
  readonly ledgerRetentionWindow: number;
}

export interface RpcNetworkInfo {
  readonly network: SupportedNetwork;
  readonly passphrase: string;
  readonly protocolVersion: string;
  readonly friendbotUrl?: string;
}

export interface RpcLatestLedger {
  readonly id: string;
  readonly sequence: number;
  readonly protocolVersion: string;
  readonly closeTime: string;
}

export interface RpcAccountSummary {
  readonly accountId: string;
  readonly sequence: string;
  readonly balanceStroops: string;
  readonly numSubEntries: number;
}

export interface RpcLedgerEntryBase64 {
  readonly keyXdr: string;
  readonly valXdr: string;
  readonly lastModifiedLedgerSeq?: number;
  readonly liveUntilLedgerSeq?: number;
}

export interface RpcLedgerEntriesResult {
  readonly latestLedger: number;
  readonly entries: readonly RpcLedgerEntryBase64[];
}

export interface StellarRpcClientOptions {
  /** Override the default RPC endpoint for the selected network. */
  readonly rpcUrl?: string;
  /** Request timeout in whole milliseconds (`> 0`, at most `2147483647`). */
  readonly timeoutMs?: number;
}

/**
 * Minimal structural subset of `@stellar/stellar-sdk` `rpc.Server` used by
 * {@link StellarRpcClient}, enabling dependency-injected unit tests without network calls.
 *
 * Kept out of the public `@reseed/stellar` barrel export so `@stellar/stellar-sdk`
 * types never leak across the workspace boundary.
 */
export interface RpcServerAdapter {
  getHealth(): Promise<rpc.Api.GetHealthResponse>;
  getNetwork(): Promise<rpc.Api.GetNetworkResponse>;
  getLatestLedger(): Promise<rpc.Api.GetLatestLedgerResponse>;
  getLedgerEntries(...keys: xdr.LedgerKey[]): Promise<rpc.Api.GetLedgerEntriesResponse>;
}

const INTERNAL_ADAPTER_SYMBOL = Symbol("reseed.stellar.internalAdapter");

interface InternalClientOptions extends StellarRpcClientOptions {
  readonly [INTERNAL_ADAPTER_SYMBOL]?: RpcServerAdapter;
}

/**
 * RPC-only client boundary wrapping `@stellar/stellar-sdk`'s `rpc.Server`.
 *
 * Enforces:
 * - Supported networks only (`quickstart`, `testnet`, `futurenet`).
 * - Mainnet passphrase refusal and runtime `getNetwork()` passphrase verification.
 * - Base64 XDR decoding via `@stellar/stellar-sdk` (never RPC JSON views).
 */
export class StellarRpcClient {
  readonly config: NetworkConfig;
  readonly #server: RpcServerAdapter;

  constructor(network: SupportedNetwork, options: StellarRpcClientOptions = {}) {
    this.config = resolveNetworkConfig(network, options.rpcUrl);
    const internalAdapter = (options as InternalClientOptions)[INTERNAL_ADAPTER_SYMBOL];
    if (internalAdapter !== undefined) {
      this.#server = internalAdapter;
      return;
    }

    const serverOpts: rpc.Server.Options = {
      allowHttp: this.config.allowHttp,
      ...(options.timeoutMs !== undefined ? { timeout: options.timeoutMs } : {}),
    };
    this.#server = new rpc.Server(this.config.rpcUrl, serverOpts);
  }

  /**
   * Calls Stellar RPC `getHealth`.
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth
   */
  async getHealth(): Promise<RpcHealth> {
    try {
      const res = await this.#server.getHealth();
      return {
        status: res.status,
        latestLedger: res.latestLedger,
        oldestLedger: res.oldestLedger,
        ledgerRetentionWindow: res.ledgerRetentionWindow,
      };
    } catch (error) {
      throw wrapRpcError("getHealth", error);
    }
  }

  /**
   * Calls Stellar RPC `getNetwork` and verifies the node is NOT mainnet and
   * matches the configured network passphrase.
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getNetwork
   */
  async getNetwork(): Promise<RpcNetworkInfo> {
    let res: rpc.Api.GetNetworkResponse;
    try {
      res = await this.#server.getNetwork();
    } catch (error) {
      throw wrapRpcError("getNetwork", error);
    }

    assertNetworkPassphraseMatches(this.config.name, res.passphrase);

    return {
      network: this.config.name,
      passphrase: res.passphrase,
      protocolVersion: coerceRpcString(res.protocolVersion),
      ...(res.friendbotUrl !== undefined && res.friendbotUrl !== ""
        ? { friendbotUrl: redactUrl(res.friendbotUrl) }
        : {}),
    };
  }

  /**
   * Calls Stellar RPC `getLatestLedger`.
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLatestLedger
   */
  async getLatestLedger(): Promise<RpcLatestLedger> {
    try {
      const res = await this.#server.getLatestLedger();
      return {
        id: res.id,
        sequence: res.sequence,
        protocolVersion: coerceRpcString(res.protocolVersion),
        closeTime: coerceRpcString(res.closeTime),
      };
    } catch (error) {
      throw wrapRpcError("getLatestLedger", error);
    }
  }

  /**
   * Fetches decoded `AccountEntry` state via `getLedgerEntries` (never swallows
   * RPC errors). Returns `null` when the account does not exist on the ledger.
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
   */
  async getAccountEntry(accountId: string): Promise<DecodedAccountEntry | null> {
    const entry = await this.#fetchSingleLedgerEntry(
      "getAccountEntry",
      buildAccountLedgerKeyXdr(accountId),
    );
    if (entry === null) {
      return null;
    }
    if (entry.val.type !== "account") {
      throw new RpcRequestError(
        "getAccountEntry",
        `Unexpected ledger entry type "${entry.val.type}".`,
      );
    }
    return decodeAccountEntryXdr(entry.val.value);
  }

  /**
   * Fetches decoded `TrustLineEntry` state for an account and issued asset.
   * Returns `null` when the trustline does not exist on the ledger.
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
   */
  async getTrustlineEntry(
    accountId: string,
    asset: IssuedAssetRef,
  ): Promise<DecodedTrustlineEntry | null> {
    const entry = await this.#fetchSingleLedgerEntry(
      "getTrustlineEntry",
      buildTrustlineLedgerKeyXdr(accountId, asset),
    );
    if (entry === null) {
      return null;
    }
    if (entry.val.type !== "trustline") {
      throw new RpcRequestError(
        "getTrustlineEntry",
        `Unexpected ledger entry type "${entry.val.type}".`,
      );
    }
    return decodeTrustlineEntryXdr(entry.val.value);
  }

  /**
   * Fetches decoded `ContractDataEntry` state for a contract ID and key.
   * Returns `null` when the entry does not exist on the ledger.
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
   */
  async getContractDataEntry(
    contractId: string,
    key: ContractDataKeyInput,
  ): Promise<DecodedContractDataEntry | null> {
    const entry = await this.#fetchSingleLedgerEntry(
      "getContractDataEntry",
      buildContractDataLedgerKeyXdr(contractId, key),
    );
    if (entry === null) {
      return null;
    }
    if (entry.val.type !== "contractData") {
      throw new RpcRequestError(
        "getContractDataEntry",
        `Unexpected ledger entry type "${entry.val.type}".`,
      );
    }
    return decodeContractDataEntryXdr(entry.val.value);
  }

  /**
   * Fetches account existence, sequence number, balance, and subentry count
   * via `getLedgerEntries` (never swallows RPC failures, unlike `server.getAccount`).
   *
   * Returns `null` when the account does not exist on the ledger.
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
   */
  async getAccountSummary(accountId: string): Promise<RpcAccountSummary | null> {
    const entry = await this.getAccountEntry(accountId);
    if (entry === null) {
      return null;
    }
    return {
      accountId: entry.accountId,
      sequence: entry.sequence,
      balanceStroops: entry.balanceStroops,
      numSubEntries: entry.numSubEntries,
    };
  }

  async #fetchSingleLedgerEntry(
    operation: string,
    key: xdr.LedgerKey,
  ): Promise<rpc.Api.LedgerEntryResult | null> {
    let res: rpc.Api.GetLedgerEntriesResponse;
    try {
      res = await this.#server.getLedgerEntries(key);
    } catch (error) {
      throw wrapRpcError(operation, error);
    }
    return res.entries[0] ?? null;
  }

  /**
   * Queries raw base64 `LedgerKey` XDR strings via Stellar RPC `getLedgerEntries`,
   * chunking at {@link MAX_LEDGER_ENTRIES_PER_REQUEST} (200 keys) and decoding/re-encoding
   * via `@stellar/stellar-sdk` (never RPC JSON views).
   *
   * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
   */
  async getLedgerEntriesBase64(
    keysBase64: readonly string[],
  ): Promise<RpcLedgerEntriesResult> {
    if (keysBase64.length === 0) {
      const latest = await this.getLatestLedger();
      return { latestLedger: latest.sequence, entries: [] };
    }

    const parsedKeys = keysBase64.map((rawKey, index) =>
      parseLedgerKeyBase64(rawKey, `LedgerKey at index ${String(index)}`),
    );

    let latestLedger = 0;
    const collected: RpcLedgerEntryBase64[] = [];

    for (let offset = 0; offset < parsedKeys.length; offset += MAX_LEDGER_ENTRIES_PER_REQUEST) {
      const batch = parsedKeys.slice(offset, offset + MAX_LEDGER_ENTRIES_PER_REQUEST);
      let res: rpc.Api.GetLedgerEntriesResponse;
      try {
        res = await this.#server.getLedgerEntries(...batch);
      } catch (error) {
        throw wrapRpcError("getLedgerEntries", error);
      }

      latestLedger = Math.max(latestLedger, res.latestLedger);
      for (const entry of res.entries) {
        collected.push({
          keyXdr: entry.key.toXdr("base64"),
          valXdr: entry.val.toXdr("base64"),
          ...(entry.lastModifiedLedgerSeq !== undefined
            ? { lastModifiedLedgerSeq: entry.lastModifiedLedgerSeq }
            : {}),
          ...(entry.liveUntilLedgerSeq !== undefined
            ? { liveUntilLedgerSeq: entry.liveUntilLedgerSeq }
            : {}),
        });
      }
    }

    return {
      latestLedger,
      entries: collected,
    };
  }

  /**
   * Performs a combined health + network passphrase verification preflight.
   */
  async verifyReady(): Promise<{ health: RpcHealth; network: RpcNetworkInfo }> {
    const [health, network] = await Promise.all([this.getHealth(), this.getNetwork()]);
    return { health, network };
  }
}

/**
 * Internal test factory allowing dependency-injected {@link RpcServerAdapter}
 * without exposing `@stellar/stellar-sdk` types in {@link StellarRpcClient}'s
 * public constructor signature.
 */
export function createRpcClientWithAdapter(
  network: SupportedNetwork,
  adapter: RpcServerAdapter,
  options: StellarRpcClientOptions = {},
): StellarRpcClient {
  const internalOptions: InternalClientOptions = {
    ...options,
    [INTERNAL_ADAPTER_SYMBOL]: adapter,
  };
  return new StellarRpcClient(network, internalOptions);
}

function coerceRpcString(value: unknown): string {
  return typeof value === "string" ? value : String(value);
}

function wrapRpcError(operation: string, error: unknown): StellarBoundaryError {
  if (error instanceof StellarBoundaryError) {
    return error;
  }
  const message = error instanceof Error ? error.message : String(error);
  return new RpcRequestError(operation, message, { cause: error });
}
