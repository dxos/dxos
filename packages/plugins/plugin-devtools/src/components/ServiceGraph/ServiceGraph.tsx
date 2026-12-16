//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import type * as ServiceBroker from '@dxos/compute/ServiceBroker';
import {
  type Arrangement,
  type CreateProps,
  type GraphLayoutOptions,
  type GraphModel,
  type GraphShape,
  type NodeViewProps,
  createNodeRegistry,
  defaultNodePrototypes,
  defaultNodeTypes,
} from '@dxos/react-ui-canvas';
import { Graph2DView } from '@dxos/react-ui-canvas-editor';
import { ServiceCard, serviceName } from '@dxos/react-ui-trace';
import * as Tag from '@dxos/react-ui/Tag';
import { type Layer, type Node, type Point, nodeBase } from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { BOX, PITCH, type ServiceFrame, type ServiceNode, depthLayout, layout, toDsl } from './layout.ts';

const SERVICE_NODE_KIND = 'service';

/** A box that shows one service, or one requirement no listed service satisfies; the node id is its DSL id. */
const ServiceNodeSchema = Schema.Struct({ kind: Schema.Literal(SERVICE_NODE_KIND), ...nodeBase });

const createServiceNode = (props: CreateProps): Node => ({ kind: SERVICE_NODE_KIND, ...props });

/** Host frames sit on a layer of their own under the cards and arrows, as the illustrator draws them. */
const BACKDROP_LAYER: Layer = { id: 'backdrop', name: 'Hosts', z: 'a0' };
const GRAPH_LAYER: Layer = { id: 'graph', name: 'Services', z: 'a1' };

/**
 * How the cards are placed: `semantic` takes the illustrator engine's grid layout, framed by host; `depth` is the
 * compact topological layout of `depthLayout`; the rest are the canvas's own arrangements. Only `semantic` frames hosts.
 */
export type ServiceArrangement = 'semantic' | 'depth' | Extract<Arrangement, 'crossings' | 'rank' | 'force'>;

export const SERVICE_ARRANGEMENTS: readonly ServiceArrangement[] = ['semantic', 'depth', 'crossings', 'rank', 'force'];

/** The canvas arranges these itself; the others come with positions. */
const isCanvasArrangement = (
  arrangement: ServiceArrangement,
): arrangement is Extract<Arrangement, ServiceArrangement> => arrangement !== 'semantic' && arrangement !== 'depth';

const BINDING_HUE = { local: 'emerald', host: 'neutral', remote: 'sky', missing: 'error' } as const;

/** Node views get no host props, so what each box stands for reaches them through context. */
const ServiceNodeContext = createContext<{ hostId: string; lookup: (id: string) => ServiceNode | undefined }>({
  hostId: '',
  lookup: () => undefined,
});

/** A provider as its card, without the requirement rows the canvas draws as arrows; an unsatisfied requirement as a tag. */
const ServiceNodeView = ({ node, selected }: NodeViewProps) => {
  const { hostId, lookup } = useContext(ServiceNodeContext);
  const target = lookup(node.id);
  if (target?.kind === 'service') {
    const { service } = target;
    return (
      <div
        className={mx('dx-cover overflow-hidden rounded-md', selected && 'ring-2 ring-accent-text')}
        data-testid='service-graph.node'
      >
        {/* Fills the node's box, so the arrows the canvas attaches to the box's edges meet the card's border. */}
        <ServiceCard
          classNames='h-full'
          service={service}
          location={service.host === hostId ? 'local' : 'remote'}
          requirements={false}
        />
      </div>
    );
  }

  if (target?.kind === 'external') {
    return (
      <div
        className={mx(
          'dx-cover flex flex-col items-center justify-center gap-1 rounded-md border-2 px-3',
          target.binding === 'missing' ? 'border-dashed border-error-text' : 'border-dotted border-separator',
          selected && 'ring-2 ring-accent-text',
        )}
        data-testid='service-graph.external'
      >
        <span className='truncate font-mono'>{serviceName(target.key)}</span>
        <Tag.Tag hue={BINDING_HUE[target.binding]}>{target.binding}</Tag.Tag>
      </div>
    );
  }

  return null;
};

const REGISTRY = createNodeRegistry(
  {
    ...defaultNodeTypes,
    [SERVICE_NODE_KIND]: {
      name: 'Service',
      icon: 'ph--plugs-connected--regular',
      schema: ServiceNodeSchema,
      component: ServiceNodeView,
      create: createServiceNode,
      defaultSize: { width: 3, height: 2 },
      resizable: false,
      palette: false,
      portsPerSide: 1,
      bare: true,
    },
  },
  defaultNodePrototypes,
);

/** A host's frame as the canvas's own diagram shape: the illustrator's tinted box and title, locked in place. */
const frameShape = (frame: ServiceFrame): GraphShape => ({
  kind: 'diagram',
  size: frame.size,
  label: frame.host,
  layer: BACKDROP_LAYER.id,
  locked: true,
  fields: { element: frame.element, ...(frame.heading && { heading: frame.heading }) },
});

const EMPTY_LAYOUT = layout('');

/** Cards and pitch match the illustrator layout's, so its positions land on slots the same size. */
const LAYOUT: GraphLayoutOptions = {
  size: BOX,
  pitch: PITCH,
  layers: [BACKDROP_LAYER, GRAPH_LAYER],
  link: { path: 'curve', ends: { head: 'arrow' }, layer: GRAPH_LAYER.id },
};

export type ServiceGraphProps = {
  /** The viewer's own host: its frame is drawn first and tinted as local. */
  hostId: string;
  services: readonly ServiceBroker.ServiceInfo[];
  arrangement?: ServiceArrangement;
  /** The selected box's DSL id. */
  selected?: string;
  onSelect?: (id: string | undefined, node: ServiceNode | undefined) => void;
};

/**
 * The services and their dependencies on a canvas: one frame per host, one service card per provider, and a dashed
 * arrow per requirement. The illustrator's semantic engine places the cards; they can then be dragged.
 */
export const ServiceGraph = ({ hostId, services, arrangement = 'semantic', selected, onSelect }: ServiceGraphProps) => {
  const { source, nodes, edges } = useMemo(() => toDsl(hostId, services), [hostId, services]);
  // Everything structural is keyed on the source alone, which a service being built or called leaves as it is: its card
  // re-renders from `nodes` with no relayout and no new graph.
  const ids = useMemo(() => [...nodes.keys()], [source]);
  const structuralEdges = useMemo(() => edges, [source]);
  const laidOut = useMemo(
    () =>
      arrangement === 'semantic'
        ? layout(source)
        : arrangement === 'depth'
          ? { ...EMPTY_LAYOUT, positions: depthLayout(ids, structuralEdges) }
          : EMPTY_LAYOUT,
    [arrangement, source, ids, structuralEdges],
  );
  // Drags are kept per arrangement, so switching back finds the cards where they were left.
  const [moved, setMoved] = useState<Partial<Record<ServiceArrangement, Record<string, Point>>>>({});
  const handlePositionsChange = useCallback(
    (next: Record<string, Point>) => setMoved((current) => ({ ...current, [arrangement]: next })),
    [arrangement],
  );

  const positions = useMemo(
    () => ({
      ...laidOut.positions,
      ...Object.fromEntries(laidOut.frames.map((frame) => [frame.id, frame.center])),
      ...moved[arrangement],
    }),
    [laidOut, moved, arrangement],
  );

  const graph = useMemo<GraphModel>(
    () => ({
      // Frames first, so they paint under the cards.
      nodes: [...laidOut.frames.map(({ id, host }) => ({ id, label: host })), ...ids.map((id) => ({ id, label: id }))],
      edges: structuralEdges.map(({ from, to }) => ({
        id: `${from}>${to}`,
        from,
        to,
        overrides: { stroke: 'dashed' as const },
      })),
    }),
    [laidOut, ids, structuralEdges],
  );

  const layoutOptions = useMemo<GraphLayoutOptions>(() => {
    const frames = new Map(laidOut.frames.map((frame) => [frame.id, frame]));
    return {
      ...LAYOUT,
      ...(isCanvasArrangement(arrangement) && { arrange: arrangement }),
      shape: (node) => {
        const frame = frames.get(node.id);
        return frame ? frameShape(frame) : { kind: SERVICE_NODE_KIND, layer: GRAPH_LAYER.id };
      },
    };
  }, [laidOut, arrangement]);

  const context = useMemo(() => ({ hostId, lookup: (id: string) => nodes.get(id) }), [hostId, nodes]);
  const selection = useMemo(() => (selected ? [selected] : []), [selected]);
  const handleSelectionChange = useCallback(
    (ids: readonly string[]) => {
      const id = ids.find((id) => nodes.has(id));
      onSelect?.(id, id ? nodes.get(id) : undefined);
    },
    [nodes, onSelect],
  );

  return (
    <div className='dx-cover' data-testid='service-graph'>
      <ServiceNodeContext.Provider value={context}>
        <Graph2DView
          graph={graph}
          layout={layoutOptions}
          nodes={REGISTRY}
          positions={positions}
          onPositionsChange={handlePositionsChange}
          selection={selection}
          onSelectionChange={handleSelectionChange}
          refitKey={`${arrangement}:${source}`}
        />
      </ServiceNodeContext.Provider>
    </div>
  );
};
