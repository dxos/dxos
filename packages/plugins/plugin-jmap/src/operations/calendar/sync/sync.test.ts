//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as Trace from '@dxos/compute/Trace';
import { Database, Feed, Filter, Obj, Query, Ref, Scope } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as InboxResolver from '@dxos/extractor-lib';
import { AccessToken, Connection, Cursor } from '@dxos/link';
import * as Binding from '@dxos/plugin-connector/Binding';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import { TagIndex } from '@dxos/schema';
import { Event, Organization, Person } from '@dxos/types';

import { type CalendarDataset, JmapCalendarApi } from '#services';

import { JMAP_CALENDAR_CONNECTOR_ID, JMAP_DEFAULT_HOST, JMAP_DOMAIN } from '../../../constants.ts';
import { TEST_CALENDAR_ID, generateCalendarDataset, makeRemoteEvent } from '../../../testing/calendar-fixtures.ts';
import { type SyncCalendarProps, syncCalendar } from './sync.ts';

/** Calendar sync against a mocked, protocol-agnostic calendar API, driven through the connection fan-out. */

const TYPES = [
  Calendar.Calendar,
  Event.Event,
  Person.Person,
  Organization.Organization,
  Feed.Feed,
  TagIndex.TagIndex,
  AccessToken.AccessToken,
  Connection.Connection,
  Cursor.Cursor,
];

describe('calendar sync against a mock calendar API', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('an initial sync commits the window and stores the sync position', async ({ expect }) => {
    const now = new Date();
    const { db, calendar, connection, binding } = await seedCalendarBinding(builder);
    const dataset = generateCalendarDataset({ count: 4, now, token: 's1' });

    const { newEvents } = await run(db, connection, dataset);

    expect(newEvents).toBe(4);
    const events = await queryFeedEvents(db, calendar);
    expect(events.map((event) => event.title).sort()).toEqual(['Event 0', 'Event 1', 'Event 2', 'Event 3']);
    expect(Cursor.isExternal(binding) && Cursor.readToken(binding)).toBe('s1');
    expect(binding.max).toBeDefined();
  });

  test('events outside the window are not fetched', async ({ expect }) => {
    const now = new Date();
    const { db, calendar, connection } = await seedCalendarBinding(builder);
    const dataset = generateCalendarDataset({ count: 3, now, strideDays: 400 });

    const { newEvents } = await run(db, connection, dataset, { syncBackDays: 30, syncForwardDays: 30 });

    expect(newEvents).toBe(1);
    expect((await queryFeedEvents(db, calendar)).length).toBe(1);
  });

  test('without delta support each run lists the window and appends only new events', async ({ expect }) => {
    const now = new Date();
    const { db, calendar, connection } = await seedCalendarBinding(builder);

    await run(db, connection, generateCalendarDataset({ count: 3, now }));
    const { newEvents } = await run(db, connection, generateCalendarDataset({ count: 4, now }));

    expect(newEvents).toBe(1);
    expect((await queryFeedEvents(db, calendar)).length).toBe(4);
  });

  test('an incremental run applies the delta: adds, replaces changed events, removes deleted ones', async ({
    expect,
  }) => {
    const now = new Date();
    const { db, calendar, connection, binding } = await seedCalendarBinding(builder);
    const initial = generateCalendarDataset({ count: 3, now, token: 's1' });
    await run(db, connection, initial);

    const later = new Date(now.getTime() + 60_000);
    const renamed = { ...makeRemoteEvent(0, { now, updated: later }), title: 'Event 0 (moved)' };
    const added = makeRemoteEvent(9, { now, days: 2, updated: later });
    const cancelled = { ...makeRemoteEvent(2, { now, days: 2, updated: later }), status: 'cancelled' as const };
    const dataset: CalendarDataset = {
      ...initial,
      token: 's3',
      changeLog: [
        { since: 's1', next: 's2', calendarId: TEST_CALENDAR_ID, changed: [renamed, added], removed: ['event-1'] },
        { since: 's2', next: 's3', calendarId: TEST_CALENDAR_ID, changed: [cancelled] },
        // Another calendar's change advances the position but touches nothing here.
        { since: 's3', next: 's3', calendarId: 'other', changed: [makeRemoteEvent(50, { now })] },
      ],
    };

    const { newEvents } = await run(db, connection, dataset);

    // The renamed event and the new one are written; the deleted and cancelled ones are gone.
    expect(newEvents).toBe(2);
    const events = await queryFeedEvents(db, calendar);
    expect(events.map((event) => event.title).sort()).toEqual(['Event 0 (moved)', 'Event 9']);
    expect(events.flatMap((event) => Obj.getKeys(event, JMAP_DOMAIN).map((key) => key.id)).sort()).toEqual([
      'event-0',
      'event-9',
    ]);
    expect(Cursor.isExternal(binding) && Cursor.readToken(binding)).toBe('s3');

    // Re-running from the stored position is a no-op.
    const rerun = await run(db, connection, dataset);
    expect(rerun.newEvents).toBe(0);
    expect((await queryFeedEvents(db, calendar)).length).toBe(2);
  });

  test('a position the server no longer honours falls back to the window listing', async ({ expect }) => {
    const now = new Date();
    const { db, calendar, connection, binding } = await seedCalendarBinding(builder);
    await run(db, connection, generateCalendarDataset({ count: 2, now, token: 'old' }));

    // The server moved on to `fresh` with no change log back to `old`.
    const { newEvents } = await run(db, connection, generateCalendarDataset({ count: 3, now, token: 'fresh' }));

    expect(newEvents).toBe(1);
    expect((await queryFeedEvents(db, calendar)).length).toBe(3);
    expect(Cursor.isExternal(binding) && Cursor.readToken(binding)).toBe('fresh');
  });
});

/** Seeds a Calendar bound to a remote calendar, as `MaterializeJmapCalendarTarget` builds it. */
const seedCalendarBinding = async (builder: EchoTestBuilder) => {
  const { db } = await builder.createDatabase({ types: TYPES });
  const calendar = db.add(
    Calendar.make({ [Obj.Meta]: { keys: [{ source: JMAP_DOMAIN, id: TEST_CALENDAR_ID }] }, name: 'Test' }),
  );
  const accessToken = db.add(AccessToken.make({ source: JMAP_DEFAULT_HOST, token: 'token' }));
  const connection = db.add(
    Connection.make({ connectorId: JMAP_CALENDAR_CONNECTOR_ID, accessToken: Ref.make(accessToken) }),
  );
  const binding = db.add(
    Cursor.makeExternal({ source: Connection.getAccessToken(connection), target: Ref.make(calendar) }),
  );
  await db.flush({ indexes: true });
  return { db, calendar, connection, binding };
};

/** Mirrors the handler: fan out over the connection's bindings, folding per-binding event counts. */
const run = (
  db: Database.Database,
  connection: Connection.Connection,
  dataset: CalendarDataset,
  props: Omit<SyncCalendarProps, 'binding'> = {},
) =>
  EffectEx.runPromise(
    Binding.syncAll({
      connection: Ref.make(connection),
      sync: (binding) => syncCalendar({ binding: Ref.make(binding), ...props }),
    }).pipe(
      Effect.map(({ outputs }) => ({ newEvents: outputs.reduce((total, output) => total + output.newEvents, 0) })),
      Effect.provide(
        Layer.mergeAll(
          JmapCalendarApi.mock(dataset),
          Trace.writerLayerNoop,
          Database.layer(db),
          InboxResolver.Live.pipe(Layer.provide(Database.layer(db))),
        ),
      ),
    ),
  );

const queryFeedEvents = (db: Database.Database, calendar: Calendar.Calendar) => {
  const feed = calendar.feed.target;
  const uri = feed ? Feed.getFeedUri(feed) : undefined;
  if (!uri) {
    throw new Error('calendar feed is not loaded');
  }
  return db.query(Query.select(Filter.type(Event.Event)).from(Scope.feed(uri))).run();
};
