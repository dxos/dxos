//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { DXN } from '@dxos/keys';

import * as Operation from './Operation.ts';

const KEY = DXN.make('com.example.test.op');

describe('Operation visibility', () => {
  test('operations are hidden by default', ({ expect }) => {
    expect(
      Operation.isVisible(
        Operation.serialize(
          Operation.make({ input: Schema.Void, output: Schema.String, meta: { key: KEY, name: 'Test Op' } }),
        ),
      ),
    ).toBe(false);
  });

  test('visible combinator marks an operation visible', ({ expect }) => {
    expect(
      Operation.isVisible(
        Operation.serialize(
          Operation.make({ input: Schema.Void, output: Schema.String, meta: { key: KEY, name: 'Test Op' } }).pipe(
            Operation.visible,
          ),
        ),
      ),
    ).toBe(true);
  });

  test('annotate does not mutate the input definition', ({ expect }) => {
    const op = Operation.make({ input: Schema.Void, output: Schema.String, meta: { key: KEY, name: 'Test Op' } });
    const annotated = op.pipe(Operation.visible);
    expect(Operation.isVisible(Operation.serialize(annotated))).toBe(true);
    // The original definition is untouched — combinators return a fresh value.
    expect(Operation.isVisible(Operation.serialize(op))).toBe(false);
  });

  test('visible preserves the definition type so a handler still attaches', ({ expect }) => {
    // Type-preservation is a compile-time guarantee; this asserts the value path also works.
    const op = Operation.make({ input: Schema.Void, output: Schema.String, meta: { key: KEY, name: 'Test Op' } }).pipe(
      Operation.visible,
      (op) => Operation.withHandler(op, () => Effect.succeed('ok')),
    );
    expect(Operation.isOperationWithHandler(op)).toBe(true);
  });
});

describe('Operation consent preview', () => {
  const op = Operation.make({
    input: Schema.Struct({ to: Schema.String, body: Schema.String }),
    output: Schema.Void,
    meta: { key: KEY, name: 'Send' },
  });

  test('previews the named string field of the input', ({ expect }) => {
    const annotated = op.pipe(
      Operation.annotate(Operation.ConsentPreviewAnnotation, { field: 'body', label: 'Reply' }),
    );
    expect(Operation.getConsentPreview(annotated, { to: 'dana', body: 'Hi Dana' })).toEqual({
      label: 'Reply',
      text: 'Hi Dana',
    });
    expect(Operation.getConsentPreview(annotated, { to: 'dana', body: '  ' })).toBeUndefined();
  });

  test('previews nothing for an operation that names no field', ({ expect }) => {
    expect(Operation.getConsentPreview(op, { to: 'dana', body: 'Hi Dana' })).toBeUndefined();
  });
});

describe('Operation positional input', () => {
  test('binds arguments to the input struct fields in declaration order', ({ expect }) => {
    const input = Schema.Struct({ from: Schema.String, to: Schema.String, amount: Schema.optional(Schema.Number) });
    expect(Operation.positionalInput(input, ['USD', 'EUR'])).toEqual({ from: 'USD', to: 'EUR' });
    expect(Operation.positionalInput(input, ['USD', undefined, 2])).toEqual({ from: 'USD', amount: 2 });
  });

  test('answers nothing for an input that is not a struct', ({ expect }) => {
    expect(Operation.positionalInput(Schema.String, ['USD'])).toBeUndefined();
  });
});
