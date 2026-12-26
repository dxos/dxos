---
branch: worktree-composer-local-coding
commit: 7eeaaa4c6f25152edffe1c12ed1fb4146eb8e531
base: 30c72962af7856739f3c80e231101ba8fc6f8f03
mode: fast
createdAt: 2026-12-26T16:38:08.476Z
isFinalized: true
groups: 296
rules: [atom-lifetime-bound-to-owner, attribute-every-decision, barrel-imports-not-internal-paths, call-effect-api-not-promise-bridge, check-the-platform-first, code-not-in-strings, declare-optional-services-with-noop-layers, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, import-as-namespace-is-all-or-nothing, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-mixed-promise-effect-lifecycle, no-try-catch-in-effect-code, one-test-suite-per-module, per-test-mutable-fixtures, retries-via-schedule-with-evidence, setter-must-not-own-transaction, story-for-new-ui-component, test-real-scenario-not-narrower-proxy]
reviewId: 7eeaaa4c6f2
---

_1 error(s), 37 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 7eeaaa4c6f2-1 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-code-mode/src/producer.ts:124
- 7eeaaa4c6f2-2 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-code-mode/src/producer.ts:196
- 7eeaaa4c6f2-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:476
- 7eeaaa4c6f2-4 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183
- 7eeaaa4c6f2-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200
- 7eeaaa4c6f2-6 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:343
- 7eeaaa4c6f2-7 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:71
- 7eeaaa4c6f2-8 - ignored:pre-existing - declare-optional-services-with-noop-layers - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239
- 7eeaaa4c6f2-9 - ignored:pre-existing - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239
- 7eeaaa4c6f2-10 - ignored:intentional - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:63
- 7eeaaa4c6f2-11 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29
- 7eeaaa4c6f2-12 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:208
- 7eeaaa4c6f2-13 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:211
- 7eeaaa4c6f2-14 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/harness/Harness.ts:1334
- 7eeaaa4c6f2-15 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/assistant/src/session/AiSession.ts:49
- 7eeaaa4c6f2-16 - ignored:pre-existing - no-mixed-promise-effect-lifecycle - packages/core/compute/assistant/src/session/AiSession.ts:179
- 7eeaaa4c6f2-17 - ignored:pre-existing - flat-layer-composition - packages/core/compute/assistant/src/session/AiSession.ts:203
- 7eeaaa4c6f2-18 - ignored:false-positive - attribute-every-decision - packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297
- 7eeaaa4c6f2-19 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- 7eeaaa4c6f2-20 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/index.ts:13
- 7eeaaa4c6f2-21 - ignored:intentional - setter-must-not-own-transaction - packages/core/compute/compute/src/Workspace.ts:43
- 7eeaaa4c6f2-22 - resolved - effect-fn-not-hand-wrapped-gen - packages/core/compute/compute/src/Workspace.ts:112
- 7eeaaa4c6f2-23 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:981
- 7eeaaa4c6f2-24 - ignored:pre-existing - namespace-brand-key-prefixing - packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:147
- 7eeaaa4c6f2-25 - ignored:false-positive - barrel-imports-not-internal-paths - packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1
- 7eeaaa4c6f2-26 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22
- 7eeaaa4c6f2-27 - ignored:pre-existing - call-effect-api-not-promise-bridge - packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72
- 7eeaaa4c6f2-28 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31
- 7eeaaa4c6f2-29 - resolved - code-not-in-strings - packages/plugins/plugin-assistant/src/util/repository-extensions.ts:69
- 7eeaaa4c6f2-30 - resolved - no-try-catch-in-effect-code - packages/plugins/plugin-assistant/src/util/repository-extensions.ts:91
- 7eeaaa4c6f2-31 - ignored:pre-existing - check-the-platform-first - packages/plugins/plugin-claude/PLUGIN.mdl:216
- 7eeaaa4c6f2-32 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93
- 7eeaaa4c6f2-33 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:319
- 7eeaaa4c6f2-34 - ignored:pre-existing - retries-via-schedule-with-evidence - packages/plugins/plugin-claude/src/agents/CodeAgent.ts:384
- 7eeaaa4c6f2-35 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-claude/src/agents/Workspace.ts:71
- 7eeaaa4c6f2-36 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:38
- 7eeaaa4c6f2-37 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170
- 7eeaaa4c6f2-38 - ignored:pre-existing - no-try-catch-in-effect-code - packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:18

## Issues

# WARN 7eeaaa4c6f2-1 declare-optional-services-with-noop-layers `packages/core/compute/agent-code-mode/src/producer.ts:124`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.81. The likeliest place is lines 124-135 (`const dialect = options.dialect ?? sandbox.defaultDialect ?? EffectDialect;`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-2 flat-layer-composition `packages/core/compute/agent-code-mode/src/producer.ts:196`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 196-207 (`Effect.provide(runtime),`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-3 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:476`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.92. The likeliest place is lines 476-488 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-4 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:183`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 183-199 (`const TestLayer = ({ enableToolBackgrounding = false }: { enableToolBackgroun...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-5 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:200`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.92. The likeliest place is lines 200-213 (`interface DelegationHarness {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-6 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-runtime/src/agent-service/AgentService.test.ts:343`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 343-363 (`aiService: scriptedAiService(script),`, location confidence 0.35). Judged with added `imports, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-7 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:71`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 71-96 (`export const bindSession = (`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-8 declare-optional-services-with-noop-layers `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239`

System One judges this a likely violation of `declare-optional-services-with-noop-layers` (An optional service is a declared requirement plus a noop layer, never a callback), p=0.95. The likeliest place is lines 239-262 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-9 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/AgentService.ts:239`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 239-262 (`export const layer = (opts?: Options): Layer.Layer<Agent.Service, never, Proc...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-10 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/contributed-extensions.ts:63`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.93. The likeliest place is lines 63-74 (`} catch (error) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-11 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-runtime/src/agent-service/delegation.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 29-40 (`export const prepareSessionDelegation = (`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-12 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:208`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 208-219 (`Today the entries are split: prompts and alarms are on the feed (`SessionStor...`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-13 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:211`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 211-232 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-14 flat-layer-composition `packages/core/compute/assistant/src/harness/Harness.ts:1334`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 1334-1357 (`},`, location confidence 0.61). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# ERROR 7eeaaa4c6f2-15 errors-extend-base-error `packages/core/compute/assistant/src/session/AiSession.ts:49`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 49-53 (`export class McpServersUnavailable extends Schema.TaggedError<McpServersUnava...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-16 no-mixed-promise-effect-lifecycle `packages/core/compute/assistant/src/session/AiSession.ts:179`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.91. The likeliest place is lines 179-190 (`public async getHistory(): Promise<Message.Message[]> {`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-17 flat-layer-composition `packages/core/compute/assistant/src/session/AiSession.ts:203`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 203-214 (`return ToolExecutionServices.pipe(`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-18 attribute-every-decision `packages/core/compute/compute/docs/MACHINE-SERVICE.mdl:297`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 297-308 (`````, location confidence 0.17). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-19 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.83. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-20 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/index.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 13-24 (`export * as Credential from './Credential.ts';`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-21 setter-must-not-own-transaction `packages/core/compute/compute/src/Workspace.ts:43`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.85. The likeliest place is lines 43-54 (`export const set = (object: Obj.Unknown, workspaces: readonly Workspace[]): v...`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-22 effect-fn-not-hand-wrapped-gen `packages/core/compute/compute/src/Workspace.ts:112`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 112-123 (`export const resolve = (`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-23 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:981`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.90. The likeliest place is lines 981-984 (````mdl`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-24 namespace-brand-key-prefixing `packages/plugins/plugin-assistant/src/capabilities/react-surface.ts:147`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.83. The likeliest place is lines 147-158 (`AppSurface.companion(AppSurface.Article, Instructions.Instructions),`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-25 barrel-imports-not-internal-paths `packages/plugins/plugin-assistant/src/components/SessionProperties/SessionProperties.tsx:1`

System One judges this a likely violation of `barrel-imports-not-internal-paths` (Import from a directory's barrel, not a file inside it), p=0.81. The likeliest place is lines 1-15 (`import * as Schema from 'effect/Schema';`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-26 story-for-new-ui-component `packages/plugins/plugin-assistant/src/containers/SessionProperties/SessionProperties.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 22-33 (`export const SessionProperties = ({ subject: session }: SessionPropertiesProp...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-27 call-effect-api-not-promise-bridge `packages/plugins/plugin-assistant/src/operations/fork-chat.ts:72`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.95. The likeliest place is lines 72-83 (`if (companionTo) {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-28 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-assistant/src/util/repository-extensions.test.ts:31`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 31-41 (`const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-29 code-not-in-strings `packages/plugins/plugin-assistant/src/util/repository-extensions.ts:69`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.95. The likeliest place is lines 69-83 (`const SKILLS_SCRIPT = ``, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-30 no-try-catch-in-effect-code `packages/plugins/plugin-assistant/src/util/repository-extensions.ts:91`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 91-100 (`const parseFrontmatter = (yaml: typeof Yaml, text: string): unknown => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-31 check-the-platform-first `packages/plugins/plugin-claude/PLUGIN.mdl:216`

System One judges this a likely violation of `check-the-platform-first` (Prefer what the platform provides, and record how mature it is), p=0.82. The likeliest place is lines 216-239 (`429, where the server says it did not act, is retried`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-32 atom-lifetime-bound-to-owner `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:93`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.94. The likeliest place is lines 93-104 (`export const make = (definition: Definition): Effect.Effect<CodeAgent, never,...`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-33 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:319`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 319-330 (`const sweepWorktrees = ({`, location confidence 0.14). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-34 retries-via-schedule-with-evidence `packages/plugins/plugin-claude/src/agents/CodeAgent.ts:384`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.90. The likeliest place is lines 384-395 (`const probe = (`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-35 setter-must-not-own-transaction `packages/plugins/plugin-claude/src/agents/Workspace.ts:71`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.90. The likeliest place is lines 71-78 (`export const recordBranch = (chat: Agent.Session, branch: string): void => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-36 one-test-suite-per-module `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:38`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.80. The likeliest place is lines 38-49 (`describe('dev shell operations', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-37 flat-layer-composition `packages/plugins/plugin-dev-shell/src/operations/operations.test.ts:170`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 170-182 (`...AgentService.serviceFromHandles(() => Effect.die(new Error('No session is ...`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7eeaaa4c6f2-38 no-try-catch-in-effect-code `packages/plugins/plugin-dev-shell/src/vite-plugin/path-scope.ts:18`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 18-29 (`export const resolveWithin = (root: string, requested?: string): string => {`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `30c72962af7856739f3c80e231101ba8fc6f8f03`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 38 violations written to fragments, 544 uncertain, 1819 clean, 0 unanswered
- left for an agentic reviewer: 125 batch(es)

```text
requests: 1064 (307 verdicts re-asked with context the model requested)
estimated input tokens: 10093719
billed input tokens: 9394878 (cost $0.3946)
measured chars per token: 3.22
```
