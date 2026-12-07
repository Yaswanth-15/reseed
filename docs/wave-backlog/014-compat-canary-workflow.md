# 014: Add Scheduled Compatibility Canary Workflow & Offline Drift Precheck

## Goal / why it matters
Reseed pins `@stellar/stellar-sdk` (`17.5.0`) and a Quickstart Docker digest (`sha256:d44068b...`). A scheduled compatibility canary (`UNVERIFIED`: no `.github/workflows/compat-canary.yml` exists yet on `main`) gives early warning when upstream `@stellar/stellar-sdk` minor/major releases introduce breaking XDR/RPC changes without compromising deterministic `main` CI or requiring maintainer secrets.

## Context (links to ADRs, docs, source files)
- Pinned SDK dependency: [packages/stellar/package.json](../../packages/stellar/package.json)
- SDK XDR / RPC surface: [packages/stellar/src/xdr.ts](../../packages/stellar/src/xdr.ts), [packages/stellar/src/signing.ts](../../packages/stellar/src/signing.ts)
- Existing workflows: [.github/workflows/ci.yml](../../.github/workflows/ci.yml), [.github/workflows/e2e-quickstart.yml](../../.github/workflows/e2e-quickstart.yml)
- `UNVERIFIED`: Exact canary target matrix (`@stellar/stellar-sdk@latest` vs Quickstart tags vs Node LTS) and alerting policy need maintainer sign-off.
- Behavior source: [Stellar JavaScript SDK & RPC API](https://developers.stellar.org/docs/tools/sdks/client-sdks)

## Acceptance criteria (testable, checkbox list)
- [ ] `.github/workflows/compat-canary.yml` runs on `workflow_dispatch` and weekly `schedule` cron (read-only `permissions: contents: read`, zero secrets, `continue-on-error` isolated from required PR checks) installing candidate SDK version in an ephemeral dry-run workspace without committing lockfile changes.
- [ ] `scripts/check-sdk-compat.mjs` verifies critical SDK surface assumptions offline (`xdr.AccountEntry` fields, `TransactionBuilder.fromXdr`, `Keypair.fromRawEd25519Seed`, `Networks.STANDALONE/TESTNET/FUTURENET` passphrases, and `Operation.*` factories) without referencing mainnet.
- [ ] `test/compat-canary.test.ts` validates workflow YAML invariants (no PR push trigger, read-only permissions, no unpinned `:latest` Quickstart container in E2E) and runs `check-sdk-compat.mjs` against the installed pinned SDK offline.
- [ ] `npm run check` passes offline cleanly.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `.github/workflows/compat-canary.yml`
- `scripts/check-sdk-compat.mjs`
- `test/compat-canary.test.ts`

**Must NOT touch:**
- `package.json`, `package-lock.json`, `packages/stellar/package.json`, `.github/workflows/ci.yml`, `.github/workflows/e2e-quickstart.yml`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
node scripts/check-sdk-compat.mjs
npx vitest run test/compat-canary.test.ts
npm run check
```

## Out of scope
- Automatically opening upgrade PRs or mutating `package-lock.json`
- Running live `testnet`/`futurenet` RPC calls during offline unit tests

## Complexity: Medium, with a one-line rationale
Introduces a scheduled non-blocking canary workflow, Node SDK surface checker, and offline validation tests across 3 files (~0.5–1 day).

## Suggested labels
`complexity: medium`, `area: ci`, `area: testing`
