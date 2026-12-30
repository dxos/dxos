//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import { type SpaceGraphModel } from '@dxos/schema';
import { type ThemedClassName } from '@dxos/ui-types';

import { createGraphSource } from './graph-source.ts';
import { type ObjectNavigatorCardMode } from './NodeCard.tsx';
import * as ObjectNavigator from './ObjectNavigator.tsx';

export type ObjectNavigatorViewProps = ThemedClassName<{
  model: SpaceGraphModel;
  /** The object to center on; the most-linked object in the graph when unset. */
  focus?: string;
  cardMode?: ObjectNavigatorCardMode;
  /** The way the columns run; down where a pane is too narrow for them side by side. */
  flow?: ObjectNavigator.Flow;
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
export const ObjectNavigatorView = ({
  classNames,
  model,
  focus,
  cardMode = 'full',
  flow,
  highlight,
  onFocusChange,
}: ObjectNavigatorViewProps) => {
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
    <ObjectNavigator.Root
      source={source}
      defaultFocus={focusIds}
      focus={focusIds}
      cardMode={cardMode}
      flow={flow}
      highlight={highlight}
      onFocusChange={([id]) => id && onFocusChange?.(id)}
    >
      <ObjectNavigator.Viewport classNames={classNames} />
    </ObjectNavigator.Root>
  );
};
