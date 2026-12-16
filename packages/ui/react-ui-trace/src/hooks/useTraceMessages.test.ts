//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import * as Trace from '@dxos/compute/Trace';
import { Database, Feed, Obj } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';

import { traceMessagesQuery } from './useTraceMessages.ts';

const MESSAGES = 30;

/** A trace feed holding `count` messages whose pids record their append order. */
const makeTraceFeed = Effect.fnUntraced(function* (count: number) {
  const feed = yield* Database.add(Feed.make());
  yield* Feed.append(
    feed,
    Array.from({ length: count }, (_, index) =>
      Obj.make(Trace.Message, {
        meta: { pid: `p${index}` },
        isEphemeral: false,
        events: [{ type: 'test', timestamp: index, data: {} }],
      }),
    ),
  );
  yield* Database.flush();
  return feed;
});

describe('traceMessagesQuery', () => {
  it.effect(
    'reads every message without a limit',
    Effect.fnUntraced(function* ({ expect }) {
      const feed = yield* makeTraceFeed(MESSAGES);
      const messages = yield* Database.query(traceMessagesQuery([feed])).run;
      expect(messages).toHaveLength(MESSAGES);
    }, Effect.provide(TestDatabaseLayer())),
  );

  it.effect(
    'reads only the newest messages with a limit',
    Effect.fnUntraced(function* ({ expect }) {
      const feed = yield* makeTraceFeed(MESSAGES);
      const messages = yield* Database.query(traceMessagesQuery([feed], { limit: 10 })).run;
      expect(messages.map((message) => message.meta.pid).sort()).toEqual(
        Array.from({ length: 10 }, (_, index) => `p${MESSAGES - 10 + index}`).sort(),
      );
    }, Effect.provide(TestDatabaseLayer())),
  );
});
