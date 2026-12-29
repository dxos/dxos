//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { Filter, Order, Query, Ref } from '@dxos/echo';
import { EID, EntityId, SpaceId, URI } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import * as Federator from '../Federator.ts';
import { HttpAdapter, OpenAlex } from '../index.ts';
import * as Limits from '../Limits.ts';
import type * as Mount from '../Mount.ts';
import * as MountIdStore from '../MountIdStore.ts';
import * as RowId from '../RowId.ts';
import type * as SourceAdapter from '../SourceAdapter.ts';
import * as SqliteAdapter from '../sqlite/SqliteAdapter.ts';
import {
  type FixtureSize,
  type OpenAlexSize,
  Order as SalesOrder,
  Work,
  crmMount,
  makeOpenAlexService,
  makeSources,
  openAlexMount,
  salesMount,
} from '../testing/index.ts';

const BASE = 'https://api.openalex.org';

const size: FixtureSize & OpenAlexSize = {
  organizations: 40,
  contacts: 60,
  orders: 30,
  products: 5,
  institutions: 170,
  authors: 150,
  works: 60,
};

const SPACE = SpaceId.random();

const [institutions, authors, works] = openAlexMount.types;
const [crmOrganizations] = crmMount.types;

/** The two mounts of `Organization`, with a number that both map; `phase` holds one that is no enum code. */
const countedMounts: readonly Mount.Mount[] = [
  {
    ...crmMount,
    types: [
      {
        ...crmOrganizations,
        fields: [
          { kind: 'column', field: 'name', column: 'title' },
          { kind: 'column', field: 'worksCount', column: 'phase' },
        ],
      },
    ],
  },
  {
    ...openAlexMount,
    types: [
      {
        ...institutions,
        fields: [
          ...institutions.fields,
          { kind: 'column', field: 'worksCount', column: 'works_count', codec: 'number', sort: 'works_count' },
        ],
      },
    ],
  },
];

/** The authors apart from the works, so that a ref from one to the other crosses sources. */
const splitMounts: readonly Mount.Mount[] = [
  { ...openAlexMount, types: [works] },
  { ...openAlexMount, name: 'people', source: 'people', tag: 4, types: [authors] },
];

const organizations = Query.select(Filter.type(Organization.Organization));
const people = Query.select(Filter.type(Person.Person));
const publications = Query.select(Filter.type(Work));
const orders = Query.select(Filter.type(SalesOrder));

const byWorksCount = (direction: 'asc' | 'desc') =>
  organizations.orderBy(Order.property<Organization.Organization & { worksCount: number }>('worksCount', direction));

/** A federator over the SQL sources and one web API, which every mount of `openalex` and `people` reads. */
const makeFixture = (mounts: readonly Mount.Mount[], rows: Partial<OpenAlexSize> = {}, spaceId?: SpaceId) =>
  Effect.gen(function* () {
    const { crm, sales } = yield* makeSources(size);
    yield* crm.unsafe('UPDATE organizations SET phase = org_id * 25');
    const service = makeOpenAlexService({ ...size, ...rows });
    const web = HttpAdapter.make({ baseUrl: BASE, profile: OpenAlex.profile, fetch: service.fetch });
    const ids = yield* MountIdStore.make(sales);
    const adapters = { crm: SqliteAdapter.make(crm), sales: SqliteAdapter.make(sales), openalex: web, people: web };
    return { federator: Federator.make({ mounts, adapters, ids, spaceId }), service };
  });

/** Reads page after page by cursor; the page count is bounded so that a cursor that does not advance fails. */
const walk = (federator: Federator.Federator, query: Query.Any, limit: number) =>
  Effect.gen(function* () {
    const pages: Federator.QueryAnswer[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 100; page++) {
      const answer: Federator.QueryAnswer = yield* federator.query({ query: query.ast, cursor, limit });
      pages.push(answer);
      cursor = answer.next;
      if (cursor === undefined) {
        return pages;
      }
    }
    return yield* Effect.die(new Error('The walk did not end'));
  });

const rowsOf = (pages: readonly Federator.QueryAnswer[]) => pages.flatMap(({ rows }) => rows);
const idsOf = (pages: readonly Federator.QueryAnswer[]) => rowsOf(pages).map(({ id }) => id);
const mountsOf = (pages: readonly Federator.QueryAnswer[]) =>
  pages.flatMap(({ versions }) => versions.map(({ mount }) => mount));

/** The addresses of the first institutions. */
const addressesOf = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => RowId.address(SPACE, openAlexMount, institutions, [BigInt(index)]));

const paramsOf = (request: string): URLSearchParams => new URL(request, BASE).searchParams;

/** The ids of the rows that the refs in `value` name. */
const targetsOf = (value: unknown): string[] =>
  [...JSON.stringify(value ?? null).matchAll(/"\/":"[^"]*\/([^"/]+)"/g)].map(([, id]) => id);

describe('Federator over a web API', () => {
  it.effect('T-14: pages of a web API do not overlap', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture([openAlexMount]);
      const whole = yield* federator.query({ query: organizations.ast, limit: 1_000 });
      expect(whole.rows).toHaveLength(size.institutions);
      service.requests.length = 0;

      const pages: Federator.QueryAnswer[] = [];
      for (let page = 0; page < 3; page++) {
        pages.push(yield* federator.query({ query: organizations.ast, limit: 50, cursor: pages.at(-1)?.next }));
      }
      expect(pages.map(({ rows }) => rows.length)).toEqual([50, 50, 50]);
      expect(idsOf(pages)).toEqual(idsOf([whole]).slice(0, 150));
      expect(new Set(idsOf(pages)).size).toBe(150);
      // Each page asks once, for the page of the service that it left.
      expect(service.requests.map((request) => paramsOf(request).get('cursor'))).toEqual(['*', '*', '*']);
    }),
  );

  it.effect('F-15.10: a page carries the total that the source reports', ({ expect }) =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture([openAlexMount]);
      const pages = yield* walk(federator, organizations, 60);
      expect(pages.map(({ total }) => total)).toEqual([size.institutions, size.institutions, size.institutions]);
    }),
  );

  it.effect('the total of several sources is their sum, when each reports one', ({ expect }) =>
    Effect.gen(function* () {
      const other: Mount.Mount = { ...openAlexMount, name: 'people', source: 'people', tag: 4, types: [institutions] };
      const both = yield* makeFixture([openAlexMount, other]);
      expect((yield* both.federator.query({ query: organizations.ast, limit: 20 })).total).toBe(size.institutions * 2);

      const mixed = yield* makeFixture([crmMount, openAlexMount]);
      expect(yield* mixed.federator.query({ query: organizations.ast, limit: 20 })).not.toHaveProperty('total');

      both.service.refuse(429, 1);
      expect(yield* both.federator.query({ query: organizations.ast, limit: 20 })).not.toHaveProperty('total');
    }),
  );

  it.effect('a hop from an anchor that is cut has no total', ({ expect }) =>
    Effect.gen(function* () {
      const query = publications.reference('authors');
      const totalOf = (state: Partial<SourceAdapter.SourceState>) =>
        Effect.gen(function* () {
          const { sales } = yield* makeSources(size);
          const service = makeOpenAlexService(size);
          const web = HttpAdapter.make({ baseUrl: BASE, profile: OpenAlex.profile, fetch: service.fetch });
          const [anchor, target] = splitMounts;
          const alter = (change: (answer: SourceAdapter.SourceAnswer) => SourceAdapter.SourceAnswer) => ({
            ...web,
            query: (request: SourceAdapter.SourceQuery) => Effect.map(web.query(request), change),
          });
          const federator = Federator.make({
            mounts: splitMounts,
            adapters: {
              [anchor.source]: alter((answer) => ({ ...answer, state: { ...answer.state, ...state } })),
              [target.source]: alter((answer) => ({ ...answer, total: 9 })),
            },
            ids: yield* MountIdStore.make(sales),
          });
          return (yield* federator.query({ query: query.ast })).total;
        });
      expect(yield* totalOf({})).toBe(9);
      expect(yield* totalOf({ truncated: true })).toBeUndefined();
    }),
  );

  it.effect('a walk over both sources merges by number, each going on where it was left', ({ expect }) =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture(countedMounts);
      for (const direction of ['asc', 'desc'] as const) {
        const query = byWorksCount(direction);
        const [whole, ...others] = yield* walk(federator, query, 1_000);
        expect(others).toEqual([]);
        expect(whole.rows).toHaveLength(size.organizations + size.institutions);
        const counts = whole.rows.map(({ worksCount }) => Number(worksCount));
        const sorted = [...counts].sort((left, right) => left - right);
        expect(counts).toEqual(direction === 'asc' ? sorted : sorted.reverse());

        for (const limit of [7, 30]) {
          const pages = yield* walk(federator, query, limit);
          expect(idsOf(pages)).toEqual(idsOf([whole]));
          // A page with rows of both leaves each source in the middle of what it returned.
          expect(new Set(mountsOf([pages[1]]))).toEqual(new Set(['crm', 'openalex']));
          expect(pages.flatMap(({ sources }) => sources).every(({ state }) => state === 'ok')).toBe(true);
        }
      }
    }),
  );

  it.effect('the limit of a query counts the rows of both sources over all pages', ({ expect }) =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture(countedMounts);
      const query = byWorksCount('asc').limit(45);
      const pages = yield* walk(federator, query, 20);
      expect(pages.map(({ rows }) => rows.length)).toEqual([20, 20, 5]);
      const whole = yield* federator.query({ query: query.ast });
      expect(idsOf(pages)).toEqual(idsOf([whole]));
    }),
  );

  it.effect('rows ordered by text are each returned once, in the order the source gives', ({ expect }) =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture([crmMount, openAlexMount]);
      const query = organizations.orderBy(Order.property('name', 'asc'));
      const [whole] = yield* walk(federator, query, 1_000);
      expect(whole.sources).toMatchObject([
        { mount: 'crm', state: 'ok', sourceOrder: false },
        { mount: 'openalex', state: 'ok', sourceOrder: true },
      ]);

      const pages = yield* walk(federator, query, 13);
      expect(pages[0].sources).toMatchObject([
        { mount: 'crm', sourceOrder: false },
        { mount: 'openalex', sourceOrder: true },
      ]);
      expect(new Set(idsOf(pages)).size).toBe(size.organizations + size.institutions);
      expect(idsOf(pages)).toEqual(idsOf([whole]));
    }),
  );

  it.effect('a service that refuses the first page is limited on every page, beside the rows of SQL', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture([crmMount, openAlexMount]);
      service.refuse(429);
      const first = yield* federator.query({ query: organizations.ast, limit: 15 });
      expect(service.requests).toHaveLength(1);
      // The walk leaves the source out, even once it answers again.
      service.refuse(undefined);
      const second = yield* federator.query({ query: organizations.ast, limit: 100, cursor: first.next });
      expect(second.next).toBeUndefined();
      expect(service.requests).toHaveLength(1);
      expect(new Set(idsOf([first, second])).size).toBe(size.organizations);
      expect(new Set(mountsOf([first, second]))).toEqual(new Set(['crm']));
      for (const { sources } of [first, second]) {
        expect(sources).toMatchObject([
          { mount: 'crm', state: 'ok' },
          { mount: 'openalex', state: 'limited' },
        ]);
      }
    }),
  );

  it.effect('a service that refuses a later page leaves it empty, with the same cursor', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture(countedMounts);
      const query = byWorksCount('asc');
      const whole = yield* federator.query({ query: query.ast, limit: 1_000 });
      const first = yield* federator.query({ query: query.ast, limit: 25 });

      service.refuse(429);
      const stalled = yield* federator.query({ query: query.ast, limit: 25, cursor: first.next });
      expect(stalled).toMatchObject({ rows: [], versions: [], next: first.next });
      expect(stalled.sources).toMatchObject([
        { mount: 'crm', state: 'ok' },
        { mount: 'openalex', state: 'limited' },
      ]);

      service.refuse(undefined);
      const rest = yield* federator.query({ query: query.ast, limit: 1_000, cursor: stalled.next });
      expect(idsOf([first, rest])).toEqual(idsOf([whole]));
    }),
  );

  it.effect('a page refused part way holds no rows, and a retry of its cursor loses and repeats none', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture(countedMounts, { institutions: 450 });
      const query = byWorksCount('asc');
      const whole = yield* federator.query({ query: query.ast, limit: 1_000 });
      expect(whole.rows).toHaveLength(size.organizations + 450);
      const first = yield* federator.query({ query: query.ast, limit: 25 });
      const limited = [
        { mount: 'crm', state: 'ok' },
        { mount: 'openalex', state: 'limited' },
      ];

      // One list of 200 records is served, and the next is refused.
      service.requests.length = 0;
      service.refuse(429, 1);
      const stalled = yield* federator.query({ query: query.ast, limit: 1_000, cursor: first.next });
      expect(service.requests).toHaveLength(2);
      expect(stalled).toMatchObject({ rows: [], versions: [], next: first.next });
      expect(stalled.sources).toMatchObject(limited);

      service.refuse(undefined);
      const rest = yield* federator.query({ query: query.ast, limit: 1_000, cursor: stalled.next });
      expect(rest.next).toBeUndefined();
      expect(idsOf([first, rest])).toEqual(idsOf([whole]));

      service.refuse(429, 1);
      const partial = yield* federator.query({ query: query.ast, limit: 1_000 });
      expect(partial.rows).toHaveLength(size.organizations);
      expect(new Set(mountsOf([partial]))).toEqual(new Set(['crm']));
      expect(partial.sources).toMatchObject(limited);
    }),
  );

  it.effect('people of SQL organizations are the same beside a web API', ({ expect }) =>
    Effect.gen(function* () {
      const alone = yield* makeFixture([crmMount]);
      const both = yield* makeFixture([crmMount, openAlexMount]);
      const { rows } = yield* alone.federator.query({ query: organizations.ast, limit: 5 });
      const query = Query.select(Filter.id(...rows.map(({ id }) => EntityId.make(id)))).referencedBy(
        Person.Person,
        'organization',
      );
      const expected = yield* alone.federator.query({ query: query.ast });
      expect(expected.rows.length).toBeGreaterThan(0);
      const answer = yield* both.federator.query({ query: query.ast });
      expect(answer.rows).toEqual(expected.rows);
      expect(both.service.requests).toEqual([]);
    }),
  );

  it.effect('a filter that contains an author finds its id in the query', ({ expect }) =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture([openAlexMount]);
      const all = yield* federator.query({ query: publications.ast });
      const [id] = targetsOf(all.rows[0].authors);
      const ref = Ref.fromURI(EID.make({ entityId: EntityId.make(id) }));
      const query = Query.select(
        Filter.and(Filter.type(Work), Filter.props({ authors: Filter.contains(ref.noInline().encode()) })),
      );
      const answer = yield* federator.query({ query: query.ast });
      expect(idsOf([answer])).toEqual(
        all.rows.filter(({ authors }) => targetsOf(authors).includes(id)).map((row) => row.id),
      );
    }),
  );

  it.effect('with a space a ref is an address, and the rows that show it are found by one request', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture([openAlexMount], {}, SPACE);
      const { rows } = yield* federator.query({ query: people.ast });
      const key = 7;
      const address = `echo-fk:${SPACE}:openalex:institutions%2F${key}`;
      const members = rows.filter(({ organization }) => JSON.stringify(organization) === `{"/":"${address}"}`);
      expect(members.length).toBeGreaterThan(0);

      const byOrganization = (uri: string) =>
        Query.select(Filter.type(Person.Person, { organization: Ref.fromURI(URI.make(uri)) }));
      service.requests.length = 0;
      const answer = yield* federator.query({ query: byOrganization(address).ast });
      expect(answer.rows).toEqual(members);
      expect(service.requests.map((request) => paramsOf(request).get('filter'))).toEqual([
        `last_known_institutions.id:"I${key}"`,
      ]);

      service.requests.length = 0;
      const id = yield* RowId.encode(openAlexMount, institutions, [BigInt(key)]);
      for (const uri of [
        address.replace(SPACE, SpaceId.random()),
        address.replace('institutions', 'authors'),
        EID.make({ spaceId: SPACE, entityId: id }),
        EID.make({ entityId: id }),
      ]) {
        const none = yield* federator.query({ query: byOrganization(uri).ast });
        expect(none.rows, uri).toEqual([]);
        expect(none.sources, uri).toMatchObject([{ mount: 'openalex', state: 'ok', truncated: false }]);
      }
      expect(service.requests).toEqual([]);
    }),
  );

  it.effect('rows of a web API and of SQL are read by address, one request a table', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture([crmMount, openAlexMount], {}, SPACE);
      const addresses = [
        `echo-fk:${SPACE}:openalex:institutions%2F9`,
        `echo-fk:${SPACE}:openalex:institutions%2F7`,
        `echo-fk:${SPACE}:openalex:institutions%2F999999`,
        `echo-fk:${SPACE}:crm:organizations%2F1`,
      ];
      const answer = yield* federator.read(addresses);
      expect(answer.rows.map((row) => row['@meta'])).toEqual(
        ['crm:organizations/1', 'openalex:institutions/9', 'openalex:institutions/7'].map((name) => {
          const [source, id] = name.split(':');
          return { keys: [{ source, id }] };
        }),
      );
      expect(answer.sources).toMatchObject([
        { mount: 'crm', state: 'ok', truncated: false },
        { mount: 'openalex', state: 'ok', truncated: false },
      ]);
      expect(service.requests).toHaveLength(1);
    }),
  );

  it.effect('a ref is in a list that holds it, encoded or as the text of its URI', ({ expect }) =>
    Effect.gen(function* () {
      const id = yield* RowId.encode(openAlexMount, institutions, [7n]);
      const local = EID.make({ entityId: id });
      const address = RowId.address(SPACE, openAlexMount, institutions, [7n]);
      for (const [spaceId, shown, other] of [
        [undefined, local, address],
        [SPACE, address, local],
      ] as const) {
        const { federator, service } = yield* makeFixture([openAlexMount], {}, spaceId);
        const ask = (organization: Filter.Any | string) =>
          federator.query({ query: Query.select(Filter.type(Person.Person, { organization })).ast });
        const { rows } = yield* federator.query({ query: people.ast });
        const shows = ({ organization }: (typeof rows)[number]) =>
          JSON.stringify(organization) === JSON.stringify({ '/': shown });
        expect(rows.filter(shows).length).toBeGreaterThan(0);
        const encoded = Ref.fromURI(shown).noInline().encode();
        for (const filter of [Filter.in(encoded), Filter.in(shown), Filter.in('text', shown)]) {
          const answer = yield* ask(filter);
          expect(answer.rows, Filter.pretty(filter)).toEqual(rows.filter(shows));
          expect(answer.sources).toMatchObject([{ state: 'ok', truncated: false }]);
        }

        // The service also leaves out the people whose second institution it is, and the answer says so.
        for (const filter of [Filter.neq(encoded), Filter.not(Filter.in(shown))]) {
          const answer = yield* ask(filter);
          expect(answer.rows.length, Filter.pretty(filter)).toBeGreaterThan(0);
          expect(answer.rows.some(shows)).toBe(false);
          expect(answer.sources).toMatchObject([{ state: 'ok', truncated: true }]);
        }

        // The other form is one no row shows.
        for (const filter of [Filter.neq(Ref.fromURI(other).noInline().encode()), Filter.not(Filter.in(other))]) {
          const answer = yield* ask(filter);
          expect(answer.rows, Filter.pretty(filter)).toEqual(rows);
          expect(answer.sources).toMatchObject([{ state: 'ok', truncated: false }]);
        }
        service.requests.length = 0;
        // Only `in` takes a ref for its URI.
        for (const filter of [Filter.in(other), Filter.eq(shown)]) {
          const answer = yield* ask(filter);
          expect(answer.rows, Filter.pretty(filter)).toEqual([]);
          expect(answer.sources).toMatchObject([{ state: 'ok', truncated: false }]);
        }
        expect(service.requests).toEqual([]);
      }
    }),
  );

  it.effect('a ref has no order, so a comparison by order matches no row', ({ expect }) =>
    Effect.gen(function* () {
      const id = yield* RowId.encode(openAlexMount, institutions, [7n]);
      const address = RowId.address(SPACE, openAlexMount, institutions, [7n]);
      for (const [spaceId, uri] of [
        [undefined, EID.make({ entityId: id })],
        [undefined, EID.make({ spaceId: SPACE, entityId: id })],
        [SPACE, address],
      ] as const) {
        const { federator } = yield* makeFixture([openAlexMount], {}, spaceId);
        const encoded = Ref.fromURI(uri).noInline().encode();
        for (const filter of [Filter.gt, Filter.gte, Filter.lt, Filter.lte]
          .flatMap((compare) => [compare(encoded), compare(uri)])
          .concat(Filter.between(encoded, encoded))) {
          const ask = (organization: Filter.Any) =>
            federator.query({ query: Query.select(Filter.type(Person.Person, { organization })).ast });
          const answer = yield* ask(filter);
          expect(answer.rows, Filter.pretty(filter)).toEqual([]);
          expect(answer.sources).toMatchObject([{ state: 'ok', truncated: false }]);
          expect((yield* ask(Filter.not(filter))).rows).toHaveLength(size.authors);
        }
      }
    }),
  );

  it.effect('a read of more web API rows than one request takes is sent in batches', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture([openAlexMount], {}, SPACE);
      const answer = yield* federator.read(addressesOf(150));
      expect(answer.rows).toHaveLength(150);
      expect(answer.sources).toMatchObject([{ mount: 'openalex', state: 'ok', truncated: false }]);
      expect(service.requests.map((request) => paramsOf(request).get('filter')?.split('|').length)).toEqual([100, 50]);
    }),
  );

  it.effect('a read of more web API rows than all its requests take is cut, and not refused', ({ expect }) =>
    Effect.gen(function* () {
      for (const small of [{ maxKeys: 2 }, { maxPageSize: 2 }]) {
        const { sales } = yield* makeSources(size);
        const service = makeOpenAlexService(size);
        const profile = { ...OpenAlex.profile, ...small };
        const federator = Federator.make({
          mounts: [openAlexMount],
          adapters: { openalex: HttpAdapter.make({ baseUrl: BASE, profile, fetch: service.fetch }) },
          ids: yield* MountIdStore.make(sales),
          spaceId: SPACE,
        });
        const answer = yield* federator.read(addressesOf(150));
        expect(service.requests).toHaveLength(Limits.MAX_REQUESTS);
        expect(answer.rows).toHaveLength(2 * Limits.MAX_REQUESTS);
        expect(answer.sources).toMatchObject([{ mount: 'openalex', state: 'ok', truncated: true }]);
      }
    }),
  );

  it.effect('with a space a list that contains an address finds the rows that show it', ({ expect }) =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture([openAlexMount], {}, SPACE);
      const all = yield* federator.query({ query: publications.ast });
      const address = `echo-fk:${SPACE}:openalex:authors%2F7`;
      const ref = Ref.fromURI(URI.make(address)).noInline().encode();
      const query = Query.select(Filter.and(Filter.type(Work), Filter.props({ authors: Filter.contains(ref) })));
      const expected = all.rows.filter(({ authors }) => JSON.stringify(authors)?.includes(`"${address}"`));
      expect(expected.length).toBeGreaterThan(0);
      expect((yield* federator.query({ query: query.ast })).rows).toEqual(expected);
    }),
  );

  it.effect('with a space a row whose ref no address can spell is left out, from a list and by key', ({ expect }) =>
    Effect.gen(function* () {
      const keyed: Mount.Mount = {
        ...openAlexMount,
        types: [{ ...institutions, id: { kind: 'hash', columns: ['id'] } }, authors],
      };
      const author = (index: number, institution: string) => ({
        id: `https://openalex.org/A${index}`,
        display_name: `Author ${index}`,
        last_known_institutions: [{ id: institution }],
      });
      const fetch = async (request: Request): Promise<Response> => {
        const records = [author(1, 'a'), author(2, 'b\ud800')];
        return new URL(request.url).pathname.endsWith('/A2')
          ? Response.json(records[1])
          : Response.json({ meta: { count: records.length, next_cursor: null }, results: records });
      };
      const { sales } = yield* makeSources(size);
      const federator = Federator.make({
        mounts: [keyed],
        adapters: { openalex: HttpAdapter.make({ baseUrl: BASE, profile: OpenAlex.profile, fetch }) },
        ids: yield* MountIdStore.make(sales),
        spaceId: SPACE,
      });
      const listed = yield* federator.query({ query: people.ast });
      expect(listed.rows.map(({ fullName }) => fullName)).toEqual(['Author 1']);
      expect(listed.sources).toMatchObject([{ mount: 'openalex', state: 'ok', truncated: true }]);
      const id = yield* RowId.encode(openAlexMount, authors, [2n]);
      const one = yield* federator.query({ query: Query.select(Filter.id(EntityId.make(id))).ast });
      expect(one.rows).toEqual([]);
      expect(one.sources).toMatchObject([{ mount: 'openalex', state: 'ok', truncated: true }]);
    }),
  );

  it.effect('a ref from SQL rows to web API rows is followed by key, and back', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture([salesMount, openAlexMount]);
      const placed = yield* federator.query({ query: orders.ast });
      expect(placed.rows).toHaveLength(size.orders);
      expect(service.requests).toEqual([]);
      const contacts = new Set(placed.rows.flatMap(({ contact }) => targetsOf(contact)));
      expect(contacts.size).toBeGreaterThan(7);

      const pages = yield* walk(federator, orders.reference('contact'), 7);
      expect([...idsOf(pages)].sort()).toEqual([...contacts].sort());
      expect(new Set(mountsOf(pages))).toEqual(new Set(['openalex']));
      expect(service.requests.every((request) => paramsOf(request).get('filter')?.startsWith('openalex:"A'))).toBe(
        true,
      );

      const [contact] = contacts;
      const back = Query.select(Filter.id(EntityId.make(contact))).referencedBy(SalesOrder, 'contact');
      const answer = yield* federator.query({ query: back.ast });
      const expected = placed.rows.filter((row) => targetsOf(row.contact).includes(contact));
      expect([...idsOf([answer])].sort()).toEqual(expected.map(({ id }) => id).sort());
      expect(new Set(mountsOf([answer]))).toEqual(new Set(['sales']));
    }),
  );

  it.effect('a hop ordered by text is not in the order of the source, as its rows are sorted here', ({ expect }) =>
    Effect.gen(function* () {
      const { federator } = yield* makeFixture([salesMount, openAlexMount]);
      const query = orders.reference('contact').orderBy(Order.property('fullName', 'asc'));
      const answer = yield* federator.query({ query: query.ast });
      const names = answer.rows.map(({ fullName }) => String(fullName));
      expect(names.length).toBeGreaterThan(7);
      expect(names).toEqual([...names].sort());
      expect(answer.sources.map(({ mount, sourceOrder }) => [mount, sourceOrder])).toContainEqual(['openalex', false]);
      expect(answer.sources.every(({ sourceOrder }) => !sourceOrder)).toBe(true);
    }),
  );

  it.effect('the authors of works in another source are read in batches of keys', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture(splitMounts, { works: 120 });
      const written = yield* federator.query({ query: publications.ast });
      const expected = new Set(written.rows.flatMap((row) => targetsOf(row.authors)));
      expect(expected.size).toBeGreaterThan(100);

      service.requests.length = 0;
      const answer = yield* federator.query({ query: publications.reference('authors').ast });
      expect(answer.rows).toHaveLength(expected.size);
      expect(new Set(idsOf([answer]))).toEqual(expected);
      const batches = service.requests
        .filter((request) => request.startsWith('/authors'))
        .map((request) => paramsOf(request).get('filter') ?? '');
      expect(batches.map((filter) => filter.split('|').length)).toEqual([100, expected.size - 100]);

      const pages = yield* walk(federator, publications.reference('authors'), 40);
      expect(idsOf(pages)).toEqual(idsOf([answer]));
    }),
  );

  it.effect('a list that stops at the call limit goes on at the page it did not read', ({ expect }) =>
    Effect.gen(function* () {
      const service = makeOpenAlexService(size);
      // One author a page, each with institution 7, which only the first and the last show.
      const fetch = async (request: Request): Promise<Response> => {
        const cursor = paramsOf(request.url).get('cursor');
        const page = cursor === '*' ? 0 : Number(cursor);
        const shown = page === 0 || page === 79 ? 7 : 8;
        const author = {
          id: `https://openalex.org/A${page}`,
          display_name: `Author ${page}`,
          last_known_institutions: [shown, 7].map((key) => ({ id: `https://openalex.org/I${key}` })),
        };
        const next = page < 79 ? String(page + 1) : null;
        return Response.json({ meta: { count: 80, next_cursor: next }, results: [author] });
      };
      const { sales } = yield* makeSources(size);
      const federator = Federator.make({
        mounts: [
          { ...openAlexMount, types: [institutions] },
          { ...openAlexMount, name: 'people', source: 'people', tag: 4, types: [authors] },
        ],
        adapters: {
          openalex: HttpAdapter.make({ baseUrl: BASE, profile: OpenAlex.profile, fetch: service.fetch }),
          people: HttpAdapter.make({ baseUrl: BASE, profile: OpenAlex.profile, fetch }),
        },
        ids: yield* MountIdStore.make(sales),
      });
      const id = yield* RowId.encode(openAlexMount, institutions, [7n]);
      const query = Query.select(Filter.id(EntityId.make(id))).referencedBy(Person.Person, 'organization');
      const pages = yield* walk(federator, query, 500);
      expect(pages.map(({ rows }) => rows.map(({ fullName }) => fullName))).toEqual([['Author 0'], ['Author 79']]);
      expect(pages[0].sources).toMatchObject([
        { mount: 'openalex' },
        { mount: 'people', state: 'ok', truncated: true },
      ]);
    }),
  );

  it.effect('a row whose key no address can spell is left out, and the answer says that it is cut', ({ expect }) =>
    Effect.gen(function* () {
      const keyed: Mount.Mount = {
        ...openAlexMount,
        types: [{ ...institutions, id: { kind: 'hash', columns: ['id'] } }],
      };
      const records = ['a', 'b\ud800', 'c'].map((id) => ({ id, display_name: `Institution ${id}` }));
      const fetch = async (): Promise<Response> =>
        Response.json({ meta: { count: records.length, next_cursor: null }, results: records });
      const { sales } = yield* makeSources(size);
      const federator = Federator.make({
        mounts: [keyed],
        adapters: { openalex: HttpAdapter.make({ baseUrl: BASE, profile: OpenAlex.profile, fetch }) },
        ids: yield* MountIdStore.make(sales),
      });
      const [whole] = yield* walk(federator, organizations, 10);
      expect(whole.rows.map(({ name }) => name)).toEqual(['Institution a', 'Institution c']);
      expect(whole.sources).toMatchObject([{ mount: 'openalex', state: 'ok', truncated: true }]);
      expect(whole).not.toHaveProperty('total');
      // The row left out ends no walk, even when a page would hold it alone.
      expect(idsOf(yield* walk(federator, organizations, 1))).toEqual(idsOf([whole]));
    }),
  );

  it.effect('an anchor that is refused part way gives no rows, as some would be missing', ({ expect }) =>
    Effect.gen(function* () {
      const { federator, service } = yield* makeFixture(splitMounts, { works: 250 });
      service.refuse(429, 1);
      const answer = yield* federator.query({ query: publications.reference('authors').ast });
      expect(answer.rows).toEqual([]);
      expect(answer.next).toBeUndefined();
      expect(answer.sources).toMatchObject([
        { mount: 'openalex', state: 'limited' },
        { mount: 'people', state: 'ok' },
      ]);
    }),
  );
});
