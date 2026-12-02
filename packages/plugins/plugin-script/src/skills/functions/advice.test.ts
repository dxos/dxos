//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { FILE_FOLLOW_UPS } from '../examples/index.ts';
import { adviseScript } from './advice.ts';

describe('adviseScript', () => {
  test('says nothing about a script over a feed written the recommended way', () => {
    expect(adviseScript(FILE_FOLLOW_UPS)).toBeUndefined();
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
});
