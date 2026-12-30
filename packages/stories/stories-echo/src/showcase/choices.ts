//
// Copyright 2026 DXOS.org
//

import { type ComponentType, useState } from 'react';

import { KanbanView } from './columns.tsx';
import { DocumentTableView, DocumentView } from './document.tsx';
import { FactListView } from './facts.tsx';
import { FlatGlobeView, GlobeView, MapView } from './geo.tsx';
import {
  GraphBundleView,
  GraphClusterView,
  GraphHierarchicalView,
  GraphLatticeView,
  GraphPlexusView,
  GraphRadialView,
  GraphRelationalView,
  GraphSwarmView,
  GraphTreeView,
  GraphView,
  RadialTreeView,
  TidyTreeView,
} from './graphs.tsx';
import { ListboxView, OrderedListView, PickerView, SearchListView, SelectListView, StatusListView } from './linear.tsx';
import { ConversationView, InboxView } from './mail.tsx';
import { ObjectNavigatorView } from './object-navigator.tsx';
import { DashboardView, MasonryView, SpatialBoardView } from './spatial.tsx';
import { StackView, ThreadView, VirtualStackView } from './stacks.tsx';
import { CalendarMonthView, CalendarWeekView, GanttView, GridView, TableView, TimelineView } from './tracks.tsx';
import { TranscriptView } from './transcript.tsx';
import { TaskListView, TreeView } from './tree.tsx';

export type Choice = { value: string; label: string; View: ComponentType };

const choice = (value: string, label: string, View: ComponentType): Choice => ({ value, label, View });

/** Every container, by the kind of thing it is. */
export const GROUPS: { label: string; items: Choice[] }[] = [
  {
    label: 'List',
    items: [
      choice('listbox', 'Listbox (react-ui)', ListboxView),
      choice('select-list', 'Listbox (react-ui-list)', SelectListView),
      choice('ordered-list', 'Ordered list', OrderedListView),
      choice('picker', 'Picker', PickerView),
      choice('search-list', 'Search list', SearchListView),
      choice('status-list', 'Status list', StatusListView),
      choice('fact-list', 'Fact list', FactListView),
    ],
  },
  {
    label: 'Stack',
    items: [
      choice('stack', 'Stack', StackView),
      choice('virtual-stack', 'Virtual stack', VirtualStackView),
      choice('masonry', 'Masonry', MasonryView),
    ],
  },
  {
    label: 'Messages',
    items: [
      choice('inbox', 'Inbox', InboxView),
      choice('conversation', 'Conversation', ConversationView),
      choice('thread', 'Thread', ThreadView),
    ],
  },
  {
    label: 'Document',
    items: [
      choice('document', 'Document', DocumentView),
      choice('document-tables', 'Document (tables)', DocumentTableView),
      choice('transcript', 'Transcript', TranscriptView),
    ],
  },
  {
    label: 'Tree',
    items: [
      choice('tree', 'Tree', TreeView),
      choice('task-list', 'Task list', TaskListView),
      choice('tidy-tree', 'Tidy tree', TidyTreeView),
      choice('radial-tree', 'Radial tree', RadialTreeView),
    ],
  },
  {
    label: 'Graph',
    items: [
      choice('graph-force', 'Graph (force)', GraphView),
      choice('graph-radial', 'Graph (radial)', GraphRadialView),
      choice('graph-hierarchical', 'Graph (hierarchical)', GraphHierarchicalView),
      choice('graph-relational', 'Graph (relational)', GraphRelationalView),
      choice('graph-tree', 'Graph (tree)', GraphTreeView),
      choice('graph-plexus', 'Graph (plexus)', GraphPlexusView),
      choice('graph-cluster', 'Graph (cluster)', GraphClusterView),
      choice('graph-bundle', 'Graph (bundle)', GraphBundleView),
      choice('graph-lattice', 'Graph (lattice)', GraphLatticeView),
      choice('graph-swarm', 'Graph (swarm)', GraphSwarmView),
      choice('navigator', 'Navigator', ObjectNavigatorView),
    ],
  },
  {
    label: 'Board',
    items: [
      choice('kanban', 'Kanban', KanbanView),
      choice('board', 'Board', SpatialBoardView),
      choice('dashboard', 'Dashboard', DashboardView),
    ],
  },
  {
    label: 'Table',
    items: [choice('table', 'Table', TableView), choice('grid', 'Grid', GridView)],
  },
  {
    label: 'Time',
    items: [
      choice('calendar-month', 'Calendar (month)', CalendarMonthView),
      choice('calendar-week', 'Calendar (week)', CalendarWeekView),
      choice('gantt', 'Gantt', GanttView),
      choice('timeline', 'Timeline', TimelineView),
    ],
  },
  {
    label: 'Map',
    items: [
      choice('map', 'Map', MapView),
      choice('globe', 'Globe', GlobeView),
      choice('flat-globe', 'Globe (flat)', FlatGlobeView),
    ],
  },
];

export const CHOICES = GROUPS.flatMap(({ items }) => items);

/** Which container a column shows, picked by its value; the select and the tree are two views of this one state. */
export const useChoice = (defaultValue: string) => {
  const [value, setValue] = useState(defaultValue);
  const choice = CHOICES.find((choice) => choice.value === value);
  return { value, setValue, label: choice?.label, View: choice?.View };
};
