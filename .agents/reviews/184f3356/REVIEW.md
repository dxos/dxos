---
branch: HEAD
commit: 184f3356d0ab06c9d7c613ecdf811a970c08fcc7
base: 80e0694da8f1aadf1e347cd312bc4124b17afc7e
mode: fast
createdAt: 2026-12-28T08:51:22.136Z
isFinalized: true
groups: 66
rules: [atom-lifetime-bound-to-owner, consistent-file-naming-within-folder, extract-non-rendering-logic-from-component, no-styling-wrapper-divs]
reviewId: 184f3356
---

_0 error(s), 5 warning(s)._

## Index

<!-- `- <id> - unresolved|resolved|ignored:<false-positive|pre-existing|out-of-scope|intentional|duplicate|other> - <rule> - <file:line[:col]>` -->

- 184f3356-1 - ignored:pre-existing - atom-lifetime-bound-to-owner - packages/ui/react-ui-document/src/components/DocumentEditor/DocumentEditor.tsx:85
- 184f3356-2 - ignored:pre-existing - consistent-file-naming-within-folder - packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:75
- 184f3356-3 - ignored:pre-existing - no-styling-wrapper-divs - packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:104
- 184f3356-4 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-editor/src/components/Editor/Editor.tsx:573
- 184f3356-5 - ignored:pre-existing - extract-non-rendering-logic-from-component - packages/ui/react-ui-editor/src/components/SelectionPopup/SelectionPopup.tsx:67

## Issues

# WARN 184f3356-1 atom-lifetime-bound-to-owner `packages/ui/react-ui-document/src/components/DocumentEditor/DocumentEditor.tsx:85`

System One judges this a likely violation of `atom-lifetime-bound-to-owner` (An atom lives exactly as long as its owner; never pin it with keepAlive or a side registry), p=0.93. The likeliest place is lines 85-96 (`const DocumentEditorRoot = ({ children }: DocumentEditorRootProps) => {`, location confidence 0.97). This is a single-shot classifier: confirm against the rule before acting.

# WARN 184f3356-2 consistent-file-naming-within-folder `packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:75`

System One judges this a likely violation of `consistent-file-naming-within-folder` (Keep filenames within one folder to a single convention), p=0.81. The likeliest place is lines 75-82 (`export const Default: Story = {`, location confidence 0.66). This is a single-shot classifier: confirm against the rule before acting.

# WARN 184f3356-3 no-styling-wrapper-divs `packages/ui/react-ui-editor/src/components/Editor/Editor.stories.tsx:104`

System One judges this a likely violation of `no-styling-wrapper-divs` (Boxes come from Flex/Grid/Column/Container, not a hand-rolled `<div className='flex …'>`), p=0.94. The likeliest place is lines 104-115 (`const FloatingStory = (args: EditorViewProps) => {`, location confidence 0.93). This is a single-shot classifier: confirm against the rule before acting.

# WARN 184f3356-4 extract-non-rendering-logic-from-component `packages/ui/react-ui-editor/src/components/Editor/Editor.tsx:573`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.91. The likeliest place is lines 573-584 (`let frame = 0;`, location confidence 0.44). This is a single-shot classifier: confirm against the rule before acting.

# WARN 184f3356-5 extract-non-rendering-logic-from-component `packages/ui/react-ui-editor/src/components/SelectionPopup/SelectionPopup.tsx:67`

System One judges this a likely violation of `extract-non-rendering-logic-from-component` (Move derived-state and lifecycle logic out of the component body into a hook or function), p=0.85. The likeliest place is lines 67-78 (`cancelAnimationFrame(frame);`, location confidence 0.37). This is a single-shot classifier: confirm against the rule before acting.

## Appendix

### System One pass

- model: jev-latest
- base for context: `80e0694da8f1aadf1e347cd312bc4124b17afc7e`
- thresholds: violation ≥ 0.8; uncertain ≥ 0.15 and ≥ the rule's median across this run + 0.15 (rules with 20+ verdicts); context fetched when asked with ≥ 0.35
- verdicts: 5 violations written to fragments, 114 uncertain, 68 clean, 0 unanswered
- left for an agentic reviewer: 52 batch(es)

```text
requests: 119 (61 verdicts re-asked with context the model requested)
estimated input tokens: 1098542
billed input tokens: 1126280 (cost $0.0473)
measured chars per token: 2.93
```
