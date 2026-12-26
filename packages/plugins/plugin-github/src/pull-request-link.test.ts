//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { findPathByHash, parsePullRequestLink } from './pull-request-link.ts';

// From `printf %s README.md | shasum -a 256`.
const README_HASH = 'b335630551682c19a781afebcf4d07bf978fb1f8ac04c6bf87428ed5106870f5';

const PULL = 'https://github.com/dxos/dxos/pull/123';

const reference = { owner: 'dxos', repo: 'dxos', number: 123 };

describe('parsePullRequestLink', () => {
  test('a pull request opens on its conversation', ({ expect }) => {
    for (const url of [
      PULL,
      `${PULL}/`,
      `${PULL}?w=1`,
      `${PULL}#issuecomment-1`,
      `${PULL}/checks`,
      `${PULL}/commits`,
    ]) {
      expect(parsePullRequestLink(url)).toEqual({ reference, target: {} });
    }
  });

  test('a page of changes opens on the files', ({ expect }) => {
    for (const page of ['files', 'changes', 'files?w=1', 'files/abc..def', 'commits/abc']) {
      expect(parsePullRequestLink(`${PULL}/${page}`)).toEqual({ reference, target: { files: true } });
    }
  });

  test('an anchor names a file and a line', ({ expect }) => {
    const target = (anchor: string) => parsePullRequestLink(`${PULL}/files#diff-${README_HASH}${anchor}`)?.target;
    expect(target('')).toEqual({ files: true, fileHash: README_HASH });
    expect(target('R12')).toEqual({ files: true, fileHash: README_HASH, line: { side: 'after', line: 12 } });
    expect(target('L7-R12')).toEqual({ files: true, fileHash: README_HASH, line: { side: 'before', line: 7 } });
  });

  test('a line of a single commit opens the file only', ({ expect }) => {
    const url = `${PULL}/commits/abc#diff-${README_HASH}R12`;
    expect(parsePullRequestLink(url)).toEqual({ reference, target: { files: true, fileHash: README_HASH } });
  });

  test('anything else is not a pull request', ({ expect }) => {
    for (const url of [
      'https://github.com/dxos/dxos',
      'https://github.com/dxos/dxos/issues/123',
      'https://github.com/dxos/dxos/pulls',
      'https://example.com/dxos/dxos/pull/123',
      'not a url',
    ]) {
      expect(parsePullRequestLink(url)).toBeUndefined();
    }
  });
});

describe('findPathByHash', () => {
  test('finds the file an anchor names', async ({ expect }) => {
    expect(await findPathByHash(['src/index.ts', 'README.md'], README_HASH)).toBe('README.md');
    expect(await findPathByHash(['src/index.ts'], README_HASH)).toBeUndefined();
  });
});
