//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { type ComponentType } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { translations as inboxTranslations } from '@dxos/plugin-inbox/translations';
import { withClientProvider } from '@dxos/react-client/testing';
import { translations as boardTranslations } from '@dxos/react-ui-board/translations';
import { translations as calendarTranslations } from '@dxos/react-ui-calendar/translations';
import { translations as documentTranslations } from '@dxos/react-ui-document/translations';
import { translations as explorerTranslations } from '@dxos/react-ui-explorer/translations';
import { translations as geoTranslations } from '@dxos/react-ui-geo/translations';
import { translations as mosaicTranslations } from '@dxos/react-ui-mosaic/translations';
import { translations as rdfTranslations } from '@dxos/react-ui-rdf/translations';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import { translations as tableTranslations } from '@dxos/react-ui-table/translations';
import { translations as taskTranslations } from '@dxos/react-ui-task/translations';
import { translations as threadTranslations } from '@dxos/react-ui-thread/translations';
import { translations as traceTranslations } from '@dxos/react-ui-trace/translations';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import {
  CalendarMonthView,
  CalendarWeekView,
  ConversationView,
  DashboardView,
  DocumentTableView,
  DocumentView,
  FactListView,
  GanttView,
  GraphView,
  GridView,
  InboxView,
  KanbanView,
  ListboxView,
  MasonryView,
  ObjectNavigatorView,
  OrderedListView,
  PickerView,
  SearchListView,
  SelectListView,
  ShowcaseBrowser,
  ShowcaseCompare,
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
  TranscriptView,
  TreeView,
  VirtualStackView,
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
      ...geoTranslations,
      ...inboxTranslations,
      ...mosaicTranslations,
      ...rdfTranslations,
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

/** Two equal columns: pick a container for each, over the same live data and the same selection. */
export const Compare: Story = {
  args: { View: ShowcaseCompare },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const left = await canvas.findByTestId('compare-left', {}, { timeout: 30_000 });
    const right = canvas.getByTestId('compare-right');
    await expect(right.clientWidth).toBeCloseTo(left.clientWidth, -1);

    const choose = async (side: string, label: string) => {
      await userEvent.click(canvas.getByTestId(`compare-${side}.select`));
      await userEvent.click(await page.findByRole('option', { name: label }));
    };
    await choose('right', 'Kanban');
    await userEvent.click(await within(left).findByText('Riverbend Foods'));
    await waitFor(() => expect(right.querySelector('[aria-selected=true]')).toHaveTextContent('Riverbend Foods'));

    // The selection outlives the container it was made in.
    await choose('left', 'Inbox');
    await choose('right', 'Conversation');
    await waitFor(() => expect(right).toHaveTextContent('A little about Riverbend Foods'));
    await choose('left', 'Document');
    await waitFor(() => expect(left.querySelector('[data-selected]')).toHaveTextContent('Riverbend Foods'));
    await choose('right', 'Transcript');
    await waitFor(() => expect(right).toHaveTextContent('I have Riverbend Foods down as'));
    // A section selects its company, wherever in it the click lands.
    const clickSection = async (name: string) => {
      const heading = await within(left).findByText(name);
      const { x, y } = heading.getBoundingClientRect();
      // The editor finds the section from the pointer's position, which `userEvent` leaves at zero.
      await fireEvent.click(heading, { clientX: x + 4, clientY: y + 4 });
    };
    await clickSection('Northwind Labs');
    await waitFor(() => expect(right).toHaveTextContent('I have Northwind Labs down as'));
    await clickSection('Riverbend Foods');
    await choose('left', 'Tree');
    await waitFor(() =>
      expect(left.querySelector('[aria-current], [aria-selected=true]')).toHaveTextContent('Riverbend Foods'),
    );
  },
};

/** A narrow tree of the containers by kind, and the one picked in it, over the same live data and selection. */
export const Browse: Story = {
  args: { View: ShowcaseBrowser },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tree = await canvas.findByTestId('browser-tree', {}, { timeout: 30_000 });
    const container = canvas.getByTestId('browser-container');
    await expect(tree.clientWidth).toBeLessThan(container.clientWidth);

    // A pick in one group of facts replaces the pick in another.
    const facts = await within(container).findAllByRole('option');
    await userEvent.click(facts[0]);
    await userEvent.click(facts[facts.length - 1]);
    await waitFor(() => expect(container.querySelectorAll('[role=option][aria-selected=true]')).toHaveLength(1));

    await userEvent.click(within(tree).getByText('Kanban'));
    await waitFor(() => expect(tree.querySelector('[aria-current], [aria-selected=true]')).toHaveTextContent('Kanban'));
    await userEvent.click(await within(container).findByText('Riverbend Foods'));
    await userEvent.click(within(tree).getByText('Conversation'));
    await waitFor(() => expect(container).toHaveTextContent('A little about Riverbend Foods'));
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
export const LinearFactList: Story = story('Linear / FactList', FactListView, { decorators: column });
export const LinearStack: Story = story('Linear / Mosaic.Stack', StackView, { decorators: column });
export const LinearVirtualStack: Story = story('Linear / Mosaic.VirtualStack', VirtualStackView, {
  decorators: column,
});
export const MessagesInbox: Story = story('Messages / Inbox', InboxView, { decorators: column });
export const MessagesConversation: Story = story('Messages / Conversation', ConversationView, { decorators: column });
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
export const TracksNavigator: Story = story('Tracks / ObjectNavigator', ObjectNavigatorView);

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

export const DocumentDocument: Story = story('Document / Editor', DocumentView, { decorators: column });
export const DocumentTables: Story = story('Document / DocumentEditor', DocumentTableView, { decorators: column });
export const DocumentTranscript: Story = story('Document / Transcription', TranscriptView, { decorators: column });
