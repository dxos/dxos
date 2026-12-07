---
branch: claude/kai-offsite-eval
commit: 17847dce374593daa3cc8fedf2dd45502dcdf0b3
base: 48eee56df19728a08c0b44ff88125466a7f9fdd1
mode: fast
createdAt: 2026-12-07T17:12:47.857Z
isFinalized: true
groups: 70
rules: [no-try-catch-in-effect-code]
reviewId: 17847dce37
---

_0 error(s), 1 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 17847dce37-1 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/plugin-host-cloudflare/src/RegistrySource.ts:134

## Issues

# WARN 17847dce37-1 no-try-catch-in-effect-code `packages/core/compute/plugin-host-cloudflare/src/RegistrySource.ts:134`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.88. The likeliest place is lines 134-146 (`const rebuildType = (record: PluginProtocol.TypeRecord): Type.AnyEntity[] => {`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Dispositions

- 17847dce37-1 ignored:pre-existing: `rebuildType` and its `try`/`catch` predate this PR, which only calls it from the new
  memoized `listedTypes`; it is plain Promise code that turns one unrebuildable type record into none, not Effect code.

### System One pass

- model: jev-latest
- base for context: `48eee56df19728a08c0b44ff88125466a7f9fdd1`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 52 uncertain, 80 clean, 0 unanswered
- left for an agentic reviewer: 41 batch(es)

```text
requests: 73 (35 verdicts re-asked with context the model requested)
estimated input tokens: 387764
billed input tokens: 359792 (cost $0.0151)
measured chars per token: 3.23
```
