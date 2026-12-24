//
// Copyright 2026 DXOS.org
//

import { type Transcript } from '@dxos/types';

/**
 * A line's text as markdown, with the names in it marked: one that means an object becomes an object link
 * (`[name](echo:…)`), which the editor's `objectLinks` extension draws as a chip, and any other is emphasized. A name
 * that overlaps one already marked is left as plain text.
 */
export const markupEntities = ({ text, entities }: Pick<Transcript.Line, 'text' | 'entities'>): string => {
  // Two annotators may mark the same place; the name that means an object wins, then the longer one.
  const spans = entities.toSorted(
    (left, right) =>
      left.start - right.start || Number(!!right.reference) - Number(!!left.reference) || right.end - left.end,
  );
  let result = '';
  let position = 0;
  for (const { start, end, quote, reference } of spans) {
    if (start < position) {
      continue;
    }
    result += text.slice(position, start) + (reference ? `[${quote}](${reference.uri})` : `*${quote}*`);
    position = end;
  }
  return result + text.slice(position);
};
