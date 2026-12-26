---
branch: HEAD
commit: 3a199e2bdd03a189ecfe2ec5a555c39a5f6cd0be
base: 7e7aa440e6becf395ba4a815cd50770841e6f264
mode: fast
createdAt: 2026-12-26T17:07:04.216Z
isFinalized: true
groups: 84
rules: [no-unused-new-api, structured-logging-not-console]
reviewId: 3a199e2bdd0
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 3a199e2bdd0-1 - ignored:false-positive - no-unused-new-api - packages/common/qa/src/node/login.ts:65
- 3a199e2bdd0-2 - ignored:intentional - structured-logging-not-console - packages/common/qa/src/node/login.ts:65
- 3a199e2bdd0-3 - ignored:pre-existing - structured-logging-not-console - packages/common/qa/src/node/read-command.ts:219

## Issues

# WARN 3a199e2bdd0-1 no-unused-new-api `packages/common/qa/src/node/login.ts:65`

System One judges this a likely violation of `no-unused-new-api` (Don't add or export API that nothing calls), p=0.80. The likeliest place is lines 65-75 (`export const login = async (options: LoginOptions): Promise<number> => {`, location confidence 0.99). Judged with added `diff, importers, public-api` context after a first pass of 0.65. This is a single-shot classifier: confirm against the rule before acting.

# WARN 3a199e2bdd0-2 structured-logging-not-console `packages/common/qa/src/node/login.ts:65`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 65-75 (`export const login = async (options: LoginOptions): Promise<number> => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN 3a199e2bdd0-3 structured-logging-not-console `packages/common/qa/src/node/read-command.ts:219`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.84. The likeliest place is lines 219-233 (`export const read = async (options: ReadCommandOptions): Promise<number> => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7e7aa440e6becf395ba4a815cd50770841e6f264`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 88 uncertain, 104 clean, 0 unanswered
- left for an agentic reviewer: 59 batch(es)

```text
requests: 112 (42 verdicts re-asked with context the model requested)
estimated input tokens: 743919
billed input tokens: 736910 (cost $0.0310)
measured chars per token: 3.03
```

### Notes

- 3a199e2bdd0-1: `login` is called by `packages/common/qa/bin/qa.ts`.
- 3a199e2bdd0-2 and 3a199e2bdd0-3: both print the output of a terminal command, which is not a log.
