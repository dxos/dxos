//
// Copyright 2026 DXOS.org
//

import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';

import * as Operation from '@dxos/compute/Operation';

import { GitHubOperation } from '#types';

import { githubAccess } from './pull-request.ts';
import {
  REFRESH_INTERVAL_MS,
  ensureRefreshTrigger,
  queryUnmergedPullRequests,
  queryUnpolledPullRequests,
  refreshStoredPullRequests,
} from './refresh.ts';

const handler: Operation.WithHandler<typeof GitHubOperation.RefreshPullRequests> =
  GitHubOperation.RefreshPullRequests.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ all }) {
        // Collapses any duplicate a racing peer created, so the space keeps one schedule.
        yield* ensureRefreshTrigger();
        const pullRequests = yield* all ? queryUnmergedPullRequests() : queryUnpolledPullRequests();
        if (pullRequests.length === 0) {
          return { checked: 0, updated: 0, failed: 0, skipped: 0 };
        }

        const window = Math.floor((yield* Clock.currentTimeMillis) / REFRESH_INTERVAL_MS);
        const outcomes = yield* refreshStoredPullRequests(pullRequests, yield* githubAccess(), { window });
        const skipped = outcomes.filter((outcome) => outcome.status === 'skipped').length;
        return {
          checked: outcomes.length - skipped,
          updated: outcomes.filter((outcome) => outcome.status === 'read' && outcome.updated.length > 0).length,
          failed: outcomes.filter((outcome) => outcome.status === 'failed').length,
          skipped,
        };
      }, Effect.provide(FetchHttpClient.layer)),
    ),
  );

export default handler;
