//
// Copyright 2026 DXOS.org
//

import { useEffect, useState } from 'react';

import { type SpaceGraphEdge, type SpaceGraphModel, type SpaceGraphNode } from '@dxos/schema';

/** Default traversal depth (hops) for the neighborhood graph. */
export const DEFAULT_NEIGHBORHOOD_DEPTH = 2;

/**
 * The part of `fullModel` within `depth` hops of `rootId`, kept up to date with it; the whole model where there is no
 * root. The full graph is already materialised, so narrowing it loads nothing more.
 */
export const useNeighborhoodModel = (
  fullModel: SpaceGraphModel | undefined,
  rootId: string | undefined,
  depth = DEFAULT_NEIGHBORHOOD_DEPTH,
): SpaceGraphModel | undefined => {
  const [model, setModel] = useState<SpaceGraphModel | undefined>(undefined);

  useEffect(() => {
    if (!fullModel || !rootId) {
      setModel(undefined);
      return;
    }

    const recompute = () => setModel(buildNeighborhood(fullModel, rootId, depth));
    recompute();
    return fullModel.subscribe(recompute);
  }, [fullModel, rootId, depth]);

  return rootId ? model : fullModel;
};

/**
 * Narrow the full graph to the BFS neighbourhood of `rootId` within `depth` hops (edges treated as
 * undirected so the neighbourhood reads as graph distance regardless of ref/relation direction).
 */
const buildNeighborhood = (fullModel: SpaceGraphModel, rootId: string, depth: number): SpaceGraphModel => {
  const { nodes, edges } = fullModel.graph;

  const adjacency = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    const list = adjacency.get(from) ?? [];
    list.push(to);
    adjacency.set(from, list);
  };
  for (const edge of edges) {
    link(edge.source, edge.target);
    link(edge.target, edge.source);
  }

  const included = new Set<string>([rootId]);
  let frontier = [rootId];
  for (let hop = 0; hop < depth && frontier.length; hop++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const neighbour of adjacency.get(id) ?? []) {
        if (!included.has(neighbour)) {
          included.add(neighbour);
          next.push(neighbour);
        }
      }
    }
    frontier = next;
  }

  const subNodes = nodes.filter((node: SpaceGraphNode) => included.has(node.id));
  const subEdges = edges.filter((edge: SpaceGraphEdge) => included.has(edge.source) && included.has(edge.target));
  return fullModel.copy({ nodes: subNodes, edges: subEdges });
};
