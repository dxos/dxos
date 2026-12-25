//
// Copyright 2026 DXOS.org
//

import { toCursor } from '@dxos/echo-client';
import { type Doc } from '@dxos/echo-doc';

import { readDoc } from '../update.ts';
import { type MarkdownView, type OffsetRun, toMarkdown } from './serialize.ts';

export type OffsetRange = { from: number; to: number };

/** The index of the first run that ends after `position`, or `runs.length`; runs are sorted by `view`. */
const firstEndingAfter = (runs: readonly OffsetRun[], position: number): number => {
  let low = 0;
  let high = runs.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (runs[mid].view + runs[mid].viewLength > position) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  return low;
};

/** Whether a run is a leaf drawn as more than its one stored marker. */
const isAtom = (run: OffsetRun): boolean => run.viewLength !== run.storedLength;

/**
 * Maps a range of a document's markdown view to its Automerge string. An endpoint inside markdown syntax moves to the
 * nearest document text, `from` forward and `to` backward; a range that touches any of an object link, embed or image
 * covers its whole marker. A range holding only syntax collapses to an empty range.
 */
export const viewToStored = ({ runs }: MarkdownView, { from, to }: OffsetRange): OffsetRange => {
  const end = runs.at(-1);
  const storedEnd = end ? end.stored + end.storedLength : 0;

  const start = (() => {
    const run = runs[firstEndingAfter(runs, from)];
    if (!run) {
      return storedEnd;
    }
    return from <= run.view || isAtom(run) ? run.stored : run.stored + (from - run.view);
  })();

  const finish = (() => {
    // The last run that starts before `to`.
    const index = firstEndingAfter(runs, to - 1);
    const run = index < runs.length && runs[index].view < to ? runs[index] : runs[index - 1];
    if (!run) {
      return runs[0]?.stored ?? 0;
    }
    return to >= run.view + run.viewLength || isAtom(run)
      ? run.stored + run.storedLength
      : run.stored + (to - run.view);
  })();

  return start <= finish ? { from: start, to: finish } : { from: start, to: start };
};

/**
 * The `from:to` Automerge cursor range for a range of a rich text's markdown view, as a comment made by an agent that
 * read the markdown names it. Undefined when the range is not inside the view.
 */
export const viewRangeToCursorRange = (accessor: Doc.Accessor, { from, to }: OffsetRange): string | undefined => {
  const view = toMarkdown(readDoc(accessor));
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to || to > view.markdown.length) {
    return undefined;
  }
  const stored = viewToStored(view, { from, to });
  return `${toCursor(accessor, stored.from)}:${toCursor(accessor, stored.to)}`;
};
