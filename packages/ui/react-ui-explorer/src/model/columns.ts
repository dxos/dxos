//
// Copyright 2026 DXOS.org
//

import { type Hue } from '@dxos/ui-types';

import {
  IN_PORT,
  type ObjectNavigatorDirection,
  type ObjectNavigatorEdgeGroup,
  type ObjectNavigatorEdgeKind,
  type ObjectNavigatorSource,
  OUT_PORT,
} from './types.ts';

/** `center` re-centers on every click; `expand` keeps the trail and grows the view left or right. */
export type ObjectNavigatorViewMode = 'center' | 'expand';

export type ObjectNavigatorColumnRole = 'ancestors' | 'focus' | 'descendants';

/** The edge that places an item next to a node in the adjacent column. */
export type ObjectNavigatorAnchor = {
  /** Node in the adjacent column (right of an ancestor, left of a descendant). */
  nodeId: string;
  label: string;
  kind: ObjectNavigatorEdgeKind;
  /** Port on the source end of the edge: on `nodeId` for a descendant, on the item for an ancestor. */
  port: string;
};

export type ObjectNavigatorNodeItem = {
  type: 'node';
  key: string;
  nodeId: string;
  /** Empty in the focus column; one entry per adjacent node the item is linked to. */
  anchors: readonly ObjectNavigatorAnchor[];
};

export type ObjectNavigatorListItem = {
  type: 'list';
  key: string;
  group: ObjectNavigatorEdgeGroup;
  anchor: ObjectNavigatorAnchor;
};

export type ObjectNavigatorItem = ObjectNavigatorNodeItem | ObjectNavigatorListItem;

export type ObjectNavigatorColumn = {
  /** Stable across navigation so React keeps the column's DOM. */
  key: string;
  role: ObjectNavigatorColumnRole;
  /** Position relative to the initial focus column (0); ancestors are negative. */
  depth: number;
  items: readonly ObjectNavigatorItem[];
  /** Nodes chosen in this column: the focus set, or the step taken along the trail. */
  selected: readonly string[];
};

export type ObjectNavigatorSelectEvent = {
  columnKey: string;
  nodeId: string;
  /** Adds or removes the node from the column's selection instead of replacing it. */
  additive?: boolean;
  /** Selects exactly these nodes (every target of an array reference), in place of `nodeId` and `additive`. */
  nodeIds?: readonly string[];
};

/**
 * A node's edge groups in one direction; outgoing groups follow the node's port order, so links leave the card in the
 * order its fields are drawn and the descendant column lines up with them.
 */
export const orderedEdges = (
  source: ObjectNavigatorSource,
  id: string,
  direction: ObjectNavigatorDirection,
): readonly ObjectNavigatorEdgeGroup[] => {
  const groups = source.getEdges(id, direction);
  const ports = source.getNode(id)?.ports;
  if (direction === 'incoming' || !ports) {
    return groups;
  }
  const rank = (group: ObjectNavigatorEdgeGroup) => {
    const index = ports.findIndex((port) => port.id === group.port);
    return index === -1 ? ports.length : index;
  };
  return [...groups].sort((a, b) => rank(a) - rank(b));
};

/** A reference property as a card field: its port, name and the value shown under the name. */
export type ObjectNavigatorField = {
  port: string;
  label: string;
  value: string;
  /** The referenced nodes; selecting the field selects them. */
  nodes: readonly string[];
  /** Icon and hue of the referenced type, when every target shares one. */
  icon?: string;
  hue?: Hue;
};

/** The outbound ports a full card draws: one field per reference property, and the relation ports on its header. */
export const nodePorts = (
  source: ObjectNavigatorSource,
  id: string,
): { fields: ObjectNavigatorField[]; relations: string[] } => {
  const fields: ObjectNavigatorField[] = [];
  const relations: string[] = [];
  for (const group of orderedEdges(source, id, 'outgoing')) {
    if (group.kind === 'relation') {
      relations.push(group.port);
      continue;
    }
    const targets = group.nodes.flatMap((nodeId) => source.getNode(nodeId) ?? []);
    const [first] = targets;
    const uniform = first !== undefined && targets.every((target) => target.typename === first.typename);
    const value = group.many || first === undefined ? String(group.nodes.length) : first.label;
    fields.push({
      port: group.port,
      label: group.label,
      value,
      nodes: group.nodes,
      ...(uniform ? { icon: first.icon, hue: first.hue } : {}),
    });
  }
  return { fields, relations };
};

const columnKey = (role: ObjectNavigatorColumnRole, depth: number, ids: readonly string[]) =>
  `${depth}:${role}:${ids.join(',')}`;

/** Builds the column of neighbors of `ids` in one direction; single edges become node items, sets become lists. */
export const neighborColumn = (
  source: ObjectNavigatorSource,
  ids: readonly string[],
  direction: ObjectNavigatorDirection,
  depth: number,
): ObjectNavigatorColumn => {
  const role: ObjectNavigatorColumnRole = direction === 'incoming' ? 'ancestors' : 'descendants';
  const items: ObjectNavigatorItem[] = [];
  // A neighbor reached from several selected nodes (or by several single edges) is one card with several links.
  const nodeItems = new Map<string, { item: ObjectNavigatorNodeItem; anchors: ObjectNavigatorAnchor[] }>();
  for (const id of ids) {
    for (const group of orderedEdges(source, id, direction)) {
      // An empty reference is a field on its card, not a neighbor.
      if (group.nodes.length === 0) {
        continue;
      }
      const anchor: ObjectNavigatorAnchor = { nodeId: id, label: group.label, kind: group.kind, port: group.port };
      if (group.many) {
        items.push({ type: 'list', key: `list:${id}:${group.key}`, group, anchor });
        continue;
      }

      for (const nodeId of group.nodes) {
        const existing = nodeItems.get(nodeId);
        if (existing) {
          existing.anchors.push(anchor);
        } else {
          const anchors = [anchor];
          const item: ObjectNavigatorNodeItem = { type: 'node', key: `node:${nodeId}`, nodeId, anchors };
          nodeItems.set(nodeId, { item, anchors });
          items.push(item);
        }
      }
    }
  }

  return { key: columnKey(role, depth, ids), role, depth, items, selected: [] };
};

/** The focus column flanked by its ancestors and descendants. */
export const centerColumns = (source: ObjectNavigatorSource, ids: readonly string[]): ObjectNavigatorColumn[] => [
  neighborColumn(source, ids, 'incoming', -1),
  {
    key: columnKey('focus', 0, []),
    role: 'focus',
    depth: 0,
    items: ids.map((nodeId) => ({ type: 'node', key: `node:${nodeId}`, nodeId, anchors: [] })),
    selected: ids,
  },
  neighborColumn(source, ids, 'outgoing', 1),
];

/** Most columns `expandedColumns` opens on each side, so a long chain cannot grow the page without bound. */
const MAX_EXPANDED_DEPTH = 32;

/**
 * The focus column with every column of neighbors opened on both sides, so a whole connected graph shows at once.
 * Each node opens its neighbors once, at its nearest appearance; a node reached again further out is drawn as a card
 * that links back but opens nothing, so cycles end and no edge is drawn twice.
 */
export const expandedColumns = (source: ObjectNavigatorSource, ids: readonly string[]): ObjectNavigatorColumn[] => {
  const expand = (direction: ObjectNavigatorDirection): ObjectNavigatorColumn[] => {
    const opened = new Set(ids);
    const columns: ObjectNavigatorColumn[] = [];
    let frontier = ids;
    for (let step = 1; frontier.length > 0 && step <= MAX_EXPANDED_DEPTH; step++) {
      const column = neighborColumn(source, frontier, direction, direction === 'outgoing' ? step : -step);
      if (column.items.length === 0) {
        break;
      }
      columns.push(column);
      // Lists stand for sets the user opens row by row, so only single neighbors carry the expansion on.
      frontier = column.items.flatMap((item) =>
        item.type === 'node' && !opened.has(item.nodeId) ? [item.nodeId] : [],
      );
      frontier.forEach((id) => opened.add(id));
    }
    return columns;
  };

  const [, focus] = centerColumns(source, ids);
  return [...expand('incoming').reverse(), focus, ...expand('outgoing')];
};

const toggle = (ids: readonly string[], id: string): string[] =>
  ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];

/**
 * Applies a click to the columns.
 * In `center` mode the clicked node becomes the focus (or joins it when additive).
 * In `expand` mode a click in a descendant column truncates everything to its right and appends the clicked node's
 * descendants; a click in an ancestor column does the mirror image on the left.
 */
export const selectNode = (
  source: ObjectNavigatorSource,
  columns: readonly ObjectNavigatorColumn[],
  mode: ObjectNavigatorViewMode,
  { columnKey: key, nodeId, additive, nodeIds }: ObjectNavigatorSelectEvent,
): ObjectNavigatorColumn[] => {
  const index = columns.findIndex((column) => column.key === key);
  const column = columns[index];
  if (!column) {
    return [...columns];
  }

  if (mode === 'center' || column.role === 'focus') {
    const focus = columns.find((candidate) => candidate.role === 'focus')?.selected ?? [];
    const ids = nodeIds ?? (additive ? toggle(focus, nodeId) : [nodeId]);
    return ids.length > 0 ? centerColumns(source, ids) : [...columns];
  }

  const selected = nodeIds ?? (additive ? toggle(column.selected, nodeId) : [nodeId]);
  const updated: ObjectNavigatorColumn = { ...column, selected };
  if (column.role === 'descendants') {
    const next = selected.length > 0 ? [neighborColumn(source, selected, 'outgoing', column.depth + 1)] : [];
    return [...columns.slice(0, index), updated, ...next];
  }

  const previous = selected.length > 0 ? [neighborColumn(source, selected, 'incoming', column.depth - 1)] : [];
  return [...previous, updated, ...columns.slice(index + 1)];
};

/** Node ids an item stands for: the node itself, or every row of a list. */
export const itemNodeIds = (item: ObjectNavigatorItem): readonly string[] =>
  item.type === 'node' ? [item.nodeId] : item.group.nodes;

/**
 * Id under which the viewer registers the element a port sits beside (a card header, a field, a list row).
 * `owner` is a node id, or `listOwner(itemKey)` for a list card's own header.
 */
export const portElementId = (columnKey: string, owner: string, port: string) => `port|${columnKey}|${owner}|${port}`;

/** Owner id of a list card's header ports. */
export const listOwner = (itemKey: string) => `list:${itemKey}`;

/** Element ids to try for one end of a link, first registered wins; the header port stands in for an undrawn field. */
export type ObjectNavigatorPortCandidates = readonly string[];

/**
 * A link between adjacent columns, drawn left to right. Edges from one node to the same neighbor merge into one link
 * with several starts, which join before reaching `end`.
 */
export type ObjectNavigatorLink = {
  key: string;
  starts: readonly ObjectNavigatorPortCandidates[];
  end: ObjectNavigatorPortCandidates;
  /** `reference` when any merged edge is a reference, so a link is dashed only when it is relations alone. */
  kind: ObjectNavigatorEdgeKind;
  /** The item end of the link is selected, so the link is on the trail. */
  active: boolean;
};

const groupByNode = (anchors: readonly ObjectNavigatorAnchor[]) => {
  const groups = new Map<string, ObjectNavigatorAnchor[]>();
  for (const anchor of anchors) {
    groups.set(anchor.nodeId, [...(groups.get(anchor.nodeId) ?? []), anchor]);
  }
  return groups;
};

const outPorts = (columnKey: string, owner: string, port: string): ObjectNavigatorPortCandidates => [
  portElementId(columnKey, owner, port),
  portElementId(columnKey, owner, OUT_PORT),
];

/** Every link between adjacent columns: each side item joins the nodes it is anchored to. */
export const columnLinks = (columns: readonly ObjectNavigatorColumn[]): ObjectNavigatorLink[] => {
  const links: ObjectNavigatorLink[] = [];
  columns.forEach((column, index) => {
    if (column.role === 'focus') {
      return;
    }

    const adjacent = columns[column.role === 'ancestors' ? index + 1 : index - 1];
    if (!adjacent) {
      return;
    }

    for (const item of column.items) {
      const anchors = item.type === 'node' ? item.anchors : [item.anchor];
      const active = itemNodeIds(item).some((id) => column.selected.includes(id));
      for (const [nodeId, edges] of groupByNode(anchors)) {
        const kind = edges.some((edge) => edge.kind === 'reference') ? 'reference' : 'relation';
        const key = `${column.key}|${item.key}|${nodeId}`;
        if (column.role === 'descendants') {
          const end =
            item.type === 'node'
              ? portElementId(column.key, item.nodeId, IN_PORT)
              : portElementId(column.key, listOwner(item.key), IN_PORT);
          const starts = edges.map((edge) => outPorts(adjacent.key, nodeId, edge.port));
          links.push({ key, starts, end: [end], kind, active });
        } else {
          const starts =
            item.type === 'node'
              ? edges.map((edge) => outPorts(column.key, item.nodeId, edge.port))
              : [[portElementId(column.key, listOwner(item.key), OUT_PORT)]];
          links.push({ key, starts, end: [portElementId(adjacent.key, nodeId, IN_PORT)], kind, active });
        }
      }
    }
  });

  return links;
};
