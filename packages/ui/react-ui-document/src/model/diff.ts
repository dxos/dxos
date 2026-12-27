//
// Copyright 2026 DXOS.org
//

import { type ChangeSet, Mark, type Node, Plot, Slice } from 'wordgard/doc';

const sameTag = (a: Node, b: Node): boolean =>
  a.tag.type === b.tag.type && a.tag.param === b.tag.param && Mark.sameSet(a.marks, b.marks);

const textOf = (node: Node): string | undefined => {
  const value = node.tag.param;
  return node.isText && typeof value === 'string' ? value : undefined;
};

/** The first position at which two node lists differ, or `null` when they are equal. */
const findDiffStart = (a: readonly Node[], b: readonly Node[], pos: number): number | null => {
  for (let index = 0; ; index++) {
    if (index === a.length || index === b.length) {
      return a.length === b.length ? null : pos;
    }

    const nodeA = a[index];
    const nodeB = b[index];
    if (nodeA === nodeB || nodeA.eq(nodeB)) {
      pos += nodeA.length;
      continue;
    }

    const textA = textOf(nodeA);
    const textB = textOf(nodeB);
    if (textA !== undefined && textB !== undefined && Mark.sameSet(nodeA.marks, nodeB.marks)) {
      let common = 0;
      while (common < textA.length && common < textB.length && textA[common] === textB[common]) {
        common++;
      }
      return pos + common;
    }

    if (nodeA instanceof Plot && nodeB instanceof Plot && sameTag(nodeA, nodeB)) {
      const inner = findDiffStart(nodeA.content, nodeB.content, pos + 1);
      if (inner !== null) {
        return inner;
      }
    }

    return pos;
  }
};

/** The last positions (in each list) at which two node lists differ, or `null` when they are equal. */
const findDiffEnd = (
  a: readonly Node[],
  b: readonly Node[],
  posA: number,
  posB: number,
): { a: number; b: number } | null => {
  for (let indexA = a.length, indexB = b.length; ;) {
    if (indexA === 0 || indexB === 0) {
      return indexA === indexB ? null : { a: posA, b: posB };
    }

    const nodeA = a[--indexA];
    const nodeB = b[--indexB];
    if (nodeA === nodeB || nodeA.eq(nodeB)) {
      posA -= nodeA.length;
      posB -= nodeB.length;
      continue;
    }

    const textA = textOf(nodeA);
    const textB = textOf(nodeB);
    if (textA !== undefined && textB !== undefined && Mark.sameSet(nodeA.marks, nodeB.marks)) {
      let common = 0;
      while (
        common < textA.length &&
        common < textB.length &&
        textA[textA.length - common - 1] === textB[textB.length - common - 1]
      ) {
        common++;
      }
      return { a: posA - common, b: posB - common };
    }

    if (nodeA instanceof Plot && nodeB instanceof Plot && sameTag(nodeA, nodeB)) {
      const inner = findDiffEnd(nodeA.content, nodeB.content, posA - 1, posB - 1);
      if (inner !== null) {
        return inner;
      }
    }

    return { a: posA, b: posB };
  }
};

/**
 * The smallest single replacement that turns `oldDoc` into `newDoc`, or `null` when they are equal.
 * Keeping the replaced range small lets the editor map the local selection across remote edits.
 */
export const diffDocs = (oldDoc: Plot.Doc, newDoc: Plot.Doc): ChangeSet.Change | null => {
  const start = findDiffStart(oldDoc.content, newDoc.content, 0);
  if (start === null) {
    return null;
  }

  const end = findDiffEnd(oldDoc.content, newDoc.content, oldDoc.length, newDoc.length) ?? {
    a: oldDoc.length,
    b: newDoc.length,
  };

  // Repeated content (e.g., "aa" → "aaa") lets the prefix and suffix overlap; widen the end so both ranges are valid.
  const overlap = start - Math.min(end.a, end.b);
  const endA = overlap > 0 ? end.a + overlap : end.a;
  const endB = overlap > 0 ? end.b + overlap : end.b;

  return { from: start, to: endA, insert: Slice.get(newDoc, start, endB) };
};
