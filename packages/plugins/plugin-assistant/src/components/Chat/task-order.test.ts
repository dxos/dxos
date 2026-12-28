//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Steps } from '@dxos/assistant';
import { Ref } from '@dxos/echo';
import { type TaskNode, type TaskStep, buildTaskForest } from '@dxos/react-ui-task';
import { Task } from '@dxos/types';

import { FINISHED_SHOWN_MS, arrangeTasks, nextHiddenAt } from './task-order.ts';

const NOW = Date.parse('2026-01-01T12:00:00.000Z');
const LONG_AGO = NOW - FINISHED_SHOWN_MS;

const step = (id: string, status: Task.Status, parent?: string): TaskStep => ({
  id,
  title: id,
  status,
  ...(parent ? { parent } : {}),
});

/** Every row's title, indented by depth. */
const outline = ({ children }: TaskNode, depth = 0): string[] =>
  children.flatMap((node) => [
    `${'  '.repeat(depth)}${node.task?.title ?? node.step?.title}`,
    ...outline(node, depth + 1),
  ]);

describe('arrangeTasks', () => {
  test('orders finished, in progress, other and not started, each in the order it had', ({ expect }) => {
    const statuses: Task.Status[] = [
      'todo',
      'blocked',
      'started',
      'done',
      'backlog',
      'review',
      'failed',
      'started',
      'cancelled',
      'duplicate',
    ];
    const root = buildTaskForest(
      [],
      statuses.map((status, index) => step(`${index}-${status}`, status)),
    );
    const before = outline(root);
    expect(outline(arrangeTasks({}, NOW)(root))).toEqual([
      '3-done',
      '6-failed',
      '8-cancelled',
      '9-duplicate',
      '2-started',
      '7-started',
      '1-blocked',
      '5-review',
      '0-todo',
      '4-backlog',
    ]);
    expect(outline(root)).toEqual(before);
  });

  test('orders tasks with the steps beside them, and each level by itself', ({ expect }) => {
    const later = Task.make({ title: 'later', status: 'todo' });
    const draft = Task.make({ title: 'draft', status: 'done' });
    const post = Task.make({ title: 'post', status: 'started', subtasks: [Ref.make(later), Ref.make(draft)] });
    const untitled = Task.make({ title: 'no status' });
    const root = buildTaskForest([untitled, post, later, draft], [step('s1', 'started', post.id), step('s2', 'done')]);
    expect(outline(arrangeTasks({}, NOW)(root))).toEqual(['s2', 'post', '  draft', '  s1', '  later', 'no status']);
  });

  test.for(['started', 'todo'] as const)(
    'shows a task finished with no dated entry in its log, long after it was recorded as %s',
    (status, { expect }) => {
      const task = Task.make({ title: 'finished', status: 'done' });
      const view: Steps.View = {
        steps: [],
        tasks: [{ id: task.id, status }],
        timings: status === 'started' ? { [task.id]: { spent: 0, since: LONG_AGO } } : {},
        changed: { [task.id]: LONG_AGO },
      };
      const { changed } = Steps.withTasks(view, [task]);
      expect(outline(arrangeTasks(changed, NOW)(buildTaskForest([task], [])))).toEqual(['finished']);
    },
  );

  test('leaves out what finished ten minutes ago, and nothing else', ({ expect }) => {
    const root = buildTaskForest(
      [],
      [step('old', 'done'), step('recent', 'done'), step('undated', 'done'), step('open', 'started')],
    );
    const changed = { old: LONG_AGO, recent: LONG_AGO + 1, open: LONG_AGO };
    expect(outline(arrangeTasks(changed, NOW)(root))).toEqual(['recent', 'undated', 'open']);
    expect(outline(arrangeTasks(changed, NOW + 1)(root))).toEqual(['undated', 'open']);
  });

  test('keeps a finished parent while something beneath it shows', ({ expect }) => {
    const root = buildTaskForest(
      [],
      [
        step('parent', 'done'),
        step('child', 'todo', 'parent'),
        step('over', 'done'),
        step('done child', 'done', 'over'),
      ],
    );
    const changed = { 'parent': LONG_AGO, 'over': LONG_AGO, 'done child': LONG_AGO };
    expect(outline(arrangeTasks(changed, NOW)(root))).toEqual(['parent', '  child']);
  });
});

describe('nextHiddenAt', () => {
  test('is the earliest time after now at which a finished item leaves', ({ expect }) => {
    const items = [step('gone', 'done'), step('next', 'failed'), step('last', 'done'), step('open', 'started')];
    const changed = { gone: LONG_AGO, next: NOW - 60_000, last: NOW, open: NOW - 120_000 };
    expect(nextHiddenAt(items, changed, NOW)).toBe(NOW - 60_000 + FINISHED_SHOWN_MS);
    expect(nextHiddenAt(items, changed, NOW + FINISHED_SHOWN_MS)).toBeUndefined();
  });
});
