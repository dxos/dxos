---
branch: worktree-pr-14896-fixes
commit: 8e2c82ce07d8b354d38f371c9079bb10df7eaa3c
base: 12ba949e980810f4f407bea639473af2630e9709
mode: fast
createdAt: 2026-12-24T11:06:07.037Z
isFinalized: true
groups: 213
rules: [per-test-mutable-fixtures, repo-scripts-are-typescript-on-bun]
reviewId: 8e2c82ce07d
---

_0 error(s), 2 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 8e2c82ce07d-1 - resolved - repo-scripts-are-typescript-on-bun - .github/workflows/check.yml:199
- 8e2c82ce07d-2 - ignored:pre-existing - per-test-mutable-fixtures - packages/reflect/deus/src/schema/codec.test.ts:64

## Issues

# WARN 8e2c82ce07d-1 repo-scripts-are-typescript-on-bun `.github/workflows/check.yml:199`

System One judges this a likely violation of `repo-scripts-are-typescript-on-bun` (New repo scripts are TypeScript run with Bun), p=0.99. This is a single-shot classifier: confirm against the rule before acting.

# WARN 8e2c82ce07d-2 per-test-mutable-fixtures `packages/reflect/deus/src/schema/codec.test.ts:64`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.86. The likeliest place is lines 64-77 (`const parse = (text: string) => {`, location confidence 0.83). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `12ba949e980810f4f407bea639473af2630e9709`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 2 violations written to fragments, 101 uncertain, 1653 clean, 0 unanswered
- left for an agentic reviewer: 52 batch(es)

```text
requests: 1027 (52 verdicts re-asked with context the model requested)
estimated input tokens: 3618134
billed input tokens: 3628975 (cost $0.1524)
measured chars per token: 2.99
```
