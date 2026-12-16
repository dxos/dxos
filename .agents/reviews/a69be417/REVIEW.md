---
branch: dm/gifted-edison-1phigx
commit: a69be417dd4f2b64b57ff56b18878940a5c05325
base: b5c262216e3ebdb910990d43f0b3e583f5285da5
mode: fast
createdAt: 2026-12-08T17:36:47.698Z
isFinalized: true
groups: 98
rules: [error-messages-carry-context, mutate-echo-arrays-with-splice, no-casts, no-mixed-promise-effect-lifecycle]
reviewId: a69be417
---

_2 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- a69be417-1 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/echo/echo-client/src/proxy-db/database.test.ts:471
- a69be417-2 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/proxy-db/database.test.ts:591
- a69be417-3 - ignored:pre-existing - no-casts - packages/core/echo/echo/src/internal/Ref/ref.ts:415
- a69be417-4 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/echo/echo/src/internal/Ref/ref.ts:646
- a69be417-5 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo/src/internal/Ref/ref.ts:736

## Issues

# WARN a69be417-1 mutate-echo-arrays-with-splice `packages/core/echo/echo-client/src/proxy-db/database.test.ts:471`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.87. The likeliest place is lines 471-494 (`root.subTasks = [`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a69be417-2 no-casts `packages/core/echo/echo-client/src/proxy-db/database.test.ts:591`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.85. The likeliest place is lines 591-614 (`expect((error as EchoError.GetReactiveError).context?.reason).toBe('no-databa...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a69be417-3 no-casts `packages/core/echo/echo/src/internal/Ref/ref.ts:415`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 415-433 (`export type JsonSchemaReferenceInfo = {`, location confidence 0.14). This is a single-shot classifier: confirm against the rule before acting.

# WARN a69be417-4 no-mixed-promise-effect-lifecycle `packages/core/echo/echo/src/internal/Ref/ref.ts:646`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.84. The likeliest place is lines 646-663 (`resolveType?(uri: URI.URI): Promise<unknown | undefined>;`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN a69be417-5 error-messages-carry-context `packages/core/echo/echo/src/internal/Ref/ref.ts:736`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.87. The likeliest place is lines 736-759 (`async load(options?: LoadOptions): Promise<T> {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `b5c262216e3ebdb910990d43f0b3e583f5285da5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 108 uncertain, 60 clean, 0 unanswered
- left for an agentic reviewer: 81 batch(es)

```text
requests: 89 (75 verdicts re-asked with context the model requested)
estimated input tokens: 1557654
billed input tokens: 1583247 (cost $0.0665)
measured chars per token: 2.95
```
