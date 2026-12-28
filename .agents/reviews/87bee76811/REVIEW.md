---
branch: HEAD
commit: 87bee768119bf8dda50e928c7ca9ada7bb7aa85c
base: pub-1
mode: fast
createdAt: 2026-12-27T23:47:42.405Z
isFinalized: true
groups: 194
rules: [business-logic-out-of-ui, confirm-in-dialog-notify-in-toast, consistent-file-naming-within-folder, containers-share-core-hooks, design-tokens-not-raw-spacing-sizing, error-messages-carry-context, extract-non-rendering-logic-from-component, flat-layer-composition, import-as-namespace-is-all-or-nothing, load-refs-not-target, minimal-precise-tests, named-durations-and-budgets, no-casts, no-module-level-object-caches, no-styling-wrapper-divs, no-try-catch-in-effect-code, per-test-mutable-fixtures]
reviewId: 87bee76811
---

_2 error(s), 17 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 87bee76811-1 - ignored:false-positive - named-durations-and-budgets - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143
- 87bee76811-2 - ignored:false-positive - minimal-precise-tests - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179
- 87bee76811-3 - ignored:pre-existing - no-try-catch-in-effect-code - packages/core/compute/assistant/src/harness/Harness.ts:194
- 87bee76811-4 - ignored:pre-existing - import-as-namespace-is-all-or-nothing - packages/core/compute/compute/src/trajectory/Transcript.ts:1
- 87bee76811-5 - ignored:pre-existing - per-test-mutable-fixtures - packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1
- 87bee76811-6 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:310
- 87bee76811-7 - ignored:pre-existing - load-refs-not-target - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41
- 87bee76811-8 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89
- 87bee76811-9 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:69
- 87bee76811-10 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93
- 87bee76811-11 - ignored:pre-existing - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117
- 87bee76811-12 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-brain/src/stories/Insights.stories.tsx:127
- 87bee76811-13 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331
- 87bee76811-14 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512
- 87bee76811-15 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608
- 87bee76811-16 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841
- 87bee76811-17 - ignored:pre-existing - no-casts - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97
- 87bee76811-18 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354
- 87bee76811-19 - ignored:pre-existing - error-messages-carry-context - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:443

## Issues

# WARN 87bee76811-1 named-durations-and-budgets `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.82. The likeliest place is lines 143-154 (`const settled = (page: Page): Promise<void> =>`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-2 minimal-precise-tests `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.82. The likeliest place is lines 179-189 (`return height > 0 && top < innerHeight && !!row.textContent?.includes(answer);`, location confidence 0.43). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-3 no-try-catch-in-effect-code `packages/core/compute/assistant/src/harness/Harness.ts:194`

System One judges this a likely violation of `no-try-catch-in-effect-code` (Handle errors with Effect's error channel, never try/catch), p=0.85. The likeliest place is lines 194-219 (`export const FAILED_REQUEST_HOOK_TIMEOUT = Duration.seconds(30);`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-4 import-as-namespace-is-all-or-nothing `packages/core/compute/compute/src/trajectory/Transcript.ts:1`

System One judges this a likely violation of `import-as-namespace-is-all-or-nothing` (A namespace module's directive, filename, re-export and import sites must agree), p=0.80. The likeliest place is lines 1-12 (`import { type ContentBlock } from '@dxos/types';`, location confidence 0.68). Judged with added `importers` context after a first pass of 0.75. This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-5 per-test-mutable-fixtures `packages/plugins/plugin-assistant/src/chat-model/lanes.test.ts:1`

System One judges this a likely violation of `per-test-mutable-fixtures` (Mutable test state is created per test; stateless layers stay module-level), p=0.89. The likeliest place is lines 1-21 (`import { describe, test } from 'vitest';`, location confidence 0.65). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-6 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:310`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 310-318 (`const deliveryRows = new WeakMap<`, location confidence 0.82). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-7 load-refs-not-target `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41`

System One judges this a likely violation of `load-refs-not-target` (Read a Ref with `Database.load(ref)`, never `ref.target`), p=0.95. The likeliest place is lines 41-52 (`const handler: Operation.WithHandler<typeof GitHubOperation.GenerateWalkthrou...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-8 flat-layer-composition `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.81. The likeliest place is lines 89-100 (`narrate: (prompt) =>`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-9 business-logic-out-of-ui `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:69`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.85. The likeliest place is lines 69-80 (`title: pullRequest.title,`, location confidence 0.33). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-10 no-styling-wrapper-divs `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 93-104 (`setPhase('idle');`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-11 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.85. The likeliest place is lines 117-131 (`{result && (`, location confidence 0.60). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-12 consistent-file-naming-within-folder `packages/stories/stories-brain/src/stories/Insights.stories.tsx:127`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.82. The likeliest place is lines 127-155 (`const meta = {`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-13 extract-non-rendering-logic-from-component `packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.82. The likeliest place is lines 331-342 (`const focusPath = useRef<HTMLElement[]>([]);`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 87bee76811-14 no-casts `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 512-535 (`}`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-15 containers-share-core-hooks `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.82. The likeliest place is lines 608-631 (`if (!viewport) {`, location confidence 0.39). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-16 no-styling-wrapper-divs `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.84. The likeliest place is lines 841-864 (`scrollbars={scrollbars}`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# ERROR 87bee76811-17 no-casts `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.95. The likeliest place is lines 97-121 (`parent.items!.splice(index + 1, 0, item);`, location confidence 0.62). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-18 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:354`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.83. The likeliest place is lines 354-377 (`);`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

# WARN 87bee76811-19 error-messages-carry-context `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:443`

System One judges this a likely violation of `error-messages-carry-context` (An error carries the identifier that lets it be traced), p=0.80. The likeliest place is lines 443-468 (`export const Multiline: Story = {`, location confidence 0.42). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `pub-1`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 19 violations written to fragments, 311 uncertain, 837 clean, 0 unanswered
- left for an agentic reviewer: 120 batch(es)

```text
requests: 516 (165 verdicts re-asked with context the model requested)
estimated input tokens: 6337010
billed input tokens: 6145116 (cost $0.2581)
measured chars per token: 3.09
```
