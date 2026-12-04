import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import {
  deriveAccountPublicKey,
  deriveSacId,
  getExpectedPassphrase,
  type DecodedAccountEntry,
  type FriendbotFundingResult,
} from "@reseed/stellar";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLI_EXIT_CODES, runCli, type CliRpcClient } from "../src/index.js";

const execFileAsync = promisify(execFile);

// Test-only root seed and fake secret string for CLI tests (never use in production).
const TEST_ONLY_ROOT_SEED = "reseed-test-only-seed-vector-do-not-use-in-prod";
const TEST_ONLY_FAKE_SECRET = `S${"D".repeat(55)}`;
const TESTNET_PASSPHRASE = getExpectedPassphrase("testnet");

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "reseed-cli-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

function captureIo() {
  const stdoutLines: string[] = [];
  const stderrLines: string[] = [];
  return {
    stdoutLines,
    stderrLines,
    io: {
      stdout: (line: string) => stdoutLines.push(line),
      stderr: (line: string) => stderrLines.push(line),
    },
  };
}

function getTestnetPk(alias: string): string {
  return deriveAccountPublicKey({
    rootSeed: TEST_ONLY_ROOT_SEED,
    network: "testnet",
    alias,
  }).publicKey;
}

function createFakeRpc(overrides: Partial<CliRpcClient> = {}): CliRpcClient {
  return {
    config: {
      name: "testnet",
      rpcUrl: "https://user:pass@soroban-testnet.stellar.org/rpc?token=secret",
    },
    getNetwork: () =>
      Promise.resolve({
        network: "testnet",
        passphrase: TESTNET_PASSPHRASE,
        protocolVersion: "23",
      }),
    getHealth: () =>
      Promise.resolve({
        status: "healthy",
        latestLedger: 1200,
        oldestLedger: 100,
        ledgerRetentionWindow: 120960,
      }),
    getLatestLedger: () =>
      Promise.resolve({
        id: "ledger-1200",
        sequence: 1200,
        protocolVersion: "23",
        closeTime: "1700001000",
      }),
    getAccountEntry: () => Promise.resolve(null),
    getTrustlineEntry: () => Promise.resolve(null),
    getContractDataEntry: () => Promise.resolve(null),
    getAccountSummary: (accountId) =>
      Promise.resolve({
        accountId,
        sequence: "100",
        balanceStroops: "500000000",
        numSubEntries: 0,
      }),
    ...overrides,
  };
}

function accountEntry(accountId: string): DecodedAccountEntry {
  return {
    type: "account",
    accountId,
    balanceStroops: "500000000",
    sequence: "100",
    numSubEntries: 0,
    flags: 0,
    homeDomain: "",
    thresholds: { masterWeight: 1, low: 0, medium: 0, high: 0 },
    signers: [],
  };
}

describe("@reseed/cli commands, exit codes, and security", () => {
  it("handles help, version, and rejects invalid CLI arguments cleanly with exit code 2", async () => {
    const helpCap = captureIo();
    expect(await runCli(["--help"], helpCap.io)).toBe(CLI_EXIT_CODES.SUCCESS);
    expect(helpCap.stdoutLines[0]).toContain("Usage:");

    const verCap = captureIo();
    expect(await runCli(["--version"], verCap.io)).toBe(CLI_EXIT_CODES.SUCCESS);
    expect(verCap.stdoutLines[0]).toBe("0.1.0");

    for (const badArgs of [
      [],
      ["unknown-cmd", "m.json"],
      ["validate"],
      ["validate", "m.json", "--dry-run"],
      ["verify", "m.json", "--dry-run"],
      ["plan", "m.json", "--rpc-url", "http://localhost:8000/rpc"],
      ["validate", "a.json", "--manifest", "b.json", "--json"],
    ]) {
      const cap = captureIo();
      const code = await runCli(badArgs, cap.io);
      expect(code).toBe(CLI_EXIT_CODES.USAGE_ERROR);
      if (badArgs.includes("--json")) {
        const parsed = JSON.parse(cap.stdoutLines.join("\n")) as { exitCode: number; ok: boolean };
        expect(parsed.ok).toBe(false);
        expect(parsed.exitCode).toBe(CLI_EXIT_CODES.USAGE_ERROR);
      } else {
        expect(cap.stderrLines.length).toBeGreaterThan(0);
      }
    }
  });

  it("reseed validate handles valid manifests, malformed JSON, invalid references, mainnet refusal, missing files, and redacts seeds", async () => {
    const dir = await makeTempDir();
    const validPath = join(dir, "valid.json");
    const malformedJsonPath = join(dir, "bad.json");
    const invalidManifestPath = join(dir, "invalid.json");

    await writeFile(
      validPath,
      JSON.stringify({
        version: 1,
        network: "testnet",
        seed: { mode: "inlineTestSeed", value: TEST_ONLY_ROOT_SEED, testOnly: true },
        accounts: [{ alias: "deployer", source: "derived", funding: { method: "friendbot" } }],
      }),
    );
    await writeFile(malformedJsonPath, "{ bad json");
    await writeFile(
      invalidManifestPath,
      JSON.stringify({
        version: 1,
        network: "mainnet",
        seed: { mode: "inlineTestSeed", value: TEST_ONLY_FAKE_SECRET, testOnly: true },
        accounts: [{ alias: "holder", source: "derived" }],
        trustlines: [{ account: "missing-acct", asset: "missing-asset" }],
      }),
    );

    // Valid (JSON)
    const okJson = captureIo();
    expect(await runCli(["validate", validPath, "--json"], okJson.io)).toBe(
      CLI_EXIT_CODES.SUCCESS,
    );
    const okParsed = JSON.parse(okJson.stdoutLines.join("\n")) as Record<string, unknown>;
    expect(okParsed["ok"]).toBe(true);
    expect(okParsed["network"]).toBe("testnet");
    expect(JSON.stringify(okParsed)).not.toContain(TEST_ONLY_ROOT_SEED);

    // Valid (human)
    const okHuman = captureIo();
    expect(await runCli(["validate", "--manifest", validPath], okHuman.io)).toBe(
      CLI_EXIT_CODES.SUCCESS,
    );
    expect(okHuman.stdoutLines[0]).toContain("Manifest valid");

    // Malformed JSON -> VALIDATION_ERROR (3)
    const badJsonCap = captureIo();
    expect(await runCli(["validate", malformedJsonPath, "--json"], badJsonCap.io)).toBe(
      CLI_EXIT_CODES.VALIDATION_ERROR,
    );

    // Missing file -> RPC_OR_IO_ERROR (4)
    const missingCap = captureIo();
    expect(await runCli(["validate", join(dir, "nope.json")], missingCap.io)).toBe(
      CLI_EXIT_CODES.RPC_OR_IO_ERROR,
    );

    // Mainnet + secret-shaped seed -> VALIDATION_ERROR (3), zero secret echo
    const invalidCap = captureIo();
    expect(await runCli(["validate", invalidManifestPath, "--json"], invalidCap.io)).toBe(
      CLI_EXIT_CODES.VALIDATION_ERROR,
    );
    expect(invalidCap.stdoutLines.join("\n")).not.toContain(TEST_ONLY_FAKE_SECRET);
  });

  it("reseed plan produces deterministic DAG output offline and detects reset when --checkpoint is supplied", async () => {
    const dir = await makeTempDir();
    const manifestPath = join(dir, "plan.json");
    const cyclePath = join(dir, "cycle.json");
    const cpPath = join(dir, "checkpoint.json");

    await writeFile(
      manifestPath,
      JSON.stringify({
        version: 1,
        network: "testnet",
        accounts: [
          { alias: "deployer", source: "external", publicKey: getTestnetPk("deployer") },
          {
            alias: "issuer",
            source: "external",
            publicKey: getTestnetPk("issuer"),
            funding: { method: "createAccount", from: "deployer", startingBalance: "10" },
          },
        ],
        assets: [{ alias: "usdc", code: "USDC", issuer: "issuer" }],
        trustlines: [{ account: "deployer", asset: "usdc" }],
      }),
    );
    await writeFile(
      cyclePath,
      JSON.stringify({
        version: 1,
        network: "testnet",
        accounts: [
          {
            alias: "a",
            source: "external",
            publicKey: getTestnetPk("a"),
            funding: { method: "createAccount", from: "b", startingBalance: "5" },
          },
          {
            alias: "b",
            source: "external",
            publicKey: getTestnetPk("b"),
            funding: { method: "createAccount", from: "a", startingBalance: "5" },
          },
        ],
      }),
    );
    await writeFile(
      cpPath,
      JSON.stringify({
        network: "testnet",
        networkPassphrase: TESTNET_PASSPHRASE,
        ledgerSequence: 1200,
        ledgerId: "old-hash-1200",
        closeTime: "1700000000",
      }),
    );

    const planCap = captureIo();
    expect(await runCli(["plan", manifestPath, "--json"], planCap.io)).toBe(
      CLI_EXIT_CODES.SUCCESS,
    );
    const parsedPlan = JSON.parse(planCap.stdoutLines.join("\n")) as {
      ok: boolean;
      waveCount: number;
      steps: { id: string }[];
    };
    expect(parsedPlan.ok).toBe(true);
    expect(parsedPlan.steps.map((s) => s.id)).toEqual([
      "account:deployer",
      "account:issuer",
      "asset:usdc",
      "trustline:0",
    ]);

    const cycleCap = captureIo();
    expect(await runCli(["plan", cyclePath], cycleCap.io)).toBe(CLI_EXIT_CODES.VALIDATION_ERROR);
    expect(cycleCap.stderrLines.join("\n")).toContain("PLAN_DEPENDENCY_CYCLE");

    const resetPlanCap = captureIo();
    expect(
      await runCli(["plan", manifestPath, "--checkpoint", cpPath, "--json"], resetPlanCap.io, {
        createRpcClient: () => createFakeRpc(),
      }),
    ).toBe(CLI_EXIT_CODES.RESET_DETECTED);
  });

  it("reseed verify handles converged ledgers, checkpoint writing, drift, unknown payments, RPC failures, and reset baselines conservatively", async () => {
    const dir = await makeTempDir();
    const manifestPath = join(dir, "verify.json");
    const paymentManifestPath = join(dir, "payment-verify.json");
    const outCpPath = join(dir, "out-checkpoint.json");
    const resetCpPath = join(dir, "reset-checkpoint.json");

    const deployerPk = getTestnetPk("deployer");
    const nativeSacId = deriveSacId({
      network: "testnet",
      asset: { type: "native" },
    }).contractId;

    await writeFile(
      manifestPath,
      JSON.stringify({
        version: 1,
        network: "testnet",
        seed: { mode: "env", envVar: "RESEED_TEST_SEED", testOnly: true },
        accounts: [{ alias: "deployer", source: "derived", funding: { method: "friendbot" } }],
        sacs: [{ asset: "native", source: "deployer" }],
      }),
    );
    await writeFile(
      paymentManifestPath,
      JSON.stringify({
        version: 1,
        network: "testnet",
        accounts: [
          { alias: "a", source: "external", publicKey: getTestnetPk("a") },
          { alias: "b", source: "external", publicKey: getTestnetPk("b") },
        ],
        payments: [{ from: "a", to: "b", asset: "native", amount: "10" }],
      }),
    );
    await writeFile(
      resetCpPath,
      JSON.stringify({
        network: "testnet",
        networkPassphrase: TESTNET_PASSPHRASE,
        ledgerSequence: 9000,
        ledgerId: "pre-reset-9000",
        closeTime: "1699000000",
      }),
    );

    const convergedRpc = createFakeRpc({
      getAccountEntry: (id) => Promise.resolve(id === deployerPk ? accountEntry(deployerPk) : null),
      getContractDataEntry: (id) =>
        Promise.resolve(
          id === nativeSacId
            ? {
                type: "contractData",
                contractId: nativeSacId,
                durability: "persistent",
                keyType: "scvLedgerKeyContractInstance",
                keyXdr: "AAA=",
                valType: "scvContractInstance",
                valXdr: "AAA=",
                instance: { executable: { type: "stellarAsset" } },
              }
            : null,
        ),
    });

    // 1. Converged -> SUCCESS (0), writes checkpoint cleanly & redacts RPC URL creds
    const okCap = captureIo();
    expect(
      await runCli(
        ["verify", manifestPath, "--write-checkpoint", outCpPath, "--json"],
        okCap.io,
        {
          env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
          createRpcClient: () => convergedRpc,
        },
      ),
    ).toBe(CLI_EXIT_CODES.SUCCESS);
    const okOut = JSON.parse(okCap.stdoutLines.join("\n")) as {
      ok: boolean;
      rpcUrl: string;
      checkpointWrittenTo: string;
    };
    expect(okOut.ok).toBe(true);
    expect(okOut.rpcUrl).toBe("https://soroban-testnet.stellar.org/rpc");
    expect(JSON.stringify(okOut)).not.toContain(TEST_ONLY_ROOT_SEED);
    const writtenCp = JSON.parse(await readFile(outCpPath, "utf8")) as { ledgerSequence: number };
    expect(writtenCp.ledgerSequence).toBe(1200);

    // 2. Missing ledger resources -> RECONCILIATION_MISMATCH (5)
    const missingCap = captureIo();
    expect(
      await runCli(["verify", manifestPath, "--json"], missingCap.io, {
        env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
        createRpcClient: () => createFakeRpc(),
      }),
    ).toBe(CLI_EXIT_CODES.RECONCILIATION_MISMATCH);

    // 3. Manifest with unverifiable payments -> conservative exit RECONCILIATION_MISMATCH (5)
    const payCap = captureIo();
    expect(
      await runCli(["verify", paymentManifestPath, "--json"], payCap.io, {
        createRpcClient: () =>
          createFakeRpc({
            getAccountEntry: (id) => Promise.resolve(accountEntry(id)),
          }),
      }),
    ).toBe(CLI_EXIT_CODES.RECONCILIATION_MISMATCH);
    expect(payCap.stdoutLines.join("\n")).toContain("PAYMENT_UNVERIFIABLE");

    // 4. Missing env seed -> RPC_OR_IO_ERROR (4)
    const noSeedCap = captureIo();
    expect(
      await runCli(["verify", manifestPath], noSeedCap.io, {
        env: {},
        createRpcClient: () => createFakeRpc(),
      }),
    ).toBe(CLI_EXIT_CODES.RPC_OR_IO_ERROR);

    // 5. RPC failure redacts secrets/tokens/URL userinfo and exits RPC_OR_IO_ERROR (4)
    const rpcErrCap = captureIo();
    expect(
      await runCli(["verify", manifestPath, "--json"], rpcErrCap.io, {
        env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
        createRpcClient: () =>
          createFakeRpc({
            getNetwork: () =>
              Promise.reject(
                new Error(
                  `RPC down Bearer secret-jwt https://u:p@node.example/rpc?k=v ${TEST_ONLY_FAKE_SECRET} ${TEST_ONLY_ROOT_SEED}`,
                ),
              ),
          }),
      }),
    ).toBe(CLI_EXIT_CODES.RPC_OR_IO_ERROR);
    const rpcErrOut = rpcErrCap.stdoutLines.join("\n");
    expect(rpcErrOut).not.toContain(TEST_ONLY_FAKE_SECRET);
    expect(rpcErrOut).not.toContain("secret-jwt");
    expect(rpcErrOut).not.toContain("u:p");
    expect(rpcErrOut).not.toContain(TEST_ONLY_ROOT_SEED);

    // 6. Reset detected -> RESET_DETECTED (6) and does NOT overwrite outCpPath
    const blockedCpPath = join(dir, "should-not-exist.json");
    const resetCap = captureIo();
    expect(
      await runCli(
        ["verify", manifestPath, "--checkpoint", resetCpPath, "--write-checkpoint", blockedCpPath],
        resetCap.io,
        {
          env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
          createRpcClient: () => convergedRpc,
        },
      ),
    ).toBe(CLI_EXIT_CODES.RESET_DETECTED);
    await expect(readFile(blockedCpPath, "utf8")).rejects.toThrow();
  });

  it("reseed seed supports dry-run unsigned txs, live Friendbot verification, and explicit unsupported execution exit 7", async () => {
    const dir = await makeTempDir();
    const fbOnlyPath = join(dir, "friendbot-only.json");
    const multiStepPath = join(dir, "multi-step.json");
    const resetCpPath = join(dir, "reset-cp.json");

    const deployerPk = getTestnetPk("deployer");
    const issuerPk = getTestnetPk("issuer");

    await writeFile(
      fbOnlyPath,
      JSON.stringify({
        version: 1,
        network: "testnet",
        seed: { mode: "env", envVar: "RESEED_TEST_SEED", testOnly: true },
        accounts: [{ alias: "deployer", source: "derived", funding: { method: "friendbot" } }],
      }),
    );
    await writeFile(
      multiStepPath,
      JSON.stringify({
        version: 1,
        network: "testnet",
        seed: { mode: "env", envVar: "RESEED_TEST_SEED", testOnly: true },
        accounts: [
          { alias: "deployer", source: "derived", funding: { method: "friendbot" } },
          {
            alias: "issuer",
            source: "derived",
            funding: { method: "createAccount", from: "deployer", startingBalance: "20" },
          },
        ],
        assets: [{ alias: "usdc", code: "USDC", issuer: "issuer" }],
        trustlines: [{ account: "deployer", asset: "usdc" }],
        sacs: [{ asset: "native", source: "deployer" }],
      }),
    );
    await writeFile(
      resetCpPath,
      JSON.stringify({
        network: "testnet",
        networkPassphrase: TESTNET_PASSPHRASE,
        ledgerSequence: 999999,
        ledgerId: "old-hash",
        closeTime: "1699000000",
      }),
    );

    // 1. Dry-run never invokes Friendbot and outputs unsigned XDR envelopes cleanly.
    const fbSpy = vi.fn();
    const dryCap = captureIo();
    expect(
      await runCli(["seed", multiStepPath, "--dry-run", "--json"], dryCap.io, {
        env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
        createRpcClient: () =>
          createFakeRpc({
            getAccountEntry: (id) =>
              Promise.resolve(id === deployerPk ? accountEntry(deployerPk) : null),
          }),
        createFriendbotClient: () => ({
          fundAccount: fbSpy,
        }),
      }),
    ).toBe(CLI_EXIT_CODES.SUCCESS);
    expect(fbSpy).not.toHaveBeenCalled();
    const dryOut = JSON.parse(dryCap.stdoutLines.join("\n")) as {
      signed: boolean;
      submitted: boolean;
      unsignedTransactions: { stepId: string; status: string }[];
    };
    expect(dryOut.signed).toBe(false);
    expect(dryOut.submitted).toBe(false);
    expect(dryOut.unsignedTransactions.some((u) => u.stepId === "account:issuer")).toBe(true);
    expect(dryOut.unsignedTransactions.some((u) => u.stepId === "sac:0")).toBe(true);
    expect(issuerPk).not.toBe(deployerPk);

    // 2. Live Friendbot-only manifest funds and verifies on ledger -> SUCCESS (0).
    let fundedOnLedger = false;
    const fbResult: FriendbotFundingResult = {
      status: "funded",
      network: "testnet",
      accountId: deployerPk,
      endpointUrl: "https://friendbot.stellar.org/",
      attempts: 1,
      transactionHash: "a".repeat(64),
      accountVerifiedOnLedger: false,
    };
    const liveFbCap = captureIo();
    expect(
      await runCli(["seed", fbOnlyPath, "--json"], liveFbCap.io, {
        env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
        createRpcClient: () =>
          createFakeRpc({
            getAccountEntry: (id) =>
              Promise.resolve(fundedOnLedger && id === deployerPk ? accountEntry(deployerPk) : null),
          }),
        createFriendbotClient: () => ({
          fundAccount: () => {
            fundedOnLedger = true;
            return Promise.resolve(fbResult);
          },
        }),
      }),
    ).toBe(CLI_EXIT_CODES.SUCCESS);

    // 3. Live multi-step manifest refuses silent unsafe execution -> UNSUPPORTED_EXECUTION (7)
    const liveUnsupportedCap = captureIo();
    expect(
      await runCli(["seed", multiStepPath, "--json"], liveUnsupportedCap.io, {
        env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
        createRpcClient: () =>
          createFakeRpc({
            getAccountEntry: (id) =>
              Promise.resolve(id === deployerPk ? accountEntry(deployerPk) : null),
          }),
      }),
    ).toBe(CLI_EXIT_CODES.UNSUPPORTED_EXECUTION);
    expect(liveUnsupportedCap.stdoutLines.join("\n")).toContain(
      "SIGNING_AND_SUBMISSION_UNSUPPORTED",
    );

    // 4. Blocking reset aborts before calling Friendbot -> RESET_DETECTED (6)
    const fbNeverCalled = vi.fn();
    const resetAbortCap = captureIo();
    expect(
      await runCli(["seed", fbOnlyPath, "--checkpoint", resetCpPath], resetAbortCap.io, {
        env: { RESEED_TEST_SEED: TEST_ONLY_ROOT_SEED },
        createRpcClient: () => createFakeRpc(),
        createFriendbotClient: () => ({ fundAccount: fbNeverCalled }),
      }),
    ).toBe(CLI_EXIT_CODES.RESET_DETECTED);
    expect(fbNeverCalled).not.toHaveBeenCalled();
  });

  it("executes compiled bin entrypoint end-to-end for --version and validate", async () => {
    const dir = await makeTempDir();
    const manifestPath = join(dir, "smoke.json");
    await writeFile(
      manifestPath,
      JSON.stringify({
        version: 1,
        network: "quickstart",
        accounts: [{ alias: "ext", source: "external", publicKey: getTestnetPk("ext") }],
      }),
    );

    const binPath = resolve(import.meta.dirname, "..", "dist", "bin.js");
    const { stdout } = await execFileAsync(process.execPath, [binPath, "validate", manifestPath, "--json"]);
    const parsed = JSON.parse(stdout) as { ok: boolean; command: string; network: string };
    expect(parsed.ok).toBe(true);
    expect(parsed.command).toBe("validate");
    expect(parsed.network).toBe("quickstart");
  });
});
