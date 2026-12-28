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
 * Body of the fallback comment: the reviewer's own summary, the standing text, and the marker. `commit`
 * is the head the reviewer approved, which GitHub records for a review but not for a comment.
 */
export const approvalCommentBody = (body?: string, commit?: string): string =>
  [body?.trim(), APPROVAL_TEXT, commit && commitMarker(commit), APPROVAL_MARKER].filter(Boolean).join('\n\n');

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
export const reviewVerdict = (review: GitHubApi.OpinionatedReview): PullRequest.Verdict | undefined => {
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
 * Whether someone asks for changes whom GitHub does not report as able to write. A token that cannot see
 * private members of the organization gets that for them, so the request may be one that counts.
 */
export const hasUnrecognizedRequest = (reviews: readonly GitHubApi.OpinionatedReview[]): boolean =>
  latestOpinionated(reviews).some(
    ({ state, authorAssociation }) => state === 'CHANGES_REQUESTED' && !WRITE_ASSOCIATIONS.has(authorAssociation),
  );

/**
 * Each person's standing verdict: their newest one, whether a review or an approval comment gave it. A
 * dismissed review takes back what its author said before it, comments included. An approval of the head
 * that something may speak against is unconfirmed.
 */
export const standingVerdicts = (
  reviews: readonly GitHubApi.OpinionatedReview[],
  comments: readonly GitHubApi.ConversationComment[],
  head?: Head,
): PullRequest.Verdict[] => {
  const latest = latestOpinionated(reviews);
  const dismissedAt = new Map(
    latest.flatMap(({ state, author, submittedAt }): [string, string][] =>
      state === 'DISMISSED' && author && submittedAt ? [[author.login, submittedAt]] : [],
    ),
  );
  const doubted = ({ state, at, commit }: PullRequest.Verdict): boolean =>
    head !== undefined &&
    state === 'approved' &&
    commit === head.sha &&
    (!head.complete || (head.baseChangedAt !== undefined && !isAfter(at, head.baseChangedAt)));
  return latestVerdicts(
    [
      // Comments go first, so a request for changes in the same second outweighs one.
      ...comments
        .map((comment) => commentVerdict(comment, head))
        .filter((verdict) => {
          const dismissed = verdict && dismissedAt.get(verdict.login);
          return !dismissed || isAfter(verdict.at, dismissed);
        }),
      ...latest.map(reviewVerdict),
    ].filter((verdict) => verdict !== undefined),
  ).map((verdict) => {
    const { commit: _commit, ...rest } = verdict;
    return doubted(verdict) ? { ...rest, unconfirmed: true } : verdict;
  });
};

/** Whether `left` is later than `right`; a time that does not parse is not. */
const isAfter = (left: string, right: string): boolean => Date.parse(left) > Date.parse(right);

/** What an approval is measured against. */
export type Head = {
  sha: string;
  /** When the commit became the head of the pull request; unknown when nothing proves it. */
  pushedAt?: string;
  /** When the pull request last got another base branch. */
  baseChangedAt?: string;
  /** Whether everything that could speak against an approval was read. */
  complete: boolean;
};

/**
 * The approval a comment records, or undefined when it records none, its author is a bot or cannot
 * write, or someone else edited it. One that names no commit approves `head` when it was posted after the
 * push and an unknown older one otherwise; when the push is not dated, it is unconfirmed.
 */
export const commentVerdict = (
  comment: GitHubApi.ConversationComment,
  head?: Head,
): PullRequest.Verdict | undefined => {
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
  // Markers that name no whole commit, or several, leave it unknown which one was approved.
  const [marker, ...others] = new Set(ownLines(comment.body).filter((line) => line.startsWith(COMMIT_MARKER_PREFIX)));
  const named = marker && others.length === 0 ? COMMIT_MARKER.exec(marker)?.[1] : undefined;
  const pushed = marker === undefined ? head?.pushedAt : undefined;
  const commit = pushed && isAfter(comment.createdAt, pushed) ? head?.sha : named;
  return {
    login: comment.author.login,
    state: 'approved',
    at: comment.createdAt,
    ...(commit ? { commit } : pushed ? {} : { unconfirmed: true }),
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

/** The earliest or latest of some times. */
const extreme = (times: readonly string[], order: 1 | -1): string | undefined =>
  [...times].sort((left, right) => order * (Date.parse(left) - Date.parse(right))).at(0);

/** The time of the newest of some timeline events, or undefined for either none or, with `known` false, no answer. */
const newestEvent = (events: GitHubApi.PullRequestDetail['baseChanges']): { known: boolean; at?: string } => {
  const event = events?.nodes.at(-1);
  return { known: events !== undefined && event !== null, at: event?.createdAt };
};

/**
 * When the head commit became the head, or undefined where nothing proves it. Its first check suite on the
 * head branch dates a push; its commit date alone does not, since whoever commits chooses it. A force-push
 * can bring back a commit whose checks are old, so the newest one counts too.
 */
const pushedAt = (detail: GitHubApi.PullRequestDetail): string | undefined => {
  const commit = detail.commits?.nodes.at(-1)?.commit;
  const forcePush = newestEvent(detail.forcePushes);
  if (!commit || commit.oid !== detail.headRefOid || !forcePush.known) {
    return undefined;
  }
  // GitHub forgets a suite's branch once that is deleted, as it is after a merge.
  const settled = detail.merged || detail.state === 'CLOSED';
  const suites = (commit.checkSuites?.nodes ?? []).flatMap((suite) =>
    suite && (suite.branch ? suite.branch.name === detail.headRefName : settled) ? [suite.createdAt] : [],
  );
  const checked = extreme(suites, 1);
  return checked && extreme([checked, commit.committedDate, ...(forcePush.at ? [forcePush.at] : [])], -1);
};

/** The standing verdicts of a pull request, and whether everything that could speak against them was read. */
export type PullRequestVerdicts = { verdicts: PullRequest.Verdict[]; complete: boolean };

/** Each person's standing verdict on a pull request, or undefined when its conversation was not read. */
export const pullRequestVerdicts = (detail: GitHubApi.PullRequestDetail): PullRequestVerdicts | undefined => {
  if (!detail.comments) {
    return undefined;
  }
  const { nodes = [], pageInfo } = detail.latestOpinionatedReviews ?? {};
  const reviews = nodes.filter((review) => review !== null);
  const baseChange = newestEvent(detail.baseChanges);
  const complete =
    baseChange.known &&
    // A review that is missing may be the one that asks for changes.
    pageInfo?.hasNextPage === false &&
    reviews.length === nodes.length &&
    !(detail.reviewDecision === 'CHANGES_REQUESTED' && hasUnrecognizedRequest(reviews));
  const verdicts = standingVerdicts(
    reviews,
    detail.comments.nodes.filter((comment) => comment !== null),
    { sha: detail.headRefOid, pushedAt: pushedAt(detail), baseChangedAt: baseChange.at, complete },
  );
  return { verdicts, complete };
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
