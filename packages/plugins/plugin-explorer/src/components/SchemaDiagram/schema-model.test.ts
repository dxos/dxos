//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Annotation, DXN, Format, Obj, Ref, Type } from '@dxos/echo';

import { createSchemaModel } from './schema-model.ts';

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

  test('ends a ref to a type that is not listed on a missing box', ({ expect }) => {
    const { entities } = createSchemaModel([Contact]);
    expect(entities.map(({ label, kind }) => [label, kind])).toEqual([
      ['Contact', 'object'],
      ['Company', 'missing'],
      ['Note', 'missing'],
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

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.2.0'))(
  Schema.Struct({ text: Schema.String }),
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
