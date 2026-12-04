import { afterEach, describe, expect, it } from "vitest";
import {
  PINNED_QUICKSTART_IMAGE,
  startDisposableQuickstart,
  validatePinnedQuickstartImage,
} from "./e2e/quickstart-harness.js";

describe("Quickstart E2E image pinning guardrails", () => {
  const originalEnvImage = process.env["RESEED_E2E_QUICKSTART_IMAGE"];

  afterEach(() => {
    if (originalEnvImage === undefined) {
      delete process.env["RESEED_E2E_QUICKSTART_IMAGE"];
    } else {
      process.env["RESEED_E2E_QUICKSTART_IMAGE"] = originalEnvImage;
    }
  });

  it("accepts the default SHA-256 digest and explicitly versioned tags", () => {
    expect(validatePinnedQuickstartImage(PINNED_QUICKSTART_IMAGE)).toBe(PINNED_QUICKSTART_IMAGE);
    expect(validatePinnedQuickstartImage("docker.io/stellar/quickstart:v23.0.0")).toBe(
      "docker.io/stellar/quickstart:v23.0.0",
    );
    expect(validatePinnedQuickstartImage("stellar/quickstart:testing-2026-12")).toBe(
      "stellar/quickstart:testing-2026-12",
    );
    expect(validatePinnedQuickstartImage("localhost:5000/stellar/quickstart:v23.0.0")).toBe(
      "localhost:5000/stellar/quickstart:v23.0.0",
    );
    expect(
      validatePinnedQuickstartImage(
        `docker.io/stellar/quickstart:v23.0.0@sha256:${"a".repeat(64)}`,
      ),
    ).toBe(`docker.io/stellar/quickstart:v23.0.0@sha256:${"a".repeat(64)}`);
  });

  it("rejects untagged images, :latest tags, registry-port-only refs, and malformed digests", async () => {
    for (const rejected of [
      "",
      "   ",
      "docker.io/stellar/quickstart",
      "stellar/quickstart",
      "localhost:5000/stellar/quickstart",
      "docker.io/stellar/quickstart:latest",
      "stellar/quickstart:LATEST",
      "docker.io/stellar/quickstart:",
      "docker.io/stellar/quickstart@sha256:nothex",
      `docker.io/stellar/quickstart:latest@sha256:${"a".repeat(64)}`,
    ]) {
      expect(() => validatePinnedQuickstartImage(rejected), `Should reject "${rejected}"`).toThrow();
    }

    process.env["RESEED_E2E_QUICKSTART_IMAGE"] = "docker.io/stellar/quickstart";
    await expect(startDisposableQuickstart("reject-untagged")).rejects.toThrow(
      /untagged Quickstart image reference/i,
    );

    process.env["RESEED_E2E_QUICKSTART_IMAGE"] = "docker.io/stellar/quickstart:latest";
    await expect(startDisposableQuickstart("reject-latest")).rejects.toThrow(
      /unpinned Quickstart image reference/i,
    );
  });
});
