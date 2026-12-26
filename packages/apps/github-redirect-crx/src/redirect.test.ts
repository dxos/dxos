//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { createRule, opensPullRequest, toComposerUrl } from './redirect.ts';

const REPO = 'https://github.com/dxos/dxos';

describe('opensPullRequest', () => {
  test('a pull request, or any page of it', ({ expect }) => {
    for (const page of ['', '/', '/files', '/files#diff-abcR12', '/changes?w=1', '/commits/abc', '#issuecomment-1']) {
      expect(opensPullRequest(`${REPO}/pulls`, `${REPO}/pull/1${page}`)).toBe(true);
    }
    expect(opensPullRequest(`${REPO}/pull/1`, `${REPO}/pull/12`)).toBe(true);
  });

  test('not another page of the same pull request', ({ expect }) => {
    expect(opensPullRequest(`${REPO}/pull/1`, `${REPO}/pull/1/files#diff-abc`)).toBe(false);
    expect(opensPullRequest(`${REPO}/pull/1/files`, 'https://github.com/DXOS/dxos/pull/1')).toBe(false);
  });

  test('not any other page', ({ expect }) => {
    for (const url of [
      REPO,
      `${REPO}/pulls`,
      `${REPO}/issues/1`,
      `${REPO}/pull/1.diff`,
      `${REPO}/pull/new/branch`,
      'https://example.com/dxos/dxos/pull/1',
    ]) {
      expect(opensPullRequest(REPO, url)).toBe(false);
    }
  });
});

describe('toComposerUrl', () => {
  test('the whole link survives the trip to Composer', ({ expect }) => {
    const link = `${REPO}/pull/1/files?w=1&x=2#diff-abcR12`;
    const url = new URL(toComposerUrl('https://composer.space', link));
    expect(url.origin).toBe('https://composer.space');
    expect(url.searchParams.get('githubPullRequest')).toBe(link);
  });
});

describe('createRule', () => {
  test('the rule leaves links from Composer and GitHub alone', ({ expect }) => {
    const { condition, action } = createRule('http://localhost:5173/');
    expect(condition.excludedInitiatorDomains).toEqual(['github.com', 'localhost']);
    expect(action.redirect?.regexSubstitution).toBe(
      'http://localhost:5173/?githubPullRequest=https://github.com/\\1\\2',
    );
  });
});
