//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import { PullRequest } from '@dxos/types';

import { pullRequestChanges, pullRequestStateIcon, toPullRequestProps } from './pull-request.ts';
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
    expect(pullRequestChanges(stored(), pull())).toEqual({});
  });

  test('only the fields that moved on GitHub are written', () => {
    expect(
      pullRequestChanges(
        stored(),
        pull({ title: 'Walkthroughs v2', state: 'closed', merged_at: '2026-09-01T00:00:00Z' }),
      ),
    ).toEqual({ title: 'Walkthroughs v2', state: 'merged' });
  });

  test('a field the payload leaves out is kept, not cleared', () => {
    expect(pullRequestChanges(stored('Stored description.'), pull({ body: null }))).toEqual({});
  });

  test('maps pull request state to its matching glyph and colour', () => {
    expect(pullRequestStateIcon('open')).toEqual({
      icon: 'ph--git-pull-request--regular',
      classNames: 'text-green-text',
    });
    expect(pullRequestStateIcon('draft')).toEqual({
      icon: 'ph--git-pull-request--regular',
      classNames: 'text-fg-muted',
    });
    expect(pullRequestStateIcon('merged')).toEqual({
      icon: 'ph--git-merge--regular',
      classNames: 'text-purple-text',
    });
    expect(pullRequestStateIcon('closed')).toEqual({
      icon: 'ph--x-circle--regular',
      classNames: 'text-red-text',
    });
  });
});

const pull = (overrides: Partial<GitHubApi.GitHubPull> = {}): GitHubApi.GitHubPull => ({
  id: 1,
  number: reference.number,
  title: 'Walkthroughs',
  state: 'open',
  ...overrides,
});
