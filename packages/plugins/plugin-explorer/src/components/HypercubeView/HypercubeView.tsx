//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import { Hypercube, type HypercubeCardMode } from '@dxos/react-ui-hypercube';
import { type SpaceGraphModel } from '@dxos/schema';
import { type ThemedClassName } from '@dxos/ui-types';

import { createGraphSource } from './graph-source.ts';

export type HypercubeViewProps = ThemedClassName<{
  model: SpaceGraphModel;
  /** The object to center on; the most-linked object in the graph when unset. */
  focus?: string;
  cardMode?: HypercubeCardMode;
  /** Objects matching the current search; cards for the rest are greyed out. */
  highlight?: ReadonlySet<string>;
  onFocusChange?: (id: string) => void;
}>;

/** The id with the most edges, so an unfocused view opens somewhere with neighbors to show. */
const mostLinked = (edges: readonly { source: string; target: string }[]): string | undefined => {
  const counts = new Map<string, number>();
  for (const { source, target } of edges) {
    counts.set(source, (counts.get(source) ?? 0) + 1);
    counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  return [...counts.entries()].reduce<[string, number] | undefined>(
    (best, entry) => (!best || entry[1] > best[1] ? entry : best),
    undefined,
  )?.[0];
};

/** The explorer's graph as columns of linked cards: what points at the focus, the focus, and what it points at. */
export const HypercubeView = ({
  classNames,
  model,
  focus,
  cardMode = 'full',
  highlight,
  onFocusChange,
}: HypercubeViewProps) => {
  const [graph, setGraph] = useState(model.graph);
  useEffect(() => model.subscribe((_, graph) => setGraph(graph), true), [model]);
  const source = useMemo(() => createGraphSource(graph), [graph]);

  // Only edges the source keeps count, so a schema node never becomes the hub; an edgeless graph still opens on an object.
  const hub = useMemo(
    () =>
      mostLinked(graph.edges.filter((edge) => source.getNode(edge.source) && source.getNode(edge.target))) ??
      graph.nodes.find((node) => source.getNode(node.id))?.id,
    [graph, source],
  );
  const focusId = focus && source.getNode(focus) ? focus : hub;
  const focusIds = useMemo(() => (focusId ? [focusId] : []), [focusId]);

  return (
    <Hypercube.Root
      source={source}
      defaultFocus={focusIds}
      focus={focusIds}
      cardMode={cardMode}
      highlight={highlight}
      onFocusChange={([id]) => id && onFocusChange?.(id)}
    >
      <Hypercube.Viewport classNames={classNames} />
    </Hypercube.Root>
  );
};
