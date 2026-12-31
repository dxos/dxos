---
'@dxos/react-ui-explorer': minor
'@dxos/plugin-explorer': minor
'@dxos/react-ui-canvas': patch
'@dxos/react-ui-graph': patch
'@dxos/diagram': patch
---

`@dxos/react-ui-explorer` now holds every explorer component: `SchemaBrowser` (was `SchemaDiagram` in plugin-explorer), `ObjectBrowser` (was `ColumnBrowser`), `ObjectNavigator`, `ObjectCard`, the graph visualizations, and the code that reads the database for them. New components: `SchemaFields` lists the fields of a schema, with each type coloured by what it is; `SchemaGraph` draws one type and the types joined to it, by refs and relations or by operations; `ObjectGraph` draws one object and the cards joined to it. `SchemaBrowser` takes a `layer` that joins the types by operations instead of relations.

In Composer each space has an Ontology node beside its Explorer node. The Ontology shows the space's types, joined by relations or by operations; opening a type goes to the Explorer, which lists its objects. Every object, and both nodes, have Schema, Database and Operations companions, which replace the "Related" companion of plugin-space. The explorer's view selector no longer has an Ontology view.

Canvas links keep two grid cells between parallel lanes, a node type can ask for a hover ring on its border (`ring`), and a tidy tree is centred in its extent.

Breaking: the `@dxos/plugin-explorer/SchemaDiagram`, `/ColumnBrowser`, `/ForceGraph` and `/testing` entry points are removed, with the `Lattice` component; import the components and their models from `@dxos/react-ui-explorer`. `Hypercube` is renamed `ObjectNavigator`.
