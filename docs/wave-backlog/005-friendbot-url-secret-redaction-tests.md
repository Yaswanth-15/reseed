# 005: Expand Friendbot URL Validation & Secret Redaction Tests

## Goal / why it matters
`packages/stellar/test/friendbot.test.ts` covers standard URLs and redirect redaction, but leaves edge cases untested: IPv6 loopback HTTP endpoints (`http://[::1]:8000/friendbot`) on `quickstart`, credentialed or query-bearing `friendbotUrl` values returned dynamically by `rpcClient.getNetwork()`, and `S...` secret-seed rejection/redaction when passed directly to `client.fundAccount()`.

## Context (links to ADRs, docs, source files)
- Implementation: [packages/stellar/src/friendbot.ts](../../packages/stellar/src/friendbot.ts) (top-level `validateFriendbotUrl`, plus `FriendbotClient` methods `resolveEndpointUrl()` and `fundAccount()` via `createFriendbotClientWithTransport`)
- Existing tests: [packages/stellar/test/friendbot.test.ts](../../packages/stellar/test/friendbot.test.ts)
- Governance rules: [AGENTS.md](../../AGENTS.md)
- Behavior source: [Stellar Friendbot & Networks Documentation](https://developers.stellar.org/docs/learn/fundamentals/networks#friendbot)

## Acceptance criteria (testable, checkbox list)
- [ ] Tests confirm `validateFriendbotUrl("quickstart", "http://[::1]:8000/friendbot")` is accepted while non-loopback IPv6/IPv4 HTTP URLs are rejected with `InvalidInputError`.
- [ ] Tests confirm `rpcClient.getNetwork()` returning a URL with `user:pass@`, `?token=secret`, or `#frag` causes `client.resolveEndpointUrl()` / `client.fundAccount()` to sanitize/reject before any HTTP `fetch` call, with zero leaked credentials in the error message.
- [ ] Tests confirm calling `client.fundAccount()` (on an instance created with `createFriendbotClientWithTransport`) with an ephemeral test-only `S...` StrKey rejects with `InvalidInputError` and redacts the `S...` string from the error text.
- [ ] All tests run offline via injected `FriendbotTransportAdapter` and pass `npm run check`.
- [ ] The new tests must fail when the behavior under test is deliberately broken; the PR description shows the mutation used and the failing output.

## Files owned by this issue (and files it must NOT touch)
**Owned:**
- `packages/stellar/test/friendbot.test.ts`

**Must NOT touch:**
- `packages/stellar/src/friendbot.ts`, `packages/stellar/src/networks.ts`, `packages/core/**`, `apps/cli/**`

## Independent? (yes/no; if no, name the dependency issue)
yes

## How to test (exact commands; must pass offline unless marked Quickstart)
```bash
npx vitest run packages/stellar/test/friendbot.test.ts
npm run check
```

## Out of scope
- Changing Friendbot retry/backoff behavior or adding network requests in unit tests
- Modifying `friendbot.ts` unless a verified bug is uncovered during test authoring

## Complexity: Trivial, with a one-line rationale
Targeted unit-test gap closure inside `packages/stellar/test/friendbot.test.ts` with mocked transport (~1–2 hours).

## Suggested labels
`good first issue`, `complexity: trivial`, `area: stellar`, `area: security`, `area: testing`
