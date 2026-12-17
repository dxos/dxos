---
branch: dm/wonderful-ptolemy-w2ridq
commit: 5a484e23ac843ab3fd7ebe91baf57f2f7daa89ff
base: c6f2ccb2881c5e7d8a10c1d8317424a70ebca9e2
mode: fast
createdAt: 2026-12-17T09:40:43.049Z
isFinalized: true
groups: 18
rules: [attribute-every-decision]
reviewId: 5a484e23
---

_0 error(s), 1 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 5a484e23-1 - ignored:false-positive - attribute-every-decision - packages/plugins/plugin-compute-samples/PLUGIN.mdl:73

## Issues

# WARN 5a484e23-1 attribute-every-decision `packages/plugins/plugin-compute-samples/PLUGIN.mdl:73`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.84. The likeliest place is lines 73-84 (`date: 2026-12-14`, location confidence 0.24). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `c6f2ccb2881c5e7d8a10c1d8317424a70ebca9e2`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 11 uncertain, 6 clean, 0 unanswered
- left for an agentic reviewer: 11 batch(es)

```text
requests: 5 (5 verdicts re-asked with context the model requested)
estimated input tokens: 32015
billed input tokens: 31457 (cost $0.0013)
measured chars per token: 3.05
```
