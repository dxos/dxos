//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';

import * as Operation from '@dxos/compute/Operation';

import { GitHubOperation } from '#types';

import { detailFields } from '../pull-request.ts';
import { githubAccess } from './pull-request.ts';
import { readConversations } from './refresh.ts';

const handler: Operation.WithHandler<typeof GitHubOperation.GetPullRequestStates> =
  GitHubOperation.GetPullRequestStates.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ pullRequests: references }) {
        const found = yield* readConversations(references, yield* githubAccess());
        return {
          pullRequests: found.flatMap(({ reference, detail }) => {
            const { state, headSha, updatedAt, reviews } = detailFields(detail);
            return state ? [{ ...reference, state, headSha, updatedAt, reviews }] : [];
          }),
        };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
