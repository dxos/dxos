---
branch: dm/amazing-euler-x49s66
commit: cd6b302c4acb4d2b5923b313a1670b49d931232e
base: 5d75f5accea0816a852f841086c4e6703e4f78cf
mode: fast
createdAt: 2026-12-11T14:06:58.853Z
isFinalized: true
groups: 106
rules: [consistent-file-naming-within-folder, jsdoc-non-obvious-identifiers, no-styling-wrapper-divs, schema-field-uses-platform-reference-mechanism, schema-points-by-ref-not-id, structured-logging-not-console, toolbars-are-menu-actions]
reviewId: cd6b302c4a
---

_0 error(s), 7 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- cd6b302c4a-1 - ignored:intentional - structured-logging-not-console - packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:316
- cd6b302c4a-2 - ignored:out-of-scope - no-styling-wrapper-divs - packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:100
- cd6b302c4a-3 - ignored:out-of-scope - toolbars-are-menu-actions - packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:112
- cd6b302c4a-4 - ignored:pre-existing - consistent-file-naming-within-folder - packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:240
- cd6b302c4a-5 - ignored:pre-existing - jsdoc-non-obvious-identifiers - packages/sdk/types/src/types/ContentBlock.ts:492
- cd6b302c4a-6 - ignored:pre-existing - schema-field-uses-platform-reference-mechanism - packages/sdk/types/src/types/ContentBlock.ts:492
- cd6b302c4a-7 - ignored:pre-existing - schema-points-by-ref-not-id - packages/sdk/types/src/types/ContentBlock.ts:492

## Issues

# WARN cd6b302c4a-1 structured-logging-not-console `packages/plugins/plugin-meeting/src/stories/entity-extraction/annotate-nouns.script.ts:316`

System One judges this a likely violation of `structured-logging-not-console` (Use the project logger, at the right level, without spam), p=0.90. The likeliest place is lines 316-328 (`if (position) {`, location confidence 0.89). This is a single-shot classifier: confirm against the rule before acting.

# WARN cd6b302c4a-2 no-styling-wrapper-divs `packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:100`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.93. The likeliest place is lines 100-111 (`updateTrigger((trigger) => {`, location confidence 0.75). This is a single-shot classifier: confirm against the rule before acting.

# WARN cd6b302c4a-3 toolbars-are-menu-actions `packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:112`

System One judges this a likely violation of `toolbars-are-menu-actions` (Container toolbars are built from menu actions with an `attendableId`), p=0.86. The likeliest place is lines 112-123 (`<Toolbar.Root>`, location confidence 0.98). This is a single-shot classifier: confirm against the rule before acting.

# WARN cd6b302c4a-4 consistent-file-naming-within-folder `packages/plugins/plugin-meeting/src/stories/EntityExtraction.stories.tsx:240`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.84. The likeliest place is lines 240-243 (`export const Default: Story = {`, location confidence 0.78). This is a single-shot classifier: confirm against the rule before acting.

# WARN cd6b302c4a-5 jsdoc-non-obvious-identifiers `packages/sdk/types/src/types/ContentBlock.ts:492`

System One judges this a likely violation of `jsdoc-non-obvious-identifiers` (Document a parameter, field, or handle whose meaning isn't obvious from its name), p=0.82. The likeliest place is lines 492-507 (`const Anchor = Schema.TaggedStruct('anchor', {`, location confidence 0.53). This is a single-shot classifier: confirm against the rule before acting.

# WARN cd6b302c4a-6 schema-field-uses-platform-reference-mechanism `packages/sdk/types/src/types/ContentBlock.ts:492`

System One judges this a likely violation of `schema-field-uses-platform-reference-mechanism` (A field naming another entity uses Ref, a relation, foreignKeys, or an annotation — never a duplicate ad hoc field), p=0.80. The likeliest place is lines 492-507 (`const Anchor = Schema.TaggedStruct('anchor', {`, location confidence 0.64). This is a single-shot classifier: confirm against the rule before acting.

# WARN cd6b302c4a-7 schema-points-by-ref-not-id `packages/sdk/types/src/types/ContentBlock.ts:492`

System One judges this a likely violation of `schema-points-by-ref-not-id` (A schema field that points at another object is a Ref, not its id), p=0.87. The likeliest place is lines 492-507 (`const Anchor = Schema.TaggedStruct('anchor', {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `5d75f5accea0816a852f841086c4e6703e4f78cf`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 7 violations written to fragments, 240 uncertain, 318 clean, 0 unanswered
- left for an agentic reviewer: 75 batch(es)

```text
requests: 323 (137 verdicts re-asked with context the model requested)
estimated input tokens: 1922193
billed input tokens: 1805379 (cost $0.0758)
measured chars per token: 3.19
```
