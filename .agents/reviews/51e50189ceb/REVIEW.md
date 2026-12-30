---
branch: HEAD
commit: 51e50189cebe536776955fc95b1e623a313f7bc7
base: 84e1fa9ea3cf3c706463951b815f059f9c21c16f
mode: fast
createdAt: 2026-12-30T13:53:35.176Z
isFinalized: true
groups: 192
rules: [check-the-platform-first, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, flat-layer-composition, jsdoc-every-exported-api, leaf-objects-render-as-cards, no-casts, one-test-suite-per-module, reuse-shared-test-layer, toolbars-are-menu-actions]
reviewId: 51e50189ceb
---

_1 error(s), 12 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 51e50189ceb-1 - ignored:pre-existing - check-the-platform-first - packages/plugins/plugin-github/PLUGIN.mdl:439
- 51e50189ceb-2 - ignored:pre-existing - toolbars-are-menu-actions - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:168
- 51e50189ceb-3 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:286
- 51e50189ceb-4 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:31
- 51e50189ceb-5 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:67
- 51e50189ceb-6 - ignored:pre-existing - one-test-suite-per-module - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:25
- 51e50189ceb-7 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:295
- 51e50189ceb-8 - ignored:pre-existing - reuse-shared-test-layer - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:295
- 51e50189ceb-9 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:319
- 51e50189ceb-10 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-github/src/services/github-api.ts:295
- 51e50189ceb-11 - ignored:pre-existing - no-casts - packages/plugins/plugin-github/src/services/github-api.ts:1156
- 51e50189ceb-12 - ignored:pre-existing - error-messages-carry-context - packages/plugins/plugin-github/src/stories/PullRequestArticle.stories.tsx:130
- 51e50189ceb-13 - resolved - jsdoc-every-exported-api - packages/sdk/types/src/types/PullRequest.ts:171

## Issues

# WARN 51e50189ceb-1 check-the-platform-first `packages/plugins/plugin-github/PLUGIN.mdl:439`

System One judges this a likely violation of `check-the-platform-first` (Prefer what the platform provides, and record how mature it is), p=0.82. The likeliest place is lines 439-462 (`req F-7.5:`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-2 toolbars-are-menu-actions `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:168`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.87. The likeliest place is lines 168-179 (`/>`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-3 leaf-objects-render-as-cards `packages/plugins/plugin-github/src/containers/PullRequestsArticle/PullRequestsArticle.tsx:286`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.87. The likeliest place is lines 286-297 (`classNames='cursor-pointer py-2'`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-4 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:31`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 31-42 (`const readOverRest = (reference: PullRequestReference, access: GitHubAccess) =>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-5 flat-layer-composition `packages/plugins/plugin-github/src/operations/get-pull-request-status.ts:67`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 67-78 (`const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestSta...`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-6 one-test-suite-per-module `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:25`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.84. The likeliest place is lines 25-52 (`import getPullRequestDiff from './get-pull-request-diff.ts';`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-7 flat-layer-composition `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:295`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.80. The likeliest place is lines 295-318 (`const { db, graph } = await builder.createDatabase();`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-8 reuse-shared-test-layer `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:295`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.81. The likeliest place is lines 295-318 (`const { db, graph } = await builder.createDatabase();`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-9 error-messages-carry-context `packages/plugins/plugin-github/src/operations/pull-request-freshness.test.ts:319`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.81. The likeliest place is lines 319-342 (`invoke: (operation, ..._args) => Effect.fail(new Operation.NoHandlerError(ope...`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-10 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-github/src/services/github-api.ts:295`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 295-345 (`const githubRequest = <T>(build: () => HttpClientRequest.HttpClientRequest, s...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 51e50189ceb-11 no-casts `packages/plugins/plugin-github/src/services/github-api.ts:1156`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.93. The likeliest place is lines 1156-1204 (`export type IssueUpdateInput = {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-12 error-messages-carry-context `packages/plugins/plugin-github/src/stories/PullRequestArticle.stories.tsx:130`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 130-141 (`}`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN 51e50189ceb-13 jsdoc-every-exported-api `packages/sdk/types/src/types/PullRequest.ts:171`

System One judges this a likely violation of `jsdoc-every-exported-api` (Every exported declaration, and every public member of it, has JSDoc), p=0.82. The likeliest place is lines 171-178 (`export type ReviewMark = {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `84e1fa9ea3cf3c706463951b815f059f9c21c16f`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 13 violations written to fragments, 337 uncertain, 949 clean, 0 unanswered
- left for an agentic reviewer: 116 batch(es)

```text
requests: 551 (212 verdicts re-asked with context the model requested)
estimated input tokens: 5236304
billed input tokens: 5104527 (cost $0.2144)
measured chars per token: 3.08
```
