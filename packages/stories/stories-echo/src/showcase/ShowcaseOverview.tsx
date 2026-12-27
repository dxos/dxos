//
// Copyright 2026 DXOS.org
//

import React, { type ComponentType } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Role from '@dxos/app-framework/Role';
import * as Surface from '@dxos/app-framework/Surface';
import { type Grid, type GridCell, GridView } from '@dxos/react-ui-grid-layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { KanbanView } from './columns.tsx';
import { GraphView } from './graphs.tsx';
import { OrderedListView } from './linear.tsx';
import { DashboardView, MasonryView } from './spatial.tsx';
import { ThreadView } from './stacks.tsx';
import { CalendarWeekView, GanttView, TableView } from './tracks.tsx';
import { TreeView } from './tree.tsx';

/** A surface that shows the showcase's companies in the named container. */
const ContainerRole = Role.make<{ container: string }>('org.dxos.story.role.container');

const CONTAINERS: Record<string, ComponentType> = {
  calendar: CalendarWeekView,
  dashboard: DashboardView,
  gantt: GanttView,
  graph: GraphView,
  kanban: KanbanView,
  list: OrderedListView,
  masonry: MasonryView,
  table: TableView,
  thread: ThreadView,
  tree: TreeView,
};

/** One surface for each container, as a plugin would contribute them. */
export const containerSurfaces = Object.entries(CONTAINERS).map(([id, View]) =>
  Capability.contribute(
    Capabilities.ReactSurface,
    Surface.create({
      id,
      filter: Surface.makeFilter(ContainerRole, ({ container }) => container === id),
      component: () => <View />,
    }),
  ),
);

const cell = (id: string, name: string, col: number, row: number, colSpan: number, rowSpan: number): GridCell => ({
  id,
  name,
  col,
  row,
  colSpan,
  rowSpan,
});

const tracks = (count: number): Grid['cols'] => Array.from({ length: count }, () => ({ unit: 'fr', value: 1 }));

/** The page as data: each cell names the container that a surface resolves. */
const LAYOUT: Grid = {
  cols: tracks(12),
  rows: tracks(9),
  cells: [
    cell('kanban', 'Kanban', 0, 0, 5, 4),
    cell('dashboard', 'Dashboard', 5, 0, 3, 3),
    cell('tree', 'Tree', 8, 0, 2, 5),
    cell('list', 'Ordered list', 10, 0, 2, 5),
    cell('graph', 'Graph', 5, 3, 3, 3),
    cell('table', 'Table', 0, 4, 3, 3),
    cell('thread', 'Thread', 3, 4, 2, 5),
    cell('calendar', 'Calendar', 8, 5, 4, 4),
    cell('masonry', 'Masonry', 5, 6, 3, 3),
    cell('gantt', 'Gantt', 0, 7, 3, 2),
  ],
};

/** Containers of every kind as surfaces in one grid: reorder, restage or select in one and the others follow. */
export const ShowcaseOverview = () => (
  <GridView.Root grid={LAYOUT} classNames='dx-fill gap-1 bg-deck-surface'>
    {LAYOUT.cells.map((cell) => (
      <GridView.Cell key={cell.id} placement={cell} data-testid={`cell-${cell.id}`}>
        <Panel.Root classNames='grow bg-base-surface'>
          <Panel.Header>
            <Toolbar.Root>
              <Toolbar.Text>{cell.name}</Toolbar.Text>
            </Toolbar.Root>
          </Panel.Header>
          {/* One bounded cell: some containers take their height from the parent, and would otherwise grow past the panel. */}
          <Panel.Body classNames='grid grid-cols-1 grid-rows-1'>
            <Surface.Surface type={ContainerRole} data={{ container: cell.id }} limit={1} />
          </Panel.Body>
        </Panel.Root>
      </GridView.Cell>
    ))}
  </GridView.Root>
);
