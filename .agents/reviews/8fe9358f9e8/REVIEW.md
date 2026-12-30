---
branch: HEAD
commit: 8fe9358f9e82a6c7c210854a4668f84d73b1e248
base: 84e1fa9ea3cf3c706463951b815f059f9c21c16f
mode: fast
createdAt: 2026-12-30T14:52:13.233Z
isFinalized: true
groups: 195
rules: [check-the-platform-first, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, extract-non-rendering-logic-from-component, flat-layer-composition, leaf-objects-render-as-cards, minimal-precise-tests, no-casts, one-test-suite-per-module, options-object-with-defaults, reactive-state-via-atom-bridge, stable-component-for-optional-content, toolbars-are-menu-actions]
reviewId: 8fe9358f9e8
---

_1 error(s), 16 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 8fe9358f9e8-1 - ignored:pre-existing - check-the-platform-first - packages/plugins/plugin-github/PLUGIN.mdl:439
- 8fe9358f9e8-2 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:257
- 8fe9358f9e8-3 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:257
- 8fe9358f9e8-4 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:629
- 8fe9358f9e8-5 - ignored:pre-existing - toolbars-are-menu-actions - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:168
- 8fe9358f9e8-6 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:286
- 8fe9358f9e8-7 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:31
- 8fe9358f9e8-8 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:67
- 8fe9358f9e8-9 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:295
- 8fe9358f9e8-10 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:319
- 8fe9358f9e8-11 - ignored:false-positive - minimal-precise-tests - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:415
- 8fe9358f9e8-12 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:415
- 8fe9358f9e8-13 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/refresh.ts:255
- 8fe9358f9e8-14 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/services/github-api.ts:295
- 8fe9358f9e8-15 - ignored:pre-existing - no-casts - packages/plugins/plugin-github/src/services/github-api.ts:1156
- 8fe9358f9e8-16 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-github/src/stories/PullRequestArticle.stories.tsx:131
- 8fe9358f9e8-17 - ignored:false-positive - options-object-with-defaults - packages/ui/react-ui-task/src/components/PullRequestApproval/PullRequestApproval.tsx:15

## Issues

# WARN 8fe9358f9e8-1 check-the-platform-first `packages/plugins/plugin-github/PLUGIN.mdl:439`

System One judges this a likely violation of `check-the-platform-first` (Prefer what the platform provides, and record how mature it is), p=0.84. The likeliest place is lines 439-462 (`req F-7.5:`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-2 extract-non-rendering-logic-from-component `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:257`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.88. The likeliest place is lines 257-268 (`}, [refreshStatus]);`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-3 reactive-state-via-atom-bridge `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:257`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.83. The likeliest place is lines 257-268 (`}, [refreshStatus]);`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-4 stable-component-for-optional-content `packages/plugins/plugin-github/src/containers/PullRequestArticle/PullRequestArticle.tsx:629`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.85. The likeliest place is lines 629-640 (`<WalkthroughView value={walkthrough.body} sidebar='full' onLineComment={handl...`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-5 toolbars-are-menu-actions `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:168`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.90. The likeliest place is lines 168-179 (`/>`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-6 leaf-objects-render-as-cards `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:286`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.83. The likeliest place is lines 286-297 (`classNames='cursor-pointer py-2'`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-7 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:31`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 31-42 (`const readOverRest = (reference: PullRequestReference, access: GitHubAccess) =>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-8 flat-layer-composition `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:67`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 67-78 (`const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestSta...`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-9 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:295`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 295-318 (`const { db, graph } = await builder.createDatabase();`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-10 error-messages-carry-context `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:319`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 319-342 (`invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(ope...`, location confidence 0.26). Judged with added `diff, test` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-11 minimal-precise-tests `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:415`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.81. The likeliest place is lines 415-438 (`test('a refresh the reader asks for also reads what a sync covers', async ({ ...`, location confidence 0.20). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-12 one-test-suite-per-module `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:415`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.83. The likeliest place is lines 415-438 (`test('a refresh the reader asks for also reads what a sync covers', async ({ ...`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-13 flat-layer-composition `packages/plugins/plugin-github/src/operations/refresh.ts:255`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 255-266 (`export const readPullRequestDetail = (`, location confidence 0.37). Judged with added `importers` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-14 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/services/github-api.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.84. The likeliest place is lines 295-345 (`const githubRequest = <T>(build: () => HttpClientRequest.HttpClientRequest, s...`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 8fe9358f9e8-15 no-casts `packages/plugins/plugin-github/src/services/github-api.ts:1156`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 1156-1204 (`export type IssueUpdateInput = {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-16 error-messages-carry-context `packages/plugins/plugin-github/src/stories/PullRequestArticle.stories.tsx:131`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 131-142 (`}`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8fe9358f9e8-17 options-object-with-defaults `packages/ui/react-ui-task/src/components/PullRequestApproval/PullRequestApproval.tsx:15`

System One judges this a likely violation of `options-object-with-defaults` (A config parameter is a defaulted options object, not required positional args), p=0.85. The likeliest place is lines 15-26 (`export type PullRequestApprovalProps = PullRequest.ReviewMarkProps & {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `84e1fa9ea3cf3c706463951b815f059f9c21c16f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 17 violations written to fragments, 354 uncertain, 1034 clean, 0 unanswered
- left for an agentic reviewer: 122 batch(es)

```text
requests: 575 (223 verdicts re-asked with context the model requested)
estimated input tokens: 5780332
billed input tokens: 5635486 (cost $0.2367)
measured chars per token: 3.08
```
