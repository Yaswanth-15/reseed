import { sanitizeErrorMessage } from "@reseed/stellar";

export type ManifestDiagnosticPhase = "schema" | "resolver";

export type ManifestSchemaDiagnosticCode =
  | "INVALID_MANIFEST"
  | "MISSING_REQUIRED_FIELD"
  | "UNKNOWN_FIELD"
  | "INVALID_TYPE"
  | "INVALID_ENUM"
  | "UNSUPPORTED_VERSION"
  | "MAINNET_REFUSED"
  | "UNSUPPORTED_NETWORK"
  | "INVALID_ALIAS"
  | "INVALID_SEED_CONFIG"
  | "SECRET_NOT_ALLOWED"
  | "INVALID_PUBLIC_KEY"
  | "INVALID_SIGNED_PAYLOAD"
  | "INVALID_HASH_HEX"
  | "INVALID_ASSET_CODE"
  | "INVALID_AMOUNT"
  | "INVALID_LIMIT"
  | "INVALID_THRESHOLD"
  | "INVALID_WEIGHT"
  | "INVALID_FLAGS"
  | "OVERLAPPING_FLAGS"
  | "INVALID_HOME_DOMAIN";

export type ManifestResolverDiagnosticCode =
  | "MISSING_SEED_CONFIG"
  | "DUPLICATE_ALIAS"
  | "DUPLICATE_PUBLIC_KEY"
  | "DUPLICATE_ASSET_IDENTITY"
  | "DUPLICATE_TRUSTLINE"
  | "DUPLICATE_SAC_ASSET"
  | "DUPLICATE_SIGNER"
  | "MISSING_REFERENCE"
  | "WRONG_RESOURCE_TYPE"
  | "AMBIGUOUS_REFERENCE"
  | "SELF_REFERENCE";

export type ManifestDiagnosticCode =
  | ManifestSchemaDiagnosticCode
  | ManifestResolverDiagnosticCode;

export interface ManifestDiagnostic {
  readonly severity: "error";
  readonly phase: ManifestDiagnosticPhase;
  readonly code: ManifestDiagnosticCode;
  readonly path: string;
  readonly message: string;
}

export function createDiagnostic(
  phase: ManifestDiagnosticPhase,
  code: ManifestDiagnosticCode,
  path: string,
  message: string,
): ManifestDiagnostic {
  return {
    severity: "error",
    phase,
    code,
    path,
    message: sanitizeErrorMessage(message),
  };
}

/**
 * Thrown when strict manifest schema validation or cross-resource resolution fails.
 */
export class ManifestValidationError extends Error {
  readonly diagnostics: readonly ManifestDiagnostic[];

  constructor(diagnostics: readonly ManifestDiagnostic[]) {
    const summary = diagnostics
      .slice(0, 5)
      .map((d) => `[${d.phase}:${d.code}] ${d.path}: ${d.message}`)
      .join("; ");
    const suffix =
      diagnostics.length > 5 ? ` (+${String(diagnostics.length - 5)} more)` : "";
    super(
      sanitizeErrorMessage(
        `Manifest validation failed (${String(diagnostics.length)} error${diagnostics.length === 1 ? "" : "s"}): ${summary}${suffix}`,
      ),
    );
    this.name = new.target.name;
    this.diagnostics = diagnostics;
  }
}
