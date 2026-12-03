import { CORE_PACKAGE_BOUNDARY } from "@reseed/core";

/**
 * Package boundary placeholder for `@reseed/cli`.
 *
 * Must never import `@stellar/stellar-sdk` directly.
 *
 * TODO(phase-1): Implement `validate`, `plan`, `seed`, and `verify` commands in Task 10.
 */
export const CLI_PACKAGE_BOUNDARY = {
  package: "@reseed/cli",
  coreBoundary: CORE_PACKAGE_BOUNDARY,
} as const;
