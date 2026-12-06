---
branch: dm/brave-meitner-ijkw1a
commit: 6394309e9933c66458540735f5aa2432c09f1f44
base: 04121a920da8f905a9ac8e17adf037bff827582f
mode: fast
createdAt: 2026-12-06T13:59:31.392Z
isFinalized: true
groups: 94
rules: [deferred-callback-owns-its-context, deprecated-tag-must-be-accurate, event-handler-naming-convention, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code, store-events-not-projections]
reviewId: 6394309e
---

_0 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 6394309e-1 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/echo/echo-client/src/testing/echo-test-builder.ts:269
- 6394309e-2 - ignored:pre-existing - deferred-callback-owns-its-context - packages/core/echo/echo-host/src/db-host/echo-host.ts:1558
- 6394309e-3 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/echo/echo-host/src/db-host/query-service.ts:46
- 6394309e-4 - ignored:pre-existing - deprecated-tag-must-be-accurate - packages/core/echo/echo-host/src/db-host/query-service.ts:284
- 6394309e-5 - ignored:pre-existing - event-handler-naming-convention - packages/core/echo/echo-host/src/db-host/query-service.ts:416
- 6394309e-6 - ignored:pre-existing - store-events-not-projections - packages/core/echo/echo-host/src/db-host/query-service.ts:572
- 6394309e-7 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/db-host/query-service.ts:584

## Issues

# WARN 6394309e-1 no-mixed-promise-effect-lifecycle `packages/core/echo/echo-client/src/testing/echo-test-builder.ts:269`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.86. The likeliest place is lines 269-280 (`async reload(): Promise<void> {`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6394309e-2 deferred-callback-owns-its-context `packages/core/echo/echo-host/src/db-host/echo-host.ts:1558`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.84. The likeliest place is lines 1558-1581 (`#scheduleReclaim(spaceId: SpaceId, departed: DocumentId[], retiredRoot?: Docu...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6394309e-3 no-mixed-promise-effect-lifecycle `packages/core/echo/echo-host/src/db-host/query-service.ts:46`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.86. The likeliest place is lines 46-57 (`updateIndexes: () => Promise<void>;`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6394309e-4 deprecated-tag-must-be-accurate `packages/core/echo/echo-host/src/db-host/query-service.ts:284`

System One judges this a likely violation of `deprecated-tag-must-be-accurate` (`@deprecated` needs a named replacement; a transitional API needs the tag), p=0.83. The likeliest place is lines 284-295 (`['QueryService.setConfig'](_request: QueryService.IndexConfig): Effect.Effect...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6394309e-5 event-handler-naming-convention `packages/core/echo/echo-host/src/db-host/query-service.ts:416`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.80. The likeliest place is lines 416-427 (`sendUnchanged: (executionTime) => {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6394309e-6 store-events-not-projections `packages/core/echo/echo-host/src/db-host/query-service.ts:572`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.86. The likeliest place is lines 572-583 (`query.cost = this.#debounce.cost?.(query.executor.query, finishedAt - begin) ...`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6394309e-7 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/db-host/query-service.ts:584`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 584-595 (`}`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `04121a920da8f905a9ac8e17adf037bff827582f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 205 uncertain, 172 clean, 0 unanswered
- left for an agentic reviewer: 77 batch(es)

```text
requests: 259 (116 verdicts re-asked with context the model requested)
estimated input tokens: 3441581
billed input tokens: 3453830 (cost $0.1451)
measured chars per token: 2.99
```
