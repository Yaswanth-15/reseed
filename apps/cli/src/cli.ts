import {
  buildExecutionPlan,
  inspectNetworkForReset,
  reconcileExecutionPlan,
  resolveManifestReferences,
  validateManifestSchema,
  type LedgerCheckpoint,
  type LedgerStateReader,
  type ManifestDiagnostic,
  type PlanDiagnostic,
  type ReconciliationDiagnostic,
  type ReconciliationReport,
  type ResetDetectionDiagnostic,
  type ResetDetectionResult,
  type ResetInspectionRpcReader,
} from "@reseed/core";
import {
  FriendbotClient,
  InvalidRpcUrlError,
  MainnetRefusedError,
  NetworkMismatchError,
  StellarRpcClient,
  assertNotMainnetPassphrase,
  assertSupportedNetworkName,
  getExpectedPassphrase,
  redactUrl,
  type FriendbotFundingResult,
  type FriendbotNetworkProvider,
  type RpcSourceAccountProvider,
  type SupportedNetwork,
} from "@reseed/stellar";
import { CLI_EXIT_CODES, type CliExitCode } from "./exit-codes.js";
import {
  CliOperationError,
  readCheckpointJsonFile,
  readManifestJsonFile,
  sanitizeCliOutput,
  sanitizeCliText,
  writeCheckpointJsonFile,
} from "./io.js";
import {
  CLI_USAGE_TEXT,
  CLI_VERSION,
  parseCliArgs,
  type CliCommandName,
} from "./parser.js";
import {
  buildPendingUnsignedTransactions,
  deriveKnownAddressMap,
  formatManifestDiagnosticsHuman,
  formatResetSectionHuman,
  resolveRootSeedFromEnv,
  type BuiltUnsignedStepOutput,
} from "./seed-helpers.js";

/**
 * Combined read-only Stellar RPC interface required by `@reseed/cli`.
 * Structurally satisfied by `@reseed/stellar`'s {@link StellarRpcClient}.
 */
export type CliRpcClient = LedgerStateReader &
  RpcSourceAccountProvider &
  FriendbotNetworkProvider &
  ResetInspectionRpcReader & {
    readonly config?: {
      readonly name: SupportedNetwork;
      readonly rpcUrl?: string;
    };
  };

/**
 * Friendbot execution boundary required by `@reseed/cli`.
 * Structurally satisfied by `@reseed/stellar`'s {@link FriendbotClient}.
 */
export interface CliFriendbotClient {
  fundAccount(accountId: string): Promise<FriendbotFundingResult>;
}

export interface CliIoStreams {
  stdout(line: string): void;
  stderr(line: string): void;
}

export interface CliRuntimeDeps {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly createRpcClient?: (network: SupportedNetwork, rpcUrl?: string) => CliRpcClient;
  readonly createFriendbotClient?: (
    network: SupportedNetwork,
    rpcClient: CliRpcClient,
    friendbotUrl?: string,
  ) => CliFriendbotClient;
}

export interface FriendbotStepExecution {
  readonly stepId: string;
  readonly alias: string;
  readonly status: "funded_and_verified" | "funded_unverified" | "failed";
  readonly endpointUrl?: string;
  readonly attempts?: number;
  readonly transactionHash?: string;
  readonly error?: string;
}

export interface CliStructuredDiagnostic {
  readonly severity: string;
  readonly phase: string;
  readonly code: string;
  readonly path?: string;
  readonly message: string;
}

function defaultCreateRpcClient(network: SupportedNetwork, rpcUrl?: string): CliRpcClient {
  return new StellarRpcClient(network, rpcUrl !== undefined ? { rpcUrl } : {});
}

function defaultCreateFriendbotClient(
  network: SupportedNetwork,
  rpcClient: CliRpcClient,
  friendbotUrl?: string,
): CliFriendbotClient {
  return new FriendbotClient(network, {
    rpcClient,
    ...(friendbotUrl !== undefined ? { friendbotUrl } : {}),
  });
}

function toStructuredDiagnostics(
  items: readonly (
    | ManifestDiagnostic
    | PlanDiagnostic
    | ReconciliationDiagnostic
    | ResetDetectionDiagnostic
  )[],
): CliStructuredDiagnostic[] {
  return items.map((d) => ({
    severity: d.severity,
    phase: d.phase,
    code: d.code,
    ...("path" in d && typeof d.path === "string" ? { path: d.path } : {}),
    message: d.message,
  }));
}

function emitOutput(
  io: CliIoStreams,
  json: boolean,
  payload: unknown,
  humanLines: readonly string[],
  isError: boolean,
  rootSeed?: string,
): void {
  if (json) {
    const clean = sanitizeCliOutput(payload, rootSeed);
    io.stdout(JSON.stringify(clean, null, 2));
    return;
  }
  const write = isError ? io.stderr.bind(io) : io.stdout.bind(io);
  for (const line of humanLines) {
    write(sanitizeCliText(line, rootSeed));
  }
}

function isResetBlockingStatus(reset?: ResetDetectionResult): boolean {
  return (
    reset?.status === "conflicting_history_detected" || reset?.status === "suspected_reset"
  );
}

function hasRpcOrSeedError(report: ReconciliationReport): boolean {
  return report.diagnostics.some(
    (d) =>
      d.code === "RPC_OBSERVATION_FAILED" ||
      d.code === "MISSING_ROOT_SEED" ||
      d.code === "INVALID_ROOT_SEED",
  );
}

function mapCaughtErrorToCliError(err: unknown, rootSeed?: string): CliOperationError {
  if (err instanceof CliOperationError) {
    return err;
  }
  if (err instanceof MainnetRefusedError) {
    return new CliOperationError(
      CLI_EXIT_CODES.VALIDATION_ERROR,
      "MAINNET_REFUSED",
      sanitizeCliText(err.message, rootSeed),
    );
  }
  if (err instanceof InvalidRpcUrlError) {
    return new CliOperationError(
      CLI_EXIT_CODES.RPC_OR_IO_ERROR,
      "INVALID_RPC_URL",
      sanitizeCliText(err.message, rootSeed),
    );
  }
  if (err instanceof NetworkMismatchError) {
    return new CliOperationError(
      CLI_EXIT_CODES.RPC_OR_IO_ERROR,
      "NETWORK_MISMATCH",
      sanitizeCliText(err.message, rootSeed),
    );
  }
  const detail = err instanceof Error ? err.message : "Unexpected CLI failure.";
  return new CliOperationError(
    CLI_EXIT_CODES.INTERNAL_ERROR,
    "INTERNAL_ERROR",
    sanitizeCliText(detail, rootSeed),
  );
}

function createSafeRpcClient(
  createRpcClient: (network: SupportedNetwork, rpcUrl?: string) => CliRpcClient,
  network: SupportedNetwork,
  rpcUrl?: string,
): { readonly client: CliRpcClient; readonly safeRpcUrl?: string } {
  assertSupportedNetworkName(network);
  assertNotMainnetPassphrase(getExpectedPassphrase(network));
  const client = createRpcClient(network, rpcUrl);
  const safeRpcUrl =
    client.config?.rpcUrl !== undefined
      ? redactUrl(client.config.rpcUrl)
      : rpcUrl !== undefined
        ? redactUrl(rpcUrl)
        : undefined;
  return { client, ...(safeRpcUrl !== undefined ? { safeRpcUrl } : {}) };
}

/**
 * Executes the Reseed CLI (`validate`, `plan`, `seed`, `verify`) without mutating
 * global `process.exitCode` or leaking secrets, returning the stable documented exit code.
 */
export async function runCli(
  argv: readonly string[],
  io: CliIoStreams = {
    stdout: (line) => {
      console.log(line);
    },
    stderr: (line) => {
      console.error(line);
    },
  },
  deps: CliRuntimeDeps = {},
): Promise<CliExitCode> {
  const env = deps.env ?? process.env;
  const createRpcClient = deps.createRpcClient ?? defaultCreateRpcClient;
  const createFriendbotClient = deps.createFriendbotClient ?? defaultCreateFriendbotClient;

  let jsonRequested = argv.includes("--json");
  let activeCommand: CliCommandName | undefined;
  let capturedRootSeed: string | undefined;

  try {
    const parsed = parseCliArgs(argv);
    if (parsed.kind === "help") {
      io.stdout(CLI_USAGE_TEXT.trimEnd());
      return CLI_EXIT_CODES.SUCCESS;
    }
    if (parsed.kind === "version") {
      io.stdout(CLI_VERSION);
      return CLI_EXIT_CODES.SUCCESS;
    }

    activeCommand = parsed.command;
    jsonRequested = parsed.json;

    const rawManifest = await readManifestJsonFile(parsed.manifestPath);
    const schemaRes = validateManifestSchema(rawManifest);
    if (!schemaRes.ok) {
      const payload = {
        ok: false,
        command: parsed.command,
        exitCode: CLI_EXIT_CODES.VALIDATION_ERROR,
        diagnostics: toStructuredDiagnostics(schemaRes.diagnostics),
      };
      emitOutput(
        io,
        parsed.json,
        payload,
        [
          `Validation failed (${String(schemaRes.diagnostics.length)} error(s)):`,
          ...formatManifestDiagnosticsHuman(schemaRes.diagnostics),
        ],
        true,
      );
      return CLI_EXIT_CODES.VALIDATION_ERROR;
    }

    const refRes = resolveManifestReferences(schemaRes.manifest);
    if (!refRes.ok) {
      const payload = {
        ok: false,
        command: parsed.command,
        exitCode: CLI_EXIT_CODES.VALIDATION_ERROR,
        network: schemaRes.manifest.network,
        diagnostics: toStructuredDiagnostics(refRes.diagnostics),
      };
      emitOutput(
        io,
        parsed.json,
        payload,
        [
          `Reference resolution failed (${String(refRes.diagnostics.length)} error(s)):`,
          ...formatManifestDiagnosticsHuman(refRes.diagnostics),
        ],
        true,
      );
      return CLI_EXIT_CODES.VALIDATION_ERROR;
    }

    const resolved = refRes.resolved;
    if (parsed.command === "validate") {
      const summary = {
        accounts: resolved.accounts.length,
        assets: resolved.assets.length,
        trustlines: resolved.trustlines.length,
        payments: resolved.payments.length,
        sacs: resolved.sacs.length,
      };
      const payload = {
        ok: true,
        command: "validate",
        exitCode: CLI_EXIT_CODES.SUCCESS,
        version: resolved.manifest.version,
        network: resolved.manifest.network,
        summary,
        diagnostics: [],
      };
      emitOutput(
        io,
        parsed.json,
        payload,
        [
          `Manifest valid (v${String(resolved.manifest.version)}, network: ${resolved.manifest.network}): ${String(summary.accounts)} account(s), ${String(summary.assets)} asset(s), ${String(summary.trustlines)} trustline(s), ${String(summary.payments)} payment(s), ${String(summary.sacs)} SAC(s).`,
        ],
        false,
      );
      return CLI_EXIT_CODES.SUCCESS;
    }

    const planRes = buildExecutionPlan(resolved);
    if (!planRes.ok) {
      const payload = {
        ok: false,
        command: parsed.command,
        exitCode: CLI_EXIT_CODES.VALIDATION_ERROR,
        network: resolved.manifest.network,
        diagnostics: toStructuredDiagnostics(planRes.diagnostics),
      };
      emitOutput(
        io,
        parsed.json,
        payload,
        [
          `Execution plan failed (${String(planRes.diagnostics.length)} error(s)):`,
          ...formatManifestDiagnosticsHuman(planRes.diagnostics),
        ],
        true,
      );
      return CLI_EXIT_CODES.VALIDATION_ERROR;
    }

    const plan = planRes.plan;

    // `plan`: static deterministic DAG plan + optional reset check if `--checkpoint` is explicitly supplied.
    if (parsed.command === "plan") {
      let resetDetection: ResetDetectionResult | undefined;
      let safeRpcUrl: string | undefined;

      if (parsed.checkpointPath !== undefined) {
        const baseline = await readCheckpointJsonFile(parsed.checkpointPath);
        const rpc = createSafeRpcClient(createRpcClient, plan.network, parsed.rpcUrl);
        safeRpcUrl = rpc.safeRpcUrl;
        resetDetection = await inspectNetworkForReset(rpc.client, plan.network, baseline);
      }

      let exitCode: CliExitCode = CLI_EXIT_CODES.SUCCESS;
      if (isResetBlockingStatus(resetDetection)) {
        exitCode = CLI_EXIT_CODES.RESET_DETECTED;
      } else if (resetDetection?.reasonCode === "RPC_OBSERVATION_INCOMPLETE") {
        exitCode = CLI_EXIT_CODES.RPC_OR_IO_ERROR;
      }

      const planSteps = plan.steps.map((s) => ({
        id: s.id,
        kind: s.kind,
        path: s.path,
        wave: s.wave,
        dependsOn: s.dependsOn,
      }));
      const diagnostics =
        resetDetection !== undefined ? toStructuredDiagnostics(resetDetection.diagnostics) : [];
      const payload = {
        ok: exitCode === CLI_EXIT_CODES.SUCCESS,
        command: "plan",
        exitCode,
        network: plan.network,
        ...(safeRpcUrl !== undefined ? { rpcUrl: safeRpcUrl } : {}),
        waveCount: plan.waveCount,
        steps: planSteps,
        ...(resetDetection !== undefined ? { resetDetection } : {}),
        diagnostics,
      };
      const humanLines = [
        `Plan built for network "${plan.network}": ${String(plan.steps.length)} step(s) across ${String(plan.waveCount)} wave(s).`,
        ...plan.steps.map(
          (s) =>
            `  [wave ${String(s.wave)}] ${s.id} (${s.kind})${s.dependsOn.length > 0 ? ` <- [${s.dependsOn.join(", ")}]` : ""}`,
        ),
        ...(resetDetection !== undefined ? formatResetSectionHuman(resetDetection) : []),
      ];
      emitOutput(io, parsed.json, payload, humanLines, exitCode !== CLI_EXIT_CODES.SUCCESS);
      return exitCode;
    }

    // Both `verify` and `seed` reconcile against live Stellar RPC state.
    const previousCheckpoint: LedgerCheckpoint | undefined =
      parsed.checkpointPath !== undefined
        ? await readCheckpointJsonFile(parsed.checkpointPath)
        : undefined;

    const { rootSeed, missingEnvVar } = resolveRootSeedFromEnv(plan.manifest, env);
    capturedRootSeed = rootSeed;

    const { client: rpcClient, safeRpcUrl } = createSafeRpcClient(
      createRpcClient,
      plan.network,
      parsed.rpcUrl,
    );

    const report = await reconcileExecutionPlan(plan, rpcClient, {
      ...(rootSeed !== undefined ? { rootSeed } : {}),
      ...(previousCheckpoint !== undefined ? { previousCheckpoint } : {}),
    });

    const missingEnvDiagnostic: CliStructuredDiagnostic[] =
      missingEnvVar !== undefined &&
      !report.diagnostics.some((d) => d.code === "MISSING_ROOT_SEED")
        ? [
            {
              severity: "warning",
              phase: "cli",
              code: "MISSING_ENV_ROOT_SEED",
              path: "seed.envVar",
              message: `Environment variable "${missingEnvVar}" is not set or empty.`,
            },
          ]
        : [];

    if (parsed.command === "verify") {
      let exitCode: CliExitCode;
      if (isResetBlockingStatus(report.resetDetection)) {
        exitCode = CLI_EXIT_CODES.RESET_DETECTED;
      } else if (hasRpcOrSeedError(report) || missingEnvVar !== undefined) {
        exitCode = CLI_EXIT_CODES.RPC_OR_IO_ERROR;
      } else if (
        report.summary.missing > 0 ||
        report.summary.drifted > 0 ||
        report.summary.unknown > 0
      ) {
        exitCode = CLI_EXIT_CODES.RECONCILIATION_MISMATCH;
      } else {
        exitCode = CLI_EXIT_CODES.SUCCESS;
      }

      const allDiagnostics: CliStructuredDiagnostic[] = [
        ...toStructuredDiagnostics(report.diagnostics),
        ...missingEnvDiagnostic,
        ...(report.resetDetection !== undefined
          ? toStructuredDiagnostics(report.resetDetection.diagnostics)
          : []),
      ];

      let checkpointWrittenTo: string | undefined;
      if (parsed.writeCheckpointPath !== undefined) {
        const currentCheckpoint = report.currentCheckpoint;
        if (
          currentCheckpoint !== undefined &&
          !isResetBlockingStatus(report.resetDetection) &&
          !hasRpcOrSeedError(report) &&
          missingEnvVar === undefined &&
          report.summary.unknown === 0 &&
          report.resetDetection?.status !== "inconclusive"
        ) {
          await writeCheckpointJsonFile(parsed.writeCheckpointPath, currentCheckpoint);
          checkpointWrittenTo = parsed.writeCheckpointPath;
        } else {
          allDiagnostics.push({
            severity: "warning",
            phase: "cli",
            code: "CHECKPOINT_WRITE_SKIPPED",
            message:
              "Skipped writing checkpoint because RPC observations, reconciliation state, or reset verification was incomplete or unknown.",
          });
        }
      }

      const payload = {
        ok: exitCode === CLI_EXIT_CODES.SUCCESS,
        command: "verify",
        exitCode,
        signed: false,
        submitted: false,
        network: report.network,
        ...(safeRpcUrl !== undefined ? { rpcUrl: safeRpcUrl } : {}),
        summary: report.summary,
        steps: report.steps.map((s) => ({
          id: s.step.id,
          kind: s.step.kind,
          path: s.step.path,
          status: s.status,
          action: s.action.kind,
          reasons: s.reasons,
          ...(s.resolvedTargetAddress !== undefined
            ? { targetAddress: s.resolvedTargetAddress }
            : {}),
        })),
        actions: report.actions,
        ...(report.currentCheckpoint !== undefined
          ? { currentCheckpoint: report.currentCheckpoint }
          : {}),
        ...(report.resetDetection !== undefined ? { resetDetection: report.resetDetection } : {}),
        ...(checkpointWrittenTo !== undefined ? { checkpointWrittenTo } : {}),
        diagnostics: allDiagnostics,
      };

      const humanLines = [
        `Verify summary (${report.network}): present=${String(report.summary.present)}, missing=${String(report.summary.missing)}, drifted=${String(report.summary.drifted)}, unknown=${String(report.summary.unknown)} (total ${String(report.summary.totalSteps)}).`,
        ...report.steps.map(
          (s) =>
            `  - ${s.step.id}: ${s.status} (action: ${s.action.kind})${s.reasons[0] !== undefined ? ` — ${s.reasons[0]}` : ""}`,
        ),
        ...(report.resetDetection !== undefined
          ? formatResetSectionHuman(report.resetDetection)
          : []),
        ...allDiagnostics.map((d) => `  [${d.severity}:${d.code}] ${d.message}`),
      ];
      emitOutput(
        io,
        parsed.json,
        payload,
        humanLines,
        exitCode !== CLI_EXIT_CODES.SUCCESS,
        capturedRootSeed,
      );
      return exitCode;
    }

    // Command: `seed`
    const mode = parsed.dryRun ? "dry-run" : "live";
    const addresses = deriveKnownAddressMap(plan.manifest, rootSeed);
    const friendbotExecutions: FriendbotStepExecution[] = [];

    // Safe abort on blocking reset or RPC/seed errors before any Friendbot calls or unsigned tx builds.
    const blockingReset = report.resetDetection;
    if (blockingReset !== undefined && isResetBlockingStatus(blockingReset)) {
      const diagnostics = [
        ...toStructuredDiagnostics(report.diagnostics),
        ...toStructuredDiagnostics(blockingReset.diagnostics),
      ];
      const payload = {
        ok: false,
        command: "seed",
        mode,
        signed: false,
        submitted: false,
        exitCode: CLI_EXIT_CODES.RESET_DETECTED,
        network: report.network,
        ...(safeRpcUrl !== undefined ? { rpcUrl: safeRpcUrl } : {}),
        summary: report.summary,
        resetDetection: blockingReset,
        diagnostics,
      };
      emitOutput(
        io,
        parsed.json,
        payload,
        [
          `Seed aborted: network reset signal detected (${blockingReset.status}).`,
          ...formatResetSectionHuman(blockingReset),
        ],
        true,
        capturedRootSeed,
      );
      return CLI_EXIT_CODES.RESET_DETECTED;
    }

    if (hasRpcOrSeedError(report) || missingEnvVar !== undefined) {
      const diagnostics = [
        ...toStructuredDiagnostics(report.diagnostics),
        ...missingEnvDiagnostic,
      ];
      const payload = {
        ok: false,
        command: "seed",
        mode,
        signed: false,
        submitted: false,
        exitCode: CLI_EXIT_CODES.RPC_OR_IO_ERROR,
        network: report.network,
        ...(safeRpcUrl !== undefined ? { rpcUrl: safeRpcUrl } : {}),
        summary: report.summary,
        diagnostics,
      };
      emitOutput(
        io,
        parsed.json,
        payload,
        [
          `Seed aborted due to incomplete RPC or seed state (${report.network}).`,
          ...diagnostics.map((d) => `  [${d.severity}:${d.code}] ${d.message}`),
        ],
        true,
        capturedRootSeed,
      );
      return CLI_EXIT_CODES.RPC_OR_IO_ERROR;
    }

    // Build unsigned transactions via existing @reseed/stellar builders (always unsigned & unsubmitted).
    const unsignedTransactions: readonly BuiltUnsignedStepOutput[] =
      await buildPendingUnsignedTransactions(plan, report, rpcClient, addresses);

    let friendbotFailure = false;
    let remainingReport = report;

    if (!parsed.dryRun) {
      const fundSteps = report.steps.filter((s) => s.status === "missing" && s.action.kind === "fund");
      if (fundSteps.length > 0) {
        const friendbotClient = createFriendbotClient(
          plan.network,
          rpcClient,
          parsed.friendbotUrl,
        );
        for (const fundStep of fundSteps) {
          const targetPk = fundStep.resolvedTargetAddress;
          const alias =
            fundStep.step.kind === "account" ? fundStep.step.account.alias : fundStep.step.id;
          if (targetPk === undefined) {
            friendbotFailure = true;
            friendbotExecutions.push({
              stepId: fundStep.step.id,
              alias,
              status: "failed",
              error: "Target account address unavailable.",
            });
            continue;
          }
          let fbRes: FriendbotFundingResult;
          try {
            fbRes = await friendbotClient.fundAccount(targetPk);
          } catch (err) {
            friendbotFailure = true;
            const detail =
              err instanceof Error ? err.message : "Friendbot funding request failed.";
            friendbotExecutions.push({
              stepId: fundStep.step.id,
              alias,
              status: "failed",
              error: sanitizeCliText(detail, capturedRootSeed),
            });
            continue;
          }

          if (fbRes.accountId !== targetPk) {
            friendbotFailure = true;
            friendbotExecutions.push({
              stepId: fundStep.step.id,
              alias,
              status: "failed",
              endpointUrl: fbRes.endpointUrl,
              attempts: fbRes.attempts,
              ...(fbRes.transactionHash !== undefined
                ? { transactionHash: fbRes.transactionHash }
                : {}),
              error: "Friendbot response accountId did not match requested public key.",
            });
            continue;
          }

          try {
            const verifiedEntry = await rpcClient.getAccountEntry(targetPk);
            if (verifiedEntry === null || verifiedEntry.accountId !== targetPk) {
              friendbotFailure = true;
              friendbotExecutions.push({
                stepId: fundStep.step.id,
                alias,
                status: "funded_unverified",
                endpointUrl: fbRes.endpointUrl,
                attempts: fbRes.attempts,
                ...(fbRes.transactionHash !== undefined
                  ? { transactionHash: fbRes.transactionHash }
                  : {}),
                error:
                  verifiedEntry === null
                    ? "Friendbot returned success, but account was not yet observed on ledger."
                    : "Observed ledger accountId did not match requested public key.",
              });
            } else {
              friendbotExecutions.push({
                stepId: fundStep.step.id,
                alias,
                status: "funded_and_verified",
                endpointUrl: fbRes.endpointUrl,
                attempts: fbRes.attempts,
                ...(fbRes.transactionHash !== undefined
                  ? { transactionHash: fbRes.transactionHash }
                  : {}),
              });
            }
          } catch (verifyErr) {
            friendbotFailure = true;
            const detail =
              verifyErr instanceof Error
                ? verifyErr.message
                : "RPC verification failed after Friendbot funding.";
            friendbotExecutions.push({
              stepId: fundStep.step.id,
              alias,
              status: "funded_unverified",
              endpointUrl: fbRes.endpointUrl,
              attempts: fbRes.attempts,
              ...(fbRes.transactionHash !== undefined
                ? { transactionHash: fbRes.transactionHash }
                : {}),
              error: `Friendbot accepted request, but RPC verification failed: ${sanitizeCliText(detail, capturedRootSeed)}`,
            });
          }
        }

        // Re-verify ledger state cleanly if any Friendbot accounts were funded.
        remainingReport = await reconcileExecutionPlan(plan, rpcClient, {
          ...(rootSeed !== undefined ? { rootSeed } : {}),
          ...(previousCheckpoint !== undefined ? { previousCheckpoint } : {}),
        });
      }
    }

    const nonFriendbotPendingCount = remainingReport.steps.filter(
      (s) =>
        s.action.kind === "create" ||
        s.action.kind === "update" ||
        s.action.kind === "establishTrustline" ||
        s.action.kind === "deploySac",
    ).length;

    const failedUnsignedBuilds = unsignedTransactions.filter((u) => u.status === "failed");
    const blockingUnresolvedSteps = remainingReport.steps.filter(
      (s) =>
        s.status === "unknown" ||
        (s.step.kind !== "asset" &&
          (s.status === "missing" || s.status === "drifted") &&
          s.action.kind === "none"),
    );

    const allDiagnostics: CliStructuredDiagnostic[] = [
      ...toStructuredDiagnostics(remainingReport.diagnostics),
      ...missingEnvDiagnostic,
      ...(remainingReport.resetDetection !== undefined
        ? toStructuredDiagnostics(remainingReport.resetDetection.diagnostics)
        : []),
      ...failedUnsignedBuilds.map((f) => ({
        severity: "error",
        phase: "cli",
        code: "UNSIGNED_TX_BUILD_FAILED",
        path: f.path,
        message: `Unsigned transaction builder failed for "${f.stepId}": ${f.reason ?? "Unknown error"}`,
      })),
    ];

    let exitCode: CliExitCode;
    if (isResetBlockingStatus(remainingReport.resetDetection)) {
      exitCode = CLI_EXIT_CODES.RESET_DETECTED;
    } else if (friendbotFailure || hasRpcOrSeedError(remainingReport)) {
      exitCode = CLI_EXIT_CODES.RPC_OR_IO_ERROR;
    } else if (failedUnsignedBuilds.length > 0) {
      exitCode = failedUnsignedBuilds.some((f) => f.errorCode === "VALIDATION_ERROR")
        ? CLI_EXIT_CODES.VALIDATION_ERROR
        : CLI_EXIT_CODES.RPC_OR_IO_ERROR;
    } else if (blockingUnresolvedSteps.length > 0) {
      exitCode = CLI_EXIT_CODES.RECONCILIATION_MISMATCH;
      allDiagnostics.push({
        severity: "error",
        phase: "cli",
        code: "BLOCKING_UNRESOLVED_RESOURCES",
        message: `${String(blockingUnresolvedSteps.length)} resource(s) are unknown or unactionable (missing/drifted with action=none) and cannot be resolved safely.`,
      });
    } else if (parsed.dryRun) {
      exitCode = CLI_EXIT_CODES.SUCCESS;
    } else if (nonFriendbotPendingCount > 0) {
      exitCode = CLI_EXIT_CODES.UNSUPPORTED_EXECUTION;
      allDiagnostics.push({
        severity: "error",
        phase: "cli",
        code: "SIGNING_AND_SUBMISSION_UNSUPPORTED",
        message: `${String(nonFriendbotPendingCount)} pending ledger action(s) require transaction signing and RPC submission (excluded from current Phase 1 @reseed/stellar boundary); built unsigned XDR envelopes instead.`,
      });
    } else if (
      remainingReport.summary.missing > 0 ||
      remainingReport.summary.drifted > 0 ||
      remainingReport.summary.unknown > 0
    ) {
      exitCode = CLI_EXIT_CODES.RECONCILIATION_MISMATCH;
    } else {
      exitCode = CLI_EXIT_CODES.SUCCESS;
    }

    let checkpointWrittenTo: string | undefined;
    if (
      !parsed.dryRun &&
      exitCode === CLI_EXIT_CODES.SUCCESS &&
      parsed.writeCheckpointPath !== undefined &&
      remainingReport.currentCheckpoint !== undefined &&
      remainingReport.resetDetection?.status !== "inconclusive"
    ) {
      await writeCheckpointJsonFile(
        parsed.writeCheckpointPath,
        remainingReport.currentCheckpoint,
      );
      checkpointWrittenTo = parsed.writeCheckpointPath;
    }

    const payload = {
      ok: exitCode === CLI_EXIT_CODES.SUCCESS,
      command: "seed",
      mode,
      signed: false,
      submitted: false,
      exitCode,
      network: remainingReport.network,
      ...(safeRpcUrl !== undefined ? { rpcUrl: safeRpcUrl } : {}),
      summary: remainingReport.summary,
      friendbotExecutions,
      unsignedTransactions,
      ...(remainingReport.currentCheckpoint !== undefined
        ? { currentCheckpoint: remainingReport.currentCheckpoint }
        : {}),
      ...(remainingReport.resetDetection !== undefined
        ? { resetDetection: remainingReport.resetDetection }
        : {}),
      ...(checkpointWrittenTo !== undefined ? { checkpointWrittenTo } : {}),
      diagnostics: allDiagnostics,
    };

    const humanLines = [
      `Seed (${mode}, signed=false, submitted=false, network=${remainingReport.network}): present=${String(remainingReport.summary.present)}, missing=${String(remainingReport.summary.missing)}, drifted=${String(remainingReport.summary.drifted)}, unknown=${String(remainingReport.summary.unknown)}.`,
      ...friendbotExecutions.map(
        (f) =>
          `  - Friendbot ${f.stepId}: ${f.status}${f.error !== undefined ? ` (${f.error})` : ""}`,
      ),
      ...unsignedTransactions.map(
        (u) =>
          `  - Unsigned ${u.actionKind} (${u.stepId}): ${u.status} (${String(u.transactions.length)} tx)${u.reason !== undefined ? ` — ${u.reason}` : ""}`,
      ),
      ...allDiagnostics.map((d) => `  [${d.severity}:${d.code}] ${d.message}`),
    ];
    emitOutput(
      io,
      parsed.json,
      payload,
      humanLines,
      exitCode !== CLI_EXIT_CODES.SUCCESS,
      capturedRootSeed,
    );
    return exitCode;
  } catch (err) {
    const cliErr = mapCaughtErrorToCliError(err, capturedRootSeed);
    const payload = {
      ok: false,
      ...(activeCommand !== undefined ? { command: activeCommand } : {}),
      exitCode: cliErr.exitCode,
      error: {
        code: cliErr.errorCode,
        message: cliErr.message,
      },
      diagnostics: [],
    };
    emitOutput(
      io,
      jsonRequested,
      payload,
      [`Error [${cliErr.errorCode}]: ${cliErr.message}`],
      true,
      capturedRootSeed,
    );
    return cliErr.exitCode;
  }
}
