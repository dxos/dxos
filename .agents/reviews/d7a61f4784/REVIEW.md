---
branch: claude/brave-proskuriakova-32c6b9
commit: d7a61f4784136d2ce65d62f05073f49fe3a61f23
base: 2718cd4d54cc330b77282a0f4d14ec86eeff2d15
mode: fast
createdAt: 2026-12-07T20:05:56.503Z
isFinalized: true
groups: 142
rules: [error-messages-carry-context, errors-extend-base-error, flat-layer-composition, no-try-catch-in-effect-code, per-test-mutable-fixtures, structured-logging-not-console, test-real-scenario-not-narrower-proxy]
reviewId: d7a61f4784
---

_1 error(s), 8 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- d7a61f4784-1 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/agent-code-mode/src/dialect-effect.ts:258
- d7a61f4784-2 - ignored:pre-existing - test-real-scenario-not-narrower-proxy - packages/core/compute/agent-code-mode/src/producer.test.ts:73
- d7a61f4784-3 - resolved - per-test-mutable-fixtures - packages/core/compute/agent-code-mode/src/producer.test.ts:161
- d7a61f4784-4 - ignored:false-positive - error-messages-carry-context - packages/core/compute/agent-code-mode/src/producer.ts:299
- d7a61f4784-5 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:461
- d7a61f4784-6 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:197
- d7a61f4784-7 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/skill-hooks.test.ts:349
- d7a61f4784-8 - ignored:pre-existing - structured-logging-not-console - packages/core/compute/compute/src/Trace.ts:438
- d7a61f4784-9 - ignored:intentional - flat-layer-composition - packages/plugins/plugin-agent/src/operations/send-failure-notice.test.ts:87

## Issues

# ERROR d7a61f4784-1 errors-extend-base-error `packages/core/compute/agent-code-mode/src/dialect-effect.ts:258`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.93. The likeliest place is lines 258-262 (`class ArgumentError extends Schema.TaggedError<ArgumentError>('ArgumentError'...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-2 test-real-scenario-not-narrower-proxy `packages/core/compute/agent-code-mode/src/producer.test.ts:73`

System One judges this a likely violation of `test-real-scenario-not-narrower-proxy` (A test claiming end-to-end coverage must drive the real production path), p=0.80. The likeliest place is lines 73-84 (`AssistantTestLayer({`, location confidence 0.39). Judged with added `imports, test` context after a first pass of 0.76. This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-3 per-test-mutable-fixtures `packages/core/compute/agent-code-mode/src/producer.test.ts:161`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.85. The likeliest place is lines 161-174 (`TestHelpers.provideTestContext,`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-4 error-messages-carry-context `packages/core/compute/agent-code-mode/src/producer.ts:299`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.83. The likeliest place is lines 299-310 (`);`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-5 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:461`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 461-471 (`const tryParseJson = (text: string): unknown => {`, location confidence 0.47). This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-6 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:197`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 197-215 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-7 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/skill-hooks.test.ts:349`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 349-363 (`const failingModelLayer = (skills: Skill.Skill[], delegationStrategy?: Delega...`, location confidence 0.80). This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-8 structured-logging-not-console `packages/core/compute/compute/src/Trace.ts:438`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.91. The likeliest place is lines 438-461 (`export const mergeSinks = (sinks: readonly Sink[]): Sink => {`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# WARN d7a61f4784-9 flat-layer-composition `packages/plugins/plugin-agent/src/operations/send-failure-notice.test.ts:87`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 87-98 (`it.effect(`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `2718cd4d54cc330b77282a0f4d14ec86eeff2d15`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 508 uncertain, 352 clean, 0 unanswered
- left for an agentic reviewer: 99 batch(es)

```text
requests: 530 (319 verdicts re-asked with context the model requested)
estimated input tokens: 5922309
billed input tokens: 5501043 (cost $0.2310)
measured chars per token: 3.23
```
