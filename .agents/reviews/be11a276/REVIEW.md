---
branch: dm/dazzling-einstein-gnm0ck
commit: be11a276decd00af00ffeed016f0825bbc5c62ae
base: 09baafb2b91f1111f848a58801408ad06d6268f0
mode: fast
createdAt: 2026-12-27T17:08:23.582Z
isFinalized: true
groups: 155
rules: [atom-family-keys, atom-lifetime-bound-to-owner, containers-share-core-hooks, no-module-level-object-caches, no-sleep-in-test, no-styling-wrapper-divs, stable-component-for-optional-content, story-for-new-ui-component]
reviewId: be11a276
---

_0 error(s), 9 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- be11a276-1 - ignored:pre-existing - stable-component-for-optional-content - packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:122
- be11a276-2 - ignored:intentional - no-sleep-in-test - packages/plugins/plugin-qa/src/components/queries.test.ts:30
- be11a276-3 - ignored:intentional - atom-lifetime-bound-to-owner - packages/plugins/plugin-qa/src/components/queries.ts:76
- be11a276-4 - ignored:pre-existing - atom-family-keys - packages/plugins/plugin-qa/src/components/queries.ts:85
- be11a276-5 - ignored:pre-existing - no-module-level-object-caches - packages/plugins/plugin-qa/src/components/queries.ts:85
- be11a276-6 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/plugins/plugin-qa/src/components/Results/Results.stories.tsx:73
- be11a276-7 - ignored:pre-existing - containers-share-core-hooks - packages/plugins/plugin-qa/src/components/ResultsTable/ResultsTable.tsx:236
- be11a276-8 - resolved - no-styling-wrapper-divs - packages/plugins/plugin-qa/src/components/ResultsTable/TimelineMenu.tsx:17
- be11a276-9 - ignored:false-positive - story-for-new-ui-component - packages/plugins/plugin-qa/src/components/ResultsTable/TimelineMenu.tsx:17

## Issues

# WARN be11a276-1 stable-component-for-optional-content `packages/plugins/plugin-qa/src/components/Dashboard/Dashboard.tsx:122`

System One judges this a likely violation of `stable-component-for-optional-content` (Render one always-present component that handles its empty case), p=0.85. The likeliest place is lines 122-135 (`matrix.runs.length === 0 && !isMain ? (`, location confidence 0.68). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-2 no-sleep-in-test `packages/plugins/plugin-qa/src/components/queries.test.ts:30`

System One judges this a likely violation of `no-sleep-in-test` (No sleep or polling in tests), p=0.94. The likeliest place is lines 30-41 (`describe('queriesOf', () => {`, location confidence 0.73). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-3 atom-lifetime-bound-to-owner `packages/plugins/plugin-qa/src/components/queries.ts:76`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.97. The likeliest place is lines 76-84 (`chosenRun: Atom.make<string | undefined>(undefined).pipe(Atom.keepAlive),`, location confidence 0.58). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-4 atom-family-keys `packages/plugins/plugin-qa/src/components/queries.ts:85`

System One judges this a likely violation of `atom-family-keys` (Key atom families by one structural tuple and by identity, never a family of families), p=0.80. The likeliest place is lines 85-90 (`const byClient = new WeakMap<QaService.Reader, Queries>();`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-5 no-module-level-object-caches `packages/plugins/plugin-qa/src/components/queries.ts:85`

System One judges this a likely violation of `no-module-level-object-caches` (Scope a WeakMap cache or FinalizationRegistry to its owner, never the module), p=0.94. The likeliest place is lines 85-90 (`const byClient = new WeakMap<QaService.Reader, Queries>();`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-6 atom-lifetime-bound-to-owner `packages/plugins/plugin-qa/src/components/Results/Results.stories.tsx:73`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.85. The likeliest place is lines 73-84 (`const DefaultStory = ({`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-7 containers-share-core-hooks `packages/plugins/plugin-qa/src/components/ResultsTable/ResultsTable.tsx:236`

System One judges this a likely violation of `containers-share-core-hooks` (A container builds on the shared container hooks, never its own navigation, selection or focus), p=0.94. The likeliest place is lines 236-247 (`const handleKeyDown = (event: KeyboardEvent) => {`, location confidence 0.67). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-8 no-styling-wrapper-divs `packages/plugins/plugin-qa/src/components/ResultsTable/TimelineMenu.tsx:17`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.95. The likeliest place is lines 17-28 (`export const TimelineMenu = ({ view, onViewChange, children }: TimelineMenuPr...`, location confidence 1.00). This is a single-shot classifier: confirm against the rule before acting.

# WARN be11a276-9 story-for-new-ui-component `packages/plugins/plugin-qa/src/components/ResultsTable/TimelineMenu.tsx:17`

System One judges this a likely violation of `story-for-new-ui-component` (A new container or component ships with a Storybook story at the right level), p=0.93. The likeliest place is lines 17-28 (`export const TimelineMenu = ({ view, onViewChange, children }: TimelineMenuPr...`, location confidence 0.59). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### Dismissals

- be11a276-1: the empty state was conditional before; the change only keeps the table for a branch without runs.
- be11a276-2: `expect.poll` waits for the first read of an atom, as the other tests of the file do.
- be11a276-3: the new `everyBranch` is session state of the per-client queries, and must outlive the dashboard that set it, like the atoms beside it.
- be11a276-9: the menu is covered at the container's level by the `Timeline` story of `Results`, where it has a table to change.

### System One pass

- model: jev-latest
- base for context: `09baafb2b91f1111f848a58801408ad06d6268f0`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 9 violations written to fragments, 183 uncertain, 678 clean, 0 unanswered
- left for an agentic reviewer: 84 batch(es)

```text
requests: 362 (107 verdicts re-asked with context the model requested)
estimated input tokens: 2194540
billed input tokens: 2090430 (cost $0.0878)
measured chars per token: 3.15
```
