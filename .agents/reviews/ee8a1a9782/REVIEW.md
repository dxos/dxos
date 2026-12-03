---
branch: claude/brave-proskuriakova-32c6b9
commit: ee8a1a9782b73651b7c8c3c4fe3a8abef9920745
base: f75abf8382185e9f5af3c7813ccb3d71c7975d10
mode: fast
createdAt: 2026-11-30T20:27:32.193Z
isFinalized: true
groups: 138
rules: [code-not-in-strings, effect-fn-not-hand-wrapped-gen, errors-extend-base-error, flat-layer-composition, named-variants-not-undefined, no-try-catch-in-effect-code, one-test-suite-per-module]
reviewId: ee8a1a9782
---

_1 error(s), 8 warning(s)._

## Index

<!-- `- <id> - unresolved|ignored|resolved - <rule> - <file:line[:col]>` -->

- ee8a1a9782-1 - ignored:pre-existing - errors-extend-base-error - packages/core/compute/agent-code-mode/src/dialect-effect.ts:339
- ee8a1a9782-2 - ignored:pre-existing - effect-fn-not-hand-wrapped-gen - packages/core/compute/agent-code-mode/src/dialect-effect.ts:456
- ee8a1a9782-3 - ignored:pre-existing - code-not-in-strings - packages/core/compute/agent-code-mode/src/producer.test.ts:40
- ee8a1a9782-4 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-code-mode/src/producer.ts:410
- ee8a1a9782-5 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196
- ee8a1a9782-6 - ignored:false-positive - flat-layer-composition - packages/core/compute/agent-runtime/src/agent-service/skill-hooks.test.ts:349
- ee8a1a9782-7 - resolved - named-variants-not-undefined - packages/plugins/plugin-agent/src/operations/ensure-reply-sent.ts:88
- ee8a1a9782-8 - resolved - flat-layer-composition - packages/plugins/plugin-agent/src/operations/send-failure-notice.test.ts:83
- ee8a1a9782-9 - resolved - one-test-suite-per-module - packages/plugins/plugin-projects/src/operations/create-project.test.ts:116

## Issues

# ERROR ee8a1a9782-1 errors-extend-base-error `packages/core/compute/agent-code-mode/src/dialect-effect.ts:339`

System One judges this a likely violation of `errors-extend-base-error` (Error classes are defined with `BaseError.extend`, never by subclassing `Error` or a tagged-error factory), p=0.92. The likeliest place is lines 339-342 (`class ArgumentError extends Schema.TaggedError<ArgumentError>('ArgumentError'...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-2 effect-fn-not-hand-wrapped-gen `packages/core/compute/agent-code-mode/src/dialect-effect.ts:456`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.81. The likeliest place is lines 456-467 (`export const searchAll = (`, location confidence 0.70). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-3 code-not-in-strings `packages/core/compute/agent-code-mode/src/producer.test.ts:40`

System One judges this a likely violation of `code-not-in-strings` (Keep shipped or executed code in a real file, not a template string), p=0.81. The likeliest place is lines 40-48 (`const DIALECTS = [`, location confidence 0.26). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-4 no-try-catch-in-effect-code `packages/core/compute/agent-code-mode/src/producer.ts:410`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.91. The likeliest place is lines 410-422 (`const operationBehind = (tool: Tool.Any): Operation.Definition.Any | undefine...`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-5 no-try-catch-in-effect-code `packages/core/compute/agent-runtime/src/agent-service/session-process.ts:196`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 196-214 (`const resultPreview = (value: unknown): string | undefined => {`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-6 flat-layer-composition `packages/core/compute/agent-runtime/src/agent-service/skill-hooks.test.ts:349`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.82. The likeliest place is lines 349-363 (`const failingModelLayer = (skills: Skill.Skill[], delegationStrategy?: Delega...`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-7 named-variants-not-undefined `packages/plugins/plugin-agent/src/operations/ensure-reply-sent.ts:88`

System One judges this a likely violation of `named-variants-not-undefined` (Name every case of a decision result; don't let undefined or a boolean stand for one), p=0.82. The likeliest place is lines 88-99 (`Effect.catchCause((cause) =>`, location confidence 0.34). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-8 flat-layer-composition `packages/plugins/plugin-agent/src/operations/send-failure-notice.test.ts:83`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.83. The likeliest place is lines 83-94 (`it.effect(`, location confidence 0.51). This is a single-shot classifier: confirm against the rule before acting.

# WARN ee8a1a9782-9 one-test-suite-per-module `packages/plugins/plugin-projects/src/operations/create-project.test.ts:116`

System One judges this a likely violation of `one-test-suite-per-module` (A module's tests live in its one test file; an operation's tests in a suite named after it), p=0.84. The likeliest place is lines 116-127 (`describe('making a project with tasks', () => {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `f75abf8382185e9f5af3c7813ccb3d71c7975d10`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 450 uncertain, 356 clean, 0 unanswered
- left for an agentic reviewer: 87 batch(es)

```text
requests: 493 (283 verdicts re-asked with context the model requested)
estimated input tokens: 5138317
billed input tokens: 4763801 (cost $0.2001)
measured chars per token: 3.24
```

### Triage

- ee8a1a9782-1 to -5: pre-existing. None of the flagged lines changed in this PR (`git blame` against the merge-base).
- ee8a1a9782-6: false positive. `failingModelLayer` takes each test's skills and strategy, and each test provides it once.
- ee8a1a9782-7: `repliedIn` returns the named `ReplyStatus` (`replied`, `silent`, `unknown`) instead of `true`, `false` and `undefined`.
- ee8a1a9782-8: the failed-lookup test's layer is the module-level `UnreadableRegistryLayer`.
- ee8a1a9782-9: the regression test moved into the `ProjectOperation.Create` suite.
