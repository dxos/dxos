//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import '@dxos/react-ui-graph/styles/graph.css';
import * as GraphModel from '@dxos/graph/GraphModel';
import * as SelectionModel from '@dxos/graph/SelectionModel';
import { Board, type Layout as BoardLayout } from '@dxos/react-ui-board';
import { Dashboard } from '@dxos/react-ui-dashboard';
import { Dnd } from '@dxos/react-ui-dnd';
import {
  type ForceOptions,
  Graph,
  GraphForceProjector,
  type GraphLayoutNode,
  SVG,
  type SVGContext,
  Tree as TidyTree,
  type TreeNode,
} from '@dxos/react-ui-graph';
import { Masonry } from '@dxos/react-ui-masonry';
import * as Card from '@dxos/react-ui/Card';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { CompanyCard } from './CompanyTile.tsx';
import { type Company, STATUSES, useShowcase } from './ShowcaseProvider.tsx';

const MasonryTile = ({ data }: { data: Company }) => <CompanyCard company={data} />;

/** `Masonry`: columns packed by the height of each card. */
export const MasonryView = () => {
  const { companies, itemProps } = useShowcase();
  return (
    <Masonry.Root Tile={MasonryTile}>
      <Masonry.Content>
        <Masonry.Viewport items={companies} getId={({ id }: Company) => id} itemProps={itemProps} />
      </Masonry.Content>
    </Masonry.Root>
  );
};

const BOARD_COLUMNS = 6;

/** `Board` (spatial): cards placed in cells; a drag moves a card to any cell. */
export const SpatialBoardView = () => {
  const { companies } = useShowcase();
  const [layout, setLayout] = useState<BoardLayout>(() => ({
    items: Object.fromEntries(
      companies.map(({ id }, index) => [id, { x: index % BOARD_COLUMNS, y: Math.floor(index / BOARD_COLUMNS) }]),
    ),
  }));
  return (
    <Dnd.Root>
      <Board.Root
        layout={layout}
        onChange={setLayout}
        bounds={{ columns: BOARD_COLUMNS, rows: Math.ceil(companies.length / BOARD_COLUMNS) }}
      >
        <Board.Container>
          <Board.Viewport>
            <Board.Backdrop borders />
            <Board.Content>
              {companies.map((company) => (
                <Board.Cell
                  key={company.id}
                  item={company}
                  layout={layout.items[company.id]}
                  title={<Card.Title truncate>{company.name}</Card.Title>}
                >
                  <Card.Body>
                    <Card.Description>{company.description}</Card.Description>
                  </Card.Body>
                </Board.Cell>
              ))}
            </Board.Content>
          </Board.Viewport>
        </Board.Container>
      </Board.Root>
    </Dnd.Root>
  );
};

type GraphNode = { id: string; type: string; data: { label: string; hue: string } };

/** The stages are not linked to each other, so a pull to the centre keeps their clusters in view. */
const GRAPH_FORCES: ForceOptions = {
  link: { distance: 16 },
  manyBody: { strength: -40, distanceMax: 120 },
  x: { strength: 0.12 },
  y: { strength: 0.12 },
};

/** `Graph`: companies joined to their people and their stage. */
export const GraphView = () => {
  const { companies } = useShowcase();
  const [context, setContext] = useState<SVGContext | null>(null);
  const selection = useMemo(() => new SelectionModel.SelectionModel(), []);
  const [projector, setProjector] = useState<GraphForceProjector<GraphNode>>();
  useEffect(() => {
    if (context) {
      setProjector(new GraphForceProjector<GraphNode>(context, { forces: GRAPH_FORCES }, selection));
    }
  }, [context, selection]);

  const model = useMemo(() => {
    const nodes: GraphNode[] = [
      ...STATUSES.map(({ id, title, hue }) => ({ id, type: 'stage', data: { label: title, hue } })),
      ...companies.flatMap(({ id, name, hue, people }) => [
        { id, type: 'company', data: { label: name, hue } },
        ...people.map((person) => ({ id: person.id, type: 'person', data: { label: person.name, hue: 'neutral' } })),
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

  return (
    <SVG.Root ref={setContext}>
      <SVG.Markers />
      <SVG.Zoom extent={[1 / 4, 4]}>
        <Graph
          model={model}
          projector={projector}
          labels={{ text: (node: GraphLayoutNode<GraphNode>) => node.data?.data.label }}
          attributes={{ node: (node: GraphLayoutNode<GraphNode>) => ({ data: { color: node.data?.data.hue } }) }}
        />
      </SVG.Zoom>
    </SVG.Root>
  );
};

/** `Tree` (d3): stage, then company, then person. */
export const TidyTreeView = () => {
  const { companies } = useShowcase();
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
  return <TidyTree data={data} label={({ id, label }) => label ?? id} margin={120} />;
};

/** `Dashboard`: the same companies counted rather than listed. */
export const DashboardView = () => {
  const { companies } = useShowcase();
  const activity = useMemo(
    () => companies.map(({ engagement, value }) => ({ date: engagement.start, value: Math.ceil(value / 10) })),
    [companies],
  );
  const endDate = useMemo(
    () => new Date(Math.max(...companies.map(({ engagement }) => engagement.end.getTime()))),
    [companies],
  );
  return (
    <Dashboard.Root>
      <ScrollArea.Root orientation='vertical'>
        <ScrollArea.Viewport>
          <Dashboard.Content>
            <Dashboard.Stats>
              {STATUSES.map(({ id, title }) => (
                <Dashboard.Stat key={id}>
                  <Dashboard.StatLabel>{title}</Dashboard.StatLabel>
                  <Dashboard.StatValue value={companies.filter(({ status }) => status === id).length} />
                </Dashboard.Stat>
              ))}
            </Dashboard.Stats>
            <Dashboard.Activity data={activity} weeks={26} endDate={endDate} />
          </Dashboard.Content>
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    </Dashboard.Root>
  );
};
