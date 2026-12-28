//
// Copyright 2026 DXOS.org
//

import { expect, layer } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { Filter, Obj, Order, Query, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { EID, EntityId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import * as Federator from './Federator.ts';
import type * as Mount from './Mount.ts';
import * as MountIdStore from './MountIdStore.ts';
import type * as Row from './Row.ts';
import * as SqliteAdapter from './sqlite/SqliteAdapter.ts';
import {
  type FixtureSize,
  OrderItem,
  Product,
  Order as SalesOrder,
  crmMount,
  makeSources,
  salesMount,
} from './testing/index.ts';

const size: FixtureSize = { organizations: 20, contacts: 80, orders: 40, products: 20 };

/** Departments that UTF-8 bytes and UTF-16 code units sort in opposite orders. */
const PRIVATE_USE = '\uE000 private';
const EMOJI = '\u{1F600} emoji';

const SETUP = [
  'UPDATE organizations SET about = NULL WHERE org_id % 4 = 0',
  'UPDATE contacts SET org_id = NULL WHERE contact_id % 13 = 0',
  `UPDATE contacts SET dept = '${PRIVATE_USE}' WHERE contact_id = 1`,
  `UPDATE contacts SET dept = '${EMOJI}' WHERE contact_id = 2`,
  "UPDATE contacts SET dept = 'ZÜRICH' WHERE contact_id = 3",
];

/** The products in a column that ignores case and one that stores numbers as text. */
const SALES_SETUP = [
  'CREATE TABLE goods (product_id TEXT PRIMARY KEY, label TEXT COLLATE NOCASE, price)',
  'INSERT INTO goods SELECT product_id, label, CAST(price_cents AS TEXT) FROM products',
  "UPDATE goods SET label = 'apple' WHERE rowid = 1",
  "UPDATE goods SET label = 'Apple', price = '9' WHERE rowid = 2",
];

const salesWithGoods: Mount.Mount = {
  ...salesMount,
  types: salesMount.types.map((type) =>
    type.table === 'products'
      ? {
          ...type,
          table: 'goods',
          fields: [
            { kind: 'column', field: 'label', column: 'label' },
            { kind: 'column', field: 'price', column: 'price', codec: 'number' },
          ],
        }
      : type,
  ),
};

/** The crm mount with a constant text, which every person shows. */
const crmWithConst: Mount.Mount = {
  ...crmMount,
  types: crmMount.types.map((type) =>
    type.table === 'contacts'
      ? { ...type, fields: [...type.fields, { kind: 'const', field: 'notes', value: 'Imported' }] }
      : type,
  ),
};

const organizations = Query.select(Filter.type(Organization.Organization));
const people = Query.select(Filter.type(Person.Person));
const orders = Query.select(Filter.type(SalesOrder));
const products = Query.select(Filter.type(Product));
const items = Query.select(Filter.type(OrderItem));

/** The federator's rows of each type, which are also the objects of the ECHO database. */
type Dataset = Record<'organizations' | 'people' | 'orders' | 'products' | 'items', readonly Row.EchoJson[]>;

type SidesShape = {
  data: Dataset;
  /** How many rows the sales source has in `order_items`. */
  itemCount: number;
  /** The federator's answer, which must be whole. */
  federated: (query: Query.Any) => Effect.Effect<Row.EchoJson[]>;
  /** The ids of ECHO's answer. */
  replicated: (query: Query.Any) => Effect.Effect<string[]>;
  federator: Federator.Federator;
};

/** One dataset behind both query engines; an object has the same id on each side. */
class Sides extends Context.Service<Sides, SidesShape>()('@dxos/echo-orm/test/Sides') {
  static layer = Layer.effect(
    Sides,
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      for (const statement of SETUP) {
        yield* crm.unsafe(statement);
      }
      for (const statement of SALES_SETUP) {
        yield* sales.unsafe(statement);
      }
      const itemCount = (yield* sales`SELECT order_no FROM order_items`.pipe(Effect.orDie)).length;
      const { crm: local } = yield* makeSources({ organizations: 1, contacts: 1, orders: 1, products: 1 });
      const federator = Federator.make({
        mounts: [crmWithConst, salesWithGoods],
        adapters: { crm: SqliteAdapter.make(crm), sales: SqliteAdapter.make(sales) },
        ids: yield* MountIdStore.make(local),
      });

      const federated = (query: Query.Any) =>
        Effect.gen(function* () {
          const { rows, sources, next } = yield* federator.query({ query: query.ast });
          expect(sources.filter(({ state }) => state !== 'ok')).toEqual([]);
          expect(next).toBeUndefined();
          return rows;
        }).pipe(Effect.orDie);

      const data: Dataset = {
        organizations: yield* federated(organizations),
        people: yield* federated(people),
        orders: yield* federated(orders),
        products: yield* federated(products),
        items: yield* federated(items),
      };

      const builder = yield* Effect.acquireRelease(
        Effect.promise(() => new EchoTestBuilder().open()),
        (opened) => Effect.promise(() => opened.close()),
      );
      const { db } = yield* Effect.promise(() =>
        builder.createDatabase({ types: [Organization.Organization, Person.Person, SalesOrder, Product, OrderItem] }),
      );
      const refResolver = db.graph.createRefResolver({ context: { space: db.spaceId } });
      yield* Effect.promise(async () => {
        for (const row of Object.values(data).flat()) {
          db.add(await Obj.fromJSON(row, { refResolver }));
        }
        // The text index lags behind the others.
        await db.flush({ secondaryIndexes: true });
      });

      const replicated = (query: Query.Any) =>
        Effect.promise(() => db.query(query).run()).pipe(Effect.map((objects) => objects.map(({ id }) => String(id))));
      return { data, itemCount, federated, replicated, federator };
    }),
  );
}

const idsOf = (rows: readonly Row.EchoJson[]) => rows.map(({ id }) => id);
const sorted = (ids: readonly string[]) => [...ids].sort();

const byId = (...rows: readonly Row.EchoJson[]) => Query.select(Filter.id(...rows.map(({ id }) => EntityId.make(id))));

const typed = (type: Type.AnyEntity, filter: Filter.Any) => Query.select(Filter.and(Filter.type(type), filter));

/** A filter that the property types of `type` would not allow. */
const untyped = (type: Type.AnyEntity, props: Record<string, unknown>) =>
  Query.select(Filter.type(Type.getURI(type), props));

/** The same time with an offset, which no row shows. */
const respell = (time: unknown): string => String(time).replace(/Z$/, '+00:00');

type Case = [name: string, query: (data: Dataset) => Query.Any];

/** Queries whose answers are equal as sets. */
const unorderedCases: Case[] = [
  ['every organization', () => organizations],
  ['every person', () => people],
  ['every order', () => orders],
  ['every product', () => products],
  ['every order item', () => items],
  [
    'a string that equals',
    (data) => Query.select(Filter.type(Organization.Organization, { name: String(data.organizations[3].name) })),
  ],
  [
    'a string that differs, over nulls',
    (data) =>
      Query.select(
        Filter.type(Organization.Organization, { description: Filter.neq(String(data.organizations[0].description)) }),
      ),
  ],
  ['a string above', () => Query.select(Filter.type(Organization.Organization, { name: Filter.gt('M') }))],
  ['an absent field', () => Query.select(Filter.type(Organization.Organization, { description: undefined }))],
  ['a number above', () => Query.select(Filter.type(SalesOrder, { total: Filter.gt(500_000) }))],
  ['a number at most', () => Query.select(Filter.type(SalesOrder, { total: Filter.lte(500_000) }))],
  ['a number in a range', () => Query.select(Filter.type(SalesOrder, { total: Filter.between(100_000, 500_000) }))],
  ['a number stored as text', () => Query.select(Filter.type(Product, { price: 9 }))],
  ['a number stored as text, above', () => Query.select(Filter.type(Product, { price: Filter.gt(10_000) }))],
  ['a string over a column that ignores case', () => Query.select(Filter.type(Product, { label: 'apple' }))],
  [
    'strings in a list over a column that ignores case',
    () => Query.select(Filter.type(Product, { label: Filter.in('Apple', 'pear') })),
  ],
  [
    'strings in a range over a column that ignores case',
    () => Query.select(Filter.type(Product, { label: Filter.between('a', 'b') })),
  ],
  ['a time after', () => Query.select(Filter.type(SalesOrder, { placedAt: Filter.gt('2025-06-01T00:00:00.000Z') }))],
  [
    'a time as the row writes it',
    (data) => Query.select(Filter.type(SalesOrder, { placedAt: String(data.orders[0].placedAt) })),
  ],
  [
    'a time that differs',
    (data) => Query.select(Filter.type(SalesOrder, { placedAt: Filter.neq(String(data.orders[0].placedAt)) })),
  ],
  [
    'a time that differs from another spelling of itself',
    (data) => Query.select(Filter.type(SalesOrder, { placedAt: Filter.neq(respell(data.orders[0].placedAt)) })),
  ],
  [
    'times in a list, one in another spelling',
    (data) =>
      Query.select(
        Filter.type(SalesOrder, {
          placedAt: Filter.in(respell(data.orders[0].placedAt), String(data.orders[1].placedAt)),
        }),
      ),
  ],
  ['an enum that equals', () => Query.select(Filter.type(Organization.Organization, { status: 'active' }))],
  [
    'an enum that differs',
    () => Query.select(Filter.type(Organization.Organization, { status: Filter.neq('active') })),
  ],
  // The codes of the literals have another order than the literals.
  ['an enum above', () => Query.select(Filter.type(Organization.Organization, { status: Filter.gt('commit') }))],
  [
    'an enum in a list',
    () => Query.select(Filter.type(Organization.Organization, { status: Filter.in('active', 'reject') })),
  ],
  [
    'a string in a list',
    (data) =>
      Query.select(
        Filter.type(Organization.Organization, {
          name: Filter.in(String(data.organizations[1].name), String(data.organizations[7].name), 'Nobody'),
        }),
      ),
  ],
  [
    'a ref that equals',
    (data) =>
      Query.select(
        Filter.type(Person.Person, {
          organization: Ref.fromURI(EID.make({ entityId: EntityId.make(data.organizations[1].id) })),
        }),
      ),
  ],
  [
    'and',
    () =>
      typed(
        SalesOrder,
        Filter.and(Filter.type(SalesOrder, { state: 'paid' }), Filter.type(SalesOrder, { total: Filter.gt(500_000) })),
      ),
  ],
  [
    'or',
    () =>
      typed(
        SalesOrder,
        Filter.or(Filter.type(SalesOrder, { state: 'paid' }), Filter.type(SalesOrder, { total: Filter.gt(500_000) })),
      ),
  ],
  ['not', () => typed(SalesOrder, Filter.not(Filter.type(SalesOrder, { state: 'paid' })))],
  [
    'not, over nulls',
    (data) =>
      typed(
        Organization.Organization,
        Filter.not(Filter.type(Organization.Organization, { description: String(data.organizations[0].description) })),
      ),
  ],
  [
    'ids of every type',
    (data) => byId(data.organizations[2], data.people[5], data.orders[7], data.products[1], data.items[3]),
  ],
  [
    'the contacts of an organization',
    (data) => byId(data.organizations[1]).referencedBy(Person.Person, 'organization'),
  ],
  ['the organization of a contact', (data) => byId(data.people[0]).reference('organization')],
  ['the organizations of all contacts', () => people.reference('organization')],
  ['the orders of a contact', (data) => byId(buyerOf(data)).referencedBy(SalesOrder, 'contact')],
  ['the contact of an order', (data) => byId(data.orders[0]).reference('contact')],
  [
    'the orders of the contacts of an organization',
    (data) =>
      byId(data.organizations[1]).referencedBy(Person.Person, 'organization').referencedBy(SalesOrder, 'contact'),
  ],
  ['the items of an order', (data) => byId(data.orders[0]).referencedBy(OrderItem, 'order')],
  ['the order of an item', (data) => byId(data.items[0]).reference('order')],
  ['the products of an order', (data) => byId(data.orders[0]).referencedBy(OrderItem, 'order').reference('product')],
  ['the orders of a product', (data) => byId(soldOf(data)).referencedBy(OrderItem, 'product').reference('order')],
  // ECHO splits a text into terms, so only a text of one term has the same meaning on both sides.
  ['a text', () => typed(Person.Person, Filter.text('manager'))],
  ['a text in another case', () => typed(Person.Person, Filter.text('MANAGER'))],
  ['a text inside a word', () => typed(Organization.Organization, Filter.text('ixtur'))],
  ['a text in an enum', () => typed(SalesOrder, Filter.text('paid'))],
  ['a text in an enum in another case', () => typed(SalesOrder, Filter.text('PAI'))],
  ['a constant text', () => typed(Person.Person, Filter.text('imported'))],
  // ECHO never converts an operand, so a value of another type only differs.
  [
    'a number that differs from its own digits',
    (data) => untyped(SalesOrder, { total: Filter.neq(String(data.orders[0].total)) }),
  ],
  ['a string that differs from a number', () => untyped(Person.Person, { department: Filter.neq(12) })],
  [
    'a number in a list of both types',
    (data) => untyped(SalesOrder, { total: Filter.in(String(data.orders[0].total), data.orders[1].total) }),
  ],
  ['a text of two characters', () => typed(Person.Person, Filter.text('en'))],
];

/** Queries whose answers are equal in order; their text is ASCII, which both sides sort alike. */
const orderedCases: Case[] = [
  ['name ascending', () => organizations.orderBy(Order.property('name', 'asc'))],
  ['name descending', () => organizations.orderBy(Order.property('name', 'desc'))],
  ['name of several columns', () => people.orderBy(Order.property('fullName', 'asc'))],
  ['total ascending', () => orders.orderBy(Order.property('total', 'asc'))],
  ['total descending', () => orders.orderBy(Order.property('total', 'desc'))],
  ['a number stored as text ascending', () => products.orderBy(Order.property('price', 'asc'))],
  ['a number stored as text descending', () => products.orderBy(Order.property('price', 'desc')).limit(7)],
  ['time', () => orders.orderBy(Order.property('placedAt', 'asc'))],
  // The codes of the literals have another order than the literals.
  ['enum, then total', () => orders.orderBy(Order.property('state', 'asc'), Order.property('total', 'desc'))],
  ['name with a limit', () => organizations.orderBy(Order.property('name', 'desc')).limit(5)],
  ['total with a limit', () => orders.orderBy(Order.property('total', 'desc')).limit(10)],
  ['total with a skip', () => orders.orderBy(Order.property('total', 'desc')).skip(5).limit(10)],
  [
    'an ordered join from a window',
    () =>
      organizations
        .orderBy(Order.property('name', 'asc'))
        .limit(2)
        .referencedBy(Person.Person, 'organization')
        .orderBy(Order.property('fullName', 'asc')),
  ],
];

/** A product that some item names. */
const soldOf = ({ items, products }: Dataset): Row.EchoJson => {
  const sold = products.find(({ id }) => JSON.stringify(items[0].product).includes(id));
  if (!sold) {
    throw new Error('The first item names no product');
  }
  return sold;
};

/** A contact that some order names. */
const buyerOf = ({ orders, people }: Dataset): Row.EchoJson => {
  const buyer = people.find(({ id }) => JSON.stringify(orders[0].contact).includes(id));
  if (!buyer) {
    throw new Error('The first order names no contact');
  }
  return buyer;
};

layer(Sides.layer)('differential', (it) => {
  it.effect('the dataset is whole, and its totals and times are unique', () =>
    Effect.gen(function* () {
      const { data, itemCount } = yield* Sides;
      expect(itemCount).toBeGreaterThan(size.orders);
      expect(Object.values(data).map((rows) => rows.length)).toEqual([
        size.organizations,
        size.contacts,
        size.orders,
        size.products,
        itemCount,
      ]);
      // Tied rows of a table without integer keys go by key here and by object id in ECHO.
      for (const field of ['total', 'placedAt']) {
        expect(new Set(data.orders.map((row) => row[field])).size).toBe(size.orders);
      }
    }),
  );

  for (const [name, query] of unorderedCases) {
    it.effect(`same set: ${name}`, () =>
      Effect.gen(function* () {
        const { data, federated, replicated } = yield* Sides;
        const ids = idsOf(yield* federated(query(data)));
        expect(ids.length).toBeGreaterThan(0);
        expect(sorted(ids)).toEqual(sorted(yield* replicated(query(data))));
      }),
    );
  }

  for (const [name, query] of orderedCases) {
    it.effect(`same order: ${name}`, () =>
      Effect.gen(function* () {
        const { data, federated, replicated } = yield* Sides;
        const ids = idsOf(yield* federated(query(data)));
        expect(ids.length).toBeGreaterThan(1);
        expect(ids).toEqual(yield* replicated(query(data)));
      }),
    );
  }

  it.effect('a walk by cursor gives the order of the whole answer', () =>
    Effect.gen(function* () {
      const { federator, replicated } = yield* Sides;
      const query = orders.orderBy(Order.property('total', 'asc'));
      const ids: string[] = [];
      let cursor: string | undefined;
      do {
        const page: Federator.QueryAnswer = yield* federator.query({ query: query.ast, cursor, limit: 37 });
        expect(page.rows.length).toBeGreaterThan(0);
        ids.push(...idsOf(page.rows));
        cursor = page.next;
      } while (cursor !== undefined);
      expect(ids).toEqual(yield* replicated(query));
    }),
  );

  it.effect('neither side finds a null or a blank text', () =>
    Effect.gen(function* () {
      const { federated, replicated } = yield* Sides;
      // A null column is an absent field, which is not equal to null.
      const none = [
        untyped(Organization.Organization, { description: Filter.eq(null) }),
        typed(Organization.Organization, Filter.text('')),
        typed(Organization.Organization, Filter.text(' ')),
      ];
      for (const query of none) {
        expect(yield* federated(query), Query.pretty(query)).toEqual([]);
        expect(yield* replicated(query), Query.pretty(query)).toEqual([]);
      }
      const all = untyped(Organization.Organization, { description: Filter.neq(null) });
      expect(yield* federated(all)).toHaveLength(size.organizations);
      expect(yield* replicated(all)).toHaveLength(size.organizations);
    }),
  );

  it.effect('neither side compares a number with a string', () =>
    Effect.gen(function* () {
      const { data, federated, replicated } = yield* Sides;
      const none = [
        untyped(SalesOrder, { total: Filter.eq(String(data.orders[0].total)) }),
        untyped(SalesOrder, { total: Filter.lt('zz') }),
        untyped(SalesOrder, { total: Filter.between('0', '9') }),
        untyped(Person.Person, { department: Filter.eq(12) }),
        untyped(Person.Person, { department: Filter.gt(12) }),
      ];
      for (const query of none) {
        expect(yield* federated(query), Query.pretty(query)).toEqual([]);
        expect(yield* replicated(query), Query.pretty(query)).toEqual([]);
      }
    }),
  );

  it.effect('neither side finds a time by another spelling of it', () =>
    Effect.gen(function* () {
      const { data, federated, replicated } = yield* Sides;
      const time = String(data.orders[0].placedAt);
      const others = [respell(time), time.replace('T', ' '), time.replace(/Z$/, '000Z'), 'never'];
      for (const query of [
        ...others.map((other) => Query.select(Filter.type(SalesOrder, { placedAt: other }))),
        Query.select(Filter.type(SalesOrder, { placedAt: Filter.in(...others) })),
      ]) {
        expect(yield* federated(query), Query.pretty(query)).toEqual([]);
        expect(yield* replicated(query), Query.pretty(query)).toEqual([]);
      }
    }),
  );

  it.effect('neither side finds a number by its digits', () =>
    Effect.gen(function* () {
      const { data, federated, replicated } = yield* Sides;
      const query = typed(SalesOrder, Filter.text(String(data.orders[0].total)));
      expect(yield* federated(query)).toEqual([]);
      expect(yield* replicated(query)).toEqual([]);
    }),
  );

  // Null sorts below every value, as SQLite merges by; ECHO's engines each place nulls their own way.
  it.effect('null sorts first ascending and last descending', () =>
    Effect.gen(function* () {
      const { data, federated, replicated } = yield* Sides;
      const nulls = data.organizations.filter(({ description }) => description === undefined).length;
      expect(nulls).toBeGreaterThan(0);
      const described = new Set(
        data.organizations.filter(({ description }) => description !== undefined).map(({ id }) => id),
      );
      for (const direction of ['asc', 'desc'] as const) {
        const query = organizations.orderBy(Order.property('description', direction));
        const ids = idsOf(yield* federated(query));
        const absent = ids.map((id) => !described.has(id));
        const [first, last] = direction === 'asc' ? [nulls, described.size] : [described.size, nulls];
        expect(absent).toEqual([
          ...Array.from({ length: first }, () => direction === 'asc'),
          ...Array.from({ length: last }, () => direction === 'desc'),
        ]);
        const echoIds = yield* replicated(query);
        expect(sorted(echoIds)).toEqual(sorted(ids));
        expect(echoIds.filter((id) => described.has(id))).toEqual(ids.filter((id) => described.has(id)));
      }
    }),
  );

  // Text sorts by its UTF-8 bytes; ECHO sorts by UTF-16 code units, where a surrogate pair precedes U+E000.
  it.effect('text outside the BMP sorts by its bytes', () =>
    Effect.gen(function* () {
      const { federated, replicated } = yield* Sides;
      const query = Query.select(Filter.type(Person.Person, { department: Filter.in(EMOJI, PRIVATE_USE) })).orderBy(
        Order.property('department', 'asc'),
      );
      const rows = yield* federated(query);
      expect(rows.map(({ department }) => department)).toEqual([PRIVATE_USE, EMOJI]);
      expect(yield* replicated(query)).toEqual(idsOf(rows).reverse());
    }),
  );

  // A text is one literal substring of one column, where ECHO looks for each of its terms.
  it.effect('a text of several terms matches as a whole', () =>
    Effect.gen(function* () {
      const { data, federated, replicated } = yield* Sides;
      const [person] = data.people;
      const fullName = String(person.fullName);
      const inOrder = typed(Person.Person, Filter.text(fullName));
      expect(idsOf(yield* federated(inOrder))).toEqual([person.id]);
      expect(yield* replicated(inOrder)).toEqual([person.id]);
      const reversed = typed(Person.Person, Filter.text(fullName.split(' ').reverse().join(' ')));
      expect(yield* federated(reversed)).toEqual([]);
      expect(yield* replicated(reversed)).toEqual([person.id]);
    }),
  );

  // Rows with no order go by key, where ECHO goes by object id, so a limit may keep other rows.
  it.effect('a limit with no order keeps the first rows by key', () =>
    Effect.gen(function* () {
      const { data, federated, replicated } = yield* Sides;
      const query = orders.limit(5);
      const ids = idsOf(yield* federated(query));
      expect(ids).toEqual(idsOf(data.orders.slice(0, 5)));
      const echoIds = yield* replicated(query);
      expect(new Set(echoIds).size).toBe(5);
      expect(echoIds).toHaveLength(5);
      for (const all of [idsOf(yield* federated(orders)), yield* replicated(orders)]) {
        expect(all).toEqual(expect.arrayContaining([...ids, ...echoIds]));
      }
    }),
  );

  // ECHO refuses a filter over two types, and takes the same question as a union.
  it.effect('a filter over two types is the union of both', () =>
    Effect.gen(function* () {
      const { federated, replicated } = yield* Sides;
      const active = Filter.type(Organization.Organization, { status: 'active' });
      const jobless = Filter.type(Person.Person, { jobTitle: undefined });
      const ids = idsOf(yield* federated(Query.select(Filter.or(active, jobless))));
      expect(ids.length).toBeGreaterThan(0);
      expect(sorted(ids)).toEqual(sorted(yield* replicated(Query.all(Query.select(active), Query.select(jobless)))));
    }),
  );

  /** Queries the two sides answer differently though [T-8] wants them equal; each case holds both answers of today. */
  const defects: { name: string; query: Query.Any; echo: (data: Dataset) => readonly Row.EchoJson[] }[] = [
    // A text that is no time has no place among the stored times, where ECHO compares the strings.
    {
      name: 'a time compared with other text',
      query: Query.select(Filter.type(SalesOrder, { placedAt: Filter.lt('zz') })),
      echo: ({ orders }) => orders,
    },
    // Text search leaves out times, whose ISO strings ECHO indexes.
    {
      name: 'a text in a time',
      query: typed(SalesOrder, Filter.text('2025-06')),
      echo: ({ orders }) => orders.filter(({ placedAt }) => String(placedAt).includes('2025-06')),
    },
    // SQLite's LIKE ignores case in ASCII only.
    {
      name: 'a text in another case outside ASCII',
      query: typed(Person.Person, Filter.text('zürich')),
      echo: ({ people }) => people.filter(({ department }) => department === 'ZÜRICH'),
    },
  ];
  for (const { name, query, echo } of defects) {
    it.effect(`defect: the federator finds nothing for ${name}`, () =>
      Effect.gen(function* () {
        const { data, federated, replicated } = yield* Sides;
        const expected = idsOf(echo(data));
        expect(expected.length).toBeGreaterThan(0);
        expect(yield* federated(query)).toEqual([]);
        expect(sorted(yield* replicated(query))).toEqual(sorted(expected));
      }),
    );
  }
});
