//
// Copyright 2026 DXOS.org
//

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { DSL, type Scene, SemanticEngine } from '@dxos/diagram';
import { serviceName } from '@dxos/react-ui-trace';
import { type Shape } from '@dxos/scene';

/** A box in the drawing: a provider the resolver reaches, or a requirement no listed provider satisfies. */
export type ServiceNode =
  | { kind: 'service'; service: ServiceBroker.ServiceInfo }
  | { kind: 'external'; key: string; binding: ServiceBroker.Binding };

export type ServiceEdge = { from: string; to: string };

export type ServiceGraphSource = {
  /** The illustrator DSL for the graph. */
  source: string;
  /** DSL id → what the box stands for; the drawn object carries the same id. */
  nodes: Map<string, ServiceNode>;
  /** One per requirement, from the requirer to what satisfies it, by DSL id. */
  edges: ServiceEdge[];
  /** DSL id → host, one per frame. */
  hosts: Map<string, string>;
};

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** A host's frame as the illustrator drew it, centred in the same units as the box positions. */
export type ServiceFrame = {
  id: string;
  host: string;
  center: Point;
  size: Size;
  /** The frame's box, in the element's own units. */
  element: Shape.Box;
  /** The title's offset from the box's corner, and its look. */
  heading?: { id: string; x: number; y: number; w?: number; color?: Shape.Color; weight?: Shape.Weight };
};

export type ServiceGraphLayout = {
  objects: Scene.WorldObject[];
  /** Box centres by DSL id, centred on the origin where the canvas opens. */
  positions: Record<string, Point>;
  frames: ServiceFrame[];
};

const HOST_COLOR = { local: 'light-green', remote: 'light-blue' } as const;

/** A box holds one service card, so the engine lays out slots the card's size; the gutter leaves room for routing. */
export const BOX: Size = { width: 288, height: 152 };
export const PITCH: Size = { width: 352, height: 232 };

/** How far a frame is drawn inside the cells it spans, so neighbouring hosts' frames keep a gutter between them. */
const FRAME_INSET = 12;

/** The DSL ids `toDsl` writes: `h…` for a host's frame, `s…` for a provider, `x…` for an unsatisfied requirement. */
const FRAME_ID = /^h\d+$/;
const BOX_ID = /^[sx]\d+$/;

/**
 * Writes the services as illustrator DSL: one frame per host, one box per provider, and a `depends-on` edge from each
 * provider to whatever satisfies each requirement. A requirement no listed provider satisfies (one the host supplies
 * itself, or one nothing binds) becomes a box of its own outside the frames, so every requirement is drawn.
 * Only structure goes into the source, so a service being built or called does not move anything.
 */
export const toDsl = (hostId: string, services: readonly ServiceBroker.ServiceInfo[]): ServiceGraphSource => {
  const nodes = new Map<string, ServiceNode>();
  const serviceIds = new Map<ServiceBroker.ServiceInfo, string>();
  services.forEach((service, index) => {
    serviceIds.set(service, `s${index}`);
    nodes.set(`s${index}`, { kind: 'service', service });
  });

  const hosts = new Map<string, ServiceBroker.ServiceInfo[]>();
  for (const service of services) {
    hosts.set(service.host, [...(hosts.get(service.host) ?? []), service]);
  }
  // The viewer's host first, so its frame leads the drawing.
  const hostOrder = [...hosts.keys()].sort((a, b) => Number(a !== hostId) - Number(b !== hostId));

  const lines = [`diagram flow=down box=${BOX.width}x${BOX.height} grid=${PITCH.width}x${PITCH.height}`];
  const frameHosts = new Map<string, string>();
  hostOrder.forEach((host, index) => {
    frameHosts.set(`h${index}`, host);
    const color = host === hostId ? HOST_COLOR.local : HOST_COLOR.remote;
    lines.push(`group h${index} ${DSL.formatString(host)} color=${color} {`);
    for (const service of hosts.get(host) ?? []) {
      lines.push(
        `  node ${serviceIds.get(service)} ${DSL.formatString(serviceName(service.key))} ref=${DSL.formatString(service.id)}`,
      );
    }
    lines.push('}');
  });

  const externals = new Map<string, string>();
  const edges = new Map<string, ServiceEdge>();
  for (const service of services) {
    const from = serviceIds.get(service);
    for (const requirement of service.requires) {
      const provider = findProvider(services, service, requirement);
      let to = provider && serviceIds.get(provider);
      if (!to) {
        const externalKey = `${requirement.binding}:${requirement.key}`;
        to = externals.get(externalKey);
        if (!to) {
          to = `x${externals.size}`;
          externals.set(externalKey, to);
          nodes.set(to, { kind: 'external', key: requirement.key, binding: requirement.binding });
          const style = requirement.binding === 'missing' ? 'color=red stroke=dashed' : 'color=grey stroke=dotted';
          lines.push(`node ${to} ${DSL.formatString(serviceName(requirement.key))} ${style}`);
        }
      }
      if (from && to !== from) {
        edges.set(`${from}>${to}`, { from, to });
      }
    }
  }

  const edgeLines = [...edges.values()].map(({ from, to }) => `edge ${from} depends-on ${to}`);
  // An empty source draws nothing, which `layout` answers without the engine.
  return {
    source: nodes.size > 0 ? [...lines, ...edgeLines].join('\n') : '',
    nodes,
    edges: [...edges.values()],
    hosts: frameHosts,
  };
};

/** The listed provider a requirement binds to: one in the requirer's own host when bound locally, another's when remote. */
const findProvider = (
  services: readonly ServiceBroker.ServiceInfo[],
  requirer: ServiceBroker.ServiceInfo,
  requirement: ServiceBroker.Requirement,
): ServiceBroker.ServiceInfo | undefined => {
  switch (requirement.binding) {
    case 'local':
      return services.find((service) => service.key === requirement.key && service.host === requirer.host);
    case 'remote':
      return services.find((service) => service.key === requirement.key && service.host !== requirer.host);
    default:
      return undefined;
  }
};

/**
 * Lays the graph out with the illustrator's semantic engine, with one grid-search restart so it stays interactive.
 * Takes only the source, which alone decides the layout, so callers memoize on it.
 */
export const layout = (source: string): ServiceGraphLayout => {
  if (source.length === 0) {
    return { objects: [], positions: {}, frames: [] };
  }
  const reading = DSL.read(source);
  const solution = reading.diagram && SemanticEngine.solve(reading.diagram, { restarts: 1 });
  const { commands } = DSL.withLayout(reading, solution);
  const objects = commands.flatMap((command) => (command.op === 'upsert-object' ? [command.object] : []));

  const positions: Record<string, Point> = {};
  const frames: ServiceFrame[] = [];
  for (const object of objects) {
    const scale = object.scale ?? 1;
    const origin = object.origin ?? { x: 0, y: 0 };
    const centreOf = (box: { x: number; y: number; w: number; h: number }): Point => ({
      x: origin.x + (box.x + box.w / 2) * scale,
      y: origin.y + (box.y + box.h / 2) * scale,
    });
    const rect = object.elements.find((element): element is Shape.Box => element.kind === 'rect');
    if (FRAME_ID.test(object.id)) {
      const title = object.elements.find((element): element is Shape.Text => element.kind === 'text');
      if (rect) {
        const box = {
          ...rect,
          x: rect.x + FRAME_INSET,
          y: rect.y + FRAME_INSET,
          w: rect.w - 2 * FRAME_INSET,
          h: rect.h - 2 * FRAME_INSET,
        };
        frames.push({
          id: object.id,
          host: title?.text ?? object.id,
          center: centreOf(box),
          size: { width: box.w * scale, height: box.h * scale },
          element: box,
          ...(title && {
            heading: {
              id: title.id,
              x: (title.x - box.x) * scale,
              y: (title.y - box.y) * scale,
              ...(title.w !== undefined && { w: title.w * scale }),
              ...(title.color && { color: title.color }),
              ...(title.weight && { weight: title.weight }),
            },
          }),
        });
      }
    } else if (BOX_ID.test(object.id)) {
      const box = object.elements.find((element) => 'w' in element && 'h' in element);
      if (box && 'w' in box) {
        positions[object.id] = centreOf(box);
      }
    }
  }

  const offset = centreOffset(Object.values(positions));
  const shift = ({ x, y }: Point): Point => ({ x: x - offset.x, y: y - offset.y });
  return {
    objects,
    positions: Object.fromEntries(Object.entries(positions).map(([id, point]) => [id, shift(point)])),
    frames: frames.map((frame) => ({ ...frame, center: shift(frame.center) })),
  };
};

/** How far to move the points so their bounds straddle the origin, where the canvas opens. */
const centreOffset = (points: readonly Point[]): Point => {
  if (points.length === 0) {
    return { x: 0, y: 0 };
  }
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
};

export type DepthLayoutOptions = {
  /** The most cards a row holds; a wider layer wraps onto further rows of its band. */
  maxColumns?: number;
};

/**
 * A topological layout: each box's depth is the longest chain of requirements below it, so whatever nothing else
 * needs sits at the bottom and every requirer sits above what it requires. A layer wider than `maxColumns` wraps,
 * so a flat graph stays compact, and within a layer boxes follow the mean column of what they require.
 */
export const depthLayout = (
  ids: readonly string[],
  edges: readonly ServiceEdge[],
  { maxColumns = 8 }: DepthLayoutOptions = {},
): Record<string, Point> => {
  const requires = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const { from, to } of edges) {
    requires.get(from)?.push(to);
  }

  // Longest path to a box with no requirements; a cycle is cut where it is re-entered.
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const depthOf = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) {
      return known;
    }
    if (visiting.has(id)) {
      return 0;
    }
    visiting.add(id);
    const value = Math.max(-1, ...(requires.get(id) ?? []).map(depthOf)) + 1;
    visiting.delete(id);
    depth.set(id, value);
    return value;
  };
  ids.forEach(depthOf);

  const layers: string[][] = [];
  for (const id of ids) {
    (layers[depth.get(id) ?? 0] ??= []).push(id);
  }

  // Bottom up, so each layer can order itself by the columns of the layer it requires.
  const column = new Map<string, number>();
  const rows: { id: string; row: number; col: number }[] = [];
  let row = 0;
  for (const layer of layers) {
    if (!layer) {
      continue;
    }
    const mean = (id: string) => {
      const below = (requires.get(id) ?? []).flatMap((to) => {
        const col = column.get(to);
        return col === undefined ? [] : [col];
      });
      return below.length > 0 ? below.reduce((sum, col) => sum + col, 0) / below.length : Number.POSITIVE_INFINITY;
    };
    const ordered = [...layer].sort((a, b) => mean(a) - mean(b));
    const width = Math.min(maxColumns, ordered.length);
    const bandRows = Math.ceil(ordered.length / width);
    ordered.forEach((id, index) => {
      // Centre each row of the band under the widest, so short rows do not hug the left edge.
      const rowIndex = Math.floor(index / width);
      const inRow = Math.min(width, ordered.length - rowIndex * width);
      const col = (index % width) + (maxColumns - inRow) / 2;
      column.set(id, col);
      rows.push({ id, row: row + (bandRows - 1 - rowIndex), col });
    });
    row += bandRows;
  }

  // Rows were counted from the bottom; the canvas's y grows downward.
  const positions = Object.fromEntries(
    rows.map(({ id, row: fromBottom, col }) => [
      id,
      { x: col * PITCH.width, y: (row - 1 - fromBottom) * PITCH.height },
    ]),
  );
  const offset = centreOffset(Object.values(positions));
  return Object.fromEntries(
    Object.entries(positions).map(([id, { x, y }]) => [id, { x: x - offset.x, y: y - offset.y }]),
  );
};
