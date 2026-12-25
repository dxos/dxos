//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Commit, QaService } from '@dxos/qa';

import { type CommitHistory, type Head, historyOf } from '#model';

/** As many as the service gives at once, which is months of a branch. */
const LIMIT = 500;

const CONCURRENCY = 4;

export type HistoryRead = {
  history: CommitHistory;
  /** Why a line of history could not be read. */
  problem?: string;
};

/** Never fails: results without their history are what a dashboard showed before there was one. */
export const readHistory = (client: QaService.Reader, heads: readonly Head[]): Effect.Effect<HistoryRead> =>
  Effect.forEach(
    heads,
    (head) =>
      client.listCommits({ ...head, limit: LIMIT }).pipe(
        Effect.map(({ commits }): { commits: readonly Commit[]; problem?: string } => ({ commits })),
        Effect.catch((failure) => Effect.succeed({ commits: [], problem: QaService.describeFailure(failure) })),
      ),
    { concurrency: CONCURRENCY },
  ).pipe(
    Effect.map((lines) => {
      const problem = lines.find(({ problem }) => problem !== undefined)?.problem;
      return {
        history: historyOf(lines.map(({ commits }) => commits)),
        ...(problem === undefined ? {} : { problem }),
      };
    }),
  );
