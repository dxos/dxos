# @dxos/react-ui-explorer

Components that browse the types and the objects of a space.

- `SchemaBrowser` draws the types of a space and the references between them. `layout="canvas"` is the diagram of
  every type; `layout="column"` shows one type with the types that refer to it above and the types it refers to
  below, for a narrow container such as a companion.
- `ObjectBrowser` lists objects in columns, each column following a reference from the selection in the one before.
  `layout="columns"` shows the columns side by side; `layout="column"` shows one column at a time.
- `ObjectNavigator` (and `ObjectNavigatorView`, which feeds it from a graph model) walks the object graph as cards; `flow="down"`
  stacks it in one column.
- `ObjectCard` is the card both object views draw.
- `SchemaFields` lists the fields of a schema, each beside its type; the schema browser and the description of an
  operation both draw it.

Each has a storybook with an `Article` story (full width) and a `Companion` story (one narrow column).

## ObjectNavigator

Navigates an object graph as three kinds of columns: the objects that point at the focus (ancestors), the
focused objects, and the objects the focus points at (descendants). A set of references (an array property, or
several relations of one type) is shown as a single list card.
