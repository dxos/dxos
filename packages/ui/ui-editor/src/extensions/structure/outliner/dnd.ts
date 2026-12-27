//
// Copyright 2026 DXOS.org
//

import { getIndentUnit } from '@codemirror/language';
import { type EditorState, type Extension } from '@codemirror/state';
import { type Command, EditorView } from '@codemirror/view';

import { bulletListIndentationWidth } from '../../language/markdown/styles.ts';
import {
  type Block,
  type BlockOps,
  blockSelectionField,
  createBlockDrag,
  createBlockSelection,
  setBlockSelection,
} from '../blocks/index.ts';
import { type Item, type Tree, getRange, isSealedItem, treeFacet } from './tree.ts';

/**
 * Flattens the tree into draggable units in document order, one per item. Each unit spans only the
 * item's own lines (up to its first child), so the ranges are non-overlapping and every item — parent
 * or leaf — gets its own gutter handle. Memoized per state so the gutter and drag plugin share it.
 */
const itemCache = new WeakMap<EditorState, Item[]>();
const flattenItems = (state: EditorState): Item[] => {
  const cached = itemCache.get(state);
  if (cached) {
    return cached;
  }

  const tree = state.facet(treeFacet);
  const items: Item[] = [];
  tree.traverse((item) => {
    items.push(item);
  });

  itemCache.set(state, items);
  return items;
};

const getBlocks = (state: EditorState): Block[] =>
  flattenItems(state).map((item) => ({
    from: item.lineRange.from,
    // The item's own lines end just before its first child (or at its line range end for a leaf).
    to: item.children.length > 0 ? item.children[0].lineRange.from - 1 : item.lineRange.to,
  }));

// The range a block visually occupies for selection/drag: its whole subtree (item + descendants), so
// selecting or dragging a parent covers its children. `getBlocks` still yields per-item own-lines.
// Exported for tests.
export const getExtent = (state: EditorState, block: Block): Block => {
  const tree = state.facet(treeFacet);
  const item = tree.find(block.from);
  if (!item) {
    return block;
  }
  const [from, to] = getRange(tree, item);
  return { from, to };
};

/** Leading-whitespace width of the line at `pos` (indentation depth in characters). */
const indentAt = (state: EditorState, pos: number): number => {
  const text = state.doc.lineAt(pos).text;
  return text.length - text.trimStart().length;
};

/** The item that will be directly above the slot before `dropIndex` once the items that `isMoved` names have left. */
const getItemAbove = (items: Item[], dropIndex: number, isMoved: (index: number) => boolean): Item | undefined => {
  let index = dropIndex - 1;
  while (index >= 0 && isMoved(index)) {
    index--;
  }
  return items[index];
};

/** Whether the slot between `above` and `target` is among children that `above` had before it was sealed. */
const isSealedSlot = (state: EditorState, above: Item | undefined, target: Item | undefined): boolean =>
  !!above &&
  !!target &&
  isSealedItem(state, above) &&
  indentAt(state, target.lineRange.from) > indentAt(state, above.lineRange.from);

/**
 * Resolves the drop indentation for a single-item drag (see DESIGN "Drag reindent — drop level rules").
 * The dragged subtree stays in the branch of the item above the drop slot by default, outdenting to a
 * sibling of the (shallower) drop target only while the pointer is over that target's row. Returns the
 * target leading-space count and the horizontal pixel offset that previews it. Exported for tests.
 */
export const getDropIndent = (
  view: EditorView,
  sourceIndices: number[],
  dropIndex: number,
  pointerY: number,
): { indent: number; offset: number } | null => {
  // Multi-item group moves keep their own relative indentation (no single re-root).
  if (sourceIndices.length !== 1) {
    return null;
  }

  const { state } = view;
  const items = flattenItems(state);
  const count = items.length;
  const unit = getIndentUnit(state);
  const sourceItem = items[sourceIndices[0]];
  const sourceIndent = indentAt(state, sourceItem.lineRange.from);

  // The item directly above the drop slot, skipping the dragged subtree (the source's children are
  // collapsed with it, so they cannot serve as the indent reference).
  const [sourceFrom, sourceTo] = getRange(state.facet(treeFacet), sourceItem);
  const above = getItemAbove(
    items,
    dropIndex,
    (index) => items[index].lineRange.from >= sourceFrom && items[index].lineRange.from <= sourceTo,
  );
  const target = dropIndex < count ? items[dropIndex] : undefined;
  if (isSealedSlot(state, above, target)) {
    return null;
  }

  const aboveIndent = above ? indentAt(state, above.lineRange.from) : 0;
  // Valid range for the slot: a sibling of the target (shallowest) up to a child of the item above.
  const minIndent = target ? indentAt(state, target.lineRange.from) : 0;
  const maxIndent = above ? aboveIndent + (isSealedItem(state, above) ? 0 : unit) : minIndent;
  const clamp = (value: number) => Math.max(minIndent, Math.min(maxIndent, value));

  // Default: keep the dragged item at its own level (staying in its branch), clamped to the slot's range.
  let indent = clamp(sourceIndent);
  // Outdent to a sibling of the target only at a real branch boundary and while over the target row.
  if (target && minIndent < indent) {
    const top = view.coordsAtPos(target.lineRange.from)?.top;
    if (top != null && pointerY >= top) {
      indent = minIndent;
    }
  }

  // Preview offset: one indentation width per indent unit of delta from the source's own indent.
  const offset = ((indent - sourceIndent) / unit) * bulletListIndentationWidth;
  return { indent, offset };
};

/**
 * Re-roots `text` (a moved subtree) from `fromIndent` to `toIndent` by shifting every line's leading
 * whitespace, preserving the subtree's internal relative indentation. Keeps the moved item valid at
 * its new depth (e.g. dragging a nested task to the top level).
 */
const reindent = (text: string, fromIndent: number, toIndent: number): string => {
  const delta = toIndent - fromIndent;
  if (delta === 0) {
    return text;
  }
  return text
    .split('\n')
    .map((line) => {
      const existing = line.length - line.trimStart().length;
      const next = Math.max(0, existing + delta);
      return ' '.repeat(next) + line.slice(existing);
    })
    .join('\n');
};

/**
 * Moves the item at `sourceIndex` (with its whole subtree) to the slot before `dropIndex`, or to the
 * end of the document when `dropIndex === items.length`. Expressed as a minimal delete + insert so it
 * is a single undo step and syncs as a small edit.
 */
const moveItem = (view: EditorView, sourceIndex: number, dropIndex: number, indent?: number): void => {
  const { state } = view;
  const tree: Tree = state.facet(treeFacet);
  const items = flattenItems(state);
  const count = items.length;
  if (sourceIndex < 0 || sourceIndex >= count || dropIndex === sourceIndex) {
    return;
  }

  const source = items[sourceIndex];
  const [from, to] = getRange(tree, source);

  // Insert before the drop-target item, or append at the end.
  const insertAt = dropIndex < count ? items[dropIndex].lineRange.from : state.doc.length;
  // Dropping inside the item's own subtree (including immediately after its own line) is a no-op.
  if (insertAt > from && insertAt <= to) {
    return;
  }

  const above = getItemAbove(
    items,
    dropIndex,
    (index) => items[index].lineRange.from >= from && items[index].lineRange.from <= to,
  );
  if (isSealedSlot(state, above, items[dropIndex])) {
    return;
  }

  const sourceIndent = indentAt(state, from);
  // The drop level resolved live during the drag (`getDropIndent`), else the drop-target's own indent.
  const targetIndent = indent ?? (dropIndex < count ? indentAt(state, items[dropIndex].lineRange.from) : 0);
  const text = reindent(state.doc.sliceString(from, to), sourceIndent, targetIndent);

  // Remove the subtree together with one adjacent newline so no blank line is orphaned.
  const hasFollowing = to < state.doc.length;
  const deleteFrom = hasFollowing ? from : Math.max(0, from - 1);
  const deleteTo = hasFollowing ? Math.min(to + 1, state.doc.length) : to;
  const insert = dropIndex < count ? `${text}\n` : `\n${text}`;

  // Sort the two changes by position (CodeMirror requires ascending, non-overlapping specs).
  const changes =
    insertAt <= deleteFrom
      ? [
          { from: insertAt, insert },
          { from: deleteFrom, to: deleteTo },
        ]
      : [
          { from: deleteFrom, to: deleteTo },
          { from: insertAt, insert },
        ];

  // Caret at the end of the moved item; keep the moved item selected (its new anchor is where the moved
  // text starts — the subtree's first line).
  const changeSet = state.changes(changes);
  const textStart = changeSet.mapPos(insertAt, -1) + (dropIndex < count ? 0 : 1);
  const caret = textStart + text.length;
  view.dispatch({
    changes,
    selection: { anchor: Math.min(caret, changeSet.newLength) },
    effects: setBlockSelection.of([textStart]),
    userEvent: 'move.item',
  });
};

// Merges sorted ranges, combining any that overlap or touch. Exported for the menu commands.
export const mergeRanges = (ranges: { from: number; to: number }[]): { from: number; to: number }[] => {
  const sorted = [...ranges].sort((a, b) => a.from - b.from);
  const merged: { from: number; to: number }[] = [];
  for (const range of sorted) {
    const last = merged.at(-1);
    if (last && range.from <= last.to) {
      last.to = Math.max(last.to, range.to);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
};

// Delete ranges for the given items: each item's own lines plus its separating newline (the one below,
// down to the next item; for the last item the one above instead, so no trailing blank is orphaned),
// merged so adjacent selections form one range.
const deleteRanges = (state: EditorState, blocks: Block[], indices: number[]): { from: number; to: number }[] => {
  const count = blocks.length;
  return mergeRanges(
    indices.map((index) => ({
      from: index === count - 1 && index > 0 ? blocks[index - 1].to : blocks[index].from,
      to: index + 1 < count ? blocks[index + 1].from : state.doc.length,
    })),
  );
};

/**
 * Moves the items at `sourceIndices` to the slot before `dropIndex`. A single item moves with its whole
 * subtree (re-indented — see `moveItem`); multiple items move by their own lines as a group (a
 * best-effort for multi-selection reorder).
 */
// Exported for tests (the drag path calls this via `outlinerBlockOps`).
export const moveBlocks = (view: EditorView, sourceIndices: number[], dropIndex: number, indent?: number): void => {
  const { state } = view;
  const items = flattenItems(state);
  const count = items.length;
  const sources = [...new Set(sourceIndices)].filter((index) => index >= 0 && index < count).sort((a, b) => a - b);
  if (sources.length === 0 || sources.includes(dropIndex)) {
    return;
  }
  if (sources.length === 1) {
    // Single-item drags re-root the whole subtree to the drag's resolved drop level (`getDropIndent`).
    moveItem(view, sources[0], dropIndex, indent);
    return;
  }

  const blocks = getBlocks(state);
  const above = getItemAbove(items, dropIndex, (index) => sources.includes(index));
  if (isSealedSlot(state, above, items[dropIndex])) {
    return;
  }
  // The group keeps its levels, except below a sealed item, which it lands beside rather than under.
  const groupIndent = indentAt(state, blocks[sources[0]].from);
  const dropIndent =
    above && isSealedItem(state, above) ? Math.min(groupIndent, indentAt(state, above.lineRange.from)) : groupIndent;
  const texts = sources.map((index) =>
    reindent(state.doc.sliceString(blocks[index].from, blocks[index].to), groupIndent, dropIndent),
  );
  const text = texts.join('\n');
  const deletes = deleteRanges(state, blocks, sources);
  const insertAt = dropIndex < count ? blocks[dropIndex].from : state.doc.length;
  if (deletes.some((range) => insertAt > range.from && insertAt < range.to)) {
    return;
  }

  const insert = dropIndex < count ? `${text}\n` : `\n${text}`;
  const changes = [...deletes.map((range) => ({ from: range.from, to: range.to })), { from: insertAt, insert }];
  const changeSet = state.changes(changes);
  const textStart = changeSet.mapPos(insertAt, -1) + (dropIndex < count ? 0 : 1);
  // Keep the moved items selected: their new anchors are the start of each item within the inserted
  // text, joined by a single newline (item length + 1). The caret lands at the end of the moved content.
  const anchors: number[] = [];
  let anchor = textStart;
  for (const { length } of texts) {
    anchors.push(anchor);
    anchor += length + 1;
  }
  const caret = textStart + text.length;
  view.dispatch({
    changes,
    selection: { anchor: Math.min(caret, changeSet.newLength) },
    effects: setBlockSelection.of(anchors),
    userEvent: 'move.item',
  });
};

/** Removes the items at `indices`, optionally replacing the first slot with `text` (paste). */
// Exported for tests (the drag/clipboard path calls this via `outlinerBlockOps`).
export const replaceBlocks = (view: EditorView, indices: number[], text: string | null): void => {
  const { state } = view;
  const blocks = getBlocks(state);
  const count = blocks.length;
  const sources = [...new Set(indices)].filter((index) => index >= 0 && index < count).sort((a, b) => a - b);
  if (sources.length === 0) {
    return;
  }

  const deletes = deleteRanges(state, blocks, sources);
  const changes = deletes.map(
    (range) => ({ from: range.from, to: range.to }) as { from: number; to: number; insert?: string },
  );
  let anchor = deletes[0].from;
  if (text != null && text.length > 0) {
    const insert = deletes[0].to >= state.doc.length ? text : `${text}\n`;
    changes[0] = { from: deletes[0].from, to: deletes[0].to, insert };
    anchor = deletes[0].from + text.length;
  }

  view.dispatch({
    changes,
    selection: { anchor: Math.min(anchor, state.doc.length) },
    effects: setBlockSelection.of([]),
    userEvent: text == null ? 'delete.block' : 'input.paste',
  });
};

const outlinerBlockOps: BlockOps = {
  getBlocks,
  moveBlocks,
  serialize: (state, selected) => selected.map((block) => state.doc.sliceString(block.from, block.to)).join('\n'),
  replaceBlocks,
};

/**
 * Block selection, drag-to-reorder, and cut/copy/paste for outliner items. Single-item drag relocates
 * the whole subtree (re-indented); the generic block-selection and clipboard from the `blocks` extensions
 * operate on item lines. The grip is a floating overlay pinned to the content's left edge (see
 * `createBlockDrag`), so it needs no outliner-specific gutter styling.
 */
/** An empty item has nothing to move; its grip would only crowd the add button and the placeholder. */
export const canDragItem = (state: EditorState, block: Block): boolean => {
  const item = state.facet(treeFacet).find(block.from);
  return item != null && item.contentRange.from !== item.contentRange.to;
};

export const outlinerDnd = (): Extension => [
  // The selection highlight is drawn by `outliner.ts` as a line decoration (aligned to the actual rows);
  // the `blocks` RectangleMarker layer is skipped here because it drifts against the outliner's row CSS.
  createBlockSelection(outlinerBlockOps),
  createBlockDrag({ getBlocks, canDrag: canDragItem, moveBlocks, getExtent, keepTrailingBreak: true, getDropIndent }),
];

//
// Selection commands over the block selection (each item's line-start anchor). Replaces the outliner's
// former `selectionFacet`, so keyboard selection and the grip share one model.
//

const itemAnchors = (state: EditorState): number[] => flattenItems(state).map((item) => item.lineRange.from);

/** Select every item; pressing again (when all are selected) clears the selection. */
export const selectAllItems: Command = (view) => {
  const anchors = itemAnchors(view.state);
  const current = view.state.field(blockSelectionField, false) ?? [];
  view.dispatch({ effects: setBlockSelection.of(current.length === anchors.length ? [] : anchors) });
  return true;
};

/** Clear the block selection. */
export const selectNoneItems: Command = (view) => {
  view.dispatch({ effects: setBlockSelection.of([]) });
  return true;
};

// Extend the block selection by one item toward `delta`, moving the caret into the target item.
const extendSelection = (view: EditorView, delta: -1 | 1): boolean => {
  const items = flattenItems(view.state);
  const caret = view.state.selection.main.head;
  const index = items.findIndex((item) => caret >= item.lineRange.from && caret <= item.lineRange.to);
  if (index < 0) {
    return false;
  }
  const target = Math.min(items.length - 1, Math.max(0, index + delta));
  const anchors = new Set(view.state.field(blockSelectionField, false) ?? []);
  anchors.add(items[index].lineRange.from);
  anchors.add(items[target].lineRange.from);
  view.dispatch({
    selection: { anchor: items[target].contentRange.from },
    effects: setBlockSelection.of([...anchors].sort((a, b) => a - b)),
  });
  return true;
};

export const selectUp: Command = (view) => extendSelection(view, -1);
export const selectDown: Command = (view) => extendSelection(view, 1);
