---
'@dxos/echo': minor
'@dxos/plugin-kanban': patch
---

Dropping an item on the first half of a tile now puts it before that tile, where the gap is shown, in stacks, notebooks, pipelines, kanban boards and `DefaultBoardColumn`. Pipeline columns can now be dragged, and reordering kanban columns keeps the select options of hidden ones. `@dxos/react-ui-dnd` exports `useMove`, which builds the drop handler for a reorderable container, with `moveItems`, `resolveMove` and `nudgeMove` for the parts. Containers that show the same list can share a `listId`, so a drag between them only reorders it. Breaking: `useEventHandlerAdapter` is removed from `@dxos/react-ui-mosaic`; use `useMove` and `moveItems`.
