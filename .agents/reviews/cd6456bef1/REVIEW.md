---
branch: HEAD
commit: cd6456bef11cee8078585eefa5162e2061821fe2
base: 0d17353188268d19e963b0241fa22fd57904a985
mode: fast
createdAt: 2026-12-28T00:25:35.918Z
isFinalized: true
groups: 88
rules: [no-casts, no-sleep-in-test, no-try-catch-in-effect-code]
reviewId: cd6456bef1
---

_1 error(s), 2 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- cd6456bef1-1 - ignored:pre-existing - no-sleep-in-test - packages/core/echo/echo-client/src/feed/feed.test.ts:1091
- cd6456bef1-2 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/feed/feed.test.ts:1451
- cd6456bef1-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/hypergraph.ts:272

## Issues

# WARN cd6456bef1-1 no-sleep-in-test `packages/core/echo/echo-client/src/feed/feed.test.ts:1091`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 1091-1114 (`expect(db.hasUnsavedChanges()).toBe(false);`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# ERROR cd6456bef1-2 no-casts `packages/core/echo/echo-client/src/feed/feed.test.ts:1451`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 1451-1474 (`let feedA!: Feed.Feed;`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN cd6456bef1-3 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/hypergraph.ts:272`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 272-295 (`resolveSchema: async (uri) => {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `0d17353188268d19e963b0241fa22fd57904a985`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 94 uncertain, 25 clean, 0 unanswered
- left for an agentic reviewer: 72 batch(es)

```text
requests: 101 (63 verdicts re-asked with context the model requested)
estimated input tokens: 1980103
billed input tokens: 1965786 (cost $0.0826)
measured chars per token: 3.02
```
