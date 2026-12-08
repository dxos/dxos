---
branch: claude/discord-skill-agent-can-enable
commit: 9c2ccc8b86f2bb1f285bb8b861c310220bee589d
base: f6c6a70b2d67df216597783384461e35d373ad27
mode: fast
createdAt: 2026-12-08T14:32:42.986Z
isFinalized: true
groups: 86
rules: [errors-extend-base-error]
reviewId: 9c2ccc8b86
---

_1 error(s), 0 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 9c2ccc8b86-1 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/agent-code-mode/src/dialect-effect.ts:258

## Issues

# ERROR 9c2ccc8b86-1 errors-extend-base-error `packages/core/compute/agent-code-mode/src/dialect-effect.ts:258`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 258-262 (`class ArgumentError extends Schema.TaggedError<ArgumentError>('ArgumentError'...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `f6c6a70b2d67df216597783384461e35d373ad27`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 156 uncertain, 132 clean, 0 unanswered
- left for an agentic reviewer: 67 batch(es)

```text
requests: 171 (97 verdicts re-asked with context the model requested)
estimated input tokens: 1545325
billed input tokens: 1427659 (cost $0.0600)
measured chars per token: 3.25
```
