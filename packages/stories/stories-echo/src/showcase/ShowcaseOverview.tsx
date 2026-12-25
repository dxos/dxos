//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { KanbanView } from './columns.tsx';
import { DocumentView } from './document.tsx';
import { OrderedListView } from './linear.tsx';
import { MasonryView, SpatialBoardView } from './spatial.tsx';
import { TableView } from './tracks.tsx';
import { TreeView } from './tree.tsx';

/** One container for each layout variant, in an order that puts the wide ones on wide cells. */
const PANELS = [
  { title: 'Linear', View: OrderedListView },
  { title: 'Columns', View: KanbanView, wide: true },
  { title: 'Tree', View: TreeView },
  { title: 'Tracks', View: TableView, wide: true },
  { title: 'Spatial', View: SpatialBoardView, wide: true },
  { title: 'Masonry', View: MasonryView, wide: true },
  { title: 'Document', View: DocumentView, wide: true },
];

/** Every layout variant over the same companies: reorder, restage or select in one and the others follow. */
export const ShowcaseOverview = () => (
  <Layout.Grid cols={4} gap='xs' classNames='dx-fill grid-rows-3 bg-deck-surface'>
    {PANELS.map(({ title, View, wide }) => (
      <Panel.Root key={title} classNames={['bg-base-surface', wide && 'col-span-2']} data-testid={`variant-${title}`}>
        <Panel.Header>
          <Toolbar.Root>
            <Toolbar.Text>{title}</Toolbar.Text>
          </Toolbar.Root>
        </Panel.Header>
        {/* One bounded cell: some containers take their height from the parent, and would otherwise grow past the panel. */}
        <Panel.Body classNames='grid grid-cols-1 grid-rows-1'>
          <View />
        </Panel.Body>
      </Panel.Root>
    ))}
  </Layout.Grid>
);
