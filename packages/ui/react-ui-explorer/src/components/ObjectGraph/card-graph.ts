//
// Copyright 2026 DXOS.org
//

import { type GraphLayoutOptions, type GraphModel, graphDocument, graphLayout } from '@dxos/react-ui-canvas';
import { type Scene, type Size } from '@dxos/scene';

import {
  type ObjectNavigatorDirection,
  type ObjectNavigatorNode,
  type ObjectNavigatorSource,
} from '../../model/index.ts';

/** The node kind a card draws as, which `ObjectGraph` registers with the canvas. */
export const OBJECT_KIND = 'object-card';

/** The most cards on one side of the object in the middle; the rest are counted on a card of their own. */
export const DEFAULT_NEIGHBORS = 8;

/** Which side of the object a card stands on: what points at it on the left, what it points at on the right. */
export type ObjectGraphSide = -1 | 0 | 1;

export type ObjectGraphCard = {
  id: string;
  column: ObjectGraphSide;
  row: number;
  /** How many objects the card stands for in place of one, which there was no room to draw. */
  more?: number;
};

export type ObjectGraphEdge = {
  id: string;
  from: string;
  to: string;
  /** The properties and relations that join the two. */
  label: string;
};

export type ObjectGraphModel = {
  center: string;
  cards: ObjectGraphCard[];
  edges: ObjectGraphEdge[];
};

/** The id of the card that counts the objects left out on a side. */
export const moreId = (direction: ObjectNavigatorDirection) => `@more/${direction}`;

/** The neighbors of an object one way, in the order of its edges, each with what joins it. */
const neighborsOf = (
  source: ObjectNavigatorSource,
  id: string,
  direction: ObjectNavigatorDirection,
): Map<string, string[]> => {
  const neighbors = new Map<string, string[]>();
  for (const { label, nodes } of source.getEdges(id, direction)) {
    for (const node of nodes) {
      if (node !== id && source.getNode(node)) {
        neighbors.set(node, [...(neighbors.get(node) ?? []), label]);
      }
    }
  }
  return neighbors;
};

const rowsOf = (count: number) => (index: number) => index - Math.floor((count - 1) / 2);

/**
 * An object and the objects one edge from it: those it points at in a column on its right, and those that point at it
 * in a column on its left. An object that does both stands on the right, joined both ways. None when the source has no
 * such object.
 */
export const createObjectGraph = (
  source: ObjectNavigatorSource,
  center: string,
  limit = DEFAULT_NEIGHBORS,
): ObjectGraphModel | undefined => {
  if (!source.getNode(center)) {
    return undefined;
  }
  const outgoing = neighborsOf(source, center, 'outgoing');
  const incoming = neighborsOf(source, center, 'incoming');
  const column = (
    ids: readonly string[],
    side: ObjectGraphSide,
    direction: ObjectNavigatorDirection,
  ): ObjectGraphCard[] => {
    const shown = ids.slice(0, limit);
    const hidden = ids.length - shown.length;
    const row = rowsOf(shown.length + (hidden > 0 ? 1 : 0));
    return [
      ...shown.map((id, index) => ({ id, column: side, row: row(index) })),
      ...(hidden > 0 ? [{ id: moreId(direction), column: side, row: row(shown.length), more: hidden }] : []),
    ];
  };
  const cards = [
    { id: center, column: 0 as const, row: 0 },
    ...column([...outgoing.keys()], 1, 'outgoing'),
    ...column(
      [...incoming.keys()].filter((id) => !outgoing.has(id)),
      -1,
      'incoming',
    ),
  ];
  const drawn = new Set(cards.map(({ id }) => id));
  const edge = (from: string, to: string, labels: readonly string[]): ObjectGraphEdge => ({
    id: `${from}>${to}`,
    from,
    to,
    label: [...new Set(labels)].join(', '),
  });
  return {
    center,
    cards,
    edges: [
      ...[...outgoing].filter(([id]) => drawn.has(id)).map(([id, labels]) => edge(center, id, labels)),
      ...[...incoming].filter(([id]) => drawn.has(id)).map(([id, labels]) => edge(id, center, labels)),
    ],
  };
};

/** A cell holds the header of a card; the cards of a column stand close, and the columns far enough for a label. */
const LATTICE = { width: 256, height: 48, gutterX: 192, gutterY: 16 };

const HEADER_HEIGHT = 48;
const DESCRIPTION_HEIGHT = 48;
const PROPERTY_HEIGHT = 48;
const BODY_PADDING = 8;

/** The size of the card in the middle, which shows what its object holds. */
export const centerSize = ({
  description,
  properties = [],
}: Pick<ObjectNavigatorNode, 'description' | 'properties'>): Size => {
  const body = (description ? DESCRIPTION_HEIGHT : 0) + properties.length * PROPERTY_HEIGHT;
  return { width: LATTICE.width, height: HEADER_HEIGHT + (body > 0 ? body + BODY_PADDING : 0) };
};

/** The model as a scene held in memory: every card on its cell, and an arrow for each edge. */
export const layoutObjectGraph = (
  { center, cards, edges }: ObjectGraphModel,
  size: Size = { width: LATTICE.width, height: LATTICE.height },
): Scene.SceneDocument => {
  const graph: GraphModel = {
    nodes: cards.map(({ id }) => ({ id })),
    edges: edges.map((edge) => ({ ...edge, ends: { head: 'arrow' as const } })),
  };
  const options: GraphLayoutOptions = {
    id: 'objects',
    lattice: LATTICE,
    shape: ({ id }) => ({ kind: OBJECT_KIND, ...(id === center && { size }) }),
  };
  const pitch = { x: LATTICE.width + LATTICE.gutterX, y: LATTICE.height + LATTICE.gutterY };
  return graphDocument(
    graphLayout(
      graph,
      options,
      Object.fromEntries(cards.map(({ id, column, row }) => [id, { x: column * pitch.x, y: row * pitch.y }])),
    ),
  );
};
