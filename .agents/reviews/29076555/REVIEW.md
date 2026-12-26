---
branch: dm/blissful-edison-1k43lr
commit: 29076555828b679315b59e018175608537cc7e90
base: 7e7aa440e6becf395ba4a815cd50770841e6f264
mode: fast
createdAt: 2026-12-26T16:49:10.168Z
isFinalized: true
groups: 99
rules: [attribute-every-decision, no-casts, no-sleep-in-test, prefer-branded-types-over-raw-primitives]
reviewId: 29076555
---

_1 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 29076555-1 - ignored:pre-existing - prefer-branded-types-over-raw-primitives - packages/core/compute/ai/src/Model.ts:398
- 29076555-2 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:957
- 29076555-3 - ignored:pre-existing - no-casts - packages/sdk/client-e2e/src/large-space-edit-replication.test.ts:47
- 29076555-4 - ignored:pre-existing - no-sleep-in-test - packages/sdk/client-e2e/src/large-space-edit-replication.test.ts:71

## Issues

# WARN 29076555-1 prefer-branded-types-over-raw-primitives `packages/core/compute/ai/src/Model.ts:398`

System One judges this a likely violation of `prefer-branded-types-over-raw-primitives` (Type a domain value with its existing branded type, not a raw string), p=0.81. The likeliest place is lines 398-401 (`export interface Registry {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 29076555-2 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:957`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.90. The likeliest place is lines 957-968 (`````, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 29076555-3 no-casts `packages/sdk/client-e2e/src/large-space-edit-replication.test.ts:47`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 47-58 (`const joined = await waitForSpace(bob, space.key, { ready: true, timeout: 60_...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 29076555-4 no-sleep-in-test `packages/sdk/client-e2e/src/large-space-edit-replication.test.ts:71`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.96. The likeliest place is lines 71-78 (`target.text = `${target.text}${char}`;`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7e7aa440e6becf395ba4a815cd50770841e6f264`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 4 violations written to fragments, 142 uncertain, 201 clean, 0 unanswered
- left for an agentic reviewer: 72 batch(es)

```text
requests: 186 (107 verdicts re-asked with context the model requested)
estimated input tokens: 1486175
billed input tokens: 1449436 (cost $0.0609)
measured chars per token: 3.08
```
