//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Protocol from '../workspace/Protocol.ts';
import { isVisible } from './visibility.ts';

const node = (
  id: string,
  kind: Protocol.TreeNode['kind'],
  fields: { change?: Protocol.ChangeKind; exported?: boolean } = {},
) => new Protocol.TreeNode({ id, label: id, kind, branch: true, ...fields });

const ROWS = [
  node('repo', 'repo'),
  node('pkg', 'package', { change: 'api' }),
  node('Tree.ts', 'file', { change: 'api' }),
  node('Tree', 'symbol', { change: 'api' }),
  node('render', 'member', { change: 'impl' }),
  node('helper', 'symbol', { change: 'impl', exported: false }),
  node('docs', 'symbol', { change: 'docs' }),
  node('styles.css', 'file'),
];

const visible = (showPrivate: boolean, apiOnly: boolean) =>
  ROWS.filter((row) => isVisible(row, { showPrivate, apiOnly })).map((row) => row.id);

describe('isVisible', () => {
  test('all changes lists every row, private ones only when shown', ({ expect }) => {
    expect(visible(true, false)).toEqual(ROWS.map((row) => row.id));
    expect(visible(false, false)).not.toContain('helper');
  });

  test('API changes only keeps the repository and the rows a caller sees change', ({ expect }) => {
    expect(visible(true, true)).toEqual(['repo', 'pkg', 'Tree.ts', 'Tree']);
  });
});
