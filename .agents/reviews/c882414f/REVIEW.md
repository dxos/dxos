---
branch: dm/gifted-edison-1phigx
commit: c882414ff445994747820d67e8ccd896ab24a516
base: b5c262216e3ebdb910990d43f0b3e583f5285da5
mode: fast
createdAt: 2026-12-08T17:06:11.174Z
isFinalized: true
groups: 98
rules: [declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, mutate-echo-arrays-with-splice, no-casts, no-mixed-promise-effect-lifecycle]
reviewId: c882414f
---

_2 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- c882414f-1 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/echo/echo-client/src/proxy-db/database.test.ts:471
- c882414f-2 - ignored:pre-existing - no-casts - packages/core/echo/echo-client/src/proxy-db/database.test.ts:999
- c882414f-3 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/echo/echo/src/internal/Ref/ref.ts:280
- c882414f-4 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/echo/echo/src/internal/Ref/ref.ts:514
- c882414f-5 - ignored:pre-existing - error-messages-carry-context - packages/core/echo/echo/src/internal/Ref/ref.ts:735
- c882414f-6 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/echo/echo/src/internal/Ref/ref.ts:855
- c882414f-7 - ignored:pre-existing - no-casts - packages/core/echo/echo/src/internal/Ref/ref.ts:890

## Issues

# WARN c882414f-1 mutate-echo-arrays-with-splice `packages/core/echo/echo-client/src/proxy-db/database.test.ts:471`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.88. The likeliest place is lines 471-494 (`root.subTasks = [`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c882414f-2 no-casts `packages/core/echo/echo-client/src/proxy-db/database.test.ts:999`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.89. The likeliest place is lines 999-1022 (`const included = Obj.atomReactive(person.tasks!, { deleted: 'include' });`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN c882414f-3 no-mixed-promise-effect-lifecycle `packages/core/echo/echo/src/internal/Ref/ref.ts:280`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.81. The likeliest place is lines 280-303 (`load(options?: LoadOptions): Promise<T>;`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN c882414f-4 declare-optional-services-with-noop-layers `packages/core/echo/echo/src/internal/Ref/ref.ts:514`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.80. The likeliest place is lines 514-537 (`$id: JSON_SCHEMA_ECHO_REF_ID,`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN c882414f-5 error-messages-carry-context `packages/core/echo/echo/src/internal/Ref/ref.ts:735`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.87. The likeliest place is lines 735-758 (`async load(options?: LoadOptions): Promise<T> {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN c882414f-6 effect-fn-not-hand-wrapped-gen `packages/core/echo/echo/src/internal/Ref/ref.ts:855`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 855-875 (`}`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c882414f-7 no-casts `packages/core/echo/echo/src/internal/Ref/ref.ts:890`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 890-905 (`const refVariance: Ref<any>[typeof RefTypeId] = {`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `b5c262216e3ebdb910990d43f0b3e583f5285da5`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 101 uncertain, 65 clean, 0 unanswered
- left for an agentic reviewer: 78 batch(es)

```text
requests: 83 (69 verdicts re-asked with context the model requested)
estimated input tokens: 1427006
billed input tokens: 1449210 (cost $0.0609)
measured chars per token: 2.95
```
