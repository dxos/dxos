//
// Copyright 2026 DXOS.org
//

import { type Node, Plot } from 'wordgard/doc';

import { fromCursor as cursorToIndex, getTextInRange, toCursor as indexToCursor } from '@dxos/echo-client';
import { type Doc } from '@dxos/echo-doc';
import { getDeep } from '@dxos/util';

/**
 * Positions in the editor count a plot's open and close tokens; indices in the Automerge text count one
 * block marker per plot or non-text leaf (see `docToSpans`) and one per character.
 */
const sizeOf = (node: Node): number =>
  node instanceof Plot ? 1 + node.content.reduce((size, child) => size + sizeOf(child), 0) : node.length;

const toIndex = (nodes: readonly Node[], target: number, pos: number, index: number): number => {
  for (const node of nodes) {
    if (target <= pos) {
      return index;
    }
    if (target < pos + node.length) {
      return node instanceof Plot ? toIndex(node.content, target, pos + 1, index + 1) : index + (target - pos);
    }
    pos += node.length;
    index += sizeOf(node);
  }
  return index;
};

const toPos = (nodes: readonly Node[], target: number, pos: number, index: number): number => {
  for (const node of nodes) {
    const size = sizeOf(node);
    if (node instanceof Plot) {
      if (target <= index) {
        return pos;
      }
      // The index after a plot's last character is its end, not the gap before the next block.
      if (target <= index + size) {
        return toPos(node.content, target, pos + 1, index + 1);
      }
    } else if (target <= index + size) {
      // A caret at the end of a text belongs to it, not to the start of the next block.
      return pos + (node.isText ? target - index : target > index ? node.length : 0);
    }
    pos += node.length;
    index += size;
  }
  return pos;
};

/** The index in the Automerge text of an editor position. */
export const positionToIndex = (doc: Plot.Doc, pos: number): number => toIndex(doc.content, pos, 0, 0);

/** The editor position of an index in the Automerge text. */
export const indexToPosition = (doc: Plot.Doc, index: number): number =>
  Math.min(toPos(doc.content, index, 0, 0), doc.length);

/**
 * The Automerge cursor of an editor position. A cursor names the character after the position, so it moves with that
 * character as peers edit; the end of the text has none and is `end`.
 */
export const toCursor = (accessor: Doc.Accessor, doc: Plot.Doc, pos: number): string =>
  indexToCursor(accessor, positionToIndex(doc, pos));

/** The editor position of an Automerge cursor; undefined when it names a character this peer has not received yet. */
export const fromCursor = (accessor: Doc.Accessor, doc: Plot.Doc, cursor: string): number | undefined => {
  if (typeof getDeep(accessor.handle.doc(), accessor.path) !== 'string') {
    return undefined;
  }
  try {
    return indexToPosition(doc, cursorToIndex(accessor, cursor));
  } catch {
    return undefined;
  }
};

/** A `from:to` cursor range of editor positions, the anchor comments store. */
export const toCursorRange = (accessor: Doc.Accessor, doc: Plot.Doc, from: number, to: number): string =>
  `${toCursor(accessor, doc, from)}:${toCursor(accessor, doc, to)}`;

/** The editor positions of a `from:to` cursor range; undefined when either end cannot be resolved. */
export const fromCursorRange = (
  accessor: Doc.Accessor,
  doc: Plot.Doc,
  range: string,
): { from: number; to: number } | undefined => {
  const [start, end, ...rest] = range.split(':');
  if (start === undefined || end === undefined || rest.length > 0) {
    return undefined;
  }
  const from = fromCursor(accessor, doc, start);
  const to = fromCursor(accessor, doc, end);
  return from !== undefined && to !== undefined && from <= to ? { from, to } : undefined;
};

/**
 * The text a `from:to` cursor range covers, as a comment's thread is named: a rich text holds one U+FFFC marker per
 * block, which reads as a space. Undefined when the range cannot be resolved (a cursor from another document).
 */
export const getRangeText = (accessor: Doc.Accessor, range: string): string | undefined => {
  const [start, end, ...rest] = range.split(':');
  if (start === undefined || end === undefined || rest.length > 0) {
    return undefined;
  }
  try {
    return getTextInRange(accessor, start, end)?.replaceAll('\uFFFC', ' ');
  } catch {
    return undefined;
  }
};
