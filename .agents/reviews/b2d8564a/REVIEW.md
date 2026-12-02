---
branch: dm/eloquent-darwin-n9x3ud
commit: b2d8564ad31056e6692ff8142fe3f6a15e953e98
base: 264056fd1fa5924e375890fbe229c928210ff0fc
mode: fast
createdAt: 2026-12-02T16:10:04.738Z
isFinalized: true
groups: 814
rules: [business-logic-out-of-ui, code-not-in-strings, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, leaf-objects-render-as-cards, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-bare-ref-schema-alias, no-casts, no-pointless-indirection, no-styling-wrapper-divs, no-unused-new-api, operations-resolve-database-from-service, per-test-mutable-fixtures, reuse-existing-mechanism, structured-logging-not-console, subpath-lint-not-adhoc-entrypoints, test-asserts-real-behavior]
reviewId: b2d8564a
---

_2 error(s), 49 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b2d8564a-1 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-edgar/src/errors.ts:14
- b2d8564a-2 - ignored:false-positive - subpath-lint-not-adhoc-entrypoints - packages/plugins/plugin-finance/package.json:61
- b2d8564a-3 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/analytics/index.ts:1
- b2d8564a-4 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-finance/src/capabilities/space-templates.ts:1
- b2d8564a-5 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:124
- b2d8564a-6 - ignored:false-positive - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:282
- b2d8564a-7 - ignored:false-positive - no-pointless-indirection - packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:55
- b2d8564a-8 - ignored:false-positive - leaf-objects-render-as-cards - packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:473
- b2d8564a-9 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/components/TradingViewChart/TradingViewChart.stories.tsx:23
- b2d8564a-10 - ignored:intentional - no-casts - packages/plugins/plugin-finance/src/containers/index.ts:1
- b2d8564a-11 - ignored:false-positive - business-logic-out-of-ui - packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:28
- b2d8564a-12 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:156
- b2d8564a-13 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-finance/src/containers/PortfolioArticle/PortfolioArticle.tsx:167
- b2d8564a-14 - ignored:intentional - namespace-export-with-internal-hiding - packages/plugins/plugin-finance/src/index.ts:1
- b2d8564a-15 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/index.ts:1
- b2d8564a-16 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/ledger/index.ts:1
- b2d8564a-17 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/samples/index.ts:1
- b2d8564a-18 - ignored:pre-existing - reuse-existing-mechanism - packages/plugins/plugin-finance/src/services/instrument.ts:10
- b2d8564a-19 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/skills/index.ts:1
- b2d8564a-20 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/sources/index.ts:1
- b2d8564a-21 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/sources/ingest.ts:78
- b2d8564a-22 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/sources/Research.ts:1
- b2d8564a-23 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/store/finance-space.ts:62
- b2d8564a-24 - ignored:pre-existing - test-asserts-real-behavior - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:160
- b2d8564a-25 - ignored:pre-existing - structured-logging-not-console - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:244
- b2d8564a-26 - ignored:false-positive - operations-resolve-database-from-service - packages/plugins/plugin-finance/src/testing/seed.ts:18
- b2d8564a-27 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/types/CompanyOperation.ts:1
- b2d8564a-28 - ignored:pre-existing - namespace-export-with-internal-hiding - packages/plugins/plugin-google/src/index.ts:1
- b2d8564a-29 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-google/src/index.ts:1
- b2d8564a-30 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/plugins/plugin-ibkr/src/components/ReportSections/ReportSections.tsx:159
- b2d8564a-31 - ignored:pre-existing - no-casts - packages/plugins/plugin-ibkr/src/containers/index.ts:1
- b2d8564a-32 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-ibkr/src/containers/PortfolioReports/index.ts:1
- b2d8564a-33 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ibkr/src/types/Ibkr.ts:1
- b2d8564a-34 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ibkr/src/types/IbkrLegacy.ts:1
- b2d8564a-35 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:13
- b2d8564a-36 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:51
- b2d8564a-37 - ignored:pre-existing - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:79
- b2d8564a-38 - resolved - per-test-mutable-fixtures - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:153
- b2d8564a-39 - ignored:pre-existing - no-bare-ref-schema-alias - packages/plugins/plugin-script/src/skills/functions/definitions.ts:15
- b2d8564a-40 - ignored:false-positive - namespace-brand-key-prefixing - packages/plugins/plugin-yahoo/src/errors.ts:8
- b2d8564a-41 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-yahoo/src/index.ts:1
- b2d8564a-42 - ignored:false-positive - no-unused-new-api - packages/plugins/plugin-yahoo/src/operations/index.ts:10
- b2d8564a-43 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/stories/stories-finance/src/bank-notifications/BankStage.ts:1
- b2d8564a-44 - ignored:intentional - per-test-mutable-fixtures - packages/stories/stories-finance/src/script/bank-transfers.test.ts:84
- b2d8564a-45 - resolved - effect-fn-not-hand-wrapped-gen - packages/stories/stories-finance/src/script/bank-transfers.test.ts:96
- b2d8564a-46 - ignored:intentional - code-not-in-strings - packages/stories/stories-finance/src/script/bank-transfers.ts:19
- b2d8564a-47 - ignored:intentional - structured-logging-not-console - packages/stories/stories-finance/src/script/bank-transfers.ts:163
- b2d8564a-48 - ignored:intentional - error-messages-carry-context - packages/stories/stories-finance/src/testing/prompt.ts:9
- b2d8564a-49 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:98
- b2d8564a-50 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:214
- b2d8564a-51 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-plot/src/components/Plot/Plot.tsx:120

## Issues

# WARN b2d8564a-1 namespace-brand-key-prefixing `packages/plugins/plugin-edgar/src/errors.ts:14`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.87. The likeliest place is lines 14-20 (`export class EdgarFetchError extends BaseError.extend('EdgarFetchError', EDGA...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-2 subpath-lint-not-adhoc-entrypoints `packages/plugins/plugin-finance/package.json:61`

System One judges this a likely violation of `subpath-lint-not-adhoc-entrypoints` (Expose a package's modules as namespaces via the subpath lint, not hand-added entry points), p=0.81. The likeliest place is lines 61-72 (`"source": "./src/analytics/Analytics.ts",`, location confidence 0.73). Judged with added `diff, package` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-3 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/analytics/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.87. The likeliest place is lines 1-6 (`export * as Analytics from './Analytics.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-4 no-unused-new-api `packages/plugins/plugin-finance/src/capabilities/space-templates.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.81. The likeliest place is lines 1-10 (`import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.73. This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-5 no-styling-wrapper-divs `packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:124`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.90. The likeliest place is lines 124-135 (`{t('company.fcf-yield.label', { value: percent(metrics.fcfYield, { signed: fa...`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-6 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:282`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.89. The likeliest place is lines 282-291 (`const ChartCard = ({ title, testId, children }: PropsWithChildren<{ title: st...`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-7 no-pointless-indirection `packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:55`

System One judges this a likely violation of `no-pointless-indirection` (Don't wrap, name, or generalize a value that doesn't need it), p=0.82. The likeliest place is lines 55-66 (`items={items}`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-8 leaf-objects-render-as-cards `packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:473`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.87. The likeliest place is lines 473-484 (`layout={position}`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-9 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/components/TradingViewChart/TradingViewChart.stories.tsx:23`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 23-26 (`export const Advanced: Story = {`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b2d8564a-10 no-casts `packages/plugins/plugin-finance/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.85. The likeliest place is lines 1-10 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-11 business-logic-out-of-ui `packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:28`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.90. The likeliest place is lines 28-39 (`const useCompanyData = (subject: Finance.Instrument, symbol: string | undefin...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-12 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:156`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.87. The likeliest place is lines 156-167 (`<TradingViewChart symbol={tradingViewSymbol} className='h-[480px] w-full bord...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-13 extract-non-rendering-logic-from-component `packages/plugins/plugin-finance/src/containers/PortfolioArticle/PortfolioArticle.tsx:167`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 167-178 (`useEffect(() => {`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-14 namespace-export-with-internal-hiding `packages/plugins/plugin-finance/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.91. The likeliest place is lines 1-11 (`export * as FinancePlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-15 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-11 (`export * as FinancePlugin from '#meta';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.77. This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-16 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/ledger/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.87. The likeliest place is lines 1-6 (`export * as Ledger from './Ledger.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-17 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/samples/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-6 (`export * as FinanceSpace from './finance/FinanceSpace.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-18 reuse-existing-mechanism `packages/plugins/plugin-finance/src/services/instrument.ts:10`

System One judges this a likely violation of `reuse-existing-mechanism` (Extend an existing mechanism instead of adding a parallel one), p=0.84. The likeliest place is lines 10-13 (`export const foreignKeyEquals = (left: Key.ForeignKey, right: Key.ForeignKey)...`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-19 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/skills/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-6 (`export * as FinanceSkill from './FinanceSkill.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-20 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/sources/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-6 (`export * as Research from './Research.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-21 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/sources/ingest.ts:78`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 78-89 (`export const textSource = (options: FeedSpecsOptions = {}): ResearchSource => ({`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-22 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/sources/Research.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 1-12 (`export {`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-23 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/store/finance-space.ts:62`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 62-72 (`export const feedFor = (source: string): Effect.Effect<Feed.Feed, never, Data...`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-24 test-asserts-real-behavior `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:160`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.86. The likeliest place is lines 160-171 (``store:   ${result.facts.length} facts: ${metrics.extracted} extracted on ${m...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-25 structured-logging-not-console `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:244`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.86. The likeliest place is lines 244-256 (`const ticker = process.env.FINANCE_TICKER ?? 'NVDA';`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-26 operations-resolve-database-from-service `packages/plugins/plugin-finance/src/testing/seed.ts:18`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.91. The likeliest place is lines 18-29 (`export const seedSamplePortfolio = async (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-27 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/types/CompanyOperation.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.85. The likeliest place is lines 1-14 (`import * as Schema from 'effect/Schema';`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-28 namespace-export-with-internal-hiding `packages/plugins/plugin-google/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.89. The likeliest place is lines 1-9 (`export * as Gmail from './Gmail.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-29 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-google/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-9 (`export * as Gmail from './Gmail.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-30 extract-non-rendering-logic-from-component `packages/plugins/plugin-ibkr/src/components/ReportSections/ReportSections.tsx:159`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 159-170 (`useEffect(() => {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b2d8564a-31 no-casts `packages/plugins/plugin-ibkr/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.84. The likeliest place is lines 1-9 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-32 no-unused-new-api `packages/plugins/plugin-ibkr/src/containers/PortfolioReports/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.82. The likeliest place is lines 1-6 (`export { PortfolioReports as default } from './PortfolioReports.tsx';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.64. This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-33 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ibkr/src/types/Ibkr.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-34 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ibkr/src/types/IbkrLegacy.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.87. The likeliest place is lines 1-20 (`import * as Schema from 'effect/Schema';`, location confidence 0.81). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-35 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 13-16 (`import * as Ibkr from './Ibkr.ts';`, location confidence 0.54). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-36 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:51`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 51-62 (`const testLayer = (types: Type.AnyEntity[] = [], handlers = OperationHandlerS...`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-37 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:79`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.92. The likeliest place is lines 79-84 (`const ECHO = ``, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-38 per-test-mutable-fixtures `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:153`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.81. The likeliest place is lines 153-160 (`),`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-39 no-bare-ref-schema-alias `packages/plugins/plugin-script/src/skills/functions/definitions.ts:15`

System One judges this a likely violation of `no-bare-ref-schema-alias` (Declare a Ref field inline, not through a module-level alias), p=0.94. The likeliest place is lines 15-18 (`const FunctionRef = Ref.Ref(Operation.PersistentOperation).annotate({`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-40 namespace-brand-key-prefixing `packages/plugins/plugin-yahoo/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.89. The likeliest place is lines 8-14 (`export class YahooFetchError extends BaseError.extend('YahooFetchError', 'Fai...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-41 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-yahoo/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-6 (`export * as YahooPlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-42 no-unused-new-api `packages/plugins/plugin-yahoo/src/operations/index.ts:10`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 10-13 (`export const YahooOperationHandlerSet = OperationHandlerSet.lazy([`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.72. This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-43 import-as-namespace-is-all-or-nothing `packages/stories/stories-finance/src/bank-notifications/BankStage.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-12 (`import * as Effect from 'effect/Effect';`, location confidence 0.48). Judged with added `public-api` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-44 per-test-mutable-fixtures `packages/stories/stories-finance/src/script/bank-transfers.test.ts:84`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.81. The likeliest place is lines 84-95 (`if (!Operation.isOperationWithHandler(exported)) {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-45 effect-fn-not-hand-wrapped-gen `packages/stories/stories-finance/src/script/bank-transfers.test.ts:96`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.80. The likeliest place is lines 96-107 (`const addTransactions = FinanceOperation.AddTransactions.pipe(`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-46 code-not-in-strings `packages/stories/stories-finance/src/script/bank-transfers.ts:19`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 19-27 (`export const BANK_TRANSFERS_SCRIPT = String.raw`import * as Effect from 'effe...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-47 structured-logging-not-console `packages/stories/stories-finance/src/script/bank-transfers.ts:163`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.94. The likeliest place is lines 163-174 (`transfers += transactions.length;`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-48 error-messages-carry-context `packages/stories/stories-finance/src/testing/prompt.ts:9`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.91. The likeliest place is lines 9-20 (`export const findPromptEditor = (canvasElement: HTMLElement, timeout: number)...`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-49 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:98`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 98-101 (`const DefaultStory = ({ data: storyData = data, ...options }: StoryArgs) => (`, location confidence 0.55). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-50 no-styling-wrapper-divs `packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:214`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 214-225 (`const SalesStory = () => {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN b2d8564a-51 extract-non-rendering-logic-from-component `packages/ui/react-ui-plot/src/components/Plot/Plot.tsx:120`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 120-131 (`export const Plot = ({ classNames, data, options }: PlotProps) => {`, location confidence 0.45). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `264056fd1fa5924e375890fbe229c928210ff0fc`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 51 violations written to fragments, 1195 uncertain, 7652 clean, 0 unanswered
- left for an agentic reviewer: 162 batch(es)

```text
requests: 3522 (780 verdicts re-asked with context the model requested)
estimated input tokens: 21109674
billed input tokens: 19863002 (cost $0.8342)
measured chars per token: 3.19
```

### Triage

Carried rows keep the reason the earlier stores (`a4791877`, `e24f1392`) gave them.

- b2d8564a-1, -40: `BaseError.extend('EdgarFetchError' | 'YahooFetchError', …)` takes an error code (the repo-wide convention), not a brand or annotation key.
- b2d8564a-2: the subpaths are the namespace entry points the `dxos-subpath-entrypoints`/`dxos-subpath-exports` oxlint rules require; oxlint is clean.
- b2d8564a-3, -15, -16, -17, -19, -20, -22, -27, -29, -33, -34, -35, -41, -43: each module carries the directive, has a capital-case filename that matches its re-export, has no namespace-prefixed members, and every consumer imports it whole (`import * as X` / `import type * as X`); `@dxos/eslint-plugin-rules/import-as-namespace` in oxlint is clean on plugin-finance, plugin-ibkr, plugin-yahoo and stories-finance. `YahooPlugin` from `#meta` is the plugin barrel convention 125 plugins share.
- b2d8564a-4: `space-templates.ts` is a capability module loaded lazily from `dx.config.ts`; its default export is consumed.
- b2d8564a-5: the hand-rolled chart grid `<div className='grid … gap-3'>` is now `Layout.Grid gap='md'`; the responsive `grid-cols-1 lg:grid-cols-2` stays in `classNames` because `cols` takes no breakpoint.
- b2d8564a-6: `ChartCard` already uses `p-trim-md`; `h-56` is the chart's fixed height, for which the theme has no semantic sizing token.
- b2d8564a-7: the paired `rows` memo keeps each `Listbox.Item`'s `item` identical to the collection entry; not a pointless wrapper.
- b2d8564a-8: dashboard tiles are not ECHO leaf objects and already render in `Board.Cell`'s card frame with a `Card.Title`.
- b2d8564a-9, -12: `h-[480px]` moved unchanged from plugin-ibkr (git mv).
- b2d8564a-10: `ComponentType<any>` on `lazy()` container exports is the repo-wide pattern; a surface passes role-specific props the lazy type cannot name.
- b2d8564a-11: the container invokes `CompanyOperation` operations through a `useCompanyData` hook; it does not reimplement fetching.
- b2d8564a-13: the privacy state, its stored preference and the ⌘/Ctrl-Shift-H listener moved out of `PortfolioArticle` into `usePrivacyMode`, and the display-currency preference into `usePreference`.
- b2d8564a-14: the `dxos-subpath-exports` lint requires this barrel shape; an explicit export raises that lint.
- b2d8564a-18: `foreignKeyEquals` moved unchanged from plugin-ibkr; echo's equivalent is internal, not public API.
- b2d8564a-21: `textSource`, `finraSource` and `houseSource` define `ingest` with a named `Effect.fn`, as the Yahoo and EDGAR sources do.
- b2d8564a-23: `feedFor` is identical on `origin/main`.
- b2d8564a-24, -25: the flagged lines in `finance-run.test.ts` predate this PR.
- b2d8564a-26: `seedSamplePortfolio` is a story/test seeding helper, not an operation.
- b2d8564a-28: the PR only added `export * as Gmail from './Gmail.ts'`; the wildcard lines predate it.
- b2d8564a-30: the PR changed only the trade-side label in `ReportSections.tsx`; the `useEffect` at line 159 is identical on `origin/main`.
- b2d8564a-31: plugin-ibkr's `containers/index.ts` had these exact lines before this PR.
- b2d8564a-32: the default export is the `lazy()` loading contract.
- b2d8564a-36: `testLayer` was already a function of `types` on `origin/main` (each test passes its own types); the PR only added a `handlers` parameter.
- b2d8564a-37: the `ECHO` script source at line 79 is identical on `origin/main`.
- b2d8564a-38: the module-level `doubled` array is gone; `makeDouble(calls)` builds the stub operation per test over a `calls` array the test owns.
- b2d8564a-39: `FunctionRef` is identical on `origin/main`; the PR only edited the `SCRIPT_FORMAT` prompt text.
- b2d8564a-42: `YahooOperationHandlerSet` is contributed by `capabilities/operation-handler.ts`.
- b2d8564a-44: the file holds one test, and the fixture is circular by construction (the script's bound `Database.resolve` reads the handler set that contains the script), so it is built once at module scope.
- b2d8564a-45: the stub `AddTransactions` handler is `Effect.fnUntraced(function* (input) { … })`.
- b2d8564a-46: a Script's source is a string by design: `BANK_TRANSFERS_SCRIPT` is the text the user edits and the runtime transpiles.
- b2d8564a-47: `console.log` inside the script source is the script runtime's output channel, shown under the editor.
- b2d8564a-48: `testing/prompt.ts` is a verbatim copy of stories-assistant's storybook play helper (that package exports nothing); DOM polling, not a domain error path.
- b2d8564a-49, -50, -51: the flagged `Plot` story and component code predates this PR.
