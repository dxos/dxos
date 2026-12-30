//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, {
  type MouseEvent,
  type PropsWithChildren,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';

import { type Database, Tag as EchoTag, Filter, Obj } from '@dxos/echo';
import { useLabel, useObject, useQuery } from '@dxos/echo-react';
import { Tree } from '@dxos/react-ui-list';
import { ActionMenu, type MenuAction, type MenuItem, executeMenuAction, fallbackIcon } from '@dxos/react-ui-menu';
import * as Avatar from '@dxos/react-ui/Avatar';
import * as Badge from '@dxos/react-ui/Badge';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import * as Theme from '@dxos/react-ui/Theme';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import * as Util from '@dxos/react-ui/Util';
import { type Actor, Person, PullRequest, Task } from '@dxos/types';
import { mx, toHue } from '@dxos/ui-theme';
import { type ComposableProps } from '@dxos/ui-types';

import { translationKey } from '#translations';

import { useAssigneeDisplay } from '../../hooks/index.ts';
import { UNASSIGNED_ICON } from '../../util/assignee.ts';
import { type TaskMember, assigneeMenuActions } from '../../util/property-menus.ts';
import { pullRequestStateIcon } from '../../util/pull-request-icons.ts';
import { STATUS_ORDER } from '../../util/status-icons.ts';
import { PullRequestApproval } from '../PullRequestApproval/index.ts';
import { type TaskPlacement } from './hierarchy.ts';
import { type TaskStep, type TaskTime } from './steps.ts';
import { TaskDescription, type TaskDescriptionProps } from './TaskDescription.tsx';
import { TaskListProvider, useTaskListContext } from './TaskListContext.ts';
import { TaskListEditor, type TaskListEditorProps } from './TaskListEditor.tsx';
import {
  TaskCheckbox,
  TaskEstimateControl,
  TaskEstimateLabel,
  TaskMnemonic,
  TaskPriorityControl,
  TaskStatusControl,
  TaskStepStatus,
  TaskTimeLabel,
} from './TaskRowCells.tsx';
import { type TaskItemProps, type TaskSelectModifiers, TaskTreeNode } from './TaskTreeNode.tsx';
import { DEFAULT_COLUMNS, type TaskColumn, TRACK, spanFromTitle } from './tracks.ts';
import {
  type TaskArrangement,
  type TaskGroup,
  buildTaskGroups,
  buildTaskTree,
  flattenVisibleTasks,
  taskGroupNodeId,
} from './tree-model.ts';
import { usePreviewAnchor } from './usePreviewAnchor.ts';

/** Shared empty set, so a list with nothing in flight does not allocate one per render. */
const EMPTY_IDS: ReadonlySet<string> = new Set<string>();

const EMPTY_MEMBERS: readonly TaskMember[] = [];

const EMPTY_STEPS: readonly TaskStep[] = [];

/** Shared empty map, for a tree rendered without the ordinal gutter. */
const EMPTY_ORDINALS: ReadonlyMap<string, number> = new Map<string, number>();

//
// Root — headless context provider. Renders no DOM.
//

type TaskListRootProps = PropsWithChildren<{
  tasks: readonly Task.Task[];

  //
  // Structure.
  //

  /**
   * Group rows into status sections (Linear order); flat list otherwise.
   */
  groupByStatus?: boolean;
  /**
   * Partition the rows under collapsible group headers, each with its count — the host decides the
   * partition (by status, priority, assignee, milestone…) and the order, of groups and within each.
   * Supersedes `groupByStatus`. With `hierarchical`, sub-tasks still nest under a parent in the same
   * group. A group's collapsed state lives in `collapsed` beside the branches', under the group's
   * node id (`taskGroupNodeId`).
   */
  groups?: readonly TaskGroup[];
  /**
   * Render the set as the tree it stores (`Task.subtasks`), not as status groups — the two are
   * mutually exclusive, since a tree regrouped by status is no longer a tree.
   */
  hierarchical?: boolean;
  /**
   * A session's steps, each under the task or the step it is part of; `hierarchical` only. Their rows are read-only
   * and show what a step has: its status, title, note and time.
   */
  steps?: readonly TaskStep[];
  /** Show only the subtree at this task or step, its own row first; `hierarchical` only. */
  anchor?: string;
  /**
   * Rearranges the finished tree, for a host with an order of its own or rows it leaves out. A task's ordinal is then
   * its position in `tasks`, not its place among the rows, so it still names the task. Keep the function's identity
   * stable while its outcome is the same.
   */
  arrange?: TaskArrangement;
  /**
   * Ids of the branches whose sub-tasks are hidden (controlled). Collapsed rather than expanded
   * ids, because a branch is open by default: tracking the expanded set would render a task's new
   * first sub-task hidden, the moment adding it made its parent a branch. Per viewer and per list —
   * a collapsed branch is not a property of the work — so this is state, not stored on the object.
   */
  collapsed?: ReadonlySet<string>;

  //
  // Selection.
  //

  /**
   * Selected task id (controlled); omit to let the list track the last row clicked.
   */
  selected?: string;
  /**
   * Makes the list selectable without a controlled `selected` or an `onTaskSelect` — for a host
   * whose selection consumers (e.g. `Edit`) live inside the list's own context.
   */
  selectable?: boolean;
  /**
   * Ids of the checked rows (controlled, and only meaningful with `onTaskCheck`). Deliberately
   * separate from `selected`: the current row is where the reader is, the checked set is what an
   * action will act on, and a row is routinely both.
   */
  checked?: ReadonlySet<string>;

  //
  // What a row shows.
  //

  /** Render the status heading above each group; grouping order is kept either way. */
  showGroupLabels?: boolean;
  /** Number rows 1..N down the list as rendered, so tasks can be referenced by ordinal. */
  showOrdinals?: boolean;
  /**
   * The title line's cells, in order; a cell left out has no track. The rows and the create row lay out on this one
   * template, so a field sits under the column it edits. Defaults to {@link DEFAULT_COLUMNS}.
   */
  columns?: readonly TaskColumn[];
  /** Time spent on each task and step, by id, for the `time` column; an entry with a `since` counts up live. */
  timings?: Readonly<Record<string, TaskTime>>;
  /**
   * Ids of the tasks and steps an agent is at work on now: a `started` one of these spins, and any other is an
   * hourglass. The host says so, since neither a task nor a step records whether its agent still runs.
   */
  working?: ReadonlySet<string>;
  /** The space's members, offered by each row's assignee picker beside the space's contacts. */
  members?: readonly TaskMember[];
  /** The space whose contacts the assignee pickers offer; the first task's when omitted, so an empty list has none. */
  db?: Database.Database;
  /** Render each task's mnemonic before its title. On by default. */
  showMnemonics?: boolean;
  /** Rows and the edit pane run to the host's edges, with no inline inset (a list inside a framed host). */
  flush?: boolean;
  /**
   * Render each task's description under its title; rows grow to fit. Off by default, so a
   * single-line list (e.g. the chat strip) keeps one row per task.
   */
  showDescription?: boolean;
  /** Renderers for a row's description beyond its own — a host's link anchor, say. */
  descriptionComponents?: TaskDescriptionProps['components'];
  /** A host's slot on each row's second line, beside its tags — where another plugin adds an aspect of the task. */
  renderAspect?: (task: Task.Task) => ReactNode;

  //
  // Callbacks. Wiring one is what enables the affordance that calls it — the list never writes.
  //

  /**
   * Trailing menu for a row. One item renders as a plain icon button, several as a `…` menu, none as
   * nothing — so delete is an ordinary contributed action rather than a special case of its own.
   */
  getTaskActions?: (task: Task.Task) => MenuItem[];
  /** The colour of an actor in the `assignee` column; without one, agents share a colour and people another. */
  getAssigneeHue?: (actor: Actor.Actor) => Avatar.Hue | undefined;
  /** The agents a row's assignee picker can hand the task to, listed after the people. */
  getDelegateActions?: (task: Task.Task) => MenuItem[];
  /**
   * Enables `Create`; called with a draft carrying at least the trimmed title, and the files dropped
   * on the create pane (`Editor`'s `acceptFiles`) for the host to store and attach once it exists.
   */
  onTaskCreate?: TaskCreateHandler;
  /**
   * Enables the row's edit controls. Every mutation is delegated.
   */
  onTaskUpdate?: (task: Task.Task, patch: Task.Edit) => void;
  /**
   * Row click, and `Escape` — which passes `undefined`, since a reader needs a way back out of a
   * selection. Wiring it (or `selected`) makes the list selectable, so the row shows as selected.
   */
  onTaskSelect?: (task: Task.Task | undefined, modifiers?: TaskSelectModifiers) => void;
  /**
   * Enables the gutter checkbox, called with the row toggled. The host owns the set — this list is
   * embedded in surfaces whose toolbars read the same selection — so nothing is tracked here.
   */
  onTaskCheck?: (task: Task.Task) => void;
  /**
   * Enables restructuring by drag and by keyboard; called with the one move the gesture means.
   * `MoveTask` takes exactly this pair, so a drop is a single mutation rather than a re-parent
   * followed by a reposition.
   */
  onTaskMove?: (task: Task.Task, placement: TaskPlacement) => void;
  /**
   * Enables collapsing/expanding a task's sub-tasks; called with the new set of collapsed ids.
   */
  onCollapsedChange?: (collapsed: ReadonlySet<string>) => void;
}>;

/**
 * What a create came to. `error` means no task was created, so the pane keeps the whole draft;
 * `rejectedFiles` are files the task was created without, which the pane keeps to retry. Nothing
 * (or neither field) means the task and every file were taken.
 */
export type TaskCreateResult = { error?: unknown; rejectedFiles?: readonly File[] };

/** Creates a task from the pane's draft; see {@link TaskCreateResult} for what it may report back. */
export type TaskCreateHandler = (
  task: Task.Draft,
  files?: readonly File[],
) => void | TaskCreateResult | Promise<void | TaskCreateResult>;

const TaskListRoot = ({
  children,
  tasks,
  steps = EMPTY_STEPS,
  timings,
  working = EMPTY_IDS,
  anchor,
  arrange,
  groupByStatus = true,
  groups,
  showGroupLabels = true,
  showOrdinals = false,
  showDescription = false,
  descriptionComponents,
  renderAspect,
  columns: columnsProp = DEFAULT_COLUMNS,
  members = EMPTY_MEMBERS,
  db: dbProp,
  showMnemonics = true,
  flush = false,
  hierarchical = false,
  collapsed,
  selected: selectedProp,
  selectable: selectableProp,
  checked = EMPTY_IDS,
  getTaskActions,
  getAssigneeHue,
  getDelegateActions,
  onTaskCreate,
  onTaskUpdate,
  onTaskSelect,
  onTaskCheck,
  onTaskMove,
  onCollapsedChange,
}: TaskListRootProps) => {
  // Uncontrolled by default: a host that only wants the click callback still gets the selected
  // styling, and one that owns the selection passes `selected`.
  const [selectedState, setSelectedState] = useState<string | undefined>(selectedProp);
  const selectedControlled = Hooks.useIsControlled(selectedProp);
  const selected = selectedControlled ? selectedProp : selectedState;
  const selectable = selectableProp ?? (!!onTaskSelect || selectedProp !== undefined);

  // Passing `undefined` clears the selection — what `Escape` on a row and the edit pane's buttons do.
  const handleSelect = useCallback(
    (task: Task.Task | undefined, modifiers?: TaskSelectModifiers) => {
      setSelectedState(task?.id);
      onTaskSelect?.(task, modifiers);
    },
    [onTaskSelect],
  );

  // Controlled once the host passes the set or listens for it, even while the set is still
  // undefined, so a host clearing it is not mistaken for handing control back to the list.
  const collapsedControlled = collapsed !== undefined || !!onCollapsedChange;
  const [collapsedState, setCollapsedState] = useState<ReadonlySet<string>>(EMPTY_IDS);
  const collapsedIds = collapsedControlled ? (collapsed ?? EMPTY_IDS) : collapsedState;
  // Read through a ref so two toggles before a re-render (a drag collapsing and reopening its
  // branch) each build on the other.
  const collapsedIdsRef = useRef(collapsedIds);
  collapsedIdsRef.current = collapsedIds;
  const isCollapsed = useCallback((id: string) => collapsedIds.has(id), [collapsedIds]);
  const onCollapseToggle = useCallback(
    (id: string) => {
      const next = new Set(collapsedIdsRef.current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      collapsedIdsRef.current = next;
      if (!collapsedControlled) {
        setCollapsedState(next);
      }
      onCollapsedChange?.(next);
    },
    [collapsedControlled, onCollapsedChange],
  );

  // The checkbox shares the ordinal's gutter, so a checkable list reserves the track even when it
  // shows no numbers. A movable one does not: the whole row is the drag source, and a track held
  // for a handle that no longer exists only pushed every title one square right.
  // The leading column holds the ordinal (or the checkbox in its place) and the mnemonic.
  const showGutter = showOrdinals || showMnemonics || !!onTaskCheck;
  // The menu column takes the rows' actions, and the edit pane's cancel in an editable list.
  const hasActions = !!getTaskActions || !!onTaskCreate || !!onTaskUpdate;
  const gutter = (onTaskCheck ? 1 : 0) + (showOrdinals || showMnemonics ? 1 : 0);
  const cells = useMemo(
    () => columnsProp.filter((column) => (column !== 'gutter' || gutter > 0) && (column !== 'actions' || hasActions)),
    [columnsProp, gutter, hasActions],
  );
  const columns = useMemo(
    () => buildGridTemplate({ cells, toggle: hierarchical || !!groups, gutter }),
    [cells, hierarchical, groups, gutter],
  );
  const showAssignees = cells.includes('assignee');

  const db = dbProp ?? (tasks[0] && Obj.getDatabase(tasks[0]));
  const people = useQuery(showAssignees && (onTaskUpdate || onTaskCreate) ? db : undefined, Filter.type(Person.Person));

  return (
    <TaskListProvider
      tasks={tasks}
      steps={steps}
      timings={timings}
      working={working}
      anchor={anchor}
      arrange={arrange}
      cells={cells}
      columns={columns}
      // Not gated on `!hierarchical` any more: the tree expresses a status group as a `group` node,
      // so grouping and hierarchy are a choice rather than mutually exclusive capabilities.
      groupByStatus={groupByStatus}
      groups={groups}
      showGroupLabels={showGroupLabels}
      showOrdinals={showOrdinals}
      showDescription={showDescription}
      descriptionComponents={descriptionComponents}
      renderAspect={renderAspect}
      hierarchical={hierarchical}
      showGutter={showGutter}
      showAssignees={showAssignees}
      members={members}
      people={people}
      showMnemonics={showMnemonics}
      flush={flush}
      isCollapsed={isCollapsed}
      selected={selected}
      checked={checked}
      getTaskActions={getTaskActions}
      getAssigneeHue={getAssigneeHue}
      getDelegateActions={getDelegateActions}
      onCollapseToggle={onCollapseToggle}
      onTaskCreate={onTaskCreate}
      onTaskUpdate={onTaskUpdate}
      onTaskSelect={selectable ? handleSelect : undefined}
      onTaskCheck={onTaskCheck}
      onTaskMove={onTaskMove}
    >
      {children}
    </TaskListProvider>
  );
};

TaskListRoot.displayName = 'TaskList.Root';

//
// Viewport — bounds the rows, which scroll inside it (the tree's content is its own scroll area).
// `Create` sits outside it, so the add row stays pinned while the rows scroll.
//

type TaskListViewportProps = ComposableProps<{
  /** Caps the height at exactly this many rows, so a longer list scrolls without showing a partial row. */
  rows?: number;
}>;

const TaskListViewport = Util.composable<HTMLDivElement, TaskListViewportProps>(
  ({ children, rows: rowsProp, ...props }, forwardedRef) => {
    const { className, style, ...rest } = Util.composableProps(props);
    // Whole rows only: a fractional count would cut through the next row.
    const rows = rowsProp === undefined ? undefined : Math.max(Math.floor(rowsProp), 0);
    return (
      <div
        {...rest}
        className={mx('flex flex-col min-h-0 dx-shrink', className)}
        // Each one-line row is one block tall, with no gap between rows.
        style={rows === undefined ? style : { ...style, maxHeight: `calc(${rows} * var(--dx-block-size))` }}
        ref={forwardedRef}
      >
        {children}
      </div>
    );
  },
);

TaskListViewport.displayName = 'TaskList.Viewport';

//
// Content — the rows, grouped by status when the root says so.
//

/** Ordinals stop at 99: the gutter is sized for two digits. */
const MAX_ORDINAL = 99;

/**
 * One column template per list, built from its options and shared by the tree's rows and the edit pane (the create row
 * sits outside the scrolling tree, in a grid of its own), so the pane's icon sits under the rows' status controls and
 * its field starts where their titles do.
 *
 * Every cell is placed by its track's name ({@link TRACK}), so a track exists only when its option is on and an absent
 * cell leaves its track empty. The first track is the tree's disclosure — at no width in a flat list — and goes unnamed:
 * the row wraps its columns in `[content-start] …`, and two bracketed names with no track between them invalidate the
 * template. The disclosure is the one cell not placed by name; it flows into that first track.
 */
const buildGridTemplate = ({
  cells,
  toggle,
  gutter,
}: {
  cells: readonly TaskColumn[];
  /** A hierarchical list has branches to disclose; a flat one holds no square for a chevron. */
  toggle: boolean;
  /** How many blocks the leading column holds: the ordinal (or the checkbox) and the mnemonic, each a block. */
  gutter: number;
}): string => {
  const size = (cell: TaskColumn): string => {
    switch (cell) {
      case 'gutter':
        return `calc(${gutter} * var(--dx-block-size))`;
      case 'title':
        return 'minmax(0, 1fr)';
      case 'artifacts':
        return 'auto';
      case 'time':
        // The widest time, `59m 59s`, so the titles beside it end on one line and do not shift as it ticks.
        return 'calc(1.5 * var(--dx-block-size))';
      default:
        return 'var(--dx-block-size)';
    }
  };

  return [toggle ? 'var(--dx-half-block-size)' : '0px', ...cells.map((cell) => `[${cell}] ${size(cell)}`)].join(' ');
};

/**
 * No props: the part renders no element of its own — it is the tree, which takes neither a class
 * list nor a ref, so anything accepted here would be dropped silently.
 */
type TaskListContentProps = {};

const TaskListContent = (_props: TaskListContentProps) => {
  const {
    tasks,
    steps,
    anchor,
    arrange,
    groupByStatus,
    groups,
    hierarchical,
    selected,
    checked,
    showGroupLabels,
    showOrdinals,
    showDescription,
    descriptionComponents,
    showGutter,
    columns,
    isCollapsed,
    onCollapseToggle,
    onTaskCheck,
    onTaskSelect,
    onTaskUpdate,
    onTaskMove,
  } = useTaskListContext('TaskList.Content');
  // Collapsed ids live in `Root`; read through the callback so a flip still recomputes.
  // A group's header collapses like a branch, so its node id joins the tasks' in the same set.
  const collapsed = useMemo(
    () =>
      new Set(
        [...[...tasks, ...steps].map(({ id }) => id), ...(groups ?? []).map((group) => taskGroupNodeId(group))].filter(
          isCollapsed,
        ),
      ),
    [tasks, steps, groups, isCollapsed],
  );

  // Grouping and hierarchy are alternatives: a status group holds its tasks flat, because a
  // sub-task's status need not match its parent's.
  const grouping = !groups && !hierarchical && groupByStatus && showGroupLabels ? STATUS_ORDER : undefined;

  // Numbered down the list as rendered, 1..N. Flat either way: an ordinal names a task ("run 3"),
  // where a `1.2.1` path would renumber a whole branch. An arranged list keeps the numbers of the stored one.
  const ordinals = useMemo(() => {
    const ordered = arrange
      ? tasks
      : groups
        ? flattenVisibleTasks(buildTaskGroups(groups, hierarchical), collapsed)
        : grouping
          ? grouping.flatMap((status) => tasks.filter((task) => (task.status ?? 'todo') === status))
          : hierarchical
            ? flattenVisibleTasks(buildTaskTree(tasks, { steps, anchor }), collapsed)
            : tasks;
    // Past 99 the number outgrows the gutter, so it is dropped rather than shrunk.
    return new Map(ordered.flatMap((task, index) => (index < MAX_ORDINAL ? [[task.id, index + 1] as const] : [])));
  }, [tasks, steps, anchor, arrange, collapsed, groups, grouping, hierarchical]);

  // One path: every mode renders through `Tree`. A flat list is a tree of depth one, and a status
  // group is a `group` node the machine splices out of its own topology.
  return (
    <TaskTreeNode
      descriptionComponents={descriptionComponents}
      hierarchical={hierarchical}
      groupByStatus={grouping}
      groups={groups}
      tasks={tasks}
      steps={steps}
      anchor={anchor}
      arrange={arrange}
      collapsed={collapsed}
      toggle={hierarchical || !!groups}
      columns={columns}
      ordinals={showOrdinals ? ordinals : EMPTY_ORDINALS}
      selected={selected}
      checked={checked}
      showDescription={showDescription}
      renderItem={TaskListItem}
      translationKey={translationKey}
      onCollapseToggle={onCollapseToggle}
      onTaskCheck={onTaskCheck}
      onTaskSelect={onTaskSelect}
      onTaskUpdate={onTaskUpdate}
      onTaskMove={onTaskMove}
    />
  );
};

TaskListContent.displayName = 'TaskList.Content';

//
// GroupLabel
//

type TaskListGroupLabelProps = ComposableProps;

const TaskListGroupLabel = Util.composable<HTMLDivElement>(({ children, ...props }, forwardedRef) => {
  const { className, ...rest } = Util.composableProps(props);
  return (
    <div
      {...rest}
      className={mx('col-span-full min-h-(--dx-control) flex items-center text-sm text-fg-muted', className)}
      ref={forwardedRef}
    >
      <span>{children}</span>
    </div>
  );
});

TaskListGroupLabel.displayName = 'TaskList.GroupLabel';

/**
 * A task's row in the tree, read-only apart from its own controls: each cell placed by its track's name, as the edit
 * pane's are, so the pane's fields sit where these values are read.
 */
const TaskListItem = ({
  node,
  indicator,
  ordinal,
  checked,
  translationKey: itemTranslationKey,
  showDescription,
  descriptionComponents,
  onTaskCheck,
  onTaskUpdate,
}: TaskItemProps) => {
  const { t } = Hooks.useTranslation(itemTranslationKey);
  const { cells, showGutter, showMnemonics, timings, renderAspect } = useTaskListContext('TaskList.Item');
  const task = node.task;
  // Subscribed per row: the model is rebuilt from the task array, whose identity a property edit does not change, so
  // a rename made anywhere else would leave the row showing its old title. Read through the snapshot; the controls
  // still take the live object, which is what they write to.
  const [snapshot] = useObject(task);
  const current = snapshot ?? task;
  if (node.step) {
    return <TaskListStep step={node.step} indicator={indicator} />;
  }
  if (!task || !current) {
    return null;
  }

  const description = showDescription ? current.description?.trim() || undefined : undefined;
  const { assignee, delegate } = current;

  const cell = (column: TaskColumn) => {
    switch (column) {
      case 'gutter':
        return (
          showGutter && (
            <Layout.Flex key={column} center gap='xs' classNames={TRACK.gutter}>
              {onTaskCheck && <TaskCheckbox task={task} checked={checked} onCheckedChange={onTaskCheck} />}
              {(showMnemonics || ordinal !== undefined) && (
                <TaskMnemonic task={task} ordinal={onTaskCheck ? undefined : ordinal} />
              )}
            </Layout.Flex>
          )
        );
      case 'priority':
        return <TaskPriorityControl key={column} task={task} classNames={TRACK.priority} />;
      case 'status':
        return <TaskStatusControl key={column} task={task} onTaskUpdate={onTaskUpdate} classNames={TRACK.status} />;
      case 'title':
        return (
          <span
            key={column}
            data-testid='taskList.item.title'
            data-placeholder={t('task-title.placeholder')}
            className={mx(
              TRACK.title,
              'min-w-0 truncate px-(--dx-gap-size) self-center',
              'empty:before:text-placeholder empty:before:content-[attr(data-placeholder)]',
            )}
          >
            {current.title}
          </span>
        );
      case 'artifacts':
        return (
          <Layout.Flex
            key={column}
            align='center'
            gap='xs'
            classNames={mx(TRACK.artifacts, 'ps-1')}
            data-testid='taskList.item.artifacts'
          >
            <TaskListItemArtifacts task={task} filter={(artifact) => PullRequest.instanceOf(artifact)} />
            {!cells.includes('estimate') && <TaskEstimateLabel estimate={current.estimate} />}
          </Layout.Flex>
        );
      case 'estimate':
        return <TaskEstimateControl key={column} task={task} classNames={TRACK.estimate} />;
      case 'assignee':
        return (
          <Layout.Grid key={column} center classNames={TRACK.assignee}>
            <TaskListAssigneeControl task={task} assignee={assignee} delegate={delegate} />
          </Layout.Grid>
        );
      case 'time': {
        const time = timings?.[task.id];
        return time && <TaskTimeLabel key={column} time={time} classNames={TRACK.time} />;
      }
      case 'actions':
        return <TaskListItemActions key={column} task={task} classNames={TRACK.actions} />;
    }
  };

  return (
    <>
      {/* The one cell not placed by name: it flows into the template's unnamed first track. */}
      {indicator}
      {cells.map(cell)}

      {/* The row's second line, under the title and inset as it is; it takes no height when the task has no chips. */}
      <Layout.Flex
        align='center'
        gap='xs'
        classNames='col-[title] row-start-2 px-(--dx-gap-size) empty:hidden'
        data-testid='taskList.item.chips'
      >
        <TaskListItemTags task={task} />
        {renderAspect?.(task)}
      </Layout.Flex>
      {/* Under the title and the chips, clearing the gutter and the status control so it does not read as the row
          above's, and stopping short of the trailing controls. What the task says, and nothing the log recorded. */}
      {description && (
        <div
          className='row-start-3 min-w-0 px-(--dx-gap-size) mb-1'
          style={{ gridColumn: spanFromTitle(cells, ['artifacts', 'estimate']) }}
        >
          <TaskDescription content={description} components={descriptionComponents} />
        </div>
      )}
    </>
  );
};

/**
 * A step's row, on the same tracks as a task's. It has fewer cells, and a quieter title, which is what tells the two
 * apart: a step is only the session's, and nothing about it can be edited here.
 */
const TaskListStep = ({ step, indicator }: { step: TaskStep; indicator?: ReactNode }) => {
  const { cells, timings } = useTaskListContext('TaskList.Step');
  const time = timings?.[step.id];
  return (
    <>
      {indicator}
      {cells.includes('status') && <TaskStepStatus step={step} classNames={TRACK.status} />}
      <span
        className='row-start-1 min-w-0 truncate px-(--dx-gap-size) self-center text-sm text-fg-muted'
        style={{ gridColumn: spanFromTitle(cells, ['artifacts', 'assignee', 'priority', 'estimate']) }}
        data-testid='taskList.step.title'
      >
        {step.title}
      </span>
      {cells.includes('time') && time && <TaskTimeLabel time={time} classNames={TRACK.time} />}
      {step.note && (
        <span
          className='row-start-2 min-w-0 px-(--dx-gap-size) pb-1 text-xs text-description'
          style={{ gridColumn: spanFromTitle(cells, ['artifacts', 'assignee', 'priority', 'estimate']) }}
          data-testid='taskList.step.note'
        >
          {step.note}
        </span>
      )}
    </>
  );
};

TaskListStep.displayName = 'TaskList.Step';

//
// Item actions — the trailing cell of a row.
//

const isMenuAction = (item: MenuItem): item is MenuAction => 'data' in item && typeof item.data === 'function';

/**
 * A row's contributed actions. One is a plain button — a `…` menu hiding a single item costs a click
 * to discover nothing — and several collapse into the overflow menu, matching the nav tree's rows.
 */
const TaskListItemActions = ({ task, classNames }: { task: Task.Task; classNames?: string }) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { getTaskActions } = useTaskListContext('TaskList.ItemActions');
  const actions = useMemo(() => getTaskActions?.(task) ?? [], [getTaskActions, task]);

  if (actions.length === 0) {
    return null;
  }

  const [only] = actions;
  if (actions.length === 1 && isMenuAction(only)) {
    return (
      <Tree.ItemActions>
        <Layout.Block classNames={classNames}>
          <Button.Root
            variant='ghost'
            iconOnly
            icon={only.properties?.icon ?? fallbackIcon}
            label={Theme.toLocalizedString(only.properties?.label, t)}
            data-testid={only.properties?.testId}
            onClick={(event) => {
              // The row is the selection target; running its action must not also select it.
              event.stopPropagation();
              void executeMenuAction(only);
            }}
          />
        </Layout.Block>
      </Tree.ItemActions>
    );
  }

  return (
    <Tree.ItemActions>
      <Layout.Block classNames={classNames}>
        {/* The button is the trigger, not the block: the button stops the click so the row is not
            selected too, and a trigger above it would never receive it. */}
        <ActionMenu deferUntilOpen actions={actions}>
          <Button.Root
            variant='ghost'
            iconOnly
            icon='ph--dots-three-vertical--regular'
            label={t('task-actions.label')}
            data-testid='taskList.item.actions'
            onClick={(event) => event.stopPropagation()}
          />
        </ActionMenu>
      </Layout.Block>
    </Tree.ItemActions>
  );
};

TaskListItemActions.displayName = 'TaskList.ItemActions';

/**
 * What a task produced, one tag each. Queried rather than read off `ref.target`: on a cold load the
 * targets are not in memory yet, and a sync read would leave the row permanently empty.
 */
const TaskListItemArtifacts = ({ task, filter }: { task: Task.Task; filter?: (obj: Obj.Unknown) => boolean }) => {
  const db = Obj.getDatabase(task);
  const [refs] = useObject(task, 'artifacts');
  const ids = useMemo(
    () =>
      (refs ?? []).flatMap((ref) => {
        const id = Task.refEntityId(ref);
        return id ? [id] : [];
      }),
    [refs],
  );
  const queried = useQuery(ids.length > 0 ? db : undefined, Filter.id(...ids));
  // Without a database — a story, a preview — the refs were made from objects already in hand,
  // so their targets resolve synchronously and the row still shows what the task produced.
  const resolved = db ? queried : (refs ?? []).flatMap((ref) => (ref.target ? [ref.target] : []));
  const artifacts = filter ? resolved.filter(filter) : resolved;

  return (
    <>
      {artifacts.map((artifact) => (
        <ArtifactTag key={artifact.id} artifact={artifact} />
      ))}
    </>
  );
};

TaskListItemArtifacts.displayName = 'TaskList.ItemArtifacts';

/**
 * Everything a task carries as a chip: its tags, what it produced, and who has it.
 */
export const TaskTags = ({ task }: { task: Task.Task }) => {
  return (
    <>
      <TaskListItemTags task={task} />
      <TaskListItemArtifacts task={task} filter={(artifact) => PullRequest.instanceOf(artifact)} />
    </>
  );
};

TaskTags.displayName = 'TaskList.Tags';

/**
 * The task's tags, as chips in the same cell as its artifacts and assignee. Tags are strong
 * dependencies of the task, so they are in memory whenever the task is.
 */
const TaskListItemTags = ({ task }: { task: Task.Task }) => {
  const tags = useAtomValue(Obj.tagsAtom(task));
  const labelledAtom = useMemo(
    () =>
      Atom.make((get) =>
        tags
          .filter((tag) => !Obj.isDeleted(tag))
          .map((tag) => get(Obj.atom(tag)))
          .sort(EchoTag.sortTags),
      ),
    [tags],
  );
  const labelled = useAtomValue(labelledAtom);

  return (
    <>
      {labelled.map((tag) => (
        <Tag.Tag key={tag.id} hue={toHue(tag.hue)} data-testid='taskList.item.tag'>
          {tag.label}
        </Tag.Tag>
      ))}
    </>
  );
};

TaskListItemTags.displayName = 'TaskList.ItemTags';

/**
 * One artifact, as a tag: hovering shows the object's card and clicking opens the object. The tag
 * takes no tab stop of its own, since inside a listbox option it would split the row into several
 * arrow-key stops.
 *
 * A {@link PullRequest.PullRequest} renders as its `#number` pill — the form a PR link takes in
 * markdown — so a row reads the same as the text that references it.
 */
const ArtifactTag = ({ artifact }: { artifact: Obj.Unknown }) => {
  const label = useLabel(artifact, { fallback: 'typename' }) ?? '';
  const anchor = usePreviewAnchor({ eid: Obj.getURI(artifact).toString(), label });

  if (Obj.instanceOf(PullRequest.PullRequest, artifact)) {
    return <PullRequestTag pullRequest={artifact} anchor={anchor} />;
  }

  return (
    <Tag.Tag {...anchor} hue='amber' classNames='cursor-pointer'>
      {label}
    </Tag.Tag>
  );
};

ArtifactTag.displayName = 'TaskList.ArtifactTag';

const PullRequestTag = ({
  pullRequest,
  anchor,
}: {
  pullRequest: PullRequest.PullRequest;
  anchor: ReturnType<typeof usePreviewAnchor>;
}) => {
  const [{ state, number, reviews, headSha }] = useObject(pullRequest);
  const { icon, classNames } = pullRequestStateIcon(state);
  return (
    <>
      <Button.Root
        {...anchor}
        hue='neutral'
        size='sm'
        classNames='bg-input-surface text-fg font-normal tabular-nums ring-inset ring ring-neutral-border hover:bg-hover-surface hover:ring-info-border'
        icon={icon}
        iconClassNames={classNames}
        label={`#${number}`}
        tabIndex={-1}
      />
      <PullRequestApproval
        state={state}
        reviewed={reviews !== undefined}
        approval={PullRequest.getApproval({ reviews, headSha })}
        iconOnly
      />
    </>
  );
};

PullRequestTag.displayName = 'TaskList.PullRequestTag';

type TaskListAssigneeProps = {
  assignee?: Actor.Actor;
  delegate?: Actor.Actor;
  /** Shows the glyph alone, naming the assignee on hover — for a row where the name crowds the title. */
  iconOnly?: boolean;
  /** Overrides an actor's colour in the glyph. */
  getHue?: (actor: Actor.Actor) => Avatar.Hue | undefined;
  /** Takes the glyph's click (a menu trigger), so a session's card opens on hover alone. */
  onClick?: (event: MouseEvent) => void;
};

const TaskListAssignee = Util.composable<HTMLButtonElement, TaskListAssigneeProps>(
  ({ assignee, delegate, iconOnly, getHue, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(translationKey);
    const owner = useAssigneeDisplay(assignee);
    const worker = useAssigneeDisplay(delegate);
    const badged = assignee !== undefined && delegate !== undefined;
    const { icon, agent } = assignee ? owner : worker;
    const label = badged
      ? t('delegated.label', { assignee: owner.label ?? '', delegate: worker.label ?? '' })
      : (assignee ? owner : worker).label;
    const harness = delegate ? worker.session : owner.session;
    const [session] = useObject((delegate ?? assignee)?.subject);
    const anchor = usePreviewAnchor({
      eid: session && Obj.getURI(session).toString(),
      label: label ?? '',
      // Without this the card falls back to the type's placeholder ("New item"), since a session's
      // label prop is its title and the harness reports none.
      title: harness?.title ?? label,
    });

    if (!label && !agent) {
      return null;
    }

    const hue = agent ? 'purple' : 'indigo';

    if (iconOnly && label) {
      const shown = assignee ?? delegate;
      const trigger = props.onClick !== undefined;
      const button = (
        <Button.Root
          variant='ghost'
          compact
          data-testid='taskList.item.assignee'
          classNames='justify-center min-w-(--dx-control-size)'
          {...(session &&
            (trigger
              ? {
                  onPointerEnter: anchor.onPointerEnter,
                  onPointerLeave: anchor.onPointerLeave,
                  onBlur: anchor.onBlur,
                }
              : anchor))}
          {...props}
          ref={forwardedRef}
        >
          <Badge.Root>
            <Avatar.Root
              size='xs'
              variant={agent ? 'square' : 'circle'}
              hue={(shown && getHue?.(shown)) ?? hue}
              icon={agent ? icon : undefined}
              fallback={(assignee ? owner : worker).label}
              label={label}
            />
            {badged && (
              <Badge.Mark data-testid='taskList.item.delegate'>
                <Avatar.Root
                  fill
                  variant='square'
                  hue={(delegate && getHue?.(delegate)) ?? 'purple'}
                  icon={worker.icon}
                  aria-hidden
                />
              </Badge.Mark>
            )}
          </Badge.Root>
        </Button.Root>
      );
      return session ? (
        button
      ) : (
        <Tooltip.Trigger asChild content={label}>
          {button}
        </Tooltip.Trigger>
      );
    }

    return (
      <Tag.Tag
        hue={hue}
        data-testid='taskList.item.assignee'
        // A button when there is a session to open, so the keyboard reaches it as the pointer does.
        {...(session && { ...anchor, role: 'button', tabIndex: 0 })}
        classNames={session && 'cursor-pointer'}
      >
        {agent && <Icon.Icon icon={icon} classNames='inline-block size-4 me-1' />}
        {label}
      </Tag.Tag>
    );
  },
);

TaskListAssignee.displayName = 'TaskList.Assignee';

const TaskListAssigneeControl = ({
  task,
  assignee,
  delegate,
}: {
  task: Task.Task;
  assignee?: Actor.Actor;
  delegate?: Actor.Actor;
}) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { members, people, onTaskUpdate, getAssigneeHue, getDelegateActions } =
    useTaskListContext('TaskList.AssigneeControl');
  const current = useAssigneeDisplay(assignee);
  const worker = useAssigneeDisplay(delegate);
  if (!onTaskUpdate) {
    return assignee || delegate ? (
      <TaskListAssignee assignee={assignee} delegate={delegate} getHue={getAssigneeHue} iconOnly />
    ) : null;
  }

  return (
    <ActionMenu
      deferUntilOpen
      actions={() =>
        assigneeMenuActions({
          assignee,
          current,
          delegate: delegate && worker,
          members,
          people,
          agents: getDelegateActions?.(task),
          onChange: (patch) => onTaskUpdate(task, patch),
          t,
        })
      }
    >
      {assignee || delegate ? (
        <TaskListAssignee
          assignee={assignee}
          delegate={delegate}
          getHue={getAssigneeHue}
          iconOnly
          onClick={(event: MouseEvent) => event.stopPropagation()}
        />
      ) : (
        <Button.Root
          variant='ghost'
          iconOnly
          icon={UNASSIGNED_ICON}
          iconClassNames='text-fg-muted'
          label={t('set-assignee.label')}
          data-testid='taskList.item.assignee.unset'
          onClick={(event) => event.stopPropagation()}
        />
      )}
    </ActionMenu>
  );
};
//
// TaskList
//

export const TaskList = {
  Root: TaskListRoot,
  Viewport: TaskListViewport,
  Content: TaskListContent,
  GroupLabel: TaskListGroupLabel,
  Assignee: TaskListAssignee,
  Editor: TaskListEditor,
};

export type {
  TaskListAssigneeProps,
  TaskListContentProps,
  TaskListEditorProps,
  TaskListGroupLabelProps,
  TaskListRootProps,
  TaskListViewportProps,
};
