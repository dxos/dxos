---
branch: HEAD
commit: 6558a15b57190557355e99a6f25bf399ab5bd6d0
base: eec3e540f67c1d911656529c5d13d3f6144a3f6c
mode: fast
createdAt: 2026-12-28T19:38:39.645Z
isFinalized: true
groups: 80
rules: [flat-layer-composition, no-casts, no-mixed-promise-effect-lifecycle, no-sleep-in-test, store-events-not-projections]
reviewId: 6558a15b
---

_2 error(s), 4 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 6558a15b-1 - ignored:pre-existing - flat-layer-composition - packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:25
- 6558a15b-2 - ignored:pre-existing - no-casts - packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:218
- 6558a15b-3 - ignored:intentional - no-sleep-in-test - packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:986
- 6558a15b-4 - ignored:pre-existing - no-casts - packages/sdk/client-services/src/internal/services/feed-syncer.ts:235
- 6558a15b-5 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/sdk/client-services/src/internal/services/feed-syncer.ts:595
- 6558a15b-6 - ignored:pre-existing - store-events-not-projections - packages/sdk/client-services/src/internal/services/feed-syncer.ts:643

## Issues

# WARN 6558a15b-1 flat-layer-composition `packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:25`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 25-57 (`import { EdgeStatusSchema } from '@dxos/protocols/buf/dxos/client/services_pb';`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6558a15b-2 no-casts `packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:218`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 218-241 (`sentMessages,`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6558a15b-3 no-sleep-in-test `packages/sdk/client-services/src/internal/services/feed-syncer.test.ts:986`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.96. The likeliest place is lines 986-1009 (`await sleep(300);`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 6558a15b-4 no-casts `packages/sdk/client-services/src/internal/services/feed-syncer.ts:235`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.91. The likeliest place is lines 235-258 (`});`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6558a15b-5 no-mixed-promise-effect-lifecycle `packages/sdk/client-services/src/internal/services/feed-syncer.ts:595`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.85. The likeliest place is lines 595-618 (`shouldPull = true,`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 6558a15b-6 store-events-not-projections `packages/sdk/client-services/src/internal/services/feed-syncer.ts:643`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.87. The likeliest place is lines 643-666 (`this.#pushFailureBackoffMs = DEFAULT_FAILURE_BACKOFF_MS;`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `eec3e540f67c1d911656529c5d13d3f6144a3f6c`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 81 uncertain, 29 clean, 0 unanswered
- left for an agentic reviewer: 62 batch(es)

```text
requests: 84 (50 verdicts re-asked with context the model requested)
estimated input tokens: 1609905
billed input tokens: 1633823 (cost $0.0686)
measured chars per token: 2.96
```
