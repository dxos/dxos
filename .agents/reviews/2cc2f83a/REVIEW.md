---
branch: HEAD
commit: 2cc2f83ab13776dfcc65fa6a76ce6f7fb625dcc8
base: c0626bdc67b69332d5465c6c6c89dc93853f75f7
mode: fast
createdAt: 2026-12-29T14:45:49.438Z
isFinalized: true
groups: 103
rules: [design-tokens-not-raw-spacing-sizing, no-sleep-in-test, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures]
reviewId: 2cc2f83a
---

_0 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 2cc2f83a-1 - ignored:pre-existing - per-test-mutable-fixtures - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138
- 2cc2f83a-2 - ignored:pre-existing - no-sleep-in-test - packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194
- 2cc2f83a-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:194
- 2cc2f83a-4 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui/src/components/Listbox/Listbox.stories.tsx:225
- 2cc2f83a-5 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui/src/components/Listbox/Listbox.stories.tsx:480

## Issues

# WARN 2cc2f83a-1 per-test-mutable-fixtures `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:138`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.87. The likeliest place is lines 138-155 (`const managingRequests: ScriptedLanguageModel.ScriptedRequest[] = [];`, location confidence 0.50). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2cc2f83a-2 no-sleep-in-test `packages/core/compute/agent-runtime/src/agent-service/light-threads.test.ts:194`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.93. The likeliest place is lines 194-215 (`const waitFor = (feed: Feed.Feed, done: (view: Reducer.ThreadView) => boolean...`, location confidence 0.36). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2cc2f83a-3 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:194`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.83. The likeliest place is lines 194-219 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.95). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2cc2f83a-4 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui/src/components/Listbox/Listbox.stories.tsx:225`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.81. The likeliest place is lines 225-240 (`const meta = {`, location confidence 0.49). Judged with added `imports, siblings` context after a first pass of 0.79. This is a single-shot classifier: confirm against the rule before acting.

# WARN 2cc2f83a-5 no-styling-wrapper-divs `packages/ui/react-ui/src/components/Listbox/Listbox.stories.tsx:480`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.92. The likeliest place is lines 480-491 (`const BoundedStory = ({ size = 'md' }: SizeArgs) => (`, location confidence 0.86). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `c0626bdc67b69332d5465c6c6c89dc93853f75f7`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 154 uncertain, 136 clean, 0 unanswered
- left for an agentic reviewer: 79 batch(es)

```text
requests: 188 (76 verdicts re-asked with context the model requested)
estimated input tokens: 2808144
billed input tokens: 2692214 (cost $0.1131)
measured chars per token: 3.13
```
