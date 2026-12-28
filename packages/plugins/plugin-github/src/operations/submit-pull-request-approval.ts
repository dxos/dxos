//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Option from 'effect/Option';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import { type PullRequest } from '@dxos/types';

import { GitHubOperation } from '#types';

import {
  approvalCommentBody,
  commentVerdict,
  fromIssueComment,
  fromSubmittedReview,
  isApprovalRefused,
  latestVerdicts,
  reviewVerdict,
} from '../approval.ts';
import { GitHubApi } from '../services/index.ts';
import { findPullRequests, githubWriteCredentials, resolvePullRequest } from './pull-request.ts';

const handler: Operation.WithHandler<typeof GitHubOperation.SubmitPullRequestApproval> =
  GitHubOperation.SubmitPullRequestApproval.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequest: ref, body, commit: seen }) {
        const { pullRequest, db } = yield* resolvePullRequest(ref);
        const credentials = yield* githubWriteCredentials().pipe(Effect.provide(Database.layer(db)));
        const { owner, repo, number } = pullRequest;
        const commit = seen ?? pullRequest.headSha;
        const stored = yield* findPullRequests(pullRequest).pipe(Effect.provide(Database.layer(db)), Effect.orDie);
        /** Shows the approval at once wherever the pull request is shown, rather than at the next poll. */
        const record = (verdict: PullRequest.Verdict | undefined) => {
          if (verdict) {
            for (const pullRequest of stored) {
              Obj.update(pullRequest, (pullRequest) => {
                pullRequest.verdicts = latestVerdicts([...(pullRequest.verdicts ?? []), verdict]);
              });
            }
          }
        };
        const review = yield* GitHubApi.approvePullRequest(owner, repo, number, { body, commit }).pipe(
          Effect.provide(credentials),
          Effect.asSome,
          // Only a refusal to review becomes a comment; every other failure stays a failure.
          Effect.catchIf(isApprovalRefused, () => Effect.succeedNone),
        );
        if (Option.isSome(review)) {
          record(reviewVerdict(fromSubmittedReview(review.value)));
          return { reviewId: review.value.id, commented: false };
        }

        const comment = yield* GitHubApi.createIssueComment(
          owner,
          repo,
          number,
          approvalCommentBody(body, commit),
        ).pipe(Effect.provide(credentials));
        record(commentVerdict(fromIssueComment(comment)));
        return { commentId: comment.id, url: comment.html_url ?? undefined, commented: true };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
