---
branch: claude/service-discovery-followups-179683784315397
commit: 8a12220c780cc00aa3ddf867c40cd10879a89de7
base: 5d9faab8a87ca1d758a3595586cd5ebe47c6702b
mode: fast
createdAt: 2026-12-09T18:36:07.499Z
isFinalized: true
groups: 165
rules: [code-not-in-strings, import-as-namespace-is-all-or-nothing, namespace-export-with-internal-hiding, no-casts, no-hand-rolled-lists, no-styling-wrapper-divs, reactive-state-via-atom-bridge, stable-component-for-optional-content, story-for-new-ui-component, test-real-scenario-not-narrower-proxy]
reviewId: 8a12220c
---

_1 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 8a12220c-1 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/apps/composer-app/src/demo/service-discovery/model.test.ts:54
- 8a12220c-2 - ignored:intentional - code-not-in-strings - packages/apps/composer-app/src/demo/service-discovery/model.ts:52
- 8a12220c-3 - ignored:intentional - no-hand-rolled-lists - packages/plugins/plugin-registry/src/components/ServicesPanel/ServiceRegistries.tsx:44
- 8a12220c-4 - ignored:intentional - stable-component-for-optional-content - packages/plugins/plugin-registry/src/components/ServicesPanel/ServicesPanel.tsx:107
- 8a12220c-5 - resolved - no-casts - packages/plugins/plugin-registry/src/containers/index.ts:1
- 8a12220c-6 - ignored:false-positive - story-for-new-ui-component - packages/plugins/plugin-registry/src/containers/SpaceServicesRegistries/SpaceServicesRegistries.tsx:16
- 8a12220c-7 - ignored:pre-existing - reactive-state-via-atom-bridge - packages/plugins/plugin-registry/src/hooks/useServices.ts:40
- 8a12220c-8 - ignored:false-positive - namespace-export-with-internal-hiding - packages/plugins/plugin-registry/src/index.ts:1
- 8a12220c-9 - ignored:false-positive - import-as-namespace-is-all-or-nothing - packages/plugins/plugin-registry/src/RecommendedServices.ts:1
- 8a12220c-10 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:399

## Issues

# WARN 8a12220c-1 test-real-scenario-not-narrower-proxy `packages/apps/composer-app/src/demo/service-discovery/model.test.ts:54`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.81. The likeliest place is lines 54-64 (`const requestAfter = (count: number): ScriptedLanguageModel.ScriptedRequest => {`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-2 code-not-in-strings `packages/apps/composer-app/src/demo/service-discovery/model.ts:52`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.97. The likeliest place is lines 52-63 (`const places = yield* client.run({ searchStringsArray: ['attractions'], locat...`, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-3 no-hand-rolled-lists `packages/plugins/plugin-registry/src/components/ServicesPanel/ServiceRegistries.tsx:44`

System One judges this a likely violation of `no-hand-rolled-lists` (Any collection of rows is a `@dxos/react-ui-list` primitive), p=0.87. The likeliest place is lines 44-55 (`<Layout.Container gutter='md' padBlock>`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-4 stable-component-for-optional-content `packages/plugins/plugin-registry/src/components/ServicesPanel/ServicesPanel.tsx:107`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.82. The likeliest place is lines 107-118 (`)}`, location confidence 0.27). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 8a12220c-5 no-casts `packages/plugins/plugin-registry/src/containers/index.ts:1`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.87. The likeliest place is lines 1-15 (`import { type ComponentType, lazy } from 'react';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-6 story-for-new-ui-component `packages/plugins/plugin-registry/src/containers/SpaceServicesRegistries/SpaceServicesRegistries.tsx:16`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.89. The likeliest place is lines 16-26 (`export const SpaceServicesRegistries = () => {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-7 reactive-state-via-atom-bridge `packages/plugins/plugin-registry/src/hooks/useServices.ts:40`

System One judges this a likely violation of `reactive-state-via-atom-bridge` (Reactively-observed state is backed by an atom through the established bridge, not a hand-rolled subscription), p=0.92. The likeliest place is lines 40-51 (`const useFork = (effect: Effect.Effect<unknown> | undefined) => {`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-8 namespace-export-with-internal-hiding `packages/plugins/plugin-registry/src/index.ts:1`

System One judges this a likely violation of `namespace-export-with-internal-hiding` (A package barrel exports explicitly, never by wildcard), p=0.85. The likeliest place is lines 1-13 (`export * from './types/index.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-9 import-as-namespace-is-all-or-nothing `packages/plugins/plugin-registry/src/RecommendedServices.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.84. The likeliest place is lines 1-8 (`export * from './recommended.ts';`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 8a12220c-10 no-styling-wrapper-divs `packages/ui/react-ui-assistant/src/widgets/ToolWidget.tsx:399`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 399-410 (`const ToolSection = ({ label, data }: { label: string; data: unknown }) => (`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5d9faab8a87ca1d758a3595586cd5ebe47c6702b`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 10 violations written to fragments, 213 uncertain, 954 clean, 0 unanswered
- left for an agentic reviewer: 90 batch(es)

```text
requests: 500 (134 verdicts re-asked with context the model requested)
estimated input tokens: 3534707
billed input tokens: 3290909 (cost $0.1382)
measured chars per token: 3.22
```

Triage notes: 1 is a unit test of the scripted model and claims no end-to-end coverage. 2 is the program the mocked
model emits as its tool call, so it is a string by design. 3 renders the registries as the plugin registry's cards, as
the user asked. 4 shows the detail pane only while a listing is selected, which is the split layout. 5 drops the `any`
from the new lazy export. 6 is covered by the `Companion` stories of the component it wraps. 8 and 9 follow the
package's existing `export * as` namespace modules. 7 and 10 predate this PR.

