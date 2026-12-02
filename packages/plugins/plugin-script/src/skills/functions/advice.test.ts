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

  test('names each part of the recommended shape a script over a feed leaves out', () => {
    const recount = `
      const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      yield* Stream.fromIterable(messages).pipe(Stage.map('sender', toSender), Pipeline.run({ sink }));
    `;
    expect(adviseScript(recount)).toMatch(/reads the whole feed on every run/);
    expect(adviseScript(recount)).not.toMatch(/processes the items by hand/);

    const loop = `
      const begin = Annotation.get(sheet, Feed.CursorAnnotation).pipe(Option.getOrElse(() => Feed.START));
      const messages = yield* Feed.query(feed, Filter.feedCursor({ begin })).run;
      for (const message of messages) { counts[message.sender.email] += 1; }
      const cursor = Feed.getCursor(messages.at(-1));
    `;
    expect(adviseScript(loop)).toMatch(/processes the items by hand/);
    expect(adviseScript(loop)).not.toMatch(/whole feed/);
  });
});
