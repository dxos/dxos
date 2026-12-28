---
branch: HEAD
commit: b5c0d4c4e0509bb0a2a57ed1742773a525ee110e
base: 7389f5bfbcc706238346082a8ad633d6a3d055eb
mode: fast
createdAt: 2026-12-28T02:41:56.947Z
isFinalized: true
groups: 90
rules: [attribute-every-decision, test-real-scenario-not-narrower-proxy]
reviewId: b5c0d4c4
---

_0 error(s), 2 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b5c0d4c4-1 - ignored:pre-existing - attribute-every-decision - packages/plugins/plugin-assistant/PLUGIN.mdl:985
- b5c0d4c4-2 - ignored:false-positive - test-real-scenario-not-narrower-proxy - packages/plugins/plugin-coding/src/RepositoryExtension.test.ts:41

## Issues

# WARN b5c0d4c4-1 attribute-every-decision `packages/plugins/plugin-assistant/PLUGIN.mdl:985`

System One judges this a likely violation of `attribute-every-decision` (Attribute each decision to whoever made it, and settle the spec before the code), p=0.85. The likeliest place is lines 985-1008 (`date: 2026-10-21`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN b5c0d4c4-2 test-real-scenario-not-narrower-proxy `packages/plugins/plugin-coding/src/RepositoryExtension.test.ts:41`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.84. The likeliest place is lines 41-52 (`const layer = (script: ScriptedLanguageModel.ScriptedTurn[] = []) =>`, location confidence 0.32). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7389f5bfbcc706238346082a8ad633d6a3d055eb`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 2 violations written to fragments, 96 uncertain, 82 clean, 0 unanswered
- left for an agentic reviewer: 65 batch(es)

```text
requests: 101 (70 verdicts re-asked with context the model requested)
estimated input tokens: 993121
billed input tokens: 964120 (cost $0.0405)
measured chars per token: 3.09
```
