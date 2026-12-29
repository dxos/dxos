//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Obj } from '@dxos/echo';
import { Task } from '@dxos/types';

import * as Steps from './Steps.ts';

const START = Date.parse('2026-01-01T00:00:00.000Z');

/** An event written `seconds` after {@link START}. */
const event = (seconds: number, type: string, data: unknown) =>
  Trajectory.make({
    created: new Date(START + seconds * 1_000).toISOString(),
    payload: { _tag: 'custom', type, visible: false, data },
    sender: { role: 'assistant' },
  });

const step = (seconds: number, id: string, status: Steps.Status, parent?: string) =>
  event(seconds, Steps.EVENT_TYPE, { id, title: id, status, refs: [], ...(parent ? { parent } : {}) });

const task = (seconds: number, id: string, status?: Task.Status) =>
  event(seconds, Steps.TASK_EVENT_TYPE, { id, ...(status ? { status } : {}) });

const fold = (...events: Trajectory.Event[]) => Reducer.run(Steps.reducer, events).state;

/** Seconds spent on `id` by `seconds` after {@link START}. */
const spent = (view: Steps.View, id: string, seconds: number) =>
  view.timings[id] && Steps.elapsed(view.timings[id], START + seconds * 1_000) / 1_000;

describe('Steps', () => {
  test('time counts while a step is started and freezes when it is finished', ({ expect }) => {
    const running = fold(step(0, 's1', 'todo'), step(10, 's1', 'started'));
    expect(spent(running, 's1', 15)).toBe(5);
    expect(spent(running, 's1', 25)).toBe(15);

    for (const status of ['done', 'cancelled', 'failed'] as const) {
      const finished = fold(step(0, 's1', 'todo'), step(10, 's1', 'started'), step(30, 's1', status));
      expect(spent(finished, 's1', 1_000)).toBe(20);
    }
  });

  test('time adds up over the stretches a step was worked on', ({ expect }) => {
    const view = fold(
      step(0, 's1', 'started'),
      step(10, 's1', 'blocked'),
      step(100, 's1', 'started'),
      step(105, 's1', 'done'),
    );
    expect(spent(view, 's1', 1_000)).toBe(15);
  });

  test('a step never started has no time', ({ expect }) => {
    const view = fold(step(0, 's1', 'todo'), step(10, 's1', 'done'));
    expect(view.timings).toEqual({});
  });

  test('a parent runs while any step beneath it does, and overlapping steps count once', ({ expect }) => {
    const view = fold(
      step(0, 's1', 'todo'),
      step(0, 's2', 'started', 's1'),
      step(5, 's3', 'started', 's1'),
      step(10, 's2', 'done', 's1'),
      step(20, 's3', 'done', 's1'),
    );
    expect(spent(view, 's2', 100)).toBe(10);
    expect(spent(view, 's3', 100)).toBe(15);
    expect(spent(view, 's1', 100)).toBe(20);
  });

  test('a status keeps the time it last changed, whatever else of the step does', ({ expect }) => {
    const view = fold(
      step(0, 's1', 'todo'),
      step(10, 's1', 'done'),
      step(50, 's1', 'done', 'other'),
      step(60, 's2', 'todo'),
      task(70, 'T1', 'started'),
      task(80, 'T1', 'done'),
    );
    expect(view.changed).toEqual({ s1: START + 10_000, s2: START + 60_000, T1: START + 80_000 });
  });

  test('a task is timed from its status and from the steps under it', ({ expect }) => {
    const view = fold(
      task(0, 'T1', 'started'),
      step(5, 's1', 'started', 'T1'),
      step(10, 's1', 'done', 'T1'),
      task(30, 'T1', 'done'),
    );
    expect(spent(view, 'T1', 100)).toBe(30);
    expect(spent(view, 's1', 100)).toBe(5);

    const left = fold(task(0, 'T1', 'started'), task(12, 'T1'));
    expect(spent(left, 'T1', 100)).toBe(12);
  });

  test('a task finished while no agent ran is frozen at the date in its log', ({ expect }) => {
    const finished = Task.make({
      title: 'Task',
      status: 'done',
      history: [
        {
          event: 'updated',
          date: new Date(START + 40_000).toISOString(),
          description: 'Status changed from started to done.',
        },
        // A later change of something else is not when it finished.
        { event: 'updated', date: new Date(START + 90_000).toISOString(), description: 'Priority set to high.' },
      ],
    });
    const view = fold(task(0, finished.id, 'started'));
    expect(spent(view, finished.id, 100)).toBe(100);
    expect(spent(Steps.withTasks(view, [finished]), finished.id, 100)).toBe(40);
    expect(Steps.withTasks(view, [finished]).changed).toEqual({ [finished.id]: START + 40_000 });
  });

  test.for([
    { name: 'started, never logged', from: 'started', logged: false, change: undefined },
    { name: 'todo, never logged', from: 'todo', logged: false, change: undefined },
    { name: 'started, logged only then', from: 'started', logged: true, change: undefined },
    { name: 'never recorded, logged as started', from: undefined, logged: true, change: undefined },
    { name: 'started, found later with the old date', from: 'started', logged: true, change: { at: START } },
    {
      name: 'todo, found later with the date it started',
      from: 'todo',
      logged: true,
      change: { at: START + 60_000, dated: false },
    },
  ] as const)(
    'a status set with no entry in the log has no known time ($name)',
    ({ from, logged, change }, { expect }) => {
      const finished = Task.make({
        title: 'Task',
        status: 'done',
        ...(logged
          ? {
              history: [
                {
                  event: 'updated',
                  date: new Date(START).toISOString(),
                  description: 'Status changed from todo to started.',
                },
              ],
            }
          : {}),
      });
      const events = from ? [task(0, finished.id, from)] : [];
      if (change) {
        events.push(event(3_600, Steps.TASK_EVENT_TYPE, { id: finished.id, status: 'done', ...change }));
      }
      const view = Steps.withTasks(fold(...events), [finished]);
      // One found on resume counts from then, so that its row does leave in the end.
      expect(view.changed).toEqual(change ? { [finished.id]: START + 3_600_000 } : {});
      expect(view.timings).toEqual(from === 'started' ? { [finished.id]: { spent: 0 } } : {});
    },
  );

  test('a task done again while no agent ran changed at its last completion', ({ expect }) => {
    const again = Task.make({ title: 'Task', status: 'started' });
    const date = (seconds: number) => new Date(START + seconds * 1_000).toISOString();
    Task.setStatus(again, 'done', { date: date(10) });
    const before = [task(0, again.id, 'started'), task(10, again.id, 'done')];
    const once = fold(...before);
    expect(Steps.withTasks(once, [again])).toBe(once);

    Task.setStatus(again, 'started', { date: date(100) });
    Task.setStatus(again, 'done', { date: date(200) });
    const changed = { [again.id]: START + 200_000 };
    expect(Steps.withTasks(once, [again]).changed).toEqual(changed);

    // An edit of the title is not a completion.
    Task.update(again, { title: 'Renamed' }, { date: date(300) });
    expect(Steps.withTasks(once, [again]).changed).toEqual(changed);

    const found = event(400, Steps.TASK_EVENT_TYPE, { id: again.id, status: 'done', at: START + 200_000 });
    const recorded = fold(...before, found, found, task(500, again.id, 'done'));
    expect(recorded.changed).toEqual(changed);
    expect(recorded.timings).toEqual(once.timings);
    expect(Steps.withTasks(recorded, [again])).toBe(recorded);
  });

  test('goals written before the rename are read as steps', ({ expect }) => {
    const goal = (seconds: number, state: string) =>
      event(seconds, Steps.LEGACY_EVENT_TYPE, { id: 'g1', title: 'Goal', state, refs: [], note: 'Sent.' });
    const view = fold(goal(0, 'active'), goal(7, 'completed'));
    expect(view.steps).toEqual([{ id: 'g1', title: 'Goal', status: 'done', refs: [], note: 'Sent.' }]);
    expect(spent(view, 'g1', 100)).toBe(7);

    // A step update takes over a goal kept under its old id.
    expect(fold(goal(0, 'active'), step(3, 'g1', 'cancelled')).steps.map(({ status }) => status)).toEqual([
      'cancelled',
    ]);
  });

  test('the list shows steps under their task and step, and marks the tasks', ({ expect }) => {
    const parent = Task.make({ title: 'Launch', status: 'started' });
    const { steps } = fold(
      step(0, 's1', 'started', parent.id),
      step(0, 's2', 'todo', 's1'),
      step(0, 's3', 'todo'),
      step(0, 's4', 'todo', 'missing'),
    );
    expect(Steps.format(steps, [parent]).split('\n')).toEqual([
      `- task [started] ${Obj.getURI(parent)}: Launch`,
      '  - [started] s1: s1',
      '    - [todo] s2: s2',
      '- [todo] s3: s3',
      '- [todo] s4: s4',
    ]);
  });
});
