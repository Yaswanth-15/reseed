# 007: Add Offline `--json` Output Snapshot Tests for `validate` and `plan`

## Goal / why it matters
`reseed validate --json` and `reseed plan --json` are deterministic, offline commands consumed by CI scripts and downstream tooling. Dedicated `--json` structure/snapshot tests guarantee stable keys, deterministic step/diagnostic ordering, documented exit codes (`0`, `2`, `3`), and zero secret leakage without touching `apps/cli/src/cli.ts` while P2-3 work is underway.

## Context (links to ADRs, docs, source files)
- CLI docs: [docs/cli-usage.md](../cli-usage.md)
- CLI commands & parsers: [apps/cli/src/cli.ts](../../apps/cli/src/cli.ts), [apps/cli/src/parser.ts](../../apps/cli/src/parser.ts), [apps/cli/src/exit-codes.ts](../../apps/cli/src/exit-codes.ts)
- Existing CLI tests: [apps/cli/test/cli.test.ts](../../apps/cli/test/cli.test.ts)
- Behavior source: [Stellar Network & Deterministic Key Principles](https://developers.stellar.org/docs/networks)

## Acceptance criteria (testable, checkbox list)
- [ ] `apps/cli/test/cli-json-snapshots.test.ts` executes `runCli(["validate" | "plan", ..., "--json"], io)` offline for `validate` (valid, schema error, reference error, mainnet refusal) and `plan` (valid multi-wave DAG, dependency cycle) as well as thrown `CliOperationError` cases (`--json` parse/argument failure).
- [ ] Verifies exact deterministic top-level JSON schemas per command path (`ok`, `command`, `exitCode`, `diagnostics`, plus `version`/`summary`/`network` on valid `validate`, `steps`/`waveCount`/`network` on valid `plan`, omission of `network` on schema errors, and `error: { code, message }` exclusively on caught `CliOperationError` paths), normalizing only dynamic temp paths.
- [ ] Confirms inline test seed strings and `S...` patterns never appear in `stdout` or `stderr` JSON payloads.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` passes completely offline.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `apps/cli/test/cli-json-snapshots.test.ts`

**Must NOT touch:**
- `apps/cli/src/cli.ts`, `apps/cli/src/parser.ts`, `apps/cli/src/seed-helpers.ts`, `apps/cli/test/cli.test.ts`, `packages/core/**`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run apps/cli/test/cli-json-snapshots.test.ts
npm run check
```

## Out of scope
- Changing `reseed apply` or live `seed`/`verify` `--json` schemas (see blocked post-P2-3 issue `018`)
- Modifying CLI parser or exit code behavior

## Complexity: Trivial, with a one-line rationale
Single offline snapshot test suite locking existing `validate` and `plan` `--json` contracts (~1–2 hours).

## Suggested labels
`good first issue`, `complexity: trivial`, `area: cli`, `area: testing`
