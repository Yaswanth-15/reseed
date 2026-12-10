import { deriveAccountPublicKey } from "@reseed/stellar";
import { describe, expect, it } from "vitest";
import { parseManifestSchema, resolveManifestReferences } from "../src/index.js";

const TEST_ONLY_ROOT_SEED = "reseed-diagnostic-test-seed-never-use-in-production";
const TEST_PK_A = deriveAccountPublicKey({
  rootSeed: TEST_ONLY_ROOT_SEED,
  network: "quickstart",
  alias: "account-a",
}).publicKey;
const TEST_PK_B = deriveAccountPublicKey({
  rootSeed: TEST_ONLY_ROOT_SEED,
  network: "quickstart",
  alias: "account-b",
}).publicKey;

function resolveDiagnostics(raw: unknown) {
  const manifest = parseManifestSchema(raw);
  const result = resolveManifestReferences(manifest);
  return result.ok ? [] : result.diagnostics;
}

describe("resolver reference diagnostics", () => {
  it("states expected and declared resource kinds for wrong-type references", () => {
    const diagnostics = resolveDiagnostics({
      version: 1,
      network: "quickstart",
      accounts: [
        { alias: "issuer", source: "external", publicKey: TEST_PK_A },
        { alias: "holder", source: "external", publicKey: TEST_PK_B },
      ],
      assets: [{ alias: "token", code: "TOK", issuer: "issuer" }],
      trustlines: [{ account: "token", asset: "holder" }],
    });

    const accountReference = diagnostics.find(
      (item) => item.code === "WRONG_RESOURCE_TYPE" && item.path === "trustlines[0].account",
    );

    expect(accountReference?.message).toBe(
      'Expected a "account" reference for alias "token", but the declared resource kind is "asset".',
    );
  });

  it("explains ambiguous aliases and asks for global uniqueness", () => {
    const diagnostics = resolveDiagnostics({
      version: 1,
      network: "quickstart",
      accounts: [
        { alias: "issuer", source: "external", publicKey: TEST_PK_A },
        { alias: "shared", source: "external", publicKey: TEST_PK_B },
      ],
      assets: [{ alias: "shared", code: "TOK", issuer: "issuer" }],
      trustlines: [{ account: "issuer", asset: "shared" }],
    });

    const ambiguous = diagnostics.find(
      (item) => item.code === "AMBIGUOUS_REFERENCE" && item.path === "trustlines[0].asset",
    );

    expect(ambiguous?.message).toBe(
      'Reference "shared" is ambiguous across multiple declarations (account, asset). Aliases must be globally unique across all manifest sections (accounts, assets, trustlines, payments, and sacs).',
    );
  });

  it("labels same-alias payment references as alias self-references", () => {
    const diagnostics = resolveDiagnostics({
      version: 1,
      network: "quickstart",
      accounts: [{ alias: "alpha", source: "external", publicKey: TEST_PK_A }],
      payments: [{ from: "alpha", to: "alpha", asset: "native", amount: "1" }],
    });

    const selfReference = diagnostics.find(
      (item) => item.code === "SELF_REFERENCE" && item.path === "payments[0].to",
    );

    expect(selfReference?.message).toBe(
      'Payment source and destination cannot resolve to the same account: alias self-reference because "alpha" refers to itself.',
    );
  });

  it("labels different aliases for the same public key as canonical-identity self-references", () => {
    const diagnostics = resolveDiagnostics({
      version: 1,
      network: "quickstart",
      accounts: [
        { alias: "alpha", source: "external", publicKey: TEST_PK_A },
        { alias: "alpha-copy", source: "external", publicKey: TEST_PK_A },
        { alias: "unrelated", source: "external", publicKey: TEST_PK_B },
      ],
      payments: [{ from: "alpha", to: "alpha-copy", asset: "native", amount: "1" }],
    });

    const selfReference = diagnostics.find(
      (item) => item.code === "SELF_REFERENCE" && item.path === "payments[0].to",
    );

    expect(selfReference?.message).toBe(
      'Payment source and destination cannot resolve to the same account: canonical-identity self-reference because aliases "alpha" and "alpha-copy" resolve to the same ledger account identity.',
    );
    expect(selfReference?.message).not.toContain(TEST_PK_A);
    expect(selfReference?.message).not.toContain(TEST_ONLY_ROOT_SEED);
  });

  it("preserves deterministic diagnostic order for repeated declarations", () => {
    const manifest = {
      version: 1,
      network: "quickstart",
      accounts: [
        { alias: "issuer", source: "external", publicKey: TEST_PK_A },
        { alias: "shared", source: "external", publicKey: TEST_PK_B },
      ],
      assets: [{ alias: "shared", code: "TOK", issuer: "issuer" }],
      trustlines: [{ account: "issuer", asset: "shared" }],
      payments: [{ from: "issuer", to: "shared", asset: "native", amount: "1" }],
    };

    const first = resolveDiagnostics(manifest);
    const second = resolveDiagnostics(manifest);

    expect(first).toEqual(second);
    expect(first.map((item) => item.path)).toEqual(
      expect.arrayContaining(["trustlines[0].asset", "payments[0].to"]),
    );
  });
});
