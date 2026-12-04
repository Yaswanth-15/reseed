import {
  Asset,
  Keypair,
  Networks,
  StrKey,
  Transaction,
  xdr,
} from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_BASE_FEE_STROOPS,
  DEFAULT_TRANSACTION_TIMEOUT_SECONDS,
  InvalidInputError,
  MAX_OPERATIONS_PER_TRANSACTION,
  MAX_TRANSACTION_FEE_STROOPS,
  MAX_TRANSACTION_TIMEOUT_SECONDS,
  MainnetRefusedError,
  RpcRequestError,
  STELLAR_ACCOUNT_FLAGS,
  SourceAccountNotFoundError,
  UnsupportedNetworkError,
  buildChangeTrustTransaction,
  buildClassicOperationsTransaction,
  buildCreateAccountTransaction,
  buildDeploySacTransaction,
  buildPaymentTransaction,
  buildSetOptionsTransaction,
  deriveSacId,
  parseStellarAmountString,
  type ClassicOperationInput,
  type IssuedAssetRef,
  type SupportedNetwork,
} from "../src/index.js";
import { createRpcClientWithAdapter, type RpcServerAdapter } from "../src/rpc-client.js";

function createAccountEntryResponse(
  accountId: string,
  sequence: bigint,
  ledgerSeq = 200,
): Awaited<ReturnType<RpcServerAdapter["getLedgerEntries"]>> {
  const kp = Keypair.fromPublicKey(accountId);
  const val = xdr.LedgerEntryData.account(
    new xdr.AccountEntry({
      accountId: kp.xdrPublicKey(),
      balance: 1_000_000_000n,
      seqNum: sequence,
      numSubEntries: 0,
      inflationDest: null,
      flags: 0,
      homeDomain: "",
      thresholds: Buffer.from([1, 0, 0, 0]),
      signers: [],
      ext: xdr.AccountEntryExt.v0(),
    }),
  );
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: kp.xdrPublicKey() }));
  return {
    latestLedger: ledgerSeq,
    entries: [{ key, val, lastModifiedLedgerSeq: ledgerSeq - 1 }],
  };
}

describe("packages/stellar classic operations & SAC deployer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds unsigned createAccount transactions preserving exact decimal amounts and sequence increments", async () => {
    // Test-only ephemeral keypairs (never funded or committed).
    const sourceId = Keypair.random().publicKey();
    const destinationId = Keypair.random().publicKey();

    const res = await buildCreateAccountTransaction({
      network: "testnet",
      sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "41" },
      destination: destinationId,
      startingBalance: "10.0000001",
    });

    expect(res.signed).toBe(false);
    expect(res.submitted).toBe(false);
    expect(res.network).toBe("testnet");
    expect(res.networkPassphrase).toBe(Networks.TESTNET);
    expect(res.operationType).toBe("createAccount");
    expect(res.sourceAccount).toBe(sourceId);
    expect(res.operationSourceAccount).toBeUndefined();
    expect(res.accountSequenceBefore).toBe("41");
    expect(res.transactionSequence).toBe("42");
    expect(res.feeStroops).toBe(DEFAULT_BASE_FEE_STROOPS);
    expect(res.timeoutSeconds).toBe(DEFAULT_TRANSACTION_TIMEOUT_SECONDS);

    const tx = new Transaction(res.transactionXdr, Networks.TESTNET);
    expect(tx.signatures).toHaveLength(0);
    expect(tx.source).toBe(sourceId);
    expect(tx.sequence).toBe("42");
    expect(tx.fee).toBe(DEFAULT_BASE_FEE_STROOPS);
    expect(tx.operations).toHaveLength(1);
    expect(tx.operations[0]).toEqual({
      type: "createAccount",
      destination: destinationId,
      startingBalance: "10.0000001",
    });
  });

  it("builds unsigned setOptions transactions with flags, thresholds, homeDomain, and all 4 signer types", async () => {
    // Test-only ephemeral keypairs.
    const sourceId = Keypair.random().publicKey();
    const inflationDestId = Keypair.random().publicKey();
    const cosignerKp = Keypair.random();
    const hash32 = "a".repeat(64);
    const preAuthHash = "b".repeat(64);
    const signedPayloadKey = StrKey.encodeSignedPayload(
      new xdr.SignerKeyEd25519SignedPayload({
        ed25519: cosignerKp.xdrPublicKey().ed25519,
        payload: Buffer.from("reseed-payload", "utf8"),
      }).toXdr(),
    );

    const flagsRes = await buildSetOptionsTransaction({
      network: "quickstart",
      sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "9" },
      inflationDest: inflationDestId,
      setFlags: STELLAR_ACCOUNT_FLAGS.required | STELLAR_ACCOUNT_FLAGS.revocable,
      clearFlags: STELLAR_ACCOUNT_FLAGS.clawbackEnabled,
      masterWeight: 10,
      lowThreshold: 1,
      medThreshold: 5,
      highThreshold: 8,
      homeDomain: "reseed.example",
      signer: { type: "ed25519PublicKey", publicKey: cosignerKp.publicKey(), weight: 2 },
    });

    const flagsTx = new Transaction(flagsRes.transactionXdr, Networks.STANDALONE);
    expect(flagsTx.signatures).toHaveLength(0);
    expect(flagsTx.operations[0]).toEqual({
      type: "setOptions",
      inflationDest: inflationDestId,
      setFlags: 3,
      clearFlags: 8,
      masterWeight: 10,
      lowThreshold: 1,
      medThreshold: 5,
      highThreshold: 8,
      homeDomain: "reseed.example",
      signer: { ed25519PublicKey: cosignerKp.publicKey(), weight: 2 },
    });

    for (const signer of [
      { type: "sha256Hash" as const, hashHex: hash32, weight: 3 },
      { type: "preAuthTx" as const, hashHex: preAuthHash, weight: 4 },
      { type: "signedPayload" as const, payloadStrKey: signedPayloadKey, weight: 0 },
    ]) {
      const signerRes = await buildSetOptionsTransaction({
        network: "futurenet",
        sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "1" },
        signer,
      });
      const signerTx = new Transaction(signerRes.transactionXdr, Networks.FUTURENET);
      expect(signerTx.signatures).toHaveLength(0);
      expect(signerTx.operations[0]?.type).toBe("setOptions");
    }
  });

  it("builds unsigned changeTrust transactions for issued assets with explicit, zero, and default limits", async () => {
    // Test-only ephemeral keypairs.
    const sourceId = Keypair.random().publicKey();
    const issuerId = Keypair.random().publicKey();
    const usdc: IssuedAssetRef = { type: "issued", code: "USDC", issuer: issuerId };

    const explicitRes = await buildChangeTrustTransaction({
      network: "testnet",
      sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "100" },
      asset: usdc,
      limit: "50000.25",
    });
    const explicitTx = new Transaction(explicitRes.transactionXdr, Networks.TESTNET);
    expect(explicitTx.signatures).toHaveLength(0);
    expect(explicitTx.operations[0]).toMatchObject({
      type: "changeTrust",
      limit: "50000.2500000",
    });

    // Limit "0" removes a trustline per Stellar specification.
    const deleteRes = await buildChangeTrustTransaction({
      network: "testnet",
      sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "100" },
      asset: usdc,
      limit: "0",
    });
    const deleteTx = new Transaction(deleteRes.transactionXdr, Networks.TESTNET);
    expect(deleteTx.operations[0]).toMatchObject({
      type: "changeTrust",
      limit: "0.0000000",
    });

    // Omitted limit defaults to protocol maximum int64.
    const defaultRes = await buildChangeTrustTransaction({
      network: "testnet",
      sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "100" },
      asset: usdc,
    });
    const defaultTx = new Transaction(defaultRes.transactionXdr, Networks.TESTNET);
    expect(defaultTx.operations[0]).toMatchObject({
      type: "changeTrust",
      limit: "922337203685.4775807",
    });

    // Native XLM cannot have a classic trustline.
    await expect(
      buildChangeTrustTransaction({
        network: "testnet",
        sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "100" },
        asset: { type: "native" } as unknown as IssuedAssetRef,
      }),
    ).rejects.toThrow(InvalidInputError);
  });

  it("builds unsigned payment transactions for native XLM and issued assets", async () => {
    // Test-only ephemeral keypairs.
    const sourceId = Keypair.random().publicKey();
    const destinationId = Keypair.random().publicKey();
    const issuerId = Keypair.random().publicKey();

    const nativeRes = await buildPaymentTransaction({
      network: "quickstart",
      sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "0" },
      destination: destinationId,
      asset: { type: "native" },
      amount: "25.0000001",
    });
    const nativeTx = new Transaction(nativeRes.transactionXdr, Networks.STANDALONE);
    expect(nativeTx.signatures).toHaveLength(0);
    expect(nativeTx.sequence).toBe("1");
    expect(nativeTx.operations[0]).toEqual({
      type: "payment",
      destination: destinationId,
      asset: Asset.native(),
      amount: "25.0000001",
    });

    const issuedRes = await buildPaymentTransaction({
      network: "futurenet",
      sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "5" },
      destination: destinationId,
      asset: { type: "issued", code: "RESEEDTOKEN1", issuer: issuerId },
      amount: "999999.1234567",
    });
    const issuedTx = new Transaction(issuedRes.transactionXdr, Networks.FUTURENET);
    expect(issuedTx.signatures).toHaveLength(0);
    expect(issuedTx.operations[0]).toEqual({
      type: "payment",
      destination: destinationId,
      asset: new Asset("RESEEDTOKEN1", issuerId),
      amount: "999999.1234567",
    });
  });

  it("builds native and issued-asset SAC deployment transactions with expectedSacId matching deriveSacId", async () => {
    // Test-only ephemeral keypairs.
    const sourceId = Keypair.random().publicKey();
    const issuerId = Keypair.random().publicKey();

    for (const network of ["quickstart", "testnet", "futurenet"] as const) {
      const expectedNativeSac = deriveSacId({ network, asset: { type: "native" } }).contractId;
      const nativeSacRes = await buildDeploySacTransaction({
        network,
        sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "12" },
        asset: { type: "native" },
      });

      expect(nativeSacRes.signed).toBe(false);
      expect(nativeSacRes.submitted).toBe(false);
      expect(nativeSacRes.operationType).toBe("createStellarAssetContract");
      expect(nativeSacRes.asset).toEqual({ type: "native" });
      expect(nativeSacRes.expectedSacId).toBe(expectedNativeSac);

      const tx = new Transaction(nativeSacRes.transactionXdr, nativeSacRes.networkPassphrase);
      expect(tx.signatures).toHaveLength(0);
      expect(tx.operations).toHaveLength(1);
      expect(tx.operations[0]?.type).toBe("invokeHostFunction");
      if (tx.operations[0]?.type === "invokeHostFunction") {
        expect(tx.operations[0].func.type).toBe("hostFunctionTypeCreateContract");
      }

      const issuedAsset: IssuedAssetRef = { type: "issued", code: "USDC", issuer: issuerId };
      const expectedIssuedSac = deriveSacId({ network, asset: issuedAsset }).contractId;
      const issuedSacRes = await buildDeploySacTransaction({
        network,
        sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "12" },
        asset: issuedAsset,
      });

      expect(issuedSacRes.asset).toEqual(issuedAsset);
      expect(issuedSacRes.expectedSacId).toBe(expectedIssuedSac);
      expect(StrKey.isValidContract(issuedSacRes.expectedSacId)).toBe(true);
    }
  });

  it("validates public keys, issuers, asset codes, amounts, thresholds, weights, flags, and homeDomain", async () => {
    // Test-only ephemeral keypair & secret seed.
    const kp = Keypair.random();
    const validId = kp.publicKey();
    const secret = kp.secret();
    const contractId = StrKey.encodeContract(Buffer.alloc(32, 3));
    const snapshot = { kind: "snapshot" as const, accountId: validId, sequence: "1" };

    // Invalid public keys / issuers (including secret seed without leakage)
    for (const badKey of ["", "not-a-key", contractId, secret]) {
      let caught: unknown;
      try {
        await buildCreateAccountTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          destination: badKey,
          startingBalance: "10",
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(InvalidInputError);
      expect((caught as Error).message).not.toContain(secret);

      await expect(
        buildChangeTrustTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          asset: { type: "issued", code: "USDC", issuer: badKey },
        }),
      ).rejects.toThrow(InvalidInputError);
    }

    // Invalid asset codes
    for (const badCode of ["", "TOOLONGCODE13", "US$C", "bad space"]) {
      await expect(
        buildPaymentTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          destination: Keypair.random().publicKey(),
          asset: { type: "issued", code: badCode, issuer: validId },
          amount: "5",
        }),
      ).rejects.toThrow(InvalidInputError);
    }

    // Amount precision, negative, zero-where-prohibited, scientific notation, overflow (no float!)
    for (const badAmount of [
      "",
      " 10",
      "10 ",
      "-1",
      "+1",
      "1e5",
      ".5",
      "5.",
      "NaN",
      "Infinity",
      "1.12345678", // 8 decimals (> 7 max)
      "922337203685.4775808", // int64 max + 1 stroop
    ]) {
      expect(() =>
        parseStellarAmountString(badAmount, { allowZero: true, label: "test" }),
      ).toThrow(InvalidInputError);
    }
    for (const zeroVal of ["0", "0.0", "0.0000000"]) {
      await expect(
        buildCreateAccountTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          destination: Keypair.random().publicKey(),
          startingBalance: zeroVal,
        }),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        buildPaymentTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          destination: Keypair.random().publicKey(),
          asset: { type: "native" },
          amount: zeroVal,
        }),
      ).rejects.toThrow(InvalidInputError);
    }
    expect(
      parseStellarAmountString("0.0000001", { allowZero: false, label: "min" }),
    ).toBe("0.0000001");
    expect(
      parseStellarAmountString("922337203685.4775807", { allowZero: false, label: "max" }),
    ).toBe("922337203685.4775807");

    // Thresholds, signer weights, flags, homeDomain, empty setOptions
    await expect(
      buildSetOptionsTransaction({ network: "testnet", sourceAccount: snapshot }),
    ).rejects.toThrow(InvalidInputError);

    for (const badWeight of [-1, 256, 1.5, Number.NaN]) {
      await expect(
        buildSetOptionsTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          masterWeight: badWeight,
        }),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        buildSetOptionsTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          lowThreshold: badWeight,
        }),
      ).rejects.toThrow(InvalidInputError);
      await expect(
        buildSetOptionsTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          signer: { type: "ed25519PublicKey", publicKey: Keypair.random().publicKey(), weight: badWeight },
        }),
      ).rejects.toThrow(InvalidInputError);
    }

    await expect(
      buildSetOptionsTransaction({
        network: "testnet",
        sourceAccount: snapshot,
        setFlags: 16,
      }),
    ).rejects.toThrow(InvalidInputError);
    await expect(
      buildSetOptionsTransaction({
        network: "testnet",
        sourceAccount: snapshot,
        setFlags: STELLAR_ACCOUNT_FLAGS.required,
        clearFlags: STELLAR_ACCOUNT_FLAGS.required,
      }),
    ).rejects.toThrow(InvalidInputError);
    await expect(
      buildSetOptionsTransaction({
        network: "testnet",
        sourceAccount: snapshot,
        homeDomain: "a".repeat(33),
      }),
    ).rejects.toThrow(InvalidInputError);
  });

  it("refuses mainnet, rejects unsupported networks, and handles RPC account loading errors cleanly", async () => {
    // Test-only ephemeral keypairs.
    const sourceId = Keypair.random().publicKey();
    const destinationId = Keypair.random().publicKey();
    const snapshot = { kind: "snapshot" as const, accountId: sourceId, sequence: "1" };

    for (const mainnetName of ["mainnet", "pubnet", "public", "MAINNET"]) {
      await expect(
        buildPaymentTransaction({
          network: mainnetName as SupportedNetwork,
          sourceAccount: snapshot,
          destination: destinationId,
          asset: { type: "native" },
          amount: "1",
        }),
      ).rejects.toThrow(MainnetRefusedError);

      await expect(
        buildDeploySacTransaction({
          network: mainnetName as SupportedNetwork,
          sourceAccount: snapshot,
          asset: { type: "native" },
        }),
      ).rejects.toThrow(MainnetRefusedError);
    }

    await expect(
      buildCreateAccountTransaction({
        network: "devnet" as SupportedNetwork,
        sourceAccount: snapshot,
        destination: destinationId,
        startingBalance: "10",
      }),
    ).rejects.toThrow(UnsupportedNetworkError);

    // RPC source loading succeeds using only getLedgerEntries (no Horizon, no signing/submission).
    const getLedgerEntriesSpy = vi.fn<RpcServerAdapter["getLedgerEntries"]>(() =>
      Promise.resolve(createAccountEntryResponse(sourceId, 88n)),
    );
    const rpcClient = createRpcClientWithAdapter(
      "testnet",
      {
        getHealth: () =>
          Promise.resolve({
            status: "healthy",
            latestLedger: 200,
            oldestLedger: 1,
            ledgerRetentionWindow: 1000,
          }),
        getNetwork: () =>
          Promise.resolve({
            passphrase: Networks.TESTNET,
            protocolVersion: "23",
          }),
        getLatestLedger: () =>
          Promise.reject(new Error("Should not call getLatestLedger")),
        getLedgerEntries: getLedgerEntriesSpy,
      },
    );

    const rpcBuilt = await buildPaymentTransaction({
      network: "testnet",
      sourceAccount: { kind: "rpc", accountId: sourceId, rpcClient },
      destination: destinationId,
      asset: { type: "native" },
      amount: "12.5",
    });
    expect(getLedgerEntriesSpy).toHaveBeenCalledTimes(1);
    expect(rpcBuilt.accountSequenceBefore).toBe("88");
    expect(rpcBuilt.transactionSequence).toBe("89");
    expect(rpcBuilt.signed).toBe(false);
    expect(rpcBuilt.submitted).toBe(false);

    // Missing source account on RPC throws SourceAccountNotFoundError (never swallowed).
    const missingRpcClient = createRpcClientWithAdapter("testnet", {
      getHealth: () =>
        Promise.resolve({
          status: "healthy",
          latestLedger: 200,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        }),
      getNetwork: () =>
        Promise.resolve({ passphrase: Networks.TESTNET, protocolVersion: "23" }),
      getLatestLedger: () => Promise.reject(new Error("Unused")),
      getLedgerEntries: () => Promise.resolve({ latestLedger: 200, entries: [] }),
    });
    await expect(
      buildPaymentTransaction({
        network: "testnet",
        sourceAccount: { kind: "rpc", accountId: sourceId, rpcClient: missingRpcClient },
        destination: destinationId,
        asset: { type: "native" },
        amount: "1",
      }),
    ).rejects.toThrow(SourceAccountNotFoundError);

    // RPC transport errors propagate cleanly as RpcRequestError (never swallowed).
    const failingRpcClient = createRpcClientWithAdapter("testnet", {
      getHealth: () =>
        Promise.resolve({
          status: "healthy",
          latestLedger: 200,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        }),
      getNetwork: () =>
        Promise.resolve({ passphrase: Networks.TESTNET, protocolVersion: "23" }),
      getLatestLedger: () => Promise.reject(new Error("Unused")),
      getLedgerEntries: () => Promise.reject(new Error("RPC 503 Unavailable")),
    });
    await expect(
      buildPaymentTransaction({
        network: "testnet",
        sourceAccount: { kind: "rpc", accountId: sourceId, rpcClient: failingRpcClient },
        destination: destinationId,
        asset: { type: "native" },
        amount: "1",
      }),
    ).rejects.toThrow(RpcRequestError);

    // Mismatched RPC client network rejected explicitly.
    await expect(
      buildPaymentTransaction({
        network: "quickstart",
        sourceAccount: { kind: "rpc", accountId: sourceId, rpcClient },
        destination: destinationId,
        asset: { type: "native" },
        amount: "1",
      }),
    ).rejects.toThrow(InvalidInputError);

    // Snapshot sequence upper bound (`Int64.MAX_VALUE - 1`)
    await expect(
      buildPaymentTransaction({
        network: "testnet",
        sourceAccount: { kind: "snapshot", accountId: sourceId, sequence: "9223372036854775807" },
        destination: destinationId,
        asset: { type: "native" },
        amount: "1",
      }),
    ).rejects.toThrow(InvalidInputError);
  });

  it("enforces fee/timeout bounds, deterministic network passphrases, explicit operationSource semantics, and SDK/secret-free DTOs", async () => {
    // Test-only ephemeral keypairs.
    const txSource = Keypair.random().publicKey();
    const opSource = Keypair.random().publicKey();
    const destination = Keypair.random().publicKey();
    const snapshot = { kind: "snapshot" as const, accountId: txSource, sequence: "50" };

    // Deterministic fake wall-clock time for timeout verification.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    const resWithOpSource = await buildPaymentTransaction({
      network: "futurenet",
      sourceAccount: snapshot,
      destination,
      asset: { type: "native" },
      amount: "1",
      feeStroops: "2500",
      timeoutSeconds: 120,
      operationSource: opSource,
    });

    expect(resWithOpSource.networkPassphrase).toBe(Networks.FUTURENET);
    expect(resWithOpSource.sourceAccount).toBe(txSource);
    expect(resWithOpSource.operationSourceAccount).toBe(opSource);
    expect(resWithOpSource.feeStroops).toBe("2500");
    expect(resWithOpSource.timeoutSeconds).toBe(120);

    const tx = new Transaction(resWithOpSource.transactionXdr, Networks.FUTURENET);
    expect(tx.source).toBe(txSource);
    expect(tx.operations[0]?.source).toBe(opSource);
    expect(tx.fee).toBe("2500");
    expect(tx.timeBounds).toEqual({
      minTime: "0",
      maxTime: String(Math.floor(Date.parse("2026-01-01T00:00:00.000Z") / 1000) + 120),
    });

    // Wrong passphrase yields different transaction signature base hash.
    const txWrongPassphrase = new Transaction(resWithOpSource.transactionXdr, Networks.TESTNET);
    expect(Buffer.from(tx.hash()).toString("hex")).not.toBe(
      Buffer.from(txWrongPassphrase.hash()).toString("hex"),
    );

    // TimeoutInfinite (0) produces unbounded timeBounds { minTime: "0", maxTime: "0" }.
    const infiniteTimeoutRes = await buildCreateAccountTransaction({
      network: "quickstart",
      sourceAccount: snapshot,
      destination,
      startingBalance: "5",
      feeStroops: MAX_TRANSACTION_FEE_STROOPS,
      timeoutSeconds: 0,
    });
    const infiniteTx = new Transaction(infiniteTimeoutRes.transactionXdr, Networks.STANDALONE);
    expect(infiniteTx.timeBounds).toEqual({ minTime: "0", maxTime: "0" });
    expect(infiniteTx.fee).toBe(String(MAX_TRANSACTION_FEE_STROOPS));

    // Invalid fees & timeouts rejected cleanly.
    for (const badFee of ["99", "0", "-100", "100.5", "4294967296", "abc"]) {
      await expect(
        buildCreateAccountTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          destination,
          startingBalance: "10",
          feeStroops: badFee,
        }),
      ).rejects.toThrow(InvalidInputError);
    }
    for (const badTimeout of [-1, 1.5, Number.NaN, MAX_TRANSACTION_TIMEOUT_SECONDS + 1]) {
      await expect(
        buildCreateAccountTransaction({
          network: "testnet",
          sourceAccount: snapshot,
          destination,
          startingBalance: "10",
          timeoutSeconds: badTimeout,
        }),
      ).rejects.toThrow(InvalidInputError);
    }

    // Invalid operationSource rejected explicitly (empty string must NOT silently drop).
    await expect(
      buildPaymentTransaction({
        network: "testnet",
        sourceAccount: snapshot,
        destination,
        asset: { type: "native" },
        amount: "1",
        operationSource: "",
      }),
    ).rejects.toThrow(InvalidInputError);

    // Verify DTO contains strictly plain serializable fields, no SDK instances, no secret keys.
    const parsed = JSON.parse(JSON.stringify(resWithOpSource)) as Record<string, unknown>;
    expect(parsed).toEqual(resWithOpSource);
    expect(Object.keys(resWithOpSource)).not.toContain("secret");
    expect(Object.keys(resWithOpSource)).not.toContain("keypair");
  });

  it("builds ordered unsigned multi-operation classic transactions and decodes XDR accurately", async () => {
    // Test-only ephemeral keypairs.
    const txSourceId = Keypair.random().publicKey();
    const newAccountId = Keypair.random().publicKey();
    const issuerId = Keypair.random().publicKey();
    const inflationDestId = Keypair.random().publicKey();
    const opSourceId = Keypair.random().publicKey();
    const asset: IssuedAssetRef = { type: "issued", code: "USDX", issuer: issuerId };

    const result = await buildClassicOperationsTransaction({
      network: "testnet",
      sourceAccount: { kind: "snapshot", accountId: txSourceId, sequence: "41" },
      feeStroops: "250",
      timeoutSeconds: 600,
      allowPayments: true,
      operations: [
        {
          kind: "createAccount",
          destination: newAccountId,
          startingBalance: "25.0000000",
        },
        {
          kind: "setOptions",
          inflationDest: inflationDestId,
          homeDomain: "batch.reseed.test",
          operationSource: opSourceId,
        },
        {
          kind: "changeTrust",
          asset,
          limit: "5000.5",
          operationSource: newAccountId,
        },
        {
          kind: "payment",
          destination: newAccountId,
          asset,
          amount: "100.0000001",
        },
      ],
    });

    expect(result.signed).toBe(false);
    expect(result.submitted).toBe(false);
    expect(result.network).toBe("testnet");
    expect(result.networkPassphrase).toBe(Networks.TESTNET);
    expect(result.sourceAccount).toBe(txSourceId);
    expect(result.operationCount).toBe(4);
    expect(result.operationTypes).toEqual([
      "createAccount",
      "setOptions",
      "changeTrust",
      "payment",
    ]);
    expect(result.operationSources).toEqual([null, opSourceId, newAccountId, null]);
    expect(result.accountSequenceBefore).toBe("41");
    expect(result.transactionSequence).toBe("42");
    expect(result.feeStroopsPerOperation).toBe("250");
    expect(result.totalFeeStroops).toBe("1000");
    expect(result.timeoutSeconds).toBe(600);

    const decodedTx = new Transaction(result.transactionXdr, Networks.TESTNET);
    expect(decodedTx.signatures).toHaveLength(0);
    expect(decodedTx.source).toBe(txSourceId);
    expect(decodedTx.sequence).toBe("42");
    expect(decodedTx.fee).toBe("1000");
    expect(decodedTx.operations.map((op) => op.type)).toEqual([
      "createAccount",
      "setOptions",
      "changeTrust",
      "payment",
    ]);
    expect(decodedTx.operations[0]?.source).toBeUndefined();
    expect(decodedTx.operations[1]?.source).toBe(opSourceId);
    expect(decodedTx.operations[2]?.source).toBe(newAccountId);
    expect(decodedTx.operations[3]?.source).toBeUndefined();
    if (decodedTx.operations[1]?.type === "setOptions") {
      expect(decodedTx.operations[1].inflationDest).toBe(inflationDestId);
      expect(decodedTx.operations[1].homeDomain).toBe("batch.reseed.test");
    }
    if (decodedTx.operations[3]?.type === "payment") {
      expect(decodedTx.operations[3].amount).toBe("100.0000001");
      expect(decodedTx.operations[3].asset.getCode()).toBe("USDX");
    }
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("enforces 1-100 operation bounds, uint32 total fee limit, and ADR-0007 payment opt-in", async () => {
    // Test-only ephemeral keypairs.
    const sourceId = Keypair.random().publicKey();
    const destId = Keypair.random().publicKey();
    const snapshot = { kind: "snapshot" as const, accountId: sourceId, sequence: "10" };

    // Empty operations rejected cleanly.
    await expect(
      buildClassicOperationsTransaction({
        network: "quickstart",
        sourceAccount: snapshot,
        operations: [],
      }),
    ).rejects.toThrow(InvalidInputError);

    // Exactly 100 operations succeeds with exact totalFeeStroops scaling.
    const ops100: ClassicOperationInput[] = Array.from(
      { length: MAX_OPERATIONS_PER_TRANSACTION },
      () => ({ kind: "setOptions", homeDomain: "ok.example" }),
    );
    const maxOpsResult = await buildClassicOperationsTransaction({
      network: "quickstart",
      sourceAccount: snapshot,
      feeStroops: "150",
      operations: ops100,
    });
    expect(maxOpsResult.operationCount).toBe(100);
    expect(maxOpsResult.feeStroopsPerOperation).toBe("150");
    expect(maxOpsResult.totalFeeStroops).toBe("15000");
    expect(new Transaction(maxOpsResult.transactionXdr, Networks.STANDALONE).operations).toHaveLength(
      100,
    );

    // 101 operations rejected.
    await expect(
      buildClassicOperationsTransaction({
        network: "quickstart",
        sourceAccount: snapshot,
        operations: [...ops100, { kind: "setOptions", homeDomain: "overflow.example" }],
      }),
    ).rejects.toThrow(InvalidInputError);

    // Total fee exceeding uint32 (4294967295 * 2) rejected, while <= uint32 (2147483647 * 2) succeeds.
    await expect(
      buildClassicOperationsTransaction({
        network: "quickstart",
        sourceAccount: snapshot,
        feeStroops: MAX_TRANSACTION_FEE_STROOPS,
        operations: [
          { kind: "setOptions", homeDomain: "a" },
          { kind: "setOptions", homeDomain: "b" },
        ],
      }),
    ).rejects.toThrow(InvalidInputError);

    const maxValidTotalFeeResult = await buildClassicOperationsTransaction({
      network: "quickstart",
      sourceAccount: snapshot,
      feeStroops: 2_147_483_647,
      operations: [
        { kind: "setOptions", homeDomain: "a" },
        { kind: "setOptions", homeDomain: "b" },
      ],
    });
    expect(maxValidTotalFeeResult.totalFeeStroops).toBe("4294967294");

    // ADR-0007 D3: payment inside batch without allowPayments: true must fail BEFORE RPC call.
    const rpcSpy = vi.fn<RpcServerAdapter["getLedgerEntries"]>(() =>
      Promise.resolve(createAccountEntryResponse(sourceId, 5n)),
    );
    const rpcClient = createRpcClientWithAdapter("testnet", {
      getHealth: () =>
        Promise.resolve({
          status: "healthy",
          latestLedger: 100,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        }),
      getNetwork: () => Promise.resolve({ passphrase: Networks.TESTNET, protocolVersion: "23" }),
      getLatestLedger: () => Promise.reject(new Error("Should not call getLatestLedger")),
      getLedgerEntries: rpcSpy,
    });

    await expect(
      buildClassicOperationsTransaction({
        network: "testnet",
        sourceAccount: { kind: "rpc", accountId: sourceId, rpcClient },
        operations: [
          { kind: "setOptions", homeDomain: "pre-check" },
          { kind: "payment", destination: destId, asset: { type: "native" }, amount: "5" },
        ],
      }),
    ).rejects.toThrow(InvalidInputError);
    expect(rpcSpy).not.toHaveBeenCalled();

    // Non-boolean allowPayments rejected explicitly.
    await expect(
      buildClassicOperationsTransaction({
        network: "testnet",
        sourceAccount: snapshot,
        allowPayments: "yes" as unknown as boolean,
        operations: [{ kind: "setOptions", homeDomain: "x" }],
      }),
    ).rejects.toThrow(InvalidInputError);

    // Non-classic / Soroban / invalid op kinds rejected cleanly.
    await expect(
      buildClassicOperationsTransaction({
        network: "testnet",
        sourceAccount: snapshot,
        operations: [
          {
            kind: "createStellarAssetContract",
            asset: { type: "native" },
          } as unknown as ClassicOperationInput,
        ],
      }),
    ).rejects.toThrow(InvalidInputError);

    // Bad amount precision inside multi-op batch rejected with BigInt validation.
    await expect(
      buildClassicOperationsTransaction({
        network: "testnet",
        sourceAccount: snapshot,
        allowPayments: true,
        operations: [
          { kind: "payment", destination: destId, asset: { type: "native" }, amount: "1.12345678" },
        ],
      }),
    ).rejects.toThrow(InvalidInputError);
  });

  it("handles RPC source loading, mainnet refusal, and secret sanitization in multi-op builder", async () => {
    // Test-only ephemeral keypair; secret value must NEVER leak into thrown errors.
    const testOnlyKp = Keypair.random();
    const leakedSecretAttempt = testOnlyKp.secret();
    const destId = Keypair.random().publicKey();

    await expect(
      buildClassicOperationsTransaction({
        network: "mainnet" as SupportedNetwork,
        sourceAccount: { kind: "snapshot", accountId: testOnlyKp.publicKey(), sequence: "1" },
        operations: [{ kind: "createAccount", destination: destId, startingBalance: "10" }],
      }),
    ).rejects.toThrow(MainnetRefusedError);

    // Passing a secret string in sourceAccount / operationSource / destination must reject & redact.
    for (const attempt of [
      buildClassicOperationsTransaction({
        network: "testnet",
        sourceAccount: { kind: "snapshot", accountId: leakedSecretAttempt, sequence: "1" },
        operations: [{ kind: "setOptions", homeDomain: "safe" }],
      }),
      buildClassicOperationsTransaction({
        network: "testnet",
        sourceAccount: { kind: "snapshot", accountId: testOnlyKp.publicKey(), sequence: "1" },
        operations: [{ kind: "createAccount", destination: leakedSecretAttempt, startingBalance: "10" }],
      }),
      buildClassicOperationsTransaction({
        network: "testnet",
        sourceAccount: { kind: "snapshot", accountId: testOnlyKp.publicKey(), sequence: "1" },
        operations: [
          { kind: "setOptions", homeDomain: "safe", operationSource: leakedSecretAttempt },
        ],
      }),
    ]) {
      try {
        await attempt;
        throw new Error("Expected InvalidInputError");
      } catch (err) {
        expect(err).toBeInstanceOf(InvalidInputError);
        expect((err as Error).message).not.toContain(leakedSecretAttempt);
      }
    }

    // RPC source loading increments sequence and propagates missing-account errors.
    const presentRpcClient = createRpcClientWithAdapter("futurenet", {
      getHealth: () =>
        Promise.resolve({
          status: "healthy",
          latestLedger: 500,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        }),
      getNetwork: () =>
        Promise.resolve({ passphrase: Networks.FUTURENET, protocolVersion: "23" }),
      getLatestLedger: () => Promise.reject(new Error("Should not call getLatestLedger")),
      getLedgerEntries: () => Promise.resolve(createAccountEntryResponse(testOnlyKp.publicKey(), 77n)),
    });

    const rpcMultiResult = await buildClassicOperationsTransaction({
      network: "futurenet",
      sourceAccount: { kind: "rpc", accountId: testOnlyKp.publicKey(), rpcClient: presentRpcClient },
      operations: [
        { kind: "createAccount", destination: destId, startingBalance: "10" },
        { kind: "setOptions", homeDomain: "future.reseed", operationSource: destId },
      ],
    });
    expect(rpcMultiResult.accountSequenceBefore).toBe("77");
    expect(rpcMultiResult.transactionSequence).toBe("78");
    expect(rpcMultiResult.signed).toBe(false);
    expect(rpcMultiResult.submitted).toBe(false);

    const missingRpcClient = createRpcClientWithAdapter("futurenet", {
      getHealth: () =>
        Promise.resolve({
          status: "healthy",
          latestLedger: 500,
          oldestLedger: 1,
          ledgerRetentionWindow: 1000,
        }),
      getNetwork: () =>
        Promise.resolve({ passphrase: Networks.FUTURENET, protocolVersion: "23" }),
      getLatestLedger: () => Promise.reject(new Error("Should not call getLatestLedger")),
      getLedgerEntries: () => Promise.resolve({ latestLedger: 500, entries: [] }),
    });

    await expect(
      buildClassicOperationsTransaction({
        network: "futurenet",
        sourceAccount: { kind: "rpc", accountId: testOnlyKp.publicKey(), rpcClient: missingRpcClient },
        operations: [{ kind: "setOptions", homeDomain: "missing" }],
      }),
    ).rejects.toThrow(SourceAccountNotFoundError);
  });
});
