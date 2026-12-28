//
// Copyright 2026 DXOS.org
//

import {
  type GraphLayoutOptions,
  type GraphModel,
  type LatticeSpec,
  type NodeRegistry,
  graphDocument,
  graphLayout,
} from '@dxos/react-ui-canvas';
import { type Point, type Scene } from '@dxos/scene';

import { type SchemaEdge, type SchemaEntity, type SchemaField, type SchemaModel } from './schema-model.ts';

/** The node kind a type draws as, which `SchemaDiagram` registers with the canvas. */
export const ENTITY_KIND = 'schema-entity';

/** The most fields a box lists; the rest are counted in its last row. */
export const MAX_FIELDS = 10;

/** Past this many boxes a drawing that fits its view is too small to read fields in, so a box is its header alone. */
const MAX_DETAILED = 24;

/**
 * The most joined types arranged by the route of every edge: it keeps links straight, but its search grows with the
 * types times the edges, to 0.15 seconds for nine real types and seconds for thirty.
 */
export const MAX_ROUTED = 9;

export const HEADER_HEIGHT = 40;
export const ROW_HEIGHT = 20;

/** The canvas's grid pitch, by which it sets links in one gutter apart; so its labels do not touch. */
export const LANE = 20;

type Arranged = Required<Pick<GraphLayoutOptions, 'lattice' | 'force'>>;

/** A cell holds a header, the row of its count and `MAX_FIELDS` rows; types stand well apart, so few links cross at their labels. */
const DETAILED: Arranged = {
  lattice: { width: 256, height: 280, gutterX: 192, gutterY: 128 },
  force: { repulsion: 0.5 },
};

/** A cell holds a header alone, tall enough for three links to meet a side `LANE` apart. */
const COMPACT: Arranged = {
  lattice: { width: 192, height: 80, gutterX: 160, gutterY: 80 },
  force: { repulsion: 0.2 },
};

/** The fields a box lists, in their own order, and how many it leaves out; refs come before others when some must go. */
export const visibleFields = (fields: readonly SchemaField[]): { fields: SchemaField[]; hidden: number } => {
  if (fields.length <= MAX_FIELDS) {
    return { fields: [...fields], hidden: 0 };
  }
  const ranked = [...fields.filter(({ kind }) => kind === 'ref'), ...fields.filter(({ kind }) => kind !== 'ref')];
  const kept = new Set(ranked.slice(0, MAX_FIELDS - 1));
  return { fields: fields.filter((field) => kept.has(field)), hidden: fields.length - kept.size };
};

/** Whether the boxes list their fields. */
export const isDetailed = (entities: readonly SchemaEntity[]): boolean => entities.length <= MAX_DETAILED;

/**
 * One line for the edges that join the same types in the same way, naming each property, since lines side by side leave
 * no room for their labels. A nested ref is named by its outermost property, which is the field its box lists.
 */
export const bundleEdges = (edges: readonly SchemaEdge[]): SchemaEdge[] => {
  const bundles = new Map<string, { edge: SchemaEdge; names: Set<string> }>();
  for (const edge of edges) {
    const key = [edge.from, edge.to, edge.cardinality].join();
    const bundle = bundles.get(key) ?? { edge, names: new Set() };
    bundle.names.add(edge.label.split('.')[0]);
    bundles.set(key, bundle);
  }
  return [...bundles.values()].map(({ edge, names }) => ({ ...edge, label: [...names].join(', ') }));
};

/** Cells for the types with no edges: rows under the arranged ones, no wider than they are. */
const placeLoose = (
  loose: readonly string[],
  placed: readonly Point[],
  lattice: LatticeSpec,
): Record<string, Point> => {
  const pitch = { x: lattice.width + lattice.gutterX, y: lattice.height + lattice.gutterY };
  const columns = placed.map(({ x }) => x);
  const left = Math.min(...columns);
  const count = Math.round((Math.max(...columns) - left) / pitch.x) + 1;
  const top = Math.max(...placed.map(({ y }) => y)) + pitch.y;
  return Object.fromEntries(
    loose.map((id, index) => [
      id,
      { x: left + (index % count) * pitch.x, y: top + Math.floor(index / count) * pitch.y },
    ]),
  );
};

/**
 * The model as a scene held in memory: the canvas places each type on a cell of a lattice, arranged by its edges, and
 * routes the edges through the gutters between the cells. A type's ref to itself is a field of its box alone. `nodes`
 * has the box's node type, whose ports the edges are routed between.
 */
export const layoutSchema = ({ entities, edges }: SchemaModel, nodes: NodeRegistry): Scene.SceneDocument => {
  const graph: GraphModel = {
    nodes: entities.map(({ id, label }) => ({ id, label })),
    edges: bundleEdges(edges.filter(({ from, to }) => from !== to)).map(({ id, from, to, label, cardinality }) => ({
      id,
      from,
      to,
      label,
      // The canvas has a marker for "many" but none for "one", which is therefore a plain end.
      ends: {
        ...(cardinality !== 'one-to-many' && { tail: 'crowsfoot' as const }),
        ...(cardinality !== 'many-to-one' && { head: 'crowsfoot' as const }),
      },
    })),
  };
  const { lattice, force } = isDetailed(entities) ? DETAILED : COMPACT;
  const options: GraphLayoutOptions = {
    id: 'schema',
    lattice,
    arrange: 'force',
    force,
    shape: () => ({ kind: ENTITY_KIND }),
  };

  // The arrangement pushes types with no edges away on their own, so only the joined ones are arranged by it.
  const joined = new Set(graph.edges.flatMap(({ from, to }) => [from, to]));
  const loose = graph.nodes.filter(({ id }) => !joined.has(id)).map(({ id }) => id);
  const arranged = graphLayout(
    { ...graph, nodes: graph.nodes.filter(({ id }) => joined.has(id)) },
    joined.size > MAX_ROUTED ? options : { ...options, arrange: 'routed', nodes },
  );
  const centers = Object.fromEntries(
    Object.values(arranged.elements).flatMap(({ id, center }) => (center ? [[id, center]] : [])),
  );
  if (joined.size === 0) {
    return graphDocument(graphLayout(graph, options));
  }
  return graphDocument(
    loose.length === 0
      ? arranged
      : graphLayout(graph, options, { ...centers, ...placeLoose(loose, Object.values(centers), lattice) }),
  );
};
