//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import type * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Predicate from 'effect/Predicate';

import { CalDav, type Calendars, Jmap, JmapCalendars } from '#apis';

import {
  type CalDavApiError,
  type JmapApiError,
  JmapAppPasswordRequiredError,
  JmapCredentialInvalidError,
  JmapSyncTokenExpiredError,
} from '../errors.ts';
import { JmapCredentials } from './jmap-credentials.ts';

type Requirements = HttpClient.HttpClient | JmapCredentials;

/** Every failure a calendar request can produce, whichever protocol serves it. */
export type JmapCalendarApiError = JmapApiError | CalDavApiError | JmapSyncTokenExpiredError;

/** Which protocol serves an account's calendars. */
export type CalendarProtocol = 'jmap' | 'caldav';

/**
 * Protocol-agnostic calendar surface. An account whose JMAP session offers calendars is served over
 * JMAP; any other account over CalDAV with its app password. The sync reads only this interface, so
 * it never learns which protocol answered — and a test swaps in {@link JmapCalendarApi.mock}.
 */
export interface JmapCalendarApiService {
  readonly protocol: CalendarProtocol;
  readonly listCalendars: Effect.Effect<readonly Calendars.RemoteCalendar[], JmapCalendarApiError>;
  /** Events overlapping the window, plus the position {@link listChanges} resumes from (if supported). */
  readonly listEvents: (
    calendarId: string,
    window: Calendars.Window,
  ) => Effect.Effect<Calendars.EventListing, JmapCalendarApiError>;
  /** Events changed or removed since `token`; fails with `JmapSyncTokenExpiredError` when it is too old. */
  readonly listChanges: (
    calendarId: string,
    token: string,
  ) => Effect.Effect<Calendars.EventChanges, JmapCalendarApiError>;
}

/** Ids per `CalendarEvent/get`; under the `maxObjectsInGet` every server advertises. */
const GET_BATCH = 100;
/** Ids per `CalendarEvent/query` page. */
const QUERY_PAGE = 256;
/** Changes per `CalendarEvent/changes` round. */
const MAX_CHANGES = 256;

/** Maps a JMAP `cannotCalculateChanges` method error to the resync signal. */
const asTokenExpired = <A, R>(
  effect: Effect.Effect<A, JmapApiError, R>,
): Effect.Effect<A, JmapApiError | JmapSyncTokenExpiredError, R> =>
  effect.pipe(
    Effect.catchIf(
      (error) => error.type === 'cannotCalculateChanges',
      () => Effect.fail(new JmapSyncTokenExpiredError()),
    ),
  );

/** The JMAP Calendars backend for one account. */
const makeJmapBackend = (
  target: JmapCalendars.Target,
  context: Context.Context<Requirements>,
): JmapCalendarApiService => {
  const getEvents = (ids: readonly string[]) =>
    Effect.gen(function* () {
      const events: JmapCalendars.CalendarEvent[] = [];
      for (let index = 0; index < ids.length; index += GET_BATCH) {
        const { list } = yield* JmapCalendars.calendarEventGet(target, ids.slice(index, index + GET_BATCH));
        events.push(...list);
      }
      return events;
    });

  const normalize = (events: readonly JmapCalendars.CalendarEvent[]) =>
    events.map(JmapCalendars.toRemoteEvent).filter(Predicate.isNotUndefined);

  return {
    protocol: 'jmap',
    listCalendars: JmapCalendars.calendarGet(target).pipe(
      Effect.map(({ list }) =>
        list.map((calendar) => ({
          id: calendar.id,
          name: calendar.name ?? calendar.id,
          ...(calendar.description ? { description: calendar.description } : {}),
          ...(calendar.color ? { color: calendar.color } : {}),
        })),
      ),
      Effect.provide(context),
    ),
    listEvents: (calendarId, window) =>
      Effect.gen(function* () {
        // State first: a change landing between it and the query is replayed by the next delta.
        const { state } = yield* JmapCalendars.calendarEventGet(target, []);
        const ids: string[] = [];
        for (let position = 0; ; position += QUERY_PAGE) {
          const page = yield* JmapCalendars.calendarEventQuery(target, {
            calendarId,
            after: window.start,
            before: window.end,
            position,
            limit: QUERY_PAGE,
          });
          ids.push(...page.ids);
          if (page.ids.length < QUERY_PAGE) {
            break;
          }
        }
        const events = normalize(yield* getEvents(ids));
        return { events, ...(state ? { token: state } : {}) };
      }).pipe(Effect.provide(context)),
    listChanges: (calendarId, token) =>
      Effect.gen(function* () {
        const touched = new Set<string>();
        const destroyed = new Set<string>();
        let state = token;
        for (;;) {
          const changes = yield* asTokenExpired(JmapCalendars.calendarEventChanges(target, state, MAX_CHANGES));
          for (const id of [...changes.created, ...changes.updated]) {
            touched.add(id);
            destroyed.delete(id);
          }
          for (const id of changes.destroyed) {
            destroyed.add(id);
            touched.delete(id);
          }
          state = changes.newState;
          if (!changes.hasMoreChanges) {
            break;
          }
        }
        // The delta is account-wide; an event that left this calendar counts as removed from it.
        const fetched = yield* getEvents([...touched]);
        const inCalendar = fetched.filter((event) => event.calendarIds?.[calendarId]);
        const moved = fetched.filter((event) => !event.calendarIds?.[calendarId]).map((event) => event.id);
        return { changed: normalize(inCalendar), removed: [...destroyed, ...moved], token: state };
      }).pipe(Effect.provide(context)),
  };
};

/** The CalDAV backend for one account's calendar home. */
const makeCalDavBackend = (home: string, auth: CalDav.Auth): JmapCalendarApiService => {
  const normalize = (resources: readonly CalDav.Resource[]) =>
    resources
      .map((resource) => CalDav.parseEventResource(resource.href, resource.data))
      .filter(Predicate.isNotUndefined);

  return {
    protocol: 'caldav',
    listCalendars: CalDav.listCalendars(home, auth),
    listEvents: (calendarId, window) =>
      Effect.gen(function* () {
        // Token first: a change landing between it and the query is replayed by the next delta.
        const token = yield* CalDav.getSyncToken(calendarId, auth);
        const resources = yield* CalDav.queryEvents(calendarId, auth, window);
        return { events: normalize(resources), ...(token ? { token } : {}) };
      }),
    listChanges: (calendarId, token) =>
      Effect.gen(function* () {
        const changes = yield* CalDav.syncCollection(calendarId, auth, token);
        const resources = yield* CalDav.multiget(calendarId, auth, changes.changed);
        return { changed: normalize(resources), removed: changes.removed, token: changes.token };
      }),
  };
};

/** In-memory calendars a {@link JmapCalendarApi.mock} serves. */
export interface CalendarDataset {
  readonly protocol?: CalendarProtocol;
  readonly calendars: readonly Calendars.RemoteCalendar[];
  /** Events per calendar id, as they stand at {@link token}. */
  readonly events: Readonly<Record<string, readonly Calendars.RemoteEvent[]>>;
  /** Current sync position; absent means the server offers no deltas. */
  readonly token?: string;
  /** Ordered deltas chaining `since` → `next`. */
  readonly changeLog?: readonly CalendarChangeStep[];
}

/** One delta in a {@link CalendarDataset}'s change log. */
export interface CalendarChangeStep {
  readonly since: string;
  readonly next: string;
  readonly calendarId: string;
  readonly changed?: readonly Calendars.RemoteEvent[];
  readonly removed?: readonly string[];
}

/** Epoch ms bounds of an event; all-day dates read as UTC midnight. */
const boundsOf = (event: Calendars.RemoteEvent): { start: number; end: number } => ({
  start: Date.parse(event.allDay ? `${event.start}T00:00:00Z` : event.start),
  end: Date.parse(event.allDay ? `${event.end}T00:00:00Z` : event.end),
});

export class JmapCalendarApi extends Context.Service<JmapCalendarApi, JmapCalendarApiService>()(
  '@dxos/plugin-jmap/JmapCalendarApi',
) {
  /**
   * Live layer: discovers the JMAP session and serves calendars over JMAP when the session offers
   * them, else over CalDAV with the connection's app password — failing with
   * {@link JmapAppPasswordRequiredError} when there is none.
   */
  static readonly Live: Layer.Layer<
    JmapCalendarApi,
    JmapApiError | CalDavApiError | JmapAppPasswordRequiredError | JmapCredentialInvalidError,
    Requirements
  > = Layer.effect(
    JmapCalendarApi,
    Effect.gen(function* () {
      const context = yield* Effect.context<Requirements>();
      const credentials = yield* JmapCredentials;
      const session = yield* Jmap.getSession;
      const accountId = Jmap.accountFor(session, Jmap.CALENDARS_CAPABILITY);
      if (accountId) {
        return JmapCalendarApi.of(makeJmapBackend({ apiUrl: session.apiUrl, accountId }, context));
      }
      if (!credentials.appPassword) {
        return yield* Effect.fail(new JmapAppPasswordRequiredError());
      }
      const username = credentials.account ?? session.username;
      if (!username) {
        return yield* Effect.fail(
          new JmapCredentialInvalidError({ message: 'CalDAV needs the account email; add it to the connection.' }),
        );
      }
      const auth = { username, password: credentials.appPassword };
      const home = yield* CalDav.resolveHome(credentials.host, auth);
      return JmapCalendarApi.of(makeCalDavBackend(home, auth));
    }),
  );

  /** A CalDAV backend for a known calendar home (tests drive it with a canned `fetch`). */
  static readonly caldav = (home: string, auth: CalDav.Auth): Layer.Layer<JmapCalendarApi> =>
    Layer.succeed(JmapCalendarApi, JmapCalendarApi.of(makeCalDavBackend(home, auth)));

  /**
   * Zero-dependency mock backed by a {@link CalendarDataset}. `listEvents` honours the window by overlap;
   * `listChanges` chains the change log from the given token and fails with
   * `JmapSyncTokenExpiredError` for a token it cannot chain from, as a server past retention does.
   */
  static readonly mock = (dataset: CalendarDataset): Layer.Layer<JmapCalendarApi> =>
    Layer.succeed(
      JmapCalendarApi,
      JmapCalendarApi.of({
        protocol: dataset.protocol ?? 'jmap',
        listCalendars: Effect.succeed(dataset.calendars),
        listEvents: (calendarId, window) =>
          Effect.sync(() => {
            const start = Date.parse(window.start);
            const end = Date.parse(window.end);
            const events = (dataset.events[calendarId] ?? []).filter((event) => {
              const bounds = boundsOf(event);
              return bounds.start < end && Math.max(bounds.end, bounds.start + 1) > start;
            });
            return { events, ...(dataset.token ? { token: dataset.token } : {}) };
          }),
        listChanges: (calendarId, token) =>
          Effect.gen(function* () {
            const latest = dataset.token ?? token;
            const changed = new Map<string, Calendars.RemoteEvent>();
            const removed = new Set<string>();
            let chain = token;
            for (const step of dataset.changeLog ?? []) {
              if (step.since !== chain) {
                continue;
              }
              if (step.calendarId === calendarId) {
                for (const event of step.changed ?? []) {
                  changed.set(event.id, event);
                  removed.delete(event.id);
                }
                for (const id of step.removed ?? []) {
                  removed.add(id);
                  changed.delete(id);
                }
              }
              chain = step.next;
            }
            if (chain !== latest) {
              return yield* Effect.fail(new JmapSyncTokenExpiredError());
            }
            return { changed: [...changed.values()], removed: [...removed], token: chain };
          }),
      }),
    );
}
