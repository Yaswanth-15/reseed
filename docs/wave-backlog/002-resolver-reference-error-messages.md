# 002: Clarify Cross-Resource Reference Diagnostic Messages in `resolver.ts`

## Goal / why it matters
Make cross-resource reference errors in `packages/core/src/resolver.ts` self-explanatory so manifest authors immediately see why `WRONG_RESOURCE_TYPE`, `AMBIGUOUS_REFERENCE`, and `SELF_REFERENCE` fired (expected kind vs declared kind, or self-referencing canonical identity vs alias) without exposing secret seed material.

## Context (links to ADRs, docs, source files)
- Source resolver: [packages/core/src/resolver.ts](../../packages/core/src/resolver.ts)
- Core errors & diagnostic codes: [packages/core/src/errors.ts](../../packages/core/src/errors.ts)
- Governance & spec: [docs/manifest-specification.md](../manifest-specification.md)
- Behavior source: [Stellar Accounts & Identity Concepts](https://developers.stellar.org/docs/learn/fundamentals/stellar-data-structures/accounts)

## Acceptance criteria (testable, checkbox list)
- [ ] `WRONG_RESOURCE_TYPE` diagnostics clearly state both the expected resource kind (e.g., `account` vs `asset`) and the declared kind resolved in the symbol table.
- [ ] `AMBIGUOUS_REFERENCE` diagnostics name the duplicated alias and instruct authors to make aliases globally unique across manifest sections.
- [ ] `SELF_REFERENCE` diagnostics distinguish alias self-reference from same canonical ledger-identity self-reference (e.g., two aliases deriving/pointing to the same `G...` public key).
- [ ] New unit tests in `packages/core/test/resolver-diagnostics.test.ts` assert exact codes, paths, non-secret messages, and declaration-order stability offline.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` passes cleanly.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `packages/core/src/resolver.ts`
- `packages/core/test/resolver-diagnostics.test.ts`

**Must NOT touch:**
- `packages/core/src/schema.ts`, `packages/core/test/manifest.test.ts`, `packages/core/src/reconciler.ts`, `apps/cli/**`, `packages/stellar/**`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run packages/core/test/resolver-diagnostics.test.ts
npm run check
```

## Out of scope
- Changing symbol resolution semantics, `reseed-kdf-v1`, or schema structure
- Modifying `schema.ts`, `planner.ts`, or CLI formatting

## Complexity: Trivial, with a one-line rationale
Focused diagnostic message refinements inside `resolver.ts` backed by a dedicated unit test file (~1–2 hours).

## Suggested labels
`good first issue`, `complexity: trivial`, `area: core`
