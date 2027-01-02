---
branch: HEAD
commit: 2127b588b03181e1ce76aa1d46ef04da42ad5ccf
base: 2f0357c9e497df076f91941f585e0f730f68c5de
mode: fast
createdAt: 2026-12-29T12:21:06.580Z
isFinalized: true
groups: 93
rules: [consistent-private-field-convention, deferred-callback-owns-its-context, no-casts, no-sleep-in-test, no-try-catch-in-effect-code, operations-resolve-database-from-service]
reviewId: 2127b588b03
---

_2 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 2127b588b03-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/core-db/entity-manager.ts:638
- 2127b588b03-2 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/core-db/entity-manager.ts:1495
- 2127b588b03-3 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-client/src/core-db/entity-manager.ts:2390
- 2127b588b03-4 - ignored:pre-existing - deferred-callback-owns-its-context - packages/core/echo/echo-client/src/core-db/entity-manager.ts:2894
- 2127b588b03-5 - ignored:pre-existing - no-sleep-in-test - packages/core/echo/echo-client/src/feed/feed.test.ts:1099
- 2127b588b03-6 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/feed/feed.test.ts:1243
- 2127b588b03-7 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/hypergraph.ts:302
- 2127b588b03-8 - ignored:pre-existing - operations-resolve-database-from-service - packages/core/echo/echo-client/src/proxy-db/database.ts:1136

## Issues

# WARN 2127b588b03-1 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/core-db/entity-manager.ts:638`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 638-661 (`try {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2127b588b03-2 no-casts `packages/core/echo/echo-client/src/core-db/entity-manager.ts:1495`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 1495-1518 (`...Object.values(doc.links ?? {}).map((link) => toDocumentId(link as Automerg...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2127b588b03-3 consistent-private-field-convention `packages/core/echo/echo-client/src/core-db/entity-manager.ts:2390`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.85. The likeliest place is lines 2390-2413 (`this.#pendingPromotions.clear();`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2127b588b03-4 deferred-callback-owns-its-context `packages/core/echo/echo-client/src/core-db/entity-manager.ts:2894`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.82. The likeliest place is lines 2894-2917 (`setTimeout(() => {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2127b588b03-5 no-sleep-in-test `packages/core/echo/echo-client/src/feed/feed.test.ts:1099`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 1099-1122 (`'FeedService.insertIntoFeed': (...args) =>`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 2127b588b03-6 no-casts `packages/core/echo/echo-client/src/feed/feed.test.ts:1243`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 1243-1266 (`const ref = container.objects![0];`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2127b588b03-7 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/hypergraph.ts:302`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 302-325 (`try {`, location confidence 0.85). Judged with added `package` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2127b588b03-8 operations-resolve-database-from-service `packages/core/echo/echo-client/src/proxy-db/database.ts:1136`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 1136-1159 (`if (Migration.isObjectMigration(migration)) {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `2f0357c9e497df076f91941f585e0f730f68c5de`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 221 uncertain, 62 clean, 0 unanswered
- left for an agentic reviewer: 84 batch(es)

```text
requests: 323 (137 verdicts re-asked with context the model requested)
estimated input tokens: 6235747
billed input tokens: 6343691 (cost $0.2664)
measured chars per token: 2.95
```
