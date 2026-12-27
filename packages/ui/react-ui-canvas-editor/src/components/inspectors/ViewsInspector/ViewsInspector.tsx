//
// Copyright 2026 DXOS.org
//

import React, { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  type RenderLists2D,
  type ViewMove,
  type ViewPlace,
  type ViewReorder,
  type ViewRowSelection,
  type ViewTreeItem,
  buildViewTree,
  canRestack,
  isSelectableRow,
  rowPlace,
  samePlace,
  selectRows,
  useRegistry,
  viewMove,
  viewReorder,
} from '@dxos/react-ui-canvas';
import { SelectControl } from '@dxos/react-ui-form';
import {
  Tree,
  type TreeData,
  type TreeDropEvent,
  type TreeRootHandle,
  type TreeSelectEvent,
  createStaticTreeModel,
  filterTreeModel,
} from '@dxos/react-ui-list';
import * as Button from '@dxos/react-ui/Button';
import * as Input from '@dxos/react-ui/Input';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type ElementId, type ViewId } from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { type InspectorProps } from '../types.ts';

/** The canvas's saved views (scenes over its layouts), one of them open in this viewer. */
export type SceneChoice = {
  scenes: readonly { id: string; name: string }[];
  open: string;
  onOpen: (id: string) => void;
  /** Adds a scene over the open one's layout, at the view's camera. */
  onAdd?: () => void;
  /** Removes a scene; the last one is kept. */
  onDelete?: (id: string) => void;
};

export type ViewsInspectorProps = InspectorProps & {
  /** The canvas's scenes, picked and added above the hierarchy, the same in both dimensions. */
  sceneChoice?: SceneChoice;
  scenes?: RenderLists2D;
  /** The canvas's root View. */
  root?: ViewId;
  /** A row's icon by element type, as the rail's create tools draw them. */
  icons?: Readonly<Record<string, string>>;
  /** The rows to show, built by the caller; otherwise built from `scenes` under `root`. */
  tree?: ViewTreeItem;
  /** What the canvas shows: the open View's path, or the Object open in isolation and the path within it. */
  place?: ViewPlace;
  /** The canvas selection, in the open View: the rows of these elements show as selected, and the first is revealed. */
  selected?: ReadonlySet<ElementId>;
  /** A row was activated: open the selection's place and select `selection.ids` there; `item` is the row activated. */
  onSelect?: (selection: ViewRowSelection, item: ViewTreeItem) => void;
  /** Opens a View in the viewport, by its path from the root. */
  onOpen?: (path: ViewId[]) => void;
  /** A row was dragged before or after a sibling in the open View: restack its element in `container`'s drawing order. */
  onReorder?: (event: ViewReorder) => void;
  /** A row was dragged onto a hull, or beside a row another hull (or none) holds: its element joins that hull. */
  onMove?: (event: ViewMove) => void;
};

/**
 * A row draws its type's own tool icon, so a text node reads as the T the palette draws rather than as a second idea
 * of what a text node looks like; `icons` comes from the dimension's tools, which the registry builds.
 */
const iconFor = (item: ViewTreeItem, icons: ViewsInspectorProps['icons']): string =>
  (item.type && icons?.[item.type]) ??
  (item.kind === 'view'
    ? 'ph--frame-corners--regular'
    : item.kind === 'link'
      ? 'ph--line-segment--regular'
      : 'ph--shapes--regular');

const EMPTY_TREE: ViewTreeItem = { id: 'empty', kind: 'view', path: [], label: '', children: [] };

/** The synthetic root the tree model needs, so the root View is a row of its own. */
const ROOT = '__views';
/** The Tree's id, which starts every row's path. */
const TREE_ID = 'views';
type Row = ViewTreeItem | { id: typeof ROOT; children: ViewTreeItem[] };
const isItem = (row: Row): row is ViewTreeItem => row.id !== ROOT;

// The default tracks plus one for the row's action.
const COLUMNS = 'var(--dx-half-block-size) var(--dx-block-size) minmax(0, 1fr) min-content min-content';

/** Whether a row matches the filter text, by its label or its type. */
const matches = (item: ViewTreeItem, text: string) =>
  item.label.toLowerCase().includes(text) || (item.type ?? item.kind).toLowerCase().includes(text);

/**
 * The views tree (VIEWS.md §4, decision 3): the root View, its nodes and links, the Views nested in it, and inside
 * each instance its object's contents, read-only. Activating a row reports the selection it asks for; a View row
 * opens (Enter or a double-click); a filter narrows the rows by label or type.
 */
export const ViewsInspector = ({
  sceneChoice,
  classNames,
  readonly,
  scenes,
  root,
  icons,
  tree: treeProp,
  place,
  selected,
  onSelect,
  onOpen,
  onReorder,
  onMove,
}: ViewsInspectorProps) => {
  const registry = useRegistry();
  const treeRef = useRef<TreeRootHandle>(null);
  const tree = useMemo(
    () => treeProp ?? (scenes && root ? buildViewTree(scenes, root) : EMPTY_TREE),
    [treeProp, scenes, root],
  );

  // Every row with its path as the Tree keys it, for the selection, the reveal and a double-click's lookup.
  const rows = useMemo(() => {
    const all = new Map<string, { item: ViewTreeItem; path: string[] }>();
    const walk = (item: ViewTreeItem, parent: string[]) => {
      const rowPath = [...parent, item.id];
      all.set(item.id, { item, path: rowPath });
      item.children.forEach((child) => walk(child, rowPath));
    };
    walk(tree, [TREE_ID]);
    return all;
  }, [tree]);

  const isCurrent = useCallback(
    (item: ViewTreeItem) =>
      isSelectableRow(item) &&
      item.element !== undefined &&
      (selected?.has(item.element) ?? false) &&
      samePlace(place, rowPlace(item)),
    [selected, place],
  );
  const isCurrentRef = useRef(isCurrent);
  isCurrentRef.current = isCurrent;

  // Open state outlives the model, which is rebuilt with each edit: keyed by path, a row stays as the user left it.
  const openRef = useRef(new Map<string, boolean>());
  const model = useMemo(
    () =>
      createStaticTreeModel<Row>(
        { id: ROOT, children: [tree] },
        {
          getChildren: (row) => (row.children.length > 0 ? row.children : undefined),
          getProps: (row) =>
            isItem(row)
              ? {
                  // A truncated row's contents were not listed, so it shows that it has more rather than a count of none.
                  label: row.truncated ? `${row.label} …` : row.label,
                  icon: iconFor(row, icons),
                  testId: `views-row-${row.id}`,
                  ...(row.kind === 'view' && !row.truncated ? { count: row.children.length } : {}),
                  draggable: row.container !== undefined,
                }
              : {},
          // The root View starts open, to show what the canvas holds; everything below it waits closed.
          isOpen: (row, rowPath) => openRef.current.get(rowPath.join(' ')) ?? (row.id === ROOT || row === tree),
          isCurrent: (row) => isItem(row) && isCurrentRef.current(row),
        },
      ),
    [tree],
  );

  const [filter, setFilter] = useState('');
  const text = filter.trim().toLowerCase();
  const shown = useMemo(
    () => (text.length > 0 ? filterTreeModel<Row>(model, (row) => isItem(row) && matches(row, text)) : model),
    [model, text],
  );

  useEffect(() => {
    for (const { item, path: rowPath } of rows.values()) {
      const current = isCurrent(item);
      const atom = model.stateAtom(rowPath);
      const state = registry.get(atom);
      if (state.current !== current) {
        registry.set(atom, { ...state, current });
      }
    }
  }, [rows, isCurrent, model, registry]);

  // The canvas selection brings its row into view without taking focus, which stays with the canvas.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  useEffect(() => {
    const first = [...rowsRef.current.values()].find(({ item }) => isCurrentRef.current(item));
    first && treeRef.current?.reveal(first.path, { focus: false });
  }, [selected, place]);

  const onOpenChange = useCallback(
    ({ path: rowPath, open }: { path: string[]; open: boolean }) => {
      openRef.current.set(rowPath.join(' '), open);
      const atom = model.stateAtom(rowPath);
      registry.set(atom, { ...registry.get(atom), open });
    },
    [model, registry],
  );

  // The host owns the selection; the rows follow it through the effect above.
  const handleSelect = useCallback(
    ({ item, current, meta, keyboard, range }: TreeSelectEvent<Row>) => {
      if (!isItem(item)) {
        return;
      }
      if (keyboard && item.kind === 'view' && onOpen) {
        onOpen(item.path);
        return;
      }
      const selection = selectRows({
        item,
        range: range?.flatMap((row) => (isItem(row.item) ? [row.item] : [])),
        meta,
        current,
        selection: selected ?? new Set(),
        place,
      });
      selection && onSelect?.(selection, item);
    },
    [onSelect, onOpen, selected, place],
  );

  const handleDoubleClick = useCallback(
    (event: MouseEvent) => {
      const id =
        event.target instanceof Element
          ? event.target.closest('[data-tree-row]')?.getAttribute('data-object-id')
          : undefined;
      const item = id ? rows.get(id)?.item : undefined;
      if (item?.kind === 'view' && onOpen) {
        onOpen(item.path);
      }
    },
    [rows, onOpen],
  );

  // A row moves among its siblings, as a restack of their container's drawing order, or into, out of and between
  // hulls of the one drawing; which of the two a drop is depends on where on the target row it lands.
  const dropOf = useCallback(
    (from: Row, to: Row, instruction: string): { move: ViewMove } | { reorder: ViewReorder } | undefined => {
      if (!isItem(from) || !isItem(to)) {
        return undefined;
      }
      const move = onMove ? viewMove(from, to, instruction) : undefined;
      if (move) {
        return { move };
      }
      const reorder = onReorder && canRestack(from, to) ? viewReorder(from, to, instruction) : undefined;
      return reorder && { reorder };
    },
    [onMove, onReorder],
  );
  const canDrop = useCallback(
    ({ source, target }: { source: TreeData; target: TreeData }) =>
      ['reorder-above', 'reorder-below', 'make-child'].some(
        (instruction) => dropOf(source.item, target.item, instruction) !== undefined,
      ),
    [dropOf],
  );
  const handleDrop = useCallback(
    ({ instruction, source, target }: TreeDropEvent<Row>) => {
      const drop = dropOf(source.item, target.item, instruction.type);
      if (drop && 'move' in drop) {
        onMove?.(drop.move);
      } else if (drop) {
        onReorder?.(drop.reorder);
      }
    },
    [dropOf, onMove, onReorder],
  );

  return (
    <div className={mx('flex flex-col min-h-0', classNames)} data-testid='views' onDoubleClick={handleDoubleClick}>
      <Toolbar.Root>
        <Input.Root
          placeholder='Filter'
          value={filter}
          noAutoFill
          autoComplete='off'
          spellCheck={false}
          data-testid='views-filter'
          onChange={(event) => setFilter(event.target.value)}
        />
      </Toolbar.Root>
      {sceneChoice && (
        <Toolbar.Root data-testid='views-scenes'>
          <SelectControl
            items={sceneChoice.scenes.map((scene) => ({ value: scene.id, label: scene.name }))}
            value={sceneChoice.open}
            onValueChange={(next) => next && sceneChoice.onOpen(next)}
          />
          <Button.Root
            variant='ghost'
            iconOnly
            icon='ph--plus--regular'
            label='Add scene'
            disabled={readonly || !sceneChoice.onAdd}
            data-testid='views-scene-add'
            onClick={() => sceneChoice.onAdd?.()}
          />
          <Button.Root
            variant='ghost'
            iconOnly
            icon='ph--trash--regular'
            label='Delete scene'
            disabled={readonly || !sceneChoice.onDelete || sceneChoice.scenes.length < 2}
            data-testid='views-scene-delete'
            onClick={() => sceneChoice.onDelete?.(sceneChoice.open)}
          />
        </Toolbar.Root>
      )}
      <Tree.Root
        ref={treeRef}
        model={shown}
        rootId={model.rootId}
        id={TREE_ID}
        selectionMode='multiple'
        columns={COLUMNS}
        draggable={onReorder !== undefined || onMove !== undefined}
        canSelect={({ item }) => isItem(item) && (isSelectableRow(item) || item.kind === 'view')}
        canDrop={canDrop}
        getDropKind={({ instruction, source, target }) =>
          dropOf(source.item, target.item, instruction.type) ? 'move' : 'reject'
        }
        onOpenChange={onOpenChange}
        onSelect={handleSelect}
        onDrop={handleDrop}
      >
        <Tree.Label srOnly>Views</Tree.Label>
        {/* The inspector panel scrolls its sections, so the rows take their full height rather than scroll here. */}
        <Tree.Content scroll={false} />
      </Tree.Root>
    </div>
  );
};
