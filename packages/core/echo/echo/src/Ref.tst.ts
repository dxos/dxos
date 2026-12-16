//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, expect, it } from 'tstyche';

import { DXN } from '@dxos/keys';

import type * as Database from './Database.ts';
import type * as EchoError from './Error.ts';
import * as Obj from './Obj.ts';
import * as Ref from './Ref.ts';
import * as Type from './Type.ts';

class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))({ text: Schema.String }) {}

class Label extends Type.makeObject<Label>(DXN.make('com.example.type.label', '0.1.0'))({ name: Schema.String }) {}

const NoteOrLabel = Ref.Ref(Schema.Union([Type.getSchema(Note), Type.getSchema(Label)]));

describe('Ref.Ref over a union', () => {
  it('decodes to a ref to an instance of either member', () => {
    type Target = Schema.Schema.Type<typeof NoteOrLabel> extends Ref.Ref<infer T> ? T : never;
    expect<Note>().type.toBeAssignableTo<Target>();
    expect<Label>().type.toBeAssignableTo<Target>();
  });

  it('accepts a ref to either member as the field value', () => {
    expect(Ref.make(Obj.make(Note, { text: 'a' }))).type.toBeAssignableTo<Schema.Schema.Type<typeof NoteOrLabel>>();
  });

  it('is a ref schema like a single-type ref', () => {
    expect(NoteOrLabel).type.toBeAssignableTo<Ref.RefSchema<Note | Label>>();
  });

  it('rejects a member that is not an object type', () => {
    expect(Ref.Ref).type.not.toBeCallableWith(Schema.Union([Type.getSchema(Note), Schema.String]));
  });
});

describe('yield* ref', () => {
  it('loads the target with Database.Service in R', () => {
    const ref = Ref.make(Obj.make(Note, { text: 'a' }));
    const program = Effect.gen(function* () {
      return yield* ref;
    });
    expect(program).type.toBe<Effect.Effect<Note, EchoError.EntityNotFoundError, Database.Service>>();
  });
});
