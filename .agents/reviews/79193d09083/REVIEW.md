---
branch: HEAD
commit: 79193d090839f5dc47fa55216852c93f51801757
base: 7e7aa440e6becf395ba4a815cd50770841e6f264
mode: fast
createdAt: 2026-12-26T16:49:33.031Z
isFinalized: true
groups: 84
rules: [no-try-catch-in-effect-code, structured-logging-not-console]
reviewId: 79193d09083
---

_0 error(s), 3 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 79193d09083-1 - ignored:false-positive - no-try-catch-in-effect-code - packages/common/qa/src/node/login.ts:30
- 79193d09083-2 - ignored:intentional - structured-logging-not-console - packages/common/qa/src/node/login.ts:30
- 79193d09083-3 - ignored:pre-existing - structured-logging-not-console - packages/common/qa/src/node/read-command.ts:219

## Issues

# WARN 79193d09083-1 no-try-catch-in-effect-code `packages/common/qa/src/node/login.ts:30`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.87. The likeliest place is lines 30-41 (`export const login = async ({ url = DEFAULT_URL, stdin }: { url?: string; std...`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 79193d09083-2 structured-logging-not-console `packages/common/qa/src/node/login.ts:30`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.93. The likeliest place is lines 30-41 (`export const login = async ({ url = DEFAULT_URL, stdin }: { url?: string; std...`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 79193d09083-3 structured-logging-not-console `packages/common/qa/src/node/read-command.ts:219`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.85. The likeliest place is lines 219-233 (`export const read = async (options: ReadCommandOptions): Promise<number> => {`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `7e7aa440e6becf395ba4a815cd50770841e6f264`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 3 violations written to fragments, 85 uncertain, 105 clean, 0 unanswered
- left for an agentic reviewer: 58 batch(es)

```text
requests: 109 (42 verdicts re-asked with context the model requested)
estimated input tokens: 698730
billed input tokens: 693924 (cost $0.0291)
measured chars per token: 3.02
```

### Notes

- 79193d09083-1: the `try` is around a synchronous child process in a plain async function, not in Effect code; the Effect part of `login` uses its `Exit`. The caught error is dropped on purpose, since that of a failed `op` can carry the token.
- 79193d09083-2: `login` is the body of a terminal command, so what it prints is its output, not a log.
- 79193d09083-3: the line prints the answer of a terminal command, and this change does not touch it.
