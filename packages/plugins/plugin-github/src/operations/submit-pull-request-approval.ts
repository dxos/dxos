//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Option from 'effect/Option';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import { log } from '@dxos/log';

import { GitHubOperation } from '#types';

import { approvalCommentBody, isApprovalRefused } from '../approval.ts';
import { GitHubApi } from '../services/index.ts';
import { githubAccess, githubWriteCredentials, resolvePullRequest } from './pull-request.ts';
import { refreshPullRequest } from './refresh.ts';

const handler: Operation.WithHandler<typeof GitHubOperation.SubmitPullRequestApproval> =
  GitHubOperation.SubmitPullRequestApproval.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequest: ref, body, commit: seen }) {
        const { pullRequest, db } = yield* resolvePullRequest(ref);
        const credentials = yield* githubWriteCredentials().pipe(Effect.provide(Database.layer(db)));
        const { owner, repo, number } = pullRequest;
        const commit = seen ?? pullRequest.headSha;
        // What was sent is no proof of where the pull request stands, so it shows once GitHub is read again. The
        // submission stands either way, and a read that fails is left to the next refresh.
        const readBack = Effect.gen(function* () {
          yield* refreshPullRequest(pullRequest, yield* githubAccess());
        }).pipe(
          Effect.provide(Database.layer(db)),
          Effect.catchCause((cause) => Effect.sync(() => log.info('approval not read back', { cause }))),
        );
        const review = yield* GitHubApi.approvePullRequest(owner, repo, number, { body, commit }).pipe(
          Effect.provide(credentials),
          Effect.asSome,
          // Only a refusal to review becomes a comment; every other failure stays a failure.
          Effect.catchIf(isApprovalRefused, () => Effect.succeedNone),
        );
        if (Option.isSome(review)) {
          yield* readBack;
          return { reviewId: review.value.id, commented: false };
        }

        const comment = yield* GitHubApi.createIssueComment(
          owner,
          repo,
          number,
          approvalCommentBody(body, commit),
        ).pipe(Effect.provide(credentials));
        yield* readBack;
        return { commentId: comment.id, url: comment.html_url ?? undefined, commented: true };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
