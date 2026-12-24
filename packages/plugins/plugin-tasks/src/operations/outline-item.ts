//
// Copyright 2026 DXOS.org
//

import { getRangeFromCursor } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import { type Text } from '@dxos/schema';

/**
 * Where an item is now, from its first character to the end of the line of its last, or undefined when it is gone.
 * `anchor` holds cursors on those two characters.
 */
export const resolveItem = (text: Text.Text, anchor: string): { from: number; to: number } | undefined => {
  try {
    const range = getRangeFromCursor(Doc.createAccessor(text, ['content']), anchor);
    // The cursors of deleted characters meet at the next character left.
    if (!range || range.start >= range.end) {
      return undefined;
    }
    const lineEnd = text.content.indexOf('\n', range.end);
    return { from: range.start, to: lineEnd === -1 ? text.content.length : lineEnd };
  } catch {
    // Automerge throws on a cursor it did not make, and this one passes through a model.
    return undefined;
  }
};
