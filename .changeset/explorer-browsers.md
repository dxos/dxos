---
'@dxos/react-ui-explorer': minor
'@dxos/plugin-explorer': minor
---

`@dxos/react-ui-explorer` now holds the schema and object browsing components: `SchemaBrowser` (was `SchemaDiagram` in plugin-explorer), `ObjectBrowser` (was `ColumnBrowser`), `ObjectCard`, `HypercubeView` and the code that reads the database for them. `SchemaFields` lists the fields of a schema and is what the schema browser and an operation's signature both draw. `SchemaBrowser` and `ObjectBrowser` take a `layout` that draws them in one narrow column. Composer offers both as companions of every object and of a space's Explorer, where a button swaps the article and the companion; they replace the "Related" companion.

Breaking: the `@dxos/plugin-explorer/SchemaDiagram` and `@dxos/plugin-explorer/ColumnBrowser` entry points are removed; import `SchemaBrowser`, `ObjectBrowser` and their models from `@dxos/react-ui-explorer`.
