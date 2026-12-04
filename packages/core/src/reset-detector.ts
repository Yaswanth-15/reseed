import {
  assertNotMainnetPassphrase,
  assertSupportedNetworkName,
  getExpectedPassphrase,
  type RpcHealth,
  type RpcLatestLedger,
  type RpcNetworkInfo,
  type SupportedNetwork,
} from "@reseed/stellar";
import { createResetDiagnostic, type ResetDetectionDiagnostic } from "./errors.js";

/**
 * Minimal read-only Stellar RPC interface required by {@link inspectNetworkForReset}.
 * Structurally satisfied by `@reseed/stellar`'s `StellarRpcClient`.
 */
export interface ResetInspectionRpcReader {
  getNetwork(): Promise<RpcNetworkInfo>;
  getLatestLedger(): Promise<RpcLatestLedger>;
  getHealth?(): Promise<RpcHealth>;
}

/**
 * Non-sensitive ledger checkpoint captured from Stellar RPC `getNetwork`,
 * `getLatestLedger`, and optional `getHealth` responses.
 *
 * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLatestLedger
 */
export interface LedgerCheckpoint {
  readonly network: SupportedNetwork;
  readonly networkPassphrase: string;
  readonly ledgerSequence: number;
  readonly ledgerId: string;
  readonly closeTime?: string;
  readonly oldestLedger?: number;
  readonly protocolVersion?: string;
}

export type ResetDetectionStatus = "reset_detected" | "not_detected" | "inconclusive";

export type ResetReasonCode =
  | "NO_BASELINE"
  | "CHECKPOINT_NETWORK_MISMATCH"
  | "LEDGER_HASH_DIVERGENCE"
  | "IDENTICAL_LEDGER_CHECKPOINT"
  | "SEQUENCE_REGRESSION_FORWARD_TIME"
  | "SEQUENCE_REGRESSION_POSSIBLE_LAG"
  | "NON_MONOTONIC_CLOSE_TIME"
  | "LEDGER_ADVANCED";

export interface ResetDetectionEvidence {
  readonly previousCheckpoint?: LedgerCheckpoint;
  readonly currentCheckpoint: LedgerCheckpoint;
  readonly sequenceDelta?: number;
  readonly closeTimeDeltaSeconds?: string;
  readonly observedMissingCount: number;
}

export interface ResetDetectionResult {
  readonly status: ResetDetectionStatus;
  readonly reasonCode: ResetReasonCode;
  readonly summary: string;
  readonly evidence: ResetDetectionEvidence;
  readonly diagnostics: readonly ResetDetectionDiagnostic[];
}

export interface NetworkResetCheckInput {
  /** Prior recorded ledger checkpoint (omitted on first run / baseline-less checks). */
  readonly previousCheckpoint?: LedgerCheckpoint;
  /** Current network metadata returned by Stellar RPC `getNetwork`. */
  readonly currentNetwork: RpcNetworkInfo;
  /** Current latest ledger metadata returned by Stellar RPC `getLatestLedger`. */
  readonly currentLatestLedger: RpcLatestLedger;
  /** Optional health metadata returned by Stellar RPC `getHealth`. */
  readonly currentHealth?: RpcHealth;
  /** Count of missing manifest resources (explicitly non-authoritative for reset). */
  readonly observedMissingCount?: number;
}

function parseCloseTimeSeconds(raw: string | undefined): bigint | undefined {
  if (raw === undefined || !/^\d+$/.test(raw.trim())) {
    return undefined;
  }
  return BigInt(raw.trim());
}

function normalizeCheckpoint(
  network: RpcNetworkInfo,
  ledger: RpcLatestLedger,
  health?: RpcHealth,
): LedgerCheckpoint {
  assertSupportedNetworkName(network.network);
  assertNotMainnetPassphrase(network.passphrase);
  const expectedPassphrase = getExpectedPassphrase(network.network);
  if (network.passphrase !== expectedPassphrase) {
    throw new Error(
      `Reported passphrase does not match expected network "${network.network}".`,
    );
  }

  return {
    network: network.network,
    networkPassphrase: network.passphrase,
    ledgerSequence: ledger.sequence,
    ledgerId: ledger.id,
    closeTime: ledger.closeTime,
    ...(health !== undefined ? { oldestLedger: health.oldestLedger } : {}),
    protocolVersion: ledger.protocolVersion,
  };
}

/**
 * Evaluates Stellar RPC ledger observations deterministically to detect whether
 * a non-mainnet network (`quickstart`, `testnet`, `futurenet`) has reset.
 *
 * Guarantees:
 * - Never concludes a reset solely from ledger sequence magnitude or missing accounts/contracts.
 * - Distinguishes confirmed chain regeneration (`reset_detected`) from continuous chains
 *   (`not_detected`) and ambiguous states such as missing baselines or RPC lag (`inconclusive`).
 * - Never embeds RPC URLs, seeds, or secret material in diagnostics or evidence.
 *
 * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLatestLedger
 * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth
 */
export function detectNetworkReset(input: NetworkResetCheckInput): ResetDetectionResult {
  const observedMissingCount = input.observedMissingCount ?? 0;
  const currentCheckpoint = normalizeCheckpoint(
    input.currentNetwork,
    input.currentLatestLedger,
    input.currentHealth,
  );

  const diagnostics: ResetDetectionDiagnostic[] = [];
  if (observedMissingCount > 0) {
    diagnostics.push(
      createResetDiagnostic(
        "info",
        "MISSING_RESOURCES_NOT_PROOF",
        `${String(observedMissingCount)} missing ledger resource(s) observed; resource absence alone does not establish a network reset.`,
      ),
    );
  }

  const prev = input.previousCheckpoint;
  if (prev === undefined) {
    diagnostics.push(
      createResetDiagnostic(
        "info",
        "NO_BASELINE",
        "No prior ledger checkpoint provided; cannot determine chain continuity from a single RPC snapshot.",
      ),
    );
    return {
      status: "inconclusive",
      reasonCode: "NO_BASELINE",
      summary:
        "Reset status is inconclusive: no previous ledger checkpoint was provided for comparison.",
      evidence: {
        currentCheckpoint,
        observedMissingCount,
      },
      diagnostics,
    };
  }

  assertSupportedNetworkName(prev.network);
  assertNotMainnetPassphrase(prev.networkPassphrase);

  const sequenceDelta = currentCheckpoint.ledgerSequence - prev.ledgerSequence;
  const prevTime = parseCloseTimeSeconds(prev.closeTime);
  const currTime = parseCloseTimeSeconds(currentCheckpoint.closeTime);
  const closeTimeDeltaSeconds =
    prevTime !== undefined && currTime !== undefined
      ? (currTime - prevTime).toString()
      : undefined;

  const baseEvidence: ResetDetectionEvidence = {
    previousCheckpoint: prev,
    currentCheckpoint,
    sequenceDelta,
    ...(closeTimeDeltaSeconds !== undefined ? { closeTimeDeltaSeconds } : {}),
    observedMissingCount,
  };

  if (
    prev.network !== currentCheckpoint.network ||
    prev.networkPassphrase !== currentCheckpoint.networkPassphrase
  ) {
    diagnostics.push(
      createResetDiagnostic(
        "warning",
        "CHECKPOINT_NETWORK_MISMATCH",
        `Previous checkpoint network "${prev.network}" differs from current network "${currentCheckpoint.network}".`,
      ),
    );
    return {
      status: "inconclusive",
      reasonCode: "CHECKPOINT_NETWORK_MISMATCH",
      summary: `Reset status is inconclusive: baseline network ("${prev.network}") does not match current network ("${currentCheckpoint.network}").`,
      evidence: baseEvidence,
      diagnostics,
    };
  }

  // Case 1: Same ledger height on the same deterministic SCP chain MUST have identical ledger hash.
  if (currentCheckpoint.ledgerSequence === prev.ledgerSequence) {
    if (currentCheckpoint.ledgerId !== prev.ledgerId) {
      diagnostics.push(
        createResetDiagnostic(
          "warning",
          "LEDGER_HASH_DIVERGENCE",
          `Ledger ${String(currentCheckpoint.ledgerSequence)} hash diverged from recorded checkpoint, proving chain reset.`,
        ),
      );
      return {
        status: "reset_detected",
        reasonCode: "LEDGER_HASH_DIVERGENCE",
        summary: `Network reset detected: ledger sequence ${String(currentCheckpoint.ledgerSequence)} has a different ledger ID than the previous checkpoint.`,
        evidence: baseEvidence,
        diagnostics,
      };
    }

    diagnostics.push(
      createResetDiagnostic(
        "info",
        "IDENTICAL_LEDGER_CHECKPOINT",
        `Current ledger matches recorded checkpoint at sequence ${String(currentCheckpoint.ledgerSequence)}.`,
      ),
    );
    return {
      status: "not_detected",
      reasonCode: "IDENTICAL_LEDGER_CHECKPOINT",
      summary: `No network reset detected: ledger matches checkpoint at sequence ${String(currentCheckpoint.ledgerSequence)}.`,
      evidence: baseEvidence,
      diagnostics,
    };
  }

  // Case 2: Sequence decreased vs prior checkpoint. Sequence drop alone can be RPC replica lag;
  // forward closeTime confirms a newly started chain rather than an older ledger on the same chain.
  if (currentCheckpoint.ledgerSequence < prev.ledgerSequence) {
    if (prevTime !== undefined && currTime !== undefined && currTime > prevTime) {
      diagnostics.push(
        createResetDiagnostic(
          "warning",
          "SEQUENCE_REGRESSION_FORWARD_TIME",
          `Ledger sequence regressed (${String(prev.ledgerSequence)} -> ${String(currentCheckpoint.ledgerSequence)}) while closeTime moved forward (+${(currTime - prevTime).toString()}s), indicating a network reset.`,
        ),
      );
      return {
        status: "reset_detected",
        reasonCode: "SEQUENCE_REGRESSION_FORWARD_TIME",
        summary: `Network reset detected: ledger sequence dropped from ${String(prev.ledgerSequence)} to ${String(currentCheckpoint.ledgerSequence)} while close time advanced.`,
        evidence: baseEvidence,
        diagnostics,
      };
    }

    diagnostics.push(
      createResetDiagnostic(
        "warning",
        "SEQUENCE_REGRESSION_POSSIBLE_LAG",
        `Ledger sequence regressed (${String(prev.ledgerSequence)} -> ${String(currentCheckpoint.ledgerSequence)}) without advancing closeTime; could indicate a lagging RPC node rather than a network reset.`,
      ),
    );
    return {
      status: "inconclusive",
      reasonCode: "SEQUENCE_REGRESSION_POSSIBLE_LAG",
      summary: `Reset status is inconclusive: ledger sequence regressed from ${String(prev.ledgerSequence)} to ${String(currentCheckpoint.ledgerSequence)} without forward closeTime corroboration (possible RPC lag).`,
      evidence: baseEvidence,
      diagnostics,
    };
  }

  // Case 3: Sequence advanced. Reject non-monotonic timestamps as inconclusive anomalies.
  if (prevTime !== undefined && currTime !== undefined && currTime < prevTime) {
    diagnostics.push(
      createResetDiagnostic(
        "warning",
        "NON_MONOTONIC_CLOSE_TIME",
        `Ledger sequence advanced (${String(prev.ledgerSequence)} -> ${String(currentCheckpoint.ledgerSequence)}) while closeTime decreased; state continuity cannot be trusted.`,
      ),
    );
    return {
      status: "inconclusive",
      reasonCode: "NON_MONOTONIC_CLOSE_TIME",
      summary:
        "Reset status is inconclusive: ledger sequence increased while close time moved backward.",
      evidence: baseEvidence,
      diagnostics,
    };
  }

  diagnostics.push(
    createResetDiagnostic(
      "info",
      "LEDGER_ADVANCED",
      `Ledger sequence advanced normally (${String(prev.ledgerSequence)} -> ${String(currentCheckpoint.ledgerSequence)}).`,
    ),
  );
  return {
    status: "not_detected",
    reasonCode: "LEDGER_ADVANCED",
    summary: `No network reset detected: ledger advanced from ${String(prev.ledgerSequence)} to ${String(currentCheckpoint.ledgerSequence)}.`,
    evidence: baseEvidence,
    diagnostics,
  };
}

/**
 * Queries `getNetwork`, `getLatestLedger`, and optional `getHealth` on a read-only
 * RPC client and runs {@link detectNetworkReset}. Never modifies ledger state.
 */
export async function inspectNetworkForReset(
  reader: ResetInspectionRpcReader,
  expectedNetwork: SupportedNetwork,
  previousCheckpoint?: LedgerCheckpoint,
  observedMissingCount = 0,
): Promise<ResetDetectionResult> {
  assertSupportedNetworkName(expectedNetwork);
  assertNotMainnetPassphrase(getExpectedPassphrase(expectedNetwork));

  const [currentNetwork, currentLatestLedger, currentHealth] = await Promise.all([
    reader.getNetwork(),
    reader.getLatestLedger(),
    reader.getHealth !== undefined ? reader.getHealth() : Promise.resolve(undefined),
  ]);

  if (currentNetwork.network !== expectedNetwork) {
    throw new Error(
      `Connected RPC network "${currentNetwork.network}" does not match expected network "${expectedNetwork}".`,
    );
  }

  return detectNetworkReset({
    ...(previousCheckpoint !== undefined ? { previousCheckpoint } : {}),
    currentNetwork,
    currentLatestLedger,
    ...(currentHealth !== undefined ? { currentHealth } : {}),
    observedMissingCount,
  });
}
