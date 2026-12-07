# 009: Publish Formal JSON Schema v1 (`schemas/reseed.manifest.v1.schema.json`) and Validated Examples

## Goal / why it matters
Editors, CI pipelines, and external contributors currently rely solely on Prose documentation ([docs/manifest-specification.md](../manifest-specification.md)) because no machine-readable JSON Schema file exists in the repository (`UNVERIFIED` target path `schemas/reseed.manifest.v1.schema.json`, to be created). Publishing a strict JSON Schema Draft 2020-12 file matching `packages/core/src/schema.ts` enables IDE autocomplete and pre-CLI schema checks without weakening TypeScript validation rules.

## Context (links to ADRs, docs, source files)
- Authoritative TypeScript validator: [packages/core/src/schema.ts](../../packages/core/src/schema.ts)
- Manifest types: [packages/core/src/manifest.ts](../../packages/core/src/manifest.ts)
- Spec documentation: [docs/manifest-specification.md](../manifest-specification.md)
- Governance rules: [AGENTS.md](../../AGENTS.md)
- `UNVERIFIED`: No JSON Schema file or `schemas/` directory currently exists on `main`.
- Behavior source: [Stellar Assets & Account Structures](https://developers.stellar.org/docs/learn/fundamentals/stellar-data-structures/accounts)

## Acceptance criteria (testable, checkbox list)
- [ ] `schemas/reseed.manifest.v1.schema.json` (JSON Schema Draft 2020-12) strictly enforces `version: 1`, `network` enum (`"quickstart" | "testnet" | "futurenet"`), `additionalProperties: false` everywhere, `seed.testOnly: true`, alias regex `^[a-z][a-z0-9-]{0,63}$` excluding `"native"`, decimal regexes, and `G...` / `P...` StrKey constraints without embedding the mainnet passphrase literal.
- [ ] `examples/manifests/valid-full.json` demonstrates `env` seed, `derived` + `external` accounts, `friendbot` + `createAccount` funding, `options`, `assets`, `trustlines`, `payments`, and `sacs` using test-only placeholders only.
- [ ] `packages/core/test/json-schema-parity.test.ts` parses the JSON Schema cleanly, confirms `examples/manifests/valid-full.json` passes `validateManifestSchema()`, and verifies mainnet/invalid cases match schema structural constraints offline (without adding heavy runtime dependencies).
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` (including `test/governance-boundaries.test.ts` mainnet passphrase scan across `.json` files) passes cleanly.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `schemas/reseed.manifest.v1.schema.json`
- `examples/manifests/valid-full.json`
- `packages/core/test/json-schema-parity.test.ts`

**Must NOT touch:**
- `packages/core/src/schema.ts`, `packages/core/test/manifest.test.ts`, `package.json`, `docs/manifest-specification.md`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run packages/core/test/json-schema-parity.test.ts test/governance-boundaries.test.ts
npm run check
```

## Out of scope
- Runtime dependencies such as `ajv` unless explicitly approved in a follow-up PR
- Cross-resource semantic rules that JSON Schema cannot express (handled by `resolver.ts`)
- Custom `.wasm` contract manifest fields

## Complexity: Medium, with a one-line rationale
Creates a full JSON Schema Draft 2020-12 specification, example manifest, and automated parity test suite across 3 new files (~0.5–1 day).

## Suggested labels
`documentation`, `complexity: medium`, `area: core`, `area: examples`
