---
branch: claude/working-set-query-overlay
commit: 97d05c0f699fd2df75900c5472fe18a27ca8a62a
base: 1638c798514120d4c362dc3f36ea77b8ce0a8f88
mode: fast
createdAt: 2026-12-15T20:20:36.313Z
isFinalized: true
groups: 87
rules: [bounded-live-state, consistent-private-field-convention, deferred-callback-owns-its-context, no-casts, no-try-catch-in-effect-code, operations-resolve-database-from-service]
reviewId: 97d05c0f69
---

_2 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 97d05c0f69-1 - resolved - bounded-live-state - packages/core/echo/echo-client/src/core-db/entity-manager.ts:251
- 97d05c0f69-2 - ignored:pre-existing - deferred-callback-owns-its-context - packages/core/echo/echo-client/src/core-db/entity-manager.ts:347
- 97d05c0f69-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-client/src/core-db/entity-manager.ts:635
- 97d05c0f69-4 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/core-db/entity-manager.ts:1272
- 97d05c0f69-5 - ignored:pre-existing - consistent-private-field-convention - packages/core/echo/echo-client/src/core-db/entity-manager.ts:2377
- 97d05c0f69-6 - ignored:pre-existing - operations-resolve-database-from-service - packages/core/echo/echo-client/src/proxy-db/database.ts:1204

## Issues

# ERROR 97d05c0f69-1 bounded-live-state `packages/core/echo/echo-client/src/core-db/entity-manager.ts:251`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.84. The likeliest place is lines 251-274 (`private _objectsForNextDbUpdate = new Set<string>();`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97d05c0f69-2 deferred-callback-owns-its-context `packages/core/echo/echo-client/src/core-db/entity-manager.ts:347`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.83. The likeliest place is lines 347-370 (`async open(ctx: Context): Promise<void> {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97d05c0f69-3 no-try-catch-in-effect-code `packages/core/echo/echo-client/src/core-db/entity-manager.ts:635`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 635-658 (`const handle = this._repoProxy.find<DatabaseDirectory>(documentId as Document...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 97d05c0f69-4 no-casts `packages/core/echo/echo-client/src/core-db/entity-manager.ts:1272`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 1272-1295 (`delete doc.links![objectId];`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97d05c0f69-5 consistent-private-field-convention `packages/core/echo/echo-client/src/core-db/entity-manager.ts:2377`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.86. The likeliest place is lines 2377-2400 (`this.#pendingPromotions.clear();`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 97d05c0f69-6 operations-resolve-database-from-service `packages/core/echo/echo-client/src/proxy-db/database.ts:1204`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 1204-1227 (`await migration.onMigration({ before, object, db: this });`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Dispositions

- 97d05c0f69-1: `#writtenObjects` grew for a database's whole life, and a browser database never reads it. It is now recorded only for a database with a working set, which lives for one invocation.
- 97d05c0f69-2 to 97d05c0f69-6: code this PR does not change (`EntityManager.open`, `placeIndexRow`, link removal, the class's field naming, schema migrations). The new field follows the `#` fields beside it.

### System One pass

- model: jev-latest
- base for context: `1638c798514120d4c362dc3f36ea77b8ce0a8f88`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 149 uncertain, 101 clean, 0 unanswered
- left for an agentic reviewer: 73 batch(es)

```text
requests: 257 (87 verdicts re-asked with context the model requested)
estimated input tokens: 4007056
billed input tokens: 4096590 (cost $0.1721)
measured chars per token: 2.93
```
