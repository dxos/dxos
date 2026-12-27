---
branch: dm/wonderful-ptolemy-w2ridq
commit: 758613cc6b7f142bb6145d778e613cf7f1dd7c56
base: 5495bdcfc91ae0738971ae849d3454c15776ce14
mode: fast
createdAt: 2026-12-24T13:51:19.139Z
isFinalized: true
groups: 80
rules: [attribute-every-decision, consistent-file-naming-within-folder, no-styling-wrapper-divs]
reviewId: 758613cc
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 758613cc-1 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-compute-samples/PLUGIN.mdl:109
- 758613cc-2 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-presenter/src/stories/SlideAssistant.stories.tsx:111
- 758613cc-3 - ignored:pre-existing - consistent-file-naming-within-folder - packages/plugins/plugin-presenter/src/stories/SlideAssistant.stories.tsx:208

## Issues

# WARN 758613cc-1 attribute-every-decision `packages/plugins/plugin-compute-samples/PLUGIN.mdl:109`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.86. The likeliest place is lines 109-123 (`affects: [F-1.1]`, location confidence 0.29). This is a single-shot classifier: confirm against the rule before acting.

# WARN 758613cc-2 no-styling-wrapper-divs `packages/plugins/plugin-presenter/src/stories/SlideAssistant.stories.tsx:111`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 111-124 (`data-artifact={slide.image?.uri ?? ''}`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 758613cc-3 consistent-file-naming-within-folder `packages/plugins/plugin-presenter/src/stories/SlideAssistant.stories.tsx:208`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.84. The likeliest place is lines 208-214 (`export const Default: Story = {};`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5495bdcfc91ae0738971ae849d3454c15776ce14`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 66 uncertain, 66 clean, 0 unanswered
- left for an agentic reviewer: 49 batch(es)

```text
requests: 74 (29 verdicts re-asked with context the model requested)
estimated input tokens: 539756
billed input tokens: 512633 (cost $0.0215)
measured chars per token: 3.16
```
