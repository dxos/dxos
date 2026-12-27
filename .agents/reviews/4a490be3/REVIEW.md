---
branch: dm/brave-meitner-ijkw1a
commit: 4a490be3b0d8b99eff777998b40107cc0f301e63
base: 04121a920da8f905a9ac8e17adf037bff827582f
mode: fast
createdAt: 2026-12-07T12:15:46.514Z
isFinalized: true
groups: 94
rules: [deferred-callback-owns-its-context, deprecated-tag-must-be-accurate, no-casts, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code, store-events-not-projections]
reviewId: 4a490be3
---

_1 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 4a490be3-1 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/echo/echo-client/src/testing/echo-test-builder.ts:269
- 4a490be3-2 - ignored:pre-existing - deferred-callback-owns-its-context - packages/core/echo/echo-host/src/db-host/echo-host.ts:1558
- 4a490be3-3 - ignored:pre-existing - store-events-not-projections - packages/core/echo/echo-host/src/db-host/query-service.ts:123
- 4a490be3-4 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/echo/echo-host/src/db-host/query-service.ts:176
- 4a490be3-5 - ignored:pre-existing - deprecated-tag-must-be-accurate - packages/core/echo/echo-host/src/db-host/query-service.ts:284
- 4a490be3-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/echo/echo-host/src/db-host/query-service.ts:584
- 4a490be3-7 - ignored:pre-existing - no-casts - packages/stories/stories-assistant/vite.config.ts:44

## Issues

# WARN 4a490be3-1 no-mixed-promise-effect-lifecycle `packages/core/echo/echo-client/src/testing/echo-test-builder.ts:269`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.84. The likeliest place is lines 269-280 (`async reload(): Promise<void> {`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a490be3-2 deferred-callback-owns-its-context `packages/core/echo/echo-host/src/db-host/echo-host.ts:1558`

System One judges this a likely violation of `deferred-callback-owns-its-context` (A deferred callback gets its own Effect context, never inherits the caller's), p=0.83. The likeliest place is lines 1558-1581 (`#scheduleReclaim(spaceId: SpaceId, departed: DocumentId[], retiredRoot?: Docu...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a490be3-3 store-events-not-projections `packages/core/echo/echo-host/src/db-host/query-service.ts:123`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.86. The likeliest place is lines 123-134 (`type ActiveQuery = {`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a490be3-4 no-mixed-promise-effect-lifecycle `packages/core/echo/echo-host/src/db-host/query-service.ts:176`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.86. The likeliest place is lines 176-187 (`export class QueryServiceImpl extends Resource implements QueryService.Handle...`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a490be3-5 deprecated-tag-must-be-accurate `packages/core/echo/echo-host/src/db-host/query-service.ts:284`

System One judges this a likely violation of `deprecated-tag-must-be-accurate` (`@deprecated` needs a named replacement; a transitional API needs the tag), p=0.81. The likeliest place is lines 284-295 (`['QueryService.setConfig'](_request: QueryService.IndexConfig): Effect.Effect...`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 4a490be3-6 no-try-catch-in-effect-code `packages/core/echo/echo-host/src/db-host/query-service.ts:584`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 584-595 (`query.sendUnchanged(finishedAt - begin);`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 4a490be3-7 no-casts `packages/stories/stories-assistant/vite.config.ts:44`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 44-56 (`const attach = (target: { plugins?: unknown[] }) => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `04121a920da8f905a9ac8e17adf037bff827582f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 223 uncertain, 197 clean, 0 unanswered
- left for an agentic reviewer: 78 batch(es)

```text
requests: 290 (121 verdicts re-asked with context the model requested)
estimated input tokens: 3585162
billed input tokens: 3585512 (cost $0.1506)
measured chars per token: 3.00
```
