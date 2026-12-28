//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import type * as Credential from '@dxos/compute/Credential';
import { Database, Filter, Obj, type Ref } from '@dxos/echo';
import { type AccessToken, Connection } from '@dxos/link';
import { log } from '@dxos/log';
import { PullRequest } from '@dxos/types';

import { type GitHubOperation } from '#types';

import { GITHUB_CONNECTOR_IDS } from '../constants.ts';
import { GitHubPullRequestUnstoredError, GitHubRepoInaccessibleError, connectionUnavailable } from '../errors.ts';
import { type PullRequestReference } from '../github-link.ts';
import { samePullRequest } from '../pull-request.ts';
import { GitHubApi } from '../services/index.ts';

/** The space's GitHub connections with their tokens, in query order; one whose token object is gone has none. */
const githubConnections = () =>
  Effect.gen(function* () {
    const connections = yield* Database.query(Filter.type(Connection.Connection)).run;
    return yield* Effect.forEach(
      connections.filter(({ connectorId }) => connectorId && GITHUB_CONNECTOR_IDS.includes(connectorId)),
      (connection) =>
        Database.load(Connection.getAccessToken(connection)).pipe(
          Effect.orElseSucceed(() => undefined),
          Effect.map((accessToken) => ({ connection, accessToken })),
        ),
    );
  });

/** The GitHub connection reads are sent with: the first one holding a token. */
export const githubConnection = (): Effect.Effect<
  { connection: Connection.Connection; accessToken: AccessToken.AccessToken } | undefined,
  never,
  Database.Service
> =>
  Effect.map(githubConnections(), (connections) => {
    // A connection left behind by a deleted token must not cost the space its other connections.
    for (const { connection, accessToken } of connections) {
      if (accessToken?.token) {
        return { connection, accessToken };
      }
    }
    return undefined;
  });

/**
 * The GitHub connection writes are sent with: the first one, whether or not its token can be used, since
 * another one would act as someone else. Shared by the handlers and by the UI that sends the user to
 * reconnect after a failed write, so both name the same connection.
 */
export const githubWriteConnection = () => Effect.map(githubConnections(), (connections) => connections.at(0));

/**
 * How a read reaches GitHub for the space: the token of {@link githubConnection}, empty for anonymous
 * (which reaches any public pull request), and whether the space has a connection at all, since one
 * whose token cannot be resolved is fixed by reconnecting, not connecting.
 */
export type GitHubAccess = { token: string; connected: boolean };

export const githubAccess = (): Effect.Effect<GitHubAccess, never, Database.Service | Credential.CredentialsService> =>
  Effect.flatMap(githubConnection(), (selected) =>
    selected
      ? GitHubApi.resolveToken(selected.accessToken).pipe(
          Effect.map((token): GitHubAccess => ({ token, connected: true })),
          Effect.catchTag('GitHubConnectionUnavailableError', (error) =>
            Effect.sync((): GitHubAccess => {
              log.info('github connection token unavailable; reading anonymously', { error });
              return { token: '', connected: true };
            }),
          ),
        )
      : Effect.succeed<GitHubAccess>({ token: '', connected: false }),
  );

/**
 * Statuses that may report the token's reach rather than the repository's absence, and so are worth
 * a second, anonymous attempt.
 *
 * 404 is the load-bearing one. GitHub answers 404 rather than 403 wherever a credential lacks access,
 * so as not to confirm what it cannot show, and a GitHub App user-to-server token — what this
 * connector holds — reaches only the repositories the App is installed on. A public repository the
 * App was never installed on therefore reads as absent. (A fine-grained PAT would not behave this
 * way: those carry read access to every public repository regardless of their selection.)
 *
 * Whatever produced it, the rule is the same: a status that a credential could have caused says
 * nothing about what an anonymous reader can see, and only the anonymous request settles it.
 */
export const MAY_REFLECT_TOKEN_SCOPE = new Set([401, 403, 404]);

/**
 * The pull request as the space's GitHub connection, falling back to an anonymous read whenever the
 * stored token is what stood in the way.
 *
 * A public pull request must never fail because of a credential. Three separate conditions make one
 * look unreachable — a revoked token (401), a suspended or SSO-blocked one (403), and a repository
 * outside the App installation the token belongs to (404) — and the anonymous retry, which is the
 * same request a space with no connection would make, resolves all three. The cost is one extra
 * request on a pull request that genuinely does not exist.
 *
 * `fetch` is injected so the fallback can be exercised without an HTTP client.
 */
export const fetchPullRequestWithFallback = (
  { owner, repo, number }: PullRequestReference,
  { token, connected }: GitHubAccess,
  fetch: (
    owner: string,
    repo: string,
    number: number,
  ) => GitHubApi.GitHubEffect<GitHubApi.GitHubPull> = GitHubApi.fetchPullRequest,
) => readWithFallback({ owner, repo, number }, { token, connected }, fetch(owner, repo, number));

/** {@link fetchPullRequestWithFallback} for any read of a pull request: all of it runs with the token, or all without. */
export const readWithFallback = <T>(
  { owner, repo, number }: PullRequestReference,
  { token, connected }: GitHubAccess,
  read: GitHubApi.GitHubEffect<T>,
) =>
  // Suspended so each run starts with its own `tokenStatus`, which the fallback sets as it runs.
  Effect.suspend(() => {
    const fetchAs = (token: string) => read.pipe(Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token })));

    // What the authenticated attempt answered, kept so a rejected credential (401) can be told from a
    // repository the credential simply does not reach (403/404) once the retry has also failed.
    let tokenStatus: number | undefined;

    return fetchAs(token).pipe(
      Effect.catchIf(
        (error) => {
          const status = GitHubApi.responseStatus(error);
          return token !== '' && status !== undefined && MAY_REFLECT_TOKEN_SCOPE.has(status);
        },
        (error) => {
          tokenStatus = GitHubApi.responseStatus(error);
          return fetchAs('');
        },
      ),
      // Out of reach anonymously too (GitHub answers 404 for a private repository seen without
      // credentials): a typed failure lets the dialog name the connection rather than the reference.
      Effect.catchIf(
        (error) => {
          const status = GitHubApi.responseStatus(error);
          return status !== undefined && MAY_REFLECT_TOKEN_SCOPE.has(status);
        },
        (error) =>
          Effect.die(
            new GitHubRepoInaccessibleError({
              context: {
                owner,
                repo,
                number,
                status: GitHubApi.responseStatus(error),
                connected,
                // A connection with no token to try, which reconnecting fixes like a rejected one.
                tokenUnavailable: connected && token === '',
                tokenStatus,
              },
            }),
          ),
      ),
      Effect.orDie,
    );
  });

/** {@link githubAccess} as credentials for a read, which goes anonymous when the token cannot be resolved. */
export const githubReadCredentials = () =>
  Effect.map(githubAccess(), ({ token }) => Layer.succeed(GitHubApi.GitHubCredentials, { token }));

/**
 * The token of {@link githubWriteConnection} as credentials for a write, which has no anonymous fallback:
 * one that is gone or cannot be resolved fails it, in a way the UI names as the connection to fix.
 */
export const githubWriteCredentials = () =>
  Effect.flatMap(githubWriteConnection(), (selected) =>
    (!selected
      ? Effect.succeed('')
      : selected.accessToken?.token
        ? GitHubApi.resolveToken(selected.accessToken)
        : Effect.fail(connectionUnavailable())
    ).pipe(Effect.map((token) => Layer.succeed(GitHubApi.GitHubCredentials, { token }))),
  );

/**
 * The stored pull request behind an operation's input, and its database.
 *
 * The invoker carries no database resolver, so handlers derive one from the pull request itself, loading
 * it when the ref arrived unloaded; a preview card's in-memory pull request has none and cannot be acted on.
 */
export const resolvePullRequest = (ref: Ref.Ref<PullRequest.PullRequest>) =>
  Effect.gen(function* () {
    // A ref decoded from an operation's input is bound but not loaded; `load` resolves at once when it is.
    const pullRequest = yield* Database.load(ref).pipe(Effect.orElseSucceed(() => undefined));
    const db = pullRequest ? Obj.getDatabase(pullRequest) : undefined;
    if (!pullRequest || !db) {
      return yield* Effect.die(new GitHubPullRequestUnstoredError());
    }
    return { pullRequest, db };
  });

// `stale` is a completed run GitHub never re-ran, which branch protection does not count as passing.
const FAILED_CONCLUSIONS = new Set([
  'failure',
  'cancelled',
  'timed_out',
  'action_required',
  'startup_failure',
  'stale',
]);

/** One check run as the article lists it: its outcome folded the way {@link summarizeCheckRuns} counts it. */
export const toCheckRun = (run: GitHubApi.GitHubCheckRun): GitHubOperation.CheckRun => {
  const outcome: GitHubOperation.CheckOutcome =
    run.status !== 'completed'
      ? 'pending'
      : run.conclusion && FAILED_CONCLUSIONS.has(run.conclusion)
        ? 'failure'
        : run.conclusion === 'skipped'
          ? 'skipped'
          : run.conclusion === 'neutral'
            ? 'neutral'
            : 'success';
  const url = run.details_url ?? run.html_url;
  return {
    ...(run.id !== undefined ? { id: run.id } : {}),
    name: run.name,
    outcome,
    ...(run.conclusion ? { conclusion: run.conclusion } : {}),
    ...(url ? { url } : {}),
    ...(run.started_at ? { startedAt: run.started_at } : {}),
    ...(run.completed_at ? { completedAt: run.completed_at } : {}),
  };
};

/** Folds a commit's check runs into one outcome: any failure fails, then any unfinished run is pending. */
export const summarizeCheckRuns = (
  runs: readonly GitHubApi.GitHubCheckRun[],
): { ci: GitHubOperation.CiState; checks: GitHubOperation.CheckCounts } => {
  const checks = { total: runs.length, passed: 0, failed: 0, pending: 0 };
  for (const run of runs) {
    if (run.status !== 'completed') {
      checks.pending++;
    } else if (run.conclusion && FAILED_CONCLUSIONS.has(run.conclusion)) {
      checks.failed++;
    } else {
      checks.passed++;
    }
  }

  const ci: GitHubOperation.CiState =
    checks.total === 0 ? 'none' : checks.failed > 0 ? 'failure' : checks.pending > 0 ? 'pending' : 'success';
  return { ci, checks };
};

/** Where a pull request's reviews stand, as {@link PullRequest.getApproval} weighs them. */
export const summarizeReviews = (
  pullRequest: Parameters<typeof PullRequest.getApproval>[0],
): { review: GitHubOperation.ReviewState; approvals: number } => ({
  review: PullRequest.getApproval(pullRequest)?.state ?? 'none',
  approvals: (pullRequest.reviews?.verdicts ?? []).filter(({ state }) => state === 'approved').length,
});

/** The space's objects for one pull request: an import, a sync and a link may each have made one. */
export const findPullRequests = (reference: PullRequestReference) =>
  Database.query(Filter.type(PullRequest.PullRequest, { number: reference.number })).run.pipe(
    Effect.map((pullRequests) => pullRequests.filter((pullRequest) => samePullRequest(pullRequest, reference))),
  );
