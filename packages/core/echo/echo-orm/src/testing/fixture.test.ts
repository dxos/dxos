//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import type * as SqlClient from 'effect/sql/SqlClient';

import { EntityId } from '@dxos/keys';

import * as Mount from '../Mount.ts';
import { readCatalog } from '../sqlite/catalog.ts';
import { type FixtureSize, crmMount, makeSources, salesMount } from './index.ts';

const size: FixtureSize = { organizations: 20, contacts: 200, orders: 400, products: 10 };

const count = (sql: SqlClient.SqlClient, table: string) =>
  sql.unsafe<{ count: number }>(`SELECT count(*) AS count FROM ${table}`).pipe(Effect.map(([row]) => row.count));

const typenames = [...crmMount.types, ...salesMount.types].map((type) => type.typename);

describe('fixture', () => {
  it.effect('fills both databases to the requested size', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      expect(yield* count(crm, 'organizations')).toBe(size.organizations);
      expect(yield* count(crm, 'contacts')).toBe(size.contacts);
      expect(yield* count(sales, 'orders')).toBe(size.orders);
      expect(yield* count(sales, 'products')).toBe(size.products);
    }),
  );

  it.effect('each mount is valid against the catalog of its database', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      expect(Mount.validate(crmMount, yield* readCatalog(crm), { typenames })).toEqual([]);
      expect(Mount.validate(salesMount, yield* readCatalog(sales), { typenames })).toEqual([]);
    }),
  );

  it.effect('every order names a contact of the other database', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      const contacts = yield* crm<{ contact_id: number }>`SELECT contact_id FROM contacts`;
      const orders = yield* sales<{ contact_id: number }>`SELECT contact_id FROM orders`;
      const ids = new Set(contacts.map((row) => row.contact_id));
      expect(orders.filter((row) => !ids.has(row.contact_id))).toEqual([]);
    }),
  );

  it.effect('has null jobs and ULID product ids', ({ expect }) =>
    Effect.gen(function* () {
      const { crm, sales } = yield* makeSources(size);
      const jobless = yield* crm<{ contact_id: number }>`SELECT contact_id FROM contacts WHERE job IS NULL`;
      expect(jobless.length).toBe(Math.floor(size.contacts / 11));
      const products = yield* sales<{ product_id: string }>`SELECT product_id FROM products`;
      expect(products.filter((row) => !EntityId.isValid(row.product_id))).toEqual([]);
    }),
  );

  it.effect('the same seed builds the same databases', ({ expect }) =>
    Effect.gen(function* () {
      const snapshot = Effect.gen(function* () {
        const { crm, sales } = yield* makeSources(size);
        return {
          organizations: yield* crm`SELECT * FROM organizations ORDER BY org_id`,
          contacts: yield* crm`SELECT * FROM contacts ORDER BY contact_id`,
          orders: yield* sales`SELECT * FROM orders ORDER BY order_no`,
          products: yield* sales`SELECT * FROM products ORDER BY product_id`,
        };
      });
      expect(yield* snapshot).toEqual(yield* snapshot);
    }),
  );
});
