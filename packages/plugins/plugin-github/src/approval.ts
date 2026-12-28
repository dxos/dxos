//
// Copyright 2026 DXOS.org
//

import { PullRequest } from '@dxos/types';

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

/** Start of every marker line. */
const MARKER_PREFIX = '<!-- dxos:approval ';

const COMMIT_MARKER = /^<!-- dxos:approval commit=([0-9a-f]{40}) -->$/;

const commitMarker = (commit: string) => `${MARKER_PREFIX}commit=${commit} -->`;

/**
 * Body of the fallback comment: the markers, the reviewer's own summary, and the standing text. The markers
 * come first, since only {@link leadingMarkers} count. `commit` is the head the reviewer
 * approved, which GitHub records for a review but not for a comment.
 */
export const approvalCommentBody = (body?: string, commit?: string): string =>
  [commit && commitMarker(commit), APPROVAL_MARKER, body?.trim(), APPROVAL_TEXT].filter(Boolean).join('\n\n');

/** The marker lines a comment starts with. Further down, one may be quoted or shown as code instead of used. */
const leadingMarkers = (body: string): string[] => {
  const lines = body.split(/\r?\n/).filter((line) => line.trim() !== '');
  const end = lines.findIndex((line) => !line.startsWith(MARKER_PREFIX));
  return (end === -1 ? lines : lines.slice(0, end)).map((line) => line.trimEnd());
};

/** Whether a comment records an approval: {@link APPROVAL_MARKER} is among the lines it starts with. */
export const isApprovalComment = (body: string): boolean => leadingMarkers(body).includes(APPROVAL_MARKER);

/** GitHub's `author_association` values of people who can write to the repository; anyone else can comment too. */
const WRITE_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/** What GitHub calls the account of a person. An approval by a bot is an agent's, which is what an approval guards against. */
const PERSON = 'User';

/** The verdict a review states, or undefined when it states none, is dismissed, or its author cannot write or is a bot that approves. */
const reviewVerdict = (review: GitHubApi.OpinionatedReview): PullRequest.Verdict | undefined => {
  const state =
    review.state === 'APPROVED' ? 'approved' : review.state === 'CHANGES_REQUESTED' ? 'changes_requested' : undefined;
  if (!state || !review.author || !review.submittedAt || !WRITE_ASSOCIATIONS.has(review.authorAssociation)) {
    return undefined;
  }
  if (state === 'approved' && review.author.__typename !== PERSON) {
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

const fromRestActor = (
  user: { login: string; type?: string | null } | null | undefined,
): GitHubApi.OpinionatedReview['author'] =>
  user ? { login: user.login, ...(user.type ? { __typename: user.type } : {}) } : null;

/** A REST review as GraphQL reports it, so both go through {@link reviewVerdict}. */
export const fromSubmittedReview = (
  review: GitHubApi.GitHubSubmittedReview | GitHubApi.GitHubReview,
): GitHubApi.OpinionatedReview => ({
  state: review.state,
  submittedAt: review.submitted_at ?? null,
  authorAssociation: review.author_association ?? '',
  author: fromRestActor(review.user),
  commit: review.commit_id ? { oid: review.commit_id } : null,
  url: review.html_url ?? '',
});

/**
 * A REST conversation comment as GraphQL reports it, so both go through {@link commentVerdict}. REST does
 * not name who edited a comment, so an edited one has no known editor.
 */
export const fromIssueComment = (comment: GitHubApi.GitHubComment): GitHubApi.ConversationComment => ({
  body: comment.body ?? '',
  createdAt: comment.created_at ?? '',
  authorAssociation: comment.author_association ?? '',
  author: fromRestActor(comment.user),
  url: comment.html_url ?? '',
  lastEditedAt: comment.updated_at && comment.updated_at !== comment.created_at ? comment.updated_at : null,
  editor: null,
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

/**
 * The approval a comment records, or undefined when it records none, its author is a bot or cannot write,
 * or someone else edited it. It approves the commit it names; without one, or with several, no one can
 * tell which commit it approves.
 */
const commentVerdict = (comment: GitHubApi.ConversationComment): PullRequest.Verdict | undefined => {
  if (
    comment.author?.__typename !== PERSON ||
    !WRITE_ASSOCIATIONS.has(comment.authorAssociation) ||
    !isApprovalComment(comment.body)
  ) {
    return undefined;
  }
  // Anyone who can write to the repository can edit another person's comment.
  if (comment.lastEditedAt && comment.editor?.login !== comment.author.login) {
    return undefined;
  }
  const [marker, ...others] = leadingMarkers(comment.body).filter((line) => line !== APPROVAL_MARKER);
  const commit = marker && others.length === 0 ? COMMIT_MARKER.exec(marker)?.[1] : undefined;
  return {
    login: comment.author.login,
    state: 'approved',
    at: comment.createdAt,
    ...(commit ? { commit } : {}),
    url: comment.url,
  };
};

/** Each person's newest verdict, oldest first. */
const latestVerdicts = (verdicts: readonly PullRequest.Verdict[]): PullRequest.Verdict[] => {
  const byLogin = new Map<string, PullRequest.Verdict>();
  for (const verdict of [...verdicts].sort((left, right) => Date.parse(left.at) - Date.parse(right.at))) {
    byLogin.delete(verdict.login);
    byLogin.set(verdict.login, verdict);
  }
  return [...byLogin.values()];
};

/**
 * Each person's standing verdict: their newest one, whether a review or an approval comment gave it. An
 * approval of the head loses its commit, and so is unconfirmed, where the base branch changed after it, or
 * where its author's review was dismissed: GitHub does not date that, so it may have come after a comment.
 */
export const standingVerdicts = (
  reviews: readonly GitHubApi.OpinionatedReview[],
  comments: readonly GitHubApi.ConversationComment[],
  { headSha, baseChangedAt }: { headSha?: string; baseChangedAt?: string } = {},
): PullRequest.Verdict[] => {
  const latest = latestOpinionated(reviews);
  const dismissed = new Set(
    latest.flatMap(({ state, author }) => (state === 'DISMISSED' && author ? [author.login] : [])),
  );
  // Comments go first, so a request for changes in the same second outweighs one.
  const verdicts = [...comments.map(commentVerdict), ...latest.map(reviewVerdict)];
  return latestVerdicts(verdicts.filter((verdict) => verdict !== undefined)).map((verdict) => {
    const { commit, ...rest } = verdict;
    const doubted =
      dismissed.has(verdict.login) ||
      (baseChangedAt !== undefined && !(Date.parse(verdict.at) > Date.parse(baseChangedAt)));
    return verdict.state === 'approved' && commit === headSha && doubted ? rest : verdict;
  });
};

const listed = <T>(connection: { readonly nodes: readonly (T | null)[] } | null | undefined): T[] =>
  (connection?.nodes ?? []).filter((node) => node !== null);

/** What people answered on a pull request, or undefined when its conversation was not read. */
export const pullRequestReviews = (detail: GitHubApi.PullRequestDetail): PullRequest.Reviews | undefined => {
  const { headRefOid: headSha, updatedAt, latestOpinionatedReviews, comments, baseChanges } = detail;
  return comments && updatedAt
    ? {
        updatedAt,
        verdicts: standingVerdicts(listed(latestOpinionatedReviews), listed(comments), {
          headSha,
          baseChangedAt: baseChanges?.nodes[0]?.createdAt,
        }),
      }
    : undefined;
};

/**
 * Whether the answer holds everything that could speak against an approval. Comments beyond the newest page
 * cannot: a comment only ever approves.
 */
const isConclusive = ({ latestOpinionatedReviews, reviewDecision, baseChanges }: GitHubApi.PullRequestDetail) => {
  const reviews = listed(latestOpinionatedReviews);
  // A token that cannot see private members reports them as outsiders, so their request may count. GitHub's own
  // decision tells when there is one; a bot is no member.
  const unplacedRequest = reviews.some(
    ({ state, author, authorAssociation }) =>
      state === 'CHANGES_REQUESTED' &&
      !WRITE_ASSOCIATIONS.has(authorAssociation) &&
      (reviewDecision ? reviewDecision === 'CHANGES_REQUESTED' : author?.__typename !== 'Bot'),
  );
  return (
    latestOpinionatedReviews?.pageInfo?.hasNextPage === false &&
    reviews.length === latestOpinionatedReviews.nodes.length &&
    reviews.every(({ author, submittedAt }) => author && submittedAt) &&
    !unplacedRequest &&
    baseChanges !== undefined &&
    baseChanges.nodes[0] !== null
  );
};

/**
 * Where a pull request stands by one answer of GitHub, and the only source of `approved`. `detail` must be a
 * single GraphQL response: a head and reviews from two requests could show an approval nobody gave.
 */
export const liveApproval = (detail: GitHubApi.PullRequestDetail): PullRequest.Approval | undefined => {
  const headSha = detail.headRefOid;
  const approval = PullRequest.getApproval({ reviews: pullRequestReviews(detail), headSha });
  return approval?.state === 'unconfirmed' &&
    isConclusive(detail) &&
    approval.verdicts.some(({ commit }) => commit === headSha)
    ? { ...approval, state: 'approved' }
    : approval;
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
