//
// Copyright 2026 DXOS.org
//

import { type PullRequest } from '@dxos/types';

import { GitHubApi } from './services/index.ts';

/**
 * Machine-readable marker carried by an approval posted as a comment.
 *
 * An HTML comment renders as nothing on GitHub, so the marker is invisible to a human reader while
 * remaining an exact string for an agent polling the conversation — which is the point: a comment
 * fallback has to be as detectable as the review state it stands in for.
 */
export const APPROVAL_MARKER = '<!-- dxos:approval state=approved -->';

/** Prose shown above the marker; states why the approval is a comment rather than a review. */
const APPROVAL_TEXT =
  'Approved — good to land.\n\n' +
  '_GitHub declined an approving review from this connection (a pull request cannot be approved by ' +
  'its own author, and some tokens carry no review permission), so the approval is recorded here._';

const commitMarker = (commit: string) => `<!-- dxos:approval commit=${commit} -->`;

const COMMIT_MARKER = /^<!-- dxos:approval commit=([0-9a-f]{40}) -->$/;

/**
 * Body of the fallback comment: the reviewer's own summary, the standing text, and the marker. `commit`
 * is the head the reviewer approved, which GitHub records for a review but not for a comment.
 */
export const approvalCommentBody = (body?: string, commit?: string): string =>
  [body?.trim(), APPROVAL_TEXT, commit && commitMarker(commit), APPROVAL_MARKER].filter(Boolean).join('\n\n');

/**
 * The lines a comment says itself. A quoted line keeps its `>`, so it equals no marker, but code is
 * dropped here: both are how someone shows the marker rather than uses it.
 */
const ownLines = (body: string): string[] => {
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of body.split(/\r?\n/)) {
    const [, marker] = /^ {0,3}(`{3,}|~{3,})/.exec(line) ?? [];
    if (fence) {
      if (marker?.startsWith(fence)) {
        fence = undefined;
      }
    } else if (marker) {
      fence = marker;
    } else if (!/^( {4}|\t)/.test(line)) {
      lines.push(line.trim());
    }
  }
  return lines;
};

/** Whether a comment body records an approval: it holds {@link APPROVAL_MARKER} on a line of its own, not quoted or as code. */
export const isApprovalComment = (body: string): boolean => ownLines(body).includes(APPROVAL_MARKER);

/** GitHub's `author_association` values of people who can write to the repository; anyone else can comment too. */
const WRITE_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/** The verdict a review states, or undefined when it states none, is dismissed, or its author cannot write. */
export const reviewVerdict = (review: GitHubApi.OpinionatedReview): PullRequest.Verdict | undefined => {
  const state =
    review.state === 'APPROVED' ? 'approved' : review.state === 'CHANGES_REQUESTED' ? 'changes_requested' : undefined;
  if (!state || !review.author || !review.submittedAt || !WRITE_ASSOCIATIONS.has(review.authorAssociation)) {
    return undefined;
  }
  return {
    login: review.author.login,
    state,
    at: review.submittedAt,
    ...(review.commit ? { commit: review.commit.oid } : {}),
    url: review.url,
  };
};

/** A REST review as GraphQL reports it, so both go through {@link reviewVerdict}. */
export const fromSubmittedReview = (
  review: GitHubApi.GitHubSubmittedReview | GitHubApi.GitHubReview,
): GitHubApi.OpinionatedReview => ({
  state: review.state,
  submittedAt: review.submitted_at ?? null,
  authorAssociation: review.author_association ?? '',
  author: review.user ? { login: review.user.login } : null,
  commit: review.commit_id ? { oid: review.commit_id } : null,
  url: review.html_url ?? '',
});

/** A REST conversation comment as GraphQL reports it, so both go through {@link commentVerdict}. */
export const fromIssueComment = (comment: GitHubApi.GitHubComment): GitHubApi.ConversationComment => ({
  body: comment.body ?? '',
  createdAt: comment.created_at ?? '',
  authorAssociation: comment.author_association ?? '',
  author: comment.user ? { login: comment.user.login } : null,
  url: comment.html_url ?? '',
});

const OPINIONATED = new Set(['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED']);

/** Each reviewer's newest opinionated review, which is what GraphQL calls `latestOpinionatedReviews`. */
const latestOpinionated = (reviews: readonly GitHubApi.OpinionatedReview[]): GitHubApi.OpinionatedReview[] => {
  const byLogin = new Map<string, GitHubApi.OpinionatedReview>();
  for (const review of reviews) {
    if (review.author && OPINIONATED.has(review.state)) {
      byLogin.set(review.author.login, review);
    }
  }
  return [...byLogin.values()];
};

/** Each person's standing verdict: their newest one, whether a review or an approval comment gave it. */
export const standingVerdicts = (
  reviews: readonly GitHubApi.OpinionatedReview[],
  comments: readonly GitHubApi.ConversationComment[],
  head?: Head,
): PullRequest.Verdict[] =>
  latestVerdicts(
    [
      ...latestOpinionated(reviews).map(reviewVerdict),
      ...comments.map((comment) => commentVerdict(comment, head)),
    ].filter((verdict) => verdict !== undefined),
  );

/** The head commit an undated approval is measured against, and when it was pushed. */
export type Head = { sha: string; pushedAt?: string };

/**
 * The approval a comment records, or undefined when it records none or its author cannot write. One
 * that names no commit approves `head` when it was posted after the push, and an unknown older one otherwise.
 */
export const commentVerdict = (
  comment: GitHubApi.ConversationComment,
  head?: Head,
): PullRequest.Verdict | undefined => {
  if (!comment.author || !WRITE_ASSOCIATIONS.has(comment.authorAssociation) || !isApprovalComment(comment.body)) {
    return undefined;
  }
  const named = ownLines(comment.body)
    .map((line) => COMMIT_MARKER.exec(line)?.[1])
    .find((commit) => commit !== undefined);
  const covers = head?.pushedAt !== undefined && Date.parse(comment.createdAt) >= Date.parse(head.pushedAt);
  const commit = named ?? (covers ? head?.sha : undefined);
  return {
    login: comment.author.login,
    state: 'approved',
    at: comment.createdAt,
    ...(commit ? { commit } : {}),
    url: comment.url,
  };
};

/** Each person's newest verdict, oldest first. */
export const latestVerdicts = (verdicts: readonly PullRequest.Verdict[]): PullRequest.Verdict[] => {
  const byLogin = new Map<string, PullRequest.Verdict>();
  for (const verdict of [...verdicts].sort((left, right) => Date.parse(left.at) - Date.parse(right.at))) {
    byLogin.delete(verdict.login);
    byLogin.set(verdict.login, verdict);
  }
  return [...byLogin.values()];
};

/** When the head commit reached GitHub: the later of its commit date and its first check suite. */
const pushedAt = ({ commits }: GitHubApi.PullRequestDetail): string | undefined => {
  const commit = commits?.nodes.at(-1)?.commit;
  const suite = commit?.checkSuites?.nodes.at(0)?.createdAt;
  return commit && suite && Date.parse(suite) > Date.parse(commit.committedDate) ? suite : commit?.committedDate;
};

/** Each person's standing verdict on a pull request, or undefined when its conversation was not read. */
export const pullRequestVerdicts = (detail: GitHubApi.PullRequestDetail): PullRequest.Verdict[] | undefined => {
  if (!detail.comments) {
    return undefined;
  }
  return standingVerdicts(
    (detail.latestOpinionatedReviews?.nodes ?? []).filter((review) => review !== null),
    detail.comments.nodes.filter((comment) => comment !== null),
    { sha: detail.headRefOid, pushedAt: pushedAt(detail) },
  );
};

/**
 * Whether an approving review failed for a reason a comment can stand in for.
 *
 * `422` is GitHub's answer to approving one's own pull request, `403` to a token without review
 * permission on the repository. Anything else (a rejected credential, a deleted pull request, a
 * network fault) is a real failure and must surface rather than turn into a comment.
 */
export const isApprovalRefused = (error: unknown): boolean => {
  const status = GitHubApi.responseStatus(error);
  return status === 403 || status === 422;
};
