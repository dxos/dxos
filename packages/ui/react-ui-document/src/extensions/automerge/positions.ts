//
// Copyright 2026 DXOS.org
//

import { type Node, Plot } from 'wordgard/doc';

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
