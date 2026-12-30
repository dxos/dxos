//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Annotation, DXN, Format, Obj, Ref, Relation, Type } from '@dxos/echo';
import { Order, OrderItem, Product, Work } from '@dxos/echo-orm/testing';
import { Employer, Organization, Person, Task } from '@dxos/types';

import { SOURCE_PATH, TARGET_PATH } from '../SchemaBrowser/index.ts';
import { MAX_CARD_FIELDS, createCardModel, createUntypedCardModel, readableName } from './card-model.ts';

describe('createCardModel', () => {
  test('gives a relation a row for each end, and a title from them', ({ expect }) => {
    const employer = Employer.make({
      [Relation.Source]: Person.make({ fullName: 'Ada Lovelace' }),
      [Relation.Target]: Organization.make({ name: 'Acme' }),
      role: 'Engineer',
    });
    const model = createCardModel(Employer.Employer, employer, {
      types: [Organization.Organization, Person.Person],
      refLabels: { [SOURCE_PATH]: 'Ada Lovelace', [TARGET_PATH]: 'Acme' },
    });
    expect(model.label).toBe('Ada Lovelace → Acme');
    expect(model.fields).toEqual([{ property: 'role', label: 'Role', value: 'Engineer' }]);
    expect(model.refs).toMatchObject([
      { path: SOURCE_PATH, end: 'source', target: { name: 'Person' }, count: 1, targetLabel: 'Ada Lovelace' },
      { path: TARGET_PATH, end: 'target', target: { name: 'Organization' }, count: 1, targetLabel: 'Acme' },
    ]);
  });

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
        { property: 'website', label: 'Website', value: 'https://acme.example.com' },
        { property: 'status', label: 'Stage', value: 'lead' },
        { property: 'founded', label: 'Founded', value: '2026-03-04' },
        { property: 'active', label: 'Active', value: 'false' },
        { property: 'employees', label: 'Employees', value: '0' },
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

  test('masks a secret in a list, in a struct and as a title', ({ expect }) => {
    const vault = Obj.make(Vault, {
      key: 'hunter2',
      tokens: ['alpha', 'beta'],
      login: { user: 'ada', password: 'hunter3' },
      pin: 'hunter4',
    });
    const model = createCardModel(Vault, vault);
    expect(valuesOf(model)).toEqual({ key: '••••••', tokens: '••••••', login: 'ada ••••••', pin: '••••••' });
    expect(JSON.stringify(model)).not.toMatch(/hunter|alpha|beta/);
    expect(model.label).toBe(vault.id.slice(-8));

    const keyed = Obj.make(Vault, {
      [Obj.Meta]: { keys: [{ source: 'sales', id: 'vaults/hunter2' }] },
      key: 'hunter2',
      tokens: [],
      login: { user: 'ada', password: 'hunter3' },
      pin: 1234,
    });
    expect(createCardModel(Vault, keyed).label).toBe(keyed.id.slice(-8));

    const id = Obj.ID.random();
    const named = Obj.make(Vault, { id, key: id, tokens: [], login: { user: 'ada', password: 'hunter3' }, pin: 1 });
    expect(createCardModel(Vault, named).label).toBe('Vault');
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
      Schema.Struct(Object.fromEntries(['name', ...names].map((name) => [name, Schema.String]))),
    );
    const wide = Obj.make(Wide, Object.fromEntries(['name', ...names].map((name) => [name, `value of ${name}`])));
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
      path: 'organization',
      label: 'Employer',
      target: expect.objectContaining({ name: 'Organization', icon: 'ph--building-office--regular' }),
      many: false,
      count: 1,
    });

    const refLabels = { organization: 'Acme' };
    expect(createCardModel(Person.Person, set, { types, refLabels }).refs[0].targetLabel).toBe('Acme');

    const [unset] = createCardModel(Person.Person, Obj.make(Person.Person, { fullName: 'Ada' }), { refLabels }).refs;
    expect(unset).toMatchObject({ path: 'organization', count: 0 });
    expect(unset.targetLabel).toBeUndefined();
  });

  test('has a target without a type for a ref to any object', ({ expect }) => {
    const note = Obj.make(Note, { text: 'Hello', subject: Ref.make(Obj.make(Company, { name: 'Acme' })) });
    expect(createCardModel(Note, note).refs).toEqual([{ path: 'subject', label: 'Subject', many: false, count: 1 }]);
  });

  test('reads the types that a mount maps', ({ expect }) => {
    const authors = ['Ada', 'Grace'].map((fullName) => Ref.make(Obj.make(Person.Person, { fullName })));
    const work = createCardModel(Work, Obj.make(Work, { title: 'Notes', year: 1843, citations: 7, authors }));
    expect(work.label).toBe('Notes');
    expect(work.fields.map(({ value }) => value)).toEqual(['1843', '7']);
    expect(work.refs).toMatchObject([{ path: 'authors', target: { name: 'Person' }, many: true, count: 2 }]);

    const order = Obj.make(Order, { total: 1200, placedAt: '2025-01-02T03:04:05.000Z', state: 'paid' });
    const orderModel = createCardModel(Order, order);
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
    const { id } = Obj.make(Company, { name: 'Acme' });
    expect(createUntypedCardModel('com.example.type.gone', id)).toMatchObject({
      type: { name: 'Gone' },
      label: id.slice(-8),
      refs: [],
    });
  });

  test('has a row for each list, map and nested field of refs', ({ expect }) => {
    const [ada, grace, alan] = ['Ada', 'Grace', 'Alan'].map((fullName) =>
      Ref.make(Obj.make(Person.Person, { fullName })),
    );
    const squad = Obj.make(Squad, {
      name: 'Red',
      reviewers: [ada, grace],
      peopleByRole: { lead: ada, editor: grace, critic: alan },
      members: [{ role: 'author', person: ada }, { role: 'guest' }, { role: 'editor', person: grace }],
      owner: { note: 'since May', person: alan },
    });
    const { refs, fields } = createCardModel(Squad, squad, { refLabels: { 'owner.person': 'Alan', 'reviewers': 'x' } });
    const target = expect.objectContaining({ name: 'Person' });
    expect(refs).toEqual([
      { path: 'reviewers', label: 'Reviewers', target, many: true, count: 2 },
      {
        path: 'peopleByRole',
        label: 'People By Role',
        target,
        many: true,
        count: 3,
        keys: ['lead', 'editor', 'critic'],
      },
      { path: 'members.person', label: 'Members › Person', target, many: true, count: 2 },
      { path: 'owner.person', label: 'Owned By › Person', target, many: false, count: 1, targetLabel: 'Alan' },
    ]);
    expect(fields).toEqual([
      { property: 'members', label: 'Members', value: 'author, guest, editor' },
      { property: 'owner', label: 'Owned By', value: 'since May' },
    ]);

    const empty = createCardModel(Squad, Obj.make(Squad, { name: 'Blue', peopleByRole: {}, reviewers: [] }));
    expect(empty.refs.map(({ path, count, keys }) => [path, count, keys])).toEqual([
      ['reviewers', 0, undefined],
      ['peopleByRole', 0, []],
    ]);
  });

  test('leaves out a ref inside a struct that is not set, and keeps one that is', ({ expect }) => {
    const ada = Obj.make(Person.Person, { fullName: 'Ada' });
    const rowsOf = (task: Task.Task) => createCardModel(Task.Task, task).refs.map(({ path, count }) => [path, count]);
    expect(rowsOf(Task.make({ title: 'Test' }))).toEqual([
      ['subtasks', 0],
      ['dependsOn', 0],
      ['milestone', 0],
      ['artifacts', 0],
      ['attachments', 0],
    ]);
    expect(rowsOf(Task.make({ title: 'Test', assignee: { name: 'Ada', contact: Ref.make(ada) } }))).toEqual([
      ['subtasks', 0],
      ['dependsOn', 0],
      ['assignee.contact', 1],
      ['milestone', 0],
      ['artifacts', 0],
      ['attachments', 0],
    ]);
  });

  test('titles an object by its label, a naming field, a short text, its key, then its id', ({ expect }) => {
    const title = (values: Omit<Obj.MakeProps<typeof Loose>, 'id'>) =>
      createCardModel(Loose, Obj.make(Loose, values)).label;
    const text = 'Paris';
    expect(title({ text, code: 'x', name: 'Acme' })).toBe('Acme');
    expect(title({ text, key: 'K-1', name: ' ' })).toBe('K-1');
    expect(title({ at: '2025-01-02T03:04:05Z', site: 'https://example.com', state: 'open', code: 'x', text })).toBe(
      'x',
    );
    expect(title({ code: 'word '.repeat(40), text })).toBe('Paris');

    const keyed = (id: string) => title({ [Obj.Meta]: { keys: [{ source: 'sales', id }] }, state: 'open' });
    expect(keyed('orders/SO-000007')).toBe('SO-000007');
    expect(keyed('orders/a%2Fb')).toBe('a/b');
    expect(keyed('orders/100%')).toBe('100%');
    expect(keyed('42')).toBe('42');

    const bare = Obj.make(Loose, { state: 'open' });
    expect(createCardModel(Loose, bare).label).toBe(bare.id.slice(-8));
  });

  test('shows a full ISO timestamp as a date and time, and no other text', ({ expect }) => {
    const at = new Date(2025, 2, 4, 9, 30);
    const show = (text: string) => valuesOf(createCardModel(Loose, Obj.make(Loose, { name: 'x', text }))).text;
    expect(show(at.toISOString())).toBe('2025-03-04 09:30:00');
    expect(show('2025-03-04T09:30')).toBe('2025-03-04 09:30:00');
    for (const text of ['2025-03-04', '2025', '2025-99-99T99:99:99Z', 'Due 2025-03-04T09:30:00Z', '12']) {
      expect(show(text)).toBe(text);
    }
  });

  test('makes the name of a property readable', ({ expect }) => {
    expect(['placedAt', 'emails', 'imageURL', 'URLPath', 'line_2', 'dueDate2', 'Name'].map(readableName)).toEqual([
      'Placed At',
      'Emails',
      'Image URL',
      'URL Path',
      'Line 2',
      'Due Date2',
      'Name',
    ]);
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

const Password = Schema.String.pipe(Format.FormatAnnotation.set(Format.TypeFormat.Password));

class Vault extends Type.makeObject<Vault>(DXN.make('com.example.type.vault', '0.1.0'))(
  Schema.Struct({
    key: Password,
    tokens: Schema.Array(Password),
    login: Schema.Struct({ user: Schema.String, password: Password }),
    pin: Schema.Union([Password, Schema.Number]),
  }).pipe(Annotation.LabelAnnotation.set(['key'])),
) {}

class Nested extends Type.makeObject<Nested>(DXN.make('com.example.type.nested', '0.1.0'))(
  Schema.Struct({
    tags: Schema.Array(Schema.String),
    address: Schema.Struct({ city: Schema.String, zip: Schema.String }),
    emails: Schema.Array(Schema.Struct({ label: Schema.optional(Schema.String), value: Format.Email })),
    empty: Schema.Array(Schema.String),
  }),
) {}

class Squad extends Type.makeObject<Squad>(DXN.make('com.example.type.squad', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    reviewers: Schema.optional(Schema.Array(Ref.Ref(Person.Person))),
    peopleByRole: Schema.optional(Schema.Record(Schema.String, Ref.Ref(Person.Person))),
    members: Schema.optional(
      Schema.Array(Schema.Struct({ role: Schema.String, person: Schema.optional(Ref.Ref(Person.Person)) })),
    ),
    owner: Schema.optional(
      Schema.Struct({ note: Schema.String, person: Ref.Ref(Person.Person) }).annotate({ title: 'Owned By' }),
    ),
  }),
) {}

class Loose extends Type.makeObject<Loose>(DXN.make('com.example.type.loose', '0.1.0'))(
  Schema.Struct({
    at: Schema.optional(Schema.String),
    site: Schema.optional(Format.URL),
    state: Schema.optional(Schema.Literals(['open', 'closed'])),
    code: Schema.optional(Schema.String),
    text: Schema.optional(Schema.String),
    name: Schema.optional(Schema.String),
    key: Schema.optional(Schema.String),
  }),
) {}

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({ text: Schema.String, subject: Schema.optional(Ref.Ref(Obj.Unknown)) }),
) {}
