---
branch: HEAD
commit: b08fa671c4f6a49900e047a6e6415041542fb97e
base: pub-1
mode: fast
createdAt: 2026-12-27T23:36:43.007Z
isFinalized: true
groups: 174
rules: [business-logic-out-of-ui, confirm-in-dialog-notify-in-toast, consistent-file-naming-within-folder, containers-share-core-hooks, design-tokens-not-raw-spacing-sizing, extract-non-rendering-logic-from-component, flat-layer-composition, load-refs-not-target, minimal-precise-tests, named-durations-and-budgets, no-casts, no-module-level-object-caches, no-styling-wrapper-divs]
reviewId: b08fa671c4
---

_2 error(s), 13 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- b08fa671c4-1 - ignored:false-positive - named-durations-and-budgets - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143
- b08fa671c4-2 - ignored:false-positive - minimal-precise-tests - packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179
- b08fa671c4-3 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-assistant/src/chat-model/thread.ts:310
- b08fa671c4-4 - ignored:pre-existing - load-refs-not-target - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41
- b08fa671c4-5 - ignored:pre-existing - flat-layer-composition - packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89
- b08fa671c4-6 - ignored:pre-existing - business-logic-out-of-ui - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:81
- b08fa671c4-7 - ignored:pre-existing - no-styling-wrapper-divs - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93
- b08fa671c4-8 - ignored:pre-existing - confirm-in-dialog-notify-in-toast - packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117
- b08fa671c4-9 - ignored:pre-existing - consistent-file-naming-within-folder - packages/stories/stories-brain/src/stories/Insights.stories.tsx:127
- b08fa671c4-10 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331
- b08fa671c4-11 - ignored:pre-existing - no-casts - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512
- b08fa671c4-12 - ignored:pre-existing - containers-share-core-hooks - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608
- b08fa671c4-13 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841
- b08fa671c4-14 - ignored:pre-existing - no-casts - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97
- b08fa671c4-15 - ignored:pre-existing - design-tokens-not-raw-spacing-sizing - packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:407

## Issues

# WARN b08fa671c4-1 named-durations-and-budgets `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:143`

System One judges this a likely violation of `named-durations-and-budgets` (Write durations as unit arithmetic and time budgets as shared named strategies), p=0.85. The likeliest place is lines 143-154 (`const settled = (page: Page): Promise<void> =>`, location confidence 0.72). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-2 minimal-precise-tests `packages/apps/composer-app/src/playwright/scenarios/perf-open-long-chat.spec.ts:179`

System One judges this a likely violation of `minimal-precise-tests` (Add the fewest tests that pin the change, each precise and readable), p=0.80. The likeliest place is lines 179-189 (`return height > 0 && top < innerHeight && !!row.textContent?.includes(answer);`, location confidence 0.48). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-3 no-module-level-object-caches `packages/plugins/plugin-assistant/src/chat-model/thread.ts:310`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 310-318 (`const deliveryRows = new WeakMap<`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-4 load-refs-not-target `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:41`

System One judges this a likely violation of `load-refs-not-target` (Read a Ref with `Database.load(ref)`, never `ref.target`), p=0.94. The likeliest place is lines 41-52 (`const handler: Operation.WithHandler<typeof GitHubOperation.GenerateWalkthrou...`, location confidence 0.99). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-5 flat-layer-composition `packages/plugins/plugin-github/src/operations/generate-walkthrough.ts:89`

System One judges this a likely violation of `flat-layer-composition` (Compose Effect layers flatly, as module-level values, with a single provide), p=0.84. The likeliest place is lines 89-100 (`narrate: (prompt) =>`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-6 business-logic-out-of-ui `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:81`

System One judges this a likely violation of `business-logic-out-of-ui` (Sync and integration logic lives in operations, not containers), p=0.85. The likeliest place is lines 81-92 (`),`, location confidence 0.31). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-7 no-styling-wrapper-divs `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:93`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.96. The likeliest place is lines 93-104 (`setPhase('idle');`, location confidence 0.71). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-8 confirm-in-dialog-notify-in-toast `packages/plugins/plugin-github/src/stories/Generate.stories.tsx:117`

System One judges this a likely violation of `confirm-in-dialog-notify-in-toast` (Confirm with an `AlertDialog` and report outcomes with a toast, never inline), p=0.89. The likeliest place is lines 117-131 (`{result && (`, location confidence 0.52). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-9 consistent-file-naming-within-folder `packages/stories/stories-brain/src/stories/Insights.stories.tsx:127`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 127-155 (`const meta = {`, location confidence 0.41). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-10 extract-non-rendering-logic-from-component `packages/ui/react-ui-board/src/components/Board/BoardCell.tsx:331`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.80. The likeliest place is lines 331-342 (`const focusPath = useRef<HTMLElement[]>([]);`, location confidence 0.38). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b08fa671c4-11 no-casts `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:512`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 512-535 (`}`, location confidence 0.87). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-12 containers-share-core-hooks `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:608`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.80. The likeliest place is lines 608-631 (`if (!viewport) {`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-13 no-styling-wrapper-divs `packages/ui/react-ui-feed/src/components/MessageList/MessageList.tsx:841`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.85. The likeliest place is lines 841-864 (`scrollbars={scrollbars}`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# ERROR b08fa671c4-14 no-casts `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:97`

System One judges this a likely violation of `no-casts` (No casts to silence the type-checker), p=0.94. The likeliest place is lines 97-121 (`parent.items!.splice(index + 1, 0, item);`, location confidence 0.69). This is a single-shot classifier: confirm against the rule before acting.

# WARN b08fa671c4-15 design-tokens-not-raw-spacing-sizing `packages/ui/react-ui-list/src/components/Tree/Tree.stories.tsx:407`

System One judges this a likely violation of `design-tokens-not-raw-spacing-sizing` (Spacing and sizing come from the design system's tokens, not raw Tailwind or arbitrary values), p=0.82. The likeliest place is lines 407-424 (`export const Large: Story = {`, location confidence 0.23). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `pub-1`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 15 violations written to fragments, 429 uncertain, 413 clean, 0 unanswered
- left for an agentic reviewer: 114 batch(es)

```text
requests: 470 (217 verdicts re-asked with context the model requested)
estimated input tokens: 4932085
billed input tokens: 4894358 (cost $0.2056)
measured chars per token: 3.02
```
