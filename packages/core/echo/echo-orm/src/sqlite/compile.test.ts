//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Result from 'effect/Result';
import type * as SqlClient from 'effect/sql/SqlClient';

import { Order as EchoOrder, Filter, Query, Ref, Type } from '@dxos/echo';
import { EID, EntityId, SpaceId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import type * as Mount from '../Mount.ts';
import * as Row from '../Row.ts';
import * as RowId from '../RowId.ts';
import type * as SourceAdapter from '../SourceAdapter.ts';
import { type FixtureSize, Order, Product, crmMount, makeSources, salesMount } from '../testing/index.ts';
import { compile, positionOf } from './compile.ts';

const size: FixtureSize = { organizations: 20, contacts: 200, orders: 400, products: 10 };

const resolveId = (id: string) => RowId.decodeInteger([crmMount, salesMount], id);

const compileQuery = (query: Query.Any, options: Partial<Omit<SourceAdapter.SourceQuery, 'query'>> = {}) =>
  Effect.fromResult(compile({ mount: crmMount, limit: 1_000, resolveId, ...options, query: query.ast }));

const runQuery = (
  sql: SqlClient.SqlClient,
  query: Query.Any,
  options: Partial<Omit<SourceAdapter.SourceQuery, 'query'>> = {},
) =>
  Effect.gen(function* () {
    const compiled = yield* compileQuery(query, options);
    const rows = yield* sql.unsafe<Row.SqlRow>(compiled.statement.sql, compiled.statement.params);
    return { ...compiled, rows };
  });

/** Reads page after page by position; the page count is bounded so that a position that does not advance fails. */
const walk = (
  sql: SqlClient.SqlClient,
  query: Query.Any,
  limit: number,
  options: Partial<Omit<SourceAdapter.SourceQuery, 'query' | 'limit' | 'after'>> = {},
) =>
  Effect.gen(function* () {
    const rows: Row.SqlRow[] = [];
    let after: unknown[] | undefined;
    for (let page = 0; page < 500; page++) {
      const compiled = yield* runQuery(sql, query, { ...options, limit, after });
      rows.push(...compiled.rows);
      const last = compiled.rows.at(-1);
      if (!last || compiled.rows.length < limit) {
        break;
      }
      // A cursor carries the position as JSON.
      after = JSON.parse(JSON.stringify(positionOf(compiled, last)));
    }
    return rows;
  });

const byBytes = (left: string, right: string) => Buffer.compare(Buffer.from(left), Buffer.from(right));

/** The status literals of the crm mount, by code. */
const statuses = ['prospect', 'qualified', 'active', 'commit', 'reject'];

/** A table keyed by two integer columns. */
const membershipMapping: Mount.TypeMapping = {
  ...crmMount.types[1],
  table: 'memberships',
  id: { kind: 'hash', columns: ['contact_id', 'org_id'] },
  rowVersion: undefined,
  fields: [{ kind: 'column', field: 'jobTitle', column: 'role' }],
};

const column = (rows: readonly Row.SqlRow[], name: string) => rows.map((row) => row[name]);

type OrganizationRow = { org_id: number; title: string; about: string | null; phase: number | null; ver: number };
type ContactRow = {
  contact_id: number;
  given: string | null;
  family: string | null;
  job: string | null;
  dept: string;
  org_id: number;
};
type OrderRow = { order_no: string; contact_id: number; total_cents: number; placed_at: number };

const readOrganizations = (sql: SqlClient.SqlClient) =>
  sql.unsafe<OrganizationRow>('SELECT * FROM organizations ORDER BY org_id');
const readContacts = (sql: SqlClient.SqlClient) => sql.unsafe<ContactRow>('SELECT * FROM contacts ORDER BY contact_id');
const readOrders = (sql: SqlClient.SqlClient) => sql.unsafe<OrderRow>('SELECT * FROM orders ORDER BY order_no');

/** Values whose reading differs between JS and SQLite, as SQL literals. */
const STORED_VALUES = [
  ...['NULL', '0', '1', '2', '10', '-4', '9007199254740991', '9007199254740993', '-9007199254740993'],
  ...['12345678901234567', '9223372036854775807', '-9223372036854775808', '253402300800', '253402300800000'],
  ...['0.0', '-0.0', '1.0', '1.5', '-0.5', '0.1', '0.1 + 0.2', '0.12345678901234568', '1234567.1234567891', '0.0001'],
  ...['0.00001', '123456789012345.6', '9007199254740992.0', '1e21', '9e999', '-9e999', '1700000000.5'],
  ...[
    "'0x10'",
    "'0x0'",
    "'0b1'",
    "'1e3'",
    "'1E3'",
    "' 12 '",
    "'12 '",
    "'+5'",
    "'-0'",
    "'--5'",
    "'+-5'",
    "'.5'",
    "'5.'",
  ],
  ...["'Infinity'", "'-Infinity'", "'NaN'", "''", "' '", "'abc'", "'12abc'", "'1.2.3'", "'1_000'", "'.'", "'-'"],
  ...["'2'", "'10'", "'007'", "'0.0'", "'1.50'", "'0.1'", "'1234567.12345678'", "'1234567.123456789'", "'\u0661'"],
  ...["'12345678901234567'", "'9007199254740993'", "'9223372036854775807'", "'9223372036854775808'"],
  ...["'-9223372036854775808'", "'9223372036854775809'", "'9999999999999999999'", "'12345678901234567890'"],
  ...["'true'", "'false'", "'TRUE'", "'1970-01-01T00:00:01.000Z'", "'1700000000'", "'12' || char(0) || '3'"],
  ...["x'31'", "x''", "x'74727565'"],
];

/** Per codec, values to compare with, among them those that a looser reading of a stored value gives. */
const CODEC_OPERANDS: readonly [Mount.Codec, readonly Value[]][] = [
  [
    'string',
    ['', ' 12 ', '0', '1', '1.0', '1.5', '10', '0.1', '0.3', '0.30000000000000004', '0.0001', '0.00001', '1e-05']
      .concat(['9007199254740992', '9007199254740993', '1e+21', '1.0e+21', 'Infinity', 'Inf', 'abc', 'true', 'TRUE'])
      .concat(['12345678901234567', '1234567.12345679']),
  ],
  [
    'number',
    [0, 1, 2, 5, 10, 12, 16, 1000, 0.5, 1.5, -0.5, 0.1, 0.1 + 0.2, 0.3, 0.12345678901234568, 1234567.12345678].concat([
      1234567.123456789,
      2 ** 53,
      2 ** 53 - 1,
      12345678901234568,
      2 ** 63,
      -(2 ** 63),
      1e19,
      1e21,
      -4,
    ]),
  ],
  ['boolean', [true, false]],
  [
    'unix-ms',
    [0, 1, 2, 5, 10, 12, 16, 1000, -4, 1_700_000_000, 253_402_300_800].map((time) => new Date(time).toISOString()),
  ],
  [
    'unix-s',
    [0, 100, 500, -500, 1000, 1500, 5000, 12_000, 16_000, 1_000_000, 1_700_000_000_000, 1_700_000_000_500].map((time) =>
      new Date(time).toISOString(),
    ),
  ],
];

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
        { alias: '__o0', direction: 'desc', integer: false },
        { alias: '__key0', direction: 'asc', integer: true },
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

  it.effect('a statement fetches at most one row past the page cap', ({ expect }) =>
    Effect.gen(function* () {
      const { statement } = yield* compileQuery(Query.select(Filter.type(Person.Person)).limit(5_000), {
        limit: 5_000,
      });
      // The extra row tells the adapter that the page is cut.
      expect(statement.sql).toContain('LIMIT 1001');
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

  it.effect('text search finds a number only where the row shows text', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET title = 'none', about = 'part 7431', ver = 5829 WHERE org_id = 1`;
      const search = (text: string, codec?: Mount.Codec) =>
        runQuery(crm, Query.select(Filter.and(Filter.type(Organization.Organization), Filter.text(text))), {
          mount: withFields(crmMount, 'organizations', [
            { kind: 'column', field: 'name', column: 'ver', codec },
            { kind: 'column', field: 'description', column: 'about' },
          ]),
        }).pipe(Effect.map(({ rows }) => column(rows, '__key0')));
      expect(yield* search('7431')).toEqual(['1']);
      expect(yield* search('5829', 'string')).toEqual(['1']);
      expect(yield* search('5829')).toEqual([]);
      expect(yield* search('5829', 'number')).toEqual([]);
      expect(yield* search('5829', 'unix-ms')).toEqual([]);
      expect(yield* search('')).toEqual([]);
      expect(yield* search('  ')).toEqual([]);
    }),
  );

  it.effect('text search finds the literals of enums and constant text', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const organizations = yield* readOrganizations(crm);
      const search = (text: string) =>
        runQuery(crm, Query.select(Filter.and(Filter.type(Organization.Organization), Filter.text(text))), {
          mount: withFields(crmMount, 'organizations', [
            { kind: 'enum', field: 'status', column: 'phase', values: statuses },
            { kind: 'const', field: 'description', value: 'Imported' },
            { kind: 'const', field: 'website', value: 7431 },
          ]),
        }).pipe(Effect.map(({ rows }) => column(rows, '__key0')));
      const active = organizations.filter(({ phase }) => phase === 2).map((row) => String(row.org_id));
      expect(active.length).toBeGreaterThan(0);
      expect(yield* search('CTIV')).toEqual(active);
      expect(yield* search('import')).toHaveLength(size.organizations);
      expect(yield* search('7431')).toEqual([]);
      expect(yield* search('absent')).toEqual([]);
    }),
  );

  it.effect('a number and a string never compare', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET title = '12', ver = 12`;
      const count = (field: Mount.FieldMapping, name: Filter.Any) =>
        runQuery(crm, Query.select(Filter.type(Type.getURI(Organization.Organization), { name })), {
          mount: withFields(crmMount, 'organizations', [field]),
        }).pipe(Effect.map(({ rows }) => rows.length));
      const numbers: Mount.FieldMapping[] = [
        { kind: 'column', field: 'name', column: 'ver' },
        { kind: 'column', field: 'name', column: 'ver', codec: 'number' },
        { kind: 'const', field: 'name', value: 12 },
      ];
      const strings: Mount.FieldMapping[] = [
        { kind: 'column', field: 'name', column: 'title' },
        { kind: 'column', field: 'name', column: 'title', codec: 'string' },
        { kind: 'column', field: 'name', column: 'ver', codec: 'string' },
        { kind: 'concat', field: 'name', columns: ['title'], separator: ' ' },
        { kind: 'const', field: 'name', value: '12' },
      ];
      const cases = [
        ...numbers.map((field) => ({ field, own: [12, 11, 13] as const, other: ['12', '11', '13'] as const })),
        ...strings.map((field) => ({ field, own: ['12', '11', '13'] as const, other: [12, 11, 13] as const })),
      ];
      for (const { field, own, other } of cases) {
        const label = JSON.stringify(field);
        for (const [[value, low, high], matching] of [
          [own, size.organizations],
          [other, 0],
        ] as const) {
          expect(yield* count(field, Filter.eq(value)), label).toBe(matching);
          expect(yield* count(field, Filter.neq(value)), label).toBe(size.organizations - matching);
          expect(yield* count(field, Filter.gt(low)), label).toBe(matching);
          expect(yield* count(field, Filter.lt(high)), label).toBe(matching);
          expect(yield* count(field, Filter.between(low, high)), label).toBe(matching);
          expect(yield* count(field, Filter.in(value, low)), label).toBe(matching);
        }
        expect(yield* count(field, Filter.in(own[0], other[0])), label).toBe(size.organizations);
      }
    }),
  );

  it.effect('a null column is an absent field and not a null one', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET about = NULL WHERE org_id = 1`;
      const count = (description: Filter.Any) =>
        runQuery(crm, Query.select(Filter.type(Type.getURI(Organization.Organization), { description }))).pipe(
          Effect.map(({ rows }) => rows.length),
        );
      expect(yield* count(Filter.eq(undefined))).toBe(1);
      expect(yield* count(Filter.neq(undefined))).toBe(size.organizations - 1);
      expect(yield* count(Filter.eq(null))).toBe(0);
      expect(yield* count(Filter.neq(null))).toBe(size.organizations);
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

  for (const declared of ['', 'TEXT COLLATE NOCASE', 'NUMERIC']) {
    for (const [codec, operands] of CODEC_OPERANDS) {
      it.effect(`the ${codec} codec answers from a "${declared}" column as the rows it shows do`, ({ expect }) =>
        Effect.gen(function* () {
          const { crm } = yield* makeSources(size);
          yield* crm.unsafe(`CREATE TABLE stored (id INTEGER PRIMARY KEY, value ${declared})`);
          yield* crm.unsafe(
            `INSERT INTO stored (value) VALUES ${STORED_VALUES.map((value) => `(${value})`).join(', ')}`,
          );
          const mount = valueMount('stored', { kind: 'column', field: 'value', column: 'value', codec });
          const products = Query.select(Filter.type(Product));
          const { rows, mapping } = yield* runQuery(crm, products, { mount });
          const shown = yield* Effect.forEach(rows, (row) =>
            Row.toEchoJson(mount, mapping, row, { mounts: [mount] }).pipe(
              Effect.map(({ value }) => ({ key: row.__key0, value: isValue(value) ? value : undefined })),
            ),
          );
          expect(shown).toHaveLength(STORED_VALUES.length);

          const check = (name: string, value: unknown, holds: (value: Value | undefined) => boolean) =>
            Effect.gen(function* () {
              const query = Query.select(Filter.type(Type.getURI(Product), { value }));
              const found = yield* runQuery(crm, query, { mount });
              expect(found.truncated, name).toBe(false);
              expect(column(found.rows, '__key0'), name).toEqual(
                shown.filter((row) => holds(row.value)).map(({ key }) => key),
              );
            });
          yield* check('absent', Filter.eq(undefined), (value) => value === undefined);
          for (const [index, operand] of operands.entries()) {
            yield* check(`eq ${operand}`, Filter.eq(operand), (value) => value === operand);
            yield* check(`neq ${operand}`, Filter.neq(operand), (value) => value !== operand);
            yield* check(`gt ${operand}`, Filter.gt(operand), (value) => value !== undefined && value > operand);
            yield* check(`gte ${operand}`, Filter.gte(operand), (value) => value !== undefined && value >= operand);
            yield* check(`lt ${operand}`, Filter.lt(operand), (value) => value !== undefined && value < operand);
            yield* check(`lte ${operand}`, Filter.lte(operand), (value) => value !== undefined && value <= operand);
            const other = operands[(index + 1) % operands.length];
            yield* check(
              `in ${operand}, ${other}`,
              Filter.in(operand, other),
              (value) => value === operand || value === other,
            );
            yield* check(
              `between ${operand} and ${other}`,
              Filter.between(operand, other),
              (value) => value !== undefined && value >= operand && value <= other,
            );
          }

          const compareShown = (left?: Value, right?: Value) =>
            left === right ? 0 : left === undefined ? -1 : right === undefined ? 1 : left < right ? -1 : 1;
          for (const direction of ['asc', 'desc'] as const) {
            const sign = direction === 'asc' ? 1 : -1;
            const expected = [...shown]
              .sort(
                (left, right) => sign * compareShown(left.value, right.value) || Number(left.key) - Number(right.key),
              )
              .map(({ key }) => key);
            const ordered = Query.fromAst({
              type: 'order',
              query: products.ast,
              order: [{ kind: 'property', property: 'value', direction }],
            });
            expect(column((yield* runQuery(crm, ordered, { mount })).rows, '__key0'), direction).toEqual(expected);
            for (const limit of [1, 5]) {
              const walked = yield* walk(crm, ordered, limit, { mount });
              expect(column(walked, '__key0'), `${direction} by ${limit}`).toEqual(expected);
            }
          }
        }),
      );
    }
  }

  it.effect('text outside the grammar of a codec is absent', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe('CREATE TABLE stored (id INTEGER PRIMARY KEY, value TEXT)');
      yield* crm.unsafe("INSERT INTO stored (value) VALUES ('12 apples'), ('zero'), (NULL), ('0x10'), ('16')");
      const keys = (codec: Mount.Codec, value: unknown) =>
        runQuery(crm, Query.select(Filter.type(Type.getURI(Product), { value })), {
          mount: valueMount('stored', { kind: 'column', field: 'value', column: 'value', codec }),
        }).pipe(Effect.map(({ rows }) => column(rows, '__key0')));
      for (const codec of ['number', 'boolean', 'unix-ms', 'unix-s'] as const) {
        expect(yield* keys(codec, Filter.eq(undefined)), codec).toEqual(['1', '2', '3', '4']);
      }
      expect(yield* keys('string', Filter.eq(undefined))).toEqual(['3']);
      expect(yield* keys('number', 16)).toEqual(['5']);
      expect(yield* keys('boolean', true)).toEqual(['5']);
    }),
  );

  it.effect('a comparison ignores the collation of the column', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe('CREATE TABLE stored (id INTEGER PRIMARY KEY, value TEXT COLLATE NOCASE)');
      yield* crm.unsafe("INSERT INTO stored (value) VALUES ('a'), ('A'), ('b')");
      const keys = (value: unknown, codec?: Mount.Codec) =>
        runQuery(crm, Query.select(Filter.type(Type.getURI(Product), { value })), {
          mount: valueMount('stored', { kind: 'column', field: 'value', column: 'value', codec }),
        }).pipe(Effect.map(({ rows }) => column(rows, '__key0')));
      for (const codec of [undefined, 'string'] as const) {
        expect(yield* keys('a', codec)).toEqual(['1']);
        expect(yield* keys(Filter.neq('a'), codec)).toEqual(['2', '3']);
        expect(yield* keys(Filter.in('A', 'b'), codec)).toEqual(['2', '3']);
        expect(yield* keys(Filter.between('a', 'b'), codec)).toEqual(['1', '3']);
        expect(yield* keys(Filter.lt('a'), codec)).toEqual(['2']);
      }
    }),
  );

  it.effect('a comparison with a plain text column uses its index', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const { statement } = yield* compileQuery(Query.select(Filter.type(Organization.Organization, { name: 'x' })));
      const plan = yield* crm.unsafe<{ detail: string }>(`EXPLAIN QUERY PLAN ${statement.sql}`, statement.params);
      expect(plan.map((step) => step.detail).join('; ')).toContain('USING INDEX organizations_title');
    }),
  );

  it.effect('a key matches in whichever form the column stores it', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      yield* crm.unsafe('CREATE TABLE untyped (code, value)');
      yield* crm.unsafe("INSERT INTO untyped VALUES (1, 1), ('2', '2'), (10, 1), ('x', 'X'), ('X', 'x')");
      const target = Type.getTypename(Product);
      const mapping: Mount.TypeMapping = {
        ...valueMount('untyped', { kind: 'ref', field: 'value', columns: ['value'], target }).types[0],
        id: { kind: 'hash', columns: ['code'] },
      };
      const mount = { ...crmMount, types: [mapping] };
      const products = Query.select(Filter.type(Product));
      const constrained = (constrain: SourceAdapter.SourceQuery['constrain']) =>
        runQuery(crm, products, { mount, constrain }).pipe(Effect.map(({ rows }) => column(rows, '__key0')));
      expect(yield* constrained({ keys: [['1'], ['2'], ['x']] })).toEqual(['1', '2', 'x']);
      expect(yield* constrained({ field: 'value', keys: [['1'], ['2']] })).toEqual(['1', '10', '2']);
      expect(yield* constrained({ field: 'value', keys: [['x']] })).toEqual(['X']);

      const { statement } = yield* compileQuery(products, {
        mount: salesMount,
        constrain: { keys: [[EntityId.deterministic('product', 1)]] },
      });
      const plan = yield* sales.unsafe<{ detail: string }>(`EXPLAIN QUERY PLAN ${statement.sql}`, statement.params);
      expect(plan.map((step) => step.detail).join('; ')).toContain('SEARCH products USING INDEX');
    }),
  );

  it.effect('a list element that can move cuts the answer', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE contacts SET mail = NULL, job = 'second' WHERE contact_id = 1`;
      const run = (fields: readonly Mount.FieldMapping[], query: Query.Any) =>
        runQuery(crm, query, { mount: withFields(crmMount, 'contacts', fields) });
      const first: Mount.FieldMapping = { kind: 'column', field: 'emails.0.value', column: 'mail' };
      const second: Mount.FieldMapping = { kind: 'column', field: 'emails.1.value', column: 'job' };
      const query = Query.select(Filter.type(Type.getURI(Person.Person), { 'emails.0.value': 'second' }));
      const ordered = {
        type: 'order',
        query: Query.select(Filter.type(Person.Person)).ast,
        order: [{ kind: 'property', property: 'emails.0.value', direction: 'asc' }],
      } as const;
      const orderBy = (fields: readonly Mount.FieldMapping[]) =>
        Effect.fromResult(
          compile({ mount: withFields(crmMount, 'contacts', fields), limit: 10, resolveId, query: ordered }),
        );
      expect(yield* run([first, second], query)).toMatchObject({ rows: [], truncated: true });
      expect((yield* orderBy([first, second])).truncated).toBe(true);
      // A lone first element has nothing to take its place.
      expect((yield* run([first], query)).truncated).toBe(false);
      expect((yield* orderBy([first])).truncated).toBe(false);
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

  it.effect('a ref that names a space cuts the answer', ({ expect }) =>
    Effect.gen(function* () {
      const { sales } = yield* makeSources(size);
      const entityId = yield* RowId.encode(crmMount, crmMount.types[1], [5n]);
      const spaceId = SpaceId.random();
      const ref = Ref.fromURI(EID.make({ spaceId, entityId }));
      const qualified = ref.noInline().encode();
      const local = Ref.fromURI(EID.make({ entityId })).noInline().encode();
      const ask = (contact: Filter.Any) =>
        runQuery(sales, Query.select(Filter.type(Type.getURI(Order), { contact })), {
          mount: salesMount,
          mounts: [crmMount],
        });
      for (const filter of [
        Filter.eq(ref),
        Filter.neq(qualified),
        Filter.in(qualified),
        Filter.in(local, qualified),
        Filter.not(Filter.eq(ref)),
      ]) {
        const { rows, truncated } = yield* ask(filter);
        expect({ rows, truncated }, Filter.pretty(filter)).toEqual({ rows: [], truncated: true });
      }
      expect((yield* ask(Filter.in(local))).rows.length).toBeGreaterThan(0);

      // No row shows this id, whatever its space.
      const unknown = yield* ask(Filter.eq(Ref.fromURI(EID.make({ spaceId, entityId: EntityId.random() }))));
      expect({ rows: unknown.rows, truncated: unknown.truncated }).toEqual({ rows: [], truncated: false });
    }),
  );

  it.effect(
    'a ref to a row keyed by several columns is shown by no row, so an operand that names one matches none',
    ({ expect }) =>
      Effect.gen(function* () {
        const { crm } = yield* makeSources(size);
        const spaceId = SpaceId.random();
        const [organizations, contacts] = crmMount.types;
        const parts: Mount.TypeMapping = { ...organizations, id: { kind: 'hash', columns: ['org_id', 'title'] } };
        const people: Mount.Mount = { ...crmMount, types: [contacts] };
        const other: Mount.Mount = { ...crmMount, name: 'other', source: 'other', tag: 9, types: [parts] };
        const [{ org_id: key }] = yield* readContacts(crm);
        const decoded: RowId.Decoded = { mount: other, mapping: parts, key: [String(key), 'b'] };
        const id = yield* RowId.encode(other, parts, decoded.key);
        const address = RowId.address(spaceId, other, parts, decoded.key);
        for (const [uri, options] of [
          [address, { spaceId }],
          [EID.make({ entityId: id }), { resolveId: () => decoded }],
        ] as const) {
          const ref = Ref.fromURI(uri);
          const encoded = ref.noInline().encode();
          const ask = (organization: Filter.Any) =>
            runQuery(crm, Query.select(Filter.type(Person.Person, { organization })), {
              mount: people,
              mounts: [people, other],
              ...options,
            });
          for (const filter of [Filter.eq(ref), Filter.in(encoded)]) {
            const { rows, truncated } = yield* ask(filter);
            expect({ rows, truncated }, Filter.pretty(filter)).toEqual({ rows: [], truncated: false });
          }
          expect((yield* ask(Filter.neq(encoded))).rows).toHaveLength(size.contacts);
        }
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

      const mapping = membershipMapping;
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

  it.effect('pages by position cover every row once', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const people = Query.select(Filter.type(Person.Person));
      const queries = [
        people,
        people.orderBy(EchoOrder.property('jobTitle', 'asc')),
        people.orderBy(EchoOrder.property('jobTitle', 'desc')),
        people.orderBy(EchoOrder.property('department', 'asc'), EchoOrder.property('fullName', 'desc')),
      ];
      for (const query of queries) {
        const { rows: all } = yield* runQuery(crm, query);
        const rows = yield* walk(crm, query, 7);
        expect(rows).toEqual(all);
        expect(new Set(column(rows, '__key0')).size).toBe(size.contacts);
      }
    }),
  );

  it.effect('pages over null sort keys cover every row once', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE contacts SET job = NULL WHERE contact_id % 2 = 0`;
      yield* crm`UPDATE contacts SET dept = NULL WHERE contact_id % 3 = 0`;
      const people = Query.select(Filter.type(Person.Person));
      const compareNullable = (left: string | null, right: string | null) =>
        left === right ? 0 : left === null ? -1 : right === null ? 1 : byBytes(left, right);
      const contacts = yield* readContacts(crm);
      for (const first of ['asc', 'desc'] as const) {
        for (const second of ['asc', 'desc'] as const) {
          const expected = [...contacts].sort(
            (left, right) =>
              compareNullable(left.job, right.job) * (first === 'asc' ? 1 : -1) ||
              compareNullable(left.dept, right.dept) * (second === 'asc' ? 1 : -1) ||
              left.contact_id - right.contact_id,
          );
          const rows = yield* walk(
            crm,
            people.orderBy(EchoOrder.property('jobTitle', first), EchoOrder.property('department', second)),
            3,
          );
          expect(column(rows, '__key0')).toEqual(expected.map((row) => String(row.contact_id)));
        }
      }
    }),
  );

  it.effect('pages over duplicate sort values cover every row once', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE contacts SET dept = CASE contact_id % 2 WHEN 0 THEN 'A' ELSE 'B' END`;
      const contacts = yield* readContacts(crm);
      const inDepartment = (dept: string) =>
        contacts.filter((row) => row.dept === dept).map((row) => String(row.contact_id));
      const query = Query.select(Filter.type(Person.Person)).orderBy(EchoOrder.property('department', 'desc'));
      const rows = yield* walk(crm, query, 7);
      expect(column(rows, '__key0')).toEqual([...inDepartment('B'), ...inDepartment('A')]);
    }),
  );

  it.effect('pages over non-ASCII sort keys follow the byte order', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      // The last two sort the other way round by UTF-16 code unit.
      const titles = ['É', 'Z', 'a', 'é', 'z', 'E\u0301', 'Ångström', 'Šimić', '\uff5e', '😀'];
      yield* Effect.forEach(
        titles,
        (title, index) => crm`UPDATE organizations SET title = ${title} WHERE org_id = ${index + 1}`,
      );
      const expected = (yield* readOrganizations(crm)).map((row) => row.title).sort(byBytes);
      const query = Query.select(Filter.type(Organization.Organization));
      for (const limit of [1, 3]) {
        const ascending = yield* walk(crm, query.orderBy(EchoOrder.property('name', 'asc')), limit);
        expect(column(ascending, 'title')).toEqual(expected);
        const descending = yield* walk(crm, query.orderBy(EchoOrder.property('name', 'desc')), limit);
        expect(column(descending, 'title')).toEqual([...expected].reverse());
      }
    }),
  );

  it.effect('a column with its own collation sorts and pages in byte order', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe(`CREATE TABLE labels (
        code TEXT COLLATE NOCASE NOT NULL,
        lang TEXT NOT NULL,
        name TEXT COLLATE NOCASE,
        note TEXT COLLATE RTRIM,
        price INTEGER,
        PRIMARY KEY (code, lang)
      )`);
      const names = ['b', 'A', 'a', 'B', 'a', 'É', 'Z', 'é', null, 'A'];
      const codes = ['k', 'J', 'j', 'K', 'a', 'B', 'c', 'D', 'e', 'F'];
      yield* Effect.forEach(
        names,
        (name, index) =>
          // The languages keep codes that differ only in case apart.
          crm`INSERT INTO labels VALUES (${codes[index]}, ${`l${index}`}, ${name}, ${index % 2 ? 'x ' : 'x'}, ${index % 3})`,
      );
      const mapping: Mount.TypeMapping = {
        typename: Type.getTypename(Product),
        version: Type.getVersion(Product),
        table: 'labels',
        id: { kind: 'hash', columns: ['code', 'lang'] },
        writable: false,
        fields: [
          { kind: 'column', field: 'label', column: 'name' },
          { kind: 'column', field: 'note', column: 'note', codec: 'string' },
          { kind: 'column', field: 'price', column: 'price', codec: 'number' },
        ],
      };
      const mount = { ...crmMount, types: [mapping] };
      const products = Query.select(Filter.type(Product));
      const compareNames = (left: number, right: number) => {
        const [first, second] = [names[left], names[right]];
        return first === second ? 0 : first === null ? -1 : second === null ? 1 : byBytes(first, second);
      };
      const byCode = (left: number, right: number) => byBytes(codes[left], codes[right]);
      const indexes = names.map((_, index) => index);

      const cases: [Query.Any, (left: number, right: number) => number][] = [
        [products, byCode],
        [
          products.orderBy(EchoOrder.property('label', 'asc')),
          (left, right) => compareNames(left, right) || byCode(left, right),
        ],
        [
          products.orderBy(EchoOrder.property('label', 'desc')),
          (left, right) => compareNames(right, left) || byCode(left, right),
        ],
      ];
      for (const [query, compare] of cases) {
        for (const limit of [1, 3]) {
          const rows = yield* walk(crm, query, limit, { mount });
          expect(column(rows, '__key0')).toEqual([...indexes].sort(compare).map((index) => codes[index]));
        }
      }

      const orderBy = (property: string) => {
        const { ast } = products;
        const query = { type: 'order', query: ast, order: [{ kind: 'property', property, direction: 'asc' }] } as const;
        return Effect.fromResult(compile({ mount, limit: 100, resolveId, query }));
      };
      const { statement } = yield* orderBy('note');
      const notes = yield* crm.unsafe<Row.SqlRow>(statement.sql, statement.params);
      expect(column(notes, '__o0')).toEqual([...Array(5).fill('x'), ...Array(5).fill('x ')]);
      expect((yield* orderBy('price')).statement.sql).not.toContain('"price" COLLATE');
    }),
  );

  it.effect('an enum position is its literal, in any mapping', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`UPDATE organizations SET phase = NULL WHERE org_id = 4`;
      yield* crm`UPDATE organizations SET phase = 99 WHERE org_id = 5`;
      const organizations = yield* readOrganizations(crm);
      const statusOf = (row: OrganizationRow) => (row.phase === null ? undefined : statuses[row.phase]);
      const query = Query.select(Filter.type(Organization.Organization));
      for (const direction of ['asc', 'desc'] as const) {
        const ordered = query.orderBy(EchoOrder.property('status', direction));
        const { rows: all } = yield* runQuery(crm, ordered);
        expect(yield* walk(crm, ordered, 3)).toEqual(all);
        expect(all).toHaveLength(size.organizations);

        // `demo` is a literal of some other mapping.
        const compiled = yield* runQuery(crm, ordered, { after: ['demo', '1'] });
        const expected = organizations.filter((row) => {
          const status = statusOf(row);
          return direction === 'asc'
            ? status !== undefined && status > 'demo'
            : status === undefined || status < 'demo';
        });
        expect(new Set(column(compiled.rows, '__key0'))).toEqual(new Set(expected.map((row) => String(row.org_id))));
        for (const row of compiled.rows) {
          const source = organizations.find(({ org_id }) => String(org_id) === row.__key0);
          expect(positionOf(compiled, row)).toEqual([(source && statusOf(source)) ?? null, row.__key0]);
        }
      }
    }),
  );

  it.effect('an enum with no literals sorts as null', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const mount = withFields(crmMount, 'organizations', [
        { kind: 'enum', field: 'status', column: 'phase', values: [] },
      ]);
      const query = Query.select(Filter.type(Organization.Organization)).orderBy(EchoOrder.property('status', 'asc'));
      const rows = yield* walk(crm, query, 7, { mount });
      expect(column(rows, '__o0')).toEqual(Array.from({ length: size.organizations }, () => null));
    }),
  );

  it.effect('a position in seconds compares with one in milliseconds', ({ expect }) =>
    Effect.gen(function* () {
      const { sales } = yield* makeSources(size);
      yield* sales`UPDATE orders SET placed_at = placed_at / 1000`;
      const mount = withFields(salesMount, 'orders', [
        { kind: 'column', field: 'placedAt', column: 'placed_at', codec: 'unix-s' },
      ]);
      const orders = [...(yield* readOrders(sales))].sort((left, right) => left.placed_at - right.placed_at);
      const query = Query.select(Filter.type(Order)).orderBy(EchoOrder.property('placedAt', 'asc'));
      const rows = yield* walk(sales, query, 150, { mount });
      expect(column(rows, '__o0')).toEqual(orders.map((row) => row.placed_at * 1000));
    }),
  );

  it.effect('integer key positions are exact and numeric', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources({ ...size, contacts: 11 });
      yield* crm.unsafe(
        "INSERT INTO contacts (contact_id, given) VALUES (-1, 'x'), (9007199254740992, 'x'), (9007199254740993, 'x'), (9007199254740994, 'x')",
      );
      const people = Query.select(Filter.type(Person.Person));
      const small = Array.from({ length: 11 }, (_, index) => String(index + 1));
      const big = ['9007199254740992', '9007199254740993', '9007199254740994'];
      const rows = yield* walk(crm, people, 1);
      expect(column(rows, '__key0')).toEqual(['-1', ...small, ...big]);

      const after = (key: string) =>
        runQuery(crm, people, { after: [key] }).pipe(Effect.map((page) => column(page.rows, '__key0')));
      expect(yield* after('9007199254740993')).toEqual(['9007199254740994']);
      expect(yield* after('-1')).toEqual([...small, ...big]);
      expect(yield* after('9')).toEqual(['10', '11', ...big]);
    }),
  );

  it.effect('pages over a composite key cover every row once', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm`INSERT INTO memberships (contact_id, org_id, role)
        SELECT contact_id, org_id + 20, role FROM memberships`;
      const mount = { ...crmMount, types: [membershipMapping] };
      const query = Query.select(Filter.type(Person.Person)).orderBy(EchoOrder.property('jobTitle', 'asc'));
      const { rows: all } = yield* runQuery(crm, query, { mount });
      expect(all).toHaveLength(2 * size.contacts);
      expect(yield* walk(crm, query, 7, { mount })).toEqual(all);
    }),
  );

  it.effect('pages over a key with no affinity cover every row once', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe('CREATE TABLE untyped (code, label TEXT)');
      yield* crm.unsafe("INSERT INTO untyped VALUES (1, 'x'), (2, 'x'), (9, 'x'), (10, 'x')");
      yield* crm.unsafe('CREATE TABLE typed (code INTEGER PRIMARY KEY, label TEXT)');
      yield* crm.unsafe('INSERT INTO typed SELECT code, label FROM untyped');
      yield* crm.unsafe('CREATE VIEW computed AS SELECT code + 0 AS code, label FROM typed');
      const products = Query.select(Filter.type(Product));
      for (const table of ['untyped', 'typed', 'computed']) {
        const mapping: Mount.TypeMapping = {
          typename: Type.getTypename(Product),
          version: Type.getVersion(Product),
          table,
          id: { kind: 'hash', columns: ['code'] },
          writable: false,
          fields: [{ kind: 'column', field: 'label', column: 'label' }],
        };
        const mount = { ...crmMount, types: [mapping] };
        for (const query of [products, products.orderBy(EchoOrder.property('label', 'desc'))]) {
          for (const limit of [1, 3]) {
            const rows = yield* walk(crm, query, limit, { mount });
            expect(column(rows, '__key0'), table).toEqual(['1', '10', '2', '9']);
          }
        }
      }
    }),
  );

  it.effect('pages over a ref above 2^53 cover every row once', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources({ ...size, contacts: 1 });
      yield* crm`UPDATE contacts SET org_id = NULL`;
      yield* crm.unsafe(`INSERT INTO contacts (contact_id, org_id) VALUES
        (2, 9007199254740993), (3, 9007199254740992), (4, 10), (5, 9), (6, 9007199254740994), (7, 9), (8, -1)`);
      const people = Query.select(Filter.type(Person.Person));
      const ascending = people.orderBy(EchoOrder.property('organization', 'asc'));
      for (const limit of [1, 3]) {
        const rows = yield* walk(crm, ascending, limit);
        expect(column(rows, '__key0')).toEqual(['1', '8', '5', '7', '4', '3', '2', '6']);
        expect(column(rows, '__o0').at(-2)).toBe('9007199254740993');
        const descending = yield* walk(crm, people.orderBy(EchoOrder.property('organization', 'desc')), limit);
        expect(column(descending, '__key0')).toEqual(['6', '2', '3', '4', '5', '7', '8', '1']);
      }
      expect((yield* compileQuery(ascending)).order[0]).toEqual({ alias: '__o0', direction: 'asc', integer: true });

      // The order of a ref to text keys is that of the keys.
      const text = withFields(crmMount, 'contacts', [
        { kind: 'ref', field: 'organization', columns: ['org_id'], target: Type.getTypename(Product) },
      ]);
      const rows = yield* walk(crm, ascending, 3, { mount: text, mounts: [salesMount] });
      expect(column(rows, '__key0')).toEqual(['1', '8', '4', '5', '7', '3', '2', '6']);
    }),
  );

  it.effect('pages over a ref stored as text follow the numeric order', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      yield* crm.unsafe('CREATE TABLE members (member_id INTEGER PRIMARY KEY, org TEXT)');
      yield* crm.unsafe("INSERT INTO members VALUES (1, '10'), (2, '9'), (3, '11'), (4, NULL), (5, '9')");
      const mapping: Mount.TypeMapping = {
        ...crmMount.types[1],
        table: 'members',
        id: { kind: 'integer', columns: ['member_id'] },
        rowVersion: undefined,
        fields: [
          {
            kind: 'ref',
            field: 'organization',
            columns: ['org'],
            target: Type.getTypename(Organization.Organization),
          },
        ],
      };
      const mount = { ...crmMount, types: [crmMount.types[0], mapping] };
      const people = Query.select(Filter.type(Person.Person));
      const walkKeys = (direction: 'asc' | 'desc') =>
        walk(crm, people.orderBy(EchoOrder.property('organization', direction)), 1, { mount }).pipe(
          Effect.map((rows) => column(rows, '__key0')),
        );
      expect(yield* walkKeys('asc')).toEqual(['4', '2', '5', '1', '3']);
      expect(yield* walkKeys('desc')).toEqual(['3', '1', '2', '5', '4']);
    }),
  );

  it.effect('a skip is not taken again after a position', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const query = Query.select(Filter.type(Person.Person)).orderBy(EchoOrder.property('department', 'asc'));
      const { rows: all } = yield* runQuery(crm, query);
      expect(yield* walk(crm, query.skip(10), 7)).toEqual(all.slice(10));
    }),
  );

  it.effect('a position of another order is a typed error', ({ expect }) =>
    Effect.gen(function* () {
      const query = Query.select(Filter.type(Person.Person)).orderBy(EchoOrder.property('department', 'asc'));
      const error = yield* Effect.flip(compileQuery(query, { after: ['1'] }));
      expect(error.message).toBe('Position has 1 values for an order of 2 terms');
    }),
  );

  it.effect('constrain by key returns exactly those rows', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const people = Query.select(Filter.type(Person.Person));
      const { rows, statement } = yield* runQuery(crm, people, { constrain: { keys: [[30n], [4n], [200n], [999n]] } });
      expect(column(rows, '__key0')).toEqual(['4', '30', '200']);
      expect(statement.params).toHaveLength(1);
      expect((yield* runQuery(crm, people, { constrain: { keys: [] } })).rows).toEqual([]);

      const [first] = yield* readContacts(crm);
      const memberships = yield* runQuery(crm, people, {
        mount: { ...crmMount, types: [membershipMapping] },
        constrain: { keys: [[String(first.contact_id), String(first.org_id)]] },
      });
      expect(memberships.rows).toHaveLength(1);
    }),
  );

  it.effect('constrain by a ref field', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const people = Query.select(Filter.type(Person.Person));
      const expected = (yield* readContacts(crm)).filter(({ org_id }) => org_id === 1 || org_id === 2);
      expect(expected.length).toBeGreaterThan(0);
      // The text form is what a ref column is selected as.
      for (const keys of [
        [[1n], [2n]],
        [['1'], ['2']],
      ]) {
        const { rows, statement } = yield* runQuery(crm, people, { constrain: { field: 'organization', keys } });
        expect(column(rows, '__key0')).toEqual(expected.map((row) => String(row.contact_id)));
        expect(statement.params).toHaveLength(1);
      }

      const unmapped = yield* runQuery(crm, people, { constrain: { field: 'nickname', keys: [[1n]] } });
      expect(unmapped.rows).toEqual([]);
      expect(unmapped.truncated).toBe(true);
      const error = yield* Effect.flip(compileQuery(people, { constrain: { field: 'jobTitle', keys: [[1n]] } }));
      expect(error.message).toBe('Query property is not a mapped ref: jobTitle');
    }),
  );

  it.effect('constrain takes 5,000 keys in one parameter', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const keys = Array.from({ length: 5_000 }, (_, index) => [BigInt(index + 1)]);
      const { rows, statement } = yield* runQuery(crm, Query.select(Filter.type(Person.Person)), {
        constrain: { keys },
      });
      expect(rows).toHaveLength(size.contacts);
      expect(statement.params).toHaveLength(1);
    }),
  );

  it.effect('5,000 composite keys take one parameter', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const count = 5_000;
      yield* crm.unsafe('CREATE TABLE pairs (a INTEGER, b, c TEXT COLLATE NOCASE)');
      yield* crm`INSERT INTO pairs
        WITH RECURSIVE series(value) AS (SELECT 1 UNION ALL SELECT value + 1 FROM series WHERE value < ${count + 10})
        SELECT value, value * 2, 'k' FROM series`;
      yield* crm.unsafe("INSERT INTO pairs VALUES (1, 2, 'K'), (1, 4, 'k'), (9007199254740993, 1, 'k')");
      const mapping: Mount.TypeMapping = {
        ...membershipMapping,
        table: 'pairs',
        id: { kind: 'hash', columns: ['a', 'b', 'c'] },
        fields: [],
      };
      const mount = { ...crmMount, types: [mapping] };
      const keys = [
        ...Array.from({ length: count - 1 }, (_, index) => [String(index + 1), String((index + 1) * 2), 'k']),
        ['9007199254740993', '1', 'k'],
      ];
      const constrained = yield* runQuery(crm, Query.select(Filter.type(Person.Person)), {
        mount,
        limit: 1_000,
        constrain: { keys },
      });
      expect(constrained.statement.params).toHaveLength(1);
      expect(constrained.rows).toHaveLength(1_000);

      const byId = new Map(keys.map((key) => [EntityId.random(), key]));
      const query = Query.select(Filter.id(...byId.keys()));
      const resolveKey = (id: string) => ({ mount, mapping, key: byId.get(EntityId.make(id)) ?? [] });
      expect((yield* compileQuery(query, { mount, resolveId: resolveKey })).statement.params).toHaveLength(1);
      const rows = yield* walk(crm, query, 1_000, { mount, resolveId: resolveKey });
      const joinKey = (key: readonly unknown[]) => key.join('/');
      expect(rows.map((row) => joinKey(Row.keyOf(mapping, row))).sort()).toEqual(keys.map(joinKey).sort());
    }),
  );

  it.effect('a traversal within the source is one statement', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const contacts = yield* readContacts(crm);
      const { dept } = contacts[0];
      const query = Query.select(Filter.type(Person.Person, { department: dept })).reference('organization');
      const { rows, mapping } = yield* runQuery(crm, query);
      const orgIds = new Set(contacts.filter((row) => row.dept === dept).map((row) => row.org_id));
      expect(mapping.table).toBe('organizations');
      expect(column(rows, '__key0')).toEqual(
        [...orgIds].sort((left, right) => left - right).map((orgId) => String(orgId)),
      );

      const [{ title }] = (yield* readOrganizations(crm)).filter((row) => orgIds.has(row.org_id));
      const filtered = yield* runQuery(crm, query.select(Filter.type(Organization.Organization, { name: title })));
      expect(column(filtered.rows, 'title')).toEqual([title]);
      const ordered = query.orderBy(EchoOrder.property('name', 'desc'));
      expect(yield* walk(crm, ordered, 2)).toEqual((yield* runQuery(crm, ordered)).rows);
    }),
  );

  it.effect('a traversal starts from the window of its anchor', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const people = Query.select(Filter.type(Person.Person)).orderBy(EchoOrder.property('fullName', 'desc'));
      const run = (query: Query.Any) =>
        runQuery(crm, query).pipe(Effect.map(({ rows }) => new Set(column(rows, '__key0'))));
      const { rows: anchors } = yield* runQuery(crm, people);
      const orgIds = (rows: readonly Row.SqlRow[]) => new Set(column(rows, 'org_id'));
      expect(yield* run(people.limit(3).reference('organization'))).toEqual(orgIds(anchors.slice(0, 3)));
      expect(yield* run(people.skip(2).limit(3).reference('organization'))).toEqual(orgIds(anchors.slice(2, 5)));
      expect(yield* run(people.skip(198).reference('organization'))).toEqual(orgIds(anchors.slice(198)));

      const over = yield* runQuery(crm, people.skip(10_001).reference('organization'));
      expect(over.truncated).toBe(true);
      const unreadable = yield* runQuery(
        crm,
        people.select(Filter.type(Person.Person, { nickname: 'x' })).reference('organization'),
      );
      expect(unreadable.rows).toEqual([]);
      expect(unreadable.truncated).toBe(true);
    }),
  );

  it.effect('incoming references within the source', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const id = yield* RowId.encode(crmMount, crmMount.types[0], [3n]);
      const anchor = Query.select(Filter.id(id));
      const expected = (yield* readContacts(crm)).filter(({ org_id }) => org_id === 3);
      expect(expected.length).toBeGreaterThan(0);
      for (const query of [
        anchor.referencedBy(Person.Person, 'organization'),
        anchor.referencedBy(Person.Person),
        anchor.referencedBy(),
      ]) {
        const { rows, mapping } = yield* runQuery(crm, query);
        expect(mapping.table).toBe('contacts');
        expect(column(rows, '__key0')).toEqual(expected.map((row) => String(row.contact_id)));
      }

      const notRef = yield* runQuery(crm, anchor.referencedBy(Person.Person, 'jobTitle'));
      expect(notRef.rows).toEqual([]);
      expect(notRef.truncated).toBe(false);
      const unmapped = yield* runQuery(crm, anchor.referencedBy(Person.Person, 'nickname'));
      expect(unmapped.rows).toEqual([]);
      expect(unmapped.truncated).toBe(true);

      const colleagues = anchor.referencedBy(Person.Person, 'organization').reference('organization');
      expect(column((yield* runQuery(crm, colleagues)).rows, '__key0')).toEqual(['3']);
    }),
  );

  it.effect('a table that refers to itself joins', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const person = Type.getTypename(Person.Person);
      const mount = withFields(crmMount, 'contacts', [
        { kind: 'column', field: 'department', column: 'dept' },
        { kind: 'ref', field: 'organization', columns: ['org_id'], target: person },
      ]);
      const contacts = yield* readContacts(crm);
      const { dept } = contacts[0];
      const anchor = Query.select(Filter.type(Type.getURI(Person.Person), { department: dept }));
      const anchors = contacts.filter((row) => row.dept === dept);
      const managers = new Set(anchors.map((row) => row.org_id));
      const up = yield* runQuery(crm, anchor.reference('organization'), { mount });
      expect(new Set(column(up.rows, '__key0'))).toEqual(new Set([...managers].map(String)));

      const ids = new Set(anchors.map((row) => row.contact_id));
      const down = yield* runQuery(crm, anchor.referencedBy(Person.Person, 'organization'), { mount });
      expect(column(down.rows, '__key0')).toEqual(
        contacts.filter((row) => ids.has(row.org_id)).map((row) => String(row.contact_id)),
      );
    }),
  );

  it.effect('a join across mounts is a typed error', ({ expect }) =>
    Effect.gen(function* () {
      const mounts = [crmMount, salesMount];
      const forward = Query.select(Filter.type(Order)).reference('contact');
      const error = yield* Effect.flip(compileQuery(forward, { mount: salesMount, mounts }));
      expect(error.message).toBe('Query clause is not supported across mounts: reference-traversal');

      const backward = Query.select(Filter.type(Person.Person)).referencedBy(Order, 'contact');
      for (const mount of mounts) {
        const failure = yield* Effect.flip(compileQuery(backward, { mount, mounts }));
        expect(failure._tag).toBe('UnsupportedQueryError');
      }
    }),
  );

  it.effect('ids of no row here do not hide a type named elsewhere', ({ expect }) =>
    Effect.gen(function* () {
      const { crm } = yield* makeSources(size);
      const organizations = Filter.type(Organization.Organization);
      const unknown = () => Filter.id(EntityId.random());
      const either = yield* runQuery(crm, Query.select(Filter.or(organizations, Filter.and(unknown(), unknown()))));
      expect(either.mapping.table).toBe('organizations');
      expect(either.rows).toHaveLength(size.organizations);

      for (const query of [
        Query.select(unknown()).select(organizations),
        Query.select(unknown()).select(unknown()).select(organizations),
      ]) {
        const { rows, mapping, truncated } = yield* runQuery(crm, query);
        expect(rows).toEqual([]);
        expect(mapping.table).toBe('organizations');
        expect(truncated).toBe(false);
      }
    }),
  );

  it('an unsupported clause is a typed error', ({ expect }) => {
    const people = Query.select(Filter.type(Person.Person));
    const cases: [Query.Any, string][] = [
      [people.sourceOf(), 'Query clause is not supported: relation'],
      [people.reference('jobTitle'), 'Query property is not a mapped ref: jobTitle'],
      [people.reference('nickname'), 'Query property is not a mapped ref: nickname'],
      [people.referencedBy(Order, 'contact'), 'Query names no type of mount: crm'],
      [Query.select(Filter.id(EntityId.random())), 'Query names no type of mount: crm'],
      [
        Query.select(Filter.and(Filter.id(EntityId.random()), Filter.id(EntityId.random()))),
        'Query names no type of mount: crm',
      ],
      [Query.all(people, people), 'Query clause is not supported: union'],
      [people.limit(5).select(Filter.type(Person.Person)), 'Query clause is not supported after limit or skip: filter'],
      [
        people.limit(5).orderBy(EchoOrder.property('fullName', 'asc')),
        'Query clause is not supported after limit or skip: order',
      ],
      [people.orderBy(EchoOrder.updated()), 'Query order is not supported: timestamp'],
      [people.select(Filter.tag('x')), 'Filter is not supported: tag'],
      [
        people.select(Filter.foreignKeys(Person.Person, [{ source: 'crm', id: 'contacts/1' }])),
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

type Value = string | number | boolean;

const isValue = (value: unknown): value is Value => ['string', 'number', 'boolean'].includes(typeof value);

/** A mount of one table, keyed by its integer `id`, with one field. */
const valueMount = (table: string, field: Mount.FieldMapping): Mount.Mount => ({
  ...crmMount,
  types: [
    {
      typename: Type.getTypename(Product),
      version: Type.getVersion(Product),
      table,
      id: { kind: 'integer', columns: ['id'] },
      writable: false,
      fields: [field],
    },
  ],
});

/** `mount` with the fields of `table` replaced. */
const withFields = (mount: Mount.Mount, table: string, fields: readonly Mount.FieldMapping[]): Mount.Mount => ({
  ...mount,
  types: mount.types.map((type) => (type.table === table ? { ...type, fields } : type)),
});
