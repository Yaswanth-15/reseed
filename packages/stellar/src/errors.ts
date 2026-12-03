const SECRET_SEED_PATTERN = /\bS[A-Z2-7]{55}\b/g;
const URL_CREDENTIALS_PATTERN = /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/\s@]+@)([^\s/?#]+)([^\s]*)/g;
const URL_QUERY_OR_HASH_PATTERN = /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s?#]+)[?#][^\s]*/g;

/**
 * Redacts Stellar secret-seed-shaped tokens (`S...`), URL userinfo, and URL
 * query strings/fragments from untrusted error text before surfacing messages.
 */
export function sanitizeErrorMessage(message: string): string {
  return message
    .replace(SECRET_SEED_PATTERN, "[REDACTED_SECRET]")
    .replace(URL_CREDENTIALS_PATTERN, "$1[REDACTED_USER]@$3$4")
    .replace(URL_QUERY_OR_HASH_PATTERN, "$1");
}

/**
 * Base error class for all errors emitted by `@reseed/stellar`.
 */
export class StellarBoundaryError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(sanitizeErrorMessage(message), options);
    this.name = new.target.name;
    this.code = code;
  }
}

/**
 * Thrown whenever a mainnet passphrase, mainnet network ID, or mainnet-like
 * endpoint is supplied.
 */
export class MainnetRefusedError extends StellarBoundaryError {
  constructor(message = "Mainnet is explicitly refused by Reseed governance (AGENTS.md).") {
    super("MAINNET_REFUSED", message);
  }
}

/**
 * Thrown when a requested network is outside `quickstart`, `testnet`, and `futurenet`.
 */
export class UnsupportedNetworkError extends StellarBoundaryError {
  constructor(network: string) {
    super(
      "UNSUPPORTED_NETWORK",
      `Unsupported network "${network}". Only quickstart, testnet, and futurenet are permitted.`,
    );
  }
}

/**
 * Thrown when an RPC endpoint reports a network passphrase that disagrees with
 * the configured target network.
 */
export class NetworkMismatchError extends StellarBoundaryError {
  readonly expectedNetwork: string;

  constructor(expectedNetwork: string, message: string) {
    super("NETWORK_MISMATCH", message);
    this.expectedNetwork = expectedNetwork;
  }
}

/**
 * Thrown when a configured RPC URL violates protocol, Horizon-ban, or credential
 * hygiene constraints.
 */
export class InvalidRpcUrlError extends StellarBoundaryError {
  constructor(message: string) {
    super("INVALID_RPC_URL", message);
  }
}

/**
 * Thrown when an invalid Stellar public key or XDR payload is supplied to `@reseed/stellar`.
 */
export class InvalidInputError extends StellarBoundaryError {
  constructor(message: string) {
    super("INVALID_INPUT", message);
  }
}

/**
 * Thrown when a Stellar RPC call fails or returns an invalid response.
 */
export class RpcRequestError extends StellarBoundaryError {
  readonly operation: string;

  constructor(operation: string, message: string, options?: ErrorOptions) {
    super("RPC_REQUEST_FAILED", `Stellar RPC ${operation} failed: ${message}`, options);
    this.operation = operation;
  }
}
