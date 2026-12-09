//
// Copyright 2026 DXOS.org
//

import type * as Protocol from '../workspace/Protocol.ts';

/** The most branches one "expand all" opens: the whole repository is far more than anyone reads at once. */
export const EXPAND_LIMIT = 2_000;

/**
 * The paths "expand all" opens, breadth first from `root`: every branch `expand` accepts, each found by
 * loading its parent's children, until `limit` branches are open. A path is the tree's id path, `prefix`
 * then the ids from below the root down to the branch.
 */
export const expandPaths = async ({
  root,
  prefix,
  children,
  expand,
  limit = EXPAND_LIMIT,
}: {
  root: string;
  prefix: readonly string[];
  children: (ids: readonly string[]) => Promise<ReadonlyMap<string, readonly Protocol.TreeNode[]>>;
  expand: (node: Protocol.TreeNode) => boolean;
  limit?: number;
}): Promise<string[][]> => {
  const opened: string[][] = [];
  let level: { readonly id: string; readonly path: readonly string[] }[] = [{ id: root, path: prefix }];
  // A node can sit under two parents; each is opened in each place, but its children are asked for once a level.
  while (level.length > 0 && opened.length < limit) {
    const loaded = await children([...new Set(level.map((entry) => entry.id))]);
    const next: typeof level = [];
    for (const entry of level) {
      for (const node of loaded.get(entry.id) ?? []) {
        if (node.branch && expand(node) && opened.length < limit) {
          const path = [...entry.path, node.id];
          opened.push(path);
          // A path that repeats an id is a cycle (a namespace re-exporting its own module), not a deeper level.
          if (!entry.path.includes(node.id)) {
            next.push({ id: node.id, path });
          }
        }
      }
    }
    level = next;
  }
  return opened;
};

/** In the whole tree, "expand all" stops at modules: below them are declarations, far more rows than structure. */
export const expandsInTree = (node: Protocol.TreeNode): boolean =>
  node.kind === 'repo' ||
  node.kind === 'dir' ||
  node.kind === 'package' ||
  node.kind === 'folder' ||
  node.kind === 'entry' ||
  node.kind === 'file';
