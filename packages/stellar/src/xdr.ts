import { Address, Asset, Keypair, StrKey, xdr } from "@stellar/stellar-sdk";
import { InvalidInputError, UnsupportedLedgerEntryError } from "./errors.js";

/**
 * Classic issued Stellar asset reference (`CODE:ISSUER`).
 *
 * @see https://developers.stellar.org/docs/glossary/assets
 */
export interface IssuedAssetRef {
  readonly type: "issued";
  readonly code: string;
  readonly issuer: string;
}

export type ClassicAssetRef = { readonly type: "native" } | IssuedAssetRef;

/**
 * Soroban contract data durability tier.
 *
 * @see https://developers.stellar.org/docs/learn/smart-contract-internals/state-archival
 */
export type ContractDataDurability = "persistent" | "temporary";

/**
 * Typed key specification for building `LedgerKey.contractData` XDR keys.
 */
export type ContractDataKeyInput =
  | { readonly kind: "instance" }
  | {
      readonly kind: "symbol";
      readonly symbol: string;
      readonly durability: ContractDataDurability;
    }
  | {
      readonly kind: "rawKeyXdr";
      readonly keyScValBase64: string;
      readonly durability: ContractDataDurability;
    };

export interface DecodedAccountThresholds {
  readonly masterWeight: number;
  readonly low: number;
  readonly medium: number;
  readonly high: number;
}

export type DecodedSignerType = "ed25519" | "preAuthTx" | "sha256Hash" | "signedPayload";

export interface DecodedAccountSigner {
  readonly type: DecodedSignerType;
  readonly key: string;
  readonly weight: number;
}

export interface DecodedAccountEntry {
  readonly type: "account";
  readonly accountId: string;
  readonly balanceStroops: string;
  readonly sequence: string;
  readonly numSubEntries: number;
  readonly flags: number;
  readonly homeDomain: string;
  readonly thresholds: DecodedAccountThresholds;
  readonly signers: readonly DecodedAccountSigner[];
}

export interface DecodedTrustlineEntry {
  readonly type: "trustline";
  readonly accountId: string;
  readonly asset: ClassicAssetRef;
  readonly balanceStroops: string;
  readonly limitStroops: string;
  readonly flags: number;
}

export type DecodedContractExecutable =
  | { readonly type: "stellarAsset" }
  | { readonly type: "wasm"; readonly wasmHashHex: string }
  | { readonly type: "externalRef"; readonly ownerContractId: string };

export interface DecodedContractInstance {
  readonly executable: DecodedContractExecutable;
}

export interface DecodedContractDataEntry {
  readonly type: "contractData";
  readonly contractId: string;
  readonly durability: ContractDataDurability;
  readonly keyType: string;
  readonly keyXdr: string;
  readonly valType: string;
  readonly valXdr: string;
  readonly instance?: DecodedContractInstance;
}

export type DecodedLedgerEntryData =
  | DecodedAccountEntry
  | DecodedTrustlineEntry
  | DecodedContractDataEntry;

export type DecodedLedgerKey =
  | { readonly type: "account"; readonly accountId: string }
  | { readonly type: "trustline"; readonly accountId: string; readonly asset: ClassicAssetRef }
  | {
      readonly type: "contractData";
      readonly contractId: string;
      readonly durability: ContractDataDurability;
      readonly keyType: string;
      readonly keyXdr: string;
    };

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function assertValidPublicKey(accountId: string, label = "Account identifier"): void {
  if (!StrKey.isValidEd25519PublicKey(accountId)) {
    throw new InvalidInputError(
      `${label} must be a valid Stellar Ed25519 public key (G...).`,
    );
  }
}

function assertValidContractId(contractId: string): void {
  if (!StrKey.isValidContract(contractId)) {
    throw new InvalidInputError("Contract identifier must be a valid Stellar contract ID (C...).");
  }
}

function assertNonEmptyBase64(rawBase64: string, label: string): string {
  const trimmed = rawBase64.trim();
  if (trimmed.length === 0 || trimmed.length % 4 !== 0 || !BASE64_PATTERN.test(trimmed)) {
    throw new InvalidInputError(`Malformed base64 string for ${label}.`);
  }
  return trimmed;
}

function toSdkAsset(asset: IssuedAssetRef): Asset {
  assertValidPublicKey(asset.issuer, "Asset issuer");
  try {
    return new Asset(asset.code, asset.issuer);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new InvalidInputError(`Invalid issued asset: ${detail}`);
  }
}

function toDurabilityXdr(durability: ContractDataDurability): xdr.ContractDataDurability {
  return durability === "persistent"
    ? xdr.ContractDataDurability.persistent
    : xdr.ContractDataDurability.temporary;
}

function decodeDurabilityXdr(durability: xdr.ContractDataDurability): ContractDataDurability {
  return durability.name === "persistent" ? "persistent" : "temporary";
}

function encodePublicKeyXdr(publicKey: xdr.PublicKey): string {
  return StrKey.encodeEd25519PublicKey(publicKey.value.toBytes());
}

function decodeTrustlineAssetXdr(asset: xdr.TrustLineAsset): ClassicAssetRef {
  switch (asset.type) {
    case "assetTypeNative":
      return { type: "native" };
    case "assetTypeCreditAlphanum4": {
      const sdkAsset = Asset.fromOperation(xdr.Asset.assetTypeCreditAlphanum4(asset.value));
      return {
        type: "issued",
        code: sdkAsset.getCode(),
        issuer: encodePublicKeyXdr(asset.value.issuer),
      };
    }
    case "assetTypeCreditAlphanum12": {
      const sdkAsset = Asset.fromOperation(xdr.Asset.assetTypeCreditAlphanum12(asset.value));
      return {
        type: "issued",
        code: sdkAsset.getCode(),
        issuer: encodePublicKeyXdr(asset.value.issuer),
      };
    }
    case "assetTypePoolShare":
      throw new UnsupportedLedgerEntryError("trustline:assetTypePoolShare");
  }
}

function decodeSignerXdr(signer: xdr.Signer): DecodedAccountSigner {
  const key = signer.key;
  switch (key.type) {
    case "signerKeyTypeEd25519":
      return {
        type: "ed25519",
        key: StrKey.encodeEd25519PublicKey(key.value.toBytes()),
        weight: signer.weight,
      };
    case "signerKeyTypePreAuthTx":
      return {
        type: "preAuthTx",
        key: StrKey.encodePreAuthTx(key.value.toBytes()),
        weight: signer.weight,
      };
    case "signerKeyTypeHashX":
      return {
        type: "sha256Hash",
        key: StrKey.encodeSha256Hash(key.value.toBytes()),
        weight: signer.weight,
      };
    case "signerKeyTypeEd25519SignedPayload":
      return {
        type: "signedPayload",
        key: StrKey.encodeSignedPayload(key.value.toXdr()),
        weight: signer.weight,
      };
  }
}

function decodeContractExecutableXdr(executable: xdr.ContractExecutable): DecodedContractExecutable {
  switch (executable.type) {
    case "contractExecutableStellarAsset":
      return { type: "stellarAsset" };
    case "contractExecutableWasm":
      return {
        type: "wasm",
        wasmHashHex: Buffer.from(executable.value.toBytes()).toString("hex"),
      };
    case "contractExecutableExternalRef":
      return {
        type: "externalRef",
        ownerContractId: Address.fromScAddress(executable.value.executableOwner).toString(),
      };
  }
}

/**
 * Builds a base64-encoded `LedgerKey.account` XDR string.
 *
 * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
 */
export function buildAccountLedgerKeyBase64(accountId: string): string {
  return buildAccountLedgerKeyXdr(accountId).toXdr("base64");
}

/**
 * Builds a base64-encoded `LedgerKey.trustline` XDR string for an issued asset.
 *
 * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
 */
export function buildTrustlineLedgerKeyBase64(accountId: string, asset: IssuedAssetRef): string {
  return buildTrustlineLedgerKeyXdr(accountId, asset).toXdr("base64");
}

/**
 * Builds a base64-encoded `LedgerKey.contractData` XDR string.
 *
 * @see https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getLedgerEntries
 */
export function buildContractDataLedgerKeyBase64(
  contractId: string,
  key: ContractDataKeyInput,
): string {
  return buildContractDataLedgerKeyXdr(contractId, key).toXdr("base64");
}

/**
 * Builds a base64-encoded persistent `LedgerKey.contractData` XDR string for a
 * contract's instance entry (`SCV_LEDGER_KEY_CONTRACT_INSTANCE`).
 */
export function buildContractInstanceLedgerKeyBase64(contractId: string): string {
  return buildContractDataLedgerKeyBase64(contractId, { kind: "instance" });
}

/**
 * Internal SDK-typed builder for `xdr.LedgerKey.account`.
 */
export function buildAccountLedgerKeyXdr(accountId: string): xdr.LedgerKey {
  assertValidPublicKey(accountId);
  return xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({
      accountId: Keypair.fromPublicKey(accountId).xdrPublicKey(),
    }),
  );
}

/**
 * Internal SDK-typed builder for `xdr.LedgerKey.trustline`.
 */
export function buildTrustlineLedgerKeyXdr(accountId: string, asset: IssuedAssetRef): xdr.LedgerKey {
  assertValidPublicKey(accountId);
  const sdkAsset = toSdkAsset(asset);
  return xdr.LedgerKey.trustline(
    new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(accountId).xdrPublicKey(),
      asset: sdkAsset.toTrustLineXdrObject(),
    }),
  );
}

/**
 * Internal SDK-typed builder for `xdr.LedgerKey.contractData`.
 */
export function buildContractDataLedgerKeyXdr(
  contractId: string,
  key: ContractDataKeyInput,
): xdr.LedgerKey {
  assertValidContractId(contractId);
  const contractAddress = Address.fromString(contractId).toScAddress();

  let scKey: xdr.ScVal;
  let durability: xdr.ContractDataDurability;

  switch (key.kind) {
    case "instance":
      scKey = xdr.ScVal.scvLedgerKeyContractInstance();
      durability = xdr.ContractDataDurability.persistent;
      break;
    case "symbol":
      if (key.symbol.length === 0 || key.symbol.length > 32) {
        throw new InvalidInputError("Soroban symbol key must be 1 to 32 characters.");
      }
      scKey = xdr.ScVal.scvSymbol(key.symbol);
      durability = toDurabilityXdr(key.durability);
      break;
    case "rawKeyXdr": {
      const normalized = assertNonEmptyBase64(key.keyScValBase64, "ScVal key");
      try {
        scKey = xdr.ScVal.fromXdr(normalized, "base64");
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new InvalidInputError(`Invalid ScVal key XDR: ${detail}`);
      }
      durability = toDurabilityXdr(key.durability);
      break;
    }
  }

  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: contractAddress,
      key: scKey,
      durability,
    }),
  );
}

/**
 * Decodes a base64-encoded `LedgerKey` XDR string into a clean domain DTO.
 * Rejects malformed base64/XDR with {@link InvalidInputError} and unsupported
 * MVP variants with {@link UnsupportedLedgerEntryError}.
 */
export function decodeLedgerKeyBase64(keyBase64: string): DecodedLedgerKey {
  const normalized = assertNonEmptyBase64(keyBase64, "LedgerKey");
  let key: xdr.LedgerKey;
  try {
    key = xdr.LedgerKey.fromXdr(normalized, "base64");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new InvalidInputError(`Invalid LedgerKey XDR: ${detail}`);
  }

  switch (key.type) {
    case "account":
      return {
        type: "account",
        accountId: encodePublicKeyXdr(key.value.accountId),
      };
    case "trustline":
      return {
        type: "trustline",
        accountId: encodePublicKeyXdr(key.value.accountId),
        asset: decodeTrustlineAssetXdr(key.value.asset),
      };
    case "contractData":
      return {
        type: "contractData",
        contractId: Address.fromScAddress(key.value.contract).toString(),
        durability: decodeDurabilityXdr(key.value.durability),
        keyType: key.value.key.type,
        keyXdr: key.value.key.toXdr("base64"),
      };
    default:
      throw new UnsupportedLedgerEntryError(key.type);
  }
}

/**
 * Internal SDK-typed decoder converting `xdr.AccountEntry` to {@link DecodedAccountEntry}.
 */
export function decodeAccountEntryXdr(entry: xdr.AccountEntry): DecodedAccountEntry {
  const thresholdBytes = entry.thresholds.toBytes();
  const [masterWeight = 0, low = 0, medium = 0, high = 0] = thresholdBytes;

  return {
    type: "account",
    accountId: encodePublicKeyXdr(entry.accountId),
    balanceStroops: entry.balance.toString(),
    sequence: entry.seqNum.toString(),
    numSubEntries: entry.numSubEntries,
    flags: entry.flags,
    homeDomain: entry.homeDomain.toString(),
    thresholds: { masterWeight, low, medium, high },
    signers: entry.signers.map(decodeSignerXdr),
  };
}

/**
 * Internal SDK-typed decoder converting `xdr.TrustLineEntry` to {@link DecodedTrustlineEntry}.
 */
export function decodeTrustlineEntryXdr(entry: xdr.TrustLineEntry): DecodedTrustlineEntry {
  return {
    type: "trustline",
    accountId: encodePublicKeyXdr(entry.accountId),
    asset: decodeTrustlineAssetXdr(entry.asset),
    balanceStroops: entry.balance.toString(),
    limitStroops: entry.limit.toString(),
    flags: entry.flags,
  };
}

/**
 * Internal SDK-typed decoder converting `xdr.ContractDataEntry` to {@link DecodedContractDataEntry}.
 */
export function decodeContractDataEntryXdr(
  entry: xdr.ContractDataEntry,
): DecodedContractDataEntry {
  const contractId = Address.fromScAddress(entry.contract).toString();
  const base: DecodedContractDataEntry = {
    type: "contractData",
    contractId,
    durability: decodeDurabilityXdr(entry.durability),
    keyType: entry.key.type,
    keyXdr: entry.key.toXdr("base64"),
    valType: entry.val.type,
    valXdr: entry.val.toXdr("base64"),
    ...(entry.val.type === "scvContractInstance"
      ? {
          instance: {
            executable: decodeContractExecutableXdr(entry.val.value.executable),
          },
        }
      : {}),
  };
  return base;
}

/**
 * Internal SDK-typed decoder converting `xdr.LedgerEntryData` to {@link DecodedLedgerEntryData}.
 * Throws {@link UnsupportedLedgerEntryError} for non-MVP entry types.
 */
export function decodeLedgerEntryDataXdr(data: xdr.LedgerEntryData): DecodedLedgerEntryData {
  switch (data.type) {
    case "account":
      return decodeAccountEntryXdr(data.value);
    case "trustline":
      return decodeTrustlineEntryXdr(data.value);
    case "contractData":
      return decodeContractDataEntryXdr(data.value);
    default:
      throw new UnsupportedLedgerEntryError(data.type);
  }
}

/**
 * Decodes a base64-encoded `LedgerEntryData` XDR string into a typed MVP domain DTO.
 * Rejects malformed base64/XDR with {@link InvalidInputError} and unsupported
 * variants with {@link UnsupportedLedgerEntryError}.
 */
export function decodeLedgerEntryDataBase64(entryBase64: string): DecodedLedgerEntryData {
  const normalized = assertNonEmptyBase64(entryBase64, "LedgerEntryData");
  let data: xdr.LedgerEntryData;
  try {
    data = xdr.LedgerEntryData.fromXdr(normalized, "base64");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new InvalidInputError(`Invalid LedgerEntryData XDR: ${detail}`);
  }
  return decodeLedgerEntryDataXdr(data);
}

/**
 * Decodes a base64-encoded `LedgerEntryData` XDR string asserting it is an `account` entry.
 */
export function decodeAccountEntryBase64(entryBase64: string): DecodedAccountEntry {
  const decoded = decodeLedgerEntryDataBase64(entryBase64);
  if (decoded.type !== "account") {
    throw new UnsupportedLedgerEntryError(decoded.type);
  }
  return decoded;
}

/**
 * Decodes a base64-encoded `LedgerEntryData` XDR string asserting it is a `trustline` entry.
 */
export function decodeTrustlineEntryBase64(entryBase64: string): DecodedTrustlineEntry {
  const decoded = decodeLedgerEntryDataBase64(entryBase64);
  if (decoded.type !== "trustline") {
    throw new UnsupportedLedgerEntryError(decoded.type);
  }
  return decoded;
}

/**
 * Decodes a base64-encoded `LedgerEntryData` XDR string asserting it is a `contractData` entry.
 */
export function decodeContractDataEntryBase64(entryBase64: string): DecodedContractDataEntry {
  const decoded = decodeLedgerEntryDataBase64(entryBase64);
  if (decoded.type !== "contractData") {
    throw new UnsupportedLedgerEntryError(decoded.type);
  }
  return decoded;
}
