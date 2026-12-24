//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import { getRangeFromCursor } from '@dxos/echo-client';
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
  const range = Option.getOrUndefined(readRange(Doc.createAccessor(text, ['content']), anchor));
  // The cursors of deleted characters meet at the next character left.
  if (!range || range.start >= range.end || text.content.slice(range.start, range.end).includes('\n')) {
    return undefined;
  }
  const lineEnd = text.content.indexOf('\n', range.end);
  return { from: range.start, to: lineEnd === -1 ? text.content.length : lineEnd };
};
