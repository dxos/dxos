//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import type * as Scope from 'effect/Scope';
import * as SqlClient from 'effect/sql/SqlClient';
import type * as SqlError from 'effect/sql/SqlError';

import { EntityId } from '@dxos/keys';
import { random } from '@dxos/random';
import { layerMemory } from '@dxos/sql-sqlite/Platform';

export type FixtureSize = {
  organizations: number;
  contacts: number;
  orders: number;
  products: number;
  seed?: number;
};

const CRM_SCHEMA = [
  `CREATE TABLE organizations (
    org_id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    about TEXT,
    url TEXT,
    phase INTEGER,
    ver INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE contacts (
    contact_id INTEGER PRIMARY KEY,
    given TEXT,
    family TEXT,
    mail TEXT,
    job TEXT,
    dept TEXT,
    org_id INTEGER,
    ver INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE memberships (
    contact_id INTEGER NOT NULL,
    org_id INTEGER NOT NULL,
    role TEXT,
    PRIMARY KEY (contact_id, org_id)
  )`,
  'CREATE INDEX organizations_title ON organizations(title)',
  'CREATE INDEX contacts_org_family ON contacts(org_id, family)',
];

const SALES_SCHEMA = [
  `CREATE TABLE orders (
    order_no TEXT PRIMARY KEY,
    contact_id INTEGER,
    total_cents INTEGER NOT NULL,
    placed_at INTEGER NOT NULL,
    state INTEGER NOT NULL,
    ver INTEGER NOT NULL DEFAULT 1
  )`,
  `CREATE TABLE products (
    product_id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    price_cents INTEGER NOT NULL
  )`,
  `CREATE TABLE order_items (
    order_no TEXT NOT NULL,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price_cents INTEGER NOT NULL,
    PRIMARY KEY (order_no, product_id)
  )`,
  'CREATE INDEX orders_contact ON orders(contact_id)',
  'CREATE INDEX order_items_product ON order_items(product_id)',
];

const ROLES = ['member', 'lead', 'advisor'];

const MAX_ITEMS_PER_ORDER = 4;
const MAX_ITEM_QUANTITY = 5;

const FIRST_ORDER_TIME = Date.UTC(2025, 0, 1);
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const ROWS_PER_INSERT = 500;

const insertRows = (
  sql: SqlClient.SqlClient,
  table: string,
  columns: readonly string[],
  rows: readonly (readonly unknown[])[],
) =>
  sql.withTransaction(
    Effect.gen(function* () {
      const tuple = `(${columns.map(() => '?').join(',')})`;
      for (let offset = 0; offset < rows.length; offset += ROWS_PER_INSERT) {
        const chunk = rows.slice(offset, offset + ROWS_PER_INSERT);
        yield* sql.unsafe(
          `INSERT INTO ${table} (${columns.join(',')}) VALUES ${chunk.map(() => tuple).join(',')}`,
          chunk.flat(),
        );
      }
    }),
  );

const times = <T>(count: number, make: (id: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make(index + 1));

/** Lowercase ASCII, so a generated name can be part of a URL or an address. */
const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// The generator's seed is global, so rows are drawn without yielding, where no other fiber can draw in between.
const crmRows = (size: FixtureSize) => {
  random.seed(size.seed ?? 1);
  const title = random.helpers.unique(() => random.company.name());
  const organizations = times(size.organizations, (id) => {
    const name = title();
    return [
      id,
      name,
      `${name} is a fixture organization.`,
      `https://${slugify(name)}.example.com`,
      random.number.int({ min: 0, max: 4 }),
    ];
  });

  const memberships: unknown[][] = [];
  const contacts = times(size.contacts, (id) => {
    const given = random.person.firstName();
    const family = random.person.lastName();
    const mail = `${slugify(given)}.${slugify(family)}.${id}@example.com`;
    const job = id % 11 === 0 ? null : random.person.jobTitle();
    const orgId = random.number.int({ min: 1, max: size.organizations });
    memberships.push([id, orgId, random.helpers.arrayElement(ROLES)]);
    return [id, given, family, mail, job, random.commerce.department(), orgId];
  });

  return { organizations, contacts, memberships };
};

const salesRows = (size: FixtureSize) => {
  random.seed(size.seed ?? 1);
  const totals: { orderNo: string; total: number }[] = [];
  const orders = times(size.orders, (id) => {
    const orderNo = `SO-${String(id).padStart(6, '0')}`;
    const contactId = random.number.int({ min: 1, max: size.contacts });
    const total = random.number.int({ min: 100, max: 1_000_000 });
    totals.push({ orderNo, total });
    return [
      orderNo,
      contactId,
      total,
      FIRST_ORDER_TIME + random.number.int({ min: 0, max: YEAR_MS }),
      random.number.int({ min: 0, max: 2 }),
    ];
  });

  // Deterministic ids, since seeding `EntityId.random` would change it for the whole process.
  const products = times(size.products, (id) => [
    EntityId.deterministic('product', id),
    random.commerce.productName(),
    random.number.int({ min: 100, max: 100_000 }),
  ]);

  // Drawn last, so that the orders and products of a seed are the same with and without items.
  const items = totals.flatMap(({ orderNo, total }) => itemRows(orderNo, total, size.products));

  return { orders, products, items };
};

/** The items of one order: distinct products, at prices agreed for the order so that they add up to its total. */
const itemRows = (orderNo: string, total: number, products: number): unknown[][] => {
  const count = Math.min(random.number.int({ min: 1, max: MAX_ITEMS_PER_ORDER }), products);
  const first = random.number.int({ min: 0, max: Math.max(products - 1, 0) });
  let rest = total;
  return times(count, (position) => {
    const left = count - position + 1;
    // The last item takes the rest, which only a quantity of one always divides.
    const quantity = left === 1 ? 1 : random.number.int({ min: 1, max: MAX_ITEM_QUANTITY });
    const unitPrice = Math.floor(rest / left / quantity);
    rest -= quantity * unitPrice;
    const productId = EntityId.deterministic('product', ((first + position - 1) % products) + 1);
    return [orderNo, productId, quantity, unitPrice];
  });
};

/** Creates and fills the foreign `crm` database. */
export const createCrm = (size: FixtureSize): Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const statement of CRM_SCHEMA) {
      yield* sql.unsafe(statement);
    }

    const { organizations, contacts, memberships } = crmRows(size);
    yield* insertRows(sql, 'organizations', ['org_id', 'title', 'about', 'url', 'phase'], organizations);
    yield* insertRows(sql, 'contacts', ['contact_id', 'given', 'family', 'mail', 'job', 'dept', 'org_id'], contacts);
    yield* insertRows(sql, 'memberships', ['contact_id', 'org_id', 'role'], memberships);
  });

/** Creates and fills the foreign `sales` database, whose orders name contacts of `crm` of the same size. */
export const createSales = (size: FixtureSize): Effect.Effect<void, SqlError.SqlError, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const statement of SALES_SCHEMA) {
      yield* sql.unsafe(statement);
    }

    const { orders, products, items } = salesRows(size);
    yield* insertRows(sql, 'orders', ['order_no', 'contact_id', 'total_cents', 'placed_at', 'state'], orders);
    yield* insertRows(sql, 'products', ['product_id', 'label', 'price_cents'], products);
    yield* insertRows(sql, 'order_items', ['order_no', 'product_id', 'quantity', 'unit_price_cents'], items);
  });

// `fresh` keeps the two databases from sharing one memoized client.
const openDatabase: Effect.Effect<SqlClient.SqlClient, SqlError.SqlError, Scope.Scope> = Layer.build(
  Layer.fresh(layerMemory),
).pipe(
  Effect.map((context) => Context.get(context, SqlClient.SqlClient)),
  Effect.catchTag('ConfigError', Effect.die),
);

/** Two filled in-memory databases, each with its own client, closed with the caller's scope. */
export const makeSources = (
  size: FixtureSize,
): Effect.Effect<{ crm: SqlClient.SqlClient; sales: SqlClient.SqlClient }, SqlError.SqlError, Scope.Scope> =>
  Effect.gen(function* () {
    const crm = yield* openDatabase;
    const sales = yield* openDatabase;
    yield* createCrm(size).pipe(Effect.provideService(SqlClient.SqlClient, crm));
    yield* createSales(size).pipe(Effect.provideService(SqlClient.SqlClient, sales));
    return { crm, sales };
  });
