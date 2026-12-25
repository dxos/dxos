//
// Copyright 2026 DXOS.org
//

import { type ResultNode, infoOf, isTroubled, trendOf, valueOf } from '#model';

/** Up to this many tests and flows, a tree fits on a screen or two. */
const SMALL = 60;

const testIds = (nodes: readonly ResultNode[]): string[] =>
  nodes.flatMap(({ row, children }) => (row ? [row.testId] : testIds(children)));

/** A test counts once, however many flows it serves. */
export const countTests = (nodes: readonly ResultNode[]): number => new Set(testIds(nodes)).size;

/** Tests and the groups without any, which are flows that nothing runs. */
const countLeaves = (nodes: readonly ResultNode[]): number =>
  nodes.reduce(
    (total, { type, children }) => total + (type === 'group' && children.length > 0 ? countLeaves(children) : 1),
    0,
  );

/** Whether all of a tree can be open at once and still be read. */
export const isSmall = (nodes: readonly ResultNode[]): boolean => countLeaves(nodes) <= SMALL;

const isWorse = ({ cells }: ResultNode): boolean => {
  const score = infoOf('score', {});
  return (
    trendOf(
      cells.map((cell) => valueOf(cell, 'score')),
      score,
    ).direction === 'worse'
  );
};

/**
 * What is open before the reader touches it. In a small tree every group is, and a test whose stages have something to
 * show; in a large one only what leads to a test that fails now or a score that is getting worse, so that the rest reads
 * as one quiet row per group.
 */
export const defaultExpanded = (tree: readonly ResultNode[], runIndex: number): Set<string> => {
  const open = new Set<string>();
  const small = isSmall(tree);
  const isWrong = (node: ResultNode) =>
    small ? isTroubled(node) : node.type === 'test' && node.cells[runIndex]?.status === 'failed';
  /** Opens what it must and says whether there is something to see at or under the node. */
  const visit = (node: ResultNode): boolean => {
    const below = node.children.map(visit).some(Boolean);
    if (below || (small && node.type === 'group' && node.children.length > 0)) {
      open.add(node.id);
    }
    return below || (node.type !== 'group' && (isWrong(node) || isWorse(node)));
  };
  tree.forEach(visit);
  return open;
};

/** Every node that has children. */
export const expandableIds = (nodes: readonly ResultNode[]): string[] =>
  nodes.flatMap(({ id, children }) => (children.length > 0 ? [id, ...expandableIds(children)] : []));

/** The nodes above a selected test or stage, so a selection made elsewhere is in sight. */
export const ancestorsOf = (nodes: readonly ResultNode[], id: string): string[] | undefined => {
  for (const node of nodes) {
    if (node.id === id) {
      return [];
    }
    const below = ancestorsOf(node.children, id);
    if (below) {
      return [node.id, ...below];
    }
  }
  return undefined;
};
