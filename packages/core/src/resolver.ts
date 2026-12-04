import {
  ManifestValidationError,
  createDiagnostic,
  type ManifestDiagnostic,
  type ManifestResolverDiagnosticCode,
} from "./errors.js";
import type {
  ManifestAccount,
  ManifestIssuedAsset,
  ManifestPayment,
  ManifestSacDeclaration,
  ManifestTrustline,
  ReseedManifest,
} from "./manifest.js";
import { validateManifestSchema } from "./schema.js";

export type ManifestResourceKind = "account" | "asset" | "trustline" | "payment" | "sac";

export interface DeclaredSymbol {
  readonly kind: ManifestResourceKind;
  readonly alias: string;
  readonly index: number;
  readonly path: string;
}

export interface ResolvedIssuedAsset extends ManifestIssuedAsset {
  readonly index: number;
  readonly canonicalIdentity: string;
}

export interface ResolvedTrustline extends ManifestTrustline {
  readonly index: number;
  readonly resolvedAsset: ResolvedIssuedAsset;
}

export interface ResolvedPayment extends ManifestPayment {
  readonly index: number;
  readonly resolvedAsset: { readonly kind: "native" } | { readonly kind: "issued"; readonly asset: ResolvedIssuedAsset };
}

export interface ResolvedSacDeclaration extends ManifestSacDeclaration {
  readonly index: number;
  readonly resolvedAsset: { readonly kind: "native" } | { readonly kind: "issued"; readonly asset: ResolvedIssuedAsset };
}

/**
 * Validated and cross-reference-resolved manifest preserving original declaration order.
 * Does NOT build a dependency DAG or compute execution ordering (deferred to Task 9).
 */
export interface ResolvedManifest {
  readonly manifest: ReseedManifest;
  readonly accounts: readonly (ManifestAccount & { readonly index: number })[];
  readonly assets: readonly ResolvedIssuedAsset[];
  readonly trustlines: readonly ResolvedTrustline[];
  readonly payments: readonly ResolvedPayment[];
  readonly sacs: readonly ResolvedSacDeclaration[];
}

export type ManifestResolutionResult =
  | { readonly ok: true; readonly resolved: ResolvedManifest; readonly diagnostics: readonly [] }
  | { readonly ok: false; readonly diagnostics: readonly ManifestDiagnostic[] };

function addDiag(
  diagnostics: ManifestDiagnostic[],
  code: ManifestResolverDiagnosticCode,
  path: string,
  message: string,
): void {
  diagnostics.push(createDiagnostic("resolver", code, path, message));
}

function resolveTypedAlias(
  symbolsByAlias: ReadonlyMap<string, readonly DeclaredSymbol[]>,
  alias: string,
  expectedKind: ManifestResourceKind,
  path: string,
  diagnostics: ManifestDiagnostic[],
): DeclaredSymbol | undefined {
  const matches = symbolsByAlias.get(alias);
  if (matches === undefined || matches.length === 0) {
    addDiag(
      diagnostics,
      "MISSING_REFERENCE",
      path,
      `Referenced ${expectedKind} "${alias}" does not exist in manifest.`,
    );
    return undefined;
  }
  if (matches.length > 1) {
    const kinds = matches.map((m) => m.kind).join(", ");
    addDiag(
      diagnostics,
      "AMBIGUOUS_REFERENCE",
      path,
      `Reference "${alias}" is ambiguous across multiple declarations (${kinds}).`,
    );
    return undefined;
  }
  const match = matches[0];
  if (match === undefined) {
    return undefined;
  }
  if (match.kind !== expectedKind) {
    addDiag(
      diagnostics,
      "WRONG_RESOURCE_TYPE",
      path,
      `Reference "${alias}" resolves to "${match.kind}", expected "${expectedKind}".`,
    );
    return undefined;
  }
  return match;
}

/**
 * Performs cross-resource reference resolution on a schema-valid {@link ReseedManifest}.
 * Detects missing references, wrong resource types, ambiguous references, duplicate
 * identifiers/identities, prohibited self-references, and missing root seed config,
 * while preserving original declaration order.
 */
export function resolveManifestReferences(manifest: ReseedManifest): ManifestResolutionResult {
  const diagnostics: ManifestDiagnostic[] = [];
  const symbolsByAlias = new Map<string, DeclaredSymbol[]>();

  const registerSymbol = (symbol: DeclaredSymbol): void => {
    const existing = symbolsByAlias.get(symbol.alias);
    if (existing !== undefined && existing.length > 0) {
      addDiag(
        diagnostics,
        "DUPLICATE_ALIAS",
        symbol.path,
        `Duplicate resource alias "${symbol.alias}" (previously declared at ${existing[0]?.path ?? "earlier"}).`,
      );
      existing.push(symbol);
    } else {
      symbolsByAlias.set(symbol.alias, [symbol]);
    }
  };

  // 1. Register all declared aliases in deterministic declaration order.
  manifest.accounts.forEach((account, index) => {
    registerSymbol({
      kind: "account",
      alias: account.alias,
      index,
      path: `accounts[${String(index)}].alias`,
    });
  });
  manifest.assets.forEach((asset, index) => {
    registerSymbol({
      kind: "asset",
      alias: asset.alias,
      index,
      path: `assets[${String(index)}].alias`,
    });
  });
  manifest.trustlines.forEach((trustline, index) => {
    if (trustline.alias !== undefined) {
      registerSymbol({
        kind: "trustline",
        alias: trustline.alias,
        index,
        path: `trustlines[${String(index)}].alias`,
      });
    }
  });
  manifest.payments.forEach((payment, index) => {
    if (payment.alias !== undefined) {
      registerSymbol({
        kind: "payment",
        alias: payment.alias,
        index,
        path: `payments[${String(index)}].alias`,
      });
    }
  });
  manifest.sacs.forEach((sac, index) => {
    if (sac.alias !== undefined) {
      registerSymbol({
        kind: "sac",
        alias: sac.alias,
        index,
        path: `sacs[${String(index)}].alias`,
      });
    }
  });

  // 2. Derived accounts require an explicit test-only root seed configuration.
  const hasDerivedAccount = manifest.accounts.some((account) => account.source === "derived");
  if (hasDerivedAccount && manifest.seed === undefined) {
    addDiag(
      diagnostics,
      "MISSING_SEED_CONFIG",
      "seed",
      "Manifest declares derived account(s) but omits required test-only seed configuration.",
    );
  }

  // 3. Validate account-to-account references, duplicate external public keys, and signers.
  const seenExternalPublicKeys = new Map<string, string>();
  const resolvedAccounts = manifest.accounts.map((account, index) => {
    const accountPath = `accounts[${String(index)}]`;
    if (account.source === "external") {
      const priorPath = seenExternalPublicKeys.get(account.publicKey);
      if (priorPath !== undefined) {
        addDiag(
          diagnostics,
          "DUPLICATE_PUBLIC_KEY",
          `${accountPath}.publicKey`,
          `Duplicate external public key (already declared at ${priorPath}).`,
        );
      } else {
        seenExternalPublicKeys.set(account.publicKey, `${accountPath}.publicKey`);
      }
    }

    if (account.funding?.method === "createAccount") {
      const funder = resolveTypedAlias(
        symbolsByAlias,
        account.funding.from,
        "account",
        `${accountPath}.funding.from`,
        diagnostics,
      );
      if (funder !== undefined && funder.alias === account.alias) {
        addDiag(
          diagnostics,
          "SELF_REFERENCE",
          `${accountPath}.funding.from`,
          `Account "${account.alias}" cannot fund itself via createAccount.`,
        );
      }
    }

    if (account.options?.inflationDest !== undefined) {
      const dest = resolveTypedAlias(
        symbolsByAlias,
        account.options.inflationDest,
        "account",
        `${accountPath}.options.inflationDest`,
        diagnostics,
      );
      if (dest !== undefined && dest.alias === account.alias) {
        addDiag(
          diagnostics,
          "SELF_REFERENCE",
          `${accountPath}.options.inflationDest`,
          `Account "${account.alias}" cannot set itself as inflationDest.`,
        );
      }
    }

    if (account.options?.signers !== undefined) {
      const seenSigners = new Set<string>();
      account.options.signers.forEach((signer, signerIndex) => {
        const signerPath = `${accountPath}.options.signers[${String(signerIndex)}]`;
        let signerIdentity: string;
        if (signer.type === "account") {
          const target = resolveTypedAlias(
            symbolsByAlias,
            signer.alias,
            "account",
            `${signerPath}.alias`,
            diagnostics,
          );
          if (target !== undefined && target.alias === account.alias) {
            addDiag(
              diagnostics,
              "SELF_REFERENCE",
              `${signerPath}.alias`,
              `Account "${account.alias}" cannot reference itself as a secondary signer.`,
            );
          }
          signerIdentity = `account:${signer.alias}`;
        } else if (signer.type === "ed25519PublicKey") {
          if (account.source === "external" && signer.publicKey === account.publicKey) {
            addDiag(
              diagnostics,
              "SELF_REFERENCE",
              `${signerPath}.publicKey`,
              `Account "${account.alias}" cannot specify its own master public key as a secondary signer.`,
            );
          }
          signerIdentity = `ed25519:${signer.publicKey}`;
        } else if (signer.type === "signedPayload") {
          signerIdentity = `signedPayload:${signer.payloadStrKey}`;
        } else {
          signerIdentity = `${signer.type}:${signer.hashHex}`;
        }

        if (seenSigners.has(signerIdentity)) {
          addDiag(
            diagnostics,
            "DUPLICATE_SIGNER",
            signerPath,
            `Duplicate signer configuration on account "${account.alias}".`,
          );
        } else {
          seenSigners.add(signerIdentity);
        }
      });
    }

    return { ...account, index };
  });

  // 4. Resolve issued assets & detect duplicate canonical asset identities.
  const accountByAlias = new Map<string, ManifestAccount>();
  for (const acc of manifest.accounts) {
    if (!accountByAlias.has(acc.alias)) {
      accountByAlias.set(acc.alias, acc);
    }
  }

  const seenAssetIdentities = new Map<string, string>();
  const resolvedAssetsByAlias = new Map<string, ResolvedIssuedAsset>();
  const resolvedAssets: ResolvedIssuedAsset[] = [];

  manifest.assets.forEach((asset, index) => {
    const assetPath = `assets[${String(index)}]`;
    const issuerSym = resolveTypedAlias(
      symbolsByAlias,
      asset.issuer,
      "account",
      `${assetPath}.issuer`,
      diagnostics,
    );

    let issuerKey = `unresolved:${asset.issuer}`;
    if (issuerSym !== undefined) {
      const issuerAccount = accountByAlias.get(issuerSym.alias);
      if (issuerAccount !== undefined) {
        issuerKey =
          issuerAccount.source === "external"
            ? `external:${issuerAccount.publicKey}`
            : `derived:${issuerAccount.alias}`;
      }
    }

    const canonicalIdentity = `${asset.code}@${issuerKey}`;
    const priorAssetPath = seenAssetIdentities.get(canonicalIdentity);
    if (priorAssetPath !== undefined) {
      addDiag(
        diagnostics,
        "DUPLICATE_ASSET_IDENTITY",
        assetPath,
        `Duplicate asset definition for code "${asset.code}" with issuer "${asset.issuer}" (previously declared at ${priorAssetPath}).`,
      );
    } else {
      seenAssetIdentities.set(canonicalIdentity, assetPath);
    }

    const resolvedAsset: ResolvedIssuedAsset = { ...asset, index, canonicalIdentity };
    resolvedAssets.push(resolvedAsset);
    if (!resolvedAssetsByAlias.has(asset.alias)) {
      resolvedAssetsByAlias.set(asset.alias, resolvedAsset);
    }
  });

  // 5. Resolve trustlines & enforce uniqueness + non-self-issuance.
  const seenTrustlines = new Map<string, string>();
  const resolvedTrustlines: ResolvedTrustline[] = [];

  manifest.trustlines.forEach((trustline, index) => {
    const tlPath = `trustlines[${String(index)}]`;
    const holderSym = resolveTypedAlias(
      symbolsByAlias,
      trustline.account,
      "account",
      `${tlPath}.account`,
      diagnostics,
    );
    const assetSym = resolveTypedAlias(
      symbolsByAlias,
      trustline.asset,
      "asset",
      `${tlPath}.asset`,
      diagnostics,
    );

    const pairKey = `${trustline.account}->${trustline.asset}`;
    const priorTl = seenTrustlines.get(pairKey);
    if (priorTl !== undefined) {
      addDiag(
        diagnostics,
        "DUPLICATE_TRUSTLINE",
        tlPath,
        `Duplicate trustline for account "${trustline.account}" and asset "${trustline.asset}" (previously declared at ${priorTl}).`,
      );
    } else {
      seenTrustlines.set(pairKey, tlPath);
    }

    const resolvedAsset =
      assetSym !== undefined ? resolvedAssetsByAlias.get(assetSym.alias) : undefined;
    if (
      holderSym !== undefined &&
      resolvedAsset !== undefined &&
      holderSym.alias === resolvedAsset.issuer
    ) {
      addDiag(
        diagnostics,
        "SELF_REFERENCE",
        `${tlPath}.account`,
        `Issuer account "${holderSym.alias}" cannot create a trustline to its own issued asset "${resolvedAsset.alias}".`,
      );
    }

    if (resolvedAsset !== undefined) {
      resolvedTrustlines.push({ ...trustline, index, resolvedAsset });
    }
  });

  // 6. Resolve payments & enforce distinct source/destination + valid assets.
  const resolvedPayments: ResolvedPayment[] = [];
  manifest.payments.forEach((payment, index) => {
    const paymentPath = `payments[${String(index)}]`;
    const fromSym = resolveTypedAlias(
      symbolsByAlias,
      payment.from,
      "account",
      `${paymentPath}.from`,
      diagnostics,
    );
    const toSym = resolveTypedAlias(
      symbolsByAlias,
      payment.to,
      "account",
      `${paymentPath}.to`,
      diagnostics,
    );

    if (fromSym !== undefined && toSym !== undefined && fromSym.alias === toSym.alias) {
      addDiag(
        diagnostics,
        "SELF_REFERENCE",
        `${paymentPath}.to`,
        `Payment source and destination cannot both reference account "${fromSym.alias}".`,
      );
    }

    let resolvedAssetRef:
      | { readonly kind: "native" }
      | { readonly kind: "issued"; readonly asset: ResolvedIssuedAsset }
      | undefined;

    if (payment.asset === "native") {
      resolvedAssetRef = { kind: "native" };
    } else {
      const assetSym = resolveTypedAlias(
        symbolsByAlias,
        payment.asset,
        "asset",
        `${paymentPath}.asset`,
        diagnostics,
      );
      if (assetSym !== undefined) {
        const found = resolvedAssetsByAlias.get(assetSym.alias);
        if (found !== undefined) {
          resolvedAssetRef = { kind: "issued", asset: found };
        }
      }
    }

    if (resolvedAssetRef !== undefined) {
      resolvedPayments.push({ ...payment, index, resolvedAsset: resolvedAssetRef });
    }
  });

  // 7. Resolve SAC declarations & enforce unique canonical SAC asset deployment targets.
  const seenSacTargets = new Map<string, string>();
  const resolvedSacs: ResolvedSacDeclaration[] = [];

  manifest.sacs.forEach((sac, index) => {
    const sacPath = `sacs[${String(index)}]`;
    if (sac.source !== undefined) {
      resolveTypedAlias(
        symbolsByAlias,
        sac.source,
        "account",
        `${sacPath}.source`,
        diagnostics,
      );
    }

    let resolvedAssetRef:
      | { readonly kind: "native" }
      | { readonly kind: "issued"; readonly asset: ResolvedIssuedAsset }
      | undefined;
    let targetKey = `asset:${sac.asset}`;

    if (sac.asset === "native") {
      resolvedAssetRef = { kind: "native" };
      targetKey = "native";
    } else {
      const assetSym = resolveTypedAlias(
        symbolsByAlias,
        sac.asset,
        "asset",
        `${sacPath}.asset`,
        diagnostics,
      );
      if (assetSym !== undefined) {
        const found = resolvedAssetsByAlias.get(assetSym.alias);
        if (found !== undefined) {
          resolvedAssetRef = { kind: "issued", asset: found };
          targetKey = `issued:${found.canonicalIdentity}`;
        }
      }
    }

    const priorSac = seenSacTargets.get(targetKey);
    if (priorSac !== undefined) {
      addDiag(
        diagnostics,
        "DUPLICATE_SAC_ASSET",
        `${sacPath}.asset`,
        `Duplicate SAC declaration targeting the same asset (previously declared at ${priorSac}).`,
      );
    } else {
      seenSacTargets.set(targetKey, sacPath);
    }

    if (resolvedAssetRef !== undefined) {
      resolvedSacs.push({ ...sac, index, resolvedAsset: resolvedAssetRef });
    }
  });

  if (diagnostics.length > 0) {
    return { ok: false, diagnostics };
  }

  return {
    ok: true,
    resolved: {
      manifest,
      accounts: resolvedAccounts,
      assets: resolvedAssets,
      trustlines: resolvedTrustlines,
      payments: resolvedPayments,
      sacs: resolvedSacs,
    },
    diagnostics: [],
  };
}

/**
 * Runs strict schema validation followed by cross-resource reference resolution,
 * throwing {@link ManifestValidationError} if either stage produces diagnostics.
 */
export function validateAndResolveManifest(raw: unknown): ResolvedManifest {
  const schemaResult = validateManifestSchema(raw);
  if (!schemaResult.ok) {
    throw new ManifestValidationError(schemaResult.diagnostics);
  }
  const resolutionResult = resolveManifestReferences(schemaResult.manifest);
  if (!resolutionResult.ok) {
    throw new ManifestValidationError(resolutionResult.diagnostics);
  }
  return resolutionResult.resolved;
}
