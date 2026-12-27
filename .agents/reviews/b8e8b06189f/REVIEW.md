---
branch: worktree-trace-panel-process-list
commit: b8e8b06189f904c92ad31d5501811b4e6d049d2d
base: 867911429373c8c64c19e13b83f91cd79f029b70
mode: fast
createdAt: 2026-12-25T16:27:03.979Z
isFinalized: true
groups: 194
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, consistent-private-field-convention, effect-fn-not-hand-wrapped-gen, extract-non-rendering-logic-from-component, flat-layer-composition, no-casts, no-module-level-object-caches, no-pointless-indirection, no-sleep-in-test, per-test-mutable-fixtures, store-events-not-projections, structured-logging-not-console]
reviewId: b8e8b06189f
---

_3 error(s), 13 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b8e8b06189f-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:251
- b8e8b06189f-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:295
- b8e8b06189f-3 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1909
- b8e8b06189f-4 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:2149
- b8e8b06189f-5 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:475
- b8e8b06189f-6 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1115
- b8e8b06189f-7 - ignored:pre-existing - store-events-not-projections - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1283
- b8e8b06189f-8 - ignored:pre-existing - consistent-private-field-convention - packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1355
- b8e8b06189f-9 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Process.ts:727
- b8e8b06189f-10 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:909
- b8e8b06189f-11 - ignored:pre-existing - no-casts - packages/sdk/app-toolkit/src/app-graph/AppNode.ts:201
- b8e8b06189f-12 - ignored:pre-existing - no-module-level-object-caches - packages/sdk/app-toolkit/src/app-graph/AppNode.ts:668
- b8e8b06189f-13 - ignored:intentional - no-pointless-indirection - packages/stories/stories-assistant/src/modules/ProcessesModule.tsx:53
- b8e8b06189f-14 - ignored:pre-existing - no-casts - packages/ui/react-ui-trace/src/components/TracePanel/TracePanel.stories.tsx:23
- b8e8b06189f-15 - ignored:pre-existing - structured-logging-not-console - packages/ui/react-ui-trace/src/components/TracePanel/TracePanel.stories.tsx:71
- b8e8b06189f-16 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-trace/src/components/TracePanel/TracePanel.stories.tsx:132

## Issues

# WARN b8e8b06189f-1 flat-layer-composition `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:251`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 251-274 (`Layer.provideMerge(`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 295-309 (`const registerOperation = (operation: Operation.Definition.Any) =>`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-3 per-test-mutable-fixtures `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:1909`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.90. The likeliest place is lines 1909-1932 (`const traced: Trace.Message[] = [];`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-4 no-sleep-in-test `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.test.ts:2149`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.91. The likeliest place is lines 2149-2172 (`yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 200)));`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-5 atom-lifetime-bound-to-owner `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:475`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 475-498 (`private _runtimeState = new Map<string, RuntimeTriggerState>();`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b8e8b06189f-6 no-casts `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1115`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 1115-1138 (`delete (processedVersions as Record<string, string>)[object.id];`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-7 store-events-not-projections `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1283`

System One judges this a likely violation of `store-events-not-projections` (Store what happened, and compute what follows from it when it is read), p=0.83. The likeliest place is lines 1283-1306 (`const period = cronPeriod(cron, now);`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-8 consistent-private-field-convention `packages/core/compute/compute-runtime/src/triggers/trigger-dispatcher.ts:1355`

System One judges this a likely violation of `consistent-private-field-convention` (Use one privacy convention per class), p=0.82. The likeliest place is lines 1355-1378 (`if (this.#triggerQuery) {`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-9 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Process.ts:727`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 727-741 (`yield* handle.submitInput(input);`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-10 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:909`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.88. The likeliest place is lines 909-933 (````mdl`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b8e8b06189f-11 no-casts `packages/sdk/app-toolkit/src/app-graph/AppNode.ts:201`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 201-224 (`const type = Obj.getType(object) ?? registered;`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-12 no-module-level-object-caches `packages/sdk/app-toolkit/src/app-graph/AppNode.ts:668`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.92. The likeliest place is lines 668-688 (`export type EditCommands = {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-13 no-pointless-indirection `packages/stories/stories-assistant/src/modules/ProcessesModule.tsx:53`

System One judges this a likely violation of `no-pointless-indirection` (Don't wrap, name, or generalize a value that doesn't need it), p=0.84. The likeliest place is lines 53-64 (`export const ProcessesModule = () => {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b8e8b06189f-14 no-casts `packages/ui/react-ui-trace/src/components/TracePanel/TracePanel.stories.tsx:23`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 23-27 (`const messages = (subAgentDelegationFixture as unknown as Trace.Message[])`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-15 structured-logging-not-console `packages/ui/react-ui-trace/src/components/TracePanel/TracePanel.stories.tsx:71`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.80. The likeliest place is lines 71-82 (`environments={environments}`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN b8e8b06189f-16 extract-non-rendering-logic-from-component `packages/ui/react-ui-trace/src/components/TracePanel/TracePanel.stories.tsx:132`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.85. The likeliest place is lines 132-143 (`const RunAgainChainStory = () => {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `867911429373c8c64c19e13b83f91cd79f029b70`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 16 violations written to fragments, 310 uncertain, 681 clean, 0 unanswered
- left for an agentic reviewer: 121 batch(es)

```text
requests: 521 (174 verdicts re-asked with context the model requested)
estimated input tokens: 6196665
billed input tokens: 5894949 (cost $0.2476)
measured chars per token: 3.15
```
