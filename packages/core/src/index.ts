import { STELLAR_PACKAGE_BOUNDARY } from "@reseed/stellar";

/**
 * Package boundary identifier for `@reseed/core`.
 *
 * Must never import `@stellar/stellar-sdk` directly.
 */
export const CORE_PACKAGE_BOUNDARY = {
  package: "@reseed/core",
  stellarBoundary: STELLAR_PACKAGE_BOUNDARY,
} as const;

export {
  ManifestValidationError,
  type ManifestDiagnostic,
  type ManifestDiagnosticCode,
  type ManifestDiagnosticPhase,
  type ManifestResolverDiagnosticCode,
  type ManifestSchemaDiagnosticCode,
} from "./errors.js";
export {
  MANIFEST_ACCOUNT_FLAG_NAMES,
  RESEED_MANIFEST_VERSION,
  type ManifestAccount,
  type ManifestAccountFlagName,
  type ManifestAccountFunding,
  type ManifestAccountOptions,
  type ManifestAccountThresholds,
  type ManifestIssuedAsset,
  type ManifestPayment,
  type ManifestSacDeclaration,
  type ManifestSigner,
  type ManifestTestSeedConfig,
  type ManifestTrustline,
  type ReseedManifest,
} from "./manifest.js";
export {
  parseManifestSchema,
  validateManifestSchema,
  type ManifestSchemaValidationResult,
} from "./schema.js";
export {
  resolveManifestReferences,
  validateAndResolveManifest,
  type DeclaredSymbol,
  type ManifestResolutionResult,
  type ManifestResourceKind,
  type ResolvedIssuedAsset,
  type ResolvedManifest,
  type ResolvedPayment,
  type ResolvedSacDeclaration,
  type ResolvedTrustline,
} from "./resolver.js";
