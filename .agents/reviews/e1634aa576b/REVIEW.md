---
branch: worktree-qa-service
commit: e1634aa576bf1b4c6f7d2d55dad711228dc18e2f
base: 2c1a2ebafe4ae3a0707c96c44bb7a4a113c09426
mode: fast
createdAt: 2026-12-25T15:34:42.933Z
isFinalized: true
groups: 164
rules: [business-logic-out-of-ui, collections-use-standard-containers, consistent-file-naming-within-folder, containers-share-core-hooks, design-tokens-not-raw-spacing-sizing, empty-container-uses-empty, error-messages-carry-context, extract-non-rendering-logic-from-component, inject-dependencies-via-constructor, keep-parallel-apis-structurally-aligned, leaf-objects-render-as-cards, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-export-with-internal-hiding, no-casts, no-env-vars-in-low-level-modules, no-hand-rolled-lists, no-invented-theme-tokens, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, operations-resolve-database-from-service, per-test-mutable-fixtures, reactive-state-via-atom-bridge, repo-scripts-are-typescript-on-bun, stable-component-for-optional-content, story-for-new-ui-component, structured-logging-not-console, use-context-scoped-cancellation, workaround-is-documented-and-removable]
reviewId: e1634aa576b
---

_3 error(s), 79 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- e1634aa576b-1 - resolved - repo-scripts-are-typescript-on-bun - .github/workflows/check.yml:868
- e1634aa576b-2 - ignored:pre-existing - named-durations-and-budgets - packages/apps/composer-app/src/playwright/perf-projects.spec.ts:97
- e1634aa576b-3 - ignored:false-positive - namespace-export-with-internal-hiding - packages/common/qa/src/index.ts:1
- e1634aa576b-4 - ignored:false-positive - no-casts - packages/common/qa/src/matrix.test.ts:87
- e1634aa576b-5 - ignored:false-positive - no-try-catch-in-effect-code - packages/common/qa/src/node/context.ts:42
- e1634aa576b-6 - resolved - error-messages-carry-context - packages/common/qa/src/node/context.ts:90
- e1634aa576b-7 - ignored:false-positive - no-try-catch-in-effect-code - packages/common/qa/src/node/push.ts:99
- e1634aa576b-8 - ignored:intentional - structured-logging-not-console - packages/common/qa/src/node/vitest-reporter.ts:85
- e1634aa576b-9 - resolved - per-test-mutable-fixtures - packages/common/qa/src/QaService.test.ts:13
- e1634aa576b-10 - ignored:pre-existing - error-messages-carry-context - packages/common/test-utils/src/playwright.ts:41
- e1634aa576b-11 - resolved - no-casts - packages/common/test-utils/src/playwright.ts:56
- e1634aa576b-12 - ignored:pre-existing - workaround-is-documented-and-removable - packages/common/test-utils/src/playwright.ts:172
- e1634aa576b-13 - ignored:pre-existing - structured-logging-not-console - packages/common/test-utils/src/playwright.ts:246
- e1634aa576b-14 - ignored:pre-existing - log-fire-and-forget-rejections - packages/common/test-utils/src/playwright.ts:270
- e1634aa576b-15 - ignored:false-positive - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- e1634aa576b-16 - ignored:intentional - no-env-vars-in-low-level-modules - packages/e2e/perf-harness/src/score/bundle.ts:243
- e1634aa576b-17 - ignored:pre-existing - no-try-catch-in-effect-code - packages/e2e/perf-harness/src/score/run.ts:59
- e1634aa576b-18 - ignored:pre-existing - structured-logging-not-console - packages/e2e/perf-harness/src/score/run.ts:156
- e1634aa576b-19 - ignored:pre-existing - no-env-vars-in-low-level-modules - packages/e2e/perf-harness/src/stage.ts:118
- e1634aa576b-20 - ignored:pre-existing - log-fire-and-forget-rejections - packages/e2e/perf-harness/src/stage.ts:214
- e1634aa576b-21 - ignored:pre-existing - no-try-catch-in-effect-code - packages/e2e/perf-harness/src/stage.ts:274
- e1634aa576b-22 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:28
- e1634aa576b-23 - ignored:pre-existing - inject-dependencies-via-constructor - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:28
- e1634aa576b-24 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:90
- e1634aa576b-25 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:101
- e1634aa576b-26 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-qa/src/capabilities/app-graph-builder.test.ts:60
- e1634aa576b-27 - resolved - business-logic-out-of-ui - packages/plugins/plugin-qa/src/components/Commits/Commits.tsx:34
- e1634aa576b-28 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-qa/src/components/Commits/Commits.tsx:48
- e1634aa576b-29 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:21
- e1634aa576b-30 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:21
- e1634aa576b-31 - resolved - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:52
- e1634aa576b-32 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Commits/SuspectLabel.tsx:19
- e1634aa576b-33 - resolved - no-hand-rolled-lists - packages/plugins/plugin-qa/src/components/Commits/SuspectLabel.tsx:43
- e1634aa576b-34 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:41
- e1634aa576b-35 - resolved - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:53
- e1634aa576b-36 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/DashboardControls/DashboardControls.tsx:56
- e1634aa576b-37 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/NodeLabel/NodeLabel.tsx:30
- e1634aa576b-38 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsGrid/CellTooltip.tsx:106
- e1634aa576b-39 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-qa/src/components/ResultsGrid/CellTooltip.tsx:106
- e1634aa576b-40 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/ResultsGrid/GridHeader.tsx:85
- e1634aa576b-41 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/ResultsGrid/GridRow.tsx:96
- e1634aa576b-42 - ignored:intentional - consistent-file-naming-within-folder - packages/plugins/plugin-qa/src/components/ResultsGrid/ResultsGrid.stories.tsx:66
- e1634aa576b-43 - ignored:intentional - containers-share-core-hooks - packages/plugins/plugin-qa/src/components/ResultsGrid/ResultsGrid.tsx:43
- e1634aa576b-44 - resolved - empty-container-uses-empty - packages/plugins/plugin-qa/src/components/ResultsGrid/ResultsGrid.tsx:247
- e1634aa576b-45 - ignored:false-positive - collections-use-standard-containers - packages/plugins/plugin-qa/src/components/ResultsTrends/ResultsTrends.tsx:257
- e1634aa576b-46 - resolved - empty-container-uses-empty - packages/plugins/plugin-qa/src/components/ResultsTrends/ResultsTrends.tsx:295
- e1634aa576b-47 - resolved - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-qa/src/components/ResultsTrends/RunChart.stories.tsx:45
- e1634aa576b-48 - resolved - empty-container-uses-empty - packages/plugins/plugin-qa/src/components/ResultsTrends/RunChart.tsx:191
- e1634aa576b-49 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTrends/TrendHeadline.tsx:33
- e1634aa576b-50 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/ResultsWall/ResultsWall.tsx:53
- e1634aa576b-51 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-qa/src/components/ResultsWall/ResultsWall.tsx:119
- e1634aa576b-52 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/ResultsWall/RunMark.tsx:13
- e1634aa576b-53 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Sparkline/Sparkline.tsx:35
- e1634aa576b-54 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:14
- e1634aa576b-55 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:23
- e1634aa576b-56 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:89
- e1634aa576b-57 - resolved - collections-use-standard-containers - packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:101
- e1634aa576b-58 - ignored:false-positive - leaf-objects-render-as-cards - packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:113
- e1634aa576b-59 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/BudgetList.tsx:79
- e1634aa576b-60 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/TestDetail/BudgetMark.tsx:14
- e1634aa576b-61 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/BudgetMark.tsx:22
- e1634aa576b-62 - resolved - no-hand-rolled-lists - packages/plugins/plugin-qa/src/components/TestDetail/CommitTimeline.tsx:149
- e1634aa576b-63 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/DetailFrame.tsx:19
- e1634aa576b-64 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/Facts.tsx:18
- e1634aa576b-65 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/HistoryChart.tsx:95
- e1634aa576b-66 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:12
- e1634aa576b-67 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:26
- e1634aa576b-68 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/Section.tsx:11
- e1634aa576b-69 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/StageTimeline.tsx:57
- e1634aa576b-70 - ignored:false-positive - named-durations-and-budgets - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:76
- e1634aa576b-71 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:155
- e1634aa576b-72 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:155
- e1634aa576b-73 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.tsx:152
- e1634aa576b-74 - ignored:false-positive - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.tsx:428
- e1634aa576b-75 - resolved - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/TestDetail/TestDetailPanel.tsx:76
- e1634aa576b-76 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TrendLine/TrendLine.tsx:38
- e1634aa576b-77 - ignored:false-positive - keep-parallel-apis-structurally-aligned - packages/plugins/plugin-qa/src/connection.ts:22
- e1634aa576b-78 - resolved - story-for-new-ui-component - packages/plugins/plugin-qa/src/containers/DashboardArticle/DashboardArticle.tsx:24
- e1634aa576b-79 - resolved - stable-component-for-optional-content - packages/plugins/plugin-qa/src/containers/DashboardArticle/DashboardArticle.tsx:36
- e1634aa576b-80 - resolved - no-casts - packages/plugins/plugin-qa/src/containers/index.ts:1
- e1634aa576b-81 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/stories/Deck.stories.tsx:61
- e1634aa576b-82 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/stories/Deck.tsx:112

## Issues

# WARN e1634aa576b-1 repo-scripts-are-typescript-on-bun `.github/workflows/check.yml:868`

System One judges this a likely violation of `repo-scripts-are-typescript-on-bun` (New repo scripts are TypeScript run with Bun), p=0.98. This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-2 named-durations-and-budgets `packages/apps/composer-app/src/playwright/perf-projects.spec.ts:97`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.86. The likeliest place is lines 97-103 (`const ASSISTANT_TIMEOUT = 300_000;`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-3 namespace-export-with-internal-hiding `packages/common/qa/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.85. The likeliest place is lines 1-12 (`export * from './identity.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e1634aa576b-4 no-casts `packages/common/qa/src/matrix.test.ts:87`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.84. The likeliest place is lines 87-98 (`const matrix = buildMatrix({ runs, rows: perf, readAt: '' });`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-5 no-try-catch-in-effect-code `packages/common/qa/src/node/context.ts:42`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 42-55 (`const readPullRequest = (eventPath: string | undefined): { number: number; sh...`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-6 error-messages-carry-context `packages/common/qa/src/node/context.ts:90`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.85. The likeliest place is lines 90-101 (`}`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-7 no-try-catch-in-effect-code `packages/common/qa/src/node/push.ts:99`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 99-110 (`export const collect = ({ workspaceRoot, env, warn }: CollectOptions): Collec...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-8 structured-logging-not-console `packages/common/qa/src/node/vitest-reporter.ts:85`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 85-90 (`console.warn(`qa: could not write results: ${error instanceof Error ? error.m...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-9 per-test-mutable-fixtures `packages/common/qa/src/QaService.test.ts:13`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 13-20 (`import * as QaService from './QaService.ts';`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-10 error-messages-carry-context `packages/common/test-utils/src/playwright.ts:41`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.88. The likeliest place is lines 41-55 (`const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e1634aa576b-11 no-casts `packages/common/test-utils/src/playwright.ts:56`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 56-67 (`export const e2ePreset = (testDir: string): PlaywrightTestConfig => {`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-12 workaround-is-documented-and-removable `packages/common/test-utils/src/playwright.ts:172`

System One judges this a likely violation of `workaround-is-documented-and-removable` (A workaround names its proper fix, its owner, and when it can be deleted), p=0.82. The likeliest place is lines 172-183 (`const webKitLaunchEnv = (workspaceRoot: string): Record<string, string> => {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-13 structured-logging-not-console `packages/common/test-utils/src/playwright.ts:246`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 246-257 (`page.on('pageerror', async (error) => {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-14 log-fire-and-forget-rejections `packages/common/test-utils/src/playwright.ts:270`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.83. The likeliest place is lines 270-281 (`}`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-15 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.80. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.98). Judged with added `imports, public-api, siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-16 no-env-vars-in-low-level-modules `packages/e2e/perf-harness/src/score/bundle.ts:243`

System One judges this a likely violation of `no-env-vars-in-low-level-modules` (A low-level module reads its config from constructor params, never the environment), p=0.89. The likeliest place is lines 243-254 (`} catch {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-17 no-try-catch-in-effect-code `packages/e2e/perf-harness/src/score/run.ts:59`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 59-70 (`export const readStageEvents = (dir: string, flow: string): StageEvent[] =>`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-18 structured-logging-not-console `packages/e2e/perf-harness/src/score/run.ts:156`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.96. The likeliest place is lines 156-167 (`const measurements = [...toMeasurements(events, measure), ...extraMeasurement...`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-19 no-env-vars-in-low-level-modules `packages/e2e/perf-harness/src/stage.ts:118`

System One judges this a likely violation of `no-env-vars-in-low-level-modules` (A low-level module reads its config from constructor params, never the environment), p=0.81. The likeliest place is lines 118-129 (`export class StageRunner {`, location confidence 0.45). Judged with added `importers, package` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-20 log-fire-and-forget-rejections `packages/e2e/perf-harness/src/stage.ts:214`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.90. The likeliest place is lines 214-225 (`.catch(() => undefined);`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-21 no-try-catch-in-effect-code `packages/e2e/perf-harness/src/stage.ts:274`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.80. The likeliest place is lines 274-285 (`let ok = true;`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-22 no-module-level-object-caches `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:28`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.85. The likeliest place is lines 28-38 (`type Entry = {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-23 inject-dependencies-via-constructor `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:28`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.82. The likeliest place is lines 28-38 (`type Entry = {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-24 use-context-scoped-cancellation `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:90`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.85. The likeliest place is lines 90-100 (`const release = (id: string, entry: Entry) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-25 reactive-state-via-atom-bridge `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:101`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.92. The likeliest place is lines 101-112 (`export const useBundleSession = (id: string, url: string | undefined) => {`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-26 operations-resolve-database-from-service `packages/plugins/plugin-qa/src/capabilities/app-graph-builder.test.ts:60`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.90. The likeliest place is lines 60-71 (`expect(await childrenOf(system)).toEqual([]);`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-27 business-logic-out-of-ui `packages/plugins/plugin-qa/src/components/Commits/Commits.tsx:34`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.90. The likeliest place is lines 34-47 (`const readLines = (client: QaService.Reader, heads: ReturnType<typeof headsOf...`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-28 extract-non-rendering-logic-from-component `packages/plugins/plugin-qa/src/components/Commits/Commits.tsx:48`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.81. The likeliest place is lines 48-59 (`export const CommitsProvider = ({ client, runs, children }: CommitsProviderPr...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-29 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:21`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.97. The likeliest place is lines 21-32 (`export const CommitText = ({ commit, repository, classNames }: CommitTextProp...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-30 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:21`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.95. The likeliest place is lines 21-32 (`export const CommitText = ({ commit, repository, classNames }: CommitTextProp...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-31 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:52`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 52-62 (`export const RunCommit = ({ source, classNames }: RunCommitProps) => {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-32 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Commits/SuspectLabel.tsx:19`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.95. The likeliest place is lines 19-30 (`export const SuspectLabel = ({ suspects, repository }: SuspectLabelProps) => {`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-33 no-hand-rolled-lists `packages/plugins/plugin-qa/src/components/Commits/SuspectLabel.tsx:43`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.81. The likeliest place is lines 43-57 (`<HoverCard.Content arrow={false} classNames='max-w-md' onClick={(event) => ev...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-34 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:41`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 41-52 (`const Loaded = ({ client, design, matrix }: LoadedProps) => {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-35 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:53`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.88. The likeliest place is lines 53-68 (`selection={selection}`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-36 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/DashboardControls/DashboardControls.tsx:56`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.91. The likeliest place is lines 56-67 (`export const DashboardControls = ({ matrix, view, onViewChange, divides = 'ax...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-37 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/NodeLabel/NodeLabel.tsx:30`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.86. The likeliest place is lines 30-37 (`export const KindIcon = ({ kind }: { kind: TestKind }) => {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-38 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsGrid/CellTooltip.tsx:106`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.83. The likeliest place is lines 106-117 (`export const CellTooltip = ({ viewportRef, matrix, rows, columns }: CellToolt...`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-39 extract-non-rendering-logic-from-component `packages/plugins/plugin-qa/src/components/ResultsGrid/CellTooltip.tsx:106`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.89. The likeliest place is lines 106-117 (`export const CellTooltip = ({ viewportRef, matrix, rows, columns }: CellToolt...`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-40 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/ResultsGrid/GridHeader.tsx:85`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 85-96 (`className='sticky start-0 z-10 flex shrink-0 items-center gap-1 bg-inherit ps...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-41 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/ResultsGrid/GridRow.tsx:96`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 96-107 (`<div`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-42 consistent-file-naming-within-folder `packages/plugins/plugin-qa/src/components/ResultsGrid/ResultsGrid.stories.tsx:66`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 66-99 (`const meta = {`, location confidence 0.38). Judged with added `package, siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-43 containers-share-core-hooks `packages/plugins/plugin-qa/src/components/ResultsGrid/ResultsGrid.tsx:43`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.94. The likeliest place is lines 43-54 (`export const ResultsGrid = ({ matrix, view, onViewChange, selection, onSelect...`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-44 empty-container-uses-empty `packages/plugins/plugin-qa/src/components/ResultsGrid/ResultsGrid.tsx:247`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.95. The likeliest place is lines 247-258 (`runIndex={runIndex}`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-45 collections-use-standard-containers `packages/plugins/plugin-qa/src/components/ResultsTrends/ResultsTrends.tsx:257`

System One judges this a likely violation of `collections-use-standard-containers` (A collection of objects renders in a standard container — list, masonry, kanban, or canvas), p=0.89. The likeliest place is lines 257-268 (`) : (`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-46 empty-container-uses-empty `packages/plugins/plugin-qa/src/components/ResultsTrends/ResultsTrends.tsx:295`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.90. The likeliest place is lines 295-300 (`const Message = ({ children }: { children: ReactNode }) => (`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-47 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-qa/src/components/ResultsTrends/RunChart.stories.tsx:45`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 45-61 (`const meta = {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-48 empty-container-uses-empty `packages/plugins/plugin-qa/src/components/ResultsTrends/RunChart.tsx:191`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.93. The likeliest place is lines 191-202 (`onSelectRun?.(active.run.id);`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-49 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTrends/TrendHeadline.tsx:33`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.80. The likeliest place is lines 33-44 (`export const TrendHeadline = ({ runs, points, info, size = 'md' }: TrendHeadl...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-50 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/ResultsWall/ResultsWall.tsx:53`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.81. The likeliest place is lines 53-64 (`const ColumnHeadings = ({ context: { matrix, axis, metrics, selectedRun } }: ...`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-51 extract-non-rendering-logic-from-component `packages/plugins/plugin-qa/src/components/ResultsWall/ResultsWall.tsx:119`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.81. The likeliest place is lines 119-130 (`export const ResultsWall = ({ matrix, view, onViewChange, selection, onSelect...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-52 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/ResultsWall/RunMark.tsx:13`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.86. The likeliest place is lines 13-24 (`export const StatusBlock = ({ status }: { status: TestStatus | undefined }) => {`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-53 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Sparkline/Sparkline.tsx:35`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 35-46 (`export const Sparkline = ({`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-54 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:14`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.88. The likeliest place is lines 14-22 (`const PRESENTATION: Record<TestStatus, { icon: string; classNames: string }> = {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-55 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:23`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 23-34 (`export const StatusMark = ({ status, size = 'sm' }: StatusMarkProps) => {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-56 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:89`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 89-100 (`export const Artifacts = ({ artifacts, stages = [] }: ArtifactsProps) => {`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-57 collections-use-standard-containers `packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:101`

System One judges this a likely violation of `collections-use-standard-containers` (A collection of objects renders in a standard container — list, masonry, kanban, or canvas), p=0.89. The likeliest place is lines 101-112 (`))}`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-58 leaf-objects-render-as-cards `packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:113`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.83. The likeliest place is lines 113-124 (`<Layout.Container gutter='none'>`, location confidence 0.68). Judged with added `importers, imports` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-59 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/BudgetList.tsx:79`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.89. The likeliest place is lines 79-90 (`export const BudgetList = ({ label, rows, onSelectStage }: BudgetListProps) => {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-60 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/TestDetail/BudgetMark.tsx:14`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.82. The likeliest place is lines 14-21 (`const PRESENTATION: Record<BudgetState, { icon: string; classNames: string }>...`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-61 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/BudgetMark.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 22-33 (`export const BudgetMark = ({ state }: BudgetMarkProps) => {`, location confidence 0.85). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-62 no-hand-rolled-lists `packages/plugins/plugin-qa/src/components/TestDetail/CommitTimeline.tsx:149`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.91. The likeliest place is lines 149-160 (`<ol className='text-sm' data-testid='qa.detail.commits'>`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-63 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/DetailFrame.tsx:19`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.84. The likeliest place is lines 19-30 (`export const DetailFrame = ({ heading, actions, onClose, children }: DetailFr...`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-64 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/Facts.tsx:18`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.81. The likeliest place is lines 18-29 (`export const Facts = ({ view: { run: summary, test, machine } }: FactsProps) ...`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-65 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/HistoryChart.tsx:95`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.85. The likeliest place is lines 95-106 (`export const HistoryChart = ({ label, points, info, selectedId, onSelect, onH...`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-66 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:12`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.86. The likeliest place is lines 12-17 (`const PRESENTATION: Record<NoticeTone, { icon: string; border: string; text: ...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-67 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:26`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 26-37 (`export const Notice = ({ tone = 'neutral', title, alert, children }: NoticePr...`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-68 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/Section.tsx:11`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 11-22 (`export const Section = ({ title, aside, children }: SectionProps) => {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-69 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/StageTimeline.tsx:57`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.84. The likeliest place is lines 57-68 (`export const StageTimeline = ({ stages, reported, history, selected, onSelect...`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-70 named-durations-and-budgets `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:76`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.81. The likeliest place is lines 76-87 (`const recordVideo = Effect.callback<string>((resume) => {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-71 extract-non-rendering-logic-from-component `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:155`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.83. The likeliest place is lines 155-166 (`const RecordedStory = (props: DefaultStoryProps) => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-72 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:155`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.82. The likeliest place is lines 155-166 (`const RecordedStory = (props: DefaultStoryProps) => {`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-73 extract-non-rendering-logic-from-component `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.tsx:152`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.83. The likeliest place is lines 152-163 (`? [{ metrics: test.metrics }, ...(test.stages ?? []).map(({ name, metrics }) ...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-74 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.tsx:428`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.81. The likeliest place is lines 428-438 (`{view && (`, location confidence 0.15). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-75 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/TestDetail/TestDetailPanel.tsx:76`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 76-87 (`return (`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-76 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TrendLine/TrendLine.tsx:38`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.91. The likeliest place is lines 38-48 (`export const TrendLine = ({ trend, xOf, yOf, className }: Trend & Scale & { c...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-77 keep-parallel-apis-structurally-aligned `packages/plugins/plugin-qa/src/connection.ts:22`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.82. The likeliest place is lines 22-33 (`export const getEndpoint = ({`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-78 story-for-new-ui-component `packages/plugins/plugin-qa/src/containers/DashboardArticle/DashboardArticle.tsx:24`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 24-35 (`export const DashboardArticle = ({ role, design, db }: DashboardArticleProps)...`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-79 stable-component-for-optional-content `packages/plugins/plugin-qa/src/containers/DashboardArticle/DashboardArticle.tsx:36`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.90. The likeliest place is lines 36-50 (`<Panel.Body classNames='flex' data-testid='qa.dashboard'>`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e1634aa576b-80 no-casts `packages/plugins/plugin-qa/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.84. The likeliest place is lines 1-10 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-81 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/stories/Deck.stories.tsx:61`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 61-72 (`const Words = () => (`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN e1634aa576b-82 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/stories/Deck.tsx:112`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 112-123 (`export const ScreenshotSlide = ({ src, alt, tall, notes }: ScreenshotSlidePro...`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `2c1a2ebafe4ae3a0707c96c44bb7a4a113c09426`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 82 violations written to fragments, 830 uncertain, 4769 clean, 0 unanswered
- left for an agentic reviewer: 145 batch(es)

```text
requests: 2304 (492 verdicts re-asked with context the model requested)
estimated input tokens: 13562610
billed input tokens: 12778087 (cost $0.5367)
measured chars per token: 3.18
```
