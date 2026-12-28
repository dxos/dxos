---
branch: HEAD
commit: db81bc4b536e5abb043b74daa7eef288f01b70b8
base: 4643b623672c4b5cfa6bf6be6a52a952bf4d1031
mode: fast
createdAt: 2026-12-28T02:49:02.289Z
isFinalized: true
groups: 346
rules: [business-logic-out-of-ui, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, error-messages-carry-context, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, inject-dependencies-via-constructor, inline-obj-parent, leaf-objects-render-as-cards, minimal-precise-tests, namespace-export-with-internal-hiding, no-casts, no-module-level-object-caches, no-styling-wrapper-divs, one-test-suite-per-module, reactive-state-via-atom-bridge, stable-component-for-optional-content]
reviewId: db81bc4b
---

_2 error(s), 28 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- db81bc4b-1 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91
- db81bc4b-2 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- db81bc4b-3 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- db81bc4b-4 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:75
- db81bc4b-5 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:129
- db81bc4b-6 - ignored:false-positive - minimal-precise-tests - packages/plugins/plugin-github/src/capabilities/markdown-extension.test.ts:65
- db81bc4b-7 - ignored:false-positive - inject-dependencies-via-constructor - packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66
- db81bc4b-8 - ignored:intentional - reactive-state-via-atom-bridge - packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:54
- db81bc4b-9 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:197
- db81bc4b-10 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:581
- db81bc4b-11 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:90
- db81bc4b-12 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239
- db81bc4b-13 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19
- db81bc4b-14 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:33
- db81bc4b-15 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:55
- db81bc4b-16 - ignored:intentional - one-test-suite-per-module - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:25
- db81bc4b-17 - ignored:false-positive - error-messages-carry-context - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:309
- db81bc4b-18 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:309
- db81bc4b-19 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/pull-request.ts:23
- db81bc4b-20 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request.ts:171
- db81bc4b-21 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:20
- db81bc4b-22 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-github/src/operations/sync-pull-request.ts:17
- db81bc4b-23 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-github/src/operations/sync.ts:378
- db81bc4b-24 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/services/github-api.ts:295
- db81bc4b-25 - ignored:pre-existing - no-casts - packages/plugins/plugin-github/src/services/github-api.ts:1224
- db81bc4b-26 - ignored:pre-existing - empty-container-uses-empty - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:761
- db81bc4b-27 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:761
- db81bc4b-28 - ignored:pre-existing - error-messages-carry-context - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1553
- db81bc4b-29 - ignored:pre-existing - no-casts - packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1649
- db81bc4b-30 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/ui/react-ui-task/src/index.ts:1

## Issues

# WARN db81bc4b-1 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:91`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.81. The likeliest place is lines 91-107 (`type ChatRootProps = PropsWithChildren<`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-2 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-3 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.16). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-4 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:75`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 75-86 (`const fetchFromGitHub =`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-5 flat-layer-composition `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:129`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 129-140 (`Effect.provide(credentials),`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-6 minimal-precise-tests `packages/plugins/plugin-github/src/capabilities/markdown-extension.test.ts:65`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.80. The likeliest place is lines 65-76 (`test('of several stored objects the one GitHub updated last is shown', async ...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-7 inject-dependencies-via-constructor `packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.80. The likeliest place is lines 66-77 (`lookups.set(db.spaceId, lookup);`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-8 reactive-state-via-atom-bridge `packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:54`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.80. The likeliest place is lines 54-65 (`export const createPullRequestLookup = ({`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-9 business-logic-out-of-ui `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:197`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.86. The likeliest place is lines 197-208 (`GitHubOperation.GetPullRequestStatus,`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-10 stable-component-for-optional-content `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:581`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.84. The likeliest place is lines 581-592 (`the tab is shown and is built against a visible, measured element. */}`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-11 extract-non-rendering-logic-from-component `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:90`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 90-101 (`);`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-12 leaf-objects-render-as-cards `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.82. The likeliest place is lines 239-250 (`classNames='cursor-pointer py-2'`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-13 no-module-level-object-caches `packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.87. The likeliest place is lines 19-25 (`const SYNC_INTERVAL = 5 * 60_000;`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-14 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:33`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 33-44 (`const readOverRest = (reference: PullRequestReference, access: GitHubAccess) =>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-15 flat-layer-composition `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:55`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 55-66 (`const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestSta...`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-16 one-test-suite-per-module `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:25`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.85. The likeliest place is lines 25-52 (`import { applyPullRequestFields } from '../pull-request.ts';`, location confidence 0.09). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-17 error-messages-carry-context `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:309`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 309-332 (`invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(ope...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-18 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:309`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 309-332 (`invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(ope...`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-19 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/pull-request.ts:23`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 23-36 (`const githubConnections = () =>`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-20 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request.ts:171`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 171-177 (`export const githubReadCredentials = () =>`, location confidence 0.52). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-21 flat-layer-composition `packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:20`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 20-31 (`const handler: Operation.WithHandler<typeof GitHubOperation.SubmitPullRequest...`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-22 flat-layer-composition `packages/plugins/plugin-github/src/operations/sync-pull-request.ts:17`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 17-28 (`const handler: Operation.WithHandler<typeof GitHubOperation.SyncPullRequest> ...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-23 inline-obj-parent `packages/plugins/plugin-github/src/operations/sync.ts:378`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.85. The likeliest place is lines 378-397 (`if (!taskSet.milestones.some(Ref.hasEntityId(milestone.id))) {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-24 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/services/github-api.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 295-345 (`const githubRequest = <T>(build: () => HttpClientRequest.HttpClientRequest, s...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# ERROR db81bc4b-25 no-casts `packages/plugins/plugin-github/src/services/github-api.ts:1224`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 1224-1270 (`export const updateIssue = (`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-26 empty-container-uses-empty `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:761`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.88. The likeliest place is lines 761-798 (`return (`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-27 no-styling-wrapper-divs `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:761`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.89. The likeliest place is lines 761-798 (`return (`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-28 error-messages-carry-context `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1553`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 1553-1576 (`throw new Error('Task mnemonic not found.');`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# ERROR db81bc4b-29 no-casts `packages/ui/react-ui-task/src/components/TaskList/TaskList.stories.tsx:1649`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 1649-1669 (`export const TestCreateFailureKeepsDraft: Story = {`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN db81bc4b-30 namespace-export-with-internal-hiding `packages/ui/react-ui-task/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.96. The likeliest place is lines 1-13 (`export * from './components/task-grid.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `4643b623672c4b5cfa6bf6be6a52a952bf4d1031`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 30 violations written to fragments, 584 uncertain, 2223 clean, 0 unanswered
- left for an agentic reviewer: 135 batch(es)

```text
requests: 1212 (383 verdicts re-asked with context the model requested)
estimated input tokens: 11793115
billed input tokens: 11396077 (cost $0.4786)
measured chars per token: 3.10
```
