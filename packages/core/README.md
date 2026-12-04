# `@reseed/core`

Pure manifest schema, validation, and cross-resource reference resolution layer for **Reseed** (`zero @stellar/stellar-sdk` imports).

## Manifest Format (`version: 1`)

- **Version:** `version: 1` (`RESEED_MANIFEST_VERSION`).
- **Supported networks:** `quickstart`, `testnet`, and `futurenet` exclusively (refuses `mainnet` / `pubnet` / `public`).
- **Schema entrypoint:** `validateManifestSchema(raw)` / `parseManifestSchema(raw)`.
- **Reference resolver entrypoint:** `resolveManifestReferences(manifest)` / `validateAndResolveManifest(raw)`.

## Resource Types & Reference Syntax

1. **`seed` (test-only root entropy):**
   - Environment reference (`recommended`): `{ mode: "env", envVar: "RESEED_TEST_SEED", testOnly: true }` — schema layer never reads `process.env` or files.
   - Inline test seed: `{ mode: "inlineTestSeed", value: "...", testOnly: true }` (minimum 16 UTF-8 bytes; rejects Stellar `S...` secret keys).
   - Required when any account uses `source: "derived"`.
2. **`accounts[]`:**
   - Derived (`{ alias, source: "derived" }`) or external (`{ alias, source: "external", publicKey }`).
   - Alias must match `^[a-z][a-z0-9-]{0,63}$` (`RESEED_KDF_ALIAS_PATTERN`) and cannot be `"native"` (reserved for XLM in payment/SAC asset targets).
   - Optional `funding`: `{ method: "friendbot" }` or `{ method: "createAccount", from: "<account-alias>", startingBalance: "<decimal>" }`.
   - Optional `options`: `inflationDest` (account alias), `setFlags` / `clearFlags` (`required`, `revocable`, `immutable`, `clawbackEnabled`), `thresholds` (`masterWeight`, `low`, `medium`, `high` in `0..255`), `homeDomain` (<= 32 UTF-8 bytes), `signers` (`account`, `ed25519PublicKey`, `sha256Hash`, `preAuthTx`, `signedPayload`, weight `0..255`).
3. **`assets[]`:**
   - `{ alias, code, issuer }` (`code`: 1–12 ASCII alphanumeric chars; `issuer`: declared account alias).
4. **`trustlines[]`:**
   - `{ alias?, account: "<account-alias>", asset: "<asset-alias>", limit?: "<decimal>" }` (`"0"` limit deletes zero-balance trustlines; native trustlines rejected).
5. **`payments[]`:**
   - `{ alias?, from: "<account-alias>", to: "<account-alias>", asset: "native" | "<asset-alias>", amount: "<positive-decimal>" }`.
6. **`sacs[]`:**
   - `{ alias?, asset: "native" | "<asset-alias>", source?: "<account-alias>" }` (protocol-native Stellar Asset Contracts only).

## Validation & Reference Resolution Rules

- **Strict schema validation:** Runtime-neutral (`TextEncoder` UTF-8 byte checks, no Node `Buffer` dependency); rejects missing required fields, unknown fields, type mismatches, non-canonical decimal amounts (max 7 decimal places, `<= 922337203685.4775807`, never floating-point), invalid `G...` / `P...` StrKeys, overlapping flags, reserved `"native"` aliases, and `S...` / whitespace-padded seed values without silently coercing values or echoing secrets in diagnostics.
- **Cross-resource reference resolver (`resolver.ts`):** Validates runtime inputs via `validateManifestSchema` when invoked directly through `resolveManifestReferences`, then resolves references using canonical ledger identities (`account:<G...>` for `external` or `inlineTestSeed` derived accounts; `derived:<network>:<alias>` for `env` seeds). Detects missing references, wrong resource types, ambiguous cross-namespace collisions, duplicate aliases, duplicate external/derived public keys, duplicate canonical asset identities, canonical trustline duplicates/self-issuance, duplicate SAC targets/signers, and prohibited self-references while preserving original declaration order.

## Examples

### Valid Minimal Manifest

```json
{
  "version": 1,
  "network": "quickstart",
  "seed": { "mode": "env", "envVar": "RESEED_TEST_SEED", "testOnly": true },
  "accounts": [
    { "alias": "deployer", "source": "derived", "funding": { "method": "friendbot" } }
  ]
}
```

### Invalid Manifest & Structured Diagnostics

```json
{
  "version": 2,
  "network": "mainnet",
  "accounts": [{ "alias": "BadAlias", "source": "derived" }]
}
```

Produces deterministic `ManifestDiagnostic` entries for `[schema:UNSUPPORTED_VERSION] version`, `[schema:MAINNET_REFUSED] network`, `[schema:INVALID_ALIAS] accounts[0].alias`, and (once schema passes without `seed`) `[resolver:MISSING_SEED_CONFIG] seed`.

## Explicit Exclusions

- Custom smart contracts / `.wasm` deployment and initialization
- Mainnet support and Horizon APIs
- DAG planning, dependency ordering, ledger reconciliation, reset detection, transaction signing/submission, and CLI commands (deferred to Tasks 9–11)
