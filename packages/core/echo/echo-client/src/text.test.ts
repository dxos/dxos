//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { describe, test } from 'vitest';

import type * as Doc from './automerge/Doc.ts';
import { fromCursor } from './text.ts';

type Root = { text: string };

/** An in-memory accessor over `{ text }`, enough for cursor arithmetic. */
const createAccessor = (text: string) => {
  let doc = A.from<Root>({ text });
  const handle: Doc.Handle<Root> = {
    doc: () => doc,
    change: (callback) => {
      doc = A.change(doc, callback);
    },
    changeAt: () => undefined,
    addListener: () => {},
    removeListener: () => {},
  };
  const accessor: Doc.Accessor<Root> = { path: ['text'], handle };
  const splice = (index: number, remove: number, insert = '') =>
    handle.change((root) => A.splice(root, ['text'], index, remove, insert));
  /** The end cursor a range ending at `end` (the end of the text) stores: its last character, moved before. */
  const endCursor = (end: number) => {
    const value = doc.text;
    const width = end >= 2 && value.charCodeAt(end - 1) >= 0xdc00 && value.charCodeAt(end - 1) <= 0xdfff ? 2 : 1;
    return A.getCursor(doc, ['text'], end - width, 'before');
  };
  const startCursor = (index: number) => A.getCursor(doc, ['text'], index);
  return { accessor, splice, startCursor, endCursor, read: () => doc.text };
};

describe('fromCursor end cursors', () => {
  test('keeps its end when text is appended', ({ expect }) => {
    const { accessor, splice, endCursor } = createAccessor('abc');
    const cursor = endCursor(3);
    expect(fromCursor(accessor, cursor)).toBe(3);
    splice(3, 0, 'X');
    expect(fromCursor(accessor, cursor)).toBe(3);
  });

  test('ends after the surviving character when its last character is deleted', ({ expect }) => {
    const { accessor, splice, endCursor } = createAccessor('abc');
    const cursor = endCursor(3);
    splice(2, 1);
    expect(fromCursor(accessor, cursor)).toBe(2);
  });

  test('deleting its last character and appending, in either order, ends after the surviving character', ({
    expect,
  }) => {
    const first = createAccessor('abc');
    const firstCursor = first.endCursor(3);
    first.splice(3, 0, 'X');
    first.splice(2, 1);
    expect(fromCursor(first.accessor, firstCursor)).toBe(2);

    const second = createAccessor('abc');
    const secondCursor = second.endCursor(3);
    second.splice(2, 1);
    second.splice(2, 0, 'X');
    expect(fromCursor(second.accessor, secondCursor)).toBe(2);
  });

  test('ends after a final emoji, not inside it', ({ expect }) => {
    const { accessor, splice, endCursor } = createAccessor('a😀');
    const cursor = endCursor(3);
    expect(fromCursor(accessor, cursor)).toBe(3);
    splice(1, 2);
    expect(fromCursor(accessor, cursor)).toBe(1);
  });

  test('a range over its only character collapses when it is deleted, before or after other text is typed', ({
    expect,
  }) => {
    const first = createAccessor('a');
    const [firstStart, firstEnd] = [first.startCursor(0), first.endCursor(1)];
    first.splice(0, 1);
    first.splice(0, 0, 'b');
    expect(fromCursor(first.accessor, firstStart)).toBe(fromCursor(first.accessor, firstEnd));

    const second = createAccessor('a');
    const [secondStart, secondEnd] = [second.startCursor(0), second.endCursor(1)];
    second.splice(1, 0, 'b');
    second.splice(0, 1);
    expect(second.read()).toBe('b');
    expect(fromCursor(second.accessor, secondStart)).toBe(fromCursor(second.accessor, secondEnd));
  });

  test('plain cursors resolve as before', ({ expect }) => {
    const { accessor } = createAccessor('abc');
    expect(fromCursor(accessor, 'end')).toBe(3);
    expect(fromCursor(accessor, '')).toBe(0);
  });
});
