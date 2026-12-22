---
'@dxos/plugin-document': minor
---

`@dxos/plugin-markdown` is now `@dxos/plugin-document`, so it can hold rich text documents as well as markdown ones. Import the plugin as `DocumentPlugin` from `@dxos/plugin-document/DocumentPlugin`, and the article, cards and settings as `DocumentArticle`, `DocumentCard`, `EditableDocumentCard` and `DocumentSettings`. The plugin's name is now "Documents". The plugin key, operation keys, skill key and typename are unchanged, so saved settings, enabled plugins and agents keep working; `Markdown`, `MarkdownOperation`, `MarkdownCapabilities`, `MarkdownEvents` and `MarkdownEditor` keep their names.

A document now chooses its format when it is created: the create dialog offers Markdown or Rich text (markdown when left empty), and `Markdown.make({ format: 'richtext' })` makes a rich one. Rich documents open in a Wordgard editor with `/` block commands and `@` links. Read or replace a document body as markdown, in either format, with `readMarkdown` and `writeMarkdown` from the new `@dxos/plugin-document/MarkdownContent` export, instead of reading or assigning `Text.content`. The `Open` and `Update` operations already do this; branch, checkpoint and suggestion operations refuse rich documents. "Copy as rich text" makes a rich copy of a markdown document.
