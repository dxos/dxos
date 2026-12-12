//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Schedule from 'effect/Schedule';

import { CalDavApiError, JmapSyncTokenExpiredError } from '../../errors.ts';
import { type RemoteCalendar, type Window } from '../Calendars/index.ts';
import { asArray, asRecord, asText, escapeXml, firstText, parseMultistatus } from './xml.ts';

//
// CalDAV (RFC 4791) with sync-collection (RFC 6578), over the runtime's `fetch`: Effect's HTTP client
// only models the standard methods, and WebDAV needs PROPFIND and REPORT. `FetchHttpClient.Fetch` is
// the injection point, so a test serves canned multistatus bodies without a network.
//

const REQUEST_TIMEOUT = '20 seconds';
const REQUEST_RETRY = Schedule.exponential(1_000).pipe(Schedule.upTo({ times: 3 }));
/** Resources per calendar-multiget; keeps a response well under server body limits. */
const MULTIGET_BATCH = 50;
/** Truncated sync-collection rounds before giving up and resyncing (RFC 6578 §3.6). */
const MAX_SYNC_ROUNDS = 20;

/** Basic-auth credentials: the account email and an app password. */
export type Auth = {
  readonly username: string;
  readonly password: string;
};

/** A calendar object resource: its href and iCalendar body. */
export type Resource = {
  readonly href: string;
  readonly data: string;
};

/** Retries transport failures and 5xx, never a 4xx (a bad password fails the same way again). */
const shouldRetry = (error: unknown): boolean =>
  !(error instanceof CalDavApiError && error.status !== undefined && error.status >= 400 && error.status < 500);

const basicAuth = ({ username, password }: Auth): string => {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return `Basic ${btoa(binary)}`;
};

const truncate = (text: string, max = 500): string => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Issues one WebDAV request; a status outside 2xx fails with {@link CalDavApiError}. */
const davRequest = (
  method: 'PROPFIND' | 'REPORT',
  url: string,
  auth: Auth,
  { depth, body }: { depth: '0' | '1'; body: string },
): Effect.Effect<{ status: number; text: string }, CalDavApiError> =>
  Effect.gen(function* () {
    const fetch = yield* FetchHttpClient.Fetch;
    const response = yield* Effect.tryPromise({
      try: (signal) =>
        fetch(url, {
          method,
          headers: {
            'authorization': basicAuth(auth),
            'content-type': 'application/xml; charset=utf-8',
            depth,
          },
          body,
          signal,
        }),
      catch: (error) => new CalDavApiError(undefined, error instanceof Error ? error.message : String(error)),
    });
    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: (error) => new CalDavApiError(response.status, error instanceof Error ? error.message : String(error)),
    });
    if (response.status < 200 || response.status >= 300) {
      return yield* Effect.fail(new CalDavApiError(response.status, truncate(text)));
    }
    return { status: response.status, text };
  }).pipe(
    Effect.timeout(REQUEST_TIMEOUT),
    Effect.mapError((error) =>
      error instanceof CalDavApiError ? error : new CalDavApiError(undefined, `CalDAV ${method} timed out.`),
    ),
    Effect.retry({ schedule: REQUEST_RETRY, while: shouldRetry }),
    Effect.withSpan('CalDavRequest', { attributes: { method } }),
  );

const resolve = (href: string, base: string): string => new URL(href, base).toString();

/** The path of an href, which is how resources are keyed whether the server answers absolute or relative. */
export const hrefPath = (href: string, base: string): string => new URL(href, base).pathname;

const PROPFIND_PRINCIPAL = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>`;

const PROPFIND_HOME = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>`;

const PROPFIND_CALENDARS = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">
  <d:prop>
    <d:resourcetype/><d:displayname/><c:calendar-description/><a:calendar-color/>
    <c:supported-calendar-component-set/>
  </d:prop>
</d:propfind>`;

const PROPFIND_SYNC_TOKEN = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:sync-token/></d:prop></d:propfind>`;

/** Formats an instant as an iCalendar UTC DATE-TIME (`20260101T000000Z`). */
const toICalUtc = (iso: string): string =>
  new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** The first `href` inside a property such as `current-user-principal`. */
const hrefIn = (value: unknown): string | undefined => firstText(asRecord(value)?.href);

/**
 * The calendar home of an account. Fastmail's layout is fixed, so its hosts skip discovery; any other
 * server is discovered from `/.well-known/caldav` → `current-user-principal` → `calendar-home-set`
 * (RFC 6764, RFC 5397, RFC 4791 §6.2.1).
 */
export const resolveHome = Effect.fn('CalDav.resolveHome')(function* (host: string, auth: Auth) {
  if (/(^|\.)fastmail\.com$/i.test(host)) {
    // `@` is a legal path character and is how Fastmail documents the URL.
    return `https://caldav.fastmail.com/dav/calendars/user/${encodeURIComponent(auth.username).replace(/%40/g, '@')}/`;
  }
  const wellKnown = `https://${host}/.well-known/caldav`;
  const principalResponse = yield* davRequest('PROPFIND', wellKnown, auth, { depth: '0', body: PROPFIND_PRINCIPAL });
  const principal = parseMultistatus(principalResponse.text).responses.flatMap((response) => {
    const href = hrefIn(response.props['current-user-principal']);
    return href ? [href] : [];
  })[0];
  if (!principal) {
    return yield* Effect.fail(new CalDavApiError(undefined, 'The CalDAV server reported no principal.'));
  }
  const principalUrl = resolve(principal, wellKnown);
  const homeResponse = yield* davRequest('PROPFIND', principalUrl, auth, { depth: '0', body: PROPFIND_HOME });
  const home = parseMultistatus(homeResponse.text).responses.flatMap((response) => {
    const href = hrefIn(response.props['calendar-home-set']);
    return href ? [href] : [];
  })[0];
  if (!home) {
    return yield* Effect.fail(new CalDavApiError(undefined, 'The CalDAV server reported no calendar home.'));
  }
  return resolve(home, principalUrl);
});

/** Whether a collection holds events: a calendar whose component set (if declared) includes VEVENT. */
const isEventCalendar = (props: Readonly<Record<string, unknown>>): boolean => {
  const resourceType = asRecord(props.resourcetype);
  if (!resourceType || !('calendar' in resourceType)) {
    return false;
  }
  const componentSet = asRecord(props['supported-calendar-component-set']);
  if (!componentSet) {
    return true;
  }
  return asArray(componentSet.comp).some((comp) => asRecord(comp)?.['@name'] === 'VEVENT');
};

/** Lists the event calendars under a calendar home. Ids are absolute collection URLs. */
export const listCalendars = Effect.fn('CalDav.listCalendars')(function* (home: string, auth: Auth) {
  const { text } = yield* davRequest('PROPFIND', home, auth, { depth: '1', body: PROPFIND_CALENDARS });
  return parseMultistatus(text).responses.flatMap((response): RemoteCalendar[] => {
    if (!isEventCalendar(response.props)) {
      return [];
    }
    const id = resolve(response.href, home);
    const name = asText(response.props.displayname)?.trim();
    const description = asText(response.props['calendar-description'])?.trim();
    const color = asText(response.props['calendar-color'])?.trim();
    return [
      {
        id,
        name: name && name.length > 0 ? name : (id.split('/').filter(Boolean).at(-1) ?? id),
        ...(description ? { description } : {}),
        ...(color ? { color } : {}),
      },
    ];
  });
});

/** The collection's current sync-token, or undefined when the server does not support sync-collection. */
export const getSyncToken = Effect.fn('CalDav.getSyncToken')(function* (calendarUrl: string, auth: Auth) {
  const { text } = yield* davRequest('PROPFIND', calendarUrl, auth, { depth: '0', body: PROPFIND_SYNC_TOKEN });
  const token = parseMultistatus(text)
    .responses.map((response) => asText(response.props['sync-token']))
    .find((value) => value !== undefined && value.length > 0);
  return token;
});

const resourcesOf = (text: string, base: string): Resource[] =>
  parseMultistatus(text).responses.flatMap((response): Resource[] => {
    const data = asText(response.props['calendar-data']);
    return data ? [{ href: hrefPath(response.href, base), data }] : [];
  });

/** Event resources with an instance overlapping the window (RFC 4791 §7.8 calendar-query). */
export const queryEvents = Effect.fn('CalDav.queryEvents')(function* (calendarUrl: string, auth: Auth, window: Window) {
  const body = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:getetag/><c:calendar-data/></d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT">
        <c:time-range start="${toICalUtc(window.start)}" end="${toICalUtc(window.end)}"/>
      </c:comp-filter>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`;
  const { text } = yield* davRequest('REPORT', calendarUrl, auth, { depth: '1', body });
  return resourcesOf(text, calendarUrl);
});

/** Fetches resources by href (RFC 4791 §7.9 calendar-multiget), batched. */
export const multiget = Effect.fn('CalDav.multiget')(function* (
  calendarUrl: string,
  auth: Auth,
  hrefs: readonly string[],
) {
  const resources: Resource[] = [];
  for (let index = 0; index < hrefs.length; index += MULTIGET_BATCH) {
    const batch = hrefs.slice(index, index + MULTIGET_BATCH);
    const body = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><d:getetag/><c:calendar-data/></d:prop>
  ${batch.map((href) => `<d:href>${escapeXml(href)}</d:href>`).join('\n  ')}
</c:calendar-multiget>`;
    const { text } = yield* davRequest('REPORT', calendarUrl, auth, { depth: '1', body });
    resources.push(...resourcesOf(text, calendarUrl));
  }
  return resources;
});

/** Members changed and removed since a sync-token, and the token to resume from. */
export type CollectionChanges = {
  readonly changed: readonly string[];
  readonly removed: readonly string[];
  readonly token: string;
};

/**
 * The collection's delta since `token` (RFC 6578 sync-collection). A truncated answer (507 on the
 * collection itself) is followed with its new token until complete. An invalid or expired token (403/409
 * `valid-sync-token`) fails with {@link JmapSyncTokenExpiredError}, the caller's cue to list afresh.
 */
export const syncCollection = Effect.fn('CalDav.syncCollection')(function* (
  calendarUrl: string,
  auth: Auth,
  token: string,
) {
  const collectionPath = hrefPath(calendarUrl, calendarUrl);
  const changed = new Set<string>();
  const removed = new Set<string>();
  let current = token;
  for (let round = 0; round < MAX_SYNC_ROUNDS; round++) {
    const body = `<?xml version="1.0" encoding="utf-8"?>
<d:sync-collection xmlns:d="DAV:">
  <d:sync-token>${escapeXml(current)}</d:sync-token>
  <d:sync-level>1</d:sync-level>
  <d:prop><d:getetag/></d:prop>
</d:sync-collection>`;
    const result = yield* davRequest('REPORT', calendarUrl, auth, { depth: '1', body }).pipe(
      Effect.catchIf(
        (error) =>
          (error.status === 403 || error.status === 409) &&
          (error.detail.includes('valid-sync-token') || error.detail.includes('sync-token')),
        () => Effect.fail(new JmapSyncTokenExpiredError()),
      ),
    );
    const multistatus = parseMultistatus(result.text);
    let truncated = false;
    for (const response of multistatus.responses) {
      const path = hrefPath(response.href, calendarUrl);
      if (path === collectionPath) {
        truncated = response.status === 507;
        continue;
      }
      if (response.status === 404) {
        removed.add(path);
        changed.delete(path);
      } else {
        changed.add(path);
        removed.delete(path);
      }
    }
    current = multistatus.syncToken ?? current;
    if (!truncated) {
      return { changed: [...changed], removed: [...removed], token: current } satisfies CollectionChanges;
    }
  }
  return yield* Effect.fail(new JmapSyncTokenExpiredError());
});
