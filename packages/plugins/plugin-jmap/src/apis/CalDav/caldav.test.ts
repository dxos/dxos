//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';

import { JmapCalendarApi } from '#services';

import { JmapSyncTokenExpiredError } from '../../errors.ts';
import { resolveHome } from './api.ts';

/**
 * The CalDAV backend against canned multistatus bodies served through `FetchHttpClient.Fetch`: the
 * PROPFIND/REPORT bodies, the Basic credential, and the multistatus/iCalendar reading, with no network.
 */

const HOME = 'https://caldav.test/dav/calendars/user/me@test/';
const CALENDAR = `${HOME}personal/`;
const AUTH = { username: 'me@test', password: 'app-password' };

type Call = { method: string; url: string; depth: string | null; authorization: string | null; body: string };

const xmlEscape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const event = (uid: string, summary: string) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    'DTSTART;TZID=Europe/Paris:20260601T100000',
    'DTEND;TZID=Europe/Paris:20260601T110000',
    `SUMMARY:${summary}`,
    'ORGANIZER;CN=Me:mailto:me@test',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

const multistatus = (body: string) =>
  `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="http://apple.com/ns/ical/">${body}</D:multistatus>`;

const ok = (props: string) => `<D:propstat><D:prop>${props}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>`;

const resource = (href: string, data: string) =>
  `<D:response><D:href>${href}</D:href>${ok(`<D:getetag>"1"</D:getetag><C:calendar-data>${xmlEscape(data)}</C:calendar-data>`)}</D:response>`;

/** Serves one canned response per request kind and records every call. */
const fakeServer = (respond: (call: Call) => { status: number; body: string }) => {
  const calls: Call[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? 'GET',
      url: String(input),
      depth: headers.get('depth'),
      authorization: headers.get('authorization'),
      body: typeof init?.body === 'string' ? init.body : '',
    };
    calls.push(call);
    const { status, body } = respond(call);
    return new Response(body, { status });
  };
  return { calls, fetch };
};

const standardServer = () =>
  fakeServer((call) => {
    if (call.method === 'PROPFIND' && call.depth === '1') {
      return {
        status: 207,
        body: multistatus(
          [
            `<D:response><D:href>/dav/calendars/user/me@test/</D:href>${ok('<D:resourcetype><D:collection/></D:resourcetype>')}</D:response>`,
            `<D:response><D:href>/dav/calendars/user/me@test/personal/</D:href>${ok(
              '<D:resourcetype><D:collection/><C:calendar/></D:resourcetype><D:displayname>Personal</D:displayname><A:calendar-color symbolic-color="blue">#0000FF</A:calendar-color><C:supported-calendar-component-set><C:comp name="VEVENT"/><C:comp name="VTODO"/></C:supported-calendar-component-set>',
            )}</D:response>`,
            `<D:response><D:href>/dav/calendars/user/me@test/tasks/</D:href>${ok(
              '<D:resourcetype><D:collection/><C:calendar/></D:resourcetype><D:displayname>Tasks</D:displayname><C:supported-calendar-component-set><C:comp name="VTODO"/></C:supported-calendar-component-set>',
            )}</D:response>`,
          ].join(''),
        ),
      };
    }
    if (call.method === 'PROPFIND') {
      return {
        status: 207,
        body: multistatus(
          `<D:response><D:href>/dav/calendars/user/me@test/personal/</D:href>${ok('<D:sync-token>https://caldav.test/sync/1</D:sync-token>')}</D:response>`,
        ),
      };
    }
    if (call.body.includes('calendar-query')) {
      return {
        status: 207,
        body: multistatus(
          resource('/dav/calendars/user/me@test/personal/a.ics', event('a', 'Lunch & learn')) +
            resource('/dav/calendars/user/me@test/personal/b.ics', event('b', 'Review')),
        ),
      };
    }
    if (call.body.includes('sync-collection')) {
      if (call.body.includes('stale')) {
        return {
          status: 403,
          body: '<?xml version="1.0"?><D:error xmlns:D="DAV:"><D:valid-sync-token/></D:error>',
        };
      }
      return {
        status: 207,
        body: multistatus(
          `<D:response><D:href>/dav/calendars/user/me@test/personal/a.ics</D:href>${ok('<D:getetag>"2"</D:getetag>')}</D:response>` +
            '<D:response><D:href>/dav/calendars/user/me@test/personal/b.ics</D:href><D:status>HTTP/1.1 404 Not Found</D:status></D:response>' +
            '<D:sync-token>https://caldav.test/sync/2</D:sync-token>',
        ),
      };
    }
    if (call.body.includes('calendar-multiget')) {
      return {
        status: 207,
        body: multistatus(resource('/dav/calendars/user/me@test/personal/a.ics', event('a', 'Lunch & learn (moved)'))),
      };
    }
    return { status: 400, body: 'unexpected request' };
  });

describe('CalDAV calendar backend', () => {
  it.effect(
    'lists event calendars, skipping the home and task-only collections',
    Effect.fnUntraced(
      function* ({ expect }) {
        const server = standardServer();
        const api = yield* JmapCalendarApi;
        const calendars = yield* api.listCalendars.pipe(Effect.provideService(FetchHttpClient.Fetch, server.fetch));

        expect(api.protocol).toBe('caldav');
        expect(calendars).toEqual([{ id: CALENDAR, name: 'Personal', color: '#0000FF' }]);
        expect(server.calls[0]?.method).toBe('PROPFIND');
        expect(server.calls[0]?.authorization).toBe(`Basic ${btoa('me@test:app-password')}`);
      },
      Effect.provide(JmapCalendarApi.caldav(HOME, AUTH)),
    ),
  );

  it.effect(
    'lists a window with its sync-token and decodes escaped calendar-data',
    Effect.fnUntraced(
      function* ({ expect }) {
        const server = standardServer();
        const api = yield* JmapCalendarApi;
        const listing = yield* api
          .listEvents(CALENDAR, { start: '2026-05-01T00:00:00.000Z', end: '2026-07-01T00:00:00.000Z' })
          .pipe(Effect.provideService(FetchHttpClient.Fetch, server.fetch));

        expect(listing.token).toBe('https://caldav.test/sync/1');
        expect(listing.events.map((remote) => [remote.id, remote.title, remote.start])).toEqual([
          ['/dav/calendars/user/me@test/personal/a.ics', 'Lunch & learn', '2026-06-01T08:00:00.000Z'],
          ['/dav/calendars/user/me@test/personal/b.ics', 'Review', '2026-06-01T08:00:00.000Z'],
        ]);
        const query = server.calls.find((call) => call.body.includes('calendar-query'));
        expect(query?.method).toBe('REPORT');
        expect(query?.body).toContain('<c:time-range start="20260501T000000Z" end="20260701T000000Z"/>');
      },
      Effect.provide(JmapCalendarApi.caldav(HOME, AUTH)),
    ),
  );

  it.effect(
    'reads a sync-collection delta: changed members via multiget, 404 members as removed',
    Effect.fnUntraced(
      function* ({ expect }) {
        const server = standardServer();
        const api = yield* JmapCalendarApi;
        const changes = yield* api
          .listChanges(CALENDAR, 'https://caldav.test/sync/1')
          .pipe(Effect.provideService(FetchHttpClient.Fetch, server.fetch));

        expect(changes.token).toBe('https://caldav.test/sync/2');
        expect(changes.removed).toEqual(['/dav/calendars/user/me@test/personal/b.ics']);
        expect(changes.changed.map((remote) => remote.title)).toEqual(['Lunch & learn (moved)']);
        const multiget = server.calls.find((call) => call.body.includes('calendar-multiget'));
        expect(multiget?.body).toContain('<d:href>/dav/calendars/user/me@test/personal/a.ics</d:href>');
      },
      Effect.provide(JmapCalendarApi.caldav(HOME, AUTH)),
    ),
  );

  it.effect(
    'an invalid sync-token fails with the resync signal',
    Effect.fnUntraced(
      function* ({ expect }) {
        const server = standardServer();
        const api = yield* JmapCalendarApi;
        const error = yield* Effect.flip(
          api.listChanges(CALENDAR, 'stale').pipe(Effect.provideService(FetchHttpClient.Fetch, server.fetch)),
        );
        expect(error).toBeInstanceOf(JmapSyncTokenExpiredError);
      },
      Effect.provide(JmapCalendarApi.caldav(HOME, AUTH)),
    ),
  );

  it.effect(
    'derives the Fastmail calendar home without discovery',
    Effect.fnUntraced(function* ({ expect }) {
      const home = yield* resolveHome('api.fastmail.com', { username: 'me@fastmail.com', password: 'x' });
      expect(home).toBe('https://caldav.fastmail.com/dav/calendars/user/me@fastmail.com/');
    }),
  );
});
