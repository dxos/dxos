//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { DXN, Ref, Type } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

import type * as Mount from '../Mount.ts';

const ORDER_STATES = ['open', 'paid', 'shipped'] as const;

/** An order of the `sales` database. */
export class Order extends Type.makeObject<Order>(DXN.make('com.example.type.order', '0.1.0'))(
  Schema.Struct({
    total: Schema.Number,
    placedAt: Schema.String,
    state: Schema.Literals(ORDER_STATES),
    contact: Ref.Ref(Person.Person).pipe(Schema.optional),
  }),
) {}

/** A product of the `sales` database. */
export class Product extends Type.makeObject<Product>(DXN.make('com.example.type.product', '0.1.0'))(
  Schema.Struct({
    label: Schema.String,
    price: Schema.Number,
  }),
) {}

/** One product of an order of the `sales` database. */
export class OrderItem extends Type.makeObject<OrderItem>(DXN.make('com.example.type.orderItem', '0.1.0'))(
  Schema.Struct({
    order: Ref.Ref(Order),
    product: Ref.Ref(Product),
    quantity: Schema.Number,
    unitPrice: Schema.Number,
  }),
) {}

const mappedType = (type: Type.AnyEntity) => ({
  typename: Type.getTypename(type),
  version: Type.getVersion(type),
});

const versioned: Mount.RowVersionStrategy = { kind: 'column', column: 'ver' };

/** The mapping of the `crm` database. */
export const crmMount: Mount.Mount = {
  name: 'crm',
  source: 'crm',
  tag: 1,
  types: [
    {
      ...mappedType(Organization.Organization),
      table: 'organizations',
      id: { kind: 'integer', columns: ['org_id'] },
      rowVersion: versioned,
      writable: true,
      fields: [
        { kind: 'column', field: 'name', column: 'title' },
        { kind: 'column', field: 'description', column: 'about' },
        { kind: 'column', field: 'website', column: 'url' },
        {
          kind: 'enum',
          field: 'status',
          column: 'phase',
          values: ['prospect', 'qualified', 'active', 'commit', 'reject'],
        },
      ],
    },
    {
      ...mappedType(Person.Person),
      table: 'contacts',
      id: { kind: 'integer', columns: ['contact_id'] },
      rowVersion: versioned,
      writable: true,
      fields: [
        { kind: 'concat', field: 'fullName', columns: ['given', 'family'], separator: ' ' },
        { kind: 'column', field: 'jobTitle', column: 'job' },
        { kind: 'column', field: 'department', column: 'dept' },
        { kind: 'column', field: 'emails.0.value', column: 'mail' },
        {
          kind: 'ref',
          field: 'organization',
          columns: ['org_id'],
          target: Type.getTypename(Organization.Organization),
        },
      ],
    },
  ],
};

/** The mapping of the `sales` database; an order's contact is a row of `crm`. */
export const salesMount: Mount.Mount = {
  name: 'sales',
  source: 'sales',
  tag: 2,
  types: [
    {
      ...mappedType(Order),
      table: 'orders',
      id: { kind: 'hash', columns: ['order_no'] },
      rowVersion: versioned,
      writable: true,
      fields: [
        { kind: 'column', field: 'total', column: 'total_cents' },
        { kind: 'column', field: 'placedAt', column: 'placed_at', codec: 'unix-ms' },
        { kind: 'enum', field: 'state', column: 'state', values: ORDER_STATES },
        { kind: 'ref', field: 'contact', columns: ['contact_id'], target: Type.getTypename(Person.Person) },
      ],
    },
    {
      ...mappedType(Product),
      table: 'products',
      id: { kind: 'column', columns: ['product_id'] },
      writable: false,
      fields: [
        { kind: 'column', field: 'label', column: 'label' },
        { kind: 'column', field: 'price', column: 'price_cents' },
      ],
    },
    {
      ...mappedType(OrderItem),
      table: 'order_items',
      id: { kind: 'hash', columns: ['order_no', 'product_id'] },
      writable: false,
      fields: [
        { kind: 'ref', field: 'order', columns: ['order_no'], target: Type.getTypename(Order) },
        { kind: 'ref', field: 'product', columns: ['product_id'], target: Type.getTypename(Product) },
        { kind: 'column', field: 'quantity', column: 'quantity' },
        { kind: 'column', field: 'unitPrice', column: 'unit_price_cents' },
      ],
    },
  ],
};
