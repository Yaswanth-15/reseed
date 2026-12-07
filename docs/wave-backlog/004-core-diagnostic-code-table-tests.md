# 004: Add Exhaustive Core Diagnostic & CLI Exit-Code Parity Table Tests

## Goal / why it matters
`packages/core/src/errors.ts` defines exhaustive union types across five phases (`ManifestSchemaDiagnosticCode`, `ManifestResolverDiagnosticCode`, `PlanDiagnosticCode`, `ReconcilerDiagnosticCode`, `ResetDiagnosticCode`), and `apps/cli/src/exit-codes.ts` defines `CLI_EXIT_CODES` (`0..7`). Without a table-driven invariant test, newly added diagnostic codes or duplicate numeric exit codes can silently drift from factory sanitization or CLI constants.

## Context (links to ADRs, docs, source files)
- Diagnostic factories & unions: [packages/core/src/errors.ts](../../packages/core/src/errors.ts)
- CLI exit codes: [apps/cli/src/exit-codes.ts](../../apps/cli/src/exit-codes.ts)
- Documented codes: [docs/manifest-specification.md](../manifest-specification.md), [docs/cli-usage.md](../cli-usage.md)
- Behavior source: [Stellar Network Passphrases & Concepts](https://developers.stellar.org/docs/networks)

## Acceptance criteria (testable, checkbox list)
- [ ] `packages/core/test/diagnostic-codes-table.test.ts` enumerates every `ManifestSchemaDiagnosticCode`, `ManifestResolverDiagnosticCode`, `PlanDiagnosticCode`, `ReconcilerDiagnosticCode`, and `ResetDiagnosticCode` under TypeScript exhaustiveness (`Record<Code, true>`).
- [ ] Imports the four diagnostic factories directly from `../src/errors.js` (`createDiagnostic`, `createPlanDiagnostic`, `createReconciliationDiagnostic`, `createResetDiagnostic`, which are not re-exported by `packages/core/src/index.ts`), verifying each sets the expected `phase` and strips `S...` secret seeds, Bearer tokens, URL userinfo, and query strings.
- [ ] Verifies `CLI_EXIT_CODES` values are distinct sequential integers `0..7` matching exported constant names.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` passes completely offline.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `packages/core/test/diagnostic-codes-table.test.ts`

**Must NOT touch:**
- `packages/core/src/errors.ts`, `apps/cli/src/exit-codes.ts`, `docs/**`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run packages/core/test/diagnostic-codes-table.test.ts
npm run check
```

## Out of scope
- Adding or renaming diagnostic codes or exit codes
- Changing CLI execution commands or `--json` payloads

## Complexity: Trivial, with a one-line rationale
Single standalone test file enforcing compile-time exhaustiveness and sanitization invariants offline (~1–2 hours).

## Suggested labels
`good first issue`, `complexity: trivial`, `area: core`, `area: testing`
