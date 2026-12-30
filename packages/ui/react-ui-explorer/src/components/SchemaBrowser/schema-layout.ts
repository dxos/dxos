//
// Copyright 2026 DXOS.org
//

import {
  type GraphLayoutOptions,
  type GraphModel,
  type LatticeSpec,
  type NodeRegistry,
  type Slot,
  graphDocument,
  graphLayout,
} from '@dxos/react-ui-canvas';
import { type Point, type Scene } from '@dxos/scene';

import { type SchemaEdge, type SchemaEntity, type SchemaField, type SchemaModel } from './schema-model.ts';

/** The node kind a type draws as, which `SchemaBrowser` registers with the canvas. */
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
/** The last row of a box, which is a row and the space under it. */
export const FOOT_HEIGHT = 28;

/**
 * The canvas's grid pitch, by which it sets links in one gutter apart. No whole number of them is half a gutter of the
 * compact cells, so the outermost of many links stops short of the boxes either side.
 */
export const LANE = 12;

type Arranged = Required<Pick<GraphLayoutOptions, 'lattice' | 'force'>>;

/** A cell holds a header, the row of its count, its foot and `MAX_FIELDS` rows; types stand well apart, so few links cross at their labels. */
const DETAILED: Arranged = {
  lattice: { width: 256, height: 288, gutterX: 192, gutterY: 128 },
  force: { repulsion: 0.5 },
};

/** A cell holds a header and the rows of its count and typename. */
const COMPACT: Arranged = {
  lattice: { width: 192, height: 88, gutterX: 160, gutterY: 80 },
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

/** Whether the boxes list their fields where the viewer has not chosen: a few types have the room for it. */
export const isDetailed = (entities: readonly SchemaEntity[]): boolean => entities.length <= MAX_DETAILED;

/**
 * One line for the edges that join the same types in the same way, naming each property, since lines side by side leave
 * no room for their labels. A nested ref is named by its outermost property, which is the field its box lists.
 */
export const bundleEdges = (edges: readonly SchemaEdge[]): SchemaEdge[] => {
  const bundles = new Map<string, { edge: SchemaEdge; names: Set<string> }>();
  for (const edge of edges) {
    const key = [edge.from, edge.to, edge.cardinality, edge.directed].join();
    const bundle = bundles.get(key) ?? { edge, names: new Set() };
    bundle.names.add(edge.label.split('.')[0]);
    bundles.set(key, bundle);
  }
  return [...bundles.values()].map(({ edge, names }) => ({ ...edge, label: [...names].join(', ') }));
};

/** How many times the search for straight links tries every type. */
const SEARCH_PASSES = 12;

/** Weights of an arrangement's cost: a bent link outweighs any length, and a step of a link a cell of the frame. */
const BENT_COST = 20;
const CROSSING_COST = 20;
const LENGTH_COST = 2;
const AREA_COST = 1;

type Edges = readonly Pick<GraphModel['edges'][number], 'from' | 'to'>[];

const keyOf = ({ column, row }: Slot) => `${column},${row}`;

const frameOf = (slots: ReadonlyMap<string, Slot>) => {
  const columns = [...slots.values()].map(({ column }) => column);
  const rows = [...slots.values()].map(({ row }) => row);
  const origin = { column: Math.min(...columns), row: Math.min(...rows) };
  return { origin, width: Math.max(...columns) - origin.column + 1, height: Math.max(...rows) - origin.row + 1 };
};

/**
 * What an arrangement of joined types costs to read, from the cells alone: a link is straight when its types share a
 * row or a column with no type between them. Routing every link, as the canvas does, is too slow to search with.
 */
export const slotCost = (slots: ReadonlyMap<string, Slot>, edges: Edges): number => {
  const taken = new Set([...slots.values()].map(keyOf));
  const { width, height } = frameOf(slots);
  const runs: { across: boolean; at: number; from: number; to: number }[] = [];
  let cost = width * height * AREA_COST;
  for (const { from, to } of edges) {
    const source = slots.get(from);
    const target = slots.get(to);
    if (!source || !target) {
      continue;
    }
    const across = Math.abs(source.column - target.column);
    const down = Math.abs(source.row - target.row);
    const between = Array.from({ length: Math.max(across, down) - 1 }, (_, index) => ({
      column: source.column + Math.sign(target.column - source.column) * (index + 1),
      row: source.row + Math.sign(target.row - source.row) * (index + 1),
    }));
    const straight = (across === 0 || down === 0) && between.every((slot) => !taken.has(keyOf(slot)));
    cost += (across + down) * LENGTH_COST + (straight ? 0 : BENT_COST);
    if (straight) {
      runs.push(
        down === 0
          ? {
              across: true,
              at: source.row,
              from: Math.min(source.column, target.column),
              to: Math.max(source.column, target.column),
            }
          : {
              across: false,
              at: source.column,
              from: Math.min(source.row, target.row),
              to: Math.max(source.row, target.row),
            },
      );
    }
  }
  const crossings = runs
    .filter(({ across }) => across)
    .reduce(
      (sum, level) =>
        sum +
        runs.filter(
          (upright) =>
            !upright.across &&
            level.from < upright.at &&
            upright.at < level.to &&
            upright.from < level.at &&
            level.at < upright.to,
        ).length,
      0,
    );
  return cost + crossings * CROSSING_COST;
};

/**
 * `seed` with each type in turn moved to the cell, or swapped with the type, in or beside the group's frame that
 * lowers `slotCost` most, until a pass moves none.
 */
const tightenSlots = (seed: ReadonlyMap<string, Slot>, edges: Edges): Map<string, Slot> => {
  let current = new Map(seed);
  let best = slotCost(current, edges);
  const ids = [...current.keys()].sort();
  for (let pass = 0; pass < SEARCH_PASSES; pass++) {
    const before = best;
    for (const id of ids) {
      const from = current.get(id);
      if (!from) {
        continue;
      }
      const occupant = new Map([...current].map(([other, slot]) => [keyOf(slot), other]));
      let choice: Map<string, Slot> | undefined;
      for (const slot of cellsAround(current)) {
        const other = occupant.get(keyOf(slot));
        if (other === id) {
          continue;
        }
        const candidate = new Map(current).set(id, slot);
        if (other) {
          candidate.set(other, from);
        }
        const cost = slotCost(candidate, edges);
        if (cost < best) {
          best = cost;
          choice = candidate;
        }
      }
      current = choice ?? current;
    }
    if (best === before) {
      break;
    }
  }
  return current;
};

/** The cells in or beside the frame of `slots`, row by row. */
const cellsAround = (slots: ReadonlyMap<string, Slot>): Slot[] => {
  const { origin, width, height } = frameOf(slots);
  return Array.from({ length: (width + 2) * (height + 2) }, (_, index) => ({
    column: origin.column - 1 + (index % (width + 2)),
    row: origin.row - 1 + Math.floor(index / (width + 2)),
  }));
};

/**
 * A first arrangement of a group: `first`, then each time the type with the most placed neighbours, on the
 * free cell that costs least; so a type lands beside the ones it is joined to.
 */
const growSlots = ({ nodes, edges }: GraphModel, first: string): Map<string, Slot> => {
  const neighbours = (id: string) => edges.flatMap(({ from, to }) => (from === id ? [to] : to === id ? [from] : []));
  const slots = new Map<string, Slot>();
  const rest = new Set(nodes.map(({ id }) => id).sort());
  while (rest.size > 0) {
    const rank = (id: string) => {
      const joined = neighbours(id);
      return joined.filter((other) => slots.has(other)).length * edges.length + joined.length;
    };
    const [next] = slots.size === 0 ? [first] : [...rest].sort((left, right) => rank(right) - rank(left));
    rest.delete(next);
    if (slots.size === 0) {
      slots.set(next, { column: 0, row: 0 });
      continue;
    }
    const taken = new Set([...slots.values()].map(keyOf));
    const placed = edges.filter(({ from, to }) => (slots.has(from) || from === next) && (slots.has(to) || to === next));
    const [cell] = cellsAround(slots)
      .filter((slot) => !taken.has(keyOf(slot)))
      .map((slot) => ({ slot, cost: slotCost(new Map(slots).set(next, slot), placed) }))
      .sort((left, right) => left.cost - right.cost);
    slots.set(next, cell.slot);
  }
  return slots;
};

/** The most types of a group that the search starts from, which bounds its time for a large group. */
const MAX_STARTS = 12;

/** The largest group that is searched from every one of `MAX_STARTS` starts. */
const FULL_SEARCH = 16;

/** The largest group whose arrangement is tightened, which is the slow part of a start. */
const MAX_TIGHTENED = 32;

/**
 * The arrangement of a group that costs least, of those grown from each of its most joined types: the search from one
 * start stops where no single move helps, which another start often gets past.
 */
const bestSlots = (group: GraphModel): Map<string, Slot> => {
  const degree = (id: string) => group.edges.filter(({ from, to }) => from === id || to === id).length;
  const size = group.nodes.length;
  // One start costs about the cube of the group's size, so a larger group gets fewer, and the largest no tightening.
  const count = Math.max(1, Math.min(MAX_STARTS, Math.floor(MAX_STARTS * (FULL_SEARCH / size) ** 3)));
  const starts = group.nodes
    .map(({ id }) => id)
    .sort((left, right) => degree(right) - degree(left) || left.localeCompare(right))
    .slice(0, count);
  const [best] = starts
    .map((first) => {
      const grown = growSlots(group, first);
      return closeGaps(size > MAX_TIGHTENED ? grown : tightenSlots(grown, group.edges));
    })
    .map((slots) => ({ slots, cost: slotCost(slots, group.edges) }))
    .sort((left, right) => left.cost - right.cost);
  return best.slots;
};

/** `slots` turned on its side when it is taller than wide, as a view is wide; a straight link stays straight. */
const widen = (slots: Map<string, Slot>): Map<string, Slot> => {
  const { width, height } = frameOf(slots);
  return height > width
    ? new Map([...slots].map(([id, { column, row }]) => [id, { column: row, row: column }]))
    : slots;
};

/** `slots` with no row or column empty, which shortens links and bends none. */
const closeGaps = (slots: ReadonlyMap<string, Slot>): Map<string, Slot> => {
  const dense = (values: number[]) =>
    new Map([...new Set(values)].sort((left, right) => left - right).map((value, index) => [value, index]));
  const columns = dense([...slots.values()].map(({ column }) => column));
  const rows = dense([...slots.values()].map(({ row }) => row));
  return new Map(
    [...slots].map(([id, { column, row }]) => [id, { column: columns.get(column) ?? 0, row: rows.get(row) ?? 0 }]),
  );
};

/** The groups of types that edges join, largest first, each with its edges; a type with no edge is in none. */
const componentsOf = (graph: GraphModel): GraphModel[] => {
  const group = new Map<string, string>();
  const find = (id: string): string => {
    const parent = group.get(id) ?? id;
    return parent === id ? id : find(parent);
  };
  for (const { from, to } of graph.edges) {
    group.set(find(from), find(to));
  }
  const joined = new Set(graph.edges.flatMap(({ from, to }) => [from, to]));
  return [...new Set([...joined].map(find))]
    .map((root) => ({
      nodes: graph.nodes.filter(({ id }) => joined.has(id) && find(id) === root),
      edges: graph.edges.filter(({ from }) => find(from) === root),
    }))
    .sort((left, right) => right.nodes.length - left.nodes.length || left.nodes[0].id.localeCompare(right.nodes[0].id));
};

/** The width of a drawing over its height that a wide view shows largest. */
const ASPECT = 1.6;

const frameCells = ({ column, row, width, height }: Slot & { width: number; height: number }): Slot[] =>
  Array.from({ length: width * height }, (_, index) => ({
    column: column + (index % width),
    row: row + Math.floor(index / width),
  }));

/**
 * Every group's cells in one drawing: each group, largest first, at the first free place row by row, no wider than gives the drawing
 * the shape of a view.
 */
const packGroups = (groups: readonly ReadonlyMap<string, Slot>[], pitch: Point): Map<string, Slot> => {
  const frames = groups.map((slots) => ({ slots, ...frameOf(slots) }));
  const cells = frames.reduce((sum, { width, height }) => sum + width * height, 0);
  const limit = Math.max(
    ...frames.map(({ width }) => width),
    Math.ceil(Math.sqrt((cells * ASPECT * pitch.y) / pitch.x)),
  );
  const packed = new Map<string, Slot>();
  const taken = new Set<string>();
  for (const { slots, origin, width } of frames) {
    const cells = [...slots.values()].map(({ column, row }) => ({
      column: column - origin.column,
      row: row - origin.row,
    }));
    // The first place, row by row, where the group's frame is free: a small group goes beside or under a large one.
    for (let index = 0; ; index++) {
      const at = { column: index % limit, row: Math.floor(index / limit) };
      const fits =
        at.column + width <= limit &&
        frameCells({ ...at, width, height: frameOf(slots).height }).every((slot) => !taken.has(keyOf(slot)));
      if (fits) {
        frameCells({ ...at, width, height: frameOf(slots).height }).forEach((slot) => taken.add(keyOf(slot)));
        [...slots.keys()].forEach((id, cell) =>
          packed.set(id, { column: at.column + cells[cell].column, row: at.row + cells[cell].row }),
        );
        break;
      }
    }
  }
  return packed;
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
 * Cells for the types round one: it in the middle, those it points at in the column to its right and those that point
 * at it in the column to its left, and what is joined to it through one of those a column further out on that side.
 */
export const starSlots = (edges: Edges, center: string): Map<string, Slot> => {
  const columns = new Map([[center, 0]]);
  let reached = [center];
  while (reached.length > 0) {
    const next: string[] = [];
    for (const id of reached) {
      const column = columns.get(id) ?? 0;
      for (const { from, to } of edges) {
        const other = from === id ? to : to === id ? from : undefined;
        if (other === undefined || columns.has(other)) {
          continue;
        }
        // Past the first column a type keeps to the side of the one that reached it.
        columns.set(other, column === 0 ? (from === id ? 1 : -1) : column + Math.sign(column));
        next.push(other);
      }
    }
    reached = next;
  }
  const counts = new Map<number, number>();
  columns.forEach((column) => counts.set(column, (counts.get(column) ?? 0) + 1));
  const taken = new Map<number, number>();
  return new Map(
    [...columns].map(([id, column]) => {
      const index = taken.get(column) ?? 0;
      taken.set(column, index + 1);
      return [id, { column, row: index - Math.floor(((counts.get(column) ?? 1) - 1) / 2) }];
    }),
  );
};

/**
 * The cells of `starSlots` in one column, which is as wide as one box: what points at the middle above it, and
 * what it points at below.
 */
export const stackSlots = (edges: Edges, center: string): Map<string, Slot> => {
  const ordered = [...starSlots(edges, center)].toSorted(
    ([, left], [, right]) => left.column - right.column || left.row - right.row,
  );
  const middle = ordered.findIndex(([id]) => id === center);
  return new Map(ordered.map(([id], index) => [id, { column: 0, row: index - middle }]));
};

/** The type the others of a drawing stand round, and whether they do so in one column. */
export type SchemaCenter = { id: string; stacked?: boolean };

/** The ends of the line an edge draws. */
const endsOf = ({ cardinality, directed }: SchemaEdge): NonNullable<GraphModel['edges'][number]['ends']> =>
  directed !== undefined
    ? { ...(directed && { head: 'arrow' as const }) }
    : {
        // The canvas has a marker for "many" but none for "one", which is therefore a plain end.
        ...(cardinality !== 'one-to-many' && { tail: 'crowsfoot' as const }),
        ...(cardinality !== 'many-to-one' && { head: 'crowsfoot' as const }),
      };

/**
 * The model as a scene held in memory: the canvas places each type on a cell of a lattice, arranged by its edges, and
 * routes the edges through the gutters between the cells. A type's ref to itself is a field of its box alone. `nodes`
 * has the box's node type, whose ports the edges are routed between. With `center` the types stand round that one.
 */
export const layoutSchema = (
  { entities, edges }: SchemaModel,
  nodes: NodeRegistry,
  detailed = isDetailed(entities),
  center?: SchemaCenter,
): Scene.SceneDocument => {
  const graph: GraphModel = {
    nodes: entities.map(({ id, label }) => ({ id, label })),
    edges: bundleEdges(edges.filter(({ from, to }) => from !== to)).map((edge) => ({
      id: edge.id,
      from: edge.from,
      to: edge.to,
      label: edge.label,
      ends: endsOf(edge),
    })),
  };
  const { lattice, force } = detailed ? DETAILED : COMPACT;
  const options: GraphLayoutOptions = {
    id: 'schema',
    lattice,
    arrange: 'force',
    force,
    shape: () => ({ kind: ENTITY_KIND }),
  };

  if (graph.edges.length === 0) {
    return graphDocument(graphLayout(graph, options));
  }

  const pitch = { x: lattice.width + lattice.gutterX, y: lattice.height + lattice.gutterY };
  if (center !== undefined && entities.some(({ id }) => id === center.id)) {
    const slots = (center.stacked ? stackSlots : starSlots)(graph.edges, center.id);
    return graphDocument(
      graphLayout(
        graph,
        options,
        Object.fromEntries([...slots].map(([id, { column, row }]) => [id, { x: column * pitch.x, y: row * pitch.y }])),
      ),
    );
  }

  // Each group of joined types is arranged alone, since one arrangement of them all spreads the groups over the canvas.
  const groups = componentsOf(graph).map((group) => {
    if (group.nodes.length > MAX_ROUTED) {
      return widen(bestSlots(group));
    }
    const arranged = graphLayout(group, { ...options, arrange: 'routed', nodes });
    const routed = new Map(
      Object.values(arranged.elements).flatMap(({ id, center }): [string, Slot][] =>
        center ? [[id, { column: Math.round(center.x / pitch.x), row: Math.round(center.y / pitch.y) }]] : [],
      ),
    );
    return widen(closeGaps(tightenSlots(routed, group.edges)));
  });
  const centers = Object.fromEntries(
    [...packGroups(groups, pitch)].map(([id, { column, row }]) => [id, { x: column * pitch.x, y: row * pitch.y }]),
  );
  const loose = graph.nodes.filter(({ id }) => !centers[id]).map(({ id }) => id);
  return graphDocument(
    graphLayout(graph, options, {
      ...centers,
      ...(loose.length > 0 && placeLoose(loose, Object.values(centers), lattice)),
    }),
  );
};
