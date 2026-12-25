//
// Copyright 2026 DXOS.org
//

import { type ResultNode, infoOf, isTroubled, trendOf, valueOf } from '#model';

/** Up to this many tests, the past failures of a tree fit on a screen or two. */
const SMALL = 60;

const countTests = (nodes: readonly ResultNode[]): number =>
  nodes.reduce((total, { type, children }) => total + (type === 'group' ? countTests(children) : 1), 0);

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
 * What is open before the reader touches it: whatever leads to a test that went wrong or a score that is getting worse.
 * The rest is closed and reads as one quiet row. In a large tree only what fails now counts as wrong.
 */
export const defaultExpanded = (tree: readonly ResultNode[], runIndex: number): Set<string> => {
  const open = new Set<string>();
  const small = countTests(tree) <= SMALL;
  const isWrong = (node: ResultNode) =>
    small ? isTroubled(node) : node.type === 'test' && node.cells[runIndex]?.status === 'failed';
  /** Opens what it must and says whether there is something to see at or under the node. */
  const visit = (node: ResultNode): boolean => {
    const below = node.children.map(visit).some(Boolean);
    if (below) {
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

export { countTests };
