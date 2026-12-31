//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ReactNode, useMemo } from 'react';

import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import {
  type ObjectNavigatorEdgeGroup,
  type ObjectNavigatorNode,
  type ObjectNavigatorSource,
  createMemorySource,
  nodePorts,
} from '../../model/index.ts';
import { createSampleGraph } from '../../testing/index.ts';
import { ListCard } from './ListCard.tsx';
import { NodeCard, type ObjectNavigatorCardMode, type ObjectNavigatorFieldMode } from './NodeCard.tsx';

const TYPES = ['Organization', 'Person', 'Project', 'Task', 'Document'];

/** The first group in either direction of any node that satisfies `match`. */
const findGroup = (
  source: ObjectNavigatorSource,
  nodes: readonly ObjectNavigatorNode[],
  match: (group: ObjectNavigatorEdgeGroup) => boolean,
): ObjectNavigatorEdgeGroup | undefined => {
  for (const node of nodes) {
    for (const direction of ['incoming', 'outgoing'] as const) {
      const group = source.getEdges(node.id, direction).find(match);
      if (group) {
        return group;
      }
    }
  }
};

const resolve = (source: ObjectNavigatorSource, group: ObjectNavigatorEdgeGroup) =>
  group.nodes.flatMap((id) => source.getNode(id) ?? []);

const Caption = ({ children }: { children: ReactNode }) => (
  <p className='pt-4 text-sm text-fg-subtle first:pt-0'>{children}</p>
);

type CardColumnProps = {
  title: string;
  mode: ObjectNavigatorCardMode;
  fieldMode?: ObjectNavigatorFieldMode;
  source: ObjectNavigatorSource;
  samples: readonly ObjectNavigatorNode[];
  uniformList?: ObjectNavigatorEdgeGroup;
  mixedList?: ObjectNavigatorEdgeGroup;
  person?: ObjectNavigatorNode;
};

/** Every kind of card in one mode; list cards have a single form, so both columns show them alike. */
const CardColumn = ({ title, mode, fieldMode, source, samples, uniformList, mixedList, person }: CardColumnProps) => {
  const card = (node: ObjectNavigatorNode, selected?: boolean) => (
    <NodeCard
      key={node.id}
      node={node}
      mode={mode}
      fieldMode={fieldMode}
      {...nodePorts(source, node.id)}
      selected={selected}
      onSelect={() => {}}
    />
  );

  return (
    <Layout.Flex column gap='sm' classNames='w-72 shrink-0' role='group' aria-label={title}>
      <Caption>{title}: one per type</Caption>
      {samples.map((node) => card(node))}

      <Caption>Selected</Caption>
      {person && card(person, true)}

      <Caption>List of one type (array reference)</Caption>
      {uniformList && <ListCard group={uniformList} nodes={resolve(source, uniformList)} onSelect={() => {}} />}

      <Caption>List of mixed types (relation)</Caption>
      {mixedList && <ListCard group={mixedList} nodes={resolve(source, mixedList)} onSelect={() => {}} />}

      <Caption>List with a selected row</Caption>
      {uniformList && (
        <ListCard
          group={uniformList}
          nodes={resolve(source, uniformList)}
          selected={uniformList.nodes.slice(0, 1)}
          onSelect={() => {}}
        />
      )}
    </Layout.Flex>
  );
};

/** Every kind of card the viewer draws, built from the sample graph, compact beside full, with all fields and with references only. */
const CardsStory = () => {
  const graph = useMemo(() => createSampleGraph(), []);
  const source = useMemo(() => createMemorySource(graph), [graph]);
  const samples = TYPES.flatMap((typename) => graph.nodes.find((node) => node.typename === typename) ?? []);
  const typenames = (group: ObjectNavigatorEdgeGroup) => new Set(resolve(source, group).map((node) => node.typename));
  const uniformList = findGroup(source, graph.nodes, (group) => group.many && group.kind === 'reference');
  const mixedList = findGroup(source, graph.nodes, (group) => group.many && typenames(group).size > 1);
  const person = samples.find((node) => node.typename === 'Person');
  const props = { source, samples, uniformList, mixedList, person };

  return (
    <ScrollArea.Root orientation='all' classNames='w-full'>
      <ScrollArea.Viewport>
        <Layout.Flex gap='xl' classNames='w-max mx-auto py-4 px-4'>
          <CardColumn title='Compact' mode='compact' {...props} />
          <CardColumn title='Full' mode='full' {...props} />
          <CardColumn title='Full, references only' mode='full' fieldMode='references' {...props} />
        </Layout.Flex>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

const meta = {
  title: 'ui/react-ui-explorer/Cards',
  render: CardsStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof CardsStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
