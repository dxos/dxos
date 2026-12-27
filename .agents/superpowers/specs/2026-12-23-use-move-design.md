# useMove: one way to reorder

Status: approved 2026-12-23. Phase 1 of the [data container audit](./2026-12-23-data-containers-audit.md), approach 1.

## Intent

Every reorderable container works out for itself where a dropped item lands, then writes the change its own way. The copies disagree, and they have lost data. After this change a container states its ids and a commit function, and shared code decides where the item lands.

## What is wrong today

| Where | Problem | Evidence |
| --- | --- | --- |
| Kanban cards | The index is corrected twice. In `[a, b, c, d]`, dropping `a` on `b` gives `b a c d`, and dropping `a` on `c` gives `b a c d` too. | Ran the handler |
| `StackArticle` | The drop index counts the sections shown, which leaves out refs that have not loaded. The write uses it on the full array. | Read |
| `StackArticle`, `NotebookStack` | A drop on a tile uses the tile's `location`, which can be stale by one on a fast release. `useEventHandlerAdapter` already works around this. | Read; the adapter's comment describes it |
| All Mosaic containers | A drop on a tile always lands after it. The gap shown while dragging opens on the nearest edge, so the top half shows "above" and lands "below". | Read: `Tile.tsx` and each handler |

## Goals

1. One function decides where an item lands, for pointer drops, menus and keys.
2. The item lands in the gap that was shown.
3. A move that cannot be placed writes nothing.
4. `StackArticle`, `NotebookStack`, Pipeline and Kanban use it, and their own index code is deleted.

## Non-goals

- Dragging several items at once.
- Trees, the spatial Board, table columns, and the navtree.
- Merging two people's concurrent moves of the same item. ECHO records a move as a delete and an insert, so that case can still duplicate the item, as it can today.
- Any change to how a drag looks.

## Types

```ts
/** Where an item goes. Names a neighbour, not an index, so it holds for a filtered or stale view. */
export type Move = {
  readonly id: string;
  /** The item it lands before; absent means at the end. */
  readonly before?: string;
};

/** The move a drop asks for; undefined when it resolves to no position. `ids` are the items as shown. */
export const resolveMove: (props: {
  ids: readonly string[];
  id: string;
  target?: DndData;
}) => Move | undefined;

/** One step up or down; undefined at either end. */
export const nudgeMove: (props: {
  ids: readonly string[];
  id: string;
  direction: 'up' | 'down';
}) => Move | undefined;

/** Applies a move in place, to a plain array or inside `Obj.update`. False when nothing could be placed. */
export const moveItems: <T>(items: T[], props: {
  getId: (item: T) => string | undefined;
  move: Move;
  /** Inserted when the item is not in the array yet, for a drop from another container. */
  insert?: () => T;
}) => boolean;

export type UseMoveOptions<TItem> = {
  /** Unique per mounted container. */
  id: string;
  /**
   * Names the list that this container shows, the same for every view of it. Unlike `id`, it has no per-mount suffix,
   * so a drop between two views of one list is a reorder and not a transfer.
   */
  listId: string;
  /** The items as shown, in order. */
  ids: readonly string[];
  /** Defaults to this container's own items. */
  canDrop?: (props: { source: DndTileData<TItem> }) => boolean;
  /** Commits the move; returns whether the item is now in this list, also when it was there before. */
  onMove: (move: Move, source: DndTileData<TItem>) => boolean;
  /** Another container accepted the item. Without it, items cannot leave this container. */
  onRelease?: (id: string) => void;
};

export const useMove: <TItem>(options: UseMoveOptions<TItem>) => DndContainerHandler<TItem>;
```

They live in `packages/ui/react-ui-dnd/src/move/`. The first three functions are pure, so they are tested without a DOM.

## Rules

`rest` is `ids` without the moved item.

| Drop on | Lands before |
| --- | --- |
| Placeholder at `k + 0.5` | `rest[k]`, or the end when there is none |
| Tile, top or left edge | That tile |
| Tile, bottom or right edge, or no edge | The next item in `rest`, or the end |
| The container itself | The end |
| A tile that is not in `rest`, or no target | No move |

`moveItems` follows three more:

1. If `before` is no longer in the array, it writes nothing and returns `false`.
2. If the item is already in place, it writes nothing and returns `true`. This avoids a needless ECHO delete and insert.
3. Otherwise it splices only the moved item. It never replaces the whole array, which would overwrite another person's edit.

### Between containers

`DndContainerHandler` gets an optional `listId`, and `resolveDrop`, which has both handlers, compares it:

| Source and target | What runs |
| --- | --- |
| Same handler, or the same `listId` | The target's `onDrop` only: a reorder |
| Different lists | The target's `onDrop`, then the source removes its item if that returned `true` |

So when two separate lists hold the same object, dragging it from one to the other moves it within the target and removes it from the source. This replaces the rule of dxos/dxos#14889, where a target that already held the item returned `false` and the source kept its copy. Handlers without a `listId` behave as they do now.

## What a container looks like after

```ts
const eventHandler = useMove<StackSectionItem>({
  id: `${Obj.getURI(collection)}:${instanceId}`,
  listId: Obj.getURI(collection),
  ids: items.map(getId),
  onMove: (move) => commit(move),
});
```

`commit` runs `moveItems(collection.objects, { getId: getSectionId, move })` inside `Obj.update`. Move up and Move down call `nudgeMove` and the same `commit`.

| Container | `onMove` | `onRelease` |
| --- | --- | --- |
| `StackArticle`, `NotebookStack` | `moveItems` on the array | none |
| Pipeline board | `moveItems` with `insert`, so a column can come from another pipeline as it can now | Removes the column |
| Kanban columns | `moveItems` on a copy of the column ids, then the existing writes to the projection options and `arrangement.order` | none |
| Kanban cards | Sets the pivot field, then writes the arrangement. The target column does all of it | Does nothing: the target has already moved the card |

`useEventHandlerAdapter` is deleted. Its other users are `useDefaultColumnEventHandler` and one story, and both move to `useMove`.

## Approaches considered

1. **A headless hook that names a neighbour (chosen).** Correct for filtered views and stale drags. Containers keep their own storage.
2. **Keep indices and share one index helper.** A smaller change, but every caller must still know whether an index counts the moved item, and whether it counts hidden ones. Both have gone wrong.
3. **Put the ECHO write inside the hook.** Less code in `StackArticle` and `NotebookStack`. Kanban writes three things for one move, so it would need a way around the hook.

## Changes from the audit's sketch

- `Move` has no `from` and `to`. Container ids carry a per-mount suffix, so they mean nothing to a model, and each `onMove` already knows its own container.
- `Move` has one `id`, not `ids`. No container can drag several items today.
- The commit does not make fresh refs. ECHO's `splice` returns usable ones since [dxos/dxos#14889](https://github.com/dxos/dxos/pull/14889), which this work depends on.

## Order of work

| PR | Content |
| --- | --- |
| A | The functions, the hook and their tests; `StackArticle`, `NotebookStack`, the Pipeline board and Kanban; delete `useEventHandlerAdapter` |
| B, after A | `OrderedList.onMove` passes a `Move` instead of two indices, with its eight callers, including `PipelineProperties` |

Later, outside this design: `Presentation.move`, `Topics.move`, `ChatPlane`, `L0Menu` and the navtree.

## Testing

- `resolveMove` and `nudgeMove`: a table with every row of the rules above, on lists of zero, one and four items.
- `resolveDrop`: two views of one list keep the item; two lists that both hold it leave it only in the target.
- `moveItems`: a plain array, an ECHO array of refs, an array of structs holding refs, a missing `before`, a move to the same place, and an array with hidden items.
- Kanban: the two drops from the first table, which must give `b a c d` and `b c a d`.
- `StackArticle`: a collection with one ref that has not loaded.
- In storybook, drag with a real pointer in each of the four containers. Automated drags have not worked with this library before, so if they fail again this step needs a person.

## Visible changes

1. Dropping on the top half of a tile lands above it, where the gap was shown.
2. An item dragged to a column that already holds the same object leaves the first column.
3. A Kanban card dropped on a lower card in the same column lands next to that card.

## Decisions

Made by the user on 2026-12-23:

1. A drop on the top half of a tile lands above it, where the gap was shown.
2. An item dragged to a separate list that already holds it is removed from the first list.
3. `OrderedList` is a second PR, right after the first.
4. PR A starts now, stacked on dxos/dxos#14889.

## Left to the implementer

- How `getSectionId` treats a ref that has not loaded. It must return `undefined`, not throw.
- Whether the container ids of Kanban columns need a per-mount suffix. They are the bare column value today, so two boards with the same column values may collide.
