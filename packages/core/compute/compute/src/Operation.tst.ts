//
// Copyright 2026 DXOS.org
//

// This file needs invalid usage, so the diagnostic reporting it is the assertion.
/** @effect-diagnostics unnecessaryEffectGen:skip-file */

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, expect, it } from 'tstyche';

import { Obj, Ref } from '@dxos/echo';
import { DXN } from '@dxos/keys';
import { Text } from '@dxos/schema';

import { type NoHandlerError } from './errors.ts';
import * as Operation from './Operation.ts';
import * as Routine from './types/Routine.ts';
import * as Script from './types/Script.ts';
import * as Trigger from './types/Trigger.ts';

class DeclaredService extends Context.Service<DeclaredService, { declared: () => void }>()('@test/DeclaredService') {}
class UndeclaredService extends Context.Service<UndeclaredService, { undeclared: () => void }>()(
  '@test/UndeclaredService',
) {}

const op = Operation.make({
  input: Schema.Void,
  output: Schema.Void,
  meta: { key: DXN.make('com.example.operation.test.typeError') },
  services: [DeclaredService],
});

const sideEffect = Operation.make({
  input: Schema.Void,
  output: Schema.Void,
  meta: { key: DXN.make('com.example.operation.test.sideEffect') },
});

describe('Operation.withHandler service requirements', () => {
  it('accepts a service the operation declares', () => {
    expect(
      Operation.withHandler(op, (_input) =>
        Effect.gen(function* () {
          yield* DeclaredService;
        }),
      ),
    ).type.not.toRaiseError();
  });

  it('rejects a service the operation does not declare', () => {
    expect(
      Operation.withHandler(op, (_input) =>
        Effect.gen(function* () {
          yield* UndeclaredService;
        }),
      ),
    ).type.toRaiseError(
      'This Effect requires a service that is missing from the expected Effect context: `UndeclaredService`.',
      "Type 'UndeclaredService' is not assignable to type 'DeclaredService | Service'",
    );
  });

  it('accepts Operation.Service without declaring it', () => {
    expect(
      Operation.withHandler(op, (_input) =>
        Effect.gen(function* () {
          yield* Operation.schedule(sideEffect);
        }),
      ),
    ).type.not.toRaiseError();
  });
});

const Greet = Operation.make({
  input: Schema.Struct({ name: Schema.String }),
  output: Schema.String,
  meta: { key: DXN.make('com.example.operation.test.greet') },
});

describe('Operation.Operation', () => {
  it('is any definition, registry record or Script', () => {
    expect(Greet).type.toBeAssignableTo<Operation.Operation>();
    expect<Operation.PersistentOperation>().type.toBeAssignableTo<Operation.Operation>();
    expect<Script.Script>().type.toBeAssignableTo<Operation.Operation>();
    expect<string>().type.not.toBeAssignableTo<Operation.Operation>();
  });

  it('stores only a registry record or a Script', () => {
    expect<Schema.Schema.Type<typeof Operation.Operation>>().type.toBe<Operation.PersistentOperation | Script.Script>();
  });

  it('is what a trigger and an operation-action routine reference', () => {
    expect<NonNullable<Trigger.Trigger['runnable']>>().type.toBe<
      Ref.Ref<Operation.PersistentOperation | Script.Script>
    >();
    expect<NonNullable<ReturnType<typeof Routine.runnableRef>>>().type.toBe<
      Ref.Ref<Operation.PersistentOperation | Script.Script>
    >();
  });
});

describe('Operation.invoke', () => {
  it('keeps a definition typed', () => {
    expect(Operation.invoke(Greet, { name: 'a' })).type.toBe<
      Effect.Effect<string, NoHandlerError, Operation.Service>
    >();
  });

  it('checks a definition input', () => {
    expect(Operation.invoke).type.not.toBeCallableWith(Greet, { name: 1 });
  });

  it('takes a stored operation, untyped', () => {
    expect(Operation.invoke(Obj.make(Script.Script, { source: Ref.make(Text.make()) }))).type.toBe<
      Effect.Effect<unknown, NoHandlerError, Operation.Service>
    >();
    expect(Operation.invoke(Operation.serialize(Greet), { name: 'a' })).type.toBe<
      Effect.Effect<unknown, NoHandlerError, Operation.Service>
    >();
  });
});

describe('Operation.toDefinition', () => {
  it('resolves any operation to a definition', () => {
    expect(Operation.toDefinition).type.toBeCallableWith(Greet);
    expect(Operation.toDefinition(Operation.serialize(Greet))).type.toBe<Operation.Definition.Any>();
  });
});
