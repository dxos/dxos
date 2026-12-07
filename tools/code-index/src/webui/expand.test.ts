//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Protocol from '../workspace/Protocol.ts';
import { expandPaths, expandsInTree } from './expand.ts';

const node = (id: string, kind: Protocol.TreeNode['kind'], branch = true) =>
  new Protocol.TreeNode({ id, label: id, kind, branch });

const TREE: Record<string, Protocol.TreeNode[]> = {
  'root': [node('repo', 'repo')],
  'repo': [node('dir', 'dir'), node('README.md', 'file', false)],
  'dir': [node('pkg', 'package')],
  'pkg': [node('mod', 'entry'), node('src', 'folder')],
  'src': [node('mod', 'entry'), node('Tree.tsx', 'file')],
  'mod': [node('Thing', 'symbol')],
  'Tree.tsx': [node('Box', 'symbol')],
  'Thing': [node('field', 'member', false)],
  'Box': [node('Box', 'symbol')],
};

describe('expandPaths', () => {
  const requests: string[][] = [];
  const children = async (ids: readonly string[]) => {
    requests.push([...ids]);
    return new Map(ids.map((id) => [id, TREE[id] ?? []]));
  };

  test('the whole tree stops at modules, opening a node in each place it sits, one request per level', async ({
    expect,
  }) => {
    requests.length = 0;
    const paths = await expandPaths({ root: 'root', prefix: ['tree'], children, expand: expandsInTree });
    expect(paths.map((path) => path.slice(1).join('/'))).toEqual([
      'repo',
      'repo/dir',
      'repo/dir/pkg',
      'repo/dir/pkg/mod',
      'repo/dir/pkg/src',
      'repo/dir/pkg/src/mod',
      'repo/dir/pkg/src/Tree.tsx',
    ]);
    // `mod` sits under the package and under src, and is asked for once on the level both reach.
    expect(requests).toEqual([['root'], ['repo'], ['dir'], ['pkg'], ['mod', 'src'], ['mod', 'Tree.tsx']]);
  });

  test('a comparison opens everything, a cycle once, and the limit caps it', async ({ expect }) => {
    const all = await expandPaths({ root: 'root', prefix: [], children, expand: () => true });
    expect(all.map((path) => path.join('/'))).toContain('repo/dir/pkg/src/Tree.tsx/Box/Box');
    expect(all.filter((path) => path.at(-1) === 'Box')).toHaveLength(2);
    expect(await expandPaths({ root: 'root', prefix: [], children, expand: () => true, limit: 3 })).toHaveLength(3);
  });
});
