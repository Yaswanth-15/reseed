# 001: Improve `account.options` and `asset.code` Schema Validation Messages

## Goal / why it matters
Improve developer ergonomics when manifests fail schema validation in `packages/core/src/schema.ts`. Currently, empty `account.options` objects emit `"Account options must specify at least one option when present."` without listing allowed option keys, and invalid `assets[].code` strings omit the allowed character set syntax and example (`1–12` ASCII alphanumeric characters, e.g., `USDC`). Actionable offline diagnostics reduce trial-and-error without weakening strict schema validation.

## Context (links to ADRs, docs, source files)
- Source validator: [packages/core/src/schema.ts](../../packages/core/src/schema.ts) (module-internal `validateAccountOptions`, `validateAssetCodeField`, `ASSET_CODE_PATTERN`, and `ACCOUNT_OPTIONS_KEYS`, invoked via `validateManifestSchema`)
- Existing schema unit tests: [packages/core/test/manifest.test.ts](../../packages/core/test/manifest.test.ts)
- Manifest reference: [docs/manifest-specification.md](../manifest-specification.md)
- Behavior source: [Stellar Assets Glossary](https://developers.stellar.org/docs/learn/fundamentals/stellar-data-structures/assets) and [List of Operations (`SetOptions`)](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations#set-options)

## Acceptance criteria (testable, checkbox list)
- [ ] Empty `accounts[].options` (`{}`) diagnostic (`INVALID_TYPE`) lists the accepted keys: `inflationDest`, `setFlags`, `clearFlags`, `thresholds`, `homeDomain`, and `signers`.
- [ ] Invalid `assets[].code` diagnostic (`INVALID_ASSET_CODE`) clearly states the `1–12` ASCII alphanumeric rule (`^[A-Za-z0-9]{1,12}$`) without echoing untrusted control/secret values.
- [ ] All error messages continue routing through `addDiag` -> `createDiagnostic("schema", ...)` (`sanitizeErrorMessage`).
- [ ] Added/updated assertions in `packages/core/test/manifest.test.ts` verify exact diagnostic codes, paths, and improved messages offline.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` and `npm run build` pass cleanly.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `packages/core/src/schema.ts`
- `packages/core/test/manifest.test.ts`

**Must NOT touch:**
- `packages/core/src/resolver.ts`, `packages/core/src/reconciler.ts`, `apps/cli/**`, `packages/stellar/**`, `docs/manifest-specification.md`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run packages/core/test/manifest.test.ts
npm run check
npm run build
```

## Out of scope
- Changing manifest v1 field rules, adding new fields, or relaxing strict type checks
- Touching cross-resource reference resolution or CLI output formatting
- Network or mainnet validation changes

## Complexity: Trivial, with a one-line rationale
Self-contained diagnostic wording improvements and corresponding assertions in one schema module and its unit test file (~1–2 hours).

## Suggested labels
`good first issue`, `complexity: trivial`, `area: core`
