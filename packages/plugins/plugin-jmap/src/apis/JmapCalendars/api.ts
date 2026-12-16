//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { CALENDARS_CAPABILITIES, getMethodResponse, jmapRequest } from '../Jmap/api.ts';
import { ChangesResult, QueryResult } from '../Jmap/types.ts';
import { CalendarEventGetResult, CalendarGetResult } from './types.ts';

/** The session `apiUrl` and the account that holds the calendars capability. */
export type Target = {
  readonly apiUrl: string;
  readonly accountId: string;
};

/** Lists every calendar in the account. */
export const calendarGet = Effect.fn('calendarGet')(function* (target: Target) {
  const response = yield* jmapRequest(target.apiUrl, {
    using: CALENDARS_CAPABILITIES,
    methodCalls: [['Calendar/get', { accountId: target.accountId, ids: null }, '0']],
  });
  return yield* getMethodResponse(response, '0', CalendarGetResult);
});

/** Queries event ids in one calendar overlapping `[after, before)` (UTC instants); recurrences unexpanded. */
export const calendarEventQuery = Effect.fn('calendarEventQuery')(function* (
  target: Target,
  options: { calendarId: string; after?: string; before?: string; position?: number; limit?: number },
) {
  const filter: Record<string, unknown> = { inCalendar: options.calendarId };
  if (options.after !== undefined) {
    filter.after = options.after;
  }
  if (options.before !== undefined) {
    filter.before = options.before;
  }
  const args: Record<string, unknown> = { accountId: target.accountId, filter };
  if (options.position !== undefined) {
    args.position = options.position;
  }
  if (options.limit !== undefined) {
    args.limit = options.limit;
  }
  const response = yield* jmapRequest(target.apiUrl, {
    using: CALENDARS_CAPABILITIES,
    methodCalls: [['CalendarEvent/query', args, '0']],
  });
  return yield* getMethodResponse(response, '0', QueryResult);
});

/**
 * Fetches events by id. An empty `ids` list fetches nothing but still returns the current `state` —
 * the token a later {@link calendarEventChanges} resumes from.
 */
export const calendarEventGet = Effect.fn('calendarEventGet')(function* (target: Target, ids: readonly string[]) {
  const response = yield* jmapRequest(target.apiUrl, {
    using: CALENDARS_CAPABILITIES,
    methodCalls: [['CalendarEvent/get', { accountId: target.accountId, ids }, '0']],
  });
  return yield* getMethodResponse(response, '0', CalendarEventGetResult);
});

/** Account-wide event delta since `sinceState`; `cannotCalculateChanges` surfaces as a `JmapApiError`. */
export const calendarEventChanges = Effect.fn('calendarEventChanges')(function* (
  target: Target,
  sinceState: string,
  maxChanges?: number,
) {
  const args: Record<string, unknown> = { accountId: target.accountId, sinceState };
  if (maxChanges !== undefined) {
    args.maxChanges = maxChanges;
  }
  const response = yield* jmapRequest(target.apiUrl, {
    using: CALENDARS_CAPABILITIES,
    methodCalls: [['CalendarEvent/changes', args, '0']],
  });
  return yield* getMethodResponse(response, '0', ChangesResult);
});
