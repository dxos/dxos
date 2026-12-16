---
branch: dm/compassionate-keller-t0pkgx
commit: 011483c9cb9b77a793b4bbed0bee17dc9dc4fb96
base: 1b4efd0e1ba9d3f0501e9b0b3840d78b58359860
mode: fast
createdAt: 2026-12-16T12:10:11.866Z
isFinalized: true
groups: 78
rules: [attribute-every-decision]
reviewId: 011483c9
---

_0 error(s), 1 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 011483c9-1 - ignored:false-positive - attribute-every-decision - packages/core/compute/assistant/docs/HARNESS.mdl:527

## Issues

# WARN 011483c9-1 attribute-every-decision `packages/core/compute/assistant/docs/HARNESS.mdl:527`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.83. The likeliest place is lines 527-550 (`````, location confidence 0.30). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `1b4efd0e1ba9d3f0501e9b0b3840d78b58359860`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 65 uncertain, 59 clean, 0 unanswered
- left for an agentic reviewer: 52 batch(es)

```text
requests: 62 (35 verdicts re-asked with context the model requested)
estimated input tokens: 958064
billed input tokens: 982838 (cost $0.0413)
measured chars per token: 2.92
```
