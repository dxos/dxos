//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Atom from 'effect/reactivity/Atom';
import React, { type RefObject, useCallback, useEffect, useMemo, useRef } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { type Database, Filter, Obj, Ref, Tag } from '@dxos/echo';
import { QueryBuilder, parseEnumTerms } from '@dxos/echo-query';
import { useQuery } from '@dxos/echo-react';
import { messageOf } from '@dxos/errors';
import { log } from '@dxos/log';
import {
  useArticleKeyboardNavigation,
  useAttention,
  useSelection,
  useSelectionActions,
  useViewState,
  useViewStateActions,
} from '@dxos/react-ui-attention';
import { type EditorController } from '@dxos/react-ui-editor';
import { createMenuAction } from '@dxos/react-ui-menu';
import { type PersistentQuerySetter, usePersistentQuery } from '@dxos/react-ui-query';
import {
  type TaskCreateHandler,
  type TaskGroup,
  TaskList,
  type TaskPlacement,
  type TaskSelectModifiers,
} from '@dxos/react-ui-task';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type Milestone, Task, TaskSet } from '@dxos/types';

import { meta } from '#meta';
import { TaskOperation, TasksCapabilities, TaskSetView } from '#types';

import {
  useDelegateActions,
  useDescriptionComponents,
  useMarkdownExtensions,
  useTaskActions,
  useTaskAspect,
  useTaskErrorToast,
  useTaskMembers,
  useTaskUpdate,
} from '../../hooks/index.ts';
import {
  ALL_STATUSES,
  STATUS_TERMS,
  filterTasks,
  foldStatuses,
  groupTasks,
  sortTasks,
  withinScope,
} from '../../util/index.ts';
import { useAttachFile } from '../TaskArticle/TaskAttachments.tsx';
import { TaskFilter } from './TaskFilter.tsx';
import { TaskMilestoneFilter } from './TaskMilestoneFilter.tsx';
import { TaskGroupMenu, TaskSortMenu } from './TaskViewOptions.tsx';

export type TaskSetArticleProps = AppSurface.ObjectArticleProps<TaskSet.TaskSet> & {
  /** Whether rows render their task's description beneath the title. */
  showDescription?: boolean;
  /** Ids of the tasks to show, with the tasks filed under them; every task in the set when absent. */
  scope?: readonly string[];
  /** Runs on each task the footer creates, before it is shown; a scoped host uses it to bring the task into scope. */
  onTaskCreated?: (task: Task.Task) => Promise<void>;
  /** Shows the filter toolbar in the header; a host that shows the set as a glanceable list turns it off. */
  filter?: boolean;
  /** Shows the editor that adds a task in the footer; a host that only displays the set turns it off. */
  editor?: boolean;
};

/**
 * Every task in a set, rendered as the tree its `tasks` and each task's `subtasks` describe, and
 * restructurable by dragging a row or with `Alt`+arrow while it shows the set's own order. The
 * toolbar can reorder it and group it (by milestone among others). CRUD flows through the
 * {@link TaskOperation} verbs so the article and external agents share one write path: the verbs are
 * what keep the lists and parent edges consistent.
 */
export const TaskSetArticle = ({
  role,
  attendableId,
  subject: taskSet,
  showDescription = false,
  scope,
  onTaskCreated,
  filter: showFilter = true,
  editor: showEditor = true,
}: TaskSetArticleProps) => {
  const { t } = UiHooks.useTranslation(meta.profile.key);
  const readonly = ToolkitHooks.useReadOnly();
  const { hasAttention } = useAttention(attendableId);
  const filterEditorRef = useRef<EditorController>(null);
  const spaceId = Obj.getDatabase(taskSet)?.spaceId;
  const db = Obj.getDatabase(taskSet);
  const setTasks = useTasks(taskSet);
  const scopeKey = scope?.join(',');
  const allTasks = useMemo(
    () => (scopeKey === undefined ? setTasks : withinScope(setTasks, new Set(scopeKey.split(',')))),
    [setTasks, scopeKey],
  );
  // The toolbar's filter, as the mailbox composes its own: the query editor's text is what the
  // reader edits, its parse is what the list is narrowed by. The status menu is a second view over
  // the same text — its choice lives in the text's `status:` terms — so there is one value, persisted
  // per device and per set (see {@link TaskSetView.aspect}).
  const [filterText, setFilterText] = useFilterQuery(taskSet.id, filterEditorRef);
  const { values: statuses, rest } = useMemo(() => parseEnumTerms(filterText, STATUS_TERMS), [filterText]);
  const tags = useTagMap(db);
  // Parsed here rather than taken from the editor's own callback: the parse then re-runs when the
  // tag registry changes (a `#tag` typed before its tag loaded resolves on arrival), and a query
  // that does not parse is a query that matches nothing rather than one that matches everything.
  const filter = useMemo(() => {
    const text = rest.trim();
    if (text.length === 0) {
      return undefined;
    }
    return new QueryBuilder(tags).build(text).filter ?? Filter.nothing();
  }, [rest, tags]);
  // Order and grouping persist beside the query, per device and per set, for the same reason.
  const { sort = TaskSetView.DEFAULT_SORT, group = 'none', milestone } = useViewState(TaskSetView.aspect, taskSet.id);
  const { update: updateView } = useViewStateActions(TaskSetView.aspect, taskSet.id);
  const handleSortChange = useCallback(
    (sort: TaskSetView.Sort) => updateView((view) => ({ ...view, sort })),
    [updateView],
  );
  const handleGroupChange = useCallback(
    (group: TaskSetView.GroupField) => updateView((view) => ({ ...view, group })),
    [updateView],
  );
  const handleMilestoneChange = useCallback(
    (milestone: string | undefined) => updateView((view) => ({ ...view, milestone })),
    [updateView],
  );
  const milestones = useMilestones(taskSet);
  const { tasks, groups } = useArrangedTasks(taskSet, allTasks, {
    filter,
    statuses,
    milestone,
    sort,
    group,
    ns: meta.profile.key,
  });
  // Dragging writes the set's own order, so it is offered only while that is the order shown: under a
  // sort the row would not land where it was dropped, and a group header is not a parent.
  const arranged = sort.field !== 'manual' || !!groups;
  // A scoped list roots a branch at its first kept task, so a drop placed against the rows shown could detach that
  // task from a parent outside the scope.
  const movable = !readonly && !arranged && scope === undefined;
  // Row order as rendered, so the article's arrow keys walk the rows the reader sees.
  const rows = useMemo(() => (groups ? groups.flatMap((group) => group.tasks) : tasks), [groups, tasks]);
  const handleStatusesChange = useCallback(
    // Rewrites the stored query rather than this render's copy, which can trail fast typing.
    (next: readonly Task.Status[]) => setFilterText((query) => foldStatuses(query, next)),
    [setFilterText],
  );
  const handleClearFilter = useCallback(() => setFilterText(''), [setFilterText]);
  const { checked, onTaskCheck } = useCheckedTasks(taskSet, readonly);

  const handleUpdate = useTaskUpdate(spaceId);
  const showError = useTaskErrorToast();
  const { invokePromise } = Hooks.useOperationInvoker();
  // Files dropped on the create pane attach once the task exists: the create answers with the new
  // task's id, and the live object is in the working set by then, since this client wrote it.
  const attachFile = useAttachFile();
  // Reports a failed create, so the pane keeps the draft, and the files left unattached, which the
  // pane keeps rather than dropping.
  const handleCreate = useCallback<TaskCreateHandler>(
    async ({ status, ...props }, files = []) => {
      const finished = status === 'done';
      const { data, error } = await invokePromise(
        TaskOperation.CreateTask,
        { taskSet: Ref.make(taskSet), ...props, status: finished ? undefined : status },
        { spaceId },
      );
      if (error || !data) {
        return { error: error ?? new Error('Task was not created.') };
      }
      if (files.length === 0 && !onTaskCreated && !finished) {
        return;
      }
      const [task] = db?.query(Filter.and(Filter.type(Task.Task), Filter.id(data.task.id))).runSync() ?? [];
      if (finished) {
        if (task) {
          await handleUpdate(task, { status });
        } else {
          showError(new Error('The new task was not found to sign off.'));
        }
      }
      if (task && onTaskCreated) {
        await onTaskCreated(task);
      }
      if (files.length === 0) {
        return;
      }
      if (!task || !attachFile) {
        return { rejectedFiles: files };
      }
      const rejectedFiles: globalThis.File[] = [];
      for (const file of files) {
        if (!(await attachFile(task, file))) {
          rejectedFiles.push(file);
        }
      }
      return { rejectedFiles };
    },
    [invokePromise, handleUpdate, showError, taskSet, spaceId, attachFile, db, onTaskCreated],
  );

  const members = useTaskMembers(spaceId);
  const working = ToolkitHooks.useWorkingTasks(allTasks);

  const handleDelete = Hooks.useOperation(TaskOperation.DeleteTask, (task: Task.Task) => ({ task: Ref.make(task) }), {
    spaceId,
  });

  const currentId = useSelection(attendableId, 'single');
  const openDetail = ToolkitHooks.useDetailNavigation({
    contextId: attendableId,
    getPath: (id) => `${attendableId}/${id}`,
  });
  const handleOpen = useCallback(
    (task: Task.Task | undefined, { meta }: TaskSelectModifiers = {}) => openDetail(task?.id, { modified: meta }),
    [openDetail],
  );

  // Held here rather than left to the list, so adding a sub-task can open the branch it lands in, and
  // persisted per device and per set so a collapsed branch stays collapsed across navigation.
  const { collapsed, setCollapsed } = useTaskSetExpanded(taskSet.id);

  // Created untitled and opened at once, so the reader names it in the detail, whose title field
  // takes focus for an untitled task: the list's own create pane has no notion of a parent, and a
  // sub-task created there would land at the root.
  const handleAddSubTask = useCallback(
    async (parent: Task.Task) => {
      if (collapsed.has(parent.id)) {
        const next = new Set(collapsed);
        next.delete(parent.id);
        setCollapsed(next);
      }
      const { data } = await invokePromise(
        TaskOperation.CreateTask,
        { taskSet: Ref.make(taskSet), title: '', parentTask: Ref.make(parent) },
        { spaceId },
      );
      if (data) {
        openDetail(data.task.id);
      }
    },
    [collapsed, setCollapsed, invokePromise, taskSet, spaceId, openDetail],
  );

  // Delete is one item among the contributed ones, so a row has a single trailing affordance
  // whatever any plugin adds to it.
  const contributed = useTaskActions();
  const getDelegateActions = useDelegateActions();
  const getTaskActions = useCallback(
    (task: Task.Task) => [
      createMenuAction(`add-sub-task-${task.id}`, () => handleAddSubTask(task), {
        label: t('add-sub-task.label'),
        icon: 'ph--plus--regular',
        testId: 'tasks.task.addSubTask',
      }),
      ...contributed(task),
      createMenuAction(`delete-${task.id}`, () => handleDelete(task), {
        label: t('delete-task.label'),
        icon: 'ph--x--regular',
        testId: 'tasks.task.delete',
      }),
    ],
    [contributed, handleAddSubTask, handleDelete, t],
  );

  // Run synchronously on the drop frame: `MoveTask` peeks its refs and only suspends when one is
  // unloaded, so with the rows already in hand the write commits in the same tick the gesture ends.
  // Going through the invoker instead re-rendered from the model before the write landed and again
  // after it, which is the jump.
  const move = Hooks.useOperationHandler(
    TaskOperation.MoveTask,
    (task: Task.Task, { parentTask, before }: TaskPlacement) => ({
      task: Ref.make(task),
      taskSet: Ref.make(taskSet),
      parentTask: parentTask ? Ref.make(parentTask) : null,
      ...(before ? { before: Ref.make(before) } : {}),
    }),
  );
  const handleMove = useCallback(
    (task: Task.Task, placement: TaskPlacement) => {
      // A rejected drop (e.g. a parent outside this set) must not throw out of the gesture handler:
      // nothing was written, so the list stays put and the reason is shown instead.
      const exit = Effect.runSyncExit(move(task, placement));
      if (Exit.isFailure(exit)) {
        const error = Cause.squash(exit.cause);
        log.warn('task move rejected', { task: task.id, error });
        void invokePromise(LayoutOperation.AddToast, {
          id: `${meta.profile.key}/move-task-error`,
          icon: 'ph--warning--regular',
          duration: 5_000,
          title: ['move-task-error.title', { ns: meta.profile.key }],
          description: messageOf(error) ?? String(error),
          closeLabel: ['close.label', { ns: meta.profile.key }],
        });
      }
    },
    [move, invokePromise],
  );

  useArticleKeyboardNavigation({ articleId: attendableId, items: rows, currentId, onSelect: openDetail });

  const descriptionExtensions = useMarkdownExtensions(taskSet);
  const descriptionComponents = useDescriptionComponents();
  const renderAspect = useTaskAspect();

  const filterRow = (
    <TaskFilter
      db={db}
      tags={tags}
      value={filterText}
      statuses={statuses ?? ALL_STATUSES}
      onChange={setFilterText}
      onStatusesChange={handleStatusesChange}
      onClear={handleClearFilter}
      editorRef={filterEditorRef}
    >
      {/* Kept while a milestone is selected, so a selection whose milestone was removed can still be cleared. */}
      {(milestones.length > 0 || milestone !== undefined) && (
        <TaskMilestoneFilter milestones={milestones} value={milestone} onChange={handleMilestoneChange} />
      )}
      <TaskSortMenu value={sort} onChange={handleSortChange} />
      <TaskGroupMenu value={group} onChange={handleGroupChange} />
    </TaskFilter>
  );

  return (
    // One layout whether the set is its own plank or a host's section (the project's Tasks tab): the filter in the
    // header, the list filling the body, and the editor in the footer so it stays below the list. `TaskList.Root`
    // renders no element, so it can wrap the whole panel.
    <TaskList.Root
      tasks={tasks}
      groups={groups}
      hierarchical
      selectable
      showDescription={showDescription}
      working={working}
      members={members}
      db={db}
      descriptionComponents={descriptionComponents}
      renderAspect={renderAspect}
      checked={checked}
      collapsed={collapsed}
      selected={currentId}
      getTaskActions={readonly ? undefined : getTaskActions}
      getDelegateActions={readonly ? undefined : getDelegateActions}
      onTaskCheck={onTaskCheck}
      onCollapsedChange={setCollapsed}
      onTaskCreate={readonly ? undefined : handleCreate}
      onTaskUpdate={readonly ? undefined : handleUpdate}
      onTaskMove={movable ? handleMove : undefined}
      onTaskSelect={handleOpen}
    >
      <Panel.Root role={role}>
        {showFilter && (
          <Panel.Header>
            <Toolbar.Root inactive={!hasAttention}>{filterRow}</Toolbar.Root>
          </Panel.Header>
        )}
        <Panel.Body>
          {/* Fills the body (no flex container, so growing alone would not bound it): rows scroll inside it. */}
          <TaskList.Viewport classNames='dx-expand'>
            <TaskList.Content />
          </TaskList.Viewport>
        </Panel.Body>
        {/* Framed as the chat prompt is, in a box of its own surface. Padded on the block axis only, and ringed
            rather than bordered, because either one on the inline axis would inset the pane's grid from the rows'
            and its fields would no longer sit under the columns they edit. */}
        {!readonly && showEditor && (
          <Panel.Footer classNames='py-2 dx-grow bg-base-surface'>
            <TaskList.Editor
              createOnly
              showDescription
              acceptFiles={!!attachFile}
              descriptionExtensions={descriptionExtensions}
              classNames='py-2 dx-group-surface ring-1 ring-inset ring-separator-subtle rounded-sm'
              placeholder={t('task-create.placeholder')}
            />
          </Panel.Footer>
        )}
      </Panel.Root>
    </TaskList.Root>
  );
};

TaskSetArticle.displayName = 'TaskSetArticle';

/**
 * Which branches are open, held in {@link TaskSetView.aspect} as task id → open. The list speaks in
 * collapsed ids, so a change is written as the ids that entered (closed) or left (opened) the set,
 * and every other entry is kept as it was.
 */
const useTaskSetExpanded = (contextId: string) => {
  const { expanded } = useViewState(TaskSetView.aspect, contextId);
  const { update } = useViewStateActions(TaskSetView.aspect, contextId);
  const collapsed = useMemo<ReadonlySet<string>>(
    () =>
      new Set(
        Object.entries(expanded ?? {})
          .filter(([, open]) => !open)
          .map(([id]) => id),
      ),
    [expanded],
  );

  const setCollapsed = useCallback(
    (next: ReadonlySet<string>) =>
      update((view) => {
        const map = { ...view.expanded };
        for (const id of next) {
          map[id] = false;
        }
        // Read from the stored map rather than the render's set, so two changes before a render compose.
        for (const [id, open] of Object.entries(view.expanded ?? {})) {
          if (!open && !next.has(id)) {
            map[id] = true;
          }
        }
        return { ...view, expanded: map };
      }),
    [update],
  );

  return { collapsed, setCollapsed };
};

/**
 * The set's filter query, persisted in {@link TaskSetView.aspect} (see `usePersistentQuery`).
 */
const useFilterQuery = (
  contextId: string,
  editorRef: RefObject<EditorController | null>,
): [string, PersistentQuerySetter] => {
  const [query, setQuery] = usePersistentQuery(TaskSetView.aspect, contextId, editorRef);
  const { update } = useViewStateActions(TaskSetView.aspect, contextId);

  // A status choice stored as its own field, before the query carried it, is written into the query
  // once and the field dropped, so upgrading keeps what the reader had hidden.
  useEffect(() => {
    update(({ statuses, ...view }) =>
      statuses === undefined ? view : { ...view, query: foldStatuses(view.query, statuses) },
    );
  }, [update]);

  return [query, setQuery];
};

/**
 * The checked rows, as the multi-selection `react-ui-attention` holds for this set.
 *
 * Keyed by the task set's object id, not by the attendable: two task lists on one deck would
 * otherwise share a selection. The set lives in view state rather than in the article because the
 * host's toolbar reads it too — neither the rows nor the toolbar owns it.
 *
 * Offered only when a plugin contributes a {@link TasksCapabilities.TaskAction}: the checkbox marks
 * which rows an action will act on, so with nothing to act on it is an affordance that does nothing.
 */
const useCheckedTasks = (taskSet: TaskSet.TaskSet, readonly: boolean) => {
  const actions = Hooks.useCapabilities(TasksCapabilities.TaskAction);
  const ids = useSelection(taskSet.id, 'multi');
  const { toggle } = useSelectionActions(taskSet.id);
  const checked = useMemo(() => new Set(ids), [ids]);
  const handleTaskCheck = useCallback((task: Task.Task) => toggle(task.id), [toggle]);

  return !readonly && actions.length > 0
    ? { checked, onTaskCheck: handleTaskCheck }
    : { checked: undefined, onTaskCheck: undefined };
};

/**
 * The set's whole tree via transitive `childOf` — every task's ECHO parent is its holder, the set or a
 * parent task — in tree pre-order: roots in `tasks` order, each followed by its `subtasks`. The query
 * re-emits on membership changes only, never on a member's edit — `TaskList` rows subscribe themselves.
 */
const useTasks = (taskSet: TaskSet.TaskSet): readonly Task.Task[] => {
  const atom = useMemo(() => {
    const query = Obj.getDatabase(taskSet)?.query(Filter.and(Filter.type(Task.Task), Filter.childOf(taskSet)));
    return Atom.make((get): readonly Task.Task[] => {
      const tasks: readonly Task.Task[] = query ? get(query.atom) : [];
      // Subscribes each list that orders the tree; a move always rewrites one of them.
      tasks.forEach((task) => get(Obj.atomProperty(task, 'subtasks')));
      return Task.orderTree(tasks, get(Obj.atomProperty(taskSet, 'tasks')) ?? []);
    });
  }, [taskSet]);

  return useAtomValue(atom);
};

type ArrangeOptions = {
  filter: Filter.Any | undefined;
  statuses: readonly Task.Status[] | undefined;
  milestone: string | undefined;
  sort: TaskSetView.Sort;
  group: TaskSetView.GroupField;
  /** Namespace of the group labels for tasks with no value. */
  ns: string;
};

/**
 * The tasks the toolbar keeps (see `filterTasks`), in the order it asks for, and partitioned into
 * its groups. Read through atoms so an edit re-runs all three: a title edited in a row can change
 * whether it matches, and a priority changed in a row moves it under a priority sort or grouping.
 */
const useArrangedTasks = (
  taskSet: TaskSet.TaskSet,
  tasks: readonly Task.Task[],
  { filter, statuses, milestone, sort, group, ns }: ArrangeOptions,
): { tasks: readonly Task.Task[]; groups?: TaskGroup[] } => {
  // A set, so the match is a lookup per task rather than a scan of the status list, and one the
  // atom below can depend on by identity.
  const statusSet = useMemo(() => statuses && new Set(statuses), [statuses]);
  const atom = useMemo(
    () =>
      Atom.make((get): { tasks: readonly Task.Task[]; groups?: TaskGroup[] } => {
        // Subscribed per task, so an edit that changes whether a row matches re-runs the filter
        // without a whole-list subscription.
        // The whole object, not the fields the text search reads: a filter can name any property
        // (`status:`, `priority:`) or the task's tags, and a property-level subscription would miss
        // every term but the ones listed here.
        tasks.forEach((task) => get(Obj.atom(task)));
        const sorted = sortTasks(filterTasks(tasks, { filter, statuses: statusSet, milestone }), sort);
        if (group === 'none') {
          return { tasks: sorted };
        }
        // The set's milestone sequence orders the milestone groups.
        get(Obj.atomProperty(taskSet, 'milestones'));
        const milestones = group === 'milestone' ? TaskSet.resolveMilestones(taskSet) : [];
        return { tasks: sorted, groups: groupTasks(sorted, group, { milestones, ns }) };
      }),
    [taskSet, tasks, filter, statusSet, milestone, sort, group, ns],
  );

  return useAtomValue(atom);
};

const useMilestones = (taskSet: TaskSet.TaskSet): readonly Milestone.Milestone[] => {
  const atom = useMemo(
    () =>
      Atom.make((get) => {
        get(Obj.atomProperty(taskSet, 'milestones'));
        return TaskSet.resolveMilestones(taskSet);
      }),
    [taskSet],
  );
  return useAtomValue(atom);
};

/** Tag registry keyed by the `Tag` object's uri — the id space `#tag` terms and `meta.tags` share. */
const useTagMap = (db: Database.Database | undefined): Tag.Map => {
  const tags = useQuery(db, Filter.type(Tag.Tag));
  return useMemo(
    () =>
      tags.reduce<Tag.Map>((acc, tag) => {
        acc[Obj.getURI(tag).toString()] = tag;
        return acc;
      }, {}),
    [tags],
  );
};
