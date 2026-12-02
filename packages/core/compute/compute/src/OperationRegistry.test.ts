//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import { NoHandlerError } from './errors.ts';
import * as Operation from './Operation.ts';
import * as OperationHandlerSet from './OperationHandlerSet.ts';
import * as OperationRegistry from './OperationRegistry.ts';

const Shout = Operation.withHandler(
  Operation.make({
    meta: { key: DXN.make('com.example.operation.shout') },
    input: Schema.Struct({ text: Schema.String }),
    output: Schema.String,
  }),
  ({ text }) => Effect.succeed(text.toUpperCase()),
);

/** What a caller such as a script holds: a definition that names the operation by key, with no schema of its own. */
const standIn = (key: DXN.DXN) => Operation.make({ meta: { key }, input: Schema.Any, output: Schema.Any });

const registry: OperationRegistry.OperationRegistry = {
  resolve: (key) => OperationHandlerSet.getHandlerByKey(OperationHandlerSet.make(Shout), key).pipe(Effect.option),
};

/** An invoker that records the definition it was handed and runs that definition's handler. */
const recordingInvoker = (received: Operation.Definition.Any[]): Operation.OperationService =>
  ({
    invoke: (op: Operation.Definition.Any, input: unknown) => {
      received.push(op);
      return Operation.isOperationWithHandler(op) ? op.handler(input) : Effect.die(new Error('no handler'));
    },
  }) as unknown as Operation.OperationService;

describe('OperationRegistry.host', () => {
  test('runs the definition the key names, not the one the caller held', async ({ expect }) => {
    const received: Operation.Definition.Any[] = [];
    const operations = OperationRegistry.forward(OperationRegistry.host(registry, recordingInvoker(received)));
    const output = await EffectEx.runPromise(
      Operation.invoke(standIn(Shout.meta.key), { text: 'hi' }).pipe(
        Effect.provideService(Operation.Service, operations),
      ),
    );
    expect(output).toBe('HI');
    expect(received[0].input).toBe(Shout.input);
  });

  test('fails a key no operation has', async ({ expect }) => {
    const operations = OperationRegistry.forward(OperationRegistry.host(registry, recordingInvoker([])));
    const error = await EffectEx.runPromise(
      Operation.invoke(standIn(DXN.make('com.example.operation.missing')), {}).pipe(
        Effect.provideService(Operation.Service, operations),
        Effect.flip,
      ),
    );
    expect(error).toBeInstanceOf(NoHandlerError);
  });
});
