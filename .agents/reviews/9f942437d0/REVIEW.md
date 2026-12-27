---
branch: local/14777-review
commit: 9f942437d03941cb052a412894eed091a22090af
base: 48eee56df19728a08c0b44ff88125466a7f9fdd1
mode: fast
createdAt: 2026-12-07T20:41:56.892Z
isFinalized: true
groups: 76
rules: [no-try-catch-in-effect-code]
reviewId: 9f942437d0
---

_0 error(s), 1 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 9f942437d0-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/RegistrySource.ts:135

## Issues

# WARN 9f942437d0-1 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/RegistrySource.ts:135`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.89. The likeliest place is lines 135-147 (`const rebuildType = (record: PluginProtocol.TypeRecord): Type.AnyEntity[] => {`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `48eee56df19728a08c0b44ff88125466a7f9fdd1`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 59 uncertain, 80 clean, 0 unanswered
- left for an agentic reviewer: 44 batch(es)

```text
requests: 80 (44 verdicts re-asked with context the model requested)
estimated input tokens: 443435
billed input tokens: 412830 (cost $0.0173)
measured chars per token: 3.22
```
