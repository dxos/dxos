//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import * as Trace from '@dxos/compute/Trace';
import { Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';

import * as ScriptRunner from './ScriptRunner.ts';

const KEY = DXN.make('com.example.operation.script');

/** A backend that answers with the code it was handed, so a test can see which one was picked. */
const echoRunner = (label: string): ScriptRunner.ScriptRunner => ({
  run: (request) =>
    Effect.succeed(`${label}:${Operation.isInlineScript(request.source) ? request.source.code : 'object'}`),
});

describe('ScriptRunner record form', () => {
  const script = Operation.makeScript({
    meta: { key: KEY, name: 'Inline Script' },
    source: Operation.inlineScript('print(1)', { dialect: Operation.ScriptDialects.Effect }),
  });

  test('an inline script round-trips through its registry record, dialect included', ({ expect }) => {
    const restored = ScriptRunner.deserialize(ScriptRunner.serialize(script));
    expect(restored && Operation.isScript(restored)).toBe(true);
    expect(restored?.source).toEqual(script.source);
    expect(restored?.meta.name).toBe('Inline Script');
  });

  test('a record of a compiled operation deserializes to no script', ({ expect }) => {
    const record = Operation.serialize(
      Operation.make({ input: Schema.Void, output: Schema.String, meta: { key: KEY, name: 'Compiled' } }),
    );
    expect(ScriptRunner.deserialize(record)).toBeUndefined();
  });
});

describe('ScriptRunner.resolveSource', () => {
  test('a snippet resolves to its own code and dialect', async ({ expect }) => {
    const resolved = await EffectEx.runPromise(
      ScriptRunner.resolveSource(Operation.inlineScript('print(1)', { dialect: Operation.ScriptDialects.Effect })),
    );
    expect(resolved).toEqual({ code: 'print(1)', dialect: 'effect' });
  });

  test('an object source resolves to the text of the script it points at', async ({ expect }) => {
    const resolved = await EffectEx.runPromise(
      ScriptRunner.resolveSource(Operation.scriptRef(Ref.make(Script.make({ source: 'const x = 1;' })))),
    );
    expect(resolved).toEqual({ code: 'const x = 1;', dialect: 'typescript' });
  });
});

describe('ScriptRunner.byDialect', () => {
  test('routes a request to the backend registered for its dialect', async ({ expect }) => {
    const runner = ScriptRunner.byDialect({ plain: echoRunner('plain'), effect: echoRunner('effect') });
    const result = await EffectEx.runPromise(
      // These backends answer from the request alone, so they are handed no process at all.
      runner.run({ source: Operation.inlineScript('print(1)', { dialect: Operation.ScriptDialects.Effect }) }),
    );
    expect(result).toBe('effect:print(1)');
  });

  test('fails a dialect no backend claims, naming the ones it serves', async ({ expect }) => {
    const runner = ScriptRunner.byDialect({ effect: echoRunner('effect') });
    const error = await EffectEx.runPromise(
      runner
        .run({ source: Operation.inlineScript('x', { dialect: Operation.ScriptDialects.Plain }) })
        .pipe(Effect.flip),
    );
    expect(Operation.ScriptError.is(error)).toBe(true);
    expect(error.context.dialect).toBe('plain');
    expect(error.message).toContain('effect');
  });
});

describe('ScriptRunner.request', () => {
  test('carries the operation source, its timeout and the input', ({ expect }) => {
    const operation = Operation.makeScript({
      meta: { key: KEY, name: 'Example' },
      source: Operation.inlineScript('print(input)', { dialect: Operation.ScriptDialects.Effect }),
      timeout: 5_000,
    });
    expect(ScriptRunner.request(operation, { a: 1 }, { spaceId: 'SPACE' })).toEqual({
      source: operation.source,
      input: { a: 1 },
      timeoutMs: 5_000,
      spaceId: 'SPACE',
    });
  });

  test('omits an absent input rather than sending undefined', ({ expect }) => {
    const operation = Operation.makeScript({
      meta: { key: KEY },
      source: Operation.inlineScript('print(1)', { dialect: Operation.ScriptDialects.Plain }),
    });
    expect(ScriptRunner.request(operation)).toEqual({ source: operation.source });
  });
});

describe('ScriptRunner.runCollecting', () => {
  /** Prints through the writer a run is given, as every backend does. */
  const printingRunner = (failure?: string): ScriptRunner.ScriptRunner => ({
    run: Effect.fnUntraced(function* (_request, runtime) {
      const writer = yield* ScriptRunner.printWriter(runtime);
      writer.write(Trace.ScriptPrint, { _tag: 'text', text: 'one' });
      writer.write(Trace.ScriptPrint, { _tag: 'text', text: 'two' });
      return failure === undefined ? 3 : yield* Effect.fail(new Operation.ScriptFailure({ message: failure }));
    }),
  });
  const request = { source: Operation.inlineScript('x', { dialect: Operation.ScriptDialects.Effect }) };

  test('answers with the value and what the script printed, in order', async ({ expect }) => {
    const { exit, prints } = await EffectEx.runPromise(ScriptRunner.runCollecting(printingRunner(), request));
    expect(exit).toEqual(Exit.succeed(3));
    expect(prints).toEqual([
      { _tag: 'text', text: 'one' },
      { _tag: 'text', text: 'two' },
    ]);
  });

  test('a failed script keeps what it printed before it failed', async ({ expect }) => {
    const { exit, prints } = await EffectEx.runPromise(ScriptRunner.runCollecting(printingRunner('boom'), request));
    expect(Exit.isFailure(exit)).toBe(true);
    expect(prints).toHaveLength(2);
  });
});
