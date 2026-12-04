import { CORE_PACKAGE_BOUNDARY } from "@reseed/core";

/**
 * Package boundary identifier for `@reseed/cli`.
 *
 * Must never import `@stellar/stellar-sdk` directly.
 */
export const CLI_PACKAGE_BOUNDARY = {
  package: "@reseed/cli",
  coreBoundary: CORE_PACKAGE_BOUNDARY,
} as const;

export { CLI_EXIT_CODES, type CliExitCode } from "./exit-codes.js";
export {
  CliOperationError,
  readCheckpointJsonFile,
  readManifestJsonFile,
  sanitizeCliOutput,
  sanitizeCliText,
  writeCheckpointJsonFile,
} from "./io.js";
export {
  CLI_USAGE_TEXT,
  CLI_VERSION,
  SUPPORTED_CLI_COMMANDS,
  parseCliArgs,
  type CliCommandName,
  type ParsedCliAction,
} from "./parser.js";
export {
  runCli,
  type CliFriendbotClient,
  type CliIoStreams,
  type CliRpcClient,
  type CliRuntimeDeps,
  type CliStructuredDiagnostic,
  type FriendbotStepExecution,
} from "./cli.js";
export type { BuiltUnsignedStepOutput, UnsignedBuildErrorCode } from "./seed-helpers.js";
