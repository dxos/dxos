//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import '@dxos/react-ui-graph/styles/graph.css';
import * as GraphModel from '@dxos/graph/GraphModel';
import * as SelectionModel from '@dxos/graph/SelectionModel';
import {
  type ForceOptions,
  Graph,
  GraphBundleProjector,
  GraphClusterProjector,
  GraphForceProjector,
  GraphHierarchicalProjector,
  GraphLatticeProjector,
  type GraphLayout,
  type GraphLayoutEdge,
  type GraphLayoutNode,
  GraphPlexusProjector,
  type GraphProjector,
  GraphRadialProjector,
  GraphRelationalProjector,
  GraphSwarmProjector,
  GraphTreeProjector,
  type LayoutVariant,
  SVG,
  type SVGContext,
  Tree as TidyTree,
  type TreeNode,
} from '@dxos/react-ui-graph';

import { STATUSES, useShowcase } from './ShowcaseProvider.tsx';

type GraphNode = { id: string; type: string; data: { label: string; hue: string; stage: string } };

/** The stages are not linked to each other, so a pull to the centre keeps their clusters in view. */
const GRAPH_FORCES: ForceOptions = {
  link: { distance: 16 },
  manyBody: { strength: -40, distanceMax: 120 },
  x: { strength: 0.12 },
  y: { strength: 0.12 },
};

/** Milliseconds a layout takes to move its nodes when the selection changes. */
const DURATION = 400;

const getStage = (node: GraphLayoutNode<GraphNode>) => node.data?.data.stage;

type ProjectorProps = {
  context: SVGContext;
  selection: SelectionModel.SelectionModel;
  /** The selected company, or the first one: the layouts about one node always have a node. */
  focus: string;
  layout?: GraphLayout<GraphNode>;
};

type GraphLayoutDef = {
  create: (props: ProjectorProps) => GraphProjector<GraphNode>;
  /** The layout is about the selected node, so it is laid out again when the selection changes. */
  focused?: boolean;
};

const createGraphView = ({ create, focused }: GraphLayoutDef) => {
  const GraphLayoutView = () => {
    const { companies, selected, onSelect } = useShowcase();
    const [context, setContext] = useState<SVGContext | null>(null);
    const [projector, setProjector] = useState<GraphProjector<GraphNode>>();
    const focus = focused ? (selected ?? companies[0].id) : undefined;
    useEffect(() => {
      if (context) {
        const selection = new SelectionModel.SelectionModel({ mode: 'single' });
        if (focus) {
          selection.add(focus);
        }
        setProjector((previous) => create({ context, selection, focus: focus ?? '', layout: previous?.layout }));
      }
    }, [context, focus]);

    const model = useMemo(() => {
      const nodes: GraphNode[] = [
        ...STATUSES.map(({ id, title, hue }) => ({ id, type: 'stage', data: { label: title, hue, stage: title } })),
        ...companies.flatMap(({ id, name, hue, statusTitle: stage, people }) => [
          { id, type: 'company', data: { label: name, hue, stage } },
          ...people.map((person) => ({
            id: person.id,
            type: 'person',
            data: { label: person.name, hue: 'neutral', stage },
          })),
        ]),
      ];
      const edges = companies.flatMap(({ id, status, people }) =>
        [status, ...people.map((person) => person.id)].map((target) => ({
          id: `${id}-${target}`,
          type: 'link',
          source: id,
          target,
        })),
      );
      return new GraphModel.GraphModel({ graph: { nodes, edges } });
    }, [companies]);

    const handleSelect = useCallback(
      (node: GraphLayoutNode<GraphNode>) => {
        if (node.data?.type === 'company') {
          onSelect(node.id);
        }
      },
      [onSelect],
    );

    return (
      <SVG.Root ref={setContext}>
        <SVG.Markers />
        <SVG.Zoom extent={[1 / 4, 4]}>
          <Graph
            model={model}
            projector={projector}
            labels={{ text: (node: GraphLayoutNode<GraphNode>) => node.data?.data.label ?? node.label }}
            attributes={{
              node: (node: GraphLayoutNode<GraphNode>) => ({
                data: { color: node.data?.data.hue },
                classes: { 'dx-selected': node.id === selected },
              }),
            }}
            onSelect={handleSelect}
          />
        </SVG.Zoom>
      </SVG.Root>
    );
  };
  return GraphLayoutView;
};

/** `Graph`: companies joined to their people and their stage. */
export const GraphView = createGraphView({
  create: ({ context, selection, layout }) =>
    new GraphForceProjector<GraphNode>(context, { forces: GRAPH_FORCES }, selection, layout),
});

/** `Graph` (radial): every node on one ring. */
export const GraphRadialView = createGraphView({
  create: ({ context, selection, layout }) =>
    new GraphRadialProjector<GraphNode>(context, { duration: DURATION }, selection, layout),
});

/** `Graph` (hierarchical): the selected company, then what it points at, then the rest. */
export const GraphHierarchicalView = createGraphView({
  focused: true,
  create: ({ context, selection, layout }) =>
    new GraphHierarchicalProjector<GraphNode>(context, { duration: DURATION }, selection, layout),
});

/** `Graph` (relational): the selected company between what points at it and what it points at. */
export const GraphRelationalView = createGraphView({
  focused: true,
  create: ({ context, selection, layout }) =>
    new GraphRelationalProjector<GraphNode>(context, { duration: DURATION }, selection, layout),
});

/** `Graph` (tree): the selected company as the root of a tidy tree. */
export const GraphTreeView = createGraphView({
  focused: true,
  create: ({ context, selection, focus, layout }) =>
    new GraphTreeProjector<GraphNode>(context, { duration: DURATION, focus }, selection, layout),
});

/** `Graph` (plexus): the selected company with its neighbours grouped by relation. */
export const GraphPlexusView = createGraphView({
  focused: true,
  create: ({ context, selection, focus, layout }) =>
    new GraphPlexusProjector<GraphNode>(
      context,
      {
        duration: DURATION,
        focus,
        relationOf: (edge: GraphLayoutEdge<GraphNode>, focusId: string) => {
          if (edge.source.id !== focusId) {
            return undefined;
          }
          return edge.target.data?.type === 'stage'
            ? { key: 'stage', label: 'Stage' }
            : { key: 'people', label: 'People' };
        },
      },
      selection,
      layout,
    ),
});

/** `Graph` (cluster): the nodes of each stage on an arc of one ring. */
export const GraphClusterView = createGraphView({
  create: ({ context, selection, layout }) =>
    new GraphClusterProjector<GraphNode>(
      context,
      { duration: DURATION, groupOf: getStage, rootLabel: 'Companies' },
      selection,
      layout,
    ),
});

/** `Graph` (bundle): the same ring, with the links bundled through the stages. */
export const GraphBundleView = createGraphView({
  create: ({ context, selection, layout }) =>
    new GraphBundleProjector<GraphNode>(context, { duration: DURATION, groupOf: getStage }, selection, layout),
});

/** `Graph` (lattice): a square grid of nodes, sorted by stage. */
export const GraphLatticeView = createGraphView({
  create: ({ context, selection, layout }) =>
    new GraphLatticeProjector<GraphNode>(
      context,
      { duration: DURATION, sortBy: (node: GraphLayoutNode<GraphNode>) => getStage(node) ?? '' },
      selection,
      layout,
    ),
});

/** `Graph` (swarm): nodes that flock. */
export const GraphSwarmView = createGraphView({
  create: ({ context, selection, layout }) => new GraphSwarmProjector<GraphNode>(context, {}, selection, layout),
});

const createTreeView = (variant: LayoutVariant) => {
  const TreeLayoutView = () => {
    const { companies, onSelect } = useShowcase();
    const data = useMemo<TreeNode>(
      () => ({
        id: 'root',
        label: 'Companies',
        children: STATUSES.map(({ id, title }) => ({
          id,
          label: title,
          children: companies
            .filter(({ status }) => status === id)
            .map(({ id, name, people }) => ({
              id,
              label: name,
              children: people.map(({ id, name }) => ({ id, label: name })),
            })),
        })),
      }),
      [companies],
    );
    const handleNodeClick = useCallback(
      ({ id }: TreeNode) => {
        if (companies.some((company) => company.id === id)) {
          onSelect(id);
        }
      },
      [companies, onSelect],
    );
    return (
      <TidyTree
        variant={variant}
        data={data}
        label={({ id, label }) => label ?? id}
        margin={120}
        onNodeClick={handleNodeClick}
      />
    );
  };
  return TreeLayoutView;
};

/** `Tree` (d3): stage, then company, then person. */
export const TidyTreeView = createTreeView('tidy');

/** `Tree` (d3, radial): the same tree around its root. */
export const RadialTreeView = createTreeView('radial');
