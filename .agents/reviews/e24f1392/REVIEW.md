---
branch: dm/eloquent-darwin-n9x3ud
commit: e24f1392165782473305840237503a14e472f604
base: 16c16c7abff4978b03948b35bde784c7edf5744b
mode: fast
createdAt: 2026-12-02T12:26:01.980Z
isFinalized: true
groups: 529
rules: [design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, effect-requirement-type-not-erased, empty-container-uses-empty, error-messages-carry-context, extract-non-rendering-logic-from-component, import-as-namespace-is-all-or-nothing, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-bare-ref-schema-alias, no-casts, no-hand-rolled-lists, no-styling-wrapper-divs, no-unused-new-api, one-changeset-per-pr, one-test-suite-per-module, operations-resolve-database-from-service, retries-via-schedule-with-evidence, reuse-existing-mechanism, reuse-shared-test-layer, scope-multi-tenant-queries-by-space, stable-component-for-optional-content, story-for-new-ui-component, structured-logging-not-console, subscribe-where-you-read, test-asserts-real-behavior]
reviewId: e24f1392
---

_3 error(s), 49 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- e24f1392-1 - resolved - one-changeset-per-pr - .changeset/finance-model-dashboard.md:1
- e24f1392-2 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/analytics/index.ts:1
- e24f1392-3 - ignored - no-unused-new-api - packages/plugins/plugin-finance/src/components/index.ts:1
- e24f1392-4 - resolved - story-for-new-ui-component - packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:31
- e24f1392-5 - resolved - no-hand-rolled-lists - packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:55
- e24f1392-6 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:257
- e24f1392-7 - resolved - empty-container-uses-empty - packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:461
- e24f1392-8 - resolved - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:473
- e24f1392-9 - ignored - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/components/TradingViewChart/TradingViewChart.stories.tsx:23
- e24f1392-10 - ignored - no-casts - packages/plugins/plugin-finance/src/containers/index.ts:1
- e24f1392-11 - ignored - no-unused-new-api - packages/plugins/plugin-finance/src/containers/index.ts:1
- e24f1392-12 - ignored - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:86
- e24f1392-13 - resolved - subscribe-where-you-read - packages/plugins/plugin-finance/src/containers/PortfolioArticle/PortfolioArticle.tsx:59
- e24f1392-14 - ignored - namespace-brand-key-prefixing - packages/plugins/plugin-finance/src/errors.ts:14
- e24f1392-15 - ignored - namespace-export-with-internal-hiding - packages/plugins/plugin-finance/src/index.ts:1
- e24f1392-16 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/index.ts:1
- e24f1392-17 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/ledger/index.ts:1
- e24f1392-18 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/ledger/Ledger.ts:48
- e24f1392-19 - ignored - scope-multi-tenant-queries-by-space - packages/plugins/plugin-finance/src/operations/add-transactions.ts:18
- e24f1392-20 - resolved - one-test-suite-per-module - packages/plugins/plugin-finance/src/operations/operations.test.ts:69
- e24f1392-21 - ignored - reuse-existing-mechanism - packages/plugins/plugin-finance/src/services/instrument.ts:10
- e24f1392-22 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/skills/index.ts:1
- e24f1392-23 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/sources/ingest.ts:65
- e24f1392-24 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/store/finance-space.ts:62
- e24f1392-25 - ignored - test-asserts-real-behavior - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:179
- e24f1392-26 - ignored - structured-logging-not-console - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:251
- e24f1392-27 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-finance/src/testing/seed.ts:18
- e24f1392-28 - ignored - namespace-export-with-internal-hiding - packages/plugins/plugin-google/src/index.ts:1
- e24f1392-29 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-google/src/index.ts:1
- e24f1392-30 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-ibkr/src/capabilities/app-graph-builder.ts:105
- e24f1392-31 - ignored - extract-non-rendering-logic-from-component - packages/plugins/plugin-ibkr/src/components/ReportSections/ReportSections.tsx:159
- e24f1392-32 - ignored - no-casts - packages/plugins/plugin-ibkr/src/containers/index.ts:1
- e24f1392-33 - ignored - no-unused-new-api - packages/plugins/plugin-ibkr/src/containers/PortfolioReports/index.ts:1
- e24f1392-34 - resolved - subscribe-where-you-read - packages/plugins/plugin-ibkr/src/containers/PortfolioReports/PortfolioReports.tsx:33
- e24f1392-35 - resolved - stable-component-for-optional-content - packages/plugins/plugin-ibkr/src/containers/PortfolioReports/PortfolioReports.tsx:69
- e24f1392-36 - ignored - namespace-brand-key-prefixing - packages/plugins/plugin-ibkr/src/errors.ts:15
- e24f1392-37 - resolved - one-test-suite-per-module - packages/plugins/plugin-ibkr/src/operations/operations.test.ts:63
- e24f1392-38 - resolved - reuse-shared-test-layer - packages/plugins/plugin-ibkr/src/operations/operations.test.ts:338
- e24f1392-39 - resolved - no-casts - packages/plugins/plugin-ibkr/src/operations/operations.test.ts:364
- e24f1392-40 - resolved - effect-requirement-type-not-erased - packages/plugins/plugin-ibkr/src/operations/operations.test.ts:364
- e24f1392-41 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-ibkr/src/operations/portfolio.ts:16
- e24f1392-42 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ibkr/src/types/IbkrLegacy.ts:1
- e24f1392-43 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:13
- e24f1392-44 - resolved - no-bare-ref-schema-alias - packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:34
- e24f1392-45 - ignored - effect-fn-not-hand-wrapped-gen - packages/stories/stories-finance/src/bank-notifications/cli.ts:51
- e24f1392-46 - ignored - namespace-brand-key-prefixing - packages/stories/stories-finance/src/bank-notifications/pipeline.ts:163
- e24f1392-47 - resolved - namespace-export-with-internal-hiding - packages/stories/stories-finance/src/index.ts:1
- e24f1392-48 - ignored - error-messages-carry-context - packages/stories/stories-finance/src/testing/prompt.ts:9
- e24f1392-49 - ignored - retries-via-schedule-with-evidence - packages/stories/stories-finance/src/testing/prompt.ts:66
- e24f1392-50 - ignored - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:98
- e24f1392-51 - ignored - no-styling-wrapper-divs - packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:214
- e24f1392-52 - ignored - extract-non-rendering-logic-from-component - packages/ui/react-ui-plot/src/components/Plot/Plot.tsx:120

## Issues

# WARN e24f1392-1 one-changeset-per-pr `.changeset/finance-model-dashboard.md:1`

System One judges this a likely violation of `one-changeset-per-pr` (A PR carries at most one changeset, and none for a chore), p=0.96. This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-2 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/analytics/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.88. The likeliest place is lines 1-6 (`export * as Analytics from './Analytics.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-3 no-unused-new-api `packages/plugins/plugin-finance/src/components/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 1-8 (`export * from './FundamentalsPanel/index.ts';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.63. This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-4 story-for-new-ui-component `packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:31`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.87. The likeliest place is lines 31-42 (`export const FilterPopover = ({ label, icon, options, testId, onChange, reset...`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-5 no-hand-rolled-lists `packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:55`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.87. The likeliest place is lines 55-66 (`<Popover.Title>{label}</Popover.Title>`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-6 no-styling-wrapper-divs `packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:257`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 257-268 (`<div className='grid gap-4 sm:grid-cols-2'>`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-7 empty-container-uses-empty `packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:461`

System One judges this a likely violation of `empty-container-uses-empty` (A container with nothing to show renders `Status.Empty`, not a hand-styled message), p=0.88. The likeliest place is lines 461-472 (`}`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-8 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:473`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.86. The likeliest place is lines 473-485 (`classNames='h-[20rem]'`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-9 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/components/TradingViewChart/TradingViewChart.stories.tsx:23`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.82. The likeliest place is lines 23-26 (`export const Advanced: Story = {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e24f1392-10 no-casts `packages/plugins/plugin-finance/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.87. The likeliest place is lines 1-10 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-11 no-unused-new-api `packages/plugins/plugin-finance/src/containers/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.85. The likeliest place is lines 1-10 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-12 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:86`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.84. The likeliest place is lines 86-97 (`<Card.Row>`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-13 subscribe-where-you-read `packages/plugins/plugin-finance/src/containers/PortfolioArticle/PortfolioArticle.tsx:59`

System One judges this a likely violation of `subscribe-where-you-read` (Reading an ECHO object or a ref in render requires a subscription), p=0.80. The likeliest place is lines 59-70 (`export const PortfolioArticle = ({ role, subject, attendableId }: PortfolioAr...`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-14 namespace-brand-key-prefixing `packages/plugins/plugin-finance/src/errors.ts:14`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.84. The likeliest place is lines 14-20 (`export class EdgarFetchError extends BaseError.extend('EdgarFetchError', EDGA...`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-15 namespace-export-with-internal-hiding `packages/plugins/plugin-finance/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.88. The likeliest place is lines 1-10 (`export * as FinancePlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-16 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-10 (`export * as FinancePlugin from '#meta';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-17 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/ledger/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-6 (`export * as Ledger from './Ledger.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-18 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/ledger/Ledger.ts:48`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 48-59 (`export const appendNew = <T extends Type.AnyObj>(`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-19 scope-multi-tenant-queries-by-space `packages/plugins/plugin-finance/src/operations/add-transactions.ts:18`

System One judges this a likely violation of `scope-multi-tenant-queries-by-space` (Every space-scoped query and key leads with spaceId), p=0.81. The likeliest place is lines 18-29 (`const instrumentFor = Effect.fn(function* (symbol: string, exchange: string |...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-20 one-test-suite-per-module `packages/plugins/plugin-finance/src/operations/operations.test.ts:69`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.88. The likeliest place is lines 69-80 (`describe('Finance operations', () => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-21 reuse-existing-mechanism `packages/plugins/plugin-finance/src/services/instrument.ts:10`

System One judges this a likely violation of `reuse-existing-mechanism` (Extend an existing mechanism instead of adding a parallel one), p=0.82. The likeliest place is lines 10-13 (`export const foreignKeyEquals = (left: Key.ForeignKey, right: Key.ForeignKey)...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-22 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/skills/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-6 (`export * as FinanceSkill from './FinanceSkill.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-23 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/sources/ingest.ts:65`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 65-76 (`feedName: string,`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-24 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/store/finance-space.ts:62`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 62-72 (`export const feedFor = (source: string): Effect.Effect<Feed.Feed, never, Data...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-25 test-asserts-real-behavior `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:179`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.86. The likeliest place is lines 179-190 (`log(...costReport(events, 0));`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-26 structured-logging-not-console `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:251`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.85. The likeliest place is lines 251-262 (`);`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-27 operations-resolve-database-from-service `packages/plugins/plugin-finance/src/testing/seed.ts:18`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.91. The likeliest place is lines 18-29 (`export const seedSamplePortfolio = async (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-28 namespace-export-with-internal-hiding `packages/plugins/plugin-google/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.89. The likeliest place is lines 1-9 (`export * as Gmail from './Gmail.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-29 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-google/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-9 (`export * as Gmail from './Gmail.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-30 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-ibkr/src/capabilities/app-graph-builder.ts:105`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.89. The likeliest place is lines 105-119 (`const importReport = (portfolio: Finance.Portfolio) =>`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-31 extract-non-rendering-logic-from-component `packages/plugins/plugin-ibkr/src/components/ReportSections/ReportSections.tsx:159`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 159-170 (`useEffect(() => {`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e24f1392-32 no-casts `packages/plugins/plugin-ibkr/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.84. The likeliest place is lines 1-9 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-33 no-unused-new-api `packages/plugins/plugin-ibkr/src/containers/PortfolioReports/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.82. The likeliest place is lines 1-6 (`export { PortfolioReports as default } from './PortfolioReports.tsx';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.65. This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-34 subscribe-where-you-read `packages/plugins/plugin-ibkr/src/containers/PortfolioReports/PortfolioReports.tsx:33`

System One judges this a likely violation of `subscribe-where-you-read` (Reading an ECHO object or a ref in render requires a subscription), p=0.90. The likeliest place is lines 33-44 (`export const PortfolioReports = ({ role, portfolio: subject }: PortfolioRepor...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-35 stable-component-for-optional-content `packages/plugins/plugin-ibkr/src/containers/PortfolioReports/PortfolioReports.tsx:69`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.88. The likeliest place is lines 69-78 (`{report && <SystemButton.Clipboard label={t('copy-xml.label')} value={report....`, location confidence 0.63). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-36 namespace-brand-key-prefixing `packages/plugins/plugin-ibkr/src/errors.ts:15`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.80. The likeliest place is lines 15-20 (`export class IbkrConnectionError extends BaseError.extend('IbkrConnectionErro...`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-37 one-test-suite-per-module `packages/plugins/plugin-ibkr/src/operations/operations.test.ts:63`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.89. The likeliest place is lines 63-74 (`describe('IBKR operations', () => {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-38 reuse-shared-test-layer `packages/plugins/plugin-ibkr/src/operations/operations.test.ts:338`

System One judges this a likely violation of `reuse-shared-test-layer` (Build tests on the project's shared test layer, not a hand-rolled mock), p=0.81. The likeliest place is lines 338-349 (`const operationLayer = (db: Database.Database) =>`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# ERROR e24f1392-39 no-casts `packages/plugins/plugin-ibkr/src/operations/operations.test.ts:364`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.92. The likeliest place is lines 364-374 (`const run = <T>(`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-40 effect-requirement-type-not-erased `packages/plugins/plugin-ibkr/src/operations/operations.test.ts:364`

System One judges this a likely violation of `effect-requirement-type-not-erased` (Propagate an Effect's `R` requirement type; never erase it to `any` or cast around it), p=0.80. The likeliest place is lines 364-374 (`const run = <T>(`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-41 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-ibkr/src/operations/portfolio.ts:16`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.94. The likeliest place is lines 16-25 (`export const resolvePortfolio = (ref: Ref.Ref<Finance.Portfolio> | undefined) =>`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-42 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ibkr/src/types/IbkrLegacy.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.88. The likeliest place is lines 1-20 (`import * as Schema from 'effect/Schema';`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-43 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 13-16 (`import * as Ibkr from './Ibkr.ts';`, location confidence 0.56). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-44 no-bare-ref-schema-alias `packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:34`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.94. The likeliest place is lines 34-37 (`const PortfolioInput = Ref.Ref(Finance.Portfolio).annotate({`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-45 effect-fn-not-hand-wrapped-gen `packages/stories/stories-finance/src/bank-notifications/cli.ts:51`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 51-62 (`const openSpace = (dataRoot: string): Effect.Effect<Database.Database, never,...`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-46 namespace-brand-key-prefixing `packages/stories/stories-finance/src/bank-notifications/pipeline.ts:163`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.81. The likeliest place is lines 163-174 (`candidates.push(`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-47 namespace-export-with-internal-hiding `packages/stories/stories-finance/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.86. The likeliest place is lines 1-10 (`export * from './bank-notifications/classify.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-48 error-messages-carry-context `packages/stories/stories-finance/src/testing/prompt.ts:9`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.88. The likeliest place is lines 9-20 (`export const findPromptEditor = (canvasElement: HTMLElement, timeout: number)...`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-49 retries-via-schedule-with-evidence `packages/stories/stories-finance/src/testing/prompt.ts:66`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.83. The likeliest place is lines 66-80 (`await userEvent.type(editor, text);`, location confidence 0.60). Judged with added `package` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-50 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:98`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.85. The likeliest place is lines 98-101 (`const DefaultStory = ({ data: storyData = data, ...options }: StoryArgs) => (`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-51 no-styling-wrapper-divs `packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:214`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 214-225 (`const SalesStory = () => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN e24f1392-52 extract-non-rendering-logic-from-component `packages/ui/react-ui-plot/src/components/Plot/Plot.tsx:120`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 120-131 (`export const Plot = ({ classNames, data, options }: PlotProps) => {`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `16c16c7abff4978b03948b35bde784c7edf5744b`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 52 violations written to fragments, 771 uncertain, 4588 clean, 0 unanswered
- left for an agentic reviewer: 138 batch(es)

```text
requests: 2189 (516 verdicts re-asked with context the model requested)
estimated input tokens: 12700820
billed input tokens: 11843429 (cost $0.4974)
measured chars per token: 3.22
```

### Resolution notes

- e24f1392-2: `analytics/Analytics.ts` carries the directive, its filename matches, the barrel re-exports it as `Analytics`, and every importer uses `import * as Analytics`; nothing disagrees.
- e24f1392-3: every component the barrel re-exports is imported via `#components` by a plugin-finance container (PortfolioArticle, InstrumentArticle, InstrumentCard).
- e24f1392-9: `h-[480px]` moved unchanged from plugin-ibkr's TradingViewChart story (git mv); pre-existing, and TradingViewChart's own default uses the same value.
- e24f1392-10: `ComponentType<any>` on `lazy()` container exports is the repo-wide pattern (72 plugins' `containers/index.ts`; plugin-ibkr had the same lines before this PR); a surface passes role-specific props the lazy type cannot name.
- e24f1392-11: all three containers are consumed by `capabilities/react-surface.ts` through `#containers`.
- e24f1392-12: `h-[480px]` on the TradingView embed moved unchanged from plugin-ibkr's InstrumentArticle (git mv); pre-existing.
- e24f1392-14: error tags are not brand/annotation keys; bare class-name tags are the repo convention for `BaseError.extend` (e.g. S3Error, AgentError), and these classes moved unchanged from plugin-ibkr/src/errors.ts.
- e24f1392-15: the repo's own `@dxos/rules(dxos-subpath-exports)` lint requires this shape (`export * from './types'` etc. re-exporting directory barrels that each hold one `export * as X`); an explicit `export { X }` or a direct `export * as X from './types/X.ts'` both raise that lint, so the barrel stays as written.
- e24f1392-16: every namespace the barrel surfaces (`Finance`, `FinanceOperation`, `Analytics`, `Ledger`, `FinanceSkill`) comes from a module that carries the directive and matches its name, via the directory barrel the subpath-exports lint requires; nothing disagrees.
- e24f1392-17: `ledger/Ledger.ts` carries the directive, its filename matches, the barrel re-exports it as `Ledger`, and every importer uses `import * as Ledger`; nothing disagrees.
- e24f1392-19: `Database.query` runs against the space-scoped `Database.Service` the operation is invoked with (`spaceId` in invoke options); there is no cross-space query or composite key here.
- e24f1392-21: `foreignKeyEquals` moved unchanged from plugin-ibkr (git mv); echo's equivalent lives in `internal/common/types/meta.ts` and is not part of the public `Key`/`Obj` API.
- e24f1392-22: `skills/FinanceSkill.ts` carries the directive, its filename matches, the barrel re-exports it as `FinanceSkill`, and importers use the namespace (`FinanceSkill.make`); members are unprefixed.
- e24f1392-23: the nested `run` helper in `ingest` is pre-existing code this PR did not change beyond swapping `FinanceSpace.appendNew` for `Ledger.appendNew`.
- e24f1392-24: `FinanceSpace.feedFor` is pre-existing and unchanged by this PR.
- e24f1392-25: pre-existing: this PR only changed the `items` import in finance-run.test.ts; line 179 is untouched.
- e24f1392-26: pre-existing: this PR only changed the `items` import in finance-run.test.ts; the console output at line 251 is untouched.
- e24f1392-27: `seedSamplePortfolio` is a story/test seeding helper, not an operation; the rule is about operation inputs.
- e24f1392-28: the PR only added `export * as Gmail from './Gmail.ts'`, which the rule names as the expected shape; the `export * from '#operations'/'#types'` lines are pre-existing.
- e24f1392-29: `Gmail.ts` carries the directive, its filename matches the `Gmail` re-export and the `./Gmail` subpath, and every consumer imports `* as Gmail`; nothing disagrees.
- e24f1392-31: pre-existing: the PR changed only the trade-side label in ReportSections.tsx; the `useEffect` at line 159 is untouched.
- e24f1392-32: `ComponentType<any>` on `lazy()` container exports is the repo-wide pattern (72 plugins); plugin-ibkr had these exact lines before this PR.
- e24f1392-33: the default export is the `lazy()` loading contract: `containers/index.ts` imports `./PortfolioReports/index.ts` through `lazy`, which requires a default export.
- e24f1392-36: error tags are not brand/annotation keys; bare class-name tags are the repo convention for `BaseError.extend`, and these IBKR errors predate this PR.
- e24f1392-42: IbkrLegacy carries the directive, a matching capitalized filename, and is imported whole (`import * as IbkrLegacy`) by its only users (migrations and its test); it is deliberately absent from the public barrel because only migrations read it.
- e24f1392-43: `import * as Ibkr from './Ibkr.ts'` is a whole-namespace import of a directive module, which is exactly what the rule requires.
- e24f1392-45: `openSpace` wraps `Effect.acquireRelease`, not a bare `Effect.gen`, so `Effect.fn` does not apply.
- e24f1392-46: `GMAIL_SOURCE` is a foreign-key source on a transaction, not a brand or annotation key.
- e24f1392-48: `testing/prompt.ts` is a verbatim copy of stories-assistant's storybook play helper (that package has empty `exports`, so it cannot be imported); it is DOM polling in a play function, not a domain error path.
- e24f1392-49: same verbatim copy of stories-assistant's play helper; it is not Effect code, and the retry is the documented workaround for submissions the chat drops while the runtime activates.
- e24f1392-50: pre-existing: `h-[24rem]` in `DefaultStory` predates this PR; only the args type changed.
- e24f1392-51: pre-existing: `SalesStory` predates this PR and is unchanged.
- e24f1392-52: pre-existing: the `Plot` component body is unchanged; this PR only added the `line` case and masking inside `createPlot`.
- e24f1392-4, -5, -6, -7, -8, -13: left unresolved for the lead, who is reworking the dashboard layout and PortfolioArticle.
