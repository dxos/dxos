---
branch: dm/wonderful-ptolemy-w2ridq
commit: 43d8f1cd0c6c122356438841e9726e9915143471
base: 5d75f5accea0816a852f841086c4e6703e4f78cf
mode: fast
createdAt: 2026-12-11T17:09:46.666Z
isFinalized: true
groups: 248
rules: [apis-in-structured-blocks, atom-lifetime-bound-to-owner, bounded-live-state, code-not-in-strings, declare-optional-services-with-noop-layers, deferred-concern-is-a-decision, deprecated-tag-must-be-accurate, dont-leak-internal-api-through-public-surface, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, error-messages-carry-context, flat-layer-composition, import-as-namespace-is-all-or-nothing, mutate-echo-arrays-with-splice, no-casts, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code, options-object-with-defaults, per-test-mutable-fixtures, schema-declare-and-brand, test-real-scenario-not-narrower-proxy, use-context-scoped-cancellation]
reviewId: 43d8f1cd
---

_7 error(s), 40 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 43d8f1cd-1 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183
- 43d8f1cd-2 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:214
- 43d8f1cd-3 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1794
- 43d8f1cd-4 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:237
- 43d8f1cd-5 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:237
- 43d8f1cd-6 - ignored:pre-existing - error-messages-carry-context - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:792
- 43d8f1cd-7 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/agent-runtime/src/agent-service/index.ts:1
- 43d8f1cd-8 - ignored:pre-existing - dont-leak-internal-api-through-public-surface - packages/core/compute/agent-runtime/src/agent-service/index.ts:13
- 43d8f1cd-9 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196
- 43d8f1cd-10 - ignored:pre-existing - bounded-live-state - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:455
- 43d8f1cd-11 - ignored:false-positive - schema-declare-and-brand - packages/core/compute/compute-runtime/src/in-memory-process.ts:9
- 43d8f1cd-12 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute-runtime/src/OperationProcess.ts:162
- 43d8f1cd-13 - ignored:pre-existing - effect-requirement-type-not-erased - packages/core/compute/compute-runtime/src/ProcessManager.ts:89
- 43d8f1cd-14 - ignored:pre-existing - bounded-live-state - packages/core/compute/compute-runtime/src/ProcessManager.ts:992
- 43d8f1cd-15 - ignored:pre-existing - no-casts - packages/core/compute/compute-runtime/src/ProcessManager.ts:1184
- 43d8f1cd-16 - ignored:pre-existing - mutate-echo-arrays-with-splice - packages/core/compute/compute/src/Agent.ts:222
- 43d8f1cd-17 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Agent.ts:333
- 43d8f1cd-18 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/compute/src/Operation.ts:161
- 43d8f1cd-19 - ignored:pre-existing - no-casts - packages/core/compute/compute/src/Operation.ts:222
- 43d8f1cd-20 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/compute/src/Operation.ts:951
- 43d8f1cd-21 - ignored:pre-existing - flat-layer-composition - packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46
- 43d8f1cd-22 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46
- 43d8f1cd-23 - ignored:intentional - code-not-in-strings - packages/core/compute/edge-compute/src/plugin-loader/PluginLoader.ts:217
- 43d8f1cd-24 - ignored:pre-existing - deprecated-tag-must-be-accurate - packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:20
- 43d8f1cd-25 - ignored:pre-existing - options-object-with-defaults - packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:42
- 43d8f1cd-26 - ignored:pre-existing - no-casts - packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:93
- 43d8f1cd-27 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:93
- 43d8f1cd-28 - ignored:pre-existing - no-casts - packages/core/compute/functions-runtime-cloudflare/src/wrap-handler-for-cloudflare.ts:77
- 43d8f1cd-29 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/functions-runtime-cloudflare/src/wrap-handler-for-cloudflare.ts:89
- 43d8f1cd-30 - ignored:pre-existing - code-not-in-strings - packages/core/compute/plugin-builder/src/load-bundle.ts:53
- 43d8f1cd-31 - ignored:pre-existing - bounded-live-state - packages/core/compute/plugin-builder/src/load-bundle.ts:107
- 43d8f1cd-32 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-builder/src/load-bundle.ts:325
- 43d8f1cd-33 - ignored:false-positive - atom-lifetime-bound-to-owner - packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:49
- 43d8f1cd-34 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/plugin-host-cloudflare/src/HostServices.ts:487
- 43d8f1cd-35 - ignored:false-positive - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/InvocationRegistry.ts:61
- 43d8f1cd-36 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/PluginCatalog.ts:75
- 43d8f1cd-37 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:242
- 43d8f1cd-38 - resolved - flat-layer-composition - packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:846
- 43d8f1cd-39 - ignored:false-positive - flat-layer-composition - packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:137
- 43d8f1cd-40 - ignored:pre-existing - use-context-scoped-cancellation - packages/core/compute/plugin-host-cloudflare/src/RequestContext.ts:135
- 43d8f1cd-41 - ignored:intentional - declare-optional-services-with-noop-layers - packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:22
- 43d8f1cd-42 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-discord/src/DiscordSource.ts:1
- 43d8f1cd-43 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-discord/src/services/discord.test.ts:69
- 43d8f1cd-44 - ignored:intentional - declare-optional-services-with-noop-layers - packages/plugins/plugin-discord/src/services/discord.ts:121
- 43d8f1cd-45 - ignored:pre-existing - apis-in-structured-blocks - packages/sdk/app-framework/docs/EDGE-PLUGINS.mdl:229
- 43d8f1cd-46 - ignored:pre-existing - deferred-concern-is-a-decision - packages/sdk/app-framework/docs/EDGE-PLUGINS.mdl:1119
- 43d8f1cd-47 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/sdk/app-framework/src/common/capabilities.ts:383

## Issues

# WARN 43d8f1cd-1 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 183-199 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-2 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:214`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.84. The likeliest place is lines 214-234 (`const StubDelegationStrategy: DelegationStrategy = {`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-3 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:1794`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 1794-1817 (`const defaulted = new Set<string>();`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-4 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:237`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.94. The likeliest place is lines 237-260 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-5 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:237`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 237-260 (`const ambient = yield* Effect.serviceOption(Database.Service);`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-6 error-messages-carry-context `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:792`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 792-809 (`currentThread: Effect.die(new Error('Agent.currentThread is not implemented.')),`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-7 import-as-namespace-is-all-or-nothing `packages/core/compute/agent-runtime/src/agent-service/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-12 (`export * as AgentService from './AgentService.ts';`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-8 dont-leak-internal-api-through-public-surface `packages/core/compute/agent-runtime/src/agent-service/index.ts:13`

System One judges this a likely violation of `dont-leak-internal-api-through-public-surface` (Keep implementation details out of a package's public entry point), p=0.81. The likeliest place is lines 13-24 (`type SessionProcessOptions,`, location confidence 0.68). Judged with added `importers, imports, public-api` context after a first pass of 0.74. This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-9 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.84. The likeliest place is lines 196-214 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43d8f1cd-10 bounded-live-state `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:455`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.81. The likeliest place is lines 455-478 (`const handle = yield* Process.spawn(`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-11 schema-declare-and-brand `packages/core/compute/compute-runtime/src/in-memory-process.ts:9`

System One judges this a likely violation of `schema-declare-and-brand` (Use Schema.declare and Brand instead of hand-rolling the equivalent machinery), p=0.88. The likeliest place is lines 9-14 (`type InMemory = { readonly [InMemoryTypeId]: true };`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-12 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute-runtime/src/OperationProcess.ts:162`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 162-173 (`export const admitOperation = (op: Operation.Definition.Any, input: unknown):...`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-13 effect-requirement-type-not-erased `packages/core/compute/compute-runtime/src/ProcessManager.ts:89`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.80. The likeliest place is lines 89-105 (`const makeLoopbackRpcClient = (`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43d8f1cd-14 bounded-live-state `packages/core/compute/compute-runtime/src/ProcessManager.ts:992`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.80. The likeliest place is lines 992-1015 (`onFinished,`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43d8f1cd-15 no-casts `packages/core/compute/compute-runtime/src/ProcessManager.ts:1184`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.96. The likeliest place is lines 1184-1207 (`const defRaw = definition as unknown as { input: Schema.Codec<any, any, never...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-16 mutate-echo-arrays-with-splice `packages/core/compute/compute/src/Agent.ts:222`

System One judges this a likely violation of `mutate-echo-arrays-with-splice` (Remove or reorder entries of an ECHO array with splice, never by reassigning the array), p=0.91. The likeliest place is lines 222-244 (`}`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-17 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Agent.ts:333`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 333-349 (`export const loadTasks = (session: Session): Effect.Effect<Task.Task[], never...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-18 no-mixed-promise-effect-lifecycle `packages/core/compute/compute/src/Operation.ts:161`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.92. The likeliest place is lines 161-187 (`export interface LazyHandler<Def extends Definition.Any = Definition.Any> {`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43d8f1cd-19 no-casts `packages/core/compute/compute/src/Operation.ts:222`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.97. The likeliest place is lines 222-267 (`export const make = <const P extends Types.NoExcessProperties<Props<any, any>...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-20 no-try-catch-in-effect-code `packages/core/compute/compute/src/Operation.ts:951`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 951-990 (`export const serialize = (operation: Definition.Any, options?: Obj.MakeOption...`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-21 flat-layer-composition `packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 46-57 (`const serve = (body: string, contentType: string | null) =>`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-22 effect-fn-not-hand-wrapped-gen `packages/core/compute/edge-compute/src/HostProcessManager.test.ts:46`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 46-57 (`const serve = (body: string, contentType: string | null) =>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-23 code-not-in-strings `packages/core/compute/edge-compute/src/plugin-loader/PluginLoader.ts:217`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.96. The likeliest place is lines 217-228 (`export const workerCode = async (files: Files): Promise<WorkerCode> => {`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-24 deprecated-tag-must-be-accurate `packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:20`

System One judges this a likely violation of `deprecated-tag-must-be-accurate` (`@deprecated` needs a named replacement; a transitional API needs the tag), p=0.88. The likeliest place is lines 20-29 (`type Services = {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-25 options-object-with-defaults `packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:42`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.80. The likeliest place is lines 42-53 (`this._serviceContainer = new ServiceContainer(`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43d8f1cd-26 no-casts `packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:93`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 93-102 (`export const createClientFromEnv = async (env: any): Promise<FunctionsClient>...`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-27 no-mixed-promise-effect-lifecycle `packages/core/compute/functions-runtime-cloudflare/src/functions-client.ts:93`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.81. The likeliest place is lines 93-102 (`export const createClientFromEnv = async (env: any): Promise<FunctionsClient>...`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43d8f1cd-28 no-casts `packages/core/compute/functions-runtime-cloudflare/src/wrap-handler-for-cloudflare.ts:77`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 77-88 (`const decodeRequest = async (request: Request) => {`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-29 no-try-catch-in-effect-code `packages/core/compute/functions-runtime-cloudflare/src/wrap-handler-for-cloudflare.ts:89`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.90. The likeliest place is lines 89-97 (`try {`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-30 code-not-in-strings `packages/core/compute/plugin-builder/src/load-bundle.ts:53`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.98. The likeliest place is lines 53-64 (`const IMPORT_MAIN = ``, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 43d8f1cd-31 bounded-live-state `packages/core/compute/plugin-builder/src/load-bundle.ts:107`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.82. The likeliest place is lines 107-118 (`export class QueueService extends WorkerEntrypoint {`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-32 no-try-catch-in-effect-code `packages/core/compute/plugin-builder/src/load-bundle.ts:325`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 325-336 (`const serveTypeRegistry = async (registry: PluginProtocol.TypeRegistry, reque...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-33 atom-lifetime-bound-to-owner `packages/core/compute/plugin-host-cloudflare/src/AgentSession.ts:49`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.81. The likeliest place is lines 49-60 (`export const make = ({`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-34 declare-optional-services-with-noop-layers `packages/core/compute/plugin-host-cloudflare/src/HostServices.ts:487`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.85. The likeliest place is lines 487-498 (`([database, environment]) =>`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-35 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/InvocationRegistry.ts:61`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 61-72 (`const operationRecord = (handler: Operation.WithHandler<Operation.Definition....`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-36 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/PluginCatalog.ts:75`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 75-86 (`const serializeOperations = (`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-37 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/PluginHost.ts:242`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 242-253 (`try {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-38 flat-layer-composition `packages/core/compute/plugin-host-cloudflare/src/PluginHost.workerd.test.ts:846`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 846-876 (`const serveEcho = (request: Request): Promise<Response> =>`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-39 flat-layer-composition `packages/core/compute/plugin-host-cloudflare/src/PluginProcess.ts:137`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 137-148 (`}),`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-40 use-context-scoped-cancellation `packages/core/compute/plugin-host-cloudflare/src/RequestContext.ts:135`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.81. The likeliest place is lines 135-146 (`});`, location confidence 0.77). Judged with added `diff, importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-41 declare-optional-services-with-noop-layers `packages/core/compute/plugin-host-cloudflare/src/services/agent.ts:22`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.96. The likeliest place is lines 22-33 (`export const agent = Service.provide(Agent.Service, {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-42 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-discord/src/DiscordSource.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.88. The likeliest place is lines 1-11 (`export { DiscordEndpoint as Endpoint, type Endpoint as EndpointConfig } from ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-43 flat-layer-composition `packages/plugins/plugin-discord/src/services/discord.test.ts:69`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 69-83 (`const trackingCredentials = (apiKey: string) => {`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-44 declare-optional-services-with-noop-layers `packages/plugins/plugin-discord/src/services/discord.ts:121`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.86. The likeliest place is lines 121-132 (`const makeRestLayer = (token: string, tokenKind: TokenKind): Layer.Layer<Disc...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-45 apis-in-structured-blocks `packages/sdk/app-framework/docs/EDGE-PLUGINS.mdl:229`

System One judges this a likely violation of `apis-in-structured-blocks` (Specify an API in the language's own blocks, not in prose or tables), p=0.91. The likeliest place is lines 229-252 (`What operation-service gives a handler, and where a bundle's handler gets it....`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-46 deferred-concern-is-a-decision `packages/sdk/app-framework/docs/EDGE-PLUGINS.mdl:1119`

System One judges this a likely violation of `deferred-concern-is-a-decision` (Record a deferred concern as a decision, not as silence), p=0.90. The likeliest place is lines 1119-1130 (`- **Isolate reuse.** compute-service gives every function invocation a random...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 43d8f1cd-47 effect-fn-not-hand-wrapped-gen `packages/sdk/app-framework/src/common/capabilities.ts:383`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.90. The likeliest place is lines 383-394 (`export const getAtomValue = <T>(`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5d75f5accea0816a852f841086c4e6703e4f78cf`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 47 violations written to fragments, 431 uncertain, 1487 clean, 0 unanswered
- left for an agentic reviewer: 123 batch(es)

```text
requests: 904 (239 verdicts re-asked with context the model requested)
estimated input tokens: 10724472
billed input tokens: 10000303 (cost $0.4200)
measured chars per token: 3.22
```
