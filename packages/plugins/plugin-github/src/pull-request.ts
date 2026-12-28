//
// Copyright 2026 DXOS.org
//

import * as Predicate from 'effect/Predicate';

import { Obj } from '@dxos/echo';
import { type PullRequest } from '@dxos/types';

import { pullRequestReviews } from './approval.ts';
import { type PullRequestReference } from './github-link.ts';
import { type GitHubApi } from './services/index.ts';

/** Where a pull request lives on github.com, for a reference that carried no URL of its own. */
export const pullRequestUrl = ({ owner, repo, number }: PullRequestReference): string =>
  `https://github.com/${owner}/${repo}/pull/${number}`;

/** The state a REST payload reports. A closed draft is closed: GitHub leaves `draft` set on it. */
export const pullState = (pull: GitHubApi.GitHubPull): PullRequest.State =>
  // `merged_at` as well as `merged`: the list endpoints carry only the timestamp.
  pull.merged || pull.merged_at ? 'merged' : pull.state === 'closed' ? 'closed' : pull.draft ? 'draft' : 'open';

/**
 * GitHub's pull payload as the fields a local {@link PullRequest.PullRequest} holds.
 *
 * Shared by the link preview and the import command so the two cannot disagree about what a pull
 * request looks like once it is in a space.
 */
export const toPullRequestProps = (
  reference: PullRequestReference & { url?: string },
  pull: GitHubApi.GitHubPull,
): Obj.MakeProps<typeof PullRequest.PullRequest> => ({
  owner: reference.owner,
  repo: reference.repo,
  number: reference.number,
  title: pull.title,
  url: pull.html_url ?? reference.url ?? pullRequestUrl(reference),
  state: pullState(pull),
  author: pull.user?.login,
  description: pull.body || undefined,
  baseBranch: pull.base?.ref,
  headBranch: pull.head?.ref,
  headSha: pull.head?.sha,
  additions: pull.additions,
  deletions: pull.deletions,
  createdAt: pull.created_at ?? undefined,
  updatedAt: pull.updated_at ?? undefined,
});

/** Fields a re-sync may overwrite; the coordinates name the pull request and never drift. */
const SYNCED_FIELDS = [
  'title',
  'url',
  'state',
  'author',
  'description',
  'baseBranch',
  'headBranch',
  'headSha',
  'additions',
  'deletions',
  'checks',
  'reviewDecision',
  'reviews',
  'createdAt',
  'updatedAt',
] as const;

type SyncedField = (typeof SYNCED_FIELDS)[number];

/** Fields GitHub can empty, so `undefined` under one of these keys clears what is stored. */
const CLEARABLE_FIELDS: ReadonlySet<SyncedField> = new Set(['description', 'checks', 'reviewDecision']);

/**
 * What one answer from GitHub says of a pull request. A key left out was not asked for or not answered,
 * and leaves the stored value alone.
 */
export type PullRequestFields = Partial<Pick<PullRequest.PullRequest, SyncedField>>;

type MutableFields = { -readonly [Field in SyncedField]?: PullRequest.PullRequest[Field] };

/** The fields a REST pull payload answers for; it says nothing of checks or approvals. */
export const pullFields = (pull: GitHubApi.GitHubPull): PullRequestFields => ({
  title: pull.title,
  url: pull.html_url ?? undefined,
  state: pullState(pull),
  author: pull.user?.login,
  ...(pull.body !== undefined ? { description: pull.body || undefined } : {}),
  baseBranch: pull.base?.ref,
  headBranch: pull.head?.ref,
  headSha: pull.head?.sha,
  additions: pull.additions,
  deletions: pull.deletions,
  createdAt: pull.created_at ?? undefined,
  updatedAt: pull.updated_at ?? undefined,
});

/** GitHub's check rollup; `undefined` when the commit has no checks, so it never counts as pending. */
const toCheckState = (detail: GitHubApi.PullRequestDetail): PullRequest.CheckState | undefined => {
  switch (detail.statusCheckRollup?.state) {
    case 'SUCCESS':
      return 'success';
    case 'FAILURE':
    case 'ERROR':
      return 'failure';
    case 'PENDING':
    case 'EXPECTED':
      return 'pending';
    default:
      return undefined;
  }
};

const toReviewDecision = (detail: GitHubApi.PullRequestDetail): PullRequest.ReviewDecision | undefined => {
  switch (detail.reviewDecision) {
    case 'APPROVED':
      return 'approved';
    case 'CHANGES_REQUESTED':
      return 'changes_requested';
    case 'REVIEW_REQUIRED':
      return 'review_required';
    default:
      return undefined;
  }
};

/** The fields a GraphQL detail answers for; the reviews only when its conversation was read. */
export const detailFields = (detail: GitHubApi.PullRequestDetail): PullRequestFields => {
  const reviews = pullRequestReviews(detail);
  const state: PullRequest.State | undefined = detail.merged
    ? 'merged'
    : detail.state === 'CLOSED'
      ? 'closed'
      : detail.state === 'OPEN'
        ? detail.isDraft
          ? 'draft'
          : 'open'
        : undefined;
  return {
    title: detail.title,
    url: detail.url,
    state,
    author: detail.author?.login,
    ...(detail.body !== undefined ? { description: detail.body || undefined } : {}),
    baseBranch: detail.baseRefName,
    headBranch: detail.headRefName,
    headSha: detail.headRefOid,
    additions: detail.additions,
    deletions: detail.deletions,
    checks: toCheckState(detail),
    reviewDecision: toReviewDecision(detail),
    ...(reviews ? { reviews } : {}),
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
  };
};

/** `over` on top of `base`, except where it leaves a field unanswered: `undefined` answers only one GitHub can empty. */
export const mergePullRequestFields = (base: PullRequestFields, over: PullRequestFields): PullRequestFields => {
  const merged: MutableFields = { ...base };
  const copy = <Field extends SyncedField>(field: Field) => {
    if (field in over && (over[field] !== undefined || CLEARABLE_FIELDS.has(field))) {
      merged[field] = over[field];
    }
  };
  SYNCED_FIELDS.forEach(copy);
  return merged;
};

/** Whether a pull request is worked on, so whoever lands it goes by its approval. */
export const isInFlight = (state: PullRequest.State): boolean => state === 'open' || state === 'draft';

const isOlder = (left: string | undefined, right: string | undefined): boolean =>
  left !== undefined && right !== undefined && Date.parse(left) < Date.parse(right);

/** JSON with the keys of every record in order, since Automerge hands them back in another one than they were written. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, nested) =>
    Predicate.isObject(nested) && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([left], [right]) => (left < right ? -1 : 1)))
      : nested,
  );

/** Automerge hands records and lists back as proxies, so they are compared by content. */
const sameValue = (left: unknown, right: unknown): boolean =>
  left === right ||
  (Predicate.isObjectKeyword(left) && Predicate.isObjectKeyword(right) && canonical(left) === canonical(right));

/**
 * The fields where GitHub's answer differs from the stored pull request, so a re-sync writes only what
 * changed and an unchanged pull request costs no mutation. An answer older than what is stored, which a
 * slow request can bring after a newer one, changes nothing. The reviews are replaced whole, since only one
 * read of all of them can show an approval.
 */
export const pullRequestChanges = (
  pullRequest: PullRequest.PullRequest,
  fields: PullRequestFields,
): PullRequestFields => {
  if (isOlder(fields.updatedAt, pullRequest.updatedAt)) {
    return {};
  }
  const changes: MutableFields = {};
  const copy = <Field extends SyncedField>(field: Field) => {
    // REST and GraphQL spell a bot's login differently, and an author never changes.
    if (!(field in fields) || (field === 'author' && pullRequest.author !== undefined)) {
      return;
    }
    const value = fields[field];
    if ((value !== undefined || CLEARABLE_FIELDS.has(field)) && !sameValue(value, pullRequest[field])) {
      changes[field] = value;
    }
  };
  SYNCED_FIELDS.forEach(copy);
  // Checks belong to a commit: an answer that moves the head without its checks leaves none known.
  if (changes.headSha !== undefined && !('checks' in fields) && pullRequest.checks !== undefined) {
    changes.checks = undefined;
  }
  return changes;
};

/** Writes the {@link pullRequestChanges} and returns the names of the fields that changed. */
export const applyPullRequestFields = (pullRequest: PullRequest.PullRequest, fields: PullRequestFields): string[] => {
  const changes = pullRequestChanges(pullRequest, fields);
  const updated = Object.keys(changes);
  if (updated.length > 0) {
    Obj.update(pullRequest, (pullRequest) => {
      Object.assign(pullRequest, changes);
    });
  }
  return updated;
};

/**
 * The stored reviews after a read that could not see the conversation: an approval may have been withdrawn
 * without GitHub reporting any change, so they prove nothing until a read sees them again.
 */
export const unprovenReviews = ({ state, reviews }: PullRequest.PullRequest): Pick<PullRequestFields, 'reviews'> =>
  isInFlight(state) && reviews ? { reviews: { ...copyReviews(reviews), complete: false } } : {};

/** A copy free of the stored object, to put on another one. */
export const copyReviews = (reviews: PullRequest.Reviews) => ({
  ...reviews,
  verdicts: reviews.verdicts.map((verdict) => ({ ...verdict })),
});

/** GitHub reads owner and repository names without regard to letter case. */
export const samePullRequest = (left: PullRequestReference, right: PullRequestReference): boolean =>
  left.number === right.number &&
  left.owner.toLowerCase() === right.owner.toLowerCase() &&
  left.repo.toLowerCase() === right.repo.toLowerCase();

/** Of several stored objects for one pull request, the one GitHub's newest answer reached. */
export const newestPullRequest = (
  pullRequests: readonly PullRequest.PullRequest[],
): PullRequest.PullRequest | undefined =>
  pullRequests.reduce<PullRequest.PullRequest | undefined>(
    (newest, candidate) =>
      !newest || isOlder(newest.updatedAt ?? newest.createdAt ?? '1970-01-01', candidate.updatedAt)
        ? candidate
        : newest,
    undefined,
  );
