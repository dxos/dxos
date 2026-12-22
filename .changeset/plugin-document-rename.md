---
'@dxos/plugin-document': minor
---

`@dxos/plugin-markdown` is now `@dxos/plugin-document`, so it can hold rich text documents as well as markdown ones. Import the plugin as `DocumentPlugin` from `@dxos/plugin-document/DocumentPlugin`, and the article, cards and settings as `DocumentArticle`, `DocumentCard`, `EditableDocumentCard` and `DocumentSettings`. The plugin's name is now "Documents". The plugin key, operation keys, skill key and typename are unchanged, so saved settings, enabled plugins and agents keep working; `Markdown`, `MarkdownOperation`, `MarkdownCapabilities`, `MarkdownEvents` and `MarkdownEditor` keep their names.
