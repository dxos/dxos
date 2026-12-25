---
'@dxos/echo': minor
'@dxos/plugin-connector': patch
---

Reordering an ECHO array that holds refs no longer deletes the moved element, and a drop that the target does not accept leaves the item where it was. Tables escape stored text, ignore edits aimed at a header, and validate the row they write when sorted. Lists clear a controlled selection, keep the search query when items refresh, and announce the highlighted option to screen readers. Saving the sync-targets dialog changes only the targets that the user changed: `ConnectorCoordinator.setCursors` now takes the `selected` targets to add and the `stopped` ones to remove, and leaves the rest alone. That dialog also shows synced targets that the service no longer lists, so they can be stopped. A `Picker` built from its parts holds its items in the new `Picker.List`. `DndContainerHandler.onDrop` must now return a `boolean`: `true` once the item was added, because the source container removes it only then. An `onChange` given to `useEventHandlerAdapter` must run its mutator before it returns. Events in a `Calendar.Week` keep the same gap on every side, so back-to-back events no longer touch.
