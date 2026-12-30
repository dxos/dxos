//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type PullRequest } from '@dxos/types';

import { describePullRequest, describeUnknownPullRequest, pullRequestStateIcon } from './pull-request-icons.ts';

const verdict = (state: PullRequest.Verdict['state'], commit?: string): PullRequest.Verdict => ({
  login: 'ada',
  state,
  at: '2026-10-02T10:00:00Z',
  ...(commit ? { commit } : {}),
});

const reviewed = (...verdicts: PullRequest.Verdict[]) => {
  return { headSha: 'head', reviews: { updatedAt: '2026-10-02T10:00:00Z', verdicts } };
};

describe('describePullRequest', () => {
  test('an unknown state does not look open', ({ expect }) => {
    expect(pullRequestStateIcon(undefined)).not.toEqual(pullRequestStateIcon('open'));
  });

  test('the review mark is added to the state and never replaces it', ({ expect }) => {
    for (const state of ['open', 'draft', 'merged', 'closed'] as const) {
      const plain = describePullRequest({ state, ...reviewed() });
      const approved = describePullRequest({ state, ...reviewed(verdict('approved', 'head')) });
      expect(plain.badge?.label).toBe(state === 'open' ? 'Review pending' : 'Not reviewed');
      expect(approved).toMatchObject({ icon: plain.icon, iconClassNames: plain.iconClassNames });
      expect(approved.badge?.label).toMatch(/^Approved: ada/);
    }
  });

  test('one whose reviews were never read has its state and an unknown review', ({ expect }) => {
    for (const state of ['open', 'draft', 'merged', 'closed'] as const) {
      const { icon, iconClassNames, iconLabel, badge } = describePullRequest({ state, headSha: 'head' });
      expect({ icon, iconClassNames }).toEqual({
        icon: pullRequestStateIcon(state).icon,
        iconClassNames: pullRequestStateIcon(state).classNames,
      });
      expect(iconLabel?.toLowerCase()).toBe(state);
      expect(badge).toEqual(describeUnknownPullRequest().badge);
      expect(badge?.label).toBe('Review unknown');
    }
  });

  test('approved, outdated, changes requested, pending and not reviewed look and read differently', ({ expect }) => {
    const badges = [
      describePullRequest({ state: 'open', ...reviewed(verdict('approved', 'head')) }),
      describePullRequest({ state: 'open', ...reviewed(verdict('approved', 'old')) }),
      describePullRequest({ state: 'open', ...reviewed(verdict('changes_requested', 'head')) }),
      describePullRequest({ state: 'open', ...reviewed() }),
      describePullRequest({ state: 'merged', ...reviewed() }),
    ].map(({ badge }) => badge);
    expect(new Set(badges.map((badge) => `${badge?.icon} ${badge?.classNames}`)).size).toBe(5);
    expect(new Set(badges.map((badge) => badge?.label.split(':')[0])).size).toBe(5);
  });
});
