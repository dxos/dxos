//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Annotation, DXN, Format, Obj, Ref, Type } from '@dxos/echo';
import { Order, OrderItem, Product, Work } from '@dxos/echo-orm/testing';
import { Organization, Person } from '@dxos/types';

import { MAX_CARD_FIELDS, createCardModel, createUntypedCardModel } from './card-model.ts';

describe('createCardModel', () => {
  test('names the object, its type and the fields that have a value', ({ expect }) => {
    const company = Obj.make(Company, {
      name: 'Acme',
      website: 'https://acme.example.com',
      status: 'lead',
      founded: '2026-03-04',
      active: false,
      employees: 0,
      notes: '',
    });
    expect(createCardModel(Company, company)).toEqual({
      type: {
        typename: 'com.example.type.company',
        name: 'Company',
        icon: 'ph--building-office--regular',
        hue: 'indigo',
      },
      label: 'Acme',
      fields: [
        { property: 'website', label: 'website', value: 'https://acme.example.com' },
        { property: 'status', label: 'Stage', value: 'lead' },
        { property: 'founded', label: 'founded', value: '2026-03-04' },
        { property: 'active', label: 'active', value: 'false' },
        { property: 'employees', label: 'employees', value: '0' },
      ],
      hidden: 0,
      refs: [],
    });
  });

  test('formats dates, percentages, places and secrets', ({ expect }) => {
    const opened = new Date(2026, 2, 4, 9, 30);
    const sample = Obj.make(Sample, {
      opened: opened.toISOString(),
      seen: opened.getTime(),
      share: 0.25,
      place: [2, 48],
      secret: 'hunter2',
    });
    expect(valuesOf(createCardModel(Sample, sample))).toEqual({
      opened: '2026-03-04 09:30:00',
      seen: '2026-03-04 09:30:00',
      share: '25%',
      place: '48,2',
      secret: '••••••',
    });
  });

  test('summarizes lists and structs', ({ expect }) => {
    const nested = Obj.make(Nested, {
      tags: ['one', 'two', 'three', 'four', 'five'],
      address: { city: 'Paris', zip: '75001' },
      emails: [{ label: 'work', value: 'ada@example.com' }, { value: 'ada@example.org' }],
      empty: [],
    });
    expect(valuesOf(createCardModel(Nested, nested))).toEqual({
      tags: 'one, two, three, +2',
      address: 'Paris 75001',
      emails: 'work ada@example.com, ada@example.org',
    });
  });

  test('caps the fields and counts the rest', ({ expect }) => {
    const names = Array.from({ length: MAX_CARD_FIELDS + 2 }, (_, index) => `field${index}`);
    const Wide = Type.makeObject(DXN.make('com.example.type.wide', '0.1.0'))(
      Schema.Struct(Object.fromEntries(names.map((name) => [name, Schema.String]))),
    );
    const wide = Obj.make(Wide, Object.fromEntries(names.map((name) => [name, `value of ${name}`])));
    const { fields, hidden } = createCardModel(Wide, wide);
    expect(fields.map(({ property }) => property)).toEqual(names.slice(0, MAX_CARD_FIELDS));
    expect(hidden).toBe(2);
  });

  test('has a row for a to-one ref, set or not, that names its target only when told', ({ expect }) => {
    const organization = Obj.make(Organization.Organization, { name: 'Acme' });
    const types = [Organization.Organization];
    const set = Obj.make(Person.Person, { fullName: 'Ada', organization: Ref.make(organization) });
    const [ref] = createCardModel(Person.Person, set, { types }).refs;
    expect(ref).toEqual({
      property: 'organization',
      label: 'Employer',
      target: expect.objectContaining({ name: 'Organization', icon: 'ph--building-office--regular' }),
      many: false,
      count: 1,
    });

    const refLabels = { organization: 'Acme' };
    expect(createCardModel(Person.Person, set, { types, refLabels }).refs[0].targetLabel).toBe('Acme');

    const [unset] = createCardModel(Person.Person, Obj.make(Person.Person, { fullName: 'Ada' }), { refLabels }).refs;
    expect(unset).toMatchObject({ property: 'organization', count: 0 });
    expect(unset.targetLabel).toBeUndefined();
  });

  test('has a target without a type for a ref to any object', ({ expect }) => {
    const note = Obj.make(Note, { text: 'Hello', subject: Ref.make(Obj.make(Company, { name: 'Acme' })) });
    expect(createCardModel(Note, note).refs).toEqual([
      { property: 'subject', label: 'subject', many: false, count: 1 },
    ]);
  });

  test('reads the types that a mount maps', ({ expect }) => {
    const authors = ['Ada', 'Grace'].map((fullName) => Ref.make(Obj.make(Person.Person, { fullName })));
    const work = createCardModel(Work, Obj.make(Work, { title: 'Notes', year: 1843, citations: 7, authors }));
    expect(work.label).toBe('Notes');
    expect(work.fields.map(({ value }) => value)).toEqual(['1843', '7']);
    expect(work.refs).toMatchObject([{ property: 'authors', target: { name: 'Person' }, many: true, count: 2 }]);

    const order = Obj.make(Order, { total: 1200, placedAt: '2025-01-02T03:04:05.000Z', state: 'paid' });
    const orderModel = createCardModel(Order, order);
    expect(orderModel.label).toBeUndefined();
    expect(orderModel.fields.map(({ property }) => property)).toEqual(['total', 'placedAt', 'state']);

    const product = Obj.make(Product, { label: 'Lamp', price: 1200 });
    const item = Obj.make(OrderItem, {
      order: Ref.make(order),
      product: Ref.make(product),
      quantity: 1,
      unitPrice: 1200,
    });
    expect(createCardModel(Product, product).label).toBe('Lamp');
    expect(createCardModel(OrderItem, item).refs.map(({ target, count }) => [target?.name, count])).toEqual([
      ['Order', 1],
      ['Product', 1],
    ]);
  });

  test('names a type that is not registered', ({ expect }) => {
    expect(createUntypedCardModel('com.example.type.gone')).toMatchObject({ type: { name: 'Gone' }, refs: [] });
  });
});

const valuesOf = ({ fields }: ReturnType<typeof createCardModel>) =>
  Object.fromEntries(fields.map(({ property, value }) => [property, value]));

class Company extends Type.makeObject<Company>(DXN.make('com.example.type.company', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    website: Schema.optional(Format.URL),
    status: Schema.optional(Schema.Literals(['lead', 'customer']).annotate({ title: 'Stage' })),
    founded: Schema.optional(Format.DateOnly),
    active: Schema.optional(Schema.Boolean),
    employees: Schema.optional(Schema.Number),
    notes: Schema.optional(Schema.String),
    parent: Schema.optional(Schema.String),
  }).pipe(Annotation.IconAnnotation.set({ icon: 'ph--building-office--regular', hue: 'indigo' })),
) {}

class Sample extends Type.makeObject<Sample>(DXN.make('com.example.type.sample', '0.1.0'))(
  Schema.Struct({
    opened: Format.DateTime,
    seen: Schema.Number.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Timestamp)),
    share: Schema.Number.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Percent)),
    place: Format.GeoPoint,
    secret: Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password)),
  }),
) {}

class Nested extends Type.makeObject<Nested>(DXN.make('com.example.type.nested', '0.1.0'))(
  Schema.Struct({
    tags: Schema.Array(Schema.String),
    address: Schema.Struct({ city: Schema.String, zip: Schema.String }),
    emails: Schema.Array(Schema.Struct({ label: Schema.optional(Schema.String), value: Format.Email })),
    empty: Schema.Array(Schema.String),
  }),
) {}

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({ text: Schema.String, subject: Schema.optional(Ref.Ref(Obj.Unknown)) }),
) {}
