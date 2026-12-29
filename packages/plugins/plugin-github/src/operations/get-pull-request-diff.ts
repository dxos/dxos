//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { GitHubOperation } from '#types';

import { GitHubApi } from '../services/index.ts';
import { githubReadCredentials, resolvePullRequest } from './pull-request.ts';

const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestDiff> =
  GitHubOperation.GetPullRequestDiff.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequest: ref }) {
        const { pullRequest, db } = yield* resolvePullRequest(ref);
        const credentials = yield* githubReadCredentials().pipe(Effect.provide(Database.layer(db)));
        const { owner, repo, number } = pullRequest;
        const readHead = GitHubApi.fetchPullRequest(owner, repo, number).pipe(Effect.map(({ head }) => head?.sha));
        return yield* Effect.gen(function* () {
          let commit = yield* readHead;
          while (true) {
            const diff = yield* GitHubApi.fetchPullRequestDiff(owner, repo, number);
            const head = yield* readHead;
            if (head === commit) {
              return { diff, ...(commit ? { commit } : {}) };
            }
            // GitHub does not say which commit a diff is of, so one read across a push is read again.
            commit = head;
          }
        }).pipe(Effect.provide(credentials));
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
