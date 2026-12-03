import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import {
  RpcRequestError,
  StellarBoundaryError,
  sanitizeErrorCause,
  sanitizeErrorMessage,
} from "../src/index.js";

function serializeCauseChain(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let i = 0; i < 10 && current !== undefined; i++) {
    if (current instanceof Error) {
      parts.push(current.name, current.message, current.stack ?? "");
      const code = (current as { code?: unknown }).code;
      if (typeof code === "string" || typeof code === "number") {
        parts.push(String(code));
      } else if (code !== undefined) {
        parts.push(JSON.stringify(code));
      }
      current = (current as { cause?: unknown }).cause;
    } else {
      parts.push(JSON.stringify(current));
      break;
    }
  }
  return parts.join("\n");
}

describe("packages/stellar error & cause-chain sanitization", () => {
  it("sanitizes secret seeds, bearer tokens, and URL credentials in error messages", () => {
    // Test-only ephemeral secret key (never funded or committed).
    const testSecret = Keypair.random().secret();
    const raw = `Request failed with Bearer super-secret.jwt.token at https://user:pw@rpc.example.org/v1?apiKey=xyz#frag using ${testSecret}`;
    const sanitized = sanitizeErrorMessage(raw);

    expect(sanitized).not.toContain(testSecret);
    expect(sanitized).not.toContain("super-secret.jwt.token");
    expect(sanitized).not.toContain("pw");
    expect(sanitized).not.toContain("apiKey=xyz");
    expect(sanitized).toContain("[REDACTED_SECRET]");
    expect(sanitized).toContain("Bearer [REDACTED_TOKEN]");
    expect(sanitized).toContain("https://[REDACTED_USER]@rpc.example.org/v1");
  });

  it("preserves debugging metadata while scrubbing secrets across multi-level Error cause chains", () => {
    // Test-only ephemeral secrets (never funded or committed).
    const rootSecret = Keypair.random().secret();
    const midSecret = Keypair.random().secret();

    const rootCause = Object.assign(
      new Error(`Root failure at https://admin:topsecret@node.local/rpc?token=1 with ${rootSecret}`),
      {
        code: "ECONNREFUSED",
        // Simulate HTTP library attaching sensitive headers/config on the raw error
        config: { headers: { Authorization: `Bearer ${rootSecret}` } },
      },
    );
    rootCause.name = "FetchError";

    const midCause = new Error(`Wrapper failed for seed=${midSecret}`, { cause: rootCause });
    midCause.name = "TransportError";

    const boundaryErr = new RpcRequestError(
      "getHealth",
      `Failed with ${midSecret} at https://u:p@node.local/rpc?k=v`,
      { cause: midCause },
    );

    // 1. Surfaced message is sanitized
    expect(boundaryErr.message).not.toContain(midSecret);
    expect(boundaryErr.message).not.toContain(rootSecret);
    expect(boundaryErr.message).not.toContain("k=v");
    expect(boundaryErr.message).toContain("[REDACTED_SECRET]");

    // 2. Full serialized cause chain (messages, stacks, props) contains zero secrets
    const serialized = serializeCauseChain(boundaryErr);
    expect(serialized).not.toContain(rootSecret);
    expect(serialized).not.toContain(midSecret);
    expect(serialized).not.toContain("topsecret");
    expect(serialized).not.toContain("token=1");

    // 3. Useful debugging context is preserved cleanly
    expect(boundaryErr.cause).toBeInstanceOf(Error);
    const sanitizedMid = boundaryErr.cause as Error;
    expect(sanitizedMid).not.toBe(midCause);
    expect(sanitizedMid.name).toBe("TransportError");
    expect(sanitizedMid.message).toContain("[REDACTED_SECRET]");
    expect(sanitizedMid.stack).toContain("TransportError");

    const sanitizedRoot = sanitizedMid.cause as Error & { code?: string; config?: unknown };
    expect(sanitizedRoot).toBeInstanceOf(Error);
    expect(sanitizedRoot).not.toBe(rootCause);
    expect(sanitizedRoot.name).toBe("FetchError");
    expect(sanitizedRoot.code).toBe("ECONNREFUSED");
    expect(sanitizedRoot.message).toContain("https://[REDACTED_USER]@node.local/rpc");
    // Raw HTTP client config/headers must not be copied onto the sanitized cause
    expect(sanitizedRoot.config).toBeUndefined();
  });

  it("sanitizes string causes, object causes, cycles, and deep chains", () => {
    // Test-only ephemeral secret (never funded or committed).
    const secret = Keypair.random().secret();

    const strCauseErr = new StellarBoundaryError("TEST", "outer", {
      cause: `raw string cause ${secret}`,
    });
    expect(strCauseErr.cause).toBe("raw string cause [REDACTED_SECRET]");

    const objCauseErr = new StellarBoundaryError("TEST", "outer", {
      cause: { name: "UpstreamError", message: `bad ${secret}`, code: "502", headers: { x: secret } },
    });
    const sanitizedObjCause = objCauseErr.cause as Error & { code?: string; headers?: unknown };
    expect(sanitizedObjCause).toBeInstanceOf(Error);
    expect(sanitizedObjCause.name).toBe("UpstreamError");
    expect(sanitizedObjCause.code).toBe("502");
    expect(sanitizedObjCause.message).toBe("bad [REDACTED_SECRET]");
    expect(sanitizedObjCause.headers).toBeUndefined();

    const opaqueErr = new StellarBoundaryError("TEST", "outer", {
      cause: { secretField: secret },
    });
    expect(opaqueErr.cause).toBe("[REDACTED_OBJECT_CAUSE]");

    const cyclic: { message: string; cause?: unknown } = { message: `cycle ${secret}` };
    cyclic.cause = cyclic;
    const sanitizedCycle = sanitizeErrorCause(cyclic) as Error;
    expect(sanitizedCycle.message).toBe("cycle [REDACTED_SECRET]");
    expect(sanitizedCycle.cause).toBe("[CYCLIC_CAUSE]");
  });
});
