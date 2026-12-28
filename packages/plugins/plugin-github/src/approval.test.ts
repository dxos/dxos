//
// Copyright 2026 DXOS.org
//

import * as HttpClientError from 'effect/http/HttpClientError';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import { describe, expect, test } from 'vitest';

import { PullRequest } from '@dxos/types';

import { APPROVAL_MARKER, approvalCommentBody, isApprovalComment, isApprovalRefused } from './approval.ts';
import { detailFields } from './pull-request.ts';
import { type GitHubApi } from './services/index.ts';

const statusError = (status: number) => {
  const request = HttpClientRequest.post('https://api.github.com/repos/dxos/dxos/pulls/1/reviews');
  return new HttpClientError.HttpClientError({
    reason: new HttpClientError.StatusCodeError({
      request,
      response: HttpClientResponse.fromWeb(request, new Response(null, { status })),
    }),
  });
};

describe('approval fallback', () => {
  test('the markers come first, so no code block the summary leaves open takes them in', () => {
    const body = approvalCommentBody('Example:\n```ts\nconst x = 1;', HEAD);
    expect(isApprovalComment(body)).toBe(true);
    expect(approvalOf([], [comment('ada', LATER, { body })])?.state).toBe('approved');
    expect(isApprovalComment(approvalCommentBody())).toBe(true);
  });

  test('an ordinary comment is not an approval', () => {
    expect(isApprovalComment('Approved — good to land.')).toBe(false);
  });

  test('only a refusal to review falls back', () => {
    expect(isApprovalRefused(statusError(422))).toBe(true);
    expect(isApprovalRefused(statusError(403))).toBe(true);
    // A rejected credential is the user's to fix and must surface as a failure.
    expect(isApprovalRefused(statusError(401))).toBe(false);
    expect(isApprovalRefused(new Error('offline'))).toBe(false);
  });
});

const HEAD = 'a'.repeat(40);
const OLDER = 'b'.repeat(40);
const EARLIER = '2026-10-02T09:00:00Z';
const LATER = '2026-10-02T10:00:00Z';
const UPDATED_AT = '2026-10-02T12:00:00Z';

const review = (login: string, state: string, at: string, overrides: Partial<GitHubApi.OpinionatedReview> = {}) => ({
  state,
  submittedAt: at,
  authorAssociation: 'MEMBER',
  author: { login, __typename: 'User' },
  commit: { oid: HEAD },
  url: 'https://github.com/dxos/dxos/pull/1#pullrequestreview-1',
  ...overrides,
});

const comment = (login: string, at: string, overrides: Partial<GitHubApi.ConversationComment> = {}) => ({
  body: approvalCommentBody(undefined, HEAD),
  createdAt: at,
  authorAssociation: 'OWNER',
  author: { login, __typename: 'User' },
  url: 'https://github.com/dxos/dxos/pull/1#issuecomment-1',
  ...overrides,
});

/** What GitHub answers for a pull request with these reviews and comments. */
const detail = (
  reviews: readonly (GitHubApi.OpinionatedReview | null)[],
  comments: readonly (GitHubApi.ConversationComment | null)[] = [],
  overrides: Partial<GitHubApi.PullRequestDetail> = {},
): GitHubApi.PullRequestDetail => ({
  number: 1,
  state: 'OPEN',
  isDraft: false,
  merged: false,
  baseRefName: 'main',
  headRefName: 'feature',
  headRefOid: HEAD,
  updatedAt: UPDATED_AT,
  additions: 1,
  deletions: 1,
  reviewDecision: null,
  statusCheckRollup: null,
  latestOpinionatedReviews: { pageInfo: { hasNextPage: false }, nodes: reviews },
  baseChanges: { nodes: [] },
  comments: { pageInfo: { hasPreviousPage: false, startCursor: null }, nodes: comments },
  ...overrides,
});

/** Where that pull request stands. */
const approvalOf = (...args: Parameters<typeof detail>) =>
  PullRequest.getApproval({ state: 'open', ...detailFields(detail(...args)) });

// Recorded from dxos/dxos#14949, as Composer posted it.
const RECORDED = [
  'Approved — good to land.',
  '_GitHub declined an approving review from this connection (a pull request cannot be approved by its own author, and some tokens carry no review permission), so the approval is recorded here._',
  '<!-- dxos:approval state=approved -->',
].join('\n\n');

describe('which comments approve', () => {
  test('one Composer posted, with either line ending', () => {
    expect(isApprovalComment(RECORDED)).toBe(true);
    expect(isApprovalComment(RECORDED.replaceAll('\n', '\r\n'))).toBe(true);
  });

  test('not one that quotes the marker, shows it as code or mentions it', () => {
    expect(isApprovalComment(RECORDED.replace(/^/gm, '> '))).toBe(false);
    expect(isApprovalComment(['```', APPROVAL_MARKER, '```'].join('\n'))).toBe(false);
    expect(isApprovalComment(['````', '```', APPROVAL_MARKER, '````'].join('\n'))).toBe(false);
    expect(isApprovalComment(`    ${APPROVAL_MARKER}`)).toBe(false);
    expect(isApprovalComment(`The marker is \`${APPROVAL_MARKER}\`.`)).toBe(false);
  });

  test('a reply under a quoted approval that approves too counts', () => {
    expect(isApprovalComment(`> ${APPROVAL_MARKER}\n\n${approvalCommentBody()}`)).toBe(true);
  });

  test('only from someone who can write to the repository', () => {
    for (const authorAssociation of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
      expect(approvalOf([], [comment('ada', '2026-10-02T10:00:00Z', { authorAssociation })])?.state).toBe('approved');
    }
    for (const authorAssociation of ['CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', 'NONE', '']) {
      expect(approvalOf([], [comment('eve', EARLIER, { authorAssociation })])).toBeUndefined();
      expect(approvalOf([review('eve', 'APPROVED', EARLIER, { authorAssociation })])).toBeUndefined();
    }
  });
});

describe('markers that are shown, not used', () => {
  test('in a code block that a fence with text after it does not close', () => {
    expect(isApprovalComment(['```', '```html', APPROVAL_MARKER, '```'].join('\n'))).toBe(false);
  });

  test('in a code block of a list', () => {
    expect(isApprovalComment(['- ```', `  ${APPROVAL_MARKER}`, '  ```'].join('\n'))).toBe(false);
  });
});

describe('who approves', () => {
  test('not a bot, whatever its access', () => {
    const author = { login: 'agent', __typename: 'Bot' };
    expect(approvalOf([], [comment('agent', '2026-10-02T10:00:00Z', { author })])).toBeUndefined();
    expect(approvalOf([review('agent', 'APPROVED', '2026-10-02T10:00:00Z', { author })])).toBeUndefined();
    // Its request for changes still stands in the way.
    expect(approvalOf([review('agent', 'CHANGES_REQUESTED', '2026-10-02T10:00:00Z', { author })])?.state).toBe(
      'changes_requested',
    );
  });

  test("not whoever edits the marker into another person's comment", () => {
    const lastEditedAt = '2026-10-02T11:00:00Z';
    const edited = (login: string | undefined) =>
      approvalOf(
        [],
        [
          comment('ada', '2026-10-02T10:00:00Z', {
            lastEditedAt,
            editor: login ? { login, __typename: 'User' } : null,
          }),
        ],
      )?.state;
    expect(edited('eve')).toBeUndefined();
    expect(edited(undefined)).toBeUndefined();
    expect(edited('ada')).toBe('approved');
  });
});

describe('an answer that proves no approval', () => {
  const named = [comment('ada', LATER)];

  test('one that lacks something that could speak against it', () => {
    const pageInfo = { hasNextPage: false };
    const missing: [string, GitHubApi.PullRequestDetail][] = [
      ['the reviews', detail([], named, { latestOpinionatedReviews: null })],
      ['one review', detail([null], named)],
      ['more reviews', detail([], named, { latestOpinionatedReviews: { pageInfo: { hasNextPage: true }, nodes: [] } })],
      ['whether there are more', detail([], named, { latestOpinionatedReviews: { nodes: [] } })],
      ['who asks for changes', detail([review('bob', 'CHANGES_REQUESTED', EARLIER, { author: null })], named)],
      ['one comment', detail([], [null, ...named])],
      ['who approved by comment', detail([], [...named, comment('bob', LATER, { author: null })])],
      [
        'older comments',
        detail([], named, { comments: { pageInfo: { hasPreviousPage: true, startCursor: 'x' }, nodes: named } }),
      ],
      ['base changes', detail([], named, { baseChanges: undefined })],
      ['one base change', detail([], named, { baseChanges: { nodes: [null] } })],
    ];
    for (const [what, answer] of missing) {
      const fields = detailFields(answer);
      expect(fields.reviews?.complete, what).toBe(false);
      expect(PullRequest.getApproval({ state: 'open', ...fields })?.state, what).toBe('unconfirmed');
    }
    expect(approvalOf([], named, { latestOpinionatedReviews: { pageInfo, nodes: [] } })?.state).toBe('approved');
  });

  test('one where the base branch changed since', () => {
    const changed = (createdAt: string) => approvalOf([], named, { baseChanges: { nodes: [{ createdAt }] } })?.state;
    expect(changed('2026-10-02T11:00:00Z')).toBe('unconfirmed');
    expect(changed(LATER)).toBe('unconfirmed');
    expect(changed(EARLIER)).toBe('approved');
  });

  test('one with a request for changes that may be of a member the token cannot see', () => {
    const request = (reviewDecision: GitHubApi.PullRequestDetail['reviewDecision'], __typename = 'User') => {
      const overrides = { authorAssociation: 'CONTRIBUTOR', author: { login: 'bob', __typename } };
      return approvalOf([review('bob', 'CHANGES_REQUESTED', EARLIER, overrides)], named, { reviewDecision })?.state;
    };
    expect(request('CHANGES_REQUESTED')).toBe('unconfirmed');
    expect(request(null)).toBe('unconfirmed');
    // GitHub decided and does not count it, or it is a bot's, which is no member.
    expect(request('REVIEW_REQUIRED')).toBe('approved');
    expect(request(null, 'Bot')).toBe('approved');
  });
});

describe('a head and reviews that are not from one read', () => {
  const fields = detailFields(detail([], [comment('ada', LATER)]));
  const stateOf = (overrides: Parameters<typeof PullRequest.getApproval>[0]) =>
    PullRequest.getApproval({ ...fields, ...overrides })?.state;

  test('prove no approval of an open pull request', () => {
    expect(stateOf({ state: 'open' })).toBe('approved');
    // GitHub reports a later change than the reviews know of, or an older one.
    expect(stateOf({ state: 'open', updatedAt: '2026-10-02T13:00:00Z' })).toBe('unconfirmed');
    expect(stateOf({ state: 'open', updatedAt: '2026-10-02T11:00:00Z' })).toBe('unconfirmed');
    // The approval names this head, but it was read at another.
    const reviews = fields.reviews && { ...fields.reviews, headSha: OLDER };
    expect(stateOf({ state: 'open', reviews })).toBe('unconfirmed');
    expect(stateOf({ state: 'open', headSha: undefined })).toBe('unconfirmed');
  });

  test('keep the approval of a merged one, which later remarks do not change', () => {
    expect(stateOf({ state: 'merged', updatedAt: '2026-10-02T13:00:00Z' })).toBe('approved');
  });
});

describe('which verdict stands', () => {
  test("a person's newest one, reviews and comments together", () => {
    const asked = review('ada', 'CHANGES_REQUESTED', '2026-10-02T10:00:00Z');
    expect(approvalOf([asked], [comment('ada', '2026-10-02T11:00:00Z')])?.state).toBe('approved');
    expect(approvalOf([asked], [comment('ada', EARLIER)])?.state).toBe('changes_requested');
  });

  test("one person's request for changes outweighs another's approval, and says whose it is", () => {
    const approval = approvalOf(
      [review('bob', 'CHANGES_REQUESTED', '2026-10-02T10:00:00Z')],
      [comment('ada', '2026-10-02T11:00:00Z')],
    );
    expect(approval?.state).toBe('changes_requested');
    expect(approval?.verdicts.map(({ login }) => login)).toEqual(['bob']);
  });

  test('a dismissed review does not count, nor does the earlier one it replaced', () => {
    expect(
      approvalOf([
        review('ada', 'APPROVED', '2026-10-02T10:00:00Z'),
        review('ada', 'DISMISSED', '2026-10-02T11:00:00Z'),
      ]),
    ).toBeUndefined();
  });

  test('a comment of someone whose review was dismissed is unconfirmed, since GitHub does not date the dismissal', () => {
    const dismissed = review('ada', 'DISMISSED', LATER);
    expect(approvalOf([dismissed], [comment('ada', EARLIER)])?.state).toBe('unconfirmed');
    expect(approvalOf([dismissed], [comment('ada', '2026-10-02T11:00:00Z')])?.state).toBe('unconfirmed');
    // A new review is one GitHub does date.
    expect(approvalOf([dismissed, review('ada', 'APPROVED', '2026-10-02T11:00:00Z')])?.state).toBe('approved');
  });

  test('a request for changes in the same second as an approval stands', () => {
    const at = '2026-10-02T10:00:00Z';
    expect(approvalOf([review('ada', 'CHANGES_REQUESTED', at)], [comment('ada', at)])?.state).toBe('changes_requested');
  });

  test('a remark after an approval leaves it standing', () => {
    expect(
      approvalOf([
        review('ada', 'APPROVED', '2026-10-02T10:00:00Z'),
        review('ada', 'COMMENTED', '2026-10-02T11:00:00Z'),
      ])?.state,
    ).toBe('approved');
  });
});

describe('commits after the approval', () => {
  test('an approval of an older commit is outdated, until someone approves the head', () => {
    const older = review('ada', 'APPROVED', '2026-10-02T08:00:00Z', { commit: { oid: OLDER } });
    expect(approvalOf([older])?.state).toBe('outdated');
    expect(approvalOf([older, review('bob', 'APPROVED', '2026-10-02T10:00:00Z')])?.state).toBe('approved');
  });

  test('a comment is held to the commit it names, whenever it was posted', () => {
    const at = '2026-10-02T10:00:00Z';
    expect(approvalOf([], [comment('ada', at, { body: approvalCommentBody(undefined, OLDER) })])?.state).toBe(
      'outdated',
    );
    expect(approvalOf([], [comment('ada', at, { body: approvalCommentBody(undefined, HEAD) })])?.state).toBe(
      'approved',
    );
  });

  test('a comment that names no whole commit, or several, is unconfirmed whenever it was posted', () => {
    const body = (...commits: string[]) =>
      [...commits.map((commit) => `<!-- dxos:approval commit=${commit} -->`), APPROVAL_MARKER].join('\n\n');
    for (const commits of [[], [HEAD.slice(0, 9)], [HEAD, OLDER]]) {
      expect(approvalOf([], [comment('ada', LATER, { body: body(...commits) })])?.state).toBe('unconfirmed');
    }
  });

  test('dxos/dxos#14952: commits pushed after an approval comment that names none', () => {
    // Recorded from GitHub on 2026-12-28.
    const comments = [comment('dmaretskyi', '2026-12-27T22:25:38Z', { authorAssociation: 'MEMBER', body: RECORDED })];
    const headRefOid = '6900280f6e6af6f71651de540b92a09b3faa75fc';
    expect(approvalOf([], comments, { headRefOid })?.state).toBe('unconfirmed');
  });

  test('the description says who approved, and that newer commits came after', () => {
    const outdated = approvalOf([], [comment('ada', LATER, { body: approvalCommentBody(undefined, OLDER) })]);
    expect(outdated && PullRequest.describeApproval(outdated)).toMatch(/^Approved, new commits since: ada, .*2026/);
  });
});
