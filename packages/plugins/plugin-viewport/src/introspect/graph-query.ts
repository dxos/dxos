//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';

import * as ViewportService from '../types/ViewportService.ts';
import { collectActions } from './actions.ts';
import { summarizeSubject } from './subject.ts';
import { type Translate } from './translate.ts';

export const DEFAULT_DEPTH = 1;
export const MAX_DEPTH = 4;
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

/** The reads a graph query makes, so the walk can run over a live graph or a fixture. */
export type GraphReader = {
  readonly rootId: string;
  readonly getNode: (id: string) => Option.Option<AppGraphNode.Node>;
  readonly getChildren: (id: string) => readonly AppGraphNode.Node[];
  readonly getActions: (id: string) => readonly AppGraphNode.Node[];
  /** Runs the graph's connectors for a node, which populate its children lazily. */
  readonly expand: (id: string) => Effect.Effect<void>;
};

/** A reader over a live app graph. */
export const makeGraphReader = (graph: AppGraph.ExpandableGraph): GraphReader => ({
  rootId: AppGraph.getRoot(graph).id,
  getNode: (id) => AppGraph.getNode(graph, id),
  getChildren: (id) => AppGraph.getConnections(graph, id, AppGraphNode.child),
  getActions: (id) => AppGraph.getActions(graph, id),
  expand: (id) => AppGraph.expand(graph, id, AppGraphNode.child),
});

const clamp = (value: number | undefined, fallback: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.floor(value ?? fallback)));

/**
 * Walks the graph breadth first from `query.id` (the root by default), bounded by depth and node
 * count so a result stays small enough for a model to read.
 */
export const queryGraph = (
  reader: GraphReader,
  translate: Translate,
  query: ViewportService.GraphQuery,
): Effect.Effect<ViewportService.GraphQueryResult, ViewportService.NotFoundError> =>
  Effect.gen(function* () {
    const startId = query.id ?? reader.rootId;
    const depth = clamp(query.depth, DEFAULT_DEPTH, 0, MAX_DEPTH);
    const limit = clamp(query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
    const start = reader.getNode(startId);
    if (Option.isNone(start)) {
      return yield* Effect.fail(new ViewportService.NotFoundError({ context: { id: startId } }));
    }

    const nodes: ViewportService.GraphNode[] = [];
    const seen = new Set<string>([startId]);
    const queue: { node: AppGraphNode.Node; parent?: string; depth: number }[] = [{ node: start.value, depth: 0 }];
    let truncated = false;
    while (queue.length > 0) {
      const entry = queue.shift();
      if (!entry) {
        break;
      }
      if (nodes.length >= limit) {
        truncated = true;
        break;
      }

      const { node, parent } = entry;
      // Expanded even at the last level, so the child count reports what is there rather than what was loaded.
      yield* reader.expand(node.id);
      const children = reader.getChildren(node.id);
      nodes.push({
        id: node.id,
        type: node.type,
        label: translate(node.properties?.label),
        parent,
        depth: entry.depth,
        childCount: children.length,
        subject: summarizeSubject(node.data),
        actions: query.actions ? collectActions(reader.getActions, translate, node.id) : undefined,
      });

      if (entry.depth < depth) {
        for (const child of children) {
          if (!seen.has(child.id)) {
            seen.add(child.id);
            queue.push({ node: child, parent: node.id, depth: entry.depth + 1 });
          }
        }
      }
    }

    return { nodes, truncated };
  });
