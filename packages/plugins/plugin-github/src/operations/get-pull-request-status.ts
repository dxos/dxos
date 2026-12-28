//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { GitHubOperation } from '#types';

import { fromIssueComment, fromSubmittedReview, hasUnrecognizedRequest, standingVerdicts } from '../approval.ts';
import { type PullRequestReference } from '../github-link.ts';
import { detailFields, pullFields } from '../pull-request.ts';
import { GitHubApi } from '../services/index.ts';
import {
  type GitHubAccess,
  fetchPullRequestWithFallback,
  githubAccess,
  resolvePullRequest,
  summarizeCheckRuns,
  summarizeReviews,
  toCheckRun,
} from './pull-request.ts';
import { readPullRequestDetail } from './refresh.ts';

/** An anonymous or out-of-reach read: REST gives the same facts as the GraphQL detail, in four requests. */
const readOverRest = Effect.fn('readOverRest')(function* (reference: PullRequestReference, access: GitHubAccess) {
  const { owner, repo, number } = reference;
  const pull = yield* fetchPullRequestWithFallback(reference, access);
  const commit = pull.head?.sha;
  const runs = commit ? yield* GitHubApi.fetchCheckRuns(owner, repo, commit) : [];
  const reviews = yield* GitHubApi.fetchReviews(owner, repo, number);
  const comments = yield* GitHubApi.fetchIssueComments(owner, repo, number);
  const events = yield* GitHubApi.fetchIssueEvents(owner, repo, number);
  const opinions = reviews.map(fromSubmittedReview);
  const verdicts = commit
    ? standingVerdicts(opinions, comments.map(fromIssueComment), {
        sha: commit,
        // `pushedAt` is left out: REST does not say on which branch a check ran, so nothing dates the push.
        baseChangedAt: events.findLast(({ event }) => event === 'base_ref_changed')?.created_at,
        complete:
          reviews.length < GitHubApi.MAX_LIST_ITEMS &&
          events.length < GitHubApi.MAX_LIST_ITEMS &&
          !hasUnrecognizedRequest(opinions),
      })
    : [];
  return { fields: { ...pullFields(pull), verdicts }, runs };
});

const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestStatus> =
  GitHubOperation.GetPullRequestStatus.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequest: ref }) {
        const { pullRequest, db } = yield* resolvePullRequest(ref);
        const access = yield* githubAccess().pipe(Effect.provide(Database.layer(db)));
        const detail = yield* readPullRequestDetail(pullRequest, access);
        const credentials = (token: string) => Layer.succeed(GitHubApi.GitHubCredentials, { token });
        const { fields, runs } = detail
          ? {
              fields: detailFields(detail),
              runs: yield* GitHubApi.fetchCheckRuns(pullRequest.owner, pullRequest.repo, detail.headRefOid).pipe(
                Effect.provide(credentials(access.token)),
              ),
            }
          : yield* readOverRest(pullRequest, access).pipe(Effect.provide(credentials('')));
        const verdicts = fields.verdicts ?? [];
        return {
          state: fields.state ?? pullRequest.state,
          title: fields.title ?? pullRequest.title,
          commit: fields.headSha,
          updatedAt: fields.updatedAt,
          ...(fields.description ? { body: fields.description } : {}),
          ...summarizeCheckRuns(runs),
          runs: runs.map(toCheckRun),
          ...summarizeReviews(verdicts, fields.headSha),
          verdicts,
        };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
