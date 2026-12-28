//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Option from 'effect/Option';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { GitHubOperation } from '#types';

import { approvalCommentBody, isApprovalRefused } from '../approval.ts';
import { GitHubApi } from '../services/index.ts';
import { githubWriteCredentials, resolvePullRequest } from './pull-request.ts';

const handler: Operation.WithHandler<typeof GitHubOperation.SubmitPullRequestApproval> =
  GitHubOperation.SubmitPullRequestApproval.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequest: ref, body, commit: seen }) {
        const { pullRequest, db } = yield* resolvePullRequest(ref);
        const credentials = yield* githubWriteCredentials().pipe(Effect.provide(Database.layer(db)));
        const { owner, repo, number } = pullRequest;
        const commit = seen ?? pullRequest.headSha;
        const review = yield* GitHubApi.approvePullRequest(owner, repo, number, { body, commit }).pipe(
          Effect.provide(credentials),
          Effect.asSome,
          // Only a refusal to review becomes a comment; every other failure stays a failure.
          Effect.catchIf(isApprovalRefused, () => Effect.succeedNone),
        );
        if (Option.isSome(review)) {
          return { reviewId: review.value.id, commented: false };
        }

        const comment = yield* GitHubApi.createIssueComment(
          owner,
          repo,
          number,
          approvalCommentBody(body, commit),
        ).pipe(Effect.provide(credentials));
        return { commentId: comment.id, url: comment.html_url ?? undefined, commented: true };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
