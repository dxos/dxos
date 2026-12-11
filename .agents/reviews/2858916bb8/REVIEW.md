---
branch: dm/amazing-euler-x49s66
commit: 2858916bb8609c58a2f8a18c5b5da7cb64cd25d2
base: 5d75f5accea0816a852f841086c4e6703e4f78cf
mode: fast
createdAt: 2026-12-11T13:19:45.291Z
isFinalized: true
groups: 105
rules: [consistent-file-naming-within-folder, effect-fn-not-hand-wrapped-gen, namespace-brand-key-prefixing, no-styling-wrapper-divs, schema-points-by-ref-not-id, structured-logging-not-console, toolbars-are-menu-actions]
reviewId: 2858916bb8
---

_0 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 2858916bb8-1 - ignored:false-positive - effect-fn-not-hand-wrapped-gen - packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:303
- 2858916bb8-2 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:315
- 2858916bb8-3 - ignored:out-of-scope - no-styling-wrapper-divs - packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:100
- 2858916bb8-4 - ignored:out-of-scope - toolbars-are-menu-actions - packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:112
- 2858916bb8-5 - ignored:pre-existing - consistent-file-naming-within-folder - packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:240
- 2858916bb8-6 - ignored:pre-existing - schema-points-by-ref-not-id - packages/sdk/types/src/types/ContentBlock.ts:492
- 2858916bb8-7 - ignored:false-positive - namespace-brand-key-prefixing - packages/ui/react-ui-transcription/src/model/annotations.test.ts:17

## Issues

# WARN 2858916bb8-1 effect-fn-not-hand-wrapped-gen `packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:303`

System One judges this a likely violation of `effect-fn-not-hand-wrapped-gen` (Define Effect-returning functions with Effect.fn/fnUntraced, not a hand-wrapped Effect.gen), p=0.83. The likeliest place is lines 303-314 (`}),`, location confidence 0.40). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2858916bb8-2 structured-logging-not-console `packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:315`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.89. The likeliest place is lines 315-325 (`if (position) {`, location confidence 0.84). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2858916bb8-3 no-styling-wrapper-divs `packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:100`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 100-111 (`updateTrigger((trigger) => {`, location confidence 0.79). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2858916bb8-4 toolbars-are-menu-actions `packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:112`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.86. The likeliest place is lines 112-123 (`<Toolbar.Root>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2858916bb8-5 consistent-file-naming-within-folder `packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:240`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.83. The likeliest place is lines 240-243 (`export const Default: Story = {`, location confidence 0.76). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2858916bb8-6 schema-points-by-ref-not-id `packages/sdk/types/src/types/ContentBlock.ts:492`

System One judges this a likely violation of `schema-points-by-ref-not-id` (A schema field that points at another object is a Ref, not its id), p=0.84. The likeliest place is lines 492-507 (`const Anchor = Schema.TaggedStruct('anchor', {`, location confidence 0.92). This is a single-shot classifier: confirm against the rule before acting.

# WARN 2858916bb8-7 namespace-brand-key-prefixing `packages/ui/react-ui-transcription/src/model/annotations.test.ts:17`

System One judges this a likely violation of `namespace-brand-key-prefixing` (Namespace a brand or annotation key string with its owning module's path), p=0.82. The likeliest place is lines 17-30 (`const span = (quote: string, reference?: Ref.Ref<Obj.Unknown>): ContentBlock....`, location confidence 0.96). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5d75f5accea0816a852f841086c4e6703e4f78cf`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 227 uncertain, 293 clean, 0 unanswered
- left for an agentic reviewer: 76 batch(es)

```text
requests: 292 (125 verdicts re-asked with context the model requested)
estimated input tokens: 1782666
billed input tokens: 1678183 (cost $0.0705)
measured chars per token: 3.19
```
