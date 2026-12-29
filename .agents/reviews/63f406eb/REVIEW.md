---
branch: HEAD
commit: 63f406eb8bfa732b3630d47af23f172e745feb61
base: acb123f5f72da86002dd5e1ffaf3e9ba8e367495
mode: fast
createdAt: 2026-12-28T19:32:58.613Z
isFinalized: true
groups: 87
rules: [effect-fn-not-hand-wrapped-gen, flat-layer-composition, inline-obj-parent, no-casts, no-sleep-in-test, store-events-not-projections]
reviewId: 63f406eb
---

_1 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 63f406eb-1 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/assistant/src/types/AgentSetup.ts:41
- 63f406eb-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:549
- 63f406eb-3 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:549
- 63f406eb-4 - ignored:pre-existing - store-events-not-projections - packages/core/compute/compute-runtime/src/QueuedRemoteControl.ts:177
- 63f406eb-5 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/QueuedRemoteControl.ts:309
- 63f406eb-6 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/QueuedRemoteControl.ts:561
- 63f406eb-7 - ignored:pre-existing - flat-layer-composition - packages/stories/stories-assistant/src/testing/crm.ts:171
- 63f406eb-8 - ignored:pre-existing - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:530

## Issues

# WARN 63f406eb-1 effect-fn-not-hand-wrapped-gen `packages/core/compute/assistant/src/types/AgentSetup.ts:41`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 41-52 (`export const makeInitialized = (`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 63f406eb-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:549`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 549-556 (`const waitUntil = (predicate: Effect.Effect<boolean>): Effect.Effect<void> =>`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 63f406eb-3 no-sleep-in-test `packages/core/compute/compute-runtime/src/QueuedRemoteControl.e2e.test.ts:549`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.91. The likeliest place is lines 549-556 (`const waitUntil = (predicate: Effect.Effect<boolean>): Effect.Effect<void> =>`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 63f406eb-4 store-events-not-projections `packages/core/compute/compute-runtime/src/QueuedRemoteControl.ts:177`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.81. The likeliest place is lines 177-188 (`const retryAt = new Map<Process.ID, number>();`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 63f406eb-5 no-casts `packages/core/compute/compute-runtime/src/QueuedRemoteControl.ts:309`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.83. The likeliest place is lines 309-320 (`environment: command.payload.environment as Process.Environment,`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 63f406eb-6 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/QueuedRemoteControl.ts:561`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 561-572 (`status: ({ spaceId, pid }) =>`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 63f406eb-7 flat-layer-composition `packages/stories/stories-assistant/src/testing/crm.ts:171`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 171-182 (`export const seedCrmAgents = async ({ db, model }: { db: Database.Database; m...`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 63f406eb-8 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:530`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.84. The likeliest place is lines 530-541 (`if (agentOptions.project) {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `acb123f5f72da86002dd5e1ffaf3e9ba8e367495`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 8 violations written to fragments, 157 uncertain, 69 clean, 0 unanswered
- left for an agentic reviewer: 69 batch(es)

```text
requests: 147 (84 verdicts re-asked with context the model requested)
estimated input tokens: 1827085
billed input tokens: 1720053 (cost $0.0722)
measured chars per token: 3.19
```
