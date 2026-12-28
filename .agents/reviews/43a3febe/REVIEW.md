---
branch: HEAD
commit: 43a3febe91acbc79f3b259014107c93bf901aad1
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: fast
createdAt: 2026-12-28T01:28:35.793Z
isFinalized: true
groups: 91
rules: [dont-leak-internal-api-through-public-surface, inline-obj-parent, no-casts, no-sleep-in-test, no-try-catch-in-effect-code]
reviewId: 43a3febe
---

_1 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 43a3febe-1 - ignored:pre-existing - no-sleep-in-test - packages/core/echo/echo-client/src/feed/feed.test.ts:1113
- 43a3febe-2 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/feed/feed.test.ts:1233
- 43a3febe-3 - resolved - inline-obj-parent - packages/core/echo/echo-client/src/feed/feed.test.ts:1377
- 43a3febe-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/hypergraph.ts:272
- 43a3febe-5 - ignored:pre-existing - dont-leak-internal-api-through-public-surface - packages/core/echo/echo-client/src/hypergraph.ts:1051

## Issues

# WARN 43a3febe-1 no-sleep-in-test `packages/core/echo/echo-client/src/feed/feed.test.ts:1113`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.95. The likeliest place is lines 1113-1136 (`await new Promise((resolve) => setTimeout(resolve, 50));`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43a3febe-2 no-casts `packages/core/echo/echo-client/src/feed/feed.test.ts:1233`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 1233-1256 (`expect(items).toHaveLength(1);`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43a3febe-3 inline-obj-parent `packages/core/echo/echo-client/src/feed/feed.test.ts:1377`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.84. The likeliest place is lines 1377-1400 (`const { db, ref } = await readReference(async (db) => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43a3febe-4 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/hypergraph.ts:272`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 272-295 (`resolveSchema: async (uri) => {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43a3febe-5 dont-leak-internal-api-through-public-surface `packages/core/echo/echo-client/src/hypergraph.ts:1051`

System One judges this a likely violation of `dont-leak-internal-api-through-public-surface` (Keep implementation details out of a package's public entry point), p=0.80. The likeliest place is lines 1051-1074 (`export const recordObjectDiagnostic = (objectId: string, diagnostic: () => Ob...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0d17353188268d19e963b0241fa22fd57904a985`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 95 uncertain, 24 clean, 0 unanswered
- left for an agentic reviewer: 74 batch(es)

```text
requests: 101 (67 verdicts re-asked with context the model requested)
estimated input tokens: 2051787
billed input tokens: 2037261 (cost $0.0856)
measured chars per token: 3.02
```
