---
'@dxos/react-ui-document': minor
'@dxos/plugin-document': minor
---

Rich text documents take comments. Select text and add a comment from the object's actions or with Mod-'; the range is highlighted in every open editor and stays on the same words as people edit, and the comments companion reveals it. `@dxos/react-ui-document` exports a `comments()` editor extension and, from `@dxos/react-ui-document/model`, the conversions between editor positions and Automerge cursors. `CommentOperation.Create` with `range` on a rich text document reads the range as offsets into its markdown view, which is what an agent sees. `fromCursor` in `@dxos/echo-client` now reads end-of-text cursors, which a later release will write so that text typed after a comment at the end of a document stays outside it.
