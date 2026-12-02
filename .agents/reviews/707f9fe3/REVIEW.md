---
branch: dm/gallant-ramanujan-cayd8l
commit: 707f9fe3246e18e710e9c2cfa19b017c8835811e
base: 56b78ea9959d6b262dfaa74179d31097e275c519
mode: fast
createdAt: 2026-12-02T13:34:35.770Z
isFinalized: true
groups: 71
rules: [change-behavior-inside-existing-api, consistent-file-naming-within-folder, inline-obj-parent]
reviewId: 707f9fe3
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- 707f9fe3-1 - ignored - change-behavior-inside-existing-api - packages/stories/stories-assistant/src/scripts/support-agent.ts:232
- 707f9fe3-2 - ignored - consistent-file-naming-within-folder - packages/stories/stories-assistant/src/stories/support/SupportAgent.stories.tsx:53
- 707f9fe3-3 - ignored - inline-obj-parent - packages/stories/stories-assistant/src/testing/decorators.tsx:518

## Issues

# WARN 707f9fe3-1 change-behavior-inside-existing-api `packages/stories/stories-assistant/src/scripts/support-agent.ts:232`

System One judges this a likely violation of `change-behavior-inside-existing-api` (Put a fix or variant inside the existing API; don't grow a sibling, hybrid, or /lazy twin), p=0.84. The likeliest place is lines 232-236 (`export const supportAgentCatalog = ScriptedScene.make([agent, hyperdrive({ ca...`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 707f9fe3-2 consistent-file-naming-within-folder `packages/stories/stories-assistant/src/stories/support/SupportAgent.stories.tsx:53`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.80. The likeliest place is lines 53-65 (`export const Default: Story = { ...supportAgent };`, location confidence 0.62). Judged with added `package, siblings` context after a first pass of 0.78. This is a single-shot classifier: confirm against the rule before acting.

# WARN 707f9fe3-3 inline-obj-parent `packages/stories/stories-assistant/src/testing/decorators.tsx:518`

System One judges this a likely violation of `inline-obj-parent` (Set parent at make time with [Obj.Parent]), p=0.85. The likeliest place is lines 518-529 (`Obj.setParent(agent, project);`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `56b78ea9959d6b262dfaa74179d31097e275c519`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 195 uncertain, 197 clean, 0 unanswered
- left for an agentic reviewer: 51 batch(es)

```text
requests: 275 (95 verdicts re-asked with context the model requested)
estimated input tokens: 1810690
billed input tokens: 1725035 (cost $0.0725)
measured chars per token: 3.15
```
