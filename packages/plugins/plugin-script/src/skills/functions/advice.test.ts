//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { COUNT_EMAILS, FILE_FOLLOW_UPS } from '../examples/index.ts';
import { adviseScript } from './advice.ts';

describe('adviseScript', () => {
  test('says nothing about the example scripts, which are written the recommended way', () => {
    expect(adviseScript(FILE_FOLLOW_UPS)).toBeUndefined();
    expect(adviseScript(COUNT_EMAILS)).toBeUndefined();
  });

  test('advises importing a type or operation the script looks up by DXN as it runs', () => {
    expect(adviseScript(`const Task = yield* Database.resolve('dxn:org.dxos.type.task');`)).toMatch(
      /Import it instead/,
    );
    expect(adviseScript(`yield* Database.query(Filter.type(DXN.make('org.dxos.type.task'))).run;`)).toMatch(
      /Import it instead/,
    );
    expect(adviseScript(`const object = yield* Database.resolve(uri);`)).toBeUndefined();
  });

  test('says nothing about a script that reads no feed', () => {
    expect(adviseScript(`const tasks = yield* Database.query(Filter.type(Task.Task)).run;`)).toBeUndefined();
  });

  test('advises a pipeline for a script over a feed that loops by hand', () => {
    const loop = `
      const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      for (const message of messages) { counts[message.sender.email] += 1; }
    `;
    expect(adviseScript(loop)).toMatch(/processes the items by hand/);
  });

  test('advises loading a task list a script only resolves', () => {
    expect(adviseScript(`const listed = TaskSet.resolveTasks(followUps);`)).toMatch(/TaskSet\.loadTasks/);
    expect(adviseScript(`const listed = yield* TaskSet.loadTasks(followUps);`)).toBeUndefined();
  });
});
