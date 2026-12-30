//
// Copyright 2026 DXOS.org
//

import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import type * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';

import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, Obj, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import { PullRequest, Repo } from '@dxos/types';

import { GitHubOperation } from '#types';

import { GitHubGraphQLError } from '../errors.ts';
import { isFileBinding } from '../file-sync/sync-files.ts';
import { type PullRequestReference } from '../github-link.ts';
import {
  type PullRequestFields,
  applyPullRequestFields,
  detailFields,
  isInFlight,
  pullFields,
  samePullRequest,
} from '../pull-request.ts';
import { GitHubApi } from '../services/index.ts';
import {
  type GitHubAccess,
  MAY_REFLECT_TOKEN_SCOPE,
  fetchPullRequestWithFallback,
  findPullRequests,
} from './pull-request.ts';

/** Single reads in flight at once, so a space with many does not burst GitHub's secondary rate limit. */
const FALLBACK_CONCURRENCY = 2;

/**
 * How often the space's refresh trigger polls its open pull requests: every 5 minutes, at one request
 * per repository, so even a busy space stays well inside GitHub's rate limit.
 */
export const REFRESH_CRON = '*/5 * * * *';

/** Legacy hourly schedule migrated forward when `ensureRefreshTrigger` runs. */
const LEGACY_REFRESH_CRON = '17 * * * *';

/** Period of {@link REFRESH_CRON} in milliseconds, shared by batch windowing and client-side polling. */
export const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

/** Conversations read in one request: comment bodies make an answer large. */
const CONVERSATION_BATCH_SIZE = 25;

/**
 * Whether the stored reviews may be out of date as of `updatedAt`. A settled pull request is not asked
 * about: its reviews were read when it settled, and one stored settled was never waiting on any.
 */
export const needsConversation = (
  pullRequests: readonly PullRequest.PullRequest[],
  updatedAt: string | undefined,
  open: boolean,
): boolean =>
  pullRequests.some(({ state, reviews }) => (open || isInFlight(state)) && reviews?.updatedAt !== updatedAt);

/** GitHub's answer for a read the token cannot make, which an anonymous one may still get. */
const mayReflectTokenScope = (error: unknown): boolean => {
  // GraphQL refuses with status 200, e.g. a token the organization's single sign-on does not accept.
  if (GitHubGraphQLError.is(error)) {
    return error.context.type === 'FORBIDDEN';
  }
  const status = GitHubApi.responseStatus(error);
  return status !== undefined && MAY_REFLECT_TOKEN_SCOPE.has(status);
};

const skipConversations = (repo: string, numbers: readonly number[], error: unknown) =>
  Effect.sync((): readonly GitHubApi.PullRequestDetail[] => {
    log.info('pull request conversations not read', { repo, numbers, error });
    return [];
  });

/** The details of one repository's pull requests by number; empty when the token does not reach it. */
const readDetails = Effect.fn('readDetails')(function* (
  owner: string,
  repo: string,
  pullRequests: readonly PullRequest.PullRequest[],
) {
  const details = new Map<number, GitHubApi.PullRequestDetail>();
  const read = (numbers: readonly number[], size: number, comments?: ReadonlySet<number>) =>
    Effect.gen(function* () {
      for (let offset = 0; offset < numbers.length; offset += size) {
        const batch = numbers.slice(offset, offset + size);
        const answer = GitHubApi.fetchPullRequestDetails(owner, repo, batch, { comments });
        // A conversation that cannot be read must not cost the state and checks the first pass found.
        const read = comments ? answer.pipe(Effect.catch((error) => skipConversations(repo, batch, error))) : answer;
        for (const detail of yield* read) {
          details.set(detail.number, detail);
        }
      }
    });

  const numbers = [...new Set(pullRequests.map(({ number }) => number))];
  yield* read(numbers, GitHubApi.PULL_REQUEST_BATCH_SIZE);
  // Comment bodies are most of an answer, so only the conversations that may have moved are read.
  const moved = [...details.values()].filter(({ number, updatedAt, state }) =>
    needsConversation(
      pullRequests.filter((pullRequest) => pullRequest.number === number),
      updatedAt,
      state === 'OPEN',
    ),
  );
  const movedNumbers = moved.map(({ number }) => number);
  yield* read(movedNumbers, CONVERSATION_BATCH_SIZE, new Set(movedNumbers));
  return details;
});

/** How one pull request's refresh ended: the names of the fields it changed, no answer from GitHub, or not its turn. */
export type RefreshOutcome =
  | { readonly status: 'read'; readonly updated: readonly string[] }
  | { readonly status: 'failed' }
  | { readonly status: 'skipped' };

/**
 * Re-read stored pull requests from GitHub and write back the fields that changed: what {@link selectRefresh}
 * picks for `window`, in one GraphQL request per repository and a second only where a conversation moved. One
 * the token cannot reach is read alone and anonymously, which gives its state but not its checks or approvals;
 * `fallbackLimit` bounds those. One that fails leaves the others refreshed, and one left out is `skipped`.
 */
export const refreshStoredPullRequests = Effect.fn('refreshStoredPullRequests')(function* (
  pullRequests: readonly PullRequest.PullRequest[],
  access: GitHubAccess,
  { window = 0, fallbackLimit = REFRESH_BATCH_SIZE }: { window?: number; fallbackLimit?: number } = {},
) {
  const outcomes: RefreshOutcome[] = [];
  const asked: PullRequest.PullRequest[] = [];
  // A space can store a pull request more than once, and the turn of closed ones may come for only one of them.
  const apply = (pullRequest: PullRequest.PullRequest, fields: PullRequestFields): RefreshOutcome => {
    const updated = applyPullRequestFields(pullRequest, fields);
    pullRequests
      .filter((other) => samePullRequest(other, pullRequest))
      .forEach((other) => applyPullRequestFields(other, fields));
    return { status: 'read', updated };
  };
  const unread: PullRequest.PullRequest[] = [];
  // Without a token the fallback picks from all of them: from an already picked slice it would never reach some.
  if (access.token === '') {
    unread.push(...pullRequests);
  }
  for (const group of access.token === '' ? [] : byRepository(selectRefresh(pullRequests, window))) {
    const [{ owner, repo }] = group;
    const details = yield* readDetails(owner, repo, group).pipe(
      Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token: access.token })),
      Effect.catchIf(mayReflectTokenScope, () => Effect.succeed(new Map<number, GitHubApi.PullRequestDetail>())),
      Effect.catch((error) =>
        Effect.sync(() => {
          log.warn('pull request refresh failed', { owner, repo, error });
          return undefined;
        }),
      ),
    );
    if (details?.size === 0) {
      // The token does not reach this repository, so the fallback picks from all of it, as without a token.
      unread.push(
        ...pullRequests.filter((other) => repositoryKey(other.owner, other.repo) === repositoryKey(owner, repo)),
      );
      continue;
    }
    for (const pullRequest of group) {
      const detail = details?.get(pullRequest.number);
      if (detail) {
        asked.push(pullRequest);
        outcomes.push(apply(pullRequest, detailFields(detail)));
      } else if (details) {
        unread.push(pullRequest);
      } else {
        asked.push(pullRequest);
        outcomes.push({ status: 'failed' });
      }
    }
  }

  const fallback = selectFallback(unread, window, fallbackLimit);
  const alone = yield* Effect.forEach(
    fallback,
    (pullRequest) =>
      fetchPullRequestWithFallback(pullRequest, access).pipe(
        Effect.map((pull) => apply(pullRequest, pullFields(pull))),
        Effect.catchDefect((cause) =>
          Effect.sync((): RefreshOutcome => {
            const { owner, repo, number } = pullRequest;
            log.warn('pull request refresh failed', { owner, repo, number, cause });
            return { status: 'failed' };
          }),
        ),
      ),
    { concurrency: FALLBACK_CONCURRENCY },
  );
  asked.push(...fallback);
  const skipped = pullRequests
    .filter((pullRequest) => !asked.some((other) => samePullRequest(other, pullRequest)))
    .map((): RefreshOutcome => ({ status: 'skipped' }));
  return [...outcomes, ...alone, ...skipped];
});

/**
 * Re-read one stored pull request from GitHub, its conversation included, and write back the fields that
 * changed. Falls back to an anonymous read, so a public pull request still refreshes behind a revoked
 * token. Every stored object of the pull request gets the answer; returns the names of the fields that
 * changed on the one given.
 */
export const refreshPullRequest = Effect.fn('refreshPullRequest')(function* (
  pullRequest: PullRequest.PullRequest,
  access: GitHubAccess,
) {
  const detail = yield* readPullRequestDetail(pullRequest, access);
  const fields = detail ? detailFields(detail) : pullFields(yield* fetchPullRequestWithFallback(pullRequest, access));
  const stored = yield* findPullRequests(pullRequest).pipe(Effect.orDie);
  stored.filter(({ id }) => id !== pullRequest.id).forEach((other) => applyPullRequestFields(other, fields));
  return applyPullRequestFields(pullRequest, fields);
});

/** Pull requests with their conversations, in one request per repository and {@link CONVERSATION_BATCH_SIZE}; ones out of the token's reach are left out. */
export const readConversations = Effect.fn('readConversations')(function* (
  references: readonly PullRequestReference[],
  { token }: GitHubAccess,
) {
  const found: { reference: PullRequestReference; detail: GitHubApi.PullRequestDetail }[] = [];
  if (token === '') {
    return found;
  }
  for (const group of byRepository(references)) {
    for (let offset = 0; offset < group.length; offset += CONVERSATION_BATCH_SIZE) {
      const batch = group.slice(offset, offset + CONVERSATION_BATCH_SIZE);
      const numbers = new Set(batch.map(({ number }) => number));
      const [{ owner, repo }] = batch;
      const details = yield* GitHubApi.fetchPullRequestDetails(owner, repo, [...numbers], { comments: numbers }).pipe(
        Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token })),
        // One repository out of reach must not cost the others their answer.
        Effect.catch((error) =>
          Effect.sync((): readonly GitHubApi.PullRequestDetail[] => {
            log.info('pull request lookup failed', { owner, repo, error });
            return [];
          }),
        ),
      );
      for (const detail of details) {
        found.push({ reference: { owner, repo, number: detail.number }, detail });
      }
    }
  }
  return found;
});

/** One pull request with its conversation in a single response, or undefined where GraphQL gives none and REST may. */
export const readPullRequestDetail = (
  { owner, repo, number }: PullRequestReference,
  { token }: GitHubAccess,
): Effect.Effect<GitHubApi.PullRequestDetail | undefined, never, HttpClient.HttpClient> =>
  token === ''
    ? Effect.succeed(undefined)
    : GitHubApi.fetchPullRequestDetails(owner, repo, [number], { comments: new Set([number]) }).pipe(
        Effect.map(([detail]) => detail),
        Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token })),
        Effect.catch((error) =>
          Effect.sync(() => {
            log.info('pull request not read over GraphQL', { owner, repo, number, error });
            return undefined;
          }),
        ),
      );

/** Code-unit order, so every peer and EDGE agree on it regardless of locale. */
const byId = (left: { id: string }, right: { id: string }): number =>
  left.id < right.id ? -1 : left.id > right.id ? 1 : 0;

/** Most pull requests one run reads one by one, so it stays within GitHub's rate limit and EDGE's subrequest budget. */
export const REFRESH_BATCH_SIZE = 20;

/**
 * The slice of `pullRequests` the run in window `window` refreshes: consecutive windows walk the list in
 * id order and wrap, so every pull request is refreshed once every `ceil(count / size)` runs without
 * storing a cursor.
 */
export const selectRefreshBatch = (
  pullRequests: readonly PullRequest.PullRequest[],
  window: number,
  size = REFRESH_BATCH_SIZE,
): PullRequest.PullRequest[] => {
  if (pullRequests.length <= size) {
    return [...pullRequests];
  }
  const ordered = [...pullRequests].sort(byId);
  const start = (window * size) % ordered.length;
  return Array.from({ length: size }, (_, index) => ordered[(start + index) % ordered.length]);
};

/** The space's pull requests GitHub may still change: a closed one can be reopened, a merged one is final. */
export const queryUnmergedPullRequests = () =>
  Database.query(Filter.type(PullRequest.PullRequest)).run.pipe(
    Effect.map((pullRequests) => pullRequests.filter(({ state }) => state !== 'merged')),
    Effect.orDie,
  );

const repositoryKey = (owner: string, repo: string) => `${owner}/${repo}`.toLowerCase();

const byRepository = <T extends PullRequestReference>(references: readonly T[]): T[][] => {
  const groups = new Map<string, T[]>();
  for (const reference of references) {
    const key = repositoryKey(reference.owner, reference.repo);
    groups.set(key, [...(groups.get(key) ?? []), reference]);
  }
  return [...groups.values()];
};

/** How long after its last successful run a binding still counts as polling: several of its intervals. */
const BINDING_LIVE_MS = 15 * 60 * 1000;

/**
 * Whether the binding polls its repository's pull requests now. One that syncs files never does, and one
 * that fails or stopped running leaves them to the refresh until it recovers.
 */
const isPolling = (binding: Cursor.ExternalCursor, now: number): boolean =>
  !isFileBinding(binding) &&
  binding.lastError === undefined &&
  binding.lastTick !== undefined &&
  now - Date.parse(binding.lastTick) < BINDING_LIVE_MS;

/** The {@link repositoryKey} of every repository a sync binding polls. */
const polledRepositories = () =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const cursors = yield* Database.query(Filter.type(Cursor.Cursor)).run;
    const keys = new Set<string>();
    for (const cursor of cursors) {
      if (Cursor.isExternal(cursor) && isPolling(cursor, now)) {
        const target = yield* Database.load(cursor.spec.target).pipe(Effect.orElseSucceed(() => undefined));
        if (Repo.instanceOf(target)) {
          keys.add(repositoryKey(target.owner, target.name));
        }
      }
    }
    return keys;
  }).pipe(Effect.orDie);

/** The unmerged pull requests no binding polls, which are the refresh's to keep current. */
export const queryUnpolledPullRequests = () =>
  Effect.gen(function* () {
    const polled = yield* polledRepositories();
    const unmerged = yield* queryUnmergedPullRequests();
    return unmerged.filter(({ owner, repo }) => !polled.has(repositoryKey(owner, repo)));
  });

/** Closed pull requests one run looks at for a reopening, beside every open one. */
const CLOSED_BATCH_SIZE = 50;

/** What the run in window `window` refreshes: every open pull request, and a rotating slice of the closed ones. */
export const selectRefresh = (
  pullRequests: readonly PullRequest.PullRequest[],
  window: number,
): PullRequest.PullRequest[] => [
  ...pullRequests.filter(({ state }) => isInFlight(state)),
  ...selectRefreshBatch(
    pullRequests.filter(({ state }) => !isInFlight(state)),
    window,
    CLOSED_BATCH_SIZE,
  ),
];

/** Closed pull requests a run that reads one by one keeps room for, so that open ones never crowd them out. */
const CLOSED_FALLBACK_SIZE = 5;

/** What a run that reads one by one takes: at most `limit`, open and closed ones each in their own turn. */
export const selectFallback = (
  pullRequests: readonly PullRequest.PullRequest[],
  window: number,
  limit = REFRESH_BATCH_SIZE,
): PullRequest.PullRequest[] => {
  const open = pullRequests.filter(({ state }) => isInFlight(state));
  const closed = pullRequests.filter(({ state }) => !isInFlight(state));
  const closedSize = Math.min(closed.length, Math.max(limit - open.length, CLOSED_FALLBACK_SIZE));
  return [...selectRefreshBatch(open, window, limit - closedSize), ...selectRefreshBatch(closed, window, closedSize)];
};

const isRefreshTrigger = (trigger: Trigger.Trigger): boolean =>
  trigger.runnable?.uri === GitHubOperation.RefreshPullRequests.meta.key.toString();

/**
 * Give the space its one pull-request refresh trigger, unless it has one already — including one the
 * user disabled, which stays disabled.
 *
 * Peers that race to create it each add their own, so every caller converges on the same keeper (the
 * lowest id) and removes the rest. The trigger runs on EDGE, so pull requests keep refreshing while no
 * client has the space open.
 */
export const ensureRefreshTrigger = Effect.fn('ensureRefreshTrigger')(function* () {
  const triggers = yield* Database.query(Filter.type(Trigger.Trigger)).run.pipe(Effect.orDie);
  const [keeper, ...duplicates] = triggers.filter(isRefreshTrigger).sort(byId);
  for (const duplicate of duplicates) {
    yield* Database.remove(duplicate);
  }
  if (keeper) {
    if (keeper.spec?.kind === 'timer' && keeper.spec.cron === LEGACY_REFRESH_CRON) {
      Obj.update(keeper, (keeper) => {
        keeper.spec = Trigger.specTimer(REFRESH_CRON);
      });
    }
    return keeper;
  }

  return yield* Database.add(
    Trigger.make({
      enabled: true,
      remote: true,
      spec: Trigger.specTimer(REFRESH_CRON),
      // Statically defined in the registry, so referred to by key rather than copied into the space.
      runnable: Ref.fromURI(GitHubOperation.RefreshPullRequests.meta.key),
      input: {},
    }),
  );
});
