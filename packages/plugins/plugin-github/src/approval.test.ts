//
// Copyright 2026 DXOS.org
//

import * as HttpClientError from 'effect/http/HttpClientError';
import * as HttpClientRequest from 'effect/http/HttpClientRequest';
import * as HttpClientResponse from 'effect/http/HttpClientResponse';
import { describe, expect, test } from 'vitest';

import { PullRequest } from '@dxos/types';

import {
  APPROVAL_MARKER,
  approvalCommentBody,
  isApprovalComment,
  isApprovalRefused,
  pullRequestVerdicts,
  standingVerdicts,
} from './approval.ts';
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
  test('the comment carries the marker, and the reviewer summary above it', () => {
    expect(isApprovalComment(approvalCommentBody())).toBe(true);
    expect(approvalCommentBody('Looks good.').startsWith('Looks good.')).toBe(true);
    expect(approvalCommentBody('Looks good.').endsWith(APPROVAL_MARKER)).toBe(true);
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
const PUSHED_AT = '2026-10-02T09:00:00Z';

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
  body: approvalCommentBody(),
  createdAt: at,
  authorAssociation: 'OWNER',
  author: { login, __typename: 'User' },
  url: 'https://github.com/dxos/dxos/pull/1#issuecomment-1',
  ...overrides,
});

/** Where a pull request with these reviews and comments stands. */
const approvalOf = (
  reviews: readonly GitHubApi.OpinionatedReview[],
  comments: readonly GitHubApi.ConversationComment[] = [],
) =>
  PullRequest.getApproval({
    verdicts: standingVerdicts(reviews, comments, { sha: HEAD, pushedAt: PUSHED_AT, complete: true }),
    headSha: HEAD,
  });

describe('which comments approve', () => {
  // Recorded from dxos/dxos#14949, as Composer posted it.
  const RECORDED = [
    'Approved — good to land.',
    '_GitHub declined an approving review from this connection (a pull request cannot be approved by its own author, and some tokens carry no review permission), so the approval is recorded here._',
    '<!-- dxos:approval state=approved -->',
  ].join('\n\n');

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
      expect(approvalOf([], [comment('eve', PUSHED_AT, { authorAssociation })])).toBeUndefined();
      expect(approvalOf([review('eve', 'APPROVED', PUSHED_AT, { authorAssociation })])).toBeUndefined();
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

describe('what a detail read from GitHub approves', () => {
  /** A pull request whose head was pushed at {@link PUSHED_AT}, with an approval comment an hour later. */
  const detail = (overrides: Partial<GitHubApi.PullRequestDetail> = {}): GitHubApi.PullRequestDetail => ({
    number: 1,
    state: 'OPEN',
    isDraft: false,
    merged: false,
    baseRefName: 'main',
    headRefName: 'feature',
    headRefOid: HEAD,
    additions: 1,
    deletions: 1,
    reviewDecision: null,
    statusCheckRollup: null,
    latestOpinionatedReviews: { pageInfo: { hasNextPage: false }, nodes: [] },
    commits: { nodes: [head()] },
    forcePushes: { nodes: [] },
    baseChanges: { nodes: [] },
    comments: {
      pageInfo: { hasPreviousPage: false, startCursor: null },
      nodes: [comment('ada', '2026-10-02T10:00:00Z')],
    },
    ...overrides,
  });
  const head = (
    suites: readonly { createdAt: string; branch: { name: string } | null }[] | null = [
      { createdAt: PUSHED_AT, branch: { name: 'feature' } },
    ],
    overrides: { oid?: string; committedDate?: string } = {},
  ) => ({
    commit: { oid: HEAD, committedDate: PUSHED_AT, checkSuites: suites && { nodes: suites }, ...overrides },
  });
  const stateOf = (overrides?: Partial<GitHubApi.PullRequestDetail>) =>
    PullRequest.getApproval({ verdicts: pullRequestVerdicts(detail(overrides))?.verdicts, headSha: HEAD })?.state;
  const named = {
    pageInfo: { hasPreviousPage: false, startCursor: null },
    nodes: [comment('ada', '2026-10-02T10:00:00Z', { body: approvalCommentBody(undefined, HEAD) })],
  };

  test('the head that was pushed before the comment', () => {
    expect(stateOf()).toBe('approved');
  });

  test('dxos/dxos#14952: commits pushed after the approval comment', () => {
    // Recorded from GitHub on 2026-12-28.
    const oid = '6900280f6e6af6f71651de540b92a09b3faa75fc';
    const recorded = detail({
      headRefName: 'dm/warm-chat-open',
      headRefOid: oid,
      comments: {
        pageInfo: { hasPreviousPage: false, startCursor: null },
        nodes: [comment('dmaretskyi', '2026-12-27T22:25:38Z', { authorAssociation: 'MEMBER' })],
      },
      commits: {
        nodes: [
          head([{ createdAt: '2026-12-27T23:54:57Z', branch: { name: 'dm/warm-chat-open' } }], {
            oid,
            committedDate: '2026-12-27T23:28:11Z',
          }),
        ],
      },
    });
    expect(PullRequest.getApproval({ verdicts: pullRequestVerdicts(recorded)?.verdicts, headSha: oid })?.state).toBe(
      'outdated',
    );
  });

  test('not a commit whose old date is the only thing that dates its push', () => {
    const committedDate = '2020-01-01T00:00:00Z';
    expect(stateOf({ commits: { nodes: [head([], { committedDate })] } })).toBe('unconfirmed');
    expect(stateOf({ commits: { nodes: [head(null, { committedDate })] } })).toBe('unconfirmed');
  });

  test('not a commit checked on another branch before the approval and pushed here after it', () => {
    const other = { createdAt: PUSHED_AT, branch: { name: 'other' } };
    expect(stateOf({ commits: { nodes: [head([other])] } })).toBe('unconfirmed');
    const here = { createdAt: '2026-10-02T11:00:00Z', branch: { name: 'feature' } };
    expect(stateOf({ commits: { nodes: [head([other, here])] } })).toBe('outdated');
  });

  test('not an older commit a force-push brought back after the approval', () => {
    expect(stateOf({ forcePushes: { nodes: [{ createdAt: '2026-10-02T11:00:00Z' }] } })).toBe('outdated');
    expect(stateOf({ forcePushes: { nodes: [{ createdAt: '2026-10-02T09:30:00Z' }] } })).toBe('approved');
    // A review or a comment that names the commit approves it whatever was pushed in between.
    expect(stateOf({ forcePushes: { nodes: [{ createdAt: '2026-10-02T11:00:00Z' }] }, comments: named })).toBe(
      'approved',
    );
  });

  test('not a head other than the last commit GitHub lists', () => {
    expect(stateOf({ commits: { nodes: [head(undefined, { oid: OLDER })] } })).toBe('unconfirmed');
  });

  test('not after the base branch changed, whichever commit is named', () => {
    const baseChanges = { nodes: [{ createdAt: '2026-10-02T11:00:00Z' }] };
    expect(stateOf({ baseChanges })).toBe('unconfirmed');
    expect(stateOf({ baseChanges, comments: named })).toBe('unconfirmed');
    expect(stateOf({ baseChanges: { nodes: [{ createdAt: '2026-10-02T09:30:00Z' }] }, comments: named })).toBe(
      'approved',
    );
  });

  test('nothing when part of the answer is missing that could speak against it', () => {
    const nodes: GitHubApi.OpinionatedReview[] = [];
    expect(stateOf({ comments: named, latestOpinionatedReviews: null })).toBe('unconfirmed');
    expect(stateOf({ comments: named, latestOpinionatedReviews: { pageInfo: { hasNextPage: true }, nodes } })).toBe(
      'unconfirmed',
    );
    expect(
      stateOf({ comments: named, latestOpinionatedReviews: { pageInfo: { hasNextPage: false }, nodes: [null] } }),
    ).toBe('unconfirmed');
    expect(stateOf({ comments: named, baseChanges: undefined })).toBe('unconfirmed');
    expect(stateOf({ forcePushes: undefined })).toBe('unconfirmed');
  });

  test('a read that is missing something is not recorded as a read of the verdicts', () => {
    const updatedAt = '2026-10-02T10:00:00Z';
    expect(detailFields(detail({ updatedAt })).verdictsAsOf).toBe(updatedAt);
    expect(detailFields(detail({ updatedAt, latestOpinionatedReviews: null })).verdictsAsOf).toBeUndefined();
  });

  test('nothing when GitHub counts a request for changes from someone the token cannot place', () => {
    const latestOpinionatedReviews = {
      pageInfo: { hasNextPage: false },
      nodes: [review('bob', 'CHANGES_REQUESTED', PUSHED_AT, { authorAssociation: 'CONTRIBUTOR' })],
    };
    expect(stateOf({ comments: named, latestOpinionatedReviews, reviewDecision: 'CHANGES_REQUESTED' })).toBe(
      'unconfirmed',
    );
    // One GitHub does not count comes from outside the repository and blocks nothing.
    expect(stateOf({ comments: named, latestOpinionatedReviews })).toBe('approved');
  });

  test('a merged pull request keeps the approval it had, though its branch is gone', () => {
    const commits = { nodes: [head([{ createdAt: PUSHED_AT, branch: null }])] };
    expect(stateOf({ commits, merged: true, state: 'MERGED' })).toBe('approved');
    expect(stateOf({ commits })).toBe('unconfirmed');
  });
});

describe('which verdict stands', () => {
  test("a person's newest one, reviews and comments together", () => {
    const asked = review('ada', 'CHANGES_REQUESTED', '2026-10-02T10:00:00Z');
    expect(approvalOf([asked], [comment('ada', '2026-10-02T11:00:00Z')])?.state).toBe('approved');
    expect(approvalOf([asked], [comment('ada', '2026-10-02T09:30:00Z')])?.state).toBe('changes_requested');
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

  test('a dismissed review takes back an earlier approval comment too, but not a later one', () => {
    const dismissed = review('ada', 'DISMISSED', '2026-10-02T11:00:00Z');
    expect(approvalOf([dismissed], [comment('ada', '2026-10-02T10:00:00Z')])).toBeUndefined();
    expect(approvalOf([dismissed], [comment('ada', '2026-10-02T12:00:00Z')])?.state).toBe('approved');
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

  test('a marker that names no whole commit, or several, approves none', () => {
    const body = (...commits: string[]) =>
      [...commits.map((commit) => `<!-- dxos:approval commit=${commit} -->`), APPROVAL_MARKER].join('\n\n');
    const at = '2026-10-02T10:00:00Z';
    expect(approvalOf([], [comment('ada', at, { body: body(OLDER.slice(0, 9)) })])?.state).toBe('unconfirmed');
    expect(approvalOf([], [comment('ada', at, { body: body(HEAD, OLDER) })])?.state).toBe('unconfirmed');
  });

  test('a comment that names none covers what was pushed before it', () => {
    expect(approvalOf([], [comment('ada', '2026-10-02T09:00:01Z')])?.state).toBe('approved');
    expect(approvalOf([], [comment('ada', '2026-10-02T08:59:59Z')])?.state).toBe('outdated');
  });

  test('a comment is not taken to cover a head whose push time is unknown', () => {
    const verdicts = standingVerdicts([], [comment('ada', PUSHED_AT)], { sha: HEAD, complete: true });
    expect(PullRequest.getApproval({ verdicts, headSha: HEAD })?.state).toBe('unconfirmed');
  });

  test('the description says who approved, and that newer commits came after', () => {
    const outdated = approvalOf([], [comment('ada', '2026-10-02T08:00:00Z')]);
    expect(outdated && PullRequest.describeApproval(outdated)).toMatch(/^Approved, new commits since: ada, .*2026/);
  });
});
