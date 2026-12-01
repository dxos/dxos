---
branch: claude/discord-agent-optional
commit: d232d7793db83ba7c306a93dfeb51831336f9224
base: 8aeaf6535e13da3f730ef43bd1db1943e06195ed
mode: fast
createdAt: 2026-11-30T10:57:22.692Z
isFinalized: true
groups: 93
rules: [declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, mutate-echo-arrays-with-splice, reuse-shared-test-layer]
reviewId: d232d7793d
---

_0 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- d232d7793d-1 - ignored - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238
- d232d7793d-2 - ignored - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238
- d232d7793d-3 - ignored - error-messages-carry-context - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:793
- d232d7793d-4 - ignored - mutate-echo-arrays-with-splice - packages/core/compute/compute/src/Agent.ts:202
- d232d7793d-5 - ignored - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Agent.ts:313
- d232d7793d-6 - ignored - reuse-shared-test-layer - packages/plugins/plugin-discord/src/operations/agent/bot.test.ts:40
- d232d7793d-7 - ignored - flat-layer-composition - packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:119
- d232d7793d-8 - ignored - flat-layer-composition - packages/plugins/plugin-discord/src/operations/agent/reply.test.ts:44
- d232d7793d-9 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:1

## Issues

# WARN d232d7793d-1 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.94. The likeliest place is lines 238-261 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-2 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:238`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 238-261 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.32). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-3 error-messages-carry-context `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:793`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.86. The likeliest place is lines 793-810 (`currentThread: Effect.die(new Error('Agent.currentThread is not implemented.')),`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-4 mutate-echo-arrays-with-splice `packages/core/compute/compute/src/Agent.ts:202`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.91. The likeliest place is lines 202-224 (`}`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-5 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Agent.ts:313`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 313-329 (`export const loadTasks = (session: Session): Effect.Effect<Task.Task[], never...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-6 reuse-shared-test-layer `packages/plugins/plugin-discord/src/operations/agent/bot.test.ts:40`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.81. The likeliest place is lines 40-52 (`const fakeBot = (members: GuildMember[]) =>`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-7 flat-layer-composition `packages/plugins/plugin-discord/src/operations/agent/direct-message.test.ts:119`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.89. The likeliest place is lines 119-130 (`Effect.provide(Layer.mock(Agent.Service, { currentAgent: Effect.succeed(Optio...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-8 flat-layer-composition `packages/plugins/plugin-discord/src/operations/agent/reply.test.ts:44`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 44-57 (`const recordingBot = (posters: string[]) =>`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN d232d7793d-9 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-discord/src/types/DiscordAgentOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Dismissals

- d232d7793d-1, d232d7793d-2: lines 238-261 (`Effect.serviceOption(Database.Service)`) predate this PR; its only change to the file is `currentAgent` at line 672.
- d232d7793d-3: `serviceFromHandles` at line 793 predates this PR and is unchanged by it.
- d232d7793d-4, d232d7793d-5: `assignTasks` (line 202) and `loadTasks` (line 313) predate this PR; its only change to `Agent.ts` is the `currentAgent` doc comment at line 633.
- d232d7793d-6: `fakeBot` predates this PR (#13964, #14498), and plugin-discord has no shared `DiscordBotService` test layer to reuse.
- d232d7793d-7: the new test provides its services the way the file's other tests do, and each value closes over the test's own agent and call log, so none can be a module-level layer.
- d232d7793d-8: `recordingBot` is parameterized per test by the array it records into, which the rule exempts.
- d232d7793d-9: false positive: the file carries `// @import-as-namespace`, its name is `DiscordAgentOperation.ts`, `#types` exports it as `export * as DiscordAgentOperation`, and consumers import the namespace.

### System One pass

- model: jev-latest
- base for context: `8aeaf6535e13da3f730ef43bd1db1943e06195ed`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 263 uncertain, 224 clean, 0 unanswered
- left for an agentic reviewer: 77 batch(es)

```text
requests: 269 (171 verdicts re-asked with context the model requested)
estimated input tokens: 2443720
billed input tokens: 2282375 (cost $0.0959)
measured chars per token: 3.21
```
