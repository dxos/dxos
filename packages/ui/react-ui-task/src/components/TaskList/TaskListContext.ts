//
// Copyright 2026 DXOS.org
//

// Kept out of the components: react-refresh only fast-refreshes a module whose exports are all
// components, so a context exported beside one forces a full reload on every edit — and the edit
// pane, which lives in its own file, needs the same context the list provides.

import type { ReactNode } from 'react';

import type { MenuItem } from '@dxos/react-ui-menu';
import type * as Avatar from '@dxos/react-ui/Avatar';
import * as Hooks from '@dxos/react-ui/Hooks';
import { type Actor, type Person, type Task } from '@dxos/types';

import { type TaskMember } from '../../util/property-menus.ts';
import { type TaskPlacement } from './hierarchy.ts';
import { type TaskStep, type TaskTime } from './steps.ts';
import { type TaskDescriptionProps } from './TaskDescription.tsx';
import { type TaskCreateHandler } from './TaskList.tsx';
import { type TaskSelectModifiers } from './TaskTreeNode.tsx';
import { type TaskColumn } from './tracks.ts';
import { type TaskArrangement, type TaskGroup } from './tree-model.ts';

//
// Context — a plain `createContext` context from `@dxos/react-hooks` (un-scoped); nesting task lists has no meaning today.
//

const TASK_LIST_NAME = 'TaskList.Root';

export type TaskListContextValue = {
  tasks: readonly Task.Task[];
  steps: readonly TaskStep[];
  /** Time spent on each task and step, by id; one absent shows none. */
  timings?: Readonly<Record<string, TaskTime>>;
  /** Ids of the tasks and steps an agent is at work on. */
  working: ReadonlySet<string>;
  /** The task or step whose subtree is all the list shows. */
  anchor?: string;
  /** Rearranges the finished tree. */
  arrange?: TaskArrangement;
  groupByStatus: boolean;
  /** Host-defined groups, rendered as collapsible headers; supersedes `groupByStatus`. */
  groups?: readonly TaskGroup[];
  showGroupLabels: boolean;
  showOrdinals: boolean;
  showDescription: boolean;
  /** Renderers for a row's description beyond its own — a host's link anchor, say. */
  descriptionComponents?: TaskDescriptionProps['components'];
  renderAspect?: (task: Task.Task) => ReactNode;
  /** Render the questions in each task's history under its title. */
  hierarchical: boolean;
  /** Whether the leading gutter is rendered at all — it holds the ordinal or the checkbox. */
  showGutter: boolean;
  cells: readonly TaskColumn[];
  showAssignees: boolean;
  members: readonly TaskMember[];
  people: readonly Person.Person[];
  /** Render each task's mnemonic in the leading column, beside its ordinal. */
  showMnemonics: boolean;
  /** Rows and the edit pane run to the host's edges, with no inline inset. */
  flush: boolean;
  columns: string;
  selected?: string;
  /** Ids of the checked rows — the set an action acts on, distinct from the current row. */
  checked: ReadonlySet<string>;
  /** Whether a branch's sub-tasks are hidden, and the toggle that flips it. */
  isCollapsed: (id: string) => boolean;
  onCollapseToggle: (id: string) => void;
  onTaskCreate?: TaskCreateHandler;
  onTaskUpdate?: (task: Task.Task, patch: Task.Edit) => void;
  getTaskActions?: (task: Task.Task) => MenuItem[];
  getAssigneeHue?: (actor: Actor.Actor) => Avatar.Hue | undefined;
  getDelegateActions?: (task: Task.Task) => MenuItem[];
  /** Selects a task, or clears the selection with `undefined`; defined only when the list is selectable. */
  onTaskSelect?: (task: Task.Task | undefined, modifiers?: TaskSelectModifiers) => void;
  /** Toggles a row's membership of the checked set; defined only when the host wired checkboxes. */
  onTaskCheck?: (task: Task.Task) => void;
  onTaskMove?: (task: Task.Task, placement: TaskPlacement) => void;
};

export const [TaskListProvider, useTaskListContext] = Hooks.createContext<TaskListContextValue>(TASK_LIST_NAME);
