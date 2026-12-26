//
// Copyright 2026 DXOS.org
//

import * as Registry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import { Task } from '@dxos/types';

import { type TaskStep, formatTime } from './steps.ts';
import {
  TASK_TREE_ROOT_ID,
  type TaskNode,
  buildStatusGroups,
  buildTaskForest,
  buildTaskGroups,
  buildTaskTree,
  createTaskTreeModel,
  flattenVisibleTasks,
  taskGroupNodeId,
} from './tree-model.ts';

describe('buildTaskForest', () => {
  test('builds the tree the walk describes, not the array order', ({ expect }) => {
    const { tasks } = fixture();
    const root = buildTaskForest(tasks);
    expect(root.id).toEqual(TASK_TREE_ROOT_ID);
    expect(titles(root)).toEqual(['a', 'b']);
    expect(titles(root.children[0])).toEqual(['a1', 'a2']);
    expect(titles(root.children[0].children[0])).toEqual(['a1x']);
  });

  test('a parent outside the list reads as a root', ({ expect }) => {
    const orphan = Task.make({ title: 'orphan', status: 'todo' });
    Task.make({ title: 'gone', subtasks: [Ref.make(orphan)] });
    expect(titles(buildTaskForest([orphan]))).toEqual(['orphan']);
  });

  test('a parent cycle terminates rather than hanging', ({ expect }) => {
    const { one, two } = cycle();
    // A malformed set: each is the other's parent, so neither is a root,
    // which renders nothing rather than looping.
    expect(count(buildTaskForest([one, two]))).toEqual(0);
  });
});

describe('steps', () => {
  const step = (id: string, parent?: string): TaskStep => ({
    id,
    title: id,
    status: 'todo',
    ...(parent ? { parent } : {}),
  });

  /** Every row's id by depth, tasks named by title. */
  const outline = (nodes: readonly TaskNode[], depth = 0): string[] =>
    nodes.flatMap((node) => [
      `${'  '.repeat(depth)}${node.task?.title ?? node.step?.title}`,
      ...outline(node.children, depth + 1),
    ]);

  test('steps nest under tasks and steps, after the sub-tasks, and the rest are roots', ({ expect }) => {
    const { a, a2, tasks } = fixture();
    const steps = [step('s1', a.id), step('s2', 's1'), step('s3', a2.id), step('s4'), step('s5', 'gone')];
    expect(outline(buildTaskForest(tasks, steps).children)).toEqual([
      'a',
      '  a1',
      '    a1x',
      '  a2',
      '    s3',
      '  s1',
      '    s2',
      'b',
      's4',
      's5',
    ]);
  });

  test('a step cycle terminates rather than hanging', ({ expect }) => {
    expect(outline(buildTaskForest([], [step('s1', 's2'), step('s2', 's1'), step('s3')]).children)).toEqual(['s3']);
  });

  test('an anchor shows only the subtree at a task or a step', ({ expect }) => {
    const { a, tasks } = fixture();
    const steps = [step('s1', a.id), step('s2', 's1'), step('s3', 's2'), step('s4')];
    expect(outline(buildTaskTree(tasks, { steps, anchor: 's2' }).children)).toEqual(['s2', '  s3']);
    expect(outline(buildTaskTree(tasks, { steps, anchor: a.id }).children)).toHaveLength(7);
    expect(outline(buildTaskTree(tasks, { steps, anchor: 'gone' }).children)).toEqual([]);
  });

  test('time is shown in two units at most', ({ expect }) => {
    expect([999, 42_000, 245_000, 7_800_000].map(formatTime)).toEqual(['0s', '42s', '4m 5s', '2h 10m']);
  });
});

describe('flattenVisibleTasks', () => {
  test('reads the tree in row order, not the array', ({ expect }) => {
    const { tasks } = fixture();
    expect(flattenVisibleTasks(buildTaskForest(tasks)).map(({ title }) => title)).toEqual([
      'a',
      'a1',
      'a1x',
      'a2',
      'b',
    ]);
  });

  test('a collapsed task hides its descendants but keeps its own row', ({ expect }) => {
    const { a1, tasks } = fixture();
    expect(flattenVisibleTasks(buildTaskForest(tasks), new Set([a1.id])).map(({ title }) => title)).toEqual([
      'a',
      'a1',
      'a2',
      'b',
    ]);
  });

  test('a parent cycle flattens short rather than hanging', ({ expect }) => {
    const { one, two } = cycle();
    // A malformed set: each is the other's parent, so neither is a root.
    expect(flattenVisibleTasks(buildTaskForest([one, two]))).toEqual([]);
  });
});

describe('createTaskTreeModel', () => {
  test('topology comes from parent edges, sibling order from subtasks', ({ expect }) => {
    const registry = Registry.make();
    const { a, a1, tasks } = fixture();
    const model = createTaskTreeModel(tasks);

    expect(registry.get(model.childIds())).toEqual([a.id, tasks[2].id]);
    expect(registry.get(model.childIds(a.id))).toEqual([a1.id, tasks[3].id]);
    expect(registry.get(model.childIds(a1.id))).toEqual([tasks[4].id]);
  });

  test('props carry the task title, and branches declare their children', ({ expect }) => {
    const registry = Registry.make();
    const { a, a1, tasks } = fixture();
    const model = createTaskTreeModel(tasks);

    const branch = registry.get(model.itemProps([TASK_TREE_ROOT_ID, a.id]));
    expect(branch.label).toEqual('a');
    expect(branch.parentOf).toEqual([a1.id, tasks[3].id]);

    const leaf = registry.get(model.itemProps([TASK_TREE_ROOT_ID, tasks[2].id]));
    expect(leaf.label).toEqual('b');
    expect(leaf.parentOf).toBeUndefined();
  });

  test('open by default; collapsed ids seed closed', ({ expect }) => {
    const registry = Registry.make();
    const { a, a1, tasks } = fixture();
    const model = createTaskTreeModel(tasks, { collapsed: new Set([a1.id]) });

    expect(registry.get(model.itemOpen([TASK_TREE_ROOT_ID, a.id]))).toEqual(true);
    expect(registry.get(model.itemOpen([TASK_TREE_ROOT_ID, a.id, a1.id]))).toEqual(false);
  });

  test('a task appears at exactly one path, so id-keyed collapse is unambiguous', ({ expect }) => {
    const { a1, tasks } = fixture();
    const paths: string[][] = [];
    const walk = (node: { id: string; children: any[] }, path: string[]): void => {
      const next = [...path, node.id];
      if (node.id === a1.id) {
        paths.push(next);
      }
      node.children.forEach((child) => walk(child, next));
    };
    walk(buildTaskForest(tasks), []);
    expect(paths).toHaveLength(1);
  });
});

describe('buildStatusGroups', () => {
  test('one group per non-empty status, in the order given', ({ expect }) => {
    const tasks = [
      Task.make({ title: 'a', status: 'todo' }),
      Task.make({ title: 'b', status: 'done' }),
      Task.make({ title: 'c', status: 'todo' }),
    ];
    const root = buildStatusGroups(tasks, ['done', 'todo', 'cancelled']);
    expect(root.children.map((group) => group.status)).toEqual(['done', 'todo']);
    expect(root.children[1].children.map((child) => child.task?.title)).toEqual(['a', 'c']);
  });

  test('a task with no status counts as todo', ({ expect }) => {
    const root = buildStatusGroups([Task.make({ title: 'a' })], ['todo']);
    expect(root.children[0].children).toHaveLength(1);
  });

  test('groups are flat — a sub-task sits in its own status, not under its parent', ({ expect }) => {
    const { a, a1, tasks } = fixture();
    const root = buildStatusGroups(tasks, ['todo']);
    const titles = root.children[0].children.map((child) => child.task?.title);
    expect(titles).toContain(a.title);
    expect(titles).toContain(a1.title);
    expect(root.children[0].children.every((child) => child.children.length === 0)).toBe(true);
  });

  test('a group renders as a section header rather than a row', ({ expect }) => {
    const registry = Registry.make();
    const tasks = [Task.make({ title: 'a', status: 'todo' })];
    const model = createTaskTreeModel(tasks, { groupByStatus: ['todo'] });
    const group = registry.get(model.itemProps([TASK_TREE_ROOT_ID, 'status:todo']));
    expect(group.disposition).toEqual('group');
    // A header is not a row, so it carries no row test id.
    expect(group.testId).toBeUndefined();
  });
});

describe('buildTaskGroups', () => {
  test('one header per non-empty group, carrying its count, in the order given', ({ expect }) => {
    const { a, a1, b } = fixture();
    const root = buildTaskGroups([
      { id: 'mine', label: 'Mine', tasks: [a, a1] },
      { id: 'empty', label: 'Empty', tasks: [] },
      { id: 'theirs', label: 'Theirs', tasks: [b] },
    ]);
    expect(root.children.map((group) => group.id)).toEqual([
      taskGroupNodeId({ id: 'mine' }),
      taskGroupNodeId({ id: 'theirs' }),
    ]);
    expect(root.children.map((group) => group.group?.count)).toEqual([2, 1]);
  });

  test('keeps the hierarchy within a group, and roots a sub-task whose parent is elsewhere', ({ expect }) => {
    const { a, a1, a1x, a2, b } = fixture();
    const root = buildTaskGroups([
      { id: 'one', label: 'One', tasks: [a, a1, a2] },
      { id: 'two', label: 'Two', tasks: [b, a1x] },
    ]);
    expect(titles(root.children[0])).toEqual(['a']);
    expect(titles(root.children[0].children[0])).toEqual(['a1', 'a2']);
    expect(titles(root.children[1])).toEqual(['b', 'a1x']);
  });

  test('flat within a group when not hierarchical', ({ expect }) => {
    const { a, a1 } = fixture();
    const root = buildTaskGroups([{ id: 'one', label: 'One', tasks: [a, a1] }], false);
    expect(titles(root.children[0])).toEqual(['a', 'a1']);
  });

  test('a header is a collapsible branch, and collapsing it hides its rows', ({ expect }) => {
    const registry = Registry.make();
    const { a, b, tasks } = fixture();
    const groups = [
      { id: 'one', label: 'One', tasks: [a] },
      { id: 'two', label: 'Two', tasks: [b] },
    ];
    const header = taskGroupNodeId(groups[0]);
    const model = createTaskTreeModel(tasks, { groups, collapsed: new Set([header]) });
    const props = registry.get(model.itemProps([TASK_TREE_ROOT_ID, header]));
    expect(props.disposition).toBeUndefined();
    expect(props.label).toEqual('One');
    expect(props.parentOf).toEqual([a.id]);
    expect(registry.get(model.itemOpen([TASK_TREE_ROOT_ID, header]))).toEqual(false);
    expect(flattenVisibleTasks(buildTaskGroups(groups), new Set([header])).map(({ title }) => title)).toEqual(['b']);
  });
});

const fixture = () => {
  const a1x = Task.make({ title: 'a1x', status: 'todo' });
  const a1 = Task.make({ title: 'a1', status: 'todo', subtasks: [Ref.make(a1x)] });
  const a2 = Task.make({ title: 'a2', status: 'todo' });
  const a = Task.make({ title: 'a', status: 'todo', subtasks: [Ref.make(a1), Ref.make(a2)] });
  const b = Task.make({ title: 'b', status: 'todo' });
  return { a, a1, a1x, a2, b, tasks: [a, a1, b, a2, a1x] };
};

/** Two tasks each listing the other, so each is the other's parent. */
const cycle = () => {
  const two = Task.make({ title: 'two', status: 'todo' });
  const one = Task.make({ title: 'one', status: 'todo', subtasks: [Ref.make(two)] });
  Obj.update(two, (two) => {
    two.subtasks?.push(Ref.make(one));
  });
  return { one, two };
};

const titles = (node: { children: { task?: { title?: string } }[] }): (string | undefined)[] =>
  node.children.map((child) => child.task?.title);

const count = (node: { children: any[] }): number =>
  node.children.reduce((total, child) => total + count(child), node.children.length);
