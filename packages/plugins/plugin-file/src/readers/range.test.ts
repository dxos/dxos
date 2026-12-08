//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { MAX_TEXT_CHARS, continuation, sliceText } from './range.ts';

const OPERATION = 'org.dxos.operation.file.read';

describe('sliceText', () => {
  test('serves a short text whole, with no notice', ({ expect }) => {
    const { text, range } = sliceText('hello');
    expect(text).toBe('hello');
    expect(range).toEqual({ offset: 0, length: 5, total: 5 });
    expect(continuation(range, { operation: OPERATION })).toBeUndefined();
  });

  test('caps a read at the limit and names the call that reads on', ({ expect }) => {
    const value = 'x'.repeat(MAX_TEXT_CHARS + 250);
    const { text, range } = sliceText(value);
    expect(text.length).toBe(MAX_TEXT_CHARS);
    expect(range).toEqual({ offset: 0, length: MAX_TEXT_CHARS, total: MAX_TEXT_CHARS + 250 });
    expect(continuation(range, { operation: OPERATION })).toBe(
      `[characters 0-${MAX_TEXT_CHARS} of ${MAX_TEXT_CHARS + 250}; 250 more. ` +
        `Read on with \`${OPERATION}\` and { file, offset: ${MAX_TEXT_CHARS} }]`,
    );
    expect(sliceText(value, { length: MAX_TEXT_CHARS * 2 }).range.length).toBe(MAX_TEXT_CHARS);
  });

  test('reading on by the echoed range rebuilds the text', ({ expect }) => {
    const value = JSON.stringify(Array.from({ length: 500 }, (_, index) => ({ index, note: 'π€😀' })));
    let rebuilt = '';
    let offset = 0;
    for (;;) {
      const { text, range } = sliceText(value, { offset, length: 97 });
      expect(range.offset).toBe(offset);
      expect(text.length).toBe(range.length);
      rebuilt += text;
      offset = range.offset + range.length;
      if (offset === range.total) {
        break;
      }
    }
    expect(rebuilt).toBe(value);
    expect(JSON.parse(rebuilt)).toHaveLength(500);
  });

  test('never ends a part between the halves of a surrogate pair', ({ expect }) => {
    const { text, range } = sliceText('ab😀cd', { length: 3 });
    expect(text).toBe('ab');
    expect(range).toEqual({ offset: 0, length: 2, total: 6 });
    expect(sliceText('ab😀cd', { offset: 2, length: 3 }).text).toBe('😀c');
  });

  test('clamps a range outside the text', ({ expect }) => {
    expect(sliceText('hello', { offset: 99 })).toEqual({ text: '', range: { offset: 5, length: 0, total: 5 } });
    expect(sliceText('hello', { offset: -3, length: 2.9 })).toEqual({
      text: 'he',
      range: { offset: 0, length: 2, total: 5 },
    });
    expect(sliceText('hello', { offset: Number.NaN, length: Number.POSITIVE_INFINITY }).text).toBe('hello');
  });
});

describe('continuation', () => {
  test('marks the last part as the end and keeps the entry in the next call', ({ expect }) => {
    expect(continuation({ offset: 3, length: 2, total: 5 }, { operation: OPERATION })).toBe(
      '[characters 3-5 of 5; this is the end of the text]',
    );
    expect(continuation({ offset: 0, length: 2, total: 5 }, { operation: OPERATION, entry: 'a/b.json' })).toBe(
      `[characters 0-2 of 5; 3 more. Read on with \`${OPERATION}\` and { file, entry: "a/b.json", offset: 2 }]`,
    );
  });
});
