//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { GitHubOperation } from '#types';

import { fromIssueComment, fromSubmittedReview, standingVerdicts } from '../approval.ts';
import { type PullRequestReference } from '../github-link.ts';
import { type PullRequestFields, detailFields, pullFields } from '../pull-request.ts';
import { GitHubApi } from '../services/index.ts';
import {
  type GitHubAccess,
  githubAccess,
  readWithFallback,
  resolvePullRequest,
  summarizeCheckRuns,
  summarizeReviews,
  toCheckRun,
} from './pull-request.ts';
import { readPullRequestDetail } from './refresh.ts';

/**
 * A read where GraphQL does not reach, all of it with the one credential that does. It takes a request for
 * each part, between which GitHub can move on, so its reviews are never complete and prove no approval.
 */
const readOverRest = (reference: PullRequestReference, access: GitHubAccess) =>
  readWithFallback(
    reference,
    access,
    Effect.gen(function* () {
      const { owner, repo, number } = reference;
      const pull = yield* GitHubApi.fetchPullRequest(owner, repo, number);
      const commit = pull.head?.sha;
      const runs = commit ? yield* GitHubApi.fetchCheckRuns(owner, repo, commit) : [];
      const reviews = yield* GitHubApi.fetchReviews(owner, repo, number);
      const comments = yield* GitHubApi.fetchIssueComments(owner, repo, number);
      const verdicts = standingVerdicts(reviews.map(fromSubmittedReview), comments.map(fromIssueComment));
      const fields: PullRequestFields = {
        ...pullFields(pull),
        ...(commit && pull.updated_at
          ? { reviews: { headSha: commit, updatedAt: pull.updated_at, complete: false, verdicts } }
          : {}),
      };
      return { fields, runs };
    }),
  );

const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestStatus> =
  GitHubOperation.GetPullRequestStatus.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequest: ref }) {
        const { pullRequest, db } = yield* resolvePullRequest(ref);
        const access = yield* githubAccess().pipe(Effect.provide(Database.layer(db)));
        const detail = yield* readPullRequestDetail(pullRequest, access);
        const { fields, runs } = detail
          ? {
              fields: detailFields(detail),
              runs: yield* GitHubApi.fetchCheckRuns(pullRequest.owner, pullRequest.repo, detail.headRefOid).pipe(
                Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token: access.token })),
              ),
            }
          : yield* readOverRest(pullRequest, access);
        const state = fields.state ?? pullRequest.state;
        return {
          state,
          title: fields.title ?? pullRequest.title,
          commit: fields.headSha,
          updatedAt: fields.updatedAt,
          ...(fields.description ? { body: fields.description } : {}),
          ...summarizeCheckRuns(runs),
          runs: runs.map(toCheckRun),
          ...summarizeReviews({ ...fields, state }),
          reviews: fields.reviews,
        };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
