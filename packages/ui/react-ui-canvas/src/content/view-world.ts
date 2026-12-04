//
// Copyright 2026 DXOS.org
//

import { type Scene as Diagram } from '@dxos/diagram';
import {
  type DiagramConnector,
  type Endpoint,
  type Link,
  type Node,
  type Scene,
  endpointNode,
  isDiagramNode,
  isHullNode,
  isInstanceNode,
} from '@dxos/scene';

import { defaultNodeRegistry } from '../components/index.ts';
import { type NodeRegistry, type RenderList2D } from '../model/index.ts';
import {
  type LatticeSpec,
  diagramLinkElements,
  drawnParts,
  flattenPath,
  nodeBounds,
  nodeParts,
  nodeTitle,
  sortByZ,
  viewLinkGeometry,
  visibleView,
} from '../utils/index.ts';
import { linkKey, nodeKey } from './content.ts';
import { SceneHandler } from './handler.ts';

/**
 * How the canvas ends a plain link, in the markers the diagram renderer has at each end: an arrow where it has no match.
 * The renderer draws a diamond only from a relation, so a diamond at the source becomes aggregation or composition.
 */
export const linkConnector = ({ connector, tail, head: marker }: Link): DiagramConnector => {
  if (connector) {
    return connector;
  }

  const head =
    marker === undefined
      ? 'none'
      : marker === 'crowsfoot' || marker === 'triangle' || marker === 'arrow'
        ? marker
        : 'arrow';
  switch (tail) {
    case 'diamond':
      return { relation: 'aggregation', head };
    case 'diamond-filled':
      return { relation: 'composition', head };
    case 'crowsfoot':
    case 'triangle':
      return { head, tail: 'arrow' };
    default:
      return { head, tail: tail ?? 'none' };
  }
};

export type ViewWorldOptions = {
  registry?: NodeRegistry;
  lattice?: LatticeSpec;
  grid?: number;
  /** The layouts a group's instances place, by id: each instance is drawn as its parts. */
  lists?: Readonly<Record<string, RenderList2D>>;
  /** The DSL object and element a node was drawn as; a node with none is an object of its own. */
  dsl?: (id: string) => Scene.DslIdentity | undefined;
  /**
   * Draws only these elements: the nodes named, with everything inside them, and the links named or running between
   * two nodes drawn. Unset or empty, the whole view.
   */
  only?: readonly string[];
};

/** Instances deeper than this are drawn as their frame, so a composite that places itself cannot recurse forever. */
const MAX_INSTANCE_DEPTH = 8;

/**
 * The view with each group instance's parts placed in it, in scene coordinates, under the instance's id: the parts
 * name the instance as their parent, so picking the instance picks them. The instances stay, for the links that end on
 * them and the selection that walks up through them, and are returned so they are not drawn themselves. Each part link
 * is returned with its instance, so a link that ends on no node is still drawn with the instance it belongs to.
 */
const expandInstances = (
  view: RenderList2D,
  lists: Readonly<Record<string, RenderList2D>>,
  registry: NodeRegistry,
): { view: RenderList2D; expanded: ReadonlySet<string>; owners: ReadonlyMap<string, string> } => {
  const expanded = new Set<string>();
  const owners = new Map<string, string>();
  let current = view;
  for (let depth = 0; depth < MAX_INSTANCE_DEPTH; depth++) {
    const nodes: Record<string, Node> = { ...current.nodes };
    const links: Record<string, Link> = { ...current.links };
    let found = false;
    for (const instance of Object.values(current.nodes)) {
      const composite = isInstanceNode(instance) ? lists[instance.composite] : undefined;
      if (expanded.has(instance.id) || !isInstanceNode(instance) || !composite) {
        continue;
      }
      found = true;
      expanded.add(instance.id);
      const parts = drawnParts(instance, composite, (part) => nodeParts(registry, part));
      const rename = (id: string) => `${instance.id}/${id}`;
      const renameEnd = (end: Endpoint): Endpoint => ('node' in end ? { ...end, node: rename(end.node) } : end);
      for (const part of Object.values(parts.nodes)) {
        const parent =
          typeof part.parent === 'string' && part.parent in parts.nodes ? rename(part.parent) : instance.id;
        nodes[rename(part.id)] = { ...part, id: rename(part.id), parent };
      }
      for (const link of Object.values(parts.links)) {
        owners.set(rename(link.id), instance.id);
        links[rename(link.id)] = {
          ...link,
          id: rename(link.id),
          source: renameEnd(link.source),
          target: renameEnd(link.target),
        };
      }
    }
    if (!found) {
      break;
    }
    current = { ...current, nodes, links };
  }
  return { view: current, expanded, owners };
};

/** The view's nodes drawn under `only`: each one named, or inside one named (a hull's or a group's parts). */
const pickedNodes = (view: RenderList2D, only: ReadonlySet<string>): Set<string> => {
  const inside = (id: string, seen = new Set<string>()): boolean => {
    if (only.has(id)) {
      return true;
    }
    const parent = view.nodes[id]?.parent;
    return typeof parent === 'string' && !seen.has(parent) && inside(parent, seen.add(id));
  };
  return new Set(Object.keys(view.nodes).filter((id) => inside(id)));
};

/** A hull's label sits in its top-left corner, as the canvas draws it, rather than in the middle of the outline. */
const LABEL_INSET = 4;

type WorldElement = Diagram.WorldObject['elements'][number];

/**
 * A node the canvas draws by an outline of its own (a cloud, a polygon, a polyline, a hull) as that outline: the
 * diagram renderer would otherwise draw the box round it. Undefined for a node drawn as its box.
 */
const outlineObject = (registry: NodeRegistry, node: Node, key: string): Diagram.WorldObject | undefined => {
  const def = registry[node.kind];
  const outline = isDiagramNode(node) ? '' : (def?.silhouette?.(node, 0, 0) ?? '');
  const subpaths = flattenPath(outline).filter((points) => points.length > 1);
  if (subpaths.length === 0) {
    return undefined;
  }

  const { x, y, width, height } = nodeBounds(node);
  const closed = def?.filled?.(node) ?? true;
  const text = nodeTitle(registry, node);
  const label: WorldElement[] = !text
    ? []
    : isHullNode(node)
      ? [{ kind: 'text', id: `${key}-label`, x: LABEL_INSET, y: LABEL_INSET, w: width, text, weight: 's' }]
      : [{ kind: 'rect', id: `${key}-label`, x: 0, y: 0, w: width, h: height, text, stroke: 'none' }];
  return {
    id: key,
    origin: { x, y },
    elements: [
      ...subpaths.map((points, index): WorldElement => ({
        kind: 'line',
        id: `${key}-outline-${index}`,
        points,
        ...(closed ? { closed: true } : {}),
        guide: true,
      })),
      ...label,
    ],
  };
};

/**
 * A view as it draws on screen, as the diagram renderer's world objects: its links along the routes the canvas engine
 * gives them, since the renderer would route them on its own, its groups as their parts, its outlined shapes as their
 * outlines, and every node, including those no DSL drew.
 */
export const viewWorld = (
  source: RenderList2D,
  { registry = defaultNodeRegistry, lattice, grid, lists, dsl, only }: ViewWorldOptions = {},
): Diagram.WorldObject[] => {
  const { view, expanded, owners } = lists
    ? expandInstances(visibleView(source), lists, registry)
    : { view: visibleView(source), expanded: new Set<string>(), owners: new Map<string, string>() };
  const picked = only && only.length > 0 ? pickedNodes(view, new Set(only)) : undefined;
  const drawsNode = (id: string | undefined) => id !== undefined && (!picked || picked.has(id));
  const drawsLink = (link: Link) =>
    !picked ||
    only?.includes(link.id) ||
    drawsNode(owners.get(link.id)) ||
    (drawsNode(endpointNode(link.source)) && drawsNode(endpointNode(link.target)));
  const links = viewLinkGeometry(view, registry, sortByZ(Object.values(view.links)), lattice, grid)
    .filter(({ link }) => drawsLink(link))
    .map(({ link, path, diagram }) => ({
      id: linkKey(link.id),
      elements: diagramLinkElements(
        link,
        linkConnector(link),
        diagram ?? { points: flattenPath(path).flat(), laid: false },
      ),
    }));
  const drawn = sortByZ(Object.values(view.nodes)).filter(({ id }) => drawsNode(id) && !expanded.has(id));
  const outlines = new Map(
    drawn.flatMap((node) => {
      const object = outlineObject(registry, node, nodeKey(node.id));
      return object ? [[node.id, object] as const] : [];
    }),
  );
  const nodes = Object.fromEntries(
    drawn
      .filter(({ id }) => !outlines.has(id))
      .map((node) => {
        const key = nodeKey(node.id);
        return [
          key,
          { kind: 'node' as const, scene: view.id, node, dsl: dsl?.(node.id) ?? { object: key, element: key } },
        ];
      }),
  );
  return [...links, ...outlines.values(), ...SceneHandler.read(nodes).scene.objects];
};
