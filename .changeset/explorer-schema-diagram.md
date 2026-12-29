---
'@dxos/plugin-explorer': minor
'@dxos/react-ui-canvas': minor
---

The explorer has an ERD view, which draws the types of a space and the refs and relations between them as an entity-relationship diagram. The diagram is also exported as `@dxos/plugin-explorer/SchemaDiagram`, which draws any set of types with an optional badge on each. It also has a card that draws any object from its schema, with a separate, selectable row for each ref or collection of refs; it is not exported yet. The explorer's Browser view uses these cards to list a space's objects in columns, where each column shows what the objects selected in the one before it refer to, are referred to by, or are related to. The columns are also exported as `@dxos/plugin-explorer/ColumnBrowser`, which reads any `Source`, including a space with databases or web APIs mounted into it.

`Canvas.Root` takes `linkEndScale`, which draws every link end (arrow, crow's foot) at that fraction of its usual size; without it nothing changes.

`Ref.getReferenceTargets` returns every type a reference schema may point at: the members of a ref to a union of types, else its one target. The ERD and the Browser use it to draw and follow such refs.
