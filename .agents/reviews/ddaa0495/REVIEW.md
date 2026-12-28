---
branch: dm/quirky-rubin-ueteip
commit: ddaa049503254be7815a3163f61bd89609fc18de
base: 6182ac4b000fe8be7687ec9ad4f0755a6b578628
mode: fast
createdAt: 2026-12-27T16:33:27.233Z
isFinalized: true
groups: 69
rules: [consistent-file-naming-within-folder]
reviewId: ddaa0495
---

_0 error(s), 1 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- ddaa0495-1 - ignored:false-positive - consistent-file-naming-within-folder - packages/stories/stories-brain/src/stories/Insights.stories.tsx:125

## Issues

# WARN ddaa0495-1 consistent-file-naming-within-folder `packages/stories/stories-brain/src/stories/Insights.stories.tsx:125`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.82. The likeliest place is lines 125-153 (`const meta = {`, location confidence 0.35). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `6182ac4b000fe8be7687ec9ad4f0755a6b578628`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 74 uncertain, 56 clean, 0 unanswered
- left for an agentic reviewer: 50 batch(es)

```text
requests: 80 (44 verdicts re-asked with context the model requested)
estimated input tokens: 768610
billed input tokens: 743356 (cost $0.0312)
measured chars per token: 3.10
```
