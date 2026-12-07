//
// Copyright 2026 DXOS.org
//

import type * as Protocol from '../workspace/Protocol.ts';

/** Which rows the tree lists. */
export type Visibility = {
  /** The declarations a module keeps to itself. */
  readonly showPrivate: boolean;
  /** In a comparison, only what a caller sees change: every row whose change is `api`. */
  readonly apiOnly: boolean;
};

/**
 * Whether the tree lists `node`. With `apiOnly`, a package, file or declaration is listed only when its
 * change is `api`; a parent's change is the strongest of its children's, so no `api` change is hidden
 * under a parent that is. The repository row has no change of its own and stays.
 */
export const isVisible = (node: Protocol.TreeNode, { showPrivate, apiOnly }: Visibility): boolean =>
  (showPrivate || node.exported !== false) && (!apiOnly || node.kind === 'repo' || node.change === 'api');
