//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ComponentType } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { withClientProvider } from '@dxos/react-client/testing';
import { translations as boardTranslations } from '@dxos/react-ui-board/translations';
import { translations as calendarTranslations } from '@dxos/react-ui-calendar/translations';
import { translations as documentTranslations } from '@dxos/react-ui-document/translations';
import { translations as explorerTranslations } from '@dxos/react-ui-explorer/translations';
import { translations as mosaicTranslations } from '@dxos/react-ui-mosaic/translations';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import { translations as tableTranslations } from '@dxos/react-ui-table/translations';
import { translations as taskTranslations } from '@dxos/react-ui-task/translations';
import { translations as threadTranslations } from '@dxos/react-ui-thread/translations';
import { translations as traceTranslations } from '@dxos/react-ui-trace/translations';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import {
  CalendarMonthView,
  CalendarWeekView,
  DashboardView,
  DocumentView,
  GanttView,
  GraphView,
  GridView,
  HypercubeView,
  KanbanView,
  ListboxView,
  MasonryView,
  OrderedListView,
  PickerView,
  SearchListView,
  SelectListView,
  ShowcaseOverview,
  ShowcaseProvider,
  SpatialBoardView,
  StackView,
  StatusListView,
  TableView,
  TaskListView,
  ThreadView,
  TidyTreeView,
  TimelineView,
  TreeView,
  VirtualStackView,
  WindowView,
  containerSurfaces,
  seedShowcase,
  showcaseTypes,
} from '../showcase/index.ts';

type StoryArgs = {
  View: ComponentType;
};

const DefaultStory = ({ View }: StoryArgs) => (
  <ShowcaseProvider>
    <View />
  </ShowcaseProvider>
);

/**
 * Every data container over one fixture: 24 companies and their people, in one ECHO space. The stories are grouped by
 * how the container lays its items out.
 */
const meta = {
  title: 'stories/stories-echo/Containers',
  render: DefaultStory,
  decorators: [
    // One cell with no minimum size, so a container that fills its parent gets the page and scrolls inside it.
    withLayout({ layout: 'fullscreen', classNames: 'grid grid-cols-1 grid-rows-1 bg-base-surface' }),
    withClientProvider({
      types: showcaseTypes,
      createIdentity: true,
      createSpace: true,
      onCreateSpace: ({ space }) => seedShowcase(space.db),
    }),
    withRegistry,
    withTheme(),
  ],
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [
      ...boardTranslations,
      ...calendarTranslations,
      ...documentTranslations,
      ...explorerTranslations,
      ...mosaicTranslations,
      ...searchTranslations,
      ...tableTranslations,
      ...taskTranslations,
      ...threadTranslations,
      ...traceTranslations,
    ],
  },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** `column` narrows the containers that a full-width page would only stretch. */
const column = [withLayout({ layout: 'column' })];

const story = (name: string, View: ComponentType, options?: Pick<Story, 'decorators'>): Story => ({
  name,
  args: { View },
  ...options,
});

/** Containers of every kind as surfaces in cells of a grid layout, over the same live data. */
export const Overview: Story = {
  args: { View: ShowcaseOverview },
  decorators: [withPluginManager({ capabilities: containerSurfaces })],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tree = within(await canvas.findByTestId('cell-tree', {}, { timeout: 30_000 }));
    const columns = canvas.getByTestId('cell-kanban');
    await userEvent.click(await tree.findByText('Riverbend Foods'));
    await waitFor(() => expect(columns.querySelector('[aria-selected=true]')).toHaveTextContent('Riverbend Foods'));

    const list = within(canvas.getByTestId('cell-list')).getByRole('listbox');
    list.focus();
    await userEvent.keyboard('{Home}{ArrowRight}{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => expect(tree.getAllByRole('treeitem')[0]).toHaveTextContent('Riverbend Foods'));

    // A card's title, description and rows start at one edge.
    const [title, description, content] = ['title', 'description', 'row-content'].map(
      (part) => columns.querySelector(`[data-scope=card][data-part=${part}]`)?.getBoundingClientRect().left ?? 0,
    );
    await expect(description).toBeCloseTo(title, 0);
    await expect(content).toBeCloseTo(title, 0);

    // A container taller than its panel is clipped by it, so it cannot scroll; a pixel allows for rounding.
    for (const body of canvasElement.querySelectorAll('[data-testid^=cell-] > [data-scope=panel] > [data-part=body]')) {
      await expect(body.scrollHeight).toBeLessThanOrEqual(body.clientHeight + 1);
    }
  },
};

//
// Linear: one axis, one item per row.
//

export const LinearListbox: Story = story('Linear / Listbox (react-ui)', ListboxView, { decorators: column });
export const LinearSelectList: Story = story('Linear / Listbox (react-ui-list)', SelectListView, {
  decorators: column,
});
export const LinearOrderedList: Story = story('Linear / OrderedList', OrderedListView, { decorators: column });
export const LinearPicker: Story = story('Linear / Picker', PickerView, { decorators: column });
export const LinearSearchList: Story = story('Linear / SearchList', SearchListView, { decorators: column });
export const LinearStatusList: Story = story('Linear / StatusList', StatusListView, { decorators: column });
export const LinearStack: Story = story('Linear / Mosaic.Stack', StackView, { decorators: column });
export const LinearVirtualStack: Story = story('Linear / Mosaic.VirtualStack', VirtualStackView, {
  decorators: column,
});
export const LinearWindow: Story = story('Linear / Window', WindowView, { decorators: column });
export const LinearThread: Story = story('Linear / Thread', ThreadView, { decorators: column });

//
// Tree: one axis, with nesting.
//

export const TreeTree: Story = story('Tree / Tree', TreeView, { decorators: column });
export const TreeTaskList: Story = story('Tree / TaskList', TaskListView, { decorators: column });

//
// Columns: a list in each column.
//

export const ColumnsKanban: Story = story('Columns / Board (kanban)', KanbanView);

//
// Tracks: items placed against shared rows, columns or a time axis.
//

export const TracksTable: Story = story('Tracks / DynamicTable', TableView);
export const TracksGrid: Story = story('Tracks / Grid', GridView);
export const TracksCalendarMonth: Story = story('Tracks / Calendar.Grid', CalendarMonthView, { decorators: column });
export const TracksCalendarWeek: Story = story('Tracks / Calendar.Week', CalendarWeekView);
export const TracksGantt: Story = story('Tracks / Gantt', GanttView);
export const TracksTimeline: Story = story('Tracks / Timeline', TimelineView);
export const TracksHypercube: Story = story('Tracks / Hypercube', HypercubeView);

//
// Masonry: columns packed by height.
//

export const MasonryMasonry: Story = story('Masonry / Masonry', MasonryView);

//
// Spatial: items at positions.
//

export const SpatialBoard: Story = story('Spatial / Board', SpatialBoardView);
export const SpatialGraph: Story = story('Spatial / Graph', GraphView);
export const SpatialTidyTree: Story = story('Spatial / Tree (d3)', TidyTreeView);
export const SpatialDashboard: Story = story('Spatial / Dashboard', DashboardView);

//
// Document: items as content of a text.
//

export const DocumentDocument: Story = story('Document / DocumentEditor', DocumentView, { decorators: column });
