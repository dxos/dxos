//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';

import { profile } from './openalex.ts';
import type * as ServiceProfile from './ServiceProfile.ts';

const BASE = 'https://api.openalex.org';

const plan = (props: Partial<ServiceProfile.HttpPlan> = {}): ServiceProfile.HttpPlan => ({
  collection: 'institutions',
  select: [],
  filters: [],
  order: [],
  page: { kind: 'first' },
  pageSize: 50,
  ...props,
});

// A `Request` holds the normalized form of its URL, in which `<` and `>` are encoded.
const href = (text: string): string => new URL(text).href;

const url = (props: Partial<ServiceProfile.HttpPlan>, key?: string): string =>
  Result.getOrThrow(profile.request(BASE, plan(props), key)).url;

const filtered = (
  param: string,
  op: ServiceProfile.HttpFilter['op'],
  ...values: ServiceProfile.Scalar[]
): Result.Result<Request, unknown> => profile.request(BASE, plan({ filters: [{ param, op, values }] }));

const bounded = (op: 'gte' | 'lte', value: ServiceProfile.Scalar) =>
  profile.request(BASE, plan({ filters: [{ param: 'publication_year', op, values: [value], integer: true }] }));

const spelled = (param: string, op: ServiceProfile.HttpFilter['op'], ...values: ServiceProfile.Scalar[]): string =>
  Result.getOrThrow(filtered(param, op, ...values)).url;

const listUrl = (filter: string): string => `${BASE}/institutions?filter=${filter}&per-page=50&cursor=*`;

const expectUrl = (actual: string, expected: string) => expect(actual).toBe(href(expected));

describe('openalex profile', () => {
  it('states the limits of the service', ({ expect }) => {
    expect(profile.maxPageSize).toBe(200);
    expect(profile.maxKeys).toBe(100);
    expect(profile.maxOffset).toBe(10_000);
  });

  it('spells filters, order, select and page', () => {
    expectUrl(
      url({
        filters: [
          { param: 'country_code', op: 'eq', values: ['US'] },
          { param: 'works_count', op: 'gt', values: [100000] },
        ],
        order: [{ param: 'works_count', direction: 'desc' }],
        select: ['id', 'display_name'],
      }),
      `${BASE}/institutions?filter=country_code:US,works_count:>100000&sort=works_count:desc&select=id,display_name&per-page=50&cursor=*`,
    );
  });

  it('spells in, neq, lt and search', () => {
    expectUrl(spelled('openalex', 'in', 'I1', 'I2'), listUrl('openalex:I1|I2'));
    expectUrl(spelled('country_code', 'neq', 'US'), listUrl('country_code:!US'));
    expectUrl(spelled('works_count', 'lt', 10), listUrl('works_count:<10'));
    expectUrl(spelled('display_name.search', 'search', 'michigan'), listUrl('display_name.search:michigan'));
  });

  it('spells inclusive bounds of integers as exclusive ones', () => {
    expectUrl(Result.getOrThrow(bounded('gte', 2020)).url, listUrl('publication_year:>2019'));
    expectUrl(Result.getOrThrow(bounded('lte', 2020)).url, listUrl('publication_year:<2021'));
  });

  it('fails for an inclusive bound of a non-integer', ({ expect }) => {
    expect(Result.isFailure(bounded('gte', 1.5))).toBe(true);
    expect(Result.isFailure(bounded('lte', 2 ** 53))).toBe(true);
    // The field may hold decimals, which a shifted bound would let through.
    expect(Result.isFailure(filtered('summary_stats.2yr_mean_citedness', 'gte', 2))).toBe(true);
    expect(Result.isFailure(filtered('publication_date', 'lte', '2020-01-01'))).toBe(true);
  });

  it('fails for a value holding a reserved character', ({ expect }) => {
    for (const value of ['Smith, J', 'J|R', '!x', 'a:b']) {
      expect(Result.isFailure(filtered('display_name', 'eq', value))).toBe(true);
      expect(Result.isFailure(filtered('openalex', 'in', 'I1', value))).toBe(true);
    }
  });

  it('fails for a + outside of a search, which would be read as an and', ({ expect }) => {
    for (const op of ['eq', 'neq', 'in', 'gt', 'lt'] as const) {
      expect(Result.isFailure(filtered('institutions.country_code', op, 'fr+gb')), op).toBe(true);
    }
    expect(Result.isFailure(filtered('works_count', 'lt', 1e21))).toBe(true);
    expect(Result.isSuccess(filtered('display_name.search', 'search', 'C++'))).toBe(true);
  });

  it('fails for a string value that starts with a comparison', ({ expect }) => {
    for (const op of ['eq', 'neq', 'in', 'gt', 'gte', 'lt', 'lte', 'search'] as const) {
      for (const value of ['>x', '<x']) {
        expect(Result.isFailure(filtered('display_name', op, value))).toBe(true);
      }
    }
    expectUrl(spelled('display_name', 'eq', 'a>b'), listUrl('display_name:a>b'));
  });

  it('fails for a filter with the wrong number of values', ({ expect }) => {
    expect(Result.isFailure(filtered('openalex', 'in'))).toBe(true);
    expect(Result.isFailure(filtered('country_code', 'eq', 'US', 'CA'))).toBe(true);
  });

  it('spells a cursor or a page number', ({ expect }) => {
    expect(url({ page: { kind: 'cursor', cursor: 'abc' } })).toBe(`${BASE}/institutions?per-page=50&cursor=abc`);
    expect(url({ page: { kind: 'number', page: 3 } })).toBe(`${BASE}/institutions?per-page=50&page=3`);
  });

  it('adds the key', ({ expect }) => {
    expect(url({}, 'secret')).toBe(`${BASE}/institutions?per-page=50&cursor=*&api_key=secret`);
    expect(profile.requestOne(BASE, 'institutions', 'I1', [], 'secret').url).toBe(
      `${BASE}/institutions/I1?api_key=secret`,
    );
  });

  it('addresses one record', ({ expect }) => {
    expect(profile.requestOne(BASE, 'institutions', 'I27837315', ['id']).url).toBe(
      `${BASE}/institutions/I27837315?select=id`,
    );
    // The answer is not read as a record without its id.
    expect(profile.requestOne(BASE, 'institutions', 'I1', ['display_name']).url).toBe(
      `${BASE}/institutions/I1?select=id,display_name`,
    );
  });

  const answer = (body: unknown, status = 200) =>
    profile.response(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

  it.effect('reads a page of records', ({ expect }) =>
    Effect.gen(function* () {
      const results = [{ id: 'I1', display_name: 'One' }];
      expect(yield* answer({ meta: { count: 3, next_cursor: 'x' }, results })).toEqual({
        records: results,
        cursor: 'x',
        total: 3,
      });
      expect(yield* answer({ meta: { count: 3, next_cursor: null }, results })).toEqual({ records: results, total: 3 });
      expect(yield* answer({ meta: { count: 3 }, results })).toEqual({ records: results, total: 3 });
    }),
  );

  it.effect('reads a single record', ({ expect }) =>
    Effect.gen(function* () {
      const record = { id: 'I1', display_name: 'One' };
      expect(yield* answer(record)).toEqual({ records: [record] });
    }),
  );

  it.effect('answers limited for a refusal', ({ expect }) =>
    Effect.gen(function* () {
      expect(yield* answer({}, 429)).toBe('limited');
      for (const reason of ['Daily Budget spent', 'out of credits', 'quota exceeded', 'Rate limit reached']) {
        expect(yield* answer({ message: reason }, 403)).toBe('limited');
      }
    }),
  );

  it.effect('fails for a refusal that names no budget', ({ expect }) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(answer({ error: 'Plan upgrade required', message: 'Not on this plan' }, 403));
      expect(error._tag).toBe('SourceError');
      expect(error.message).toContain('403');
    }),
  );

  it.effect('fails with the status for a server error or an unreadable body', ({ expect }) =>
    Effect.gen(function* () {
      for (const [body, status] of [
        [{ results: [], meta: {} }, 500],
        ['<html>', 200],
        [{ error: 'nope' }, 200],
      ] as const) {
        const error = yield* Effect.flip(answer(body, status));
        expect(error._tag).toBe('SourceError');
        expect(error.message).toContain(String(status));
      }
    }),
  );
});
