---
branch: HEAD
commit: 28679efa5925de86c822208d2e67c9195e8bdc0b
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T01:49:57.316Z
isFinalized: true
groups: 347
rules: [business-logic-out-of-ui, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, error-messages-carry-context, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, inject-dependencies-via-constructor, inline-obj-parent, leaf-objects-render-as-cards, named-durations-and-budgets, namespace-export-with-internal-hiding, no-casts, no-module-level-object-caches, no-styling-wrapper-divs, one-test-suite-per-module, operations-resolve-database-from-service, reactive-state-via-atom-bridge, setter-must-not-own-transaction, stable-component-for-optional-content]
reviewId: 28679efa
---

_2 error(s), 32 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 28679efa-1 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- 28679efa-2 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- 28679efa-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- 28679efa-4 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:937
- 28679efa-5 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:69
- 28679efa-6 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:123
- 28679efa-7 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:139
- 28679efa-8 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:168
- 28679efa-9 - ignored:false-positive - inject-dependencies-via-constructor - packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66
- 28679efa-10 - ignored:intentional - reactive-state-via-atom-bridge - packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:54
- 28679efa-11 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:246
- 28679efa-12 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:582
- 28679efa-13 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239
- 28679efa-14 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19
- 28679efa-15 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:65
- 28679efa-16 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/import-pull-request.ts:29
- 28679efa-17 - ignored:intentional - one-test-suite-per-module - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:283
- 28679efa-18 - ignored:false-positive - error-messages-carry-context - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:319
- 28679efa-19 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:331
- 28679efa-20 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request.test.ts:164
- 28679efa-21 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/pull-request.ts:23
- 28679efa-22 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request.ts:120
- 28679efa-23 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:27
- 28679efa-24 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-github/src/operations/sync-pull-request.ts:17
- 28679efa-25 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-github/src/operations/sync.ts:353
- 28679efa-26 - ignored:pre-existing - setter-must-not-own-transaction - packages/plugins/plugin-github/src/pull-request.ts:253
- 28679efa-27 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/services/github-api.ts:295
- 28679efa-28 - ignored:pre-existing - no-casts - packages/plugins/plugin-github/src/services/github-api.ts:1249
- 28679efa-29 - ignored:pre-existing - empty-container-uses-empty - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:767
- 28679efa-30 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:767
- 28679efa-31 - ignored:pre-existing - error-messages-carry-context - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1284
- 28679efa-32 - ignored:pre-existing - named-durations-and-budgets - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1652
- 28679efa-33 - ignored:pre-existing - no-casts - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:2306
- 28679efa-34 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/ui/react-ui-task/src/index.ts:1

## Issues

# WARN 28679efa-1 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-2 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.83. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-4 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:937`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.80. The likeliest place is lines 937-960 (`}`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-5 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:69`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 69-80 (`const fetchFromGitHub =`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-6 flat-layer-composition `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:123`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.89. The likeliest place is lines 123-134 (`Effect.provide(credentials),`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-7 error-messages-carry-context `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:139`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 139-146 (`const NO_CREDENTIALS = Layer.succeed(Credential.CredentialsService, {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-8 operations-resolve-database-from-service `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:168`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.80. The likeliest place is lines 168-179 (`export const resolvePullRequestPreview = (`, location confidence 0.39). Judged with added `importers` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-9 inject-dependencies-via-constructor `packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.80. The likeliest place is lines 66-77 (`lookups.set(db.spaceId, lookup);`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-10 reactive-state-via-atom-bridge `packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:54`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.82. The likeliest place is lines 54-65 (`export const createPullRequestLookup = ({`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-11 business-logic-out-of-ui `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:246`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.81. The likeliest place is lines 246-257 (`Effect.provide(Database.layer(db)),`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-12 stable-component-for-optional-content `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:582`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 582-593 (`) : (`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-13 leaf-objects-render-as-cards `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.84. The likeliest place is lines 239-250 (`classNames='cursor-pointer py-2'`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-14 no-module-level-object-caches `packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.88. The likeliest place is lines 19-25 (`const SYNC_INTERVAL = 5 * 60_000;`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-15 flat-layer-composition `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:65`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 65-76 (`Effect.provide(credentials(access.token)),`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/import-pull-request.ts:29`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 29-40 (`const handler: Operation.WithHandler<typeof GitHubOperation.ImportPullRequest...`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-17 one-test-suite-per-module `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:283`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.83. The likeliest place is lines 283-294 (`describe('stored pull requests follow GitHub', () => {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-18 error-messages-carry-context `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:319`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 319-330 (`invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(ope...`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-19 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:331`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 331-342 (`effect.pipe(`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-20 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request.test.ts:164`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 164-175 (`const unresolvable = Layer.succeed(Credential.CredentialsService, {`, location confidence 0.25). Judged with added `importers` context after a first pass of 0.74. This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-21 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/pull-request.ts:23`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 23-36 (`const githubConnections = () =>`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-22 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request.ts:120`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 120-131 (`fetch(owner, repo, number).pipe(Effect.provide(Layer.succeed(GitHubApi.GitHub...`, location confidence 0.39). Judged with added `importers` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-23 flat-layer-composition `packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:27`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 27-38 (`const handler: Operation.WithHandler<typeof GitHubOperation.SubmitPullRequest...`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-24 flat-layer-composition `packages/plugins/plugin-github/src/operations/sync-pull-request.ts:17`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 17-28 (`const handler: Operation.WithHandler<typeof GitHubOperation.SyncPullRequest> ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-25 inline-obj-parent `packages/plugins/plugin-github/src/operations/sync.ts:353`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.85. The likeliest place is lines 353-376 (`export const upsertMilestone = Effect.fn('upsertMilestone')(function* (`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-26 setter-must-not-own-transaction `packages/plugins/plugin-github/src/pull-request.ts:253`

System One judges this a likely violation of `setter-must-not-own-transaction` (A low-level setter must not open its own batched-update transaction), p=0.80. The likeliest place is lines 253-264 (`export const applyPullRequestFields = (pullRequest: PullRequest.PullRequest, ...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-27 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/services/github-api.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 295-321 (`const githubRequest = <T>(build: () => HttpClientRequest.HttpClientRequest, s...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 28679efa-28 no-casts `packages/plugins/plugin-github/src/services/github-api.ts:1249`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 1249-1277 (`export type IssueUpdateInput = {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-29 empty-container-uses-empty `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:767`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.89. The likeliest place is lines 767-796 (`<TaskList.Viewport>`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-30 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:767`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.89. The likeliest place is lines 767-796 (`<TaskList.Viewport>`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-31 error-messages-carry-context `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1284`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 1284-1301 (`throw new Error('Pull request pill not on a row.');`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-32 named-durations-and-budgets `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1652`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.82. The likeliest place is lines 1652-1675 (`export const TestCreateFailureKeepsDraft: Story = {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 28679efa-33 no-casts `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:2306`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 2306-2332 (`const described = rows().find(({ row }) => row.querySelector('.line-clamp-3'))!;`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 28679efa-34 namespace-export-with-internal-hiding `packages/ui/react-ui-task/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.93. The likeliest place is lines 1-13 (`export * from './components/task-grid.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 34 violations written to fragments, 598 uncertain, 2212 clean, 0 unanswered
- left for an agentic reviewer: 133 batch(es)

```text
requests: 1228 (386 verdicts re-asked with context the model requested)
estimated input tokens: 11831941
billed input tokens: 11437259 (cost $0.4804)
measured chars per token: 3.10
```
