//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import { test } from 'vitest';

import * as Row from '../Row.ts';
import * as RowId from '../RowId.ts';
import { openAlexMount } from '../testing/index.ts';
import authors from '../testing/openalex-records/authors.json';
import twoUnknownFilters from '../testing/openalex-records/errors/two-unknown-filters.json';
import unknownFilter from '../testing/openalex-records/errors/unknown-filter.json';
import unknownSelect from '../testing/openalex-records/errors/unknown-select.json';
import unknownSort from '../testing/openalex-records/errors/unknown-sort.json';
import institutions from '../testing/openalex-records/institutions.json';
import works from '../testing/openalex-records/works.json';
import { profile } from './openalex.ts';
import { selectOf, toRow } from './record.ts';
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
  test('states the limits of the service', ({ expect }) => {
    expect(profile.maxPageSize).toBe(200);
    expect(profile.maxKeys).toBe(100);
    expect(profile.maxOffset).toBe(10_000);
  });

  test('spells filters, order, select and page', () => {
    expectUrl(
      url({
        filters: [
          { param: 'country_code', op: 'eq', values: ['US'] },
          { param: 'works_count', op: 'gt', values: [100000] },
        ],
        order: [{ param: 'works_count', direction: 'desc' }],
        select: ['id', 'display_name'],
      }),
      `${BASE}/institutions?filter=country_code:"US",works_count:>100000&sort=works_count:desc&select=id,display_name&per-page=50&cursor=*`,
    );
  });

  test('spells in, neq, lt and search', () => {
    expectUrl(spelled('openalex', 'in', 'I1', 'I2'), listUrl('openalex:"I1"|"I2"'));
    expectUrl(spelled('country_code', 'neq', 'US'), listUrl('country_code:!"US"'));
    expectUrl(spelled('works_count', 'lt', 10), listUrl('works_count:<10'));
    expectUrl(spelled('display_name.search', 'search', 'michigan'), listUrl('display_name.search:michigan'));
    // A wildcard needs three characters before it.
    expectUrl(
      spelled('display_name.search', 'prefix', 'd. e. sha* goog'),
      listUrl('display_name.search:d.+e.+sha*+goog*'),
    );
    expectUrl(
      spelled('display_name.search', 'prefix', 'Anne-Ma Anne-Mar'),
      listUrl('display_name.search:Anne-Ma+Anne-Mar*'),
    );
  });

  test('quotes the text it compares for equality, and nothing else', () => {
    expectUrl(spelled('display_name', 'eq', 'Stanford University'), listUrl('display_name:"Stanford+University"'));
    expectUrl(spelled('display_name', 'neq', 'Stanford University'), listUrl('display_name:!"Stanford+University"'));
    expectUrl(spelled('display_name', 'in', 'A B', 'C'), listUrl('display_name:"A+B"|"C"'));
    expectUrl(spelled('publication_year', 'in', 2020, 2021), listUrl('publication_year:2020|2021'));
    expectUrl(spelled('is_oa', 'eq', true), listUrl('is_oa:true'));
    expectUrl(
      spelled('display_name.search', 'search', 'stanford university'),
      listUrl('display_name.search:stanford+university'),
    );
  });

  test('fails for text with a double quote, which has no escape', ({ expect }) => {
    for (const op of ['eq', 'neq', 'in'] as const) {
      expect(Result.isFailure(filtered('display_name', op, 'The "Institute"')), op).toBe(true);
    }
  });

  test('fails for text with a backslash, which may escape what follows it', ({ expect }) => {
    for (const op of ['eq', 'neq', 'in', 'gt', 'lt', 'search'] as const) {
      expect(Result.isFailure(filtered('display_name', op, 'a\\')), op).toBe(true);
    }
    expect(Result.isFailure(filtered('display_name', 'in', 'z', 'a\\b'))).toBe(true);
  });

  test('spells inclusive bounds of integers as exclusive ones', () => {
    expectUrl(Result.getOrThrow(bounded('gte', 2020)).url, listUrl('publication_year:>2019'));
    expectUrl(Result.getOrThrow(bounded('lte', 2020)).url, listUrl('publication_year:<2021'));
  });

  test('fails for an inclusive bound of a non-integer', ({ expect }) => {
    expect(Result.isFailure(bounded('gte', 1.5))).toBe(true);
    expect(Result.isFailure(bounded('lte', 2 ** 53))).toBe(true);
    // The field may hold decimals, which a shifted bound would let through.
    expect(Result.isFailure(filtered('summary_stats.2yr_mean_citedness', 'gte', 2))).toBe(true);
    expect(Result.isFailure(filtered('publication_date', 'lte', '2020-01-01'))).toBe(true);
  });

  test('fails for a value holding a reserved character', ({ expect }) => {
    for (const value of ['Smith, J', 'J|R', '!x', 'a:b']) {
      expect(Result.isFailure(filtered('display_name', 'eq', value))).toBe(true);
      expect(Result.isFailure(filtered('openalex', 'in', 'I1', value))).toBe(true);
    }
  });

  test('fails for a + outside of a search, which would be read as an and', ({ expect }) => {
    for (const op of ['eq', 'neq', 'in', 'gt', 'lt'] as const) {
      expect(Result.isFailure(filtered('institutions.country_code', op, 'fr+gb')), op).toBe(true);
    }
    expect(Result.isFailure(filtered('works_count', 'lt', 1e21))).toBe(true);
    expect(Result.isSuccess(filtered('display_name.search', 'search', 'C++'))).toBe(true);
  });

  test('fails for a string value that starts with a comparison', ({ expect }) => {
    for (const op of ['eq', 'neq', 'in', 'gt', 'gte', 'lt', 'lte', 'search'] as const) {
      for (const value of ['>x', '<x']) {
        expect(Result.isFailure(filtered('display_name', op, value))).toBe(true);
      }
    }
    expectUrl(spelled('display_name', 'eq', 'a>b'), listUrl('display_name:"a>b"'));
  });

  test('fails for a filter with the wrong number of values', ({ expect }) => {
    expect(Result.isFailure(filtered('openalex', 'in'))).toBe(true);
    expect(Result.isFailure(filtered('country_code', 'eq', 'US', 'CA'))).toBe(true);
  });

  test('spells a cursor or a page number', ({ expect }) => {
    expect(url({ page: { kind: 'cursor', cursor: 'abc' } })).toBe(`${BASE}/institutions?per-page=50&cursor=abc`);
    expect(url({ page: { kind: 'number', page: 3 } })).toBe(`${BASE}/institutions?per-page=50&page=3`);
  });

  test('adds the key', ({ expect }) => {
    expect(url({}, 'secret')).toBe(`${BASE}/institutions?per-page=50&cursor=*&api_key=secret`);
    expect(profile.requestOne(BASE, 'institutions', 'I1', [], 'secret').url).toBe(
      `${BASE}/institutions/I1?api_key=secret`,
    );
  });

  test('addresses one record', ({ expect }) => {
    expect(profile.requestOne(BASE, 'institutions', 'I27837315', ['id']).url).toBe(
      `${BASE}/institutions/I27837315?select=id`,
    );
    // The answer is not read as a record without its id.
    expect(profile.requestOne(BASE, 'institutions', 'I1', ['display_name']).url).toBe(
      `${BASE}/institutions/I1?select=id,display_name`,
    );
  });

  const answer = (body: unknown, status = 200) =>
    profile.response(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
      new Request(`${BASE}/institutions`),
    );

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
      for (const reason of [
        'Daily Budget spent',
        'out of credits',
        'quota exceeded',
        'Rate limit reached',
        'rate-limited',
        'RATE_LIMIT_EXCEEDED',
        'RateLimitError',
      ]) {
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

  it.effect('says that a key is needed when it is refused for the lack of one', ({ expect }) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(answer({ error: 'Unauthorized', message: 'Get an API key' }, 401));
      expect(error._tag).toBe('SourceError');
      expect(error.message).toBe('OpenAlex answered 401: a valid API key is needed to page past the first page');
    }),
  );

  it.effect('fails with what the service says about a request it does not take', ({ expect }) =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(answer({ error: 'Invalid query', message: 'nosuch is not valid' }, 400));
      expect(error.message).toBe('OpenAlex answered 400: nosuch is not valid');
      for (const body of ['<html>', { error: 'Invalid query' }, { message: 7 }]) {
        expect((yield* Effect.flip(answer(body, 400))).message).toBe('OpenAlex answered 400');
      }
    }),
  );

  it.effect('reads the valid names out of the recorded refusals', ({ expect }) =>
    Effect.gen(function* () {
      const namesOf = (body: unknown) =>
        Effect.map(Effect.flip(answer(body, 400)), ({ message }) => profile.validNames(message));
      for (const body of [unknownFilter, unknownSort, twoUnknownFilters]) {
        const valid = yield* namesOf(body);
        expect(valid?.of).toBe('filter');
        expect(valid?.names).toHaveLength(43);
        expect(valid?.names).toEqual(expect.arrayContaining(['awards_count', 'display_name.search', 'x_concepts.id']));
      }
      const select = yield* namesOf(unknownSelect);
      expect(select?.of).toBe('select');
      expect(select?.names).toHaveLength(35);
      expect([select?.names[0], select?.names.at(-1)]).toEqual(['id', 'created_date']);
      expect(profile.validNames('OpenAlex answered 400: probe is not a valid value for country_code.')).toBeUndefined();
    }),
  );

  it.effect('reads the recorded records of the live service', ({ expect }) =>
    Effect.gen(function* () {
      const objects: Record<string, Row.EchoJson[]> = {};
      const recordings: Record<string, unknown> = { institutions, authors, works };
      for (const mapping of openAlexMount.types) {
        const page = yield* answer(recordings[mapping.table]);
        if (page === 'limited') {
          return expect.fail('The recording is a refusal');
        }
        expect(page.records).toHaveLength(2);
        expect(page.total).toBeGreaterThan(100_000);
        for (const record of page.records) {
          expect(Object.keys(record)).toEqual(expect.arrayContaining(selectOf(mapping)));
        }
        objects[mapping.table] = yield* Effect.forEach(page.records, (record) =>
          Row.toEchoJson(openAlexMount, mapping, toRow(mapping, record), { mounts: [openAlexMount] }),
        );
      }

      const metaOf = (table: string, ...ids: string[]) =>
        ids.map((id) => ({ '@meta': { keys: [{ source: 'openalex', id: `${table}/${id}` }] } }));
      expect(objects.institutions).toMatchObject(metaOf('institutions', '1294671590', '142606810'));
      expect(objects.authors).toMatchObject(metaOf('authors', '5146805289', '5066405480'));
      expect(objects.works).toMatchObject(metaOf('works', '1775749144', '1979290264'));
      expect(objects.institutions).toMatchObject([
        { name: 'Centre National de la Recherche Scientifique', website: 'https://www.cnrs.fr' },
        { name: 'Pacific Northwest National Laboratory', website: 'https://www.pnnl.gov/' },
      ]);
      expect(objects.authors.map(({ fullName }) => fullName)).toEqual([
        'Royal Botanic Garden Edinburgh',
        'Leho Tedersoo',
      ]);
      expect(objects.works.map(({ year, citations }) => [year, citations])).toEqual([
        [1951, 331584],
        [2006, 322860],
      ]);
      // The second is free to read, but as a page and not as a PDF.
      expect(objects.works.map(({ pdf }) => pdf)).toEqual([
        'https://www.jbc.org/article/S0021-9258(19)52451-6/pdf',
        undefined,
      ]);
      expect(objects.works.every(({ title }) => typeof title === 'string' && title.length > 0)).toBe(true);

      // A ref is the ECHO id of the row that the record names.
      const encode = (index: number, key: bigint) => RowId.encode(openAlexMount, openAlexMount.types[index], [key]);
      expect(JSON.stringify(objects.authors[0].organization)).toContain(yield* encode(0, 167261309n));
      expect(JSON.stringify(objects.authors[1].organization)).toContain(yield* encode(0, 28022161n));
      expect(objects.works.map(({ authors }) => (Array.isArray(authors) ? authors.length : 0))).toEqual([4, 2]);
      expect(JSON.stringify(objects.works[1].authors)).toContain(yield* encode(1, 5045921227n));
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
