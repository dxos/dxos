---
branch: dm/great-fermi-56r887
commit: 0249393762e044c15002ddba98ff01f13857a41e
base: df3244a5e8f139a1887b687f36604e6a98317dea
mode: fast
createdAt: 2026-12-03T20:01:00.724Z
isFinalized: true
groups: 137
rules: [consistent-file-naming-within-folder, design-tokens-not-raw-spacing-sizing, effect-fn-not-hand-wrapped-gen, no-casts, no-styling-wrapper-divs, reactive-state-via-atom-bridge, stable-component-for-optional-content, story-for-new-ui-component, toolbars-are-menu-actions]
reviewId: 02493937
---

_1 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 02493937-1 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81
- 02493937-2 - ignored:false-positive - consistent-file-naming-within-folder - packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraph.stories.tsx:28
- 02493937-3 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraph.stories.tsx:47
- 02493937-4 - resolved - design-tokens-not-raw-spacing-sizing - packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraphView.tsx:47
- 02493937-5 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraphView.tsx:47
- 02493937-6 - ignored:pre-existing - no-casts - packages/plugins/plugin-devtools/src/containers/index.ts:1
- 02493937-7 - ignored:intentional - story-for-new-ui-component - packages/plugins/plugin-devtools/src/containers/ServicesArticle/ServicesArticle.tsx:28
- 02493937-8 - ignored:out-of-scope - toolbars-are-menu-actions - packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:64
- 02493937-9 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-devtools/src/containers/ServicesPanel/useServices.ts:18
- 02493937-10 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:91

## Issues

# WARN 02493937-1 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-devtools/src/capabilities/app-graph-builder.ts:81`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.87. The likeliest place is lines 81-92 (`export const createDevtoolsExtension = (appGraphAtom: Atom.Atom<AppCapabiliti...`, location confidence 0.90). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-2 consistent-file-naming-within-folder `packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraph.stories.tsx:28`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 28-32 (`export const Default: Story = {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-3 no-styling-wrapper-divs `packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraph.stories.tsx:47`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.90. The likeliest place is lines 47-61 (`export const Arrangements: Story = {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-4 design-tokens-not-raw-spacing-sizing `packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraphView.tsx:47`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.90. The likeliest place is lines 47-60 (`/>`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-5 stable-component-for-optional-content `packages/plugins/plugin-devtools/src/components/ServiceGraph/ServiceGraphView.tsx:47`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.82. The likeliest place is lines 47-60 (`/>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 02493937-6 no-casts `packages/plugins/plugin-devtools/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.89. The likeliest place is lines 1-15 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-7 story-for-new-ui-component `packages/plugins/plugin-devtools/src/containers/ServicesArticle/ServicesArticle.tsx:28`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.92. The likeliest place is lines 28-39 (`export const ServicesArticle = ({ role }: ServicesArticleProps) => {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-8 toolbars-are-menu-actions `packages/plugins/plugin-devtools/src/containers/ServicesPanel/ServicesPanel.tsx:64`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.90. The likeliest place is lines 64-75 (`data-testid='services-panel.view.graph'`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-9 reactive-state-via-atom-bridge `packages/plugins/plugin-devtools/src/containers/ServicesPanel/useServices.ts:18`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.96. The likeliest place is lines 18-31 (`export const useServices = (): readonly ServiceBroker.ServiceInfo[] => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 02493937-10 no-styling-wrapper-divs `packages/ui/react-ui-trace/src/components/ServiceList/ServiceCard.tsx:91`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 91-102 (`{service.methods.map((method) => (`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `df3244a5e8f139a1887b687f36604e6a98317dea`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 300 uncertain, 438 clean, 0 unanswered
- left for an agentic reviewer: 74 batch(es)

```text
requests: 440 (169 verdicts re-asked with context the model requested)
estimated input tokens: 2375364
billed input tokens: 2212784 (cost $0.0929)
measured chars per token: 3.22
```
