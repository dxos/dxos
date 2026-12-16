---
branch: dm/cool-volta-kklvc2
commit: 249c6b229a5f7ef8d8c744531d87c4b608e16d78
base: 1b4efd0e1ba9d3f0501e9b0b3840d78b58359860
mode: fast
createdAt: 2026-12-16T12:24:23.826Z
isFinalized: true
groups: 93
rules: [attribute-every-decision, flat-layer-composition, prefer-branded-types-over-raw-primitives]
reviewId: 249c6b22
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 249c6b22-1 - ignored:pre-existing - prefer-branded-types-over-raw-primitives - packages/core/compute/ai/src/Model.ts:360
- 249c6b22-2 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:795
- 249c6b22-3 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:24

## Issues

# WARN 249c6b22-1 prefer-branded-types-over-raw-primitives `packages/core/compute/ai/src/Model.ts:360`

System One judges this a likely violation of `prefer-branded-types-over-raw-primitives` (Type a domain value with its existing branded type, not a raw string), p=0.81. The likeliest place is lines 360-363 (`export interface Registry {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN 249c6b22-2 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:795`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 795-811 (`date: 2026-10-21`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 249c6b22-3 flat-layer-composition `packages/plugins/plugin-assistant/src/capabilities/edge-model-resolver.ts:24`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 24-35 (`const edgeModelResolver = Capability.makeModule(`, location confidence 0.91). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1b4efd0e1ba9d3f0501e9b0b3840d78b58359860`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 84 uncertain, 90 clean, 0 unanswered
- left for an agentic reviewer: 62 batch(es)

```text
requests: 100 (45 verdicts re-asked with context the model requested)
estimated input tokens: 899793
billed input tokens: 910950 (cost $0.0383)
measured chars per token: 2.96
```
