//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { DXN } from '@dxos/keys';

import * as Entity from './Entity.ts';
import * as Filter from './Filter.ts';
import * as JsonSchema from './JsonSchema.ts';
import * as Obj from './Obj.ts';
import * as Ref from './Ref.ts';
import * as Relation from './Relation.ts';
import * as Type from './Type.ts';

/** A kind ECHO knows nothing about: a stored JSON schema with a live Effect schema derived from it. */
interface Gadget {
  readonly name: string;
  readonly shapeSchema: JsonSchema.JsonSchema;
  /** Derived member: never stored. */
  readonly shape: Schema.Codec<any, any>;
}

const Gadget = Type.makeKind<Gadget>(DXN.make('org.example.type.gadget', '0.1.0'), {
  kind: 'gadget',
  members: {
    shape: { get: (gadget) => JsonSchema.toEffectSchema(gadget.shapeSchema) },
  },
})(Schema.Struct({ name: Schema.String, shapeSchema: JsonSchema.JsonSchema }));

const makeGadget = (name: string) =>
  Entity.make(Gadget, {
    [Entity.Meta]: { key: `org.example.gadget.${name}`, version: '0.1.0' },
    name,
    shapeSchema: JsonSchema.toJsonSchema(Schema.Struct({ size: Schema.Number })),
  });

describe('custom entity kinds', () => {
  test('an instance is an entity of the custom kind, and neither an object nor a relation', ({ expect }) => {
    const gadget = makeGadget('widget');
    expect(Entity.isEntity(gadget)).toBe(true);
    expect(gadget[Entity.KindId]).toBe('gadget');
    expect(Obj.isObject(gadget)).toBe(false);
    expect(Relation.isRelation(gadget)).toBe(false);
    expect(Type.isType(gadget)).toBe(false);
    expect(Type.isType(Gadget)).toBe(true);
  });

  test('a member is derived from stored data, cached, and absent from the stored form', ({ expect }) => {
    const gadget = makeGadget('widget');
    expect(Schema.is(gadget.shape)({ size: 1 })).toBe(true);
    expect(Schema.is(gadget.shape)({ size: 'big' })).toBe(false);
    expect(gadget.shape).toBe(gadget.shape);
    expect(Object.keys(gadget)).not.toContain('shape');
    expect(Entity.toJSON(gadget)).not.toHaveProperty('shape');
  });

  test('a member follows a change to its source', ({ expect }) => {
    const gadget = makeGadget('widget');
    const before = gadget.shape;
    Entity.update(gadget, (gadget) => {
      gadget.shapeSchema = JsonSchema.toJsonSchema(Schema.Struct({ size: Schema.String }));
    });
    expect(gadget.shape).not.toBe(before);
    expect(Schema.is(gadget.shape)({ size: 'big' })).toBe(true);
  });

  test('the meta-type filters and references like any other type', ({ expect }) => {
    const gadget = makeGadget('widget');
    expect(Filter.type(Gadget)).toBeDefined();
    const holder = Schema.Struct({ gadget: Ref.Ref(Gadget) });
    expect(holder).toBeDefined();
    expect(Ref.make(gadget).target).toBe(gadget);
    expect(Entity.getTypename(gadget)).toBe('org.example.type.gadget');
  });
});
