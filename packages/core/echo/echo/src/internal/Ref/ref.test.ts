//
// Copyright 2025 DXOS.org
//

import * as Equal from 'effect/Equal';
import * as Hash from 'effect/Hash';
import * as Schema from 'effect/Schema';
import { describe, expect, test } from 'vitest';

import { DXN, EFK, EID, EntityId, SpaceId } from '@dxos/keys';

import * as Type from '../../Type.ts';
import { EchoObjectSchema, getObjectEchoUri } from '../Entity/index.ts';
import { toEffectSchema, toJsonSchema } from '../JsonSchema/index.ts';
import { createObject, objectFromJSON, objectToJSON } from '../Obj/index.ts';
import { RefArray } from './ref-array.ts';
import {
  Ref,
  StaticRefResolver,
  getReferenceAst,
  getReferenceTargetsAst,
  getSchemaReferenceTargets,
  setRefResolver,
} from './ref.ts';
import { getStrongDependencies } from './strong-deps.ts';

const Task = Schema.Struct({
  title: Schema.optional(Schema.String),
}).pipe(EchoObjectSchema(DXN.make('com.example.type.task', '0.1.0')));

type Task = Type.InstanceType<typeof Task>;

const Contact = Schema.Struct({
  name: Schema.String,
  email: Schema.optional(Schema.String),
  tasks: Schema.Array(Ref(Task)),
}).pipe(EchoObjectSchema(DXN.make('com.example.type.person', '0.1.0')));

type Contact = Type.InstanceType<typeof Contact>;

describe('Ref', () => {
  test('refs to one object are equal only within one resolver', ({ expect }) => {
    const { uri } = Ref.make(createObject(Task, { title: 'Shared' }));
    const [first, second] = [new StaticRefResolver(), new StaticRefResolver()];
    const make = (resolver: StaticRefResolver) => {
      const ref = Ref.fromURI(uri);
      setRefResolver(ref, resolver);
      return ref;
    };

    // One database mints a fresh ref per change; those must share a cache entry.
    expect(Equal.equals(make(first), make(first))).toBe(true);
    // Two clients in one page hold the same object; each must resolve through its own database.
    expect(Equal.equals(make(first), make(second))).toBe(false);
    expect(Hash.hash(make(first))).toBe(Hash.hash(make(second)));
  });

  test('Schema is', () => {
    Ref(Contact).pipe(Schema.is)(Ref.fromURI(EID.make({ entityId: EntityId.random() })));
  });

  test('ref ast', () => {
    const ref = Ref(Task);
    expect(ref.ast._tag).toEqual('Declaration');
    const refAst = getReferenceAst(ref.ast);
    expect(refAst).toEqual({ typename: Type.getTypename(Task), version: Type.getVersion(Task) });
  });

  describe('union', () => {
    const Note = Type.makeObject(DXN.make('com.example.type.note', '0.1.0'))(Schema.Struct({ text: Schema.String }));
    const Label = Type.makeObject(DXN.make('com.example.type.label', '0.2.0'))(Schema.Struct({ name: Schema.String }));
    const NoteOrLabel = Ref(Schema.Union([Type.getSchema(Note), Type.getSchema(Label)]));
    const targets = [
      { typename: 'com.example.type.note', version: '0.1.0' },
      { typename: 'com.example.type.label', version: '0.2.0' },
    ];

    test('names every member and reads as a reference to any object', ({ expect }) => {
      expect(getReferenceTargetsAst(NoteOrLabel.ast)).toEqual(targets);
      expect(getReferenceAst(NoteOrLabel.ast)?.typename).toBe('org.dxos.schema.anyObject');
    });

    test('decodes a ref to an instance of either member', ({ expect }) => {
      for (const target of [createObject(Note, { text: 'T' }), createObject(Label, { name: 'L' })]) {
        const decoded = Schema.decodeUnknownSync(NoteOrLabel)({ '/': Ref.make(target).uri });
        expect(decoded.uri).toBe(Ref.make(target).uri);
      }
    });

    test('survives a JSON schema round trip', ({ expect }) => {
      const json = toJsonSchema(Schema.Struct({ target: NoteOrLabel }));
      const property = json.properties?.target;
      expect(property && getSchemaReferenceTargets(property)?.map(String)).toEqual(
        targets.map(({ typename, version }) => DXN.make(typename, version)),
      );
      const rebuilt = toEffectSchema(json);
      const field = rebuilt.ast._tag === 'Objects' ? rebuilt.ast.propertySignatures[0].type : undefined;
      expect(field && getReferenceTargetsAst(field)).toEqual(targets);
    });

    test('rejects a member that is not an ECHO type', ({ expect }) => {
      expect(() => Ref(Schema.Union([Type.getSchema(Note), Schema.String]))).toThrow();
    });
  });

  // TODO(dmaretskyi): Figure out how to expose this in the API.
  test.skip('encode with inlined target', () => {
    const task = createObject(Task, { title: 'Fix bugs' });
    const contact = createObject(Contact, { name: 'John Doe', tasks: [Ref.make(task)] });

    const json = JSON.parse(JSON.stringify(contact));
    expect(json).toEqual({
      'id': contact.id,
      '@type': `dxn:${Type.getTypename(Contact)}:${Type.getVersion(Contact)}`,
      '@meta': {
        keys: [],
      },
      'name': 'John Doe',
      'tasks': [
        {
          '/': getObjectEchoUri(task)!.toString(),
          'target': JSON.parse(JSON.stringify(task)),
        },
      ],
    });
  });

  test('encode without inlining target', () => {
    const task = createObject(Task, { title: 'Fix bugs' });
    const contact = createObject(Contact, { name: 'John Doe', tasks: [Ref.make(task).noInline()] });

    const json = JSON.parse(JSON.stringify(contact));
    expect(json).toEqual({
      'id': contact.id,
      '@type': `dxn:${Type.getTypename(Contact)}:${Type.getVersion(Contact)}`,
      '@meta': {
        keys: [],
      },
      'name': 'John Doe',
      'tasks': [{ '/': getObjectEchoUri(task)!.toString() }],
    });
  });

  test('decode object', () => {
    const id = EntityId.random();
    const contactData = {
      id: EntityId.random(),
      name: 'John Doe',
      tasks: [{ '/': `echo:/${id}` }],
    };

    const contact = Schema.decodeUnknownSync(Type.getSchema(Contact))(contactData);
    expect(Ref.isRef(contact.tasks[0])).toEqual(true);
    expect(contact.tasks[0].uri.toString()).toEqual(`echo:/${id}`);
  });

  test('decode rejects a malformed echo URI', ({ expect }) => {
    const uri = `echo:///${EID.make({ spaceId: SpaceId.random(), entityId: EntityId.random() })}`;
    const decode = Schema.decodeUnknownSync(Schema.Struct({ task: Ref(Task) }));

    expect(() => decode({ task: { '/': uri } })).toThrow(`Invalid echo URI: ${uri}`);
  });

  describe('echo-fk address', () => {
    const spaceId = SpaceId.random();
    const address = EFK.make({ spaceId, mount: 'crm', id: 'tasks/12' });

    test('Ref.make of an object that carries an echo-fk address names it by the address', async ({ expect }) => {
      const row = await objectFromJSON(objectToJSON(createObject(Task, { title: 'Row' })), { uri: address });

      expect(Ref.make(row).uri).toBe(address);
      expect(Ref.make(createObject(Task, { title: 'Local' })).uri).toMatch(/^echo:\/\/\//);
    });

    test('a ref field refuses a second spelling of an echo-fk address', ({ expect }) => {
      const decode = Schema.decodeUnknownSync(Ref(Task));

      expect(decode({ '/': address }).uri).toBe(address);
      expect(() => decode({ '/': address.replace('%2F', '%2f') })).toThrow('Invalid echo-fk URI');
    });

    test('the space of an echo-fk address qualifies the dependencies of its object', async ({ expect }) => {
      const entityId = EntityId.random();
      const json = { ...objectToJSON(createObject(Task, { title: 'Row' })), '@type': EID.make({ entityId }) };
      const row = await objectFromJSON(json, { uri: address });

      expect(getStrongDependencies(row)).toEqual([EID.make({ spaceId, entityId })]);
    });

    test('a ref to a row has the entity id of its loaded target', async ({ expect }) => {
      const row = await objectFromJSON(objectToJSON(createObject(Task, { title: 'Row' })), { uri: address });
      const other = createObject(Task, { title: 'Other' });

      expect(Ref.hasEntityId(row.id)(Ref.make(row))).toBe(true);
      expect(Ref.hasEntityId(other.id)(Ref.make(row))).toBe(false);
      expect(Ref.hasEntityId(row.id)(Ref.fromURI(address))).toBe(false);

      const refs = [Ref.make(other), Ref.make(row)];
      RefArray.removeById(refs, row.id);
      expect(refs.map((ref) => ref.uri)).toEqual([Ref.make(other).uri]);
    });

    test('StaticRefResolver finds an added row by its address', async ({ expect }) => {
      const row = await objectFromJSON(objectToJSON(createObject(Task, { title: 'Row' })), { uri: address });
      const resolver = new StaticRefResolver().addObject(row);

      expect(resolver.resolveSync(Ref.make(row).uri, false)).toBe(row);
      expect(resolver.resolveSync(EID.make({ entityId: row.id }), false)).toBe(row);
      expect(resolver.resolveSync(EFK.make({ spaceId, mount: 'crm', id: 'tasks/13' }), false)).toBeUndefined();
    });
  });

  // A rejection message is what a remote caller gets back: `InvalidOperationInput` interpolates it
  // verbatim, and the caller cannot see its own payload in our logs.
  describe('rejection diagnostics', () => {
    const rejectionMessage = (value: unknown, options?: { readonly reportInput: true }): string => {
      try {
        Schema.decodeUnknownSync(Schema.toType(Schema.Struct({ tasks: Ref(Task) })))({ tasks: value } as any, options);
      } catch (err: any) {
        return err.message;
      }
      throw new Error('expected the decode to fail');
    };

    test('names the expected type and the field', ({ expect }) => {
      const message = rejectionMessage(42);

      expect(message).toContain('["tasks"]');

      // Without an `identifier` annotation Effect renders a declaration as `<Declaration>`, which
      // tells a caller only what shape its value is not.
      expect(message).not.toContain('<Declaration>');
      expect(message).toContain('Ref<');
      expect(message).toContain(Type.getTypename(Task));
    });

    test('reports the offending value under `reportInput`', ({ expect }) => {
      // The value distinguishes "you passed a number" from "you passed an unresolvable envelope" —
      // the two mistakes a remote caller actually makes. Operation input validation turns this on;
      // see `validateOperationInput` in `@dxos/compute`.
      expect(rejectionMessage(42, { reportInput: true })).toContain('42');
      expect(rejectionMessage({ '/': 'not-a-uri' }, { reportInput: true })).toContain('not-a-uri');
    });
  });
});
