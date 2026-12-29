---
'@dxos/plugin-openalex': minor
'@dxos/plugin-orm': minor
'@dxos/plugin-explorer': patch
'@dxos/plugin-file': patch
'@dxos/react-ui-canvas': patch
'@dxos/react-ui-assistant': patch
'@dxos/plugin-assistant': patch
'@dxos/react-ui-form': patch
'@dxos/react-ui': patch
'@dxos/plugin-preview': patch
---

A new OpenAlex plugin shows the OpenAlex catalog of research in a space: while a space holds an OpenAlex connection, added in the space's Connections settings, institutions, authors and works are among its objects, as organizations, people and publications. `@dxos/echo-orm` gains `Projection` and `ProjectionMount`, which project a mount's rows as ECHO objects and attach them to a space's database. The explorer opens on the schema, whose type boxes show a count, zoom on a click and open the column browser at their type; cards in the browser take a star, and a toolbar select picks the types the schema lists: those with objects, the user-facing ones, or all. The canvas gains a `fitNodes` navigation command. A publication that names a PDF opens on it, drawn by the preview of `@dxos/plugin-file`, which is now exported as `@dxos/plugin-file/Preview`. The plugin gives the assistant an OpenAlex skill, which tells it to find publications, authors and institutions in the catalog with the space's object query. A new plugin, `@dxos/plugin-orm`, mounts a source that another plugin describes into each space that holds its connection, and builds the skill that explains a mounted source; the OpenAlex plugin depends on it. A mount can map a relation: `Mount.TypeMapping` takes `relations`, each a relation type whose target ids are a column of the row, and a query that follows the relation from either end is served by the source. The OpenAlex mount maps every last-known institution of an author as an `Employer` relation, which the column browser follows.

A numbered list that an answer spreads over several text blocks, as an answer with citations does, reads as one list in the chat thread. The thread shows the text messages of one answer as a single row, so the list is not cut by a row's toolbar.

A ref field shows a ref it holds whose target is not among its candidates, from the ref's own target once loaded; before, a read-only card left such refs out, and an edit dropped them.

A read-only (`static`) form row sets its label directly on its value: the label row is no longer as tall as a control and its text has no block padding.

A read-only form card leaves out the field its label is read from, which its header already shows.

A mount can mark a field `detail`, which a query for a list leaves out, so objects from a query may be partial. `Projection.complete`, `ProjectionMount`'s `complete` and the capability `OrmCapabilities.Complete` read the whole row of one object and set the left-out fields on it in place. A publication has an optional `abstract`, read this way when its article opens; the `inverted-index` codec reads the text from the word positions OpenAlex holds.
