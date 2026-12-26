//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { getRangeFromCursor, toCursorRange } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import { type Text } from '@dxos/schema';

const readRange = Option.liftThrowable(getRangeFromCursor);

/**
 * Where an item is now, from its first character to the end of the line of its last, or undefined when it is gone or
 * was split into several.
 * `anchor` holds cursors on those two characters.
 */
export const resolveItem = (text: Text.Text, anchor: string): { from: number; to: number } | undefined => {
  // Automerge throws on a cursor it did not make, and this one passes through a model.
  const accessor = Doc.createAccessor(text, ['content']);
  const range = Option.getOrUndefined(readRange(accessor, anchor));
  // The cursors of deleted characters meet at the next character left, which only a one-character item's own share.
  if (!range || range.start > range.end || range.start >= text.content.length) {
    return undefined;
  }
  if (range.start === range.end && toCursorRange(accessor, range.start, range.end) !== anchor) {
    return undefined;
  }
  if (text.content.slice(range.start, range.end).includes('\n')) {
    return undefined;
  }
  const lineEnd = text.content.indexOf('\n', range.end);
  return { from: range.start, to: lineEnd === -1 ? text.content.length : lineEnd };
};
