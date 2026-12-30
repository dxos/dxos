//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { PullRequest } from '@dxos/types';

import { pullFields, pullRequestChanges, toPullRequestProps } from './pull-request.ts';
import { type GitHubApi } from './services/index.ts';

const reference = { owner: 'dxos', repo: 'dxos', number: 13031 };

describe('toPullRequestProps', () => {
  test('a reference with no URL of its own gets the canonical one', () => {
    expect(toPullRequestProps(reference, pull()).url).toEqual('https://github.com/dxos/dxos/pull/13031');
    expect(
      toPullRequestProps(reference, pull({ html_url: 'https://github.com/dxos/dxos/pull/13031/files' })).url,
    ).toEqual('https://github.com/dxos/dxos/pull/13031/files');
  });

  test('the four state signals fold into one', () => {
    expect(toPullRequestProps(reference, pull()).state).toEqual('open');
    expect(toPullRequestProps(reference, pull({ draft: true })).state).toEqual('draft');
    expect(toPullRequestProps(reference, pull({ state: 'closed' })).state).toEqual('closed');
    expect(toPullRequestProps(reference, pull({ state: 'closed', draft: true })).state).toEqual('closed');
    // A merged pull request is closed too, and merged is the more specific answer.
    expect(toPullRequestProps(reference, pull({ state: 'closed', merged_at: '2026-09-01T00:00:00Z' })).state).toEqual(
      'merged',
    );
  });
});

describe('pullRequestChanges', () => {
  const stored = (description?: string) =>
    PullRequest.make({
      ...reference,
      title: 'Walkthroughs',
      state: 'open',
      url: 'https://github.com/dxos/dxos/pull/13031',
      description,
    });

  test('an unchanged pull request has no changes', () => {
    expect(pullRequestChanges(stored(), pullFields(pull()))).toEqual({});
  });

  test('only the fields that moved on GitHub are written', () => {
    expect(
      pullRequestChanges(
        stored(),
        pullFields(pull({ title: 'Walkthroughs v2', state: 'closed', merged_at: '2026-09-01T00:00:00Z' })),
      ),
    ).toEqual({ title: 'Walkthroughs v2', state: 'merged' });
  });

  test('a field the payload leaves out is kept, not cleared', () => {
    expect(pullRequestChanges(stored('Stored description.'), pullFields(pull()))).toEqual({});
  });

  test('an empty description is an answer, and clears the stored one', () => {
    expect(pullRequestChanges(stored('Stored description.'), pullFields(pull({ body: null })))).toEqual({
      description: undefined,
    });
  });

  test('a new head without its checks drops the checks of the old one', () => {
    const pullRequest = PullRequest.make({ ...reference, title: 'Walkthroughs', state: 'open', checks: 'success' });
    expect(
      pullRequestChanges(pullRequest, pullFields(pull({ head: { ref: 'main', sha: 'a'.repeat(40) } }))),
    ).toMatchObject({ headSha: 'a'.repeat(40), checks: undefined });
  });
});

const pull = (overrides: Partial<GitHubApi.GitHubPull> = {}): GitHubApi.GitHubPull => ({
  id: 1,
  number: reference.number,
  title: 'Walkthroughs',
  state: 'open',
  ...overrides,
});
