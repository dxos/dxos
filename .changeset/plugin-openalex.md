---
'@dxos/plugin-openalex': minor
'@dxos/plugin-orm': minor
'@dxos/plugin-explorer': patch
'@dxos/plugin-file': patch
'@dxos/react-ui-canvas': patch
---

A new OpenAlex plugin shows the OpenAlex catalog of research in a space: while a space holds an OpenAlex connection, added in the space's Connections settings, institutions, authors and works are among its objects, as organizations, people and publications. `@dxos/echo-orm` gains `Projection` and `ProjectionMount`, which project a mount's rows as ECHO objects and attach them to a space's database. The explorer opens on the schema, whose type boxes show a count, zoom on a click and open the column browser at their type; cards in the browser take a star, and a toolbar select picks the types the schema lists: those with objects, the user-facing ones, or all. The canvas gains a `fitNodes` navigation command. A publication that names a PDF opens on it, drawn by the preview of `@dxos/plugin-file`, which is now exported as `@dxos/plugin-file/components`. The plugin gives the assistant an OpenAlex skill, which tells it to find publications, authors and institutions in the catalog with the space's object query. A new plugin, `@dxos/plugin-orm`, mounts a source that another plugin describes into each space that holds its connection, and builds the skill that explains a mounted source; the OpenAlex plugin depends on it. A mount can map a relation: `Mount.TypeMapping` takes `relations`, each a relation type whose target ids are a column of the row, and a query that follows the relation from either end is served by the source. The OpenAlex mount maps every last-known institution of an author as an `Employer` relation, which the column browser follows.
