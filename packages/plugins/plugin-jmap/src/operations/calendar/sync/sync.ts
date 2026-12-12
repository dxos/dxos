//
// Copyright 2026 DXOS.org
//

import { addDays } from 'date-fns';
import * as Effect from 'effect/Effect';

import * as Progress from '@dxos/app-toolkit/Progress';
import type * as Trace from '@dxos/compute/Trace';
import { Database, Feed, Filter, Obj, Query, type Ref } from '@dxos/echo';
import type * as EchoError from '@dxos/echo/Error';
import { type Resolver } from '@dxos/extractor';
import { Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import * as Calendar from '@dxos/plugin-inbox/Calendar';
import { Event } from '@dxos/types';

import { type Calendars } from '#apis';
import { JmapCalendarApi, type JmapCalendarApiError } from '#services';

import { JMAP_DOMAIN } from '../../../constants.ts';
import { JmapSyncTokenExpiredError } from '../../../errors.ts';
import { mapEvent } from '../mapper.ts';

const DEFAULT_SYNC_BACK_DAYS = 30;
const DEFAULT_SYNC_FORWARD_DAYS = 365;
const COMMIT_PAGE_SIZE = 10;

export type SyncCalendarProps = {
  binding: Ref.Ref<Cursor.Cursor>;
  syncBackDays?: number;
  syncForwardDays?: number;
};

const updatedMs = (event: Calendars.RemoteEvent): number => {
  const parsed = event.updated ? Date.parse(event.updated) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};

const isTokenExpired = (error: JmapCalendarApiError): error is JmapSyncTokenExpiredError =>
  error instanceof JmapSyncTokenExpiredError;

/**
 * Runs the calendar sync for one binding, over whichever protocol {@link JmapCalendarApi} serves.
 *
 * - No stored sync position (first run, or a server without deltas): list the `syncBackDays` /
 *   `syncForwardDays` window around today and append events not already in the feed.
 * - A stored position: apply the server delta. Feed events are immutable, so a changed event replaces
 *   its previous copy and a removed or cancelled one is taken out of the feed.
 * - A position the server no longer honours: fall back to the window listing.
 *
 * The position is stored only after every page commits, so a crash replays the same delta.
 */
export const syncCalendar = ({
  binding: bindingRef,
  syncBackDays = DEFAULT_SYNC_BACK_DAYS,
  syncForwardDays = DEFAULT_SYNC_FORWARD_DAYS,
}: SyncCalendarProps): Effect.Effect<
  { newEvents: number },
  JmapCalendarApiError | EchoError.EntityNotFoundError,
  Database.Service | Resolver | JmapCalendarApi | Trace.TraceService
> =>
  Effect.gen(function* () {
    const binding = yield* Database.load(bindingRef);
    if (!Cursor.isExternal(binding)) {
      return { newEvents: 0 };
    }
    const calendar = yield* Database.load(binding.spec.target);
    if (!Calendar.instanceOf(calendar)) {
      return { newEvents: 0 };
    }
    const calendarId = Obj.getKeys(calendar, JMAP_DOMAIN)[0]?.id ?? binding.spec.externalId;
    if (!calendarId) {
      log.warn('calendar binding skipped: no remote calendar id', { binding: binding.id });
      return { newEvents: 0 };
    }
    const feed = yield* Database.load(calendar.feed);
    const options = binding.spec.options ?? {};
    const back = typeof options.syncBackDays === 'number' ? options.syncBackDays : syncBackDays;
    const forward = typeof options.syncForwardDays === 'number' ? options.syncForwardDays : syncForwardDays;

    const api = yield* JmapCalendarApi;
    const storedToken = Cursor.readToken(binding);
    const delta = storedToken
      ? yield* api.listChanges(calendarId, storedToken).pipe(
          Effect.catchIf(isTokenExpired, () => {
            log.info('calendar sync position expired; listing the window again', { calendarId });
            return Effect.succeed(undefined);
          }),
        )
      : undefined;

    const now = new Date();
    const listing = delta
      ? undefined
      : yield* api.listEvents(calendarId, {
          start: addDays(now, -back).toISOString(),
          end: addDays(now, forward).toISOString(),
        });
    const changed = new Map((delta?.changed ?? listing?.events ?? []).map((event) => [event.id, event]));
    const removed = (delta?.removed ?? []).filter((id) => !changed.has(id));
    log('syncing jmap calendar', {
      calendarId,
      protocol: api.protocol,
      mode: delta ? 'delta' : 'window',
      changed: changed.size,
      removed: removed.length,
    });

    // The feed copies of every event this run touches, so a replacement or removal can drop them.
    const touched = [...changed.keys(), ...removed];
    const existing =
      touched.length > 0
        ? yield* Feed.query(
            feed,
            Query.select(
              Filter.foreignKeys(
                Event.Event,
                touched.map((id) => ({ source: JMAP_DOMAIN, id })),
              ),
            ),
          ).run
        : [];
    const existingById = new Map<string, Event.Event[]>();
    for (const item of existing) {
      for (const key of Obj.getKeys(item, JMAP_DOMAIN)) {
        existingById.set(key.id, [...(existingById.get(key.id) ?? []), item]);
      }
    }

    // One run-scoped effect, batched per page by `Cursor.commit`, after the page's appends.
    const dropPrevious: Cursor.CommitEffect = (units) =>
      Feed.remove(
        feed,
        units.flatMap((unit) => existingById.get(unit.foreignId) ?? []),
      );

    const units: Cursor.CommitUnit[] = [];
    for (const event of changed.values()) {
      const present = existingById.has(event.id);
      if (present && !delta) {
        // A window listing re-reads events it already synced; only a delta says one changed.
        continue;
      }
      const mapped = yield* mapEvent(event);
      if (mapped) {
        units.push({
          object: mapped,
          foreignId: event.id,
          key: updatedMs(event),
          commitEffects: present ? [dropPrevious] : [],
        });
      } else if (present) {
        units.push({ foreignId: event.id, key: 0, commitEffects: [dropPrevious] });
      }
    }
    for (const id of removed) {
      if (existingById.has(id)) {
        units.push({ foreignId: id, key: 0, commitEffects: [dropPrevious] });
      }
    }

    const stats: Cursor.Stats = { newMessages: 0 };
    const maxKey = binding.max ? Date.parse(binding.max) : 0;
    const label = Obj.getLabel(calendar);
    yield* Progress.withReporter(
      { key: Progress.createSyncKey(calendar), label: label ? `Syncing ${label}` : 'Syncing calendar' },
      (reporter) =>
        Effect.gen(function* () {
          reporter.total(units.length);
          for (let index = 0; index < units.length; index += COMMIT_PAGE_SIZE) {
            const page = units.slice(index, index + COMMIT_PAGE_SIZE);
            yield* Cursor.commit(page);
            reporter.advance(page.length);
          }
        }).pipe(
          Effect.provide(
            Cursor.layer({
              cursor: binding,
              feed,
              foreignKeySource: JMAP_DOMAIN,
              maxKey: Number.isFinite(maxKey) ? maxKey : 0,
              formatCursor: (key) => new Date(key).toISOString(),
              stats,
            }),
          ),
        ),
    );

    const token = delta?.token ?? listing?.token;
    if (token !== undefined) {
      Cursor.writeSyncState(binding, { token });
    } else if (storedToken !== undefined) {
      Cursor.clearToken(binding);
    }

    // Flush once at the end so the next run's lookups observe this run's writes.
    yield* Database.flush({ indexes: true });
    log('jmap calendar sync complete', { calendarId, newEvents: stats.newMessages });
    return { newEvents: stats.newMessages };
  });
