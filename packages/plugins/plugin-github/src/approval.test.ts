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
  standingVerdicts,
} from './approval.ts';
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
  author: { login },
  commit: { oid: HEAD },
  url: 'https://github.com/dxos/dxos/pull/1#pullrequestreview-1',
  ...overrides,
});

const comment = (login: string, at: string, overrides: Partial<GitHubApi.ConversationComment> = {}) => ({
  body: approvalCommentBody(),
  createdAt: at,
  authorAssociation: 'OWNER',
  author: { login },
  url: 'https://github.com/dxos/dxos/pull/1#issuecomment-1',
  ...overrides,
});

/** Where a pull request with these reviews and comments stands. */
const approvalOf = (
  reviews: readonly GitHubApi.OpinionatedReview[],
  comments: readonly GitHubApi.ConversationComment[] = [],
) =>
  PullRequest.getApproval({
    verdicts: standingVerdicts(reviews, comments, { sha: HEAD, pushedAt: PUSHED_AT }),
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
      expect(approvalOf([], [comment('ada', PUSHED_AT, { authorAssociation })])?.state).toBe('approved');
    }
    for (const authorAssociation of ['CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', 'NONE', '']) {
      expect(approvalOf([], [comment('eve', PUSHED_AT, { authorAssociation })])).toBeUndefined();
      expect(approvalOf([review('eve', 'APPROVED', PUSHED_AT, { authorAssociation })])).toBeUndefined();
    }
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

  test('a comment that names none covers what was pushed before it', () => {
    expect(approvalOf([], [comment('ada', '2026-10-02T09:00:01Z')])?.state).toBe('approved');
    expect(approvalOf([], [comment('ada', '2026-10-02T08:59:59Z')])?.state).toBe('outdated');
  });

  test('a comment is not taken to cover a head whose push time is unknown', () => {
    const verdicts = standingVerdicts([], [comment('ada', PUSHED_AT)], { sha: HEAD });
    expect(PullRequest.getApproval({ verdicts, headSha: HEAD })?.state).toBe('outdated');
  });

  test('the description says who approved, and that newer commits came after', () => {
    const outdated = approvalOf([], [comment('ada', '2026-10-02T08:00:00Z')]);
    expect(outdated && PullRequest.describeApproval(outdated)).toMatch(/^Approved, new commits since: ada, .*2026/);
  });
});
