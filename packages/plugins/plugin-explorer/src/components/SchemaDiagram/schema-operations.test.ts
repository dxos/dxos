//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { DXN, Obj, Ref, Type } from '@dxos/echo';

import { type OperationSignature, getSchemaTypenames, getTypeOperations } from './schema-operations.ts';

class Company extends Type.makeObject<Company>(DXN.make('com.example.type.company', '0.1.0'))(
  Schema.Struct({ name: Schema.String }),
) {}

class Contact extends Type.makeObject<Contact>(DXN.make('com.example.type.contact', '0.1.0'))(
  Schema.Struct({ name: Schema.String, employer: Schema.optional(Ref.Ref(Company)) }),
) {}

const COMPANY = 'com.example.type.company';
const CONTACT = 'com.example.type.contact';

const operation = (
  key: string,
  input: Schema.Top,
  output: Schema.Top,
  meta: Partial<OperationSignature['meta']> = {},
): OperationSignature => ({ meta: { key, ...meta }, input, output });

describe('getSchemaTypenames', () => {
  test('names a type that is held, in an array or under a property', ({ expect }) => {
    const schema = Schema.Struct({ companies: Schema.Array(Type.getSchema(Company)), count: Schema.Number });
    expect([...getSchemaTypenames(schema.ast)]).toEqual([COMPANY]);
  });

  test('names the type a ref points at, and not the types that type refers to', ({ expect }) => {
    const schema = Schema.Struct({ contact: Schema.optional(Ref.Ref(Contact)) });
    expect([...getSchemaTypenames(schema.ast)]).toEqual([CONTACT]);
  });

  test('does not name the types a held type refers to', ({ expect }) => {
    const schema = Schema.Struct({ contact: Type.getSchema(Contact) });
    expect([...getSchemaTypenames(schema.ast)]).toEqual([CONTACT]);
  });

  test('names nothing for a ref to any object, or for a schema with no type', ({ expect }) => {
    expect(getSchemaTypenames(Schema.Struct({ object: Ref.Ref(Obj.Unknown) }).ast).size).toBe(0);
    expect(getSchemaTypenames(Schema.Void.ast).size).toBe(0);
  });
});

describe('getTypeOperations', () => {
  const definitions = [
    operation('org.example.operation.createCompany', Schema.Struct({ name: Schema.String }), Type.getSchema(Company), {
      name: 'Create company',
      description: 'Makes a company.',
    }),
    operation('org.example.operation.rename', Schema.Struct({ company: Ref.Ref(Company) }), Schema.Void),
    operation('org.example.operation.ping', Schema.Void, Schema.String),
  ];

  test('lists the operations that take or give the type, and says which', ({ expect }) => {
    expect(getTypeOperations(COMPANY, definitions)).toEqual([
      {
        key: 'org.example.operation.createCompany',
        name: 'Create company',
        description: 'Makes a company.',
        input: false,
        output: true,
        inputs: [{ name: 'name', type: 'string', optional: false }],
        outputs: [],
        inputType: 'object',
        outputType: 'company',
      },
      {
        key: 'org.example.operation.rename',
        name: 'rename',
        input: true,
        output: false,
        inputs: [{ name: 'company', type: 'Ref<company>', optional: false }],
        outputs: [],
        inputType: 'object',
        outputType: 'void',
      },
    ]);
  });

  test('lists them by name, each with the plugin that contributes it', ({ expect }) => {
    const [rename, create] = [definitions[1], definitions[0]];
    const operations = getTypeOperations(COMPANY, [{ ...rename, plugin: 'Example' }, create]);
    expect(operations.map(({ name, plugin }) => [name, plugin])).toEqual([
      ['Create company', undefined],
      ['rename', 'Example'],
    ]);
  });

  test('lists none for a type no operation names, and each operation once', ({ expect }) => {
    expect(getTypeOperations(CONTACT, definitions)).toEqual([]);
    expect(getTypeOperations(COMPANY, [...definitions, ...definitions])).toHaveLength(2);
  });
});
