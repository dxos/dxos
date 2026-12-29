---
branch: HEAD
commit: 21de1e4f6260601c0cf82f7a63e166bca926e163
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: fast
createdAt: 2026-12-27T23:27:29.244Z
isFinalized: true
groups: 77
rules: [effect-fn-not-hand-wrapped-gen, no-casts, options-object-with-defaults, prefer-branded-types-over-raw-primitives]
reviewId: 21de1e4f62
---

_1 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 21de1e4f62-1 - ignored:pre-existing - options-object-with-defaults - packages/core/echo/feed/src/feed-store.ts:1111
- 21de1e4f62-2 - ignored:pre-existing - no-casts - packages/core/echo/feed/src/feed-store.ts:1303
- 21de1e4f62-3 - ignored:pre-existing - prefer-branded-types-over-raw-primitives - packages/core/echo/feed/src/feed-store.ts:2241
- 21de1e4f62-4 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/echo/feed/src/feed-store.ts:2300
- 21de1e4f62-5 - ignored:false-positive - options-object-with-defaults - packages/core/echo/feed/src/select-all-branches.ts:16

## Issues

# WARN 21de1e4f62-1 options-object-with-defaults `packages/core/echo/feed/src/feed-store.ts:1111`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.82. The likeliest place is lines 1111-1134 (`#sealForInsert = (request: AppendRequest): Effect.Effect<SealedBlock[], Cyphe...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 21de1e4f62-2 no-casts `packages/core/echo/feed/src/feed-store.ts:1303`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 1303-1326 (`this.#forgetPositionHead(request.spaceId!, request.feedNamespace);`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 21de1e4f62-3 prefer-branded-types-over-raw-primitives `packages/core/echo/feed/src/feed-store.ts:2241`

System One judges this a likely violation of `prefer-branded-types-over-raw-primitives` (Type a domain value with its existing branded type, not a raw string), p=0.82. The likeliest place is lines 2241-2264 (`feedId: string;`, location confidence 0.49). Judged with added `importers, imports` context after a first pass of 0.66. This is a single-shot classifier: confirm against the rule before acting.

# WARN 21de1e4f62-4 effect-fn-not-hand-wrapped-gen `packages/core/echo/feed/src/feed-store.ts:2300`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 2300-2319 (`const inTransaction = <A, E, R>(`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 21de1e4f62-5 options-object-with-defaults `packages/core/echo/feed/src/select-all-branches.ts:16`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.84. The likeliest place is lines 16-27 (`export const selectAllBranches = (`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0d17353188268d19e963b0241fa22fd57904a985`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 76 uncertain, 62 clean, 0 unanswered
- left for an agentic reviewer: 61 batch(es)

```text
requests: 144 (52 verdicts re-asked with context the model requested)
estimated input tokens: 2091349
billed input tokens: 2070789 (cost $0.0870)
measured chars per token: 3.03
```
