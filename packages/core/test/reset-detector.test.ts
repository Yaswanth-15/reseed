import {
  MainnetRefusedError,
  NetworkMismatchError,
  getExpectedPassphrase,
} from "@reseed/stellar";
import { describe, expect, it } from "vitest";
import {
  detectNetworkReset,
  inspectNetworkForReset,
  type LedgerCheckpoint,
} from "../src/index.js";

const TEST_ONLY_FAKE_SECRET = `S${"C".repeat(55)}`;

const TESTNET_PASSPHRASE = getExpectedPassphrase("testnet");
const QUICKSTART_PASSPHRASE = getExpectedPassphrase("quickstart");

const BASE_TESTNET_CHECKPOINT: LedgerCheckpoint = {
  network: "testnet",
  networkPassphrase: TESTNET_PASSPHRASE,
  ledgerSequence: 500000,
  ledgerId: "hash-500000",
  closeTime: "1700001000",
  oldestLedger: 400000,
  protocolVersion: "23",
};

describe("packages/core network reset detection", () => {
  it("returns inconclusive when baseline is absent and never infers reset from missing resources or low sequence alone", () => {
    const result = detectNetworkReset({
      currentNetwork: {
        network: "quickstart",
        passphrase: QUICKSTART_PASSPHRASE,
        protocolVersion: "23",
      },
      currentLatestLedger: {
        id: "hash-11",
        sequence: 11,
        protocolVersion: "23",
        closeTime: "1700000050",
      },
      currentHealth: {
        status: "healthy",
        latestLedger: 11,
        oldestLedger: 1,
        ledgerRetentionWindow: 120960,
      },
      observedMissingCount: 5,
    });

    expect(result.status).toBe("inconclusive");
    expect(result.reasonCode).toBe("NO_BASELINE");
    expect(
      result.diagnostics.some((d) => d.code === "MISSING_RESOURCES_NOT_PROOF"),
    ).toBe(true);
  });

  it("detects conflicting_history_detected when sequence equals baseline but ledger hash diverges", () => {
    const result = detectNetworkReset({
      previousCheckpoint: BASE_TESTNET_CHECKPOINT,
      currentNetwork: {
        network: "testnet",
        passphrase: TESTNET_PASSPHRASE,
        protocolVersion: "23",
      },
      currentLatestLedger: {
        id: "different-hash-500000",
        sequence: 500000,
        protocolVersion: "23",
        closeTime: "1700500000",
      },
    });

    expect(result.status).toBe("conflicting_history_detected");
    expect(result.reasonCode).toBe("LEDGER_HASH_DIVERGENCE");
    expect(result.limitations.length).toBeGreaterThanOrEqual(3);
  });

  it("classifies sequence regression with forward closeTime as suspected_reset rather than absolute proof", () => {
    const result = detectNetworkReset({
      previousCheckpoint: BASE_TESTNET_CHECKPOINT,
      currentNetwork: {
        network: "testnet",
        passphrase: TESTNET_PASSPHRASE,
        protocolVersion: "23",
      },
      currentLatestLedger: {
        id: "new-genesis-42",
        sequence: 42,
        protocolVersion: "23",
        closeTime: "1700100000",
      },
    });

    expect(result.status).toBe("suspected_reset");
    expect(result.reasonCode).toBe("SEQUENCE_REGRESSION_FORWARD_TIME");
    expect(result.evidence.sequenceDelta).toBe(42 - 500000);
    expect(result.evidence.closeTimeDeltaSeconds).toBe("99000");
  });

  it("treats sequence regression without forward closeTime as inconclusive possible RPC lag", () => {
    const result = detectNetworkReset({
      previousCheckpoint: BASE_TESTNET_CHECKPOINT,
      currentNetwork: {
        network: "testnet",
        passphrase: TESTNET_PASSPHRASE,
        protocolVersion: "23",
      },
      currentLatestLedger: {
        id: "older-hash-499998",
        sequence: 499998,
        protocolVersion: "23",
        closeTime: "1700000990", // earlier closeTime -> lagging replica
      },
    });

    expect(result.status).toBe("inconclusive");
    expect(result.reasonCode).toBe("SEQUENCE_REGRESSION_POSSIBLE_LAG");
  });

  it("reports not_detected on normal chain progression even when accounts or contracts are missing", () => {
    const result = detectNetworkReset({
      previousCheckpoint: BASE_TESTNET_CHECKPOINT,
      currentNetwork: {
        network: "testnet",
        passphrase: TESTNET_PASSPHRASE,
        protocolVersion: "23",
      },
      currentLatestLedger: {
        id: "hash-500010",
        sequence: 500010,
        protocolVersion: "23",
        closeTime: "1700001050",
      },
      observedMissingCount: 3,
    });

    expect(result.status).toBe("not_detected");
    expect(result.reasonCode).toBe("LEDGER_ADVANCED");
    expect(
      result.diagnostics.some((d) => d.code === "MISSING_RESOURCES_NOT_PROOF"),
    ).toBe(true);
  });

  it("inspects RPC client asynchronously and refuses mismatched or unsupported/mainnet networks", async () => {
    const inspected = await inspectNetworkForReset(
      {
        getNetwork: () =>
          Promise.resolve({
            network: "testnet",
            passphrase: TESTNET_PASSPHRASE,
            protocolVersion: "23",
          }),
        getLatestLedger: () =>
          Promise.resolve({
            id: BASE_TESTNET_CHECKPOINT.ledgerId,
            sequence: BASE_TESTNET_CHECKPOINT.ledgerSequence,
            protocolVersion: "23",
            closeTime: "1700001000",
          }),
      },
      "testnet",
      BASE_TESTNET_CHECKPOINT,
    );

    expect(inspected.status).toBe("not_detected");
    expect(inspected.reasonCode).toBe("IDENTICAL_LEDGER_CHECKPOINT");

    await expect(
      inspectNetworkForReset(
        {
          getNetwork: () =>
            Promise.resolve({
              network: "testnet",
              passphrase: TESTNET_PASSPHRASE,
              protocolVersion: "23",
            }),
          getLatestLedger: () =>
            Promise.resolve({
              id: "x",
              sequence: 1,
              protocolVersion: "23",
              closeTime: "1",
            }),
        },
        "mainnet" as never,
      ),
    ).rejects.toThrow(MainnetRefusedError);

    await expect(
      inspectNetworkForReset(
        {
          getNetwork: () =>
            Promise.resolve({
              network: "quickstart",
              passphrase: QUICKSTART_PASSPHRASE,
              protocolVersion: "23",
            }),
          getLatestLedger: () =>
            Promise.resolve({
              id: "x",
              sequence: 1,
              protocolVersion: "23",
              closeTime: "1",
            }),
        },
        "testnet",
      ),
    ).rejects.toThrow(NetworkMismatchError);
  });

  it("handles RPC failures cleanly: preserves usable observations on getHealth failure and returns sanitized inconclusive on essential RPC failures", async () => {
    // 1. Optional getHealth failure must NOT discard valid getNetwork + getLatestLedger observations.
    const healthFail = await inspectNetworkForReset(
      {
        getNetwork: () =>
          Promise.resolve({
            network: "testnet",
            passphrase: TESTNET_PASSPHRASE,
            protocolVersion: "23",
          }),
        getLatestLedger: () =>
          Promise.resolve({
            id: "different-hash-500000",
            sequence: 500000,
            protocolVersion: "23",
            closeTime: "1700500000",
          }),
        getHealth: () =>
          Promise.reject(
            new Error(
              `health failed Bearer health-secret https://u:p@rpc.example.com/rpc?token=abc ${TEST_ONLY_FAKE_SECRET}`,
            ),
          ),
      },
      "testnet",
      BASE_TESTNET_CHECKPOINT,
    );

    expect(healthFail.status).toBe("conflicting_history_detected");
    expect(healthFail.reasonCode).toBe("LEDGER_HASH_DIVERGENCE");
    expect(healthFail.diagnostics.some((d) => d.code === "RPC_HEALTH_UNAVAILABLE")).toBe(true);
    const healthSerialized = JSON.stringify(healthFail);
    expect(healthSerialized).not.toContain(TEST_ONLY_FAKE_SECRET);
    expect(healthSerialized).not.toContain("health-secret");
    expect(healthSerialized).not.toContain("u:p");
    expect(healthSerialized).not.toContain("token=abc");

    // 2. Failed getLatestLedger returns structured inconclusive without leaking secrets/URLs.
    const latestFail = await inspectNetworkForReset(
      {
        getNetwork: () =>
          Promise.resolve({
            network: "testnet",
            passphrase: TESTNET_PASSPHRASE,
            protocolVersion: "23",
          }),
        getLatestLedger: () =>
          Promise.reject(
            new Error(
              `latest failed Bearer latest-secret https://user:pw@rpc.example.com/rpc?key=xyz ${TEST_ONLY_FAKE_SECRET}`,
            ),
          ),
      },
      "testnet",
      BASE_TESTNET_CHECKPOINT,
      2,
    );

    expect(latestFail.status).toBe("inconclusive");
    expect(latestFail.reasonCode).toBe("RPC_OBSERVATION_INCOMPLETE");
    expect(latestFail.evidence.observedMissingCount).toBe(2);
    expect(latestFail.diagnostics.some((d) => d.code === "MISSING_RESOURCES_NOT_PROOF")).toBe(
      true,
    );
    const latestSerialized = JSON.stringify(latestFail);
    expect(latestSerialized).not.toContain(TEST_ONLY_FAKE_SECRET);
    expect(latestSerialized).not.toContain("latest-secret");
    expect(latestSerialized).not.toContain("user:pw");
    expect(latestSerialized).not.toContain("key=xyz");

    // 3. Failed getNetwork returns structured inconclusive with sanitized diagnostics.
    const netFail = await inspectNetworkForReset(
      {
        getNetwork: () =>
          Promise.reject(
            new Error(`net failed Bearer net-secret https://a:b@rpc.example.com/rpc?x=1`),
          ),
        getLatestLedger: () =>
          Promise.resolve({
            id: "hash-1",
            sequence: 1,
            protocolVersion: "23",
            closeTime: "100",
          }),
      },
      "testnet",
      BASE_TESTNET_CHECKPOINT,
    );

    expect(netFail.status).toBe("inconclusive");
    expect(netFail.reasonCode).toBe("RPC_OBSERVATION_INCOMPLETE");
    const netSerialized = JSON.stringify(netFail);
    expect(netSerialized).not.toContain("net-secret");
    expect(netSerialized).not.toContain("a:b");
    expect(netSerialized).not.toContain("x=1");
  });
});
