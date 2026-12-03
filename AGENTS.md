# AGENTS.md

Repository governance and engineering rules for **Reseed**.

## Scope and Supported Networks

- **Supported networks:** `quickstart`, `testnet`, and `futurenet` only.
- **Mainnet refusal:** Refuse the mainnet passphrase in code, tests, and documentation.
- **RPC only:** Use Stellar RPC only. Do not introduce any Horizon dependency.
- **Non-goals:**
  - Custom smart contracts
  - Indexer
  - Dashboard
  - Contract upgrade history
  - Mainnet support

## Architecture and Stellar SDK Boundaries

- **SDK encapsulation:** Wrap `@stellar/stellar-sdk` behind `packages/stellar`.
- **Import restriction:** No `@stellar/stellar-sdk` imports are allowed outside `packages/stellar`.
- **XDR handling:** Decode base64 XDR using `@stellar/stellar-sdk` (inside `packages/stellar`).
- **No RPC JSON views:** Never depend on RPC JSON views.

## Security and Key Hygiene

- **Secrets:** Never log, print, or commit secrets.
- **Test keys:** Test-only keys must be clearly labeled as test-only.

## Verification and Documentation Discipline

- **Official documentation first:** Verify Stellar and Soroban behavior against official `developers.stellar.org` documentation before implementation.
- **No invented APIs:** Never invent APIs, flags, fields, or RPC behaviors. Leave explicit `TODO`s and ask if uncertain.
- **Comment citations:** Cite official `developers.stellar.org` documentation in comments when relevant.
- **Originality:** Do not copy code or text from other repositories.

## Engineering Workflow and Standards

- **Strict TypeScript:** Enforce strict TypeScript across the codebase.
- **Conventional Commits:** Follow Conventional Commits for all commit messages.
- **PR sizing:** Keep changes small with one concern per PR.
- **PR completeness:** Include tests and documentation updates in every PR.
