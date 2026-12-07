# 008: Add Deterministic Kahn Tie-Breaking and SAC Dependency Edge-Case Tests

## Goal / why it matters
`packages/core/src/planner.ts` guarantees deterministic wave assignment and Kahn tie-breaking (`stageOrder`, `declarationIndex`, `step.id`) across complex manifests, including ensuring `changeTrust(limit: "0")` does not satisfy active issued-payment trustline prerequisites. Expanding unit tests in `packages/core/test/planner.test.ts` pins these invariants against future P2-3/P2-4 refactors.

## Context (links to ADRs, docs, source files)
- Planner implementation: [packages/core/src/planner.ts](../../packages/core/src/planner.ts) (`buildExecutionPlan`, `validateAndBuildExecutionPlan`)
- Existing planner tests: [packages/core/test/planner.test.ts](../../packages/core/test/planner.test.ts)
- Manifest spec: [docs/manifest-specification.md](../manifest-specification.md)
- Behavior source: [Stellar Asset Contract (SAC) & ChangeTrust Docs](https://developers.stellar.org/docs/tokens/stellar-asset-contract)

## Acceptance criteria (testable, checkbox list)
- [ ] Unit test verifies repeated `buildExecutionPlan` calls across disconnected subgraphs with mixed declaration orders yield byte-identical `steps` and `wave` assignments.
- [ ] Unit test confirms `trustlines[]` with `limit: "0"` is rejected (`PLAN_MISSING_DEPENDENCY`) as a prerequisite for non-issuer issued-asset `payments[]`, while issuer sender/recipient remains exempt.
- [ ] Unit test verifies multiple `sacs[]` (`native` + issued) order deterministically ahead of `payment` steps (per internal `STAGE_ORDER` with `sac: 4` vs `payment: 5`, exposing `kind: "sac"`, `wave`, and `dependsOn` on `SacPlanStep`) and depend on their source account and issued asset issuer where applicable.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` passes completely offline.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `packages/core/test/planner.test.ts`

**Must NOT touch:**
- `packages/core/src/planner.ts`, `packages/core/src/reconciler.ts`, `apps/cli/**`, `packages/stellar/**`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run packages/core/test/planner.test.ts
npm run check
```

## Out of scope
- Adding new resource kinds (`data`, `claimableBalance`) or changing DAG stage ordering
- Modifying planner implementation unless a verified bug is discovered

## Complexity: Trivial, with a one-line rationale
Single-file test coverage expansion in `packages/core/test/planner.test.ts` running fully offline (~1–2 hours).

## Suggested labels
`good first issue`, `complexity: trivial`, `area: core`, `area: testing`
