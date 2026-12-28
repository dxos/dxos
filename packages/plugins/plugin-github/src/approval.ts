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

/** Start of every commit marker, so one that names no whole commit is told from a comment without one. */
const COMMIT_MARKER_PREFIX = '<!-- dxos:approval commit=';

const COMMIT_MARKER = /^<!-- dxos:approval commit=([0-9a-f]{40}) -->$/;

const commitMarker = (commit: string) => `${COMMIT_MARKER_PREFIX}${commit} -->`;

/**
 * Body of the fallback comment: the markers, the reviewer's own summary, and the standing text. The markers
 * come first, so that no open code block in the summary takes them in. `commit` is the head the reviewer
 * approved, which GitHub records for a review but not for a comment.
 */
export const approvalCommentBody = (body?: string, commit?: string): string =>
  [commit && commitMarker(commit), APPROVAL_MARKER, body?.trim(), APPROVAL_TEXT].filter(Boolean).join('\n\n');

/**
 * The lines a comment says itself. A quoted or indented line keeps what precedes it, so it equals no
 * marker, and code is dropped here: all are how someone shows the marker rather than uses it.
 */
const ownLines = (body: string): string[] => {
  const lines: string[] = [];
  let fence: string | undefined;
  for (const line of body.split(/\r?\n/)) {
    const [, marker, info = ''] = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (fence) {
      // A fence with text after it opens a block and closes none.
      if (marker?.startsWith(fence) && info.trim() === '') {
        fence = undefined;
      }
    } else if (marker) {
      fence = marker;
    } else {
      lines.push(line.trimEnd());
    }
  }
  return lines;
};

/** Whether a comment body records an approval: it holds {@link APPROVAL_MARKER} on a line of its own, not quoted or as code. */
export const isApprovalComment = (body: string): boolean => ownLines(body).includes(APPROVAL_MARKER);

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
  const [marker, ...others] = new Set(ownLines(comment.body).filter((line) => line.startsWith(COMMIT_MARKER_PREFIX)));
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

/**
 * What people answered on a pull request, with the head commit it was read at, or undefined when its
 * conversation was not read. It is complete when nothing that could speak against an approval is missing.
 */
export const pullRequestReviews = (detail: GitHubApi.PullRequestDetail): PullRequest.Reviews | undefined => {
  const { headRefOid: headSha, updatedAt, reviewDecision, latestOpinionatedReviews, comments, baseChanges } = detail;
  if (!comments || !updatedAt) {
    return undefined;
  }
  const reviews = (latestOpinionatedReviews?.nodes ?? []).filter((review) => review !== null);
  const posted = comments.nodes.filter((comment) => comment !== null);
  const [baseChange] = baseChanges?.nodes ?? [];
  // A token that cannot see private members reports them as outsiders, so their request may count. GitHub's own
  // decision tells when there is one; a bot is no member.
  const unplacedRequest = reviews.some(
    ({ state, author, authorAssociation }) =>
      state === 'CHANGES_REQUESTED' &&
      !WRITE_ASSOCIATIONS.has(authorAssociation) &&
      (reviewDecision ? reviewDecision === 'CHANGES_REQUESTED' : author?.__typename !== 'Bot'),
  );
  return {
    headSha,
    updatedAt,
    complete:
      latestOpinionatedReviews?.pageInfo?.hasNextPage === false &&
      reviews.length === latestOpinionatedReviews.nodes.length &&
      reviews.every(({ author, submittedAt }) => author && submittedAt) &&
      !unplacedRequest &&
      !comments.pageInfo.hasPreviousPage &&
      posted.length === comments.nodes.length &&
      posted.every(({ author, body }) => author || !isApprovalComment(body)) &&
      baseChanges !== undefined &&
      baseChange !== null,
    verdicts: standingVerdicts(reviews, posted, { headSha, baseChangedAt: baseChange?.createdAt }),
  };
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
