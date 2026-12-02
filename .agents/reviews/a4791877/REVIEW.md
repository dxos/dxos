---
branch: dm/eloquent-darwin-n9x3ud
commit: a47918777f1478edd201899b42a55b2a0c3f5903
base: 16c16c7abff4978b03948b35bde784c7edf5744b
mode: fast
createdAt: 2026-12-02T14:31:37.188Z
isFinalized: true
groups: 751
rules: [business-logic-out-of-ui, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, error-messages-carry-context, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, leaf-objects-render-as-cards, named-durations-and-budgets, namespace-brand-key-prefixing, namespace-export-with-internal-hiding, no-casts, no-pointless-indirection, no-styling-wrapper-divs, no-unused-new-api, operations-resolve-database-from-service, retries-via-schedule-with-evidence, reuse-existing-mechanism, story-for-new-ui-component, structured-logging-not-console, subpath-lint-not-adhoc-entrypoints, test-asserts-real-behavior, workaround-is-documented-and-removable]
reviewId: a4791877
---

_2 error(s), 54 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- a4791877-1 - ignored - namespace-brand-key-prefixing - packages/plugins/plugin-edgar/src/errors.ts:14
- a4791877-2 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-edgar/src/sources/edgar.ts:248
- a4791877-3 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-edgar/src/sources/research-source.ts:14
- a4791877-4 - resolved - structured-logging-not-console - packages/plugins/plugin-edgar/src/testing/ingest.test.ts:21
- a4791877-5 - ignored - subpath-lint-not-adhoc-entrypoints - packages/plugins/plugin-finance/package.json:61
- a4791877-6 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/analytics/index.ts:1
- a4791877-7 - ignored - no-unused-new-api - packages/plugins/plugin-finance/src/capabilities/space-templates.ts:1
- a4791877-8 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:282
- a4791877-9 - resolved - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:282
- a4791877-10 - ignored - no-unused-new-api - packages/plugins/plugin-finance/src/components/index.ts:1
- a4791877-11 - resolved - story-for-new-ui-component - packages/plugins/plugin-finance/src/components/InstrumentPosition/InstrumentPosition.tsx:35
- a4791877-12 - ignored - no-pointless-indirection - packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:55
- a4791877-13 - ignored - leaf-objects-render-as-cards - packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:473
- a4791877-14 - ignored - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/components/TradingViewChart/TradingViewChart.stories.tsx:23
- a4791877-15 - ignored - no-casts - packages/plugins/plugin-finance/src/containers/index.ts:1
- a4791877-16 - ignored - no-unused-new-api - packages/plugins/plugin-finance/src/containers/index.ts:1
- a4791877-17 - ignored - business-logic-out-of-ui - packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:91
- a4791877-18 - resolved - extract-non-rendering-logic-from-component - packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:115
- a4791877-19 - ignored - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:151
- a4791877-20 - ignored - namespace-export-with-internal-hiding - packages/plugins/plugin-finance/src/index.ts:1
- a4791877-21 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/index.ts:1
- a4791877-22 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/ledger/index.ts:1
- a4791877-23 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/ledger/Ledger.ts:129
- a4791877-24 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/samples/index.ts:1
- a4791877-25 - ignored - reuse-existing-mechanism - packages/plugins/plugin-finance/src/services/instrument.ts:10
- a4791877-26 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/skills/index.ts:1
- a4791877-27 - resolved - workaround-is-documented-and-removable - packages/plugins/plugin-finance/src/sources/http.ts:18
- a4791877-28 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/sources/index.ts:1
- a4791877-29 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/sources/ingest.ts:78
- a4791877-30 - resolved - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/sources/Research.ts:1
- a4791877-31 - ignored - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-finance/src/store/finance-space.ts:62
- a4791877-32 - ignored - test-asserts-real-behavior - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:160
- a4791877-33 - ignored - structured-logging-not-console - packages/plugins/plugin-finance/src/testing/finance-run.test.ts:244
- a4791877-34 - ignored - operations-resolve-database-from-service - packages/plugins/plugin-finance/src/testing/seed.ts:18
- a4791877-35 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-finance/src/types/Finance.ts:1
- a4791877-36 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-google/src/Gmail.ts:1
- a4791877-37 - ignored - namespace-export-with-internal-hiding - packages/plugins/plugin-google/src/index.ts:1
- a4791877-38 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-google/src/index.ts:1
- a4791877-39 - ignored - no-casts - packages/plugins/plugin-ibkr/src/containers/index.ts:1
- a4791877-40 - ignored - no-unused-new-api - packages/plugins/plugin-ibkr/src/containers/PortfolioReports/index.ts:1
- a4791877-41 - resolved - named-durations-and-budgets - packages/plugins/plugin-ibkr/src/operations/operations.test.ts:96
- a4791877-42 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ibkr/src/types/IbkrLegacy.ts:1
- a4791877-43 - ignored - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:13
- a4791877-44 - resolved - workaround-is-documented-and-removable - packages/plugins/plugin-yahoo/src/constants.ts:1
- a4791877-45 - ignored - namespace-brand-key-prefixing - packages/plugins/plugin-yahoo/src/errors.ts:8
- a4791877-46 - ignored - no-unused-new-api - packages/plugins/plugin-yahoo/src/operations/index.ts:10
- a4791877-47 - resolved - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-yahoo/src/sources/research-source.ts:13
- a4791877-48 - resolved - structured-logging-not-console - packages/plugins/plugin-yahoo/src/testing/ingest.test.ts:21
- a4791877-49 - resolved - flat-layer-composition - packages/stories/stories-finance/src/bank-notifications/cli.ts:166
- a4791877-50 - resolved - effect-fn-not-hand-wrapped-gen - packages/stories/stories-finance/src/bank-notifications/credentials.ts:149
- a4791877-51 - ignored - namespace-brand-key-prefixing - packages/stories/stories-finance/src/bank-notifications/pipeline.ts:13
- a4791877-52 - ignored - error-messages-carry-context - packages/stories/stories-finance/src/testing/prompt.ts:9
- a4791877-53 - ignored - retries-via-schedule-with-evidence - packages/stories/stories-finance/src/testing/prompt.ts:66
- a4791877-54 - ignored - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:98
- a4791877-55 - ignored - no-styling-wrapper-divs - packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:214
- a4791877-56 - ignored - extract-non-rendering-logic-from-component - packages/ui/react-ui-plot/src/components/Plot/Plot.tsx:120

## Issues

# WARN a4791877-1 namespace-brand-key-prefixing `packages/plugins/plugin-edgar/src/errors.ts:14`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.88. The likeliest place is lines 14-20 (`export class EdgarFetchError extends BaseError.extend('EdgarFetchError', EDGA...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-2 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-edgar/src/sources/edgar.ts:248`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 248-259 (`export const insiderTrades = (`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-3 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-edgar/src/sources/research-source.ts:14`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 14-25 (`export const EdgarResearchSource: Research.ResearchSource = {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-4 structured-logging-not-console `packages/plugins/plugin-edgar/src/testing/ingest.test.ts:21`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.87. The likeliest place is lines 21-32 (`describe('SEC EDGAR ingest', () => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-5 subpath-lint-not-adhoc-entrypoints `packages/plugins/plugin-finance/package.json:61`

System One judges this a likely violation of `subpath-lint-not-adhoc-entrypoints` (Expose a package's modules as namespaces via the subpath lint, not hand-added entry points), p=0.81. The likeliest place is lines 61-72 (`"source": "./src/analytics/Analytics.ts",`, location confidence 0.80). Judged with added `diff, package` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-6 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/analytics/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.87. The likeliest place is lines 1-6 (`export * as Analytics from './Analytics.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-7 no-unused-new-api `packages/plugins/plugin-finance/src/capabilities/space-templates.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 1-10 (`import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-8 no-styling-wrapper-divs `packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:282`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 282-288 (`const ChartCard = ({ title, testId, children }: PropsWithChildren<{ title: st...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-9 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/components/CompanyDashboard/CompanyDashboard.tsx:282`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.89. The likeliest place is lines 282-288 (`const ChartCard = ({ title, testId, children }: PropsWithChildren<{ title: st...`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-10 no-unused-new-api `packages/plugins/plugin-finance/src/components/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.81. The likeliest place is lines 1-10 (`export * from './CompanyDashboard/index.ts';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.67. This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-11 story-for-new-ui-component `packages/plugins/plugin-finance/src/components/InstrumentPosition/InstrumentPosition.tsx:35`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 35-46 (`export const InstrumentPosition = ({ model, accountNames = {} }: InstrumentPo...`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-12 no-pointless-indirection `packages/plugins/plugin-finance/src/components/PortfolioDashboard/FilterPopover.tsx:55`

System One judges this a likely violation of `no-pointless-indirection` (Don't wrap, name, or generalize a value that doesn't need it), p=0.81. The likeliest place is lines 55-66 (`items={items}`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-13 leaf-objects-render-as-cards `packages/plugins/plugin-finance/src/components/PortfolioDashboard/PortfolioDashboard.tsx:473`

System One judges this a likely violation of `leaf-objects-render-as-cards` (Every object inside a container is a card with the standard header), p=0.84. The likeliest place is lines 473-484 (`layout={position}`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-14 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/components/TradingViewChart/TradingViewChart.stories.tsx:23`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.82. The likeliest place is lines 23-26 (`export const Advanced: Story = {`, location confidence 0.77). This is a single-shot classifier: confirm against the rule before acting.

# ERROR a4791877-15 no-casts `packages/plugins/plugin-finance/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.83. The likeliest place is lines 1-10 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-16 no-unused-new-api `packages/plugins/plugin-finance/src/containers/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.83. The likeliest place is lines 1-10 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-17 business-logic-out-of-ui `packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:91`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.88. The likeliest place is lines 91-102 (`const loadCompany = useCallback(() => {`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-18 extract-non-rendering-logic-from-component `packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:115`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.83. The likeliest place is lines 115-126 (`useEffect(() => {`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-19 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-finance/src/containers/InstrumentArticle/InstrumentArticle.tsx:151`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.87. The likeliest place is lines 151-162 (`<Card.Row>`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-20 namespace-export-with-internal-hiding `packages/plugins/plugin-finance/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.91. The likeliest place is lines 1-11 (`export * as FinancePlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-21 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.82. The likeliest place is lines 1-11 (`export * as FinancePlugin from '#meta';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-22 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/ledger/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.86. The likeliest place is lines 1-6 (`export * as Ledger from './Ledger.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-23 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/ledger/Ledger.ts:129`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.85. The likeliest place is lines 129-140 (`export const findOrCreateAccount = (`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-24 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/samples/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-6 (`export * as FinanceSpace from './finance/FinanceSpace.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-25 reuse-existing-mechanism `packages/plugins/plugin-finance/src/services/instrument.ts:10`

System One judges this a likely violation of `reuse-existing-mechanism` (Extend an existing mechanism instead of adding a parallel one), p=0.83. The likeliest place is lines 10-13 (`export const foreignKeyEquals = (left: Key.ForeignKey, right: Key.ForeignKey)...`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-26 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/skills/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-6 (`export * as FinanceSkill from './FinanceSkill.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-27 workaround-is-documented-and-removable `packages/plugins/plugin-finance/src/sources/http.ts:18`

System One judges this a likely violation of `workaround-is-documented-and-removable` (A workaround names its proper fix, its owner, and when it can be deleted), p=0.84. The likeliest place is lines 18-23 (`export const BROWSER_USER_AGENT =`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-28 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/sources/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-6 (`export * as Research from './Research.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-29 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/sources/ingest.ts:78`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 78-89 (`export const textSource = (options: FeedSpecsOptions = {}): ResearchSource => ({`, location confidence 0.49). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-30 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/sources/Research.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-12 (`export {`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-31 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-finance/src/store/finance-space.ts:62`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.88. The likeliest place is lines 62-72 (`export const feedFor = (source: string): Effect.Effect<Feed.Feed, never, Data...`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-32 test-asserts-real-behavior `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:160`

System One judges this a likely violation of `test-asserts-real-behavior` (A test must run and assert the real outcome, never be disabled or check only wiring), p=0.88. The likeliest place is lines 160-171 (``store:   ${result.facts.length} facts: ${metrics.extracted} extracted on ${m...`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-33 structured-logging-not-console `packages/plugins/plugin-finance/src/testing/finance-run.test.ts:244`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.87. The likeliest place is lines 244-256 (`const ticker = process.env.FINANCE_TICKER ?? 'NVDA';`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-34 operations-resolve-database-from-service `packages/plugins/plugin-finance/src/testing/seed.ts:18`

System One judges this a likely violation of `operations-resolve-database-from-service` (An operation never takes a database as input; it yields Database.Service), p=0.90. The likeliest place is lines 18-29 (`export const seedSamplePortfolio = async (`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-35 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-finance/src/types/Finance.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import * as Schema from 'effect/Schema';`, location confidence 0.57). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-36 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-google/src/Gmail.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-12 (`import { type GoogleMail } from '#apis';`, location confidence 0.28). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-37 namespace-export-with-internal-hiding `packages/plugins/plugin-google/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.88. The likeliest place is lines 1-9 (`export * as Gmail from './Gmail.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-38 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-google/src/index.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.81. The likeliest place is lines 1-9 (`export * as Gmail from './Gmail.ts';`, location confidence 1.00). Judged with added `importers` context after a first pass of 0.71. This is a single-shot classifier: confirm against the rule before acting.

# ERROR a4791877-39 no-casts `packages/plugins/plugin-ibkr/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.80. The likeliest place is lines 1-9 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-40 no-unused-new-api `packages/plugins/plugin-ibkr/src/containers/PortfolioReports/index.ts:1`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.83. The likeliest place is lines 1-6 (`export { PortfolioReports as default } from './PortfolioReports.tsx';`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.70. This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-41 named-durations-and-budgets `packages/plugins/plugin-ibkr/src/operations/operations.test.ts:96`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.81. The likeliest place is lines 96-107 (`expect(read.fetchedAt).toBe(sync.fetchedAt);`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-42 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ibkr/src/types/IbkrLegacy.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.89. The likeliest place is lines 1-20 (`import * as Schema from 'effect/Schema';`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-43 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-ibkr/src/types/IbkrOperation.ts:13`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.83. The likeliest place is lines 13-16 (`import * as Ibkr from './Ibkr.ts';`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-44 workaround-is-documented-and-removable `packages/plugins/plugin-yahoo/src/constants.ts:1`

System One judges this a likely violation of `workaround-is-documented-and-removable` (A workaround names its proper fix, its owner, and when it can be deleted), p=0.92. The likeliest place is lines 1-8 (`export const BROWSER_USER_AGENT =`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-45 namespace-brand-key-prefixing `packages/plugins/plugin-yahoo/src/errors.ts:8`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.87. The likeliest place is lines 8-14 (`export class YahooFetchError extends BaseError.extend('YahooFetchError', 'Fai...`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-46 no-unused-new-api `packages/plugins/plugin-yahoo/src/operations/index.ts:10`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 10-13 (`export const YahooOperationHandlerSet = OperationHandlerSet.lazy([`, location confidence 1.00). Judged with added `diff, importers, public-api` context after a first pass of 0.68. This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-47 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-yahoo/src/sources/research-source.ts:13`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.86. The likeliest place is lines 13-23 (`export const YahooResearchSource: Research.ResearchSource = {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-48 structured-logging-not-console `packages/plugins/plugin-yahoo/src/testing/ingest.test.ts:21`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.87. The likeliest place is lines 21-32 (`describe('Yahoo prices ingest', () => {`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-49 flat-layer-composition `packages/stories/stories-finance/src/bank-notifications/cli.ts:166`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.85. The likeliest place is lines 166-174 (`const gmailLayer = (token: string) =>`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-50 effect-fn-not-hand-wrapped-gen `packages/stories/stories-finance/src/bank-notifications/credentials.ts:149`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.82. The likeliest place is lines 149-160 (`export const refreshAccessToken = ({`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-51 namespace-brand-key-prefixing `packages/stories/stories-finance/src/bank-notifications/pipeline.ts:13`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.81. The likeliest place is lines 13-24 (`import { type Category, classify } from './classify.ts';`, location confidence 0.15). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-52 error-messages-carry-context `packages/stories/stories-finance/src/testing/prompt.ts:9`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.90. The likeliest place is lines 9-20 (`export const findPromptEditor = (canvasElement: HTMLElement, timeout: number)...`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-53 retries-via-schedule-with-evidence `packages/stories/stories-finance/src/testing/prompt.ts:66`

System One judges this a likely violation of `retries-via-schedule-with-evidence` (Retry with Effect.retry and a Schedule, and only when the failure is shown to be transient), p=0.82. The likeliest place is lines 66-80 (`await userEvent.type(editor, text);`, location confidence 0.68). Judged with added `package` context after a first pass of 0.72. This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-54 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:98`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.82. The likeliest place is lines 98-101 (`const DefaultStory = ({ data: storyData = data, ...options }: StoryArgs) => (`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-55 no-styling-wrapper-divs `packages/ui/react-ui-plot/src/components/Plot/Plot.stories.tsx:214`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.91. The likeliest place is lines 214-225 (`const SalesStory = () => {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN a4791877-56 extract-non-rendering-logic-from-component `packages/ui/react-ui-plot/src/components/Plot/Plot.tsx:120`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.84. The likeliest place is lines 120-131 (`export const Plot = ({ classNames, data, options }: PlotProps) => {`, location confidence 0.46). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `16c16c7abff4978b03948b35bde784c7edf5744b`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 56 violations written to fragments, 1085 uncertain, 7120 clean, 0 unanswered
- left for an agentic reviewer: 155 batch(es)

```text
requests: 3270 (709 verdicts re-asked with context the model requested)
estimated input tokens: 19195917
billed input tokens: 18096341 (cost $0.7600)
measured chars per token: 3.18
```

### Triage

- a4791877-1: ignored. `BaseError.extend('EdgarFetchError', …)` takes an error code (the repo-wide convention, e.g. `ShellError`, `NoHandlerError`), not a brand or annotation key; nothing to namespace.
- a4791877-5: ignored. The `./Analytics`, `./Finance`, `./Ledger`, `./Research` … subpaths are the namespace entry points the repo-wide `dxos-subpath-entrypoints`/`dxos-subpath-exports` oxlint rules require (each targets a capital-case `@import-as-namespace` module); oxlint is clean.
- a4791877-7: ignored. `space-templates.ts` is a capability module loaded lazily from `dx.config.ts` (`import('./src/capabilities/space-templates.ts', …)`); its default export is consumed.
- a4791877-12: ignored. The paired `rows` memo keeps each `Listbox.Item`'s `item` the same object as the collection's entry in `items`; it names a meaningful pairing, not a pointless wrapper.
- a4791877-13: ignored. Dashboard tiles are not ECHO leaf objects, and each already renders in `Board.Cell`'s card frame with a `Card.Title` header.
- a4791877-17: ignored. The container does not reimplement fetching: it invokes `CompanyOperation.GetCompanyFinancials` / `GetPriceHistory`, which the data-source plugins implement as operations (the invocation now lives in a `useCompanyData` hook, issue 18).
- a4791877-24: ignored. `samples/index.ts` re-exports `FinanceSpace.ts` (directive present, capital-case filename, same name, no prefixed members); the four parts agree and oxlint `import-as-namespace` is clean.
- a4791877-28: ignored. `sources/index.ts` re-exports `Research.ts` under the same name and the module carries the directive; the namespace-prefixed member (`ResearchSource`) is fixed under issue 30.
- a4791877-35: ignored. `Finance.ts` carries the directive, is capital-case, is re-exported as `Finance`, has no `Finance`-prefixed members, and consumers import it whole; oxlint is clean.
- a4791877-36: ignored. `Gmail.ts` carries the directive, is re-exported as `Gmail`, and already strips its members' `Gmail`/`GoogleMail` prefixes (`Api`, `Dataset`, …); the four parts agree.
- a4791877-45: ignored. `BaseError.extend('YahooFetchError', …)` takes an error code (repo-wide convention), not a brand or annotation key.
- a4791877-46: ignored. `YahooOperationHandlerSet` is consumed by `capabilities/operation-handler.ts`, which contributes it to the operation registry.
