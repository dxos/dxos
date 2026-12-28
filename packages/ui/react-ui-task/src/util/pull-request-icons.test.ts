//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type PullRequest } from '@dxos/types';

import { describePullRequest, pullRequestStateIcon } from './pull-request-icons.ts';

const verdict = (state: PullRequest.Verdict['state'], commit?: string): PullRequest.Verdict => ({
  login: 'ada',
  state,
  at: '2026-10-02T10:00:00Z',
  ...(commit ? { commit } : {}),
});

const reviewed = (...verdicts: PullRequest.Verdict[]) => {
  const updatedAt = '2026-10-02T10:00:00Z';
  return { headSha: 'head', updatedAt, reviews: { headSha: 'head', updatedAt, complete: true, verdicts } };
};

describe('describePullRequest', () => {
  test('an unknown state does not look open', ({ expect }) => {
    expect(pullRequestStateIcon(undefined)).not.toEqual(pullRequestStateIcon('open'));
  });

  test('an approval is added to the state and never replaces it', ({ expect }) => {
    for (const state of ['open', 'draft', 'merged', 'closed'] as const) {
      const plain = describePullRequest({ state });
      const approved = describePullRequest({ state, ...reviewed(verdict('approved', 'head')) });
      expect(plain.badge).toBeNull();
      expect(approved).toMatchObject({ icon: plain.icon, iconClassNames: plain.iconClassNames });
      expect(approved.badge?.label).toMatch(/^Approved: ada/);
    }
  });

  test('approved, unconfirmed, outdated and changes requested look and read differently', ({ expect }) => {
    const badges = [
      verdict('approved', 'head'),
      verdict('approved'),
      verdict('approved', 'old'),
      verdict('changes_requested', 'head'),
    ].map((verdict) => describePullRequest({ state: 'open', ...reviewed(verdict) }).badge);
    expect(new Set(badges.map((badge) => badge?.icon)).size).toBe(4);
    expect(new Set(badges.map((badge) => badge?.label.split(':')[0])).size).toBe(4);
  });
});
