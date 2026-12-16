---
branch: worktree-transcript-recorder-lifecycle
commit: 30c22e8a59dd016ed7bcaeedb38afaeb49c5b44f
base: 97e4a7ddbc3dc7c8c1f1e2b90ed233db288df238
mode: fast
createdAt: 2026-12-16T19:25:28.421Z
isFinalized: true
groups: 106
rules: [jsdoc-non-obvious-identifiers]
reviewId: 30c22e8a59
---

_0 error(s), 1 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 30c22e8a59-1 - resolved - jsdoc-non-obvious-identifiers - packages/plugins/plugin-transcription/src/util/offers-recording.ts:1

## Issues

# WARN 30c22e8a59-1 jsdoc-non-obvious-identifiers `packages/plugins/plugin-transcription/src/util/offers-recording.ts:1`

System One judges this a likely violation of `jsdoc-non-obvious-identifiers` (Document a parameter, field, or handle whose meaning isn't obvious from its name), p=0.81. The likeliest place is lines 1-11 (`export const offersRecording = ({ role, companionTo }: { role?: string; compa...`, location confidence 1.00). Judged with added `importers, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `97e4a7ddbc3dc7c8c1f1e2b90ed233db288df238`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 1 violations written to fragments, 195 uncertain, 256 clean, 0 unanswered
- left for an agentic reviewer: 81 batch(es)

```text
requests: 258 (142 verdicts re-asked with context the model requested)
estimated input tokens: 1310738
billed input tokens: 1220448 (cost $0.0513)
measured chars per token: 3.22
```
