//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { describe, expect, test } from 'vitest';

import { FeedTraceSink } from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Budget from '@dxos/compute/Budget';
import * as Trace from '@dxos/compute/Trace';
import { Database, DXN, Feed, Obj, Ref, Type } from '@dxos/echo';
import { Task } from '@dxos/types';

import { budgetState, toolCallLines, traceLedger } from './ledger.ts';

/** Stands in for a chat: its feed is what an operation invoked for it names as its session. */
const Conversation = Type.makeObject(DXN.make('com.example.type.conversation', '0.1.0'))(
  Schema.Struct({ feed: Ref.Ref(Feed.Feed) }),
);

const TestLayer = Layer.empty.pipe(
  Layer.provideMerge(Trace.testTraceService()),
  Layer.provideMerge(FeedTraceSink.layerLiveWithDirectSink),
  Layer.provideMerge(TestDatabaseLayer({ types: [Task.Task, Feed.Feed, Conversation] })),
);

/** A priced call as the metered broker writes it. */
const serviceCall = (
  props: Pick<Trace.PayloadType<typeof Trace.ServiceCall>, 'service' | 'costUsd'> & {
    toolCallId: string;
    subject: string;
  },
) => Trace.write(Trace.ServiceCall, { method: 'run', start: 1, end: 2, ...props });

describe('trace ledger', () => {
  test('the aspects derive a call’s, a run’s and a session’s spend from the trace feed', async () => {
    await Effect.gen(function* () {
      const { db } = yield* Database.Service;
      // Stands in for the session: spend is matched by the subject's URI, whatever its type.
      const session = db.add(Task.make({ title: 'Chat' }));
      Budget.set(session, { limitUsd: 2 });
      const subject = Obj.getURI(session);

      yield* serviceCall({ service: 'apify/maps', costUsd: 0.1, toolCallId: 'tc-1', subject });
      yield* serviceCall({ service: 'apify/maps', costUsd: 0.05, toolCallId: 'tc-1', subject });
      yield* serviceCall({ service: 'cloudflare-ai/video', costUsd: 0.36, toolCallId: 'tc-2', subject });
      // Another session's call counts for neither this session nor these rows.
      yield* serviceCall({ service: 'apify/maps', costUsd: 9, toolCallId: 'tc-3', subject: 'other' });
      yield* Trace.write(Trace.StatusUpdate, { message: 'not a cost' });
      yield* FeedTraceSink.flush();
      yield* Database.flush();

      const registry = Registry.make();
      const ledger = traceLedger(db);
      const unmount = registry.mount(ledger);
      yield* Effect.addFinalizer(() => Effect.sync(unmount));
      // The feed is read through queries that answer asynchronously.
      while (registry.get(ledger).length < 4) {
        yield* Effect.sleep('20 millis');
      }

      const sum = (lines: readonly Budget.Line[]) => lines.reduce((total, line) => total + line.costUsd, 0);
      const row = registry.get(toolCallLines(ledger, ['tc-1']));
      expect(row.map(({ service, calls }) => [service, calls])).toEqual([['apify/maps', 2]]);
      expect(sum(row)).toBeCloseTo(0.15);
      const run = registry.get(toolCallLines(ledger, ['tc-1', 'tc-2']));
      expect(run.map(({ service }) => service)).toEqual(['cloudflare-ai/video', 'apify/maps']);
      expect(sum(run)).toBeCloseTo(0.51);

      const { budget, status } = registry.get(budgetState(session, ledger));
      expect(budget).toEqual({ limitUsd: 2 });
      expect(status.spentUsd).toBeCloseTo(0.51);
      expect(status.level).toBe('ok');
    }).pipe(Effect.scoped, Effect.provide(TestLayer), Effect.timeout('20 seconds'), Effect.runPromise);
  }, 30_000);

  test('a chat’s spend includes calls made for its feed', async () => {
    await Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make({ name: 'chat' }));
      const chat = db.add(Obj.make(Conversation, { feed: Ref.make(feed) }));
      yield* serviceCall({ service: 'apify/maps', costUsd: 0.04, toolCallId: 'tc-1', subject: Obj.getURI(chat) });
      yield* serviceCall({ service: 'studio/video', costUsd: 0.06, toolCallId: 'tc-2', subject: Obj.getURI(feed) });
      yield* FeedTraceSink.flush();
      yield* Database.flush();

      const registry = Registry.make();
      const ledger = traceLedger(db);
      const unmount = registry.mount(ledger);
      yield* Effect.addFinalizer(() => Effect.sync(unmount));
      while (registry.get(ledger).length < 2) {
        yield* Effect.sleep('20 millis');
      }
      expect(registry.get(budgetState(chat, ledger)).status.spentUsd).toBeCloseTo(0.1);
    }).pipe(Effect.scoped, Effect.provide(TestLayer), Effect.timeout('20 seconds'), Effect.runPromise);
  }, 30_000);
});
