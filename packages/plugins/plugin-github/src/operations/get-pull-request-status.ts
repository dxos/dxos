//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import { log } from '@dxos/log';
import { PullRequest } from '@dxos/types';

import { GitHubOperation } from '#types';

import { fromIssueComment, fromSubmittedReview, liveApproval, standingVerdicts } from '../approval.ts';
import { type PullRequestReference } from '../github-link.ts';
import { type PullRequestFields, detailFields, pullFields } from '../pull-request.ts';
import { GitHubApi } from '../services/index.ts';
import {
  type GitHubAccess,
  githubAccess,
  readWithFallback,
  resolvePullRequest,
  summarizeCheckRuns,
  toCheckRun,
} from './pull-request.ts';
import { readPullRequestDetail } from './refresh.ts';

/**
 * A read where GraphQL gives no answer, all of it with the one credential that reaches the pull request. It
 * takes a request for each part, between which GitHub can move on, so it confirms no approval.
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
      const answers = yield* Effect.all([
        GitHubApi.fetchReviews(owner, repo, number),
        GitHubApi.fetchIssueComments(owner, repo, number),
      ]).pipe(
        // The state and the checks stand without them.
        Effect.catch((error) =>
          Effect.sync(() => {
            log.info('pull request reviews not read', { owner, repo, number, error });
            return undefined;
          }),
        ),
      );
      const fields: PullRequestFields = {
        ...pullFields(pull),
        ...(answers && pull.updated_at
          ? {
              reviews: {
                updatedAt: pull.updated_at,
                verdicts: standingVerdicts(answers[0].map(fromSubmittedReview), answers[1].map(fromIssueComment)),
              },
            }
          : {}),
      };
      return { fields, runs, approval: PullRequest.getApproval(fields) };
    }),
  );

const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestStatus> =
  GitHubOperation.GetPullRequestStatus.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequest: ref }) {
        const { pullRequest, db } = yield* resolvePullRequest(ref);
        const access = yield* githubAccess().pipe(Effect.provide(Database.layer(db)));
        const detail = yield* readPullRequestDetail(pullRequest, access);
        const { fields, runs, approval } = detail
          ? {
              fields: detailFields(detail),
              approval: liveApproval(detail),
              runs: yield* GitHubApi.fetchCheckRuns(pullRequest.owner, pullRequest.repo, detail.headRefOid).pipe(
                Effect.provide(Layer.succeed(GitHubApi.GitHubCredentials, { token: access.token })),
              ),
            }
          : yield* readOverRest(pullRequest, access);
        const review: GitHubOperation.ReviewState = approval?.state ?? 'none';
        return {
          state: fields.state ?? pullRequest.state,
          title: fields.title ?? pullRequest.title,
          commit: fields.headSha,
          updatedAt: fields.updatedAt,
          ...(fields.description ? { body: fields.description } : {}),
          ...summarizeCheckRuns(runs),
          runs: runs.map(toCheckRun),
          review,
          approvals: (fields.reviews?.verdicts ?? []).filter(({ state }) => state === 'approved').length,
          approval,
          reviewed: fields.reviews !== undefined,
        };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
