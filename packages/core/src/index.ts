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
  PlanBuildError,
  type ManifestDiagnostic,
  type ManifestDiagnosticCode,
  type ManifestDiagnosticPhase,
  type ManifestResolverDiagnosticCode,
  type ManifestSchemaDiagnosticCode,
  type PlanDiagnostic,
  type PlanDiagnosticCode,
  type ReconcilerDiagnosticCode,
  type ReconcilerDiagnosticSeverity,
  type ReconciliationDiagnostic,
  type ResetDetectionDiagnostic,
  type ResetDiagnosticCode,
  type ResetDiagnosticSeverity,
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
export {
  accountNodeId,
  accountOptionsNodeId,
  assetNodeId,
  buildExecutionPlan,
  paymentNodeId,
  sacNodeId,
  trustlineNodeId,
  validateAndBuildExecutionPlan,
  type AccountOptionsPlanStep,
  type AccountPlanStep,
  type AssetPlanStep,
  type ExecutionPlan,
  type ExecutionPlanStep,
  type ExecutionPlanStepKind,
  type PaymentPlanStep,
  type PlanBuildResult,
  type SacPlanStep,
  type TrustlinePlanStep,
} from "./planner.js";
export {
  RESET_DETECTION_LIMITATIONS,
  buildIncompleteResetResult,
  detectNetworkReset,
  inspectNetworkForReset,
  type LedgerCheckpoint,
  type NetworkResetCheckInput,
  type ResetDetectionEvidence,
  type ResetDetectionResult,
  type ResetDetectionStatus,
  type ResetInspectionRpcReader,
  type ResetReasonCode,
} from "./reset-detector.js";
export {
  reconcileExecutionPlan,
  type LedgerStateReader,
  type PlannedActionKind,
  type ReconcileExecutionPlanOptions,
  type ReconciledPlanStep,
  type ReconciliationAction,
  type ReconciliationReport,
  type ReconciliationSummary,
  type ResourceReconciliationStatus,
} from "./reconciler.js";
