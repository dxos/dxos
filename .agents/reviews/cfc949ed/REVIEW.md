---
branch: HEAD
commit: cfc949edea4c99c9cb8eca0080c89ce0a801f082
base: 473b6fade6a96ea23d324e188348735bf81b60f4
mode: fast
createdAt: 2026-12-30T17:00:17.663Z
isFinalized: true
groups: 80
rules: [test-at-owning-package]
reviewId: cfc949ed
---

_0 error(s), 1 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- cfc949ed-1 - ignored:false-positive - test-at-owning-package - packages/plugins/plugin-client/src/capabilities/layer-specs.test.ts:21

## Issues

# WARN cfc949ed-1 test-at-owning-package `packages/plugins/plugin-client/src/capabilities/layer-specs.test.ts:21`

System One judges this a likely violation of `test-at-owning-package` (Test behavior in the lowest package that implements it, not through a plugin), p=0.85. The likeliest place is lines 21-32 (`describe('SqlService of the app', () => {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `473b6fade6a96ea23d324e188348735bf81b60f4`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 77 uncertain, 83 clean, 0 unanswered
- left for an agentic reviewer: 53 batch(es)

```text
requests: 80 (50 verdicts re-asked with context the model requested)
estimated input tokens: 520462
billed input tokens: 478551 (cost $0.0201)
measured chars per token: 3.26
```
