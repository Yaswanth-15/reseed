import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { promisify } from "node:util";
import { StellarRpcClient, type RpcHealth, type RpcLatestLedger } from "@reseed/stellar";

const execFileAsync = promisify(execFile);

/**
 * Pinned Stellar Quickstart image digest (no unpinned `:latest` tag).
 */
export const PINNED_QUICKSTART_IMAGE =
  "docker.io/stellar/quickstart@sha256:d44068b0032099bb3722c95f5ded46b715393a1a977edc56512aea79b44e3f8b";

export const DEFAULT_READINESS_TIMEOUT_MS = 120_000;
const READINESS_POLL_INTERVAL_MS = 1_000;

export interface DisposableQuickstartInstance {
  readonly containerName: string;
  readonly port: number;
  readonly rpcUrl: string;
  readonly friendbotUrl: string;
  stop(): Promise<void>;
  waitForReady(options?: {
    readonly minLedgerSequence?: number;
    readonly timeoutMs?: number;
  }): Promise<{ readonly health: RpcHealth; readonly latestLedger: RpcLatestLedger }>;
  waitForNextLedgers(minSequence: number, timeoutMs?: number): Promise<RpcLatestLedger>;
}

async function allocateFreeLoopbackPort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        server.close(() => {
          reject(new Error("Failed to allocate an ephemeral loopback port."));
        });
        return;
      }
      const port = address.port;
      server.close((closeErr) => {
        if (closeErr !== undefined) {
          reject(closeErr);
          return;
        }
        resolve(port);
      });
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function removeDockerContainerQuietly(containerName: string): Promise<void> {
  try {
    await execFileAsync("docker", ["rm", "-f", containerName], { timeout: 30_000 });
  } catch {
    // Ignore already-removed containers during cleanup.
  }
}

/**
 * Starts an isolated, disposable Stellar Quickstart container with `--local --enable rpc`
 * on a dynamically allocated `127.0.0.1` port. Callers must stop it via `stop()` in `finally`/`afterAll`.
 */
export async function startDisposableQuickstart(
  label = "e2e",
): Promise<DisposableQuickstartInstance> {
  const image = process.env["RESEED_E2E_QUICKSTART_IMAGE"] ?? PINNED_QUICKSTART_IMAGE;
  if (image.endsWith(":latest")) {
    throw new Error(`Refusing unpinned Quickstart image reference "${image}". Pin a version or sha256 digest.`);
  }

  const port = await allocateFreeLoopbackPort();
  const suffix = randomBytes(4).toString("hex");
  const containerName = `reseed-qs-${label}-${suffix}`;

  try {
    await execFileAsync(
      "docker",
      [
        "run",
        "-d",
        "--rm",
        "-p",
        `127.0.0.1:${String(port)}:8000`,
        "--name",
        containerName,
        image,
        "--local",
        "--enable",
        "rpc",
      ],
      { timeout: 60_000 },
    );
  } catch (err) {
    await removeDockerContainerQuietly(containerName);
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to start Quickstart container "${containerName}": ${detail}`, {
      cause: err,
    });
  }

  const rpcUrl = `http://127.0.0.1:${String(port)}/rpc`;
  const friendbotUrl = `http://127.0.0.1:${String(port)}/friendbot`;
  const rpcClient = new StellarRpcClient("quickstart", { rpcUrl, timeoutMs: 5_000 });

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    stopped = true;
    await removeDockerContainerQuietly(containerName);
  };

  const waitForReady = async (
    options: { readonly minLedgerSequence?: number; readonly timeoutMs?: number } = {},
  ): Promise<{ readonly health: RpcHealth; readonly latestLedger: RpcLatestLedger }> => {
    const timeoutMs = options.timeoutMs ?? DEFAULT_READINESS_TIMEOUT_MS;
    const minLedgerSequence = options.minLedgerSequence ?? 1;
    const deadline = Date.now() + timeoutMs;
    let lastError = "Timed out before Quickstart RPC responded.";

    while (Date.now() < deadline) {
      try {
        const [{ health }, latestLedger] = await Promise.all([
          rpcClient.verifyReady(),
          rpcClient.getLatestLedger(),
        ]);
        if (latestLedger.sequence >= minLedgerSequence) {
          return { health, latestLedger };
        }
        lastError = `RPC status=${health.status}, sequence=${String(latestLedger.sequence)}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
      await sleep(READINESS_POLL_INTERVAL_MS);
    }

    throw new Error(
      `Quickstart "${containerName}" did not become ready within ${String(timeoutMs)}ms (${lastError}).`,
    );
  };

  const waitForNextLedgers = async (
    minSequence: number,
    timeoutMs = DEFAULT_READINESS_TIMEOUT_MS,
  ): Promise<RpcLatestLedger> => {
    const deadline = Date.now() + timeoutMs;
    let lastError = "Ledger sequence did not reach target.";

    while (Date.now() < deadline) {
      try {
        const latest = await rpcClient.getLatestLedger();
        if (latest.sequence >= minSequence) {
          return latest;
        }
        lastError = `Current ledger sequence ${String(latest.sequence)} < target ${String(minSequence)}`;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
      await sleep(READINESS_POLL_INTERVAL_MS);
    }

    throw new Error(
      `Quickstart "${containerName}" did not reach ledger ${String(minSequence)} within ${String(timeoutMs)}ms (${lastError}).`,
    );
  };

  return {
    containerName,
    port,
    rpcUrl,
    friendbotUrl,
    stop,
    waitForReady,
    waitForNextLedgers,
  };
}
