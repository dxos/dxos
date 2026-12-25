---
branch: worktree-qa-service
commit: c2337ae35dc5e41ee002e4e8fbaa91bed29147ac
base: d57c4d202a5f26925fd5d7bb84c0cc52d5246c8c
mode: fast
createdAt: 2026-12-25T17:37:05.074Z
isFinalized: true
groups: 780
rules: [atom-family-keys, atom-lifetime-bound-to-owner, bounded-live-state, collections-use-standard-containers, consistent-file-naming-within-folder, containers-share-core-hooks, effect-fn-not-hand-wrapped-gen, empty-container-uses-empty, error-messages-carry-context, errors-extend-base-error, flat-layer-composition, inject-dependencies-via-constructor, keep-parallel-apis-structurally-aligned, leaf-objects-render-as-cards, log-fire-and-forget-rejections, named-durations-and-budgets, namespace-export-with-internal-hiding, no-env-vars-in-low-level-modules, no-impossible-state-handling, no-invented-theme-tokens, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, no-unused-new-api, operations-resolve-database-from-service, reactive-state-via-atom-bridge, repo-scripts-are-typescript-on-bun, stable-component-for-optional-content, story-for-new-ui-component, structured-logging-not-console, use-context-scoped-cancellation, workaround-is-documented-and-removable]
reviewId: c2337ae35dc
---

_3 error(s), 92 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- c2337ae35dc-1 - ignored:false-positive - repo-scripts-are-typescript-on-bun - .github/workflows/check.yml:563
- c2337ae35dc-2 - ignored:pre-existing - named-durations-and-budgets - packages/apps/composer-app/src/playwright/perf-projects.spec.ts:97
- c2337ae35dc-3 - ignored:false-positive - no-unused-new-api - packages/common/qa/src/demos.ts:22
- c2337ae35dc-4 - ignored:false-positive - namespace-export-with-internal-hiding - packages/common/qa/src/index.ts:1
- c2337ae35dc-5 - ignored:false-positive - no-try-catch-in-effect-code - packages/common/qa/src/node/context.ts:42
- c2337ae35dc-6 - ignored:false-positive - no-try-catch-in-effect-code - packages/common/qa/src/node/push.ts:107
- c2337ae35dc-7 - resolved - errors-extend-base-error - packages/common/qa/src/node/read-command.ts:31
- c2337ae35dc-8 - resolved - effect-fn-not-hand-wrapped-gen - packages/common/qa/src/node/read-command.ts:86
- c2337ae35dc-9 - ignored:intentional - structured-logging-not-console - packages/common/qa/src/node/read-command.ts:224
- c2337ae35dc-10 - resolved - effect-fn-not-hand-wrapped-gen - packages/common/qa/src/node/read.ts:112
- c2337ae35dc-11 - ignored:intentional - structured-logging-not-console - packages/common/qa/src/node/vitest-reporter.ts:85
- c2337ae35dc-12 - ignored:intentional - named-durations-and-budgets - packages/common/qa/src/testing/seed.ts:278
- c2337ae35dc-13 - ignored:pre-existing - error-messages-carry-context - packages/common/test-utils/src/playwright.ts:56
- c2337ae35dc-14 - ignored:pre-existing - workaround-is-documented-and-removable - packages/common/test-utils/src/playwright.ts:175
- c2337ae35dc-15 - ignored:pre-existing - structured-logging-not-console - packages/common/test-utils/src/playwright.ts:249
- c2337ae35dc-16 - ignored:pre-existing - log-fire-and-forget-rejections - packages/common/test-utils/src/playwright.ts:273
- c2337ae35dc-17 - ignored:false-positive - namespace-export-with-internal-hiding - packages/core/compute/compute/src/index.ts:1
- c2337ae35dc-18 - ignored:false-positive - keep-parallel-apis-structurally-aligned - packages/e2e/blade-runner/src/qa-report.ts:42
- c2337ae35dc-19 - ignored:pre-existing - errors-extend-base-error - packages/e2e/blade-runner/src/spec/edge-join-latency/plan.ts:142
- c2337ae35dc-20 - ignored:pre-existing - use-context-scoped-cancellation - packages/e2e/blade-runner/src/spec/edge-join-latency/plan.ts:178
- c2337ae35dc-21 - ignored:intentional - no-env-vars-in-low-level-modules - packages/e2e/perf-harness/src/score/bundle.ts:243
- c2337ae35dc-22 - ignored:pre-existing - no-try-catch-in-effect-code - packages/e2e/perf-harness/src/score/run.ts:59
- c2337ae35dc-23 - ignored:pre-existing - structured-logging-not-console - packages/e2e/perf-harness/src/score/run.ts:156
- c2337ae35dc-24 - ignored:pre-existing - no-env-vars-in-low-level-modules - packages/e2e/perf-harness/src/stage.ts:118
- c2337ae35dc-25 - ignored:pre-existing - log-fire-and-forget-rejections - packages/e2e/perf-harness/src/stage.ts:214
- c2337ae35dc-26 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:28
- c2337ae35dc-27 - ignored:pre-existing - inject-dependencies-via-constructor - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:39
- c2337ae35dc-28 - ignored:pre-existing - use-context-scoped-cancellation - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:90
- c2337ae35dc-29 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:101
- c2337ae35dc-30 - ignored:pre-existing - leaf-objects-render-as-cards - packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:487
- c2337ae35dc-31 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-qa/src/capabilities/app-graph-builder.test.ts:60
- c2337ae35dc-32 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:22
- c2337ae35dc-33 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:53
- c2337ae35dc-34 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Commits/SuspectLabel.tsx:20
- c2337ae35dc-35 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.stories.tsx:22
- c2337ae35dc-36 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-qa/src/components/Dashboard/Live.stories.tsx:60
- c2337ae35dc-37 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Dashboard/Reading.tsx:38
- c2337ae35dc-38 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/Dashboard/Reading.tsx:50
- c2337ae35dc-39 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Dashboard/Updated.tsx:23
- c2337ae35dc-40 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/DashboardControls/DashboardControls.tsx:61
- c2337ae35dc-41 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/Demos/DemoPlayer.tsx:62
- c2337ae35dc-42 - ignored:intentional - empty-container-uses-empty - packages/plugins/plugin-qa/src/components/Demos/DemoPlayer.tsx:74
- c2337ae35dc-43 - ignored:intentional - leaf-objects-render-as-cards - packages/plugins/plugin-qa/src/components/Demos/Demos.tsx:124
- c2337ae35dc-44 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/Demos/Demos.tsx:124
- c2337ae35dc-45 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/NodeLabel/NodeLabel.tsx:31
- c2337ae35dc-46 - ignored:intentional - leaf-objects-render-as-cards - packages/plugins/plugin-qa/src/components/Overview/Overview.tsx:206
- c2337ae35dc-47 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Overview/RunColumns.tsx:42
- c2337ae35dc-48 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/Overview/RunMark.tsx:13
- c2337ae35dc-49 - ignored:intentional - empty-container-uses-empty - packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:37
- c2337ae35dc-50 - ignored:intentional - collections-use-standard-containers - packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:147
- c2337ae35dc-51 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:147
- c2337ae35dc-52 - ignored:intentional - leaf-objects-render-as-cards - packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:223
- c2337ae35dc-53 - ignored:intentional - no-sleep-in-test - packages/plugins/plugin-qa/src/components/queries.test.ts:30
- c2337ae35dc-54 - ignored:intentional - atom-lifetime-bound-to-owner - packages/plugins/plugin-qa/src/components/queries.ts:58
- c2337ae35dc-55 - ignored:intentional - atom-family-keys - packages/plugins/plugin-qa/src/components/queries.ts:71
- c2337ae35dc-56 - ignored:intentional - no-module-level-object-caches - packages/plugins/plugin-qa/src/components/queries.ts:71
- c2337ae35dc-57 - ignored:intentional - atom-lifetime-bound-to-owner - packages/plugins/plugin-qa/src/components/Results/Results.stories.tsx:61
- c2337ae35dc-58 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTable/CellTooltip.tsx:99
- c2337ae35dc-59 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/ResultsTable/GridCell.tsx:17
- c2337ae35dc-60 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTable/GridCell.tsx:64
- c2337ae35dc-61 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTable/GridFooter.tsx:27
- c2337ae35dc-62 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTable/GridHeader.tsx:59
- c2337ae35dc-63 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTable/GridRow.tsx:79
- c2337ae35dc-64 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTable/ResultsTable.tsx:72
- c2337ae35dc-65 - ignored:intentional - containers-share-core-hooks - packages/plugins/plugin-qa/src/components/ResultsTable/ResultsTable.tsx:204
- c2337ae35dc-66 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/RunChart/TrendHeadline.tsx:33
- c2337ae35dc-67 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/Sparkline/Sparkline.tsx:35
- c2337ae35dc-68 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:14
- c2337ae35dc-69 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:23
- c2337ae35dc-70 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:92
- c2337ae35dc-71 - ignored:false-positive - leaf-objects-render-as-cards - packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:116
- c2337ae35dc-72 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/BudgetList.tsx:70
- c2337ae35dc-73 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/BudgetMark.tsx:22
- c2337ae35dc-74 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/CommitTimeline.tsx:132
- c2337ae35dc-75 - ignored:false-positive - no-impossible-state-handling - packages/plugins/plugin-qa/src/components/TestDetail/detail.test.ts:46
- c2337ae35dc-76 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/DetailFrame.tsx:19
- c2337ae35dc-77 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/HistoryChart.tsx:89
- c2337ae35dc-78 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/MetricCharts.tsx:28
- c2337ae35dc-79 - ignored:false-positive - no-invented-theme-tokens - packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:12
- c2337ae35dc-80 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:26
- c2337ae35dc-81 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/Section.tsx:11
- c2337ae35dc-82 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TestDetail/StageTimeline.tsx:57
- c2337ae35dc-83 - ignored:false-positive - named-durations-and-budgets - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:76
- c2337ae35dc-84 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:172
- c2337ae35dc-85 - ignored:intentional - collections-use-standard-containers - packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.tsx:340
- c2337ae35dc-86 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/TestDetail/TestDetailPanel.tsx:114
- c2337ae35dc-87 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/TrendLine/TrendLine.tsx:38
- c2337ae35dc-88 - ignored:false-positive - keep-parallel-apis-structurally-aligned - packages/plugins/plugin-qa/src/connection.ts:23
- c2337ae35dc-89 - ignored:false-positive - bounded-live-state - packages/plugins/plugin-qa/src/connection.ts:32
- c2337ae35dc-90 - ignored:intentional - inject-dependencies-via-constructor - packages/plugins/plugin-qa/src/connection.ts:32
- c2337ae35dc-91 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-qa/src/containers/DashboardArticle/DashboardArticle.tsx:61
- c2337ae35dc-92 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/stories/Deck.stories.tsx:63
- c2337ae35dc-93 - ignored:intentional - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/stories/Deck.tsx:114
- c2337ae35dc-94 - ignored:intentional - use-context-scoped-cancellation - packages/plugins/plugin-qa/src/testing/recording.ts:36
- c2337ae35dc-95 - ignored:false-positive - flat-layer-composition - packages/reflect/deus/src/cli/cli.test.ts:34

## Issues

# WARN c2337ae35dc-1 repo-scripts-are-typescript-on-bun `.github/workflows/check.yml:563`

System One judges this a likely violation of `repo-scripts-are-typescript-on-bun` (New repo scripts are TypeScript run with Bun), p=0.90. This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-2 named-durations-and-budgets `packages/apps/composer-app/src/playwright/perf-projects.spec.ts:97`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.84. The likeliest place is lines 97-103 (`const ASSISTANT_TIMEOUT = 300_000;`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-3 no-unused-new-api `packages/common/qa/src/demos.ts:22`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 22-28 (`export const takePage = <Item>(items: readonly Item[], limit: number, started...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-4 namespace-export-with-internal-hiding `packages/common/qa/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.93. The likeliest place is lines 1-12 (`export * from './commits.ts';`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-5 no-try-catch-in-effect-code `packages/common/qa/src/node/context.ts:42`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 42-55 (`const readPullRequest = (eventPath: string | undefined): { number: number; sh...`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-6 no-try-catch-in-effect-code `packages/common/qa/src/node/push.ts:107`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.86. The likeliest place is lines 107-118 (`export const collect = ({ workspaceRoot, env, warn }: CollectOptions): Collec...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c2337ae35dc-7 errors-extend-base-error `packages/common/qa/src/node/read-command.ts:31`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.97. The likeliest place is lines 31-48 (`export type ReadCommandOptions = {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-8 effect-fn-not-hand-wrapped-gen `packages/common/qa/src/node/read-command.ts:86`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 86-97 (`const status = (query: Query) =>`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-9 structured-logging-not-console `packages/common/qa/src/node/read-command.ts:224`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 224-238 (`export const read = async (options: ReadCommandOptions): Promise<number> => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-10 effect-fn-not-hand-wrapped-gen `packages/common/qa/src/node/read.ts:112`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 112-123 (`export const readBeginning = (client: QaService.Reader, { testId: id, entries...`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-11 structured-logging-not-console `packages/common/qa/src/node/vitest-reporter.ts:85`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 85-90 (`console.warn(`qa: could not write results: ${error instanceof Error ? error.m...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-12 named-durations-and-budgets `packages/common/qa/src/testing/seed.ts:278`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.80. The likeliest place is lines 278-289 (`export const seedDemo = (reports: readonly RunReport[]): RunReport => {`, location confidence 0.19). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-13 error-messages-carry-context `packages/common/test-utils/src/playwright.ts:56`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.86. The likeliest place is lines 56-67 (`export const e2ePreset = (testDir: string): PlaywrightTestConfig => {`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-14 workaround-is-documented-and-removable `packages/common/test-utils/src/playwright.ts:175`

System One judges this a likely violation of `workaround-is-documented-and-removable` (A workaround names its proper fix, its owner, and when it can be deleted), p=0.84. The likeliest place is lines 175-186 (`const webKitLaunchEnv = (workspaceRoot: string): Record<string, string> => {`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-15 structured-logging-not-console `packages/common/test-utils/src/playwright.ts:249`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.88. The likeliest place is lines 249-260 (`page.on('pageerror', async (error) => {`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-16 log-fire-and-forget-rejections `packages/common/test-utils/src/playwright.ts:273`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.85. The likeliest place is lines 273-284 (`}`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-17 namespace-export-with-internal-hiding `packages/core/compute/compute/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.84. The likeliest place is lines 1-12 (`export * from './trajectory/index.ts';`, location confidence 0.98). Judged with added `imports, public-api, siblings` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-18 keep-parallel-apis-structurally-aligned `packages/e2e/blade-runner/src/qa-report.ts:42`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.82. The likeliest place is lines 42-54 (`export const writeQaReport = (name: string, outcome: PlanOutcome): void => {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c2337ae35dc-19 errors-extend-base-error `packages/e2e/blade-runner/src/spec/edge-join-latency/plan.ts:142`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.96. The likeliest place is lines 142-156 (`class AgentProvisioningError extends Error {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-20 use-context-scoped-cancellation `packages/e2e/blade-runner/src/spec/edge-join-latency/plan.ts:178`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.83. The likeliest place is lines 178-192 (`}`, location confidence 0.37). Judged with added `diff, imports` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-21 no-env-vars-in-low-level-modules `packages/e2e/perf-harness/src/score/bundle.ts:243`

System One judges this a likely violation of `no-env-vars-in-low-level-modules` (A low-level module reads its config from constructor params, never the environment), p=0.90. The likeliest place is lines 243-254 (`} catch {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-22 no-try-catch-in-effect-code `packages/e2e/perf-harness/src/score/run.ts:59`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.82. The likeliest place is lines 59-70 (`export const readStageEvents = (dir: string, flow: string): StageEvent[] =>`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-23 structured-logging-not-console `packages/e2e/perf-harness/src/score/run.ts:156`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.95. The likeliest place is lines 156-167 (`const measurements = [...toMeasurements(events, measure), ...extraMeasurement...`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-24 no-env-vars-in-low-level-modules `packages/e2e/perf-harness/src/stage.ts:118`

System One judges this a likely violation of `no-env-vars-in-low-level-modules` (A low-level module reads its config from constructor params, never the environment), p=0.81. The likeliest place is lines 118-129 (`export class StageRunner {`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-25 log-fire-and-forget-rejections `packages/e2e/perf-harness/src/stage.ts:214`

System One judges this a likely violation of `log-fire-and-forget-rejections` (A fire-and-forget promise logs its rejection, never swallows it), p=0.90. The likeliest place is lines 214-225 (`.catch(() => undefined);`, location confidence 0.74). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-26 no-module-level-object-caches `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:28`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.85. The likeliest place is lines 28-38 (`type Entry = {`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-27 inject-dependencies-via-constructor `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:39`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.82. The likeliest place is lines 39-48 (`const getEntry = (id: string): Entry => {`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-28 use-context-scoped-cancellation `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:90`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.87. The likeliest place is lines 90-100 (`const release = (id: string, entry: Entry) =>`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-29 reactive-state-via-atom-bridge `packages/plugins/plugin-autocue/src/components/BundleSession/BundleSession.ts:101`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.93. The likeliest place is lines 101-112 (`export const useBundleSession = (id: string, url: string | undefined) => {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-30 leaf-objects-render-as-cards `packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:487`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.85. The likeliest place is lines 487-498 (`draggable={editable}`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-31 operations-resolve-database-from-service `packages/plugins/plugin-qa/src/capabilities/app-graph-builder.test.ts:60`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.91. The likeliest place is lines 60-71 (`expect(await childrenOf(group)).toEqual([]);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-32 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.95. The likeliest place is lines 22-33 (`export const CommitText = ({ commit, repository, classNames }: CommitTextProp...`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-33 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/Commits/CommitText.tsx:53`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.86. The likeliest place is lines 53-65 (`export const RunCommit = ({ source, classNames }: RunCommitProps) => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-34 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Commits/SuspectLabel.tsx:20`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.94. The likeliest place is lines 20-31 (`export const SuspectLabel = ({ suspects, repository }: SuspectLabelProps) => {`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-35 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.stories.tsx:22`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 22-33 (`const Navigable = ({ start = 'overview' }: { start?: Design }) => {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-36 consistent-file-naming-within-folder `packages/plugins/plugin-qa/src/components/Dashboard/Live.stories.tsx:60`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 60-71 (`const meta: Meta<typeof LiveStory> = {`, location confidence 0.43). Judged with added `package, siblings` context after a first pass of 0.74. This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-37 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Dashboard/Reading.tsx:38`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.90. The likeliest place is lines 38-49 (`export const Reading = <A, E>({ atom, title, describe, children }: ReadingPro...`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-38 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/Dashboard/Reading.tsx:50`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.86. The likeliest place is lines 50-61 (`if (read) {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-39 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Dashboard/Updated.tsx:23`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.82. The likeliest place is lines 23-34 (`export const Updated = ({ at, refreshing, problem, onRefresh }: UpdatedProps)...`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-40 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/DashboardControls/DashboardControls.tsx:61`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.91. The likeliest place is lines 61-72 (`export const DashboardControls = ({ matrix, view, onViewChange, end }: Dashbo...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-41 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/Demos/DemoPlayer.tsx:62`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 62-73 (`)}`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-42 empty-container-uses-empty `packages/plugins/plugin-qa/src/components/Demos/DemoPlayer.tsx:74`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.93. The likeliest place is lines 74-85 (`<Icon.Icon icon='ph--video-camera-slash--regular' classNames='shrink-0' />`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-43 leaf-objects-render-as-cards `packages/plugins/plugin-qa/src/components/Demos/Demos.tsx:124`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.82. The likeliest place is lines 124-135 (`>`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-44 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/Demos/Demos.tsx:124`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 124-135 (`>`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-45 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/NodeLabel/NodeLabel.tsx:31`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.80. The likeliest place is lines 31-38 (`export const KindIcon = ({ kind }: { kind: TestKind }) => {`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-46 leaf-objects-render-as-cards `packages/plugins/plugin-qa/src/components/Overview/Overview.tsx:206`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.90. The likeliest place is lines 206-217 (`return position ? (`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-47 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Overview/RunColumns.tsx:42`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.84. The likeliest place is lines 42-53 (`export const RunColumns = ({`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-48 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/Overview/RunMark.tsx:13`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.86. The likeliest place is lines 13-24 (`export const StatusBlock = ({ status }: { status: TestStatus | undefined }) => {`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-49 empty-container-uses-empty `packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:37`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.84. The likeliest place is lines 37-48 (`export const Calm = ({ children }: PropsWithChildren) => (`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-50 collections-use-standard-containers `packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:147`

System One judges this a likely violation of `collections-use-standard-containers` (A collection of objects renders in a standard container — list, masonry, kanban, or canvas), p=0.90. The likeliest place is lines 147-158 (`export const Trends = ({ lines, context: { matrix, selectedRun, onSelect } }:...`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-51 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:147`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.86. The likeliest place is lines 147-158 (`export const Trends = ({ lines, context: { matrix, selectedRun, onSelect } }:...`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-52 leaf-objects-render-as-cards `packages/plugins/plugin-qa/src/components/Overview/tiles.tsx:223`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.84. The likeliest place is lines 223-234 (`<Listbox.Viewport>`, location confidence 0.22). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-53 no-sleep-in-test `packages/plugins/plugin-qa/src/components/queries.test.ts:30`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.92. The likeliest place is lines 30-41 (`describe('queriesOf', () => {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-54 atom-lifetime-bound-to-owner `packages/plugins/plugin-qa/src/components/queries.ts:58`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.97. The likeliest place is lines 58-70 (`selection: Atom.family((_design: Design) => Atom.make<Selection | undefined>(...`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-55 atom-family-keys `packages/plugins/plugin-qa/src/components/queries.ts:71`

System One judges this a likely violation of `atom-family-keys` (Key atom families by one structural tuple and by identity, never a family of families), p=0.80. The likeliest place is lines 71-76 (`const byClient = new WeakMap<QaService.Reader, Queries>();`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-56 no-module-level-object-caches `packages/plugins/plugin-qa/src/components/queries.ts:71`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.95. The likeliest place is lines 71-76 (`const byClient = new WeakMap<QaService.Reader, Queries>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-57 atom-lifetime-bound-to-owner `packages/plugins/plugin-qa/src/components/Results/Results.stories.tsx:61`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.83. The likeliest place is lines 61-72 (`const DefaultStory = ({`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-58 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTable/CellTooltip.tsx:99`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 99-110 (`export const CellTooltip = ({ viewportRef, matrix, rows, columns }: CellToolt...`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-59 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/ResultsTable/GridCell.tsx:17`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.80. The likeliest place is lines 17-35 (`const HEAT: Record<Heat, string> = {`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-60 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTable/GridCell.tsx:64`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.84. The likeliest place is lines 64-75 (`export const CellContent = ({ cell, measure, typical, metrics, showSkipped }:...`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-61 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTable/GridFooter.tsx:27`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 27-38 (`export const GridFooter = ({ matrix, tests, statuses, noMetrics }: GridFooter...`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-62 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTable/GridHeader.tsx:59`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.89. The likeliest place is lines 59-70 (`export const GridHeader = ({`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-63 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTable/GridRow.tsx:79`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.91. The likeliest place is lines 79-90 (`export const GridRow = memo(`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-64 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTable/ResultsTable.tsx:72`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.89. The likeliest place is lines 72-83 (`export const ResultsTable = ({`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-65 containers-share-core-hooks `packages/plugins/plugin-qa/src/components/ResultsTable/ResultsTable.tsx:204`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.93. The likeliest place is lines 204-215 (`if (event.target !== event.currentTarget) {`, location confidence 0.25). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-66 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/RunChart/TrendHeadline.tsx:33`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.81. The likeliest place is lines 33-44 (`export const TrendHeadline = ({ runs, points, info, size = 'md' }: TrendHeadl...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-67 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/Sparkline/Sparkline.tsx:35`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 35-46 (`export const Sparkline = ({`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-68 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:14`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.88. The likeliest place is lines 14-22 (`const PRESENTATION: Record<TestStatus, { icon: string; classNames: string }> = {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-69 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/StatusMark/StatusMark.tsx:23`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.94. The likeliest place is lines 23-34 (`export const StatusMark = ({ status, size = 'sm' }: StatusMarkProps) => {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-70 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:92`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 92-103 (`export const Artifacts = ({ artifacts, stages = [] }: ArtifactsProps) => {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-71 leaf-objects-render-as-cards `packages/plugins/plugin-qa/src/components/TestDetail/Artifacts.tsx:116`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.88. The likeliest place is lines 116-127 (`</Listbox.Item>`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-72 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/BudgetList.tsx:70`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 70-81 (`export const BudgetList = ({ label, rows, onSelectStage }: BudgetListProps) => {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-73 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/BudgetMark.tsx:22`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.86. The likeliest place is lines 22-33 (`export const BudgetMark = ({ state }: BudgetMarkProps) => {`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-74 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/CommitTimeline.tsx:132`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.81. The likeliest place is lines 132-143 (`export const CommitTimeline = ({`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-75 no-impossible-state-handling `packages/plugins/plugin-qa/src/components/TestDetail/detail.test.ts:46`

System One judges this a likely violation of `no-impossible-state-handling` (Fail hard on states the types already exclude), p=0.80. The likeliest place is lines 46-53 (`expect(viewOf(history, detail, history.entries[1].run.run.id)?.test).toBeUnde...`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-76 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/DetailFrame.tsx:19`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.84. The likeliest place is lines 19-30 (`export const DetailFrame = ({ heading, actions, onClose, children }: DetailFr...`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-77 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/HistoryChart.tsx:89`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.83. The likeliest place is lines 89-100 (`export const HistoryChart = ({ label, points, info, selectedId, onSelect, onH...`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-78 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/MetricCharts.tsx:28`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 28-39 (`export const MetricCharts = ({ entries, metrics, stage, selectedId, onSelectR...`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-79 no-invented-theme-tokens `packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:12`

System One judges this a likely violation of `no-invented-theme-tokens` (Color classes come from the theme's custom properties, never from a guess), p=0.85. The likeliest place is lines 12-17 (`const PRESENTATION: Record<NoticeTone, { icon: string; border: string; text: ...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-80 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/Notice.tsx:26`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.89. The likeliest place is lines 26-37 (`export const Notice = ({ tone = 'neutral', title, alert, children }: NoticePr...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-81 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/Section.tsx:11`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 11-22 (`export const Section = ({ title, aside, children }: SectionProps) => {`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-82 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TestDetail/StageTimeline.tsx:57`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.82. The likeliest place is lines 57-68 (`export const StageTimeline = ({ stages, reported, history, selected, onSelect...`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-83 named-durations-and-budgets `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:76`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.83. The likeliest place is lines 76-87 (`const recordVideo = Effect.callback<string>((resume) => {`, location confidence 0.61). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-84 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.stories.tsx:172`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.83. The likeliest place is lines 172-181 (`const RecordedStory = (props: DefaultStoryProps) => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-85 collections-use-standard-containers `packages/plugins/plugin-qa/src/components/TestDetail/TestDetail.tsx:340`

System One judges this a likely violation of `collections-use-standard-containers` (A collection of objects renders in a standard container — list, masonry, kanban, or canvas), p=0.81. The likeliest place is lines 340-351 (`{name}`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-86 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/TestDetail/TestDetailPanel.tsx:114`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.84. The likeliest place is lines 114-125 (`runId={runId}`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-87 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/TrendLine/TrendLine.tsx:38`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 38-48 (`export const TrendLine = ({ trend, xOf, yOf, className }: Trend & Scale & { c...`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-88 keep-parallel-apis-structurally-aligned `packages/plugins/plugin-qa/src/connection.ts:23`

System One judges this a likely violation of `keep-parallel-apis-structurally-aligned` (Give parallel modules and methods the same signature shape), p=0.80. The likeliest place is lines 23-31 (`export const getEndpoint = ({`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# ERROR c2337ae35dc-89 bounded-live-state `packages/plugins/plugin-qa/src/connection.ts:32`

System One judges this a likely violation of `bounded-live-state` (Every collection of live entities has an explicit upper bound), p=0.83. The likeliest place is lines 32-42 (`export const clientOf = ({ url, token }: QaService.ClientOptions): QaService....`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-90 inject-dependencies-via-constructor `packages/plugins/plugin-qa/src/connection.ts:32`

System One judges this a likely violation of `inject-dependencies-via-constructor` (Take shared collaborators once, not per-method), p=0.91. The likeliest place is lines 32-42 (`export const clientOf = ({ url, token }: QaService.ClientOptions): QaService....`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-91 stable-component-for-optional-content `packages/plugins/plugin-qa/src/containers/DashboardArticle/DashboardArticle.tsx:61`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.84. The likeliest place is lines 61-72 (`<Suspense fallback={<DashboardLoading />}>`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-92 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/stories/Deck.stories.tsx:63`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 63-74 (`const Words = () => (`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-93 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/stories/Deck.tsx:114`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 114-125 (`export const ScreenshotSlide = ({ src, alt, tall, notes }: ScreenshotSlidePro...`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-94 use-context-scoped-cancellation `packages/plugins/plugin-qa/src/testing/recording.ts:36`

System One judges this a likely violation of `use-context-scoped-cancellation` (Schedule timeouts through the ctx-aware scheduler), p=0.87. The likeliest place is lines 36-47 (`export const recordVideo = (chapters: readonly string[]) =>`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN c2337ae35dc-95 flat-layer-composition `packages/reflect/deus/src/cli/cli.test.ts:34`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 34-50 (`const run = (args: string[], env: Record<string, string> = {}) => {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Why the open findings were dismissed

- Styling, card, list and empty-state rules in `plugin-qa`: dense dashboards draw marks, tiles and grid rows that the standard containers do not have; the parts are shown in the stories of the components that own them.
- `keepAlive` and the `WeakMap` in `queries.ts`: a selection must outlive its view, and the client that owns the queries is the key.
- `queries.test.ts`: the registry drops an atom in a real macrotask, which a test clock does not reach.
- `structured-logging-not-console` in the `qa` command: standard output is what the command is for.

### System One pass

- model: jev-latest
- base for context: `d57c4d202a5f26925fd5d7bb84c0cc52d5246c8c`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 95 violations written to fragments, 1119 uncertain, 7132 clean, 0 unanswered
- left for an agentic reviewer: 164 batch(es)

```text
requests: 3330 (658 verdicts re-asked with context the model requested)
estimated input tokens: 19685103
billed input tokens: 18525281 (cost $0.7781)
measured chars per token: 3.19
```
