# 011: Add Cross-Platform / Windows Path Normalization Helper, Tests, and CLI Path Docs

## Goal / why it matters
`apps/cli` currently passes raw `--manifest`, `--checkpoint`, and `--write-checkpoint` strings straight to `node:fs/promises` (`readFile`, `dirname`, `join`) without rejecting trailing path separators, UNC/drive edge cases cleanly, or stripping accidental surrounding whitespace/quotes in Windows PowerShell/CMD invocations. Adding an isolated, pure path-validation helper (`apps/cli/src/paths.ts`, avoiding `io.ts` while P2-3 may update checkpoint promotion) plus cross-platform tests and documentation prepares CLI path handling safely for Windows contributors.

## Context (links to ADRs, docs, source files)
- Existing I/O implementation (read-only context, not touched here): [apps/cli/src/io.ts](../../apps/cli/src/io.ts)
- Argument parser (read-only context): [apps/cli/src/parser.ts](../../apps/cli/src/parser.ts)
- CLI usage guide: [docs/cli-usage.md](../cli-usage.md)
- Exit codes: [apps/cli/src/exit-codes.ts](../../apps/cli/src/exit-codes.ts)
- Offline CI workflow (currently Linux-only `ubuntu-latest` — no Windows job exists on `main`): [.github/workflows/ci.yml](../../.github/workflows/ci.yml)
- Behavior source: [Stellar Quickstart & Local Tooling Docs](https://developers.stellar.org/docs/tools/developer-tools/quickstart)

## Acceptance criteria (testable, checkbox list)
- [ ] `apps/cli/src/paths.ts` exports pure, cross-platform helpers (`normalizeCliFilePath`, `validateCheckpointFileTarget`, `isWindowsDriveOrUncPath`) handling POSIX `/` and Windows `\` separators, rejecting empty paths, NUL bytes, trailing directory separators (`foo/`, `C:\dir\`), and normalizing directory/temp sibling naming safely via `node:path`.
- [ ] `apps/cli/test/windows-paths.test.ts` tests POSIX paths, simulated Windows drive paths (`C:\reseed\manifest.json`), forward/back-slash mixed paths, UNC paths, and trailing-slash error cases using `CliOperationError` with numeric `CLI_EXIT_CODES.USAGE_ERROR` (`2`) / `CLI_EXIT_CODES.RPC_OR_IO_ERROR` (`4`) and explicit string `errorCode`s offline.
- [ ] `.github/workflows/ci.yml` adds a `windows-latest` job (or OS matrix `[ubuntu-latest, windows-latest]`) executing offline `npm run check`, verifying `apps/cli/test/windows-paths.test.ts` and the workspace check suite pass on a native Windows runner.
- [ ] `docs/cli-usage.md` adds a short cross-platform / Windows path quoting and checkpoint path note cleanly (without changing unrelated Phase 1 sections owned by `016`).
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.
- [ ] `npm run check` and `npm run build` pass cleanly on POSIX and Windows CI without touching `io.ts` or `cli.ts`.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `apps/cli/src/paths.ts`
- `apps/cli/test/windows-paths.test.ts`
- `docs/cli-usage.md`
- `.github/workflows/ci.yml`

**Must NOT touch:**
- `apps/cli/src/io.ts`, `apps/cli/src/cli.ts`, `apps/cli/src/parser.ts`, `apps/cli/src/seed-helpers.ts`, `packages/core/**`, `.github/workflows/e2e-quickstart.yml`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run apps/cli/test/windows-paths.test.ts
npm run check
npm run build
```

## Out of scope
- Modifying `apps/cli/src/io.ts` or `apps/cli/src/cli.ts` while P2-3 (`reseed apply`) is in progress
- Changing Quickstart Docker mount commands on Windows hosts

## Complexity: Medium, with a one-line rationale
Introduces a new pure path module, comprehensive cross-platform unit tests, and CLI documentation across 3 files (~0.5 day).

## Suggested labels
`documentation`, `complexity: medium`, `area: cli`, `area: testing`, `area: ci`, `area: windows`
