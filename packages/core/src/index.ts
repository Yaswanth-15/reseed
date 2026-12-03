import { STELLAR_PACKAGE_BOUNDARY } from "@reseed/stellar";

/**
 * Package boundary placeholder for `@reseed/core`.
 *
 * Must never import `@stellar/stellar-sdk` directly.
 *
 * TODO(phase-1): Implement manifest schema, DAG planner, and reconciler in Tasks 8-9.
 */
export const CORE_PACKAGE_BOUNDARY = {
  package: "@reseed/core",
  stellarBoundary: STELLAR_PACKAGE_BOUNDARY,
} as const;
