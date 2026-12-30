//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Annotation, DXN, Format, Obj, Ref, Type } from '@dxos/echo';

import {
  type Box,
  type SchemaModel,
  createSchemaModel,
  getCentralEntity,
  getNeighbors,
  getTypeRefs,
  nextBox,
  readRefTargets,
  searchEntities,
} from './schema-model.ts';

describe('nextBox', () => {
  // A row of three, and one box below the middle and to the right of it.
  const box = (id: string, x: number, y: number): Box => ({ id, x, y, width: 10, height: 10 });
  const boxes = [box('a', 0, 0), box('b', 20, 0), box('c', 40, 0), box('d', 30, 20)];

  test('moves to the nearest box in the direction of the key', ({ expect }) => {
    expect(nextBox(boxes, 'a', 'right')).toBe('b');
    expect(nextBox(boxes, 'c', 'left')).toBe('b');
    expect(nextBox(boxes, 'b', 'down')).toBe('d');
    expect(nextBox(boxes, 'd', 'up')).toBe('b');
  });

  test('follows a row before it leaves it', ({ expect }) => {
    expect(nextBox(boxes, 'b', 'right')).toBe('c');
  });

  test('stays where no box lies that way, and has no answer for a box that is not drawn', ({ expect }) => {
    expect(nextBox(boxes, 'a', 'left')).toBeUndefined();
    expect(nextBox(boxes, 'a', 'up')).toBeUndefined();
    expect(nextBox(boxes, 'a', 'down')).toBeUndefined();
    expect(nextBox(boxes, 'missing', 'right')).toBeUndefined();
  });
});

describe('createSchemaModel', () => {
  test('makes a box per type, with the name and kind of each field but its id', ({ expect }) => {
    const { entities, edges } = createSchemaModel([Company]);
    expect(entities).toEqual([
      {
        id: 'com.example.type.company',
        kind: 'object',
        typename: 'com.example.type.company',
        label: 'Company',
        icon: 'ph--building-office--regular',
        hue: 'indigo',
        fields: [
          { name: 'name', kind: 'string', many: false },
          { name: 'website', kind: 'url', many: false },
          { name: 'employees', kind: 'number', many: false },
          { name: 'active', kind: 'boolean', many: false },
          { name: 'status', kind: 'enum', many: false },
          { name: 'address', kind: 'object', many: false },
          { name: 'aliases', kind: 'string', many: true },
        ],
      },
    ]);
    expect(edges).toEqual([]);
  });

  test('makes an edge per ref, labelled with its property and pointing at its target', ({ expect }) => {
    expect(edgesOf(Company, Contact, Note)).toEqual([
      ['Contact', 'company', 'Company', 'many-to-one'],
      ['Contact', 'clients', 'Company', 'many-to-many'],
      ['Contact', 'notes', 'Note', 'one-to-many'],
      ['Contact', 'history.author', 'Contact', 'many-to-many'],
    ]);
  });

  test('lists a ref as a field that names its target', ({ expect }) => {
    const { entities } = createSchemaModel([Contact, Company, Note]);
    expect(entities[0].fields).toEqual([
      { name: 'company', kind: 'ref', many: false, target: 'com.example.type.company' },
      { name: 'clients', kind: 'ref', many: true, target: 'com.example.type.company' },
      { name: 'notes', kind: 'ref', many: true, target: 'com.example.type.note' },
      { name: 'history', kind: 'object', many: true },
      { name: 'subject', kind: 'ref', many: false },
    ]);
  });

  test('reads lists and maps of refs, however they are wrapped', ({ expect }) => {
    const { entities } = createSchemaModel([Team, Company]);
    const target = 'com.example.type.company';
    expect(entities[0].fields).toEqual([
      { name: 'clients', kind: 'ref', many: true, target },
      { name: 'partners', kind: 'ref', many: true, target },
      { name: 'rivals', kind: 'ref', many: true, target },
      { name: 'former', kind: 'ref', many: false, target },
      { name: 'byRole', kind: 'ref', many: true, keyed: true, target },
      { name: 'byRegion', kind: 'ref', many: true, keyed: true, target },
      { name: 'members', kind: 'object', many: true },
      { name: 'lead', kind: 'object', many: false },
      { name: 'offices', kind: 'record', many: false },
      { name: 'labels', kind: 'record', many: false },
    ]);
    expect(edgesOf(Team, Company).map(([, label, , cardinality]) => [label, cardinality])).toEqual([
      ['clients', 'many-to-many'],
      ['partners', 'many-to-many'],
      ['rivals', 'many-to-many'],
      ['former', 'many-to-one'],
      ['byRole', 'many-to-many'],
      ['byRegion', 'many-to-many'],
      ['members.company', 'many-to-many'],
      ['lead.company', 'many-to-one'],
      ['offices.company', 'many-to-many'],
    ]);
  });

  test('finds the targets of a ref in a value, with the keys that lead to them', ({ expect }) => {
    const [first, second, third] = ['A', 'B', 'C'].map((name) => Ref.make(makeCompany(name)));
    const team = {
      clients: [first, second],
      byRole: { buyer: first, seller: second },
      byRegion: { north: [first, second], south: [third] },
      members: [{ role: 'buyer', company: first }, { role: 'none' }],
      lead: { company: third },
      offices: { company: { company: second } },
    };
    const read = Object.fromEntries(getTypeRefs(Team).map((ref) => [ref.path, readRefTargets(ref, team)]));
    expect(read).toEqual({
      'clients': [{ ref: first }, { ref: second }],
      'partners': [],
      'rivals': [],
      'former': [],
      'byRole': [
        { key: 'buyer', ref: first },
        { key: 'seller', ref: second },
      ],
      'byRegion': [
        { key: 'north', ref: first },
        { key: 'north', ref: second },
        { key: 'south', ref: third },
      ],
      'members.company': [{ ref: first }],
      'lead.company': [{ ref: third }],
      'offices.company': [{ key: 'company', ref: second }],
    });
  });

  test('reads an array once when the field takes an array or a map', ({ expect }) => {
    const [first, second] = ['A', 'B'].map((name) => Ref.make(makeCompany(name)));
    const [ref] = getTypeRefs(Mixed).filter(({ path }) => path === 'either');
    expect(readRefTargets(ref, { either: [first, second] })).toEqual([{ ref: first }, { ref: second }]);
    expect(readRefTargets(ref, { either: { main: first } })).toEqual([{ key: 'main', ref: first }]);
  });

  test('makes an edge to each member of a ref to a union of types, and none for a ref to any object', ({ expect }) => {
    expect(edgesOf(Company, Note, Mixed)).toEqual([
      ['Mixed', 'either', 'Company', 'many-to-many'],
      ['Mixed', 'subject', 'Company', 'many-to-one'],
      ['Mixed', 'subject', 'Note', 'many-to-one'],
    ]);
  });

  test('draws no box and no edge for a ref to a type that is not listed', ({ expect }) => {
    const { entities, edges } = createSchemaModel([Contact]);
    expect(entities.map(({ label, kind }) => [label, kind])).toEqual([['Contact', 'object']]);
    // A contact's ref to another contact is the one that stays.
    expect(edges.map(({ from, label, to }) => [from, label, to])).toEqual([
      ['com.example.type.contact', 'history.author', 'com.example.type.contact'],
    ]);
  });

  test('draws a relation without fields as an edge, and one with fields as a box joined to both ends', ({ expect }) => {
    const { entities } = createSchemaModel([Company, Contact, Note, Knows, Advises]);
    expect(entities.map(({ label, kind }) => [label, kind])).toEqual([
      ['Company', 'object'],
      ['Contact', 'object'],
      ['Note', 'object'],
      ['Advises', 'relation'],
    ]);
    const edges = edgesOf(Company, Contact, Note, Knows, Advises);
    expect(edges).toContainEqual(['Contact', 'Knows', 'Company', 'many-to-many']);
    expect(edges).toContainEqual(['Advises', 'source', 'Contact', 'many-to-one']);
    expect(edges).toContainEqual(['Advises', 'target', 'Company', 'many-to-one']);
  });

  test('keeps the newest version of a type', ({ expect }) => {
    const { entities } = createSchemaModel([NoteV10, Note]);
    expect(entities.map(({ fields }) => fields.map(({ name }) => name))).toEqual([['text', 'title']]);
  });
});

const edgesOf = (...types: Type.AnyEntity[]) => {
  const { entities, edges } = createSchemaModel(types);
  const labels = new Map(entities.map(({ id, label }) => [id, label]));
  return edges.map(({ from, label, to, cardinality }) => [labels.get(from), label, labels.get(to), cardinality]);
};

class Company extends Type.makeObject<Company>(DXN.make('com.example.type.company', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    website: Schema.optional(Format.URL),
    employees: Schema.optional(Schema.Number),
    active: Schema.Boolean,
    status: Schema.optional(Schema.Literals(['lead', 'customer'])),
    address: Schema.Struct({ city: Schema.String }),
    aliases: Schema.Array(Schema.String),
  }).pipe(Annotation.IconAnnotation.set({ icon: 'ph--building-office--regular', hue: 'indigo' })),
) {}

const makeCompany = (name: string) =>
  Obj.make(Company, { name, active: true, address: { city: 'Paris' }, aliases: [] });

class Team extends Type.makeObject<Team>(DXN.make('com.example.type.team', '0.1.0'))(
  Schema.Struct({
    clients: Schema.Array(Ref.Ref(Company)),
    partners: Schema.optional(Schema.mutable(Schema.Array(Ref.Ref(Company)))),
    rivals: Schema.Union([Schema.Undefined, Schema.Array(Ref.Ref(Company))]),
    former: Schema.UndefinedOr(Ref.Ref(Company)),
    byRole: Schema.optional(Schema.Record(Schema.String, Ref.Ref(Company))),
    byRegion: Schema.optional(Schema.Record(Schema.String, Schema.Array(Ref.Ref(Company)))),
    members: Schema.Array(Schema.Struct({ role: Schema.String, company: Schema.optional(Ref.Ref(Company)) })),
    lead: Schema.optional(Schema.Struct({ company: Ref.Ref(Company) })),
    offices: Schema.optional(Schema.Record(Schema.String, Schema.Struct({ company: Ref.Ref(Company) }))),
    labels: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  }),
) {}

describe('searchEntities', () => {
  const { entities } = createSchemaModel([Company, Note]);

  test('finds a box by its label, its typename or the name of a field, whatever the case', ({ expect }) => {
    expect(searchEntities(entities, 'COMP')).toEqual(['com.example.type.company']);
    expect(searchEntities(entities, 'type.note')).toEqual(['com.example.type.note']);
    expect(searchEntities(entities, 'website')).toEqual(['com.example.type.company']);
  });

  test('needs every word, and finds nothing for no text', ({ expect }) => {
    expect(searchEntities(entities, 'company website')).toEqual(['com.example.type.company']);
    expect(searchEntities(entities, 'company text')).toEqual([]);
    expect(searchEntities(entities, '  ')).toEqual([]);
  });
});

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.2.0'))(
  Schema.Struct({ text: Schema.String }),
) {}

class Mixed extends Type.makeObject<Mixed>(DXN.make('com.example.type.mixed', '0.1.0'))(
  Schema.Struct({
    either: Schema.optional(
      Schema.Union([Schema.Array(Ref.Ref(Company)), Schema.Record(Schema.String, Ref.Ref(Company))]),
    ),
    subject: Schema.optional(Ref.Ref(Schema.Union([Type.getSchema(Company), Type.getSchema(Note)]))),
    anything: Schema.optional(Ref.Ref(Obj.Unknown)),
  }),
) {}

class NoteV10 extends Type.makeObject<NoteV10>(DXN.make('com.example.type.note', '0.10.0'))(
  Schema.Struct({ text: Schema.String, title: Schema.String }),
) {}

class Contact extends Type.makeObject<Contact>(DXN.make('com.example.type.contact', '0.1.0'))(
  Schema.Struct({
    company: Schema.optional(Ref.Ref(Company)),
    clients: Schema.Array(Ref.Ref(Company)),
    notes: Schema.Array(Ref.Ref(Note)).pipe(Annotation.SetParent.set()),
    history: Schema.Array(
      Schema.Struct({ author: Schema.optional(Schema.suspend((): Ref.RefSchema<Contact> => Ref.Ref(Contact))) }),
    ),
    subject: Schema.optional(Ref.Ref(Obj.Unknown)),
  }),
) {}

class Knows extends Type.makeRelation<Knows>(DXN.make('com.example.relation.knows', '0.1.0'))({
  source: Contact,
  target: Company,
})(Schema.Struct({})) {}

class Advises extends Type.makeRelation<Advises>(DXN.make('com.example.relation.advises', '0.1.0'))({
  source: Contact,
  target: Company,
})(Schema.Struct({ since: Schema.String })) {}

describe('getNeighbors', () => {
  const entity = (id: string) => ({
    id,
    kind: 'object' as const,
    typename: id,
    label: id,
    hue: 'indigo' as const,
    fields: [],
  });
  const edge = (from: string, to: string, label: string) => ({
    id: `${from}.${label}`,
    from,
    to,
    label,
    cardinality: 'many-to-one' as const,
  });
  const model: SchemaModel = {
    entities: ['task', 'person', 'org', 'alone'].map(entity),
    edges: [
      edge('task', 'person', 'assignee'),
      edge('task', 'person', 'reviewer'),
      edge('person', 'org', 'employer'),
      edge('person', 'person', 'manager'),
      edge('task', 'missing', 'project'),
    ],
  };

  test('parts the types that refer to one from those it refers to, with the fields that join them', ({ expect }) => {
    const { incoming, outgoing } = getNeighbors(model, 'person');
    expect(incoming.map(({ entity, labels }) => [entity.id, labels])).toEqual([['task', ['assignee', 'reviewer']]]);
    expect(outgoing.map(({ entity, labels }) => [entity.id, labels])).toEqual([['org', ['employer']]]);
  });

  test('leaves out a type that is not drawn, and has none for a type without edges', ({ expect }) => {
    expect(getNeighbors(model, 'task').outgoing.map(({ entity }) => entity.id)).toEqual(['person']);
    expect(getNeighbors(model, 'alone')).toEqual({ incoming: [], outgoing: [] });
  });

  test('centers on the type with the most edges, and on the first where none has any', ({ expect }) => {
    expect(getCentralEntity(model)?.id).toBe('person');
    expect(getCentralEntity({ entities: model.entities, edges: [] })?.id).toBe('task');
    expect(getCentralEntity({ entities: [], edges: [] })).toBeUndefined();
  });
});
