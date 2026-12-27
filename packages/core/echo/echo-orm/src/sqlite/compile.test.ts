//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import type * as SqlClient from 'effect/sql/SqlClient';

import { Order as EchoOrder, Filter, Query, Ref, Type } from '@dxos/echo';
import { EID, EntityId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import type * as Mount from '../Mount.ts';
import * as Row from '../Row.ts';
import * as RowId from '../RowId.ts';
import { type FixtureSize, Order, Product, crmMount, makeSources, salesMount } from '../testing/index.ts';
import { type CompileRequest, compile } from './compile.ts';

const size: FixtureSize = { organizations: 20, contacts: 200, orders: 400, products: 10 };

const resolveId = (id: string) => RowId.decodeInteger([crmMount, salesMount], id);

const compileQuery = (query: Query.Any, options: Partial<Omit<CompileRequest, 'query'>> = {}) =>
  Effect.fromResult(compile({ mount: crmMount, limit: 1_000, resolveId, ...options, query: query.ast }));

const runQuery = (sql: SqlClient.SqlClient, query: Query.Any, options: Partial<Omit<CompileRequest, 'query'>> = {}) =>
  Effect.gen(function* () {
    const compiled = yield* compileQuery(query, options);
    const rows = yield* sql.unsafe<Row.SqlRow>(compiled.statement.sql, compiled.statement.params);
    return { ...compiled, rows };
  });

/** The status literals of the crm mount, by code. */
const statuses = ['prospect', 'qualified', 'active', 'commit', 'reject'];

const column = (rows: readonly Row.SqlRow[], name: string) => rows.map((row) => row[name]);

type OrganizationRow = { org_id: number; title: string; about: string | null; phase: number | null; ver: number };
type ContactRow = { contact_id: number; given: string | null; family: string | null; job: string | null; dept: string };
type OrderRow = { order_no: string; contact_id: number; total_cents: number; placed_at: number };

const readOrganizations = (sql: SqlClient.SqlClient) =>
  sql.unsafe<OrganizationRow>('SELECT * FROM organizations ORDER BY org_id');
const readContacts = (sql: SqlClient.SqlClient) => sql.unsafe<ContactRow>('SELECT * FROM contacts ORDER BY contact_id');
const readOrders = (sql: SqlClient.SqlClient) => sql.unsafe<OrderRow>('SELECT * FROM orders ORDER BY order_no');

describe('compile', () => {
  it.effect('type filter returns every row up to the limit', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const query = Query.select(Filter.type(Organization.Organization));
      const { rows, mapping, truncated } = yield* runQuery(crm, query, { limit: 10 });
      expect(rows).toHaveLength(10);
      expect(mapping.table).toBe('organizations');
      expect(truncated).toBe(false);
      expect((yield* runQuery(crm, query)).rows).toHaveLength(size.organizations);
    }),
  );

  it.effect('compare, in and range on mapped fields', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      const organizations = yield* readOrganizations(crm);
      const { title } = organizations[3];
      const named = yield* runQuery(crm, Query.select(Filter.type(Organization.Organization, { name: title })));
      expect(column(named.rows, 'title')).toEqual([title]);

      const byStatus = yield* runQuery(
        crm,
        Query.select(Filter.type(Organization.Organization, { status: Filter.in('active', 'commit') })),
      );
      const expected = organizations.filter(({ phase }) => phase === 2 || phase === 3);
      expect(expected.length).toBeGreaterThan(0);
      expect(column(byStatus.rows, '__key0')).toEqual(expected.map((row) => String(row.org_id)));

      const orders = yield* readOrders(sales);
      const totals = yield* runQuery(
        sales,
        Query.select(Filter.type(Order, { total: Filter.between(200_000, 500_000) })),
        { mount: salesMount },
      );
      const inRange = orders.filter((row) => row.total_cents >= 200_000 && row.total_cents <= 500_000);
      expect(inRange.length).toBeGreaterThan(0);
      expect(column(totals.rows, '__key0')).toEqual(inRange.map((row) => row.order_no));
    }),
  );

  it.effect('and, or and not', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const contacts = yield* readContacts(crm);
      const { job, dept } = contacts[0];
      const isPerson = Filter.type(Person.Person);
      const hasJob = Filter.type(Person.Person, { jobTitle: job ?? '' });
      const inDepartment = Filter.type(Person.Person, { department: dept });

      const cases: [Filter.Any, (row: ContactRow) => boolean][] = [
        [Filter.and(hasJob, inDepartment), (row) => row.job === job && row.dept === dept],
        [Filter.or(hasJob, inDepartment), (row) => row.job === job || row.dept === dept],
        // A null job is not equal to the title, so its row matches.
        [Filter.and(isPerson, Filter.not(hasJob)), (row) => row.job !== job],
        [
          Filter.and(isPerson, Filter.not(Filter.or(hasJob, inDepartment))),
          (row) => row.job !== job && row.dept !== dept,
        ],
        [Filter.type(Person.Person, { jobTitle: Filter.neq(job ?? '') }), (row) => row.job !== job],
        [Filter.type(Person.Person, { jobTitle: Filter.not(Filter.in(job ?? '')) }), (row) => row.job !== job],
        [Filter.type(Person.Person, { jobTitle: undefined }), (row) => row.job === null],
        [Filter.and(isPerson, Filter.nothing()), () => false],
      ];
      for (const [filter, predicate] of cases) {
        const { rows } = yield* runQuery(crm, Query.select(filter));
        expect(column(rows, '__key0'), Filter.pretty(filter)).toEqual(
          contacts.filter(predicate).map((row) => String(row.contact_id)),
        );
      }
    }),
  );

  it.effect('order by a property, descending, is total', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET title = 'Same' WHERE org_id IN (2, 9, 10, 11)`;
      const { rows, order } = yield* runQuery(
        crm,
        Query.select(Filter.type(Organization.Organization)).orderBy(EchoOrder.property('name', 'desc')),
      );
      const expected = [...(yield* readOrganizations(crm))].sort((left, right) =>
        left.title === right.title ? left.org_id - right.org_id : left.title < right.title ? 1 : -1,
      );
      expect(column(rows, '__key0')).toEqual(expected.map((row) => String(row.org_id)));
      expect(column(rows, '__o0')).toEqual(expected.map((row) => row.title));
      expect(order).toEqual([
        { alias: '__o0', direction: 'desc' },
        { alias: '__key0', direction: 'asc' },
      ]);
    }),
  );

  it.effect('skip and limit', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const query = Query.select(Filter.type(Person.Person)).orderBy(EchoOrder.property('department', 'asc'));
      const { rows: all } = yield* runQuery(crm, query.limit(20));
      expect(all).toHaveLength(20);
      expect((yield* runQuery(crm, query.skip(10).limit(10))).rows).toEqual(all.slice(10));
      // A skip outside a limit takes rows away from it.
      expect((yield* runQuery(crm, query.limit(20).skip(15))).rows).toEqual(all.slice(15));
      expect((yield* runQuery(crm, query.limit(5).skip(10))).rows).toEqual([]);
      expect((yield* runQuery(crm, query.limit(-1))).rows).toEqual([]);
    }),
  );

  it.effect('skip above 10,000 is cut and reported', ({ expect }) =>
    Effect.gen(function* () {
      const query = Query.select(Filter.type(Person.Person));
      const over = yield* compileQuery(query.skip(10_001));
      expect(over.truncated).toBe(true);
      expect(over.statement.sql).toContain('OFFSET 10000');
      expect((yield* compileQuery(query.skip(10_000))).truncated).toBe(false);
    }),
  );

  it.effect('a query for deleted objects alone finds no row', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const query = Query.select(Filter.type(Organization.Organization));
      expect((yield* runQuery(crm, query.options({ deleted: 'only' }))).rows).toEqual([]);
      expect((yield* runQuery(crm, query.options({ deleted: 'include' }))).rows).toHaveLength(size.organizations);
    }),
  );

  it.effect('a page holds at most 1,000 rows', ({ expect }) =>
    Effect.gen(function* () {
      const { statement } = yield* compileQuery(Query.select(Filter.type(Person.Person)).limit(5_000), {
        limit: 5_000,
      });
      expect(statement.sql).toContain('LIMIT 1000');
    }),
  );

  it.effect('an unmapped field reports truncated and returns nothing', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const people = Query.select(Filter.type(Person.Person));
      const queries = [
        Query.select(Filter.type(Person.Person, { nickname: 'x' })),
        people.select(Filter.not(Filter.type(Person.Person, { nickname: 'x' }))),
        people.orderBy(EchoOrder.property('nickname', 'asc')),
      ];
      for (const query of queries) {
        const { rows, truncated } = yield* runQuery(crm, query);
        expect(rows).toEqual([]);
        expect(truncated).toBe(true);
      }
    }),
  );

  it.effect('a field whose codec SQL cannot compare reports truncated', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const mount = withFields(crmMount, 'organizations', [
        { kind: 'column', field: 'name', column: 'title', codec: 'json' },
      ]);
      const query = Query.select(Filter.type(Organization.Organization, { name: 'x' }));
      const { rows, truncated } = yield* runQuery(crm, query, { mount });
      expect(rows).toEqual([]);
      expect(truncated).toBe(true);
    }),
  );

  it.effect('an empty in list returns nothing and is valid SQL', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const { rows, truncated } = yield* runQuery(
        crm,
        Query.select(Filter.type(Person.Person, { department: Filter.in<string>() })),
      );
      expect(rows).toEqual([]);
      expect(truncated).toBe(false);
    }),
  );

  it.effect('an enum literal that is not mapped matches no row', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const withStatus = (status: unknown) =>
        runQuery(crm, Query.select(Filter.type(Type.getURI(Organization.Organization), { status })));
      expect((yield* withStatus('unknown')).rows).toEqual([]);
      expect((yield* withStatus(Filter.in('unknown'))).rows).toEqual([]);
      expect((yield* withStatus(Filter.neq('unknown'))).rows).toHaveLength(size.organizations);
    }),
  );

  it.effect('text search treats %, _ and quotes as text', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET title = '50% off_now', about = NULL WHERE org_id = 1`;
      yield* crm`UPDATE organizations SET title = 'O''Hara \\ Sons', about = NULL WHERE org_id = 2`;
      const search = (text: string) =>
        runQuery(crm, Query.select(Filter.and(Filter.type(Organization.Organization), Filter.text(text)))).pipe(
          Effect.map(({ rows }) => column(rows, '__key0')),
        );
      expect(yield* search('50%')).toEqual(['1']);
      expect(yield* search('f_n')).toEqual(['1']);
      expect(yield* search('5_%')).toEqual([]);
      expect(yield* search("O'Hara")).toEqual(['2']);
      expect(yield* search("' OR 1 --")).toEqual([]);
      expect(yield* search('\\ S')).toEqual(['2']);
    }),
  );

  it.effect('a concat field compares as the value the row shows', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE contacts SET given = 'Ada', family = NULL WHERE contact_id = 1`;
      yield* crm`UPDATE contacts SET given = 'Ada', family = 'Lovelace' WHERE contact_id = 2`;
      yield* crm`UPDATE contacts SET given = NULL, family = NULL WHERE contact_id = 3`;
      const named = (fullName: string | undefined) =>
        runQuery(crm, Query.select(Filter.type(Person.Person, { fullName }))).pipe(
          Effect.map(({ rows }) => column(rows, '__key0')),
        );
      expect(yield* named('Ada')).toEqual(['1']);
      expect(yield* named('Ada Lovelace')).toEqual(['2']);
      expect(yield* named(undefined)).toEqual(['3']);

      const ordered = yield* runQuery(
        crm,
        Query.select(Filter.type(Person.Person, { fullName: Filter.in('Ada', 'Ada Lovelace') })).orderBy(
          EchoOrder.property('fullName', 'desc'),
        ),
      );
      expect(column(ordered.rows, '__o0')).toEqual(['Ada Lovelace', 'Ada']);
    }),
  );

  it.effect('a time compares as the ISO string the row shows', ({ expect }) =>
    Effect.gen(function* () {
      const { sales } = yield* makeSources(size);
      const orders = yield* readOrders(sales);
      const placedAt = orders[7].placed_at;
      const { rows } = yield* runQuery(
        sales,
        Query.select(Filter.type(Order, { placedAt: Filter.gte(new Date(placedAt).toISOString()) })),
        { mount: salesMount },
      );
      expect(column(rows, '__key0')).toEqual(
        orders.filter((row) => row.placed_at >= placedAt).map((row) => row.order_no),
      );
    }),
  );

  it.effect('boolean and const fields compare', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET phase = org_id % 2`;
      const mount = withFields(crmMount, 'organizations', [
        { kind: 'column', field: 'odd', column: 'phase', codec: 'boolean' },
        { kind: 'const', field: 'archived', value: false },
      ]);
      const count = (props: Record<string, unknown>) =>
        runQuery(crm, Query.select(Filter.type(Type.getURI(Organization.Organization), props)), { mount }).pipe(
          Effect.map(({ rows }) => rows.length),
        );
      expect(yield* count({ odd: true })).toBe(size.organizations / 2);
      expect(yield* count({ archived: false })).toBe(size.organizations);
      expect(yield* count({ archived: true })).toBe(0);
    }),
  );

  it.effect('a filter by id keeps the ids of this mapping', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const [organizations, contacts] = crmMount.types;
      const third = yield* RowId.encode(crmMount, organizations, [3n]);
      const twelfth = yield* RowId.encode(crmMount, organizations, [12n]);
      const contact = yield* RowId.encode(crmMount, contacts, [3n]);

      const untyped = yield* runQuery(crm, Query.select(Filter.id(third, twelfth)));
      expect(untyped.mapping).toBe(organizations);
      expect(column(untyped.rows, '__key0')).toEqual(['3', '12']);

      const typed = Filter.type(Organization.Organization);
      const mixed = yield* runQuery(crm, Query.select(Filter.and(typed, Filter.id(third, contact))));
      expect(column(mixed.rows, '__key0')).toEqual(['3']);
      expect((yield* runQuery(crm, Query.select(Filter.and(typed, Filter.id(contact))))).rows).toEqual([]);
    }),
  );

  it.effect('a ref field compares with the key of its target', ({ expect }) =>
    Effect.gen(function* () {
      const { sales } = yield* makeSources(size);
      const entityId = yield* RowId.encode(crmMount, crmMount.types[1], [5n]);
      const contact = Ref.fromURI(EID.make({ entityId }));
      const { rows } = yield* runQuery(
        sales,
        Query.select(Filter.type(Type.getURI(Order), { contact: Filter.eq(contact) })),
        { mount: salesMount, mounts: [crmMount] },
      );
      const expected = (yield* readOrders(sales)).filter((row) => row.contact_id === 5);
      expect(expected.length).toBeGreaterThan(0);
      expect(column(rows, '__key0')).toEqual(expected.map((row) => row.order_no));
    }),
  );

  it.effect('a typed filter with ids of no row here returns nothing', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const typed = Filter.type(Organization.Organization);
      const unknown = Filter.id(EntityId.random());
      for (const filter of [Filter.and(typed, unknown), Filter.and(unknown, typed)]) {
        const { rows, mapping, truncated } = yield* runQuery(crm, Query.select(filter));
        expect(rows).toEqual([]);
        expect(mapping.table).toBe('organizations');
        expect(truncated).toBe(false);
      }
    }),
  );

  it.effect('a filter by 2,000 ids runs with one parameter', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const ids = yield* Effect.forEach(
        Array.from({ length: 2_000 }, (_, index) => BigInt(index + 1)),
        (key) => RowId.encode(crmMount, crmMount.types[1], [key]),
      );
      const { rows, statement } = yield* runQuery(crm, Query.select(Filter.id(...ids)));
      expect(rows).toHaveLength(size.contacts);
      expect(statement.params).toHaveLength(1);
      const plan = yield* crm.unsafe<{ detail: string }>(`EXPLAIN QUERY PLAN ${statement.sql}`, statement.params);
      expect(plan.map((step) => step.detail).join('; ')).toContain('SEARCH contacts USING INTEGER PRIMARY KEY');
    }),
  );

  it.effect('a filter by id finds a negative key and one above 2^53', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe(
        "INSERT INTO contacts (contact_id, given) VALUES (-1, 'Minus'), (9007199254740992, 'Near'), (9007199254740993, 'Big')",
      );
      for (const key of [-1n, 9007199254740993n]) {
        const id = yield* RowId.encode(crmMount, crmMount.types[1], [key]);
        const { rows, mapping } = yield* runQuery(crm, Query.select(Filter.id(id)));
        expect(rows.map((row) => Row.keyOf(mapping, row))).toEqual([[key]]);
      }
    }),
  );

  it.effect('a filter by text keys and by composite keys', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      const [product] = yield* sales<{ product_id: string }>`SELECT product_id FROM products ORDER BY label`;
      const products = yield* runQuery(sales, Query.select(Filter.id(EntityId.make(product.product_id))), {
        mount: salesMount,
        resolveId: (id) => ({ mount: salesMount, mapping: salesMount.types[1], key: [id] }),
      });
      expect(column(products.rows, '__key0')).toEqual([product.product_id]);

      const mapping: Mount.TypeMapping = {
        ...crmMount.types[1],
        table: 'memberships',
        id: { kind: 'hash', columns: ['contact_id', 'org_id'] },
        rowVersion: undefined,
        fields: [{ kind: 'column', field: 'role', column: 'role' }],
      };
      const mount = { ...crmMount, types: [mapping] };
      const [first, second] = yield* crm<{ contact_id: number; org_id: number }>`
        SELECT contact_id, org_id FROM memberships ORDER BY contact_id LIMIT 2
      `;
      const keys = new Map([first, second].map((row) => [EntityId.random(), [row.contact_id, row.org_id].map(String)]));
      const memberships = yield* runQuery(crm, Query.select(Filter.id(...keys.keys())), {
        mount,
        resolveId: (id) => ({ mount, mapping, key: keys.get(EntityId.make(id)) ?? [] }),
      });
      expect(memberships.rows.map((row) => Row.keyOf(mapping, row))).toEqual([...keys.values()]);
    }),
  );

  it.effect('a ref filter takes only ids of the mount the ref resolves to', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      const other: Mount.Mount = { ...crmMount, name: 'crm2', tag: 3 };
      const mounts = [crmMount, other];
      const count = (
        sql: SqlClient.SqlClient,
        mount: Mount.Mount,
        filter: (ref: Ref.Unknown) => Filter.Any,
        target: Mount.Mount,
        type: number,
        withMounts = mounts,
      ) =>
        Effect.gen(function* () {
          const entityId = yield* RowId.encode(target, target.types[type], [5n]);
          const { rows } = yield* runQuery(sql, Query.select(filter(Ref.fromURI(EID.make({ entityId })))), {
            mount,
            mounts: withMounts,
            resolveId: (id) => RowId.decodeInteger(mounts, id),
          });
          return rows.length;
        });
      const byContact = (contact: Ref.Unknown) => Filter.type(Type.getURI(Order), { contact });
      expect(yield* count(sales, salesMount, byContact, crmMount, 1)).toBeGreaterThan(0);
      expect(yield* count(sales, salesMount, byContact, other, 1)).toBe(0);
      expect(yield* count(sales, salesMount, byContact, crmMount, 1, [])).toBe(0);

      // A mount's own types come before those of the others.
      const byOrganization = (organization: Ref.Unknown) => Filter.type(Type.getURI(Person.Person), { organization });
      expect(yield* count(crm, other, byOrganization, other, 0)).toBeGreaterThan(0);
      expect(yield* count(crm, other, byOrganization, crmMount, 0)).toBe(0);
    }),
  );

  it.effect('an enum compares by its literal', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET phase = NULL WHERE org_id = 4`;
      const organizations = yield* readOrganizations(crm);
      const cases: [Filter.Any, (status: string) => boolean][] = [
        [Filter.gt('commit'), (status) => status > 'commit'],
        [Filter.gte('commit'), (status) => status >= 'commit'],
        [Filter.lt('prospect'), (status) => status < 'prospect'],
        [Filter.lte('prospect'), (status) => status <= 'prospect'],
        // Literals that are not mapped still have a place among those that are.
        [Filter.gt('d'), (status) => status > 'd'],
        [Filter.between('b', 'q'), (status) => status >= 'b' && status <= 'q'],
        [Filter.between('commit', 'prospect'), (status) => status >= 'commit' && status <= 'prospect'],
        [Filter.gt('z'), () => false],
      ];
      for (const [status, predicate] of cases) {
        const filter = Filter.type(Type.getURI(Organization.Organization), { status });
        const { rows } = yield* runQuery(crm, Query.select(filter));
        const expected = organizations.filter(({ phase }) => phase !== null && predicate(statuses[phase]));
        expect(column(rows, '__key0'), Filter.pretty(filter)).toEqual(expected.map((row) => String(row.org_id)));
      }
    }),
  );

  it.effect('an enum sorts by its literal', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const organizations = yield* readOrganizations(crm);
      const statusOf = (row: OrganizationRow) => statuses[row.phase ?? 0];
      for (const direction of ['asc', 'desc'] as const) {
        const sign = direction === 'asc' ? 1 : -1;
        const expected = [...organizations].sort((left, right) =>
          statusOf(left) === statusOf(right)
            ? left.org_id - right.org_id
            : statusOf(left) < statusOf(right)
              ? -sign
              : sign,
        );
        const { rows } = yield* runQuery(
          crm,
          Query.select(Filter.type(Organization.Organization)).orderBy(EchoOrder.property('status', direction)),
        );
        expect(column(rows, '__key0')).toEqual(expected.map((row) => String(row.org_id)));
      }
    }),
  );

  it.effect('keys and refs above 2^53 are exact, and keys sort as numbers', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe(
        "INSERT INTO contacts (contact_id, given, org_id) VALUES (9007199254740993, 'Big', 9007199254740995)",
      );
      const query = Query.select(Filter.type(Person.Person, { fullName: 'Big' }));
      const { rows, mapping } = yield* runQuery(crm, query);
      expect(Row.keyOf(mapping, rows[0])).toEqual([9007199254740993n]);
      const json = yield* Row.toEchoJson(crmMount, mapping, rows[0], { mounts: [crmMount] });
      const entityId = yield* RowId.encode(crmMount, crmMount.types[0], [9007199254740995n]);
      expect(json.organization).toEqual({ '/': EID.make({ entityId }) });
      expect(Row.versionOf(crmMount, mapping, rows[0]).version).toBe('1');

      // `contact_id` is both the key and a ref here, so its text form must not decide the order.
      const mount = withFields(crmMount, 'contacts', [
        { kind: 'ref', field: 'self', columns: ['contact_id'], target: Type.getTypename(Person.Person) },
      ]);
      const sorted = yield* runQuery(crm, Query.select(Filter.type(Person.Person)), { mount, limit: 11 });
      expect(column(sorted.rows, 'contact_id')).toEqual(Array.from({ length: 11 }, (_, index) => String(index + 1)));
    }),
  );

  it.effect('an identifier with a quote is quoted', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe('CREATE TABLE "we""ird" ("i""d" INTEGER PRIMARY KEY, "na""me" TEXT)');
      yield* crm.unsafe('INSERT INTO "we""ird" VALUES (1, \'one\'), (2, \'two\')');
      const mount: Mount.Mount = {
        ...crmMount,
        types: [
          {
            typename: Type.getTypename(Product),
            version: Type.getVersion(Product),
            table: 'we"ird',
            id: { kind: 'integer', columns: ['i"d'] },
            writable: false,
            fields: [{ kind: 'column', field: 'label', column: 'na"me' }],
          },
        ],
      };
      const { rows, statement } = yield* runQuery(
        crm,
        Query.select(Filter.type(Product, { label: 'two' })).orderBy(EchoOrder.property('label', 'asc')),
        { mount },
      );
      expect(statement.sql).toContain('"we""ird"');
      expect(rows).toEqual([{ 'na"me': 'two', '__o0': 'two', '__key0': '2' }]);
    }),
  );

  it.effect('no value is written into the statement', ({ expect }) =>
    Effect.gen(function* () {
      const value = "x'); DROP TABLE contacts; --";
      const filter = Filter.type(Person.Person, { department: value, jobTitle: Filter.in(value) });
      const { statement } = yield* compileQuery(Query.select(Filter.and(filter, Filter.text(value))));
      expect(statement.sql).not.toContain('DROP');
    }),
  );

  it('an unsupported clause is a typed error', ({ expect }) => {
    const people = Query.select(Filter.type(Person.Person));
    const cases: [Query.Any, string][] = [
      [people.reference('organization'), 'Query clause is not supported: reference-traversal'],
      [Query.all(people, people), 'Query clause is not supported: union'],
      [people.limit(5).select(Filter.type(Person.Person)), 'Query clause is not supported after limit or skip: filter'],
      [
        people.limit(5).orderBy(EchoOrder.property('fullName', 'asc')),
        'Query clause is not supported after limit or skip: order',
      ],
      [people.orderBy(EchoOrder.updated()), 'Query order is not supported: timestamp'],
      [people.select(Filter.tag('x')), 'Filter is not supported: tag'],
      [
        people.select(Filter.foreignKeys(Person.Person, [{ source: 'crm/contacts', id: '1' }])),
        'Filter is not supported: object with foreignKeys',
      ],
      [
        Query.select(Filter.type(Person.Person, { jobTitle: Filter.contains('x') })),
        'Property filter is not supported: contains',
      ],
      [
        Query.select(Filter.or(Filter.type(Person.Person), Filter.type(Organization.Organization))),
        'Query names several mapped types: org.dxos.type.person, org.dxos.type.organization',
      ],
      [Query.select(Filter.everything()), 'Query names no type of mount: crm'],
      [Query.select(Filter.type(Order)), 'Query names no type of mount: crm'],
    ];
    for (const [query, message] of cases) {
      const result = compile({ mount: crmMount, limit: 10, resolveId, query: query.ast });
      expect(Result.isFailure(result) && result.failure).toMatchObject({ _tag: 'UnsupportedQueryError', message });
    }
  });
});

/** `mount` with the fields of `table` replaced. */
const withFields = (mount: Mount.Mount, table: string, fields: readonly Mount.FieldMapping[]): Mount.Mount => ({
  ...mount,
  types: mount.types.map((type) => (type.table === table ? { ...type, fields } : type)),
});
