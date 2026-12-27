---
branch: HEAD
commit: 7c9e22ddad4643b8558a931f5b25fbda51016b5f
base: e8c6b1a8d28b7a6b03858970fc6663bde920c48d
mode: fast
createdAt: 2026-12-27T23:16:26.917Z
isFinalized: true
groups: 302
rules: [business-logic-out-of-ui, call-effect-api-not-promise-bridge, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, event-handler-naming-convention, extract-non-rendering-logic-from-component, flat-layer-composition, inject-dependencies-via-constructor, inline-obj-parent, leaf-objects-render-as-cards, namespace-export-with-internal-hiding, no-casts, no-mixed-promise-effect-lifecycle, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, one-test-suite-per-module, operations-resolve-database-from-service, reactive-state-via-atom-bridge, stable-component-for-optional-content, story-for-new-ui-component]
reviewId: 7c9e22ddad
---

_1 error(s), 27 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 7c9e22ddad-1 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477
- 7c9e22ddad-2 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749
- 7c9e22ddad-3 - ignored:pre-existing - event-handler-naming-convention - packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1074
- 7c9e22ddad-4 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:69
- 7c9e22ddad-5 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:123
- 7c9e22ddad-6 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-github/src/capabilities/link-resolver.ts:147
- 7c9e22ddad-7 - ignored:false-positive - inject-dependencies-via-constructor - packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66
- 7c9e22ddad-8 - resolved - no-sleep-in-test - packages/plugins/plugin-github/src/capabilities/pull-request-lookup.test.ts:36
- 7c9e22ddad-9 - ignored:intentional - reactive-state-via-atom-bridge - packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:50
- 7c9e22ddad-10 - resolved - call-effect-api-not-promise-bridge - packages/plugins/plugin-github/src/capabilities/pull-request-poller.ts:49
- 7c9e22ddad-11 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:185
- 7c9e22ddad-12 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:569
- 7c9e22ddad-13 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239
- 7c9e22ddad-14 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19
- 7c9e22ddad-15 - ignored:false-positive - inject-dependencies-via-constructor - packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:26
- 7c9e22ddad-16 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:62
- 7c9e22ddad-17 - ignored:intentional - one-test-suite-per-module - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:225
- 7c9e22ddad-18 - ignored:false-positive - error-messages-carry-context - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:261
- 7c9e22ddad-19 - ignored:false-positive - no-mixed-promise-effect-lifecycle - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:261
- 7c9e22ddad-20 - ignored:false-positive - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:273
- 7c9e22ddad-21 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/pull-request.ts:26
- 7c9e22ddad-22 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:27
- 7c9e22ddad-23 - ignored:pre-existing - inline-obj-parent - packages/plugins/plugin-github/src/operations/sync.ts:353
- 7c9e22ddad-24 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/sync.ts:1055
- 7c9e22ddad-25 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/services/github-api.ts:295
- 7c9e22ddad-26 - ignored:pre-existing - no-casts - packages/plugins/plugin-github/src/services/github-api.ts:1216
- 7c9e22ddad-27 - resolved - story-for-new-ui-component - packages/ui/react-ui-task/src/components/PullRequestApproval/PullRequestApproval.tsx:26
- 7c9e22ddad-28 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/ui/react-ui-task/src/index.ts:1

## Issues

# WARN 7c9e22ddad-1 no-styling-wrapper-divs `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:477`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 477-508 (`ref={forwardedRef}`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-2 extract-non-rendering-logic-from-component `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:749`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.86. The likeliest place is lines 749-772 (`useEffect(() => {`, location confidence 0.15). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-3 event-handler-naming-convention `packages/plugins/plugin-assistant/src/components/Chat/Chat.tsx:1074`

System One judges this a likely violation of `event-handler-naming-convention` (Name callback props with the established on/handle + Noun + Verb pattern), p=0.82. The likeliest place is lines 1074-1097 (`const getTaskActions = useCallback(`, location confidence 0.21). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-4 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:69`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 69-80 (`const fetchFromGitHub =`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-5 flat-layer-composition `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:123`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.88. The likeliest place is lines 123-134 (`Effect.provide(credentials),`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-6 operations-resolve-database-from-service `packages/plugins/plugin-github/src/capabilities/link-resolver.ts:147`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.85. The likeliest place is lines 147-158 (`const fetchLink = (link: GitHubLink, db: Database.Database | undefined) =>`, location confidence 0.44). Judged with added `importers` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-7 inject-dependencies-via-constructor `packages/plugins/plugin-github/src/capabilities/markdown-extension.ts:66`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.81. The likeliest place is lines 66-77 (`lookups.set(db.spaceId, lookup);`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-8 no-sleep-in-test `packages/plugins/plugin-github/src/capabilities/pull-request-lookup.test.ts:36`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.91. The likeliest place is lines 36-47 (`});`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-9 reactive-state-via-atom-bridge `packages/plugins/plugin-github/src/capabilities/pull-request-lookup.ts:50`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.80. The likeliest place is lines 50-61 (`export const createPullRequestLookup = ({`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-10 call-effect-api-not-promise-bridge `packages/plugins/plugin-github/src/capabilities/pull-request-poller.ts:49`

System One judges this a likely violation of `call-effect-api-not-promise-bridge` (Inside Effect code, call the Effect form of an API, never its Promise twin), p=0.92. The likeliest place is lines 49-60 (`return;`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-11 business-logic-out-of-ui `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:185`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.82. The likeliest place is lines 185-196 (`const refreshStatus = useCallback(async () => {`, location confidence 0.71). Judged with added `diff, imports, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-12 stable-component-for-optional-content `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:569`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.86. The likeliest place is lines 569-580 (`<PullRequestOverview body={status?.body ?? subject.description} details={deta...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-13 leaf-objects-render-as-cards `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:239`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.84. The likeliest place is lines 239-250 (`classNames='cursor-pointer py-2'`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-14 no-module-level-object-caches `packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:19`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.89. The likeliest place is lines 19-25 (`const SYNC_INTERVAL = 5 * 60_000;`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-15 inject-dependencies-via-constructor `packages/plugins/plugin-github/src/hooks/useSyncPullRequest.ts:26`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.82. The likeliest place is lines 26-37 (`const markSynced = (id: string, now: number) => {`, location confidence 0.49). Judged with added `diff, importers` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-16 flat-layer-composition `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:62`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.87. The likeliest place is lines 62-73 (`Effect.provide(credentials(access.token)),`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-17 one-test-suite-per-module `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:225`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.83. The likeliest place is lines 225-236 (`describe('stored pull requests follow GitHub', () => {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-18 error-messages-carry-context `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:261`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 261-272 (`invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(ope...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-19 no-mixed-promise-effect-lifecycle `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:261`

System One judges this a likely violation of `no-mixed-promise-effect-lifecycle` (Once an interface is Effect-based, keep its whole surface in Effect), p=0.80. The likeliest place is lines 261-272 (`invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(ope...`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-20 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:273`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 273-284 (`effect.pipe(`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-21 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/pull-request.ts:26`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 26-37 (`export const githubConnection = (): Effect.Effect<`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-22 flat-layer-composition `packages/plugins/plugin-github/src/operations/submit-pull-request-approval.ts:27`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 27-38 (`const handler: Operation.WithHandler<typeof GitHubOperation.SubmitPullRequest...`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-23 inline-obj-parent `packages/plugins/plugin-github/src/operations/sync.ts:353`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.85. The likeliest place is lines 353-376 (`export const upsertMilestone = Effect.fn('upsertMilestone')(function* (`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-24 flat-layer-composition `packages/plugins/plugin-github/src/operations/sync.ts:1055`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 1055-1078 (`}`, location confidence 0.41). Judged with added `importers` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-25 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/services/github-api.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 295-345 (`const githubRequest = <T>(build: () => HttpClientRequest.HttpClientRequest, s...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 7c9e22ddad-26 no-casts `packages/plugins/plugin-github/src/services/github-api.ts:1216`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 1216-1262 (`export const updateIssue = (`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-27 story-for-new-ui-component `packages/ui/react-ui-task/src/components/PullRequestApproval/PullRequestApproval.tsx:26`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 26-37 (`export const PullRequestApproval = ({ approval, iconOnly }: PullRequestApprov...`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN 7c9e22ddad-28 namespace-export-with-internal-hiding `packages/ui/react-ui-task/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.94. The likeliest place is lines 1-13 (`export * from './components/task-grid.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `e8c6b1a8d28b7a6b03858970fc6663bde920c48d`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 28 violations written to fragments, 533 uncertain, 2082 clean, 0 unanswered
- left for an agentic reviewer: 131 batch(es)

```text
requests: 1106 (351 verdicts re-asked with context the model requested)
estimated input tokens: 9576122
billed input tokens: 9194455 (cost $0.3862)
measured chars per token: 3.12
```
