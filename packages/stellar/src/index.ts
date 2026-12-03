/**
 * Package boundary placeholder for `@reseed/stellar`.
 *
 * Per AGENTS.md, `@reseed/stellar` is the sole workspace permitted to import
 * `@stellar/stellar-sdk`.
 *
 * TODO(phase-1): Implement RPC client, base64 XDR decoders, deterministic
 * derivation, Friendbot client, and transaction builders in Tasks 2-7.
 */
export const STELLAR_PACKAGE_BOUNDARY = "@reseed/stellar" as const;
