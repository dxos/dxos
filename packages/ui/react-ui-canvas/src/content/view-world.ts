//
// Copyright 2026 DXOS.org
//

import { type Scene as Diagram } from '@dxos/diagram';
import { type DiagramConnector, type Link, type Scene, endpointNode } from '@dxos/scene';

import { defaultNodeRegistry } from '../components/index.ts';
import { type NodeRegistry, type RenderList2D } from '../model/index.ts';
import {
  type LatticeSpec,
  diagramLinkElements,
  flattenPath,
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
  /** The DSL object and element a node was drawn as; a node with none is an object of its own. */
  dsl?: (id: string) => Scene.DslIdentity | undefined;
  /**
   * Draws only these elements: the nodes named, with everything inside them, and the links named or running between
   * two nodes drawn. Unset or empty, the whole view.
   */
  only?: readonly string[];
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

/**
 * A view as it draws on screen, as the diagram renderer's world objects: its links along the routes the canvas engine
 * gives them, since the renderer would route them on its own, and every node, including those no DSL drew.
 */
export const viewWorld = (
  view: RenderList2D,
  { registry = defaultNodeRegistry, lattice, grid, dsl, only }: ViewWorldOptions = {},
): Diagram.WorldObject[] => {
  const visible = visibleView(view);
  const picked = only && only.length > 0 ? pickedNodes(visible, new Set(only)) : undefined;
  const drawsNode = (id: string | undefined) => id !== undefined && (!picked || picked.has(id));
  const drawsLink = (link: Link) =>
    !picked ||
    only?.includes(link.id) ||
    (drawsNode(endpointNode(link.source)) && drawsNode(endpointNode(link.target)));
  const links = viewLinkGeometry(visible, registry, sortByZ(Object.values(visible.links)), lattice, grid)
    .filter(({ link }) => drawsLink(link))
    .map(({ link, path, diagram }) => ({
      id: linkKey(link.id),
      elements: diagramLinkElements(
        link,
        linkConnector(link),
        diagram ?? { points: flattenPath(path).flat(), laid: false },
      ),
    }));
  const nodes = Object.fromEntries(
    Object.values(visible.nodes)
      .filter(({ id }) => drawsNode(id))
      .map((node) => {
        const key = nodeKey(node.id);
        return [
          key,
          { kind: 'node' as const, scene: view.id, node, dsl: dsl?.(node.id) ?? { object: key, element: key } },
        ];
      }),
  );
  return [...links, ...SceneHandler.read(nodes).scene.objects];
};
