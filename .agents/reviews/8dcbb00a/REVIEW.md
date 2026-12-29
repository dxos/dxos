---
branch: HEAD
commit: 8dcbb00af7dbf414d6531b3f800b5ba04d3f51e4
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T03:45:33.800Z
isFinalized: true
groups: 346
rules: [business-logic-out-of-ui, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, error-messages-carry-context, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, inject-dependencies-via-constructor, inline-obj-parent, leaf-objects-render-as-cards, minimal-precise-tests, named-durations-and-budgets, namespace-export-with-internal-hiding, no-casts, no-module-level-object-caches, no-styling-wrapper-divs, one-test-suite-per-module, operations-resolve-database-from-service, reactive-state-via-atom-bridge, stable-component-for-optional-content]
reviewId: 8dcbb00a
---

_2 error(s), 32 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 8dcbb00a-1 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- 8dcbb00a-2 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- 8dcbb00a-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- 8dcbb00a-4 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:75
- 8dcbb00a-5 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:75
- 8dcbb00a-6 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:105
- 8dcbb00a-7 - ignored:false-positive - error-messages-carry-context - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:145
- 8dcbb00a-8 - ignored:false-positive - inject-dependencies-via-constructor - packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66
- 8dcbb00a-9 - ignored:intentional - reactive-state-via-atom-bridge - packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:53
- 8dcbb00a-10 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:188
- 8dcbb00a-11 - ignored:intentional - extract-non-rendering-logic-from-component - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:224
- 8dcbb00a-12 - ignored:false-positive - reactive-state-via-atom-bridge - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:224
- 8dcbb00a-13 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:596
- 8dcbb00a-14 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239
- 8dcbb00a-15 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19
- 8dcbb00a-16 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:34
- 8dcbb00a-17 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:82
- 8dcbb00a-18 - ignored:intentional - one-test-suite-per-module - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:282
- 8dcbb00a-19 - ignored:false-positive - error-messages-carry-context - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:306
- 8dcbb00a-20 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:330
- 8dcbb00a-21 - ignored:intentional - minimal-precise-tests - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:690
- 8dcbb00a-22 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/pull-request.ts:23
- 8dcbb00a-23 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request.ts:171
- 8dcbb00a-24 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:18
- 8dcbb00a-25 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-github/src/operations/sync-pull-request.ts:17
- 8dcbb00a-26 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-github/src/operations/sync.ts:377
- 8dcbb00a-27 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/services/github-api.ts:295
- 8dcbb00a-28 - ignored:pre-existing - no-casts - packages/plugins/plugin-github/src/services/github-api.ts:1152
- 8dcbb00a-29 - ignored:pre-existing - named-durations-and-budgets - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:43
- 8dcbb00a-30 - ignored:pre-existing - empty-container-uses-empty - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:759
- 8dcbb00a-31 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:759
- 8dcbb00a-32 - ignored:pre-existing - no-casts - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1129
- 8dcbb00a-33 - ignored:pre-existing - error-messages-carry-context - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1551
- 8dcbb00a-34 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/ui/react-ui-task/src/index.ts:1

## Issues

# WARN 8dcbb00a-1 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.83. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-2 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.18). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-4 operations-resolve-database-from-service `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:75`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.81. The likeliest place is lines 75-86 (`const fetchFromGitHub =`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-5 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:75`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 75-86 (`const fetchFromGitHub =`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-6 flat-layer-composition `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:105`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 105-116 (`export const connectionTokens = (`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-7 error-messages-carry-context `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:145`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 145-155 (`const NO_CREDENTIALS = Layer.succeed(Credential.CredentialsService, {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-8 inject-dependencies-via-constructor `packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.81. The likeliest place is lines 66-77 (`lookups.set(db.spaceId, lookup);`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-9 reactive-state-via-atom-bridge `packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:53`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.81. The likeliest place is lines 53-64 (`export const createPullRequestLookup = ({`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-10 business-logic-out-of-ui `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:188`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.88. The likeliest place is lines 188-199 (`const sync = useSyncPullRequest(pullRequest);`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-11 extract-non-rendering-logic-from-component `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:224`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.89. The likeliest place is lines 224-235 (`}`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-12 reactive-state-via-atom-bridge `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:224`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.80. The likeliest place is lines 224-235 (`}`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-13 stable-component-for-optional-content `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:596`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.81. The likeliest place is lines 596-607 (`{tab === 'overview' && (`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-14 leaf-objects-render-as-cards `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.83. The likeliest place is lines 239-250 (`classNames='cursor-pointer py-2'`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-15 no-module-level-object-caches `packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.90. The likeliest place is lines 19-25 (`const SYNC_INTERVAL = 5 * 60_000;`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-16 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:34`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 34-45 (`const readOverRest = (reference: PullRequestReference, access: GitHubAccess) =>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-17 flat-layer-composition `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:82`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 82-93 (`Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token: access.tok...`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-18 one-test-suite-per-module `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:282`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.81. The likeliest place is lines 282-305 (`describe('stored pull requests follow GitHub', () => {`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-19 error-messages-carry-context `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:306`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.86. The likeliest place is lines 306-329 (`Trigger.Trigger,`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-20 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:330`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 330-353 (`effect.pipe(`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-21 minimal-precise-tests `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:690`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.82. The likeliest place is lines 690-713 (`test.for([true, false])('of a page (connected: %s)', async (connected, { expe...`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-22 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/pull-request.ts:23`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 23-36 (`const githubConnections = () =>`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-23 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request.ts:171`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 171-177 (`export const githubReadCredentials = () =>`, location confidence 0.44). Judged with added `importers` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-24 flat-layer-composition `packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:18`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 18-29 (`const handler: Operation.WithHandler<typeof GitHubOperation.SubmitPullRequest...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-25 flat-layer-composition `packages/plugins/plugin-github/src/operations/sync-pull-request.ts:17`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 17-28 (`const handler: Operation.WithHandler<typeof GitHubOperation.SyncPullRequest> ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-26 inline-obj-parent `packages/plugins/plugin-github/src/operations/sync.ts:377`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.83. The likeliest place is lines 377-396 (`if (!taskSet.milestones.some(Ref.hasEntityId(milestone.id))) {`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-27 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/services/github-api.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 295-345 (`const githubRequest = <T>(build: () => HttpClientRequest.HttpClientRequest, s...`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 8dcbb00a-28 no-casts `packages/plugins/plugin-github/src/services/github-api.ts:1152`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 1152-1197 (`const request = withAuth(build(), creds).pipe(HttpClientRequest.bodyJsonUnsaf...`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-29 named-durations-and-budgets `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:43`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.81. The likeliest place is lines 43-90 (`const seedFlat = (): Task.Task[] => [`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-30 empty-container-uses-empty `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:759`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.88. The likeliest place is lines 759-796 (`return (`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-31 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:759`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.90. The likeliest place is lines 759-796 (`return (`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 8dcbb00a-32 no-casts `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1129`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 1129-1176 (`export const TestArtifactsHiddenInRow: Story = {`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-33 error-messages-carry-context `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1551`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.84. The likeliest place is lines 1551-1574 (`throw new Error('Task mnemonic not found.');`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8dcbb00a-34 namespace-export-with-internal-hiding `packages/ui/react-ui-task/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.95. The likeliest place is lines 1-13 (`export * from './components/task-grid.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 34 violations written to fragments, 589 uncertain, 2218 clean, 0 unanswered
- left for an agentic reviewer: 136 batch(es)

```text
requests: 1230 (390 verdicts re-asked with context the model requested)
estimated input tokens: 11942836
billed input tokens: 11542512 (cost $0.4848)
measured chars per token: 3.10
```
