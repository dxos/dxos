---
branch: dm/gallant-ramanujan-cayd8l
commit: 000cc14b368e6de47b1c6b68a60803cfea8b4385
base: 16c16c7abff4978b03948b35bde784c7edf5744b
mode: fast
createdAt: 2026-12-02T09:39:27.724Z
isFinalized: true
groups: 84
rules: [change-behavior-inside-existing-api, code-not-in-strings, consistent-file-naming-within-folder, flat-layer-composition, inline-obj-parent, stable-component-for-optional-content]
reviewId: 000cc14b
---

_0 error(s), 6 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 000cc14b-1 - ignored - flat-layer-composition - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:49
- 000cc14b-2 - ignored - code-not-in-strings - packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:77
- 000cc14b-3 - resolved - stable-component-for-optional-content - packages/stories/stories-assistant/src/modules/ServicesModule.tsx:66
- 000cc14b-4 - ignored - change-behavior-inside-existing-api - packages/stories/stories-assistant/src/scripts/support-agent.ts:232
- 000cc14b-5 - resolved - consistent-file-naming-within-folder - packages/stories/stories-assistant/src/stories/support/SupportAgent.stories.tsx:53
- 000cc14b-6 - ignored - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:518

## Issues

# WARN 000cc14b-1 flat-layer-composition `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:49`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.86. The likeliest place is lines 49-60 (`const testLayer = (types: Type.AnyEntity[] = []) =>`, location confidence 0.88). This is a single-shot classifier: confirm against the rule before acting.

# WARN 000cc14b-2 code-not-in-strings `packages/plugins/plugin-script/src/runtime/ModuleRunner.test.ts:77`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.92. The likeliest place is lines 77-82 (`const ECHO = ``, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 000cc14b-3 stable-component-for-optional-content `packages/stories/stories-assistant/src/modules/ServicesModule.tsx:66`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.80. The likeliest place is lines 66-77 (`<ScrollArea.Root>`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 000cc14b-4 change-behavior-inside-existing-api `packages/stories/stories-assistant/src/scripts/support-agent.ts:232`

System One judges this a likely violation of `change-behavior-inside-existing-api` (Put a fix or variant inside the existing API; don't grow a sibling, hybrid, or /lazy twin), p=0.86. The likeliest place is lines 232-236 (`export const supportAgentCatalog = ScriptedScene.make([agent, hyperdrive({ ca...`, location confidence 0.94). This is a single-shot classifier: confirm against the rule before acting.

# WARN 000cc14b-5 consistent-file-naming-within-folder `packages/stories/stories-assistant/src/stories/support/SupportAgent.stories.tsx:53`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 53-65 (`export const Default: Story = { ...supportAgent };`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 000cc14b-6 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:518`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.88. The likeliest place is lines 518-529 (`Obj.setParent(agent, project);`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `16c16c7abff4978b03948b35bde784c7edf5744b`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 6 violations written to fragments, 193 uncertain, 221 clean, 0 unanswered
- left for an agentic reviewer: 59 batch(es)

```text
requests: 276 (100 verdicts re-asked with context the model requested)
estimated input tokens: 1896492
billed input tokens: 1800087 (cost $0.0756)
measured chars per token: 3.16
```
