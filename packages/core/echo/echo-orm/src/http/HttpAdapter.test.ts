//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { inspect } from 'node:util';

import { Filter, Order, Query, Ref } from '@dxos/echo';
import { EID, EntityId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import * as Limits from '../Limits.ts';
import type * as Mount from '../Mount.ts';
import * as Row from '../Row.ts';
import * as RowId from '../RowId.ts';
import type * as SourceAdapter from '../SourceAdapter.ts';
import { type OpenAlexService, type OpenAlexSize, Work, makeOpenAlexService, openAlexMount } from '../testing/index.ts';
import twoUnknownFilters from '../testing/openalex-records/errors/two-unknown-filters.json';
import unknownSelect from '../testing/openalex-records/errors/unknown-select.json';
import * as HttpAdapter from './HttpAdapter.ts';
import { profile } from './openalex.ts';

const BASE = 'https://api.openalex.org';
const size: OpenAlexSize = { institutions: 250, authors: 400, works: 300 };

const [institutions, authors, works] = openAlexMount.types;

/** `openAlexMount` with the fields of institutions that `Organization` has no property for. */
const countedMount: Mount.Mount = {
  ...openAlexMount,
  types: [
    {
      ...institutions,
      fields: [
        ...institutions.fields,
        { kind: 'column', field: 'country', column: 'country_code', filter: 'country_code' },
        { kind: 'column', field: 'worksCount', column: 'works_count', codec: 'number', sort: 'works_count' },
      ],
    },
    authors,
    works,
  ],
};

type Options = Partial<Omit<SourceAdapter.SourceQuery, 'query'>>;

const setup = (rows: Partial<OpenAlexSize> = {}, options: Partial<HttpAdapter.HttpAdapterOptions> = {}) => {
  const service = makeOpenAlexService({ ...size, ...rows });
  const adapter = HttpAdapter.make({ baseUrl: BASE, profile, fetch: service.fetch, ...options });
  const ask = (query: Query.Any, { mount = openAlexMount, ...options }: Options = {}) =>
    adapter.query({
      mount,
      limit: 500,
      resolveId: (id) => RowId.decodeInteger([mount], id),
      ...options,
      query: query.ast,
    });
  /** Reads page after page, each after the last position of the one before as a cursor carries it. */
  const walk = (query: Query.Any, options: Options & { limit: number }) =>
    Effect.gen(function* () {
      const pages: SourceAdapter.SourceAnswer[] = [];
      let after = options.after;
      for (let page = 0; page < 200; page++) {
        const answer = yield* ask(query, { ...options, after });
        const last = answer.positions.at(-1);
        if (!last) {
          return pages;
        }
        pages.push(answer);
        after = JSON.parse(JSON.stringify(last));
      }
      return yield* Effect.die(new Error('The walk did not end'));
    });
  return { service, adapter, ask, walk };
};

const organizations = Query.select(Filter.type(Organization.Organization));
const people = Query.select(Filter.type(Person.Person));
const publications = Query.select(Filter.type(Work));

const keysOf = (...answers: SourceAdapter.SourceAnswer[]): number[] =>
  answers.flatMap(({ mapping, rows }) => rows.map((row) => Number(Row.keyOf(mapping, row)[0])));

const paramsOf = (request: string): URLSearchParams => new URL(request, BASE).searchParams;

const range = (start: number, end: number): number[] =>
  Array.from({ length: end - start }, (_, index) => start + index);

const rowKeys = (keys: readonly number[]): RowId.RowKey[] => keys.map((key) => [BigInt(key)]);

/** The institutions of author `index`, as the service makes them. */
const institutionsOf = (index: number): number[] =>
  index % 10 === 9 ? [] : [index % size.institutions, (index + 1) % size.institutions];

type Author = { id: string; display_name: string; last_known_institutions: { id: string }[] };

/** A service that sends one author a page, whose second institution is always 7, and the first only for `matches`. */
const sparseAuthors = (count: number, matches: readonly number[]) => {
  const requests: string[] = [];
  const fetch = async (request: Request): Promise<Response> => {
    requests.push(request.url);
    const cursor = new URL(request.url).searchParams.get('cursor');
    const page = cursor === '*' ? 0 : Number(cursor);
    const author: Author = {
      id: `https://openalex.org/A${page}`,
      display_name: `Author ${page}`,
      last_known_institutions: [matches.includes(page) ? 7 : 8, 7].map((key) => ({
        id: `https://openalex.org/I${key}`,
      })),
    };
    const next = page + 1 < count ? String(page + 1) : null;
    return Response.json({ meta: { count, next_cursor: next }, results: [author] });
  };
  return { fetch, requests };
};

/** A service that answers every request with the same records. */
const fixedRecords = (records: readonly Record<string, unknown>[]) => async (): Promise<Response> =>
  Response.json({ meta: { count: records.length, next_cursor: null }, results: records });

/** Every text an error is printed as, down its chain of causes. */
const printed = (error: unknown): string => {
  const own = `${String(error)} ${JSON.stringify(error)} ${inspect(error, { depth: null, showHidden: true })}`;
  return error instanceof Error ? `${own} ${error.message} ${error.stack} ${printed(error.cause)}` : own;
};

const encodeIds = (mapping: Mount.TypeMapping, keys: readonly number[]) =>
  Effect.forEach(rowKeys(keys), (key) => RowId.encode(openAlexMount, mapping, key));

describe('HttpAdapter', () => {
  it.effect('T-13: a filtered, ordered and limited query is one request for the mapped fields', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const query = Query.select(
        Filter.and(Filter.type(Organization.Organization), Filter.props({ country: 'US' })),
      ).orderBy(Order.property<{ country: string; worksCount: number }>('worksCount', 'desc'));
      const answer = yield* ask(query, { mount: countedMount, limit: 50 });

      expect(service.requests).toHaveLength(1);
      const params = paramsOf(service.requests[0]);
      expect(params.get('select')).toBe('id,display_name,homepage_url,country_code,works_count');
      expect(params.get('filter')).toBe('country_code:"US"');
      expect(params.get('sort')).toBe('works_count:desc');

      expect(answer.objects).toHaveLength(50);
      expect(answer.objects.every(({ country }) => country === 'US')).toBe(true);
      const counts = answer.objects.map(({ worksCount }) => Number(worksCount));
      expect(counts).toEqual([...counts].sort((left, right) => right - left));
      expect(answer.objects[0].id).toBe(
        yield* RowId.encode(countedMount, answer.mapping, Row.keyOf(answer.mapping, answer.rows[0])),
      );
      expect(answer.state).toMatchObject({
        mount: 'openalex',
        state: 'ok',
        truncated: false,
        scan: false,
        sourceOrder: false,
      });
      // The adapter checks each row for the text of the filter, so the count of the service may include others.
      expect(answer).not.toHaveProperty('total');

      const recent = Query.select(Filter.and(Filter.type(Work), Filter.props({ year: Filter.gt(2010) })))
        .orderBy(Order.property<Work>('citations', 'desc'))
        .limit(50);
      const all = yield* ask(publications);
      const counted = yield* ask(recent);
      expect(counted.objects).toHaveLength(50);
      expect(counted.total).toBe(all.objects.filter(({ year }) => Number(year) > 2010).length);
      expect(counted.total).toBeGreaterThan(50);
    }),
  );

  it.effect(
    'the total counts the rows that match, and is absent where the count of the service may not',
    ({ expect }) =>
      Effect.gen(function* () {
        const { ask, walk, service } = setup();
        const total = size.institutions;
        for (const query of [organizations, organizations.skip(40), organizations.limit(10)]) {
          const pages = yield* walk(query, { limit: 10 });
          expect(pages.every((page) => page.total === total)).toBe(true);
        }

        const byName = Query.select(Filter.type(Organization.Organization, { name: Filter.neq('A') }));
        const absent = {
          text: yield* ask(byName),
          keys: yield* ask(organizations, { constrain: { keys: rowKeys(range(0, 20)) } }),
          firstKey: yield* ask(people, { constrain: { field: 'organization', keys: rowKeys([7]) } }),
          split: yield* ask(publications, { constrain: { field: 'authors', keys: rowKeys(range(0, 150)) } }),
          window: yield* ask(organizations, { limit: 0 }),
        };
        const search = Query.select(Filter.and(Filter.type(Organization.Organization), Filter.text('a')));
        expect(yield* ask(search, { mount: countedMount })).toHaveProperty('total');
        for (const [label, answer] of Object.entries(absent)) {
          expect(answer, label).not.toHaveProperty('total');
        }
        service.refuse(429);
        expect(yield* ask(organizations)).not.toHaveProperty('total');

        const big = setup({ institutions: Limits.MAX_PAGE_ROWS + 10 });
        expect(yield* big.ask(organizations, { limit: Limits.MAX_PAGE_ROWS + 1 })).not.toHaveProperty('total');
      }),
  );

  it.effect('an order by text says that it is the order of the source', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const answer = yield* ask(organizations.orderBy(Order.property('name', 'asc')), { limit: 20 });
      expect(answer.objects).toHaveLength(20);
      expect(answer.state.sourceOrder).toBe(true);
    }),
  );

  it.effect('an order by text of rows sorted here is not that of the source', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const query = organizations.orderBy(Order.property('name', 'asc'));
      const byKey = yield* ask(query, { constrain: { keys: rowKeys(range(0, 20)) } });
      expect(byKey.objects).toHaveLength(20);
      expect(byKey.state.sourceOrder).toBe(false);

      const split = people.orderBy(Order.property('fullName', 'asc'));
      const ofSplit = yield* ask(split, { constrain: { field: 'organization', keys: rowKeys(range(0, 120)) } });
      expect(ofSplit.objects.length).toBeGreaterThan(100);
      expect(ofSplit.state.sourceOrder).toBe(false);
    }),
  );

  it.effect('rows sorted here follow the value that the row shows', ({ expect }) =>
    Effect.gen(function* () {
      const records = [
        { id: 'https://openalex.org/I1', given: 'Ada', family: 'Zulu', size: '10', at: 90, flag: 1 },
        { id: 'https://openalex.org/I2', given: 'Ada', family: 'Alpha', size: '2', at: 60, flag: 0 },
        { id: 'https://openalex.org/I3', given: null, family: null, size: 'many', at: null, flag: null },
      ];
      const fields: Mount.FieldMapping[] = [
        { kind: 'concat', field: 'name', columns: ['given', 'family'], separator: ' ', sort: 'given' },
        { kind: 'column', field: 'size', column: 'size', codec: 'number', sort: 'size' },
        { kind: 'column', field: 'at', column: 'at', codec: 'unix-s', sort: 'at' },
        { kind: 'column', field: 'flag', column: 'flag', codec: 'boolean', sort: 'flag' },
        { kind: 'column', field: 'label', column: 'size', codec: 'string', sort: 'size' },
      ];
      const mount: Mount.Mount = { ...openAlexMount, types: [{ ...institutions, fields }] };
      const { ask, walk } = setup({}, { fetch: fixedRecords(records) });
      const constrain = { keys: rowKeys([1, 2, 3]) };
      const byField = (property: string) =>
        organizations.orderBy(Order.property<Organization.Organization & Record<string, unknown>>(property, 'asc'));

      // A time is in milliseconds, as SQL sources have it, so that the two merge.
      const expected: Record<string, unknown[][]> = {
        name: [
          [3, null],
          [2, 'Ada Alpha'],
          [1, 'Ada Zulu'],
        ],
        size: [
          [3, null],
          [2, 2],
          [1, 10],
        ],
        at: [
          [3, null],
          [2, 60_000],
          [1, 90_000],
        ],
        flag: [
          [3, null],
          [2, 0],
          [1, 1],
        ],
        label: [
          [1, '10'],
          [2, '2'],
          [3, 'many'],
        ],
      };
      for (const [property, rows] of Object.entries(expected)) {
        const answer = yield* ask(byField(property), { mount, constrain });
        const keys = keysOf(answer);
        expect(
          answer.positions.map(([value], index) => [keys[index], value]),
          property,
        ).toEqual(rows);
        const pages = yield* walk(byField(property), { mount, constrain, limit: 1 });
        expect(keysOf(...pages), property).toEqual(keys);
      }
    }),
  );

  it.effect('an order by joined columns is refused where the service would order the rows', ({ expect }) =>
    Effect.gen(function* () {
      const name = (...columns: string[]): Mount.Mount => ({
        ...openAlexMount,
        types: [
          {
            ...institutions,
            fields: [{ kind: 'concat', field: 'name', columns, separator: ' ', sort: 'display_name' }],
          },
        ],
      });
      const { service, ask } = setup();
      const query = organizations.orderBy(Order.property('name', 'asc'));
      const error = yield* Effect.flip(ask(query, { mount: name('display_name', 'country_code') }));
      expect(error._tag).toBe('UnsupportedQueryError');
      expect(service.requests).toEqual([]);
      expect((yield* ask(query, { mount: name('display_name'), limit: 5 })).objects).toHaveLength(5);
    }),
  );

  it.effect('a time finds its row only as the row writes it', ({ expect }) =>
    Effect.gen(function* () {
      const field: Mount.FieldMapping = {
        kind: 'column',
        field: 'at',
        column: 'at',
        codec: 'unix-s',
        filter: 'at',
      };
      const mount: Mount.Mount = { ...openAlexMount, types: [{ ...institutions, fields: [field] }] };
      const { ask } = setup({}, { fetch: fixedRecords([{ id: 'https://openalex.org/I1', at: 60 }]) });
      const at = (time: string) =>
        ask(Query.select(Filter.and(Filter.type(Organization.Organization), Filter.props({ at: time }))), { mount });
      expect((yield* at('1970-01-01T00:01:00.000Z')).objects).toMatchObject([{ at: '1970-01-01T00:01:00.000Z' }]);
      for (const time of ['1970-01-01T00:01:00Z', '1970-01-01T00:01:00.500Z', 'never']) {
        const answer = yield* at(time);
        expect(answer.objects, time).toEqual([]);
        expect(answer.state.truncated).toBe(false);
      }
    }),
  );

  it.effect('a number compares with a column only where the mount says that it holds numbers', ({ expect }) =>
    Effect.gen(function* () {
      const withCodec = (codec?: Mount.Codec): Mount.Mount => ({
        ...openAlexMount,
        types: [
          {
            ...institutions,
            fields: [{ kind: 'column', field: 'worksCount', column: 'works_count', codec, filter: 'works_count' }],
          },
        ],
      });
      const { ask } = setup();
      const byCount = (worksCount: unknown, codec?: Mount.Codec) =>
        ask(Query.select(Filter.and(Filter.type(Organization.Organization), Filter.props({ worksCount }))), {
          mount: withCodec(codec),
        });
      const all = yield* ask(organizations, { mount: withCodec() });
      const [{ worksCount }] = all.objects;
      const count = all.objects.filter((object) => object.worksCount === worksCount).length;
      for (const filter of [worksCount, Filter.gt(worksCount), Filter.neq(worksCount)]) {
        const answer = yield* byCount(filter);
        expect(answer.objects).toEqual([]);
        expect(answer.state.truncated).toBe(true);
      }
      expect((yield* byCount(worksCount, 'number')).objects).toHaveLength(count);
      expect((yield* byCount(Filter.neq(worksCount), 'number')).objects).toHaveLength(size.institutions - count);
    }),
  );

  describe('a service that ignores the case of a filter', () => {
    const caseless = ['country_code', 'display_name'];

    it.effect('gives no row that shows the value in another case', ({ expect }) =>
      Effect.gen(function* () {
        const service = makeOpenAlexService(size, { caseless });
        const { ask } = setup({}, { fetch: service.fetch });
        const upper = yield* ask(byCountry('US'), { mount: countedMount });
        expect(upper.objects.length).toBeGreaterThan(50);
        expect(upper.objects.every(({ country }) => country === 'US')).toBe(true);
        expect(upper.state.truncated).toBe(false);

        for (const country of ['us', Filter.in('us', 'gb')]) {
          const lower = yield* ask(byCountry(country), { mount: countedMount });
          expect(lower.objects).toEqual([]);
          expect(lower.state).toMatchObject({ state: 'ok', truncated: false });
        }

        // The service leaves out the rows that show `US`, which are not equal to `us`.
        const others = yield* ask(byCountry(Filter.neq('us')), { mount: countedMount });
        expect(others.objects.length).toBeGreaterThan(0);
        expect(others.state.truncated).toBe(true);
      }),
    );

    it.effect('loses and repeats no row over the pages of a walk', ({ expect }) =>
      Effect.gen(function* () {
        const service = makeOpenAlexService({ ...size, institutions: 900 }, { caseless });
        const { ask, walk } = setup({}, { fetch: mixCase(service) });
        const everything = yield* ask(organizations, { mount: countedMount, limit: 900 });
        const expected = keysOf(everything).filter((_, index) => everything.objects[index].country === 'us');
        expect(expected.length).toBeGreaterThan(150);

        for (const limit of [7, 60]) {
          const pages = yield* walk(byCountry('us'), { mount: countedMount, limit });
          expect(keysOf(...pages)).toEqual(expected);
          expect(pages.slice(0, -1).every(({ rows }) => rows.length === limit)).toBe(true);
          expect(pages.every(({ state }) => !state.truncated)).toBe(true);
          const skipped = yield* walk(byCountry('us').skip(20), { mount: countedMount, limit });
          expect(keysOf(...skipped)).toEqual(expected.slice(20));
        }
        const ordered = byCountry('us').orderBy(
          Order.property<{ country: unknown; worksCount: number }>('worksCount', 'desc'),
        );
        const pages = yield* walk(ordered, { mount: countedMount, limit: 40 });
        expect(new Set(keysOf(...pages))).toEqual(new Set(expected));
        expect(keysOf(...pages)).toHaveLength(expected.length);
      }),
    );

    it.effect('checks the rows it reads by key', ({ expect }) =>
      Effect.gen(function* () {
        const service = makeOpenAlexService(size, { caseless });
        const { ask } = setup({}, { fetch: service.fetch });
        const constrain = { keys: rowKeys(range(0, 40)) };
        const upper = yield* ask(byCountry('US'), { mount: countedMount, constrain });
        expect(upper.objects.length).toBeGreaterThan(0);
        expect((yield* ask(byCountry('us'), { mount: countedMount, constrain })).objects).toEqual([]);
      }),
    );

    it.effect('gives a row once when two lists of a split filter match it', ({ expect }) =>
      Effect.gen(function* () {
        const service = makeOpenAlexService(size, { caseless });
        const { ask, walk } = setup({}, { fetch: service.fetch });
        const all = yield* ask(organizations);
        const name = String(all.objects.find(({ name }) => /^[A-Z][a-z]+$/.test(String(name).split(' ')[0]))?.name);
        const expected = keysOf(all).filter((_, index) => all.objects[index].name === name);
        const names = [name.toUpperCase(), ...range(0, 120).map((index) => `None ${index}`), name];
        const query = Query.select(Filter.type(Organization.Organization, { name: Filter.in(...names) }));
        expect(keysOf(yield* ask(query))).toEqual(expected);
        expect(keysOf(...(yield* walk(query, { limit: 1 })))).toEqual(expected);
      }),
    );

    it.effect('stops at the call limit when it drops every row', ({ expect }) =>
      Effect.gen(function* () {
        const service = makeOpenAlexService({ ...size, institutions: 32_000 }, { caseless });
        const { ask } = setup({}, { fetch: service.fetch });
        const error = yield* Effect.flip(ask(byCountry('us'), { mount: countedMount, limit: 5 }));
        expect(error._tag).toBe('UnsupportedQueryError');
        expect(service.requests).toHaveLength(Limits.MAX_REQUESTS);
      }),
    );
  });

  it.effect('a filter that contains an author finds the works of that author', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const [id] = yield* encodeIds(authors, [7]);
      const ref = Ref.fromURI(EID.make({ entityId: EntityId.make(id) }));
      const byAuthors = (authors: unknown) =>
        ask(Query.select(Filter.and(Filter.type(Work), Filter.props({ authors }))));
      const all = yield* ask(publications);
      const expected = all.objects.filter((object) => JSON.stringify(object.authors).includes(id));
      expect(expected.length).toBeGreaterThan(0);
      expect((yield* byAuthors(Filter.contains(ref.noInline().encode()))).objects).toEqual(expected);
      expect((yield* byAuthors(ref)).objects).toEqual([]);
    }),
  );

  it.effect('text with a space is matched whole', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const all = yield* ask(organizations);
      const name =
        all.objects.map(({ name }) => String(name)).find((name) => /^[^,|!:+"]* [^,|!:+"]*$/.test(name)) ?? '';
      const expected = all.objects.filter((object) => object.name === name).map(({ id }) => id);
      const answer = yield* ask(Query.select(Filter.type(Organization.Organization, { name })));
      expect(answer.objects.map(({ id }) => id)).toEqual(expected);
      expect(expected.length).toBeGreaterThan(0);
    }),
  );

  it.effect('a second page that is refused without a key leaves the first page, as a cut answer', ({ expect }) =>
    Effect.gen(function* () {
      const service = makeOpenAlexService(size, { keyless: true });
      const { ask } = setup({}, { fetch: service.fetch });
      expect((yield* ask(organizations, { limit: 200 })).objects).toHaveLength(200);
      const answer = yield* ask(organizations, { limit: 201 });
      expect(answer.objects).toHaveLength(200);
      expect(answer.state).toMatchObject({ state: 'ok', truncated: true });
      expect(answer.total).toBeUndefined();
      expect((yield* setup({}, { fetch: service.fetch, key: 'test-key' }).ask(organizations)).objects).toHaveLength(
        250,
      );
    }),
  );

  it.effect('a position holds the sort values, the key, the cursor and the index', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const query = publications.orderBy(Order.property('year', 'desc'), Order.property('citations', 'asc'));
      const answer = yield* ask(query, { limit: 201 });
      expect(answer.order).toEqual([
        { direction: 'desc', integer: false },
        { direction: 'asc', integer: false },
        { direction: 'asc', integer: true },
      ]);
      const [first, second] = answer.objects;
      const [firstKey, secondKey] = keysOf(answer);
      expect(answer.positions.slice(0, 2)).toEqual([
        [first.year, first.citations, String(firstKey), 'c:', 0],
        [second.year, second.citations, String(secondKey), 'c:', 1],
      ]);
      const cursor = paramsOf(service.requests[1]).get('cursor');
      expect(answer.positions[200].slice(-2)).toEqual([`c:${cursor}`, 0]);
    }),
  );

  it.effect('a walk by position returns every row once, and requests the page it left again', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask, walk } = setup();
      const whole = yield* ask(organizations);
      expect(whole.rows).toHaveLength(size.institutions);
      service.requests.length = 0;

      const pages = yield* walk(organizations, { limit: 30 });
      expect(keysOf(...pages)).toEqual(keysOf(whole));
      expect(pages.map(({ rows }) => rows.length)).toEqual([30, 30, 30, 30, 30, 30, 30, 30, 10]);
      const cursors = service.requests.map((request) => paramsOf(request).get('cursor'));
      expect(cursors[1]).toBe(cursors[0]);
      expect(pages.every(({ state }) => !state.truncated)).toBe(true);
    }),
  );

  it.effect('a walk may change its page size', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const whole = yield* ask(organizations);
      const first = yield* ask(organizations, { limit: 210 });
      const second = yield* ask(organizations, { limit: 1, after: first.positions[204] });
      const third = yield* ask(organizations, { limit: 100, after: second.positions[0] });
      expect(keysOf(second, third)).toEqual(keysOf(whole).slice(205));
    }),
  );

  it.effect('nothing comes after the last row', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      for (const query of [organizations, organizations.skip(40)]) {
        const whole = yield* ask(query);
        const answer = yield* ask(query, { after: whole.positions.at(-1) });
        expect(answer.objects).toEqual([]);
        expect(answer.positions).toEqual([]);
        expect(answer.state).toMatchObject({ state: 'ok', truncated: false });
      }
    }),
  );

  it.effect('skip pages by number', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask, walk } = setup();
      const whole = yield* ask(organizations);
      service.requests.length = 0;

      const pages = yield* walk(organizations.skip(40), { limit: 90 });
      expect(keysOf(...pages)).toEqual(keysOf(whole).slice(40));
      expect(service.requests.every((request) => paramsOf(request).has('page'))).toBe(true);
      expect(pages[0].positions[0].slice(-2)).toEqual(['p:1', 40]);
      expect(pages.at(-1)?.positions.at(-1)?.slice(-2)).toEqual(['p:2', 49]);
    }),
  );

  it.effect('page numbers end at the offset the service reaches, and the answer is then truncated', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup({ institutions: 10_050 });
      const past = yield* ask(organizations.skip(10_001));
      expect(past.objects).toEqual([]);
      expect(past.state).toMatchObject({ state: 'ok', truncated: true });
      expect(service.requests).toEqual([]);

      const edge = yield* ask(organizations.skip(9_950));
      expect(edge.objects).toHaveLength(50);
      expect(edge.state.truncated).toBe(true);
      const after = yield* ask(organizations.skip(9_950), { after: edge.positions.at(-1) });
      expect(after.objects).toEqual([]);
      expect(after.state.truncated).toBe(true);
    }),
  );

  it.effect('one id is read at its own address', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const [id] = yield* encodeIds(institutions, [7]);
      const answer = yield* ask(Query.select(Filter.id(id)));
      expect(answer.objects.map((object) => object.id)).toEqual([id]);
      expect(service.requests).toEqual(['/institutions/I7?select=id,display_name,homepage_url']);
    }),
  );

  it.effect('an id with no record, and one that is no address, give no row', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const answer = yield* ask(organizations, { constrain: { keys: rowKeys([9_999]) } });
      expect(answer.objects).toEqual([]);
      expect(answer.state).toMatchObject({ state: 'ok', truncated: false });
      expect(service.requests).toHaveLength(1);

      const mount: Mount.Mount = {
        ...openAlexMount,
        types: [{ ...institutions, id: { kind: 'hash', columns: ['id'] } }],
      };
      for (const key of ['', '.', '..']) {
        const none = yield* ask(organizations, { mount, constrain: { keys: [[key]] } });
        expect(none.objects).toEqual([]);
        expect(none.state.state).toBe('ok');
      }
      expect(service.requests).toHaveLength(1);
    }),
  );

  it.effect('many ids are read in batches, in their own order', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask, walk } = setup();
      const keys = range(0, 250).reverse();
      const ids = yield* encodeIds(institutions, keys);
      const query = Query.select(Filter.id(...ids));
      const answer = yield* ask(query);
      expect(answer.objects.map(({ id }) => id)).toEqual(ids);
      const filters = service.requests.map((request) => paramsOf(request).get('filter') ?? '');
      expect(filters.map((filter) => filter.split('|').length)).toEqual([100, 100, 50]);
      expect(filters.every((filter) => filter.startsWith('openalex:"I'))).toBe(true);

      expect(keysOf(...(yield* walk(query, { limit: 70 })))).toEqual(keys);
      expect(keysOf(yield* ask(query.skip(20), { limit: 5 }))).toEqual(keys.slice(20, 25));
    }),
  );

  it.effect('ids in batches come back in the order of the query, when it has one', ({ expect }) =>
    Effect.gen(function* () {
      const { ask, walk } = setup();
      const ids = yield* encodeIds(works, range(0, 250));
      const query = Query.select(Filter.and(Filter.type(Work), Filter.id(...ids))).orderBy(
        Order.property('year', 'desc'),
      );
      const whole = yield* ask(query);
      const years = whole.objects.map(({ year }) => Number(year));
      expect(years).toHaveLength(250);
      expect(years).toEqual([...years].sort((left, right) => right - left));
      expect(keysOf(...(yield* walk(query, { limit: 60 })))).toEqual(keysOf(whole));
      expect(keysOf(yield* ask(query.skip(10), { limit: 5 }))).toEqual(keysOf(whole).slice(10, 15));
    }),
  );

  it.effect('ids keep the other filters of the query', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const all = yield* ask(publications);
      const { year } = all.objects[0];
      const [key] = keysOf(all);
      service.requests.length = 0;
      const ids = yield* encodeIds(works, [key]);
      const ofYear = (value: number) =>
        Query.select(Filter.and(Filter.type(Work), Filter.id(...ids), Filter.props({ year: value })));
      expect(keysOf(yield* ask(ofYear(Number(year))))).toEqual([key]);
      expect(keysOf(yield* ask(ofYear(1900)))).toEqual([]);
      expect(service.requests.every((request) => paramsOf(request).get('filter')?.includes('openalex:"W'))).toBe(true);
    }),
  );

  it.effect('more ids than the call limit are refused before any request', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const error = yield* Effect.flip(ask(organizations, { constrain: { keys: rowKeys(range(0, 5_100)) } }));
      expect(error._tag).toBe('UnsupportedQueryError');
      expect(error.message).toContain('50');
      expect(service.requests).toEqual([]);
    }),
  );

  it.effect('T-16: people of an institution are those whose first institution it is', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      const answer = yield* ask(people, { constrain: { field: 'organization', keys: [[7n]] } });
      expect(paramsOf(service.requests[0]).get('filter')).toBe('last_known_institutions.id:"I7"');
      expect(keysOf(answer).sort((left, right) => left - right)).toEqual([7, 257]);
      const [organization] = yield* encodeIds(institutions, [7]);
      for (const object of answer.objects) {
        expect(JSON.stringify(object.organization)).toContain(organization);
      }
    }),
  );

  it.effect('a skip counts the people it returns, not the rows the service sends', ({ expect }) =>
    Effect.gen(function* () {
      const { ask, walk } = setup();
      // Every other key, so that half of the rows the service sends match by their second institution.
      const constrain = { field: 'organization', keys: rowKeys(range(0, 40).map((index) => index * 2)) };
      const whole = keysOf(yield* ask(people, { constrain }));
      expect(whole.length).toBeGreaterThan(20);
      expect(keysOf(...(yield* walk(people.skip(5), { limit: 7, constrain })))).toEqual(whole.slice(5));
    }),
  );

  it.effect('more keys than one filter holds are split, and no row comes twice', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask, walk } = setup();
      const constrain = { field: 'organization', keys: rowKeys(range(0, 230)) };
      const expected = range(0, size.authors).filter((index) => (institutionsOf(index)[0] ?? 999) < 230);
      const sorted = (keys: number[]) => [...keys].sort((left, right) => left - right);
      expect(sorted(keysOf(yield* ask(people, { constrain })))).toEqual(expected);
      expect(service.requests).toHaveLength(3);
      expect(sorted(keysOf(...(yield* walk(people, { limit: 90, constrain }))))).toEqual(expected);

      // A work of three authors matches several batches.
      const written = { field: 'authors', keys: rowKeys(range(0, 400).reverse()) };
      expect(sorted(keysOf(yield* ask(publications, { constrain: written })))).toEqual(range(0, size.works));
      const query = publications.orderBy(Order.property('citations', 'desc'));
      const pages = yield* walk(query, { limit: 80, constrain: written });
      expect(sorted(keysOf(...pages))).toEqual(range(0, size.works));
      const citations = pages.flatMap(({ objects }) => objects.map((object) => Number(object.citations)));
      expect(citations).toEqual([...citations].sort((left, right) => right - left));
    }),
  );

  it.effect('a page stops at the row cap and says it is truncated', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup({ institutions: Limits.MAX_PAGE_ROWS + 10 });
      const answer = yield* ask(organizations, { limit: Limits.MAX_PAGE_ROWS + 1 });
      expect(answer.objects).toHaveLength(Limits.MAX_PAGE_ROWS);
      expect(answer.positions).toHaveLength(Limits.MAX_PAGE_ROWS);
      expect(answer.state.truncated).toBe(true);
    }),
  );

  it.effect('a query that can match nothing, or asks for nothing, sends no request', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      expect((yield* ask(organizations, { limit: 0 })).objects).toEqual([]);
      const none = yield* ask(organizations, { constrain: { keys: [] } });
      expect(none.objects).toEqual([]);
      expect(none.state.truncated).toBe(false);
      const cut = yield* ask(Query.select(Filter.type(Organization.Organization, { website: 'x' })));
      expect(cut.objects).toEqual([]);
      expect(cut.state.truncated).toBe(true);
      expect(service.requests).toEqual([]);
    }),
  );

  it.effect('a refusal for rate or budget is a limited state, and is not retried', ({ expect }) =>
    Effect.gen(function* () {
      for (const status of [429, 403]) {
        const { service, ask } = setup();
        service.refuse(status);
        const answer = yield* ask(organizations);
        expect(answer.objects).toEqual([]);
        expect(answer.state.state).toBe('limited');
        expect(service.requests).toHaveLength(1);
      }
    }),
  );

  it.effect('a refusal later on drops the rows read before it, and is not retried', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      service.refuse(429, 1);
      const answer = yield* ask(organizations);
      expect(answer).toMatchObject({ rows: [], objects: [], positions: [] });
      expect(answer.state.state).toBe('limited');
      expect(service.requests).toHaveLength(2);

      service.refuse(429, 1);
      const query = publications.orderBy(Order.property('year', 'desc'));
      const sorted = yield* ask(query, { constrain: { keys: rowKeys(range(0, 200)) } });
      expect(sorted.objects).toEqual([]);
      expect(sorted.state.state).toBe('limited');
    }),
  );

  it.effect('a server error or a failed connection is a SourceError of the mount', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      service.refuse(500);
      const error = yield* Effect.flip(ask(organizations));
      expect(error).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
      expect(error.message).toContain('500');

      const offline = setup({}, { fetch: () => Promise.reject(new Error('offline')) });
      expect(yield* Effect.flip(offline.ask(organizations))).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
    }),
  );

  it.effect('a record with no readable id is a SourceError', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup(
        {},
        { fetch: () => Promise.resolve(Response.json({ meta: { count: 1 }, results: [{ id: null }] })) },
      );
      expect(yield* Effect.flip(ask(organizations))).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
    }),
  );

  it.effect('a position that does not fit the query is refused', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup();
      for (const after of [['1'], ['1', 'c:*'], ['1', 'x:*', 0], ['1', 'c:*', -2], ['1', 'c9:*', 0], ['1', 'k:', 0]]) {
        const error = yield* Effect.flip(ask(organizations, { after }));
        expect(error._tag, JSON.stringify(after)).toBe('UnsupportedQueryError');
      }
      expect(service.requests).toEqual([]);
    }),
  );

  it.effect('a filter value the service cannot take is refused', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const error = yield* Effect.flip(ask(Query.select(Filter.type(Organization.Organization, { name: 'A, B' }))));
      expect(error._tag).toBe('UnsupportedQueryError');
    }),
  );

  it.effect('the key goes with every request', ({ expect }) =>
    Effect.gen(function* () {
      const { service, ask } = setup({}, { key: 'test-key' });
      yield* ask(organizations, { limit: 1 });
      yield* ask(organizations, { constrain: { keys: rowKeys([1]) } });
      expect(service.requests.map((request) => paramsOf(request).get('api_key'))).toEqual(['test-key', 'test-key']);
    }),
  );

  it.effect('the key is sent over https alone, or to this machine', ({ expect }) =>
    Effect.gen(function* () {
      const key = 'test-key';
      const refused = ['http://api.example.org', 'http://localhost.example.org', 'http://127.0.0.2', 'http://[::2]:80'];
      for (const baseUrl of refused) {
        const { service, ask } = setup({}, { baseUrl, key });
        const errors = [
          yield* Effect.flip(ask(organizations)),
          yield* Effect.flip(ask(organizations, { constrain: { keys: rowKeys([1]) } })),
          yield* Effect.flip(HttpAdapter.check({ baseUrl, profile, fetch: service.fetch, key }, openAlexMount)),
        ];
        for (const error of errors) {
          expect(error).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
          expect(error.message).toContain('https');
          expect(printed(error)).not.toContain(key);
          expect(printed(error)).not.toContain(new URL(baseUrl).host);
        }
        expect(service.requests, baseUrl).toEqual([]);
        expect((yield* setup({}, { baseUrl }).ask(organizations, { limit: 1 })).objects).toHaveLength(1);
      }
      for (const baseUrl of [BASE, 'http://localhost:8080', 'http://127.0.0.1:8080', 'http://[::1]:8080']) {
        const answer = yield* setup({}, { baseUrl, key }).ask(organizations, { limit: 1 });
        expect(answer.objects, baseUrl).toHaveLength(1);
      }
    }),
  );

  it.effect('no error holds the key', ({ expect }) =>
    Effect.gen(function* () {
      const key = 'secret/key +1';
      const spellings = [key, encodeURIComponent(key), 'secret%2Fkey+%2B1', 'secret'];
      const failing = [
        { fetch: (request: Request) => Promise.reject(new Error(`request to ${request.url} failed`)) },
        { fetch: () => Promise.reject(new Error(`bad key ${key}`, { cause: new Error(key) })) },
        { fetch: () => Promise.reject(new Error(`GET /institutions?api_key=${encodeURI(key)} failed`)) },
        { baseUrl: 'https://user:password@api.openalex.org' },
        { fetch: () => Promise.resolve(new Response(`<html>${key}</html>`)) },
      ];
      for (const options of failing) {
        const { ask } = setup({}, { key, ...options });
        for (const constrain of [undefined, { keys: rowKeys([1]) }]) {
          const error = yield* Effect.flip(ask(organizations, { constrain }));
          expect(error).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
          expect(error.message).toContain('institutions');
          const text = printed(error);
          expect(spellings.filter((spelling) => text.includes(spelling))).toEqual([]);
          expect(text).not.toContain('password');
        }
      }
    }),
  );

  it.effect('a refusal that repeats the key in any spelling shows none of it', ({ expect }) =>
    Effect.gen(function* () {
      const key = 'a b/c+d%e';
      const lower = (text: string) => text.replace(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase());
      const spellings = [
        key,
        encodeURIComponent(key),
        encodeURI(key),
        new URLSearchParams({ key }).toString().slice('key='.length),
        'a+b/c+d%e',
        'a+b%2Fc%2Bd%e',
      ].flatMap((spelling) => [spelling, lower(spelling)]);
      const messages = (request: Request) => [
        `bad request ${request.url} here`,
        `bad request ${lower(request.url)} here`,
        `bad query ${new URL(request.url).search.slice(1)} here`,
        `bad query "${lower(new URL(request.url).search.slice(1))}" here`,
        // The service may cut the key short.
        'bad query per-page=1&api_key=a%20b&select=id here',
        ...spellings.map((spelling) => `bad key ${spelling} here`),
      ];
      const count = messages(new Request(`${BASE}?api_key=x`)).length;
      for (let index = 0; index < count; index++) {
        const fetch = async (request: Request) => Response.json({ message: messages(request)[index] }, { status: 400 });
        const error = yield* Effect.flip(setup({}, { key, fetch }).ask(organizations));
        const mount: Mount.Mount = { ...openAlexMount, types: [institutions] };
        const issues = yield* HttpAdapter.check({ baseUrl: BASE, profile, fetch, key }, mount);
        expect(issues.length).toBeGreaterThan(0);
        for (const text of [printed(error), printed(issues)]) {
          expect(text).toContain('bad ');
          expect(text, text).not.toMatch(/a(?: |\+|%20)b|c(?:\+|%2b)d|d%(?:25)?e/i);
        }
      }
    }),
  );

  it.effect('a thrown error that repeats the key in any spelling shows none of it', ({ expect }) =>
    Effect.gen(function* () {
      const key = 'a b/c+d%e';
      const spellings = [
        key,
        encodeURIComponent(key),
        encodeURI(key),
        new URLSearchParams({ key }).toString().slice('key='.length),
        key.replaceAll(' ', '+'),
        encodeURIComponent(key).replace(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase()),
      ];
      const texts = spellings.flatMap((spelling) => [
        spelling,
        `"${spelling}"`,
        `api_key=${spelling}&z=1`,
        `https://api.example.org/x?api_key=${spelling}&z=1`,
        `"https://api.example.org/x?api_key=${spelling}"`,
        `https://api.example.org/${spelling}/x`,
      ]);
      const mount: Mount.Mount = { ...openAlexMount, types: [institutions] };
      const shown: string[] = [];
      for (const text of texts) {
        const fetch = () => Promise.reject(new Error(`bad ${text} x`));
        const { ask } = setup({}, { key, fetch });
        for (const error of [
          yield* Effect.flip(ask(organizations)),
          yield* Effect.flip(ask(organizations, { constrain: { keys: rowKeys([1]) } })),
          yield* Effect.flip(HttpAdapter.check({ baseUrl: BASE, profile, fetch, key }, mount)),
        ]) {
          expect(error).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
          expect(error.message).toContain('bad ');
          const all = printed(error);
          if (/a(?: |\+|%20)b|b(?:\/|%2f)c|c(?:\+|%2b)d|d%(?:25)?e|example\.org/i.test(all)) {
            shown.push(`${text} -> ${error.message}`);
          }
        }
      }
      expect(shown).toEqual([]);
    }),
  );

  it.effect('a key that is encoded more than once is shown at no depth', ({ expect }) =>
    Effect.gen(function* () {
      const key = 'a b/c+d%e';
      const lower = (text: string) => text.replace(/%[0-9A-F]{2}/g, (hex) => hex.toLowerCase());
      const encodings = [encodeURIComponent(key), new URLSearchParams({ key }).toString().slice('key='.length)];
      const mount: Mount.Mount = { ...openAlexMount, types: [institutions] };
      for (const encoding of encodings) {
        let spelling = encoding;
        for (let depth = 2; depth <= 4; depth++) {
          spelling = encodeURIComponent(spelling);
          for (const text of [spelling, lower(spelling)]) {
            const message = `bad key ${text} here`;
            const refusing = async () => Response.json({ message }, { status: 400 });
            const throwing = () => Promise.reject(new Error(message));
            const shown = [
              yield* Effect.flip(setup({}, { key, fetch: refusing }).ask(organizations)),
              yield* Effect.flip(setup({}, { key, fetch: throwing }).ask(organizations)),
              yield* HttpAdapter.check({ baseUrl: BASE, profile, fetch: refusing, key }, mount),
            ].map(printed);
            for (const output of shown) {
              expect(output).toContain('bad key *** here');
              expect(output).not.toMatch(/%(?:25)*2[05bf]/i);
            }
          }
        }
      }
    }),
  );

  it.effect('a request with a key follows no redirect', ({ expect }) =>
    Effect.gen(function* () {
      const target = 'http://elsewhere.example.org/institutions?api_key=test-key';
      const moved = () => new Response(null, { status: 302, headers: { location: target } });
      // What a browser makes of a redirect that it is told not to follow.
      const opaque = () =>
        Object.defineProperties(new Response(null), {
          type: { value: 'opaqueredirect' },
          status: { value: 0 },
          ok: { value: false },
        });
      const mount: Mount.Mount = { ...openAlexMount, types: [institutions] };
      for (const answer of [moved, opaque]) {
        const sent: Request[] = [];
        const fetch = async (request: Request): Promise<Response> => {
          sent.push(request);
          return answer();
        };
        const { ask } = setup({}, { fetch, key: 'test-key' });
        for (const error of [
          yield* Effect.flip(ask(organizations)),
          yield* Effect.flip(ask(organizations, { constrain: { keys: rowKeys([1, 2]) } })),
          yield* Effect.flip(ask(organizations, { constrain: { keys: rowKeys([1]) } })),
          yield* Effect.flip(HttpAdapter.check({ baseUrl: BASE, profile, fetch, key: 'test-key' }, mount)),
        ]) {
          expect(error).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
          expect(error.message).toContain('the service redirected');
          expect(printed(error)).not.toMatch(/test-key|https?:|example\.org|api\.openalex/);
        }
        expect(sent.every(({ url }) => url.startsWith(BASE))).toBe(true);
        expect(sent.map(({ redirect }) => redirect)).toEqual(['manual', 'manual', 'manual', 'manual']);
      }

      // Without a key there is nothing to keep from the next host.
      const followed: string[] = [];
      const service = makeOpenAlexService({ institutions: 3, authors: 3, works: 3 });
      const fetch = async (request: Request): Promise<Response> => {
        followed.push(request.redirect);
        return service.fetch(request);
      };
      // Each read is a request, so the second is not answered from what the first gave.
      const { ask } = setup({}, { fetch, recordTtl: 0 });
      expect((yield* ask(organizations)).objects).toHaveLength(3);
      expect((yield* ask(organizations, { constrain: { keys: rowKeys([1]) } })).objects).toHaveLength(1);
      expect(followed).toEqual(['follow', 'follow']);
    }),
  );

  it.effect('a record the service does not have is no row, with a key too', ({ expect }) =>
    Effect.gen(function* () {
      const fetch = async () => new Response(null, { status: 404 });
      const one = yield* setup({}, { fetch, key: 'test-key' }).ask(organizations, {
        constrain: { keys: rowKeys([1]) },
      });
      expect(one.objects).toEqual([]);
      expect(one.state).toMatchObject({ state: 'ok', truncated: false });
    }),
  );

  it.effect('a read by key goes on from the key of the position, though the list has changed', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup();
      const read = (keys: readonly number[], options: Options = {}) =>
        ask(organizations, { constrain: { keys: rowKeys(keys) }, ...options });

      const first = yield* read(range(0, 10), { limit: 3 });
      expect(keysOf(first)).toEqual([0, 1, 2]);
      const after = first.positions.at(-1);
      expect(keysOf(yield* read(range(1, 10), { after }))).toEqual(range(3, 10));
      expect(keysOf(yield* read([0, 1, ...range(3, 10)], { after }))).toEqual(range(3, 10));
      expect(keysOf(yield* read([0, 1], { after }))).toEqual([]);

      const mixed = yield* read([5, 1, 9, 3], { limit: 1 });
      const afterFive = mixed.positions.at(-1);
      expect(keysOf(yield* read([1, 5, 9, 3], { after: afterFive }))).toEqual([9, 3]);
      // What is left looks sorted, but the list the position comes from was not.
      for (const keys of [
        [1, 9, 3],
        [1, 3],
      ]) {
        const error = yield* Effect.flip(read(keys, { after: afterFive }));
        expect(error).toMatchObject({ _tag: 'UnsupportedQueryError', message: 'Position does not fit the query' });
      }
      expect(yield* Effect.flip(read([9, 1, 3], { after }))).toMatchObject({ _tag: 'UnsupportedQueryError' });
    }),
  );

  it.effect(
    'a row that matches a split filter by a key it does not show is left out, and the answer cut',
    ({ expect }) =>
      Effect.gen(function* () {
        const work = (index: number, authors: number[]) => ({
          id: `https://openalex.org/W${index}`,
          title: `Work ${index}`,
          authorships: authors.map((author) => ({ author: { id: `https://openalex.org/A${author}` } })),
        });
        const { ask } = setup({}, { fetch: fixedRecords([work(1, [0]), work(2, [999])]) });
        const constrain = { field: 'authors', keys: rowKeys(range(0, 101)) };
        for (const query of [publications, publications.orderBy(Order.property('year', 'asc'))]) {
          const answer = yield* ask(query, { constrain });
          expect(keysOf(answer)).toEqual([1]);
          expect(answer.state).toMatchObject({ state: 'ok', truncated: true });
        }
      }),
  );

  it.effect('a list that reaches the call limit returns its rows, and goes on from where it stopped', ({ expect }) =>
    Effect.gen(function* () {
      const constrain = { field: 'organization', keys: rowKeys([7]) };
      const { fetch, requests } = sparseAuthors(120, [0, 3, 110]);
      const { ask } = setup({}, { fetch });
      const first = yield* ask(people, { constrain });
      expect(keysOf(first)).toEqual([0, 3]);
      expect(first.state).toMatchObject({ state: 'ok', truncated: true });
      expect(requests).toHaveLength(Limits.MAX_REQUESTS);
      expect(first.positions[0].slice(-2)).toEqual(['c:', 0]);
      expect(first.positions[1].slice(-2)).toEqual(['c:50', -1]);

      // A caller that took the first row alone goes on after it.
      const second = yield* ask(people, { constrain, limit: 1, after: first.positions[0] });
      expect(keysOf(second)).toEqual([3]);

      // 50 more requests reach page 99 and find nothing.
      const error = yield* Effect.flip(ask(people, { constrain, after: first.positions[1] }));
      expect(error._tag).toBe('UnsupportedQueryError');
      expect(error.message).toContain('50');

      const near = setup({}, { fetch: sparseAuthors(80, [0, 60]).fetch });
      const pages = yield* near.walk(people, { constrain, limit: 500 });
      expect(pages.map((page) => keysOf(page))).toEqual([[0], [60]]);
    }),
  );

  it.effect('rows that must be sorted here are not returned in part at the call limit', ({ expect }) =>
    Effect.gen(function* () {
      const { ask } = setup({}, { fetch: sparseAuthors(120, [0, 3]).fetch });
      const query = people.orderBy(Order.property('fullName', 'asc'));
      const constrain = {
        field: 'organization',
        keys: rowKeys(
          range(0, 101)
            .filter((key) => key !== 8)
            .concat(200),
        ),
      };
      const error = yield* Effect.flip(ask(query, { constrain }));
      expect(error._tag).toBe('UnsupportedQueryError');
    }),
  );

  it.effect('a page stops at the byte cap, and the walk goes on', ({ expect }) =>
    Effect.gen(function* () {
      const records = range(0, 5).map((index) => ({
        id: `https://openalex.org/I${index}`,
        display_name: 'x'.repeat(1_000_000),
      }));
      const { ask, walk } = setup({}, { fetch: fixedRecords(records) });
      const answer = yield* ask(organizations);
      expect(answer.objects).toHaveLength(3);
      expect(answer.state.truncated).toBe(true);
      expect(keysOf(...(yield* walk(organizations, { limit: 500 })))).toEqual(range(0, 5));
    }),
  );

  describe('check', () => {
    it.effect('a mount the service takes has no issue, for one request a collection', ({ expect }) =>
      Effect.gen(function* () {
        const { service, issues } = check(openAlexMount);
        expect(yield* issues).toEqual([]);
        expect(service.requests).toHaveLength(3);
        const params = service.requests.map(paramsOf);
        expect(params.every((entry) => entry.get('per-page') === '1')).toBe(true);
        expect(params[2].get('select')).toBe(
          'id,title,publication_year,cited_by_count,best_oa_location,abstract_inverted_index,authorships',
        );
        const names = params[2]
          .get('filter')
          ?.split(',')
          .map((filter) => filter.split(':')[0]);
        expect(names).toEqual(['publication_year', 'cited_by_count', 'author.id', 'title.search']);
        expect(params[2].get('sort')).toBe('display_name:asc,publication_year:asc,cited_by_count:asc');
      }),
    );

    it.effect('every name the service does not have is an error of its type, for one more request', ({ expect }) =>
      Effect.gen(function* () {
        const sort = check(withFields({ kind: 'column', field: 'a', column: 'works_count', sort: 'nosuch' }));
        const issues = yield* sort.issues;
        expect(issues).toMatchObject([{ severity: 'error', path: 'types.0' }]);
        expect(issues[0].message).toContain('nosuch');
        expect(issues[0].message).toContain('works_count');
        expect(sort.service.requests).toHaveLength(4);

        const many = check(
          withFields(
            { kind: 'column', field: 'a', column: 'badColumn' },
            { kind: 'column', field: 'b', column: 'works_count', codec: 'number', filter: 'badFilter' },
            { kind: 'column', field: 'c', column: 'works_count', search: 'bad.search', sort: 'badSort' },
          ),
        );
        const found = yield* many.issues;
        expect(found.map(({ severity, path }) => [severity, path])).toEqual(Array(4).fill(['error', 'types.0']));
        for (const name of ['badColumn', 'badFilter', 'bad.search', 'badSort']) {
          expect(
            found.filter(({ message }) => message.includes(`does not take ${name}:`)),
            name,
          ).toHaveLength(1);
        }
        // One refusal lists the filters and sorts, and one the fields.
        expect(many.service.requests).toHaveLength(4);
      }),
    );

    it.effect('every bad name is read from the wording of the live service', ({ expect }) =>
      Effect.gen(function* () {
        const bodies = [twoUnknownFilters, unknownSelect];
        let sent = 0;
        const fetch = async () => Response.json(bodies[sent++], { status: 400 });
        const fields: Mount.FieldMapping[] = [
          { kind: 'column', field: 'a', column: 'no_such_field', filter: 'no_such_a', sort: 'no_such_b' },
          { kind: 'column', field: 'b', column: 'works_count', filter: 'works-count', search: 'display-name.search' },
        ];
        const mount = { ...openAlexMount, types: [{ ...institutions, fields: [...institutions.fields, ...fields] }] };
        const issues = yield* check(mount, { fetch }).issues;
        expect(issues.map(({ severity, message }) => [severity, /take (\S+):/.exec(message)?.[1]])).toEqual([
          ['error', 'no_such_a'],
          ['error', 'no_such_b'],
          ['error', 'no_such_field'],
        ]);
        expect(sent).toBe(2);
      }),
    );

    it.effect('a list of names that holds all of the mapping is one error, and is not asked again', ({ expect }) =>
      Effect.gen(function* () {
        let sent = 0;
        const fetch = async () => {
          sent++;
          return Response.json(twoUnknownFilters, { status: 400 });
        };
        const issues = yield* check({ ...openAlexMount, types: [institutions] }, { fetch }).issues;
        expect(issues).toMatchObject([{ severity: 'error', path: 'types.0' }]);
        expect(issues[0].message).toContain('no_such_a');
        expect(sent).toBe(1);
      }),
    );

    it.effect('a refusal of the value the check made up is a warning, as the name may be right', ({ expect }) =>
      Effect.gen(function* () {
        const issues = yield* check(
          withFields({ kind: 'column', field: 'country', column: 'country_code', filter: 'country_code' }),
        ).issues;
        expect(issues).toMatchObject([{ severity: 'warning', path: 'types.0' }]);
        expect(issues[0].message).toContain('is not a valid value for country_code');
      }),
    );

    it.effect('a refused value is a warning when the mount spells the name with hyphens', ({ expect }) =>
      Effect.gen(function* () {
        const { service, issues } = check(
          withFields({ kind: 'column', field: 'country', column: 'country_code', filter: 'country-code' }),
        );
        const found = yield* issues;
        expect(found).toMatchObject([{ severity: 'warning', path: 'types.0' }]);
        expect(found[0].message).toContain('tried for country-code:');
        // The probe goes again without the filter that was refused.
        expect(service.requests).toHaveLength(4);
        expect(service.requests[1]).not.toContain('country-code');
      }),
    );

    it.effect('a refusal of a number or a boolean the check made up is a warning too', ({ expect }) =>
      Effect.gen(function* () {
        const fetch = async (request: Request) => {
          const filter = paramsOf(request.url).get('filter') ?? '';
          const [name, value] = ['at:0', 'flag:true'].find((refused) => filter.includes(refused))?.split(':') ?? [];
          return name === undefined
            ? Response.json({ meta: { count: 0 }, results: [] })
            : Response.json({ message: `${value} is not a valid value for ${name}.` }, { status: 400 });
        };
        const fields: Mount.FieldMapping[] = [
          { kind: 'column', field: 'at', column: 'at', codec: 'unix-s', filter: 'at' },
          { kind: 'column', field: 'flag', column: 'flag', codec: 'boolean', filter: 'flag' },
        ];
        const issues = yield* check({ ...openAlexMount, types: [{ ...institutions, fields }] }, { fetch }).issues;
        expect(issues.map(({ severity, message }) => [severity, /tried for (\w+):/.exec(message)?.[1]])).toEqual([
          ['warning', 'at'],
          ['warning', 'flag'],
        ]);
      }),
    );

    it.effect('a refusal that names nothing of the mapping is one error, and is not asked again', ({ expect }) =>
      Effect.gen(function* () {
        for (const message of ['Something is wrong', undefined]) {
          let sent = 0;
          const fetch = async () => {
            sent++;
            return Response.json({ error: 'Invalid query', message }, { status: 400 });
          };
          const issues = yield* check({ ...openAlexMount, types: [institutions] }, { fetch }).issues;
          expect(issues).toMatchObject([{ severity: 'error', path: 'types.0' }]);
          expect(sent).toBe(1);
        }
        const stubborn = async () => Response.json({ message: 'display_name and id are odd' }, { status: 400 });
        const issues = yield* check({ ...openAlexMount, types: [institutions] }, { fetch: stubborn }).issues;
        expect(issues).toHaveLength(1);
      }),
    );

    it.effect('a collection the service does not have is an error', ({ expect }) =>
      Effect.gen(function* () {
        const { service, issues } = check({
          ...openAlexMount,
          types: [{ ...institutions, table: 'nosuch' }, authors, works],
        });
        const found = yield* issues;
        expect(found).toMatchObject([{ severity: 'error', path: 'types.0' }]);
        expect(found[0].message).toContain('nosuch');
        expect(service.requests).toHaveLength(3);
      }),
    );

    it.effect('a writable type is refused before any request', ({ expect }) =>
      Effect.gen(function* () {
        const types = [{ ...institutions, writable: true }, authors, works];
        const { service, issues } = check({ ...openAlexMount, types });
        expect((yield* issues).map(({ path }) => path)).toContain('types.0.writable');
        expect(service.requests).toEqual([]);
      }),
    );

    it.effect('a field that overwrites the id of the object is refused before any request', ({ expect }) =>
      Effect.gen(function* () {
        const { service, issues } = check(withFields({ kind: 'column', field: 'id', column: 'external_id' }));
        expect(yield* issues).toEqual([
          {
            severity: 'error',
            path: expect.stringMatching(/^types\.0\.fields\.\d+\.field$/),
            message: 'Field is reserved: id',
          },
        ]);
        expect(service.requests).toEqual([]);
      }),
    );

    it.effect('a ref to a type of another mount needs that type named', ({ expect }) =>
      Effect.gen(function* () {
        const mount: Mount.Mount = { ...openAlexMount, types: [works] };
        const unnamed = check(mount);
        expect((yield* unnamed.issues).map(({ message }) => message)).toEqual([
          `Type is not mapped: ${authors.typename}`,
        ]);
        expect(unnamed.service.requests).toEqual([]);
        const named = HttpAdapter.check({ baseUrl: BASE, profile, fetch: unnamed.service.fetch }, mount, {
          typenames: [authors.typename],
        });
        expect(yield* named).toEqual([]);
      }),
    );

    it.effect('a refusal for budget is an issue, and ends the check', ({ expect }) =>
      Effect.gen(function* () {
        const { service, issues } = check(openAlexMount);
        service.refuse(429, 1);
        const found = yield* issues;
        expect(found).toMatchObject([{ severity: 'error', path: 'types.1' }]);
        expect(found[0].message).toContain('budget');
        expect(service.requests).toHaveLength(2);
      }),
    );

    it.effect('a service that does not answer fails the check', ({ expect }) =>
      Effect.gen(function* () {
        const { service, issues } = check(openAlexMount);
        service.refuse(500);
        expect(yield* Effect.flip(issues)).toMatchObject({ _tag: 'SourceError', mount: 'openalex' });
      }),
    );

    it.effect('neither an issue nor an error holds the key', ({ expect }) =>
      Effect.gen(function* () {
        const key = 'secret/key +1';
        const quoting = async (request: Request) =>
          Response.json({ message: `display_name is bad in ${request.url} for ${key}` }, { status: 400 });
        const issues = yield* check(openAlexMount, { key, fetch: quoting }).issues;
        expect(issues).toHaveLength(3);
        expect(printed(issues)).not.toContain('secret');

        const failing = (request: Request) => Promise.reject(new Error(`request to ${request.url} failed`));
        const error = yield* Effect.flip(check(openAlexMount, { key, fetch: failing }).issues);
        expect(printed(error)).not.toContain('secret');
      }),
    );
  });

  it.effect('there is no catalog to read, and nothing to write', ({ expect }) =>
    Effect.gen(function* () {
      const { adapter } = setup();
      expect(yield* adapter.introspect()).toEqual({ tables: [] });
      const error = yield* Effect.flip(adapter.mutate(openAlexMount, []));
      expect(error._tag).toBe('NotSupportedError');
      expect(adapter.limits().maxParams).toBe(profile.maxKeys);
    }),
  );
});

const byCountry = (country: unknown) =>
  Query.select(Filter.and(Filter.type(Organization.Organization), Filter.props({ country })));

/** Shows the country of every institution but each third in lower case. */
const mixCase = (service: OpenAlexService) => async (request: Request) => {
  const response = await service.fetch(request);
  if (!response.ok) {
    return response;
  }
  const body: { results: { id: string; country_code: string }[] } = await response.json();
  const results = body.results.map((record) => ({
    ...record,
    country_code: Number(record.id.split('/I')[1]) % 3 === 0 ? record.country_code : record.country_code.toLowerCase(),
  }));
  return Response.json({ ...body, results });
};

const check = (mount: Mount.Mount, options: Partial<HttpAdapter.HttpAdapterOptions> = {}) => {
  const service = makeOpenAlexService({ institutions: 10, authors: 10, works: 10 });
  return {
    service,
    issues: HttpAdapter.check({ baseUrl: BASE, profile, fetch: service.fetch, ...options }, mount),
  };
};

/** `openAlexMount` with these fields added to its institutions. */
const withFields = (...fields: Mount.FieldMapping[]): Mount.Mount => ({
  ...openAlexMount,
  types: [{ ...institutions, fields: [...institutions.fields, ...fields] }, authors, works],
});
