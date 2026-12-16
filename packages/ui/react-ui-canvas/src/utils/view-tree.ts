//
// Copyright 2026 DXOS.org
//

import {
  type ElementId,
  type Endpoint,
  type Link,
  type Node,
  type ViewId,
  isInstanceNode,
  isViewNode,
  linkPath,
} from '@dxos/scene';

import { type RenderList2D, type RenderLists2D } from '../model/index.ts';
import { between, sortByZ } from './order.ts';

/** What a row of the views tree stands for (VIEWS.md §2). */
export type ViewTreeKind = 'view' | 'node' | 'link' | 'instance' | 'object';

/**
 * Where the canvas shows an element for editing: a View path from the root, or, for an Object's contents, the Object
 * opened in isolation (`isolate`) and the path within it, the Object first.
 */
export type ViewPlace = { path: ViewId[]; isolate?: ViewId };

/** One row of the views tree: a View, a node or link in one, an instance, or an object's contents under it. */
export type ViewTreeItem = {
  /** Unique in the tree: an object's contents are prefixed with the instance path, as one object shows under many. */
  id: string;
  kind: ViewTreeKind;
  /** The element (or, for a view, the frame node) this row is; undefined for the root view. */
  element?: ElementId;
  /** The View path the row belongs to, root first: what opening it, or selecting its element, navigates to. */
  path: ViewId[];
  /** The scene that holds the row's element, whose drawing order a restack changes; undefined for the root view. */
  container?: ViewId;
  label: string;
  /** The node's kind or the link's path, for its icon. */
  type?: string;
  /** Read-only: an object's contents are edited by opening the object, not where it is placed. */
  readonly?: boolean;
  /** For an object's contents, where the element is drawn inside the (innermost) object, which is where it is edited. */
  object?: ViewPlace;
  /** The row is a hull: its children are the shapes inside it, and a row dropped on it joins them. */
  hull?: boolean;
  /** It has contents its `children` do not list: the tree reached `MAX_VIEW_TREE_ROWS` before making them. */
  truncated?: boolean;
  /**
   * The hull that holds the row's element, and the scene that hull is drawn in. A hull's shapes are stored in its
   * group (their `container`) but drawn, selected and moved in the scene that places it, so two rows are in one
   * drawing when their scenes agree, whatever holds each.
   */
  group?: ElementId;
  scene?: ViewId;
  children: ViewTreeItem[];
};

/** A node's own text, whichever field its kind keeps it in. */
const textOf = (element: Node | Link): string | undefined => {
  for (const field of ['label', 'name', 'text']) {
    const value: unknown = Reflect.get(element, field);
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.split('\n')[0];
    }
  }
  return undefined;
};

/** A node as its row names it: its own text, else the View or Object it shows, else its kind. */
const nodeLabel = (scenes: RenderLists2D, node: Node): string =>
  textOf(node) ??
  (isViewNode(node) ? scenes[node.scene]?.name : isInstanceNode(node) ? scenes[node.composite]?.name : undefined) ??
  node.kind;

/** A link end as its row names it, by its node's label; a free end is a point. */
const endLabel = (scenes: RenderLists2D, scene: RenderList2D, end: Endpoint): string => {
  if (!('node' in end)) {
    return 'point';
  }
  const node = scene.nodes[end.node];
  return node ? nodeLabel(scenes, node) : end.node;
};

/** Elements from the one drawn last, which is on top, to the one drawn first. */
const frontFirst = <T extends { id: string; z?: string }>(elements: readonly T[]): T[] => sortByZ(elements).reverse();

/**
 * The rows a views tree is built with before it stops expanding; past it, rows further from the root are `truncated`.
 * A row's children are made whole, never cut part way, so the tree passes it by at most the last list made.
 */
export const MAX_VIEW_TREE_ROWS = 2_000;

/** A row's children, made when the walk reaches them: `rows` may defer children of its own with `defer`. */
export type TreeExpansion = {
  into: ViewTreeItem[];
  rows: (defer: (expansion: TreeExpansion) => void) => ViewTreeItem[];
};

/**
 * Makes rows breadth first until `budget` is spent, so the rows nearest the root are made first. A drawing whose
 * views place each other on many paths (a view on the last level placing the first ones again) has exponentially
 * many rows, which a cycle guard on one path does not prevent.
 */
export const expandTree = (root: TreeExpansion, budget = MAX_VIEW_TREE_ROWS): void => {
  const queue = [root];
  let made = 0;
  let index = 0;
  for (; index < queue.length && made < budget; index++) {
    const { into, rows } = queue[index];
    const items = rows((expansion) => queue.push(expansion));
    made += items.length;
    // One at a time: spreading a large layout's rows into one call can pass the engine's argument limit.
    for (const item of items) {
      into.push(item);
    }
  }
  if (index === queue.length) {
    return;
  }
  // A row whose children were never made would read as an empty View, so it says it has more.
  const skipped = new Set(queue.slice(index).map(({ into }) => into));
  const pending: ViewTreeItem[] = [];
  root.into.forEach((item) => pending.push(item));
  for (let item = pending.pop(); item; item = pending.pop()) {
    if (skipped.has(item.children)) {
      item.truncated = true;
    }
    item.children.forEach((child) => pending.push(child));
  }
};

/** Whether a scene has elements to list: one with none queues no children, so the budget can never mark it `truncated`. */
const hasContents = (scene: RenderList2D): boolean => hasKey(scene.nodes) || hasKey(scene.links);

/** Whether `record` has a key of its own, stopping at the first. */
const hasKey = (record: object): boolean => {
  for (const key in record) {
    if (Object.hasOwn(record, key)) {
      return true;
    }
  }
  return false;
};

/** An empty list of children that `rows` fills when the walk reaches it, or that stays empty without them. */
export const deferred = (
  defer: (expansion: TreeExpansion) => void,
  rows: TreeExpansion['rows'] | undefined,
): ViewTreeItem[] => {
  const into: ViewTreeItem[] = [];
  rows && defer({ into, rows });
  return into;
};

/**
 * The views tree under `root` (VIEWS.md §4, decision 3): each View's nodes front first, then its links (a link
 * lives in its container, as its endpoints may change); a frame is the View it opens, with that View's contents as its
 * children; an instance shows its object's contents, read-only. A scene reached twice on one branch is not expanded
 * again, so a cycle cannot recurse; rows past `MAX_VIEW_TREE_ROWS` are `truncated`.
 */
export const buildViewTree = (scenes: RenderLists2D, root: ViewId): ViewTreeItem => {
  // Cached per scene, as `for...in` lists a record's keys before its first step and a scene recurs on many paths.
  const filled = new Map<ViewId, boolean>();
  const isFilled = (scene: RenderList2D): boolean => {
    const known = filled.get(scene.id);
    if (known !== undefined) {
      return known;
    }
    const has = hasContents(scene);
    filled.set(scene.id, has);
    return has;
  };
  const contents = (
    scene: RenderList2D,
    path: ViewId[],
    prefix: string,
    object: ViewPlace | undefined,
    seen: Set<ViewId>,
    defer: (expansion: TreeExpansion) => void,
  ): ViewTreeItem[] => {
    const readonly = object !== undefined;
    const inObject = object ? { readonly, object } : {};
    // Front first, as a list of what is drawn reads: the row at the top is what is on top.
    const nodes = frontFirst(Object.values(scene.nodes)).map((node): ViewTreeItem => {
      const id = `${prefix}${node.id}`;
      if (isViewNode(node)) {
        const child = scenes[node.scene];
        const childPath = [...path, node.scene];
        return {
          id,
          kind: 'view',
          element: node.id,
          container: scene.id,
          path: childPath,
          label: textOf(node) ?? child?.name ?? 'View',
          type: node.kind,
          ...inObject,
          children: deferred(
            defer,
            child && !seen.has(child.id) && isFilled(child)
              ? (next) =>
                  contents(
                    child,
                    childPath,
                    `${id}/`,
                    object && { ...object, path: [...object.path, node.scene] },
                    new Set([...seen, child.id]),
                    next,
                  )
              : undefined,
          ),
        };
      }
      if (isInstanceNode(node)) {
        const definition = scenes[node.composite];
        return {
          id,
          kind: 'instance',
          element: node.id,
          container: scene.id,
          path,
          label: definition?.name ?? node.composite,
          type: node.kind,
          ...inObject,
          children: deferred(
            defer,
            definition && !seen.has(definition.id) && isFilled(definition)
              ? (next) =>
                  contents(
                    definition,
                    path,
                    `${id}/`,
                    { path: [definition.id], isolate: definition.id },
                    new Set([...seen, definition.id]),
                    next,
                  )
              : undefined,
          ),
        };
      }
      return {
        id,
        kind: 'node',
        element: node.id,
        container: scene.id,
        path,
        label: textOf(node) ?? node.kind,
        type: node.kind,
        ...inObject,
        children: [],
      };
    });
    const links = frontFirst(Object.values(scene.links)).map((link): ViewTreeItem => ({
      id: `${prefix}${link.id}`,
      kind: 'link',
      element: link.id,
      container: scene.id,
      path,
      label: textOf(link) ?? `${endLabel(scenes, scene, link.source)} → ${endLabel(scenes, scene, link.target)}`,
      type: linkPath(link),
      ...inObject,
      children: [],
    }));
    return [...nodes, ...links];
  };
  const scene = scenes[root];
  const children: ViewTreeItem[] = [];
  if (scene) {
    expandTree({ into: children, rows: (defer) => contents(scene, [root], '', undefined, new Set([root]), defer) });
  }
  return { id: root, kind: 'view', path: [root], label: scene?.name ?? root, children };
};

/**
 * Where a drop above or below a row puts an element in the drawing order: the rows list front first, so above a row
 * is in front of its element, which is drawn after it.
 */
const dropPosition = (instruction: string): 'before' | 'after' =>
  instruction === 'reorder-above' ? 'after' : 'before';

/**
 * The `z` that moves `id` just before or after `target` in its scene's drawing order (nodes among nodes, links among
 * links), or undefined when the two are not siblings or the move changes nothing.
 */
export const restackZ = (
  scene: RenderList2D,
  id: ElementId,
  target: ElementId,
  position: 'before' | 'after',
): string | undefined => {
  const elements: readonly { id: ElementId; z: string }[] = scene.nodes[id]
    ? Object.values(scene.nodes)
    : Object.values(scene.links);
  const group = sortByZ(elements.map(({ id, z }) => ({ id, z })));
  const at = group.findIndex((element) => element.id === id);
  const ordered = group.filter((element) => element.id !== id);
  const index = ordered.findIndex((element) => element.id === target);
  // Already there: the element sits just before (or after) the target.
  const placed = group[position === 'before' ? at + 1 : at - 1]?.id === target;
  if (at < 0 || index < 0 || id === target || placed) {
    return undefined;
  }
  const [low, high] =
    position === 'before' ? [ordered[index - 1], ordered[index]] : [ordered[index], ordered[index + 1]];
  return between(low?.z, high?.z);
};

/** The View path a row's element is drawn in: a View row's frame sits in its parent, every other row in its own. */
export const rowView = (item: ViewTreeItem): ViewId[] => (item.kind === 'view' ? item.path.slice(0, -1) : item.path);

/** Where a row's element is selected: its View, or inside the Object it belongs to, opened in isolation. */
export const rowPlace = (item: ViewTreeItem): ViewPlace => item.object ?? { path: rowView(item) };

/** Whether a row stands for one element on the canvas; the root View stands for its whole contents instead. */
export const isSelectableRow = (item: ViewTreeItem): boolean => item.element !== undefined && item.path.length > 0;

const samePath = (left: readonly ViewId[] | undefined, right: readonly ViewId[]) =>
  left !== undefined && left.length === right.length && left.every((id, index) => id === right[index]);

/** Whether two places are the same View, isolated or not alike. */
export const samePlace = (left: ViewPlace | undefined, right: ViewPlace): boolean =>
  left !== undefined && left.isolate === right.isolate && samePath(left.path, right.path);

/** A canvas selection a row activation asks for: the place to open, and what to select there. */
export type ViewRowSelection = ViewPlace & { ids: ElementId[] };

export type SelectRowsOptions = {
  item: ViewTreeItem;
  /** A shift-click's rows, anchor to `item`; only those drawn in `item`'s View are taken. */
  range?: readonly ViewTreeItem[];
  /** Meta held: toggle `item` (or add the range) within the selection, when it is in the open View. */
  meta?: boolean;
  /** The state a meta-click takes the row to. */
  current?: boolean;
  /** The canvas selection now. */
  selection: ReadonlySet<ElementId>;
  /** What the canvas shows now. */
  place?: ViewPlace;
};

/**
 * What activating a row selects on the canvas: the row's element alone, toggled into the selection with meta, or a
 * range of rows in the same place; the root View selects everything in it, like any View its contents.
 */
export const selectRows = ({
  item,
  range,
  meta = false,
  current = true,
  selection,
  place,
}: SelectRowsOptions): ViewRowSelection | undefined => {
  if (item.element === undefined) {
    const ids = item.children.flatMap((child) => (child.element === undefined ? [] : [child.element]));
    return { path: item.path, ids };
  }
  const target = rowPlace(item);
  const open = samePlace(place, target);
  if (range) {
    const ids = range.flatMap((row) =>
      isSelectableRow(row) && row.element !== undefined && samePlace(rowPlace(row), target) ? [row.element] : [],
    );
    return { ...target, ids: meta && open ? [...new Set([...selection, ...ids])] : ids };
  }
  if (meta && open) {
    const next = new Set(selection);
    current ? next.add(item.element) : next.delete(item.element);
    return { ...target, ids: [...next] };
  }
  return { ...target, ids: [item.element] };
};

/** A row dropped before or after a sibling: restack `element` in `container`'s drawing order. */
export type ViewReorder = {
  container: ViewId;
  element: ElementId;
  target: ElementId;
  position: 'before' | 'after';
};

/**
 * Whether `from` may be dropped beside `to`: siblings in one container (a View, or an Object's definition, which every
 * Instance then draws in the new order), nodes among nodes and links among links.
 */
export const canRestack = (from: ViewTreeItem, to: ViewTreeItem): boolean =>
  from.element !== undefined &&
  to.element !== undefined &&
  from.container !== undefined &&
  from.container === to.container &&
  (from.kind === 'link') === (to.kind === 'link');

/** A row dropped into, out of or between hulls: `element` joins `group` (none: no hull), beside `target` if given. */
export type ViewMove = {
  /** The scene both rows are drawn in. */
  scene: ViewId;
  element: ElementId;
  group?: ElementId;
  target?: ElementId;
  position?: 'before' | 'after';
};

/** The scene a row's element is drawn in: its hull's, where a hull holds it, else its own container. */
const drawnIn = (item: ViewTreeItem): ViewId | undefined => item.scene ?? item.container;

/**
 * The move a drop of `from` on `to` asks for, where it changes which hull holds `from`: dropped on a hull it joins
 * it; dropped beside a row it takes that row's hull (or none) and its place in the drawing order. Undefined for a
 * drop that leaves it where it is (a restack, {@link viewReorder}), for a link or a View, which no hull holds, for a
 * hull dropped on a row inside itself, and for rows of two drawings.
 */
export const viewMove = (from: ViewTreeItem, to: ViewTreeItem, instruction: string): ViewMove | undefined => {
  const scene = drawnIn(from);
  const movable = (from.kind === 'node' || from.kind === 'instance') && !from.readonly;
  if (!movable || from.element === undefined || to.element === undefined || scene === undefined) {
    return undefined;
  }
  // A row's id is the path of rows down to it, so a row inside `from` begins with it.
  if (scene !== drawnIn(to) || to.readonly || from.element === to.element || to.id.startsWith(`${from.id}/`)) {
    return undefined;
  }
  if (instruction === 'make-child') {
    return to.hull && from.group !== to.element ? { scene, element: from.element, group: to.element } : undefined;
  }
  if ((instruction !== 'reorder-above' && instruction !== 'reorder-below') || to.kind === 'link') {
    return undefined;
  }
  return from.group === to.group
    ? undefined
    : {
        scene,
        element: from.element,
        ...(to.group !== undefined ? { group: to.group } : {}),
        target: to.element,
        position: dropPosition(instruction),
      };
};

/** The restack a drop above or below `to` asks for; undefined for any other drop. */
export const viewReorder = (from: ViewTreeItem, to: ViewTreeItem, instruction: string): ViewReorder | undefined =>
  from.container !== undefined &&
  from.element !== undefined &&
  to.element !== undefined &&
  (instruction === 'reorder-above' || instruction === 'reorder-below')
    ? {
        container: from.container,
        element: from.element,
        target: to.element,
        position: dropPosition(instruction),
      }
    : undefined;
