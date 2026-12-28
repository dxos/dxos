---
'@dxos/plugin-explorer': minor
---

The explorer has an ERD view, which draws the types of a space and the refs and relations between them as an entity-relationship diagram. The diagram is also exported as `@dxos/plugin-explorer/SchemaDiagram`, which draws any set of types with an optional badge on each. It also has a card that draws any object from its schema, with a separate, selectable row for each ref or collection of refs; it is not exported yet. The explorer's Browser view uses these cards to list a space's objects in columns, where each column shows what the objects selected in the one before it refer to, are referred to by, or are related to.
